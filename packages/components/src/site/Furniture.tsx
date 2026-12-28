import { type ReactNode, createElement, useContext } from "react";
import { ThemeContext } from "../theme/ThemeProvider.js";

/**
 * A page's furniture: what opens it and what opens each part of it. These are the pieces that make a page of data
 * read as a newspaper, a poster or a log sheet, drawn in a few named layouts so that an agent's surface can have
 * them too. A page that wants furniture of its own writes its own HTML; these are the tested few.
 */

/** The layouts furniture is drawn in: `plain`, and one for each built-in look. */
export const FURNITURE_LAYOUTS = ["plain", "broadsheet", "swiss", "zine", "atlas", "logbook"] as const;
export type FurnitureLayout = (typeof FURNITURE_LAYOUTS)[number];

/** The layout that goes with the theme in force: a built-in look's own, and `plain` under any other theme. */
export function useFurnitureLayout(given?: FurnitureLayout): FurnitureLayout {
  const name = useContext(ThemeContext)?.theme.name.toLowerCase();
  if (given) return given;
  return FURNITURE_LAYOUTS.find((layout) => layout === name) ?? "plain";
}

type Level = 1 | 2 | 3 | 4;

export interface MastheadProps {
  /** The page's name, in the theme's display face. */
  title: ReactNode;
  /** A short line over the title: the publication, the series, the edition. */
  kicker?: ReactNode;
  /** A sentence or two under the title that says what the page shows. */
  standfirst?: ReactNode;
  /** Short facts set in a row under the rest: a date, a source, an issue number. */
  meta?: readonly ReactNode[];
  /** How it is drawn. Defaults to the look in force, or `plain`. */
  layout?: FurnitureLayout;
  /** The title's heading level. Defaults to 1. */
  level?: Level;
  className?: string;
}

/** What opens a page: a kicker, a title, a standfirst and a line of facts, in the layout of a look. */
export function Masthead({ title, kicker, standfirst, meta, layout, level = 1, className }: MastheadProps) {
  const drawn = useFurnitureLayout(layout);
  return (
    <header className={["sf-masthead", className].filter(Boolean).join(" ")} data-layout={drawn}>
      {kicker != null && <p className="sf-masthead-kicker">{kicker}</p>}
      {createElement(`h${level}`, { className: "sf-masthead-title" }, title)}
      {standfirst != null && <p className="sf-masthead-standfirst">{standfirst}</p>}
      {meta != null && meta.length > 0 && (
        <ul className="sf-masthead-meta">
          {meta.map((fact, index) => (
            <li key={index}>{fact}</li>
          ))}
        </ul>
      )}
    </header>
  );
}

export interface SectionHeadProps {
  /** The section's heading, in the theme's display face. */
  title: ReactNode;
  /** A number or a short label set with the heading: "02", "Plate IV", "Markets". */
  label?: ReactNode;
  /** A line under the heading. */
  caption?: ReactNode;
  /** How it is drawn. Defaults to the look in force, or `plain`. */
  layout?: FurnitureLayout;
  /** The heading's level. Defaults to 2. */
  level?: Level;
  className?: string;
}

/** What opens a part of a page: a label, a heading and a caption, in the layout of a look. */
export function SectionHead({ title, label, caption, layout, level = 2, className }: SectionHeadProps) {
  const drawn = useFurnitureLayout(layout);
  return (
    <div className={["sf-section-head", className].filter(Boolean).join(" ")} data-layout={drawn}>
      {createElement(
        `h${level}`,
        { className: "sf-section-head-title" },
        label != null && <span className="sf-section-head-label">{label} </span>,
        title,
      )}
      {caption != null && <p className="sf-section-head-caption">{caption}</p>}
    </div>
  );
}
