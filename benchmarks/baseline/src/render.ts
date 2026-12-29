import { appendFileSync } from "node:fs";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import react from "@vitejs/plugin-react";
import { type Browser, type Locator, type Page, chromium } from "playwright";
import { type ViteDevServer, createServer } from "vite";
import { recordDefects } from "./defects.ts";
import { type Probe, emptyProbe, measureInPage } from "./probe.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
export const VIEWPORT = { width: 1440, height: 900 };

export interface PageShot {
  /** Drawn at all: the page loaded and had content. */
  rendered: boolean;
  screenshot?: string;
  consoleErrors: string[];
  failedRequests: string[];
  /** Notices the renderer drew in place of a component, and failed queries it reported. */
  notices: string[];
  alerts: string[];
  axe: { id: string; impact: string | null; nodes: number; help: string }[];
  probe: Probe;
  /** Height of the whole page in pixels. */
  height: number;
}

/**
 * Chromium: the one `BENCH_CHROMIUM` names, else Playwright's own, else (when Playwright's own build for this version
 * is not installed) the newest headless shell already in Playwright's cache. Nothing is downloaded.
 */
export async function launch(): Promise<Browser> {
  const executablePath = process.env.BENCH_CHROMIUM;
  if (executablePath) return chromium.launch({ executablePath });
  try {
    return await chromium.launch();
  } catch (error) {
    const cache = path.join(homedir(), "Library", "Caches", "ms-playwright");
    const found = existsSync(cache) ? readdirSync(cache).filter((d) => d.startsWith("chromium_headless_shell-")).sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1])) : [];
    for (const dir of found) {
      const candidate = path.join(cache, dir, "chrome-headless-shell-mac-arm64", "chrome-headless-shell");
      if (existsSync(candidate)) return chromium.launch({ executablePath: candidate });
    }
    throw error;
  }
}

/** The viewer on a port of its own, serving each surface's JSON from `docsDir`. */
export async function startViewer(docsDir: string, port: number): Promise<ViteDevServer> {
  const server = await createServer({
    root: path.join(here, "viewer"),
    configFile: false,
    logLevel: "error",
    server: { port, strictPort: true, host: "127.0.0.1" },
    optimizeDeps: { force: false },
    plugins: [
      react(),
      {
        name: "bench-docs",
        configureServer(vite) {
          vite.middlewares.use("/bench-doc", (request, response) => {
            const name = path.basename(decodeURIComponent((request.url ?? "").split("?")[0] ?? ""));
            try {
              response.setHeader("content-type", "application/json").end(readFileSync(path.join(docsDir, name)));
            } catch {
              response.statusCode = 404;
              response.end("{}");
            }
          });
        },
      },
    ],
  });
  await server.listen();
  return server;
}

async function settle(page: Page) {
  await page.waitForLoadState("networkidle", { timeout: 25_000 }).catch(() => undefined);
  await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]') && document.body.innerText.trim().length > 0, undefined, { timeout: 25_000 }).catch(() => undefined);
  await page.waitForTimeout(800);
  await page.evaluate(() => document.fonts.ready).catch(() => undefined);
}

/** The text of the elements that match and are visible: a hidden error banner a page keeps ready (`hidden`, `role="alert"`) is not an alert on the page. */
const texts = (page: Page, selector: string) => page.locator(selector).evaluateAll((nodes) => nodes.filter((n) => (n as HTMLElement).checkVisibility?.() ?? true).map((n) => (n.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 200)).filter(Boolean));

/** Tries what a person would try on a list: choose a row, type in the search box. Each is yes, no, or not tried. */
async function interact(page: Page, probe: Probe): Promise<Pick<Probe, "rowOpens" | "searchFilters">> {
  const out: Pick<Probe, "rowOpens" | "searchFilters"> = {};
  try {
    const rows = page.locator('table tbody tr, [role="grid"] [role="row"]:not(:first-child), [role="table"] [role="row"]:not(:first-child)');
    if ((await rows.count()) > 1) {
      const before = await page.evaluate(() => document.body.innerText.split("\n").map((l) => l.trim()).filter(Boolean));
      await rows.nth(1).click({ timeout: 3000 }).catch(() => undefined);
      await page.waitForTimeout(700);
      const after = await page.evaluate((had) => { const seen = new Set(had); return { fresh: document.body.innerText.split("\n").map((l) => l.trim()).filter((l) => l && !seen.has(l)).join(" ").length, dialog: !!document.querySelector('[role="dialog"]:not([hidden]), [role="complementary"], aside') }; }, before);
      out.rowOpens = after.dialog || after.fresh > 80;
      await page.keyboard.press("Escape").catch(() => undefined);
      await page.waitForTimeout(300);
    }
  } catch {
    out.rowOpens = false;
  }
  try {
    // A list drawn as cards has buttons, not table rows: try the first one that says it opens something. One that only sends an event
    // to an agent changes nothing on the page, and that is what is reported.
    if (out.rowOpens === undefined) {
      const open = page.getByRole("button", { name: /^(open|view|details?|select|show)\b/i }).first();
      if ((await open.count()) > 0) {
        const before = await page.evaluate(() => document.body.innerText.split("\n").map((l) => l.trim()).filter(Boolean));
        await open.click({ timeout: 3000 }).catch(() => undefined);
        await page.waitForTimeout(700);
        const after = await page.evaluate((had) => { const seen = new Set(had); return { fresh: document.body.innerText.split("\n").map((l) => l.trim()).filter((l) => l && !seen.has(l)).join(" ").length, dialog: !!document.querySelector('[role="dialog"]:not([hidden]), [role="complementary"], aside') }; }, before);
        out.rowOpens = after.dialog || after.fresh > 80;
      }
    }
  } catch {
    out.rowOpens = false;
  }
  try {
    if (probe.searchBoxes > 0) {
      const box = page.locator('input[type="search"], input[placeholder*="earch" i], input[aria-label*="earch" i], [role="searchbox"]').first();
      const rowsText = () => page.evaluate(() => [...document.querySelectorAll('table tbody tr, [role="row"]')].map((r) => r.textContent ?? "").join("|"));
      const before = await rowsText();
      await box.fill("an", { timeout: 3000 });
      await page.waitForTimeout(900);
      out.searchFilters = (await rowsText()) !== before;
      await box.fill("");
    }
  } catch {
    out.searchFilters = false;
  }
  return out;
}

/** A button that moves a form on a step: Next, Continue, Review, Proceed; never Back, Previous or Edit. */
export const isNextStep = (label: string) => /\b(next|continue|review|proceed)\b/i.test(label) && !/\b(back|previous|prev|edit|cancel)\b/i.test(label);

/**
 * A plausible value for an empty text field, from what the field is for: `hint` is its type, placeholder, name and label,
 * `around` the words next to it (a help line such as "Digits only."), `pattern` and `inputmode` its own attributes. A field that
 * asks for digits gets digits (a form that checks what it is given would not let "Sam" through as an ID, whichever side wrote it).
 */
