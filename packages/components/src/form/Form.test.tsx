// @vitest-environment jsdom
import { memoryForms } from "@surfaces-ui/data";
import { FieldType } from "@surfaces-ui/proto";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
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
      fireEvent.change(screen.getByLabelText("Visited at"), { target: { value: typed } });
      expect(onValuesChange).toHaveBeenLastCalledWith({ visited_at: stored });
      rerender(<Form formId="visit" fields={fields} values={{ visited_at: stored }} onValuesChange={onValuesChange} />);
      expect((screen.getByLabelText("Visited at") as HTMLInputElement).value).toBe(typed);
    });
  }

  it("shows nothing for a value that is not a moment, and a moment written with no zone as it was written", () => {
    process.env.TZ = "America/Los_Angeles";
    const fields: FormFieldSpec[] = [{ name: "visited_at", label: "Visited at", type: "datetime" }];
    const { rerender } = render(<Form formId="visit" fields={fields} values={{ visited_at: "soon" }} />);
    expect((screen.getByLabelText("Visited at") as HTMLInputElement).value).toBe("");
    rerender(<Form formId="visit" fields={fields} values={{ visited_at: "2026-12-12T09:05" }} />);
    expect((screen.getByLabelText("Visited at") as HTMLInputElement).value).toBe("2026-12-12T09:05");
  });
});
