import { approvalDigest } from "@surfaces-ui/data";
import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import { supportDesk } from "./desk.js";

// The page: the desk's backend runs in memory here; yours is a server, reached with `httpOperations` (see own-operations).
const desk = supportDesk();
const { operations: operationDefinitions } = await desk.operations.listOperations({});
const mode = new URLSearchParams(window.location.search).get("mode") === "dark" ? "dark" : "light";
createRoot(document.getElementById("app")!).render(<App operations={desk.operations} operationDefinitions={operationDefinitions} digest={approvalDigest} mode={mode} />);
