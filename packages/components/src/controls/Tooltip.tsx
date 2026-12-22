import { type ReactElement, type ReactNode, cloneElement, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, version } from "react";
import { placePanel } from "./placement.js";

export interface TooltipProps {
  /** A few words about the control: what it does, or why it cannot be used now. Not for anything a person must read. */
  text: ReactNode;
  /** The one control it describes: a button, a link, an input. It must take a ref and the `aria-describedby` and event props. */
  children: ReactElement;
  /** How long to wait after the pointer arrives, in milliseconds. Focus shows it at once. Defaults to 400. */
  delay?: number;
  className?: string;
}

/**
 * A few words shown beside a control while it is pointed at or has focus. It describes the control
 * (`aria-describedby`), so it is read after the control's own name; it does not name it: a button with only an icon
 * still needs a label. It stays while the pointer is over it, goes on Escape without moving focus, and never
 * holds anything to press (use `Popover` for that).
 */
export function Tooltip({ text, children, delay = 400, className }: TooltipProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLElement | null>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback(
    (wait: number) => {
      clearTimeout(timer.current);
      if (wait > 0) timer.current = setTimeout(() => setOpen(true), wait);
      else setOpen(true);
    },
    [],
  );
  const hide = useCallback(() => {
    clearTimeout(timer.current);
    // A moment's grace, so the pointer can cross from the control onto the words.
    timer.current = setTimeout(() => setOpen(false), 80);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  const place = useCallback(() => {
    const element = tip.current;
    const trigger = anchor.current;
    if (!element || !trigger) return;
    const gap = Number.parseFloat(getComputedStyle(element).marginTop) || 0;
    const at = placePanel({
      trigger: trigger.getBoundingClientRect(),
      panel: { width: element.offsetWidth, height: element.offsetHeight },
      viewport: { width: document.documentElement.clientWidth || window.innerWidth, height: document.documentElement.clientHeight || window.innerHeight },
      gap,
      align: "start",
      rtl: getComputedStyle(trigger).direction === "rtl",
    });
    element.style.left = `${at.left - gap}px`;
    element.style.top = `${at.top - gap}px`;
    element.dataset.side = at.side;
  }, []);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, text, place]);

  useEffect(() => {
    if (!open) return;
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    // Focus can scroll its control into view, and a page scrolls under a resting pointer: the words follow.
    document.addEventListener("keydown", key);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("keydown", key);
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open, place]);

  const child = children as ReactElement<Record<string, unknown>> & { ref?: unknown };
  const given = child.props;
  const call = (name: string, event: unknown) => {
    const handler = given[name];
    if (typeof handler === "function") (handler as (event: unknown) => void)(event);
  };
  const described = [given["aria-describedby"], open ? id : ""].filter(Boolean).join(" ") || undefined;
  return (
    <>
      {cloneElement(child, {
        ref: (element: HTMLElement | null) => {
          anchor.current = element;
          // A ref is a prop from React 19, and reading it as `element.ref` there logs a warning on every mount.
          const ref = Number.parseInt(version, 10) >= 19 ? given.ref : child.ref;
          if (typeof ref === "function") ref(element);
          else if (ref && typeof ref === "object") (ref as { current: unknown }).current = element;
        },
        "aria-describedby": described,
        onPointerEnter: (event: unknown) => {
          call("onPointerEnter", event);
          show(delay);
        },
        onPointerLeave: (event: unknown) => {
          call("onPointerLeave", event);
          hide();
        },
        onFocus: (event: unknown) => {
          call("onFocus", event);
          show(0);
        },
        onBlur: (event: unknown) => {
          call("onBlur", event);
          hide();
        },
      })}
      {open && (
        <span ref={tip} id={id} role="tooltip" className={["sf-tooltip", className].filter(Boolean).join(" ")} onPointerEnter={() => show(0)} onPointerLeave={hide}>
          {text}
        </span>
      )}
    </>
  );
}
