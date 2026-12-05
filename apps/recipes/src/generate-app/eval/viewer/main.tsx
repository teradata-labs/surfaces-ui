import { connectDataSource } from "@surfaces-ui/client-connect";
import { DataSourceProvider, ThemeProvider } from "@surfaces-ui/components";
import "@surfaces-ui/components/styles.css";
import "./viewer.css";
import { type AppDocument, analyticsCatalog, parseApp, validateApp } from "@surfaces-ui/spec";
import { AppView, lazyAnalyticsRenderers, useHashLocation } from "@surfaces-ui/spec/react";
import { createRoot } from "react-dom/client";

/**
 * The shell `create-surfaces` writes, without its chat and dev tools: one generated app, read from `?app=<id>`,
 * drawn by `AppView` with its route in the hash and its rows from the data server. Light mode, so every app is
 * checked and photographed the same way.
 */
const query = new URLSearchParams(window.location.search);
const data = connectDataSource({ baseUrl: query.get("server") ?? "http://127.0.0.1:5220" });

function Shell({ app }: { app: AppDocument }) {
  const routing = useHashLocation();
  return (
    <ThemeProvider storage={null} initialMode="light">
      <DataSourceProvider dataSource={data}>
        <AppView
          app={app}
          catalog={analyticsCatalog}
          renderers={lazyAnalyticsRenderers}
          {...routing}
          onPage={({ title }) => {
            window.document.title = title === app.title ? app.title : `${title} · ${app.title}`;
          }}
        />
      </DataSourceProvider>
    </ThemeProvider>
  );
}

const root = createRoot(window.document.getElementById("root")!);
const response = await fetch(`/eval-app/${encodeURIComponent(query.get("app") ?? "")}.json`);
const parsed = parseApp(await response.json());
const problems = "problems" in parsed ? parsed.problems : validateApp(parsed.app, analyticsCatalog);
if (problems.length > 0) throw new Error(`The app has problems:\n${problems.map((p) => `${p.path}: ${p.message}`).join("\n")}`);
root.render(<Shell app={(parsed as { app: AppDocument }).app} />);
