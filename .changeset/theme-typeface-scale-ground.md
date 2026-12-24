---
"@surfaces-ui/tokens": minor
"@surfaces-ui/components": minor
"@surfaces-ui/document": minor
"@surfaces-ui/runtime": minor
"@surfaces-ui/agent": minor
"@surfaces-ui/spec": minor
"@surfaces-ui/page": minor
---

A theme can now choose a typeface, a type scale, a tinted ground and its corners, each from a short list the library has checked, so a page can have a voice of its own and still be readable.

- **New: `typeface`** (a name, or `{ display, body }`, from fourteen open-source families), **`scale`** (`compact`, `standard`, `bold`), **`neutral`** (`cool`, `warm`, `slate`, `stone`, `sage`, `plum`, `pure`, or a hex ground, refused in words when text cannot be read on it), **`corners`** (`square`, `soft`, `round`) and **`layout`** (`dashboard`, `editorial`, `landing`) on `ThemeRequest` and the theme, and **`Accent`** among the series orders (the accent first, then a grey, then hues that stay apart). A bad value is left out and reported; the rest apply. `THEME_REQUEST_FIELDS` lists them.
- **New: `--sf-font-display`, `--sf-font-weight-display`, `--sf-letter-spacing-display`, `--sf-font-size-page-title` and `--sf-font-size-figure`.** With no typeface or scale set, a page looks as it did, apart from its first title being a little larger.
- **New: font files load at run time**, not from the package: the Latin subset of the families a theme names, from jsDelivr at exact versions, once per page, readable in a matched fallback stack until they arrive or where they cannot. `ThemeProvider` takes `fonts` (`"cdn"`, `{ base }` or `false`; off by default, and a scope takes its host's); `mountPage` and `mountApp` take `fonts` and default to `"cdn"`.
- **Changed: a theme problem is no longer shown to a reader.** `SurfaceTheme` draws what it can and gives the agent a note of kind `advice.theme` (`ThemeScopeProps.onNote`); a `createSurface` with a wrong theme value is drawn with the rest, and the agent is told what was left out. A page's `theme` edit applies its good fields and lists the rest in `leftOut`, instead of rejecting the whole edit.
- **New: `checkThemeRequest`** splits a request into what can be applied and the problems with the rest.
