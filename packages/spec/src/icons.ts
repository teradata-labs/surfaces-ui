import { ICON_NAMES, type IconName } from "@surfaces-ui/icons";
import { z } from "zod";

/** A few names by category: what an agent is shown, and what a refusal falls back on. It does not grow with the set. */
export const ICON_SAMPLE = {
  actions: ["add", "edit", "remove", "search", "filter"],
  status: ["warning", "success"],
  content: ["person", "file"],
  data: ["database", "table", "measure", "pivot", "left-join"],
} as const satisfies Record<string, readonly IconName[]>;

/**
 * Words an agent is likely to try that no name holds, with the names they mean. Kept to the likeliest: the full list of
 * other words (`@surfaces-ui/icons/info`) is several times the size, and this is in every bundle that checks a surface.
 */
export const OTHER_WORDS =
  "trash:remove bin:remove delete:remove garbage:remove x:close cancel:close dismiss:close plus:add new:add create:add minus:subtract check:confirm,success tick:confirm done:confirm,success pencil:edit write:edit copy:duplicate clone:duplicate gear:settings cog:settings preferences:settings sliders:adjust funnel:filter find:search magnifier:search reload:refresh sync:refresh play:run ellipsis:more dots:more hamburger:menu " +
  "star:favorite heart:favorite,like sparkle:generate ai:generate,agent bot:agent robot:agent user:person account:person team:people group:people bell:notifications alarm:notifications alert:warning caution:warning exclamation:warning,error problem:error cross:failure question:help spinner:loading clock:time date:calendar eye:show padlock:lock security:shield password:key house:home arrow:back,forward,move-up,move-down chevron:next,expand,collapse,previous " +
  "up:move-up,trend down:move-down,decline increase:trend growth:trend decrease:decline globe:place location:place mail:send,chat message:chat document:file page:file picture:image photo:image paperclip:attach plug:plugin sun:light moon:dark chart:column-chart,line-chart,pie-chart,bar-chart,area-chart graph:line-chart,column-chart,flow bar:bar-chart,column-chart pie:pie-chart join:inner-join,left-join,full-join,anti-join " +
  "outer:full-join,left-join venn:inner-join,full-join sql:query,database db:database warehouse:database grid:table,grid-view row:rows field:column metric:measure sum:measure sigma:measure kpi:measure,gauge attribute:dimension lineage:lineage-upstream,lineage-downstream upstream:lineage-upstream downstream:lineage-downstream crosstab:pivot retention:cohort histogram:distribution pipeline:workflow dollar:money currency:money revenue:money cost:money price:money";
let others: Map<string, string[]> | undefined;

/**
 * The names closest to one that does not exist, best first: those meant by its words (`trash-2` is `remove`), then
 * those that share a word or its beginning with it.
 */
export function closestIcons(given: unknown): IconName[] {
  if (typeof given !== "string") return [];
  others ??= new Map(OTHER_WORDS.split(" ").map((entry) => { const [word, names] = entry.split(":"); return [word!, names!.split(",")]; }));
  // `trash-2`, `TrashIcon`, `fa-trash` and `gears` are all about their one plain word.
  const words = given.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase().split(/[^a-z]+/).filter((word) => word && word !== "icon").slice(0, 8);
  const score = new Map<string, number>();
  const give = (name: string, points: number) => score.set(name, (score.get(name) ?? 0) + points);
  for (const word of words) {
    const forms = [...new Set([word, word.replace(/s$/, "")])];
    for (const form of forms) others.get(form)?.forEach((name, at) => give(name, 9 - at));
    // What the word means joins the rest: `delete-user` is `remove-person`.
    const meant = forms.flatMap((form) => others?.get(form) ?? []);
    for (const name of ICON_NAMES) {
      const parts = name.split("-");
      if (parts.length > 1 && parts.some((part) => meant.includes(part))) give(name, 6 / parts.length + (words.length > 1 ? 3 : 0));
      if (parts.some((part) => forms.includes(part) || forms.includes(part.replace(/s$/, "")))) give(name, 12 / parts.length);
      else if (word.length > 3 && parts.some((part) => part.length > 3 && (part.startsWith(word) || word.startsWith(part)))) give(name, 4 / parts.length);
    }
  }
  return [...score].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name]) => name as IconName);
}

/**
 * An icon's name. Checked against every name in the set, and published as an enum in the JSON Schema, but written for
 * an agent as `icon name` with a short sample on Icon: an agent tries a plain word, and a refusal names the closest.
 */
export const iconName = z
  .enum(ICON_NAMES, {
    error: (issue) => {
      const close = closestIcons(issue.input);
      const some = () => Object.entries(ICON_SAMPLE).map(([group, names]) => `${group}: ${names.slice(0, 4).join(", ")}`).join("; ");
      const given = JSON.stringify(issue.input) ?? "nothing";
      return `There is no icon named ${given.length > 60 ? `${given.slice(0, 60)}…` : given}. ${close.length ? `Closest: ${close.join(", ")}.` : `Some there are: ${some()}.`}`;
    },
  })
  .meta({ "x-shape": "icon name" });

export type { IconName };
