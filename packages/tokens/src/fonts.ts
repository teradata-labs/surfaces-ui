/**
 * The typefaces a theme may name. Each is open source (OFL or Apache), has the weights a title needs, and is served
 * by jsDelivr from a Fontsource package at an exact version. No font file is part of this repository: a page that
 * names a typeface loads its Latin subset at run time (`fontFaceCss`), and reads in a matched fallback stack until
 * the file arrives, or for good where it cannot.
 */

export const TYPEFACES = [
  "Inter",
  "Archivo",
  "Figtree",
  "Hanken Grotesk",
  "IBM Plex Sans",
  "Manrope",
  "Space Grotesk",
  "Barlow Condensed",
  "Saira Condensed",
  "Big Shoulders Display",
  "Source Serif 4",
  "Fraunces",
  "Newsreader",
  "JetBrains Mono",
] as const;
export type Typeface = (typeof TYPEFACES)[number];

/** A single name sets titles and text; an object sets either one. */
export type TypefaceChoice = Typeface | { display?: Typeface; body?: Typeface };

/** The typefaces a theme carries: left out, a part is the theme's `font`. */
export interface Typefaces {
  display?: Typeface;
  body?: Typeface;
}

interface Face {
  /** The npm package, version and the file name each weight is in. */
  pkg: string;
  version: string;
  /** Variable faces: the file and the weight range it covers. Static ones: a file for each weight. */
  files: { weight: number | [number, number]; file: string }[];
  /** What a page reads in until the file is here: a stack that sits close to the face in width and colour. */
  fallback: string;
  /** Weight and letter spacing for titles and big figures in this face. */
  display: { weight: number; tracking: string; smallSize?: number; smallTracking?: string };
}

const SANS = '"Segoe UI", system-ui, -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif';
const HELV = `"Helvetica Neue", ${SANS}`;
const AVENIR = `"Avenir Next", Avenir, ${SANS}`;
const SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif';
const NARROW = '"Arial Narrow", "Roboto Condensed", "Helvetica Neue", Arial, sans-serif';
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

// One row a face: its Fontsource version, the weights it comes in (a range for a variable face, or each weight a file
// has for a static one), the fallback stack, and the weight and letter spacing of its titles. Its package and files are
// named after it: "Source Serif 4" is `source-serif-4`, a variable face is in `@fontsource-variable`, a static one in `@fontsource`.
// Condensed faces read small and tight at heading sizes (chart and card titles, step names): they take a size factor and
// a little tracking there (`smallSize`, `smallTracking`), which the heading rules read as `--sf-heading-size` and `--sf-heading-tracking`.
const CONDENSED = { smallSize: 1.14, smallTracking: "0.02em" };
const ROWS: [Typeface, string, number[], string, number, string, typeof CONDENSED?][] = [
  ["Inter", "5.3.2", [100, 900], SANS, 700, "-0.022em"],
  ["Archivo", "5.3.1", [100, 900], HELV, 700, "-0.02em"],
  ["Figtree", "5.3.1", [300, 900], AVENIR, 700, "-0.02em"],
  ["Hanken Grotesk", "5.3.1", [100, 900], HELV, 700, "-0.02em"],
  ["IBM Plex Sans", "5.3.1", [100, 700], HELV, 700, "-0.015em"],
  ["Manrope", "5.3.2", [200, 800], AVENIR, 800, "-0.025em"],
  ["Space Grotesk", "5.3.1", [300, 700], AVENIR, 700, "-0.025em"],
  ["Barlow Condensed", "5.3.1", [400, 500, 600, 700, 800], NARROW, 700, "0.005em", CONDENSED],
  ["Saira Condensed", "5.3.1", [400, 500, 600, 700, 800], NARROW, 700, "0.005em", CONDENSED],
  ["Big Shoulders Display", "5.3.1", [100, 900], `"Franklin Gothic Medium", ${NARROW}`, 800, "0em", { smallSize: 1.1, smallTracking: "0.015em" }],
  ["Source Serif 4", "5.3.2", [200, 900], SERIF, 700, "-0.02em"],
  ["Fraunces", "5.3.2", [100, 900], SERIF, 700, "-0.025em"],
  ["Newsreader", "5.3.1", [200, 800], SERIF, 700, "-0.02em"],
  ["JetBrains Mono", "5.3.1", [100, 800], MONO, 700, "-0.02em"],
];

const FACES = Object.fromEntries(
  ROWS.map(([name, version, weights, fallback, weight, tracking, small]) => {
    const id = name.toLowerCase().replaceAll(" ", "-");
    const range = weights.length === 2;
    const files = range ? [{ weight: weights as [number, number], file: `${id}-latin-wght-normal.woff2` }] : weights.map((w) => ({ weight: w, file: `${id}-latin-${w}-normal.woff2` }));
    return [name, { pkg: `@fontsource${range ? "-variable" : ""}/${id}`, version, files, fallback, display: { weight, tracking, ...small } }];
  }),
) as Record<Typeface, Face>;

