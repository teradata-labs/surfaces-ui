/**
 * What a drawn page shows, measured the same way for both sides: counts of the kinds of thing a person sees, taken
 * in the browser by `measure` and judged in Node by the pure checks in `evals.ts`.
 */
export interface Probe {
  /** Visible text of the page. */
  text: string;
  /** The page's own title: its first level-one heading, else its first level-two heading. */
  title: string;
  /** Charts: canvases and large drawings that are not icons. */
  charts: number;
  /** Tables and grids, and the most rows any of them shows. */
  tables: number;
  tableRows: number;
  /** Large numbers shown on their own (headline figures). */
  bigNumbers: number;
  /** Controls a person can type or choose in. */
  textInputs: number;
  selects: number;
  checkboxes: number;
  radios: number;
  textareas: number;
  searchBoxes: number;
  requiredInputs: number;
  /** Names of the choices offered: options, radio and checkbox labels, listbox items. */
  optionTexts: string[];
  buttons: number;
  buttonTexts: string[];
  links: number;
  tabs: number;
  tabTexts: string[];
  /** Column headings a person can sort by. */
  sortable: number;
  /** A way to go to another page of rows. */
  paging: boolean;
  headings: { h1: number; h2: number; h3: number };
  /** The page is wider than the window. */
  overflowX: boolean;
  /** Whether choosing a row in a table opened more (a dialog, a panel, or a good deal more text). Undefined when it was not tried. */
  rowOpens?: boolean;
  /** Charts counted over every tab of a tabbed page (each tab was opened in turn), and the most rows any table showed on any tab. Undefined on a page with no tabs. */
  chartsAcrossTabs?: number;
  tableRowsAcrossTabs?: number;
  /** The visible text of every tab of a tabbed page, joined (each tab was opened in turn). */
  textAcrossTabs?: string;
  /** Typing in the search box changed what the rows show. Undefined when not tried. */
  searchFilters?: boolean;
  /** What a multi-step form shows after each "Next" or "Review", its fields filled in first: the later steps. Undefined when not tried. */
  steps?: { text: string; buttonTexts: string[]; optionTexts: string[]; fieldLabels?: string[] }[];
  /** What the form offered under the other choices of its selects and radio groups (each was tried in turn): fields and words that appear only for one choice. Undefined when not tried. */
  revealed?: string;
  /** Every string a canvas on the page drew (axis labels, legends, stage and band names): it is read from the 2D context's `fillText`, so a chart is read the same way whichever library drew it. Undefined when not collected. */
  chartText?: string;
  /** What each step of a multi-step form showed once filled in, before Next was pressed (a supplier's risk tier appears only after the supplier is chosen). Undefined when not tried. */
  filledSteps?: string[];
  /** The most fields (inputs, selects, radio groups and choice lists, checkboxes) any step of a multi-step form showed once filled in. Undefined when not tried. */
  mostFieldsOnAStep?: number;
  /** The texts of the buttons shown while one filter was applied (a clear control may appear only then). Undefined when not tried. */
  buttonsWhenFiltered?: string[];
  /** Controls a person can pick with, of any make: native checkboxes and radios, elements with role checkbox, switch, radio, option or menuitemcheckbox, and buttons that carry aria-pressed or aria-checked. Visible ones only, an input inside a role element counted once. After the folds were opened, the larger of the two counts. */
  pickables?: number;
  /** The page's visible text once every folded part was opened the same way on both sides (`details`, and controls with aria-expanded false that open in place), plus any line seen while opening that the end state no longer shows (an accordion that opens one row at a time). Undefined when nothing was folded. */
  textExpanded?: string;
  /** What pressing Reject (or Decline) did: the label pressed (null when no such enabled button could be pressed) and the page's text before and after, a confirmation answered when one appeared. Undefined when not tried. */
  decision?: { clicked: string | null; before: string; after: string };
  /** One name for each distinct field the page shows (label, else aria-label, placeholder or name; a radio group once). */
  fieldLabels?: string[];
}

export const emptyProbe = (): Probe => ({ text: "", title: "", charts: 0, tables: 0, tableRows: 0, bigNumbers: 0, textInputs: 0, selects: 0, checkboxes: 0, radios: 0, textareas: 0, searchBoxes: 0, requiredInputs: 0, optionTexts: [], buttons: 0, buttonTexts: [], links: 0, tabs: 0, tabTexts: [], sortable: 0, paging: false, headings: { h1: 0, h2: 0, h3: 0 }, overflowX: false });

