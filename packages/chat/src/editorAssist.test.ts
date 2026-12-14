import { agentEvent, scriptedAgent } from "@surfaces-ui/agent";
import { describe, expect, it } from "vitest";
import { agentEditorAssist, fenced, suggestionText } from "./editorAssist.js";

const signal = new AbortController().signal;
const asked: string[] = [];
const replying = (reply: string, by = "Scripted agent, not a model") =>
  scriptedAgent((request) => {
    asked.push(request.input?.case === "text" ? request.input.value : "");
    return [agentEvent.text(reply), agentEvent.done("s1", by)];
  });

describe("agentEditorAssist", () => {
  it("suggests only what goes at the cursor, and says who suggested it", async () => {
    const assist = agentEditorAssist(replying("```sql\nSELECT region, SUM(amount)\n```"));
    const answer = await assist.complete!({ language: "sql", dialect: "teradata", tables: { orders: ["region", "amount"] }, before: "SELECT region, ", after: "\nFROM orders" }, signal);
    expect(answer).toEqual({ text: "SUM(amount)", by: "Scripted agent, not a model" });
    expect(asked.at(-1)).toContain("SELECT region, <CURSOR/>\nFROM orders");
    expect(asked.at(-1)).toContain("Language: sql (teradata dialect).");
    expect(asked.at(-1)).toContain("- orders(region, amount)");
  });

  it("fixes with the whole code and says what changed, keeping the last line break", async () => {
    const assist = agentEditorAssist(replying("```sql\nSELECT amount FROM orders\n```\nThe table is orders, not ordrs."));
    const answer = await assist.fix!({ language: "sql", code: "SELECT amount FROM ordrs\n", problem: { message: "Table ordrs does not exist.", line: 1, column: 20 } }, signal);
    expect(answer).toEqual({ code: "SELECT amount FROM orders\n", text: "The table is orders, not ordrs.", by: "Scripted agent, not a model" });
    expect(asked.at(-1)).toContain("Fix this problem at line 1, column 20: Table ordrs does not exist.");
    // An answer in words alone changes nothing, and is still the agent's answer.
    expect(await agentEditorAssist(replying("I would rename the table.")).fix!({ language: "sql", code: "x", problem: { message: "?" } }, signal)).toEqual({ text: "I would rename the table.", by: "Scripted agent, not a model" });
    await expect(agentEditorAssist(replying(" ")).fix!({ language: "sql", code: "x", problem: { message: "?" } }, signal)).rejects.toThrow("The agent's answer was empty, so nothing was changed.");
  });

  it("explains the selected part when there is one, and passes an agent's error on in its words", async () => {
    const assist = agentEditorAssist(replying("It totals amount by region."));
    expect(await assist.explain!({ language: "python", code: "a\nb", selected: "b" }, signal)).toEqual({ text: "It totals amount by region.", by: "Scripted agent, not a model" });
    expect(asked.at(-1)).toContain("The selected part:");
    const failing = agentEditorAssist(scriptedAgent(() => [agentEvent.error("UNAVAILABLE", "The model is busy.")]));
    await expect(failing.explain!({ language: "go", code: "x" }, signal)).rejects.toThrow("The model is busy.");
  });

  it("writes a query from words with the tables it may use, and says in words when it cannot", async () => {
    const assist = agentEditorAssist(replying("```sql\nSELECT channel, COUNT(*) FROM orders GROUP BY channel\n```\nOrders counted by channel."));
    const answer = await assist.write!({ language: "sql", dialect: "duckdb", tables: { orders: ["channel"] }, code: "", instruction: "orders by channel" }, signal);
    expect(answer).toEqual({ code: "SELECT channel, COUNT(*) FROM orders GROUP BY channel", text: "Orders counted by channel.", by: "Scripted agent, not a model" });
    expect(asked.at(-1)).toContain("Write this: orders by channel");
    expect(asked.at(-1)).toContain("- orders(channel)");
    await agentEditorAssist(replying("```\nx\n```")).write!({ language: "sql", code: "SELECT 1\n", instruction: "add a filter" }, signal);
    expect(asked.at(-1)).toContain("Change the code below as asked: add a filter");
    expect(asked.at(-1)).toContain("```\nSELECT 1\n\n```");
    expect(await agentEditorAssist(replying("There is no table of refunds here.")).write!({ language: "sql", code: "", instruction: "refunds" }, signal)).toEqual({ text: "There is no table of refunds here.", by: "Scripted agent, not a model" });
  });

  it("leaves out what it is told to", () => {
    expect(Object.keys(agentEditorAssist(replying(""), { complete: false }))).toEqual(["fix", "write", "explain"]);
  });

  it("reads a suggestion as text to insert", () => {
    expect(suggestionText("SELECT region, SUM(amount)", "SELECT region, ")).toBe("SUM(amount)");
    expect(suggestionText("a\nb\n\nlater", "")).toBe("a\nb");
    expect(suggestionText("  ", "x")).toBe("");
    expect(fenced("before\n```py\nx = 1\n```\nafter")).toEqual({ code: "x = 1", rest: "before\n\nafter" });
  });
});
