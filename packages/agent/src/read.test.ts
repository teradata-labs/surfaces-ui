import { describe, expect, it } from "vitest";
import { JsonValueReader, readMessages, readToolMessages, recoveryLines, repairKind } from "./read.js";

const create = (surface: string, text = "Orders") => ({ version: "1.0", createSurface: { surfaceId: surface, catalogId: "urn:test:catalog", components: [{ id: "root", component: "Text", text }] } });
const update = (surface: string, text: string) => ({ version: "1.0", updateComponents: { surfaceId: surface, components: [{ id: "root", component: "Text", text }] } });
const data = (surface: string) => ({ version: "1.0", updateDataModel: { surfaceId: surface, path: "/plans", value: { starter: { label: "Starter" } } } });
const line = (value: unknown) => JSON.stringify(value);
const fenced = (body: string, lang = "json") => "```" + lang + "\n" + body + "\n```";

const clean = [create("main"), data("main")];
const codes = (reply: string) => readMessages(reply).recoveries.map((r) => r.code);

describe("reading a reply as messages: forms that need no repair", () => {
  const same = (reply: string) => {
    const read = readMessages(reply);
    expect(read.messages).toEqual(clean);
    expect(read.recoveries).toEqual([]);
    expect(read.problems).toEqual([]);
  };
  it("reads JSON Lines, a list, objects back to back, objects separated by commas, and a single object, fenced or not", () => {
    const [a, b] = clean.map(line) as [string, string];
    for (const lang of ["json", "a2ui", "", "jsonl", "ndjson", "jsonc"]) {
      same(fenced(`${a}\n${b}`, lang));
      same(fenced(`[${a},${b}]`, lang));
      same(fenced(`${a}${b}`, lang));
      same(fenced(`${a},\n${b}`, lang));
      same(fenced(JSON.stringify(clean, null, 2), lang));
    }
    same(`${a}\n${b}`);
    same(`[${a}, ${b}]`);
    expect(readMessages(fenced(a)).messages).toEqual([clean[0]]);
  });
  it("reads a message written over many lines", () => {
    same(fenced(clean.map((m) => JSON.stringify(m, null, 2)).join("\n\n")));
  });
  it("reads several blocks, with prose around them, as the parts of one reply in order", () => {
    const [a, b] = clean.map(line) as [string, string];
    const read = readMessages(`Here is the page.\n\n${fenced(a)}\n\nAnd its data:\n\n${fenced(b)}\n\nDone.`);
    expect(read.messages).toEqual(clean);
    expect(read.recoveries).toEqual([]);
    expect(read.blocks).toBe(2);
    expect(read.prose).toContain("Here is the page.");
    expect(read.prose).toContain("Done.");
  });
  it("leaves a block that holds no message to the reply's own words", () => {
    const read = readMessages(`Use this shape:\n${fenced('{"label": "Starter"}')}\n${fenced(line(clean[0]))}`);
    expect(read.messages).toEqual([clean[0]]);
    expect(read.prose).toContain('"label": "Starter"');
    expect(readMessages(fenced("select 1", "sql")).messages).toEqual([]);
  });
});

