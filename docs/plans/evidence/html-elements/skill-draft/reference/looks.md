# Looks

A look is what makes a page read as one kind of thing: a newspaper page, a poster, a monograph. It has three parts, and they do not travel equally.

| Part | What it is | Who checks it | Where it works |
|---|---|---|---|
| **Theme** | The palette for light and dark, the body font, radius, density, the `display` face and the `chrome` | The library (`parseTheme`): a colour that cannot be read is adjusted, a face or chrome it does not know is refused | Everywhere: an HTML page, a page document, a surface in a chat |
| **Furniture** | The masthead, how a section opens, how headings and captions are set | Nobody. It is your HTML and CSS | An HTML page only |
| **Voice** | How the words read | Nobody | Wherever you write prose |

So a look asked of a page document or a chat surface is its theme alone. Say so when someone asks for "the broadsheet look" on a dashboard: they get its colours, its display face and its rules, and none of its furniture. The furniture and the voice need a page of your own HTML.

The five looks below are also built-in themes, chosen by name: `theme: "Broadsheet"`, `"Swiss"`, `"Zine"`, `"Atlas"`, `"Logbook"` (the red lamp log). Name one in place of writing its theme out, or write your own as each example shows.

## Writing a look

Write the three parts down before any HTML, in this form. The four below are examples to start from or to depart from, not a list to choose out of: the subject of the data should decide the look, and a fifth is as welcome as any of these.

```
Name:       one or two words
Theme:      { name, radius, font, density, display, dataFace, chrome, chartTone, light: {…}, dark: {…} }
Masthead:   what opens the page, and what it is made of
Sections:   how a section opens and how it is laid out
Headings:   face, case, weight, how fast the sizes fall
Captions:   how a figure and a table are labelled
Voice:      one line on who is speaking
```

- **The masthead, the section device and the headings do most of the work.** Five pages over the same seven data views did not look related once those three changed (`docs/plans/evidence/html-elements/looks`).
- **Use the theme's display face for your own headings**: `font-family: var(--sf-font-display)`, so the page's headings and the figures inside the elements are one face. A face the list does not have (`display` takes `didone`, `grotesque`, `condensed`, `old-style`, `mono`) is your own `font-family` on your headings, and the figures stay in the nearest named one.
- **`chrome: "rules"` suits every look here**, since each sets its views into a layout of its own. Keep `"panes"` for a page that is a dashboard: boxes are what group a figure there.
- **`chrome: "outlines"`** draws each figure and table in a hairline box with no fill: a form, a log sheet, a blueprint.
- **Quieten the charts when the page has one colour.** A look built on ink and one accent sets `chartTone: "ink"` (the second and third series are greys of the text) or `"muted"` (dusty hues). Either holds about four colours and the greys are told apart by lightness alone, so name lines at their ends or in a legend, and keep the full set for a chart of five or more series.
- **`dataFace: "display"`** puts labels, table cells and axis text in the display face. It suits `mono` and `grotesque`; a didone or a condensed face is hard to read at a table cell's size.
- **One accent.** It is the first chart colour, a text colour and a fill at once, so it must hold 3:1 on the background; the library moves it in lightness if it does not.
- **System faces only.** An artifact cannot load a font, so name faces a device has and end each stack in a generic one.

## Broadsheet

A newspaper's business page. Example: `looks/broadsheet.html`.

```
Theme:      { name: "Broadsheet", radius: 0, font: "serif", density: "comfortable", display: "didone", chrome: "rules",
              light: { background: "#F4EFE4", surface: "#EBE4D4", text: "#16130F", muted: "#5C564C", accent: "#9E1B1B", onAccent: "#FFFFFF" },
              dark:  { background: "#141311", surface: "#1E1C19", text: "#ECE6D8", muted: "#A9A294", accent: "#E5847A", onAccent: "#1B0B09" } }
Masthead:   a centred nameplate between thick-and-thin double rules; under it a small-caps dateline strip (edition, desk, date)
Sections:   stories. A small-caps kicker in the accent, a headline, an italic deck, a ruled byline, prose in two or three
            columns with a drop cap, the chart as the story's figure. A column rule between the lead and a right rail
Headings:   the display face, sentence case, regular weight, tight leading, falling sharply from the lead to the briefs
Captions:   "Fig. 1" in small caps, then a sentence with the unit and the source
Voice:      a wholesale desk reporting the year: plain, past tense, a little dry
```

## Swiss

An international-style poster or a studio's annual review. Example: `looks/swiss.html`.

