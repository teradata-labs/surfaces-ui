import type { MouseEvent, ReactNode } from "react";
import { label as text } from "../locale/locale.js";
import { MenuButton, MenuOption } from "./Menu.js";

/** Another place at a crumb's level: a sibling schema, another table of the same schema. */
export interface BreadcrumbOption {
  value: string;
  label: string;
  /** A quieter line under the label: a row count, a description. */
  detail?: string;
  disabled?: boolean;
}

/** One level of the path. */
export interface BreadcrumbItem {
  id: string;
  label: string;
  /** Where the crumb goes. Without it the crumb is a button and only `onNavigate` hears of it. */
  href?: string;
  /** A picture before the label: an icon from `@surfaces-ui/icons`. */
  icon?: ReactNode;
  /** The other places at this level. With them the crumb gains a menu to switch between them. */
  options?: BreadcrumbOption[];
  /** Which of `options` this crumb is. */
  value?: string;
  /** The level cannot be gone back to (no access, nothing to show there): its label is plain text, not a link. */
  disabled?: boolean;
}

export interface BreadcrumbsProps {
  /** The path's name for assistive technology. Defaults to "Breadcrumb". */
  label?: string;
  /** The path, from the top level to where the person is. The last is the page they are on. */
  items: BreadcrumbItem[];
  /**
   * A crumb was pressed. Call `event.preventDefault()` to move without loading the page. A level with no `href` is
   * a button only when this is given; with neither there is nowhere to go, and its label is plain text.
   */
  onNavigate?(item: BreadcrumbItem, event: MouseEvent<HTMLElement>): void;
  /** A place was chosen from a crumb's menu. */
  onPick?(item: BreadcrumbItem, option: BreadcrumbOption): void;
  /** The most crumbs drawn. A longer path keeps its first and its last ones and folds the middle into a menu. */
  maxItems?: number;
  className?: string;
}

const Caret = () => (
  <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 6l4 4 4-4" />
  </svg>
);

const Dots = () => (
  <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor">
    <circle cx="3" cy="8" r="1.4" />
    <circle cx="8" cy="8" r="1.4" />
    <circle cx="13" cy="8" r="1.4" />
  </svg>
);

/** Which crumbs are drawn and which fold away: the first, then the last `max - 1`. */
export function foldBreadcrumbs<T>(items: T[], max?: number): { head: T[]; hidden: T[]; tail: T[] } {
  if (max === undefined || max < 2 || items.length <= max) return { head: items, hidden: [], tail: [] };
  return { head: items.slice(0, 1), hidden: items.slice(1, items.length - (max - 1)), tail: items.slice(items.length - (max - 1)) };
}

/**
 * Where a person is, as the path that leads there: source, schema, table. Each level above is a way back, and a
 * level given `options` also opens a menu of its siblings, so a person moves sideways (to another schema, another
 * table) without going up first. A `nav` holding an ordered list; the last crumb is the current page
 * (`aria-current="page"`) and is not a link. A path longer than `maxItems` folds its middle into a menu.
 */
export function Breadcrumbs({ label, items, onNavigate, onPick, maxItems, className }: BreadcrumbsProps) {
  const { head, hidden, tail } = foldBreadcrumbs(items, maxItems);
  const last = items[items.length - 1];
  // A level can be gone back to when it is not disabled and has somewhere to go: an address, or a host listening.
  const canGo = (item: BreadcrumbItem) => !item.disabled && (item.href !== undefined || onNavigate !== undefined);
  const crumb = (item: BreadcrumbItem) => {
    const current = item === last;
    const words = (
      <>
        {item.icon && (
          <span className="sf-crumb-icon" aria-hidden="true">
            {item.icon}
          </span>
        )}
        <span className="sf-crumb-text">{item.label}</span>
      </>
    );
    return (
      <li key={item.id} className="sf-crumb" data-current={current || undefined}>
        {current ? (
          <span className="sf-crumb-here" aria-current="page">
            {words}
          </span>
        ) : !canGo(item) ? (
          <span className="sf-crumb-plain">{words}</span>
        ) : item.href !== undefined ? (
          <a className="sf-crumb-link" href={item.href} onClick={(event) => onNavigate?.(item, event)}>
            {words}
          </a>
        ) : (
          <button type="button" className="sf-crumb-link" onClick={(event) => onNavigate?.(item, event)}>
            {words}
          </button>
        )}
        {item.options && item.options.length > 0 && (
          <MenuButton className="sf-crumb-menu" label={text("breadcrumbs.switch", { name: item.label })} icon={<Caret />} iconOnly quiet>
            {item.options.map((option) => (
              <MenuOption key={option.value} role="radio" checked={option.value === item.value} detail={option.detail} disabled={option.disabled} onSelect={() => onPick?.(item, option)}>
                {option.label}
              </MenuOption>
            ))}
          </MenuButton>
        )}
      </li>
    );
  };
  return (
    <nav className={["sf-breadcrumbs", className].filter(Boolean).join(" ")} aria-label={label ?? text("breadcrumbs.label")}>
      <ol className="sf-crumbs">
        {head.map(crumb)}
        {hidden.length > 0 && (
          <li className="sf-crumb">
            <MenuButton className="sf-crumb-menu" label={text("breadcrumbs.hidden", { count: hidden.length })} icon={<Dots />} iconOnly quiet>
              {(close) =>
                hidden.map((item) =>
                  item.href !== undefined && canGo(item) ? (
                    <a
                      key={item.id}
                      className="sf-menu-item sf-menu-entry"
                      href={item.href}
                      onClick={(event) => {
                        onNavigate?.(item, event);
                        close();
                      }}
                    >
                      <span className="sf-menu-text">{item.label}</span>
                    </a>
                  ) : (
                    <button key={item.id} type="button" className="sf-menu-item sf-menu-entry" disabled={!canGo(item)} onClick={(event) => { onNavigate?.(item, event); close(); }}>
                      <span className="sf-menu-text">{item.label}</span>
                    </button>
                  ),
                )
              }
            </MenuButton>
          </li>
        )}
        {tail.map(crumb)}
      </ol>
    </nav>
  );
}
