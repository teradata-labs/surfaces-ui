---
"@surfaces-ui/tokens": minor
"@surfaces-ui/components": minor
---

Themes can carry your own typeface, and people can take a theme away from `ThemePicker`. A theme's `typeface` names fonts for body text, headings and code, with the `font` style as their fallback, and can bring its font files (`faces`, written as `@font-face`); headings and titles now use `--sf-font-heading`. `ThemeProvider` loads font files only from your own site unless you name other places in `fontOrigins`. `ThemePicker` adds a "Your own font" box; with `level="full"` it sets everything a theme holds (its name, each mode's page, panel and text colours, heading and code fonts, font files, more contrast), and an edited theme keeps a name of its own instead of becoming "Custom"; and with `exports={["json", "css", "tokens"]}` lets a person copy or download the theme as theme JSON, CSS or design tokens, with its contrast checks beside it. `surfaces-tokens` takes `--font-family`, `--heading-family` and `--code-family`.
