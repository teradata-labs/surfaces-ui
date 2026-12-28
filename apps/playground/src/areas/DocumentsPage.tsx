import { SegmentedControl } from "@surfaces-ui/components";
import { useState } from "react";
import { CanvasEditorDemo, DeckEditorDemo, ReportEditorDemo } from "../documentDemos.js";
import type { ActiveSource } from "../source.js";

const KINDS = [
  { value: "deck", label: "Deck" },
  { value: "report", label: "Report" },
  { value: "canvas", label: "Mock-up" },
] as const;
type Kind = (typeof KINDS)[number]["value"];

/** Every part a host can supply is on here: the Data panel, a source to query, and the deck's chat with the picked model. */
const PARTS = new Set(["data", "sources", "ask"]);
const HEIGHT = "max(34rem, calc(100dvh - 11rem - var(--shell-bar, 0px)))";
const ignore = () => {};

/**
 * The document editors at the window's size, to write in: a deck, a report or a mock-up board over the sample. The
 * same editors as their pages under Components, with nothing beside them. What is written stays in the page.
 */
export function DocumentsPage({ source }: { source: ActiveSource }) {
  const [kind, setKind] = useState<Kind>("deck");
  const demo = { props: { height: HEIGHT, ...(kind === "deck" ? { print: false } : {}) }, parts: PARTS, source, log: ignore, setProp: ignore };
  return (
    <div className="documents-page">
      <SegmentedControl<Kind> label="Document" options={KINDS} value={kind} onChange={setKind} />
      {kind === "deck" ? <DeckEditorDemo {...demo} /> : kind === "report" ? <ReportEditorDemo {...demo} /> : <CanvasEditorDemo {...demo} />}
    </div>
  );
}
