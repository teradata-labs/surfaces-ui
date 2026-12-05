---
"@surfaces-ui/spec": minor
"@surfaces-ui/agent": minor
"create-surfaces": minor
"@surfaces-ui/page": patch
---

Generate whole apps. `appAgentPrompt` tells a model how to write an `AppDocument`, and `appTool` (`write_app`) returns `validateApp`'s problems to the model in the same turn. App documents take slot pages the host draws (`slots`), and `AppView` takes `navFooter` and `onPage`. `useHashLocation` routes an app with no router. `create-surfaces` now writes the app as one document, `src/app.json`, with a single shell, `src/main.tsx`.
