import type { JsonObject } from "@bufbuild/protobuf";
import { type SavedSurface, SurfaceKind } from "@surfaces-ui/proto";
import type { SurfaceLibrary } from "../library.js";
import { type Check, type CheckInfo, type ConformanceReport, type RunOptions, calling, fail, messageOf, refused, runChecks, show } from "./report.js";

interface Context {
  library: SurfaceLibrary;
  tag: string;
  /** Ids the checks made, removed at the end. */
  made: string[];
  /** The surface the first check saved, which the later ones build on. */
  saved?: SavedSurface;
}

const document = (note: string): JsonObject => ({ version: "1.0", title: "Conformance", note, nested: { list: [1, "two", null, { deep: true }], text: "it's \"quoted\" 日本語" } });

async function save(ctx: Context, surface: Parameters<SurfaceLibrary["saveSurface"]>[0]["surface"], expectedVersion = 0, note = ""): Promise<SavedSurface> {
  const reply = await calling("saveSurface", () => ctx.library.saveSurface({ surface, expectedVersion, note }));
  if (!reply.surface) return fail("saveSurface answered with no surface. It answers with the surface as saved: its id, version and time.");
  if (!ctx.made.includes(reply.surface.id)) ctx.made.push(reply.surface.id);
  return reply.surface;
}

function first(ctx: Context): SavedSurface {
  if (!ctx.saved) return fail("Not run: the first save did not work (see save.new).");
  return ctx.saved;
}

function stale(error: unknown, sent: string): string {
  const e = error as { name?: unknown; latest?: unknown };
  if (!(error instanceof Error) || e.name !== "StaleSurfaceError") return fail(`${sent}. It was refused, but with ${show(e.name ?? typeof error)} ("${messageOf(error)}"), not a StaleSurfaceError. The editor catches StaleSurfaceError to offer a reload: throw new StaleSurfaceError(id, latestVersion) from @surfaces-ui/data, and over a wire turn your conflict reply back into one.`);
  if (typeof e.latest !== "number") fail(`${sent}. The StaleSurfaceError has no latest version number.`);
  return `StaleSurfaceError, latest ${String(e.latest)}.`;
}

