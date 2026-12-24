# PromptReveal

A prompt typed out, then its answer shown: for showing what an agent does. It plays once and stops on the answer, with a Replay button; with loop it starts again after a pause, has a Pause button and stops once a person reaches into the answer. It shows the answer finished to anyone who asks for less motion.

## Props

- `prompt`: string | binding | call
- `child`: string — The answer: often a DeviceFrame.
- `loop` (optional): boolean — Starts again after a pause, with a Pause button. Defaults to false: it plays once, with a Replay button.
- `label` (optional): string — What the answer is, for the status line.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `siteMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.PromptReveal prompt="Build me a dashboard of this quarter's revenue.">
  {/* devices is not in the surface */}
</Ui.PromptReveal>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "demo",
  "component": "PromptReveal",
  "prompt": "Build me a dashboard of this quarter's revenue.",
  "child": "devices"
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "demo",
  "elements": {
    "demo": {
      "type": "PromptReveal",
      "props": {
        "prompt": "Build me a dashboard of this quarter's revenue."
      },
      "children": [
        "devices"
      ]
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<!-- PromptReveal has no element: lay these out with your own HTML and CSS -->
<div>
  <!-- devices is not in the surface -->
</div>
```
