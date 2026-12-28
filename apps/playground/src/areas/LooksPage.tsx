import { Chart, ControlIcon, DataGrid, HighlightedCode, Masthead, Metric, SectionHead, SegmentedControl, ThemeProvider, sortsFromSpec } from "@surfaces-ui/components";
import { createViewState } from "@surfaces-ui/state";
import { useStore } from "@surfaces-ui/state/react";
import { CHART_TONES, CHROMES, type ChartTone, type Chrome, DATA_FACES, DISPLAY_FACES, type DataFace, type DisplayFace, type Theme, chartColorsFrom, lookPresets } from "@surfaces-ui/tokens";
import { useId, useMemo, useState } from "react";
import { focusFor } from "../focus.js";
import { type ActiveSource, firstTable } from "../source.js";

/** What each look is, in a line. The themes themselves are the library's look presets. */
const ABOUT: Record<string, { about: string; mode: "light" | "dark" }> = {
  Broadsheet: { about: "A newspaper's front page: a nameplate between rules, kickers over headlines, a didone and one oxblood red.", mode: "light" },
  Swiss: { about: "A poster: one huge word, a heavy rule, numbered sections, black and one red.", mode: "light" },
  Zine: { about: "A photocopied trade zine: a stamped block of a title, typewriter text, labels in boxes.", mode: "light" },
  Atlas: { about: "A night atlas: a centred title page in spaced capitals, plates numbered, brass on blue-black.", mode: "dark" },
  Logbook: { about: "A log sheet: a ruled form for a head, entries hung on a margin rule, mono throughout, every figure in a cell.", mode: "dark" },
};

/** The tone a theme's chart colours were made in, if they are its accent's own. */
const toneOf = (theme: Theme): ChartTone => CHART_TONES.find((tone) => JSON.stringify(chartColorsFrom(theme, tone)) === JSON.stringify(theme.charts)) ?? "full";

const words = (value: string) => value.charAt(0).toUpperCase() + value.slice(1).replace("-", " ");
const options = <T extends string>(values: readonly T[]) => values.map((value) => ({ value, label: words(value) }));

/** The figures a thumbnail shows: fixed, since a thumbnail is a drawing of the look, not a view of the data. */
const THUMB_FIGURES = [
  ["Revenue", "$7.9M"],
  ["Orders", "11K"],
  ["Customers", "2K"],
] as const;

/**
 * One set of data views under five looks. A look is a theme (which reaches every route: a page, a chat reply, an
 * agent's surface) and furniture the page writes itself (a masthead, how a section opens). The controls change the
 * theme's four look fields, so what each does can be seen on its own.
 */
