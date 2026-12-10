import { ThemeProvider } from "@surfaces-ui/components";
import wasmUrl from "manifold-3d/manifold.wasm?url";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import "@surfaces-ui/components/styles.css";
import "./app.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <App wasmUrl={wasmUrl} />
    </ThemeProvider>
  </StrictMode>,
);
