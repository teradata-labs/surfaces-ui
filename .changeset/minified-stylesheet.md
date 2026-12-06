---
"@surfaces-ui/components": patch
---

`styles.css` and `styles.layer.css` are published minified: about 193 KB in place of 259 KB, and about 28 KB gzipped in place of 45 KB. The rules are the same; pages that load the stylesheet without a bundler get the saving. Safari also gets the `-webkit-` prefixes it needs for `user-select` and `mask-image`.
