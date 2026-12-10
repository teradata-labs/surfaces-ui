# `apps/diorama`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../AGENTS.md). What you learn about this folder goes here. The design, the engine research and what is not built yet are in [docs/plans/diorama.md](../../docs/plans/diorama.md).

| Path | What it is |
|---|---|
| `apps/diorama` | Diorama: a prompt becomes a stylised 3D short story (cast, set, shots, captions) and any character becomes a printable figurine. An agent directs through tools; people change everything by hand in panels; both edit one document. three.js draws it, Manifold makes the print solid. `pnpm --filter @surfaces-ui/diorama dev` on http://localhost:5230 (build the workspace packages first: `pnpm exec turbo run build --filter=@surfaces-ui/diorama^...`). |

## How it fits together

- **One document.** `src/story/schema.ts` is the `Story` (zod): style (look, outline, stop-motion `stepFps`, palette, light), theme, characters (parametric `body`, four `colors`, `home` spot), props and shots (duration, framing, subject, camera move, caption, timed actions). Every value has a range, so anything a model writes is either valid or refused with the path. It is held only in the browser (`localStorage`, `useStory.ts`); when stories are saved or sent anywhere else, define it in `proto/` first (root rule 1).
- **Every change is a `StoryEdit`** (`edit.ts`: set, insert or remove at a JSON pointer, all or nothing, then re-validated). The panels and the agent's `edit_story` use the same function, so each change is one step of undo in `useStory` (a dragged slider merges into one step by its `mergeKey`).
- **Pure until the last step.** `figure.ts` turns a character and a `Pose` into unit primitives placed by matrices (`math.ts`, column-major, the layout three.js and Manifold both take); `timeline.ts` (`frameAt`) gives every pose, the camera and the caption at any time; `setParts.ts` builds props the same way. None of it imports three.js, so it is tested in Node. `scene/stage.ts` draws exactly these parts; `print/figurine.ts` unions exactly these parts. What is printed is what is on screen, pose included.
- **Looks** are a choice of geometry detail and material in the stage (toon gradient, flat shading, clay bump map with rounded cubes, paper's flattened depth) plus an inverted-hull outline pushed along the world-space normal. Voxel is decided in `figureParts` (every primitive becomes a block), so the figurine is blocky too. Clay and paper step time (`steppedTime`) and "boil" a hair per held frame.
- **Directors** (`src/agent`): `storyTools` (read, write, edit, check the story, and check a character's print) run in the page against a `StoryStore`. `modelDirector` is `toolCallingAgent` over any `complete`; `scriptedDirector` needs no model, reads a prompt's words (`director.ts`: looks, themes, 15 character archetypes, verbs) and says "Scripted director (no model)". It edits when the story exists and the prompt asks for a change it knows, and starts a new story when asked ("new story…", "…story…") or when the prompt names a kind of character the story lacks.
- **No key in the browser.** Claude is offered only when the dev server has `ANTHROPIC_API_KEY` (`ANTHROPIC_MODEL` overrides `claude-sonnet-5-5`): `vite.config.ts` forwards `/api/anthropic` and adds the key there, and `/api/diorama/agents` reports the model name and the models a local Ollama has (asked by the server, so the page logs no failed request). A production build has neither route.
- **Checks are words a person reads.** `verifyStory` (references, timing, pacing, unused cast, wobbly proportions) and the figurine checks (watertight, one piece, walls under 1.2 mm for filament or 0.6 mm for resin, fits the build volume, overhangs past 45°, stands over its base, material) are the same lists the agent gets.

## The final render in Blender

The stage is for working; Blender draws the finished film. The two never disagree on motion, because Blender is given every matrix of every frame and animates nothing itself.

- **The bake** (`src/render/bake.ts`): `bakeStory(story, { fps })` walks the story frame by frame with `frameAt`, `figureParts`, `propParts`, `steppedTime` and `boilAt` (the same calls the stage makes) and returns a `SceneBake` (`proto/surfaces/v1/scene.proto`; root rule 1, because Blender is another process). `bakeJson` writes its proto3 JSON (camelCase, default values left out, so the script reads every key with a default). A part that never moves carries one `matrix`; a moving one carries 16 numbers a frame. About 2 MB for 25 s at 24 fps. `captionsSrt` writes the captions as subtitles.
- **The script** (`public/blender/diorama_render.py`, served with the page and embedded in the desktop build): `blender -b -P diorama_render.py -- story.bake.json [--still N] [--engine auto|cycles|eevee] [--percent N] [--frames A:B] [--save-blend f.blend]`. It builds shared unit meshes per primitive and look, converts Y up to Z up (`TO_BLENDER`), keys location, quaternion and scale per frame (constant interpolation for stepped looks) and keys the camera through an aim empty and a lens. Matrices are decomposed, so the tiny shear a squash puts on a rotated limb is dropped.
- **Looks there:** clay renders in Cycles (subsurface, noise bump, shallow depth of field on the camera's aim), toon and paper in EEVEE (diffuse light → Shader to RGB → constant ramp of two or three bands, times the colour, as emission); lowpoly and voxel are flat-shaded Principled. Outlines are Freestyle (silhouette and border), with eyes, glow and the ground in a "No outline" collection. Fog is the editor's FogExp2 rebuilt from the mist pass in the compositor. Colour is Standard for the flat looks and AgX for clay; the view transform is set by trying names, because Blender's list of them is not readable before a colour config loads.
- **Version differences** are looked up, never assumed: the EEVEE engine id (`BLENDER_EEVEE` in 4.0 and 5.x, `BLENDER_EEVEE_NEXT` in 4.2 to 4.4), Principled socket names, the action's F-curves (in a channel bag per slot in 5.x), OpenImageDenoise (some Linux builds ship without it: the script raises samples instead), the compositor (fog is skipped if it is not the one the script knows).
- It prints `DIORAMA progress <done> <total>` per frame; the desktop app reads those lines.
- **From the command line:** `pnpm --filter @surfaces-ui/diorama bake "<prompt>" out.json [fps]` bakes a prompt (through the scripted director) or a story `.json` without the page.
- **Checked** with Blender 4.0.2 (Ubuntu's package) on a CPU: Cycles clay and EEVEE toon stills, and a 24-frame MP4. EEVEE ran headless there with no GPU. Not yet checked on 4.2+ or 5.x.

## Watching agents (`src/agents`)

The "Watch agents" mode (top bar, or `?mode=agents`) plays a trace as a story.

- **`traceStory.ts` reads any trace.** `readTrace(events, { names })` turns `@surfaces-ui/trace` events into actors and beats; `worldStory(world, { from })` turns beats into a valid `Story`: one shot per beat, 24 at most, the latest by default. The kinds are: an agent turn (an ask from You, or an answer when its input is an approval); a `service` span (a visit, credited to the agent whose turn it is inside, by `parentId`); an `event` with `{ from, to, text }` (a handoff); approvals and the reply, from the turn's detail; and a `problem`. A reply that is handed straight on folds into its handoff. An approval that has an answer is no longer waiting. Messages, components and state changes go into the reply's events, not beats of their own.
- **Every beat keeps `eventIds`**, which is how "Inside this moment" shows the events behind a shot. A beat's id is the id of its first event, so a selection survives a live run growing.
- **Shots start and end with everyone at home**, because the timeline carries positions from shot to shot: each beat walks out, acts and walks back (an approval still waiting holds instead). A visit is framed wide, so the row of agents does not hide the building. Agents stand in a row at z = 0.4, buildings at z -4 to -4.8, You at the front left.
- **`crew.ts` is the demo crew**: four `scriptedAgent`s traced with `traceAgent`, four services traced with `traceService`, handoffs recorded as `event`s. `runCrew` reads `WorldSettings` from one object as it goes, so `AgentWorld` changes that object in place, and a service closed mid-run fails on the next call. An approval waits on the `ask` promise the page answers.
- A trace file is an array of events or `{ events }` (`parseTraceFile`). "Open as a story" replaces the story in the story mode (one undo step).

## The desktop app (`desktop/`)

A Wails v2 (2.17) app in Go that shows the same page in the system's web view: WebView2 on Windows, WKWebView on macOS, WebKitGTK 4.1 on Linux. v3 was still nightly-only when this was written.

- **Build:** `pnpm --filter @surfaces-ui/diorama desktop`. This runs `wails build -tags webkit2_41`, which first runs `build:desktop` (Vite into `desktop/frontend/page`, embedded by `main.go`) and writes `desktop/build/bin/diorama`. `desktop:dev` runs `wails dev` against the Vite server on 5230. The page reaches the bridge itself (`src/desktop.ts`), so the builds pass `-skipbindings`; the runtime files Wails still writes go to `desktop/wailsjs`, which is ignored.
- **Prerequisites:** Go 1.24+ and the `wails` CLI (`go install github.com/wailsapp/wails/v2/cmd/wails@v2.17.2`). On Linux also `libgtk-3-dev` and `libwebkit2gtk-4.1-dev`. Build each OS on that OS.
- The folder is `frontend/page`, not `dist`, because the root `.gitignore` drops every `dist`, and `go:embed` needs the folder (with its `.gitkeep`) in a fresh clone.
- **The page is unchanged.** `api.go` serves the same routes the Vite plugin serves, through Wails' asset server `Handler`:
  - `/api/diorama/agents`
  - `/api/anthropic` (the key is added in Go and the reply streams through with `FlushInterval: -1`)
  - `/api/ollama`

  Keep the two in step: a new route goes in both.
- **The key.** It is read from the environment, then from `<user config dir>/diorama/env` (`ANTHROPIC_API_KEY=…`, optional `ANTHROPIC_MODEL`, `DIORAMA_OLLAMA_URL`). This is because an app opened from a launcher has no shell environment. With no key, `/api/diorama/agents` returns `keyFile`, and the director's description says where to put it. There is no UI field for a key.
- **Rendering.** `FindBlender` looks at `DIORAMA_BLENDER` (environment or the settings file), then the PATH, then where the installers put Blender on each OS. `RenderInBlender(name, bakeJson, options)` asks where to save, writes the bake and the embedded script to a temp folder, runs Blender with each value as its own argument (no shell), and sends `diorama:render` events (`RenderProgress`) that `onRenderProgress` in `src/desktop.ts` follows. One render at a time; `CancelRender` stops it. The page's options are an engine name, a percent, a frame and a switch, never a path or a command.
- **Saving files.** `src/desktop.ts` finds the Wails bridge (`window.go.main.App`). Stills, videos, STL and 3MF go through `SaveFile`, which opens the system's save dialog and writes from Go, because web views ignore `<a download>`. In a browser the bridge is absent and files download as before.
- **Tests:** `go test ./...` in `desktop/` covers the routes: the agents list never carries the key, the key is replaced whatever the page sends, and replies stream. They are not part of `pnpm test`.
- **Checking it headless on Linux:** run the binary under Xvfb (`xvfb-run -a -s "-screen 0 1600x1000x24"`, `LIBGL_ALWAYS_SOFTWARE=1`) and screenshot with ImageMagick's `import -window root`.

## Rules

- A new body option, accessory or prop must keep every figurine one piece in every look: `print.test.ts` builds all 15 archetypes in all five looks and fails on a loose part. Accessories on the back sit against `back`, which depends on body shape and look (a cape once floated behind a block body; a backpack behind a voxel one).
- `figureParts` must return the same parts in the same order whatever the pose: the stage builds meshes once per story and only moves them each frame.
- Manifold objects are WebAssembly and are not garbage collected: `buildFigurine` frees everything it makes in `finally`. Keep it that way.
- Colours and sizes in `app.css` come from `--sf-*` tokens. The scene's own colours (themes, palettes, lights) are story data, not UI.
- The scripted director is deterministic: the same prompt gives the same story (`hash`, never `Math.random`), so tests and screenshots are repeatable.
- Headless Chromium draws the stage with SwiftShader: launch with `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader`.
