# @surfaces-ui/state

## 0.16.0

### Patch Changes

- @surfaces-ui/data@0.16.0
  - @surfaces-ui/proto@0.16.0

## 0.15.0

### Patch Changes

- Updated dependencies [1f7e793]
- Updated dependencies [bfd695c]
  - @surfaces-ui/data@0.15.0
  - @surfaces-ui/proto@0.15.0

## 0.14.0

### Patch Changes

- Updated dependencies [1c4d792]
- Updated dependencies [67989cb]
- Updated dependencies [8830018]
- Updated dependencies [8031be5]
  - @surfaces-ui/data@0.14.0
  - @surfaces-ui/proto@0.14.0

## 0.13.0

### Patch Changes

- @surfaces-ui/data@0.13.0
  - @surfaces-ui/proto@0.13.0

## 0.12.0

### Patch Changes

- @surfaces-ui/data@0.12.0
  - @surfaces-ui/proto@0.12.0

## 0.11.2

### Patch Changes

- @surfaces-ui/data@0.11.2
  - @surfaces-ui/proto@0.11.2

## 0.11.1

### Patch Changes

- @surfaces-ui/data@0.11.1
  - @surfaces-ui/proto@0.11.1

## 0.11.0

### Patch Changes

- @surfaces-ui/data@0.11.0
  - @surfaces-ui/proto@0.11.0

## 0.10.0

### Patch Changes

- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
  - @surfaces-ui/proto@0.10.0
  - @surfaces-ui/data@0.10.0

## 0.9.0

### Patch Changes

- Updated dependencies [cb4b02e]
  - @surfaces-ui/data@0.9.0
  - @surfaces-ui/proto@0.9.0

## 0.8.0

### Patch Changes

- Updated dependencies [1caf80d]
- Updated dependencies [4dbc4fa]
- Updated dependencies [f37363d]
  - @surfaces-ui/data@0.8.0
  - @surfaces-ui/proto@0.8.0

## 0.7.0

### Patch Changes

- @surfaces-ui/data@0.7.0
  - @surfaces-ui/proto@0.7.0

## 0.6.0

### Patch Changes

- @surfaces-ui/data@0.6.0
  - @surfaces-ui/proto@0.6.0

## 0.5.0

### Patch Changes

- Updated dependencies [0f25721]
  - @surfaces-ui/proto@0.5.0
  - @surfaces-ui/data@0.5.0

## 0.4.0

### Patch Changes

- @surfaces-ui/data@0.4.0
  - @surfaces-ui/proto@0.4.0

## 0.3.0

### Patch Changes

- Updated dependencies [5f620c2]
  - @surfaces-ui/data@0.3.0
  - @surfaces-ui/proto@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies [7343db7]
  - @surfaces-ui/data@0.2.0
  - @surfaces-ui/proto@0.2.0

## 0.1.0

### Minor Changes

- 5812a44: State is held one way across the library.
  
  - The plain filter form (`FilterSpec`, `filtersFromSpec`, `toggleValueFilter` and the rest) lives in `@surfaces-ui/data`; `@surfaces-ui/components` still exports it. New: `parseFilterSpecs`, `parseSortSpecs`, `chosenValues`, `selectValues`.
  - `createViewState` holds `{ filters: FilterSpec[], sorts: SortSpec[] }`, the form page filters and agents use, and gains `setFilters`. `parseViewState` still reads the older `{ selections, ranges }`.
  - A second click on a bar adds its value to the filter (`in`) and a click on a chosen bar takes it out, in hand-built dashboards, reports and agent-drawn pages alike.
  - One storage interface: `StateStorage`, `memoryStorage` and `browserStorage` are in `@surfaces-ui/data` (and still in `@surfaces-ui/state`); `LibraryStorage` is gone. `ThemeProvider` takes `storage` and `storageKey` in place of `store`, and `SurfacesDevTools` takes `storage`.
  - `persist` puts a part saved with `select` back without losing the rest (or through `restore`), and a change made while the saved value loads is no longer overwritten. The same holds for the theme.
  - `ReadableStore` names what `derive` returns and `useStore` reads.

### Patch Changes

- Updated dependencies [5812a44]
  - @surfaces-ui/data@0.1.0
  - @surfaces-ui/proto@0.1.0
