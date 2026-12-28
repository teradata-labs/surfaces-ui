// @vitest-environment jsdom
import { ThemeProvider, useTheme } from "@surfaces-ui/components";
import { type Theme, defaultTheme } from "@surfaces-ui/tokens";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SurfaceTheme } from "./Surface.js";

afterEach(cleanup);

const acme: Theme = { ...defaultTheme, name: "Acme", font: "serif" };
const Shown = () => <p data-testid="shown">{`${useTheme().theme.name} ${useTheme().theme.font}`}</p>;

describe("SurfaceTheme", () => {
  it("takes a host's own theme by name, and one that the host only learns of later", () => {
    const draw = (themes: readonly Theme[]) => (
      <ThemeProvider storage={null} scope="scoped" themes={themes}>
        <SurfaceTheme request={{ preset: "Acme" }}>
          <Shown />
        </SurfaceTheme>
      </ThemeProvider>
    );
    const view = render(draw([]));
    expect(screen.getByRole("note").textContent).toContain("There is no theme called Acme");
    expect(screen.getByTestId("shown").textContent).toBe(`${defaultTheme.name} ${defaultTheme.font}`);
    // A document page reads its themes after it is first drawn: what names one must then be drawn in it.
    view.rerender(draw([acme]));
    expect(screen.queryByRole("note")).toBeNull();
    expect(screen.getByTestId("shown").textContent).toBe("Acme serif");
  });

  it("says above the surface that an accent was too faint and which colour is used, and still draws in it", () => {
    const Accent = () => <p data-testid="accent">{useTheme().theme.light.accent}</p>;
    render(
      <ThemeProvider storage={null} scope="scoped">
        <SurfaceTheme request={{ accent: "#FFFFFF" }}>
          <Accent />
        </SurfaceTheme>
      </ThemeProvider>,
    );
    expect(screen.getByRole("note").textContent).toBe("That accent is too faint against the light background, so #8F8F8F is used in its place there.");
    expect(screen.getByTestId("accent").textContent).toBe("#8F8F8F");
  });
});
