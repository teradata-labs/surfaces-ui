import { Button, Hero, Section } from "@surfaces-ui/components";

/**
 * What has been measured about pages a model builds with Surfaces UI, and nothing else: no comparison with another
 * way of building, no times and no costs (those came through an agent harness and are not billed figures). Every
 * number is in `docs/evals/built-pages.md`, which holds the full results, the method and the limits. Change one only with that write-up,
 * and never round a count into a claim ("accessible", "always", "every time").
 */
export const MEASURED = [
  { figure: "0 of 12", label: "pages with a violation found by automated accessibility checks", detail: "axe, run against WCAG 2.2 AA on each drawn page. Automated checks find some accessibility faults, not all." },
  { figure: "0 of 12", label: "pages with a layout fault at phone or desktop width", detail: "Text cut off, parts overlapping or a page that scrolls sideways, found by measuring the drawn page." },
  { figure: "75 of 76", label: "correctness checks passed", detail: "The figures the data gives, the charts, the table, a filter that filters, a search that searches. One check failed." },
];

/** How alike three builds of one brief came out: the share of the values any of the three used that all three used. */
const ALIKE: [string, string][] = [
  ["Fonts", "100%"],
  ["Text colours", "96%"],
  ["Background colours", "96%"],
  ["Text sizes", "78%"],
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

/** "Measured": the counts and how alike rebuilds look. The full results, how each was measured and their limits are in `docs/evals/built-pages.md`, which this page links to. */
export function MeasuredPage({ onOpen }: { onOpen(area: string): void }) {
  return (
    <div className="home claude">
      <Hero
        title="What we have measured so far"
        lead="One model was given six briefs for data pages, built each with Surfaces UI components and then made one change to each: twelve pages. Each was drawn in a browser and checked by a script, with nothing edited by hand."
        actions={
          <Button variant="primary" onClick={() => onOpen("docs?page=evals/built-pages")}>
            Read the full results and their limits
          </Button>
        }
      />
      <Section heading="Twelve pages, checked as drawn">
        <Measured />
      </Section>
      <Section heading="Three builds of the same brief" lead="Each brief was also built three times from nothing. Of everything the three pages used, this much was used by all three.">
        <table className="measured-table">
          <thead>
            <tr>
              <th scope="col">What the pages used</th>
              <th scope="col">Shared</th>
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
        <p className="hint">The look changes little between builds; the words and, within a few, the views do. A small sample from one model: the full results say what it does not show.</p>
      </Section>
    </div>
  );
}
