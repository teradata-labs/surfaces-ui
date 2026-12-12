import { type MouseEvent, type ReactNode, type RefObject, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ControlIcon } from "../controls/ItemControls.js";

export interface SideNavItem {
  id: string;
  label: string;
  /** Where the item goes. Without one the item is a button and only `onSelect` is called. */
  href?: string;
  /** A picture before the label: an icon from `@surfaces-ui/icons`. Never read aloud; the label names the item. */
  icon?: ReactNode;
  /** How many things wait for a person there. Shown beside the label, and on the icon while the navigation is folded. */
  count?: number;
  /** What the count is of, said after the number for assistive technology: "runs waiting". */
  countOf?: string;
}

export interface SideNavGroup {
  /** A heading over the group's items. */
  label?: string;
  items: SideNavItem[];
}

export interface SideNavProps {
  /** What the navigation is for, for assistive technology: "Playground". */
  label: string;
  groups: SideNavGroup[];
  /** The id of the item for the page being shown. */
  current?: string;
  /**
   * Told which item was chosen, with the click on it. A host that routes in place calls `event.preventDefault()` for
   * an item with an `href`, so the browser does not load the address; a click meant for a new tab is left alone.
   */
  onSelect?(id: string, event: MouseEvent<HTMLElement>): void;
  /**
   * Whether the navigation stays open beside the page. Not pinned, it is a strip of icons that opens over the page
   * under a pointer or the keyboard. Give it with `onPinnedChange` to hold it yourself.
   */
  pinned?: boolean;
  /** Whether it starts pinned when it holds the state itself. Defaults to true. */
  defaultPinned?: boolean;
  onPinnedChange?(pinned: boolean): void;
  /** Shown above the items while the navigation is open: a name, a status, a picker. */
  header?: ReactNode;
  /** A picture for the head of the strip, beside `header`: a logo. Without one, and with a `header`, the first letter of `label`. */
  mark?: ReactNode;
  /** Items at the foot, apart from the groups: Settings, Help. */
  footerItems?: SideNavItem[];
  /** Shown below the items while the navigation is open. */
  footer?: ReactNode;
  className?: string;
}

/** Below this width the navigation is always the strip: docked beside a phone's page it would leave the page no room. */
export const SIDENAV_NARROW = "(max-width: 40rem)";

const narrowQuery = () => (typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(SIDENAV_NARROW) : undefined);

/** The width, in rem, under which whatever holds the navigation is too narrow to dock it beside the page. */
const NARROW_REM = 40;

/** Long enough that a pointer on its way past does not open it, and that one that slips off does not lose it. */
export const SIDENAV_OPEN_AFTER = 90;
export const SIDENAV_CLOSE_AFTER = 220;

/** What holds the navigation when it is drawn inside a region that answers to its own size (a surface, a result). */
const holderOf = (element: Element | null) => element?.closest(".sf-container") ?? undefined;

