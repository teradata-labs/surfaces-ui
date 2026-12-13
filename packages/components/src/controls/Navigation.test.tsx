// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Accordion, AccordionItem } from "./Accordion.js";
import { Avatar, AvatarGroup, avatarTint, initials } from "./Avatar.js";
import { type BreadcrumbItem, Breadcrumbs, foldBreadcrumbs } from "./Breadcrumbs.js";

afterEach(cleanup);

const PATH: BreadcrumbItem[] = [
  { id: "source", label: "Warehouse", href: "/warehouse" },
  {
    id: "schema",
    label: "sales",
    value: "sales",
    options: [
      { value: "sales", label: "sales", detail: "12 tables" },
      { value: "finance", label: "finance", detail: "7 tables" },
    ],
  },
  { id: "table", label: "orders" },
];

describe("Breadcrumbs", () => {
  it("is a named list of the path whose last crumb is the current page and not a link", () => {
    render(<Breadcrumbs items={PATH} />);
    const nav = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(within(nav).getAllByRole("listitem")).toHaveLength(3);
    expect(within(nav).getByRole("link", { name: "Warehouse" }).getAttribute("href")).toBe("/warehouse");
    const here = within(nav).getByText("orders").closest("[aria-current]")!;
    expect(here.getAttribute("aria-current")).toBe("page");
    expect(here.tagName).toBe("SPAN");
  });

  it("tells of a crumb pressed, a link or a button", () => {
    const navigate = vi.fn();
    render(<Breadcrumbs items={PATH} onNavigate={navigate} />);
    fireEvent.click(screen.getByRole("link", { name: "Warehouse" }));
    fireEvent.click(screen.getByRole("button", { name: "sales" }));
    expect(navigate.mock.calls.map(([item]) => item.id)).toEqual(["source", "schema"]);
  });

  it("leaves a level plain text when it is disabled or has nowhere to go", () => {
    const navigate = vi.fn();
    const view = render(<Breadcrumbs items={[{ ...PATH[0]!, disabled: true }, PATH[1]!, PATH[2]!]} onNavigate={navigate} />);
    expect(screen.queryByRole("link", { name: "Warehouse" })).toBeNull();
    expect(screen.getByText("Warehouse").closest("a, button")).toBeNull();
    expect(screen.getByRole("button", { name: "sales" })).toBeTruthy();
    view.unmount();
    // No address and nobody listening: not a button that does nothing.
    render(<Breadcrumbs items={PATH} />);
    expect(screen.queryByRole("button", { name: "sales" })).toBeNull();
    expect(screen.getByRole("link", { name: "Warehouse" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Switch from sales" })).toBeTruthy();
  });

  it("opens a level's siblings from its menu, marks the one it is, and tells of a choice", () => {
    const pick = vi.fn();
    render(<Breadcrumbs items={PATH} onPick={pick} />);
    fireEvent.click(screen.getByRole("button", { name: "Switch from sales" }));
    expect(screen.getByRole("radio", { name: /sales/ }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: /finance/ }));
    expect(pick).toHaveBeenCalledWith(PATH[1], PATH[1]!.options![1]);
  });

  it("folds the middle of a long path into a menu, keeping the first and the last levels", () => {
    const long = ["Warehouse", "prod", "sales", "2026", "orders"].map((label) => ({ id: label, label }));
    expect(foldBreadcrumbs(long, 3)).toEqual({ head: [long[0]], hidden: [long[1], long[2]], tail: [long[3], long[4]] });
    expect(foldBreadcrumbs(long, 9).hidden).toEqual([]);
    const navigate = vi.fn();
    render(<Breadcrumbs items={long} maxItems={3} onNavigate={navigate} />);
    expect(screen.queryByRole("button", { name: "prod" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show 2 more levels" }));
    fireEvent.click(screen.getByRole("button", { name: "prod" }));
    expect(navigate.mock.calls[0]![0].id).toBe("prod");
  });
});

describe("Accordion", () => {
  const sections = (
    <>
      <AccordionItem id="columns" title="Columns" summary="12 columns">
        <p>Column list</p>
      </AccordionItem>
      <AccordionItem id="checks" title="Checks">
        <p>Check list</p>
      </AccordionItem>
      <AccordionItem id="history" title="History" disabled>
        <p>Run list</p>
      </AccordionItem>
    </>
  );

  it("draws each title as a heading with a button that says whether its section is open", () => {
    render(
      <Accordion defaultOpen={["checks"]} headingLevel={4}>
        {sections}
      </Accordion>,
    );
    expect(screen.getAllByRole("heading", { level: 4 })).toHaveLength(3);
    const columns = screen.getByRole("button", { name: /Columns/ });
    expect(columns.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("Column list")).toBeNull();
    expect(screen.getByRole("region", { name: "Checks" }).textContent).toBe("Check list");
    fireEvent.click(columns);
    expect(columns.getAttribute("aria-expanded")).toBe("true");
    expect(document.getElementById(columns.getAttribute("aria-controls")!)!.textContent).toBe("Column list");
    // Both stay open: several at once is the default.
    expect(screen.getByText("Check list")).toBeTruthy();
  });

  it("keeps one section open at a time when asked, and tells the host of every change", () => {
    const change = vi.fn();
    render(
      <Accordion multiple={false} defaultOpen={["checks"]} onOpenChange={change}>
        {sections}
      </Accordion>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Columns/ }));
    expect(change).toHaveBeenLastCalledWith(["columns"]);
    expect(screen.queryByText("Check list")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Columns/ }));
    expect(change).toHaveBeenLastCalledWith([]);
  });

  it("leaves the open sections to a host that holds them", () => {
    const change = vi.fn();
    render(
      <Accordion open={["columns"]} onOpenChange={change}>
        {sections}
      </Accordion>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Checks/ }));
    expect(change).toHaveBeenCalledWith(["columns", "checks"]);
    expect(screen.queryByText("Check list")).toBeNull();
  });

  it("moves between the titles with the arrow keys, Home and End, passing a disabled one", () => {
    render(<Accordion>{sections}</Accordion>);
    const columns = screen.getByRole("button", { name: /Columns/ });
    const checks = screen.getByRole("button", { name: /Checks/ });
    columns.focus();
    fireEvent.keyDown(columns, { key: "ArrowDown" });
    expect(document.activeElement).toBe(checks);
    fireEvent.keyDown(checks, { key: "ArrowDown" });
    expect(document.activeElement).toBe(columns);
    fireEvent.keyDown(columns, { key: "End" });
    expect(document.activeElement).toBe(checks);
    fireEvent.keyDown(checks, { key: "Home" });
    expect(document.activeElement).toBe(columns);
  });
});

