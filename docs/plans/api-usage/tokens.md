# Who uses each export of `@surfaces-ui/tokens`

Written 28 December 2026 by `scripts/api-usage.mjs`. A proposal input: nothing here has been removed. How the classes are decided is in [README.md](README.md).

| Kind | A | B | C | D | E | All |
|---|---:|---:|---:|---:|---:|---:|
| function | 7 | 12 | 1 | 23 | 5 | 48 |
| const | 9 | 8 | 2 | 13 | 8 | 40 |
| interface | 9 | 4 | 0 | 2 | 1 | 16 |
| type | 9 | 0 | 1 | 1 | 0 | 11 |
| **All** | **34** | **24** | **4** | **39** | **14** | **115** |

## E: used nowhere (14)

No file but the one that declares each of these imports it.

| Name | Kind | Declared in | Why it may still be meant as public |
|---|---|---|---|
| `CODE_TOKENS` | const, value in its type | `theme.ts` | its file also exports 23 names of class A or B |
| `CVD_FLOOR` | const, value in its type | `charts.ts` | has a doc comment; its file also exports 14 names of class A or B |
| `FONT_STACKS` | const | `derive.ts` | its file also exports 5 names of class A or B |
| `Hsl` | interface | `color.ts` | its file also exports 2 names of class A or B |
| `MONO_STACK` | const | `derive.ts` | its file also exports 5 names of class A or B |
| `MOTION` | const, value in its type | `css.ts` | has a doc comment; its file also exports 3 names of class A or B |
| `SERIES_MAX` | const, value in its type | `charts.ts` | its file also exports 14 names of class A or B |
| `SERIES_MIN` | const, value in its type | `charts.ts` | its file also exports 14 names of class A or B |
| `VAR_PREFIX` | const, value in its type | `css.ts` | has a doc comment; its file also exports 3 names of class A or B |
| `codeColors` | helper | `derive.ts` | has a doc comment; its file also exports 5 names of class A or B |
| `hslToRgb` | helper | `color.ts` | its file also exports 2 names of class A or B |
| `rgbToHex` | helper | `color.ts` | its file also exports 2 names of class A or B |
| `rgbToHsl` | helper | `color.ts` | its file also exports 2 names of class A or B |
| `rotateHue` | helper | `color.ts` | has a doc comment; its file also exports 2 names of class A or B |

## D: used only inside the package (39)

Every importer is a file of this package (its tests among them).

| Name | Kind | Declared in | Used by | Why it may still be meant as public |
|---|---|---|---|---|
| `CHROME_OUTLINES` | const | `css.ts` | look.test.ts | has a doc comment; its file also exports 3 names of class A or B |
| `CHROME_RULES` | const | `css.ts` | look.test.ts | has a doc comment; its file also exports 3 names of class A or B |
| `CVD_TARGET` | const, value in its type | `charts.ts` | tokens.test.ts | its file also exports 14 names of class A or B |
| `DISPLAY_STACKS` | const | `derive.ts` | look.test.ts | has a doc comment; its file also exports 5 names of class A or B |
| `DISTANCE_FLOOR` | const, value in its type | `charts.ts` | tokens.test.ts | has a doc comment; its file also exports 14 names of class A or B |
| `GLASS` | const, value in its type | `derive.ts` | css.ts, tokens.test.ts | has a doc comment; its file also exports 5 names of class A or B |
| `HueName` | type | `charts.ts` | tokens.test.ts | its file also exports 14 names of class A or B |
| `LEGEND_FLOOR` | const, value in its type | `charts.ts` | tokens.test.ts | has a doc comment; its file also exports 14 names of class A or B |
| `LEGEND_SLOTS` | const, value in its type | `charts.ts` | tokens.test.ts | has a doc comment; its file also exports 14 names of class A or B |
| `MARK_CONTRAST` | const, value in its type | `charts.ts` | look.test.ts | its file also exports 14 names of class A or B |
| `RETIRED_HUES` | const | `charts.ts` | tokens.test.ts | written in docs/releases/0.2.0.md; has a doc comment; its file also exports 14 names of class A or B |
| `RETIRED_ORDERS` | const | `charts.ts` | tokens.test.ts | written in docs/releases/0.1.0.md; has a doc comment; its file also exports 14 names of class A or B |
| `ResolvedTheme` | interface | `derive.ts` | css.ts | its file also exports 5 names of class A or B |
| `Rgb` (by signature) | interface | `color.ts` |  | the signature of `hexToRgb` uses it; has a doc comment; its file also exports 2 names of class A or B |
| `TARGET_MIN` | const, value in its type | `css.ts` | tokens.test.ts | written in docs/accessibility.md; has a doc comment; its file also exports 3 names of class A or B |
| `TARGET_MIN_TOUCH` | const, value in its type | `css.ts` | tokens.test.ts | written in docs/accessibility.md; its file also exports 3 names of class A or B |
| `chartColorsNear` | helper | `charts.ts` | chartColorsFrom.test.ts, chartColorsNear.test.ts, look.test.ts | written in docs/releases/0.12.0.md; has a doc comment; its file also exports 14 names of class A or B |
| `currentHue` | helper | `charts.ts` | theme.ts, tokens.test.ts | written in docs/releases/0.2.0.md; has a doc comment; its file also exports 14 names of class A or B |
| `currentSeries` | helper | `charts.ts` | theme.ts, tokens.test.ts | written in docs/releases/0.1.0.md, docs/releases/0.2.0.md; has a doc comment; its file also exports 14 names of class A or B |
| `divergingRamp` | helper | `charts.ts` | derive.ts, tokens.test.ts | has a doc comment; its file also exports 14 names of class A or B |
| `ensureContrast` | helper | `color.ts` | charts.ts, derive.ts, look.test.ts and 2 more | has a doc comment; its file also exports 2 names of class A or B |
| `fromOklab` | helper | `color.ts` | charts.ts | its file also exports 2 names of class A or B |
| `glassBackdrops` | helper | `derive.ts` | tokens.test.ts | has a doc comment; its file also exports 5 names of class A or B |
| `glassOver` | helper | `derive.ts` | tokens.test.ts | has a doc comment; its file also exports 5 names of class A or B |
| `hexToRgb` | helper | `color.ts` | charts.ts | its file also exports 2 names of class A or B |
| `isGreyAccent` | helper | `charts.ts` | look.test.ts, request.ts | has a doc comment; its file also exports 14 names of class A or B |
| `isHex` | helper | `color.ts` | charts.ts, host.ts, request.ts and 1 more | its file also exports 2 names of class A or B |
| `luminance` | helper | `color.ts` | charts.ts, derive.ts, tokens.test.ts | has a doc comment; its file also exports 2 names of class A or B |
| `mix` | helper | `color.ts` | charts.ts, derive.ts, echarts.ts | has a doc comment; its file also exports 2 names of class A or B |
| `normalizeHex` | helper | `color.ts` | charts.ts, host.ts, request.ts and 2 more | has a doc comment; its file also exports 2 names of class A or B |
| `over` | helper | `color.ts` | derive.ts | written in docs/getting-started.md, docs/plan.md, docs/recipes/claude-chat.md and 15 more; has a doc comment; its file also exports 2 names of class A or B |
| `parseChartColors` | helper | `charts.ts` | theme.ts | has a doc comment; its file also exports 14 names of class A or B |
| `readableOn` | helper | `color.ts` | theme.ts, tokens.test.ts | has a doc comment; its file also exports 2 names of class A or B |
| `resolveTheme` | helper | `derive.ts` | css.ts, echarts.ts, tokens.test.ts | its file also exports 5 names of class A or B |
| `rgbChannels` | helper | `color.ts` | css.ts, tokens.test.ts | has a doc comment; its file also exports 2 names of class A or B |
| `sequentialRamp` | helper | `charts.ts` | derive.ts, tokens.test.ts | has a doc comment; its file also exports 14 names of class A or B |
| `stepByContrast` | helper | `color.ts` | charts.ts, derive.ts, tokens.test.ts | written in docs/releases/0.1.0.md; has a doc comment; its file also exports 2 names of class A or B |
| `themeNames` | helper | `request.ts` | request.test.ts | has a doc comment; its file also exports 5 names of class A or B |
| `toOklab` | helper | `color.ts` | charts.ts, look.test.ts, tokens.test.ts | has a doc comment; its file also exports 2 names of class A or B |

