import { useMemo } from "react";
import { label as text } from "../locale/locale.js";

/** One line of a change: kept as it was, added, removed, or a gap where unchanged lines are left out. */
export interface DiffLine {
  kind: "same" | "added" | "removed" | "gap";
  text?: string;
}

export interface DiffViewProps {
  /** The lines to draw, in order. From `diffLines(before, after)`, `parseUnifiedDiff(patch)`, or the host's own. */
  lines: DiffLine[];
  /** What changed, for assistive technology: the file's name. */
  label: string;
  /** Number the lines: the old number for a removed line, the new one for the rest. */
  numbers?: boolean;
  /** The lines were cut short: says so beneath them. */
  clipped?: boolean;
  /** The most it grows to, in pixels, before it scrolls. */
  maxHeight?: number;
  className?: string;
}

/**
 * A change to text, line by line: what was added and what was taken out. Each changed line carries a plus or a minus
 * as well as its colour, and is read as "added" or "removed"; a summary of how many of each comes first. It scrolls
 * sideways instead of wrapping, so indentation stays true.
 */
export function DiffView({ lines, label, numbers, clipped, maxHeight, className }: DiffViewProps) {
  const counts = useMemo(() => ({ added: lines.filter((l) => l.kind === "added").length, removed: lines.filter((l) => l.kind === "removed").length }), [lines]);
  let before = 0;
  let after = 0;
  return (
    <figure className={["sf-diff", className].filter(Boolean).join(" ")} aria-label={label}>
      <figcaption className="sf-diff-summary">
        <span data-kind="added">{text("diff.added", { count: counts.added })}</span>
        <span data-kind="removed">{text("diff.removed", { count: counts.removed })}</span>
      </figcaption>
      {/* A region that scrolls must be reachable by keyboard. */}
      <pre className="sf-diff-lines" tabIndex={0} style={maxHeight ? { maxHeight } : undefined}>
        {lines.map((line, index) => {
          if (line.kind === "gap") {
            return (
              <span key={index} className="sf-diff-line" data-kind="gap">
                <span aria-hidden="true">⋯</span>
                <span className="sf-visually-hidden">{text("diff.gap")}</span>
                {"\n"}
              </span>
            );
          }
          if (line.kind !== "added") before += 1;
          if (line.kind !== "removed") after += 1;
          return (
            <span key={index} className="sf-diff-line" data-kind={line.kind}>
              {numbers && (
                <span className="sf-diff-number" aria-hidden="true">
                  {line.kind === "removed" ? before : after}
                </span>
              )}
              <span className="sf-diff-sign" aria-hidden="true">
                {line.kind === "added" ? "+" : line.kind === "removed" ? "−" : " "}
              </span>
              {line.kind !== "same" && <span className="sf-visually-hidden">{text(line.kind === "added" ? "diff.lineAdded" : "diff.lineRemoved")} </span>}
              <span className="sf-diff-text">{line.text}</span>
              {"\n"}
            </span>
          );
        })}
      </pre>
      {clipped && <p className="sf-diff-clipped">{text("diff.clipped")}</p>}
    </figure>
  );
}

/**
 * The lines of a change between two texts, with `context` unchanged lines kept around each change (3 unless given)
 * and a gap where more are left out. Longest common run of lines; for texts past a few thousand lines compute the
 * change on a server and pass its lines.
 */
export function diffLines(before: string, after: string, options: { context?: number } = {}): DiffLine[] {
  const a = before === "" ? [] : before.replace(/\n$/, "").split("\n");
  const b = after === "" ? [] : after.replace(/\n$/, "").split("\n");
  // What both ends share is not compared, so a small change in a long text stays cheap.
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head += 1;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail += 1;
  const x = a.slice(head, a.length - tail);
  const y = b.slice(head, b.length - tail);
  const width = y.length + 1;
  const run = new Uint32Array((x.length + 1) * width);
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) run[i * width + j] = x[i] === y[j] ? run[(i + 1) * width + j + 1]! + 1 : Math.max(run[(i + 1) * width + j]!, run[i * width + j + 1]!);
  const all: DiffLine[] = a.slice(0, head).map((line) => ({ kind: "same", text: line }));
  let i = 0;
  let j = 0;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) {
      all.push({ kind: "same", text: x[i] });
      i += 1;
      j += 1;
    } else if (j >= y.length || (i < x.length && run[(i + 1) * width + j]! >= run[i * width + j + 1]!)) {
      all.push({ kind: "removed", text: x[i] });
      i += 1;
    } else {
      all.push({ kind: "added", text: y[j] });
      j += 1;
    }
  }
  for (const line of a.slice(a.length - tail)) all.push({ kind: "same", text: line });
  const context = options.context ?? 3;
  if (!Number.isFinite(context)) return all;
  const keep = new Uint8Array(all.length);
  all.forEach((line, index) => {
    if (line.kind === "same") return;
    for (let k = Math.max(0, index - context); k <= Math.min(all.length - 1, index + context); k++) keep[k] = 1;
  });
  const out: DiffLine[] = [];
  all.forEach((line, index) => {
    if (keep[index]) out.push(line);
    else if (out.length > 0 && out[out.length - 1]!.kind !== "gap" && keep.indexOf(1, index) !== -1) out.push({ kind: "gap" });
  });
  return out;
}

/** The lines of a unified diff (`git diff`, `diff -u`): its file headers are dropped and each hunk after the first starts with a gap. */
export function parseUnifiedDiff(patch: string): DiffLine[] {
  const out: DiffLine[] = [];
  let inHunk = false;
  for (const line of patch.replace(/\n$/, "").split("\n")) {
    if (line.startsWith("@@")) {
      if (out.length > 0) out.push({ kind: "gap" });
      inHunk = true;
    } else if (!inHunk || line.startsWith("\\")) {
      continue;
    } else if (line.startsWith("+")) out.push({ kind: "added", text: line.slice(1) });
    else if (line.startsWith("-")) out.push({ kind: "removed", text: line.slice(1) });
    else out.push({ kind: "same", text: line.startsWith(" ") ? line.slice(1) : line });
  }
  return out;
}
