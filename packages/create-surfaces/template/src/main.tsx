import { Chat } from "@surfaces-ui/chat";
import { connectAgent, connectDataSource } from "@surfaces-ui/client-connect";
import { DataSourceProvider, ThemePicker, ThemeProvider } from "@surfaces-ui/components";
import { SurfacesDevTools } from "@surfaces-ui/devtools";
import { type AppDocument, analyticsCatalog, parseApp, validateApp, validateAppData } from "@surfaces-ui/spec";
import { AppView, lazyAnalyticsRenderers, useHashLocation } from "@surfaces-ui/spec/react";
import { browserStorage } from "@surfaces-ui/state";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@surfaces-ui/components/styles.css";
import "./app.css";
import document from "./app.json";

/**
 * The shell. Every screen of this app is in `app.json`: its pages, routes, navigation and shared values. Change that
 * file (or have an agent write it) to change the app; this file only connects it to the server and the chat.
 */

// The data server (`npm run serve`). Queries and the agent run there; the browser only draws.
const server = import.meta.env.VITE_SURFACES_URL ?? "http://localhost:5220";
const data = connectDataSource({ baseUrl: server });
const agent = connectAgent({ baseUrl: server });
const storage = browserStorage();

// The app is checked before it is drawn: a broken route, link or binding is named here, not found by clicking.
const parsed = parseApp(document);
const problems = "problems" in parsed ? parsed.problems : validateApp(parsed.app, analyticsCatalog);
if (problems.length > 0) throw new Error(`app.json has problems:\n${problems.map((p) => `${p.path}: ${p.message}`).join("\n")}`);
const app = (parsed as { app: AppDocument }).app;

// While developing, it is also checked against the data: a source, a table or a column that is not there is named in
// the console. Each distinct query is run once for its column names; no row is read.
if (import.meta.env.DEV) {
  void validateAppData(app, analyticsCatalog, data).then((report) => {
    if (report.problems.length > 0) console.warn(`app.json does not fit the data:\n${report.problems.map((p) => `${p.path}: ${p.message}`).join("\n")}`);
  });
}

function Shell() {
  const routing = useHashLocation();
  return (
    <ThemeProvider>
      <DataSourceProvider dataSource={data}>
        <AppView
          app={app}
          catalog={analyticsCatalog}
          renderers={lazyAnalyticsRenderers}
          {...routing}
          // What a document cannot hold: the chat, connected to the agent on the server.
          slots={{ chat: <Chat agent={agent} storage={storage} height="calc(100dvh - 4rem)" starters={["Show revenue by month as a chart", "Which stores sell the most?", "Show returns by reason"]} /> }}
          navFooter={
            <details className="app-theme">
              <summary>Theme</summary>
              <ThemePicker />
            </details>
          }
          onPage={({ title }) => {
            window.document.title = title === app.title ? app.title : `${title} · ${app.title}`;
          }}
        />
      </DataSourceProvider>
    </ThemeProvider>
  );
}

createRoot(window.document.getElementById("root")!).render(
  <StrictMode>
    {/* Dev tools: a button at the corner (or Ctrl+Shift+D) shows what an agent sent and what the page did with it.
        On while developing, absent from a production build. */}
    <SurfacesDevTools>
      <Shell />
    </SurfacesDevTools>
  </StrictMode>,
);
