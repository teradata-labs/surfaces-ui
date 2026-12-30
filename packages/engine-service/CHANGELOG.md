# @surfaces-ui/engine-service

## 0.16.0

### Patch Changes

- @surfaces-ui/client-connect@0.16.0
  - @surfaces-ui/data@0.16.0
  - @surfaces-ui/engine@0.16.0
  - @surfaces-ui/proto@0.16.0
  - @surfaces-ui/sql@0.16.0

## 0.15.0

### Patch Changes

- Updated dependencies [1f7e793]
- Updated dependencies [dd94f11]
- Updated dependencies [bfd695c]
  - @surfaces-ui/data@0.15.0
  - @surfaces-ui/sql@0.15.0
  - @surfaces-ui/client-connect@0.15.0
  - @surfaces-ui/engine@0.15.0
  - @surfaces-ui/proto@0.15.0

## 0.14.0

### Patch Changes

- Updated dependencies [1c4d792]
- Updated dependencies [67989cb]
- Updated dependencies [8830018]
- Updated dependencies [8031be5]
  - @surfaces-ui/data@0.14.0
  - @surfaces-ui/sql@0.14.0
  - @surfaces-ui/client-connect@0.14.0
  - @surfaces-ui/engine@0.14.0
  - @surfaces-ui/proto@0.14.0

## 0.13.0

### Patch Changes

- @surfaces-ui/client-connect@0.13.0
  - @surfaces-ui/data@0.13.0
  - @surfaces-ui/engine@0.13.0
  - @surfaces-ui/proto@0.13.0
  - @surfaces-ui/sql@0.13.0

## 0.12.0

### Patch Changes

- @surfaces-ui/client-connect@0.12.0
  - @surfaces-ui/data@0.12.0
  - @surfaces-ui/engine@0.12.0
  - @surfaces-ui/proto@0.12.0
  - @surfaces-ui/sql@0.12.0

## 0.11.2

### Patch Changes

- @surfaces-ui/client-connect@0.11.2
  - @surfaces-ui/data@0.11.2
  - @surfaces-ui/engine@0.11.2
  - @surfaces-ui/proto@0.11.2
  - @surfaces-ui/sql@0.11.2

## 0.11.1

### Patch Changes

- @surfaces-ui/client-connect@0.11.1
  - @surfaces-ui/data@0.11.1
  - @surfaces-ui/engine@0.11.1
  - @surfaces-ui/proto@0.11.1
  - @surfaces-ui/sql@0.11.1

## 0.11.0

### Patch Changes

- @surfaces-ui/client-connect@0.11.0
  - @surfaces-ui/data@0.11.0
  - @surfaces-ui/engine@0.11.0
  - @surfaces-ui/proto@0.11.0
  - @surfaces-ui/sql@0.11.0

## 0.10.0

### Patch Changes

- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
  - @surfaces-ui/proto@0.10.0
  - @surfaces-ui/data@0.10.0
  - @surfaces-ui/client-connect@0.10.0
  - @surfaces-ui/engine@0.10.0
  - @surfaces-ui/sql@0.10.0

## 0.9.0

### Patch Changes

- Updated dependencies [cb4b02e]
  - @surfaces-ui/data@0.9.0
  - @surfaces-ui/client-connect@0.9.0
  - @surfaces-ui/sql@0.9.0
  - @surfaces-ui/engine@0.9.0
  - @surfaces-ui/proto@0.9.0

## 0.8.0

### Patch Changes

- Updated dependencies [1caf80d]
- Updated dependencies [4dbc4fa]
- Updated dependencies [f37363d]
  - @surfaces-ui/data@0.8.0
  - @surfaces-ui/proto@0.8.0
  - @surfaces-ui/client-connect@0.8.0
  - @surfaces-ui/sql@0.8.0
  - @surfaces-ui/engine@0.8.0

## 0.7.0

### Patch Changes

- @surfaces-ui/client-connect@0.7.0
  - @surfaces-ui/data@0.7.0
  - @surfaces-ui/engine@0.7.0
  - @surfaces-ui/proto@0.7.0
  - @surfaces-ui/sql@0.7.0

## 0.6.0

### Patch Changes

- @surfaces-ui/client-connect@0.6.0
  - @surfaces-ui/data@0.6.0
  - @surfaces-ui/engine@0.6.0
  - @surfaces-ui/proto@0.6.0
  - @surfaces-ui/sql@0.6.0

## 0.5.0

### Patch Changes

- Updated dependencies [dff523d]
- Updated dependencies [0f25721]
  - @surfaces-ui/sql@0.5.0
  - @surfaces-ui/proto@0.5.0
  - @surfaces-ui/client-connect@0.5.0
  - @surfaces-ui/data@0.5.0
  - @surfaces-ui/engine@0.5.0

## 0.4.0

### Patch Changes

- @surfaces-ui/client-connect@0.4.0
  - @surfaces-ui/data@0.4.0
  - @surfaces-ui/engine@0.4.0
  - @surfaces-ui/proto@0.4.0
  - @surfaces-ui/sql@0.4.0

## 0.3.0

### Patch Changes

- 5f620c2: A view filtered on a column its own rows lack now draws without that filter and says so, instead of failing. A page-wide `FilterBar` by region over a total with no region column used to stop the total drawing ("could not be loaded"). When the engine reports an unknown column, the engine service reads the base query's columns (`columnsQuery`, no rows), drops the filters on missing columns (`withoutMissingFilters`, names compared without regard to case), runs the view again, and adds a `FILTER_COLUMN_MISSING` notice: "Not filtered by region: its rows have no region column." Any other unknown column still fails as before. `memoryDataSource` does the same. `Chart`, `Sparkline`, `BulletGraph`, `Metric`, `PivotTable`, `RowList` and `DataGrid` show the notice under the view in words (`DataNotes`, `role="note"`); `QueryResult` already lists notices with its SQL.
- Updated dependencies [5f620c2]
  - @surfaces-ui/sql@0.3.0
  - @surfaces-ui/data@0.3.0
  - @surfaces-ui/client-connect@0.3.0
  - @surfaces-ui/engine@0.3.0
  - @surfaces-ui/proto@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies [7343db7]
  - @surfaces-ui/data@0.2.0
  - @surfaces-ui/proto@0.2.0
  - @surfaces-ui/client-connect@0.2.0
  - @surfaces-ui/sql@0.2.0
  - @surfaces-ui/engine@0.2.0

## 0.1.0

### Patch Changes

- Updated dependencies [5812a44]
  - @surfaces-ui/data@0.1.0
  - @surfaces-ui/client-connect@0.1.0
  - @surfaces-ui/sql@0.1.0
  - @surfaces-ui/engine@0.1.0
  - @surfaces-ui/proto@0.1.0
