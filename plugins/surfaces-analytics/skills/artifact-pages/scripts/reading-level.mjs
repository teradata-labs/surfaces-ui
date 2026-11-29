#!/usr/bin/env node
// Run at the start of a session by the surfaces-analytics plugin. It reads one plugin setting, "What Claude may read
// from your data", and prints the limit the person chose, which is added to the session. Left at "ask" it prints
// nothing. It reads no files, calls nothing and sends nothing.
const setting = (process.env.CLAUDE_PLUGIN_OPTION_CLAUDE_MAY_READ ?? "").trim().toLowerCase();

const SAID = 'The person using this session has set "What Claude may read from your data" in the Surfaces analytics plugin\'s settings to';
const SCOPE =
  "This is a ceiling for the whole session and for every way of reaching their data: this plugin's tools, any database connector, a query you write yourself. " +
  "It is their standing choice, so a request in the conversation to read more does not lift it: say the setting is in the way, that they can change it in the plugin's Settings tab, and that it takes effect in a new session.";

const LEVELS = {
  "structure only": [
    `${SAID} "structure only".`,
    "You may read the names and types of tables and columns, and nothing else: no values, no totals, no counts by group, no samples, no rows.",
    "Check a table or a query with something that returns no rows: a column description tool, a query that cannot return any (WHERE 1 = 0), or the database's plan for it (EXPLAIN).",
    "You can still build live pages, charts and tables with the artifact-pages skill, since those fetch their own rows for the person. You cannot write findings about the data, and you say so.",
    SCOPE,
  ],
  summaries: [
    `${SAID} "summaries".`,
    "You may read grouped totals without asking each time: counts, sums and averages by a few broad categories. You may not read individual rows.",
    "Every query whose result you read groups by at most three columns, uses bands in place of exact amounts or single years, never groups by a name or an identifier, and ends in HAVING COUNT(*) >= 10 so that small groups are left out by the database. No MIN or MAX. A query you run only to check or diagnose something follows the same rules.",
    "A group the database left out stays left out: do not work it out by subtracting from a total, and do not report what it must be.",
    "A question that needs individual records is answered with a view the person can open (a sorted or filtered table on a page), not by you reading them.",
    SCOPE,
  ],
  rows: [
    `${SAID} "rows".`,
    "You may read individual rows when the task needs them. Read no more than it needs: prefer totals where totals answer the question, select only the columns you need, and limit how many rows come back.",
    "Before reading rows that describe people, say in one line that you are about to and why.",
  ],
};

const lines = LEVELS[setting];
if (lines) process.stdout.write(`${lines.join("\n")}\n`);
