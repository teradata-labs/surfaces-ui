---
"@surfaces-ui/document": patch
---

`formatString` reads a template in one pass. A template with many `${` and no closing `}` took seconds before (2.5 seconds for 150,000 characters); it now takes as long as the text is long. Every other template gives the same text as before.
