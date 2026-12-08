import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@surfaces-ui/components/styles.css";
import "./studio.css";
import { App } from "./App.js";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
