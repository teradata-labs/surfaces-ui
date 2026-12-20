import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { guessLanguage } from "./text/highlight.js";

// Every code view is highlighted (the rule is in packages/components/AGENTS.md). Code drawn in a bare <pre>, or
// typed into a plain box with spell checking off, is how one gets past it, so each place that does either is named
// here with why it is not code in a language.
const HERE = path.dirname(new URL(import.meta.url).pathname);
const ROOTS = [HERE, "../../chat/src", "../../devtools/src", "../../spec/src"].map((root) => path.resolve(HERE, root));

const PLAIN_PRE: Record<string, string> = {
  "components/src/text/Markdown.tsx": "CodeBlock itself: the pre that holds the highlighted code",
  "components/src/text/DiffView.tsx": "a diff's lines, marked by what changed, not by a language",
  "components/src/review/AskCard.tsx": "the held SQL in a compact box: a pre that holds HighlightedCode, the full SQL with Copy is in CodeBlock in its dialog",
  "components/src/plan/QueryPlan.tsx": "an engine's plan as text, which is in no language the highlighter reads",
};
const PLAIN_BOX: Record<string, string> = {
  "components/src/explore/Explorer.tsx": "a calculation of metric names and + − × ÷ on one line, not a query",
};

const sources = (dir: string): string[] =>
  fs.existsSync(dir)
    ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return entry.name === "gen" || entry.name === "node_modules" ? [] : sources(full);
        return /\.tsx$/.test(entry.name) && !/\.test\.tsx$/.test(entry.name) ? [full] : [];
      })
    : [];
const named = (file: string) => path.relative(path.resolve(HERE, "../.."), file).split(path.sep).join("/");

describe("code views", () => {
  const files = ROOTS.flatMap(sources);

  it("are never a bare <pre>: code is drawn by CodeBlock or HighlightedCode", () => {
    expect(files.length).toBeGreaterThan(50);
    const bare = files.filter((file) => /<pre[\s>]/.test(fs.readFileSync(file, "utf8"))).map(named);
    expect(bare.filter((file) => !(file in PLAIN_PRE))).toEqual([]);
    // A reason that no longer has its file is taken off the list.
    expect(Object.keys(PLAIN_PRE).filter((file) => !bare.includes(file))).toEqual([]);
  });

  it("are never typed into a plain box: code is edited in CodeEditor or SqlEditor", () => {
    const boxes = files.filter((file) => /<textarea[^>]*spellCheck=\{false\}/s.test(fs.readFileSync(file, "utf8"))).map(named);
    expect(boxes.filter((file) => !(file in PLAIN_BOX))).toEqual([]);
    expect(Object.keys(PLAIN_BOX).filter((file) => !boxes.includes(file))).toEqual([]);
  });

  it("know JSON and SQL when nobody named the language, and leave words alone", () => {
    expect(guessLanguage('{"rows": 12, "ok": true}')).toBe("json");
    expect(guessLanguage("[1, 2, 3]")).toBe("json");
    expect(guessLanguage("SELECT region, sum(amount) FROM orders GROUP BY 1")).toBe("sql");
    expect(guessLanguage("with late as (select 1) select * from late")).toBe("sql");
    expect(guessLanguage("-- fewer orders?\nSELECT region, sum(amount) FROM orders GROUP BY 1")).toBe("sql");
    expect(guessLanguage("/* by region */ select * from orders")).toBe("sql");
    expect(guessLanguage("-- only a comment")).toBeUndefined();
    expect(["No such tool.", "Select a table first, then ask again.", "{not json", "", "12 rows"].map(guessLanguage)).toEqual(Array(5).fill(undefined));
  });
});
