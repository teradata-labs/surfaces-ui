import { Icon, type IconDrawing, type IconName, isIconName } from "@surfaces-ui/icons";
import { useSyncExternalStore } from "react";
import type { ComponentRenderer } from "./Surface.js";

let drawings: Record<IconName, IconDrawing> | undefined;
const waiting = new Set<() => void>();

/** Loads the drawings when the first icon is drawn, so an app whose surfaces hold none never loads them. */
function subscribe(listener: () => void) {
  waiting.add(listener);
  if (!drawings) {
    import("@surfaces-ui/icons/all").then(
      (all) => {
        drawings = all.ICONS;
        for (const tell of [...waiting]) tell();
      },
      // The drawing could not be fetched: its place stays empty, and a label is still read.
      () => {},
    );
  }
  return () => void waiting.delete(listener);
}
const current = () => drawings;
const onServer = () => undefined;

/** Until the drawings are here an icon is an empty one of the same size, so nothing moves when it appears. */
export function CatalogIcon({ name, size, label }: { name: IconName; size?: number; label?: string }) {
  const all = useSyncExternalStore(subscribe, current, onServer);
  return <Icon icon={all?.[name] ?? { name, nodes: [] }} size={size} label={label} className="sf-a2-icon" />;
}

export const renderIcon: ComponentRenderer = ({ props }) =>
  isIconName(props.name) ? <CatalogIcon name={props.name} size={typeof props.size === "number" ? props.size : undefined} label={typeof props.label === "string" && props.label.trim() ? props.label : undefined} /> : null;