export function valueFor(hint: string, around = "", pattern = "", inputmode = "", today = new Date()): string {
  const both = `${hint} ${around}`;
  if (/e-?mail|@/i.test(hint)) return "sam.lee@example.com";
  if (/phone|mobile|tel\b/i.test(hint)) return "5550100123";
  // The kind of date first: "Date the fee was charged" is a date, whatever else its words say.
  const week = () => new Date(today.getTime() - 7 * 86_400_000).toISOString().slice(0, 10);
  // A date that looks ahead (a promised, due, expected or delivery date; a form may refuse one in the past).
  const ahead = () => new Date(today.getTime() + 30 * 86_400_000).toISOString().slice(0, 10);
  const looksAhead = /\b(promised|due|expected|deliver\w*|arriv\w*|ship\w* date|target date|new date|required by|needed by|deadline|scheduled|follow-?up|renewal|expir\w*)\b/i.test(hint);
  const birth = /birth|dob/i.test(both);
  if (looksAhead && (/^date\b/.test(hint.trim()) || /\b(date|dd\/mm|mm\/dd|yyyy)/i.test(hint))) return ahead();
  if (/^date\b/.test(hint.trim())) return birth ? "1990-05-17" : week();
  if (/\b(date|dd\/mm|mm\/dd|yyyy)/i.test(hint)) return birth ? "1990-05-17" : week();
  if (/^number\b/.test(hint.trim())) return "1";
  if (/\bamount|\bfee\b|\bprice|\bcost|\bsum\b|\$/i.test(hint)) return "25";
  if (/digits?\b|numeric|numbers? only/i.test(both) || /^(numeric|decimal|tel)$/i.test(inputmode) || /\\d|\[0-9\]/.test(pattern) || /\b(id|account|customer number|member number|zip|postal)\b/i.test(hint)) return "1234567";
  return "Sam";
}

/**
 * The index of the option to choose first. The first of `prefer` (the eval's own list of choices that lead somewhere, from its
 * data) that the select offers and has not disabled; else the first option that is neither a placeholder (empty value) nor disabled;
 * else 1, as before.
 */
export async function firstChoice(select: Locator, prefer: string[] = []): Promise<number> {
  const options = await select.locator("option").evaluateAll((os) => (os as HTMLOptionElement[]).map((o) => ({ v: o.value, t: (o.textContent ?? "").trim().toLowerCase(), d: o.disabled }))).catch(() => [] as { v: string; t: string; d: boolean }[]);
  for (const name of prefer) {
    const at = options.findIndex((o) => !o.d && o.v !== "" && o.t.includes(name.toLowerCase()));
    if (at >= 0) return at;
  }
  const first = options.findIndex((o) => !o.d && o.v !== "");
  return first >= 0 ? first : 1;
}

/**
 * Chooses the first real option of each empty select, before any list is picked from (a list can depend on a select: the parts
 * of the chosen supplier). A later select that is left with nothing to choose (a supplier with no parts) means the choice led
 * nowhere, so the next option of the earlier select is tried, until every later select has something to choose from.
 * `prefer` (see `firstChoice`) names the choices to take first.
 */
export async function chooseSelects(page: Page, prefer: string[] = []): Promise<void> {
  const selects = page.locator("select:visible");
  const usable = async (s: ReturnType<typeof selects.nth>) => (await s.locator("option:not([disabled]):not([value=''])").count().catch(() => 0)) > 0 || (await s.locator("option:not([disabled])").count().catch(() => 0)) > 1;
  const total = await selects.count();
  for (let i = 0; i < total; i++) {
    const select = selects.nth(i);
    const chosen = await select.inputValue().catch(() => "x");
    if (!chosen) {
      await select.selectOption({ index: await firstChoice(select, prefer) }, { timeout: 1500 }).catch(() => undefined);
      await page.waitForTimeout(300);
    }
    // Selects that came after it: any that now offers nothing means this choice led nowhere.
    const count = await select.locator("option").count();
    const anyEmpty = async () => {
      const after = page.locator("select:visible");
      for (let j = 0; j < (await after.count()); j++) {
        if (j === i || (await usable(after.nth(j)))) continue;
        // A choice that waits for one not yet made is drawn disabled and says so ("Choose parts from the chosen supplier first"): it is waiting, not empty.
        const waiting = await after.nth(j).evaluate((el) => (el as HTMLSelectElement).disabled && /\b(first|before)\b/i.test((el as HTMLSelectElement).selectedOptions[0]?.textContent ?? "")).catch(() => false);
        if (!waiting) return true;
      }
      // A list of rows to choose from (a grid) that comes up with no rows is as empty as a select with no options.
      await page.waitForTimeout(500);
      const grids = page.locator('[role="grid"]:visible');
      for (let g = 0; g < Math.min(await grids.count(), 3); g++) if ((await grids.nth(g).locator('[role="row"]:not(.sf-grid-header)').count()) === 0) return true;
      return false;
    };
    if (!(await anyEmpty())) continue;
    let found = false;
    for (let o = 2; o < Math.min(count, 14) && !found; o++) {
      await select.selectOption({ index: o }, { timeout: 1000 }).catch(() => undefined);
      await page.waitForTimeout(300);
      found = !(await anyEmpty());
    }
    // Nothing better: leave the choice it had (or the first, as before).
    if (!found) {
      await select.selectOption(chosen ? { value: chosen } : { index: 1 }, { timeout: 1000 }).catch(() => undefined);
      await page.waitForTimeout(300);
    }
  }
}

