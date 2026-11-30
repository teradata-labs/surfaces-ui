import { useCallback, useRef } from "react";

type PopoverElement = HTMLElement & { showPopover?(): void };

/**
 * A ref that puts an element in the browser's top layer, as a manual popover: placed against the window whatever its
 * ancestors do (`contain`, `transform`, `filter` and the like would otherwise make a `position: fixed` element theirs, and
 * clip it), and still where it is in the document, so it keeps the theme's tokens and its direction. Where the browser has
 * no popovers the element stays an ordinary fixed one.
 */
export function useTopLayer<T extends HTMLElement>() {
  const was = useRef<T | null>(null);
  return useCallback((element: T | null) => {
    if (!element || element === was.current) return;
    was.current = element;
    const layer = element as PopoverElement;
    if (typeof layer.showPopover !== "function") return;
    layer.setAttribute("popover", "manual");
    // Already shown (React's double run in development) is not an error worth stopping a drag for.
    try {
      layer.showPopover();
    } catch {
      layer.removeAttribute("popover");
    }
  }, []);
}
