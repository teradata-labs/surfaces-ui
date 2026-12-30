---
name: document-brand-example
description: Use this when someone wants a Surfaces deck or report in a brand's colours, asks how to brand a document, or wants to check that a PowerPoint file kept the brand. It holds one worked example for an invented brand, Tidewater, to copy and change, and a script that counts the colours and typefaces in the exported file.
---

# A brand for a Surfaces document: a worked example

A brand is one record and one line. Nothing else in the document changes: no colour, font or size is set on a slide or a block. Tidewater below is invented. Copy this folder, change the values to your own, and keep the rules you agree with.

Read `document-artifacts` first: it says how a document is stored and written. This skill only adds the brand.

## 1. Write the theme record

`themes/tidewater`:

```json
{ "name": "Tidewater",
  "theme": {
    "light": { "background": "#FFFFFF", "surface": "#F2F6F5", "text": "#10302B", "muted": "#51655F", "accent": "#0E7C66", "onAccent": "#FFFFFF" },
    "dark":  { "background": "#0C1F1C", "surface": "#14302B", "text": "#F1F6F4", "muted": "#A7BAB4", "accent": "#3CC9A7", "onAccent": "#06221C" },
    "font": "system", "radius": 8 } }
```

- Give both `light` and `dark`. A brand with no dark colours also sets `"mode": "light"` in the document's theme.
- Text must be readable on its background (4.5 to 1), and so must `onAccent` on `accent`. Check the pairs before you write them. A bright accent often needs dark words on it, not white.
- Write down where each value comes from in the brand's own guide, as a table under this list, so the next person can check it.

## 2. Name it in the document

In `doc/main`, `head.theme`: `{ "preset": "Tidewater" }`.

Then read `status/main`. Under `theme` it says if a colour was refused or moved to stay readable, and names the colour drawn in its place. Fix the record until it says nothing.

## 3. House rules

These are Tidewater's. They are written so that a script or a reviewer can count them on a document, and none of them is about whether a slide looks good.

1. The document names the theme and sets no other colour.
2. Headings are sentence case and never end in a full stop.
3. One accent thing on a slide: the one figure or band to read first. A `Card` with `tone: "accent"` counts as one.
4. A slide set apart (`tone: "accent"`) opens the deck and closes it. Slides between are on the page colour.
5. A chart sets no colours of its own, so its first series is the accent.

## What a brand cannot carry

Say these to the person before they ask, so nobody looks for them in the file:

- **A typeface by name.** `font` is `system`, `rounded`, `serif` or `mono`. In PowerPoint and Word that is Arial, Calibri, Cambria or Courier New.
- **Heading weight and letter spacing.** Headings keep the theme's.
- **Round corners in the file.** `radius` reaches the page. A card in PowerPoint keeps its own corner.
- **Exact colours everywhere.** Text in the accent colour is darkened or lightened until it is readable, and borders are worked out from the palette. Expect the brand's exact values on backgrounds, panels, text and fills, and near values on accent text and lines.
- **A logo.** Add it as a picture record and name it in `head.look.logo`, only if the person has the right to use it.

## Check the PowerPoint file

After the person saves the PowerPoint file from the document's bar, count what is in it:

```bash
node scripts/count-pptx.mjs deck.pptx "#FFFFFF" "#F2F6F5" "#10302B" "#51655F" "#0E7C66"
```

It reads the file on this computer and prints each colour with how often it is used, the share of uses that are the brand's exact values, and the typefaces. It sends nothing anywhere. Give it the light colours for a file saved in light and the dark ones for dark.

Read the result as a count, not a score to push to 100: the colours marked "not brand" should be the near values listed above. A colour that is neither is something set by hand on a slide, which rule 1 forbids.
