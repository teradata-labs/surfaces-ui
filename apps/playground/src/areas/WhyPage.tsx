import { Button, Hero, Section } from "@surfaces-ui/components";

/**
 * The headline figures of the comparison with free-form HTML, three at most. Each is from the round in
 * `docs/evals/pages-against-html.md` headed "The same six briefs on the released library"; change one only with
 * that page.
 */
export const EVIDENCE = [
  { figure: "2.9×", label: "faster to write", detail: "786 seconds against 2,284 for twelve pages and their changes." },
  { figure: "47%", label: "of the cost", detail: "$2.02 against $4.33 at the same model's prices." },
  { figure: "96%", label: "of text colours the same on every rebuild", detail: "3% for free-form HTML: the look holds from one build to the next." },
];

/** What else the same runs found, as rows of the two sides. From the same two sections of the write-up. */
const ROWS: [string, string, string][] = [
  ["Seconds to build a page, on average", "107", "256"],
  ["Seconds to change a page, on average", "24", "125"],
  ["Correctness checks passed, of 76", "75", "74"],
  ["Pages with an accessibility violation, of 12", "0", "4"],
  ["Pages with a layout fault on a phone, of 12", "0", "2"],
  ["Fonts shared by three builds of one brief", "100%", "46%"],
  ["Text sizes shared by three builds", "78%", "26%"],
  ["Spread in the number of charts across three builds", "6%", "38%"],
];

/** The three figures, for this page and any other that quotes them. */
export function Evidence() {
  return (
    <dl className="claude-evidence">
      {EVIDENCE.map((one) => (
        <div key={one.label}>
          <dt>{one.label}</dt>
          <dd className="claude-figure">{one.figure}</dd>
          <dd className="hint">{one.detail}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Why build with components: what the comparison with free-form HTML found, what it did not measure, and where it is written up. */
export function WhyPage({ onOpen }: { onOpen(area: string): void }) {
  return (
    <div className="home claude">
      <Hero
        title="Faster, cheaper and the same look every time"
        lead="One model built the same six data pages two ways and then changed each: as Surfaces UI components, and as free-form HTML with Anthropic's frontend-design skill. Every page was drawn in a browser and checked."
        actions={
          <Button variant="primary" onClick={() => onOpen("docs?page=evals/pages-against-html")}>
            Read how it was measured
          </Button>
        }
      />
      <Section heading="The headline">
        <Evidence />
      </Section>
      <Section heading="The rest of what was measured" lead="The same runs, side by side.">
        <table className="why-table">
          <thead>
            <tr>
              <th scope="col">Measure</th>
              <th scope="col">Surfaces UI</th>
              <th scope="col">Free-form HTML</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map(([measure, ours, html]) => (
              <tr key={measure}>
                <th scope="row">{measure}</th>
                <td>{ours}</td>
                <td>{html}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
      <Section heading="What this does not say" lead="The limits matter as much as the figures.">
        <ul className="why-limits">
          <li>It measured dashboards and list pages. Decks and reports have not been compared.</li>
          <li>The samples are small: six briefs, built three times each.</li>
          <li>Design was not scored. Past a floor of legibility, how a page looks is taste.</li>
          <li>Times come from runs through an agent harness, so they include its overhead on both sides.</li>
          <li>The content is not identical from build to build on either side: the model still chooses the words.</li>
        </ul>
      </Section>
    </div>
  );
}
