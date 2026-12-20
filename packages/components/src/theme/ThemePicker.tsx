import {
  type Density,
  type FontChoice,
  type FontFaceSource,
  type Mode,
  type Palette,
  type Theme,
  type Typeface,
  DENSITIES,
  FONTS,
  MAX_FONT_FACES,
  MODES,
  RADIUS_MAX,
  RADIUS_MIN,
  SERIES_ORDERS,
  SERIES_ORDER_NAMES,
  type SeriesOrderName,
  chartColors,
  checkSeries,
  checkTheme,
  designTokens,
  ensureContrast,
  parseFontFace,
  parseFontFamily,
  presets as builtInPresets,
  readableOn,
  resolveColors,
  seriesOrderOf,
  themeCss,
  themeFileName,
  themesEqual,
  withAccent,
  withCharts,
} from "@surfaces-ui/tokens";
import { useEffect, useId, useState } from "react";
import { Button } from "../controls/Button.js";
import { TextField } from "../controls/Fields.js";
import { CodeBlock } from "../text/Markdown.js";
import { fontAllowed, useTheme } from "./ThemeProvider.js";

/** The forms a theme can be taken away in. */
export const THEME_EXPORTS = ["json", "css", "tokens"] as const;
export type ThemeExport = (typeof THEME_EXPORTS)[number];

export interface ThemePickerProps {
  /** Themes offered as one-click choices. Defaults to the built-in presets, then the ThemeProvider's own `themes`. */
  presets?: readonly Theme[];
  /** Hide controls a product does not want to expose. */
  hide?: Array<"mode" | "presets" | "name" | "accent" | "palette" | "charts" | "radius" | "font" | "typeface" | "fonts" | "density" | "contrast">;
  /**
   * "basic" (the default): what a person chooses for themselves, a preset, the accent, chart colours, corners, a
   * font and density. "full": everything a theme holds, for someone making a theme to hand on: its name, the
   * page, panel and text colours of each mode, fonts for headings and code and the files to load, and more
   * contrast. Use it with `exports`, so what is exported is all the theme a designer meant.
   */
  level?: "basic" | "full";
  /**
   * Let a person take the theme away: as theme JSON (to keep, or to give to `surfaces-tokens`), as CSS variables
   * for a page without React, or as design tokens for Figma and Style Dictionary. Each can be copied or downloaded,
   * under the theme's checks. Off unless named: most people choose a look and never want its code.
   */
  exports?: readonly ThemeExport[];
  className?: string;
}

const MODE_LABEL: Record<Mode, string> = { system: "System", light: "Light", dark: "Dark" };
const FONT_LABEL: Record<FontChoice, string> = {
  system: "Sans",
  rounded: "Rounded",
  serif: "Serif",
  mono: "Mono",
};
const DENSITY_LABEL: Record<Density, string> = { comfortable: "Comfortable", compact: "Compact" };
const EXPORT_LABEL: Record<ThemeExport, string> = { json: "Theme JSON", css: "CSS", tokens: "Design tokens" };
const EXPORT_FILE: Record<ThemeExport, { suffix: string; type: string; language: string }> = {
  json: { suffix: ".theme.json", type: "application/json", language: "json" },
  css: { suffix: ".css", type: "text/css", language: "css" },
  tokens: { suffix: ".tokens.json", type: "application/json", language: "json" },
};

/** A theme in one of the forms it can be taken away in. */
export function themeExportText(theme: Theme, format: ThemeExport): string {
  if (format === "css") return `/* Surfaces UI theme "${theme.name}". */\n${themeCss(theme)}\n`;
  return `${JSON.stringify(format === "json" ? theme : designTokens(theme), null, 2)}\n`;
}

/** Edits a theme. Given by the picker, so an edit to a preset makes a "Custom" theme and a theme's own name is kept. */
type Edit = (next: Theme) => void;

/** The theme with part of its typeface changed; a part set to undefined is taken out, and an empty typeface with it. */
function withTypeface(theme: Theme, change: Partial<Typeface>): Theme {
  const merged: Typeface = { ...theme.typeface, ...change };
  for (const key of Object.keys(merged) as (keyof Typeface)[]) {
    if (merged[key] === undefined || (key === "faces" && merged.faces?.length === 0)) delete merged[key];
  }
  const { typeface: _, ...without } = theme;
  return Object.keys(merged).length ? { ...without, typeface: merged } : without;
}