/** True when the window, or the region the navigation is drawn in, is too narrow to dock it. Known before the first paint. */
function useNarrow(root: RefObject<HTMLElement | null>): boolean {
  const [narrow, setNarrow] = useState(() => narrowQuery()?.matches ?? false);
  const [tight, setTight] = useState(false);
  useEffect(() => {
    const query = narrowQuery();
    if (!query) return;
    const change = () => setNarrow(query.matches);
    change();
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);
  // Measured before the first paint, so a navigation in a narrow region is never drawn docked and then folded.
  useLayoutEffect(() => {
    const holder = holderOf(root.current);
    if (!holder) return;
    const measure = () => {
      const width = holder.getBoundingClientRect().width;
      const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      // A holder that is not laid out says nothing.
      setTight(width > 0 && width < NARROW_REM * rem);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(holder);
    return () => observer.disconnect();
  }, [root]);
  return narrow || tight;
}

/** "Site navigation" for "Site", and "Main navigation" left as it is: a label that already says so is not said twice. */
export const navigationName = (label: string) => (/\bnavigation\s*$/i.test(label) ? label.trim() : `${label.trim()} navigation`);

/** Whether focus got there by keyboard. A browser that cannot say is taken to mean yes, so the navigation still opens. */
function focusVisible(element: Element): boolean {
  try {
    return element.matches(":focus-visible");
  } catch {
    return true;
  }
}

/**
 * Side navigation that gets out of the way without going away. Pinned, it is open beside the page. Not pinned, it is
 * a strip of icons: a mouse over it, or the keyboard in it, opens it over the page, which does not move, and it folds
 * again when the pointer leaves, on Escape, or on a press anywhere else. "Keep open" at its foot pins it and
 * "Collapse" folds it. No icon moves between the two, and the labels stay in the page while folded, so every item
 * keeps its name for a screen reader. Where the window, or the region it is drawn in, is under 40rem wide
 * (`SIDENAV_NARROW`) it is always the strip, and the foot button opens it for as long as it is needed. It is never
 * laid over the window: open, it covers only what is beside it, so inside a region it stays inside that region.
 */
export function SideNav({ label, groups, current, onSelect, pinned: given, defaultPinned = true, onPinnedChange, header, mark, footerItems = [], footer, className }: SideNavProps) {
  const id = useId();
  const [kept, setKept] = useState(defaultPinned);
  const root = useRef<HTMLDivElement>(null);
  const narrow = useNarrow(root);
  // On a narrow screen it is the strip whatever was chosen; the choice comes back on a wider one.
  const pinned = (given ?? kept) && !narrow;
  const [peeking, setPeeking] = useState(false);
  const open = pinned || peeking;
  const over = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const soon = (next: boolean, after: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setPeeking(next), after);
  };
  const now = (next: boolean) => {
    clearTimeout(timer.current);
    setPeeking(next);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  // Nothing moves until it has been drawn once: a navigation that starts folded is not seen folding.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  // Open over the page, it goes away on Escape and on a press anywhere else.
  useEffect(() => {
    if (!peeking) return;
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") now(false);
    };
    const press = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) now(false);
    };
    window.addEventListener("keydown", key);
    window.addEventListener("pointerdown", press);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("pointerdown", press);
    };
  }, [peeking]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = () => {
    if (narrow) return now(!peeking);
    const next = !pinned;
    setKept(next);
    now(false);
    onPinnedChange?.(next);
  };
  const choose = (item: string, event: MouseEvent<HTMLElement>) => {
    onSelect?.(item, event);
    // Chosen by key or by touch there is no pointer to move away, so it folds by itself. On a narrow screen it covers
    // most of the page it has just opened, so it folds there under a mouse too.
    if (!over.current || narrow) now(false);
  };
  const row = (item: SideNavItem) => {
    const inside = (
      <>
        <span className="sf-sidenav-icon" data-letter={item.icon ? undefined : ""} aria-hidden="true">
          {item.icon ?? ([...item.label.trim()][0] ?? "?").toUpperCase()}
        </span>
        <span className="sf-sidenav-text">{item.label}</span>
        {/* The space is for the item's name, read aloud: "Chat 3 replies waiting". */}
        {!!item.count && " "}
        {!!item.count && (
          <span className="sf-sidenav-count">
            {item.count}
            {item.countOf && " "}
            {item.countOf && <span className="sf-visually-hidden">{item.countOf}</span>}
          </span>
        )}
      </>
    );
    return (
      <li key={item.id}>
        {item.href ? (
          <a className="sf-sidenav-item" href={item.href} aria-current={item.id === current ? "page" : undefined} onClick={(event) => choose(item.id, event)}>
            {inside}
          </a>
        ) : (
          <button type="button" className="sf-sidenav-item" aria-current={item.id === current ? "page" : undefined} onClick={(event) => choose(item.id, event)}>
            {inside}
          </button>
        )}
      </li>
    );
  };
  const toggleText = narrow ? (open ? "Close navigation" : "Open navigation") : pinned ? "Collapse" : "Keep open";

  return (
    <div
      ref={root}
      className={`sf-sidenav${className ? ` ${className}` : ""}`}
      data-pinned={pinned}
      data-open={open || undefined}
      data-narrow={narrow || undefined}
      data-ready={ready || undefined}
      onPointerEnter={(event) => {
        // A finger is not a pointer resting over it.
        if (event.pointerType === "touch") return;
        over.current = true;
        soon(true, SIDENAV_OPEN_AFTER);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "touch") return;
        over.current = false;
        soon(false, SIDENAV_CLOSE_AFTER);
      }}
      onFocus={(event) => {
        if (focusVisible(event.target)) now(true);
      }}
      onBlur={(event) => {
        if (!over.current && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) now(false);
      }}
    >
      <div id={`${id}-panel`} className="sf-sidenav-panel">
        {(header || mark) && (
          <div className="sf-sidenav-head">
            <span className="sf-sidenav-icon" data-letter={mark ? undefined : ""} aria-hidden="true">
              {mark ?? ([...label.trim()][0] ?? "?").toUpperCase()}
            </span>
            {header && <div className="sf-sidenav-header">{header}</div>}
          </div>
        )}
        <nav className="sf-sidenav-nav" aria-label={label}>
          {groups.map((group, g) => (
            <section key={group.label ?? g} className="sf-sidenav-group" aria-labelledby={group.label ? `${id}-group-${g}` : undefined}>
              {group.label && (
                <h2 id={`${id}-group-${g}`} className="sf-sidenav-group-label">
                  <span className="sf-sidenav-text">{group.label}</span>
                </h2>
              )}
              <ul>{group.items.map(row)}</ul>
            </section>
          ))}
          {footerItems.length > 0 && <ul className="sf-sidenav-foot">{footerItems.map(row)}</ul>}
        </nav>
        {footer && <div className="sf-sidenav-footer">{footer}</div>}
        <button type="button" className="sf-sidenav-item sf-sidenav-toggle" aria-expanded={narrow ? open : pinned} aria-controls={`${id}-panel`} onClick={toggle}>
          <span className="sf-sidenav-icon" aria-hidden="true">
            <ControlIcon icon={narrow ? (open ? "close" : "menu") : pinned ? "fold" : "unfold"} />
          </span>
          <span className="sf-sidenav-text">{toggleText}</span>
        </button>
      </div>
    </div>
  );
}
