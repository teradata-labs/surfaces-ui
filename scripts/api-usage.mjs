#!/usr/bin/env node
// Who uses each export of the stable packages (docs/plans/api-usage/README.md).
//
//   node scripts/api-usage.mjs           writes docs/plans/api-usage/: README.md, one page for each package, usage.json
//   node scripts/api-usage.mjs --check   exits 1 if those files are not what it would write
//
// A report, and the input to a decision: it changes nothing else. The names are the ones recorded in api/ (read with
// `parseReport` of scripts/api-report.mjs), so it needs no build. Uses are found by parsing every tracked source file
// and the code blocks of the hand-written docs with the TypeScript parser that API Extractor brings, and following
// each import to the file that declares the name. Each name gets one class, the highest that applies:
//
//   A  documented: imported in a guide, a recipe, the create-surfaces template or a plugin; a catalog component; a
//      contract; an icon; a theme name the styling guides give
//   B  imported by another package, outside its tests
//   C  imported only by an app, a script or another package's tests
//   D  imported only by other files of its own package
//   E  imported by nothing
//
// A type that the signature of a higher name uses is lifted to that name's class, marked "by signature".
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { kindOf } from "./api-duplicates.mjs";
import { entryPoints, parseReport, REPORTS, STABLE, specifier } from "./api-report.mjs";

const root = path.resolve(import.meta.dirname, "..");
const OUT = "docs/plans/api-usage";
/** When the report was written. A date in the page, not a clock: the same tree gives the same files. */
const DATED = "28 December 2026";
/** The packages whose unused exports have been removed. What a page still lists as D or E there was kept on purpose. */
const TRIMMED = ["tokens", "sql", "engine-duckdb", "engine-teradata", "data", "document", "runtime"];
const CLASSES = ["A", "B", "C", "D", "E"];
const KINDS = ["component", "hook", "function", "const", "class", "enum", "interface", "type", "namespace"];
const SAMPLE = 3;

let parser;
/** The TypeScript parser: the one API Extractor depends on, since the repository's own `typescript` has no parser to call. */
export function typescript() {
  if (!parser) {
    const require = createRequire(import.meta.url);
    parser = createRequire(require.resolve("@microsoft/api-extractor"))("typescript");
  }
  return parser;
}

const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// ---- Reading one file ----

function leftmost(ts, node) {
  let at = node;
  while (at && !ts.isIdentifier(at)) at = at.left ?? at.expression;
  return at;
}

function hasDocComment(ts, text, node) {
  return (ts.getLeadingCommentRanges(text, node.getFullStart()) ?? []).some((range) => text.startsWith("/**", range.pos));
}

/**
 * What one module imports, exports and declares.
 *
 *   imports    `{ spec, name, local }` for each binding: `name` is the imported name, "default" or "*"
 *   reexports  `{ spec, name, as }` for `export { name as as } from`; `name` "*" for `export *` (`as` set for
 *              `export * as ns`)
 *   exports    exported name -> the local name behind it
 *   decls      top-level local name -> `{ kind, doc }`
 *   uses       `{ spec, name }` reached through a namespace (`ns.a`) or a dynamic `import()`
 *   whole      the modules whose namespace is used as a value, so that no name can be read off
 *   refs       how often each identifier is written outside the import and export statements
 */
