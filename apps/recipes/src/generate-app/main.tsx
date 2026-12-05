import { createRoot } from "react-dom/client";
import "@surfaces-ui/components/styles.css";
import "./page.css";
import { Page } from "./Page.js";

createRoot(document.getElementById("app")!).render(<Page />);