describe("what is repaired, and always said", () => {
  const [a, b] = clean.map(line) as [string, string];
  const repaired = (reply: string, code: string) => {
    const read = readMessages(reply);
    // The reply read as the correctly written one would be.
    expect(read.messages).toEqual(clean);
    expect(read.problems).toEqual([]);
    expect(read.recoveries.map((r) => r.code)).toContain(code);
    for (const r of read.recoveries) expect(r.message.length).toBeGreaterThan(10);
  };
  it("a stray closing brace after a message, between messages and at the end of a block", () => {
    repaired(fenced(`${a}}\n${b}`), "stray_closer");
    repaired(fenced(`${a}\n}\n${b}`), "stray_closer");
    repaired(fenced(`${a}\n${b}}`), "stray_closer");
    repaired(fenced(`${a}\n${b}\n}}`), "stray_closer");
    repaired(fenced(`${a}\n]\n${b}`), "stray_closer");
  });
  it("a closing brace with only a list open, which closes nothing", () => {
    // The shape of a real reply: a component closed twice inside the components list.
    const broken = a.replace('"text":"Orders"}', '"text":"Orders"}}');
    expect(broken).not.toBe(a);
    repaired(fenced(`${broken}\n${b}`), "stray_closer");
  });
  it("trailing commas inside objects and lists, and stray commas between messages", () => {
    repaired(fenced(`${a.replace(/}$/, ",}")}\n${b}`), "trailing_comma");
    repaired(fenced(`${a.replace('"Orders"}]', '"Orders"},]')}\n${b}`), "trailing_comma");
    repaired(fenced(`[${a},${b},]`), "stray_closer".replace("stray_closer", "trailing_comma"));
    repaired(fenced(`,${a}\n,,${b}`), "stray_comma");
  });
  it("comments, and a byte order mark", () => {
    repaired(fenced(`// the page\n${a} // main\n/* data */\n${b}`), "comment_removed");
    repaired("﻿" + fenced(`${a}\n${b}`), "bom_removed");
    // A slash inside a string is text.
    expect(readMessages(fenced(line(create("main", "https://example.com/a//b")))).messages).toEqual([create("main", "https://example.com/a//b")]);
  });
  it("says where, and in a sentence a model can act on", () => {
    const read = readMessages(fenced(`${a}\n}\n${b}`));
    expect(read.recoveries).toHaveLength(1);
    expect(read.recoveries[0]).toMatchObject({ code: "stray_closer", where: "line 2" });
    expect(recoveryLines(read.recoveries)[0]).toMatch(/^- A closing } with nothing open/);
    expect(repairKind("stray_closer")).toBe("repair.stray_closer");
  });
  it("gives the same result as the clean reply for every break at once, whatever the order", () => {
    const messages = [create("main", "A"), update("main", "B"), data("main"), create("side", "C")];
    const cleanReply = fenced(messages.map(line).join("\n"));
    const reference = readMessages(cleanReply);
    expect(reference.messages).toEqual(messages);
    const breaks: ((l: string) => string)[] = [(l) => `${l}}`, (l) => `${l},`, (l) => `${l} // note`, (l) => `/* x */ ${l}`, (l) => `}\n${l}`, (l) => l.replace(/}$/, ",}")];
    for (const first of breaks) {
      for (const second of breaks) {
        const reply = fenced(messages.map((m, i) => (i === 1 ? first : i === 2 ? second : (x: string) => x)(line(m))).join("\n"));
        const read = readMessages(reply);
        expect(read.messages).toEqual(messages);
        expect(read.problems).toEqual([]);
        // A comma between messages is a way to write a list; every other break is reported.
        if (first !== breaks[1] || second !== breaks[1]) expect(read.recoveries.length).toBeGreaterThan(0);
      }
    }
  });
});

describe("the shapes real replies had, in a neutral domain", () => {
  const orders = { version: "1.0", createSurface: { surfaceId: "main", catalogId: "urn:test:catalog", components: [
    { id: "root", component: "Column", children: ["title", "grid", "note"] },
    { id: "title", component: "Text", text: "Orders by region", variant: "h2" },
    { id: "grid", component: "DataGrid", sql: "SELECT * FROM orders", columns: { labels: { region: "Region" } }, pageSize: 25 },
    { id: "note", component: "Markdown", text: "- **West** is up\n- **East** is flat" },
  ] } };
  const plans = { version: "1.0", updateDataModel: { surfaceId: "main", path: "/plans", value: { starter: { label: "Starter", color: "blue" }, pro: { label: "Pro", color: "green" } } } };
  const wholeReply = [orders, plans].map(line).join("\n");

  it("one closing brace too many at the end of a message line (the most common slip)", () => {
    for (const extra of ["}", "}}"]) {
      const read = readMessages(fenced(`${line(orders)}${extra}\n${line(plans)}`));
      expect(read.messages).toEqual([orders, plans]);
      expect(read.problems).toEqual([]);
      expect(read.recoveries).toHaveLength(1);
      expect(read.recoveries[0]!.where).toBe("line 1");
    }
  });
  it("one closing brace too many after the last message of the block", () => {
    const read = readMessages(fenced(`${line(orders)}\n${line(plans)}}`));
    expect(read.messages).toEqual([orders, plans]);
    expect(read.recoveries[0]).toMatchObject({ code: "stray_closer", where: "line 2" });
  });
  it("a component closed twice in the middle of the components list, with more components after it", () => {
    const text = line(orders).replace('"pageSize":25}', '"pageSize":25}}');
    expect(text).not.toBe(line(orders));
    const read = readMessages(fenced(`${text}\n${line(plans)}`));
    expect(read.messages).toEqual([orders, plans]);
    expect(read.recoveries.map((r) => r.code)).toEqual(["stray_closer"]);
  });
  it("a block with a placeholder where a component should be, then a second block introduced as a correction", () => {
    const placeholder = line(orders).replace('{"id":"grid","component":"DataGrid"', '{"id":"grid","component":Grid_PLACEHOLDER');
    expect(placeholder).not.toBe(line(orders));
    const read = readMessages(`${fenced(placeholder)}\n\nCorrection: here is the complete, valid output.\n\n${fenced(wholeReply)}`);
    expect(read.messages).toEqual([orders, plans]);
    expect(read.problems).toEqual([]);
    expect(read.recoveries.map((r) => r.code)).toEqual(["earlier_attempt_dropped"]);
    expect(read.prose).toContain("Correction: here is the complete, valid output.");
    // Without the words: the same, since only the structure decides.
    expect(readMessages(`${fenced(placeholder)}\n${fenced(wholeReply)}`).messages).toEqual([orders, plans]);
  });
  it("claims no repair inside a message that was dropped", () => {
    const read = readMessages(fenced(`${line(orders).replace('"pageSize":25}', '"pageSize":25')}\n${line(plans)} // data`));
    expect(read.recoveries.map((r) => r.code)).toEqual([]);
    // A comment after the last message is still told.
    expect(readMessages(fenced(`${line(plans)} // data`)).recoveries.map((r) => r.code)).toEqual(["comment_removed"]);
  });
  it("a missing brace in a long message is refused, whatever follows it", () => {
    const missing = line(orders).replace('"pageSize":25}', '"pageSize":25');
    const read = readMessages(fenced(`${missing}\n${line(plans)}`));
    expect(read.messages).toEqual([]);
    expect(read.problems.map((p) => p.code)).toEqual(["unclosed_message"]);
  });
});