/** A typeface by name, ignoring case; undefined for a name that is not on the list. */
export function typefaceNamed(name: unknown): Typeface | undefined {
  if (typeof name !== "string") return undefined;
  const wanted = name.trim().toLowerCase();
  return TYPEFACES.find((t) => t.toLowerCase() === wanted);
}

/** The name the font file is declared under, so a host's own copy of the same family is never replaced by it. */
const familyName = (face: Typeface) => `Surfaces ${face}`;

/** The font stack for a typeface: the loaded file, the same family if the reader has it, then the matched fallback. */
export function typefaceStack(face: Typeface): string {
  return `"${familyName(face)}", "${face}", ${FACES[face].fallback}`;
}

/** Weight and letter spacing a typeface wants for titles and big figures, and (for a condensed face) the size factor and tracking of small headings. */
export function typefaceDisplay(face: Typeface): { weight: number; tracking: string; smallSize?: number; smallTracking?: string } {
  return FACES[face].display;
}

/** Where font files come from: jsDelivr, or the host's own copy of the same files under `base`. */
export type FontSource = "cdn" | { base: string };

/** What a host passes to take font loading on or off. `false` loads nothing. */
export type FontLoading = FontSource | false;

/** The file's address. On the CDN it is the package at its exact version; under a host's `base` it is the file name alone. */
export function fontUrl(face: Typeface, file: string, source: FontSource): string {
  if (source === "cdn") return `https://cdn.jsdelivr.net/npm/${FACES[face].pkg}@${FACES[face].version}/files/${file}`;
  return `${source.base.replace(/\/+$/, "")}/${file}`;
}

/** Every file a typeface loads, by address, for a host that copies them or a test that checks them. */
export function fontFiles(face: Typeface, source: FontSource = "cdn"): { weight: number | [number, number]; file: string; url: string }[] {
  return FACES[face].files.map((f) => ({ ...f, url: fontUrl(face, f.file, source) }));
}

/** The latin subset Fontsource declares each file for. Other characters come from the fallback stack. */
const LATIN =
  "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";

/** The `@font-face` rules for one typeface: swapped in when the file arrives, and nothing is waited for. */
export function fontFaceCss(face: Typeface, source: FontSource): string {
  return FACES[face].files
    .map(({ weight, file }) => {
      const w = Array.isArray(weight) ? `${weight[0]} ${weight[1]}` : String(weight);
      return `@font-face{font-family:"${familyName(face)}";font-style:normal;font-display:swap;font-weight:${w};src:url("${fontUrl(face, file, source)}") format("woff2");unicode-range:${LATIN}}`;
    })
    .join("\n");
}

/** The typefaces a theme names, each once. */
export function typefacesOf(typeface: Typefaces | undefined): Typeface[] {
  const named = [typeface?.display, typeface?.body].filter((t): t is Typeface => t !== undefined);
  return [...new Set(named)];
}

/** The rules for each typeface a theme names, each under a key that is the same for the same family from the same place. Empty when loading is off or the theme names none. */
export function themeFontFaces(typeface: Typefaces | undefined, loading: FontLoading): { key: string; css: string }[] {
  if (!loading) return [];
  return typefacesOf(typeface).map((face) => ({ key: `${face}|${loading === "cdn" ? "cdn" : loading.base}`, css: fontFaceCss(face, loading) }));
}

/** The rules for every typeface a theme names, as one text. */
export function themeFontCss(typeface: Typefaces | undefined, loading: FontLoading): string {
  return themeFontFaces(typeface, loading)
    .map((face) => face.css)
    .join("\n");
}

/** Reads a typeface choice (a name or `{ display, body }`) into the shape a theme carries; a part that is not on the list is left out. */
export function parseTypefaces(input: unknown): { typeface: Typefaces; problems: string[] } {
  const problems: string[] = [];
  const typeface: Typefaces = {};
  const pick = (value: unknown, part: "display" | "body" | "both") => {
    const found = typefaceNamed(value);
    if (!found) problems.push(`${part === "both" ? "The typeface" : `The ${part} typeface`} must be one of ${TYPEFACES.join(", ")}.`);
    return found;
  };
  if (typeof input === "string") {
    const found = pick(input, "both");
    if (found) {
      typeface.display = found;
      typeface.body = found;
    }
  } else if (typeof input === "object" && input !== null && !Array.isArray(input)) {
    const record = input as Record<string, unknown>;
    for (const part of ["display", "body"] as const) {
      if (record[part] === undefined) continue;
      const found = pick(record[part], part);
      if (found) typeface[part] = found;
    }
    for (const key of Object.keys(record)) if (key !== "display" && key !== "body") problems.push(`The typeface has no part called ${key}; use display and body.`);
  } else problems.push(`The typeface must be a name from the list (${TYPEFACES.join(", ")}) or an object with display and body.`);
  return { typeface, problems };
}
