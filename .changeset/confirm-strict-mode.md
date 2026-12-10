---
"@surfaces-ui/components": patch
---

A confirmation first drawn open stays open in React's StrictMode. In development `ConfirmDialog` and every `useConfirm` question closed as soon as they opened, answered as Cancel.