## C: used only by apps, scripts and other packages' tests (4)

No guide and no other package's source imports these.

| Name | Kind | Declared in | Used by | Why it may still be meant as public |
|---|---|---|---|---|
| `HUES` | const, value in its type | `charts.ts` | components/src/theme/ThemePicker.test.tsx | written in docs/releases/0.1.0.md, docs/releases/0.2.0.md; has a doc comment; its file also exports 14 names of class A or B |
| `HostStyleVariables` (by signature) | type | `host.ts` | the signature of `hostStyleVariables` | the signature of `hostStyleVariables` uses it; has a doc comment; its file also exports 1 names of class A or B |
| `hostStyleVariables` | helper | `host.ts` | apps/playground/src/areas/HostsPage.tsx, apps/playground/src/areas/McpPreview.tsx | written in docs/releases/0.1.0.md; has a doc comment; its file also exports 1 names of class A or B |
| `lookPresets` | const | `presets.ts` | apps/playground/src/areas/LooksPage.tsx | written in docs/releases/0.12.0.md; has a doc comment; its file also exports 4 names of class A or B |

## B: used by another package (24)

20 directly: `DENSITY_SCALE`, `RADIUS_MAX`, `RADIUS_MIN`, `SERIES_ORDER_NAMES`, `THEME_REQUEST_FIELDS`, `builtInThemes`, `chartColors`, `checkSeries`, `colorDistance`, `defaultTheme`, `echartsTheme`, `mixOklab`, `presets`, `resolveColors`, `seriesOrderOf`, `themeFromHostStyles`, `themeVars`, `themesEqual`, `withAccent`, `withCharts`

4 by signature (a type that one of the names above, or a name of this class in another package, uses): `GlassColors`, `ResolvedColors`, `Scale`, `SeriesIssue`

## A: documented (34)

8 directly: `Theme`, `applyThemeRequest`, `chartColorsFrom`, `chartColorsLedBy`, `contrast`, `parseTheme`, `presetByName`, `themeCss`

26 by signature (a type that one of the names above, or a name of this class in another package, uses): `CHART_TONES`, `CHROMES`, `CONTRASTS`, `ChartColors`, `ChartGround`, `ChartTone`, `Chrome`, `CodeColors`, `Contrast`, `DATA_FACES`, `DENSITIES`, `DISPLAY_FACES`, `DataFace`, `Density`, `DisplayFace`, `FONTS`, `FontChoice`, `MODES`, `Mode`, `Palette`, `SERIES_ORDERS`, `SeriesOrderName`, `ThemeCssOptions`, `ThemeRequest`, `ThemeRequestOptions`, `ThemeRequestResult`
