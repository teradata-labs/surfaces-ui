import { Hero, Section } from "@surfaces-ui/components";

/**
 * What has been measured about pages a model builds with Surfaces UI, and nothing else: no comparison with another
 * way of building, no times and no costs (those came through an agent harness and are not billed figures). Every
 * number is a count from `docs/evals/pages-against-html.md` ("The same six briefs on the released library" and "How
 * alike three builds of one brief are"), stated with what it was counted over. Change one only with that write-up,
 * and never round a count into a claim ("accessible", "always", "every time").
 */
export const MEASURED = [
  { figure: "0 of 12", label: "pages with a violation found by automated accessibility checks", detail: "axe, run against WCAG 2.2 AA on each drawn page. Automated checks find some accessibility faults, not all." },
  { figure: "0 of 12", label: "pages with a layout fault at phone or desktop width", detail: "Text cut off, parts overlapping or a page that scrolls sideways, found by measuring the drawn page." },
  { figure: "75 of 76", label: "correctness checks passed", detail: "The figures the data gives, the charts, the table, a filter that filters, a search that searches. One check failed." },
];

/** How alike three separate builds of one brief came out. Shared: of the values any of the three used, the share all three used. */
const ALIKE: [string, string][] = [
  ["Fonts used by all three builds", "100%"],
  ["Text colours used by all three", "96%"],
  ["Background colours used by all three", "96%"],
  ["Text sizes used by all three", "78%"],
  ["Range in the number of charts, over the average", "6%"],
  ["Range in the number of tables, over the average", "19%"],
  ["Range in the number of words, over the average", "33%"],
];

/** The three counts, for this page and any other that quotes them. */
export function Measured() {
  return (
    <dl className="measured">
      {MEASURED.map((one) => (
        <div key={one.label}>
          <dt>{one.label}</dt>
          <dd className="measured-figure">{one.figure}</dd>
          <dd className="hint">{one.detail}</dd>
        </div>
      ))}
    </dl>
  );
}

/** "Measured": the counts, how alike rebuilds are, and exactly what was and was not tested. */
export function MeasuredPage() {
  return (
    <div className="home claude">
      <Hero
        title="What we have measured so far"
        lead="One model was given six briefs for data pages, built each with Surfaces UI components and then made one change to each: twelve pages. Each was drawn in a browser and checked by a script, with nothing edited by hand."
      />
      <Section heading="Twelve pages, checked as drawn">
        <Measured />
      </Section>
      <Section heading="Three builds of the same brief" lead="Each of the six briefs was also built three times from nothing, and the three drawn pages compared at desktop width.">
        <table className="measured-table">
          <thead>
            <tr>
              <th scope="col">Measure</th>
              <th scope="col">Result</th>
            </tr>
          </thead>
          <tbody>
            {ALIKE.map(([measure, result]) => (
              <tr key={measure}>
                <th scope="row">{measure}</th>
                <td>{result}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="hint">
          The look comes from the theme, so it changes little between builds. The content does change: the model still chooses the words and, within a few, the views. Of these 18 builds, 2 missed at least one
          correctness check.
        </p>
      </Section>
      <Section heading="What these numbers are, and are not">
        <ul className="measured-limits">
          <li>The sample is small: six briefs, twelve pages, and eighteen builds for the comparison of rebuilds.</li>
          <li>One model wrote every page. Another model, or other briefs, may give other results.</li>
          <li>The pages are dashboards and list pages over sample tables described in the prompt. No page read a live database, and decks and reports were not measured.</li>
          <li>Passing automated accessibility checks is not the same as being accessible: a person still has to test with a keyboard and a screen reader.</li>
          <li>The checks are scripts, and a few misjudge: a headline figure written with its unit is not counted, for one.</li>
          <li>How a page looks was not scored.</li>
        </ul>
      </Section>
    </div>
  );
}
