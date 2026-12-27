import { type FilterSpec, textOfFilters, withTextFilter } from "@surfaces-ui/data";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import type { OnContext } from "../controls/context.js";
import { ControlIcon } from "../controls/ItemControls.js";
import { label as words } from "../locale/locale.js";

/** How long typing rests before the search is written to the list. */
export const SEARCH_DELAY_MS = 250;

export interface FilterSearchProps {
  /** What is searched, shown above the box: "Search by name". */
  label: string;
  /** The text column searched. One column: to search several, have the query make one of them (`name || ' ' || email AS search_text`). */
  column: string;
  /** The page's filter list. The box reads its text from it and writes it back beside the filters it does not own. */
  filters: FilterSpec[];
  /** The whole list as it now stands, after typing rests (and at once on Enter, on clear and on Escape). */
  onChange(filters: FilterSpec[]): void;
  placeholder?: string;
  /** Told what a person searched for, for an agent's next turn. */
  onContext?: OnContext;
  className?: string;
}

/**
 * A labelled search box over one text column. What is typed becomes a `contains` filter in the page's shared list
 * (case does not matter), a moment after typing rests; empty text takes the filter off. Every other filter in the
 * list is kept, so it works beside a `FilterBar` and the pickers. It reads its text from the list, so the page's data
 * model decides what it shows: a filter taken off elsewhere empties the box. Escape or the clear button empties it.
 */
export function FilterSearch({ label, column, filters, onChange, placeholder, onContext, className }: FilterSearchProps) {
  const id = useId();
  const held = textOfFilters(filters, column);
  const [text, setText] = useState(held);
  // What the timer and the keys use is what is true now, never what was true when they were set up.
  const latest = useRef({ filters, onChange, onContext, text, column, label });
  latest.current = { filters, onChange, onContext, text, column, label };
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // The list is the truth: a change made elsewhere replaces the text, but the list holding what was typed (less its
  // blank edges) leaves the box as it is.
  useEffect(() => {
    if (held === latest.current.text.trim()) return;
    clearTimeout(timer.current);
    setText(held);
  }, [held]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const write = (next: string) => {
    clearTimeout(timer.current);
    const now = latest.current;
    const list = withTextFilter(now.filters, now.column, next);
    if (textOfFilters(list, now.column) === textOfFilters(now.filters, now.column)) return;
    now.onChange(list);
    const asked = next.trim();
    now.onContext?.({ kind: "filter.changed", summary: asked ? `Searched ${now.label} for "${asked}"` : `Cleared the search of ${now.label}`, subject: { label: now.label, column: now.column, text: asked } });
  };
  const type = (next: string) => {
    latest.current.text = next;
    setText(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => write(next), SEARCH_DELAY_MS);
  };
  const clear = () => {
    latest.current.text = "";
    setText("");
    write("");
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      write(text);
    } else if (event.key === "Escape" && text !== "") {
      event.preventDefault();
      clear();
    }
  };

  return (
    <div className={["sf-fieldbox", "sf-filter-search", className].filter(Boolean).join(" ")} data-kind="search">
      <label className="sf-fieldbox-label" htmlFor={id}>
        {label}
      </label>
      <div className="sf-filter-search-box">
        <input id={id} type="search" className="sf-input" autoComplete="off" spellCheck={false} placeholder={placeholder} value={text} onChange={(event) => type(event.target.value)} onKeyDown={onKeyDown} onBlur={() => write(text)} />
        {text !== "" && (
          <button type="button" className="sf-filter-search-clear" aria-label={words("filter.clearSearch", { label })} onClick={clear}>
            <ControlIcon icon="close" />
          </button>
        )}
      </div>
    </div>
  );
}
