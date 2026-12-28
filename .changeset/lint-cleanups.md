---
"@surfaces-ui/components": patch
"@surfaces-ui/chat": patch
"@surfaces-ui/spec": patch
"@surfaces-ui/document": patch
"@surfaces-ui/runtime": patch
"@surfaces-ui/devtools": patch
"@surfaces-ui/dev-server": patch
"@surfaces-ui/seeds": patch
---

Small clean-ups found by a linter, with no change to what anything does or looks like: imports nothing used are gone, and the stylesheet rule for a pill (`.sf-pill`) no longer sets its least height twice (the second, which already won, is kept).
