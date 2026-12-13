import { type KeyboardEvent, type ReactNode, createContext, useContext, useId, useRef, useState } from "react";

export interface AccordionProps {
  /** `AccordionItem`s. */
  children: ReactNode;
  /** Any number of sections may be open at once (the default). With false, opening one closes the others. */
  multiple?: boolean;
  /** The ids of the open sections, when the host holds them. Leave out to let the accordion hold them. */
  open?: string[];
  /** Open at first, when the accordion holds them. */
  defaultOpen?: string[];
  /** Every change asked for, as the ids that would be open. */
  onOpenChange?(open: string[]): void;
  /** The heading level of each section's title, to fit the page's outline. Defaults to 3. */
  headingLevel?: 2 | 3 | 4 | 5 | 6;
  /** "plain" (the default): sections divided by a line. "boxed": inside one bordered box. */
  variant?: "plain" | "boxed";
  className?: string;
}

interface AccordionState {
  isOpen(id: string): boolean;
  toggle(id: string): void;
  headingLevel: number;
}

const AccordionContext = createContext<AccordionState | undefined>(undefined);

const HEADERS = ".sf-accordion-button:not(:disabled)";

/**
 * Sections of a page a person opens one at a time or several together: a table's columns, its checks and its
 * history; a form's advanced settings. Each title is a heading holding a button that says whether its section is
 * open (`aria-expanded`) and which panel it shows (`aria-controls`); Enter or Space opens and closes, Down and Up
 * move between the titles, Home and End go to the first and last. A closed section is out of the page, so Tab and
 * a screen reader pass over it.
 */
export function Accordion({ children, multiple = true, open, defaultOpen, onOpenChange, headingLevel = 3, variant = "plain", className }: AccordionProps) {
  const [held, setHeld] = useState<string[]>(defaultOpen ?? []);
  const now = open ?? held;
  const box = useRef<HTMLDivElement>(null);
  const toggle = (id: string) => {
    const next = now.includes(id) ? now.filter((other) => other !== id) : multiple ? [...now, id] : [id];
    if (open === undefined) setHeld(next);
    onOpenChange?.(next);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!(event.target instanceof HTMLElement) || !event.target.matches(".sf-accordion-button")) return;
    // Only this accordion's own titles: one nested in a panel has its own.
    const headers = Array.from(box.current?.querySelectorAll<HTMLElement>(HEADERS) ?? []).filter((header) => header.closest(".sf-accordion") === box.current);
    const at = headers.indexOf(event.target);
    const to = event.key === "ArrowDown" ? (at + 1) % headers.length : event.key === "ArrowUp" ? (at <= 0 ? headers.length - 1 : at - 1) : event.key === "Home" ? 0 : event.key === "End" ? headers.length - 1 : -1;
    if (at < 0 || to < 0) return;
    event.preventDefault();
    headers[to]?.focus();
  };
  return (
    <AccordionContext.Provider value={{ isOpen: (id) => now.includes(id), toggle, headingLevel }}>
      <div ref={box} className={["sf-accordion", className].filter(Boolean).join(" ")} data-variant={variant} onKeyDown={onKeyDown}>
        {children}
      </div>
    </AccordionContext.Provider>
  );
}

export interface AccordionItemProps {
  /** Names the section among its accordion's: what `open` and `onOpenChange` carry. */
  id: string;
  /** The section's title, on its button. */
  title: ReactNode;
  /** A few quiet words after the title saying what is inside while it is closed: "12 columns", "2 failing". */
  summary?: ReactNode;
  /** Something at the end of the title's row that is not part of the button: a badge, a small action. */
  aside?: ReactNode;
  /** The section's contents. */
  children: ReactNode;
  disabled?: boolean;
}

/** One section of an `Accordion`: a title that opens and closes what is under it. */
export function AccordionItem({ id, title, summary, aside, children, disabled }: AccordionItemProps) {
  const state = useContext(AccordionContext);
  if (!state) throw new Error("AccordionItem must be inside an Accordion.");
  const base = useId();
  const open = state.isOpen(id);
  const Heading = `h${state.headingLevel}` as "h3";
  return (
    <div className="sf-accordion-item" data-open={open || undefined}>
      <div className="sf-accordion-head">
        <Heading className="sf-accordion-heading">
          <button type="button" id={`${base}-button`} className="sf-accordion-button" aria-expanded={open} aria-controls={`${base}-panel`} disabled={disabled} onClick={() => state.toggle(id)}>
            <svg className="sf-accordion-caret" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6 4l4 4-4 4" />
            </svg>
            <span className="sf-accordion-title">{title}</span>
            {summary !== undefined && summary !== null && <span className="sf-accordion-summary">{summary}</span>}
          </button>
        </Heading>
        {aside && <div className="sf-accordion-aside">{aside}</div>}
      </div>
      <div id={`${base}-panel`} className="sf-accordion-panel" role="region" aria-labelledby={`${base}-button`} hidden={!open}>
        {open && children}
      </div>
    </div>
  );
}
