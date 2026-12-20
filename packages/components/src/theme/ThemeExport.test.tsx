// @vitest-environment jsdom
import { type Theme, defaultTheme, designTokens, presets } from "@surfaces-ui/tokens";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ThemePicker, themeExportText } from "./ThemePicker.js";
import { ThemeProvider, fontAllowed, useTheme } from "./ThemeProvider.js";

afterEach(cleanup);

function Probe() {
  const { theme } = useTheme();
  return <output data-testid="probe">{JSON.stringify(theme.typeface ?? null)}</output>;
}

const probe = () => JSON.parse(screen.getByTestId("probe").textContent ?? "null");

describe("ThemePicker exports", () => {
  it("offers no export unless asked", () => {
    render(
      <ThemeProvider storage={null}>
        <ThemePicker />
      </ThemeProvider>,
    );
    expect(screen.queryByRole("group", { name: "Use this theme" })).toBeNull();
  });

  it("shows the theme in each form asked for, to copy or download under its own name", () => {
    render(
      <ThemeProvider storage={null} initialTheme={presets[1]}>
        <ThemePicker exports={["json", "css", "tokens"]} />
      </ThemeProvider>,
    );
    const panel = screen.getByRole("group", { name: "Use this theme" });
    const download = () => within(panel).getByRole("link", { name: /Download/ });
    // The code is highlighted, so its words are split across tokens.
    expect(panel.textContent).toContain('"name": "Aurora"');
    expect(download().getAttribute("download")).toBe("aurora.theme.json");
    fireEvent.click(within(panel).getByRole("radio", { name: "CSS" }));
    expect(download().getAttribute("download")).toBe("aurora.css");
    expect(decodeURIComponent(download().getAttribute("href")!)).toContain("--sf-color-accent:");
    fireEvent.click(within(panel).getByRole("radio", { name: "Design tokens" }));
    expect(download().getAttribute("download")).toBe("aurora.tokens.json");
    expect(within(panel).getByText(/meet WCAG 2.2 AA contrast/)).toBeTruthy();
  });

  it("lists a theme's contrast errors beside its export", () => {
    const pale: Theme = { ...defaultTheme, name: "Pale", light: { ...defaultTheme.light, text: "#AAAAAA" } };
    render(
      <ThemeProvider storage={null} initialTheme={pale}>
        <ThemePicker exports={["css"]} />
      </ThemeProvider>,
    );
    const checks = screen.getByRole("list", { name: "Checks on this theme" });
    expect(within(checks).getAllByText(/Light: Text on the background is/).length).toBe(1);
    // With one format there is nothing to choose between.
    expect(screen.queryByRole("radio", { name: "CSS" })).toBeNull();
  });

  it("writes each form from the tokens package", () => {
    expect(JSON.parse(themeExportText(defaultTheme, "json"))).toEqual(defaultTheme);
    expect(JSON.parse(themeExportText(defaultTheme, "tokens"))).toEqual(designTokens(defaultTheme));
  });
});

describe("ThemePicker typeface", () => {
  it("sets the body font from a font list, and clears it when emptied", () => {
    render(
      <ThemeProvider storage={null}>
        <ThemePicker />
        <Probe />
      </ThemeProvider>,
    );
    const box = screen.getByRole("textbox", { name: "Your own font" });
    fireEvent.change(box, { target: { value: '"Acme Sans", Inter' } });
    expect(probe()).toEqual({ body: '"Acme Sans", Inter' });
    expect(document.querySelector("style[data-sf-theme]")?.textContent).toContain('--sf-font: "Acme Sans", Inter, system-ui');
    fireEvent.change(box, { target: { value: "" } });
    expect(probe()).toBeNull();
  });

  it("refuses what is not a font list, says why, and keeps the theme as it was", () => {
    render(
      <ThemeProvider storage={null}>
        <ThemePicker />
        <Probe />
      </ThemeProvider>,
    );
    const box = screen.getByRole("textbox", { name: "Your own font" });
    fireEvent.change(box, { target: { value: "Inter; color: red" } });
    expect(box.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText(/font names and commas only/)).toBeTruthy();
    expect(probe()).toBeNull();
  });

  it("is left out with the font control", () => {
    render(
      <ThemeProvider storage={null}>
        <ThemePicker hide={["font"]} />
      </ThemeProvider>,
    );
    expect(screen.queryByRole("textbox", { name: "Your own font" })).toBeNull();
  });
});

describe("ThemeProvider font files", () => {
  const faces: Theme = {
    ...defaultTheme,
    typeface: {
      body: '"Acme Sans"',
      faces: [
        { family: "Acme Sans", src: "/fonts/acme.woff2" },
        { family: "Acme Sans", src: "https://fonts.example.com/acme.woff2", style: "italic" },
      ],
    },
  };
  const css = () => document.querySelector("style[data-sf-theme]")?.textContent ?? "";

  it("loads font files from this site only, unless the host names another origin", () => {
    render(<ThemeProvider storage={null} initialTheme={faces}>{null}</ThemeProvider>);
    expect(css()).toContain('url("/fonts/acme.woff2")');
    expect(css()).not.toContain("fonts.example.com");
    cleanup();
    render(
      <ThemeProvider storage={null} initialTheme={faces} fontOrigins={["https://fonts.example.com/"]}>
        {null}
      </ThemeProvider>,
    );
    expect(css()).toContain('url("https://fonts.example.com/acme.woff2")');
  });

  it("judges an address by its origin, not its text", () => {
    expect(fontAllowed("https://fonts.example.com.evil.net/a.woff2", ["https://fonts.example.com"])).toBe(false);
    expect(fontAllowed("./a.woff2", [])).toBe(true);
    expect(fontAllowed(`${location.origin.replace("http:", "https:")}/a.woff2`, [])).toBe(location.protocol === "https:");
  });
});

