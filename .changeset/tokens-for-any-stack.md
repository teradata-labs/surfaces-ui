---
"@surfaces-ui/tokens": minor
---

Use the Surfaces UI theme without React: `@surfaces-ui/tokens` now ships a stylesheet for each preset (`css/<preset>.css`), a Tailwind v4 bridge (`tailwind.css`, utilities such as `bg-sf-bg-2` and `rounded-sf`), a shadcn/ui bridge (`shadcn.css`) and each preset as W3C design tokens (`tokens/<preset>.json`). The new `surfaces-tokens` command turns a theme of your own into a stylesheet or design tokens and checks it for contrast first (`npx -p @surfaces-ui/tokens surfaces-tokens css --preset Harbor --accent "#0F62FE"`); in code, `checkTheme`, `designTokens`, `tailwindCss` and `shadcnCss`.