/** Plausible values for a form's empty fields, so a step that checks them lets the form move on. */
export async function fillStep(page: Page, again = false, prefer: string[] = []): Promise<void> {
  const inputs = page.locator("input:visible, textarea:visible");
  const n = await inputs.count();
  const radioGroups = new Set<string>();
  for (let i = 0; i < n; i++) {
    const input = inputs.nth(i);
    const type = ((await input.getAttribute("type")) ?? "text").toLowerCase();
    const name = (await input.getAttribute("name")) ?? `#${i}`;
    try {
      if (type === "radio") {
        if (!radioGroups.has(name)) {
          radioGroups.add(name);
          if (!(await page.locator(`input[type=radio][name="${name}"]:checked`).count())) await input.check({ timeout: 1500 });
        }
      } else if (type === "checkbox") {
        // A tick the form needs: marked required, or one that says the person has verified, confirmed, agreed or accepted (a gate to the Confirm button, not always marked required). An opt-in such as "send me offers" is left as it is.
        const words = await input.evaluate((el) => `${[...((el as HTMLInputElement).labels ?? [])].map((l) => l.textContent).join(" ")} ${el.getAttribute("aria-label") ?? ""}`).catch(() => "");
        if ((await input.getAttribute("required")) !== null || (await input.getAttribute("aria-required")) === "true" || GATE_TICK.test(words)) await input.check({ timeout: 1500 });
      } else if (!["hidden", "submit", "button", "file", "range", "color", "search"].includes(type) && !(await input.inputValue())) {
        // What the field is for, from its type, placeholder, name and label, so an email field that is plain text still gets an email.
        const hint = `${type} ${(await input.getAttribute("placeholder")) ?? ""} ${(await input.getAttribute("name")) ?? ""} ${(await input.getAttribute("aria-label")) ?? ""} ${await input.evaluate((el) => [...((el as HTMLInputElement).labels ?? [])].map((l) => l.textContent).join(" ")).catch(() => "")}`;
        const around = await input.evaluate((el) => `${(el.getAttribute("aria-describedby") ?? "").split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" ")} ${((box) => (box && box.querySelectorAll("input, select, textarea").length === 1 ? (box.textContent ?? "") : ""))(el.closest("label, fieldset, [class*=field i], [class*=group i], div"))}`.slice(0, 300)).catch(() => "");
        const value = valueFor(hint, around, (await input.getAttribute("pattern")) ?? "", (await input.getAttribute("inputmode")) ?? "");
        await input.fill(value, { timeout: 1500 });
      }
    } catch {
      // A field that cannot be filled is left as it is.
    }
  }
  // A segmented choice or a radio drawn as a button (role="radio" in a radiogroup): choose its first option if none is chosen.
  const groups = page.getByRole("radiogroup");
  for (let i = 0; i < (await groups.count()); i++) {
    const group = groups.nth(i);
    if ((await group.locator('[aria-checked="true"], input:checked').count()) === 0) await group.getByRole("radio").first().click({ timeout: 1500 }).catch(() => undefined);
  }
  await chooseSelects(page, prefer);
  // Pressing these a second time would undo the first press, so a repeat pass (for fields that a choice has just revealed) leaves them.
  if (!again) {
  // A list of cards each with a Choose or Select button: press each once, so every list has a choice.
  const picks = page.getByRole("button", { name: /^(choose|select)$/i });
  for (let i = 0; i < Math.min(await picks.count(), 24); i++) await picks.nth(i).click({ timeout: 1000 }).catch(() => undefined);
  // A list of rows to choose from (a grid with selectable rows): choose the first row if none is chosen.
  const grids = page.locator('[role="grid"]:visible');
  for (let i = 0; i < Math.min(await grids.count(), 3); i++) {
    const grid = grids.nth(i);
    if ((await grid.locator('[aria-selected="true"]').count()) === 0) await grid.locator('[role="row"]:not(.sf-grid-header) [role="gridcell"]').first().click({ timeout: 1000 }).catch(() => undefined);
  }
  // A list whose rows can be pressed to choose one (a Surfaces RowList with `select`): choose the first, unless the step already offers its Confirm.
  const pressable = page.locator(".sf-rowlist-pressable:visible");
  if ((await pressable.count()) > 0 && (await page.getByRole("button", { name: /confirm|submit|enrol|finish/i }).count()) === 0) await pressable.first().click({ timeout: 1500 }).catch(() => undefined);
  // A list of cards each with a button of its own (a Surfaces RowList of "Start here" or "My favourite" buttons): press the first button of each list, so every list has a choice.
  // The first button of each such list; a list is found as the parent of two or more rows (li) that each hold a button.
  const lists = await page.evaluate(() => {
    const parents = new Set<Element>();
    for (const li of document.querySelectorAll("li")) {
      const list = li.parentElement;
      if (list && li.querySelector("button") && list.querySelectorAll(":scope > li").length >= 2 && !li.closest('[role="tablist"], [role="menu"], nav') && !list.querySelector(".sf-rowlist-pressable")) parents.add(list);
    }
    return [...parents].map((p, i) => (p.setAttribute("data-bench-list", String(i)), i));
  });
  for (const i of lists.slice(0, 6)) await page.locator(`[data-bench-list="${i}"] button:visible`).first().click({ timeout: 1000 }).catch(() => undefined);
  }
}

/**
 * What a form shows only under some choices: every other option of each select and radio group is chosen in turn, and the lines
 * that appear (and were not on the page under the first choice) are returned. Both sides are measured the same way: a field
 * that is hidden, or not in the page at all, until a choice is made is found by making it. The first choice is put back.
 */
export async function revealSweep(page: Page): Promise<string[]> {
  const lines = async () => (await page.evaluate(() => document.body.innerText)).split("\n").map((l) => l.trim()).filter(Boolean);
  const base = new Set(await lines());
  const found = new Set<string>();
  const note = async () => {
    for (const l of await lines()) if (!base.has(l)) found.add(l);
  };
  const selects = page.locator("select:visible");
  for (let i = 0; i < Math.min(await selects.count(), 6); i++) {
    const select = selects.nth(i);
    const count = await select.locator("option").count();
    if (count < 3 || count > 9) continue;
    const first = await select.inputValue().catch(() => "");
    for (let o = 1; o < count; o++) {
      await select.selectOption({ index: o }, { timeout: 1000 }).catch(() => undefined);
      await page.waitForTimeout(250);
      await note();
    }
    if (first) await select.selectOption(first, { timeout: 1000 }).catch(() => undefined);
    else await select.selectOption({ index: 1 }, { timeout: 1000 }).catch(() => undefined);
    await page.waitForTimeout(250);
  }
  const groups = page.getByRole("radiogroup");
  for (let i = 0; i < Math.min(await groups.count(), 4); i++) {
    const radios = groups.nth(i).getByRole("radio");
    const n = await radios.count();
    if (n < 2 || n > 8) continue;
    for (let o = 1; o < n; o++) {
      await radios.nth(o).click({ timeout: 1000 }).catch(() => undefined);
      await page.waitForTimeout(250);
      await note();
    }
    await radios.first().click({ timeout: 1000 }).catch(() => undefined);
    await page.waitForTimeout(250);
  }
  // Plain radio inputs that share a name (a fieldset of them has no radiogroup role), checked in turn the same way.
  const names = await page.evaluate(() => [...new Set([...document.querySelectorAll<HTMLInputElement>("input[type=radio][name]")].filter((r) => r.closest("[role=radiogroup]") === null).map((r) => r.name))]);
  for (const name of names.slice(0, 4)) {
    const radios = page.locator(`input[type=radio][name="${name.replace(/["\\]/g, "\\$&")}"]`);
    const n = await radios.count();
    if (n < 2 || n > 8) continue;
    const was = await radios.evaluateAll((els) => (els as HTMLInputElement[]).findIndex((e) => e.checked));
    for (let o = 0; o < n; o++) {
      if (o === was) continue;
      await radios.nth(o).check({ force: true, timeout: 1000 }).catch(() => undefined);
      await page.waitForTimeout(250);
      await note();
    }
    await radios.nth(Math.max(was, 0)).check({ force: true, timeout: 1000 }).catch(() => undefined);
    await page.waitForTimeout(250);
  }
  // A list of rows to choose one from (a grid whose rows can be pressed, a Surfaces RowList with select): each row in turn, then the first.
  const grids = page.locator('[role="grid"]:visible');
  for (let i = 0; i < Math.min(await grids.count(), 3); i++) {
    const rows = grids.nth(i).locator('[role="row"]:not(.sf-grid-header)');
    const n = await rows.count();
    // Only a list that can be chosen from: some row is selectable, which shows as aria-selected on the rows.
    if (n < 2 || n > 8 || (await grids.nth(i).locator("[aria-selected]").count()) === 0) continue;
    const was = await rows.evaluateAll((els) => els.findIndex((e) => e.getAttribute("aria-selected") === "true"));
    for (let o = 0; o < n; o++) {
      if (o === was) continue;
      await rows.nth(o).click({ timeout: 1000 }).catch(() => undefined);
      await page.waitForTimeout(250);
      await note();
    }
    await rows.nth(Math.max(was, 0)).click({ timeout: 1000 }).catch(() => undefined);
    await page.waitForTimeout(250);
  }
  // A Surfaces RowList whose rows can be pressed to choose one (`select`): each row in turn after the first (the step's own fill then chooses the first).
  const pressable = page.locator(".sf-rowlist-pressable:visible");
  const m = await pressable.count();
  if (m >= 2 && m <= 8) {
    for (let o = 1; o < m; o++) {
      await pressable.nth(o).click({ timeout: 1000 }).catch(() => undefined);
      await page.waitForTimeout(250);
      await note();
    }
    // Not put back: pressing the first row again would clear it, and the step is filled in next, which presses the first row itself.
  }
  return [...found];
}

