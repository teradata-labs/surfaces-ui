import { type Page, expect, test } from "@playwright/test";
import { presets } from "@surfaces-ui/tokens";
import { open } from "./helpers.js";

/** The page's own studio, the side with Undo and the change log, and the components framed for arranging, in drawn order. */
const studio = (page: Page) => page.locator(".sf-studio-page");
const side = (page: Page) => page.getByRole("complementary", { name: "Change this page" });
const frames = (page: Page) => studio(page).locator(".sf-arrange-frame").evaluateAll((all) => all.map((f) => f.getAttribute("data-component")));

test.describe("Arranging a dashboard in the pages gallery", () => {
  test.beforeEach(async ({ page }) => {
    await open(page, "pages");
    await expect(studio(page)).toBeVisible();
    await side(page).getByRole("button", { name: "Arrange" }).click();
    await expect(studio(page).locator(".sf-arrange-frame").first()).toBeVisible();
  });

  test("a component moves by keyboard, is logged as the person's change, and Undo puts it back", async ({ page }) => {
    const before = await frames(page);
    // The first control that moves something later or down: a press by keyboard, as a person without a pointer would.
    const later = studio(page).locator('.sf-arrange-bar [data-control="later"]:not([aria-disabled]), .sf-arrange-bar [data-control="down"]:not([aria-disabled])').first();
    await later.focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => frames(page)).not.toEqual(before);
    await expect(side(page).getByRole("list", { name: "Changes" })).toContainText("Arranged by");

    await side(page).getByRole("button", { name: "Undo" }).click();
    await expect.poll(() => frames(page)).toEqual(before);
  });

  test("dragging a component by its bar to the side zone of another puts the two side by side, in the half the preview drew", async ({ page }) => {
    const ids = (await frames(page)).filter((id): id is string => !!id && id !== "root");
    // A component in a stack that holds nothing framed, so its own side is under the pointer, not a child's.
    const target = (await studio(page).locator(".sf-arrange-frame:not([data-across]):not(:has(.sf-arrange-frame))").first().getAttribute("data-component"))!;
    const moved = ids.filter((id) => id !== target).at(-1)!;
    const bar = studio(page).locator(`.sf-arrange-frame[data-component="${moved}"] > .sf-arrange-bar`);
    const onto = studio(page).locator(`.sf-arrange-frame[data-component="${target}"]`);
    await bar.scrollIntoViewIfNeeded();
    const from = (await bar.boundingBox())!;
    await page.mouse.move(from.x + 12, from.y + from.height / 2);
    await page.mouse.down();
    // Mid-window, clear of the edges where a held drag scrolls the page.
    await onto.evaluate((element) => element.scrollIntoView({ block: "center" }));
    const box = (await onto.boundingBox())!;
    // Straight down the left of it, past its side zone: above or below it, however long the pointer stays.
    await page.mouse.move(box.x + 140, box.y + box.height / 2, { steps: 10 });
    await page.waitForTimeout(500);
    await expect(page.locator(".sf-arrange-mark-half")).toHaveCount(0);
    // In the zone at its side: the column it would take is drawn, with no waiting.
    await page.mouse.move(box.x + 12, box.y + box.height / 2, { steps: 6 });
    const half = page.locator(".sf-arrange-mark-half");
    await expect(half).toHaveCount(1);
    const preview = (await half.boundingBox())!;
    await page.mouse.up();
    const grid = studio(page).locator('.sf-arrange-frame[data-component="side-by-side"]');
    await expect(grid).toBeVisible();
    expect(await frames(page)).toContain(moved);
    // Where the new column actually landed (its frame, once the page has settled), against what was drawn before the drop.
    await page.waitForTimeout(400);
    const landed = (await studio(page).locator(`.sf-arrange-frame[data-component="${moved}"]`).boundingBox())!;
    expect(Math.abs(landed.x - preview.x)).toBeLessThan(1);
    expect(Math.abs(landed.width - preview.width)).toBeLessThan(1);
    await expect(page.locator(".sf-arrange-marks")).toHaveCount(0);
  });

  test("Escape stops a drag: the marks go and nothing moves", async ({ page }) => {
    const before = await frames(page);
    const ids = before.filter((id): id is string => !!id && id !== "root");
    const bar = studio(page).locator(`.sf-arrange-frame[data-component="${ids.at(-1)}"] > .sf-arrange-bar`);
    await bar.scrollIntoViewIfNeeded();
    const from = (await bar.boundingBox())!;
    await page.mouse.move(from.x + 12, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + 60, from.y - 80, { steps: 8 });
    await expect(page.locator(".sf-arrange-marks")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(page.locator(".sf-arrange-marks")).toHaveCount(0);
    await page.mouse.up();
    expect(await frames(page)).toEqual(before);
  });
});

