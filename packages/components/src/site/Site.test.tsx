// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Callout, DeviceFrame, Faq, FeatureGrid, Figures, comparableFigures, Footer, Hero, Media, PROMPT_REVEAL_TIMING, PostList, Plans, PromptReveal, Quote, Section, Showcase, Steps, postDate } from "./Site.js";

afterEach(cleanup);

function motion(reduce: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: reduce && query.includes("reduced-motion"),
    media: query,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
}

describe("Hero and Section", () => {
  it("give the page its headings in order, and name a section by its heading", () => {
    render(
      <>
        <Hero title="Surfaces UI" lead="Components for data work." actions={<button type="button">Start</button>} />
        <Section heading="Showcase" lead="Setups by role.">
          <p>Body</p>
        </Section>
      </>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Surfaces UI" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Showcase" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Showcase" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start" })).toBeTruthy();
  });
});

describe("Hero title", () => {
  it("carries its length, for the title's size to follow", () => {
    render(<Hero title="Know which engine parts will be late" />);
    expect(screen.getByRole("heading", { level: 1 }).style.getPropertyValue("--sf-chars")).toBe("36");
    cleanup();
    render(<Hero title={<span>Marked up</span>} />);
    expect(screen.getByRole("heading", { level: 1 }).style.getPropertyValue("--sf-chars")).toBe("");
  });

  it("puts the aside in the same grid as the words and the actions, so it can stand as tall as both", () => {
    const { container } = render(<Hero title="Plan" aside={<p>Facts</p>} actions={<button type="button">Start</button>} />);
    const split = container.querySelector(".sf-site-hero-split")!;
    expect([...split.children].map((el) => el.className)).toEqual(["sf-site-hero-text", "sf-site-actions", "sf-site-hero-aside"]);
  });
});

