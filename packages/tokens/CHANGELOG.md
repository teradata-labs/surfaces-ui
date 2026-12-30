# @surfaces-ui/tokens

## 0.16.0

No changes in this release.

## 0.15.0

### Minor Changes

- dd94f11: Four packages export only what someone outside them uses. 47 names that nothing but their own package imported are no longer exported, before the API is frozen for 1.0. Each was internal: the code is unchanged and still does its work behind the names that stay, and no theme, stylesheet or query comes out different. An import of one of these names no longer compiles; the list, with what covers each need, is also in `docs/api-stability.md` ("No longer exported in 0.15.0").
  
  - **`@surfaces-ui/tokens`** (37)
    - Colour arithmetic: `hexToRgb`, `rgbToHex`, `rgbToHsl`, `hslToRgb`, `toOklab`, `fromOklab`, `rotateHue`, `over`, `rgbChannels`, `isHex`, `normalizeHex`, and the types `Rgb` and `Hsl`. They were internal; nothing replaces them. What a component of your own needs is still exported: `contrast`, `luminance`, `mix`, `mixOklab`, `readableOn`, `ensureContrast`, `stepByContrast`. Check a colour from outside with `parseTheme`. `rotateHue` was used by nothing and is deleted.
    - Moving a saved theme to the current chart colours: `RETIRED_HUES`, `RETIRED_ORDERS`, `currentHue`, `currentSeries`, `parseChartColors`. `parseTheme` does all of it.
    - The thresholds of the chart colour check: `DISTANCE_FLOOR`, `CVD_FLOOR`, `CVD_TARGET`, `LEGEND_SLOTS`, `LEGEND_FLOOR`, `MARK_CONTRAST`. Call `checkSeries`, which applies them and says what it found.
    - `isGreyAccent`: `chartColorsLedBy` gives `undefined` for a grey accent. `HueName`: write `keyof typeof HUES`.
    - Parts of a resolved theme: `FONT_STACKS`, `MONO_STACK`, `DISPLAY_STACKS`, `codeColors`, `GLASS`, `glassBackdrops`, `glassOver`. Read the result from `resolveTheme(theme)` or `resolveColors(palette)`.
    - Parts of the stylesheet: `VAR_PREFIX`, `MOTION`, `CHROME_RULES`, `CHROME_OUTLINES`. Read the variables from `themeVars(theme, mode)` or `themeCss(theme)`.
  - **`@surfaces-ui/sql`** (2): `mysqlNames` and `numberPlaceholders`. They were internal; `rewriteQuery`, `countQuery`, `columnsQuery` and `checkQuery` already write names and placeholders the way each dialect takes them.
  - **`@surfaces-ui/engine-duckdb`** (1): `secretSql`. It was internal; give `createDuckDbEngine` the connection and a `resolveSecret`.
  - **`@surfaces-ui/engine-teradata`** (7): `APPLICATION_NAME`, `applicationName`, `quoteName`, `scrub`, `parseReply`, `nativeType` and the type `DictionaryColumn`. They were internal; nothing replaces them. A transport of your own still has `sessionStatements`, `teradataError`, `queryServiceClient`, `envTeradataSecret` and `columnType`.

### Patch Changes

