import { Button, Notice, SegmentedControl, Select, StatusBadge, Switch } from "@surfaces-ui/components";
import type { ManifoldToplevel } from "manifold-3d";
import { useEffect, useRef, useState } from "react";
import { to3mf, toStl } from "../print/export.js";
import { DEFAULT_PRINT, type Figurine, type PrintOptions, type PrintProcess, buildFigurine, loadManifold } from "../print/figurine.js";
import { MeshViewer } from "../scene/meshViewer.js";
import { REST_POSE } from "../story/figure.js";
import type { Story } from "../story/schema.js";
import { frameAt, steppedTime } from "../story/timeline.js";
import { Slider } from "./controls.js";
import { saveFile, savedText } from "../desktop.js";
import { type Playhead, fileName } from "./StagePanel.js";

const BEDS: { value: string; label: string; bed: [number, number, number] }[] = [
  { value: "small", label: "Small printer (180 mm)", bed: [180, 180, 180] },
  { value: "standard", label: "Standard printer (220 × 220 × 250 mm)", bed: [220, 220, 250] },
  { value: "large", label: "Large printer (256 mm)", bed: [256, 256, 256] },
  { value: "resin", label: "Resin printer (218 × 123 × 220 mm)", bed: [218, 123, 220] },
];

const TONE = { ok: "success", warn: "warning", error: "danger" } as const;

/**
 * Turns a character into a figurine: the same parts the stage draws, unioned into one watertight solid by Manifold,
 * checked the way a slicer would, previewed as it will print and saved as STL or a colour 3MF.
 */
export function PrintPanel({ story, playhead, wasmUrl }: { story: Story; playhead: Playhead; wasmUrl: string }) {
  const [characterId, setCharacterId] = useState(story.characters[0]?.id ?? "");
  const [options, setOptions] = useState<PrintOptions>(DEFAULT_PRINT);
  const [bed, setBed] = useState("standard");
  const [pose, setPose] = useState<"rest" | "stage">("rest");
  const [poseTime, setPoseTime] = useState(0);
  const [wasm, setWasm] = useState<ManifoldToplevel | undefined>();
  const [figure, setFigure] = useState<Figurine | undefined>();
  const [failed, setFailed] = useState<string | undefined>();
  const [saved, setSaved] = useState<string | undefined>();
  const save = (bytes: Uint8Array, name: string, type: string) =>
    saveFile(new Blob([bytes as BlobPart], { type }), name).then(
      (where) => setSaved(savedText(where, name)),
      (e: Error) => setSaved(`Not saved: ${e.message}`),
    );
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const viewer = useRef<MeshViewer | undefined>(undefined);
  const character = story.characters.find((c) => c.id === characterId) ?? story.characters[0]!;

  useEffect(() => {
    loadManifold(wasmUrl).then(setWasm, (e: Error) => setFailed(`The print engine did not load: ${e.message}`));
  }, [wasmUrl]);

  useEffect(() => {
    if (!canvas.current) return;
    try {
      viewer.current = new MeshViewer(canvas.current);
    } catch {
      return;
    }
    const observer = new ResizeObserver(([entry]) => entry && viewer.current?.resize(entry.contentRect.width, entry.contentRect.height));
    if (box.current) observer.observe(box.current);
    return () => {
      observer.disconnect();
      viewer.current?.dispose();
    };
  }, []);

  useEffect(() => {
    if (!wasm) return;
    const timer = setTimeout(() => {
      try {
        const posed = pose === "stage" ? (frameAt(story, steppedTime(poseTime, story.style.stepFps)).poses.get(character.id) ?? REST_POSE) : REST_POSE;
        const next = buildFigurine(wasm, character, story.style.look, options, posed);
        setFigure(next);
        setFailed(undefined);
        viewer.current?.show(next.mesh, Math.min(options.bed[0], options.bed[1]) * 0.5);
      } catch (error) {
        setFailed(`The figurine could not be built: ${(error as Error).message}`);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [wasm, character, story.style.look, story, options, pose, poseTime]);

  const name = `${fileName(story.title)}-${fileName(character.name)}-${Math.round(options.heightMm)}mm`;
  const errors = figure?.checks.filter((c) => c.level === "error").length ?? 0;

  return (
    <div className="dio-form">
      <div className="dio-grid2">
        <Select label="Character" value={character.id} options={story.characters.map((c) => ({ value: c.id, label: c.name }))} onChange={setCharacterId} />
        <Select
          label="Printer"
          value={bed}
          options={BEDS.map(({ value, label }) => ({ value, label }))}
          onChange={(v) => {
            setBed(v);
            setOptions((o) => ({ ...o, bed: BEDS.find((b) => b.value === v)!.bed, process: v === "resin" ? "resin" : o.process }));
          }}
        />
      </div>
      <SegmentedControl<PrintProcess> label="Process" value={options.process} options={[{ value: "fdm", label: "Filament (FDM)" }, { value: "resin", label: "Resin" }]} onChange={(process) => setOptions((o) => ({ ...o, process }))} />
      <Slider label="Height" min={20} max={240} step={1} unit=" mm" value={options.heightMm} onChange={(heightMm) => setOptions((o) => ({ ...o, heightMm }))} />
      <div className="dio-grid2">
        <Switch label="Round base" checked={options.base === "round"} onChange={(on) => setOptions((o) => ({ ...o, base: on ? "round" : "none" }))} />
        <SegmentedControl
          label="Pose"
          value={pose}
          options={[{ value: "rest", label: "Standing" }, { value: "stage", label: "From the stage" }]}
          onChange={(p) => {
            setPose(p);
            setPoseTime(playhead.time);
          }}
        />
      </div>
      {pose === "stage" ? (
        <p className="dio-muted">
          Posed as at {poseTime.toFixed(1)}s. <button type="button" className="dio-link" onClick={() => setPoseTime(playhead.time)}>Use the stage's current moment</button>
        </p>
      ) : null}
      <div className="dio-print-view" ref={box}>
        <canvas ref={canvas} role="img" aria-label={figure ? `${character.name} as a ${figure.size[2].toFixed(0)} mm figurine` : "Building the figurine"} />
        {!figure && !failed ? <p className="dio-muted dio-print-wait">Building…</p> : null}
      </div>
      {failed ? <Notice tone="danger">{failed}</Notice> : null}
      {figure ? (
        <>
          <p className="dio-muted">
            {figure.size.map((v) => v.toFixed(0)).join(" × ")} mm · {(figure.mesh.indices.length / 3).toLocaleString()} triangles
          </p>
          <ul className="dio-checks">
            {figure.checks.map((c) => (
              <li key={c.id}>
                <StatusBadge label={c.level === "ok" ? "Ready" : c.level === "warn" ? "Check" : "Fix"} tone={TONE[c.level]} />
                <span>{c.message}</span>
              </li>
            ))}
          </ul>
          <div className="dio-row dio-actions">
            <Button variant="primary" size="sm" disabled={errors > 0} onClick={() => save(to3mf(figure.mesh, `${character.name}, ${story.title}`), `${name}.3mf`, "model/3mf")}>
              Download 3MF (colour)
            </Button>
            <Button size="sm" disabled={errors > 0} onClick={() => save(toStl(figure.mesh, character.name), `${name}.stl`, "model/stl")}>
              Download STL
            </Button>
          </div>
          {errors > 0 ? <p className="dio-muted">Fix the problems above to download.</p> : null}
          {saved ? <p className="dio-muted" role="status">{saved}</p> : null}
        </>
      ) : null}
    </div>
  );
}

