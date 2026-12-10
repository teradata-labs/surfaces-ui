// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, act } from "@testing-library/react";
import { StrictMode, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "./Button.js";
import { ChipGroup, ChoiceCards } from "./Choices.js";
import { Dialog } from "./Dialog.js";
import { Checkbox, Select, Switch, TextField } from "./Fields.js";
import { MenuButton, MenuGroup, MenuOption } from "./Menu.js";
import { Notice } from "./Notice.js";
import { PermissionPrompt } from "./PermissionPrompt.js";
import { ToastProvider, useToast } from "./Toast.js";
import { Tooltip } from "./Tooltip.js";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Button", () => {
  it("is a button that does not send a form unless asked to", () => {
    const press = vi.fn();
    render(<Button onClick={press}>Save changes</Button>);
    const button = screen.getByRole("button", { name: "Save changes" });
    expect(button.getAttribute("type")).toBe("button");
    fireEvent.click(button);
    expect(press).toHaveBeenCalledTimes(1);
  });

  it("names a button drawn as an icon alone, and tips it", () => {
    render(<Button iconOnly label="Remove Ana" icon={<svg />} />);
    const button = screen.getByRole("button", { name: "Remove Ana" });
    expect(button.getAttribute("title")).toBe("Remove Ana");
    expect(button.textContent).toBe("");
  });

  it("takes no second press while busy, and keeps focus", () => {
    const press = vi.fn();
    render(
      <Button busy onClick={press}>
        Saving
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Saving" });
    button.focus();
    fireEvent.click(button);
    expect(press).not.toHaveBeenCalled();
    expect(button.getAttribute("aria-busy")).toBe("true");
    expect((button as HTMLButtonElement).disabled).toBe(false);
    expect(document.activeElement).toBe(button);
  });

  it("is a link when it goes somewhere", () => {
    render(
      <Button href="/docs" variant="primary">
        Read the guide
      </Button>,
    );
    const link = screen.getByRole("link", { name: "Read the guide" });
    expect(link.getAttribute("href")).toBe("/docs");
    expect(link.getAttribute("data-variant")).toBe("primary");
  });
});

