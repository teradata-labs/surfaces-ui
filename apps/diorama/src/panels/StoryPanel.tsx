import { Button, ChoiceCards, Notice, Select, Switch, TextField } from "@surfaces-ui/components";
import { useState } from "react";
import type { StoryEdit } from "../story/edit.js";
import { LOOK_INFO, THEME_INFO, relook, retheme } from "../story/presets.js";
import { ACTIONS, type Action, FRAMINGS, LIGHTS, type Look, MOVES, type Shot, type Story, type Theme, shotStarts } from "../story/schema.js";
import { uniqueId } from "./CastPanel.js";
import { Slider, optionsOf, words } from "./controls.js";

type Edit = (edits: StoryEdit[], note: string, mergeKey?: string) => string | undefined;

/** The story as a whole: its look and theme, then each shot with its camera, caption and actions. */
export function StoryPanel({ story, edit, onSeek }: { story: Story; edit: Edit; onSeek(time: number): void }) {
  const [open, setOpen] = useState<string | undefined>(story.shots[0]?.id);
  const [problem, setProblem] = useState<string | undefined>();
  const run = (edits: StoryEdit[], note: string, mergeKey?: string) => setProblem(edit(edits, note, mergeKey));
  const starts = shotStarts(story);

  const addShot = () => {
    const id = uniqueId(story, "shot");
    const hero = story.characters[0]!;
    const shot: Shot = { id, title: "New shot", duration: 3, framing: "medium", subject: hero.id, move: "static", caption: "", actions: [{ character: hero.id, action: "idle", start: 0, duration: 3 }] };
    run([{ op: "insert", path: "/shots/-", value: shot }], "Add a shot");
    setOpen(id);
  };

  return (
    <div className="dio-form">
      <TextField label="Title" value={story.title} onChange={(v) => run([{ op: "set", path: "/title", value: v || "Untitled" }], "Title", "/title")} />
      <TextField label="Logline" rows={2} value={story.logline} onChange={(v) => run([{ op: "set", path: "/logline", value: v }], "Logline", "/logline")} />
      <ChoiceCards
        label="Look"
        columns={2}
        value={story.style.look}
        options={(Object.keys(LOOK_INFO) as Look[]).map((look) => ({ value: look, label: LOOK_INFO[look].label, description: LOOK_INFO[look].description }))}
        onChange={(v) => run([{ op: "set", path: "", value: relook(story, v as Look) }], `Look: ${LOOK_INFO[v as Look].label}`)}
      />
      <div className="dio-grid2">
        <Select label="Theme" value={story.theme} help="Sets the ground, sky, props and palette" options={(Object.keys(THEME_INFO) as Theme[]).map((t) => ({ value: t, label: THEME_INFO[t].label }))} onChange={(v) => run([{ op: "set", path: "", value: retheme(story, v as Theme) }], `Theme: ${v}`)} />
        <Select label="Light" value={story.style.light} options={optionsOf(LIGHTS)} onChange={(v) => run([{ op: "set", path: "/style/light", value: v }], "Light")} />
        <Select
          label="Motion"
          value={String(story.style.stepFps)}
          help="Stop motion holds each pose for a frame"
          options={[{ value: "0", label: "Smooth" }, { value: "24", label: "Stop motion, on ones (24)" }, { value: "12", label: "Stop motion, on twos (12)" }, { value: "8", label: "Choppy cut-out (8)" }]}
          onChange={(v) => run([{ op: "set", path: "/style/stepFps", value: Number(v) }], "Motion")}
        />
        <Switch label="Ink outlines" checked={story.style.outline} onChange={(v) => run([{ op: "set", path: "/style/outline", value: v }], "Outlines")} />
      </div>
      {problem ? <Notice tone="warning" onDismiss={() => setProblem(undefined)}>{problem}</Notice> : null}
      <h3 className="dio-subhead">Shots</h3>
      <ol className="dio-shotlist">
        {story.shots.map((shot, i) => (
          <li key={shot.id}>
            <details open={open === shot.id} onToggle={(e) => { if ((e.target as HTMLDetailsElement).open) { setOpen(shot.id); onSeek(starts[i]! + 0.001); } }}>
              <summary>
                <span className="dio-shot-n">{i + 1}</span> {shot.title} <span className="dio-muted">· {shot.duration.toFixed(1)}s · {words(shot.framing)}</span>
              </summary>
              <ShotEditor story={story} index={i} run={run} />
              <div className="dio-row dio-actions">
                <Button size="sm" variant="quiet" disabled={i === 0} onClick={() => run([{ op: "remove", path: `/shots/${i}` }, { op: "insert", path: `/shots/${i - 1}`, value: shot }], "Move a shot earlier")}>Earlier</Button>
                <Button size="sm" variant="quiet" disabled={i === story.shots.length - 1} onClick={() => run([{ op: "remove", path: `/shots/${i}` }, { op: "insert", path: `/shots/${i + 1}`, value: shot }], "Move a shot later")}>Later</Button>
                <Button size="sm" variant="quiet" onClick={() => run([{ op: "insert", path: `/shots/${i + 1}`, value: { ...structuredClone(shot), id: uniqueId(story, `${shot.id}-copy`), title: `${shot.title} again` } }], "Duplicate a shot")}>Duplicate</Button>
                <Button size="sm" variant="quiet" disabled={story.shots.length <= 1} onClick={() => run([{ op: "remove", path: `/shots/${i}` }], `Delete "${shot.title}"`)}>Delete</Button>
              </div>
            </details>
          </li>
        ))}
      </ol>
      <Button size="sm" onClick={addShot} disabled={story.shots.length >= 24}>Add a shot</Button>
    </div>
  );
}

