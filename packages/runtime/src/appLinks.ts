import { createContext, useContext } from "react";

/** How a page inside an app links to another route: the address to show, and how to go there in place. */
export interface AppLinks {
  /** The href for a path of the app: "#/orders" under hash routing, "/orders" under a host's router. */
  href(path: string): string;
  /** Goes to a path of the app. */
  go(path: string): void;
}

export const AppLinksContext = createContext<AppLinks | null>(null);

/** The app's links, inside an `AppView`; null in a lone surface, where a path is not a link. */
export function useAppLinks(): AppLinks | null {
  return useContext(AppLinksContext);
}
