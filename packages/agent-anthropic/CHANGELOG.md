# @surfaces-ui/agent-anthropic

## 0.16.0

### Patch Changes

- @surfaces-ui/agent@0.16.0

## 0.15.0

### Patch Changes

- @surfaces-ui/agent@0.15.0

## 0.14.0

### Patch Changes

- Updated dependencies [67989cb]
  - @surfaces-ui/agent@0.14.0

## 0.13.0

### Patch Changes

- @surfaces-ui/agent@0.13.0

## 0.12.0

### Patch Changes

- @surfaces-ui/agent@0.12.0

## 0.11.2

### Patch Changes

- @surfaces-ui/agent@0.11.2

## 0.11.1

### Patch Changes

- @surfaces-ui/agent@0.11.1

## 0.11.0

### Patch Changes

- @surfaces-ui/agent@0.11.0

## 0.10.0

### Patch Changes

- 757b31b: An agent that only answers in words can be made with `draws: false`: the model is not offered `render_surface`, so a question to it is sent alone. Give the editors' help one of these. A reply that reached the model's limit on length now ends in a `CUT_OFF` error that says so, also when it was plain text or when the model used all of its room before its first word; before, it ended as if complete. When an agent says that a query cannot be written or fixed, `CodeEditor` and `SqlEditor` show its words as its answer, with who gave it, instead of as a failure: `write` and `fix` of an `EditorAssist` may leave out `code` (`AssistChange`).
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
  - @surfaces-ui/agent@0.10.0

## 0.9.0

### Patch Changes

- @surfaces-ui/agent@0.9.0

## 0.8.0

### Patch Changes

- Updated dependencies [3a576da]
- Updated dependencies [4dbc4fa]
- Updated dependencies [f37363d]
- Updated dependencies [0fa3ad7]
- Updated dependencies [6fef942]
  - @surfaces-ui/agent@0.8.0

## 0.7.0

### Patch Changes

- Updated dependencies [6038fdd]
  - @surfaces-ui/agent@0.7.0

## 0.6.0

### Patch Changes

- @surfaces-ui/agent@0.6.0

## 0.5.0

### Patch Changes

- @surfaces-ui/agent@0.5.0

## 0.4.0

### Patch Changes

- @surfaces-ui/agent@0.4.0

## 0.3.0

### Patch Changes

- @surfaces-ui/agent@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies [caab7c1]
  - @surfaces-ui/agent@0.2.0

## 0.1.0

### Patch Changes

- @surfaces-ui/agent@0.1.0
