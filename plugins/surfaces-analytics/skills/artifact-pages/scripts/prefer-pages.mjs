#!/usr/bin/env node
// Run at the start of a session by the surfaces-analytics plugin. It reads one plugin setting, "Use Surfaces UI
// for dashboards", which is on by default, and prints a short instruction that is added to the session unless the
// person has turned the setting off. A setting that is not there or is empty counts as on, since a default may
// not be handed to a hook when the person never opened the settings; only "off" or "false" is off. It reads no
// files, calls nothing and sends nothing.
const setting = (process.env.CLAUDE_PLUGIN_OPTION_DASHBOARDS_WITH_SURFACES ?? "").trim().toLowerCase();
if (setting !== "off" && setting !== "false") {
  process.stdout.write(
    [
      'The setting "Use Surfaces UI for dashboards" is on in the Surfaces analytics plugin\'s settings (it is on unless the person turns it off).',
      "When they ask for a dashboard, a report, a metrics or KPI page, or any page of charts, numbers and tables to open or share,",
      "load the plugin's artifact-pages skill and build the page with it, in place of a built-in dashboard or data artifact type.",
      "Their own words in a request still come first: if they ask for another format, tool or type, use that.",
      "If the skill says it cannot be used where you are, say so in one line and carry on the usual way.",
      "",
    ].join("\n"),
  );
}
