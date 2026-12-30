# @surfaces-ui/engine-teradata

## 0.16.0

### Patch Changes

- @surfaces-ui/engine@0.16.0
  - @surfaces-ui/proto@0.16.0
  - @surfaces-ui/sql@0.16.0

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

- Updated dependencies [dd94f11]
  - @surfaces-ui/sql@0.15.0
  - @surfaces-ui/engine@0.15.0
  - @surfaces-ui/proto@0.15.0

## 0.14.0

### Patch Changes

- 8031be5: Text that code scanning flagged as slow to read or not fully escaped is now read in one pass and escaped whole.
  
  - **Long input no longer slows a parser.** Trimming a statement (`trimStatement`), an address's or a location's trailing slashes, a Teradata type's brackets, a dictionary-encoded Arrow type, a DataFusion error's code, a table name made from a file name and a pill id are read once from one end, where a pattern went back over a long run of one character. What each returns is unchanged.
  - **A backslash is escaped wherever a bar or a dollar sign was.** A Markdown table cell in a context pack and in a component's reference page, and a dataset name matched in a pipeline's query.
  - **`toElements` writes a component's name into HTML only when it is letters and digits**, and an id inside a comment cannot end the comment. A component with any other name is left out with a comment saying so.
- Updated dependencies [8031be5]
  - @surfaces-ui/sql@0.14.0
  - @surfaces-ui/engine@0.14.0
  - @surfaces-ui/proto@0.14.0

## 0.13.0

### Patch Changes

- @surfaces-ui/engine@0.13.0
  - @surfaces-ui/proto@0.13.0
  - @surfaces-ui/sql@0.13.0

## 0.12.0

### Patch Changes

- @surfaces-ui/engine@0.12.0
  - @surfaces-ui/proto@0.12.0
  - @surfaces-ui/sql@0.12.0

## 0.11.2

### Patch Changes

- @surfaces-ui/engine@0.11.2
  - @surfaces-ui/proto@0.11.2
  - @surfaces-ui/sql@0.11.2

## 0.11.1

### Patch Changes

- @surfaces-ui/engine@0.11.1
  - @surfaces-ui/proto@0.11.1
  - @surfaces-ui/sql@0.11.1

## 0.11.0

### Patch Changes

- @surfaces-ui/engine@0.11.0
  - @surfaces-ui/proto@0.11.0
  - @surfaces-ui/sql@0.11.0

## 0.10.0

### Patch Changes

- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
  - @surfaces-ui/proto@0.10.0
  - @surfaces-ui/engine@0.10.0
  - @surfaces-ui/sql@0.10.0

## 0.9.0

### Patch Changes

- @surfaces-ui/sql@0.9.0
  - @surfaces-ui/engine@0.9.0
  - @surfaces-ui/proto@0.9.0

## 0.8.0

### Patch Changes

- Updated dependencies [f37363d]
  - @surfaces-ui/proto@0.8.0
  - @surfaces-ui/sql@0.8.0
  - @surfaces-ui/engine@0.8.0

## 0.7.0

### Patch Changes

- @surfaces-ui/engine@0.7.0
  - @surfaces-ui/proto@0.7.0
  - @surfaces-ui/sql@0.7.0

## 0.6.0

### Patch Changes

- @surfaces-ui/engine@0.6.0
  - @surfaces-ui/proto@0.6.0
  - @surfaces-ui/sql@0.6.0

## 0.5.0

### Patch Changes

- Updated dependencies [dff523d]
- Updated dependencies [0f25721]
  - @surfaces-ui/sql@0.5.0
  - @surfaces-ui/proto@0.5.0
  - @surfaces-ui/engine@0.5.0

## 0.4.0

### Patch Changes

- @surfaces-ui/engine@0.4.0
  - @surfaces-ui/proto@0.4.0
  - @surfaces-ui/sql@0.4.0

## 0.3.0

### Patch Changes

- Updated dependencies [5f620c2]
  - @surfaces-ui/sql@0.3.0
  - @surfaces-ui/engine@0.3.0
  - @surfaces-ui/proto@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies [7343db7]
  - @surfaces-ui/proto@0.2.0
  - @surfaces-ui/sql@0.2.0
  - @surfaces-ui/engine@0.2.0

## 0.1.0

### Patch Changes

- @surfaces-ui/sql@0.1.0
  - @surfaces-ui/engine@0.1.0
  - @surfaces-ui/proto@0.1.0
