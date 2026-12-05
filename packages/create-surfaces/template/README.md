# __TITLE__

A Surfaces UI app over sample retail data: a dashboard, a list of orders that opens each order, and a chat whose agent draws live charts and tables. Every screen is in one document, `src/app.json`.

```bash
npm install
npm run serve     # data server on http://localhost:5220, with six sample datasets
npm run dev       # the app on http://localhost:5173
```

For the chat, set `ANTHROPIC_API_KEY` in the server's environment before `npm run serve`. The agent runs on the server; the key never reaches the browser. Without it, the chat says no agent is set up.

- `src/app.json`: the whole app as a document: its pages on routes (`/orders/[id]` takes the order from the address), its navigation, and the values its pages share (`/app/filters`, the dashboard's filters, which the orders page uses too). Change it, or let an agent write it; it is checked when the app starts, so a broken link or binding is named, not found by clicking.
- `src/main.tsx`: the shell. It connects the document to the data server and draws the chat, the one part a document cannot hold, in the app's `chat` slot. You should not need a `.tsx` file per screen.
- `surfaces.config.ts`: data sources and the agent. Add your own sources here (see the Surfaces UI getting-started guide).
- The chat is kept in this browser across reloads, including approvals still waiting.
- Dev tools: the button at the corner of the page, or Ctrl+Shift+D, shows what the agent sent and what the page did with it, with time travel. They are on while developing and absent from a production build (`src/main.tsx`).
