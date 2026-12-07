import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@surfaces-ui/components/styles.css";
import "./studio.css";
import { Studio } from "./Studio.js";
import { sampleBackend } from "./sample.js";

// With no Studio process behind the window, it opens the sample project and says so.
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Studio backend={sampleBackend()} />
  </StrictMode>,
);
