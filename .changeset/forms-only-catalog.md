---
"@surfaces-ui/document": minor
"@surfaces-ui/spec": minor
---

A catalog for forms alone, and smaller prompts for any small catalog. An agent whose job is a form no longer has to carry the whole analytics catalog as input.

- **`formsCatalog`** (`@surfaces-ui/spec`): `Form` with `Text`, `Row`, `Column` and `Card`, the same definitions the other catalogs hold, drawn by `basicsRenderers`. Anything else an agent sends is refused with the names it may use. `surfaceAgentPrompt(formsCatalog, { functions: FORM_FUNCTIONS })` is about 11,300 characters against 125,900 for the analytics catalog in full.
- **`functions` on `catalogPrompt` and `surfaceAgentPrompt`** names the functions the prompt describes. Left out, every function is described, as before. A function left out of the prompt still runs.
- **`surfaceAgentPrompt` leaves out its rules for SQL and for charts** when the catalog has no component that takes `sql` and no `Chart`. The prompt for the analytics and app catalogs is unchanged; the prompt for `basicsCatalog` and `siteCatalog` loses those two sections.
