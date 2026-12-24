import { Workspace, type WorkspacePanel } from "@surfaces-ui/components";
import type { CanvasDocument, Catalog, PageDocument } from "@surfaces-ui/document";
import { Button } from "@surfaces-ui/components";
import { pageFromCanvas } from "../convert.js";
import type { ComponentRenderer, ImageResolver } from "@surfaces-ui/runtime";
import { useState } from "react";
import { type AddImage, type CanvasImage, CanvasPanel, type CanvasTable } from "./canvasPanel.js";
import { CanvasStage } from "./canvasStage.js";
import { ComponentLibrary } from "./componentLibrary.js";
import { useHistory } from "./history.js";

export interface CanvasEditorProps {
  canvas: CanvasDocument;
  /** Called with the canvas after each change, already checked against the catalog. */
  onChange(canvas: CanvasDocument): void;
  catalog: Catalog;
  renderers: Record<string, ComponentRenderer>;
  images?: readonly CanvasImage[];
  resolveImage?: ImageResolver;
  /** Lets a person use a picture from their computer. */
  onAddImage?: AddImage;
  /** The host's data, where it says what it has: charts and tables can then be added, and their columns picked. */
  tables?: readonly CanvasTable[];
  /**
   * Given, the controls offer to make a page of the canvas: called with the page, in Columns and Rows that reflow,
   * for a host that can hold one. The canvas itself is left as it is.
   */
  onPage?(page: PageDocument): void;
  /** A CSS height. Defaults to the Workspace's. */
  height?: string | number;
}

/**
 * A canvas a person edits, of any size: a poster, a whiteboard, a one-page layout. The board in the middle
 * (`CanvasStage`) and its controls on the rail (`CanvasPanel`). A deck's free slides are edited with the same two.
 */
export function CanvasEditor({ canvas, onChange: tell, catalog, renderers, images, resolveImage, onAddImage, tables, onPage, height }: CanvasEditorProps) {
  const [selected, setSelected] = useState<string>();
  const [group, setGroup] = useState<string[]>([]);
  // Every change goes through here, so Undo and Redo take back and put back any of them.
  const history = useHistory(canvas, tell, ".sf-deck-editor");
  const onChange = history.change;
  const [grid, setGrid] = useState(true);
  const [snap, setSnap] = useState(true);
  const [status, setStatus] = useState<{ text: string; error?: boolean }>();
  const panels: WorkspacePanel[] = [
    {
      id: "canvas",
      title: canvas.title || "Canvas",
      icon: "surface",
      content: (
        <div className="sf-deck-editor-stage">
          <CanvasStage canvas={canvas} onCanvas={onChange} catalog={catalog} renderers={renderers} resolveImage={resolveImage} selected={selected} onSelect={setSelected} group={group} onGroup={setGroup} grid={grid} snap={snap} say={setStatus} {...(images ? { images } : {})} {...(tables ? { tables } : {})} {...(onAddImage ? { onAddImage } : {})} />
        </div>
      ),
    },
    {
      id: "tools",
      title: "Canvas",
      icon: "note",
      content: (
        <div className="sf-deck-editor-fields">
          <CanvasPanel canvas={canvas} onCanvas={onChange} catalog={catalog} {...(images ? { images } : {})} {...(onAddImage ? { onAddImage } : {})} {...(tables ? { tables } : {})} selected={selected} onSelect={setSelected} group={group} onGroup={setGroup} grid={grid} onGrid={setGrid} snap={snap} onSnap={setSnap} status={status} say={setStatus} />
          <div className="sf-deck-editor-add">
            <Button size="sm" disabled={!history.canUndo} onClick={history.undo}>
              Undo
            </Button>
            <Button size="sm" disabled={!history.canRedo} onClick={history.redo}>
              Redo
            </Button>
          </div>
          {onPage ? (
            <div className="sf-canvas-tools">
              <span className="sf-deck-editor-label">Make a page of this</span>
              <p className="sf-deck-editor-hint">A page reflows to fit any width. It keeps what is here and the order it reads in; exact positions and overlap are let go.</p>
              <Button size="sm" onClick={() => onPage(pageFromCanvas(canvas))}>
                Make a page
              </Button>
            </div>
          ) : null}
        </div>
      ),
    },
    {
      id: "components",
      title: "Components",
      icon: "components",
      content: <ComponentLibrary canvas={canvas} onCanvas={onChange} catalog={catalog} {...(images ? { images } : {})} {...(tables ? { tables } : {})} onSelect={setSelected} say={setStatus} />,
    },
  ];
  return <Workspace label={`Editing ${canvas.title}`} panels={panels} defaultLayout={{ columns: [["canvas"], ["tools", "components"]], columnWidths: [0.72, 0.28], rowHeights: [[1], [0.5, 0.5]] }} rail="right" {...(height !== undefined ? { height } : {})} className="sf-deck-editor" />;
}
