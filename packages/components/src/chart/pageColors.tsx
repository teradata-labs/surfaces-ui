import { type ReactNode, createContext, createElement, useCallback, useContext, useEffect, useMemo, useState } from "react";

/** What one chart colours by category value: the values it draws, and the colours it fixes itself (a `values` map, `splitSlots`). */
export interface ColorReport {
  keys: string[];
  pins: Record<string, string>;
}

/**
 * The colour each value gets on a page where more than one chart draws it. A value one chart alone draws is left to
 * that chart. A value some chart pins keeps that colour in the others; the rest take, in sorted order, the lowest palette
 * colour that no value drawn beside them already has, so the values of one chart stay different while they last. Pure:
 * the same reports give the same colours whatever order the charts answered in.
 */
export function sharedColors(reports: readonly ColorReport[], palette: readonly string[]): Record<string, string> {
  const count = new Map<string, number>();
  for (const report of reports) for (const key of report.keys) count.set(key, (count.get(key) ?? 0) + 1);
  const shared = [...count].filter(([, n]) => n > 1).map(([key]) => key).sort();
  const ordered = [...reports].sort((a, b) => (a.keys.join("\n") < b.keys.join("\n") ? -1 : 1));
  const colors: Record<string, string> = {};
  for (const report of ordered) for (const key of shared) if (report.pins[key] && !colors[key]) colors[key] = report.pins[key]!;
  for (const key of shared) {
    if (colors[key] || palette.length === 0) continue;
    const used = new Set<string>();
    for (const report of reports) if (report.keys.includes(key)) for (const other of [...report.keys.map((o) => colors[o]), ...Object.values(report.pins)]) if (other) used.add(other);
    colors[key] = palette.find((colour) => !used.has(colour)) ?? palette[Object.keys(colors).length % palette.length]!;
  }
  return colors;
}

interface Registry {
  reports: ColorReport[];
  set(id: string, report: ColorReport | undefined): void;
}
const PageColorsContext = createContext<Registry | null>(null);

/**
 * Makes the charts inside one page agree on colour: a value (a cause, a region) that two of them draw in a series, a
 * slice, a bar or a flow has one colour in both, whatever each chart would have chosen alone. Each chart tells it what it
 * colours and what it already fixes; it hands back the rest. A chart outside one draws as it always did.
 */
export function PageColors({ children }: { children?: ReactNode }) {
  const [map, setMap] = useState<ReadonlyMap<string, ColorReport>>(new Map());
  const set = useCallback((id: string, report: ColorReport | undefined) => {
    setMap((was) => {
      if (JSON.stringify(was.get(id)) === JSON.stringify(report)) return was;
      const next = new Map(was);
      if (report) next.set(id, report);
      else next.delete(id);
      return next;
    });
  }, []);
  const value = useMemo(() => ({ reports: [...map.values()], set }), [map, set]);
  return createElement(PageColorsContext.Provider, { value }, children);
}

/**
 * Reports a chart's categories to the page it is on and returns the colours the page gives it for values it does not fix
 * itself (undefined with no page, or while no other chart draws the same value).
 */
export function usePageColors(id: string, report: ColorReport | undefined, palette: readonly string[]): Record<string, string> | undefined {
  const page = useContext(PageColorsContext);
  const set = page?.set;
  const key = JSON.stringify(report ?? null);
  useEffect(() => {
    if (!set) return;
    set(id, report);
    return () => set(id, undefined);
  }, [set, id, key]); // eslint-disable-line react-hooks/exhaustive-deps
  const reports = page?.reports;
  return useMemo(() => {
    if (!reports || !report) return undefined;
    const all = sharedColors(reports, palette);
    const mine = Object.fromEntries(report.keys.filter((value) => all[value] && !report.pins[value]).map((value) => [value, all[value]!]));
    return Object.keys(mine).length ? mine : undefined;
  }, [reports, key, palette]); // eslint-disable-line react-hooks/exhaustive-deps
}
