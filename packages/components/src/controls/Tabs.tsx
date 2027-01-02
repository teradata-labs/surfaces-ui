import { type KeyboardEvent, type ReactNode, useId, useLayoutEffect, useRef, useState } from "react";
import { MenuButton, MenuOption } from "./Menu.js";
import { useSegmentedBar } from "./SegmentedControl.js";

/** One tab of a `Tabs`. */
export interface TabItem {
  id: string;
  label: string;
}

export interface TabsProps {
  /** The tabs, in order. */
  tabs: readonly TabItem[];
  /** The chosen tab's id, when the host holds it. Leave out to let the tabs hold it. */
  value?: string;
  /** Chosen at first, when the tabs hold it. Defaults to the first tab. */
  defaultValue?: string;
  onChange?(id: string): void;
  /** What the tabs switch between, for assistive technology and on the menu's button: "Section", "View". */
  label?: string;
  /**
   * What happens when the tabs do not fit. "scroll": the bar scrolls sideways. "menu": one button that names the
   * chosen tab and opens the list. "auto" (the default) is the bar, and the menu from `menuFrom` tabs or
   * where the bar would be more than twice as wide as its room.
   */
  overflow?: "auto" | "scroll" | "menu";
  /** With `overflow="auto"`, this many tabs or more are drawn as a menu. Defaults to `TABS_MENU_FROM` (7). */
  menuFrom?: number;
  /**
   * The chosen tab's place as the menu's button says it, from its place (counted from 1) and the number of tabs.
   * Defaults to "2 of 9"; pass your own for another language.
   */
  positionText?(position: number, count: number): string;
  /** The chosen tab's content, or a function of its id. */
  children: ReactNode | ((id: string) => ReactNode);
  className?: string;
}

/** With `overflow="auto"`, this many tabs or more are drawn as a menu, unless `menuFrom` says otherwise. */
export const TABS_MENU_FROM = 7;

const positionOf = (position: number, count: number) => `${position} of ${count}`;

/**
 * Switches between several views, one shown at a time. A few tabs are one bar with a thumb under the chosen one
 * (a tab list: one tab stop, Left and Right choose, Home and End go to the ends); where they do not fit, the bar
 * scrolls sideways with the edge that has more faded and the chosen tab kept in sight. Many tabs are one button
 * that names the chosen one and its place ("Revenue · 2 of 9") and opens the whole list. Which of the two is
 * decided when the tabs are first drawn, never while a person is using them.
 */
export function Tabs({ tabs, value, defaultValue, onChange, label, overflow = "auto", menuFrom = TABS_MENU_FROM, positionText = positionOf, children, className }: TabsProps) {
  const id = useId();
  const [held, setHeld] = useState(defaultValue);
  const wanted = value ?? held;
  const at = Math.max(0, tabs.findIndex((tab) => tab.id === wanted));
  const current = tabs[at];
  const labels = tabs.map((tab) => tab.label).join("\n");
  const bar = useRef<HTMLDivElement>(null);
  // Too wide for a bar is found out once the bar has been laid out, and then holds for these tabs.
  const [tooWide, setTooWide] = useState<string>();
  const menu = overflow === "menu" || (overflow === "auto" && (tabs.length >= menuFrom || tooWide === labels));

  useLayoutEffect(() => {
    const element = bar.current;
    if (overflow !== "auto" || !element || element.clientWidth === 0) return;
    if (element.scrollWidth > element.clientWidth * 2) setTooWide(labels);
  }, [overflow, labels]);
  useSegmentedBar(bar, menu ? "" : (current?.id ?? ""), labels);

  const choose = (tab: TabItem) => {
    if (value === undefined) setHeld(tab.id);
    if (tab.id !== current?.id) onChange?.(tab.id);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const count = tabs.length;
    const to = event.key === "ArrowRight" ? (at + 1) % count : event.key === "ArrowLeft" ? (at + count - 1) % count : event.key === "Home" ? 0 : event.key === "End" ? count - 1 : -1;
    if (to < 0) return;
    event.preventDefault();
    choose(tabs[to]!);
    (bar.current?.children[to] as HTMLElement | undefined)?.focus();
  };

  if (!current) return null;
  const content = typeof children === "function" ? children(current.id) : children;
  const box = ["sf-tabs", className].filter(Boolean).join(" ");
  if (menu) {
    return (
      <div className={box} data-form="menu">
        <MenuButton label={label ?? "Section"} summary={`${current.label} · ${positionText(at + 1, tabs.length)}`} className="sf-tabs-menu">
          {tabs.map((tab) => (
            <MenuOption key={tab.id} role="radio" checked={tab.id === current.id} onSelect={() => choose(tab)}>
              {tab.label}
            </MenuOption>
          ))}
        </MenuButton>
        <div className="sf-tabs-panel" role="group" aria-label={current.label}>
          {content}
        </div>
      </div>
    );
  }
  return (
    <div className={box} data-form="bar">
      <div ref={bar} className="sf-segmented sf-segmented-control sf-tabs-bar" data-fit="content" role="tablist" aria-label={label} onKeyDown={onKeyDown}>
        {tabs.map((tab, index) => (
          <button key={tab.id} type="button" role="tab" id={`${id}-tab-${index}`} aria-selected={index === at} aria-controls={`${id}-panel`} tabIndex={index === at ? 0 : -1} className="sf-segment" data-checked={index === at || undefined} onClick={() => choose(tab)}>
            {tab.label}
          </button>
        ))}
      </div>
      <div className="sf-tabs-panel" role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${at}`}>
        {content}
      </div>
    </div>
  );
}