export function parseModule(text, fileName = "module.tsx") {
  const ts = typescript();
  const K = ts.SyntaxKind;
  const kind = /\.[cm]?jsx?$/.test(fileName) ? ts.ScriptKind.JSX : /\.tsx$/.test(fileName) ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const file = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, kind);
  const found = { imports: [], reexports: [], exports: new Map(), decls: new Map(), uses: [], whole: [], refs: new Map() };
  const namespaces = new Map();
  const modifier = (node, which) => (node.modifiers ?? []).some((item) => item.kind === which);
  const declare = (node, name, what) => {
    const earlier = found.decls.get(name);
    found.decls.set(name, { kind: what, doc: (earlier?.doc ?? false) || hasDocComment(ts, text, node) });
    if (modifier(node, K.ExportKeyword)) found.exports.set(modifier(node, K.DefaultKeyword) ? "default" : name, name);
  };

  for (const node of file.statements) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const spec = node.moduleSpecifier.text;
      const clause = node.importClause;
      if (!clause) continue;
      if (clause.name) found.imports.push({ spec, name: "default", local: clause.name.text });
      const bindings = clause.namedBindings;
      if (bindings && ts.isNamespaceImport(bindings)) {
        found.imports.push({ spec, name: "*", local: bindings.name.text });
        namespaces.set(bindings.name.text, spec);
      } else if (bindings) {
        for (const item of bindings.elements) found.imports.push({ spec, name: (item.propertyName ?? item.name).text, local: item.name.text });
      }
    } else if (ts.isExportDeclaration(node)) {
      const spec = node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier) ? node.moduleSpecifier.text : undefined;
      const clause = node.exportClause;
      if (spec && !clause) found.reexports.push({ spec, name: "*" });
      else if (spec && ts.isNamespaceExport(clause)) found.reexports.push({ spec, name: "*", as: clause.name.text });
      else if (clause && ts.isNamedExports(clause)) {
        for (const item of clause.elements) {
          if (spec) found.reexports.push({ spec, name: (item.propertyName ?? item.name).text, as: item.name.text });
          else found.exports.set(item.name.text, (item.propertyName ?? item.name).text);
        }
      }
    } else if (ts.isExportAssignment(node)) {
      found.exports.set("default", ts.isIdentifier(node.expression) ? node.expression.text : "default");
    } else if (ts.isVariableStatement(node)) {
      for (const item of node.declarationList.declarations) {
        if (!ts.isIdentifier(item.name)) continue;
        found.decls.set(item.name.text, { kind: "const", doc: hasDocComment(ts, text, node) });
        if (modifier(node, K.ExportKeyword)) found.exports.set(item.name.text, item.name.text);
      }
    } else if (ts.isFunctionDeclaration(node) && node.name) declare(node, node.name.text, "function");
    else if (ts.isClassDeclaration(node) && node.name) declare(node, node.name.text, "class");
    else if (ts.isInterfaceDeclaration(node)) declare(node, node.name.text, "interface");
    else if (ts.isTypeAliasDeclaration(node)) declare(node, node.name.text, "type");
    else if (ts.isEnumDeclaration(node)) declare(node, node.name.text, "enum");
    else if (ts.isModuleDeclaration(node) && ts.isIdentifier(node.name)) declare(node, node.name.text, "namespace");
  }

  // What a value that is a module's namespace is used for, from where it stands: the names taken, or all of it.
  const taken = (node, spec) => {
    let at = node;
    let up = at.parent;
    while (up && (ts.isAwaitExpression(up) || ts.isParenthesizedExpression(up) || ts.isAsExpression(up) || ts.isNonNullExpression(up))) {
      at = up;
      up = at.parent;
    }
    if (up && ts.isPropertyAccessExpression(up) && up.expression === at) {
      const call = up.parent;
      if (up.name.text === "then" && call && ts.isCallExpression(call) && call.expression === up) {
        const callback = call.arguments[0];
        const first = callback && (ts.isArrowFunction(callback) || ts.isFunctionExpression(callback)) ? callback.parameters[0] : undefined;
        if (first && ts.isObjectBindingPattern(first.name)) return pattern(first.name, spec);
        if (first && ts.isIdentifier(first.name)) return void namespaces.set(first.name.text, spec);
        return void found.whole.push(spec);
      }
      return void found.uses.push({ spec, name: up.name.text });
    }
    if (up && ts.isVariableDeclaration(up) && up.initializer === at) {
      if (ts.isObjectBindingPattern(up.name)) return pattern(up.name, spec);
      if (ts.isIdentifier(up.name)) return void namespaces.set(up.name.text, spec);
    }
    found.whole.push(spec);
  };
  const pattern = (binding, spec) => {
    for (const item of binding.elements) {
      const name = item.propertyName ?? item.name;
      if (item.dotDotDotToken || !ts.isIdentifier(name)) found.whole.push(spec);
      else found.uses.push({ spec, name: name.text });
    }
  };

  const visit = (node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
    if (ts.isCallExpression(node) && node.expression.kind === K.ImportKeyword) {
      const [argument] = node.arguments;
      if (argument && ts.isStringLiteralLike(argument)) taken(node, argument.text);
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) {
      const spec = node.argument.literal.text;
      if (node.qualifier) found.uses.push({ spec, name: leftmost(ts, node.qualifier).text });
      else if (node.parent && ts.isAsExpression(node.parent)) taken(node.parent, spec);
      else found.whole.push(spec);
    } else if (ts.isIdentifier(node)) {
      const up = node.parent;
      const member = (ts.isPropertyAccessExpression(up) && up.name === node) || (ts.isQualifiedName(up) && up.right === node);
      if (!member) found.refs.set(node.text, (found.refs.get(node.text) ?? 0) + 1);
      const spec = member ? undefined : namespaces.get(node.text);
      if (spec !== undefined) {
        const declared = (ts.isVariableDeclaration(up) || ts.isParameter(up)) && up.name === node;
        if (ts.isPropertyAccessExpression(up) && up.expression === node) found.uses.push({ spec, name: up.name.text });
        else if (ts.isQualifiedName(up) && up.left === node) found.uses.push({ spec, name: up.right.text });
        else if (ts.isElementAccessExpression(up) && up.expression === node && ts.isStringLiteralLike(up.argumentExpression)) found.uses.push({ spec, name: up.argumentExpression.text });
        else if (!declared) found.whole.push(spec);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

/** The code blocks of a Markdown file that are TypeScript or JavaScript: `{ lang, code }` for each. */
export function codeBlocks(markdown) {
  const blocks = [];
  let open;
  for (const line of markdown.split("\n")) {
    const fence = /^\s*(`{3,}|~{3,})\s*([\w-]*)/.exec(line);
    if (!open && fence) open = { mark: fence[1], lang: fence[2].toLowerCase(), lines: [] };
    else if (open && fence && fence[1][0] === open.mark[0] && fence[1].length >= open.mark.length && fence[2] === "") {
      blocks.push({ lang: open.lang, code: open.lines.join("\n") });
      open = undefined;
    } else if (open) open.lines.push(line);
  }
  return blocks;
}

/**
 * The imports a page writes outside a code block: a whole statement between backticks, and, on a generated page
 * (`phrases`), its fixed wording "`name` from `@surfaces-ui/package`". Returned as import statements to parse.
 */
export function inlineImports(markdown, phrases = false) {
  const found = [];
  let fenced = false;
  for (const line of markdown.split("\n")) {
    if (/^\s*(`{3,}|~{3,})/.test(line)) fenced = !fenced;
    if (fenced) continue;
    for (const match of line.matchAll(/`(import (?:type )?[^`]+ from ["'][^"'`]+["'];?)`/g)) found.push(match[1]);
    if (phrases) for (const match of line.matchAll(/`([A-Za-z_$][\w$]*)` from `(@[\w-]+\/[\w/-]+)`/g)) found.push(`import { ${match[1]} } from "${match[2]}";`);
  }
  return found;
}

const SCRIPT_LANGS = new Map([["ts", "ts"], ["typescript", "ts"], ["mts", "ts"], ["tsx", "tsx"], ["js", "jsx"], ["javascript", "jsx"], ["mjs", "jsx"], ["jsx", "jsx"]]);

/** Every identifier a Markdown file writes as code: in a code block of any language, or between backticks. */
export function codeWords(markdown) {
  const words = new Set();
  const take = (text) => {
    for (const match of text.matchAll(/[A-Za-z_$][\w$]*/g)) words.add(match[0]);
  };
  for (const block of codeBlocks(markdown)) take(block.code);
  for (const match of markdown.matchAll(/`([^`\n]+)`/g)) take(match[1]);
  return words;
}

// ---- Reading a signature ----

/** The names a recorded signature refers to as types: `{ types, values }`, `values` being the ones under `typeof`. */
export function signatureRefs(text) {
  const ts = typescript();
  const file = ts.createSourceFile("signature.d.ts", text, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
  const types = new Set();
  const values = new Set();
  const visit = (node) => {
    if (ts.isTypeReferenceNode(node)) types.add(leftmost(ts, node.typeName).text);
    else if (ts.isExpressionWithTypeArguments(node)) {
      const name = leftmost(ts, node.expression);
      if (name) types.add(name.text);
    } else if (ts.isTypeQueryNode(node)) values.add(leftmost(ts, node.exprName).text);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return { types: [...types].sort(), values: [...values].sort() };
}

function literal(ts, node) {
  if (!node) return false;
  if (ts.isLiteralTypeNode(node)) return node.literal.kind !== ts.SyntaxKind.NullKeyword;
  if (ts.isTypeOperatorNode(node) || ts.isParenthesizedTypeNode(node) || ts.isNamedTupleMember(node)) return literal(ts, node.type);
  if (ts.isTupleTypeNode(node)) return node.elements.length > 0 && node.elements.every((item) => literal(ts, item));
  if (ts.isUnionTypeNode(node)) return node.types.every((item) => literal(ts, item));
  if (ts.isTypeLiteralNode(node)) return node.members.length > 0 && node.members.every((item) => ts.isPropertySignature(item) && literal(ts, item.type));
  return false;
}

/**
 * What a recorded constant's type says about it: `{ literal, callable }`. `literal` when the value itself is written
 * in the type (`2.5`, `"sm"`, a tuple or an object of such), `callable` when the constant is a function.
 */
export function constantType(text) {
  const ts = typescript();
  const file = ts.createSourceFile("constant.d.ts", text, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
  const statement = file.statements.find((node) => ts.isVariableStatement(node));
  const declaration = statement?.declarationList.declarations[0];
  const type = declaration?.type;
  // A constant with no annotation is recorded with its value: `export const ZOOM_MAX = 2.5;`.
  return { literal: literal(ts, type) || Boolean(declaration?.initializer), callable: Boolean(type && ts.isFunctionTypeNode(type)) };
}

const RENDERS = /\)\s*:\s*[^;{]*\b(?:JSX\.Element|ReactNode|ReactElement|ReactPortal)\b/;

/** What an export is to the person who imports it. */
export function exportKind(name, item) {
  const kind = kindOf(name, item);
  if (kind === "component") return kind;
  const callable = kind === "function" || (kind === "const" && constantType(item.text).callable);
  if (callable && /^use[A-Z0-9]/.test(name)) return "hook";
  if (kind === "function" && /^[A-Z]/.test(name) && RENDERS.test(item.text)) return "component";
  if (callable) return "function";
  return kind === "let" || kind === "var" ? "const" : kind;
}

/** A lower-case function that is not a hook: what a file exports for its neighbours more often than for a person. */
export const looksLikeHelper = (name, kind) => kind === "function" && /^[a-z_$]/.test(name);

// ---- Following a name to where it is declared ----

/**
 * The module graph of a set of files. `files` maps a path to what `parseModule` read; `resolveSpec(from, spec)` gives
 * the path a specifier means, or undefined for one outside the set. Returns `declaredAt(file, name)`: the file and
 * local name that declare what `file` exports as `name`, `{ external, name }` when it comes from outside, or
 * undefined when `file` exports no such name.
 */
export function moduleGraph(files, resolveSpec) {
  const memo = new Map();
  const declaredAt = (file, name, seen = new Set()) => {
    const key = `${file}#${name}`;
    if (memo.has(key)) return memo.get(key);
    if (seen.has(key)) return undefined;
    seen.add(key);
    const answer = find(file, name, seen);
    memo.set(key, answer);
    return answer;
  };
  const through = (file, spec, name, seen) => {
    const target = resolveSpec(file, spec);
    if (!target || !files.has(target)) return { external: spec, name };
    return declaredAt(target, name, seen);
  };
  const find = (file, name, seen) => {
    const module = files.get(file);
    if (!module) return undefined;
    const local = module.exports.get(name);
    if (local !== undefined) {
      if (module.decls.has(local)) return { file, name: local };
      const imported = module.imports.find((item) => item.local === local);
      if (imported && imported.name !== "*") return through(file, imported.spec, imported.name, seen);
      return { file, name: local };
    }
    const passed = module.reexports.find((item) => item.as === name);
    if (passed) return passed.name === "*" ? { file, name } : through(file, passed.spec, passed.name, seen);
    if (name === "default") return undefined;
    for (const star of module.reexports) {
      if (star.name !== "*" || star.as) continue;
      const target = resolveSpec(file, star.spec);
      const answer = target && files.has(target) ? declaredAt(target, name, seen) : undefined;
      if (answer) return answer;
    }
    return undefined;
  };
  return { declaredAt };
}

/**
 * Every use of a declared name: `Map<"file#name", { file, spec }[]>`, where `file` is the one that imports it. A file
 * that only passes a name on (`export { a } from`, or an import it exports again and never reads) does not use it,
 * and a file does not use what it declares itself. The exception is `passingCounts(file, target)`: where it answers
 * true, a name the file passes on from `target` by name is a use (another package that makes the name part of its
 * own API depends on it).
 */
export function collectUses(files, resolveSpec, graph, passingCounts = () => false) {
  const uses = new Map();
  const whole = new Map();
  for (const [file, module] of [...files].sort(([a], [b]) => byText(a, b))) {
    const exportedLocals = new Set(module.exports.values());
    const wanted = [];
    const passes = (spec) => {
      const target = resolveSpec(file, spec);
      return Boolean(target) && passingCounts(file, target);
    };
    for (const item of module.imports) {
      if (item.name === "*") continue;
      if (exportedLocals.has(item.local) && !module.refs.get(item.local) && !passes(item.spec)) continue;
      wanted.push(item);
    }
    for (const item of module.reexports) if (item.name !== "*" && passes(item.spec)) wanted.push(item);
    for (const item of [...wanted, ...module.uses]) {
      const target = resolveSpec(file, item.spec);
      if (!target || !files.has(target)) continue;
      const declared = graph.declaredAt(target, item.name);
      if (!declared?.file || declared.file === file) continue;
      const key = `${declared.file}#${declared.name}`;
      if (!uses.has(key)) uses.set(key, []);
      if (!uses.get(key).some((use) => use.file === file)) uses.get(key).push({ file, spec: item.spec });
    }
    for (const spec of module.whole) {
      const target = resolveSpec(file, spec);
      if (!target || !files.has(target)) continue;
      if (!whole.has(target)) whole.set(target, new Set());
      whole.get(target).add(file);
    }
  }
  return { uses, whole };
}

// ---- Who is asking ----

const TEST_FILE = /(?:\.(?:test|spec)\.[cm]?[jt]sx?$)|(?:^|\/)(?:__tests__|tests?|testing|e2e)\/|(?:^|\/)vitest\.[\w.]+$/;

/**
 * Where a file stands: `{ area, pkg?, test? }`. `area` is "doc" (a guide, a recipe as published, the create-surfaces
 * template, a plugin), "package", "app" (an app, a script, anything else that is code) or "skip" (not counted: a
 * generated or internal page).
 */
export function areaOf(file) {
  if (file.startsWith("packages/create-surfaces/template/")) return { area: "doc" };
  if (file.startsWith("plugins/")) return { area: /(?:^|\/)(?:AGENTS|CLAUDE)\.md$/.test(file) ? "skip" : "doc" };
  if (/\.md$|^llms\.txt$/.test(file)) {
    if (/(?:^|\/)(?:AGENTS|CLAUDE|CHANGELOG)\.md$/.test(file)) return { area: "skip" };
    if (file.startsWith("docs/plans/")) return { area: "skip" };
    // Written by `pnpm docs:gen` from the catalogs and the component descriptions: what they import is documented.
    if (/^docs\/(?:catalog|components)\//.test(file)) return { area: "doc", generated: true };
    if (file.startsWith("docs/") || file === "README.md" || file === "llms.txt" || /^packages\/[^/]+\/README\.md$/.test(file)) return { area: "doc" };
    return { area: "skip" };
  }
  // The code kept as evidence beside a plan is a record of one run, not something that is maintained.
  if (file.startsWith("docs/plans/")) return { area: "skip" };
  const pkg = /^packages\/([^/]+)\//.exec(file)?.[1];
  if (pkg) return { area: "package", pkg, test: TEST_FILE.test(file.slice(`packages/${pkg}/`.length)) };
  return { area: "app" };
}

/** The class one use gives a name declared in the package `pkg`: who is asking decides. */
export function classOfUse(pkg, user) {
  const place = areaOf(user);
  if (place.area === "skip") return undefined;
  if (place.area === "doc") return "A";
  if (place.area === "package" && place.pkg === pkg) return "D";
  if (place.area === "package" && !place.test) return "B";
  return "C";
}

const better = (a, b) => CLASSES.indexOf(a) < CLASSES.indexOf(b);

/**
 * Lifts the types that higher names need. `records` maps an id to `{ class, kind }`; `edges` maps a node (a record's
 * id, or a type that is used and not exported) to `{ to, value }[]`. A type, an interface, an enum or a class reached
 * from the signature of a name of class A, B, C or D gets that class if its own is lower, with `bySignature` set and
 * `neededBy` the id it was reached from. A constant or a function is lifted only where a signature says `typeof` it.
 */
export function liftBySignature(records, edges) {
  const TYPES = new Set(["interface", "type", "enum", "class", "namespace"]);
  for (const level of CLASSES.slice(0, -1)) {
    const seeds = [...records].filter(([, record]) => record.class === level).map(([id]) => id).sort();
    const seen = new Set(seeds);
    const queue = seeds.map((id) => ({ id, from: id }));
    while (queue.length > 0) {
      const { id, from } = queue.shift();
      for (const edge of [...(edges.get(id) ?? [])].sort((a, b) => byText(a.to, b.to))) {
        if (seen.has(edge.to)) continue;
        const record = records.get(edge.to);
        if (record && !TYPES.has(record.kind) && !edge.value) continue;
        seen.add(edge.to);
        if (record && better(level, record.class)) {
          record.class = level;
          record.bySignature = true;
          record.neededBy = from;
        }
        // A type that is not exported is passed through: what it names is needed all the same.
        queue.push({ id: edge.to, from: record ? edge.to : from });
      }
    }
  }
}

/** What each rule would remove: strict keeps A and B, middle also C, lenient everything but E. */
export function ruleCounts(classes) {
  const count = (list) => classes.filter((item) => list.includes(item)).length;
  return {
    total: classes.length,
    strict: { removed: count(["C", "D", "E"]), kept: count(["A", "B"]) },
    middle: { removed: count(["D", "E"]), kept: count(["A", "B", "C"]) },
    lenient: { removed: count(["E"]), kept: count(["A", "B", "C", "D"]) },
  };
}

// ---- The repository ----

function trackedFiles() {
  return execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 }).split("\0").filter(Boolean).sort();
}

const CODE = /\.(?:[cm]?tsx?|[cm]?jsx?)$/;

function readRepository() {
  const tracked = trackedFiles().filter((file) => fs.existsSync(path.join(root, file)));
  const known = new Set(tracked);
  const packages = new Map();
  for (const dir of fs.readdirSync(path.join(root, "packages")).sort()) {
    const manifest = path.join(root, "packages", dir, "package.json");
    if (fs.existsSync(manifest)) {
      const pkg = JSON.parse(fs.readFileSync(manifest, "utf8"));
      packages.set(pkg.name, { dir, exports: pkg.exports ?? {} });
    }
  }

  const sourceOf = (dir, target) => {
    const built = typeof target === "string" ? target : (target?.types ?? target?.default ?? target?.import);
    if (typeof built !== "string") return undefined;
    const stem = `packages/${dir}/${built.replace(/^\.\//, "").replace(/^dist\//, "src/").replace(/\.d\.[cm]?ts$|\.[cm]?js$/, "")}`;
    return [".ts", ".tsx", ".mts", ".mjs", ".js"].map((ext) => stem + ext).find((file) => known.has(file));
  };
  const packageFile = (spec) => {
    const parts = spec.split("/");
    const name = parts.slice(0, 2).join("/");
    const pkg = packages.get(name);
    if (!pkg) return undefined;
    const entry = parts.length > 2 ? `./${parts.slice(2).join("/")}` : ".";
    if (pkg.exports[entry] !== undefined) return sourceOf(pkg.dir, pkg.exports[entry]);
    for (const [key, target] of Object.entries(pkg.exports)) {
      if (!key.includes("*")) continue;
      const [before, after] = key.split("*");
      if (!entry.startsWith(before) || !entry.endsWith(after) || entry.length < key.length) continue;
      const middle = entry.slice(before.length, entry.length - after.length);
      const filled = typeof target === "string" ? target.replaceAll("*", middle) : Object.fromEntries(Object.entries(target).map(([k, v]) => [k, typeof v === "string" ? v.replaceAll("*", middle) : v]));
      return sourceOf(pkg.dir, filled);
    }
    return undefined;
  };
  const resolveSpec = (from, spec) => {
    if (spec.startsWith("@surfaces-ui/")) return packageFile(spec);
    if (!spec.startsWith(".")) return undefined;
    // A code block of a page stands for a file of its own: what it imports beside itself is not in the repository.
    if (from.includes("#")) return undefined;
    // A script that imports a built package (`../packages/spec/dist/index.js`) uses the source it was built from.
    const base = path.posix.normalize(path.posix.join(path.posix.dirname(from), spec)).replace(/^(packages\/[^/]+)\/dist\//, "$1/src/");
    const stem = base.replace(/\.[cm]?jsx?$/, "");
    const tries = [base, ...[".ts", ".tsx", ".mts", ".mjs", ".js", ".jsx", ".d.ts", ".d.mts"].map((ext) => stem + ext), ...["/index.ts", "/index.tsx", "/index.js"].map((ext) => base + ext)];
    return tries.find((file) => known.has(file) && CODE.test(file));
  };

  const files = new Map();
  const words = new Map();
  for (const file of tracked) {
    if (file.startsWith(`${OUT}/`) || file.startsWith(`${REPORTS}/`)) continue;
    const place = areaOf(file);
    if (CODE.test(file)) {
      if (place.area !== "skip") files.set(file, parseModule(fs.readFileSync(path.join(root, file), "utf8"), file));
    } else if (/\.md$|^llms\.txt$/.test(file)) {
      const text = fs.readFileSync(path.join(root, file), "utf8");
      const note = /(?:^|\/)AGENTS\.md$/.test(file);
      if ((place.area === "doc" && !place.generated) || note) words.set(file, { note, words: codeWords(text) });
      if (place.area !== "doc") continue;
      // Each code block is a module of its own, named for the page it is on; so is an import written in a sentence.
      let index = 0;
      for (const block of codeBlocks(text)) {
        const lang = SCRIPT_LANGS.get(block.lang);
        if (lang) files.set(`${file}#${++index}`, parseModule(block.code, `block.${lang}`));
      }
      for (const statement of inlineImports(text, place.generated)) files.set(`${file}#${++index}`, parseModule(statement, "inline.ts"));
    }
  }
  return { files, words, packages, resolveSpec, known };
}

const pageOf = (file) => file.replace(/#\d+$/, "");

/** The components a catalog or a generated component page names, which an agent or a guide writes by name. */
function documentedComponents() {
  const names = new Map();
  for (const file of ["docs/catalog/catalog.json", "docs/catalog/site/catalog.json", "docs/catalog/app/catalog.json"]) {
    const full = path.join(root, file);
    if (!fs.existsSync(full)) continue;
    const catalog = JSON.parse(fs.readFileSync(full, "utf8"));
    for (const name of [...Object.keys(catalog.components ?? {}), ...Object.keys(catalog.functions ?? {})]) if (!names.has(name)) names.set(name, file);
  }
  const pages = path.join(root, "docs/components");
  for (const page of fs.existsSync(pages) ? fs.readdirSync(pages).sort() : []) {
    const name = page.replace(/\.md$/, "");
    if (page.endsWith(".md") && name !== "README" && !names.has(name)) names.set(name, `docs/components/${page}`);
  }
  return names;
}

const THEME_GUIDES = ["docs/styling.md", "docs/looks.md"];

function build() {
  const repository = readRepository();
  const { files, words, resolveSpec } = repository;
  const graph = moduleGraph(files, resolveSpec);
  // A package outside the stable thirteen that passes a name on has made it part of its own API. A stable package's
  // pass-ons are in its report, and are listed beside the name instead.
  const packageOf = (file) => areaOf(file).pkg;
  const passingCounts = (file, target) => packageOf(file) !== undefined && packageOf(file) !== packageOf(target) && !STABLE.includes(packageOf(file));
  const { uses, whole } = collectUses(files, resolveSpec, graph, passingCounts);
  const catalogNames = documentedComponents();
  const themeWords = THEME_GUIDES.map((file) => ({ file, words: words.get(file)?.words ?? new Set() }));

  const records = new Map();
  const passedOn = [];
  const edges = new Map();
  const unresolved = [];
  let recorded = 0;
  const edge = (from, to, value) => {
    if (!edges.has(from)) edges.set(from, []);
    edges.get(from).push({ to, value });
  };

  for (const dir of STABLE) {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "packages", dir, "package.json"), "utf8"));
    const points = entryPoints(pkg.exports).sort((a, b) => (a.entry === "." ? -1 : b.entry === "." ? 1 : byText(a.file, b.file)));
    for (const point of points) {
      const label = specifier(pkg.name, point.entry);
      const text = fs.readFileSync(path.join(root, REPORTS, dir, point.file), "utf8");
      const report = parseReport(text);
      // What API Extractor renamed: `import { X as X_2 }`, and `export { X_2 as X }` for a local.
      const imported = new Map();
      const renamed = new Map();
      for (const line of text.split("\n")) {
        const from = /^import (?:type )?\{ (.+) \} from '([^']+)';$/.exec(line);
        const out = /^export \{ ([\w$]+) as ([\w$]+) \}$/.exec(line);
        if (out) renamed.set(out[1], out[2]);
        if (!from) continue;
        for (const part of from[1].split(",").map((item) => item.trim())) {
          const [original, local = original] = part.split(/\s+as\s+/);
          imported.set(local, { spec: from[2], name: original });
        }
      }
      const idOf = new Map();
      for (const [key, item] of report) {
        if (!item.exported) continue;
        recorded++;
        const entry = key.includes(" ") ? key.slice(0, key.lastIndexOf(" ")) : label;
        const name = key.includes(" ") ? key.slice(key.lastIndexOf(" ") + 1) : key;
        const source = resolveSpec("", entry);
        const declared = source ? graph.declaredAt(source, name) : undefined;
        if (item.kind === "re-export" || declared?.external || (declared?.file && areaOf(declared.file).pkg !== dir)) {
          const origin = /^(\S+) from '([^']+)'$/.exec(item.text);
          passedOn.push({ package: dir, entry, name, from: origin?.[2] ?? declared?.external ?? `packages/${areaOf(declared.file).pkg}`, declaredAt: declared?.file ? `${declared.file}#${declared.name}` : undefined });
          continue;
        }
        if (!declared?.file) unresolved.push(`${entry} ${name}`);
        const id = declared?.file ? `${declared.file}#${declared.name}` : `${entry}#${name}`;
        idOf.set(key, id);
        const earlier = records.get(id);
        if (earlier) {
          if (!earlier.alsoAt.includes(entry)) earlier.alsoAt.push(entry);
          if (earlier.name !== name && !earlier.alsoNamed.includes(name)) earlier.alsoNamed.push(name);
          continue;
        }
        const kind = exportKind(name, item);
        const local = declared?.file ? files.get(declared.file)?.decls.get(declared.name) : undefined;
        records.set(id, {
          id,
          package: dir,
          entry,
          name,
          kind,
          file: declared?.file ?? null,
          doc: local?.doc ?? false,
          helper: looksLikeHelper(name, kind),
          literal: kind === "const" ? constantType(item.text).literal : undefined,
          alsoAt: [],
          alsoNamed: [],
        });
      }
      // The types each signature names, as edges between declarations.
      const target = (name) => {
        const plain = renamed.get(name) ?? name;
        if (idOf.has(plain)) return idOf.get(plain);
        const item = report.get(plain);
        if (item && item.kind !== "re-export") return `${label}~${plain}`;
        const origin = imported.get(name) ?? (item ? /^(\S+) from '([^']+)'$/.exec(item.text)?.slice(1, 3).reverse().reduce((spec, original) => ({ spec, name: original })) : undefined);
        if (!origin?.spec.startsWith("@surfaces-ui/")) return undefined;
        const source = resolveSpec("", origin.spec);
        const declared = source ? graph.declaredAt(source, origin.name) : undefined;
        return declared?.file ? `${declared.file}#${declared.name}` : undefined;
      };
      for (const [key, item] of report) {
        if (item.kind === "re-export" || key.includes(" ")) continue;
        const from = idOf.get(key) ?? `${label}~${key}`;
        const refs = signatureRefs(item.text);
        for (const name of refs.types) {
          const to = target(name);
          if (to && to !== from) edge(from, to, false);
        }
        for (const name of refs.values) {
          const to = target(name);
          if (to && to !== from) edge(from, to, true);
        }
      }
    }
  }

  for (const item of passedOn) {
    const record = item.declaredAt ? records.get(item.declaredAt) : undefined;
    if (record && !record.passedOnBy?.includes(item.entry)) record.passedOnBy = [...(record.passedOnBy ?? []), item.entry];
  }

  for (const record of records.values()) {
    const users = { A: [], B: [], C: [], D: [] };
    for (const use of uses.get(record.id) ?? []) {
      const level = classOfUse(record.package, pageOf(use.file));
      if (level && !users[level].includes(pageOf(use.file))) users[level].push(pageOf(use.file));
    }
    const why = [];
    if (record.package === "proto") why.push("a generated contract");
    if (record.package === "icons" && record.file && /^packages\/icons\/src\/(?:icons\/|named\.ts$)/.test(record.file)) why.push("an icon");
    if (["component", "function"].includes(record.kind) && catalogNames.has(record.name) && ["components", "chat", "spec", "runtime", "document"].includes(record.package)) why.push(`named by ${catalogNames.get(record.name)}`);
    if (record.package === "tokens") {
      const guide = themeWords.find((item) => item.words.has(record.name));
      if (guide) why.push(`named in ${guide.file}`);
    }
    if (users.A.length > 0) why.push(`imported in ${users.A[0]}`);
    record.class = why.length > 0 ? "A" : (CLASSES.find((level) => users[level]?.length > 0) ?? "E");
    record.direct = record.class;
    record.why = why;
    record.users = users;
    record.mentioned = [...words].filter(([, item]) => !item.note && item.words.has(record.name)).map(([file]) => file);
    record.noted = [...words].filter(([, item]) => item.note && item.words.has(record.name)).map(([file]) => file);
    record.whole = record.file ? [...(whole.get(record.file) ?? [])].filter((file) => file !== record.file).sort() : [];
  }
  liftBySignature(records, edges);

  const list = [...records.values()].sort((a, b) => STABLE.indexOf(a.package) - STABLE.indexOf(b.package) || byText(a.name, b.name) || byText(a.id, b.id));
  // What stands beside a name in its file: a helper among documented names is part of what they are.
  const beside = new Map();
  for (const record of list) {
    if (!record.file) continue;
    if (!beside.has(record.file)) beside.set(record.file, { A: 0, B: 0, C: 0, D: 0, E: 0 });
    beside.get(record.file)[record.class]++;
  }
  for (const record of list) record.beside = record.file ? beside.get(record.file) : undefined;
  return { list, passedOn, unresolved, recorded, records };
}

