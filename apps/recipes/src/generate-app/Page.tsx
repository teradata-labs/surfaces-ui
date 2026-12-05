import { DataSourceProvider, ThemeProvider } from "@surfaces-ui/components";
import { memoryDataSource } from "@surfaces-ui/data";
import { type AppDocument, analyticsCatalog } from "@surfaces-ui/spec";
import { AppView, analyticsRenderers, useHashLocation } from "@surfaces-ui/spec/react";
import { useMemo, useState } from "react";
import { appAgent } from "./agent.js";
import { customers, replies, scripted, toolAnswers } from "./script.js";

interface Round {
  /** What `write_app` answered: the problems, or that the app was kept. */
  answer: string;
  refused: boolean;
}

/** The lines of a refusal that name a problem: "- /pages/…: what is wrong". */
const problemsOf = (answer: string) => answer.split("\n").filter((line) => line.startsWith("- ")).map((line) => line.slice(2));

/**
 * The recipe as a page: one press runs the turn, each `write_app` and what it was told are listed, and the app that
 * was kept runs beneath. The model is scripted (`script.ts`): its replies are fixed and replayed through the real
 * Anthropic adapter, so the checks, the tool and the app are real and no model is called.
 */
export function Page() {
  const dataSource = useMemo(() => memoryDataSource({ tables: { customers } }), []);
  const [state, setState] = useState<"idle" | "running" | "done">("idle");
  const [rounds, setRounds] = useState<Round[]>([]);
  const [app, setApp] = useState<AppDocument>();
  const routing = useHashLocation();

  async function generate() {
    setState("running");
    setRounds([]);
    setApp(undefined);
    const { client, sent } = scripted(replies());
    const agent = appAgent(dataSource, (kept) => setApp(kept), client);
    for await (const _ of agent.send({ input: { case: "text", value: "Build me a small CRM over customers" } })) void _;
    setRounds(toolAnswers(sent).map((answer) => ({ answer: answer.text, refused: answer.refused })));
    setState("done");
  }

  return (
    <ThemeProvider storage={null}>
      <main className="recipe">
        <h1>Generate a whole app</h1>
        <p className="recipe-note">
          <strong>The model on this page is scripted.</strong> Its three apps are fixed text, replayed through the real Anthropic adapter. The checks, <code>write_app</code> and the app that runs
          are real; no model is called.
        </p>
        <button type="button" className="sf-button" data-variant="primary" onClick={generate} aria-disabled={state === "running"}>
          {state === "idle" ? "Generate the app" : "Generate it again"}
        </button>
        <section aria-label="What the model was told" aria-live="polite">
          {state === "done" && (
            <ol className="recipe-rounds">
              {rounds.map((round, index) => (
                <li key={index} data-refused={round.refused}>
                  <h2>
                    App {index + 1}: {round.refused ? `sent back with ${problemsOf(round.answer).length === 1 ? "1 problem" : `${problemsOf(round.answer).length} problems`}` : "kept"}
                  </h2>
                  {round.refused ? (
                    <ul>
                      {problemsOf(round.answer).map((problem) => (
                        <li key={problem}>
                          <code>{problem.slice(0, problem.indexOf(": "))}</code>
                          {problem.slice(problem.indexOf(": ") + 1)}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>No problems in the document, and every source, statement and column is in the data.</p>
                  )}
                </li>
              ))}
            </ol>
          )}
        </section>
        {app && (
          <section aria-label="The app that was kept" className="recipe-app">
            <DataSourceProvider dataSource={dataSource}>
              <AppView app={app} catalog={analyticsCatalog} renderers={analyticsRenderers} {...routing} storage={null} />
            </DataSourceProvider>
          </section>
        )}
      </main>
    </ThemeProvider>
  );
}
