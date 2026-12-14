import type { EditorAssist } from "@surfaces-ui/components";

const BY = "Demo rules, not a model";

/**
 * Editor help that is rules, not a model, and says so, for when no model is picked: it closes open brackets, takes
 * the name an engine's error suggests ("Did you mean "orders"?"), and counts what it is shown. Pick a model in a
 * composer's Model menu for real answers.
 */
export const demoEditorAssist: EditorAssist = {
  complete: async ({ before }) => {
    const open = (before.match(/\(/g)?.length ?? 0) - (before.match(/\)/g)?.length ?? 0);
    return { text: open > 0 && /\w$/.test(before) ? ")".repeat(open) : "", by: BY };
  },
  fix: async ({ code, problem }) => {
    // An engine that names what it could not find and what it would have found gives the rules enough to go on.
    const wrong = /name "?([\w.]+)"? does not exist|"([\w.]+)" not found/i.exec(problem.message);
    const meant = /Did you mean "([^"]+)"/i.exec(problem.message)?.[1];
    const name = wrong?.[1] ?? wrong?.[2];
    if (name && meant && code.includes(name)) return { code: code.replace(new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`), meant), text: `${name} is now ${meant}, as the error suggested. The rules can do no more than that.`, by: BY };
    return { code: code.split("\n").map((line) => line.trimEnd()).join("\n"), text: "The rules could not tell what to change. Pick a model for a real fix.", by: BY };
  },
  write: async ({ code, instruction, tables, language }) => {
    if (language !== "sql") throw new Error("The demo rules write only SQL. Pick a model in a composer's Model menu.");
    // The rules know one shape: rows counted by a column, over a table the words name.
    const names = Object.keys(tables ?? {});
    if (!names.length) throw new Error("The tables are still being read. Ask again in a moment.");
    const words = instruction.toLowerCase();
    const table = names.find((name) => words.includes(name.toLowerCase())) ?? names.find((name) => words.includes(name.toLowerCase().replace(/s$/, "")));
    if (!table) return { text: `The demo rules could not find a table named in "${instruction}". Name one (${names.slice(0, 4).join(", ")}), or pick a model for a real answer.`, by: BY };
    const column = (tables?.[table] ?? []).find((name) => new RegExp(`\\b${name.toLowerCase().replace(/_/g, "[ _]")}\\b`).test(words));
    const sql = column ? `SELECT ${column}, count(*) AS rows\nFROM ${table}\nGROUP BY ${column}\nORDER BY rows DESC` : `SELECT *\nFROM ${table}\nLIMIT 100`;
    return { code: sql, text: `${column ? `Rows of ${table} counted by ${column}` : `The first rows of ${table}`}${code.trim() ? ", in place of what was there" : ""}. The rules know only this shape; a model would write what you asked.`, by: BY };
  },
  explain: async ({ code, language, selected }) => ({ text: `${selected ? "The selection" : "This"} is ${(selected ?? code).split("\n").length} lines of ${language}. A model would say what it does: pick one in a composer's Model menu.`, by: BY }),
};
