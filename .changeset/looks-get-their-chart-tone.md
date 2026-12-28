---
"@surfaces-ui/tokens": patch
"@surfaces-ui/document": patch
"@surfaces-ui/spec": patch
"@surfaces-ui/page": patch
---

Two fixes to themes.

- **The Broadsheet and Atlas looks get the muted chart colours they ask for.** Their charts were drawn in the full tested colours and opened with an orange, because too few quiet hues stood apart from a quiet accent (a brass, a salmon). A quiet hue may now be a little deeper or paler beside such an accent, still 3:1 on the theme's surfaces and still passing every series check, so both looks lead with their own accent, and so do `muted` and `ink` on every built-in theme with a coloured accent. Themes whose tone already applied keep the colours they had. A theme whose accent is a grey (Mono, High contrast) has no colour to lead with: a `chartTone` in a request is now reported in `problems` and the theme keeps its charts, where before it was given another theme's colours with nothing said. `chartColorsLedBy` answers with nothing where `chartColorsFrom` falls back.
- **An accent too faint for a background is still moved until it can be seen, and now says so.** `applyThemeRequest` adds to `problems` that the accent was too faint against the light or dark background and names the colour used in its place (white on Ink: `#8F8F8F` in light, white kept in dark), and lists the entry in a new `adjusted`, which sets what was changed apart from what was refused. It is shown wherever theme problems are: above a surface, page, deck or report, beside a `ThemeSwitch`, in an office file's `officeLook().problems`, in a document page's `status/main`, and under the accent box of a document's Look section. A theme edit with such an accent is kept, not refused (`checkedTheme` gives `adjusted`).
