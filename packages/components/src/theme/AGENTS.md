# `packages/components/src/theme`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../../../AGENTS.md), and the rules every component follows are in [packages/components/AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

The theme's rules are in [packages/tokens/AGENTS.md](../../../tokens/AGENTS.md).

| Component | Use it for | Key props |
|---|---|---|
| `ThemeProvider` / `ThemePicker` | Theming | see "Using the theme" |

- `ThemePicker`'s `exports` (`"json"`, `"css"`, `"tokens"`, off unless named) shows the theme as text from `themeExportText`, copied through `CodeBlock` and downloaded as a `data:` link named from `themeFileName` (no object URLs to revoke), with `checkTheme`'s issues under it; chart issues appear there only when the chart section is hidden. Its "Your own font" box sets `typeface.body` through `parseFontFamily` on each keystroke and shows the error instead of applying what it refuses; hiding `font` hides it too, `typeface` hides it alone.
- `ThemeProvider`'s `fontOrigins` (inherited like `themes`) is the only way a theme's font files load from another site. Keep it that way: a theme can arrive from storage or a document.
