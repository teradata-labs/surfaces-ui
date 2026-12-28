import { Button, TextField } from "@surfaces-ui/components";
import { type CanvasDocument, type Catalog, editCanvas } from "@surfaces-ui/document";
import { useMemo, useState } from "react";
import { LIBRARY_GROUPS, type MakeTable, libraryEntries, makeCanvasComponent } from "../canvasMake.js";
import { freeCanvasPlace } from "../canvasSnap.js";
import type { CanvasImage } from "./canvasPanel.js";
import { DRAGGED_COMPONENT } from "./canvasStage.js";

export interface ComponentLibraryProps {
  /** The canvas a component goes on with its Add button, and what to call with the canvas after, already checked against the catalog. */
  canvas?: CanvasDocument;
  onCanvas?(canvas: CanvasDocument): void;
  /** For a host that is not a canvas (a report): called with the name of the component to add, in place of putting it on `canvas`. */
  onAdd?(kind: string): void;
  /** What to say above the list. */
  hint?: string;
  catalog: Catalog;
  /** The host's data and pictures: what a new chart, table or picture is pointed at. */
  tables?: readonly MakeTable[];
  images?: readonly CanvasImage[];
  onSelect?(id: string): void;
  say?(status: { text: string; error?: boolean }): void;
}

const spaced = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, "$1 $2");

/**
 * Every component of the catalog, to put on a canvas: drag one onto the board (`CanvasStage` takes the drop and
 * puts it where it lands), or press Add to put it in the first free place. Each arrives whole and valid, made from
 * the catalog's own example, so a canvas is also a place to mock a screen up from real components.
 */
export function ComponentLibrary({ canvas, onCanvas, onAdd, hint, catalog, tables, images, onSelect, say }: ComponentLibraryProps) {
  const [find, setFind] = useState("");
  const entries = useMemo(() => libraryEntries(catalog), [catalog]);
  const wanted = find.trim().toLowerCase();
  const shown = entries.filter((entry) => !wanted || `${entry.name} ${spaced(entry.name)} ${entry.description} ${entry.group}`.toLowerCase().includes(wanted));
  const able = (entry: (typeof entries)[number]) => (!entry.needsData || Boolean(tables?.length)) && (entry.name !== "Image" || Boolean(images?.length));
  const add = (kind: string) => {
    if (onAdd) return onAdd(kind);
    if (!canvas || !onCanvas) return;
    const made = makeCanvasComponent(kind, catalog, canvas, { ...(tables ? { tables } : {}), ...(images ? { images } : {}) });
    if ("problem" in made) return say?.({ text: made.problem, error: true });
    const id = made.components[0]!.id;
    const result = editCanvas(canvas, [{ op: "add", item: { id, ...freeCanvasPlace(canvas, made.w, made.h), w: made.w, h: made.h }, components: made.components }], catalog);
    if (result.issues.length > 0) return say?.({ text: result.issues[0]!.message, error: true });
    onCanvas(result.canvas);
    onSelect?.(id);
    say?.({ text: `Added a ${spaced(kind)}. Drag it where you want it.` });
  };
  return (
    <div className="sf-component-library">
      <TextField label="Find a component" value={find} onChange={setFind} />
      <p className="sf-deck-editor-hint">{hint ?? "Drag one onto the canvas, or press Add."}</p>
      {LIBRARY_GROUPS.map((group) => {
        const inGroup = shown.filter((entry) => entry.group === group);
        if (inGroup.length === 0) return null;
        return (
          <section key={group} aria-label={`Components: ${group}`}>
            <span className="sf-deck-editor-label">{group}</span>
            <ul>
              {inGroup.map((entry) => {
                const can = able(entry);
                return (
                  <li
                    key={entry.name}
                    data-component={entry.name}
                    data-unable={can ? undefined : ""}
                    title={can ? entry.description : entry.name === "Image" ? "There are no pictures here to add." : "It draws data, and there is no data here to draw."}
                    draggable={can}
                    onDragStart={(event) => {
                      event.dataTransfer.setData(DRAGGED_COMPONENT, entry.name);
                      event.dataTransfer.setData("text/plain", entry.name);
                      event.dataTransfer.effectAllowed = "copy";
                    }}
                  >
                    <span className="sf-component-library-grip" aria-hidden="true">
                      ⠿
                    </span>
                    <span className="sf-component-library-text">
                      <strong>{spaced(entry.name)}</strong>
                      <small>{entry.description}</small>
                    </span>
                    <Button size="sm" disabled={!can} aria-label={`Add a ${spaced(entry.name)}`} onClick={() => add(entry.name)}>
                      Add
                    </Button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      {shown.length === 0 ? <p className="sf-deck-editor-hint">Nothing in the catalog matches “{find.trim()}”.</p> : null}
    </div>
  );
}
