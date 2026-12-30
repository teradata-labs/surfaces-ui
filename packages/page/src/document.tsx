import { Button, DataSourceProvider, MenuButton, MenuGroup, MenuOption, SurfacesText, ThemeProvider, rowsToCsv } from "@surfaces-ui/components";
import "@surfaces-ui/components/styles.css";
import { pageDataSource } from "@surfaces-ui/data";
import { Icon, downloadIcon, editIcon, maximizeIcon, minimizeIcon, noteIcon } from "@surfaces-ui/icons";
import {
  DECK_PACKAGE_FORMAT,
  DECK_PACKAGE_VERSION,
  type DeckDocument,
  type DeckPackage,
  type LayoutNote,
  REPORT_PACKAGE_FORMAT,
  REPORT_PACKAGE_VERSION,
  type ReportDocument,
  type ReportPackage,
  analyticsCatalog,
  deckImageNames,
  deckLayoutNotes,
  deckPackageAddress,
  documentDataAsOf,
  documentTables,
  parseDeckPackage,
  parseReportPackage,
  reportImageNames,
  reportLayoutNotes,
  reportPackageAddress,
  validateDeck,
  validateReport,
  deckFromReport,
} from "@surfaces-ui/spec";
import { DOCX_TYPE, reportToDocx } from "@surfaces-ui/spec/docx";
import { HTML_TYPE, reportToHtml } from "@surfaces-ui/spec/html";
import { MARKDOWN_TYPE, reportToMarkdown } from "@surfaces-ui/spec/markdown";
import { PPTX_TYPE, deckToPptx, officeLook, pptxPictureFrom, zip } from "@surfaces-ui/spec/pptx";
import { XLSX_TYPE, documentToXlsx } from "@surfaces-ui/spec/xlsx";
import { type DeckAsk, DeckEditor, DeckView, ReportEditor, ReportView, analyticsRenderers, measureDeckLayout, snapshotCanvasItem, snapshotReportFigure } from "@surfaces-ui/spec/react";
import { type Mode, type Theme, defaultTheme, presetByName } from "@surfaces-ui/tokens";
import { type ReactNode, StrictMode, useEffect, useMemo, useRef, useState } from "react";
import { type Root, createRoot } from "react-dom/client";
import { type SampleAnswer, answeredBy } from "./answered.js";
import { type ConnectorHost, type ConnectorSource, connectorQuery } from "./connector.js";
import { type HeldDocument, type HeldPicture, type StoreRecord, type StoreRecords, deckQueryNotes, fromRecords, recordChanges, sameRecords, statusRecord, toRecords } from "./document-store.js";

export * from "./index.js";
export { fromRecords, recordChanges, storeKey, toRecords } from "./document-store.js";
export type { ConnectorSource } from "./connector.js";

/** What a host that keeps records gives (a Claude artifact's `db`): only what this page calls. */
interface Snapshot {
  id: string;
  exists: boolean;
  data(): StoreRecord | undefined;
  metadata: { fromCache: boolean; hasPendingWrites: boolean };
}
interface HostDb {
  doc(path: string): { set(data: StoreRecord): Promise<void>; delete(): Promise<void>; onSnapshot(next: (snap: Snapshot) => void, error?: (e: { code: string; message: string }) => void): () => void };
  collection(path: string): { onSnapshot(next: (snap: { docs: Snapshot[]; metadata: Snapshot["metadata"] }) => void, error?: (e: { code: string; message: string }) => void): () => void };
}
/** The page's host, where it has one: `window.claude` in a Claude artifact. Each capability may be missing. */
export interface DocumentHost {
  use(name: string): Promise<unknown>;
}

export interface MountDocumentOptions {
  /** A preset's name ("Berry") or a whole theme. Defaults to the first preset. */
  theme?: string | Theme;
  /** "light", "dark" or "system". Defaults to "system". */
  mode?: Mode;
  locale?: string;
  /**
   * The page's host. With it the document is kept in the host's records, where the host's agent reads and changes
   * it too; files are saved through the host; and the deck editor's chat asks the host's model. Without it the
   * document lives in the page while it is open and files are saved by the browser.
   */
  host?: DocumentHost;
  /**
   * Databases a table can be read from, each through one of the viewer's connectors (a host's `mcp`): the Data
   * panel then offers "From a source" and reads a table again on request. The document still keeps a copy of the
   * rows, so it shows and exports the same numbers with no connector at hand.
   */
  sources?: ConnectorSource[];
  /**
   * A model for the deck's chat, by its Claude API id, when the person the page is for asked for one. Left out, the
   * host picks. If it cannot answer for this viewer the host's default does, and the chat says which answered.
   */
  model?: string;
  /** Called with the document after each change, whoever made it. */
  onChange?(held: HeldDocument): void;
}

export interface MountedDocument {
  unmount(): void;
}

const COLLECTIONS = ["parts", "tables", "pictures", "themes"] as const;
/** How long a place told by a window that never said it stopped is still taken as someone presenting. */
const PRESENTING_FOR = 12 * 60 * 60 * 1000;

export function heldFromFile(file: unknown): { held: HeldDocument } | { problems: string[] } {
  const said = (problems: { path: string; message: string }[]) => ({ problems: problems.map((problem) => `${problem.path}: ${problem.message}`) });
  if ((file as { format?: unknown } | null)?.format === REPORT_PACKAGE_FORMAT) {
    const read = parseReportPackage(file);
    if ("problems" in read) return said(read.problems);
    const problems = validateReport(read.package.report, analyticsCatalog);
    if (problems.length > 0) return said(problems);
    const pictures = Object.fromEntries(Object.entries(read.package.images ?? {}).map(([name, image]) => [name, { shows: image.shows, address: reportPackageAddress(read.package, name)!, ...(image.width ? { width: image.width, height: image.height } : {}) } as HeldPicture]));
    return { held: { kind: "report", document: read.package.report, data: read.package.data ?? { tables: {} }, pictures } };
  }
  const read = parseDeckPackage(file);
  if ("problems" in read) return said(read.problems);
  const problems = validateDeck(read.package.deck, analyticsCatalog);
  if (problems.length > 0) return said(problems);
  const pictures = Object.fromEntries(Object.entries(read.package.images ?? {}).map(([name, image]) => [name, { shows: image.shows, address: deckPackageAddress(read.package, name)!, ...(image.width ? { width: image.width, height: image.height } : {}) } as HeldPicture]));
  return { held: { kind: "deck", document: read.package.deck, data: { tables: read.package.data?.tables ?? {} }, pictures } };
}

