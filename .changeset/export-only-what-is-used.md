---
"@surfaces-ui/tokens": minor
"@surfaces-ui/sql": minor
"@surfaces-ui/engine-duckdb": minor
"@surfaces-ui/engine-teradata": minor
---

Four packages export only what someone outside them uses. 47 names that nothing but their own package imported are no longer exported, before the API is frozen for 1.0. Each was internal: the code is unchanged and still does its work behind the names that stay, and no theme, stylesheet or query comes out different. An import of one of these names no longer compiles; the list, with what covers each need, is also in `docs/api-stability.md` ("No longer exported in 0.15.0").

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
