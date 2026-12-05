import { createRoot } from "react-dom/client";
import { ComputeConsole } from "./App.js";
import { computeBackend } from "./compute.js";

// The page: the platform's backend runs in memory here; yours is the platform's API, reached over HTTP.
const platform = computeBackend();
const { operations: operationDefinitions } = await platform.operations.listOperations({});
const mode = new URLSearchParams(window.location.search).get("mode") === "dark" ? "dark" : "light";
createRoot(document.getElementById("app")!).render(<ComputeConsole dataSource={platform.dataSource} operations={platform.operations} operationDefinitions={operationDefinitions} mode={mode} />);
document.body.dataset.ready = "true";
