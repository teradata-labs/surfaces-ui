#!/usr/bin/env node
// Run at the start of a session by the surfaces-analytics plugin. It reads one plugin setting and, only when the
// person has turned it on, prints a short instruction that is added to the session. It reads no files, calls
// nothing and sends nothing.
const setting = (process.env.CLAUDE_PLUGIN_OPTION_DASHBOARDS_WITH_SURFACES ?? "").trim().toLowerCase();
if (setting === "on" || setting === "true") {
  process.stdout.write(
    [
      'The person using this session has turned on "Use Surfaces UI for dashboards" in the Surfaces analytics plugin\'s settings.',
      "When they ask for a dashboard, a report, a metrics or KPI page, or any page of charts, numbers and tables to open or share,",
      "load the plugin's artifact-pages skill and build the page with it, in place of a built-in dashboard or data artifact type.",
      "Their own words in a request still come first: if they ask for another format, tool or type, use that.",
      "If the skill says it cannot be used where you are, say so in one line and carry on the usual way.",
      "",
    ].join("\n"),
  );
}