const FONT_LIST_ERROR = 'Use font names and commas only, such as "Acme Sans", Inter.';

/**
 * One of the theme's own font lists, typed as a CSS font-family list. The font style chosen above stays as its
 * fallback, so a font that is not installed or loaded shows in that style.
 */
function FontListField({ part, label, help, placeholder, edit }: { part: "body" | "heading" | "code"; label: string; help: string; placeholder: string; edit: Edit }) {
  const { theme } = useTheme();
  const current = theme.typeface?.[part] ?? "";
  const [draft, setDraft] = useState(current);
  const [error, setError] = useState<string>();
  // A preset chosen elsewhere replaces what is in the box, unless the box already says the same.
  useEffect(() => {
    setDraft((typed) => (typed.trim().replace(/\s+/g, " ") === current ? typed : current));
    setError(undefined);
  }, [current]);
  const change = (value: string) => {
    setDraft(value);
    if (value.trim() === "") {
      setError(undefined);
      if (current) edit(withTypeface(theme, { [part]: undefined }));
      return;
    }
    try {
      const list = parseFontFamily(value);
      setError(undefined);
      if (list !== current) edit(withTypeface(theme, { [part]: list }));
    } catch {
      setError(FONT_LIST_ERROR);
    }
  };
  return <TextField label={label} value={draft} onChange={change} placeholder={placeholder} spellCheck={false} autoComplete="off" help={help} error={error} />;
}

interface FaceDraft {
  family: string;
  src: string;
  weight: string;
}

const faceDraft = (face: FontFaceSource): FaceDraft => ({ family: face.family, src: face.src, weight: face.weight ?? "" });

/** A draft as a face, or which of its fields is wrong. An empty row is neither, and is left out. */
function readFace(draft: FaceDraft): FontFaceSource | { wrong: "family" | "src" | "weight" } | undefined {
  if (!draft.family.trim() && !draft.src.trim() && !draft.weight.trim()) return undefined;
  try {
    return parseFontFace({ family: draft.family, src: draft.src.trim(), ...(draft.weight.trim() ? { weight: draft.weight.trim().replace(/\s+/g, " ") } : {}) });
  } catch (e) {
    const message = (e as Error).message;
    return { wrong: message.includes(".src") ? "src" : message.includes(".weight") ? "weight" : "family" };
  }
}

const validFaces = (drafts: FaceDraft[]) => drafts.map(readFace).filter((face): face is FontFaceSource => face !== undefined && !("wrong" in face));

const FACE_ERRORS = {
  family: "Give one font's name, as the font lists above name it.",
  src: "Use a path on this site, such as /fonts/acme.woff2, or an https address.",
  weight: "Use a weight such as 400, or a range such as 100 900 for a variable font.",
} as const;

/** The font files a theme brings, each loaded as an `@font-face` wherever the theme is used. */
function FontFilesField({ edit }: { edit: Edit }) {
  const { theme, fontOrigins } = useTheme();
  const faces = theme.typeface?.faces ?? [];
  const key = JSON.stringify(faces);
  const [drafts, setDrafts] = useState<FaceDraft[]>(() => faces.map(faceDraft));
  // A theme chosen elsewhere replaces the rows, unless they already make the same files (a row being typed stays).
  useEffect(() => {
    setDrafts((current) => (JSON.stringify(validFaces(current)) === key ? current : (JSON.parse(key) as FontFaceSource[]).map(faceDraft)));
  }, [key]);
  const commit = (next: FaceDraft[]) => {
    setDrafts(next);
    const good = validFaces(next);
    if (JSON.stringify(good) !== key) edit(withTypeface(theme, { faces: good }));
  };
  const change = (at: number, field: keyof FaceDraft, value: string) => commit(drafts.map((d, i) => (i === at ? { ...d, [field]: value } : d)));
  return (
    <fieldset className="sf-field sf-font-files">
      <legend className="sf-label">Font files</legend>
      {drafts.length === 0 && <p className="sf-fieldbox-help">None. Fonts the page loads itself need no file here.</p>}
      {drafts.map((draft, i) => {
        const face = readFace(draft);
        const wrong = face && "wrong" in face ? face.wrong : undefined;
        const elsewhere = face && !("wrong" in face) && !fontAllowed(face.src, fontOrigins);
        return (
          <div key={i} className="sf-font-file" role="group" aria-label={`Font file ${i + 1}`}>
            <TextField label="Font name" value={draft.family} onChange={(v) => change(i, "family", v)} placeholder="Acme Sans" spellCheck={false} autoComplete="off" error={wrong === "family" ? FACE_ERRORS.family : undefined} />
            <TextField label="File address" value={draft.src} onChange={(v) => change(i, "src", v)} placeholder="/fonts/acme-sans.woff2" spellCheck={false} autoComplete="off" inputMode="url" error={wrong === "src" ? FACE_ERRORS.src : undefined} help={elsewhere ? "This app loads fonts from its own site only, so this file is not shown here. The exported theme still names it." : undefined} />
            <TextField label="Weight" value={draft.weight} onChange={(v) => change(i, "weight", v)} placeholder="400, or 100 900" spellCheck={false} autoComplete="off" help="Optional." error={wrong === "weight" ? FACE_ERRORS.weight : undefined} />
            <Button size="sm" variant="quiet" label={`Remove font file ${i + 1}`} onClick={() => commit(drafts.filter((_, at) => at !== i))}>
              Remove
            </Button>
          </div>
        );
      })}
      <div className="sf-field-row">
        <Button size="sm" disabled={drafts.length >= MAX_FONT_FACES} onClick={() => setDrafts([...drafts, { family: "", src: "", weight: "" }])}>
          Add a font file
        </Button>
      </div>
    </fieldset>
  );
}

