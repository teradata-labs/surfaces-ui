---
"@surfaces-ui/spec": patch
"@surfaces-ui/components": patch
"@surfaces-ui/next": patch
---

A `Table` with more than three columns no longer cuts its last columns off in a narrow container: each row is drawn as a block of its own, every value beside its column's heading. A table of three columns or fewer, and any table with room, is drawn as before.

In a Next.js app, a page whose files import `SitePage`, `SurfaceSection` or `SiteSurface` and draw nothing with them no longer loads the script that draws the components (about 3 MB before compression). The script is fetched where a page or a section is drawn; that page is still written to HTML whole on the server. `SiteSurface` from `@surfaces-ui/next` is now the one that loads on demand, and `@surfaces-ui/next/client` is the component itself.