export function LooksPage({ source }: { source: ActiveSource }) {
  const focus = focusFor(source.sourceId, firstTable(source));
  const [look, setLook] = useState(lookPresets[0]!);
  const [display, setDisplay] = useState<DisplayFace>(look.display ?? "body");
  const [dataFace, setDataFace] = useState<DataFace>(look.dataFace ?? "body");
  const [chrome, setChrome] = useState<Chrome>(look.chrome ?? "panes");
  const [tone, setTone] = useState<ChartTone>(toneOf(look));
  const [mode, setMode] = useState<"light" | "dark">(ABOUT[look.name]?.mode ?? "light");
  const displayId = useId();

  const choose = (name: string) => {
    const next = lookPresets.find((one) => one.name === name) ?? lookPresets[0]!;
    setLook(next);
    setDisplay(next.display ?? "body");
    setDataFace(next.dataFace ?? "body");
    setChrome(next.chrome ?? "panes");
    setTone(toneOf(next));
    setMode(ABOUT[next.name]?.mode ?? "light");
  };

  const base = { ...look, display, dataFace, chrome };
  const theme: Theme = { ...base, charts: chartColorsFrom(base, tone) };
  const colours = theme.charts[mode].series.length;
  const request = JSON.stringify({ preset: look.name, display, dataFace, chrome, chartTone: tone });
  const { sourceId } = focus;
  // Every view reads the dataset's one wide query, so a bar pressed in one chart filters the figures, the other
  // charts and the rows. The filters are held here, above the theme, so changing the look keeps them.
  const { sql, measure, rows, dimensions, time } = focus.cross;
  const view = useMemo(() => createViewState(), []);
  const state = useStore(view);
  const chosen = state.filters.flatMap((filter) => (filter.values ?? []).map((value) => ({ column: filter.column, value })));
  // A filter that leaves one value of the split leaves one line, and a legend for one series says nothing.
  const oneSeries = chosen.filter((one) => one.column === dimensions[0]).length === 1;
  const named = (column: string) => column.replaceAll("_", " ");

  return (
    <section className="card looks">
      <div className="card-head">
        <h2>Looks</h2>
      </div>
      {/* Each look is chosen by a small drawing of itself, in its own theme. Five are wider than a phone, so the row scrolls inside itself, never the page. */}
      <div className="looks-picker" role="radiogroup" aria-label="Look">
        {lookPresets.map((one) => (
          <label key={one.name} className="look-thumb" data-chosen={one.name === look.name ? "" : undefined}>
            <input type="radio" className="sf-visually-hidden" name={`${displayId}-look`} checked={one.name === look.name} onChange={() => choose(one.name)} />
            <ThemeProvider scope="scoped" storage={null} initialTheme={one} initialMode={ABOUT[one.name]?.mode ?? "light"}>
              <span className="look-thumb-page" aria-hidden="true">
                <span className="look-thumb-sheet">
                  <Masthead kicker={`${one.name} · sample data`} title={focus.title} standfirst={focus.description} level={4} />
                  <SectionHead label="01" title="The headline figures" level={4} />
                  <span className="look-figures">
                    {THUMB_FIGURES.map(([label, value]) => (
                      <span key={label} className="sf-a2-stat">
                        <span className="sf-a2-stat-label">{label}</span>
                        <span className="sf-a2-stat-value">{value}</span>
                      </span>
                    ))}
                  </span>
                  <svg className="look-thumb-chart" viewBox="0 0 600 120" preserveAspectRatio="none">
                    {[20, 60, 100].map((y) => (
                      <line key={y} x1="0" x2="600" y1={y} y2={y} style={{ stroke: "var(--sf-color-divider)" }} />
                    ))}
                    <polyline points="0,40 55,62 110,28 165,36 220,30 275,58 330,44 385,22 440,38 495,42 550,46 600,26" fill="none" strokeWidth="3" style={{ stroke: "var(--sf-series-1)" }} />
                    <polyline points="0,88 55,96 110,84 165,90 220,86 275,98 330,92 385,80 440,90 495,88 550,94 600,84" fill="none" strokeWidth="3" style={{ stroke: "var(--sf-series-2)" }} />
                  </svg>
                  <span className="look-thumb-bars">
                    {[0.95, 0.5, 0.4, 0.38, 0.28].map((share, at) => (
                      <span key={at} style={{ blockSize: `${share * 100}%`, background: "var(--sf-series-1)" }} />
                    ))}
                  </span>
                </span>
              </span>
            </ThemeProvider>
            <span className="look-thumb-name">{one.name}</span>
          </label>
        ))}
      </div>
      <p className="hint">{ABOUT[look.name]?.about} Each is a built-in theme, chosen by name. The same components and the same data under each; only the theme and the page&apos;s own headings change.</p>

      <div className="looks-controls" role="group" aria-label="The look's theme fields">
        <div className="looks-control">
          <label htmlFor={displayId}>Display face</label>
          <select id={displayId} className="sf-input" value={display} onChange={(event) => setDisplay(event.target.value as DisplayFace)}>
            {DISPLAY_FACES.map((face) => (
              <option key={face} value={face}>
                {words(face)}
              </option>
            ))}
          </select>
        </div>
        <div className="looks-control">
          <span>Data face</span>
          <SegmentedControl<DataFace> label="Data face" value={dataFace} onChange={setDataFace} options={options(DATA_FACES)} />
        </div>
        <div className="looks-control">
          <span>Chrome</span>
          <SegmentedControl<Chrome> label="Chrome" value={chrome} onChange={setChrome} options={options(CHROMES)} />
        </div>
        <div className="looks-control">
          <span>Chart tone</span>
          <SegmentedControl<ChartTone> label="Chart tone" value={tone} onChange={setTone} options={options(CHART_TONES)} />
        </div>
        <div className="looks-control">
          <span>Mode</span>
          <SegmentedControl<"light" | "dark"> label="Mode" value={mode} onChange={setMode} options={options(["light", "dark"] as const)} />
        </div>
      </div>
      <p className="hint" data-looks-request>
        As a theme request:{" "}
        <span className="looks-request">
          <HighlightedCode code={request} language="json" />
        </span>
        .  This tone gives {colours} chart colours on this palette.
      </p>

      <ThemeProvider key={`${request}-${mode}`} scope="scoped" storage={null} initialTheme={theme} initialMode={mode}>
        <article className="look sf-container" data-look={look.name.toLowerCase()} aria-label={`${focus.title}, in the ${look.name} look`}>
          <Masthead kicker={`${look.name} · sample data`} title={focus.title} standfirst={focus.description} meta={[focus.table, "Sample data"]} level={3} />

          <div className="examples-filters" aria-live="polite">
            {chosen.length === 0 ? (
              <span className="hint">Press a bar to filter the whole page.</span>
            ) : (
              chosen.map((one) => (
                <button key={`${one.column}:${one.value}`} type="button" className="sf-button" aria-label={`Remove filter ${named(one.column)} is ${one.value}`} onClick={() => view.toggle(one.column, one.value)}>
                  {named(one.column)}: {String(one.value)} <ControlIcon icon="close" />
                </button>
              ))
            )}
            <button type="button" className="sf-button" disabled={chosen.length === 0} onClick={() => view.clear()}>
              Clear filters
            </button>
          </div>

          <section className="look-section">
            <SectionHead label="01" title="The headline figures" level={4} />
            <div className="look-figures">
              <Metric sourceId={sourceId} sql={sql} column={measure.column} aggregate="sum" label={measure.label} format={measure.format} filters={view.filters()} />
              <Metric sourceId={sourceId} sql={sql} aggregate="count" label={rows} format="compact" filters={view.filters()} />
              <Metric sourceId={sourceId} sql={sql} column={measure.column} aggregate="avg" label={`Average ${measure.label.toLowerCase()}`} format={measure.format} filters={view.filters()} />
            </div>
          </section>

          <section className="look-section">
            <SectionHead label="02" title={`${measure.label} by month`} caption={`Fig. 1. ${measure.label} by month.`} level={4} />
            <Chart sourceId={sourceId} sql={sql} type="line" x={time} xGrain="month" y={[{ column: measure.column, aggregate: "sum", label: measure.label }]} label={`${measure.label} by month`} legend="none" height={260} filters={view.filters()} />
          </section>

          <section className="look-section look-pair">
            {dimensions.slice(0, 2).map((x, at) => (
              <div key={x}>
                <SectionHead label={`0${at + 3}`} title={`${measure.label} by ${named(x)}`} caption={`Fig. ${at + 2}. Press a bar to filter the page.`} level={4} />
                {/* Each chart leaves out its own column, so its bars stay there to be pressed. */}
                <Chart sourceId={sourceId} sql={sql} type="bar" x={x} y={[{ column: measure.column, aggregate: "sum", label: measure.label }]} label={`${measure.label} by ${named(x)}. Press a bar to filter.`} legend="none" height={260} filters={view.filters(x)} onPointClick={(point) => point.x !== null && view.toggle(x, point.x)} />
              </div>
            ))}
          </section>

          {dimensions[0] && (
            <section className="look-section">
              <SectionHead label="05" title={`${measure.label} by month and ${named(dimensions[0])}`} caption="Fig. 4. Several series, where the chart tone shows." level={4} />
              <Chart sourceId={sourceId} sql={sql} type="line" x={time} xGrain="month" splitBy={dimensions[0]} y={[{ column: measure.column, aggregate: "sum", label: measure.label }]} label={`${measure.label} by month and ${named(dimensions[0])}`} legend={oneSeries ? "none" : "bottom"} height={280} filters={view.filters()} />
            </section>
          )}

          <section className="look-section">
            <SectionHead label="06" title="The rows" level={4} />
            <DataGrid sourceId={sourceId} sql={sql} filters={view.filters()} sorts={sortsFromSpec(state.sorts)} onSortsChange={(sorts) => view.setSorts(sorts)} height={320} label={focus.table} />
          </section>
        </article>
      </ThemeProvider>
    </section>
  );
}
