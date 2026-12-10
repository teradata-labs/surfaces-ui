/**
 * What the desktop app (Wails, `desktop/`) adds to the page: the system's own save dialog. In a browser there is no
 * bridge and files download as usual, so the page is the same in both.
 */
interface DesktopBridge {
  SaveFile(name: string, dataBase64: string): Promise<string>;
  ShowInFolder(path: string): Promise<void>;
  FindBlender(): Promise<BlenderInfo>;
  RenderInBlender(name: string, bakeJson: string, options: RenderOptions): Promise<string>;
  CancelRender(): Promise<void>;
}

/** Mirrors `BlenderInfo`, `RenderOptions` and `RenderProgress` in desktop/blender.go. */
export interface BlenderInfo {
  path: string;
  version: string;
  settingsFile: string;
}
export interface RenderOptions {
  engine: "auto" | "cycles" | "eevee";
  percent: number;
  /** A frame to render as a PNG, or -1 for the video. */
  still: number;
  saveBlend: boolean;
}
export interface RenderProgress {
  done: number;
  total: number;
  line?: string;
  state: "running" | "done" | "failed" | "cancelled";
  path?: string;
}

/** Follows a desktop render; returns the function that stops following. Nothing happens in a browser. */
export function onRenderProgress(listen: (p: RenderProgress) => void): () => void {
  const events = (globalThis as { runtime?: { EventsOn?(name: string, cb: (p: RenderProgress) => void): () => void } }).runtime;
  return events?.EventsOn?.("diorama:render", listen) ?? (() => {});
}

export function desktop(): DesktopBridge | undefined {
  return (globalThis as { go?: { main?: { App?: DesktopBridge } } }).go?.main?.App;
}

/** Saves a file a person made. Returns where it went on the desktop, "" when they cancelled, undefined in a browser. */
export async function saveFile(blob: Blob, name: string): Promise<string | undefined> {
  const bridge = desktop();
  if (bridge) return bridge.SaveFile(name, await toBase64(blob));
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return undefined;
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ""));
    reader.onerror = () => reject(reader.error ?? new Error("The file could not be read"));
    reader.readAsDataURL(blob);
  });
}

/** Words for where a file went, for a status line. */
export function savedText(where: string | undefined, name: string): string | undefined {
  if (where === undefined) return `Downloaded ${name}.`;
  if (where === "") return undefined;
  return `Saved to ${where}.`;
}
