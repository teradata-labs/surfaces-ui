import { Button, CodeBlock, FeatureGrid, Hero, Section } from "@surfaces-ui/components";
import { REPOSITORY } from "../guides.js";

/** The one line that starts a whole app, and the one that adds the components to an app a person already has. */
export const CREATE = "npx create-surfaces my-app";
export const ADD = "npm install @surfaces-ui/components @surfaces-ui/data react react-dom";

/** Where to go next, by what a person is building. Each card opens a guide. */
const NEXT = [
  { id: "docs?page=getting-started", title: "Getting started", line: "Install, wrap your app in a theme and draw a first table and chart." },
  { id: "docs?page=build-an-app", title: "Build an app, step by step", line: "A storefront and a database console, each tested in a browser." },
  { id: "docs?page=agent-integration", title: "Let an agent draw it", line: "Give a model the catalog and it answers with live components in a chat or a page." },
  { id: "docs?page=adapters", title: "Use your own backend", line: "Every service is an interface you implement. No Surfaces UI server in production." },
  { id: "docs?page=packages", title: "Which packages to install", line: "What each package is for, and which ones you can leave out." },
  { id: "docs?page=recipes/README", title: "Recipes", line: "Runnable examples: a chat over your data, a dashboard with cross-filtering, a form that writes back." },
];

/** "In your own app": the two commands, then the guides by what a person is building. Reads no picked data. */
export function StartPage({ onOpen }: { onOpen(area: string): void }) {
  return (
    <div className="home claude">
      <Hero
        title="Put it in your own app"
        lead="Start a whole app with one command: a dashboard, a chat that draws live components, and a data server with six sample datasets. Or add the components to an app you already have."
        media={
          <div className="start-commands">
            <CodeBlock code={CREATE} language="bash" label="Start a new app" className="claude-install" />
            <CodeBlock code={ADD} language="bash" label="Add to an app you have" className="claude-install" />
          </div>
        }
        actions={
          <>
            <Button variant="primary" onClick={() => onOpen("docs?page=getting-started")}>
              Read getting started
            </Button>
            <a className="sf-site-link" href={REPOSITORY}>
              Source on GitHub
            </a>
          </>
        }
      />
      <Section heading="Where to go next" lead="Pick by what you are building.">
        <FeatureGrid label="Guides" items={NEXT} onSelect={onOpen} />
      </Section>
      <Section heading="Try before you install" lead="Everything on this site runs the real components over sample data in your browser.">
        <FeatureGrid
          label="Places to try it"
          items={[
            { id: "composer", title: "Playground", line: "Build a page with an agent or by hand." },
            { id: "documents", title: "Documents", line: "Write a deck or a report in its editor." },
            { id: "catalog", title: "Components", line: "Every component with live props and its code." },
          ]}
          onSelect={onOpen}
        />
      </Section>
    </div>
  );
}
