import { createElement, type CSSProperties, type SVGProps } from "react";
import type { IconDrawing } from "./drawing.js";
import { ICON_NAMES, type IconName } from "./names.js";

/**
 * The weight of every line, in units of the 24 by 24 grid: what `--sf-icon-stroke` is where no theme sets it. Lucide
 * draws at 2 by default, which is heavier than the text beside it; both sources are drawn at this instead.
 */
export const ICON_STROKE = 1.6;

/**
 * What every outline icon shares, as props for its `svg`: the grid, the round caps and joins, the text colour and the
 * one line weight. For a drawing that is not in the set (a host's own) but has to sit beside it.
 */
export const iconFrame = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  // The attribute is for where there is no style sheet or inline styles are refused; the style follows the theme.
  strokeWidth: ICON_STROKE,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  style: { strokeWidth: `var(--sf-icon-stroke, ${ICON_STROKE})` } as CSSProperties,
  focusable: "false",
} as const;

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, "children" | "name"> {
  /** The drawing: `import { undoIcon } from "@surfaces-ui/icons"`, or `ICONS[name]` from `@surfaces-ui/icons/all`. */
  icon: IconDrawing;
  /** Width and height, as a number of pixels or any CSS length. Follows the text beside it by default. */
  size?: number | string;
  /** What it means, where nothing beside it says so. Left out, the icon is decoration and hidden from assistive technology. */
  label?: string;
}

/** Draws one icon from the set, in the text colour and at the theme's line weight. */
export function Icon({ icon, size = "1.2em", label, style, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      {...iconFrame}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
      data-icon={icon.name}
      {...rest}
      style={{ ...iconFrame.style, ...style }}
    >
      {icon.nodes.map(([tag, attributes], index) => createElement(tag, { ...attributes, key: index }))}
    </svg>
  );
}

const names: ReadonlySet<string> = /* @__PURE__ */ new Set(ICON_NAMES);

/** Whether a piece of text names an icon in the set. A name from outside (an agent, a saved page) is checked with this. */
export const isIconName = (name: unknown): name is IconName => typeof name === "string" && names.has(name);
