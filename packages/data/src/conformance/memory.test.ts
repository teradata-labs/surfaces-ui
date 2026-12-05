// @vitest-environment jsdom
// The suite run against every in-memory implementation this package ships.
import fs from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { formDefinitions, memoryForms } from "../forms.js";
import { memorySurfaceLibrary } from "../library.js";
import { memoryDataSource } from "../memory.js";
import { memoryOperations } from "../operations-handler.js";
import { browserStorage, memoryStorage } from "../storage.js";
import {
  type ConformanceReport,
  checkDataSource,
  checkForms,
  checkOperations,
  checkStateStorage,
  checkSurfaceLibrary,
  conformanceForm,
  conformanceOperations,
  conformanceRows,
  dataSourceChecks,
  formsChecks,
  operationsChecks,
  stateStorageChecks,
  surfaceLibraryChecks,
  vitestConformance,
} from "./index.js";

const vitest = { beforeAll, describe, it };
const said: ConformanceReport[] = [];
const keep = async (report: Promise<ConformanceReport>) => {
  const done = await report;
  said.push(done);
  // For the table of results in the docs: one line of JSON per report.
  if (process.env.SURFACES_CONFORMANCE_OUT) fs.appendFileSync(process.env.SURFACES_CONFORMANCE_OUT, `${JSON.stringify(done)}\n`);
  return done;
};

vitestConformance(vitest, "memoryDataSource", dataSourceChecks, () =>
  keep(checkDataSource(memoryDataSource({ sourceId: "memory", tables: { conformance_items: conformanceRows.map((r) => ({ ...r, added: new Date(`${r.added}T00:00:00Z`) })) } }), { sourceId: "memory", subject: "memoryDataSource", dialect: "memory" })),
);

vitestConformance(vitest, "memoryOperations", operationsChecks, () => {
  const specs = conformanceOperations();
  // One handler, so one store: the three clients differ only in who is signed in.
  const handler = memoryOperations({ operations: specs });
  const client = (actor?: { id: string; name: string }) => ({ ...handler, run: (request: Parameters<typeof handler.run>[0]) => handler.runAs(actor, request) });
  return keep(checkOperations(client({ id: "u-ana", name: "Ana" }), { subject: "memoryOperations", anonymous: client(), other: client({ id: "u-ben", name: "Ben" }) }));
});

vitestConformance(vitest, "memoryForms", formsChecks, () => keep(checkForms(memoryForms({ forms: formDefinitions([conformanceForm]) }), { subject: "memoryForms" })));
vitestConformance(vitest, "memoryStorage", stateStorageChecks, () => keep(checkStateStorage(memoryStorage(), { subject: "memoryStorage" })));
vitestConformance(vitest, "browserStorage (jsdom)", stateStorageChecks, () => keep(checkStateStorage(browserStorage(), { subject: "browserStorage (jsdom)" })));
vitestConformance(vitest, "memorySurfaceLibrary", surfaceLibraryChecks, () => keep(checkSurfaceLibrary(memorySurfaceLibrary(), { subject: "memorySurfaceLibrary" })));
vitestConformance(vitest, "memorySurfaceLibrary over storage", surfaceLibraryChecks, () => keep(checkSurfaceLibrary(memorySurfaceLibrary({ storage: memoryStorage() }), { subject: "memorySurfaceLibrary over memoryStorage" })));

describe("the in-memory implementations", () => {
  it("skip nothing they should run", () => {
    expect(said.map((r) => [r.subject, r.failed])).toEqual(said.map((r) => [r.subject, 0]));
  });
});
