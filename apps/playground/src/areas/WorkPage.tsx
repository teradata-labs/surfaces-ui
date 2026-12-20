import { AnalyticsChat, type WorkLines } from "@surfaces-ui/chat";
import { SegmentedControl } from "@surfaces-ui/components";
import { useMemo, useState } from "react";
import { focusFor } from "../focus.js";
import { type ActiveSource, firstTable, isRealSource, sampleSource } from "../source.js";
import { scriptedVoice, workAgent } from "../workDemo.js";

/** A design prototype: the work behind a reply drawn in the thread (plan, tasks, tool calls, checks, retry, background), and Talk inside the composer. */
export function WorkPage({ source: picked }: { source: ActiveSource }) {
  // The script is written against the sample models' measures, so a real source stays on sample data.
  const source = isRealSource(picked) ? sampleSource(picked) : picked;
  const table = firstTable(source);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the focus depends only on the source id and table.
  const focus = useMemo(() => focusFor(source.sourceId, table), [source.sourceId, table]);
  const agent = useMemo(() => workAgent(focus), [focus]);
  const speech = useMemo(() => scriptedVoice([`Why did ${focus.measure.label.toLowerCase()} change last quarter`, "Break it down by region"]), [focus]);

  // How a parent step's line reads: short, or in sentences. Both are kept to compare while the design is open.
  const [lines, setLines] = useState<WorkLines>("short");

  return (
    <section className="card chat-page analytics-chat-page">
      <div className="work-lines">
        <SegmentedControl<WorkLines>
          label="Step lines"
          options={[
            { value: "short", label: "Short" },
            { value: "prose", label: "Prose" },
          ]}
          value={lines}
          onChange={setLines}
        />
      </div>
      <AnalyticsChat
        key={source.sourceId}
        agent={agent}
        workLines={lines}
        speech={speech}
        height="max(30rem, calc(100dvh - 13rem - var(--shell-bar, 0px)))"
        starters={[`Why did ${focus.measure.label.toLowerCase()} change?`]}
        empty="Ask anything: the reply shows its plan, the tasks and tool calls behind it, checks with verdicts, a check that fails and can be retried, and work that runs in the background. Press Talk in the message box to see the composer go live."
      />
      <p className="hint">
        A prototype for the plan in docs/plans/thread-work-and-talk.md. Replies come from a fixed script, not a model; the chart in them is real and reads this page's data. Talk uses a scripted voice: no microphone, and no audio goes anywhere.
      </p>
    </section>
  );
}
