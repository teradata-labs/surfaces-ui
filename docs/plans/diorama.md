# Diorama: prompt to indie 3D short stories and printable figurines

Diorama is an app in `apps/diorama` built on Surfaces UI. A person describes a short story. An agent directs it: a cast of characters, a themed set, shots with camera moves, timed actions and captions. The person can change anything by hand, and any character can be downloaded as a figurine ready for a 3D printer. This page covers why it exists, which engine it uses and why, what is built, and what is not.

## The gap it fills

Research from December 2026 (sources below):

- **Text-to-mesh generators** (Meshy, Tripo) make one asset at a time. They auto-rig it and now export STL and 3MF. Their output is a fresh mesh each time, though. Meshy says about 55% of its meshes come out watertight. An independent test of Tripo 3.5 found 7 of 9 raw meshes watertight, but thin walls and floating parts still had to be fixed by hand. Neither tells a story, and neither keeps a character the same from one shot to the next.
- **Blender with an MCP bridge** is powerful, but it is desktop software and needs Blender skills.
- **Spline** has AI generation and an MCP server, but it targets web and UI scenes.

Diorama does what none of them do together. One browser tool turns a prompt into a story with shots and a timeline. Its characters are parametric, so they stay the same across shots and are edited with sliders rather than regenerated. It has a deliberate indie look:
- claymation on twos
- toon with ink outlines
- low poly
- paper cut-out
- voxel

The figurine is built from the same parts as the character on screen, so it is one watertight piece by construction rather than repaired afterwards.

## Engine: three.js

| | three.js | Babylon.js 9 | PlayCanvas | Godot 4 (web) | Bevy (wasm) |
|---|---|---|---|---|---|
| Licence | MIT | Apache-2.0 | MIT | MIT | MIT/Apache |
| Size | Small, tree-shakeable | Large | Medium | About 9 MB+ wasm | Several MB wasm |
| Toon and outlines | Toon material, outline pass, TSL node shaders (WebGL and WebGPU) | Toon via node material, Outline Renderer (9.0) | Custom shaders | Good, but the web build is WebGL2 only | Custom WGSL |
| Export | glTF, OBJ, STL (no 3MF) | glTF, OBJ, STL, 3MF | Little | Not at runtime | None |
| Headless in Node | Yes | Yes (NullEngine) | Partly | No | No |
| React | react-three-fiber (first class) | Community binding | Young binding | iframe only | iframe only |

three.js (0.187) was chosen for four reasons:
- It is small and fits a React component library.
- Its geometry and maths run in Node, which keeps tests fast.
- It has the largest ecosystem and the most material models have seen, which matters when an agent writes scenes.
- Its toon material and shader hooks cover every look.

Babylon.js 9 was the close second, mainly because it has a 3MF exporter built in. A 3MF writer turned out to be about 50 lines with `fflate`, so that did not decide it. Godot and Bevy are whole engines, heavy as wasm, and cannot be driven through the DOM, so they were ruled out.

Diorama uses three.js directly rather than react-three-fiber. The scene is drawn from a document by pure functions (`figureParts`, `frameAt`), so the stage only places meshes. A React reconciler per mesh would add little.

## Printing: Manifold

`manifold-3d` (4.0, Apache-2.0, WebAssembly) unions a character's primitives into a solid that is guaranteed to be manifold. It also tags each triangle with the part it came from, so the 3MF carries a colour per part for multi-material printers. Before anything is downloaded, Diorama checks the figurine:

- it is watertight
- it is one piece
- its walls are at least 1.2 mm for filament or 0.6 mm for resin
- it fits the printer's build volume
- how much of it overhangs past 45°
- its weight sits over its base
- an estimate of the material it needs

The pose can be the standing rest pose or any moment of the story. The figure is scaled to millimetres, turned Z-up and stood on an optional round base.

## What is built (10 December 2026)

- The story document, edits, undo and redo, and story checks.
- The scripted director, which needs no model: 15 character archetypes, 8 themes and 5 looks.
- A model director that works through tools, using Claude through a dev-server proxy or any model on a local Ollama.
- The stage and its controls:
  - play, scrub, jump to a shot, captions
  - save a still as PNG and record the story as WebM through MediaRecorder