test.describe("The page's own edge", () => {
  test.beforeEach(async ({ page }) => {
    await open(page, "pages");
    await expect(studio(page)).toBeVisible();
    await side(page).getByRole("button", { name: "Arrange" }).click();
    await expect(studio(page).locator(".sf-arrange-frame").first()).toBeVisible();
  });

  test("resting a dragged component at the page's left edge does not turn the page side by side", async ({ page }) => {
    const root = studio(page).locator('.sf-arrange-root[data-component="root"]');
    const before = await root.evaluate((element) => element.querySelector(":scope > *")?.className);
    const ids = (await frames(page)).filter((id): id is string => !!id && id !== "root");
    const bar = studio(page).locator(`.sf-arrange-frame[data-component="${ids.at(-1)}"] > .sf-arrange-bar`);
    await bar.evaluate((element) => element.scrollIntoView({ block: "center" }));
    const from = (await bar.boundingBox())!;
    await page.mouse.move(from.x + 12, from.y + from.height / 2);
    await page.mouse.down();
    const box = (await root.boundingBox())!;
    const y = Math.max(box.y + 20, Math.min(box.y + box.height - 20, page.viewportSize()!.height / 2));
    await page.mouse.move(box.x + 4, y, { steps: 12 });
    // Longer than the rest that used to turn it into a column.
    await page.waitForTimeout(900);
    await expect(page.locator(".sf-arrange-mark-half")).toHaveCount(0);
    await page.mouse.up();
    await expect(studio(page).locator(".sf-arrange-frame[data-component=page-content]")).toHaveCount(0);
    expect(await root.evaluate((element) => element.querySelector(":scope > *")?.className)).toBe(before);
  });
});

