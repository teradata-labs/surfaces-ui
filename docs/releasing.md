# Releasing

Every `@surfaces-ui/*` package and `create-surfaces` is published together at one version (the `fixed` group in `.changeset/config.json`). The apps (`apps/playground`, `apps/e2e`, `apps/recipes`, `apps/docs-demo`) are private and never published.

## Each change

A change a consumer would notice gets a changeset in its pull request:

```bash
pnpm changeset
```

CI runs `pnpm check:release` on every pull request, before and after a trial `changeset version`, so anything that would stop a publish (a missing license, description, `files`, `repository` or public access, or a package outside the shared version) fails there and not on release day.

## What a merge to `main` needs

A ruleset on `main` refuses a merge until four checks pass, with no bypass for anyone: `check`, `browser`, `nextjs` and `CodeQL`. It also requires signed commits and refuses a force push or deleting the branch.

| Check | What it runs |
|---|---|
| `check` (`.github/workflows/ci.yml`) | Lint (`pnpm lint`), the token rule for component CSS (`pnpm check:tokens`), the protos and their generated code, the boundary between the UI and data layers, the agent notes, the plugins, the build, the generated docs (`docs/catalog`, `docs/recipes` and `docs/components`), types, the shape of each package as published (`pnpm check:packages`), the MCP server installed from its packed file, every unit test, and `pnpm check:release` (which first runs the tests of the release notes script) |
| `browser` | The browser tests (`pnpm e2e`) in Chromium, with two layout tests in WebKit |
| `nextjs` | A real `next build` of the nextjs-site recipe |
| `CodeQL` | GitHub's code scanning, set up in the repository's settings and not in a workflow file |

A fifth job, `mac`, runs the unit tests on a Mac. It is not required yet: it is being watched for a week before it is made one.

## Cutting a release

1. On GitHub, open Actions, choose **Release** and run it on `main`. With changesets pending it opens a "Version packages" pull request: versions, changelogs, the lockfile and one page of release notes, `docs/releases/<version>.md`.
2. Review and merge that pull request.
3. Run **Release** on `main` again. It builds, tests, runs `scripts/check-release.mjs` and publishes every package whose version is not on npm yet, with provenance. Once they are published it posts the page of release notes as the GitHub release `v<version>`, which also creates the tag `v<version>` on the commit it ran from.

   The run decides that it published by asking npm, not by reading what changesets prints: before publishing, `scripts/npm-unpublished.mjs` lists each package whose version npm does not have yet, and afterwards it asks again (for up to a minute, since npm can be slow to show a new version). If any package on that list has arrived, the release is posted; a package still missing gets a warning. `changesets/action@v1` has a `published` output of its own, but it is set by finding `New tag:` in the publish output, which changesets 3 no longer prints, so it stays false and is not used. The per-package tags changesets makes on the runner (`@surfaces-ui/components@<version>` and the rest) are not pushed; `v<version>` is the one tag for a release.

   If a run publishes but the GitHub release is not posted (0.11.0 was, before this check existed), post it by hand from the same page, tagging the commit that set the version:

   ```bash
   tail -n +3 docs/releases/<version>.md > /tmp/notes.md
   gh release create v<version> --target <commit> --title "Surfaces UI <version>" --notes-file /tmp/notes.md
   ```

4. Run **Desktop bundle** on `main`. It packs `surfaces.mcpb`, the one-file install for the Claude desktop app (`packages/mcp/desktop`), and attaches it to a GitHub release named `desktop-v<version>`. It refuses to run until that version of `@surfaces-ui/mcp` is on npm, because the bundle starts it from there. It has run for 0.6.0, 0.7.0, 0.11.0, 0.11.1, 0.11.2 and 0.13.0; the bundle it attached for 0.13.0 has not been installed in the desktop app yet.

`pnpm version-packages` also sets the version of `@surfaces-ui/mcp` the `surfaces-analytics` plugin starts and raises the plugin's own version, and, after building `@surfaces-ui/page`, sets the version of the page script the plugins' files load and rewrites the stylesheet parts they carry (`scripts/check-plugins.mjs --write`), so the plugins follow the release; Claude's directory picks the new commit up from `main`, and until the packages are published that pinned version is not on npm yet, so publish straight after merging.

## Release notes

`scripts/release-notes.mjs` writes one page for each release from the changesets waiting in `.changeset`: every change once, however many packages it names, new things first and fixes after, with the packages each touches under it. `changeset version` deletes the changesets and splits their words over every package's `CHANGELOG.md`, so `pnpm version-packages` runs the script before it, and again after it with `--confirm`, which fails if the version the packages now have has no page. [docs/releases](releases/README.md) lists the pages, newest first.

A page is written in the Version Packages pull request, before anything is published, so the line under its title says only what is true then: "Version <version>, written <date>. Every `@surfaces-ui/*` package and `create-surfaces` is released together at this version." Pages up to 0.13.0 open with "Released <date>" and say the packages are published, which was written before the publish too; they are left as they are, and the script reads the date from either form.

