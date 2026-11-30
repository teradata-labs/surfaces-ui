import { type CSSProperties, useState } from "react";
import { ChartArt, type LoaderChart } from "./ChartArt.js";

type Part = "title" | "text" | "filters" | "metric" | "rows" | { chart: LoaderChart } | Part[][];

const M: Part = "metric";
const chart = (kind: LoaderChart): Part => ({ chart: kind });

/** The layouts a card tries, one after another: rows of parts. A part that is rows itself is a column of its own. */
const LAYOUTS: Part[][][] = [
  [["title"], ["text"], [M, M, M], [chart("combo"), chart("scatter")]],
  [["filters"], ["title"], [chart("gantt"), chart("heatmap")]],
  [["title"], [chart("sankey"), [[M], [M]]], ["rows"]],
  [["title"], ["text"], [chart("stacked"), chart("funnel"), chart("table")]],
  [["filters"], ["title"], [chart("histogram"), chart("confusion")], [chart("pareto"), chart("area")]],
  [["title"], [M, M, M], [chart("line"), chart("rows")]],
];

const THIN = new Set<Part>(["title", "text", "filters"]);

function Rows({ rows, at = 0 }: { rows: Part[][]; at?: number }) {
  return (
    <div className="sf-draft-rows">
      {rows.map((row, r) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a layout does not change.
        <div key={r} className="sf-draft-row" data-thin={THIN.has(row[0]!) || undefined}>
          {row.map((part, c) => {
            // Parts arrive in reading order: a row at a time, and along a row.
            const order = at + r * 3 + c;
            return Array.isArray(part) ? (
              // biome-ignore lint/suspicious/noArrayIndexKey: a layout does not change.
              <Rows key={c} rows={part} at={order} />
            ) : (
              // biome-ignore lint/suspicious/noArrayIndexKey: a layout does not change.
              <div key={c} className="sf-draft-part" data-kind={typeof part === "string" ? part : "chart"} style={{ "--sf-draft-order": order } as CSSProperties}>
                {typeof part === "object" && <ChartArt kind={part.chart} />}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function Card({ first }: { first: number }) {
  const [turn, setTurn] = useState(first);
  return (
    <div className="sf-draft-slot">
      <div
        key={turn}
        className="sf-draft-card"
        data-tone={(turn % 6) + 1}
        // The card's own leaving brings the next one; a part's animation ending inside it does not.
        onAnimationEnd={(e) => e.target === e.currentTarget && setTurn((n) => n + 1)}
      >
        <Rows rows={LAYOUTS[turn % LAYOUTS.length]!} />
        <span className="sf-draft-pen" />
      </div>
    </div>
  );
}

export interface DraftCardProps {
  /** How many cards, 1 to 3: fanned out when there is more than one, for several drafts made at once. Default 1. */
  cards?: number;
}

/**
 * A page sketching itself on a card, part by part under a pen, then thrown aside for another layout: for while a page
 * is made or opened. Decoration beside the words that say so (`Loading` puts them together), hidden from assistive
 * technology. Where motion is reduced it is one finished sketch, standing still.
 */
export function DraftCard({ cards = 1 }: DraftCardProps) {
  const count = Math.max(1, Math.min(3, Math.round(cards) || 1));
  return (
    <div className="sf-draft" data-fan={count > 1 || undefined} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the cards keep their places.
        <Card key={i} first={i} />
      ))}
    </div>
  );
}