/** The "All" end of a filter: a choice that means no filter. */
const NO_FILTER = /^\s*(all|any|every|everything|choose|select|none|-+|—|–)\b|^\s*$/i;

/**
 * Filter controls whose clear control or active-filter bar shows only once something is filtered: each filter control on the page
 * (a select, a segmented radio group, a group of buttons pressed to choose) is used the way a person would, choosing its first
 * option that is not "All", in turn, until the page shows a clear or reset control; the button texts it then shows are returned
 * and the choice is put back. Both sides are measured the same way. Returns the texts of the buttons shown while filtered
 * (of the first filter used when none showed a clear control).
 */
export async function filterReveal(page: Page): Promise<string[]> {
  const buttons = async () => (await page.evaluate(() => [...document.querySelectorAll("button, [role=button]")].filter((e) => (e as HTMLElement).offsetParent !== null).map((e) => (e.textContent ?? e.getAttribute("aria-label") ?? "").replace(/\s+/g, " ").trim() + " " + (e.getAttribute("aria-label") ?? ""))));
  const clearShown = async () => (await buttons()).some((t) => /clear|reset/i.test(t)) || /clear all|reset|active filters?/i.test(await page.evaluate(() => document.body.innerText));
  let first: string[] | undefined;
  type Undo = () => Promise<void>;
  const candidates: (() => Promise<Undo | undefined>)[] = [];
  const selects = page.locator("select:visible");
  for (let i = 0; i < Math.min(await selects.count(), 6); i++) {
    candidates.push(async () => {
      const select = selects.nth(i);
      const options = await select.locator("option").evaluateAll((os) => (os as HTMLOptionElement[]).map((o) => ({ v: o.value, t: o.textContent ?? "", d: o.disabled })));
      const was = await select.inputValue().catch(() => "");
      const pick = options.findIndex((o) => !o.d && o.v !== was && !NO_FILTER.test(o.t));
      if (pick < 0) return undefined;
      await select.selectOption({ index: pick }, { timeout: 1000 }).catch(() => undefined);
      return async () => void (await select.selectOption(was ? { value: was } : { index: 0 }, { timeout: 1000 }).catch(() => undefined));
    });
  }
  const groups = page.getByRole("radiogroup");
  for (let i = 0; i < Math.min(await groups.count(), 4); i++) {
    candidates.push(async () => {
      const radios = groups.nth(i).getByRole("radio");
      const n = await radios.count();
      const was = await radios.evaluateAll((els) => els.findIndex((e) => e.getAttribute("aria-checked") === "true" || (e as HTMLInputElement).checked));
      for (let o = 0; o < n; o++) {
        if (o === was || NO_FILTER.test(((await radios.nth(o).textContent()) ?? "").trim())) continue;
        await radios.nth(o).click({ timeout: 1000 }).catch(() => undefined);
        return async () => void (await radios.nth(Math.max(was, 0)).click({ timeout: 1000 }).catch(() => undefined));
      }
      return undefined;
    });
  }
  const pressed = await page.evaluate(() => {
    const parents = new Set<Element>();
    for (const b of document.querySelectorAll("button[aria-pressed], [role=button][aria-pressed]")) if ((b as HTMLElement).offsetParent !== null && b.parentElement && b.parentElement.querySelectorAll(":scope > [aria-pressed]").length >= 2) parents.add(b.parentElement);
    return [...parents].map((p, i) => (p.setAttribute("data-bench-pressed", String(i)), i));
  });
  for (const i of pressed.slice(0, 6)) {
    candidates.push(async () => {
      const group = page.locator(`[data-bench-pressed="${i}"] > [aria-pressed]`);
      const n = await group.count();
      for (let o = 0; o < n; o++) {
        if ((await group.nth(o).getAttribute("aria-pressed")) === "true" || NO_FILTER.test(((await group.nth(o).textContent()) ?? "").trim())) continue;
        await group.nth(o).click({ timeout: 1000 }).catch(() => undefined);
        return async () => void (await group.nth(o).click({ timeout: 1000 }).catch(() => undefined));
      }
      return undefined;
    });
  }
  for (const candidate of candidates.slice(0, 8)) {
    const undo = await candidate().catch(() => undefined);
    if (!undo) continue;
    await page.waitForTimeout(600);
    const shown = await buttons();
    first ??= shown;
    const found = await clearShown();
    await undo().catch(() => undefined);
    await page.waitForTimeout(400);
    if (found) return shown;
  }
  return first ?? [];
}

/** A checkbox whose words make it the gate to a form's Confirm: verified, confirmed, agreed, accepted. */
export const GATE_TICK = /\b(verif\w*|confirm\w*|agree\w*|accept\w*|certif\w*|declar\w*|acknowledg\w*|consent\w*|terms|contacted)\b/i;

