#!/usr/bin/env node
// Writes the two stylesheets a consumer can import, both minified:
// - dist/styles.css: the library's styles as they are. Its class selectors
//   beat a host's element selectors, so a page's own resets cannot undo them.
// - dist/styles.layer.css: the same styles inside `@layer surfaces`, so any
//   style the app writes outside a layer wins without fighting specificity.
//   An app with layers of its own (Tailwind) names the order:
//   `@layer theme, base, surfaces, components, utilities;`
import fs from "node:fs";
import path from "node:path";
import { transform } from "lightningcss";

export const LAYER = "surfaces";

/** The styles inside one named layer. Refuses text a layer block cannot hold. */
export function layered(css, layer = LAYER) {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const outside = /^\s*@(import|charset|namespace)\b/m.exec(bare);
  if (outside) throw new Error(`styles.css has @${outside[1]}, which cannot go inside @layer ${layer}; move it out of the stylesheet.`);
  return `/* Surfaces UI styles inside @layer ${layer}: styles your app writes outside a layer win. */\n@layer ${layer} {\n${css}\n}\n`;
}

// The oldest browsers the minifier writes for. It drops a vendor prefix these do not need and adds one they do, so
// Safari before 18 keeps `-webkit-backdrop-filter`. Without targets it would write for the newest browsers only.
const version = (major, minor = 0) => (major << 16) | (minor << 8);
export const TARGETS = { chrome: version(111), edge: version(111), firefox: version(113), safari: version(16, 4), ios_saf: version(16, 4) };

/** The same styles without comments or spare whitespace. Throws on CSS that does not parse, so a broken file is never written. */
export function minified(css) {
  const { code } = transform({ filename: "styles.css", code: Buffer.from(css), minify: true, targets: TARGETS });
  return `${code}\n`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const here = path.resolve(path.dirname(process.argv[1]), "..");
  const css = fs.readFileSync(path.join(here, "src", "styles.css"), "utf8");
  fs.mkdirSync(path.join(here, "dist"), { recursive: true });
  fs.writeFileSync(path.join(here, "dist", "styles.css"), minified(css));
  fs.writeFileSync(path.join(here, "dist", "styles.layer.css"), minified(layered(css)));
}