describe("Dialog", () => {
  function Host({ strict = false }: { strict?: boolean }) {
    const [open, setOpen] = useState(false);
    const body = (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Add a phone
        </button>
        <Dialog open={open} title="Add a phone" description="Scan the code with the phone." onClose={() => setOpen(false)} actions={<Button onClick={() => setOpen(false)}>Done</Button>}>
          <TextField label="Name" value="" onChange={() => {}} />
        </Dialog>
      </>
    );
    return strict ? <StrictMode>{body}</StrictMode> : body;
  }

  it("opens named and described, with focus on its first control, and gives focus back", () => {
    render(<Host />);
    const opener = screen.getByRole("button", { name: "Add a phone" });
    opener.focus();
    fireEvent.click(opener);
    const dialog = screen.getByRole("dialog", { name: "Add a phone" });
    expect(dialog.getAttribute("aria-describedby")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText("Name"));
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("asks to close on Escape, and stays open under StrictMode", () => {
    render(<Host strict />);
    fireEvent.click(screen.getByRole("button", { name: "Add a phone" }));
    const dialog = screen.getByRole("dialog");
    // The news of StrictMode's own close arrives while the dialog is showing again: not a request to close.
    fireEvent(dialog, new Event("close"));
    expect(screen.queryByRole("dialog")).not.toBeNull();
    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("fields", () => {
  it("ties a text field's help and error to the box", () => {
    const change = vi.fn();
    render(<TextField label="Email" value="ana" onChange={change} help="We only use it to sign you in." error="That is not an email address." required />);
    const box = screen.getByLabelText(/Email/);
    expect(box.getAttribute("aria-invalid")).toBe("true");
    const described = (box.getAttribute("aria-describedby") ?? "").split(" ").map((id) => document.getElementById(id)?.textContent);
    expect(described).toEqual(["That is not an email address.", "We only use it to sign you in."]);
    expect(screen.getByRole("alert").textContent).toBe("That is not an email address.");
    fireEvent.change(box, { target: { value: "ana@example.com" } });
    expect(change).toHaveBeenCalledWith("ana@example.com");
  });

  it("draws several lines as a textarea", () => {
    render(<TextField label="Note" value="" onChange={() => {}} rows={4} />);
    expect(screen.getByLabelText("Note").tagName).toBe("TEXTAREA");
  });

  it("chooses from a select, with words for nothing chosen", () => {
    const change = vi.fn();
    render(<Select label="Folder" value="" onChange={change} placeholder="Choose a folder" options={[{ value: "a", label: "Bills" }, { value: "b", label: "Photos" }]} />);
    const select = screen.getByLabelText("Folder") as HTMLSelectElement;
    expect(select.options[0]?.disabled).toBe(true);
    fireEvent.change(select, { target: { value: "b" } });
    expect(change).toHaveBeenCalledWith("b");
  });

  it("reads a check box with its explanation, and can be part chosen", () => {
    const change = vi.fn();
    render(<Checkbox label="Include photos" description="They take longer to copy." checked={false} indeterminate onChange={change} />);
    const box = screen.getByRole("checkbox", { name: "Include photos" }) as HTMLInputElement;
    expect(document.getElementById(box.getAttribute("aria-describedby") ?? "")?.textContent).toBe("They take longer to copy.");
    expect(box.indeterminate).toBe(true);
    fireEvent.click(box);
    expect(change).toHaveBeenCalledWith(true);
  });

  it("is a switch a press on its words turns on", () => {
    const change = vi.fn();
    render(<Switch label="Keep the computer awake" description="While it is plugged in." checked={false} onChange={change} />);
    const control = screen.getByRole("switch", { name: "Keep the computer awake" });
    expect((control as HTMLInputElement).checked).toBe(false);
    fireEvent.click(screen.getByText("Keep the computer awake"));
    expect(change).toHaveBeenCalledWith(true);
  });
});

describe("MenuButton", () => {
  function Menu({ select = () => {} }: { select?: (what: string) => void }) {
    const [shown, setShown] = useState(["name"]);
    return (
      <MenuButton label="Sort">
        <MenuGroup label="Sort by">
          <MenuOption role="radio" checked onSelect={() => select("newest")}>
            Newest first
          </MenuOption>
          <MenuOption role="radio" onSelect={() => select("name")}>
            Name
          </MenuOption>
        </MenuGroup>
        <MenuGroup label="Show">
          <MenuOption role="checkbox" keepOpen checked={shown.includes("name")} onSelect={() => setShown(shown.includes("name") ? [] : ["name"])}>
            Names
          </MenuOption>
          <MenuOption danger onSelect={() => select("remove")}>
            Remove all
          </MenuOption>
        </MenuGroup>
      </MenuButton>
    );
  }

  it("opens onto its first entry, moves with the arrows and closes on a choice with focus back on the button", () => {
    const select = vi.fn();
    render(<Menu select={select} />);
    const button = screen.getByRole("button", { name: "Sort" });
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    const newest = screen.getByRole("radio", { name: "Newest first" });
    expect(document.activeElement).toBe(newest);
    expect(newest.getAttribute("aria-checked")).toBe("true");
    fireEvent.keyDown(newest, { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: "Name" }));
    fireEvent.keyDown(document.activeElement!, { key: "End" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Remove all" }));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(newest);
    fireEvent.click(screen.getByRole("radio", { name: "Name" }));
    expect(select).toHaveBeenCalledWith("name");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(button);
  });

  it("stays open for a check list entry", () => {
    render(<Menu />);
    const button = screen.getByRole("button", { name: "Sort" });
    fireEvent.click(button);
    const names = screen.getByRole("checkbox", { name: "Names" });
    fireEvent.click(names);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(names.getAttribute("aria-checked")).toBe("false");
  });
});

describe("Notice", () => {
  it("announces a warning at once and a success politely, and can be dismissed", () => {
    const dismiss = vi.fn();
    render(
      <>
        <Notice tone="warning" title="Your computer is asleep" actions={<Button size="sm">Wake it</Button>} onDismiss={dismiss}>
          Your assistant answers again once it wakes.
        </Notice>
        <Notice tone="success">Saved.</Notice>
        <Notice announce="none">Nothing here yet.</Notice>
      </>,
    );
    expect(screen.getByRole("alert").textContent).toContain("Your computer is asleep");
    expect(screen.getByRole("status").textContent).toBe("Saved.");
    expect(screen.getByText("Nothing here yet.").closest(".sf-notice")?.getAttribute("role")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(dismiss).toHaveBeenCalled();
  });
});

describe("Tooltip", () => {
  it("describes its control on focus, keeps the control's own handlers, and goes on Escape", () => {
    const focus = vi.fn();
    render(
      <Tooltip text="Copies the link to share">
        <button type="button" onFocus={focus}>
          Copy
        </button>
      </Tooltip>,
    );
    const button = screen.getByRole("button", { name: "Copy" });
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.focus(button);
    expect(focus).toHaveBeenCalled();
    const tip = screen.getByRole("tooltip");
    expect(button.getAttribute("aria-describedby")).toBe(tip.id);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(button.getAttribute("aria-describedby")).toBeNull();
  });

  it("waits a moment for the pointer", () => {
    vi.useFakeTimers();
    render(
      <Tooltip text="More" delay={300}>
        <button type="button">Copy</button>
      </Tooltip>,
    );
    fireEvent.pointerEnter(screen.getByRole("button"));
    expect(screen.queryByRole("tooltip")).toBeNull();
    act(() => void vi.advanceTimersByTime(300));
    expect(screen.queryByRole("tooltip")).not.toBeNull();
    fireEvent.pointerLeave(screen.getByRole("button"));
    act(() => void vi.advanceTimersByTime(100));
    expect(screen.queryByRole("tooltip")).toBeNull();
  });
});

describe("ChoiceCards and ChipGroup", () => {
  it("is a radio group of cards, each read with its explanation", () => {
    const change = vi.fn();
    render(
      <ChoiceCards
        label="Look"
        value="light"
        onChange={change}
        options={[
          { value: "light", label: "Light", description: "Bright, for daytime." },
          { value: "dark", label: "Dark", description: "Easier at night." },
          { value: "auto", label: "Match the computer", disabled: true },
        ]}
      />,
    );
    expect(screen.getByRole("group", { name: "Look" })).toBeTruthy();
    const dark = screen.getByRole("radio", { name: "Dark" }) as HTMLInputElement;
    expect((screen.getByRole("radio", { name: "Light" }) as HTMLInputElement).checked).toBe(true);
    expect(document.getElementById(dark.getAttribute("aria-describedby") ?? "")?.textContent).toBe("Easier at night.");
    expect(dark.name).toBe((screen.getByRole("radio", { name: "Light" }) as HTMLInputElement).name);
    fireEvent.click(dark);
    expect(change).toHaveBeenCalledWith("dark");
    expect((screen.getByRole("radio", { name: "Match the computer" }) as HTMLInputElement).disabled).toBe(true);
  });

  it("picks one chip, or any number", () => {
    const one = vi.fn();
    const many = vi.fn();
    const options = [
      { value: "week", label: "This week" },
      { value: "month", label: "This month" },
    ];
    render(
      <>
        <ChipGroup label="Time range" value="week" onChange={one} options={options} />
        <ChipGroup label="Categories" multiple value={["week"]} onChange={many} options={options} scroll />
      </>,
    );
    const range = screen.getByRole("group", { name: "Time range" });
    fireEvent.click(range.querySelectorAll("input")[1]!);
    expect(one).toHaveBeenCalledWith("month");
    const boxes = screen.getByRole("group", { name: "Categories" }).querySelectorAll<HTMLInputElement>("input[type=checkbox]");
    expect([...boxes].map((b) => b.checked)).toEqual([true, false]);
    fireEvent.click(boxes[1]!);
    expect(many).toHaveBeenCalledWith(["week", "month"]);
    fireEvent.click(boxes[0]!);
    expect(many).toHaveBeenCalledWith([]);
  });
});

describe("PermissionPrompt", () => {
  it("asks, says what will happen, and takes a no as readily as a yes", () => {
    const allow = vi.fn();
    const deny = vi.fn();
    render(<PermissionPrompt asker="Your assistant is asking" title="Add “Dentist” to your calendar?" details={["Tuesday at 3 pm", "Reminder an hour before"]} allowLabel="Add it" onAllow={allow} onDeny={deny} />);
    const region = screen.getByRole("region", { name: "Add “Dentist” to your calendar?" });
    expect(region.textContent).toContain("Tuesday at 3 pm");
    // It waits in the page: nothing takes focus.
    expect(document.activeElement).toBe(document.body);
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(deny).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Add it" }));
    expect(allow).toHaveBeenCalled();
  });

  it("waits for an answer on its way, and says what went wrong", () => {
    const allow = vi.fn();
    render(<PermissionPrompt title="Change 2 files?" answering="allow" error="Your computer did not answer. Try again." onAllow={allow} onDeny={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    expect(allow).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe("Your computer did not answer. Try again.");
  });
});

describe("toasts", () => {
  function Copy({ action }: { action?: () => void }) {
    const toast = useToast();
    return (
      <button type="button" onClick={() => toast("Copied", action ? { action: { label: "Undo", onSelect: action } } : undefined)}>
        Copy
      </button>
    );
  }

  it("announces a toast in a live region and takes it away after a while", () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <Copy />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    const live = screen.getByRole("status");
    expect(live.getAttribute("aria-live")).toBe("polite");
    expect(live.textContent).toContain("Copied");
    act(() => void vi.advanceTimersByTime(4000));
    expect(live.textContent).toBe("");
  });

  it("waits while pointed at, keeps one with an action longer, and runs the action", () => {
    vi.useFakeTimers();
    const undo = vi.fn();
    render(
      <ToastProvider>
        <Copy action={undo} />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    const region = screen.getByRole("region", { name: "Notifications" });
    act(() => void vi.advanceTimersByTime(9000));
    expect(region.textContent).toContain("Copied");
    fireEvent.pointerEnter(region);
    act(() => void vi.advanceTimersByTime(60_000));
    expect(region.textContent).toContain("Copied");
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(undo).toHaveBeenCalled();
    expect(region.textContent).not.toContain("Copied");
  });

  it("says so when there is no provider", () => {
    function Lost() {
      const toast = useToast();
      return (
        <button type="button" onClick={() => expect(() => toast("x")).toThrow(/ToastProvider/)}>
          Go
        </button>
      );
    }
    render(<Lost />);
    fireEvent.click(screen.getByRole("button", { name: "Go" }));
  });
});
