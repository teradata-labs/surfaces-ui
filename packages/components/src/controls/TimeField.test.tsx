// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Calendar } from "./Calendar.js";
import { TimeField } from "./TimeField.js";

afterEach(cleanup);

function Held({ onChange, start = "", hourCycle }: { onChange(value: string): void; start?: string; hourCycle?: 12 | 24 }) {
  const [value, setValue] = useState(start);
  return (
    <TimeField
      label="Starts at"
      value={value}
      hourCycle={hourCycle}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
}

describe("TimeField", () => {
  it("reads a time typed on either clock and keeps it on a 24-hour one", () => {
    const onChange = vi.fn();
    render(<Held onChange={onChange} hourCycle={24} />);
    const box = screen.getByRole("textbox", { name: "Starts at" }) as HTMLInputElement;
    fireEvent.change(box, { target: { value: "2:30 pm" } });
    expect(onChange).toHaveBeenLastCalledWith("14:30");
    // What was typed stays as typed until the box is left, then is written like every other time.
    expect(box.value).toBe("2:30 pm");
    fireEvent.blur(box);
    expect(box.value).toBe("14:30");
    fireEvent.change(box, { target: { value: "14:" } });
    expect(onChange).toHaveBeenLastCalledWith("14:");
  });

  it("chooses the hour and the minute with a press each on a 24-hour clock", () => {
    const onChange = vi.fn();
    render(<Held onChange={onChange} hourCycle={24} />);
    fireEvent.click(screen.getByRole("button", { name: "Choose a time" }));
    const hours = screen.getByRole("group", { name: "Hour" });
    expect(within(hours).getAllByRole("button")).toHaveLength(24);
    fireEvent.click(within(hours).getByRole("button", { name: "17" }));
    expect(onChange).toHaveBeenLastCalledWith("17:00");
    fireEvent.click(within(screen.getByRole("group", { name: "Minute" })).getByRole("button", { name: "45" }));
    expect(onChange).toHaveBeenLastCalledWith("17:45");
    expect((screen.getByRole("textbox", { name: "Starts at" }) as HTMLInputElement).value).toBe("17:45");
    // The minute was the last thing to choose, so the panel has closed; the hour is still marked inside it.
    expect(within(hours).getByRole("button", { name: "17", hidden: true }).getAttribute("aria-pressed")).toBe("true");
  });

  it("shows a 12-hour clock with its half of the day, and changes to a 24-hour one from the switch", () => {
    const onChange = vi.fn();
    render(<Held onChange={onChange} start="14:30" />);
    const box = screen.getByRole("textbox", { name: "Starts at" }) as HTMLInputElement;
    expect(box.value).toBe("2:30 PM");
    fireEvent.click(screen.getByRole("button", { name: "Choose a time" }));
    const hours = screen.getByRole("group", { name: "Hour" });
    expect(within(hours).getAllByRole("button")).toHaveLength(12);
    expect(within(hours).getByRole("button", { name: "2" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: "AM" }));
    expect(onChange).toHaveBeenLastCalledWith("02:30");
    fireEvent.click(within(hours).getByRole("button", { name: "12" }));
    expect(onChange).toHaveBeenLastCalledWith("00:30");
    fireEvent.click(screen.getByRole("switch", { name: "24-hour clock" }));
    expect(box.value).toBe("00:30");
    expect(within(screen.getByRole("group", { name: "Hour" })).getAllByRole("button")).toHaveLength(24);
  });
});

describe("Calendar's month and year", () => {
  it("goes to a month and a year far away in one choice each, inside the limits", () => {
    const onChange = vi.fn();
    render(<Calendar label="Born" single value={{ from: "2026-12-14", to: "2026-12-14" }} onChange={onChange} min="1990-03-10" max="2027-06-30" />);
    const month = screen.getByRole("combobox", { name: "Month" }) as HTMLSelectElement;
    const year = screen.getByRole("combobox", { name: "Year" }) as HTMLSelectElement;
    expect([month.selectedOptions[0]!.textContent, year.value]).toEqual(["December", "2026"]);
    expect([year.options[0]!.value, year.options[year.options.length - 1]!.value]).toEqual(["1990", "2027"]);
    fireEvent.change(year, { target: { value: "1990" } });
    fireEvent.change(month, { target: { value: "1" } });
    // February has no day before the earliest day allowed, so the keyboard's day is brought inside the limit.
    expect(screen.getByRole("table", { name: "Born, March 1990" })).toBeTruthy();
    expect((month.options[1] as HTMLOptionElement).disabled).toBe(true);
  });
});
