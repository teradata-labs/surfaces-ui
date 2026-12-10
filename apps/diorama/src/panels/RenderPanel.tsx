import { Button, Notice, SegmentedControl, Select, Switch } from "@surfaces-ui/components";
import { useEffect, useState } from "react";
import { type BlenderInfo, type RenderOptions, type RenderProgress, desktop, onRenderProgress, saveFile, savedText } from "../desktop.js";
import { bakeJson, bakeStory, captionsSrt } from "../render/bake.js";
import type { Story } from "../story/schema.js";
import { type Playhead, fileName } from "./StagePanel.js";

const QUALITY = [
  { value: "25", label: "Draft (480 × 270)" },
  { value: "50", label: "Preview (960 × 540)" },
  { value: "100", label: "Full HD (1920 × 1080)" },
];

const ENGINE_TEXT: Record<RenderOptions["engine"], string> = {
  auto: "Cycles for clay, EEVEE for the rest",
  cycles: "Cycles: light traced, slower, best for clay",
  eevee: "EEVEE: fast, best for toon and paper",
};

/**
 * The final render: the story baked frame by frame (`render/bake.ts`) and drawn by Blender with
 * `public/blender/diorama_render.py`. On the desktop the app runs Blender itself and shows its progress; in a browser
 * the page saves the bake and says the one command to run.
 */
export function RenderPanel({ story, playhead }: { story: Story; playhead: Playhead }) {
  const bridge = desktop();
  const [blender, setBlender] = useState<BlenderInfo | undefined>();
  const [options, setOptions] = useState<RenderOptions>({ engine: "auto", percent: 50, still: -1, saveBlend: false });
  const [what, setWhat] = useState<"video" | "still">("video");
  const [progress, setProgress] = useState<RenderProgress | undefined>();
  const [message, setMessage] = useState<string | undefined>();
  const name = fileName(story.title);

  useEffect(() => {
    if (!bridge) return;
    void bridge.FindBlender().then(setBlender, () => setBlender({ path: "", version: "", settingsFile: "" }));
    return onRenderProgress((p) => {
      setProgress(p);
      if (p.state === "done") setMessage(p.path ? `Rendered to ${p.path}.` : "Rendered.");
      if (p.state === "failed") setMessage(`Blender stopped: ${p.line ?? "no reason given"}`);
      if (p.state === "cancelled") setMessage("Render stopped.");
    });
  }, [bridge]);

  const bake = () => bakeStory(story, { fps: 24 });
  const stillFrame = () => Math.round(playhead.time * 24);
  const running = progress?.state === "running";

  const exportBake = async () => {
    const b = bake();
    try {
      const where = await saveFile(new Blob([bakeJson(b)], { type: "application/json" }), `${name}.bake.json`);
      const text = savedText(where, `${name}.bake.json`);
      if (text) {
        await saveFile(new Blob([captionsSrt(b)], { type: "text/plain" }), `${name}.srt`);
        setMessage(`${text} Captions are in ${name}.srt.`);
      }
    } catch (e) {
      setMessage(`Not saved: ${(e as Error).message}`);
    }
  };

  const render = async () => {
    if (!bridge) return;
    setMessage(undefined);
    try {
      const out = await bridge.RenderInBlender(name, bakeJson(bake()), { ...options, still: what === "still" ? stillFrame() : -1 });
      if (out) setProgress({ state: "running", done: 0, total: what === "still" ? 1 : 0, line: "Starting Blender" });
    } catch (e) {
      setMessage(`Not started: ${String((e as Error).message ?? e)}`);
    }
  };

  const percent = progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div className="dio-form">
      <p className="dio-muted">
        The stage is for working; Blender makes the finished film. It draws the same frames with real light, soft shadows and, for clay, a shallow focus.
      </p>
      <SegmentedControl<"video" | "still">
        label="Render"
        value={what}
        options={[
          { value: "video", label: "The whole story" },
          { value: "still", label: `This moment (${playhead.time.toFixed(1)} s)` },
        ]}
        onChange={setWhat}
      />
      <div className="dio-grid2">
        <Select label="Size" value={String(options.percent)} options={QUALITY} onChange={(v) => setOptions((o) => ({ ...o, percent: Number(v) }))} />
        <Select
          label="Renderer"
          value={options.engine}
          options={[
            { value: "auto", label: "Pick for the look" },
            { value: "cycles", label: "Cycles" },
            { value: "eevee", label: "EEVEE" },
          ]}
          onChange={(engine) => setOptions((o) => ({ ...o, engine: engine as RenderOptions["engine"] }))}
        />
      </div>
      <p className="dio-muted">{ENGINE_TEXT[options.engine]}.</p>

      {bridge ? (
        blender === undefined ? (
          <p className="dio-muted">Looking for Blender…</p>
        ) : blender.path ? (
          <>
            <Switch label="Also save a Blender file to change by hand" checked={options.saveBlend} onChange={(saveBlend) => setOptions((o) => ({ ...o, saveBlend }))} />
            <div className="dio-row">
              <Button variant="primary" size="sm" onClick={() => void render()} busy={running} disabled={running}>
                Render in Blender
              </Button>
              {running ? (
                <Button size="sm" variant="quiet" onClick={() => void bridge.CancelRender()}>
                  Stop
                </Button>
              ) : null}
            </div>
            <p className="dio-muted">{blender.version || blender.path}</p>
          </>
        ) : (
          <Notice tone="info">
            Blender was not found. Install it from blender.org (4.0 or later), or put its full path in {blender.settingsFile || "the settings file"} as DIORAMA_BLENDER=…, then reopen Diorama.
          </Notice>
        )
      ) : null}

      {running ? (
        <div className="dio-progress">
          <progress max={100} value={progress.total ? percent : undefined} aria-label="Render progress" />
          <span className="dio-muted" role="status">
            {progress.total ? `Frame ${progress.done} of ${progress.total}` : (progress.line ?? "Building the scene")}
          </span>
        </div>
      ) : null}

      <div className="dio-row">
        <Button size="sm" variant={bridge ? "quiet" : "primary"} onClick={() => void exportBake()}>
          Save for Blender
        </Button>
        <a className="dio-link" href={`${import.meta.env.BASE_URL}blender/diorama_render.py`} download="diorama_render.py">
          The render script
        </a>
      </div>
      {bridge ? null : (
        <p className="dio-muted">
          Then run <code>blender -b -P diorama_render.py -- {name}.bake.json</code> to make {name}.mp4. Add <code>--still {stillFrame()}</code> for this moment alone.
        </p>
      )}
      {message ? (
        <p className="dio-muted dio-saved" role="status">
          {message}
        </p>
      ) : null}
    </div>
  );
}
