// @vitest-environment jsdom
import { memoryForms } from "@surfaces-ui/data";
import { FieldType } from "@surfaces-ui/proto";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { parseTime } from "../controls/time.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Form, type FormFieldSpec, FormsProvider } from "./Form.js";

afterEach(cleanup);

const fields: FormFieldSpec[] = [
  { name: "case_id", label: "Case", type: "text", required: true, pattern: "C-\\d+" },
  { name: "amount", label: "Amount", type: "number", min: 0 },
  { name: "decision", label: "Decision", type: "choice", required: true, options: ["fraud", "not fraud"] },
  { name: "confirmed", label: "Confirmed", type: "boolean" },
];

describe("Form", () => {
  it("announces each wrong field and sends nothing", async () => {
    const onSubmit = vi.fn();
    render(<Form formId="case" fields={fields} onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText(/Case/), { target: { value: "bad" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Submit" })));
    const alerts = screen.getAllByRole("alert").map((a) => a.textContent);
    expect(alerts).toEqual(["Not in the expected format.", "Decision is required."]);
    expect(screen.getByLabelText(/Case/).getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("status").textContent).toMatch(/Nothing was sent/);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits to the backend and reports back", async () => {
    const forms = memoryForms({
      forms: [
        {
          id: "case",
          fields: [
            { name: "case_id", label: "Case", type: FieldType.TEXT, required: true },
            { name: "amount", label: "Amount", type: FieldType.NUMBER },
            { name: "decision", label: "Decision", type: FieldType.CHOICE, options: ["fraud", "not fraud"], required: true },
            { name: "confirmed", label: "Confirmed", type: FieldType.BOOLEAN },
          ],
        },
      ],
    });
    const onSubmit = vi.fn();
    render(
      <FormsProvider forms={forms}>
        <Form formId="case" fields={fields} onSubmit={onSubmit} />
      </FormsProvider>,
    );
    fireEvent.change(screen.getByLabelText(/Case/), { target: { value: "C-7" } });
    fireEvent.change(screen.getByLabelText(/Amount/), { target: { value: "12.5" } });
    fireEvent.click(screen.getByLabelText("fraud"));
    fireEvent.click(screen.getByLabelText("Confirmed"));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Submit" })));
    expect(onSubmit).toHaveBeenCalledWith({ submissionId: "sub-1", values: { case_id: "C-7", amount: 12.5, decision: "fraud", confirmed: true } });
    expect(forms.submissions()).toHaveLength(1);
    expect(screen.getByRole("status").textContent).toBe("Saved.");
    expect((screen.getByLabelText(/Case/) as HTMLInputElement).value).toBe("");
  });

  it("shows the backend's own field errors", async () => {
    const forms = memoryForms({ forms: [{ id: "case", fields: [{ name: "case_id", label: "Case", type: FieldType.TEXT, maxLength: 2 }] }] });
    render(<Form formId="case" forms={forms} fields={[{ name: "case_id", label: "Case", type: "text" }]} />);
    fireEvent.change(screen.getByLabelText(/Case/), { target: { value: "C-123" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Submit" })));
    expect(screen.getByRole("alert").textContent).toBe("At most 2 characters.");
    expect(forms.submissions()).toHaveLength(0);
  });

  it("asks for a field only once the choice that calls for it is made, and does not require one it never showed", async () => {
    const onSubmit = vi.fn();
    const waiting: FormFieldSpec[] = [
      { name: "kind", label: "Source", type: "choice", options: ["Table", "Website"], required: true },
      { name: "table", label: "Table name", type: "text", required: true, visibleWhen: { field: "kind", equals: "Table" } },
      { name: "url", label: "URL to crawl", type: "text", required: true, visibleWhen: { field: "kind", equals: "Website" } },
    ];
    render(<Form formId="source" fields={waiting} onSubmit={onSubmit} resetOnSubmit={false} />);
    expect(screen.queryByLabelText(/Table name/)).toBeNull();
    expect(screen.queryByLabelText(/URL to crawl/)).toBeNull();
    fireEvent.click(screen.getByLabelText("Table"));
    expect(screen.queryByLabelText(/URL to crawl/)).toBeNull();
    // The field now shown is required; the one that is not is not.
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Submit" })));
    expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual(["Table name is required."]);
    fireEvent.change(screen.getByLabelText(/Table name/), { target: { value: "docs.articles" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Submit" })));
    expect(onSubmit).toHaveBeenCalledWith({ values: { kind: "Table", table: "docs.articles", url: null } });
    // Changing the choice swaps the field, and what was typed for the other is not sent.
    fireEvent.click(screen.getByLabelText("Website"));
    expect(screen.queryByLabelText(/Table name/)).toBeNull();
    fireEvent.change(screen.getByLabelText(/URL to crawl/), { target: { value: "https://example.com" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Submit" })));
    expect(onSubmit).toHaveBeenLastCalledWith({ values: { kind: "Website", table: null, url: "https://example.com" } });
  });
});

// A date and time box works on the reader's own clock, and the value kept is the same moment in UTC. Shown as its
// UTC digits, the time jumped by the reader's offset the moment it was chosen (2:30 in the afternoon in Los Angeles
// read back as 10:30 at night), and moved again with every further change.
describe("a date field", () => {
  it("is typed or pressed on the library's calendar, never the browser's date box", () => {
    const onValuesChange = vi.fn();
    render(<Form formId="visit" fields={[{ name: "due", label: "Due", type: "date", required: true }]} values={{ due: "2026-12-12" }} onValuesChange={onValuesChange} />);
    const box = screen.getByRole("textbox", { name: /^Due/ }) as HTMLInputElement;
    expect([box.type, box.value, box.required]).toEqual(["text", "2026-12-12", true]);
    fireEvent.change(box, { target: { value: "2026-12-15" } });
    expect(onValuesChange).toHaveBeenLastCalledWith({ due: "2026-12-15" });
    fireEvent.click(screen.getByRole("button", { name: "Choose a day" }));
    fireEvent.click(screen.getByRole("button", { name: /December 20, 2026/ }));
    expect(onValuesChange).toHaveBeenLastCalledWith({ due: "2026-12-20" });
  });
});

describe("a date and time field away from UTC", () => {
  const zone = process.env.TZ;
  afterEach(() => {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  });

  for (const [tz, typed, stored] of [
    ["America/Los_Angeles", "2026-12-12T14:30", "2026-12-12T22:30:00.000Z"],
    ["Asia/Kolkata", "2026-12-12T02:15", "2026-12-11T20:45:00.000Z"],
    ["UTC", "2026-12-12T14:30", "2026-12-12T14:30:00.000Z"],
  ] as const) {
    it(`keeps the time a person chose on screen and stores the moment in UTC (${tz})`, () => {
      process.env.TZ = tz;
      const onValuesChange = vi.fn();
      const fields: FormFieldSpec[] = [{ name: "visited_at", label: "Visited at", type: "datetime" }];
      const { rerender } = render(<Form formId="visit" fields={fields} values={{}} onValuesChange={onValuesChange} />);
      const [day, time] = typed.split("T") as [string, string];
      const box = (name: string) => screen.getByLabelText(name) as HTMLInputElement;
      // The day is typed (or pressed on the calendar) and is a whole value at once, at midnight until a time is typed.
      fireEvent.change(box("Visited at"), { target: { value: day } });
      expect(parseTime(box("Visited at, time").value)).toBe("00:00");
      expect(onValuesChange).toHaveBeenLastCalledWith({ visited_at: new Date(`${day}T00:00`).toISOString() });
      // Half a time is no moment, and stays as typed.
      fireEvent.change(box("Visited at, time"), { target: { value: time.slice(0, 3) } });
      expect(onValuesChange).toHaveBeenLastCalledWith({ visited_at: "" });
      expect(box("Visited at, time").value).toBe(time.slice(0, 3));
      fireEvent.change(box("Visited at, time"), { target: { value: time } });
      expect(onValuesChange).toHaveBeenLastCalledWith({ visited_at: stored });
      rerender(<Form formId="visit" fields={fields} values={{ visited_at: stored }} onValuesChange={onValuesChange} />);
      expect([box("Visited at").value, parseTime(box("Visited at, time").value)]).toEqual([day, time]);
      // Neither is the browser's own date box, which follows no theme.
      expect([box("Visited at").type, box("Visited at, time").type]).toEqual(["text", "text"]);
      // What is kept is written beneath in UTC, whatever clock it was typed on.
      expect(screen.getByText(`${stored.slice(0, 10)} ${stored.slice(11, 16)} UTC`)).toBeTruthy();
    });
  }

  it("shows nothing for a value that is not a moment, and a moment written with no zone as it was written", () => {
    process.env.TZ = "America/Los_Angeles";
    const fields: FormFieldSpec[] = [{ name: "visited_at", label: "Visited at", type: "datetime" }];
    const { rerender } = render(<Form formId="visit" fields={fields} values={{ visited_at: "soon" }} />);
    const shown = () => ["Visited at", "Visited at, time"].map((name) => (screen.getByLabelText(name) as HTMLInputElement).value);
    expect(shown()).toEqual(["", ""]);
    rerender(<Form formId="visit" fields={fields} values={{ visited_at: "2026-12-12T09:05" }} />);
    expect([shown()[0], parseTime(shown()[1]!)]).toEqual(["2026-12-12", "09:05"]);
  });

  it("shows the same moment on another zone's clock without changing it, and reads a time typed there in that zone", () => {
    process.env.TZ = "America/Los_Angeles";
    const onValuesChange = vi.fn();
    const fields: FormFieldSpec[] = [{ name: "visited_at", label: "Visited at", type: "datetime" }];
    render(<Form formId="visit" fields={fields} values={{ visited_at: "2026-12-12T22:30:00.000Z" }} onValuesChange={onValuesChange} />);
    const box = (name: string) => screen.getByLabelText(name) as HTMLInputElement;
    expect([box("Visited at").value, parseTime(box("Visited at, time").value)]).toEqual(["2026-12-12", "14:30"]);
    // The zone the time is read in is said: the reader's own, with how far it is from UTC that day.
    const zone = screen.getByLabelText("Visited at, time zone") as HTMLSelectElement;
    expect(zone.selectedOptions[0]!.textContent).toBe("Your time: America/Los Angeles (UTC−08:00)");
    fireEvent.change(zone, { target: { value: "UTC" } });
    expect([box("Visited at").value, parseTime(box("Visited at, time").value)]).toEqual(["2026-12-12", "22:30"]);
    expect(onValuesChange).not.toHaveBeenCalled();
    fireEvent.change(zone, { target: { value: "Asia/Tokyo" } });
    expect([box("Visited at").value, parseTime(box("Visited at, time").value)]).toEqual(["2026-12-13", "07:30"]);
    expect(zone.selectedOptions[0]!.textContent).toBe("Asia/Tokyo (UTC+09:00)");
    expect(onValuesChange).not.toHaveBeenCalled();
    fireEvent.change(box("Visited at, time"), { target: { value: "09:15" } });
    expect(onValuesChange).toHaveBeenLastCalledWith({ visited_at: "2026-12-13T00:15:00.000Z" });
  });

  it("shows an option's label where it has one and submits its value, in radio buttons and in a list", async () => {
    const onSubmit = vi.fn();
    const fields: FormFieldSpec[] = [
      { name: "tier", label: "Tier", type: "choice", options: ["GOLD", "SILVER"], labels: { GOLD: "Gold", SILVER: "Silver" }, required: true },
      { name: "plan", label: "Plan", type: "choice", options: ["a", "b", "c", "d", "e"], labels: { a: "Plan A" } },
    ];
    render(<Form formId="tiers" fields={fields} onSubmit={onSubmit} resetOnSubmit={false} />);
    fireEvent.click(screen.getByLabelText("Silver"));
    const plan = screen.getByLabelText("Plan") as HTMLSelectElement;
    expect([...plan.options].map((o) => o.text)).toEqual(["Choose…", "Plan A", "b", "c", "d", "e"]);
    fireEvent.change(plan, { target: { value: "a" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Submit" })));
    expect(onSubmit).toHaveBeenCalledWith({ values: { tier: "SILVER", plan: "a" } });
  });
});