describe("Avatar", () => {
  it("takes two letters from a name, whatever its script or punctuation", () => {
    expect(initials("Ana María López")).toBe("AL");
    expect(initials("  cher ")).toBe("C");
    expect(initials("(data) platform team")).toBe("DT");
    expect(initials("李 小龍")).toBe("李小");
    expect(initials("")).toBe("");
  });

  it("gives a person the same tint every time", () => {
    expect(avatarTint("Ana López")).toBe(avatarTint(" ana lópez "));
    for (const name of ["Ana", "Ben", "Chidi", "Dee"]) expect(avatarTint(name)).toBeGreaterThanOrEqual(1), expect(avatarTint(name)).toBeLessThanOrEqual(6);
  });

  it("is an image named by the person, drawn as initials without a picture", () => {
    render(<Avatar name="Ana López" />);
    const avatar = screen.getByRole("img", { name: "Ana López" });
    expect(avatar.textContent).toBe("AL");
    expect(avatar.getAttribute("data-tint")).toBe(String(avatarTint("Ana López")));
  });

  it("falls back to the initials when the picture does not load", () => {
    const { container } = render(<Avatar name="Ana López" src="/missing.png" />);
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByRole("img", { name: "Ana López" }).textContent).toBe("AL");
  });

  it("is not read when the name is written beside it", () => {
    const { container } = render(<Avatar name="Ana López" decorative />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(container.querySelector(".sf-avatar")!.getAttribute("aria-hidden")).toBe("true");
  });

  it("counts the people past the most it draws, and names them", () => {
    const people = ["Ana López", "Ben Okri", "Chidi Eze", "Dee Park", "Eli Roth", "Fay Wong"].map((name) => ({ name }));
    render(<AvatarGroup label="Owners" people={people} max={4} />);
    const group = screen.getByRole("list", { name: "Owners" });
    expect(within(group).getAllByRole("listitem")).toHaveLength(4);
    expect(within(group).getByRole("img", { name: "3 more: Dee Park, Eli Roth, Fay Wong" }).textContent).toBe("+3");
    cleanup();
    render(<AvatarGroup label="Owners" people={people.slice(0, 4)} max={4} />);
    expect(screen.getAllByRole("img")).toHaveLength(4);
  });
});