/** The bytes at an address as base64, with their kind: how a picture goes into a file. */
async function packed(address: string): Promise<{ type: string; data: string; width: number; height: number } | undefined> {
  const answer = await fetch(address);
  if (!answer.ok) return undefined;
  const blob = await answer.blob();
  const bitmap = await createImageBitmap(blob);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return { type: blob.type, data: btoa(binary), width: bitmap.width, height: bitmap.height };
}

/** The document as one file: itself, the pictures it names with their bytes, and its rows. */
async function fileOf(held: HeldDocument): Promise<DeckPackage | ReportPackage> {
  const names = held.kind === "deck" ? deckImageNames(held.document as DeckDocument) : reportImageNames(held.document as ReportDocument);
  const images: Record<string, unknown> = {};
  for (const name of names) {
    const picture = held.pictures[name];
    const bytes = picture ? await packed(picture.address).catch(() => undefined) : undefined;
    if (picture && bytes && /^image\/(png|jpeg|gif|webp)$/.test(bytes.type)) images[name] = { shows: picture.shows, ...bytes };
  }
  if (held.kind === "deck") return { format: DECK_PACKAGE_FORMAT, version: DECK_PACKAGE_VERSION, deck: held.document as DeckDocument, images: images as DeckPackage["images"], data: { source: "page", tables: held.data.tables } };
  return { format: REPORT_PACKAGE_FORMAT, version: REPORT_PACKAGE_VERSION, report: held.document as ReportDocument, images: images as ReportPackage["images"], data: held.data };
}

