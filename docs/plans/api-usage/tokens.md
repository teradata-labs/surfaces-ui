# Who uses each export of `@surfaces-ui/tokens`

Written 28 December 2026 by `scripts/api-usage.mjs`. This package has been through the clean-up: a name of class D or E below was kept on purpose, and what was removed and why each of these stays is in [api-stability.md](../../api-stability.md#no-longer-exported-in-0150). How the classes are decided is in [README.md](README.md).

| Kind | A | B | C | D | E | All |
|---|---:|---:|---:|---:|---:|---:|
| function | 7 | 12 | 1 | 10 | 0 | 30 |
| const | 9 | 8 | 2 | 2 | 3 | 24 |
| interface | 9 | 4 | 0 | 1 | 0 | 14 |
| type | 9 | 0 | 1 | 0 | 0 | 10 |
| **All** | **34** | **24** | **4** | **13** | **3** | **78** |

## E: used nowhere (3)

No file but the one that declares each of these imports it.

| Name | Kind | Declared in | Why it may still be meant as public |
|---|---|---|---|
| `CODE_TOKENS` | const, value in its type | `theme.ts` | written in docs/api-stability.md; its file also exports 23 names of class A or B |
| `SERIES_MAX` | const, value in its type | `charts.ts` | written in docs/api-stability.md; its file also exports 14 names of class A or B |
| `SERIES_MIN` | const, value in its type | `charts.ts` | written in docs/api-stability.md; its file also exports 14 names of class A or B |

## D: used only inside the package (13)

Every importer is a file of this package (its tests among them).

| Name | Kind | Declared in | Used by | Why it may still be meant as public |
|---|---|---|---|---|
| `ResolvedTheme` | interface | `derive.ts` | css.ts | written in docs/api-stability.md; its file also exports 5 names of class A or B |
| `TARGET_MIN` | const, value in its type | `css.ts` | tokens.test.ts | written in docs/accessibility.md, docs/api-stability.md; has a doc comment; its file also exports 3 names of class A or B |
| `TARGET_MIN_TOUCH` | const, value in its type | `css.ts` | tokens.test.ts | written in docs/accessibility.md, docs/api-stability.md; its file also exports 3 names of class A or B |
| `chartColorsNear` | helper | `charts.ts` | chartColorsFrom.test.ts, chartColorsNear.test.ts, look.test.ts | written in docs/api-stability.md, docs/releases/0.12.0.md; has a doc comment; its file also exports 14 names of class A or B |
| `divergingRamp` | helper | `charts.ts` | derive.ts, tokens.test.ts | written in docs/api-stability.md; has a doc comment; its file also exports 14 names of class A or B |
| `ensureContrast` | helper | `color.ts` | charts.ts, derive.ts, look.test.ts and 2 more | written in docs/api-stability.md; has a doc comment; its file also exports 2 names of class A or B |
| `luminance` | helper | `color.ts` | charts.ts, derive.ts, tokens.test.ts | written in docs/api-stability.md; has a doc comment; its file also exports 2 names of class A or B |
| `mix` | helper | `color.ts` | charts.ts, derive.ts, echarts.ts | written in docs/api-stability.md; has a doc comment; its file also exports 2 names of class A or B |
| `readableOn` | helper | `color.ts` | theme.ts, tokens.test.ts | written in docs/api-stability.md; has a doc comment; its file also exports 2 names of class A or B |
| `resolveTheme` | helper | `derive.ts` | css.ts, echarts.ts, tokens.test.ts | written in docs/api-stability.md; its file also exports 5 names of class A or B |
| `sequentialRamp` | helper | `charts.ts` | derive.ts, tokens.test.ts | written in docs/api-stability.md; has a doc comment; its file also exports 14 names of class A or B |
| `stepByContrast` | helper | `color.ts` | charts.ts, derive.ts, tokens.test.ts | written in docs/api-stability.md, docs/releases/0.1.0.md; has a doc comment; its file also exports 2 names of class A or B |
| `themeNames` | helper | `request.ts` | request.test.ts | written in docs/api-stability.md; has a doc comment; its file also exports 5 names of class A or B |

## C: used only by apps, scripts and other packages' tests (4)

No guide and no other package's source imports these.

| Name | Kind | Declared in | Used by | Why it may still be meant as public |
|---|---|---|---|---|
| `HUES` | const, value in its type | `charts.ts` | components/src/theme/ThemePicker.test.tsx | written in docs/api-stability.md, docs/releases/0.1.0.md, docs/releases/0.2.0.md; has a doc comment; its file also exports 14 names of class A or B |
| `HostStyleVariables` (by signature) | type | `host.ts` | the signature of `hostStyleVariables` | the signature of `hostStyleVariables` uses it; has a doc comment; its file also exports 1 names of class A or B |
| `hostStyleVariables` | helper | `host.ts` | apps/playground/src/areas/HostsPage.tsx, apps/playground/src/areas/McpPreview.tsx | written in docs/releases/0.1.0.md; has a doc comment; its file also exports 1 names of class A or B |
| `lookPresets` | const | `presets.ts` | apps/playground/src/areas/LooksPage.tsx | written in docs/releases/0.12.0.md; has a doc comment; its file also exports 4 names of class A or B |

## B: used by another package (24)

20 directly: `DENSITY_SCALE`, `RADIUS_MAX`, `RADIUS_MIN`, `SERIES_ORDER_NAMES`, `THEME_REQUEST_FIELDS`, `builtInThemes`, `chartColors`, `checkSeries`, `colorDistance`, `defaultTheme`, `echartsTheme`, `mixOklab`, `presets`, `resolveColors`, `seriesOrderOf`, `themeFromHostStyles`, `themeVars`, `themesEqual`, `withAccent`, `withCharts`

4 by signature (a type that one of the names above, or a name of this class in another package, uses): `GlassColors`, `ResolvedColors`, `Scale`, `SeriesIssue`

## A: documented (34)

8 directly: `Theme`, `applyThemeRequest`, `chartColorsFrom`, `chartColorsLedBy`, `contrast`, `parseTheme`, `presetByName`, `themeCss`

26 by signature (a type that one of the names above, or a name of this class in another package, uses): `CHART_TONES`, `CHROMES`, `CONTRASTS`, `ChartColors`, `ChartGround`, `ChartTone`, `Chrome`, `CodeColors`, `Contrast`, `DATA_FACES`, `DENSITIES`, `DISPLAY_FACES`, `DataFace`, `Density`, `DisplayFace`, `FONTS`, `FontChoice`, `MODES`, `Mode`, `Palette`, `SERIES_ORDERS`, `SeriesOrderName`, `ThemeCssOptions`, `ThemeRequest`, `ThemeRequestOptions`, `ThemeRequestResult`