/** The theme's name, which names its files and lets it be chosen by name. A built-in theme's name is kept for it. */
function NameField({ presets }: { presets: readonly Theme[] }) {
  const { theme, setTheme } = useTheme();
  const [draft, setDraft] = useState(theme.name);
  const [error, setError] = useState<string>();
  useEffect(() => {
    setDraft((typed) => (typed.trim() === theme.name ? typed : theme.name));
    setError(undefined);
  }, [theme.name]);
  const change = (value: string) => {
    setDraft(value);
    const name = value.trim().slice(0, 60);
    const taken = [...builtInPresets, ...presets].find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (!name) return setError("Give the theme a name.");
    if (taken && !themesEqual(taken, { ...theme, name: taken.name })) {
      return setError(`${taken.name} is the name of a theme already offered. Choose another, so ${taken.name} still means that one.`);
    }
    setError(undefined);
    if (name !== theme.name) setTheme({ ...theme, name: taken ? taken.name : name });
  };
  return <TextField label="Theme name" value={draft} onChange={change} autoComplete="off" help="Names its downloaded files, and is how a page or an agent asks for it." error={error} />;
}

const PALETTE_FIELDS: readonly [keyof Palette, string][] = [
  ["background", "Page"],
  ["surface", "Panels"],
  ["text", "Text"],
  ["muted", "Secondary text"],
];

/**
 * The colours the rest are worked out from, for the mode showing. The accent keeps its own control; when the page
 * colour changes, the accent is moved until it is visible on it, as it is when chosen.
 */
function PaletteField({ mode, edit }: { mode: "light" | "dark"; edit: Edit }) {
  const { theme } = useTheme();
  const palette = theme[mode];
  const id = useId();
  const set = (key: keyof Palette, value: string) => {
    let next: Palette = { ...palette, [key]: value.toUpperCase() };
    if (key === "background") {
      const accent = ensureContrast(next.accent, next.background, 3);
      next = { ...next, accent, onAccent: readableOn(accent) };
    }
    edit({ ...theme, [mode]: next });
  };
  const issues = checkTheme(theme).filter((issue) => issue.mode === mode && !issue.message.startsWith("Chart colours:"));
  const errors = issues.filter((issue) => issue.severity === "error");
  return (
    <fieldset className="sf-field">
      <legend className="sf-label">{mode === "light" ? "Light" : "Dark"} colours</legend>
      {PALETTE_FIELDS.map(([key, label]) => (
        <div key={key} className="sf-field-row">
          <label htmlFor={`${id}-${key}`}>{label}</label>
          <span className="sf-color">
            <input id={`${id}-${key}`} type="color" value={palette[key]} onChange={(e) => set(key, e.target.value)} />
            <code>{palette[key]}</code>
          </span>
        </div>
      ))}
      <ul className="sf-series-issues" aria-live="polite" aria-label={`Checks on the ${mode} colours`}>
        {errors.length === 0 && (
          <li data-ok="">
            <span aria-hidden="true">✓</span> Text reads at 4.5:1 or more on the page and on panels.
          </li>
        )}
        {issues.map((issue) => (
          <li key={issue.message} data-severity={issue.severity}>
            <span aria-hidden="true">{issue.severity === "error" ? "!" : "–"}</span> {issue.message}
          </li>
        ))}
      </ul>
      <p className="sf-fieldbox-help">Switch the appearance to {mode === "light" ? "dark" : "light"} to set the other colours.</p>
    </fieldset>
  );
}

