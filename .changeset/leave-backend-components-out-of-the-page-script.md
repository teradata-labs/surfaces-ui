---
"@surfaces-ui/page": patch
"@surfaces-ui/components": patch
---

The plain page script no longer carries `AlertList`, `AlertEditor` and `ColumnLineageView`. They read from a backend of their own, which `mountPage` and `mountApp` cannot be given, so in a plain page they only said one was missing. A page that names one now gets a notice saying the script does not carry it and where it is drawn. `surfaces-page.js` is 6 KB smaller gzipped (448 KB to 441 KB), and `surfaces-connected.js` the same (484 KB to 478 KB). `ColumnLineage`, which is handed its tables and links, is still drawn, and all four work as before in a React app.

In `@surfaces-ui/components` the lineage components that read from a backend are in a file of their own; every export is where it was.
