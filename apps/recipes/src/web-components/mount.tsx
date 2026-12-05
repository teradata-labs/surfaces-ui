// The other way round: the whole app as one web component, `<desk-app>`, for a page that is not React. It draws into
// its own shadow root, with the desk's styles there, so nothing on the page reaches in and nothing leaks out.
import { approvalDigest } from "@surfaces-ui/data";
import { type Root, createRoot } from "react-dom/client";
import { App } from "./App.js";
import { supportDesk } from "../mui-components/desk.js";
import { deskTheme } from "./theme.js";

export class DeskApp extends HTMLElement {
  #root: Root | undefined;
  async connectedCallback() {
    const shadow = this.shadowRoot ?? this.attachShadow({ mode: "open" });
    shadow.innerHTML = `<style>${deskTheme}</style><div></div>`;
    // The desk's backend runs in memory here; yours is a server, reached with `httpOperations` (see own-operations).
    const desk = supportDesk();
    const { operations: operationDefinitions } = await desk.operations.listOperations({});
    this.#root = createRoot(shadow.querySelector("div")!);
    this.#root.render(<App operations={desk.operations} operationDefinitions={operationDefinitions} digest={approvalDigest} />);
  }
  disconnectedCallback() {
    this.#root?.unmount();
  }
}

if (!customElements.get("desk-app")) customElements.define("desk-app", DeskApp);
