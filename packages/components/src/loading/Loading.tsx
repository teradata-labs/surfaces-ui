import { type ReactNode, useEffect, useId, useState } from "react";
import { ChartArt, LOADER_CHARTS, type LoaderChart } from "./ChartArt.js";
import { DraftCard } from "./DraftCard.js";

export interface ChartLoaderProps {
  /** The chart to draw. Without it one is picked by `seed`, or by the loader's place in the page. */
  chart?: LoaderChart;
  /** Picks the chart: the same words always pick the same one, so a loader taken down and put back is not another. */
  seed?: string;
  /** Its width, in px or any CSS length. Default 2.5rem. */
  size?: number | string;
}

const hash = (words: string) => [...words].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);

/**
 * A small chart that draws itself and keeps moving, the same one for as long as the wait lasts. Decoration beside the
 * words that say what is waited for, so it is hidden from assistive technology. Where motion is reduced it stands still.
 */
export function ChartLoader({ chart, seed, size }: ChartLoaderProps) {
  const place = useId();
  return (
    <span className="sf-chart-loader" aria-hidden="true" style={size === undefined ? undefined : { inlineSize: size }}>
      <ChartArt kind={chart ?? LOADER_CHARTS[hash(seed ?? place) % LOADER_CHARTS.length]!} />
    </span>
  );
}

export interface LoadingProps {
  /** What is being waited for: "Opening the report…". */
  label: string;
  /** "inline" (the default): a small chart beside the words. "page": a card sketching itself above them, for a page or a canvas. */
  size?: "inline" | "page";
  /** "page": how many cards, 1 to 3, fanned out when there is more than one. Default 1. */
  cards?: number;
  /** "inline": the chart to draw. */
  chart?: LoaderChart;
  /** A picture of the host's own in place of the chart or the card, such as `MovingMark`. */
  picture?: ReactNode;
  className?: string;
}

/**
 * What is being waited for, with something that moves while it is. It is a live region, so the words are read out; a
 * wait too short to read (a fifth of a second) shows nothing. Put `aria-busy` on what is being loaded.
 */
export function Loading({ label, size = "inline", cards = 1, chart, picture, className }: LoadingProps) {
  return (
    <div className={["sf-loading", className].filter(Boolean).join(" ")} data-size={size} role="status">
      {picture ? (
        <span className="sf-loading-picture" aria-hidden="true">
          {picture}
        </span>
      ) : size === "page" ? (
        <DraftCard cards={cards} />
      ) : (
        <ChartLoader chart={chart} />
      )}
      <span className="sf-loading-label">{label}</span>
    </div>
  );
}

export interface WorkingLineProps {
  /** What is being done now, in words: "Reading the orders table…". */
  label: string;
  /** When it began, as `Date.now()` has it: the time it has been is shown. Without it no time is. */
  since?: number;
  /** Picks the chart, so the same turn keeps the same one. */
  seed?: string;
  /** Reads a change of words out. Default true; false inside something that is itself read out, such as a chat's log. */
  announce?: boolean;
  className?: string;
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/**
 * What an agent or a long job is doing now, with a chart that keeps moving and how long it has been. Give it only what
 * is known to be happening. The time is not read out, so a screen reader hears only what changes.
 */
export function WorkingLine({ label, since, seed, announce = true, className }: WorkingLineProps) {
  const [now, setNow] = useState<number>();
  useEffect(() => {
    if (since === undefined) return;
    const tell = () => setNow(Date.now());
    tell();
    const timer = setInterval(tell, 1000);
    return () => clearInterval(timer);
  }, [since]);
  return (
    <div className={["sf-working", className].filter(Boolean).join(" ")}>
      <ChartLoader seed={seed} />
      <span className="sf-working-label" role={announce ? "status" : undefined}>
        {label}
      </span>
      {since !== undefined && now !== undefined && (
        <span className="sf-working-time" aria-hidden="true">
          {clock(Math.max(0, Math.floor((now - since) / 1000)))}
        </span>
      )}
    </div>
  );
}