describe("what is never guessed", () => {
  const [a, b] = clean.map(line) as [string, string];
  const refused = (reply: string, match: RegExp) => {
    const read = readMessages(reply);
    expect(read.problems.map((p) => p.message).join(" ")).toMatch(match);
    return read;
  };
  it("a bracket missing inside a message: nothing from that message is used, and it says it was never closed", () => {
    const missing = a.replace(/}$/, "");
    const read = refused(fenced(`${missing}\n${b}`), /never closed/);
    expect(read.messages).toEqual([]);
    expect(read.problems[0]).toMatchObject({ code: "unclosed_message", where: "line 1" });
  });
  it("a closing bracket of the wrong kind, single quotes, unquoted keys, curly quotes, undefined", () => {
    refused(fenced(a.replace('"Orders"}]', '"Orders"}}')), /not valid JSON|never closed/);
    refused(fenced(`{'version': '1.0', 'createSurface': {'surfaceId': 'main'}}`), /single quotes/);
    refused(fenced(`{version: "1.0", createSurface: {surfaceId: "main"}}`), /not in double quotes/);
    refused(fenced(`{"version": "1.0", "createSurface": {"surfaceId": “main”}}`), /curly quotes/);
    refused(fenced(a.replace('"Orders"', "undefined")), /undefined/);
  });
  it("keeps the messages before one it cannot read, and drops only that one", () => {
    const read = refused(fenced(`${a}\n{"version": "1.0", "updateDataModel": {"surfaceId": "main", "value": 1,, "path": "/x"}}\n${b}`), /not valid JSON/);
    expect(read.messages).toEqual(clean);
  });
  it("text that is not a message between messages", () => {
    const read = refused(fenced(`${a}\nHere is the data\n${b}`), /not a message/);
    expect(read.messages).toEqual(clean);
    expect(read.problems).toHaveLength(1);
  });
  it("a list that holds other things than messages", () => {
    refused(fenced(`[{"version": "1.0", "deleteSurface": {"surfaceId": "main"}}, 2]`), /does not hold only objects/);
  });
  it("a reply with no message", () => {
    expect(readMessages("I could not draw that.").problems[0]).toMatchObject({ code: "no_messages" });
  });
});

describe("a reply cut off", () => {
  const [a, b] = clean.map(line) as [string, string];
  it("keeps the complete messages before the cut and says the rest was cut off", () => {
    const read = readMessages("```json\n" + a + "\n" + b.slice(0, 40));
    expect(read.messages).toEqual([clean[0]]);
    expect(read.problems).toHaveLength(1);
    expect(read.problems[0]).toMatchObject({ code: "cut_off", where: "line 2" });
    expect(read.problems[0]!.message).toMatch(/cut off inside a message that starts at line 2/);
  });
  it("is not recovered even when the closing brackets could be guessed", () => {
    const read = readMessages("```json\n" + a.slice(0, -2));
    expect(read.messages).toEqual([]);
    expect(read.problems[0]!.code).toBe("cut_off");
  });
  it("a block that closes with a message open is unclosed, not cut off", () => {
    expect(readMessages(fenced(a.slice(0, -2))).problems[0]!.code).toBe("unclosed_message");
  });
});

