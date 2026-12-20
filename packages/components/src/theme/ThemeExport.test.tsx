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