function Full() {
  const { theme } = useTheme();
  return <output data-testid="theme">{JSON.stringify(theme)}</output>;
}
const current = (): Theme => JSON.parse(screen.getByTestId("theme").textContent ?? "{}");

function full(initial: Theme = defaultTheme) {
  return render(
    <ThemeProvider storage={null} initialTheme={initial} initialMode="light">
      <ThemePicker level="full" exports={["css"]} />
      <Full />
    </ThemeProvider>,
  );
}

describe("ThemePicker, full", () => {
  it("offers everything a theme holds only at the full level", () => {
    render(
      <ThemeProvider storage={null}>
        <ThemePicker />
      </ThemeProvider>,
    );
    for (const name of ["Theme name", "Font for headings", "Font for code"]) expect(screen.queryByRole("textbox", { name })).toBeNull();
    expect(screen.queryByRole("group", { name: "Contrast" })).toBeNull();
    cleanup();
    full();
    for (const name of ["Theme name", "Font for headings", "Font for code"]) expect(screen.getByRole("textbox", { name })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Light colours" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Font files" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Contrast" })).toBeTruthy();
  });

  it("keeps a typed name through later edits, and names the download with it", () => {
    full();
    fireEvent.change(screen.getByRole("textbox", { name: "Theme name" }), { target: { value: "Acme Brand" } });
    fireEvent.click(screen.getByRole("radio", { name: "Compact" }));
    expect(current().name).toBe("Acme Brand");
    expect(current().density).toBe("compact");
    expect(screen.getByRole("link", { name: /Download/ }).getAttribute("download")).toBe("acme-brand.css");
  });

  it("refuses a name a different theme already has, and makes an edited preset Custom", () => {
    full(presets[1]);
    fireEvent.click(screen.getByRole("radio", { name: "Compact" }));
    expect(current().name).toBe("Custom");
    const name = screen.getByRole("textbox", { name: "Theme name" });
    fireEvent.change(name, { target: { value: "ink" } });
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(current().name).toBe("Custom");
  });

  it("sets the page and text colours of the mode showing, and says when text stops reading", () => {
    full();
    const light = screen.getByRole("group", { name: "Light colours" });
    fireEvent.change(within(light).getByLabelText("Text"), { target: { value: "#bbbbbb" } });
    expect(current().light.text).toBe("#BBBBBB");
    expect(current().dark).toEqual(defaultTheme.dark);
    expect(within(screen.getByRole("list", { name: "Checks on the light colours" })).getAllByText(/Text on the background is/).length).toBe(1);
  });

  it("keeps the accent visible when the page colour changes under it", () => {
    full();
    const light = screen.getByRole("group", { name: "Light colours" });
    fireEvent.change(within(light).getByLabelText("Page"), { target: { value: defaultTheme.light.accent } });
    expect(current().light.accent).not.toBe(defaultTheme.light.accent);
  });

  it("adds, checks and removes font files, and sets heading and code fonts", () => {
    full();
    fireEvent.change(screen.getByRole("textbox", { name: "Font for headings" }), { target: { value: '"Acme Display"' } });
    fireEvent.change(screen.getByRole("textbox", { name: "Font for code" }), { target: { value: "Fira Code" } });
    fireEvent.click(screen.getByRole("button", { name: "Add a font file" }));
    const row = screen.getByRole("group", { name: "Font file 1" });
    fireEvent.change(within(row).getByRole("textbox", { name: "Font name" }), { target: { value: "Acme Display" } });
    fireEvent.change(within(row).getByRole("textbox", { name: "File address" }), { target: { value: "http://acme.com/a.woff2" } });
    expect(within(row).getByRole("textbox", { name: "File address" }).getAttribute("aria-invalid")).toBe("true");
    expect(current().typeface?.faces).toBeUndefined();
    fireEvent.change(within(row).getByRole("textbox", { name: "File address" }), { target: { value: "/fonts/display.woff2" } });
    fireEvent.change(within(row).getByRole("textbox", { name: "Weight" }), { target: { value: "700" } });
    expect(current().typeface).toEqual({ heading: '"Acme Display"', code: "Fira Code", faces: [{ family: "Acme Display", src: "/fonts/display.woff2", weight: "700" }] });
    expect(document.querySelector("style[data-sf-theme]")?.textContent).toContain('url("/fonts/display.woff2")');
    fireEvent.click(within(row).getByRole("button", { name: "Remove font file 1" }));
    expect(current().typeface?.faces).toBeUndefined();
  });

  it("says when a font file is on a site the app does not load fonts from", () => {
    full();
    fireEvent.click(screen.getByRole("button", { name: "Add a font file" }));
    const row = screen.getByRole("group", { name: "Font file 1" });
    fireEvent.change(within(row).getByRole("textbox", { name: "Font name" }), { target: { value: "Acme" } });
    fireEvent.change(within(row).getByRole("textbox", { name: "File address" }), { target: { value: "https://fonts.acme.com/a.woff2" } });
    expect(current().typeface?.faces).toHaveLength(1);
    expect(within(row).getByText(/loads fonts from its own site only/)).toBeTruthy();
  });

  it("turns more contrast on and off", () => {
    full();
    const contrast = screen.getByRole("group", { name: "Contrast" });
    fireEvent.click(within(contrast).getByRole("radio", { name: "More" }));
    expect(current().contrast).toBe("more");
    fireEvent.click(within(contrast).getByRole("radio", { name: "Standard" }));
    expect(current().contrast).toBeUndefined();
  });
});