const CONTRASTS = ["standard", "more"] as const;
const CONTRAST_LABEL = { standard: "Standard", more: "More" } as const;

function ThemeExportPanel({ formats, includeCharts }: { formats: readonly ThemeExport[]; includeCharts: boolean }) {
  const { theme } = useTheme();
  const [chosen, setChosen] = useState<ThemeExport>(formats[0]!);
  const format = formats.includes(chosen) ? chosen : formats[0]!;
  const text = themeExportText(theme, format);
  const file = EXPORT_FILE[format];
  // Chart colours are checked in their own section above; here only what is not shown elsewhere.
  const issues = checkTheme(theme).filter((issue) => includeCharts || !issue.message.startsWith("Chart colours:"));
  const errors = issues.filter((issue) => issue.severity === "error");
  return (
    <fieldset className="sf-field sf-theme-export">
      <legend className="sf-label">Use this theme</legend>
      {formats.length > 1 && <Segmented label="Format" value={format} options={formats} labels={EXPORT_LABEL} onChange={setChosen} />}
      <CodeBlock code={text} language={file.language} label={`${EXPORT_LABEL[format]} for this theme`} />
      <div className="sf-field-row">
        <Button
          size="sm"
          href={`data:${file.type};charset=utf-8,${encodeURIComponent(text)}`}
          download={`${themeFileName(theme)}${file.suffix}`}
        >
          Download {EXPORT_LABEL[format]}
        </Button>
      </div>
      <ul className="sf-series-issues" aria-live="polite" aria-label="Checks on this theme">
        {errors.length === 0 && (
          <li data-ok="">
            <span aria-hidden="true">✓</span> Text and controls meet WCAG 2.2 AA contrast in light and dark.
          </li>
        )}
        {issues.map((issue) => (
          <li key={`${issue.mode}-${issue.message}`} data-severity={issue.severity}>
            <span aria-hidden="true">{issue.severity === "error" ? "!" : "–"}</span> {issue.mode ? `${issue.mode === "light" ? "Light" : "Dark"}: ` : ""}
            {issue.message}
          </li>
        ))}
      </ul>
    </fieldset>
  );
}

interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: readonly T[];
  labels: Record<T, string>;
  onChange(value: T): void;
}