const checks: Check<Context>[] = [
  {
    id: "save.new",
    title: "Saving with no id makes a surface at version 1, and it reads back whole",
    async run(ctx) {
      const saved = await save(ctx, { title: `Conformance ${ctx.tag}`, description: "Made by the conformance checks.", kind: SurfaceKind.DASHBOARD, tags: [ctx.tag, "conformance"], document: document("one"), generatedBy: "conformance" });
      if (!saved.id || saved.version !== 1 || Number.isNaN(Date.parse(saved.updatedAt))) fail(`Saved a new surface. Expected an id, version 1 and an updatedAt time; got ${show({ id: saved.id, version: saved.version, updatedAt: saved.updatedAt })}.`);
      ctx.saved = saved;
      const { surface } = await calling("getSurface", () => ctx.library.getSurface({ id: saved.id }));
      if (show(surface?.document) !== show(document("one"))) fail(`Read the surface back. Its document is not the one saved: expected ${show(document("one"))}; got ${show(surface?.document)}. A document is JSON and comes back as it went in.`);
      if (surface?.kind !== SurfaceKind.DASHBOARD || surface.title !== `Conformance ${ctx.tag}` || [...surface.tags].sort().join() !== [ctx.tag, "conformance"].sort().join()) fail(`Read the surface back. Expected kind DASHBOARD, its title and both tags; got ${show({ kind: surface?.kind, title: surface?.title, tags: surface?.tags })}.`);
      return `Saved as "${saved.id}", version 1.`;
    },
  },
  {
    id: "save.next",
    title: "Saving again with the version it was read at makes the next version; the old one can still be read",
    async run(ctx) {
      const one = first(ctx);
      const two = await save(ctx, { id: one.id, title: one.title, kind: one.kind, tags: [...one.tags], document: document("two") }, 1, "Second save");
      if (two.id !== one.id || two.version !== 2) fail(`Saved "${one.id}" again with expectedVersion 1. Expected the same id at version 2; got ${show({ id: two.id, version: two.version })}.`);
      const latest = await calling("getSurface", () => ctx.library.getSurface({ id: one.id }));
      if ((latest.surface?.document as JsonObject | undefined)?.note !== "two") fail(`getSurface with no version should give the latest (version 2); it gave version ${show(latest.surface?.version)}.`);
      const old = await calling("getSurface", () => ctx.library.getSurface({ id: one.id, version: 1 }));
      if (old.surface?.version !== 1 || (old.surface.document as JsonObject).note !== "one") fail(`getSurface with version 1 gave version ${show(old.surface?.version)} with the document ${show(old.surface?.document)}. A kept version is read back as it was saved.`);
      return "Version 2, and version 1 still reads.";
    },
  },
  {
    id: "save.stale",
    title: "A save from an old version fails with StaleSurfaceError and changes nothing",
    async run(ctx) {
      const one = first(ctx);
      const error = await refused(
        () => ctx.library.saveSurface({ surface: { id: one.id, title: "Late", document: document("late") }, expectedVersion: 1 }),
        (reply) => `Saved "${one.id}" with expectedVersion 1 when it is at version 2. Expected StaleSurfaceError; it was saved as version ${show(reply.surface?.version)}. Someone else's newer save must never be overwritten.`,
      );
      const seen = stale(error, `Saved "${one.id}" with expectedVersion 1 when it is at version 2`);
      const latest = await calling("getSurface", () => ctx.library.getSurface({ id: one.id }));
      if (latest.surface?.version !== 2 || (latest.surface.document as JsonObject).note !== "two") fail("The refused save changed the surface.");
      return seen;
    },
  },
  {
    id: "save.stale-new",
    title: "A save that expects a version of a surface that is not there fails with StaleSurfaceError",
    async run(ctx) {
      const id = `conformance-gone-${ctx.tag}`;
      const error = await refused(
        () => ctx.library.saveSurface({ surface: { id, title: "Gone", document: document("gone") }, expectedVersion: 3 }),
        (reply) => {
          if (reply.surface) ctx.made.push(reply.surface.id);
          return `Saved "${id}", which does not exist, with expectedVersion 3. Expected StaleSurfaceError (it was deleted since it was read); it was saved.`;
        },
      );
      return stale(error, `Saved "${id}", which does not exist, with expectedVersion 3`);
    },
  },
  {
    id: "list.filters",
    title: "listSurfaces gives the latest version of each, by kind and by tags",
    async run(ctx) {
      const one = first(ctx);
      const other = await save(ctx, { title: `Conformance chart ${ctx.tag}`, kind: SurfaceKind.CHART, tags: [ctx.tag], document: document("chart") });
      const tagged = await calling("listSurfaces", () => ctx.library.listSurfaces({ tags: [ctx.tag] }));
      const ids = tagged.surfaces.map((s) => s.id).sort().join(", ");
      if (ids !== [one.id, other.id].sort().join(", ")) fail(`Listed by the tag "${ctx.tag}", which two surfaces carry. Expected [${[one.id, other.id].sort().join(", ")}]; got [${ids}]. Every tag asked for must be on the surface.`);
      const mine = tagged.surfaces.find((s) => s.id === one.id)!;
      if (mine.version !== 2) fail(`The summary of "${one.id}" says version ${mine.version}; its latest is 2.`);
      const charts = await calling("listSurfaces", () => ctx.library.listSurfaces({ kind: SurfaceKind.CHART, tags: [ctx.tag] }));
      if (charts.surfaces.map((s) => s.id).join() !== other.id) fail(`Listed by kind CHART and the tag. Expected only "${other.id}"; got [${charts.surfaces.map((s) => s.id).join(", ")}].`);
      const both = await calling("listSurfaces", () => ctx.library.listSurfaces({ tags: [ctx.tag, "conformance"] }));
      if (both.surfaces.map((s) => s.id).join() !== one.id) fail(`Listed by two tags, which only "${one.id}" carries. Got [${both.surfaces.map((s) => s.id).join(", ")}].`);
      return "By tag, by kind and by both.";
    },
  },
  {
    id: "versions.list",
    title: "listSurfaceVersions is newest first, with each save's note",
    async run(ctx) {
      const one = first(ctx);
      const reply = await calling("listSurfaceVersions", () => ctx.library.listSurfaceVersions({ id: one.id }));
      const got = reply.versions.map((v) => `${v.version}:${v.note}`).join(", ");
      if (got !== "2:Second save, 1:") fail(`Expected the versions [2:Second save, 1:] (version and note, newest first); got [${got}].`);
      return "2, then 1.";
    },
  },
  {
    id: "get.missing",
    title: "getSurface and listSurfaceVersions of a surface that is not there are refused",
    async run(ctx) {
      await refused(
        () => ctx.library.getSurface({ id: `conformance-none-${ctx.tag}` }),
        (reply) => `getSurface of an id nobody saved answered ${show(reply.surface?.id ?? null)}. Expected it to reject.`,
      );
      await refused(
        () => ctx.library.listSurfaceVersions({ id: `conformance-none-${ctx.tag}` }),
        (reply) => `listSurfaceVersions of an id nobody saved answered ${reply.versions.length} versions. Expected it to reject.`,
      );
      return "Both rejected.";
    },
  },
  {
    id: "delete.removes",
    title: "deleteSurface removes every version",
    async run(ctx) {
      const ids = [...ctx.made];
      for (const id of ids) await calling("deleteSurface", () => ctx.library.deleteSurface({ id }));
      ctx.made.length = 0;
      for (const id of ids) {
        await refused(
          () => ctx.library.getSurface({ id }),
          () => `Deleted "${id}", then read it. Expected getSurface to reject; it still answers.`,
        );
      }
      const left = await calling("listSurfaces", () => ctx.library.listSurfaces({ tags: [ctx.tag] }));
      if (left.surfaces.length > 0) fail(`Deleted the surfaces the checks made; listSurfaces still lists [${left.surfaces.map((s) => s.id).join(", ")}].`);
      return `${ids.length} surfaces removed.`;
    },
  },
];

/** Every check `checkSurfaceLibrary` runs, in order. */
export const surfaceLibraryChecks: readonly CheckInfo[] = checks.map(({ id, title }) => ({ id, title }));

/** Checks a `SurfaceLibrary`. It saves two surfaces tagged for this run and deletes them at the end. */
export async function checkSurfaceLibrary(library: SurfaceLibrary, options: RunOptions = {}): Promise<ConformanceReport> {
  const context: Context = { library, tag: `conformance-${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`, made: [] };
  try {
    return await runChecks("SurfaceLibrary", checks, context, options);
  } finally {
    for (const id of context.made) await Promise.resolve(library.deleteSurface({ id })).catch(() => undefined);
  }
}
