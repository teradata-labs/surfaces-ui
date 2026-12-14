// @vitest-environment jsdom
import { ThemeProvider } from "@surfaces-ui/components";
import { A2UI_VERSION, type PageDocument, type SurfaceAction, pageSurface } from "@surfaces-ui/document";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { analyticsCatalog } from "../analytics.js";
import { SurfaceView, analyticsRenderers } from "./index.js";

afterEach(cleanup);

const page: PageDocument = {
  id: "ask",
  title: "Ask",
  catalogId: analyticsCatalog.id,
  a2ui: A2UI_VERSION,
  components: [
    { id: "root", component: "Column", children: ["pointer", "db"] },
    { id: "pointer", component: "AskPointer", question: "Which database?", target: "db" },
    { id: "db", component: "AskCard", kind: "choice", question: "Which database?", asker: { name: "Data agent" }, options: [{ id: "sales", label: "sales" }, { id: "sandbox", label: "sandbox" }], action: { event: { name: "answer" } } },
  ],
};

describe("AskCard in a surface", () => {
  it("sends one answer event with what the person did, and the pointer jumps to the card", () => {
    const onAction = vi.fn<(action: SurfaceAction) => void>();
    render(
      <ThemeProvider storage={null}>
        <SurfaceView surface={pageSurface(page)} catalog={analyticsCatalog} renderers={analyticsRenderers} onAction={onAction} />
      </ThemeProvider>,
    );
    const card = document.getElementById("sf-ask-db") as HTMLElement;
    card.scrollIntoView = vi.fn();
    fireEvent.click(screen.getByRole("link", { name: /Go to the question/ }));
    expect(document.activeElement).toBe(card);
    fireEvent.click(screen.getByRole("radio", { name: "sandbox" }));
    fireEvent.click(screen.getByRole("button", { name: "Use sandbox" }));
    expect(onAction).toHaveBeenCalledTimes(1);
    const action = onAction.mock.calls[0]?.[0] as { name?: string; context?: unknown };
    expect(action.name).toBe("answer");
    expect(action.context).toMatchObject({ kind: "choice", action: "choose", choice: "sandbox", value: "sandbox" });
  });
});
