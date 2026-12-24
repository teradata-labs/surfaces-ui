import { Chart, DataGrid, HighlightedCode, Metric, SegmentedControl, ThemeProvider } from "@surfaces-ui/components";
import { CHART_TONES, CHROMES, type ChartTone, type Chrome, DATA_FACES, DISPLAY_FACES, type DataFace, type DisplayFace, type Theme, chartColorsFrom, lookPresets } from "@surfaces-ui/tokens";
import { useId, useState } from "react";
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
  const { sourceId, metrics, trend, breakdown, series } = focus;

  return (
    <section className="card looks">
      <div className="card-head">
        <h2>Looks</h2>
      </div>
      {/* Five names are wider than a phone, so the bar scrolls inside itself, never the page. */}
      <div className="looks-picker">
        <SegmentedControl label="Look" value={look.name} onChange={choose} options={lookPresets.map((one) => ({ value: one.name, label: one.name }))} />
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
          <header className="look-masthead">
            <p className="look-kicker">{look.name} · sample data</p>
            <h3 className="look-title">{focus.title}</h3>
            <p className="look-standfirst">{focus.description}</p>
          </header>

          <section className="look-section">
            <h4 className="look-heading">
              <span className="look-number">01</span> The headline figures
            </h4>
            <div className="look-figures">
              {metrics.slice(0, 3).map((m) => (
                <Metric key={m.label} sourceId={sourceId} sql={m.sql} column={m.column} aggregate={m.aggregate} label={m.label} format={m.format} />
              ))}
            </div>
          </section>

          <section className="look-section">
            <h4 className="look-heading">
              <span className="look-number">02</span> {trend.label}
            </h4>
            <Chart sourceId={sourceId} sql={trend.sql} type="line" x={trend.x} xGrain="month" y={[{ column: trend.column, aggregate: trend.aggregate, label: trend.label }]} label={trend.label} legend="none" height={260} />
            <p className="look-caption">Fig. 1. {trend.label}.</p>
          </section>

          <section className="look-section look-pair">
            <div>
              <h4 className="look-heading">
                <span className="look-number">03</span> {breakdown.label}
              </h4>
              <Chart sourceId={sourceId} sql={breakdown.sql} type="bar" x={breakdown.x} y={breakdown.y} label={breakdown.label} legend="none" height={260} />
              <p className="look-caption">Fig. 2. {breakdown.label}.</p>
            </div>
            <div>
              <h4 className="look-heading">
                <span className="look-number">04</span> {series.label}
              </h4>
              <Chart sourceId={sourceId} sql={series.sql} type="line" x={series.x} xGrain={series.xGrain ?? "month"} splitBy={series.splitBy} y={series.y} label={series.label} legend="bottom" height={260} />
              <p className="look-caption">Fig. 3. {series.label}, where the chart tone shows.</p>
            </div>
          </section>

          <section className="look-section">
            <h4 className="look-heading">
              <span className="look-number">05</span> The rows
            </h4>
            <DataGrid sourceId={sourceId} sql={focus.rowsSql} height={300} label={focus.table} />
          </section>
        </article>
      </ThemeProvider>
    </section>
  );
}