```
Theme:      { name: "Swiss", radius: 0, font: "system", density: "comfortable", display: "grotesque", chrome: "rules",
              light: { background: "#FFFFFF", surface: "#F4F4F4", text: "#000000", muted: "#5A5A5A", accent: "#E30613", onAccent: "#FFFFFF" },
              dark:  { background: "#000000", surface: "#141414", text: "#FFFFFF", muted: "#A6A6A6", accent: "#FF3B30", onAccent: "#000000" } }
Masthead:   no nameplate. A row of small tracked uppercase labels on a twelve-column grid, one enormous flush-left word
            (a `clamp()` near the full width), one heavy rule
Sections:   numbered. A huge numeral hangs in the left three columns, the content takes the other nine; no boxes, no
            fills; alignment and white space group things. On a phone the numeral moves above its section
Headings:   the display face, lowercase, bold, flush left, with a small tracked uppercase label above each
Captions:   "FIG. 1 — KILOS BY REGION", uppercase and tracked
Voice:      a designer's notes: short, lowercase, declarative
```

## Zine

A brutalist trade bulletin, photocopied. Example: `looks/zine.html`.

```
Theme:      { name: "Trade zine", radius: 0, font: "mono", density: "comfortable", display: "condensed", chrome: "rules",
              light: { background: "#F2EAD7", surface: "#E9DFC8", text: "#14110C", muted: "#574F41", accent: "#C8360C", onAccent: "#FFFFFF" },
              dark:  { background: "#15120D", surface: "#211C14", text: "#F2EAD7", muted: "#B5AA93", accent: "#FF6A3D", onAccent: "#15120D" } }
Masthead:   a full-width block of the accent holding the title in very large uppercase condensed type, a rotated
            "stamp", and under it a strip of outlined mono tags (issue, subject, year)
Sections:   panels with thick ink borders (built from `--sf-space-1`) that butt against each other in an uneven grid,
            each with an inverted mono tab stuck to its top-left corner ("03 / MONEY IN")
Headings:   the display face, uppercase, tight, one word in the accent, some oversized, one set up the panel's side
Captions:   typed: mono, uppercase, like a label gun
Voice:      the roastery's back room talking to its trade customers: blunt, a little funny
```

## Atlas

A quiet, dark monograph, in the manner of a book of plates. Example: `looks/atlas.html` (pass `mode: "dark"`).

```
Theme:      { name: "Night atlas", radius: 2, font: "serif", density: "comfortable", display: "old-style", chrome: "rules",
              light: { background: "#F6F1E4", surface: "#EDE6D3", text: "#1B2230", muted: "#5A6070", accent: "#8A6A1F", onAccent: "#FFFFFF" },
              dark:  { background: "#0B111C", surface: "#121A28", text: "#EDE6D6", muted: "#9BA3B2", accent: "#CDAE6B", onAccent: "#14100A" } }
Masthead:   one line of tracked small capitals over a hairline (series left, plate count right), a large light title,
            an italic subtitle in the accent, a short standfirst. No bars, no blocks of colour
Sections:   plates, "Plate I" to "Plate V". A main column about three fifths wide for the chart and prose, a margin
            column of numbered italic sidenotes, the headline figures set as margin figures. Hairlines and dark space.
            On a phone the sidenotes fall under their plate
Headings:   the display face, italic, never bold, modest sizes, the plate label in small caps above
Captions:   "Fig. 2." in italic, one sentence
Voice:      a surveyor annotating a map: measured, exact, a note where a reading could mislead
```

## Red lamp log

An observatory's log sheet, written by a fresh session from this file alone. Example: `looks/observatory.html`.

```
Theme:      { name: "Red lamp log", radius: 0, font: "system", density: "compact", display: "mono", dataFace: "display", chrome: "outlines", chartTone: "ink",
              light: { background: "#F2F0E9", surface: "#E7E4DA", text: "#1B1716", muted: "#5E5852", accent: "#B3261E", onAccent: "#FFFFFF" },
              dark:  { background: "#0C0909", surface: "#161010", text: "#E9DCD5", muted: "#A39089", accent: "#E2553F", onAccent: "#1A0705" } }
Masthead:   the head of a log sheet, not a title page: a modest mono title, then a ruled form of six labelled cells
            (station, position, elevation, period, instruments, kept by). No large type
Sections:   log entries. One accent rule runs down the sheet's margin; each entry hangs a stamp in the margin (entry
            number, a time) and opens with a one-line strip of conditions, then heading, view, short note
Headings:   the display face, sentence case, regular weight, nearly flat: position and the stamp carry the order
Captions:   an instrument's readout: "OBS 2 / UNIT: HOURS / BY: MONTH"
Voice:      the duty observer writing up at the end of the night: terse, first person plural
```

## What a look cannot change yet

Say these plainly if someone asks for them, and do not restyle inside an element to get them:

- A chart's axis type, grid lines and where its legend sits.
- A table's header type, or a date column's format.
- More than about four chart colours in a quiet tone (`chartTone: "muted"` or `"ink"`): past that, use the full set or small multiples.
- A hue of your own for a chart's second series. The companions are the library's tested hues or greys, never colours a page writes.