/** A multi-step form shows one step at a time: fill each step in, press its Next or Review, and keep what every later step shows. */
export async function stepThrough(page: Page, maxSteps = 4, prefer: string[] = []): Promise<{ steps: NonNullable<Probe["steps"]>; revealed: string; mostFields: number; filledSteps: string[] }> {
  const steps: NonNullable<Probe["steps"]> = [];
  const revealed = new Set<string>();
  let mostFields = 0;
  const filledSteps: string[] = [];
  let before = (await page.evaluate(measureInPage)).text;
  for (let i = 0; i < maxSteps; i++) {
    // The other choices first (it puts each select and radio group back to its first choice), then the step is filled in once: filling twice would press a "Choose" button or a list row a second time, which can undo the choice.
    for (const line of await revealSweep(page).catch(() => [] as string[])) revealed.add(line);
    await fillStep(page, false, prefer);
    // A choice made above can reveal fields (an amount and a date for one kind of problem): fill those too. Only fields: a repeat pass never presses a button.
    await fillStep(page, true, prefer);
    await fillStep(page, true, prefer);
    // A form that shows its Next button only once the step is complete (`visibleWhen`) needs a moment to react.
    await page.waitForTimeout(500);
    {
      const here = await page.evaluate(measureInPage);
      mostFields = Math.max(mostFields, here.textInputs + here.selects + here.radios + here.checkboxes);
      filledSteps.push(here.text);
    }
    const buttons = page.getByRole("button");
    let pressed = false;
    for (let b = 0; b < (await buttons.count()); b++) {
      const button = buttons.nth(b);
      const label = ((await button.textContent()) ?? "").trim();
      if (isNextStep(label) && (await button.isVisible()) && (await button.isEnabled())) {
        await button.click({ timeout: 2000 }).catch(() => undefined);
        pressed = true;
        break;
      }
    }
    if (!pressed) {
      // The last step, as the form leaves it once everything on it is chosen (its Confirm may only show then).
      const last = await page.evaluate(measureInPage);
      if (steps.length > 0 && (last.text !== before || last.buttonTexts.join("|") !== steps.at(-1)!.buttonTexts.join("|"))) steps.push({ text: last.text, buttonTexts: last.buttonTexts, optionTexts: last.optionTexts, fieldLabels: last.fieldLabels ?? [] });
      break;
    }
    await page.waitForTimeout(900);
    const p = await page.evaluate(measureInPage);
    if (p.text === before) break;
    steps.push({ text: p.text, buttonTexts: p.buttonTexts, optionTexts: p.optionTexts, fieldLabels: p.fieldLabels ?? [] });
    before = p.text;
  }
  return { steps, revealed: [...revealed].join("\n"), mostFields, filledSteps };
}

/** Keeps a probe's own presses from leaving the page: a form's submit is stopped from navigating (the page's own handlers still run). Runs in the page. */
const GUARD_SUBMIT = () => {
  const w = window as unknown as { __benchGuard?: boolean };
  if (w.__benchGuard) return;
  w.__benchGuard = true;
  window.addEventListener("submit", (e) => e.preventDefault(), true);
};
const withoutHash = (url: string) => url.split("#")[0];
const bodyText = (page: Page) => page.evaluate(() => (document.body?.innerText ?? "").replace(/\n{3,}/g, "\n\n")).catch(() => "");

/**
 * Opens what the page folds, the same way for every page: each `details` that is closed, then every visible, enabled control
 * with aria-expanded="false" that opens in place (not a menu, listbox, dialog or combobox trigger, not a select, not a link that
 * goes elsewhere, not a submit button), at most `maxClicks` presses over two rounds (a fold inside a fold shows up in the second),
 * with a short settle after each press. The text is read after every press and a line seen on the way that the end state no
 * longer shows (an accordion that keeps one row open) is kept. Run it after the other reads: it leaves the folds open.
 * `text` is undefined when nothing was folded; `pickables` is counted again once everything is open.
 */
