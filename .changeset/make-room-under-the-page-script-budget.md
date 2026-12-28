---
"@surfaces-ui/page": patch
---

The page scripts are smaller, and draw and check what they did.

- **`surfaces-page.js` is 449 KB gzipped (was 478) and `surfaces-connected.js` 486 KB (was 515).** Their builds leave out the catalog's descriptions: prose for an agent's prompt, the docs and an editor's list of components, none of which these two scripts hold. What a page may contain, and every word of a refusal, is the same.
- **All three scripts leave out the code that writes a schema as JSON Schema**, which nothing in them calls: 5.5 KB each, so `surfaces-document.js` is 557 KB (was 563). It keeps the descriptions, since its editors and its chat read them. A contract or a component of the page's own given as JSON Schema is still read.