function Segmented<T extends string>({ label, value, options, labels, onChange }: SegmentedProps<T>) {
  const name = useId();
  return (
    <fieldset className="sf-field">
      <legend className="sf-label">{label}</legend>
      <div className="sf-segmented">
        {options.map((option) => (
          <label key={option} className="sf-segment" data-checked={option === value || undefined}>
            <input
              type="radio"
              name={name}
              value={option}
              checked={option === value}
              onChange={() => onChange(option)}
            />
            <span>{labels[option]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * Lets a person choose how the product looks: light or dark, a preset, their
 * own accent colour, the colours charts use, corner radius, font (a style, and
 * their own typeface) and density; with `level="full"` everything else a theme
 * holds; and, with `exports`, take the theme away.
 * Chart colours are checked as they are edited, so a palette whose
 * neighbours would be confused is flagged before it reaches a chart. Reads and writes the
 * nearest ThemeProvider, so changes apply live and persist through its store.
 */
export function ThemePicker({ presets: given, hide = [], level = "basic", exports = [], className }: ThemePickerProps) {
  const { theme, mode, resolvedMode, setTheme, setMode, themes } = useTheme();
  const presets = given ?? [...builtInPresets, ...themes.filter((t) => !builtInPresets.some((p) => p.name.toLowerCase() === t.name.toLowerCase()))];
  const accentId = useId();
  const radiusId = useId();
  const presetName = useId();
  const orderId = useId();
  const colors = resolveColors(theme[resolvedMode], theme.charts[resolvedMode]);
  const chart = theme.charts[resolvedMode];
  const order = seriesOrderOf(chart.series, resolvedMode);
  // Colours are judged against the surface charts are drawn on.
  const issues = checkSeries(chart.series, colors.surface);
  const clashes = issues.filter((issue) => issue.slots.length === 2);
  const faint = issues.filter((issue) => issue.slots.length === 1).map((issue) => issue.slots[0]!);
  const setChart = (change: Partial<typeof chart>) => edit(withCharts(theme, { ...theme.charts, [resolvedMode]: { ...chart, ...change } }));
  const full = level === "full";
  const show = (control: NonNullable<ThemePickerProps["hide"]>[number]) => !hide.includes(control);
  // An edit to a preset (or to a theme already called Custom) makes a Custom theme; a theme with a name of its own
  // keeps it, so a name typed in the editor survives the changes after it.
  const offered = (name: string) => name === "Custom" || presets.some((p) => p.name.toLowerCase() === name.toLowerCase()) || builtInPresets.some((p) => p.name.toLowerCase() === name.toLowerCase());
  const edit: Edit = (next) => setTheme({ ...next, name: offered(theme.name) ? "Custom" : theme.name });

  return (
    <div className={["sf-theme-picker", className].filter(Boolean).join(" ")}>
      {show("mode") && (
        <Segmented label="Appearance" value={mode} options={MODES} labels={MODE_LABEL} onChange={setMode} />
      )}

      {show("presets") && (
        <fieldset className="sf-field">
          <legend className="sf-label">Theme</legend>
          <div className="sf-preset-grid">
            {presets.map((preset) => {
              const c = resolveColors(preset[resolvedMode], preset.charts[resolvedMode]);
              const selected = themesEqual(preset, theme);
              return (
                <label key={preset.name} className="sf-preset" data-checked={selected || undefined}>
                  <input
                    type="radio"
                    name={presetName}
                    checked={selected}
                    onChange={() => setTheme(preset)}
                  />
                  <span
                    className="sf-preset-swatch"
                    aria-hidden="true"
                    style={{ background: c.background, borderColor: c.border, borderRadius: Math.min(preset.radius, 10) }}
                  >
                    <span style={{ background: c.surface, borderRadius: Math.min(preset.radius, 6) / 2 }}>
                      <span style={{ background: c.accent, borderRadius: Math.min(preset.radius, 6) / 2 }} />
                    </span>
                    {c.series.slice(0, 4).map((color, i) => (
                      <span key={i} className="sf-preset-bar" style={{ background: color, blockSize: `${[62, 100, 44, 80][i]}%`, borderRadius: Math.min(preset.radius, 4) / 2 }} />
                    ))}
                  </span>
                  <span className="sf-preset-name">{preset.name}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      )}

      {full && show("name") && <NameField presets={presets} />}

      {show("accent") && (
        <div className="sf-field sf-field-row">
          <label className="sf-label" htmlFor={accentId}>
            Accent colour
          </label>
          <span className="sf-color">
            <input
              id={accentId}
              type="color"
              value={theme[resolvedMode].accent}
              onChange={(e) => edit(withAccent(theme, e.target.value))}
            />
            <code>{theme[resolvedMode].accent}</code>
          </span>
        </div>
      )}

      {full && show("palette") && <PaletteField mode={resolvedMode} edit={edit} />}

      {show("charts") && (
        <fieldset className="sf-field">
          <legend className="sf-label">Chart colours</legend>
          <div className="sf-field-row">
            <label className="sf-chart-order-label" htmlFor={orderId}>
              Series order
            </label>
            <select
              id={orderId}
              className="sf-input"
              value={order ?? "custom"}
              onChange={(e) => {
                const name = e.target.value as SeriesOrderName;
                if (name in SERIES_ORDERS) edit(withCharts(theme, { light: chartColors(name, "light"), dark: chartColors(name, "dark") }));
              }}
            >
              {SERIES_ORDER_NAMES.map((name) => (
                <option key={name} value={name}>
                  {name}: {SERIES_ORDERS[name][0]} first
                </option>
              ))}
              {!order && <option value="custom">Your own colours</option>}
            </select>
          </div>
          <div className="sf-series-slots" role="group" aria-label={`Series colours, ${resolvedMode} mode`}>
            {chart.series.map((color, i) => (
              <input
                key={i}
                type="color"
                aria-label={`Series ${i + 1}`}
                title={`Series ${i + 1}: ${color}`}
                value={color}
                onChange={(e) => setChart({ series: chart.series.map((c, at) => (at === i ? e.target.value.toUpperCase() : c)) })}
              />
            ))}
          </div>
          <div className="sf-field-row">
            <span className="sf-ramp" role="img" aria-label="Scale for amounts, faint to strong">
              {colors.sequential.map((color, i) => (
                <span key={i} style={{ background: color }} />
              ))}
            </span>
            <input type="color" aria-label="Colour for amounts" value={chart.sequential} onChange={(e) => setChart({ sequential: e.target.value.toUpperCase() })} />
          </div>
          <div className="sf-field-row">
            <span className="sf-ramp" role="img" aria-label="Scale for values below and above a midpoint">
              {colors.diverging.map((color, i) => (
                <span key={i} style={{ background: color }} />
              ))}
            </span>
            <span className="sf-color">
              <input type="color" aria-label="Colour for below the midpoint" value={chart.diverging[0]} onChange={(e) => setChart({ diverging: [e.target.value.toUpperCase(), chart.diverging[1]] })} />
              <input type="color" aria-label="Colour for above the midpoint" value={chart.diverging[1]} onChange={(e) => setChart({ diverging: [chart.diverging[0], e.target.value.toUpperCase()] })} />
            </span>
          </div>
          <ul className="sf-series-issues" aria-live="polite" aria-label="Checks on these colours">
            {clashes.length === 0 ? (
              <li data-ok="">
                <span aria-hidden="true">✓</span> Neighbouring series can be told apart, with or without colour blindness.
              </li>
            ) : (
              clashes.map((issue) => (
                <li key={issue.message} data-severity={issue.severity}>
                  <span aria-hidden="true">{issue.severity === "error" ? "!" : "–"}</span> {issue.message}
                </li>
              ))
            )}
            {faint.length > 0 && (
              <li data-severity="warning">
                <span aria-hidden="true">–</span> {faint.length === 1 ? `Colour ${faint[0]} is` : `Colours ${faint.join(", ")} are`} light against this background. Charts
                using {faint.length === 1 ? "it" : "them"} should show values or offer a table.
              </li>
            )}
          </ul>
        </fieldset>
      )}

      {show("radius") && (
        <div className="sf-field">
          <div className="sf-field-row">
            <label className="sf-label" htmlFor={radiusId}>
              Corner radius
            </label>
            <output htmlFor={radiusId} className="sf-value">
              {theme.radius}px
            </output>
          </div>
          <input
            id={radiusId}
            className="sf-range"
            type="range"
            min={RADIUS_MIN}
            max={RADIUS_MAX}
            step={1}
            value={theme.radius}
            onChange={(e) => edit({ ...theme, radius: Number(e.target.value) })}
          />
        </div>
      )}

      {show("font") && (
        <Segmented
          label="Font"
          value={theme.font}
          options={FONTS}
          labels={FONT_LABEL}
          onChange={(font) => edit({ ...theme, font })}
        />
      )}

      {show("font") && show("typeface") && (
        <FontListField part="body" label="Your own font" placeholder="Inter" help="A font installed or loaded by the page. Where it is missing, text uses the font above." edit={edit} />
      )}

      {full && show("font") && show("fonts") && (
        <>
          <FontListField part="heading" label="Font for headings" placeholder="The same as the text" help="Titles and headings. Left empty, they use the font above." edit={edit} />
          <FontListField part="code" label="Font for code" placeholder="The library's monospace" help="SQL and code. Where it is missing, a monospace font every system has." edit={edit} />
          <FontFilesField edit={edit} />
        </>
      )}

      {show("density") && (
        <Segmented
          label="Density"
          value={theme.density}
          options={DENSITIES}
          labels={DENSITY_LABEL}
          onChange={(density) => edit({ ...theme, density })}
        />
      )}

      {full && show("contrast") && (
        <Segmented
          label="Contrast"
          value={theme.contrast ?? "standard"}
          options={CONTRASTS}
          labels={CONTRAST_LABEL}
          onChange={(contrast) => {
            const { contrast: _, ...without } = theme;
            edit(contrast === "more" ? { ...theme, contrast } : without);
          }}
        />
      )}

      {exports.length > 0 && <ThemeExportPanel formats={exports} includeCharts={!show("charts")} />}
    </div>
  );
}