- The panels:
  - Cast: proportions, shape, outfit, colours, starting spot
  - Story and shots: look, theme, light, stop-motion rate, outlines, and per shot the framing, move, subject, caption and actions
  - Checks: each problem has a button that hands it to the director
  - Print: printer, process, height, base, pose, a turntable preview, STL and colour 3MF downloads

**Tested:**
- 20 unit tests. Every archetype in every look prints as one watertight piece at the asked height. A 3MF reads back into Manifold as a valid solid. A refused edit reaches the model as a tool error and changes nothing.
- A run in headless Chromium (SwiftShader) with no console errors: a prompt, a follow-up edit, undo, all five looks drawn, and the print panel's checks.

**Not run:**
- a live model directing (Claude and Ollama are wired but were not called)
- a downloaded file opened in a real slicer, or printed
- WebGPU
- phone width, an accessibility audit with axe, or a screen reader
- recording in a browser other than Chromium

## The desktop app

`apps/diorama/desktop` packages the same page as a desktop app with Wails v2 (2.17.2). Wails v3 had only nightly builds in December 2026. The app uses the system's web view rather than shipping a browser, so the Linux binary is about 14 MB.

Go serves the routes the dev server serves while developing:
- the list of directors
- Claude, with the key held in Go and read from the environment or a settings file
- a local Ollama

So the page runs unchanged. Files go through the system's save dialog.

**Run (10 December 2026):**
- The Go tests pass.
- `wails build` succeeds on Linux.
- The binary was opened under Xvfb with WebKitGTK and software GL. The stage drew in 3D, the director listed where to put a key, and the print preview built the figurine with the WebAssembly engine.

**Not run:**
- a macOS or Windows build
- the save dialog by hand
- recording video in the system web views (MediaRecorder depends on each one)
- Claude called through the app
- signing and notarising

## The final render in Blender

three.js stays the editor: it answers in a frame and runs in the page. Blender is the final render: real light, soft shadows, subsurface clay, depth of field. They share no engine, so the page hands Blender the finished motion instead of the story. `bakeStory` writes every matrix of every frame (`SceneBake` in `proto/surfaces/v1/scene.proto`), and `public/blender/diorama_render.py` rebuilds and keys the scene, then renders it with each look's materials. Blender decides nothing about motion, so the film matches the stage. The desktop app runs Blender itself and shows progress; a browser saves the bake and the script. Checked with Blender 4.0 on a CPU.

## Watching agents work

A second mode, "Watch agents", turns what agents do into a story a person can follow and change.

- **Traces are the script.** `readTrace` reads `@surfaces-ui/trace` events, from a recorder in the page or a file saved from one. Each agent becomes a character, with a look chosen from its id ("planner" is a wizard, "research" a fox). Each service it calls becomes a building in a small town. The person becomes "You". Each interaction becomes a beat: an ask, a handoff between agents, a visit to a service, an approval, an answer, a reply or a problem. Each beat becomes a shot: the agent walks over, acts (a hop when it worked, a fall when it failed), and walks back. Failures play at dusk; approvals in golden light.
- **Drill in.** Each beat keeps the ids of its events. "Inside this moment" shows them: what was asked, each step and tool, what went to a service and the summary that came back, the error, and the whole event. A trace never holds row values or credentials, so neither does the story.
- **Change the world.** A demo crew (four scripted agents and four traced services: Warehouse, Forecast, Docs, Mail) runs in the page. A person can close a service, change what the warehouse holds, set the rule for sending (ask me, always yes, always no), leave a note every agent reads, and set the pace. Changes reach agents already at work: closing Mail mid-run makes Quill fail when it gets there. When an agent asks for approval, the run waits for the person's answer.
- **The same story everywhere.** "Open as a story" hands the run to the story mode, to restyle it, print a character or render it in Blender.
- **The limit.** A story holds 24 shots, so a longer run shows the latest 24, or 24 around the moment a person picks.