- ef84592: Five first-view defects found in a blind design round are fixed. A field whose label already says "(required)" or ends in "*" no longer gets a second mark (`Form` fields, `TextField`, `Select`). A `NavBar` with one section draws a single bar with that section's pages in it. A button or badge placed straight in a site `Section` keeps its own width. A `PivotTable` row heading reads as words ("Engine program" for `engine_program`) unless it has a label. `<sf-badge>` in a page's own HTML stays on one line inside a flex row.
  
  Three defaults change. Red is no longer among the first four chart colours of any named order (Classic, Ink, Berry, Aurora, Moss), so a second series beside a target does not read as a warning; a saved theme holding an older order moves to the new one when read. The catalog's `DataGrid` no longer shows the query time or "Run again" (`queryInfo={false}` on the component, which keeps them by default). A loose field (`TextField`, `Select` and the rest) is at most as wide as a form, 40em.
  
  Two more fixes: a `FilterSelect` bar that is wider than its box becomes a select, and a grid column is wide enough for the heading it shows.
  
  A grid column with no width of its own now fits the values in its first rows and its heading, so short codes no longer take the room long names were cut short for. `FeatureGrid` fills its last row, and five, six or nine cards go three across so none is left alone. A loose field drawn in a surface keeps to 40em too.
  
  `catalogPrompt(catalog, { events })` writes the prompt for where the UI is drawn, as `validatePage`'s `events` already told the validator: with `[]` (a page drawn once, nobody listening) it says a control must run a function. `docs/catalog/page-prompt.md` and `docs/catalog/site/page-prompt.md` are that prompt for the two catalogs.

## 0.14.0

### Minor Changes

- c3d287a: A new spacing token, `--sf-space-half`, for the smallest gap or padding: half of `--sf-space-1`, rounded to a whole pixel, so 2px in a comfortable theme and in a compact one. The components use it where their stylesheet had a fixed 2px (the padding of a segmented control and the inset of its thumb, the gap between a label and its field, and the like), and `--sf-space-1` for three fixed 4px gaps in the draft card. Nothing moves in a comfortable theme; in a compact one (the Mono and Logbook themes among them) the 2px gaps stay 2px and the draft card's three gaps go from 4px to 3px, in step with the rest of the spacing.

### Patch Changes

- 4e972bc: Two fixes to themes.
  
  - **The Broadsheet and Atlas looks get the muted chart colours they ask for.** Their charts were drawn in the full tested colours and opened with an orange, because too few quiet hues stood apart from a quiet accent (a brass, a salmon). A quiet hue may now be a little deeper or paler beside such an accent, still 3:1 on the theme's surfaces and still passing every series check, so both looks lead with their own accent, and so do `muted` and `ink` on every built-in theme with a coloured accent. Themes whose tone already applied keep the colours they had. A theme whose accent is a grey (Mono, High contrast) has no colour to lead with: a `chartTone` in a request is now reported in `problems` and the theme keeps its charts, where before it was given another theme's colours with nothing said. `chartColorsLedBy` answers with nothing where `chartColorsFrom` falls back.
  - **An accent too faint for a background is still moved until it can be seen, and now says so.** `applyThemeRequest` adds to `problems` that the accent was too faint against the light or dark background and names the colour used in its place (white on Ink: `#8F8F8F` in light, white kept in dark), and lists the entry in a new `adjusted`, which sets what was changed apart from what was refused. It is shown wherever theme problems are: above a surface, page, deck or report, beside a `ThemeSwitch`, in an office file's `officeLook().problems`, in a document page's `status/main`, and under the accent box of a document's Look section. A theme edit with such an accent is kept, not refused (`checkedTheme` gives `adjusted`).

## 0.13.0

No changes in this release.

## 0.12.0

### Minor Changes

