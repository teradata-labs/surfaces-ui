import { Button, SegmentedControl, Select, Workspace, type WorkspaceLayout } from "@surfaces-ui/components";
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { type Provider, SCRIPTED, directorFor, findProviders } from "./agent/providers.js";
import type { PrintChecker } from "./agent/storyAgent.js";
import { directStory } from "./story/director.js";
import { verifyStory } from "./story/verify.js";
import { useStory } from "./useStory.js";
import { CastPanel } from "./panels/CastPanel.js";
import { ChecksPanel } from "./panels/ChecksPanel.js";
import { type Playhead, StagePanel } from "./panels/StagePanel.js";
import { StoryPanel } from "./panels/StoryPanel.js";
import type { ChatHandle } from "./DirectorChat.js";

// Each mode, and the heavier panels, load when first shown: a page opened on "Watch agents" (the public demo) never
// downloads the director's chat, the print engine or the Blender panel.
const AgentWorld = lazy(() => import("./agents/AgentWorld.js").then((m) => ({ default: m.AgentWorld })));
const DirectorChat = lazy(() => import("./DirectorChat.js").then((m) => ({ default: m.DirectorChat })));
const PrintPanel = lazy(() => import("./panels/PrintPanel.js").then((m) => ({ default: m.PrintPanel })));
const RenderPanel = lazy(() => import("./panels/RenderPanel.js").then((m) => ({ default: m.RenderPanel })));
const loading = <p className="dio-muted dio-pad">Loading…</p>;
const later = (node: React.ReactNode) => <Suspense fallback={loading}>{node}</Suspense>;
/** Where the page opens: `?mode=agents`, or the build's own start (`VITE_DIORAMA_START`, `agents` for the public site). */
const START = new URLSearchParams(location.search).get("mode") ?? import.meta.env.VITE_DIORAMA_START;

export const FIRST_PROMPT = "A shy robot learns to dance on the moon, claymation";

const LAYOUT: WorkspaceLayout = {
  columns: [["director", "checks"], ["stage", "story"], ["cast", "print", "render"]],
  columnWidths: [0.25, 0.45, 0.3],
  rowHeights: [[0.7, 0.3], [0.62, 0.38], [0.4, 0.35, 0.25]],
};

export function App({ wasmUrl }: { wasmUrl: string }) {
  const s = useStory(() => directStory(FIRST_PROMPT));
  const [mode, setMode] = useState<"story" | "agents">(() => (START === "agents" ? "agents" : "story"));
  const playhead = useRef<Playhead>({ time: 0 }).current;
  const [seek, setSeek] = useState({ time: 0, nonce: 0 });
  const [providers, setProviders] = useState<Provider[]>([SCRIPTED]);
  const [provider, setProvider] = useState(SCRIPTED.id);
  const chat = useRef<ChatHandle>(null);

  useEffect(() => {
    void findProviders().then((found) => {
      setProviders(found);
      // A real model, when there is one, directs better than the script.
      const best = found.find((p) => p.id.startsWith("claude:")) ?? found[0]!;
      setProvider(best.id);
    });
  }, []);

  const checkPrint: PrintChecker = async (id) => {
    const story = s.store.get();
    const character = story?.characters.find((c) => c.id === id);
    if (!story || !character) return [{ level: "error", message: `No character "${id}".` }];
    const { buildFigurine, loadManifold } = await import("./print/figurine.js");
    return buildFigurine(await loadManifold(wasmUrl), character, story.style.look).checks;
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const agent = useMemo(() => directorFor(provider, s.store, checkPrint), [provider]);
  const checks = useMemo(() => verifyStory(s.story), [s.story]);
  const chosen = providers.find((p) => p.id === provider) ?? SCRIPTED;

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest("input, textarea, select, [contenteditable]")) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) s.redo();
        else s.undo();
      }
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [s]);

  const problems = checks.filter((c) => c.level === "error").length;
  return (
    <div className="dio-app">
      <header className="dio-bar">
        <div className="dio-brand">
          <span className="dio-logo" aria-hidden="true" />
          <span>Diorama</span>
        </div>
        <SegmentedControl<"story" | "agents">
          label="Mode"
          value={mode}
          options={[
            { value: "story", label: "Make a story" },
            { value: "agents", label: "Watch agents" },
          ]}
          onChange={setMode}
        />
        <h1 className="dio-title">{mode === "story" ? s.story.title : "Agents at work"}</h1>
        {mode === "story" ? (
        <div className="dio-bar-actions">
          <Button size="sm" variant="quiet" onClick={s.undo} disabled={!s.canUndo} label={s.canUndo ? `Undo: ${s.undoNote}` : "Nothing to undo"}>
            Undo
          </Button>
          <Button size="sm" variant="quiet" onClick={s.redo} disabled={!s.canRedo} label={s.redoNote ? `Redo: ${s.redoNote}` : "Nothing to redo"}>
            Redo
          </Button>
          <Select label="Director" hideLabel value={provider} options={providers.map((p) => ({ value: p.id, label: `Director: ${p.label}` }))} onChange={setProvider} />
        </div>
        ) : null}
      </header>
      {mode === "agents" ? (
        later(
          <AgentWorld
            onOpenAsStory={(story) => {
              s.replace(story, "Open the agents' run as a story");
              setMode("story");
            }}
          />,
        )
      ) : (
      <Workspace
        label="Diorama panels"
        height="calc(100dvh - 3.5rem)"
        defaultLayout={LAYOUT}
        panels={[
          { id: "director", title: "Director", icon: "agent", fill: true, content: later(<DirectorChat key={provider} ref={chat} agent={agent} generatedNote={chosen.description} />) },
          { id: "stage", title: "Stage", icon: "surface", fill: true, content: <StagePanel story={s.story} playhead={playhead} seek={seek} /> },
          { id: "story", title: "Story and shots", shortTitle: "Story", icon: "note", content: <StoryPanel story={s.story} edit={s.edit} onSeek={(time) => setSeek({ time, nonce: Date.now() })} /> },
          { id: "cast", title: "Cast", icon: "people", content: <CastPanel story={s.story} edit={s.edit} /> },
          { id: "checks", title: problems ? `Checks (${problems} to fix)` : "Checks", shortTitle: "Checks", icon: "bell", content: <ChecksPanel checks={checks} onAsk={(text) => chat.current?.send(text)} /> },
          { id: "print", title: "Print a figurine", shortTitle: "Print", icon: "save", content: later(<PrintPanel story={s.story} playhead={playhead} wasmUrl={wasmUrl} />) },
          { id: "render", title: "Render in Blender", shortTitle: "Render", icon: "surface", content: later(<RenderPanel story={s.story} playhead={playhead} />) },
        ]}
      />
      )}
    </div>
  );
}