- **Live, from any harness.** The page and the desktop app listen for a feed on `127.0.0.1:5230`: OTLP traces at `/v1/traces` (Loom, or anything with OpenTelemetry), Claude Code hooks, trace events, or one beat at a time (`FeedMessage` and `FeedBeat` in `proto/surfaces/v1/feed.proto`). The `diorama-stream` plugin sends Claude Code's hooks and offers an MCP tool, `story_event`, for any agent to tell its own story. Seen live: a real Loom server (built from its public source, with a scripted stand-in model) exporting its spans, and a real Claude Code session with the plugin.
- **Drive Loom from the world.** With `LOOM_URL` set, the page lists Loom's agents, sends a task, and plays the run as it happens; approvals are answered in the world.
- **Important moments look important.** Each beat has a weight. Routine visits are quick and folded ("Files ×3"); a failure gets sparks, smoke, an alarm and a push-in; a wait for you gets a spotlight and a banner; the finish gets confetti. Buildings carry labels, and a bar shows agents, calls, errors, tokens and cost.

- **A public demo with nothing to run.** "Save as a recording" keeps a run; the "Recorded" source plays it again at the pace of its shots, on a static site with no server. The site build (`build:site`, and `/diorama/` in the Pages workflow) opens on a recording of a real Loom run.

- **Agents living a life, and getting better at it.** By default the town is everyday life: each service is a place (data is the lake, documents the garden, mail a drive across town, models the gym, the terminal a desk, anything else the market), a call is rowing out, gardening, shopping, a drive, a workout or work at a desk, agents with nothing to do get on with their day, and the end of a task is lunch together. "Workplace" keeps the buildings. Every task, handoff and tool used earns points toward six ranks (Newcomer to Legend) and a few badges, for each agent and for You; a rank shows on stage (a scarf, a cape, a crown) and is celebrated on the moment it was reached. It is meant to reward using AI without adding stress: points never go down, a failure costs nothing and getting going again earns more, and there are no streaks, timers or leaderboards. Kept in the browser; syncing it (to the phone app, say) needs a contract first. The points also build the town: a cottage, a fountain, a bakery, a library, up to a city of 22 buildings, each going up (seen from above) in the moment that paid for it; a place whose call failed gets roadworks until an agent gets it working again, which is celebrated and earns points. Problems are things to fix, not marks against anyone. Progress has a contract (`AgentProgress`) made to follow a person across devices: each device keeps its own tally and copies are added together, never written over, so the phone app and the desktop can sync it through any store; for now it moves as a file.

Next: a phone app (iOS), where the town and the ranks are the heart of it, with Loom embedded and the phone's own model, the page in a web view as the desktop app does it; it needs a Mac with Xcode, and Loom shipped in the app, which this repository does not hold (root rule 7).

Not built yet: changing a world Loom owns (closing a tool, a note to its agents) through its own APIs, changing a past moment and replaying from it, a side-by-side of two runs, and the effects in the Blender render.

## Not built

- Saving stories anywhere but the browser. This needs a `proto/` contract first (root rule 1).
- Sharing a story, and exporting the scene as glTF.
- Sound, music and voices.
- Hand-made keyframes beyond the action library.
- Facial expressions, and a free orbit camera.
- Hollowing large figurines, and splitting a figurine into keyed parts.
- Turning a figurine to lie flat for printing without supports.
- A browser test in `apps/e2e`.

## Sources

- three.js WebGPU renderer and TSL: https://threejs.org/manual/en/webgpurenderer, https://threejs.org/docs/pages/ToonOutlinePassNode.html
- Babylon.js 9.0: https://blogs.windows.com/windowsdeveloper/2026/03/26/announcing-babylon-js-9-0
- Godot web export (WebGL2 only): https://docs.godotengine.org/en/4.6/tutorials/export/exporting_for_web.html
- PlayCanvas WebGPU: https://blog.playcanvas.com/build-webgpu-apps-today-with-playcanvas/
- Manifold: https://github.com/elalish/manifold, https://manifoldcad.org/docs/jsapi/
- Meshy on printing: https://www.meshy.ai/blog/best-ai-tools-for-3d-printing; Tripo: https://www.tripo3d.ai/3d-print/tripo-3d-print-stl-obj-3mf-exports; an independent Tripo 3.5 test: https://www.3daistudio.com/blog/tripo-3-5-3d-printing
- Blender MCP: https://github.com/ahujasid/blender-mcp; Spline MCP: https://docs.spline.design/generate/spline-mcp-server
