// @vitest-environment jsdom
import type { DeckDocument, DocumentData } from "@surfaces-ui/document";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { analyticsCatalog } from "../analytics.js";
import { type DeckAskRequest, DeckChat } from "./deckChat.js";

afterEach(cleanup);

const deck: DeckDocument = { id: "d", title: "Deck", catalogId: analyticsCatalog.id, slides: [{ id: "one", layout: "title", title: "First" }] };
const data: DocumentData = { tables: { payers: { rows: [{ payer: "Medicare", rate: 0.19 }] } } };

async function say(words: string) {
  fireEvent.change(screen.getByRole("textbox"), { target: { value: words } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
}

describe("DeckChat", () => {
  it("shows the model the deck's tables and makes the change to the rows it answers with", async () => {
    const ask = vi.fn(async (_request: DeckAskRequest) => JSON.stringify({ say: "Added Medicaid.", edits: [], data: [{ op: "table", name: "payers", table: { rows: [{ payer: "Medicare", rate: 0.19 }, { payer: "Medicaid", rate: 0.24 }] } }] }));
    const onChange = vi.fn();
    const onData = vi.fn();
    render(<DeckChat deck={deck} current="one" catalog={analyticsCatalog} ask={ask} onChange={onChange} data={data} onData={onData} />);
    await say("Add Medicaid at 24%");
    await waitFor(() => expect(onData).toHaveBeenCalled());
    const sent = ask.mock.calls[0]![0];
    expect(sent.system).toContain("# The deck's data");
    expect(sent.messages.at(-1)!.content).toContain('"name":"payers","rows":[{"payer":"Medicare","rate":0.19}]');
    expect((onData.mock.lastCall![0] as DocumentData).tables.payers!.rows).toHaveLength(2);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText("1 change made.")).toBeTruthy();
  });

  it("changes nothing when the rows it answers with are refused, and says why", async () => {
    const ask = vi.fn(async (_request: DeckAskRequest) => JSON.stringify({ say: "Done.", edits: [], data: [{ op: "remove", name: "nope" }] }));
    const onData = vi.fn();
    render(<DeckChat deck={deck} current="one" catalog={analyticsCatalog} ask={ask} onChange={vi.fn()} data={data} onData={onData} />);
    await say("Remove the other table");
    await waitFor(() => expect(screen.getByText("I could not make that change.")).toBeTruthy());
    expect(ask).toHaveBeenCalledTimes(2);
    expect(onData).not.toHaveBeenCalled();
  });

  it("is not told of data, and takes no change to it, where the host keeps none", async () => {
    const ask = vi.fn(async (_request: DeckAskRequest) => JSON.stringify({ say: "Done.", edits: [], data: [{ op: "table", name: "t", table: { rows: [] } }] }));
    render(<DeckChat deck={deck} current="one" catalog={analyticsCatalog} ask={ask} onChange={vi.fn()} />);
    await say("Add a table");
    await waitFor(() => expect(screen.getByText("I could not make that change.")).toBeTruthy());
    expect(ask.mock.calls[0]![0].system).not.toContain("# The deck's data");
  });

  it("says what answered where the host tells it, and nothing where it does not", async () => {
    const ask = vi.fn(async (_request: DeckAskRequest) => ({ text: JSON.stringify({ say: "Nothing to do.", edits: [] }), model: "Claude, default model" }));
    render(<DeckChat deck={deck} current="one" catalog={analyticsCatalog} ask={ask} onChange={vi.fn()} />);
    await say("Which model are you?");
    await waitFor(() => expect(screen.getByText("Answered by Claude, default model.")).toBeTruthy());
    cleanup();
    const plain = vi.fn(async (_request: DeckAskRequest) => JSON.stringify({ say: "Nothing to do.", edits: [] }));
    render(<DeckChat deck={deck} current="one" catalog={analyticsCatalog} ask={plain} onChange={vi.fn()} />);
    await say("Which model are you?");
    await waitFor(() => expect(screen.getByText("Nothing to do.")).toBeTruthy());
    expect(screen.queryByText(/Answered by/)).toBeNull();
  });
});
