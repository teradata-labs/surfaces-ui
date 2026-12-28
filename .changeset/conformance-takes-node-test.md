---
"@surfaces-ui/data": patch
---

`nodeTestConformance` takes `node:test`'s own `before`, `describe` and `it` in TypeScript. Under strict TypeScript they were refused (TS2322: a test's body was typed as returning `unknown`, and `node:test` wants `void | Promise<void>`), so the call had to be handed a wrapped `it`. `NodeTestLike` and `VitestLike` now type the body as `TestBodyLike`, with a context of `TestContextLike` (`skip`) in place of `any`; both are exported from `@surfaces-ui/data/conformance`. A hand-written runner object whose `it` body returned a value other than nothing needs it to return nothing.
