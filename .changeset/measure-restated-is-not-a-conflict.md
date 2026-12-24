---
"@surfaces-ui/document": patch
"@surfaces-ui/runtime": patch
"@surfaces-ui/spec": patch
---

A component that names a measure and writes its query as a binding to the very same text is no longer called a conflict: bindings are read before the two are compared, and queries that differ only in spacing or a closing semicolon are equal. A real conflict is now said to the author and the agent (`validatePage`, and advice once from the runtime) and the figure is drawn with what the measure says, instead of the reader seeing a notice in its place.
