---
"@surfaces-ui/chat": minor
"@surfaces-ui/components": minor
---

What a conversation made, where its data belongs, and a bar along its top:

- **Artifacts.** `threadArtifacts(thread)` lists what a conversation has made, each a pointer into the thread: every component an agent drew and every query a step ran, with the question that led to it and who answered. `ArtifactList` shows them newest first, filtered by kind and searched; a row opens in place on the component itself (drawn from the thread's own surface) or the SQL, and "Show in conversation" brings its reply into view. `AnalyticsChat` takes `artifacts` (true, or `{ actions }` for what the host offers for one, such as saving it) and puts an Artifacts panel on the rail. An action may answer with what it did (words, or a link), said under the row; one that throws shows its message as a problem. `artifactPage(artifact, surface)` turns a drawn component into a page a library can keep.
- **A header.** `ChatHeader` is a bar along the top of a conversation: its name (and Rename, once it is saved), how many artifacts it has, a History menu of the recent few ending in "View all…", and New. `AnalyticsChat` shows it when there are `sessions` or `artifacts`; `header={false}` leaves it out.
- **Domains in Data.** `DataPanel` (and `AnalyticsChat`'s `browse`) takes `domains` (`DataDomain`: a named subject area over tables, with a sentence about it) and shows a Domains tab first: attach a whole domain, or open it and attach one table. `domainsFromKeys(sourceId, tables)` reads domains from a schema's foreign keys for a source nobody has described yet; `domainRefs` turns one into the references a message carries.

Each message in a `MessageList` now carries `data-message-id`, and a reply can take focus, so a host can bring one into view.