/** Runs in the page (it is serialised: no outside names). */
export function measureInPage(): Probe {
  const visible = (el: Element) => {
    const box = (el as HTMLElement).getBoundingClientRect();
    const style = getComputedStyle(el);
    return box.width > 0 && box.height > 0 && style.visibility !== "hidden" && style.display !== "none";
  };
  const all = (selector: string) => [...document.querySelectorAll(selector)].filter(visible);
  const text = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();
  const drawn = all("canvas, svg").filter((el) => {
    const box = (el as HTMLElement).getBoundingClientRect();
    return box.width >= 160 && box.height >= 90 && !el.closest("button, a, [role=button]");
  });
  // A chart drawn with plain boxes (bars as sized elements, no canvas or svg) counts too, on either side:
  // three or more empty, filled, individually sized boxes under one parent region, outside any table and any drawn chart.
  const isBar = (el: Element) => {
    if (el.children.length > 0 || text(el) !== "" || !el.hasAttribute("style")) return false;
    if (el.closest("table, [role=grid], [role=table], button, a, svg, canvas, input, select, label")) return false;
    const box = (el as HTMLElement).getBoundingClientRect();
    if (box.height < 3 || box.width < 2 || (box.height > 80 && box.width > 80)) return false;
    const bg = getComputedStyle(el).backgroundColor;
    return bg !== "transparent" && !/,\s*0\)$/.test(bg);
  };
  const barHomes = new Set<Element>();
  for (const bar of all("body *").filter(isBar)) {
    let home: Element | null = bar.parentElement;
    while (home && home !== document.body && [...home.querySelectorAll("*")].filter((el) => visible(el) && isBar(el)).length < 3) home = home.parentElement;
    if (!home || home === document.body) continue;
    const box = (home as HTMLElement).getBoundingClientRect();
    if (box.width >= 160 && box.height >= 60 && !drawn.some((el) => home!.contains(el))) barHomes.add(home);
  }
  const boxCharts = [...barHomes].filter((home) => ![...barHomes].some((other) => other !== home && other.contains(home))).length;
  const charts = drawn.length + boxCharts;
  const tables = all("table, [role=grid], [role=table], [role=treegrid]");
  const rowCount = (el: Element) => el.querySelectorAll("tr, [role=row]").length;
  const big = new Set<Element>();
  for (const el of all("body *")) {
    if (el.children.length > 0) continue;
    const own = text(el);
    if (own.length === 0 || own.length > 14 || !/^[-+−]?[$€£]?\d[\d,.]*\s?[%KMBkmb]?$/.test(own)) continue;
    if (parseFloat(getComputedStyle(el).fontSize) >= 20) big.add(el);
  }
  const inputs = all("input, textarea, select");
  const kind = (el: Element) => (el as HTMLInputElement).type;
  const textual = inputs.filter((el) => el.tagName === "INPUT" && ["text", "email", "tel", "number", "date", "password", "url", "search", ""].includes(kind(el)));
  const comboboxes = all("[role=combobox]");
  // What is on offer to a person: a hidden label or choice (display none, a collapsed section) is not. An `option` has no box of its own; it counts while its select does.
  const options = [...document.querySelectorAll("option, [role=option], [role=radio], label")].filter((el) => (el.tagName === "OPTION" ? visible(el.closest("select") ?? el) : visible(el))).map(text).filter(Boolean);
  const fieldNames = new Set<string>();
  for (const el of inputs) {
    const type = (el as HTMLInputElement).type;
    if (["hidden", "submit", "button", "reset", "image"].includes(type)) continue;
    const label = type === "radio" ? (el as HTMLInputElement).name : [...((el as HTMLInputElement).labels ?? [])].map(text).join(" ") || el.getAttribute("aria-label") || el.getAttribute("placeholder") || (el as HTMLInputElement).name || el.id;
    const clean = (label ?? "").toLowerCase().replace(/\(required\)|\(optional\)|\*/g, "").replace(/\s+/g, " ").trim();
    if (clean) fieldNames.add(clean);
  }
  // A single choice made from a list is one field however many options it has: a listbox, a list or grid of rows that can be pressed or selected, a group of buttons that are pressed to choose (aria-pressed), a group of selectable cards. Each group counts once; radios (native or role) are already counted by the line below.
  const choiceGroups = new Set<Element>();
  for (const el of all("[role=listbox]")) choiceGroups.add(el);
  for (const el of all(".sf-rowlist-pressable")) choiceGroups.add(el.parentElement ?? el);
  for (const el of all("[role=grid], [role=table], [role=treegrid]")) if (el.querySelector("[aria-selected]")) choiceGroups.add(el);
  for (const el of all("button[aria-pressed], [role=button][aria-pressed]")) {
    const group = el.parentElement;
    if (group && group.querySelectorAll(":scope > [aria-pressed]").length >= 2) choiceGroups.add(group);
  }
  for (const el of all("[aria-selected]:not([role=tab]):not([role=row]):not([role=gridcell]):not([role=option]):not([role=columnheader])")) {
    const group = el.parentElement;
    if (group && !group.closest("[role=grid], [role=listbox], [role=tablist]") && group.querySelectorAll(":scope > [aria-selected]").length >= 2) choiceGroups.add(group);
  }
  // A group inside another counted group is not a second field.
  const choiceLists = [...choiceGroups].filter((g) => ![...choiceGroups].some((o) => o !== g && o.contains(g))).filter((g) => !g.querySelector("input[type=radio], [role=radio]")).length;
  const buttons = all("button, [role=button], input[type=submit]");
  const tabs = all("[role=tab]");
  const sortables = all("[aria-sort], th button, [role=columnheader] button, [role=columnheader][tabindex]");
  const paging = all("button, a, [role=button]").some((el) => /^(next|previous|prev|›|»|‹|«|page \d|\d+)$/i.test(text(el)) || /next page|previous page|go to page|pagination/i.test(el.getAttribute("aria-label") ?? "")) || all("nav[aria-label*=agin i], [class*=pagination i]").length > 0;
  // Pickable controls: no library name, only what a person can pick with. An input inside a role element is that element's, not a second one.
  const countPickables = () => {
    const roles = "[role=checkbox], [role=switch], [role=radio], [role=option], [role=menuitemcheckbox]";
    const found = new Set<Element>();
    for (const el of all("input[type=checkbox], input[type=radio]")) if (!el.parentElement?.closest(roles)) found.add(el);
    for (const el of all(roles)) found.add(el);
    // A tick drawn by its label with the input itself hidden (display none): the visible label is what a person presses.
    for (const el of [...document.querySelectorAll("input[type=checkbox], input[type=radio]")]) {
      if (visible(el) || el.closest(roles)) continue;
      for (const label of [...((el as HTMLInputElement).labels ?? [])]) if (visible(label)) found.add(label);
    }
    for (const el of all("button[aria-pressed], [role=button][aria-pressed], button[aria-checked], [role=button][aria-checked]")) found.add(el);
    return found.size;
  };
  const documentWidth = document.documentElement.scrollWidth;
  const heading = all("h1, [role=heading][aria-level='1']")[0] ?? all("h2, [role=heading][aria-level='2']")[0];
  return {
    title: heading ? text(heading) : "",
    text: (document.body.innerText ?? "").replace(/\n{3,}/g, "\n\n"),
    charts,
    tables: tables.length,
    tableRows: Math.max(0, ...tables.map(rowCount)),
    bigNumbers: big.size,
    textInputs: textual.length + comboboxes.filter((el) => el.tagName !== "SELECT").length,
    selects: all("select").length + comboboxes.length,
    checkboxes: inputs.filter((el) => kind(el) === "checkbox").length,
    radios: inputs.filter((el) => kind(el) === "radio").length + all("[role=radio]").length + choiceLists,
    textareas: all("textarea").length,
    searchBoxes: inputs.filter((el) => kind(el) === "search" || /search|find|filter/i.test(`${el.getAttribute("placeholder") ?? ""} ${el.getAttribute("aria-label") ?? ""} ${el.getAttribute("name") ?? ""}`)).length + all("[role=searchbox]").length,
    requiredInputs: inputs.filter((el) => (el as HTMLInputElement).required || el.getAttribute("aria-required") === "true").length,
    optionTexts: options.slice(0, 400),
    buttons: buttons.length,
    buttonTexts: buttons.map(text).filter(Boolean).slice(0, 80),
    links: all("a[href]").length,
    tabs: tabs.length,
    tabTexts: tabs.map(text),
    sortable: sortables.length,
    paging,
    headings: { h1: all("h1, [role=heading][aria-level='1']").length, h2: all("h2, [role=heading][aria-level='2']").length, h3: all("h3, [role=heading][aria-level='3']").length },
    overflowX: documentWidth > window.innerWidth + 4,
    fieldLabels: [...fieldNames],
    pickables: countPickables(),
  };
}
