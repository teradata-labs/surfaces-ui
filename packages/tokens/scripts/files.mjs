// Writes the theme files other tools read, from the built package, so they are always the theme as it is:
// dist/css/<preset>.css for each preset, dist/tailwind.css, dist/shadcn.css and dist/tokens/<preset>.json.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { designTokens, presets, shadcnCss, tailwindCss, themeCss, themeFileName } from "../dist/index.js";

const dist = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
mkdirSync(join(dist, "css"), { recursive: true });
mkdirSync(join(dist, "tokens"), { recursive: true });
for (const preset of presets) {
  const name = themeFileName(preset);
  writeFileSync(join(dist, "css", `${name}.css`), `/* Surfaces UI theme "${preset.name}": @surfaces-ui/tokens/css/${name}.css. Generated; do not edit. */\n${themeCss(preset)}\n`);
  writeFileSync(join(dist, "tokens", `${name}.json`), `${JSON.stringify(designTokens(preset), null, 2)}\n`);
}
writeFileSync(join(dist, "tailwind.css"), tailwindCss());
writeFileSync(join(dist, "shadcn.css"), shadcnCss());
