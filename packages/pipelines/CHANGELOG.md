# @surfaces-ui/pipelines

## 0.16.0

### Patch Changes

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
  - @surfaces-ui/engine@0.15.0
  - @surfaces-ui/proto@0.15.0

## 0.14.0

### Patch Changes

- 8031be5: Text that code scanning flagged as slow to read or not fully escaped is now read in one pass and escaped whole.
  
  - **Long input no longer slows a parser.** Trimming a statement (`trimStatement`), an address's or a location's trailing slashes, a Teradata type's brackets, a dictionary-encoded Arrow type, a DataFusion error's code, a table name made from a file name and a pill id are read once from one end, where a pattern went back over a long run of one character. What each returns is unchanged.
  - **A backslash is escaped wherever a bar or a dollar sign was.** A Markdown table cell in a context pack and in a component's reference page, and a dataset name matched in a pipeline's query.
  - **`toElements` writes a component's name into HTML only when it is letters and digits**, and an id inside a comment cannot end the comment. A component with any other name is left out with a comment saying so.
- Updated dependencies [1c4d792]
- Updated dependencies [67989cb]
- Updated dependencies [8830018]
- Updated dependencies [8031be5]
  - @surfaces-ui/data@0.14.0
  - @surfaces-ui/sql@0.14.0
  - @surfaces-ui/engine@0.14.0
  - @surfaces-ui/proto@0.14.0

## 0.13.0

### Patch Changes

- @surfaces-ui/data@0.13.0
  - @surfaces-ui/engine@0.13.0
  - @surfaces-ui/proto@0.13.0
  - @surfaces-ui/sql@0.13.0

## 0.12.0

### Patch Changes

- @surfaces-ui/data@0.12.0
  - @surfaces-ui/engine@0.12.0
  - @surfaces-ui/proto@0.12.0
  - @surfaces-ui/sql@0.12.0

## 0.11.2

### Patch Changes

- @surfaces-ui/data@0.11.2
  - @surfaces-ui/engine@0.11.2
  - @surfaces-ui/proto@0.11.2
  - @surfaces-ui/sql@0.11.2

## 0.11.1

### Patch Changes

- @surfaces-ui/data@0.11.1
  - @surfaces-ui/engine@0.11.1
  - @surfaces-ui/proto@0.11.1
  - @surfaces-ui/sql@0.11.1

## 0.11.0

### Patch Changes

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
  - @surfaces-ui/engine@0.10.0
  - @surfaces-ui/sql@0.10.0

## 0.9.0

### Patch Changes

- Updated dependencies [cb4b02e]
  - @surfaces-ui/data@0.9.0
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
  - @surfaces-ui/sql@0.8.0
  - @surfaces-ui/engine@0.8.0

## 0.7.0

### Patch Changes

- @surfaces-ui/data@0.7.0
  - @surfaces-ui/engine@0.7.0
  - @surfaces-ui/proto@0.7.0
  - @surfaces-ui/sql@0.7.0

## 0.6.0

### Patch Changes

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
  - @surfaces-ui/data@0.5.0
  - @surfaces-ui/engine@0.5.0

## 0.4.0

### Patch Changes

- @surfaces-ui/data@0.4.0
  - @surfaces-ui/engine@0.4.0
  - @surfaces-ui/proto@0.4.0
  - @surfaces-ui/sql@0.4.0

## 0.3.0

### Patch Changes

- Updated dependencies [5f620c2]
  - @surfaces-ui/sql@0.3.0
  - @surfaces-ui/data@0.3.0
  - @surfaces-ui/engine@0.3.0
  - @surfaces-ui/proto@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies [7343db7]
  - @surfaces-ui/data@0.2.0
  - @surfaces-ui/proto@0.2.0
  - @surfaces-ui/sql@0.2.0
  - @surfaces-ui/engine@0.2.0

## 0.1.0

### Patch Changes

- Updated dependencies [5812a44]
  - @surfaces-ui/data@0.1.0
  - @surfaces-ui/sql@0.1.0
  - @surfaces-ui/engine@0.1.0
  - @surfaces-ui/proto@0.1.0
