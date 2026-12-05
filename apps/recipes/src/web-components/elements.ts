// A team's own web components: plain custom elements with shadow DOM and no framework. Nothing here knows about
// Surfaces UI or React; any page can use them. Colours come from the page's `--desk-*` custom properties, which
// reach inside every shadow root.

const BASE = `
  :host { font: 16px/1.5 system-ui, sans-serif; color: var(--desk-text); }
  * { box-sizing: border-box; }
  :focus-visible { outline: 3px solid var(--desk-focus); outline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) { * { transition: none !important; } }
`;

/** Gives an element an open shadow root with its styles and markup. */
function shadow(host: HTMLElement, css: string, html: string) {
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>${BASE}${css}</style>${html}`;
  return root;
}
let ids = 0;
const nextId = (prefix: string) => `${prefix}-${++ids}`;

/** `<desk-card heading="…">`: a bordered card with an optional heading over what is slotted in. */
export class DeskCard extends HTMLElement {
  static observedAttributes = ["heading"];
  readonly #title: HTMLElement;
  constructor() {
    super();
    const root = shadow(
      this,
      `section { display: grid; gap: 16px; padding: 16px; border: 1px solid var(--desk-border); border-radius: 8px; background: var(--desk-surface); }
       h2 { margin: 0; font-size: 1.25rem; font-weight: 600; } h2:empty { display: none; }
       ::slotted(*) { min-width: 0; }`,
      `<section part="card"><h2 part="heading"></h2><slot></slot></section>`,
    );
    this.#title = root.querySelector("h2")!;
  }
  attributeChangedCallback() {
    this.#title.textContent = this.getAttribute("heading") ?? "";
  }
}

/**
 * `<desk-field label="…" value="…" help="…" error="…" required multiline>`: a labelled text box. Fires `desk-input`
 * with what is typed (`detail`). With `error` the box is marked invalid and the words replace the help. `focus()`
 * puts focus in the box.
 */
export class DeskField extends HTMLElement {
  static observedAttributes = ["label", "value", "help", "error", "required", "multiline"];
  readonly #root: ShadowRoot;
  #box: HTMLInputElement | HTMLTextAreaElement | undefined;
  constructor() {
    super();
    this.#root = shadow(
      this,
      `.field { display: grid; gap: 4px; }
       label { font-weight: 600; } .required { font-weight: 400; color: var(--desk-muted); }
       input, textarea { font: inherit; color: var(--desk-text); background: var(--desk-input); width: 100%; min-height: 44px; padding: 8px 12px; border: 1px solid var(--desk-border-strong); border-radius: 6px; }
       textarea { min-height: 96px; resize: vertical; }
       [aria-invalid="true"] { border: 2px solid var(--desk-error); }
       .note { margin: 0; font-size: 0.875rem; color: var(--desk-muted); } .note:empty { display: none; }
       .note.error { color: var(--desk-error); font-weight: 600; }`,
      `<div class="field"><label></label><p class="note" aria-live="polite"></p></div>`,
    );
  }
  attributeChangedCallback(name: string) {
    // The box is made again only when it changes kind, so typing never loses focus or the caret.
    const multiline = this.hasAttribute("multiline");
    if (!this.#box || (name === "multiline" && (this.#box instanceof HTMLTextAreaElement) !== multiline)) this.#make(multiline);
    const box = this.#box!;
    const label = this.#root.querySelector("label")!;
    label.innerHTML = "";
    label.append(this.getAttribute("label") ?? "");
    if (this.hasAttribute("required")) label.insertAdjacentHTML("beforeend", ` <span class="required">(required)</span>`);
    const value = this.getAttribute("value") ?? "";
    if (box.value !== value) box.value = value;
    box.required = this.hasAttribute("required");
    const error = this.getAttribute("error");
    const note = this.#root.querySelector(".note")!;
    note.textContent = error || (this.getAttribute("help") ?? "");
    note.classList.toggle("error", !!error);
    if (error) box.setAttribute("aria-invalid", "true");
    else box.removeAttribute("aria-invalid");
  }
  #make(multiline: boolean) {
    const id = nextId("field");
    const box = document.createElement(multiline ? "textarea" : "input");
    box.id = id;
    const note = this.#root.querySelector(".note")!;
    note.id = `${id}-note`;
    box.setAttribute("aria-describedby", note.id);
    box.addEventListener("input", () => this.dispatchEvent(new CustomEvent("desk-input", { detail: box.value, bubbles: true, composed: true })));
    this.#root.querySelector("label")!.htmlFor = id;
    this.#box?.remove();
    note.before(box);
    this.#box = box;
  }
  override focus(options?: FocusOptions) {
    this.#box?.focus(options);
  }
}

/** `<desk-select label="…" value="…">` with `options` set as a property (`{ value, label }[]`). Fires `desk-input`. */
export class DeskSelect extends HTMLElement {
  static observedAttributes = ["label", "value"];
  readonly #root: ShadowRoot;
  #options: { value: string; label: string }[] = [];
  constructor() {
    super();
    const id = nextId("select");
    this.#root = shadow(
      this,
      `.field { display: grid; gap: 4px; } label { font-weight: 600; }
       select { font: inherit; color: var(--desk-text); background: var(--desk-input); min-height: 44px; padding: 8px 12px; border: 1px solid var(--desk-border-strong); border-radius: 6px; }`,
      `<div class="field"><label for="${id}"></label><select id="${id}"></select></div>`,
    );
    this.#root.querySelector("select")!.addEventListener("change", (event) => this.dispatchEvent(new CustomEvent("desk-input", { detail: (event.target as HTMLSelectElement).value, bubbles: true, composed: true })));
  }
  get options() {
    return this.#options;
  }
  set options(options: { value: string; label: string }[]) {
    this.#options = options;
    const select = this.#root.querySelector("select")!;
    select.replaceChildren(new Option("Choose one", ""), ...options.map((o) => new Option(o.label, o.value)));
    this.attributeChangedCallback();
  }
  attributeChangedCallback() {
    this.#root.querySelector("label")!.textContent = this.getAttribute("label") ?? "";
    this.#root.querySelector("select")!.value = this.getAttribute("value") ?? "";
  }
}

/**
 * `<desk-button variant="primary|secondary|danger" busy>label</desk-button>`: a button. Fires `desk-press`; while
 * `busy` it says so and does not fire.
 */
export class DeskButton extends HTMLElement {
  static observedAttributes = ["busy"];
  readonly #button: HTMLButtonElement;
  constructor() {
    super();
    const root = shadow(
      this,
      `button { font: inherit; font-weight: 600; min-height: 44px; min-width: 44px; padding: 8px 16px; border-radius: 6px; cursor: pointer;
         border: 1px solid var(--desk-accent); background: var(--desk-accent); color: var(--desk-on-accent); }
       :host([variant="secondary"]) button { background: transparent; color: var(--desk-accent-text); }
       :host([variant="danger"]) button { border-color: var(--desk-error); background: var(--desk-error); color: var(--desk-on-error); }
       [aria-disabled="true"] { opacity: 0.75; cursor: progress; }`,
      `<button part="button" type="button"><slot></slot></button>`,
    );
    this.#button = root.querySelector("button")!;
    this.#button.addEventListener("click", () => {
      if (!this.hasAttribute("busy")) this.dispatchEvent(new CustomEvent("desk-press", { bubbles: true, composed: true }));
    });
  }
  attributeChangedCallback() {
    if (this.hasAttribute("busy")) this.#button.setAttribute("aria-disabled", "true");
    else this.#button.removeAttribute("aria-disabled");
  }
}

/** `<desk-alert severity="info|warning|error">text</desk-alert>`. An error is announced (`role="alert"`). */
export class DeskAlert extends HTMLElement {
  static observedAttributes = ["severity"];
  readonly #box: HTMLElement;
  constructor() {
    super();
    const root = shadow(
      this,
      `div { padding: 12px 16px; border-radius: 6px; border-left: 4px solid var(--desk-info); background: var(--desk-info-bg); }
       :host([severity="warning"]) div { border-color: var(--desk-warning); background: var(--desk-warning-bg); }
       :host([severity="error"]) div { border-color: var(--desk-error); background: var(--desk-error-bg); }
       :host([severity="success"]) div { border-color: var(--desk-success); background: var(--desk-success-bg); }`,
      `<div part="alert"><slot></slot></div>`,
    );
    this.#box = root.querySelector("div")!;
  }
  attributeChangedCallback() {
    if (this.getAttribute("severity") === "error") this.#box.setAttribute("role", "alert");
    else this.#box.removeAttribute("role");
  }
}

/**
 * What `<desk-confirm>` asks about. */
export interface DeskQuestion {
  title: string;
  detail: string;
  reasonRequired?: boolean;
  irreversible?: boolean;
}
/** A person's answer: allowed or not, and why. */
export interface DeskAnswer {
  allow: boolean;
  reason: string;
}

/**
 * `<desk-confirm>`: asks a person to approve something, in a modal `<dialog>`. `ask(question)` resolves with their
 * answer, or with nothing if they cancel. A reason is asked for where one is required, and a change that cannot be
 * undone is allowed only once they type "confirm".
 */
export class DeskConfirm extends HTMLElement {
  readonly #root: ShadowRoot;
  constructor() {
    super();
    this.#root = shadow(
      this,
      `dialog { width: min(520px, calc(100vw - 32px)); border: 1px solid var(--desk-border); border-radius: 8px; padding: 24px; background: var(--desk-surface); color: var(--desk-text); }
       dialog::backdrop { background: rgb(0 0 0 / 0.5); }
       h2 { margin: 0 0 8px; font-size: 1.25rem; } p { margin: 0 0 12px; }
       .warning { padding: 8px 12px; border-left: 4px solid var(--desk-warning); background: var(--desk-warning-bg); font-weight: 600; }
       .actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 16px; }
       [hidden] { display: none !important; }`,
      `<dialog aria-labelledby="t" aria-describedby="d">
         <h2 id="t"></h2><p id="d"></p><p class="warning" hidden>This cannot be undone.</p>
         <desk-field class="reason" label="Reason" required multiline hidden></desk-field>
         <desk-field class="word" label='Type "confirm" to allow it' hidden></desk-field>
         <div class="actions">
           <desk-button class="cancel" variant="secondary">Cancel</desk-button>
           <desk-button class="no" variant="secondary">Don't allow</desk-button>
           <desk-button class="yes">Allow</desk-button>
         </div>
       </dialog>`,
    );
  }
  ask(request: DeskQuestion): Promise<DeskAnswer | undefined> {
    const $ = <T extends Element>(selector: string) => this.#root.querySelector<T>(selector)!;
    const dialog = $<HTMLDialogElement>("dialog");
    const irreversible = request.irreversible === true;
    const reason = $<DeskField>(".reason");
    const word = $<DeskField>(".word");
    let typedReason = "";
    let typedWord = "";
    $("h2").textContent = request.title;
    $("#d").textContent = request.detail;
    $<HTMLElement>(".warning").hidden = !irreversible;
    reason.hidden = !request.reasonRequired;
    word.hidden = !irreversible;
    reason.setAttribute("value", "");
    word.setAttribute("value", "");
    const yes = $<DeskButton>(".yes");
    yes.setAttribute("variant", irreversible ? "danger" : "primary");
    const ready = () => (!request.reasonRequired || typedReason.trim() !== "") && (!irreversible || typedWord.trim().toLowerCase() === "confirm");
    const mark = () => yes.shadowRoot!.querySelector("button")!.setAttribute("aria-disabled", String(!ready()));
    mark();
    return new Promise((resolve) => {
      const listeners = new AbortController();
      const done = (answer: DeskAnswer | undefined) => {
        listeners.abort();
        if (typeof dialog.close === "function") dialog.close();
        else dialog.removeAttribute("open");
        resolve(answer);
      };
      const { signal } = listeners;
      reason.addEventListener("desk-input", (e) => ((typedReason = (e as CustomEvent<string>).detail), mark()), { signal });
      word.addEventListener("desk-input", (e) => ((typedWord = (e as CustomEvent<string>).detail), mark()), { signal });
      $(".cancel").addEventListener("desk-press", () => done(undefined), { signal });
      $(".no").addEventListener("desk-press", () => done({ allow: false, reason: typedReason }), { signal });
      yes.addEventListener("desk-press", () => ready() && done({ allow: true, reason: typedReason }), { signal });
      dialog.addEventListener("cancel", () => done(undefined), { signal });
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
    });
  }
}

/** Defines every element once, whatever imports this. */
export function defineDeskElements() {
  const all = { "desk-card": DeskCard, "desk-field": DeskField, "desk-select": DeskSelect, "desk-button": DeskButton, "desk-alert": DeskAlert, "desk-confirm": DeskConfirm };
  for (const [name, element] of Object.entries(all)) if (!customElements.get(name)) customElements.define(name, element);
}
