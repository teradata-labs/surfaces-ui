// The S5 evidence page: the sample record desk (an app document with no code, in the app catalog) run by `AppView`
// against a memory `DataSource` and memory `Operations`, with no `onAction` handler and no server of any kind.
// `run.mjs` drives it.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { DataSourceProvider, ThemeProvider } from "../../../../../packages/components/dist/index.js";
import "../../../../../packages/components/dist/styles.css";
import { appCatalog, validateApp, appOperationChecks } from "../../../../../packages/spec/dist/index.js";
import { AppView, appRenderers, useHashLocation } from "../../../../../packages/spec/dist/react/index.js";
import { recordDesk, recordsApp } from "../../../../../packages/spec/src/react/records.fixture.ts";

const params = new URLSearchParams(window.location.search);
// `?delay=700`: each save waits, so the button can be seen saving.
const desk = recordDesk({ delayMs: Number(params.get("delay") ?? 0) });
const app = recordsApp(appCatalog.id);
const { operations: definitions } = await desk.operations.listOperations({});
const problems = validateApp(app, appCatalog, appOperationChecks(definitions));
if (problems.length > 0) throw new Error(problems.map((problem) => `${problem.path}: ${problem.message}`).join("\n"));

function Desk() {
  const routing = useHashLocation();
  return <AppView app={app} catalog={appCatalog} renderers={appRenderers} {...routing} operations={desk.operations} operationDefinitions={definitions} storage={null} />;
}

createRoot(document.getElementById("app")!).render(
  <StrictMode>
    <ThemeProvider initialMode="system" storage={null} scope="scoped">
      <DataSourceProvider dataSource={desk.dataSource}>
        <Desk />
      </DataSourceProvider>
    </ThemeProvider>
  </StrictMode>,
);
// For the run script: the tickets as they are, what the backend logged, and a change made as someone else would.
Object.assign(window, { desk: { tickets: () => desk.tickets(), touch: (id: string, assignee: string) => desk.touch(id, assignee), runs: async () => (await desk.operations.listRuns({})).runs.map((run) => ({ operation: run.operationId, status: run.status })) } });
document.body.dataset.ready = "true";