function ShotEditor({ story, index, run }: { story: Story; index: number; run(edits: StoryEdit[], note: string, mergeKey?: string): void }) {
  const shot = story.shots[index]!;
  const at = `/shots/${index}`;
  const cast = story.characters.map((c) => ({ value: c.id, label: c.name }));
  const set = (key: string, value: unknown, note: string, merge = false) => run([{ op: value === undefined ? "remove" : "set", path: `${at}/${key}`, value } as StoryEdit], note, merge ? `${at}/${key}` : undefined);
  return (
    <div className="dio-shot">
      <div className="dio-grid2">
        <TextField label="Shot title" value={shot.title} onChange={(v) => set("title", v || "Shot", "Shot title", true)} />
        <Slider label="Length" min={0.5} max={15} step={0.1} value={shot.duration} unit="s" onChange={(v) => set("duration", v, "Shot length", true)} />
        <Select label="Framing" value={shot.framing} options={optionsOf(FRAMINGS)} onChange={(v) => set("framing", v, "Framing")} />
        <Select label="Camera move" value={shot.move} options={optionsOf(MOVES)} onChange={(v) => set("move", v, "Camera move")} />
        <Select label="Camera on" value={shot.subject ?? ""} options={[{ value: "", label: "The whole set" }, ...cast]} onChange={(v) => set("subject", v || undefined, "Camera subject")} />
        <Select label="Light" value={shot.light ?? ""} options={[{ value: "", label: "As the story" }, ...optionsOf(LIGHTS)]} onChange={(v) => set("light", v || undefined, "Shot light")} />
      </div>
      <TextField label="Caption" rows={2} value={shot.caption} help="Narration or one line of dialogue" onChange={(v) => set("caption", v, "Caption", true)} />
      <h4 className="dio-subhead">Actions</h4>
      <ul className="dio-actionlist">
        {shot.actions.map((a, j) => (
          <ActionRow key={j} story={story} action={a} path={`${at}/actions/${j}`} shotLength={shot.duration} run={run} />
        ))}
      </ul>
      <Button
        size="sm"
        variant="quiet"
        onClick={() => run([{ op: "insert", path: `${at}/actions/-`, value: { character: story.characters[0]!.id, action: "wave", start: 0, duration: Math.min(2, shot.duration) } }], "Add an action")}
      >
        Add an action
      </Button>
    </div>
  );
}

function ActionRow({ story, action, path, shotLength, run }: { story: Story; action: Action; path: string; shotLength: number; run(edits: StoryEdit[], note: string, mergeKey?: string): void }) {
  const cast = story.characters.map((c) => ({ value: c.id, label: c.name }));
  const moves = action.action === "walk" || action.action === "run" || action.action === "hop" || action.action === "fall";
  return (
    <li className="dio-action">
      <div className="dio-grid3">
        <Select label="Who" value={action.character} options={cast} onChange={(v) => run([{ op: "set", path: `${path}/character`, value: v }], "Who acts")} />
        <Select label="Does" value={action.action} options={optionsOf(ACTIONS)} onChange={(v) => run([{ op: "set", path: `${path}/action`, value: v }], "Action")} />
        {action.action === "look" ? (
          <Select label="At" value={action.face ?? ""} options={[{ value: "", label: "No one" }, ...cast.filter((c) => c.value !== action.character)]} onChange={(v) => run([{ op: v ? "set" : "remove", path: `${path}/face`, value: v } as StoryEdit], "Look at")} />
        ) : (
          <span />
        )}
      </div>
      <Slider label="Starts" min={0} max={Math.max(0.1, shotLength - 0.1)} step={0.1} unit="s" value={action.start} onChange={(v) => run([{ op: "set", path: `${path}/start`, value: v }], "Action start", `${path}/start`)} />
      <Slider label="Lasts" min={0.2} max={Math.max(0.3, shotLength)} step={0.1} unit="s" value={action.duration} onChange={(v) => run([{ op: "set", path: `${path}/duration`, value: v }], "Action length", `${path}/duration`)} />
      {moves ? (
        <>
          <Slider label="To, left to right" min={-6} max={6} step={0.1} value={action.to?.[0] ?? 0} onChange={(v) => run([{ op: "set", path: `${path}/to`, value: [v, action.to?.[1] ?? 0] }], "Destination", `${path}/to`)} />
          <Slider label="To, back to front" min={-6} max={6} step={0.1} value={action.to?.[1] ?? 0} onChange={(v) => run([{ op: "set", path: `${path}/to`, value: [action.to?.[0] ?? 0, v] }], "Destination", `${path}/to`)} />
        </>
      ) : null}
      <Button size="sm" variant="quiet" onClick={() => run([{ op: "remove", path }], "Remove an action")}>Remove action</Button>
    </li>
  );
}