describe("FeatureGrid", () => {
  it("draws a link for an item with an address and a button that reports its id otherwise", () => {
    const onSelect = vi.fn();
    render(
      <FeatureGrid
        label="Roles"
        items={[
          { id: "analyst", title: "Analyst", line: "Ask and chart." },
          { id: "docs", title: "Docs", href: "https://example.com/docs" },
        ]}
        onSelect={onSelect}
      />,
    );
    expect(screen.getByRole("list", { name: "Roles" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Docs" }).getAttribute("href")).toBe("https://example.com/docs");
    fireEvent.click(screen.getByRole("button", { name: /Analyst/ }));
    expect(onSelect).toHaveBeenCalledWith("analyst");
  });
});

describe("DeviceFrame", () => {
  it("draws the content once per device, each screen named and focusable", () => {
    render(<DeviceFrame title="Playground" label="a dashboard">{(device) => <p>on {device}</p>}</DeviceFrame>);
    expect(screen.getByRole("region", { name: "Desktop: a dashboard" }).getAttribute("tabindex")).toBe("0");
    expect(screen.getByRole("region", { name: "Phone: a dashboard" })).toBeTruthy();
    expect(screen.getByText("on desktop")).toBeTruthy();
    expect(screen.getByText("on phone")).toBeTruthy();
  });

  it("draws one device when asked", () => {
    const { container } = render(<DeviceFrame devices={["phone"]}>x</DeviceFrame>);
    expect(container.querySelectorAll("figure")).toHaveLength(1);
    expect(container.querySelector(".sf-site-devices-row")!.getAttribute("data-count")).toBe("1");
  });
});

describe("PromptReveal", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("types the prompt, shows the answer and stops there, and plays again on Replay", () => {
    motion(false);
    render(
      <PromptReveal prompt="Hi">
        <p>Answer</p>
      </PromptReveal>,
    );
    const answer = () => screen.getByText("Answer").parentElement!;
    expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
    act(() => vi.advanceTimersByTime(PROMPT_REVEAL_TIMING.start + PROMPT_REVEAL_TIMING.type * 2));
    expect(answer().hasAttribute("data-shown")).toBe(true);
    expect(screen.getByRole("status").textContent).toMatch(/Answered/);
    // It does not start again by itself.
    act(() => vi.advanceTimersByTime(PROMPT_REVEAL_TIMING.hold * 3));
    expect(answer().hasAttribute("data-shown")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Replay" }));
    expect(answer().hasAttribute("data-shown")).toBe(false);
    expect(screen.getByRole("status").textContent).toMatch(/Typing/);
    act(() => vi.advanceTimersByTime(PROMPT_REVEAL_TIMING.start + PROMPT_REVEAL_TIMING.type * 2));
    expect(answer().hasAttribute("data-shown")).toBe(true);
  });

  it("with loop, types the prompt, then shows the answer, and starts again", () => {
    motion(false);
    render(
      <PromptReveal prompt="Hi" loop>
        <p>Answer</p>
      </PromptReveal>,
    );
    // The answer keeps its place while the prompt types, hidden and out of reach, so the page does not jump.
    const answer = () => screen.getByText("Answer").parentElement!;
    expect(answer().hasAttribute("data-shown")).toBe(false);
    expect(answer().getAttribute("aria-hidden")).toBe("true");
    expect(answer().inert).toBe(true);
    // The whole prompt is there at once for assistive technology.
    expect(screen.getAllByText("Hi")[0]!.className).toBe("sf-visually-hidden");
    act(() => vi.advanceTimersByTime(PROMPT_REVEAL_TIMING.start + PROMPT_REVEAL_TIMING.type * 2));
    expect(answer().hasAttribute("data-shown")).toBe(true);
    expect(answer().inert).toBe(false);
    act(() => vi.advanceTimersByTime(PROMPT_REVEAL_TIMING.hold + 1));
    expect(answer().hasAttribute("data-shown")).toBe(false);
  });

  it("with loop, stops on the finished answer when paused or reached into, and plays again", () => {
    motion(false);
    render(
      <PromptReveal prompt="Hello there" loop>
        <button type="button">Inside</button>
      </PromptReveal>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(screen.getByRole("button", { name: "Inside" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toMatch(/Paused/);
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(screen.queryByRole("button", { name: "Inside" })).toBeNull();
    expect(screen.getByRole("button", { name: "Inside", hidden: true })).toBeTruthy();
    act(() => vi.advanceTimersByTime(PROMPT_REVEAL_TIMING.start + PROMPT_REVEAL_TIMING.type * 20));
    fireEvent.pointerDown(screen.getByRole("button", { name: "Inside" }));
    expect(screen.getByRole("button", { name: "Play" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("shows the answer at once, with no controls, under reduced motion", () => {
    motion(true);
    render(
      <PromptReveal prompt="Hi">
        <p>Answer</p>
      </PromptReveal>,
    );
    expect(screen.getByText("Answer")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("Showcase", () => {
  it("shows the chosen example and reports the choice", () => {
    const onChange = vi.fn();
    render(
      <Showcase
        label="Who it is for"
        items={[
          { id: "a", name: "Analyst", content: <p>Charts</p> },
          { id: "b", name: "Steward", line: "Keeps data right.", content: <p>Checks</p> },
        ]}
        onChange={onChange}
      />,
    );
    expect(screen.getByText("Charts")).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Steward" }));
    expect(onChange).toHaveBeenCalledWith("b");
    expect(screen.getByText("Checks")).toBeTruthy();
    expect(screen.getByText("Keeps data right.")).toBeTruthy();
  });
});

describe("Footer, Media, Quote, Callout and posts", () => {
  it("lists links in a named navigation", () => {
    const onSelect = vi.fn();
    render(<Footer groups={[{ label: "Docs", items: [{ id: "start", label: "Getting started" }, { id: "gh", label: "GitHub", href: "https://github.com" }] }]} note="Apache-2.0" onSelect={onSelect} />);
    expect(screen.getByRole("navigation", { name: "Site" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Getting started" }));
    expect(onSelect).toHaveBeenCalledWith("start");
    expect(screen.getByRole("link", { name: "GitHub" })).toBeTruthy();
  });

  it("holds an image's ratio, and shows its description where there is no address", () => {
    const { container, rerender } = render(<Media src="/a.png" alt="A chart" ratio="4:3" />);
    expect(screen.getByRole("img", { name: "A chart" }).getAttribute("loading")).toBe("lazy");
    expect((container.firstChild as HTMLElement).style.getPropertyValue("--sf-site-ratio")).toBe("4 / 3");
    rerender(<Media alt="A chart" />);
    expect(screen.getByRole("img", { name: "A chart" }).tagName).toBe("DIV");
  });

  it("names a callout by its kind, never by colour alone", () => {
    render(
      <>
        <Callout tone="warning">Back up first.</Callout>
        <Quote cite="A reader">It just works.</Quote>
      </>,
    );
    expect(screen.getByRole("complementary", { name: "Warning" }).textContent).toContain("Back up first.");
    expect(screen.getByText("A reader")).toBeTruthy();
  });

  it("lists posts with their dates in words, and says when there are none", () => {
    const onOpen = vi.fn();
    const { rerender } = render(<PostList label="Essays" posts={[{ id: "one", title: "First", date: "2026-11-01", tags: ["design"] }]} onOpen={onOpen} />);
    expect(screen.getByText(postDate("2026-11-01")).getAttribute("datetime")).toBe("2026-11-01");
    fireEvent.click(screen.getByRole("button", { name: "First" }));
    expect(onOpen).toHaveBeenCalledWith("one");
    rerender(<PostList posts={[]} />);
    expect(screen.getByText("Nothing here yet.")).toBeTruthy();
    expect(postDate("not a date")).toBe("not a date");
  });

  it("makes a toned section or hero a band, and leaves the default as it was", () => {
    const { container, rerender } = render(<Section heading="Plans">x</Section>);
    const section = () => container.querySelector("section")!;
    expect(section().hasAttribute("data-band")).toBe(false);
    expect(section().classList.contains("sf-site-band")).toBe(false);
    rerender(<Section heading="Plans" tone="inverse" align="center">x</Section>);
    expect(section().getAttribute("data-band")).toBe("inverse");
    expect(section().classList.contains("sf-site-band")).toBe(true);
    expect(section().getAttribute("data-align")).toBe("center");
    rerender(<Hero title="Hi" tone="accent" />);
    expect(section().getAttribute("data-band")).toBe("accent");
    rerender(<Hero title="Hi" tone="default" />);
    expect(section().hasAttribute("data-band")).toBe(false);
  });

  it("draws figures as a list, each a number and its words, and marks the recommended card in words", () => {
    render(
      <>
        <Figures label="So far" items={[{ value: "200", label: "members" }, { value: "2,367", label: "purchases", detail: "since 2024" }]} />
        <FeatureGrid items={[{ id: "a", title: "Silver" }, { id: "b", title: "Gold", badge: "Most popular" }]} onSelect={() => {}} />
      </>,
    );
    const list = screen.getByRole("list", { name: "So far" });
    expect(list.querySelectorAll("li")).toHaveLength(2);
    expect(list.querySelector("li")!.textContent).toBe("200members");
    expect(screen.getByRole("button", { name: /Gold/ }).textContent).toContain("Most popular");
    expect(screen.getByRole("button", { name: /Gold/ }).hasAttribute("data-highlight")).toBe(true);
    expect(screen.getByRole("button", { name: "Silver" }).hasAttribute("data-highlight")).toBe(false);
  });
});

describe("Hero aside, Plans and Steps", () => {
  it("puts a hero's aside after its words, drawn from the start", () => {
    const { container } = render(<Hero title="Plan the work" align="center" aside={<p>Key figures</p>} actions={<button type="button">Go</button>} />);
    const hero = container.querySelector(".sf-site-hero")!;
    expect(hero.getAttribute("data-align")).toBe("start");
    const split = hero.querySelector(".sf-site-hero-split")!;
    // The buttons stand under the words and before the aside, so the aside can be set beside the title and the lead alone.
    expect([...split.children].map((c) => c.className)).toEqual(["sf-site-hero-text", "sf-site-actions", "sf-site-hero-aside"]);
    expect(split.querySelector(".sf-site-hero-text .sf-site-actions")).toBeNull();
    expect(split.querySelector(".sf-site-hero-aside")!.textContent).toBe("Key figures");
  });

  it("names each plan by its heading level, reads a figure as its label and value, and says which is highlighted in words", () => {
    render(
      <Plans
        level={2}
        label="Plans"
        items={[
          { id: "a", name: "Solo", figures: [{ label: "Monthly price", value: "$0" }], cta: "Start" },
          { id: "b", name: "Team", badge: "Recommended", highlight: true, rows: [{ label: "Projects", value: "Unlimited" }], cta: "Choose Team" },
        ]}
        onSelect={() => {}}
      />,
    );
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Solo", "Team"]);
    expect(screen.getByRole("button", { name: "Start Solo" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Choose Team" })).toBeTruthy();
    expect(screen.getByRole("article", { name: "Team" }).getAttribute("data-highlight")).toBe("");
    expect(screen.getByRole("article", { name: "Team" }).textContent).toContain("Recommended");
  });

  it("does not highlight a plan that has no ribbon to say so", () => {
    render(<Plans items={[{ id: "a", name: "Solo", highlight: true }]} />);
    expect(screen.getByRole("article", { name: "Solo" }).hasAttribute("data-highlight")).toBe(false);
  });

  it("numbers steps in an ordered list and hides the circled numbers from assistive technology", () => {
    const { container } = render(<Steps label="How it works" items={[{ title: "Add", text: "Paste a list." }, { title: "Order" }]} />);
    expect(screen.getByRole("list", { name: "How it works" }).tagName).toBe("OL");
    expect(container.querySelectorAll('.sf-site-step-marker[aria-hidden="true"]')).toHaveLength(2);
    expect(container.querySelectorAll(".sf-site-step-text")).toHaveLength(1);
  });
});

describe("balanced card lists", () => {
  it("say how many cards they hold, so the stylesheet can balance the rows for the count", () => {
    const items = ["a", "b", "c", "d", "e"].map((id) => ({ id, title: id }));
    const { container, rerender } = render(<FeatureGrid items={items} onSelect={() => {}} />);
    expect(container.querySelector(".sf-site-features")?.getAttribute("data-count")).toBe("5");
    rerender(<PostList posts={items.slice(0, 3).map(({ id, title }) => ({ id, title, date: "2026-11-01" }))} />);
    expect(container.querySelector(".sf-site-posts")?.getAttribute("data-count")).toBe("3");
  });

  it("draws three or more numbers in one unit as ranked bars on one scale, the largest marked, and mixed units as tiles", () => {
    const { container, rerender } = render(<Figures label="Days late" items={[{ value: "48.6 days", label: "Quality" }, { value: "31 days", label: "Customs" }, { value: "12 days", label: "Logistics" }]} />);
    expect(container.querySelector("[data-display='bars']")).not.toBeNull();
    const fills = [...container.querySelectorAll<HTMLElement>(".sf-site-figure-track > span")].map((el) => el.style.inlineSize);
    expect(fills[0]).toBe("100%");
    expect(Number.parseFloat(fills[1]!)).toBeCloseTo((31 / 48.6) * 100, 3);
    expect(container.querySelectorAll("[data-top]")).toHaveLength(1);
    rerender(<Figures label="Days late" items={[{ value: "48.6 days", label: "Quality" }, { value: "31", label: "Lines" }, { value: "12%", label: "Share" }]} />);
    expect(container.querySelector("[data-display='bars']")).toBeNull();
    rerender(<Figures label="Days late" display="tiles" items={[{ value: "5 days", label: "a" }, { value: "6 days", label: "b" }, { value: "7 days", label: "c" }]} />);
    expect(container.querySelector("[data-display='bars']")).toBeNull();
  });

  it("tells comparable numbers by their unit", () => {
    const f = (...values: string[]) => comparableFigures(values.map((value) => ({ value, label: "x" })));
    expect(f("$1.2M", "$300K", "$50K")?.amounts).toEqual([1.2e6, 3e5, 5e4]);
    expect(f("12%", "30%", "8%")?.percent).toBe(true);
    expect(f("1", "2")).toBeNull();
    expect(f("15", "888", "453")).toBeNull();
    expect(f("5 days", "-3 days", "2 days")).toBeNull();
    expect(f("5 days", "3 weeks", "2 days")).toBeNull();
    expect(f("5 min", "3 min", "2 min")?.amounts).toEqual([5, 3, 2]);
    expect(f("n/a", "3", "2")).toBeNull();
    expect(f("0", "0", "0")).toBeNull();
  });

  it("marks only a highlighted tile figure for the accent", () => {
    const { container } = render(<Figures items={[{ value: "9", label: "a", highlight: true }, { value: "5 days", label: "b" }]} />);
    expect(container.querySelectorAll("[data-highlight]")).toHaveLength(1);
  });

  it("draws questions as an accordion with the first open", () => {
    render(<Faq label="Questions" items={[{ question: "Why?", answer: "Because." }, { question: "How?", answer: "Like this." }]} />);
    expect(screen.getByRole("button", { name: "Why?" }).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("button", { name: "How?" }).getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByText("Because.")).toBeTruthy();
  });
});

describe("Figures sizes a value to its tile", () => {
  it("gives each tile the length of its longest unbroken word, so a value is set smaller instead of broken", () => {
    const { container } = render(<Figures items={[{ value: "$115.3M", label: "value" }, { value: "Next business day", label: "ships" }]} />);
    const tiles = [...container.querySelectorAll<HTMLElement>(".sf-site-figure")];
    expect(tiles.map((t) => t.style.getPropertyValue("--sf-chars"))).toEqual(["7", "8"]);
  });
});
