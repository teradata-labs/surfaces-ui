import { Button, Select, Switch, TextField, Workspace, type WorkspaceLayout, type WorkspacePanel, type WorkspaceRailToggle, useOptionalTheme } from "@surfaces-ui/components";
import { type Catalog, type DataRow, type DocumentData, REPORT_PAPERS, type ReportBlock, type ReportDocument, type ReportEdit, type ReportLook, type ReportPaper, type SurfaceComponent, canvasItemComponents, editReport, freshReportBlockId, tableReaders } from "@surfaces-ui/document";
import type { ComponentRenderer, ImageResolver } from "@surfaces-ui/runtime";
import { type ReactNode, useRef, useState } from "react";
import { type MakeTable, makeCanvasComponent } from "../canvasMake.js";
import { DataPanel, type DataPanelSource, dataTables } from "./dataPanel.js";
import { type AddImage, type CanvasImage, ChartFields, PictureChoice } from "./canvasPanel.js";
import { DRAGGED_COMPONENT } from "./canvasStage.js";
import { ComponentLibrary } from "./componentLibrary.js";
import { DocumentTheme } from "./documentTheme.js";
import { useHistory } from "./history.js";
import { ReportView } from "./report.js";

export interface ReportEditorProps {
  report: ReportDocument;
  /** Called with the whole report after each change, already checked against the catalog. */
  onChange(report: ReportDocument): void;
  catalog: Catalog;
  renderers: Record<string, ComponentRenderer>;
  /** The pictures a figure may show. A figure names one; it never gives an address. */
  images?: readonly CanvasImage[];
  resolveImage?: ImageResolver;
  /** Lets a person use a picture from their computer. */
  onAddImage?: AddImage;
  /** The host's data, where it says what it has: charts and tables can then be added and their columns picked. */
  tables?: readonly MakeTable[];
  /**
   * The rows kept with the document, for a host that keeps them so: a Data panel then manages them (files given,
   * queries on the host's sources, the steps that shape each table), and charts and tables can be added over them
   * with no `tables` given.
   */
  data?: DocumentData;
  /** Called with the data after each change in the Data panel. */
  onData?(data: DocumentData): void;
  /** The host's sources a table can be read from, and its way of running a query on one. */
  sources?: readonly DataPanelSource[];
  runQuery?(sourceId: string, sql: string): Promise<DataRow[]>;
  /** Said in the Data panel where no source can be read: how a person gets a database connected. */
  noSource?: string;
  /** When the report's numbers were read, as an ISO date: said under its title, as it is when the report is read. */
  dataAsOf?: string;
  /** A conversation with an agent that edits the report, for a host that has one: one more panel on the rail. */
  chat?: ReactNode;
  /** Ways out of the report, drawn with Undo and Redo: printing, saving, another format. */
  actions?: ReactNode;
  /** Things outside the editor that its rail shows and hides beside its panels: a host's own bar above it. */
  railToggles?: WorkspaceRailToggle[];
  /** A CSS height. Defaults to the Workspace's. */
  height?: string | number;
}

const KIND_NAMES: Record<ReportBlock["kind"], string> = { heading: "Heading", text: "Text", figure: "Figure", break: "New page" };
/** How a block dragged in the report is named while it is dragged. */
const MOVED_BLOCK = "application/x-surfaces-report-block";
const spaced = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, "$1 $2");

/**
 * A report a person writes: the report in the middle, as it will be read, and on the rail its outline, the block
 * in hand, the report's own settings and the catalog's components. Press a block to select it and press it again
 * (or Enter) to type it where it stands; a heading's Enter goes on to a paragraph under it. Blocks are dragged to
 * reorder them, and a component dragged from the library lands where it is dropped. Every change is a `ReportEdit`
 * applied with `editReport`, so a person's change and an agent's are one path, one the catalog refuses is said and
 * not made, and Undo takes back either.
 */
