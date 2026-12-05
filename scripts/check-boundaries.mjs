// Enforces the rule that the UI layer works with the data layer removed:
// UI packages may not depend on, or import, any data-layer package.
import fs from "node:fs";
import path from "node:path";

const UI = ["tokens", "icons", "components", "data", "proto", "agent", "chat", "document", "runtime", "spec", "state", "app", "seeds", "trace", "devtools", "next"];
const FORBIDDEN = [
  /^@surfaces-ui\/(sql|engine|engine-.*|datasource-.*|dev-server|client-connect|discovery|pipelines|embedder-.*)$/,
  /^@huggingface\//,
  /^@connectrpc\//,
  /^@apache-arrow\/adbc/,
  /^@duckdb\//,
  /^@polyglot-sql\//,
  /^teradatasql$/,
];
const forbidden = (name) => FORBIDDEN.some((rule) => rule.test(name));
// Packages a team with its own component library installs: each may import only what is listed, so neither React
// (for document) nor our components can come back in. See docs/plans/package-split.md.
const ONLY = {
  document: { allowed: ["zod", "@surfaces-ui/tokens"], why: "@surfaces-ui/document is documents and their checks: no React, and no package of ours but tokens" },
  runtime: { allowed: ["react", "@surfaces-ui/document", "@surfaces-ui/tokens", "@surfaces-ui/trace"], why: "@surfaces-ui/runtime draws with the host's components: never ours, and never data, an engine or sql" },
};
const problems = [];

function sources(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "gen" ? [] : sources(full);
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  });
}

for (const name of UI) {
  const dir = path.join("packages", name);
  if (!fs.existsSync(dir)) continue;
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
  for (const field of ["dependencies", "peerDependencies", "optionalDependencies"]) {
    for (const dep of Object.keys(pkg[field] ?? {})) {
      if (forbidden(dep)) problems.push(`${pkg.name} lists ${dep} in ${field}`);
      if (ONLY[name] && !ONLY[name].allowed.includes(dep)) problems.push(`${pkg.name} lists ${dep} in ${field} (${ONLY[name].why})`);
    }
  }
  for (const file of sources(path.join(dir, "src"))) {
    if (/\.test\.tsx?$/.test(file)) continue;
    const text = fs.readFileSync(file, "utf8");
    for (const match of text.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) {
      const spec = match[1].startsWith("@") ? match[1].split("/").slice(0, 2).join("/") : match[1].split("/")[0];
      if (forbidden(spec)) problems.push(`${file} imports ${match[1]}`);
      // The operation handler is a server's: a page reaches operations through the `Operations` interface only.
      if (match[1] === "@surfaces-ui/data/server") problems.push(`${file} imports ${match[1]} (the server's side of data: UI packages never run operations themselves)`);
      // The conformance suite is for a team's own tests and scripts: nothing a page loads may pull it in.
      if (match[1] === "@surfaces-ui/data/conformance" || (name === "data" && /(^|\/)conformance(\/|$)/.test(match[1]) && !file.includes(`${path.sep}conformance${path.sep}`)))
        problems.push(`${file} imports ${match[1]} (the conformance suite: UI packages use it only in their tests)`);
      if (ONLY[name] && !match[1].startsWith(".") && !ONLY[name].allowed.includes(spec)) problems.push(`${file} imports ${match[1]} (${ONLY[name].why})`);
    }
  }
}

if (problems.length > 0) {
  console.error("Package boundaries broken (UI packages must not depend on the data layer; document and runtime import only what they list):\n  " + problems.join("\n  "));
  process.exit(1);
}
console.log(`Boundary check passed for: ${UI.filter((n) => fs.existsSync(path.join("packages", n))).join(", ")}`);