Whether a version reached npm is npm's to say. The Release workflow asks it before and after publishing (step 3 above); by hand, `node scripts/npm-unpublished.mjs --check` lists each package whose version in the checkout is not on npm and fails if there is one. When a version is cut and never reaches npm (0.1.0, 0.10.0 and 0.12.0 were), change the rest of that line by hand, keeping its start and date, to say "No package was published to npm at <version>; what is described here first reached npm in <next version>" and run `node scripts/release-notes.mjs --index`: the index and `CHANGELOG.md` then mark that release as not published. GitHub releases `v<version>` exist from 0.11.0 on; earlier versions have a page and no GitHub release.

A changeset's words are published as written, so write each one for a person deciding whether to upgrade: what changed and for whom, in the first sentence. `node scripts/release-notes.mjs --preview` prints the page the next release would get and writes nothing. To correct the notes of a release being cut, edit its page in the Version Packages pull request and run `node scripts/release-notes.mjs --index` so `CHANGELOG.md` follows; after merging, the page and the GitHub release are separate copies.

`CHANGELOG.md` at the root of the repository is every page in one file, newest first, written by the same script each time a page is; change a page, never that file. The pages for 0.1.0 to 0.9.0 were written afterwards from the packages' own changelogs (`node scripts/release-notes.mjs --backfill`, which writes a page only for a release that has none); each carries the day its versions were written into the repository.

By hand, the same is `pnpm version-packages`, then `pnpm release` (provenance needs CI, so publish from the workflow). `pnpm release` runs the unit tests with the 30 second limit CI's `check` job gives them, so a test that passes there does not time out on release day.

## How the workflow reaches npm

- **First release: a token.** Make a granular access token on npmjs.com with read and write access to the `@surfaces-ui` scope and to `create-surfaces` (it is a new package, so give it "all packages" for the first run), allowed to publish without a one-time code, with a short expiry. Save it as the repository secret `NPM_TOKEN`. Delete the secret and the token once the release is out.
- **Every release after: trusted publishing.** On npmjs.com, in each package's settings, add a trusted publisher: GitHub Actions, organisation `teradata-labs`, repository `surfaces-ui`, workflow `release.yml`. The workflow then signs in with its own short-lived identity and keeps no secret. A package added later must be published once with a token before it can trust the workflow.

For the run to open the pull request in step 1 itself, the repository setting "Allow GitHub Actions to create and approve pull requests" (Settings, Actions, General) must be on. Where it is off (an organisation can lock it off), the run still pushes the branch `changeset-release/main`, ends green, and its summary has a link that opens the pull request for you: one click, then carry on from step 2. A pull request opened this way by a person also runs CI, which one opened by the workflow's own token would not.

## The website

The playground and docs site is published by `.github/workflows/pages.yml` on every push to main. Its address is `url` in `site.json`, https://surfaces-ui.com/: every published link (READMEs, package `homepage` fields, the plugin, the MCP desktop manifest, the docs), canonical address, link preview and the sitemap names it, and `pnpm check:release` fails while one names anything else (`node scripts/site-url.mjs` fixes them, then `node scripts/package-readmes.mjs`).

With surfaces-ui.com as the custom domain in Settings → Pages, the GitHub Pages deploy is built for `/` and teradata-labs.github.io/surfaces-ui redirects there. surfaces-ui.com is blocked on Teradata's network, so an internal copy can be had by removing the custom domain (it is removed now, see the cut-over below): the next deploy is then built for `/surfaces-ui/` at the github.io address, and since that is not `url`, every page asks not to be indexed, keeping the copy out of search. Setting the domain again builds for `/` and drops the noindex by itself; leave `url` as it is either way.

surfaces-ui.com is moving to Cloudflare Pages: project `surfaces-ui`, deployed by `.github/workflows/cloudflare-pages.yml` with a direct upload (wrangler) from main only, with the repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. It is built for `/` and for `url`, so it is indexed. Cloudflare Pages refuses files over 25 MiB and three of the playground's WebAssembly files are over it (DuckDB's `duckdb-mvp.wasm` and `duckdb-eh.wasm`, and the SQL parser's `polyglot_sql.wasm`), so that build sets `SURFACES_WASM_CDN=1`: they are left out of the site and loaded from jsDelivr (`cdn.jsdelivr.net`) at the exact versions in the lockfile, read from the installed packages. The workflow fails if any file in `site/` is over 25 MiB, and `node scripts/wasm-cdn.mjs --check` fails unless each file jsDelivr serves has the same sha256 as the installed one (the libraries fetch the files themselves, so subresource integrity is not possible). The published site's wording says so: no query or data is sent to jsDelivr. The GitHub Pages build (`pages.yml`) is unchanged and keeps its own copies.

**Cut-over.** Read from the repository's settings on 27 December 2026: GitHub Pages has no custom domain and serves teradata-labs.github.io/surfaces-ui, so step 2 below is done. Whether surfaces-ui.com is now served by Cloudflare is not verified.

1. In Cloudflare, add surfaces-ui.com as the custom domain of the Pages project `surfaces-ui`, and wait for it to serve.
2. Once it serves from Cloudflare, remove the custom domain from Settings → Pages in GitHub.
3. Rerun the Pages deploy (`pages.yml`): with no custom domain it builds for `/surfaces-ui/` at teradata-labs.github.io/surfaces-ui, and every page there asks not to be indexed. That is the copy for people inside Teradata, where surfaces-ui.com is blocked.
