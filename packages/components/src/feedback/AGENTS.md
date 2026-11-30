# `packages/components/src/feedback`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../../../AGENTS.md), and the rules every component follows are in [packages/components/AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Component | Use it for | Key props |
|---|---|---|
| `ErrorPage` | In place of a page that could not be shown: what happened and the way on | `title`, `message`, `code`, `actions` (`id`, `label`), `onAction`, `picture`, `level` |

## Rules

- **It never shows an engine's or a server's own text**, and for not found the host says the same whether or not the thing exists for someone else.