test.describe("App components in the Components area", () => {
  test("AnalyticsChat draws its Conversations panel only when the part is switched on @phone", async ({ page }) => {
    await open(page, "catalog");
    await page.goto("/?source=retail&component=AnalyticsChat#catalog");
    const preview = page.getByRole("region", { name: "Preview" });
    await expect(preview.getByRole("textbox", { name: "Message" })).toBeVisible();
    const parts = page.getByRole("region", { name: "Parts" });
    const sessions = parts.getByRole("checkbox", { name: /Saved conversations/ });
    await expect(sessions).toBeChecked();
    await expect(preview.getByRole("button", { name: "Conversations" })).toBeVisible();

    await sessions.uncheck();
    await expect(preview.getByRole("button", { name: "Conversations" })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Code" })).not.toContainText("sessions={sessions}");

    await sessions.check();
    await expect(preview.getByRole("button", { name: "Conversations" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Code" })).toContainText("sessions={sessions}");
  });
});

test.describe("An empty container in the playground", () => {
  for (const [kind, id] of [["Row", "empty-row"], ["Column", "empty-column"], ["Grid", "empty-grid"], ["stack in a Card", "inner"]] as const) {
    test(`an empty ${kind} has room while arranging, is marked, and takes a drop`, async ({ page }) => {
      await open(page, "composer");
      await page.getByRole("button", { name: "JSON", exact: true }).click();
      const components = [
        { id: "root", component: "Column", children: ["empty-row", "empty-column", "empty-grid", "card", "words"] },
        { id: "empty-row", component: "Row", children: [] },
        { id: "empty-column", component: "Column", children: [] },
        { id: "empty-grid", component: "Grid", columns: 2, children: [] },
        { id: "card", component: "Card", child: "inner" },
        { id: "inner", component: "Column", children: [] },
        { id: "words", component: "Text", text: "Drag me" },
      ];
      const editor = page.getByRole("textbox", { name: "A2UI messages as a JSON array" });
      const [created] = JSON.parse(await editor.inputValue()) as [{ version: string; createSurface: { surfaceId: string } }];
      await editor.fill(JSON.stringify([created, { version: created.version, updateComponents: { surfaceId: created.createSurface.surfaceId, components } }]));
      await page.getByRole("button", { name: "Arrange", exact: true }).click();
      const region = page.locator(".sf-arrange-region");
      const frame = region.locator(`:is(.sf-arrange-frame, .sf-arrange-root)[data-component="${id}"]`);
      const room = frame.locator(":scope > :is(.sf-a2-row, .sf-a2-column, .sf-a2-grid)");
      await expect(room).toBeVisible();
      const bar = region.locator('.sf-arrange-frame[data-component="words"] > .sf-arrange-bar');
      // Mid-window, clear of the edges where a held drag scrolls the page.
      await bar.evaluate((element) => element.scrollIntoView({ block: "center" }));
      const from = (await bar.boundingBox())!;
      await page.mouse.move(from.x + 12, from.y + from.height / 2);
      const still = (await room.boundingBox())!;
      expect(still.height).toBeGreaterThanOrEqual(36);
      await page.mouse.down();
      await page.mouse.move(from.x + 24, from.y + from.height / 2 + 6, { steps: 3 });
      // Starting a drag moves nothing: the room was there before it.
      expect(await room.boundingBox()).toEqual(still);
      await page.mouse.move(still.x + still.width / 2, still.y + still.height / 2, { steps: 8 });
      await expect(page.locator(".sf-arrange-mark-line[data-empty]")).toHaveCount(1);
      // The chip names what is dragged by what it shows, not by its id.
      await expect(page.locator(".sf-arrange-ghost")).toHaveText("Text “Drag me”");
      await page.mouse.up();
      await expect(frame.locator('.sf-arrange-frame[data-component="words"]')).toBeVisible();
    });
  }
});

test.describe("The marks, wherever the surface is drawn", () => {
  // Each of these makes its element what a fixed descendant is placed in, instead of the window.
  const HOSTS = {
    "a plain box": "",
    "a contain: layout box": "contain: layout;",
    "a moved and scaled box": "transform: translate(30px, 20px) scale(0.9);",
    "a filtered box": "filter: brightness(1);",
    "a will-change box": "will-change: transform;",
    "a backdrop-filter box": "backdrop-filter: blur(1px);",
  };
  for (const [name, style] of Object.entries(HOSTS)) {
    test(`are drawn where the component will land, in ${name} that has been scrolled`, async ({ page }) => {
      await open(page, "composer");
      await page.getByRole("button", { name: "Arrange", exact: true }).click();
      const region = page.locator(".sf-arrange-region");
      await expect(region.locator(".sf-arrange-frame").first()).toBeVisible();
      // The surface in a box that scrolls, with room above and below it, and the style on what it scrolls.
      await region.evaluate((element, css) => {
        const content = element.parentElement!;
        const scroller = content.closest(".sf-workspace-panel-body") as HTMLElement;
        content.style.cssText += `padding-block: 900px; ${css}`;
        scroller.style.cssText += "overflow: auto; max-height: 700px;";
      }, style);
      const bar = (id: string) => region.locator(`.sf-arrange-frame[data-component="${id}"] > .sf-arrange-bar`);
      const onto = region.locator('.sf-arrange-frame[data-component="title"]');
      await bar("numbers").evaluate((element) => element.scrollIntoView({ block: "center" }));
      expect(await region.evaluate((element) => element.closest(".sf-workspace-panel-body")!.scrollTop)).toBeGreaterThan(300);
      const from = (await bar("numbers").boundingBox())!;
      await page.mouse.move(from.x + 40, from.y + from.height / 2);
      await page.mouse.down();
      await page.mouse.move(from.x + 52, from.y + from.height / 2 + 4, { steps: 3 });
      const target = (await onto.boundingBox())!;
      const at = { x: target.x + 12, y: target.y + target.height / 2 };
      await page.mouse.move(at.x, at.y, { steps: 8 });
      const half = page.locator(".sf-arrange-mark-half");
      await expect(half).toHaveCount(1);
      const drawn = (await half.boundingBox())!;
      const chip = (await page.locator(".sf-arrange-ghost").boundingBox())!;
      // On the element it goes beside, at its height; the chip by the pointer.
      expect(Math.abs(drawn.y - target.y)).toBeLessThan(1.5);
      expect(Math.abs(drawn.height - target.height)).toBeLessThan(1.5);
      expect(drawn.x).toBeGreaterThanOrEqual(target.x - 1);
      expect(drawn.x + drawn.width).toBeLessThan(target.x + target.width / 2 + 1);
      expect(Math.hypot(chip.x - at.x, chip.y - at.y)).toBeLessThan(60);
      await expect(page.locator(".sf-arrange-mark-words")).toHaveCSS("font-family", await region.evaluate((element) => getComputedStyle(element).fontFamily));
      await page.mouse.up();
      const landed = (await region.locator('.sf-arrange-frame[data-component="numbers"]').boundingBox())!;
      expect(Math.abs(landed.x - drawn.x)).toBeLessThan(1);
      expect(Math.abs(landed.width - drawn.width)).toBeLessThan(1);
    });
  }
});

/** The composer's surface with Arrange on, its bars found by id. */
async function arranging(page: Page) {
  await open(page, "composer");
  await page.getByRole("button", { name: "Arrange", exact: true }).click();
  const region = page.locator(".sf-arrange-region");
  await expect(region.locator(".sf-arrange-frame").first()).toBeVisible();
  const frame = (id: string) => region.locator(`.sf-arrange-frame[data-component="${id}"]`);
  return { region, frame, bar: (id: string) => frame(id).locator(":scope > .sf-arrange-bar") };
}

test.describe("The words in the half a new column would take", () => {
  for (const forced of [false, true]) {
    test(`are a pill in its middle, whole or not there at all${forced ? ", in forced colours" : ""}`, async ({ page }) => {
      if (forced) await page.emulateMedia({ forcedColors: "active" });
      const { bar, frame } = await arranging(page);
      await frame("title").evaluate((element) => element.scrollIntoView({ block: "center" }));
      const from = (await bar("numbers").boundingBox())!;
      await page.mouse.move(from.x + 60, from.y + from.height / 2);
      await page.mouse.down();
      await page.mouse.move(from.x + 72, from.y + from.height / 2 + 4, { steps: 3 });
      const onto = (await frame("title").boundingBox())!;
      await page.mouse.move(onto.x + 12, onto.y + onto.height / 2, { steps: 6 });
      const half = page.locator(".sf-arrange-mark-half");
      const pill = half.locator("span");
      await expect(pill).toHaveText("New column");
      await expect(pill).toBeVisible();
      const [h, p] = [(await half.boundingBox())!, (await pill.boundingBox())!];
      expect(Math.abs(h.x + h.width / 2 - (p.x + p.width / 2))).toBeLessThan(2);
      expect(Math.abs(h.y + h.height / 2 - (p.y + p.height / 2))).toBeLessThan(2);
      await expect(page.locator(".sf-arrange-mark-words")).toBeHidden();
      const paint = await pill.evaluate((e) => { const s = getComputedStyle(e); return [s.backgroundColor, s.color]; });
      expect(paint[0]).not.toBe(paint[1]);
      expect(paint[0]).not.toBe("rgba(0, 0, 0, 0)");
      // At each size, and with longer words, it is whole inside the half or wholly out of sight; never cut.
      const seen = await half.evaluate(async (element) => {
        const span = element.querySelector("span")!;
        const out: Record<string, string> = {};
        for (const text of ["New column", "Nouvelle colonne à côté"]) for (const [w, t] of [[300, 60], [300, 24], [100, 60], [100, 24], [60, 60], [300, 18], [300, 12], [40, 12]] as const) {
          span.textContent = text;
          element.style.width = `${w}px`;
          element.style.height = `${t}px`;
          // What fits is measured again when a size changes: before the next frame is drawn.
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          const b = element.getBoundingClientRect();
          const words = document.querySelector<HTMLElement>(".sf-arrange-mark-words")!.offsetWidth > 0;
          const pill = getComputedStyle(span).visibility === "visible";
          const s = span.getBoundingClientRect();
          const whole = s.width > 0 && s.left >= b.left && s.right <= b.right && s.top >= b.top && s.bottom <= b.bottom;
          out[`${text} ${w}x${t}`] = pill === words ? (pill ? "both" : "neither") : !pill ? "gone" : whole ? "whole" : "cut";
        }
        return out;
      });
      for (const bad of ["cut", "both", "neither"]) expect(Object.values(seen)).not.toContain(bad);
      expect(seen).toMatchObject({ "New column 300x24": "whole", "New column 100x24": "whole", "New column 60x60": "gone", "New column 300x12": "gone", "Nouvelle colonne à côté 100x60": "gone" });
      await page.keyboard.press("Escape");
      await page.mouse.up();
    });
  }
});

test.describe("A panel over the foot of the page", () => {
  for (const [width, height] of [[390, 844], [820, 1180], [1280, 860]] as const) {
    test(`takes no drop for the surface behind it, at ${width} by ${height}, and touch lands where nothing covers it`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: true });
      const page = await context.newPage();
      const { region, frame, bar } = await arranging(page);
      const ids = () => region.locator(".sf-arrange-frame").evaluateAll((all) => all.map((f) => f.getAttribute("data-component")).join());
      const before = await ids();
      await page.evaluate(() => {
        const sheet = document.createElement("div");
        sheet.id = "sheet";
        sheet.style.cssText = "position: fixed; inset: auto 0 0; block-size: 40vh; z-index: 5; background: Canvas";
        document.body.append(sheet);
      });
      const touch = await context.newCDPSession(page);
      const send = (type: string, x?: number, y?: number) => touch.send("Input.dispatchTouchEvent", { type: type as "touchMove", touchPoints: x === undefined ? [] : [{ x, y: y! }] });
      const grab = async () => {
        await bar("title").evaluate((element) => element.scrollIntoView({ block: "center" }));
        await page.mouse.move(1, height / 2);
        const b = (await bar("title").boundingBox())!;
        await send("touchStart", b.x + 12, b.y + b.height / 2);
        await send("touchMove", b.x + 24, b.y + b.height / 2 + 8);
        await expect(page.locator(".sf-arrange-ghost")).toHaveCount(1);
      };
      const marks = page.locator(".sf-arrange-marks > *");
      const x = async () => { const r = (await region.boundingBox())!; return r.x + r.width / 2; };
      const top = height * 0.6;

      // Over the panel: no mark, and nothing lands. Over the surface just above it there is one, and back again.
      await grab();
      const middle = await x();
      await send("touchMove", middle, top + 30);
      await expect(marks).toHaveCount(0);
      await send("touchMove", middle, top - 30);
      await expect(page.locator(".sf-arrange-mark-words")).toHaveCount(1);
      await send("touchMove", middle, top + 60);
      await expect(marks).toHaveCount(0);
      await send("touchEnd");
      await expect(page.locator(".sf-arrange-ghost")).toHaveCount(0);
      expect(await ids()).toBe(before);

      // The same point, with the panel not in the way: it lands.
      await page.evaluate(() => document.getElementById("sheet")!.remove());
      await grab();
      const note = (await frame("breakdown").boundingBox())!;
      await send("touchMove", middle, Math.min(top + 60, note.y + note.height - 4));
      await expect(page.locator(".sf-arrange-mark-words")).toHaveCount(1);
      await send("touchEnd");
      await expect.poll(ids).not.toBe(before);
      await context.close();
    });
  }

  test("still scrolls the page when the drag is held at the foot, over the panel, and takes pointer-less things for nothing", async ({ page }) => {
    const { bar, region } = await arranging(page);
    await page.evaluate(() => {
      document.body.insertAdjacentHTML("beforeend", '<div id="sheet" style="position: fixed; inset: auto 0 0; block-size: 30vh; z-index: 5"></div><div style="position: fixed; inset: 0 0 35vh; z-index: 6; pointer-events: none"></div>');
      const content = document.querySelector<HTMLElement>(".sf-arrange-region")!.parentElement!;
      content.style.paddingBlockEnd = "1500px";
      const scroller = content.closest<HTMLElement>(".sf-workspace-panel-body")!;
      scroller.style.cssText += "overflow: auto; max-height: 640px;";
    });
    const scroller = region.locator("xpath=ancestor::*[contains(@class,'sf-workspace-panel-body')][1]");
    await bar("title").evaluate((element) => element.scrollIntoView({ block: "center" }));
    const from = (await bar("title").boundingBox())!;
    await page.mouse.move(from.x + 12, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + 30, from.y + from.height / 2 + 8, { steps: 3 });
    await expect(page.locator(".sf-arrange-mark-words")).toHaveCount(1);
    const was = await scroller.evaluate((element) => element.scrollTop);
    const foot = (await scroller.boundingBox())!;
    await page.mouse.move(from.x + 100, Math.min(foot.y + foot.height - 4, 855), { steps: 4 });
    await expect(page.locator(".sf-arrange-marks > *")).toHaveCount(0);
    await expect.poll(() => scroller.evaluate((element) => element.scrollTop)).toBeGreaterThan(was + 100);
    await page.keyboard.press("Escape");
    await page.mouse.up();
  });
});

test.describe("The bars where a column can go", () => {
  for (const [look, media] of [["light", {}], ["dark", {}], ["forced colours", { forcedColors: "active" }]] as const) {
    test(`carry a drawn + where it fits, with no words and no area to press, in ${look}`, async ({ page }) => {
      await page.emulateMedia(media);
      const mode = look === "light" ? "light" : "dark";
      await page.addInitScript((state) => localStorage.setItem("surfaces.theme", state), JSON.stringify({ theme: presets.find((p) => p.name === "Ink") ?? presets[0], mode }));
      const { bar, frame, region } = await arranging(page);
      // The theme asked for is the one drawn: dark text on a light ground, or the other way round.
      const ink = await region.evaluate((element) => getComputedStyle(element.querySelector(".sf-surface")!).color.match(/\d+/g)!.slice(0, 3).reduce((a, n) => a + Number(n), 0));
      if (look !== "forced colours") expect(ink < 382).toBe(mode === "light");
      await frame("title").evaluate((element) => element.scrollIntoView({ block: "center" }));
      const from = (await bar("numbers").boundingBox())!;
      await page.mouse.move(from.x + 60, from.y + from.height / 2);
      await page.mouse.down();
      await page.mouse.move(from.x + 72, from.y + from.height / 2 + 4, { steps: 3 });
      const onto = (await frame("title").boundingBox())!;
      await page.mouse.move(onto.x + onto.width / 2, onto.y + onto.height / 2, { steps: 6 });
      const tabs = page.locator(".sf-arrange-mark-tab");
      const plus = tabs.locator(".sf-arrange-mark-plus");
      await expect(tabs).toHaveCount(2);
      await expect(plus.first()).toBeVisible();
      await expect(plus.last()).toBeVisible();
      // A line keeps its words, has no + of its own, and the resize handles are out of the way.
      await expect(page.locator(".sf-arrange-mark-words")).toBeVisible();
      await expect(page.locator(".sf-arrange-mark-line .sf-arrange-mark-plus")).toHaveCount(0);
      for (const opacity of await region.locator(".sf-arrange-resize").evaluateAll((all) => all.map((e) => getComputedStyle(e).opacity))) expect(opacity).toBe("0");
      const read = () =>
        tabs.evaluateAll((all) =>
          all.map((tab) => {
            const badge = tab.querySelector<HTMLElement>(".sf-arrange-mark-plus")!;
            const [t, b] = [tab.getBoundingClientRect(), badge.getBoundingClientRect()];
            const line = getComputedStyle(tab, "::after");
            const side = tab.dataset.side === "left" ? t.left + Number.parseFloat(line.left) : t.right - Number.parseFloat(line.right);
            const middle = side + ((tab.dataset.side === "left" ? 1 : -1) * Number.parseFloat(line.width)) / 2;
            return { shown: b.width > 0, inside: b.left >= t.left - 0.1 && b.right <= t.right + 0.1 && b.top >= t.top && b.bottom <= t.bottom, offX: Math.abs((b.left + b.right) / 2 - middle), offY: Math.abs((b.top + b.bottom) / 2 - (t.top + t.bottom) / 2), text: tab.textContent, image: getComputedStyle(badge).backgroundImage, fill: getComputedStyle(badge).backgroundColor };
          }),
        );
      for (const badge of await read()) {
        expect(badge).toMatchObject({ shown: true, inside: true, text: "" });
        expect(Math.max(badge.offX, badge.offY)).toBeLessThan(0.6);
        // Two strokes over a fill of another colour.
        expect(badge.image.match(/linear-gradient/g)).toHaveLength(2);
        expect(badge.image).not.toContain(badge.fill);
        expect(badge.fill).not.toBe("rgba(0, 0, 0, 0)");
      }
      // Nothing there takes the pointer.
      const b = (await plus.first().boundingBox())!;
      expect(await page.evaluate(([x, y]) => !!document.elementFromPoint(x!, y!)?.closest(".sf-arrange-marks"), [b.x + 8, b.y + 8])).toBe(false);
      // Whole or not at all as the bar gets shorter.
      for (const [height, shown] of [[80, true], [32, true], [31, false], [20, false], [8, false]] as const) {
        await tabs.evaluateAll((all, h) => all.forEach((tab) => ((tab as HTMLElement).style.height = `${h}px`)), height);
        for (const badge of await read()) expect([height, badge.shown, badge.shown ? badge.inside : true]).toEqual([height, shown, true]);
      }
      await tabs.evaluateAll((all) => all.forEach((tab) => ((tab as HTMLElement).style.height = "80px")));
      // In the zone, the half takes its place.
      await page.mouse.move(onto.x + 12, onto.y + onto.height / 2, { steps: 4 });
      await expect(tabs.locator("xpath=self::*[@data-over]").locator(".sf-arrange-mark-plus")).toBeHidden();
      await page.keyboard.press("Escape");
      await page.mouse.up();
    });
  }
});

test("a drop beside something, or on a band, has one label", async ({ page }) => {
  await open(page, "composer");
  await page.getByRole("button", { name: "JSON", exact: true }).click();
  const editor = page.getByRole("textbox", { name: "A2UI messages as a JSON array" });
  const [created] = JSON.parse(await editor.inputValue()) as [{ version: string; createSurface: { surfaceId: string } }];
  const components = [
    { id: "root", component: "Row", sizes: ["fill", { fixed: 200 }], children: ["main", "words"] },
    { id: "main", component: "Column", children: ["wide"] },
    { id: "wide", component: "Text", text: "Wide" },
    { id: "words", component: "Text", text: "Drag me" },
  ];
  await editor.fill(JSON.stringify([created, { version: created.version, updateComponents: { surfaceId: created.createSurface.surfaceId, components } }]));
  await page.getByRole("button", { name: "Arrange", exact: true }).click();
  const region = page.locator(".sf-arrange-region");
  const bar = region.locator('.sf-arrange-frame[data-component="words"] > .sf-arrange-bar');
  await bar.evaluate((element) => element.scrollIntoView({ block: "center" }));
  const from = (await bar.boundingBox())!;
  await page.mouse.move(from.x + 12, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 24, from.y + from.height / 2 + 6, { steps: 3 });
  const words = page.locator(".sf-arrange-mark-words");
  // The bands take the host's colour too, inside a theme of the page's own.
  await page.evaluate(() => {
    document.documentElement.style.cssText += "; --sf-arrange-mark: rgb(200, 0, 90); --sf-arrange-on-mark: rgb(255, 254, 253)";
    document.querySelector<HTMLElement>(".sf-arrange-region")!.parentElement!.style.cssText += "; --sf-color-accent: rgb(1, 120, 2); --sf-color-on-accent: rgb(250, 250, 1)";
  });
  for (const where of ["above", "below"]) {
    const band = (await page.locator(`.sf-arrange-mark-band[data-band="${where}"]`).boundingBox())!;
    await page.mouse.move(band.x + band.width / 2, band.y + band.height / 2, { steps: 4 });
    await expect(page.locator(`.sf-arrange-mark-band[data-band="${where}"][data-over]`)).toBeVisible();
    await expect(words).toHaveCount(0);
    const paint = (which: string) => page.locator(`.sf-arrange-mark-band[data-band="${which}"]`).evaluate((e) => { const s = getComputedStyle(e); return [s.backgroundColor, s.color, s.boxShadow]; });
    const [over, other] = [await paint(where), await paint(where === "above" ? "below" : "above")];
    expect(over.slice(0, 2)).toEqual(["rgb(200, 0, 90)", "rgb(255, 254, 253)"]);
    expect(other[1]).toBe("rgb(200, 0, 90)");
    expect(other[2]).toContain("rgb(200, 0, 90)");
  }
  await page.keyboard.press("Escape");
  await page.mouse.up();
});

test.describe("The marks' colour", () => {
  /** The colours of every mark that is drawn, and of the chip, while a drag is over a line, a bar and a half. */
  const colours = async (page: Page, look: "light" | "dark", set: (region: ReturnType<Page["locator"]>) => Promise<void>) => {
    await page.addInitScript((state) => localStorage.setItem("surfaces.theme", state), JSON.stringify({ theme: presets.find((p) => p.name === "Ink") ?? presets[0], mode: look }));
    const { region, bar, frame } = await arranging(page);
    await set(region);
    await frame("title").evaluate((element) => element.scrollIntoView({ block: "center" }));
    const from = (await bar("numbers").boundingBox())!;
    await page.mouse.move(from.x + 60, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + 72, from.y + from.height / 2 + 4, { steps: 3 });
    const onto = (await frame("title").boundingBox())!;
    const read = () =>
      page.evaluate(() => {
        const css = (s: string, pseudo?: string) => getComputedStyle(document.querySelector(s)!, pseudo);
        const has = (s: string) => document.querySelector(s) !== null;
        return {
          ...(has(".sf-arrange-mark-line") ? { line: css(".sf-arrange-mark-line", "::after").backgroundColor } : {}),
          tab: css(".sf-arrange-mark-tab", "::after").backgroundColor,
          badge: css(".sf-arrange-mark-plus").backgroundColor,
          stroke: css(".sf-arrange-mark-plus").backgroundImage,
          ...(has(".sf-arrange-mark-half") ? { border: css(".sf-arrange-mark-half").borderTopColor, fill: css(".sf-arrange-mark-half").backgroundColor, pill: css(".sf-arrange-mark-half > span").backgroundColor, on: css(".sf-arrange-mark-half > span").color } : {}),
          container: css(".sf-arrange-mark-container").backgroundColor,
          containerImage: css(".sf-arrange-mark-container").backgroundImage,
          outline: css(".sf-arrange-mark-container").boxShadow,
          words: css(".sf-arrange-mark-words").borderTopColor,
          chip: css(".sf-arrange-ghost").borderTopColor,
        };
      });
    // The colours as the browser writes them, mixed where a mark mixes them.
    const mixed = (colour: string, percent: number) =>
      page.evaluate(([c, p]) => {
        const probe = document.createElement("i");
        probe.style.color = `color-mix(in srgb, ${c} ${p}%, transparent)`;
        document.body.append(probe);
        const out = getComputedStyle(probe).color;
        probe.remove();
        return out;
      }, [colour, percent] as const);
    await page.mouse.move(onto.x + onto.width / 2, onto.y + onto.height / 2, { steps: 5 });
    await expect(page.locator(".sf-arrange-mark-line")).toHaveCount(1);
    const overLine = await read();
    await page.mouse.move(onto.x + 12, onto.y + onto.height / 2, { steps: 5 });
    await expect(page.locator(".sf-arrange-mark-half")).toHaveCount(1);
    const overSide = await read();
    await page.keyboard.press("Escape");
    await page.mouse.up();
    return { overLine, overSide, mixed, region };
  };
  const expected = async (result: Awaited<ReturnType<typeof colours>>, colour: string, on: string) => {
    const { overLine, overSide, mixed } = result;
    expect(overLine).toMatchObject({ line: colour, badge: colour, words: colour, chip: colour, tab: await mixed(colour, 70) });
    expect(overLine.stroke).toContain(on);
    expect(overLine.outline).toContain(await mixed(colour, 60));
    expect(overLine.outline).toContain("0px 0px 0px 1px inset");
    // Less colour: the half is lightly filled, and what takes the drop is only outlined.
    expect(overSide).toMatchObject({ border: colour, fill: await mixed(colour, 8), pill: colour, on, container: "rgba(0, 0, 0, 0)", containerImage: "none" });
  };
  const NESTED = "--sf-color-accent: rgb(1, 120, 2); --sf-color-on-accent: rgb(250, 250, 1)";

  for (const look of ["light", "dark"] as const) {
    test(`is the theme's accent where a host sets nothing, in ${look}`, async ({ page }) => {
      const result = await colours(page, look, async () => {});
      const theme = await result.region.evaluate((element) => {
        const probe = element.appendChild(document.createElement("i"));
        const read = (name: string) => ((probe.style.color = `var(${name})`), getComputedStyle(probe).color);
        const out = [read("--sf-color-accent"), read("--sf-color-on-accent")] as const;
        probe.remove();
        return out;
      });
      expect(theme[0]).not.toBe(theme[1]);
      await expected(result, theme[0], theme[1]);
    });

    test(`is the host's own inside a theme nested in it, given as a colour or from the host's theme, in ${look}`, async ({ page }) => {
      for (const given of ["literal", "theme"] as const) {
        const nest = (region: ReturnType<Page["locator"]>) => region.evaluate((element, css) => void (element.parentElement!.style.cssText += `;${css}`), NESTED);
        const result = await colours(page, look, async (region) => {
          // The host's theme as far out as it goes, and a theme of the page's own around the surface.
          await page.evaluate((how) => {
            const root = document.documentElement.style;
            if (how === "theme") {
              root.setProperty("--sf-color-accent", "rgb(200, 0, 90)");
              root.setProperty("--sf-color-on-accent", "rgb(255, 254, 253)");
            }
            root.setProperty("--sf-arrange-mark", how === "theme" ? "var(--sf-color-accent)" : "rgb(200, 0, 90)");
            root.setProperty("--sf-arrange-on-mark", how === "theme" ? "var(--sf-color-on-accent)" : "rgb(255, 254, 253)");
          }, given);
          await nest(region);
          // The theme around the surface really is another: what is drawn in it takes that one.
          const inside = await region.evaluate((element) => { const p = element.appendChild(document.createElement("i")); p.style.color = "var(--sf-color-accent)"; const c = getComputedStyle(p).color; p.remove(); return c; });
          expect(inside).toBe("rgb(1, 120, 2)");
        });
        await expected(result, "rgb(200, 0, 90)", "rgb(255, 254, 253)");
        await page.goto("about:blank");
      }
    });
  }

  test("is the system's in forced colours, whatever the host sets", async ({ page }) => {
    await page.emulateMedia({ forcedColors: "active" });
    const { overSide, overLine } = await colours(page, "dark", async () => {
      await page.evaluate(() => document.documentElement.style.setProperty("--sf-arrange-mark", "rgb(200, 0, 90)"));
    });
    for (const colour of [overLine.line, overLine.badge, overLine.words, overSide.border, overSide.pill]) expect(colour).not.toBe("rgb(200, 0, 90)");
  });
});
