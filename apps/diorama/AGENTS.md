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
