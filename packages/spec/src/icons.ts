import { ICON_NAMES, type IconName } from "@surfaces-ui/icons";
import { ICON_GROUPS } from "@surfaces-ui/icons/groups";
import { z } from "zod";

/** Names that share a word with one that does not exist: `undo-2` is close to `undo`. */
function near(given: unknown): string[] {
  const parts = String(given).toLowerCase().split(/[^a-z]+/).filter((part) => part.length > 2);
  return ICON_NAMES.filter((name) => name.split("-").some((own) => parts.includes(own))).slice(0, 5);
}

/**
 * An icon's name. Checked against every name in the set, and published as an enum in the JSON Schema, but written for
 * an agent as `icon name`: the names are listed once, by category, on Icon's `name`, and not again wherever
 * another prop takes one.
 */
export const iconName = z
  .enum(ICON_NAMES, {
    error: (issue) => {
      const close = near(issue.input);
      return `There is no icon named ${JSON.stringify(issue.input)}.${close.length ? ` Close to it: ${close.join(", ")}.` : " Use a name listed for Icon."}`;
    },
  })
  .meta({ "x-shape": "icon name" });

export type { IconName };

/** Every name by category, as an agent reads them. */
export const ICON_NAME_LIST = Object.entries(ICON_GROUPS)
  .map(([group, names]) => `${group}: ${names.join(" ")}`)
  .join("; ");
