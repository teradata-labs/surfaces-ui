import { type RefObject, useId, useLayoutEffect, useRef } from "react";

/** One choice of a `SegmentedControl`. */
export interface SegmentedOption<T extends string = string> {
  value: T;
  label: string;
  /** Shown greyed and still reachable, for a choice that makes no sense right now. */
  disabled?: boolean;
}

export interface SegmentedControlProps<T extends string = string> {
  /** What is being chosen, for assistive technology: "Mode", "Preview mode". */
  label: string;
  /**
   * The choices, in order. Two to eight; they share the width equally and one thumb slides between them. Where the bar
   * is too narrow for that (five names on a phone), each segment is as wide as its label needs and the bar scrolls
   * sideways, keeping the chosen one in sight.
   */
  options: readonly SegmentedOption<T>[];
  /** The chosen option's value. */
  value: T;
  onChange(value: T): void;
  /** "content" (the default) is as wide as its options need; "fill" takes its parent's width. */
  fit?: "content" | "fill";
  /** The radio group's name, when a form reads it. Made up otherwise. */
  name?: string;
  className?: string;
}

/**
 * What a bar of segments that may scroll needs once it is laid out: the thumb placed from the chosen segment's own
 * box, the edge that has more past it marked (`data-more`), and the chosen segment kept in sight. Shared by
 * `SegmentedControl` and `Tabs`; the bar's children are its `.sf-segment`s, the chosen one marked `data-checked`.
 */
export function useSegmentedBar(bar: RefObject<HTMLElement | null>, chosen: string, labels: string): void {
  // The thumb is placed from the chosen segment's own box, so it stays under its label when the segments are not
  // equal shares (a bar that scrolls). Until this has run, and where there is no layout, the stylesheet places it
  // from the count and the index.
  useLayoutEffect(() => {
    const element = bar.current;
    if (!element) return;
    const edges = () => {
      const start = element.scrollLeft > 1;
      const end = element.scrollLeft + element.clientWidth < element.scrollWidth - 1;
      if (start || end) element.dataset.more = start && end ? "both" : start ? "start" : "end";
      else delete element.dataset.more;
    };
    const place = () => {
      const chosen = element.querySelector<HTMLElement>(":scope > .sf-segment[data-checked]");
      if (!chosen || chosen.offsetWidth === 0) {
        delete element.dataset.measured;
        return;
      }
      element.style.setProperty("--sf-thumb-start", `${chosen.offsetLeft}px`);
      element.style.setProperty("--sf-thumb-size", `${chosen.offsetWidth}px`);
      element.dataset.measured = "";
      edges();
    };
    place();
    // Bring the chosen segment into sight inside the bar, without moving the page as scrollIntoView would.
    const chosen = element.querySelector<HTMLElement>(":scope > .sf-segment[data-checked]");
    if (chosen && element.scrollWidth > element.clientWidth) {
      const peek = chosen.offsetWidth / 2;
      if (chosen.offsetLeft - peek < element.scrollLeft) element.scrollLeft = chosen.offsetLeft - peek;
      else if (chosen.offsetLeft + chosen.offsetWidth + peek > element.scrollLeft + element.clientWidth) element.scrollLeft = chosen.offsetLeft + chosen.offsetWidth + peek - element.clientWidth;
    }
    element.addEventListener("scroll", edges, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(place);
    observer?.observe(element);
    for (const segment of element.children) observer?.observe(segment);
    return () => {
      element.removeEventListener("scroll", edges);
      observer?.disconnect();
    };
  }, [bar, chosen, labels]);
}

/**
 * A few equal choices of which exactly one holds, as one bar: build or view, chart or table, light or dark. A radio
 * group, so one tab stop with the arrow keys moving the choice; the chosen segment is a thumb that slides between
 * them. Use it for switching what is shown in place; for actions, use buttons.
 */
export function SegmentedControl<T extends string = string>(props: SegmentedControlProps<T>) {
  const { label, options, value, onChange, fit = "content", className } = props;
  const made = useId();
  const name = props.name ?? made;
  const bar = useRef<HTMLDivElement>(null);
  const labels = options.map((option) => option.label).join("\n");

  useSegmentedBar(bar, value, labels);

  return (
    <div ref={bar} className={["sf-segmented", "sf-segmented-control", className].filter(Boolean).join(" ")} data-fit={fit} role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <label key={option.value} className="sf-segment" data-checked={option.value === value || undefined} data-disabled={option.disabled || undefined}>
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={option.value === value}
            aria-disabled={option.disabled || undefined}
            onChange={() => {
              if (!option.disabled) onChange(option.value);
            }}
          />
          {option.label}
        </label>
      ))}
    </div>
  );
}