- 721a273: A theme's charts can lead with its own accent (`chartColorsFrom` in tokens; the page script uses it for a theme given with no `charts`), and the catalog's `Chart` takes `splitSlots`, so a value of `splitBy` keeps one of the theme's series colours in every chart.
  
  A figure without its card, and chart colours that follow a theme's accent. `Metric` and the catalog's `Stat` take `plain`, which draws the label and the number alone for a page that lays its own figures out; `--sf-figure-size` sizes the number. `chartColorsNear(accent)` gives the tested series order that leads with an accent's hue, and the page script uses it for a theme passed with no `charts`.
  
  A table without its box, and a figure in a page's own face. `DataGrid` takes `plain` (a catalog prop too): rules alone, with no outer edge, no filled header or footer, no striped rows and no query time, for a page that sets its own tables out. `--sf-figure-font` and `--sf-figure-weight` set the face and weight of a `Metric`'s or `Stat`'s number, beside `--sf-figure-size`.
  
  A look in the theme. A theme takes `display`, a named face for headings and headline figures (`didone`, `grotesque`, `condensed`, `old-style`, `mono`, or `body` for the theme's own font), and `chrome`: `panes` gives each figure, card and table its box, `rules` draws them with lines alone. Both are in a theme request, so a page's `theme`, a surface's `surfaces_theme` and `ThemeSwitch` take them, and `ThemePicker` offers them.
  
  Quieter charts, a data face and outlined chrome. `chartColorsFrom(theme, tone)` takes a tone for the colours beside the accent: `muted` (the tested hues at six tenths of their strength) or `ink` (greys of the text first); each set is checked as the full one is and holds about four colours. A theme request takes it as `chartTone`, and the page script on a theme with no `charts`. A theme takes `dataFace: "display"`, which sets a figure's label, a table's headings and cells and a chart's axis and legend text in the display face (`--sf-font-data`), and `chrome: "outlines"`, a hairline box with square corners and no fill round each figure, card and table.
  
  Five looks as built-in themes: `Broadsheet`, `Swiss`, `Zine`, `Atlas` and `Logbook` (`lookPresets`; `builtInThemes` is the presets and the looks). Each is chosen by name wherever a preset is: `presetByName`, a theme request's `preset`, `ThemeSwitch`, the page script's `theme`, and `ThemePicker`, which also gains controls for the data face and the chart tone. `docs/looks.md` explains what a look is and how to write one.
  
  `Masthead` and `SectionHead`: a page's furniture as components, in the layout of a look (`plain`, `broadsheet`, `swiss`, `zine`, `atlas`, `logbook`), following the theme's look when no `layout` is given. Both are in the basics catalog, so an agent's surface, a page document and a plain page (`<sf-masthead>`, `<sf-section-head>`) can have them.
  
  `toElements` (`@surfaces-ui/document`) writes components as the tags `defineElements` draws; each component's generated docs page ends with its tag, and `docs/html-elements.md` is the guide to custom pages in plain HTML.

## 0.11.2

No changes in this release.

## 0.11.1

No changes in this release.

## 0.11.0

### Minor Changes

- b5a849a: An agent can ask a person for something without stopping its run, and trees, files and tree tables can show which rows can be picked.
  
  - **`AskCard` and `AskPointer`.** One card for every way an agent or a step of a run asks a person for something: a written answer, a choice, a file, a connector, an approval of held SQL or a review of a result. Each kind answers through one `onAnswer({ kind, action, ... })`, and in the catalog through one `answer` event. While the answer is sent, only the button pressed shows progress and the others wait; once sent, the card shows what was answered. SQL too long for the card is cut short with "Review the full SQL", and approving happens in that view. A file is handed to the host and never uploaded by the card. `asker` is optional, so the card names no agent when there is none. `AskPointer` is a line in a thread that points back to a question still waiting and takes the person to it.
  - **Pick rows by check mark.** `ObjectBrowser`, `FileBrowser` and `TreeTable` take `checkboxes`, off by default: a check mark on each row that can be picked, pressed to add or remove it (Ctrl or ⌘ click, Shift click and Space still work). `TreeTable` gains `selected`, `defaultSelected` and `onSelectedChange`. All three take `checkboxes` in the catalog too, and a `TreeTable`'s picks come back as its `selected` control.
  - **Query artifacts show their rows.** In a chat's Artifacts panel, an opened query shows its first rows under its SQL, read-only and paged in SQL. `ArtifactList` takes `sourceId`, and `AnalyticsChat` passes its source.
  - **`DataProfile` tooltips.** A histogram bar shows its range, rows and share on hover. The quartile band and the filled meter have tooltips too. The histogram takes focus, and the arrow keys step through its bars, which are read aloud.
  - **Tab and segment tracks match their card.** A new token, `--sf-color-track`, is drawn from the card's colour rather than the page's. A tab bar on a card in a theme whose page and cards differ in hue no longer sits in a grey strip.
  - **Smaller fixes.** `Button` honours an `aria-disabled` it is given: it is drawn disabled, a press does nothing, and it keeps focus. `Dialog` and `ConfirmDialog` stay centred under a host's CSS reset that takes away the browser's `margin: auto`.

## 0.10.0

No changes in this release.

## 0.9.0

No changes in this release.

## 0.8.0

### Patch Changes

- 7e1d7c6: An input the app emptied (a run's `then` clearing a note box) no longer says "is required" as if the person had left it empty. `useInputCheck` gives `restart` for your own renderers. Status colours (success, warning, danger, info) now read at 4.5:1 on the raised surface too, so an error inside a dialog meets WCAG AA in every preset; before, the danger red in a dark dialog was 3.7:1.

## 0.7.0

### Minor Changes

- 6038fdd: Icons: a new package, `@surfaces-ui/icons`, with one `Icon` component and one typed list of names over 180 Lucide icons and 12 drawn for data work (joins, lineage, pivot, schema drift and more), each importable on its own, and `searchIcons` to find one by what it means. The line weight of every icon is a new variable, `--sf-icon-stroke` (1.6). `ControlIcon` gains `undo` and `redo`. Chat icons are drawn at 1.6 instead of 1.7, so every icon has one weight. Every catalog has an `Icon` component (`name`, `size`, `label`): an invented name is refused with the closest that exist, the agent prompt gives a short sample rather than every name, and the drawings load only when the first icon is drawn. The guide is docs/icons.md. A wrong icon name costs only that icon: tool-calling agents with `checkSurface`, MCP's `render_surface` and `show_dashboard`, and `PageStudio` draw the rest, show its label as words and tell the agent (`withInstead` in `@surfaces-ui/agent`, `editPage`'s `leaveOut` and `leftOut`). Everything else is refused as before.
  
  `CodeBlock`'s Copy says when the browser did not allow it, and leaves the code selected; `QueryResult`'s Copy SQL says so where there is no clipboard at all.

## 0.6.0

No changes in this release.

## 0.5.0

No changes in this release.

## 0.4.0

No changes in this release.

## 0.3.0

### Minor Changes

- 1999320: A host can add its own named themes beside the built-in presets: `ThemeProvider` takes `themes`, and a page's `theme`, an agent surface's `surfaces_theme` and `ThemePicker` choose them by name. `applyThemeRequest`, `editPage` and `presetByName` take the same list as an option. A built-in name always means the built-in preset.

## 0.2.0

### Minor Changes

- caab7c1: Fixes and catalog additions from the Surfaces Studio pressure tests.
  
  - `extractSurfaces` reads an A2UI message written over several lines, and a list of messages; a block holding text that is not a message ends in one `error` event (`UNREAD_SURFACE`) instead of losing the change in silence.
  - The catalog prompt writes every prop's shape (`array of { column: string, desc?: boolean }`; `shapeText`), lists each function's arguments, and shows both forms of a control's `action`. A value that fits no form of a union is refused with the problems of the closest form, never a bare "Invalid input".
  - `formatString` takes `${path|words}` for a value that is not there yet.
  - New catalog components: `RowList` (one component drawn per row of a query, with the row's key in a Button's event; `RowList` in `@surfaces-ui/components`) and `Message` (one turn of a conversation).
  - Every catalog component takes `visibleWhen: { path, equals }` (or `in`). `TextField`, `NumberField`, `ChoicePicker`, `CheckBox` and `DateTimeInput` take `required` (`TextField` also `pattern`) and say what is wrong beside the field once it has been left.
  - Charts: a row with no x is left off a time or number axis and no longer sizes the y axis, and the chart says so; axis titles are placed from their tick labels and no longer clipped.
  - Series colours: every named order is rearranged so any two of its first five colours can be told apart, not only neighbours (blue and indigo no longer both lead). `checkSeries` reports such pairs. A saved theme holding an earlier order is moved to the current one when read.
  - `SideNav`: the menu button of a folded navigation sits in its own container (sticky), not fixed to the window, and tells what follows it the room to leave (`--sf-sidenav-inset`); its accessible name no longer says "navigation" twice.
  - `KeyValue` rows are no wider than 36rem, so a label and its value stay a pair on a wide page.
  - Seeds: a seed number above 22018 no longer overflows a 32-bit integer in DuckDB.
- 7343db7: The rest of three issues from the Surfaces Studio pressure tests.
  
  - Series colours can be told apart with red-green colour blindness: any two of an order's first five now differ for those readers too, because the series hues no longer share one lightness (on light surfaces red is a crimson and green a forest green, pink and magenta are deeper; on dark surfaces green and teal are brighter). `HUES` holds the new steps and `RETIRED_HUES` the old; a saved theme using a named order is moved to them when read (`currentSeries`, `currentHue`). `checkSeries` warns about two of the first five that only colour blindness brings together.
  - A `Button` waits for loose inputs it names in `requires`: while one is missing or wrong it is marked unavailable, and a press sends nothing, says what is wrong beside each and moves to the first (`useInputCheck`, `useRequiredInputs` for your own renderers).
  - A `Form` field takes `visibleWhen: { field, equals }` (or `in`): it is asked for only while another field holds that value, and is not required and stored as null otherwise. `FormField.visible_when` in the contract, `fieldAsked` in `@surfaces-ui/data`, checked the same way by `checkSubmission`.
  - A folded `SideNav` keeps a slim strip for its menu button instead of floating over the page, so nothing needs to step aside for it (`--sf-sidenav-inset` is gone). Its drawer opens over the surface it is drawn in, not the window, when it is inside one, and it folds for a narrow surface as it does for a narrow window.

## 0.1.0

### Minor Changes

- 582569d: Berry is now a deep pink-purple on plum-tinted greys, which turn warm, toward wine, in dark mode. Its charts open with a new magenta hue (`HUES.magenta`, between pink and purple) and follow a new order found the same way as the others. A theme saved from the old Berry keeps its colours. A new preset, Harbor, has cool slate greys, a clear blue accent and the Classic chart order.
- 582569d: Density now changes the controls: a new token, `--sf-control-size` (32px comfortable, 24px compact), sizes every button, field, segment and icon button, never under the target minimum (44px on a touch screen). Icon buttons draw their icon with `ControlIcon` (a new `close` icon) instead of ×, ✎, ↑ and ↓ characters, centred at any size. On a touch screen a tile's controls sit in one row with no box left behind after a tap.
  
  `SideNav` folded away no longer keeps a strip beside the page: a menu button floats at the top left, and the navigation slides in from the left as a modal dialog: a drawer over a dimmed page on a wide screen, the whole screen under 40rem (focus inside, closed by Escape, its close button, a press outside or choosing a page). It no longer opens on hover. Under 40rem it is always folded and offers no pin (`SIDENAV_NARROW`).
- 582569d: Gummy motion. New tokens `--sf-ease-gummy` (a damped spring) and `--sf-duration-springy`, zero under reduced motion. A press springs back when let go, the segmented thumb slides with the spring and squishes where it lands, and a control that switches on or off squishes once after a pointer or a finger changed it. The NavBar's highlight slides from page to page; tree carets turn and the rows beneath glide as a branch opens; sections open to their height; a folded workspace panel drops in when unfolded; and the chat's setup menu slides between its sections.
- 582569d: A High contrast preset, and `Theme.contrast: "more"` for any theme. With it, edges reach 3:1, tertiary labels 7:1 and quaternary 4.5:1, dividers are stronger, glass is solid, and every pane and control draws its edge through the new `--sf-color-edge` token (transparent otherwise, and turned on by `prefers-contrast: more` too). Sand's accent is now a burnt orange with some brown in it, and its charts follow a new orange-led order.
- 582569d: The MCP app page follows the host's colours as well as its light or dark mode. It reads `hostContext.styles.variables` and takes the nearest preset with the host's own accent and corner radius (`themeFromHostStyles`); a host that shares no colours leaves it on the default theme. `hostStyleVariables(theme, mode)` writes a theme as those variables for a host that embeds the page.
- 582569d: A sixth preset, Moss: greys with a trace of green and a green accent, warmer in dark mode, with its own series order (`SERIES_ORDERS.Moss`) that keeps teal, blue and indigo away from the green it starts on.
- 582569d: Five presets replace the ten: Ink (the new default), Aurora (the demo theme), Sand, Berry and Mono. A theme that names an old preset is refused by `applyThemeRequest` with the list of new names; a saved theme document still loads through `parseTheme`.
  
  Twelve new hues built in OKLCH replace the eight, with series orders Classic, Aurora, Sand, Ink and Berry, each tested for red-green colour blindness and for 3:1 on every preset's panes.
  
  Colours now come in ranges generated by the contrast each level must reach (`stepByContrast`, `mixOklab`): `--sf-color-bg-1..4`, `--sf-color-label-1..4`, `--sf-color-fill-1..4`, `--sf-color-gray-1..6`, `--sf-color-divider` and `--sf-color-accent-hover` / `-pressed`. Glass for floating controls (`--sf-glass-regular`, `-thick`, `-clear`, `-filter`, `-edge`, `-highlight`, `-shadow`, `--sf-glass-muted`) is tested against the worst thing behind it, and turns solid under reduced transparency, increased contrast and forced colours. A type scale adds `--sf-font-size-xs` and title sizes, weights and line heights.
  
  Motion is timed by tokens (`--sf-duration-fast`, `--sf-duration`, `--sf-duration-slow`, `--sf-ease`, `--sf-ease-out`, `--sf-ease-spring`, `--sf-press-scale`), all stopped under reduced motion. Components follow the new look: buttons are fills that answer a press, menus, popovers, tooltips and the side navigation's drawer are glass, cards and panels lose their outlines, and a box inside a box gives up its fill. `NavBar` is new in `@surfaces-ui/components`: sections across the top on glass, the current section's pages beneath, and a full-screen menu on a narrow screen.

### Patch Changes

- 582569d: Accessibility fixes found by axe in a real browser. Status colours and accent text now reach 4.5:1 on every surface they are drawn on, including the soft accent fill. Explorer pills and pipeline graph nodes say their visible name first, then the rest as hidden text, so "Channel (attribute, in use)" rather than a label that differs from what is shown. Tables that scroll on their own take focus and are named regions. The chat's conversation log holds articles rather than list items without a list, and stream metric sparklines sit inside their definition. A new `.sf-visually-hidden` class is pinned so hidden text never widens a page from inside a scroll box.
- 582569d: Aurora's chart colours now run teal, orange, pink, amber, purple, red, indigo, green. The sky blue that sat third read as one cool family with the teal. A theme saved with the old order is moved to the new one when it is read (`RETIRED_ORDERS`, `currentSeries`); colours a person chose are kept.
- 582569d: Ink's background and surfaces carry only a trace of blue (dark `#0C0C0F` and `#17181B`, light `#FBFBFC` and `#F0F0F2`), at the same lightness, so the indigo accent and the data are the colour on the page.
  
  Sand's greys move from sage toward a warm yellow, like paper and sand, with more colour (dark `#14120A` and `#201D10`, light `#FAF9F1` and `#F2EEDC`), at the same lightness.
- 582569d: Sand and Berry have quieter backgrounds and cards again: half the tint they had, with the same lightness and hue, so their greys sit near Ink's. A theme saved with either set of earlier greys moves to the new ones, keeping its accent.
- 582569d: Aurora, Sand, Berry, Harbor and Moss have quieter backgrounds and cards: half the tint in their card colour and 40% less in their page colour, with the same lightness and hue. A theme saved with the earlier greys moves to the new ones, keeping its accent.
