import type { IconGroup } from "./groups.js";
import { ICON_INFO } from "./info.js";
import { ICON_NAMES, type IconName } from "./names.js";

/** What each category is called on screen. */
export const ICON_GROUP_LABELS: Record<IconGroup, string> = {
  actions: "Actions",
  navigation: "Getting around",
  status: "Status and safety",
  people: "People and conversation",
  content: "Content and text",
  data: "Data and analytics",
};

export interface IconSearch {
  /** Words, each of which must start a word of the name, meaning, category or other words. */
  text?: string;
  group?: IconGroup;
  source?: "lucide" | "surfaces";
}

const split = (text: string) => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/** How well one word of a search fits an icon: 0 the name itself, up to 4 its category, and undefined for not at all. */
function fit(word: string, name: IconName): number | undefined {
  const { meaning, words, group } = ICON_INFO[name];
  const named = split(name);
  if (named.includes(word)) return 0;
  if (split(words).includes(word)) return 1;
  if (named.some((part) => part.startsWith(word))) return 2;
  if (split(`${words} ${meaning}`).some((part) => part.startsWith(word))) return 3;
  if (split(ICON_GROUP_LABELS[group]).some((part) => part.startsWith(word))) return 4;
  return undefined;
}

/** The icons a search finds, best first: "bin" finds `remove`, "sql join" finds the joins. With no words, all in order. */
export function searchIcons({ text = "", group, source }: IconSearch): IconName[] {
  const wanted = split(text);
  // Search words written with a separator of their own ("left-join") are also the name itself.
  const whole = wanted.join("-");
  return ICON_NAMES.filter((name) => (!group || ICON_INFO[name].group === group) && (!source || ICON_INFO[name].source === source))
    .flatMap((name) => {
      const fits = wanted.map((word) => fit(word, name));
      return fits.some((one) => one === undefined) ? [] : [{ name, rank: name === whole ? -1 : fits.reduce<number>((sum, one) => sum + one!, 0) }];
    })
    .sort((a, b) => a.rank - b.rank)
    .map(({ name }) => name);
}