export function ReportEditor({ report, onChange: tell, catalog, renderers, images = [], resolveImage, onAddImage, tables: givenTables, data, onData, sources, runQuery, noSource, dataAsOf, chat, actions, railToggles, height }: ReportEditorProps) {
  const tables = givenTables ?? (data ? dataTables(data) : undefined);
  const [selected, setSelected] = useState<string>();
  const [typing, setTyping] = useState<{ id: string; value: string }>();
  const [over, setOver] = useState<string>();
  const [status, setStatus] = useState<{ text: string; error?: boolean }>();
  // The host's own themes (a brand's), which the report's theme may name.
  const themes = useOptionalTheme()?.themes;
  const history = useHistory(report, tell, ".sf-report-editor", { now: data, tell: onData });
  const apply = (edits: ReportEdit[], done = "") => {
    const result = editReport(report, edits, catalog, { themes });
    if (result.issues.length > 0) {
      setStatus({ text: result.issues[0]!.message, error: true });
      return false;
    }
    history.change(result.report);
    setStatus({ text: done });
    return true;
  };
  const index = report.blocks.findIndex((block) => block.id === selected);
  const block = report.blocks[index];
  /** Where a new block goes: after the one in hand, or at the end. */
  const after = index >= 0 ? index + 1 : report.blocks.length;

  const live = useRef(typing);
  live.current = typing;
  /** Keeps (or lets go of) the words being typed. A block of text left empty is taken away. */
  const typed = (keep: boolean) => {
    const now = live.current;
    live.current = undefined;
    setTyping(undefined);
    const was = report.blocks.find((each) => each.id === now?.id);
    if (!now || !was || (was.kind !== "heading" && was.kind !== "text")) return;
    const value = was.kind === "heading" ? now.value.replace(/\s+/g, " ").trim() : now.value.trim();
    if (!keep) return;
    if (!value) return was.kind === "text" || was.text === "Heading" ? void apply([{ op: "remove", id: was.id }]) : undefined;
    if (value !== was.text) apply([{ op: "set", block: { ...was, text: value } }], "Changed.");
  };
  const type = (of: ReportBlock) => {
    if (of.kind !== "heading" && of.kind !== "text") return;
    setSelected(of.id);
    setTyping({ id: of.id, value: of.text });
  };
  const addWords = (kind: "heading" | "text", at = after, level?: 1 | 2 | 3) => {
    const id = freshReportBlockId(report, kind);
    const made: ReportBlock = kind === "heading" ? { id, kind, text: "Heading", ...(level && level > 1 ? { level } : {}) } : { id, kind, text: "" };
    // A paragraph starts empty, which the report may hold until it is typed; it is taken away if left so.
    const result = editReport(report, [{ op: "set", block: made, index: at }], catalog);
    if (result.issues.length > 0) return setStatus({ text: result.issues[0]!.message, error: true });
    history.change(result.report);
    setSelected(id);
    setTyping({ id, value: kind === "heading" ? "Heading" : "" });
  };
  /** A component of the catalog as a new figure, at a place in the report. */
  const addFigure = (kind: string, at = after) => {
    const made = makeCanvasComponent(kind, catalog, { components: report.components, width: 960, height: 540 }, { ...(tables ? { tables } : {}), images });
    if ("problem" in made) return setStatus({ text: made.problem, error: true });
    // One name for the figure and what it shows would be two blocks' worth of ids: the figure takes its own.
    const component = made.components[0]!.id;
    const id = freshReportBlockId({ blocks: report.blocks, components: [...report.components, ...made.components] }, `${component}-figure`);
    if (apply([{ op: "set", block: { id, kind: "figure", component }, index: at, components: made.components }], `Added a ${spaced(kind)}.`)) setSelected(id);
  };

  const figure = block?.kind === "figure" ? (canvasItemComponents(report, block.component) as (SurfaceComponent & Record<string, unknown>)[]) : [];
  const part = figure[0];

  const stage = (
    // biome-ignore lint/a11y/noStaticElementInteractions: a press on the page around the report lets go of the block in hand.
    <div
      className="sf-report-stage"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) setSelected(undefined);
      }}
      onDragOver={(event) => {
        if ([...event.dataTransfer.types].includes(DRAGGED_COMPONENT)) event.preventDefault();
      }}
      onDrop={(event) => {
        const kind = event.dataTransfer.getData(DRAGGED_COMPONENT);
        if (!kind || event.defaultPrevented) return;
        event.preventDefault();
        addFigure(kind, report.blocks.length);
      }}
    >
      <ReportView
        report={report}
        catalog={catalog}
        renderers={renderers}
        className="sf-report-edit"
        {...(resolveImage ? { resolveImage } : {})}
        {...(dataAsOf ? { dataAsOf } : {})}
        blockProps={(each) => ({
          "data-selected": each.id === selected ? "" : undefined,
          "data-over": over === each.id ? "" : undefined,
          tabIndex: 0,
          draggable: typing?.id !== each.id,
          onClick: () => {
            if (typing?.id === each.id) return;
            // Pressed again once it is in hand, its words are typed over where they stand.
            if (selected === each.id) type(each);
            else setSelected(each.id);
          },
          onKeyDown: (event) => {
            if (typing || event.target !== event.currentTarget) return;
            if (event.key === "Enter") {
              event.preventDefault();
              type(each);
            } else if (event.key === "Delete" || event.key === "Backspace") {
              event.preventDefault();
              if (apply([{ op: "remove", id: each.id }], "Removed.")) setSelected(undefined);
            }
          },
          onFocus: (event) => {
            if (event.target === event.currentTarget && !typing) setSelected(each.id);
          },
          onDragStart: (event) => {
            event.dataTransfer.setData(MOVED_BLOCK, each.id);
            event.dataTransfer.effectAllowed = "move";
          },
          onDragOver: (event) => {
            const types = [...event.dataTransfer.types];
            if (!types.includes(MOVED_BLOCK) && !types.includes(DRAGGED_COMPONENT)) return;
            event.preventDefault();
            if (over !== each.id) setOver(each.id);
          },
          onDragLeave: () => setOver((now) => (now === each.id ? undefined : now)),
          onDrop: (event) => {
            setOver(undefined);
            const at = report.blocks.findIndex((every) => every.id === each.id);
            const kind = event.dataTransfer.getData(DRAGGED_COMPONENT);
            const moved = event.dataTransfer.getData(MOVED_BLOCK);
            if (!kind && !moved) return;
            event.preventDefault();
            // Dropped on a block, it takes that block's place, which moves down.
            if (kind) addFigure(kind, at);
            else if (moved !== each.id) apply([{ op: "move", id: moved, index: at > report.blocks.findIndex((every) => every.id === moved) ? at - 1 : at }], "Moved.");
          },
        })}
        block={(each, drawn) => {
          if (typing?.id !== each.id || (each.kind !== "heading" && each.kind !== "text")) return drawn;
          const field = (
            <textarea
              className="sf-report-typing"
              aria-label={each.kind === "heading" ? "The heading's words" : "The text, as Markdown"}
              // biome-ignore lint/a11y/noAutofocus: a person asked to type here, by pressing the block.
              autoFocus
              rows={each.kind === "heading" ? 1 : Math.max(2, typing.value.split("\n").length)}
              placeholder={each.kind === "text" ? "Write here. **Bold**, *italic*, and a line starting with - for a list." : undefined}
              value={typing.value}
              onChange={(event) => setTyping({ id: each.id, value: event.target.value })}
              onFocus={(event) => {
                if (each.kind === "heading") event.target.select();
                else event.target.setSelectionRange(event.target.value.length, event.target.value.length);
              }}
              onBlur={() => typed(true)}
              onClick={(event) => event.stopPropagation()}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (event.key === "Escape") return typed(false);
                if (event.key === "Enter" && (each.kind === "heading" || event.metaKey || event.ctrlKey)) {
                  event.preventDefault();
                  const at = report.blocks.findIndex((every) => every.id === each.id);
                  const next = report.blocks[at + 1];
                  typed(true);
                  // A heading's Enter goes on to what is written under it.
                  if (each.kind === "heading" && typing.value.trim() && next?.kind === "text") setTimeout(() => type(next));
                }
              }}
            />
          );
          return each.kind === "heading" ? (
            <div className="sf-report-heading" data-level={each.level ?? 1}>
              {field}
            </div>
          ) : (
            <div className="sf-report-text">{field}</div>
          );
        }}
      />
    </div>
  );

  const snippet = (each: ReportBlock) => (each.kind === "heading" || each.kind === "text" ? each.text.replace(/[#*_`>-]+/g, " ").trim().slice(0, 60) || "Empty" : each.kind === "figure" ? each.caption || spaced(report.components.find((component) => component.id === each.component)?.component ?? "Figure") : "New page");
  const outline = (
    <div className="sf-deck-editor-list">
      <div className="sf-deck-editor-row">
        <Button size="sm" variant="primary" onClick={() => addWords("text")}>
          Text
        </Button>
        <Button size="sm" onClick={() => addWords("heading")}>
          Heading
        </Button>
        <Button size="sm" onClick={() => addWords("heading", after, 2)}>
          Subheading
        </Button>
        {tables?.[0] && "Chart" in catalog.components ? (
          <Button size="sm" onClick={() => addFigure("Chart")}>
            Chart
          </Button>
        ) : null}
        {tables?.[0] && "DataGrid" in catalog.components ? (
          <Button size="sm" onClick={() => addFigure("DataGrid")}>
            Table
          </Button>
        ) : null}
        {images.length > 0 && "Image" in catalog.components ? (
          <Button size="sm" onClick={() => addFigure("Image")}>
            Picture
          </Button>
        ) : null}
        <Button
          size="sm"
          onClick={() => {
            const id = freshReportBlockId(report, "break");
            if (apply([{ op: "set", block: { id, kind: "break" }, index: after }], "What follows starts a new page in print.")) setSelected(id);
          }}
        >
          New page
        </Button>
      </div>
      <p className="sf-deck-editor-hint">{block ? "Added after the block in hand." : "Added at the end. Press a block in the report to add after it."}</p>
      <ol>
        {report.blocks.map((each, at) => (
          <li key={each.id} data-current={each.id === selected ? "" : undefined}>
            <button
              type="button"
              className="sf-deck-editor-pick"
              aria-current={each.id === selected ? "true" : undefined}
              onClick={() => {
                setSelected(each.id);
                document.querySelector(`.sf-report-editor [data-block="${CSS.escape(each.id)}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
              }}
            >
              <span>{at + 1}</span>
              <span>{snippet(each)}</span>
              <small>{each.kind === "heading" && (each.level ?? 1) > 1 ? "Subheading" : KIND_NAMES[each.kind]}</small>
            </button>
          </li>
        ))}
      </ol>
      <div className="sf-deck-editor-row">
        <Button size="sm" disabled={!history.canUndo} onClick={history.undo}>
          Undo
        </Button>
        <Button size="sm" disabled={!history.canRedo} onClick={history.redo}>
          Redo
        </Button>
        {actions}
      </div>
      <p className="sf-deck-editor-refused" role="status" data-error={status?.error ? "" : undefined}>
        {status?.text ?? ""}
      </p>
    </div>
  );

  const look = report.look ?? {};
  const about = (change: Extract<ReportEdit, { op: "about" }>) => apply([change]);
  const setLook = (change: Partial<ReportLook>) => about({ op: "about", look: { ...look, ...change } });
  const inHand = (
    <div className="sf-deck-editor-fields">
      {block ? (
        <fieldset className="sf-deck-editor-parts">
          <legend>In hand: {KIND_NAMES[block.kind]}</legend>
          {block.kind === "heading" ? (
            <Select
              label="Level"
              value={String(block.level ?? 1)}
              onChange={(level) => {
                const { level: _was, ...rest } = block;
                apply([{ op: "set", block: level === "1" ? rest : { ...rest, level: Number(level) as 2 | 3 } }]);
              }}
              options={[
                { value: "1", label: "Heading" },
                { value: "2", label: "Subheading" },
                { value: "3", label: "Small heading" },
              ]}
            />
          ) : null}
          {block.kind === "heading" || block.kind === "text" ? <p className="sf-deck-editor-hint">Press it again in the report, or press Enter, to type it where it stands.</p> : null}
          {block.kind === "break" ? <p className="sf-deck-editor-hint">What follows starts on a new page when the report is printed. Nothing is drawn here on screen.</p> : null}
          {block.kind === "figure" ? (
            <>
              <TextField
                label="Caption"
                help="A line under it that says what to notice."
                value={block.caption ?? ""}
                onChange={(caption) => {
                  const { caption: _was, ...rest } = block;
                  apply([{ op: "set", block: caption ? { ...rest, caption } : rest }]);
                }}
              />
              <Select
                label="Width"
                value={block.width ?? "full"}
                onChange={(width) => {
                  const { width: _was, ...rest } = block;
                  apply([{ op: "set", block: width === "half" ? { ...rest, width } : rest }]);
                }}
                options={[
                  { value: "full", label: "The width of the text" },
                  { value: "half", label: "Half, in the middle" },
                ]}
              />
              {part?.component === "Chart" ? <ChartFields part={part} catalog={catalog} tables={tables ?? []} update={(props) => apply([{ op: "update", id: part.id, props: Object.fromEntries(Object.entries(props).map(([key, value]) => [key, value === undefined ? null : value])) }], "Changed.")} /> : null}
              {part?.component === "Image" ? (
                <>
                  <PictureChoice value={String(part.src)} images={images} {...(onAddImage ? { onAddImage } : {})} onChoose={(image) => apply([{ op: "update", id: part.id, props: { src: image.name, alt: image.shows } }])} />
                  <TextField label="What the picture shows" value={typeof part.alt === "string" ? part.alt : ""} onChange={(alt) => apply([{ op: "update", id: part.id, props: { alt } }])} />
                </>
              ) : null}
              {part && part.component !== "Chart" && part.component !== "Image"
                ? Object.entries(part)
                    .filter(([prop, value]) => !["id", "component", "sourceId", "child"].includes(prop) && typeof value === "string")
                    .slice(0, 6)
                    .map(([prop, value]) => <TextField key={prop} label={spaced(prop).replace(/^./, (first) => first.toUpperCase())} {...(prop === "sql" || prop === "text" ? { rows: 3 } : {})} value={value as string} onChange={(next) => (next ? apply([{ op: "update", id: part.id, props: { [prop]: next } }]) : undefined)} />)
                : null}
            </>
          ) : null}
          <div className="sf-deck-editor-row">
            <Button size="sm" disabled={index === 0} onClick={() => apply([{ op: "move", id: block.id, index: index - 1 }])}>
              Earlier
            </Button>
            <Button size="sm" disabled={index === report.blocks.length - 1} onClick={() => apply([{ op: "move", id: block.id, index: index + 1 }])}>
              Later
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={() => {
                if (apply([{ op: "remove", id: block.id }], "Removed.")) setSelected(undefined);
              }}
            >
              Remove
            </Button>
          </div>
        </fieldset>
      ) : (
        <p className="sf-deck-editor-hint">Press a block in the report to select it; press it again to type. Drag a block to move it.</p>
      )}
      <fieldset className="sf-deck-editor-parts">
        <legend>The report</legend>
        <TextField label="Title" value={report.title} onChange={(title) => (title ? about({ op: "about", title }) : undefined)} />
        <TextField label="Subtitle" value={report.subtitle ?? ""} onChange={(subtitle) => about({ op: "about", subtitle })} />
        <TextField label="Written by" value={report.author ?? ""} onChange={(author) => about({ op: "about", author })} />
        <TextField label="Date" help="As it is to be read: December 2026." value={report.date ?? ""} onChange={(date) => about({ op: "about", date })} />
        <Switch label="List the headings" description="A table of contents after the title." checked={look.contents === true} onChange={(contents) => setLook({ contents })} />
      </fieldset>
      <fieldset className="sf-deck-editor-parts">
        <legend>Printed pages</legend>
        <Select label="Paper" value={report.paper ?? "a4"} onChange={(paper) => about({ op: "about", paper: paper as ReportPaper })} options={REPORT_PAPERS.map((paper) => ({ value: paper, label: paper === "a4" ? "A4" : "US Letter" }))} />
        <TextField label="Header" help="At the head of every page." value={look.header ?? ""} onChange={(header) => setLook({ header })} />
        <TextField label="Footer" help="At the foot of every page." value={look.footer ?? ""} onChange={(footer) => setLook({ footer })} />
        <Switch label="Number the pages" description="Page 3 of 12, at the foot." checked={look.numbers === true} onChange={(numbers) => setLook({ numbers })} />
      </fieldset>
      <DocumentTheme theme={report.theme} themes={themes} onChange={(theme) => apply([{ op: "theme", ...(theme ? { theme } : {}) }])} />
    </div>
  );

  const panels: WorkspacePanel[] = [
    { id: "report", title: report.title || "Report", icon: "note", fill: true, content: stage },
    { id: "outline", title: "Outline", icon: "grid", content: outline },
    { id: "block", title: "Settings", icon: "surface", content: inHand },
    { id: "components", title: "Components", icon: "components", content: <ComponentLibrary catalog={catalog} images={images} {...(tables ? { tables } : {})} onAdd={(kind) => addFigure(kind)} hint="Drag one into the report, or press Add to put it after the block in hand." say={setStatus} /> },
    ...(data && onData ? [{ id: "data", title: "Data", icon: "table" as const, content: <DataPanel data={data} onData={history.changeAlso} {...(sources ? { sources } : {})} {...(runQuery ? { run: runQuery } : {})} {...(noSource ? { noSource } : {})} readers={(table) => tableReaders(report.components, data, table).length} /> }] : []),
    ...(chat ? [{ id: "chat", title: "Chat", icon: "agent" as const, fill: true, content: chat }] : []),
  ];
  const layout: WorkspaceLayout = chat
    ? { columns: [["report"], ["outline", "block", "components", ...(data && onData ? ["data"] : []), "chat"]], columnWidths: [0.68, 0.32], rowHeights: [[1], data && onData ? [0.22, 0.3, 0.12, 0.12, 0.24] : [0.3, 0.3, 0.2, 0.2]], collapsed: ["components", "data"] }
    : data && onData
      ? { columns: [["report"], ["outline", "block", "components", "data"]], columnWidths: [0.66, 0.34], rowHeights: [[1], [0.2, 0.3, 0.1, 0.4]], collapsed: ["components"] }
      : { columns: [["report"], ["outline", "block", "components"]], columnWidths: [0.7, 0.3], rowHeights: [[1], [0.36, 0.36, 0.28]] };
  return <Workspace label={`Writing ${report.title}`} panels={panels} defaultLayout={{ ...layout, oneAtATime: true }} rail="right" {...(railToggles ? { railToggles } : {})} {...(height !== undefined ? { height } : {})} className="sf-report-editor" />;
}