// ---- Writing the pages ----

const code = (text) => `\`${text}\``;
const short = (file) => file.replace(/^packages\//, "");
const sample = (items) => (items.length <= SAMPLE ? items.map(short).join(", ") : `${items.slice(0, SAMPLE).map(short).join(", ")} and ${items.length - SAMPLE} more`);

function countTable(rows, head) {
  const lines = [`| ${head} | A | B | C | D | E | All |`, "|---|---:|---:|---:|---:|---:|---:|"];
  const totals = [0, 0, 0, 0, 0];
  for (const [label, records] of rows) {
    if (records.length === 0) continue;
    const counts = CLASSES.map((level) => records.filter((record) => record.class === level).length);
    counts.forEach((count, index) => {
      totals[index] += count;
    });
    lines.push(`| ${label} | ${counts.join(" | ")} | ${records.length} |`);
  }
  lines.push(`| **All** | ${totals.map((count) => `**${count}**`).join(" | ")} | **${totals.reduce((a, b) => a + b, 0)}** |`);
  return lines;
}

/** Why a name with no use outside its package may still be meant for the people who install it. */
export function reasonsToKeep(record, nameOf = (id) => id) {
  const reasons = [];
  if (record.bySignature) reasons.push(`the signature of ${code(nameOf(record.neededBy))} uses it`);
  if (record.kind === "component" || record.kind === "hook") reasons.push(`a ${record.kind}: what it is for is the people who install the package`);
  if (record.mentioned?.length > 0) reasons.push(`written in ${sample(record.mentioned)}`);
  if (record.doc) reasons.push("has a doc comment");
  if (record.beside && record.beside.A + record.beside.B > 0) reasons.push(`its file also exports ${record.beside.A + record.beside.B} names of class A or B`);
  if (record.entry.split("/").length > 2) reasons.push(`${code(record.entry)} is its only home`);
  if (record.whole?.length > 0) reasons.push(`its file is also taken whole (import * or a lazy import) by ${sample(record.whole)}`);
  return reasons;
}

function packagePage(dir, records, passedOn, nameOf) {
  const lines = [`# Who uses each export of \`@surfaces-ui/${dir}\``, "", `Written ${DATED} by \`scripts/api-usage.mjs\`. ${TRIMMED.includes(dir) ? "This package has been through the clean-up: a name of class D or E below was kept on purpose, and what was removed and why each of these stays is in [api-stability.md](../../api-stability.md#no-longer-exported-in-0150)." : "A proposal input: nothing here has been removed."} How the classes are decided is in [README.md](README.md).`, ""];
  lines.push(...countTable(KINDS.map((kind) => [kind, records.filter((record) => record.kind === kind)]), "Kind"), "");
  const full = (level, title, intro, columns) => {
    const found = records.filter((record) => record.class === level);
    lines.push(`## ${title} (${found.length})`, "");
    if (found.length === 0) return void lines.push("None.", "");
    lines.push(intro, "", `| Name | Kind | Declared in | ${columns.map(([head]) => head).join(" | ")} |`, `|---|---|---|${columns.map(() => "---").join("|")}|`);
    for (const record of found) lines.push(`| ${code(record.name)}${record.bySignature ? " (by signature)" : ""} | ${record.helper ? "helper" : record.kind}${record.literal ? ", value in its type" : ""} | ${record.file ? code(short(record.file).replace(`${dir}/src/`, "")) : "not found"} | ${columns.map(([, cell]) => cell(record)).join(" | ")} |`);
    lines.push("");
  };
  const keep = (record) => reasonsToKeep(record, nameOf).join("; ") || "nothing found";
  full("E", "E: used nowhere", "No file but the one that declares each of these imports it.", [["Why it may still be meant as public", keep]]);
  full("D", "D: used only inside the package", "Every importer is a file of this package (its tests among them).", [
    ["Used by", (record) => (record.bySignature ? "" : sample(record.users.D.map((file) => file.replace(`packages/${dir}/src/`, ""))))],
    ["Why it may still be meant as public", keep],
  ]);
  full("C", "C: used only by apps, scripts and other packages' tests", "No guide and no other package's source imports these.", [
    ["Used by", (record) => (record.bySignature ? `the signature of ${code(nameOf(record.neededBy))}` : sample(record.users.C))],
    ["Why it may still be meant as public", keep],
  ]);
  for (const [level, title] of [
    ["B", "B: used by another package"],
    ["A", "A: documented"],
  ]) {
    const found = records.filter((record) => record.class === level);
    const direct = found.filter((record) => !record.bySignature);
    const lifted = found.filter((record) => record.bySignature);
    lines.push(`## ${title} (${found.length})`, "");
    if (found.length === 0) {
      lines.push("None.", "");
      continue;
    }
    if (dir === "proto") lines.push("Every name of the generated contracts is class A.", "");
    else if (direct.length > 0) lines.push(`${direct.length} directly: ${direct.map((record) => code(record.name)).join(", ")}`, "");
    if (lifted.length > 0) lines.push(`${lifted.length} by signature (a type that one of the names above, or a name of this class in another package, uses): ${lifted.map((record) => code(record.name)).join(", ")}`, "");
  }
  const through = passedOn.filter((item) => item.package === dir);
  if (through.length > 0) {
    lines.push(`## Passed on from another package (${through.length})`, "", "Not counted above: each is counted where it is declared.", "");
    const groups = new Map();
    for (const item of through) {
      const key = `${item.entry} from ${item.from}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item.name);
    }
    for (const [key, names] of [...groups].sort(([a], [b]) => byText(a, b))) lines.push(`- ${code(key.split(" from ")[0])} passes on ${names.length} from ${code(key.split(" from ")[1])}: ${names.sort().map(code).join(", ")}`);
    lines.push("");
  }
  return `${lines.join("\n").trimEnd()}\n`;
}

function folderOf(record) {
  const inside = record.file?.replace(`packages/${record.package}/src/`, "") ?? "";
  return inside.includes("/") ? inside.split("/")[0] : "(top level)";
}

function readme(result) {
  const { list, passedOn, recorded, unresolved } = result;
  const of = (dir) => list.filter((record) => record.package === dir);
  const lines = ["# Who uses each export of the stable packages", ""];
  lines.push(
    `Written ${DATED} by \`node scripts/api-usage.mjs\`, from the recorded API in [\`api/\`](../../../api) and the source. A proposal input for item 6 of [api-cleanups-before-1.0.md](../api-cleanups-before-1.0.md): ${TRIMMED.map((name) => `\`${name}\``).join(", ")} have been through it ([what was removed](../../api-stability.md#no-longer-exported-in-0150)), nothing has been removed from the others, and a name with no use here may still be meant for the people who install the package. The same data is in [usage.json](usage.json).`,
    "",
  );
  const lifted = list.filter((record) => record.bySignature).length;
  lines.push(
    `The 31 entry points record ${recorded} names. ${passedOn.length} of them are another package's names passed on, and ${recorded - passedOn.length - list.length} are a second home of a name in its own package; that leaves **${list.length} declared names**, each counted once at the package and entry point that declare it. ${lifted} of them are types whose class comes from a signature that uses them.`,
    "",
  );
  lines.push("## The result", "", "| Class | What it means |", "|---|---|");
  lines.push("| A | Documented: imported in a guide, a published recipe, the `create-surfaces` template or a plugin; or a catalog component, a contract, an icon, a theme name the styling guides give |");
  lines.push("| B | Imported by another package, outside its tests |", "| C | Imported only by an app, a script or another package's tests |", "| D | Imported only by other files of its own package, its tests among them |", "| E | Imported by nothing |", "");
  lines.push(...countTable(STABLE.map((dir) => [`[\`${dir}\`](${dir}.md)`, of(dir)]), "Package"), "");
  lines.push(...countTable(KINDS.map((kind) => [kind, list.filter((record) => record.kind === kind)]), "Kind, all packages"), "");
  const helpers = list.filter((record) => record.helper);
  lines.push(`Of the ${helpers.length} lower-case functions that are not hooks, ${helpers.filter((record) => record.class === "D" || record.class === "E").length} are class D or E, and ${helpers.filter((record) => (record.class === "D" || record.class === "E") && !record.doc).length} of those have no doc comment: nearly every helper has one, so a doc comment does not tell a public name from an internal one here. ${list.filter((record) => record.literal).length} constants carry their value in their type (a literal, or a tuple or object of literals), ${list.filter((record) => record.literal && (record.class === "D" || record.class === "E")).length} of them class D or E.`, "");

  lines.push("## What each rule would remove", "", "Strict keeps A and B. Middle also keeps C. Lenient removes only E. A type that a kept name's signature uses is kept with it under every rule, since it already has that name's class.", "");
  lines.push("| Package | Names | Strict removes | Middle removes | Lenient removes |", "|---|---:|---:|---:|---:|");
  for (const dir of STABLE) {
    const counts = ruleCounts(of(dir).map((record) => record.class));
    lines.push(`| \`${dir}\` | ${counts.total} | ${counts.strict.removed} | ${counts.middle.removed} | ${counts.lenient.removed} |`);
  }
  const all = ruleCounts(list.map((record) => record.class));
  lines.push(`| **All** | **${all.total}** | **${all.strict.removed}** | **${all.middle.removed}** | **${all.lenient.removed}** |`, "");

  lines.push("## Each package, by kind", "");
  for (const dir of STABLE) {
    lines.push(`### \`${dir}\``, "", ...countTable(KINDS.map((kind) => [kind, of(dir).filter((record) => record.kind === kind)]), "Kind"), "");
  }

  lines.push("## Each entry point", "", "A name is counted at the first entry point that exports it, the package's index before any other. An entry point with no row holds only names that the index has too.", "");
  const entries = [...new Set(list.map((record) => record.entry))].sort((a, b) => STABLE.indexOf(a.split("/")[1]) - STABLE.indexOf(b.split("/")[1]) || byText(a, b));
  lines.push(...countTable(entries.map((entry) => [code(entry), list.filter((record) => record.entry === entry)]), "Entry point"), "");

  lines.push("## `components`, by folder", "", "The names of class D and E in each folder of `packages/components/src`, and how many of them are lower-case helper functions.", "");
  lines.push("| Folder | Names | D | E | D and E helpers | Share D or E |", "|---|---:|---:|---:|---:|---:|");
  const folders = new Map();
  for (const record of of("components")) {
    const folder = folderOf(record);
    if (!folders.has(folder)) folders.set(folder, []);
    folders.get(folder).push(record);
  }
  for (const [folder, records] of [...folders].sort(([a], [b]) => byText(a, b))) {
    const d = records.filter((record) => record.class === "D").length;
    const e = records.filter((record) => record.class === "E").length;
    const helper = records.filter((record) => record.helper && (record.class === "D" || record.class === "E")).length;
    lines.push(`| \`${folder}\` | ${records.length} | ${d} | ${e} | ${helper} | ${Math.round(((d + e) / records.length) * 100)}% |`);
  }
  lines.push("");

  lines.push(
    "## How the classes were decided",
    "",
    "1. **The names** are the exports in `api/<package>/<entry>.api.md`, read with the parser of `scripts/api-report.mjs`. A name that two entry points of a package export is counted once, at the package's index if it is there. A name passed on from another package is counted where it is declared and listed on the passing package's page.",
    "2. **The uses** come from parsing every tracked `.ts`, `.tsx`, `.js` and `.mjs` file, and every TypeScript or JavaScript code block of the hand-written pages, with the TypeScript parser. Each `import { a as b }`, `import type`, `ns.a` after `import * as ns`, `const { a } = await import()` and `import(\"x\").a` is followed through the files that pass it on (`export { a } from`, `export *`, the entry points of a package's `exports` map) to the file that declares the name. A file that only passes a name on does not use it. No use is found by searching for a name as text; the only matches by name are the ones step 4 lists.",
    "3. **Who is asking decides the class.** A: a page under `docs/` (but not `docs/plans`), the root `README.md`, `llms.txt`, a package's `README.md`, the template of `create-surfaces`, anything under `plugins/`. An import counts in a code block or as a whole statement between backticks; on the generated pages of `docs/catalog` and `docs/components` so does their fixed wording, \"`siteMarkup` from `@surfaces-ui/spec/react`\". `docs/recipes` counts, since it is the recipes' source as people copy it; the rest of `apps/recipes` is class C. B: a file of another package that is not a test, or a package outside the stable thirteen that passes the name on by name (`export { a } from`), since it has made the name part of its own API. C: an app, a script, another package's test (a script that imports a built package, `../packages/spec/dist/index.js`, uses the source it was built from). The code kept as evidence under `docs/plans` is not counted. D: another file of the same package. A use by the declaring file itself counts for nothing.",
    "4. **Also A, by what they are:** every name of `proto`; every icon (`packages/icons/src/icons` and `named.ts`); a component or function whose name is a component or function of a generated catalog (`docs/catalog/**/catalog.json`) or has a page in `docs/components`; a name of `tokens` that `docs/styling.md` or `docs/looks.md` writes as code.",
    "5. **Types follow the names that need them.** For each recorded signature, the types it names are read with the parser (type references, `extends`, `typeof`). A type, interface, enum or class reached from the signature of a class A name becomes A (by signature), through as many steps as it takes and through types that are used but not exported; then the same for B, C and D. So a props type has at least the class of its component, and a rule that keeps a name keeps what a person needs to call it.",
    "6. **Beside each name:** its kind (a capitalised function that returns JSX is a component, `useX` a hook, a constant of function type a function), the file that declares it, whether the declaration has a `/** */` comment, whether it is a lower-case function that is not a hook (\"helper\"), and for a constant whether its value is written in its type.",
    "",
    "## Checked by hand",
    "",
    "Two samples of 30 names, six of each class, drawn at random outside `proto` and the icons, were each compared with a word search of the repository (`git grep -w`). All 60 had the class the search gives by the rules above. A second check compared every class D and E name with a word search outside its package, and found three kinds of use that were being missed, each since fixed: a script that imports a built package by path (`scripts/generate-docs.mjs`), a package outside the stable thirteen that passes a name on (`page`, `agent`, `next`, `state`), and the generated catalog pages' wording for `siteMarkup`. Nine names changed class. The other hits of that search were words that are not the export: a local variable, a property, a string, a type of the same name declared elsewhere.",
    "",
    "## Blind spots",
    "",
    "- **The users of a library are not in this repository.** \"Used nowhere here\" is weak evidence about a component or a hook and stronger evidence about a lower-case helper with no doc comment. The pages give, for each D and E name, what suggests it is meant as public.",
    "- **A name written in a guide without an import** (a JSX example, a sentence) does not make class A. Each D and E name says where a hand-written page writes it as code (\"written in\"); that match is by word and can be a different thing with the same name.",
    "- **Catalog components are matched by name.** A catalog entry such as `Text` is class A wherever a component of that name is exported, and a component the catalog draws under another name is not found this way.",
    "- **Whole-module uses.** `import * as x` passed on as a value, `React.lazy(() => import())` and `vi.importActual` use a module without naming what they take. They are not counted; a D or E name whose file is used this way says so.",
    "- **Class members and object properties are not followed.** A method reached through an instance, or a function reached as a property of an exported object, is a use of the class or the object only.",
    "- **Uses by the declaring file do not count,** so a type that only its own file's exported functions use is E unless a signature lifts it.",
    "- **Type positions that are inferred.** A value typed by inference from a call (`const x = make()`) uses the return type without importing it; only the signature rule sees that, and only for recorded signatures.",
    "- **Strings are not code.** A component named in a JSON document, a template string or generated source (the code that `appComponentCode` writes) is not a use.",
    "- **The reports must be current.** The names come from `api/`, the uses from the source; if `pnpm api:update` has not been run since an export changed, the two disagree. " + (unresolved.length === 0 ? "Every recorded name was found in the source." : `${unresolved.length} recorded names were not found in the source: ${unresolved.map(code).join(", ")}.`),
    "",
  );
  return `${lines.join("\n").trimEnd()}\n`;
}

function output(result) {
  const { list, passedOn, records } = result;
  const nameOf = (id) => records.get(id)?.name ?? id.slice(id.lastIndexOf("~") + 1).replace(/^.*#/, "");
  const written = new Map();
  written.set("README.md", readme(result));
  for (const dir of STABLE) written.set(`${dir}.md`, packagePage(dir, list.filter((record) => record.package === dir), passedOn, nameOf));
  const json = {
    about: "Who uses each export of the stable packages. Written by scripts/api-usage.mjs; see README.md beside this file.",
    dated: DATED,
    classes: { A: "documented", B: "used by another package", C: "used only by apps, scripts and other packages' tests", D: "used only inside its own package", E: "used nowhere" },
    totals: Object.fromEntries(STABLE.map((dir) => [dir, Object.fromEntries(CLASSES.map((level) => [level, list.filter((record) => record.package === dir && record.class === level).length]))])),
    names: list.map((record) => ({
      package: record.package,
      entry: record.entry,
      name: record.name,
      kind: record.kind,
      class: record.class,
      ...(record.bySignature ? { bySignature: true, neededBy: nameOf(record.neededBy), classWithoutSignature: record.direct } : {}),
      file: record.file,
      docComment: record.doc,
      ...(record.helper ? { helper: true } : {}),
      ...(record.literal === undefined ? {} : { valueInType: record.literal }),
      ...(record.why.length > 0 ? { documentedBy: record.why } : {}),
      users: Object.fromEntries(Object.entries({ docs: record.users.A, packages: record.users.B, appsAndTests: record.users.C, ownPackage: record.users.D }).filter(([, files]) => files.length > 0).map(([key, files]) => [key, { count: files.length, first: files.slice(0, SAMPLE) }])),
      ...(record.alsoAt.length > 0 ? { alsoAt: record.alsoAt } : {}),
      ...(record.alsoNamed.length > 0 ? { alsoNamed: record.alsoNamed } : {}),
      ...(record.passedOnBy ? { alsoReachableThrough: record.passedOnBy } : {}),
      ...(record.mentioned.length > 0 ? { writtenIn: record.mentioned.slice(0, SAMPLE) } : {}),
      ...(record.whole.length > 0 ? { fileTakenWholeBy: record.whole.slice(0, SAMPLE) } : {}),
    })),
    passedOn: passedOn.map(({ package: dir, entry, name, from }) => ({ package: dir, entry, name, from })),
  };
  written.set("usage.json", `${JSON.stringify(json, null, 1)}\n`);
  return written;
}

function main() {
  const args = process.argv.slice(2);
  const unknown = args.find((arg) => arg !== "--check");
  if (unknown) {
    console.error(`Unknown option ${unknown}. Use --check to compare with the files in ${OUT}, or nothing to write them.`);
    process.exit(2);
  }
  const result = build();
  const written = output(result);
  const dir = path.join(root, OUT);
  if (args.includes("--check")) {
    const stale = [...written].filter(([file, text]) => !fs.existsSync(path.join(dir, file)) || fs.readFileSync(path.join(dir, file), "utf8") !== text).map(([file]) => file);
    if (stale.length > 0) {
      console.error(`${OUT}: ${stale.join(", ")} would change. Run node scripts/api-usage.mjs.`);
      process.exit(1);
    }
    console.log(`${OUT}: current.`);
    return;
  }
  fs.mkdirSync(dir, { recursive: true });
  for (const [file, text] of written) fs.writeFileSync(path.join(dir, file), text);
  const counts = CLASSES.map((level) => `${level} ${result.list.filter((record) => record.class === level).length}`).join(", ");
  console.log(`${OUT}: ${written.size} files. ${result.list.length} declared names (${result.recorded} recorded, ${result.passedOn.length} passed on): ${counts}.`);
  if (result.unresolved.length > 0) console.log(`Not found in the source: ${result.unresolved.join(", ")}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) main();
