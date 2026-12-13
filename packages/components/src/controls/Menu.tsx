import { type KeyboardEvent, type ReactNode, useId, useRef, useState } from "react";
import { Popover } from "./Popover.js";

export interface MenuButtonProps {
  /** What the button says and the menu's name: "Sort", "More actions for Ana". */
  label: string;
  /** A few words after the label saying what is chosen now: "Newest first". */
  summary?: ReactNode;
  /** A picture before the label: an icon from `@surfaces-ui/icons`. */
  icon?: ReactNode;
  /** Draw only the icon (a "more" button at the end of a row); the label is still its name and tooltip. */
  iconOnly?: boolean;
  /** No fill until pointed at. */
  quiet?: boolean;
  /** Line the menu up with the button's start edge (the default) or its end edge. */
  align?: "start" | "end";
  /** The menu's entries: `MenuOption`s, in `MenuGroup`s where they fall into kinds. Given `close`, for an entry of its own that should close the menu. */
  children: ReactNode | ((close: () => void) => ReactNode);
  disabled?: boolean;
  className?: string;
}

const ITEMS = ".sf-menu-item:not(:disabled)";

/**
 * A button that opens a short list of things to do or choose: a row's other actions, a sort order, a filter's
 * check list. Built on `Popover`, so it stays inside the window and above whatever would clip it. Down and Up move
 * between entries, Home and End go to the first and last, Escape closes and gives focus back to the button, and
 * choosing an entry closes it (an entry with `keepOpen`, a check box in a list of several, does not). For the menu of
 * a right click use `useContextMenu`.
 */
export function MenuButton({ label, summary, icon, iconOnly, quiet, align, children, disabled, className }: MenuButtonProps) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const close = () => {
    setOpen(false);
    box.current?.querySelector<HTMLElement>(".sf-popover-button")?.focus();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLSpanElement>) => {
    if (!open) return;
    const items = Array.from(box.current?.querySelectorAll<HTMLElement>(ITEMS) ?? []);
    if (items.length === 0) return;
    const at = items.indexOf(document.activeElement as HTMLElement);
    const to = event.key === "ArrowDown" ? (at + 1) % items.length : event.key === "ArrowUp" ? (at <= 0 ? items.length - 1 : at - 1) : event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : -1;
    if (to < 0) return;
    event.preventDefault();
    items[to]?.focus();
  };
  return (
    <span
      ref={box}
      className={["sf-menu-button", className].filter(Boolean).join(" ")}
      onKeyDown={onKeyDown}
      onClick={(event) => {
        // A chosen entry closes the menu, unless it asks to stay (a check list).
        const item = (event.target as HTMLElement).closest<HTMLElement>(".sf-menu-item");
        if (item && !item.dataset.keepOpen) close();
      }}
    >
      <Popover label={label} summary={summary} icon={icon} iconOnly={iconOnly} quiet={quiet} align={align} disabled={disabled} open={open} onOpenChange={setOpen} panelClassName="sf-menu-panel">
        {typeof children === "function" ? children(close) : children}
      </Popover>
    </span>
  );
}

export interface MenuOptionProps {
  children: ReactNode;
  /** A quieter line under the entry: what it does, or its shortcut. */
  detail?: ReactNode;
  /** A picture before the words. */
  icon?: ReactNode;
  onSelect(): void;
  /** "radio": one of a group is chosen. "checkbox": on or off by itself. Give `checked` with either. */
  role?: "radio" | "checkbox";
  checked?: boolean;
  /** Something that takes away: drawn in the danger colour. Still confirm it (`useConfirm`) or offer Undo. */
  danger?: boolean;
  /** Leave the menu open after this entry is chosen: a check box among several a person will set together. */
  keepOpen?: boolean;
  disabled?: boolean;
}

/** One entry of a `MenuButton`: something to do, or with `role` and `checked` a choice. */
export function MenuOption({ children, detail, icon, onSelect, role, checked, danger, keepOpen, disabled }: MenuOptionProps) {
  return (
    <button type="button" className="sf-menu-item sf-menu-entry" role={role} aria-checked={role ? !!checked : undefined} data-danger={danger || undefined} data-keep-open={keepOpen || undefined} disabled={disabled} onClick={onSelect}>
      {role && (
        <span className="sf-menu-mark" aria-hidden="true">
          {checked && (
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3.5 8.5l3 3 6-7" />
            </svg>
          )}
        </span>
      )}
      {icon && (
        <span className="sf-btn-icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <span className="sf-menu-text">
        {children}
        {detail && <span className="sf-menu-detail">{detail}</span>}
      </span>
    </button>
  );
}

/** Entries of one kind under a heading: "Sort by", "Show". */
export function MenuGroup({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  return (
    <div className="sf-menu-group" role="group" aria-labelledby={id}>
      <p id={id} className="sf-menu-heading">
        {label}
      </p>
      {children}
    </div>
  );
}
