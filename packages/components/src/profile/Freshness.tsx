import type { ReactNode } from "react";
import { AvatarGroup, type AvatarPerson } from "../controls/Avatar.js";
import { dateFormat, getLocale, label as text } from "../locale/locale.js";

export type FreshnessState = "fresh" | "late" | "stale" | "unknown";

const UNIT_MS = { m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000 } as const;

/** A span such as "15m", "6h", "1d" or "2w" in milliseconds; undefined for anything else. */
export function spanMs(span: string | undefined): number | undefined {
  const match = /^(\d+)\s*([mhdw])$/.exec(span?.trim() ?? "");
  return match ? Number(match[1]) * UNIT_MS[match[2] as keyof typeof UNIT_MS] : undefined;
}

/**
 * Whether data is as new as it should be: fresh within the time it is expected in, late up to twice that, stale
 * beyond. With no time it was updated, or none it is expected in, there is nothing to judge: "unknown".
 */
export function freshnessState(updatedAt: string | number | Date | undefined, expectedEvery: string | undefined, now: Date = new Date()): FreshnessState {
  const at = updatedAt === undefined ? NaN : new Date(updatedAt).getTime();
  const span = spanMs(expectedEvery);
  if (!Number.isFinite(at) || span === undefined) return "unknown";
  const age = now.getTime() - at;
  return age <= span ? "fresh" : age <= span * 2 ? "late" : "stale";
}

/** How long ago a time was, in the reader's language: "3 hours ago", "yesterday". */
export function agoText(at: string | number | Date, now: Date = new Date()): string {
  const seconds = (new Date(at).getTime() - now.getTime()) / 1000;
  const format = new Intl.RelativeTimeFormat(getLocale(), { numeric: "auto" });
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [["year", 31_536_000], ["month", 2_592_000], ["week", 604_800], ["day", 86_400], ["hour", 3_600], ["minute", 60]];
  for (const [unit, size] of steps) if (Math.abs(seconds) >= size) return format.format(Math.round(seconds / size), unit);
  return format.format(0, "minute");
}

export interface DataFreshnessProps {
  /** When the data was last updated: an ISO time, a number of milliseconds or a Date. */
  updatedAt?: string | number | Date;
  /** How often it is meant to arrive: "15m", "6h", "1d", "2w". With it the line says whether the data is on time. */
  expectedEvery?: string;
  /** Who answers for the data. Drawn as avatars, each named. */
  owners?: AvatarPerson[];
  /** Where it comes from, in a few words: "Nightly load from billing". */
  source?: ReactNode;
  /** Anything else for the line: a certification badge, a link to the pipeline. */
  children?: ReactNode;
  /** The time to judge against. Defaults to now. */
  now?: Date;
  /** "line" (default) sits under a title; "card" stands alone with a border. */
  variant?: "line" | "card";
  className?: string;
}

/**
 * When data was last updated, whether that is on time, and who answers for it: the line that goes under a
 * dataset's or a dashboard's title. It takes what a host knows as plain props and asks no backend.
 */
export function DataFreshness(props: DataFreshnessProps) {
  const { updatedAt, expectedEvery, owners, source, now = new Date(), variant = "line" } = props;
  const state = freshnessState(updatedAt, expectedEvery, now);
  const known = updatedAt !== undefined && Number.isFinite(new Date(updatedAt).getTime());
  return (
    <div className={["sf-freshness", props.className].filter(Boolean).join(" ")} data-variant={variant} data-state={state}>
      <span className="sf-freshness-when">
        {/* A shape for each state, and the state in words beside it. */}
        <span className="sf-freshness-mark" aria-hidden="true" />
        {known ? (
          <>
            {text("freshness.updated")}{" "}
            <time dateTime={new Date(updatedAt).toISOString()} title={dateFormat({ dateStyle: "medium", timeStyle: "short" }).format(new Date(updatedAt))}>
              {agoText(updatedAt, now)}
            </time>
          </>
        ) : (
          text("freshness.never")
        )}
        {state !== "unknown" && <span className="sf-freshness-state"> · {text(`freshness.${state}`, { every: expectedEvery ?? "" })}</span>}
      </span>
      {source && <span className="sf-freshness-source">{source}</span>}
      {owners && owners.length > 0 && (
        <span className="sf-freshness-owners">
          <AvatarGroup label={text("freshness.owners")} people={owners} size="sm" max={3} />
          <span>{owners.length === 1 ? owners[0]!.name : text("freshness.ownerCount", { name: owners[0]!.name, count: owners.length - 1 })}</span>
        </span>
      )}
      {props.children}
    </div>
  );
}
