# Set up and configure a database's compute

A console for a database platform's compute, as one app document with no code of its own: every compute with what it may cost, a page that sets one up, and a page per compute that changes its settings, suspends, resumes and deletes it. It is drawn with this library's components. Every change is one of the platform's operations, and the platform's rules stay on its side: names are unique, the account has a credit limit, a new compute is approved before it starts (it costs money from then on), a save made over someone else's change is refused, and a running compute is suspended before it is deleted, which cannot be undone. The computes, sizes and credits are made up.

The backend. The pages read two tables (`computes` and `sizes`) and change them through five operations: `create-compute`, `update-compute`, `suspend-compute`, `resume-compute` and `delete-compute`. Each operation's arguments say what a form asks for: their labels, help, choices, limits and patterns. It is in memory here; on your own platform the tables are your API's reads and each operation is your handler, reached over HTTP as in [own-operations](own-operations.md):

{{file: compute.ts}}

The app. The list is a `DataGrid` whose rows open `/compute/[name]`, with two `Metric`s over the running computes. Setting one up is a `RecordForm` with no record: a form for a new one, whose fields are `create-compute`'s own arguments. The page's `data` fills it in first (`/draft/setup`), and `then` opens the compute the operation made (`/@run/setup/result/name`). A compute's page reads it once (`record`), shows Suspend or Resume by its status (`visibleWhen`), and changes its settings with a `RecordForm` for that record, whose `version` makes a save over someone else's change come back stale rather than overwrite it:

{{file: computeApp.ts}}

The shell checks the document against the catalog and the platform's operations before anything is drawn:

{{file: App.tsx}}

The test checks the document against the catalog, the operations and the data; holds the platform to its rules (approval first, a name in use, a name in the wrong form refused at its field, fewest clusters over most, the credit limit worked out by hand, a stale save, deleting a running compute); and in the page sets one up from the form, through the approval dialog, to the compute's own page:

{{file: compute-setup.test.tsx}}

## In a browser

See it with `pnpm --filter @surfaces-ui/recipes exec vite src/compute-setup` (`?mode=dark` for dark). `apps/e2e/tests/compute-setup.spec.ts` walks it in Chromium on every change, at desktop width in light and dark and at phone width: a name in the wrong form refused before anyone is asked, the approval, a compute over the credit limit refused with what is typed kept, one within it created and opened, another's settings changed, and a running compute's delete refused, then suspended and deleted. Axe's WCAG 2.2 AA checks pass and there are no console errors at each step. The pictures are taken by that test.

Every compute, and what the running ones may use:

![The compute list: running count, credits an hour at most, the account limit, and a grid of three computes](screenshots/list-desktop-light.png)

![The same list in dark mode](screenshots/list-desktop-dark.png)

Setting one up: the platform's fields, and the approval before it starts:

![The setup form behind a dialog: Create compute?, high risk, it uses credits from the moment it starts, and every value it will be created with](screenshots/approve-desktop-light.png)

Over the account's limit: refused by the platform, with what was typed kept:

![The setup form with the platform's refusal: that needs up to 32 credits an hour of the account's 48](screenshots/over-limit-desktop-light.png)

A compute's page, its settings saved, at desktop and phone width:

![The reporting compute: what it is, Suspend and Delete, and its settings form saved](screenshots/configured-desktop-light.png)

![The same page at phone width](screenshots/configured-phone-light.png)
