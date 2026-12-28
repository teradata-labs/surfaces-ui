import { Button, CodeBlock, DeviceFrame, FeatureGrid, Hero, Section } from "@surfaces-ui/components";
import { LiveDeck } from "../documentDemos.js";
import { Evidence } from "./WhyPage.js";
import { REPOSITORY } from "../guides.js";

/** The lines a person pastes into Claude Code, or the Code tab of the desktop app, to get both plugins. */
export const INSTALL = ["/plugin marketplace add teradata-labs/surfaces-ui", "/plugin install surfaces-analytics@surfaces-ui", "/plugin install surfaces-documents@surfaces-ui"].join("\n");

/** The two plugins, each a card that opens what it installs and does. */
const PLUGINS = [
  {
    id: "docs?page=surfaces-analytics",
    title: "Surfaces Analytics",
    line: "Dashboards and data pages over your own database, with skills for charts, cleaning and approvals, and a limit you set on what Claude may read.",
  },
  {
    id: "docs?page=claude",
    title: "Surfaces Documents",
    line: "A slide deck or a written report that opens with its own editor. You change it by hand or ask Claude, and save PowerPoint or Word.",
  },
];

/**
 * "Try it with your own model": what to paste into Claude, the two plugins, the documents editor running live on a
 * sample deck, and the comparison that says why. Reads no picked data.
 */
export function ClaudePage({ onOpen }: { onOpen(area: string): void }) {
  return (
    <div className="home claude">
      <Hero
        title="Try it with your own model"
        lead="Two plugins put Surfaces UI into Claude: one for dashboards and data pages, one for decks and reports. Paste three lines into Claude Code or the desktop app's Code tab."
        media={<CodeBlock code={INSTALL} language="text" label="Install both plugins" className="claude-install" />}
        actions={
          <>
            <Button variant="primary" onClick={() => onOpen("docs?page=claude")}>
              Read the install guide
            </Button>
            <a className="sf-site-link" href={`${REPOSITORY}/releases`}>
              Desktop extension for inline views
            </a>
          </>
        }
      />
      <Section heading="Two plugins" lead="Each works without the other. Both are skills over the same components, so a chart looks and behaves the same in a page, a deck and a report.">
        <FeatureGrid label="Plugins" items={PLUGINS} onSelect={onOpen} />
      </Section>
      <Section heading="Why build data pages with components" lead="Measured on dashboards and list pages, which is what the analytics plugin builds; decks and reports have not been compared yet. One model built the same six data pages both ways and then changed each: as Surfaces UI components, and as free-form HTML with Anthropic's frontend-design skill.">
        <Evidence />
        <p className="hint">
          Both ways passed nearly every correctness check (75 and 74 of 76). No Surfaces UI page had an accessibility violation; four of the twelve HTML pages did.{" "}
          <a
            className="sf-site-link"
            href="why/"
            onClick={(event) => {
              event.preventDefault();
              onOpen("why");
            }}
          >
            See everything that was measured, and its limits
          </a>
        </p>
      </Section>
      <Section heading="A deck, as it opens in Claude" lead="This is the editor the documents plugin opens as a Claude artifact, running here on a sample deck with made-up numbers. Type over a title, move the chart, add a slide. Nothing leaves this page.">
        <DeviceFrame devices={["desktop"]} title="Claude" label="The deck editor on a sample deck" className="claude-canvas">
          <LiveDeck height="44rem" />
        </DeviceFrame>
        <p className="hint">
          The editor is a component, not a part of Claude: any app with a model can place it.{" "}
          <a
            className="sf-site-link"
            href="catalog/DeckEditor/"
            onClick={(event) => {
              event.preventDefault();
              onOpen("catalog?component=DeckEditor");
            }}
          >
            See its props, its chat with a model of your choice, and the report and canvas editors
          </a>
        </p>
      </Section>
    </div>
  );
}