function DocumentApp({ start, options, theme, onThemes }: { start: HeldDocument | undefined; options: MountDocumentOptions; theme: Theme; onThemes(themes: readonly Theme[]): void }) {
  const [held, setHeld] = useState<HeldDocument | undefined>(start);
  const [showing, setShowing] = useState(false);
  const [note, setNote] = useState("");
  // The bar can be put away, and stays away on the next visit where the page may keep that.
  const [barHidden, setBarHidden] = useState(() => {
    try {
      return localStorage.getItem(BAR_KEY) === "hidden";
    } catch {
      return false;
    }
  });
  const barButton = useRef<HTMLButtonElement>(null);
  const barMoved = useRef(false);
  useEffect(() => {
    if (!barMoved.current) return;
    barMoved.current = false;
    barButton.current?.focus();
  }, [barHidden]);
  const hideBar = (hidden: boolean) => {
    barMoved.current = true;
    setBarHidden(hidden);
    try {
      localStorage.setItem(BAR_KEY, hidden ? "hidden" : "shown");
    } catch {
      // A page that may keep nothing still hides the bar for this visit.
    }
  };
  const [problems, setProblems] = useState<string[]>([]);
  // What looks wrong on the document as it is drawn: notes for the host's agent, never a reason not to draw it.
  const [layout, setLayout] = useState<LayoutNote[]>([]);
  const measured = useRef<LayoutNote[]>([]);
  // What the host gave, once it has answered: `null` is "this view has none".
  const [db, setDb] = useState<HostDb | null>();
  const [saver, setSaver] = useState<{ save(request: { filename: string; data: Blob }): Promise<unknown> } | null>();
  const [ask, setAsk] = useState<DeckAsk>();
  const [uploader, setUploader] = useState<{ upload(blob: Blob): Promise<{ id: string; url: string }> } | null>(null);
  const [readOnly, setReadOnly] = useState(false);
  const [connected, setConnected] = useState<ConnectorSource[]>([]);
  // The model as it is now, for a reader made before the host gave one.
  const askNow = useRef<DeckAsk | undefined>(undefined);
  const [runQuery, setRunQuery] = useState<(sourceId: string, sql: string) => Promise<Record<string, unknown>[]>>();
  const frame = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLInputElement>(null);
  const presenter = useRef<HTMLButtonElement | HTMLAnchorElement>(null);
  // The whole screen is being left by this page's own button, so leaving it does not also end the presenting.
  const keepShowing = useRef(false);
  const wasShowing = useRef(false);
  const [at, setAt] = useState<string>();
  // How much of the slide on show has come, held here so another window presenting this deck can be kept on it.
  const [step, setStep] = useState(0);
  // The presenter's own view: the notes open, for a window the room does not see.
  const [presenterView, setPresenterView] = useState(false);
  const me = useRef(Math.random().toString(36).slice(2));
  // The place last told to, or taken from, the other windows presenting this deck: empty until this one has a place.
  const placed = useRef("");
  // Where this window is, when that place was told (0: it is nobody's yet), and how it tells a move of its own.
  const here = useRef<{ slide: string; step: number }>(undefined);
  const stamp = useRef(0);
  const tell = useRef<(over?: boolean) => void>(undefined);
  const looking = useRef(false);
  looking.current = readOnly;
  const reading = showing && held?.kind === "report";
  const presented = showing && held?.kind === "deck" ? held.document.id || "deck" : undefined;

  // Every window presenting this deck is kept on the same slide and step. A place (`{ slide, step, by, at }`) is told
  // two ways at once and taken from either, the newest `at` winning: between this browser's own windows (a channel,
  // which is immediate), and through the host's records where there is a host (`present/main`), which reaches another
  // browser or computer but may be as late as the host's next refresh. A window that begins while another is
  // presenting takes that window's place and tells none of its own until it is moved by hand.
  useEffect(() => {
    if (!presented || db === undefined) return;
    let told = false;
    const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel(`surfaces-present:${presented}`) : undefined;
    const line: { busy: boolean; next?: StoreRecord } = { busy: false };
    // One write at a time, and only the latest place: a key held down does not queue every slide it passed.
    const write = (place: StoreRecord) => {
      if (!db) return;
      line.next = place;
      if (line.busy) return;
      line.busy = true;
      void (async () => {
        while (line.next) {
          const now = line.next;
          line.next = undefined;
          await db.doc("present/main").set(now).catch(() => undefined);
        }
        line.busy = false;
      })();
    };
    // A place another window is presenting at now: not this window's own, not one it left, not one from another day.
    const live = (place: StoreRecord | undefined): place is StoreRecord => !!place && place.by !== me.current && typeof place.slide === "string" && place.over !== true && Math.abs(Date.now() - Number(place.at)) < PRESENTING_FOR;
    const take = (place: StoreRecord | undefined) => {
      if (!live(place) || Number(place.at) <= stamp.current) return;
      const deck = heldNow.current?.kind === "deck" ? (heldNow.current.document as DeckDocument) : undefined;
      if (!deck?.slides.some((each) => each.id === place.slide)) return;
      const to = Math.max(0, Number(place.step) || 0);
      stamp.current = Number(place.at);
      placed.current = `${place.slide}/${to}`;
      setAt(place.slide as string);
      setStep(to);
    };
    tell.current = (over) => {
      if (!here.current || looking.current) return;
      // Later than any place seen, whatever this computer's clock says, so a move is never taken for an old one.
      stamp.current = Math.max(Date.now(), stamp.current + 1);
      told = !over;
      const place = { ...here.current, by: me.current, at: stamp.current, ...(over ? { over: true } : {}) };
      channel?.postMessage(place);
      write(place);
    };
    if (channel) {
      channel.onmessage = (event) => {
        const said = event.data as StoreRecord | undefined;
        if (!said?.ask) take(said);
        // A window that has just begun asks where the others are; it is answered on the channel alone.
        else if (here.current) channel.postMessage({ ...here.current, by: me.current, at: (stamp.current ||= Date.now()) });
      };
      channel.postMessage({ ask: me.current });
    }
    let settled = false;
    const stop = db?.doc("present/main").onSnapshot(
      (snap) => {
        const place = snap.exists ? snap.data() : undefined;
        take(place);
        // What the host itself holds decides how this window begins: with nobody presenting, its own place is told.
        if (snap.metadata.fromCache || settled) return;
        settled = true;
        if (stamp.current === 0 && !live(place)) tell.current?.();
      },
      () => undefined,
    );
    // A window that told a place says when it stops, so the next to begin does not go to a place nobody is at.
    const end = () => {
      if (told) tell.current?.(true);
    };
    window.addEventListener("pagehide", end);
    return () => {
      window.removeEventListener("pagehide", end);
      end();
      tell.current = undefined;
      stop?.();
      channel?.close();
    };
  }, [presented, db]);

  // This window's place is told each time it is moved here, and not when it was just taken from another window.
  useEffect(() => {
    if (!presented || held?.kind !== "deck") return;
    const slides = (held.document as DeckDocument).slides;
    const slide = slides.some((each) => each.id === at) ? at! : slides[0]!.id;
    const place = `${slide}/${step}`;
    here.current = { slide, step };
    if (placed.current === "") placed.current = place;
    if (placed.current === place || readOnly || !tell.current) return;
    placed.current = place;
    tell.current();
  }, [presented, db, readOnly, held, at, step]);

  // While presenting, the "Show toolbar" tab and the slide controls rest out of sight once the pointer has been away
  // from their edge for five seconds, and come back when it nears that edge again, on any touch, and whenever one of
  // them holds the keyboard's focus (the stylesheet's part). They stay in the tab order and the arrow keys still work.
  useEffect(() => {
    const el = frame.current;
    if (!showing || !el) return;
    const timers: { top?: ReturnType<typeof setTimeout>; bottom?: ReturnType<typeof setTimeout> } = {};
    const wake = (edge: "top" | "bottom") => {
      clearTimeout(timers[edge]);
      el.removeAttribute(`data-rest-${edge}`);
      timers[edge] = setTimeout(() => el.setAttribute(`data-rest-${edge}`, ""), REST_AFTER);
    };
    const moved = (event: PointerEvent) => {
      const box = el.getBoundingClientRect();
      const near = Math.max(REST_NEAR, box.height * 0.15);
      if (event.pointerType === "touch" || event.clientY - box.top < near) wake("top");
      if (event.pointerType === "touch" || box.bottom - event.clientY < near) wake("bottom");
    };
    wake("top");
    wake("bottom");
    el.addEventListener("pointermove", moved);
    el.addEventListener("pointerdown", moved);
    return () => {
      el.removeEventListener("pointermove", moved);
      el.removeEventListener("pointerdown", moved);
      clearTimeout(timers.top);
      clearTimeout(timers.bottom);
      el.removeAttribute("data-rest-top");
      el.removeAttribute("data-rest-bottom");
    };
  }, [showing]);

  // Whether the document has the whole screen now, however it got there or left it: the button says what it will do.
  const [whole, setWhole] = useState(false);
  useEffect(() => {
    const changed = () => setWhole(Boolean(document.fullscreenElement));
    changed();
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, []);

  // Escape in the whole screen is the browser's: it leaves the whole screen and the page is told only that it did.
  // Leaving it that way ends the presenting too, so Escape does one thing whether or not the whole screen was on.
  useEffect(() => {
    if (!showing) return;
    const changed = () => {
      if (document.fullscreenElement) return;
      if (keepShowing.current) keepShowing.current = false;
      else setShowing(false);
    };
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, [showing]);

  // A deck being presented reads Escape itself (`onExit`); a report being read has it read here.
  useEffect(() => {
    if (!reading) return;
    const pressed = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      setShowing(false);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
    document.addEventListener("keydown", pressed);
    return () => document.removeEventListener("keydown", pressed);
  }, [reading]);

  // Back in the editor, focus is where it was when the presenting began, and not nowhere.
  useEffect(() => {
    if (wasShowing.current && !showing) presenter.current?.focus();
    wasShowing.current = showing;
  }, [showing]);

  // The records the host holds, as its snapshots report them, and what this page last asked it to hold.
  const remote = useRef<StoreRecords>({});
  const settled = useRef(new Set<string>());
  askNow.current = ask;
  const heldNow = useRef(held);
  heldNow.current = held;
  const dirty = useRef(false);
  const writing = useRef(false);
  const said = useRef("");

  useEffect(() => {
    const host = options.host;
    if (!host) {
      setDb(null);
      setSaver(null);
      return;
    }
    let live = true;
    const given = <T,>(name: string, then: (value: T | null) => void) =>
      host
        .use(name)
        .then((value) => live && then((value as T | null) ?? null))
        .catch(() => live && then(null));
    given<HostDb>("db", setDb);
    given<{ save(request: { filename: string; data: Blob }): Promise<unknown> }>("downloads", setSaver);
    given<{ upload(blob: Blob): Promise<{ id: string; url: string }> }>("assets", setUploader);
    // The connectors this page was granted: the ones it names, and any other the host lists, so a connector granted
    // later (a change to what the artifact declares, not to the page) shows without the page being written again.
    given<ConnectorHost>("mcp", async (mcp) => {
      if (!mcp) return;
      const named = options.sources ?? [];
      const listed = await mcp.listTools().then((answer) => answer.servers ?? [], () => []);
      const taken = new Set(named.map((source) => source.id));
      const found: ConnectorSource[] = [];
      for (const { server } of listed) {
        if (named.some((source) => source.server === server)) continue;
        let id = server.replace(/^host:/, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "source";
        if (id === "page") id = "source";
        for (let n = 2, base = id; taken.has(id); n++) id = `${base}_${n}`;
        taken.add(id);
        // The query is sent as the person wrote it, so the dialect is only a name here.
        found.push({ id, server, dialect: /teradata/i.test(server) ? "teradata" : "postgres", displayName: server.replace(/^host:/, "") });
      }
      const all = [...named, ...found];
      if (!live || all.length === 0) return;
      setConnected(all);
      // The connector's reader wants the words alone, not what answered.
      const words = () => {
        const asked = askNow.current;
        return asked ? async (request: Parameters<DeckAsk>[0]) => { const answer = await asked(request); return typeof answer === "string" ? answer : answer.text; } : undefined;
      };
      setRunQuery(() => connectorQuery(mcp, all, { ask: words, note: setNote }));
    });
    given<(input: unknown, opts?: unknown) => Promise<SampleAnswer>>("sample", (sample) => {
      if (!sample) return;
      // The host's model takes no separate instructions, so they open the first message.
      setAsk(() => async ({ system, messages }: Parameters<DeckAsk>[0]) => {
        const answer = await sample(messages.map((message, index) => (index === 0 ? { ...message, content: `${system}\n\n---\n\n${message.content}` } : message)), { cache: false, ...(options.model ? { model: options.model } : {}) });
        return { text: answer.text, model: answeredBy(answer) };
      });
    });
    return () => {
      live = false;
    };
  }, [options.host, options.sources, options.model]);

  // The host's records: what they make is shown, unless this page has a change of its own still to write.
  useEffect(() => {
    if (!db) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const taken = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (settled.current.size < COLLECTIONS.length + 1 || dirty.current || writing.current) return;
        const read = fromRecords(remote.current, analyticsCatalog);
        if (!read) return;
        if ("problems" in read) {
          setProblems(read.problems);
          return;
        }
        setProblems([]);
        if (!heldNow.current || !sameRecords(toRecords(heldNow.current), toRecords(read.held))) setHeld(read.held);
      }, 150);
    };
    const failed = (error: { code: string; message: string }) => setNote(`The saved copy cannot be reached (${error.code}). Changes stay in this page until it is closed.`);
    const stops = [
      db.doc("doc/main").onSnapshot((snap) => {
        if (snap.exists) remote.current = { ...remote.current, "doc/main": snap.data()! };
        else {
          const { "doc/main": _gone, ...rest } = remote.current;
          remote.current = rest;
        }
        if (!snap.metadata.fromCache) settled.current.add("doc");
        taken();
      }, failed),
      ...COLLECTIONS.map((name) =>
        db.collection(name).onSnapshot((snap) => {
          const rest = Object.fromEntries(Object.entries(remote.current).filter(([path]) => !path.startsWith(`${name}/`)));
          for (const each of snap.docs) if (each.exists) rest[`${name}/${each.id}`] = each.data()!;
          remote.current = rest;
          if (!snap.metadata.fromCache) settled.current.add(name);
          taken();
        }, failed),
      ),
    ];
    return () => {
      clearTimeout(timer);
      for (const stop of stops) stop();
    };
  }, [db]);

  // A change made here is written a moment later, one record at a time, and only the records that differ.
  useEffect(() => {
    if (!held) return;
    options.onChange?.(held);
    if (!db || readOnly) return;
    if (settled.current.size < COLLECTIONS.length + 1) return;
    const wanted = toRecords(held);
    if (sameRecords(remote.current, wanted)) return;
    dirty.current = true;
    const timer = setTimeout(async () => {
      if (writing.current) return;
      writing.current = true;
      try {
        const changes = recordChanges(remote.current, toRecords(heldNow.current!));
        for (const [path, record] of changes.set) await db.doc(path).set(record);
        for (const path of changes.remove) await db.doc(path).delete();
        dirty.current = false;
        setNote("Saved.");
      } catch (error) {
        const code = (error as { code?: string }).code;
        if (code === "invalid_argument") {
          setReadOnly(true);
          setNote("This copy could not be saved: you may only look at this document, or one part is too large to keep (256 KB). Changes stay in this page until it is closed.");
        } else setNote(`Not saved yet (${code ?? "unavailable"}). It is tried again with the next change.`);
      } finally {
        writing.current = false;
      }
    }, 700);
    return () => clearTimeout(timer);
  }, [held, db, readOnly, options]);

  // How the document looks is read a moment after it changes, once its type is loaded: what its own numbers say
  // (words at a slide's edge, words over words, words that stand in for words), and for a deck what the slides drawn in
  // the editor's list show is cut off. While the deck is being presented that list is not on screen, so what was
  // measured last is kept.
  const looked = held?.document;
  const lookedKind = held?.kind;
  useEffect(() => {
    if (!looked) return;
    let live = true;
    const timer = setTimeout(async () => {
      await document.fonts?.ready.catch(() => undefined);
      if (!live) return;
      let next: LayoutNote[];
      if (lookedKind === "deck") {
        const deck = looked as DeckDocument;
        const now = showing || !frame.current ? undefined : measureDeckLayout(frame.current, deck);
        if (now) measured.current = now;
        const slides = new Set(deck.slides.map((slide) => slide.id));
        next = [...deckLayoutNotes(deck), ...deckQueryNotes(deck, documentTables(held?.data)), ...measured.current.filter((note) => slides.has(note.part))];
      } else next = reportLayoutNotes(looked as ReportDocument);
      setLayout((before) => (JSON.stringify(before) === JSON.stringify(next) ? before : next));
    }, 900);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [looked, lookedKind, showing, held?.data]);

  // What the document's theme asked for and did not get as asked: a name that is no theme, a chart tone its accent
  // cannot lead, an accent too faint for a background and the colour used in its place.
  const themeAsked = held?.document.theme;
  const themeKey = JSON.stringify(themeAsked ?? null);
  // The document's own themes (a brand's, kept as `themes/<name>`): given to the page around it, so the document's
  // theme, the Look section and the files may all name one.
  const themesKey = JSON.stringify((held?.themes ?? []).map((each) => [each.name, each.given]));
  const ownThemes = useMemo(() => (held?.themes ?? []).map((each) => each.theme), [themesKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => onThemes(ownThemes), [ownThemes]); // eslint-disable-line react-hooks/exhaustive-deps
  const themeProblemsKey = (held?.themeProblems ?? []).join("\n");
  const refused = useMemo(
    () => [...(held?.themeProblems ?? []), ...(themeAsked ? officeLook(themeAsked, theme, "light", { themes: ownThemes }).problems : [])],
    [themeKey, theme, ownThemes, themeProblemsKey], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // What is wrong with the saved records, and what looks wrong on the document shown, go where the host's agent can read them.
  useEffect(() => {
    if (!db || readOnly || settled.current.size < COLLECTIONS.length + 1) return;
    const record = statusRecord(problems, layout, refused);
    const text = JSON.stringify(record);
    if (said.current === text) return;
    said.current = text;
    void db
      .doc("status/main")
      .set(record)
      .catch(() => undefined);
  }, [problems, layout, refused, db, readOnly]);

  const tables = useMemo(() => documentTables(held?.data), [held?.data]);
  const dataSource = useMemo(() => pageDataSource({ tables }), [tables]);
  const asOf = documentDataAsOf(held?.data);

  if (!held) {
    return (
      <div className="sf-document" ref={frame}>
        <p className="sf-document-empty" role="status">
          {problems.length > 0 ? "The saved document has problems and cannot be drawn yet:" : db === undefined || (db && settled.current.size < COLLECTIONS.length + 1) ? "Opening the document." : "There is no document here yet."}
        </p>
        {problems.length > 0 ? (
          <ul className="sf-document-problems">
            {problems.slice(0, 12).map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        ) : null}
      </div>
    );
  }

  const resolve = (name: string) => held.pictures[name]?.address;
  const images = Object.entries(held.pictures).map(([name, picture]) => ({ name, shows: picture.shows }));
  const change = (next: Partial<HeldDocument>) => setHeld((now) => (now ? { ...now, ...next } : now));
  const addImage = async (file: File) => {
    const bitmap = await createImageBitmap(file);
    const shows = file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ");
    let name = `picture-${Object.keys(held.pictures).length + 1}`;
    while (name in held.pictures) name += "x";
    // The host keeps the file where it can; otherwise the page holds it, and it is saved with the document only if small.
    const kept = uploader ? await uploader.upload(file).catch(() => undefined) : undefined;
    const address = kept ? kept.url : await new Promise<string>((done, fail) => Object.assign(new FileReader(), { onload: (event: ProgressEvent<FileReader>) => done(String(event.target!.result)), onerror: () => fail(new Error("The picture could not be read.")) }).readAsDataURL(file));
    change({ pictures: { ...held.pictures, [name]: { shows, address, ...(kept ? { asset: kept.id } : {}), width: bitmap.width, height: bitmap.height } } });
    if (!kept && db) setNote("This picture is kept in this page only: this view cannot upload files.");
    return { name, shows, width: bitmap.width, height: bitmap.height };
  };

  const hand = async (content: BlobPart, type: string, filename: string) => {
    const data = new Blob([content], { type });
    if (saver) await saver.save({ filename, data });
    else {
      const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(data), download: filename });
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }
  };
  // A file is written in the document's own theme, not the page's: its colours, its chart colours and its typeface,
  // and so is a picture taken of what has no shape in the file. Slides are written in the mode a person is looking
  // at; a report always in light, since it is written on white paper.
  const asked = held.document.theme;
  const seen: "light" | "dark" = (() => {
    const mode = asked?.mode ?? options.mode ?? "system";
    return mode === "system" ? (typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : mode;
  })();
  const lookFor = (mode: "light" | "dark") => officeLook(asked, theme, mode, { themes: ownThemes });
  const wrap = (mode: Mode) => (node: ReactNode) => (
    <SurfacesText>
      <ThemeProvider initialTheme={lookFor("light").theme} initialMode={mode} storage={null} scope="scoped">
        <DataSourceProvider dataSource={dataSource}>{node}</DataSourceProvider>
      </ThemeProvider>
    </SurfacesText>
  );
  // A table that reads one of the document's tables whole is a table in the file, and a plain chart of one a chart.
  const rows = (_source: string, sql: string) => {
    const named = /^\s*select\s+\*\s+from\s+"?(\w+)"?\s*;?\s*$/i.exec(sql)?.[1];
    return named ? tables[named] : undefined;
  };
  const image = async (name: string) => {
    const address = resolve(name);
    return address ? pptxPictureFrom(address) : undefined;
  };
  const id = held.document.id || held.kind;
  const save = async (kind: "pptx" | "word" | "html" | "markdown" | "file" | "deck" | "excel" | "csv") => {
    setNote("Writing the file…");
    // A host asks the person to confirm a save in a dialog of its own, which the whole screen would cover: the save
    // would then wait on a question nobody can see. So the whole screen is left first; the presenting view stays.
    if (saver && document.fullscreenElement) {
      // Leaving the whole screen ends the presenting unless the page says it did the leaving.
      keepShowing.current = showing;
      await document.exitFullscreen().catch(() => undefined);
    }
    try {
      if (kind === "file") {
        await hand(JSON.stringify(await fileOf(held)), "application/json", `${id}.${held.kind === "deck" ? "sfdeck" : "sfreport"}.json`);
        setNote("Saved the file.");
      } else if (kind === "csv") {
        // Each saved table as a CSV file: one file for one table, a zip of them for more. The mark at the head lets Excel read it as UTF-8.
        const names = Object.keys(tables);
        if (names.length === 0) setNote("There are no tables to save: the document keeps no data of its own.");
        else {
          // Two tables whose names differ only in what a file name cannot hold still get a file each.
          const safe = (name: string) => `${name.replace(/[^\w.-]+/g, "-") || "table"}${names.filter((each) => each.replace(/[^\w.-]+/g, "-") === name.replace(/[^\w.-]+/g, "-")).length > 1 ? `-${names.indexOf(name) + 1}` : ""}`;
          const csv = (name: string) => `\uFEFF${rowsToCsv(tables[name]!)}`;
          if (names.length === 1) await hand(csv(names[0]!), "text/csv;charset=utf-8", `${safe(names[0]!)}.csv`);
          else await hand(zip(names.map((name): [string, string] => [`${safe(name)}.csv`, csv(name)])) as BlobPart, "application/zip", `${id}-data.zip`);
          setNote(`Saved ${names.length} table(s) as CSV.`);
        }
      } else if (kind === "excel") {
        // The data behind the document: its tables a sheet each, and its charts as charts of Excel's own.
        const look = lookFor("light");
        const made = await documentToXlsx(held.document, {
          rows,
          tables: Object.entries(tables).map(([name, list]) => ({ name, rows: list })),
          look: { text: look.colors.text, muted: look.colors.muted, border: look.colors.border, series: look.colors.series, font: look.font },
          ...(asOf ? { dataAsOf: asOf } : {}),
        });
        await hand(made.file as BlobPart, XLSX_TYPE, `${id}.xlsx`);
        const count = (holds: string) => made.sheets.filter((sheet) => sheet.holds === holds).length;
        setNote(`Saved the Excel workbook: ${count("table")} table(s) and ${count("chart")} chart(s).`);
      } else if (kind === "deck") {
        // A report as a deck to go on working on: the same pictures and tables, in a file this page opens.
        await hand(JSON.stringify(await fileOf({ ...held, kind: "deck", document: deckFromReport(held.document as ReportDocument) })), "application/json", `${id}.sfdeck.json`);
        setNote("Saved the report as a deck. Open the file here to work on its slides.");
      } else if (kind === "pptx") {
        // A report is written as slides: its figures and the words before them, a slide each (`deckFromReport`).
        const deck = held.kind === "report" ? deckFromReport(held.document as ReportDocument) : (held.document as DeckDocument);
        const made = await deckToPptx(deck, analyticsCatalog, {
          colors: lookFor(seen).colors,
          font: lookFor(seen).font,
          image,
          rows,
          ...(asOf ? { dataAsOf: asOf } : {}),
          snapshot: (slide, item) => snapshotCanvasItem(slide.canvas, item, { catalog: analyticsCatalog, renderers: analyticsRenderers, resolveImage: resolve, wrap: wrap(seen) }),
        });
        await hand(made.file as BlobPart, PPTX_TYPE, `${id}.pptx`);
        setNote(`Saved the PowerPoint file.${made.charted.length > 0 ? ` ${made.charted.length} chart(s) can be edited in PowerPoint.` : ""}`);
      } else {
        const report = held.document as ReportDocument;
        const made = await (kind === "word" ? reportToDocx : kind === "html" ? reportToHtml : reportToMarkdown)(report, analyticsCatalog, {
          image,
          rows,
          snapshot: (doc, component) => snapshotReportFigure(doc, component, { catalog: analyticsCatalog, renderers: analyticsRenderers, resolveImage: resolve, wrap: wrap("light") }),
          // Only Word's writer takes these; the others are drawn by whoever opens them.
          ...(kind === "word" ? { seriesColors: lookFor("light").colors.series, font: lookFor("light").font } : {}),
          ...(asOf ? { dataAsOf: asOf } : {}),
        });
        // Markdown with pictures is a folder: the text and its pictures, zipped.
        const beside = (made as { pictures?: { path: string; bytes: Uint8Array }[] }).pictures ?? [];
        if (beside.length > 0) await hand(zip([[`${id}.md`, made.file], ...beside.map((each): [string, Uint8Array] => [each.path, each.bytes])]) as BlobPart, "application/zip", `${id}.zip`);
        else await hand(made.file as BlobPart, kind === "word" ? DOCX_TYPE : kind === "html" ? HTML_TYPE : MARKDOWN_TYPE, `${id}.${kind === "word" ? "docx" : kind === "html" ? "html" : "md"}`);
        setNote(made.leftOut.length > 0 ? `Saved. ${made.leftOut.length} figure(s) are only a line in the file.` : "Saved the file.");
      }
    } catch (error) {
      const code = (error as { code?: string }).code;
      setNote(code === "declined" ? "Not saved: the save was declined." : `Could not save it. ${error instanceof Error ? error.message : ((error as { message?: string }).message ?? String(error))}`);
    }
  };
  const open = async (file: File) => {
    try {
      const read = heldFromFile(JSON.parse(await file.text()));
      if ("problems" in read) throw new Error(read.problems.slice(0, 4).join(" "));
      // A file carries no themes of its own: the ones kept here stay, so a document that names one is still drawn in it.
      setHeld({ ...read.held, ...(held?.themes ? { themes: held.themes } : {}) });
      setAt(undefined);
      setNote(`Opened "${file.name}".`);
    } catch (error) {
      setNote(`Could not open it. ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  const full = () => {
    // A host may refuse the whole screen; the document then fills the page it has.
    if (document.fullscreenElement) {
      keepShowing.current = showing;
      void document.exitFullscreen().catch(() => undefined);
    } else void frame.current?.requestFullscreen?.().catch(() => undefined);
  };
  const present = () => {
    setStep(0);
    placed.current = "";
    stamp.current = 0;
    setShowing(true);
    void frame.current?.requestFullscreen?.().catch(() => undefined);
  };
  const leave = () => {
    setShowing(false);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  };
  // One file a press away, and the rest in a menu: the bar stays short however many files there are.
  const first = held.kind === "deck" ? (["pptx", "PowerPoint"] as const) : (["word", "Word"] as const);
  const firstFile = (
      <Button size="sm" title={held.kind === "deck" ? "A PowerPoint file: the words stay editable, and so does a plain chart of the deck's own data. Any other chart is a picture." : "A Word file of the report."} onClick={() => void save(first[0])}>
        {first[1]}
      </Button>
  );
  const exports = (
      <MenuButton label="Save and export" icon={showing ? <Icon icon={downloadIcon} /> : undefined} iconOnly={showing}>
        <MenuGroup label={held.kind === "deck" ? "The deck" : "The report"}>
          <MenuOption detail={held.kind === "deck" ? "Slides to edit in PowerPoint" : "To edit in Word"} onSelect={() => void save(first[0])}>
            {first[1]}
          </MenuOption>
          {held.kind === "report" ? (
            <>
              <MenuOption detail="One page for a browser" onSelect={() => void save("html")}>
                HTML
              </MenuOption>
              <MenuOption detail="Plain text with its pictures" onSelect={() => void save("markdown")}>
                Markdown
              </MenuOption>
            </>
          ) : null}
        </MenuGroup>
        {held.kind === "report" ? (
          <MenuGroup label="As slides">
            <MenuOption detail="A slide for each figure, in PowerPoint" onSelect={() => void save("pptx")}>
              PowerPoint slides
            </MenuOption>
            <MenuOption detail="A deck file to open here and edit" onSelect={() => void save("deck")}>
              Deck to edit
            </MenuOption>
          </MenuGroup>
        ) : null}
        <MenuGroup label="The data">
          <MenuOption detail="A sheet for each table, charts as Excel charts" onSelect={() => void save("excel")}>
            Excel workbook
          </MenuOption>
          <MenuOption detail="A file for each table" onSelect={() => void save("csv")}>
            CSV files
          </MenuOption>
        </MenuGroup>
        <MenuGroup label="This document">
          <MenuOption detail="The document, its pictures and data, to open here again" onSelect={() => void save("file")}>
            Save as JSON
          </MenuOption>
          <MenuOption detail="A deck or report saved from here as JSON" onSelect={() => opener.current?.click()}>
            Open a JSON file
          </MenuOption>
        </MenuGroup>
      </MenuButton>
  );
  const deck = held.kind === "deck" ? (held.document as DeckDocument) : undefined;
  const report = held.kind === "report" ? (held.document as ReportDocument) : undefined;
  const current = deck ? (deck.slides.some((slide) => slide.id === at) ? at! : deck.slides[0]!.id) : "";
  const editorData = {
    data: held.data,
    onData: (data: HeldDocument["data"]) => change({ data }),
    ...(runQuery && connected.length > 0
      ? { sources: connected.map((source) => ({ id: source.id, label: source.displayName ?? source.server })), runQuery }
      : options.host
        ? { noSource: "No database is connected to this document yet. Ask Claude, in the conversation, to connect one of your connectors to it (Teradata, for example). It then shows here as “From a source”, and you write the query." }
        : {}),
  };

  // Something a person must read brings the bar back: a change that was not shown has nowhere else to be said.
  const barShown = !barHidden || problems.length > 0;
  // Working on the document, the bar is shown and hidden from the editor's rail, with its panels.
  const railToggles = [{ id: "bar", label: "Toolbar", icon: BAR_ICON, shown: barShown, onToggle: (shown: boolean) => hideBar(!shown) }];
  const status = problems.length > 0 ? `A change from outside this page was not shown: ${problems[0]}` : note || (db ? "Changes are saved as you make them." : db === null ? "Changes are kept in this page while it is open. Save as JSON to keep them." : "");

  return (
    <div className="sf-document" ref={frame} data-showing={showing ? "" : undefined}>
      {barShown ? (
        <header className="sf-document-bar" data-ribbon={showing ? undefined : ""}>
          <span className="sf-document-name">
            <strong className="sf-document-title">{held.document.title}</strong>
            <span className="sf-document-note" role="status">
              {status}
            </span>
          </span>
          <span className="sf-document-group" role="group" aria-label="Files">
            {/* While presenting the bar is pictures with tooltips, so it takes little of the slide's room: the first file is in the menu. */}
            {showing ? null : firstFile}
            {exports}
          </span>
          <span className="sf-document-group" role="group" aria-label="View">
            {showing ? (
              <>
                <Button size="sm" iconOnly icon={<Icon icon={editIcon} />} label="Edit" title="Edit: back to the editor (Esc)" onClick={leave} />
                {deck ? (
                  <Button
                    size="sm"
                    iconOnly
                    icon={<Icon icon={noteIcon} />}
                    label="Presenter view"
                    aria-pressed={presenterView}
                    title="Presenter view: your own view, with the notes open. Use it in a second window of this deck that the room does not see: every window presenting the deck stays on the same slide."
                    onClick={() => {
                      setPresenterView(!presenterView);
                      setNote(presenterView ? "" : "Presenter view. Open this deck in a second window and press Present there for the room: it goes to this slide, and both stay together.");
                    }}
                  />
                ) : null}
              </>
            ) : null}
            {showing ? (
              <Button size="sm" iconOnly icon={<Icon icon={whole ? minimizeIcon : maximizeIcon} />} label={whole ? "Exit full screen" : "Full screen"} title={whole ? "Exit full screen" : "Full screen"} onClick={full} />
            ) : (
              <Button size="sm" onClick={full}>
                {whole ? "Exit full screen" : "Full screen"}
              </Button>
            )}
            {showing ? null : (
              <Button
                ref={presenter}
                size="sm"
                variant="primary"
                title={deck ? "Present: the slides alone. The arrow keys move, N shows the notes and Esc comes back to the editor. A second window that presents this deck follows this one." : "Read: the report alone. Esc comes back to the editor."}
                onClick={present}
              >
                {deck ? "Present" : "Read"}
              </Button>
            )}
          </span>
          {showing ? (
            <button ref={barButton} type="button" className="sf-document-fold" aria-expanded="true" aria-label="Hide this bar" title="Hide this bar" onClick={() => hideBar(true)}>
              <span className="sf-document-caret" aria-hidden="true" />
            </button>
          ) : null}
        </header>
      ) : (
        <>
          <span className="sf-visually-hidden" role="status">
            {status}
          </span>
          {showing ? (
          <button ref={barButton} type="button" className="sf-document-fold" data-away="" aria-expanded="false" title="Show the bar: files, full screen and back to the editor" onClick={() => hideBar(false)}>
            Show toolbar
            <span className="sf-document-caret" aria-hidden="true" />
          </button>
          ) : null}
        </>
      )}
      <input
        ref={opener}
        type="file"
        accept=".json,application/json"
        hidden
        aria-label="A deck or report file"
        onChange={(event) => {
          const given = event.target.files?.[0];
          event.target.value = "";
          if (given) void open(given);
        }}
      />
      <main className="sf-document-main" data-scrolls={showing && report ? "" : undefined}>
        <DataSourceProvider dataSource={dataSource}>
          {deck && showing ? <DeckView deck={deck} catalog={analyticsCatalog} renderers={analyticsRenderers} fit="box" presenting presenter={presenterView} onExit={leave} current={current} onCurrent={setAt} step={step} onStep={setStep} resolveImage={resolve} {...(asOf ? { dataAsOf: asOf } : {})} /> : null}
          {deck && !showing ? (
            <DeckEditor
              deck={deck}
              onChange={(next) => change({ document: next })}
              catalog={analyticsCatalog}
              renderers={analyticsRenderers}
              images={images}
              resolveImage={resolve}
              onAddImage={addImage}
              {...editorData}
              railToggles={railToggles}
              {...(ask ? { ask } : {})}
              {...(asOf ? { dataAsOf: asOf } : {})}
              print={!options.host}
              defaultCurrent={current}
              onCurrent={setAt}
              height="100%"
            />
          ) : null}
          {report && showing ? <ReportView report={report} catalog={analyticsCatalog} renderers={analyticsRenderers} resolveImage={resolve} {...(asOf ? { dataAsOf: asOf } : {})} /> : null}
          {report && !showing ? (
            <ReportEditor report={report} onChange={(next) => change({ document: next })} catalog={analyticsCatalog} renderers={analyticsRenderers} images={images} resolveImage={resolve} onAddImage={addImage} {...editorData} railToggles={railToggles} {...(asOf ? { dataAsOf: asOf } : {})} height="100%" />
          ) : null}
        </DataSourceProvider>
      </main>
    </div>
  );
}

const BAR_KEY = "sf-document-bar";

/** While presenting: how long the pointer is away from an edge before that edge's controls rest, and how near (in pixels, at least) brings them back. */
const REST_AFTER = 5000;
const REST_NEAR = 96;

/** The rail's picture for the bar: a page with a band across its top. Drawn as the rail's own icons are. */
const BAR_ICON = (
  <svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 5h18v14H3z M3 10h18 M7 7.5h3 M13 7.5h2" />
  </svg>
);

const STYLE = `
.sf-scope:has(>.sf-document){height:100%}
.sf-document{display:flex;flex-direction:column;height:100%;min-height:0;background:var(--sf-color-bg,Canvas);color:var(--sf-color-text,CanvasText)}
.sf-document{position:relative}
.sf-document-bar{display:flex;align-items:center;gap:var(--sf-space-3,12px);padding:var(--sf-space-1,4px) var(--sf-space-3,12px);flex-wrap:wrap;border-bottom:1px solid var(--sf-color-border,rgba(128,128,128,.3))}
.sf-document-bar[data-ribbon]{padding-block:var(--sf-space-2,8px)}
.sf-document-name{flex:1 1 12rem;min-width:0;display:flex;flex-direction:column;gap:2px}
.sf-document-bar:not([data-ribbon]) .sf-document-name{flex-direction:row;align-items:baseline;gap:var(--sf-space-3,12px)}
.sf-document-title{font:600 var(--sf-font-size-sm,13px)/1.3 var(--sf-font-sans,system-ui,sans-serif)}
.sf-document-bar[data-ribbon] .sf-document-title{font-size:var(--sf-font-size-base,15px)}
.sf-document-note{min-width:0;font:var(--sf-font-size-xs,12px)/1.4 var(--sf-font-sans,system-ui,sans-serif);color:var(--sf-color-muted,GrayText)}
.sf-document-group{display:flex;align-items:center;gap:var(--sf-space-1,4px);flex-wrap:wrap}
.sf-document-group+.sf-document-group{padding-inline-start:var(--sf-space-3,12px);border-inline-start:1px solid var(--sf-color-border,rgba(128,128,128,.3))}
.sf-document-bar .sf-popover,.sf-document-bar .sf-menu-button{display:inline-flex}
.sf-document-bar .sf-button{box-sizing:border-box;height:var(--sf-target-min,24px);min-height:0;padding:0 var(--sf-space-2,8px);font-size:var(--sf-font-size-xs,12px);line-height:1}
.sf-document-bar[data-ribbon] .sf-button{height:calc(var(--sf-target-min,24px) + var(--sf-space-2,8px));padding:0 var(--sf-space-3,12px);font-size:var(--sf-font-size-sm,13px)}
.sf-document-fold{display:inline-flex;align-items:center;justify-content:center;gap:var(--sf-space-2,8px);box-sizing:border-box;min-width:var(--sf-target-min,24px);height:var(--sf-target-min,24px);padding:0;border:1px solid transparent;border-radius:var(--sf-radius-sm,4px);background:transparent;color:inherit;font:var(--sf-font-size-xs,12px)/1 var(--sf-font-sans,system-ui,sans-serif);cursor:pointer}
.sf-document-fold:hover{background:var(--sf-color-fill-2,rgba(128,128,128,.16))}
.sf-document-fold:focus-visible{outline:2px solid var(--sf-color-focus,Highlight);outline-offset:1px}
.sf-document-fold[data-away]{position:absolute;inset-block-start:0;inset-inline-end:var(--sf-space-3,12px);z-index:5;padding:0 var(--sf-space-2,8px);border-color:var(--sf-color-border,rgba(128,128,128,.3));border-block-start:0;border-start-start-radius:0;border-start-end-radius:0;background:var(--sf-color-surface,Canvas)}
.sf-document-fold[data-away]:not(:hover):not(:focus-visible){opacity:.7}
.sf-document[data-showing] .sf-document-fold[data-away],.sf-document[data-showing] .sf-deck-bar{transition:opacity .3s}
.sf-document[data-rest-top] .sf-document-fold[data-away]:not(:hover):not(:focus-visible){opacity:0}
.sf-document[data-rest-bottom] .sf-deck-bar:not(:hover):not(:focus-within){opacity:0}
@media (prefers-reduced-motion:reduce){.sf-document[data-showing] .sf-document-fold[data-away],.sf-document[data-showing] .sf-deck-bar{transition:none}}
.sf-document-caret{width:.4em;height:.4em;border:solid currentColor;border-width:1.5px 0 0 1.5px;rotate:45deg;margin-block-start:.2em}
.sf-document-fold[data-away] .sf-document-caret{rotate:-135deg;margin-block:0 .25em}
.sf-document-main{flex:1 1 auto;min-height:0;display:grid;grid-template-rows:minmax(0,1fr);grid-template-columns:minmax(0,1fr)}
.sf-document-main[data-scrolls]{display:block;overflow:auto}
.sf-document:fullscreen{background:var(--sf-color-bg,Canvas)}
.sf-document-empty,.sf-document-problems{margin:16px;font:14px/1.5 var(--sf-font-sans,system-ui,sans-serif)}
`;

/**
 * Draws a document to work on (a deck or a report, from its file: `surfaces-deck` or `surfaces-report`) into an
 * element: its editor, a way to present or read it on the whole screen, and its files (PowerPoint for a deck; Word,
 * HTML and Markdown for a report; and the document's own file).
 *
 *   surfaces.mountDocument(document.getElementById("app"), file, { host: window.claude })
 *
 * With a host (`window.claude` in a Claude artifact) the document is kept in the host's records, a record for each
 * slide or block, where the host's agent reads and changes it as well, and the page shows a change from outside as it
 * arrives. `file` may then be left out: the page shows what the records hold. The element needs a height.
 */
export function mountDocument(element: Element, file?: unknown, options: MountDocumentOptions = {}): MountedDocument {
  let start: HeldDocument | undefined;
  if (file !== undefined && file !== null) {
    const read = heldFromFile(file);
    if ("problems" in read) throw new Error(`The document has problems:\n${read.problems.join("\n")}`);
    start = read.held;
  }
  const theme = typeof options.theme === "string" ? (presetByName(options.theme) ?? defaultTheme) : (options.theme ?? defaultTheme);
  if (!document.getElementById("sf-document-style")) document.head.append(Object.assign(document.createElement("style"), { id: "sf-document-style", textContent: STYLE }));
  const root: Root = createRoot(element);
  // The document's own themes are only known once its records are read, so the page's theme is given them then.
  function Themed() {
    const [themes, setThemes] = useState<readonly Theme[]>([]);
    return (
      <ThemeProvider initialTheme={theme} initialMode={options.mode ?? "system"} storage={null} scope="scoped" themes={themes}>
        <DocumentApp start={start} options={options} theme={theme} onThemes={setThemes} />
      </ThemeProvider>
    );
  }
  root.render(
    <StrictMode>
      <SurfacesText locale={options.locale}>
        <Themed />
      </SurfacesText>
    </StrictMode>,
  );
  return { unmount: () => root.unmount() };
}