export async function expandFolds(page: Page, maxClicks = 60): Promise<{ text?: string; pickables: number; pressed: number }> {
  const startUrl = withoutHash(page.url());
  await page.evaluate(GUARD_SUBMIT).catch(() => undefined);
  const initial = await bodyText(page);
  const seen = new Set(initial.split("\n"));
  let changed = 0;
  let pressed = 0;
  let navigated = false;
  for (let round = 0; round < 2 && !navigated && pressed < maxClicks; round++) {
    changed += await page.evaluate(() => {
      let n = 0;
      for (const d of document.querySelectorAll("details:not([open])")) {
        (d as HTMLDetailsElement).open = true;
        n++;
      }
      return n;
    }).catch(() => 0);
    await page.waitForTimeout(150);
    const tagged = await page.evaluate(() => {
      const visible = (el: Element) => {
        const box = (el as HTMLElement).getBoundingClientRect();
        const style = getComputedStyle(el);
        return box.width > 0 && box.height > 0 && style.visibility !== "hidden" && style.display !== "none";
      };
      let i = 0;
      for (const el of document.querySelectorAll('[aria-expanded="false"]')) {
        const tag = el.tagName;
        const popup = (el.getAttribute("aria-haspopup") ?? "").toLowerCase();
        if (!visible(el) || (el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true") continue;
        if (["menu", "listbox", "dialog", "true", "tree", "grid"].includes(popup) || el.getAttribute("role") === "combobox" || el.getAttribute("role") === "tab") continue;
        if (tag === "SELECT" || tag === "INPUT" || tag === "TEXTAREA") continue;
        if (tag === "BUTTON" && (el as HTMLButtonElement).type === "submit") continue;
        if (tag === "A") {
          const href = (el.getAttribute("href") ?? "").trim();
          if (href && !href.startsWith("#") && !/^javascript:/i.test(href)) continue;
        }
        el.setAttribute("data-bench-fold", String(i++));
      }
      return i;
    }).catch(() => 0);
    if (tagged === 0) break;
    for (let i = 0; i < tagged && pressed < maxClicks; i++) {
      const did = await page.evaluate((i) => {
        const el = document.querySelector(`[data-bench-fold="${i}"]`) as HTMLElement | null;
        if (!el || !el.isConnected || el.getAttribute("aria-expanded") !== "false") return false;
        el.click();
        return true;
      }, i).catch(() => false);
      if (!did) continue;
      pressed++;
      await page.waitForTimeout(150);
      if (withoutHash(page.url()) !== startUrl) {
        navigated = true;
        await page.goBack({ timeout: 5000 }).catch(() => undefined);
        break;
      }
      for (const line of (await bodyText(page)).split("\n")) seen.add(line);
    }
    await page.evaluate(() => document.querySelectorAll("[data-bench-fold]").forEach((e) => e.removeAttribute("data-bench-fold"))).catch(() => undefined);
  }
  const pickables = (await page.evaluate(measureInPage).catch(() => undefined))?.pickables ?? 0;
  if (changed === 0 && pressed === 0) return { pickables, pressed };
  const final = await bodyText(page);
  const finalLines = new Set(final.split("\n"));
  const lost = [...seen].filter((l) => l.trim() && !finalLines.has(l));
  return { text: lost.length > 0 ? `${final}\n${lost.join("\n")}` : final, pickables, pressed };
}

/**
 * Presses Reject (or Decline) the way a person would, and reads the page before and after. A visible, enabled button whose
 * label says reject or decline: the first one, so a per-row button is used when there is one, else the batch one. When every one
 * is disabled the first unticked tick box (or switch, radio, pressed-style button) is ticked first. A confirmation that appears
 * (a dialog with a confirm, yes, reject or decline button, or a native confirm) is answered yes. Run it last: it changes the page.
 */
export async function decide(page: Page): Promise<NonNullable<Probe["decision"]>> {
  const startUrl = withoutHash(page.url());
  const onDialog = (d: import("playwright").Dialog) => void d.accept().catch(() => undefined);
  page.on("dialog", onDialog);
  try {
    await page.evaluate(GUARD_SUBMIT).catch(() => undefined);
    const before = await bodyText(page);
    const tagRejects = () =>
      page.evaluate(() => {
        const visible = (el: Element) => {
          const box = (el as HTMLElement).getBoundingClientRect();
          const style = getComputedStyle(el);
          return box.width > 0 && box.height > 0 && style.visibility !== "hidden" && style.display !== "none";
        };
        document.querySelectorAll("[data-bench-decide]").forEach((e) => e.removeAttribute("data-bench-decide"));
        const out: { i: number; enabled: boolean; label: string }[] = [];
        for (const el of document.querySelectorAll("button, [role=button], input[type=button], input[type=submit]")) {
          const label = ((el.getAttribute("aria-label") ?? "") + " " + (el.textContent ?? "") + " " + ((el as HTMLInputElement).value ?? "")).replace(/\s+/g, " ").trim();
          if (!visible(el) || !/\b(reject|decline)\b/i.test(label)) continue;
          el.setAttribute("data-bench-decide", String(out.length));
          out.push({ i: out.length, enabled: !(el as HTMLButtonElement).disabled && el.getAttribute("aria-disabled") !== "true", label });
        }
        return out;
      });
    let found = await tagRejects();
    if (found.length > 0 && !found.some((f) => f.enabled)) {
      const ticked = await page.evaluate(() => {
        const visible = (el: Element) => {
          const box = (el as HTMLElement).getBoundingClientRect();
          const style = getComputedStyle(el);
          return box.width > 0 && box.height > 0 && style.visibility !== "hidden" && style.display !== "none";
        };
        const roles = "[role=checkbox], [role=switch], [role=radio], [role=option], [role=menuitemcheckbox]";
        const list = [...document.querySelectorAll(`input[type=checkbox], input[type=radio], ${roles}, button[aria-pressed], [role=button][aria-pressed], [aria-checked]`)].filter(visible);
        const off = (el: Element) => (el.tagName === "INPUT" ? !(el as HTMLInputElement).checked : el.getAttribute("aria-checked") !== "true" && el.getAttribute("aria-pressed") !== "true");
        const target = list.find((el) => off(el) && !(el as HTMLInputElement).disabled && el.getAttribute("aria-disabled") !== "true");
        (target as HTMLElement | undefined)?.click();
        return !!target;
      }).catch(() => false);
      if (ticked) {
        await page.waitForTimeout(300);
        found = await tagRejects();
      }
    }
    const target = found.find((f) => f.enabled);
    if (!target) return { clicked: null, before, after: before };
    const pressed = await page.locator(`[data-bench-decide="${target.i}"]`).first().click({ timeout: 2500 }).then(() => true, () => false);
    if (!pressed) return { clicked: null, before, after: before };
    await page.waitForTimeout(500);
    // A confirmation, if one came up: a dialog with a button that says yes.
    const confirmed = await page.evaluate(() => {
      const visible = (el: Element) => {
        const box = (el as HTMLElement).getBoundingClientRect();
        const style = getComputedStyle(el);
        return box.width > 0 && box.height > 0 && style.visibility !== "hidden" && style.display !== "none";
      };
      for (const dlg of document.querySelectorAll("[role=dialog], [role=alertdialog], dialog[open]")) {
        if (!visible(dlg)) continue;
        const button = [...dlg.querySelectorAll("button, [role=button]")].find((b) => visible(b) && !(b as HTMLButtonElement).disabled && /\b(confirm|yes|reject|decline|ok|continue|proceed)\b/i.test(b.textContent ?? "") && !/\b(cancel|no)\b/i.test(b.textContent ?? ""));
        if (button) {
          (button as HTMLElement).click();
          return true;
        }
      }
      return false;
    }).catch(() => false);
    await page.waitForTimeout(confirmed ? 700 : 300);
    const navigated = withoutHash(page.url()) !== startUrl;
    return { clicked: target.label.slice(0, 80), before, after: navigated ? "" : await bodyText(page) };
  } finally {
    page.off("dialog", onDialog);
  }
}

/** Records every string a canvas draws, per canvas, so a chart can be read whichever library drew it. Installed before the page's own scripts. */
export const CANVAS_TEXT_HOOK = () => {
  const strings = new Map<HTMLCanvasElement, Set<string>>();
  (window as unknown as { __benchCanvasText: typeof strings }).__benchCanvasText = strings;
  for (const name of ["fillText", "strokeText"] as const) {
    const original = CanvasRenderingContext2D.prototype[name];
    CanvasRenderingContext2D.prototype[name] = function (this: CanvasRenderingContext2D, text: string, x: number, y: number, max?: number) {
      try {
        let set = strings.get(this.canvas);
        if (!set) strings.set(this.canvas, (set = new Set()));
        if (set.size < 500) set.add(String(text).trim());
      } catch {
        // Recording must never change what the page does.
      }
      return max === undefined ? original.call(this, text, x, y) : original.call(this, text, x, y, max);
    };
  }
};

/** What the canvases now on the page, and visible, have drawn. */
export async function readChartText(page: Page): Promise<string[]> {
  return page
    .evaluate(() => {
      const map = (window as unknown as { __benchCanvasText?: Map<HTMLCanvasElement, Set<string>> }).__benchCanvasText;
      const out: string[] = [];
      for (const [canvas, set] of map ?? []) {
        const box = canvas.getBoundingClientRect();
        if (!canvas.isConnected || box.width < 160 || box.height < 90 || getComputedStyle(canvas).visibility === "hidden") continue;
        for (const t of set) if (t) out.push(t);
      }
      return out;
    })
    .catch(() => []);
}

/**
 * The column headers (and the cells of the first rows) of every grid on the page, scrolled sideways to its end: a grid draws only the columns in view, so a
 * column past the edge is not in the page's text until it is scrolled to (a plain table keeps every column in the page, so it
 * needs nothing). Returns the headers; the page is scrolled back.
 */
export async function gridHeaders(page: Page): Promise<string[]> {
  const found = new Set<string>();
  const grids = page.locator('[role="grid"]:visible, [role="table"]:visible, [role="treegrid"]:visible');
  for (let g = 0; g < Math.min(await grids.count(), 4); g++) {
    const grid = grids.nth(g);
    const read = async () => {
      for (const t of await grid.locator('[role="columnheader"]').allTextContents()) if (t.trim()) found.add(t.replace(/\s+/g, " ").trim());
      // And what the first rows hold in the columns now in view (a percentage column's figures, say).
      for (const t of (await grid.locator('[role="gridcell"], [role="cell"]').evaluateAll((els) => els.slice(0, 120).map((e) => e.textContent ?? ""))).slice(0, 120)) if (t.trim() && t.trim().length <= 40) found.add(t.replace(/\s+/g, " ").trim());
    };
    await read();
    const mark = await grid.evaluate((el) => {
      const sideways = (n: Element) => n.scrollWidth > n.clientWidth + 4 && /auto|scroll/.test(getComputedStyle(n).overflowX);
      const target = [el, ...el.querySelectorAll("*")].find(sideways);
      if (!target) return false;
      target.setAttribute("data-bench-scroll", "1");
      return true;
    });
    if (!mark) continue;
    const scroller = page.locator("[data-bench-scroll]").first();
    const width = await scroller.evaluate((n) => n.clientWidth);
    const total = await scroller.evaluate((n) => n.scrollWidth);
    for (let x = Math.round(width * 0.8); x < total + width; x += Math.round(width * 0.8)) {
      await scroller.evaluate((n, left) => (n.scrollLeft = left), x);
      await page.waitForTimeout(200);
      await read();
    }
    await scroller.evaluate((n) => { n.scrollLeft = 0; n.removeAttribute("data-bench-scroll"); });
  }
  return [...found];
}

/** Labels that never name a tab: pagination, steps, actions. */
const NOT_A_TAB = /^(next|previous|prev|back|more|less|clear|reset|apply|submit|close|cancel|save|edit|delete|search|go|show|hide|expand|collapse|[›»‹«<>←→↑↓+×x-])\b|^[\d\s.,%$#-]*$/i;

/**
 * Tabs drawn as plain buttons or links (no role=tab): a group of 2 to 8 siblings in one container where choosing each of them
 * swaps the main content (at least half of the page's lines change, so not a filter chip, a segmented metric toggle or a page
 * number, which change a small region) is a set of tabs. They are marked `data-bench-tab` so the tab sweep can open them; the
 * first one is put back. Returns the labels, or none when no group qualifies. Both sides are looked at the same way.
 */
export async function findButtonTabs(page: Page): Promise<string[]> {
  const lines = async () => new Set((await page.evaluate(() => document.body.innerText)).split("\n").map((l) => l.trim()).filter(Boolean));
  const groups = await page.evaluate((notTab) => {
    const re = new RegExp(notTab.source, notTab.flags);
    const byParent = new Map<Element, Element[]>();
    for (const el of document.querySelectorAll("button, a, [role=button]")) {
      if ((el as HTMLElement).offsetParent === null || el.closest("[role=tablist], select, nav[aria-label*=agin i]")) continue;
      const label = (el.textContent ?? "").replace(/\s+/g, " ").trim();
      if (!label || label.length > 30 || re.test(label)) continue;
      if (el.tagName === "A" && /^(https?:|mailto:|tel:)/i.test(el.getAttribute("href") ?? "")) continue;
      let box = el.parentElement;
      if (box && box.tagName === "LI") box = box.parentElement;
      if (!box) continue;
      byParent.set(box, [...(byParent.get(box) ?? []), el]);
    }
    const out: number[][] = [];
    let id = 0;
    for (const members of byParent.values()) {
      if (members.length < 2 || members.length > 8) continue;
      out.push(members.map((m) => (m.setAttribute("data-bench-cand", String(id)), id++)));
    }
    return out;
  }, { source: NOT_A_TAB.source, flags: NOT_A_TAB.flags });
  for (const group of groups.slice(0, 6)) {
    const base = await lines();
    let swapped = 0;
    for (const id of group) {
      await page.locator(`[data-bench-cand="${id}"]`).click({ timeout: 1500 }).catch(() => undefined);
      await page.waitForTimeout(500);
      const now = await lines();
      const changed = [...now].filter((l) => !base.has(l)).length + [...base].filter((l) => !now.has(l)).length;
      if (changed >= 0.5 * Math.max(base.size, now.size, 1)) swapped++;
    }
    await page.locator(`[data-bench-cand="${group[0]}"]`).click({ timeout: 1500 }).catch(() => undefined);
    await page.waitForTimeout(400);
    // Every tab but the one showing at the start changes the page.
    if (swapped >= group.length - 1) {
      const labels: string[] = [];
      for (let i = 0; i < group.length; i++) {
        const el = page.locator(`[data-bench-cand="${group[i]}"]`);
        await el.evaluate((e, i) => e.setAttribute("data-bench-tab", String(i)), i);
        labels.push(((await el.textContent()) ?? "").replace(/\s+/g, " ").trim());
      }
      return labels;
    }
  }
  return [];
}

/** A page with tabs shows one tab at a time: open each in turn and count what every tab holds, then return to the first. */
async function sweepTabs(page: Page, probe: Probe, onTab?: () => Promise<void>): Promise<Pick<Probe, "chartsAcrossTabs" | "tableRowsAcrossTabs" | "textAcrossTabs">> {
  if (probe.tabs < 2) return {};
  const tabs = (await page.getByRole("tab").count()) >= 2 ? page.getByRole("tab") : page.locator("[data-bench-tab]");
  const n = await tabs.count();
  let charts = 0;
  let rows = 0;
  const texts: string[] = [];
  for (let i = 0; i < n; i++) {
    await tabs.nth(i).click({ timeout: 3000 }).catch(() => undefined);
    await page.waitForTimeout(900);
    const p = await page.evaluate(measureInPage);
    await onTab?.();
    charts += p.charts;
    rows = Math.max(rows, p.tableRows);
    texts.push(p.text);
  }
  await tabs.first().click({ timeout: 3000 }).catch(() => undefined);
  return { chartsAcrossTabs: charts, tableRowsAcrossTabs: rows, textAcrossTabs: texts.join("\n") };
}

/** What a page does as it loads, for the HTML side's retry rule: uncaught script errors, `console.error` lines, and the text drawn once it settles. */
export async function loadReport(browser: Browser, url: string): Promise<import("./retry.ts").LoadReport> {
  const context = await browser.newContext({ viewport: VIEWPORT, locale: "en-US" });
  const page = await context.newPage();
  const uncaught: string[] = [];
  const consoleErrors: string[] = [];
  page.on("pageerror", (e) => uncaught.push(e.message));
  page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
  try {
    await page.goto(url, { waitUntil: "load", timeout: 45_000 }).catch((e) => uncaught.push(`navigation: ${String(e).slice(0, 200)}`));
    await settle(page);
    return { uncaught, consoleErrors, text: await page.evaluate(() => document.body?.innerText ?? "").catch(() => "") };
  } finally {
    await context.close();
  }
}

export interface ShotOptions {
  url: string;
  out: string;
  tryInteractions?: boolean;
  /** Step through a multi-step form, filling it in, and keep what each step shows. */
  stepThrough?: boolean;
  /** Choices of the eval's data that lead somewhere (suppliers that have parts), in order: a form's first select takes the first of them it offers, on both sides. */
  prefer?: string[];
  /** Apply one filter the way a person would and keep the buttons it shows (a clear control may appear only then). */
  tryFilter?: boolean;
  /** Press Reject once and keep what the page says before and after (a decision should show on the page). Last of all the probes. */
  decide?: boolean;
}

/** Opens a page at 1440 wide, waits for it to settle, photographs the whole of it, and measures it. */
export async function shoot(browser: Browser, options: ShotOptions): Promise<PageShot> {
  const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1, colorScheme: "light", locale: "en-US" });
  await context.addInitScript(CANVAS_TEXT_HOOK);
  const page = await context.newPage();
  const consoleErrors: string[] = [];
  const failedRequests: string[] = [];
  page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text().slice(0, 300)));
  page.on("pageerror", (e) => consoleErrors.push(`uncaught: ${e.message.slice(0, 300)}`));
  // A request the page itself cancelled (a query superseded, or its component taken off the page by a tab change) is not a failure.
  page.on("requestfailed", (r) => r.failure()?.errorText !== "net::ERR_ABORTED" && failedRequests.push(`${r.method()} ${new URL(r.url()).host}${new URL(r.url()).pathname.slice(0, 60)} ${r.failure()?.errorText ?? ""}`.trim()));
  try {
    await page.goto(options.url, { waitUntil: "load", timeout: 45_000 }).catch((e) => consoleErrors.push(`navigation: ${String(e).slice(0, 200)}`));
    await settle(page);
    mkdirSync(path.dirname(options.out), { recursive: true });
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    // The whole page, but no taller than 6000 px: a longer page is photographed to there.
    // A viewport as tall as the page, then a plain capture: a full-page capture resizes the page under the charts while it takes the picture, and a chart caught between two sizes is photographed half drawn.
    await page.setViewportSize({ width: VIEWPORT.width, height: Math.min(height, 6000) });
    await page.waitForTimeout(900);
    await page.screenshot({ path: options.out, type: "jpeg", quality: 80 });
    await page.setViewportSize(VIEWPORT);
    await page.waitForTimeout(600);
    const probe = await page.evaluate(measureInPage);
    const chartText = new Set(await readChartText(page));
    // Grid columns past the edge of the view are in the page's text only once scrolled to (see `gridHeaders`).
    const headers = await gridHeaders(page).catch(() => [] as string[]);
    const missing = headers.filter((h) => !probe.text.split("\n").some((line) => line.trim() === h));
    if (missing.length > 0) probe.text = `${probe.text}\n${missing.join("\n")}`;
    // What the page says about itself as it opens, before anything is pressed: a form that complains after a press that left it empty is working, not broken.
    const opened = { notices: await texts(page, ".sf-surface-notice"), alerts: await texts(page, '[role="alert"]') };
    const axeResult = await new AxeBuilder({ page }).withTags(TAGS).analyze().catch(() => ({ violations: [] as never[] }));
    if (probe.tabs < 2) {
      const found = await findButtonTabs(page).catch(() => [] as string[]);
      if (found.length >= 2) {
        probe.tabs = found.length;
        probe.tabTexts = found;
      }
    }
    const filtered = options.tryFilter ? await filterReveal(page).catch(() => [] as string[]) : undefined;
    const interacted = options.tryInteractions ? await interact(page, probe) : {};
    const tabs = await sweepTabs(page, probe, async () => {
      for (const t of await readChartText(page)) chartText.add(t);
    }).catch(() => ({}));
    // Last, as it changes the page: the screenshot, axe and the first measure are of the form as it opens.
    const form = options.stepThrough ? await stepThrough(page, 4, options.prefer).catch(() => ({ steps: [], revealed: "", mostFields: 0, filledSteps: [] })) : undefined;
    for (const t of await readChartText(page)) chartText.add(t);
    // After every other read, as it leaves the folds open and a decision made: folded text (same pass for both sides), pickables counted again, then the Reject press.
    // The page is opened afresh first: the probes above press buttons (a tab finder may press Approve, a form is filled and sent on), and a decision already made would hide the very controls this reads.
    await page.goto(options.url, { waitUntil: "load", timeout: 45_000 }).then(() => settle(page)).catch(() => undefined);
    const folds = await expandFolds(page).catch(() => ({ text: undefined, pickables: 0, pressed: 0 }) as Awaited<ReturnType<typeof expandFolds>>);
    const decision = options.decide ? await decide(page).catch(() => undefined) : undefined;
    const extra = { ...interacted, ...(folds.text ? { textExpanded: folds.text } : {}), pickables: Math.max(probe.pickables ?? 0, folds.pickables), ...(decision ? { decision } : {}), ...tabs, ...(form ? { steps: form.steps, revealed: form.revealed, mostFieldsOnAStep: form.mostFields, filledSteps: form.filledSteps } : {}), ...(filtered ? { buttonsWhenFiltered: filtered } : {}), chartText: [...chartText].join("\n") };
    if (process.env.BENCH_DEFECTS === "1") await recordDefects(browser, options.url, options.out, settle).catch(() => undefined);
    if (failedRequests.length > 0 && process.env.BENCH_FAILED_LOG) appendFileSync(process.env.BENCH_FAILED_LOG, `${options.out}\n  ${failedRequests.join("\n  ")}\n`);
    return {
      rendered: probe.text.trim().length > 20,
      screenshot: options.out,
      consoleErrors,
      failedRequests,
      notices: opened.notices,
      alerts: opened.alerts,
      axe: axeResult.violations.map((v) => ({ id: v.id, impact: v.impact ?? null, nodes: v.nodes.length, help: v.help })),
      probe: { ...probe, ...extra },
      height,
    };
  } catch (error) {
    return { rendered: false, consoleErrors: [...consoleErrors, String(error).slice(0, 300)], failedRequests, notices: [], alerts: [], axe: [], probe: emptyProbe(), height: 0 };
  } finally {
    await context.close();
  }
}

export function writeDoc(dir: string, name: string, value: unknown): string {
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, `${name}.json`), JSON.stringify(value));
  return name;
}
