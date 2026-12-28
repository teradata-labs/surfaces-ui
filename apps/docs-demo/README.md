# Documents demo

Try Surfaces UI's document editors in a browser: a deck, a long-form report and a mock-up board, with the rows they
read. Nothing here is published; it is a place to press the buttons.

    pnpm exec turbo run build --filter=@surfaces-ui/spec...   # the library, from the repository root
    pnpm --filter @surfaces-ui/docs-demo start                # build the demo and serve it on http://localhost:5392/

| Address | What it shows |
| --- | --- |
| `/` | The deck, presented |
| `/?edit` | The deck editor |
| `/?report` | The report editor; `/?report&read` is the page as read and printed |
| `/?mock` | The mock-up board |
| `/?canvas` | A page turned into a canvas and back |

What you make is kept in the browser. The "source" in the Data panel is a stand-in: sample rows held in the page,
answering only `SELECT * FROM <table>`.

## A deck of your own

`public/deck.json` is the sample. A `local/` folder is served in front of it and is not committed: put a
`local/deck.json` there, with its pictures beside it (`local/shots/...`, named by address in the deck file's `images`),
and the demo opens that instead.

## Chat

`serve.mjs` answers the editors' chat by running the `claude` command on this computer, signed in as whoever runs the
server. No key is read or kept. Without `claude` the editors still work; chat says why it cannot answer.