describe("a broken block followed by a corrected one", () => {
  const good = [create("main"), data("main")];
  const goodBlock = fenced(good.map(line).join("\n"));
  it("takes the later block when the earlier cannot be read and both are for the same surface", () => {
    const broken = fenced(`{"version":"1.0","createSurface":{"surfaceId":"main","catalogId":"x","components":[{"id":"root","component":Hero_PLACEHOLDER}]}}`);
    const read = readMessages(`${broken}\n\nHere is the complete, valid output.\n\n${goodBlock}`);
    expect(read.messages).toEqual(good);
    expect(read.problems).toEqual([]);
    expect(read.recoveries).toHaveLength(1);
    expect(read.recoveries[0]).toMatchObject({ code: "earlier_attempt_dropped", where: "block 1" });
    expect(read.recoveries[0]!.message).toMatch(/\(block 1\) could not be read, and block 2 sends the same createSurface for "main" completely/);
  });
  it("does not need the words that introduce the second block", () => {
    const broken = fenced(`{"version":"1.0","createSurface":{"surfaceId":"main"`);
    expect(readMessages(`${broken}\n${goodBlock}`).messages).toEqual(good);
    expect(readMessages(`${broken}\n---\n${goodBlock}`).messages).toEqual(good);
  });
  it("takes the later block when the earlier was cut off before its fence closed and a second began", () => {
    const read = readMessages("```json\n" + line(create("main")).slice(0, 60) + "\n```\n" + goodBlock);
    expect(read.messages).toEqual(good);
    expect(read.recoveries[0]!.code).toBe("earlier_attempt_dropped");
  });
  it("does not drop an earlier block for a different surface or another verb: those are parts of one reply", () => {
    const broken = fenced(`{"version":"1.0","createSurface":{"surfaceId":"side","catalogId":"x","components":[`);
    const read = readMessages(`${broken}\n${goodBlock}`);
    expect(read.messages).toEqual(good);
    expect(read.problems.map((p) => p.code)).toEqual(["unclosed_message"]);
    expect(read.recoveries).toEqual([]);
    const other = fenced(`{"version":"1.0","updateDataModel":{"surfaceId":"main","path":"/a","value":`);
    expect(readMessages(`${other}\n${goodBlock}`).problems).toHaveLength(1);
  });
  it("when both are complete, both stand and are applied in order", () => {
    const second = fenced(line(create("main", "Again")));
    const read = readMessages(`${goodBlock}\n${second}`);
    expect(read.messages).toEqual([...good, create("main", "Again")]);
    expect(read.recoveries).toEqual([]);
  });
  it("with `check`, a block that parses but fails the catalog is a failed attempt, and a later valid one replaces it", () => {
    const bad = create("main", "");
    const check = (m: Record<string, unknown>) => (JSON.stringify(m).includes('"text":""') ? ["empty text"] : []);
    const read = readMessages(`${fenced(line(bad))}\n${goodBlock}`, { check });
    expect(read.messages).toEqual(good);
    expect(read.recoveries[0]).toMatchObject({ code: "earlier_attempt_dropped" });
    expect(read.recoveries[0]!.message).toMatch(/had problems with the catalog/);
    // Without a check, a block that reads is a block.
    expect(readMessages(`${fenced(line(bad))}\n${goodBlock}`).messages).toHaveLength(3);
    // A later block that also fails does not replace it.
    expect(readMessages(`${fenced(line(bad))}\n${fenced(line(bad))}`, { check }).messages).toHaveLength(2);
  });
});

describe("a stream of text", () => {
  it("returns each message the moment it closes, however the text is cut up", () => {
    const text = clean.map(line).join("\n") + "\n";
    for (const size of [1, 3, 17, 1000]) {
      const reader = new JsonValueReader();
      const seen: unknown[] = [];
      let firstAt = -1;
      for (let i = 0; i < text.length; i += size) {
        const step = reader.feed(text.slice(i, i + size));
        seen.push(...step.values);
        if (firstAt < 0 && seen.length > 0) firstAt = i;
      }
      // The first message is out while the second is still to come.
      expect(firstAt).toBeLessThan(line(clean[0]).length + size);
      reader.end();
      expect(seen).toEqual(clean);
    }
  });
});

describe("tool input that is not a list", () => {
  it("reads one message as a list of one, and JSON in a string as the list it holds, and says so", () => {
    const one = readToolMessages(create("main"));
    expect(one?.messages).toEqual([create("main")]);
    expect(one?.recoveries[0]!.code).toBe("single_message");
    const text = readToolMessages(JSON.stringify(clean) + "}");
    expect(text?.messages).toEqual(clean);
    expect(text?.recoveries.map((r) => r.code)).toEqual(["text_arguments", "stray_closer"]);
    expect(readToolMessages([create("main")])).toEqual({ messages: [create("main")], recoveries: [], problems: [] });
    expect(readToolMessages(42)).toBeUndefined();
    expect(readToolMessages({ not: "a message" })).toBeUndefined();
  });
  it("trailing_comma and codes are exported as kinds a note can carry", () => {
    expect(codesOf(fenced(line(clean[0]).replace(/}$/, ",}")))).toEqual(["trailing_comma"]);
  });
});

function codesOf(reply: string) {
  return readMessages(reply).recoveries.map((r) => r.code);
}
void codes;
