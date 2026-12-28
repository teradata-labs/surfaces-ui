// `@surfaces-ui/data/conformance`: one call per interface that runs the library's expectations against any
// adapter and names what is wrong. It imports no test runner, engine or server, and UI packages never import it
// (`pnpm check:boundaries`): it is for a team's own tests and scripts.
// Named one by one. What a check is written with (`fail`, `skip`, `calling`, `refused`, `show`, `runChecks`, `Check`
// and the three errors they throw) and the ids of the fixtures (`CONFORMANCE_OPERATIONS`, `CONFORMANCE_FORM_ID`) are
// the suite's own. So is `messageOf` of `report.ts`: `@surfaces-ui/components` has a `messageOf` that reads an error
// differently, and one name means one thing across the stable packages.
export {
  type CheckInfo,
  type CheckResult,
  type CheckStatus,
  type ConformanceReport,
  type ConformanceTestsOptions,
  type NodeTestLike,
  type RunOptions,
  type TestBodyLike,
  type TestContextLike,
  type VitestLike,
  assertConformance,
  formatReport,
  nodeTestConformance,
  vitestConformance,
} from "./report.js";
export {
  type ConformanceFixture,
  type FixtureColumns,
  type FixtureDialect,
  type FixtureRow,
  type FixtureValue,
  CONFORMANCE_TABLE,
  conformanceFixture,
  conformanceFixtureCsv,
  conformanceFixtureSql,
  conformanceRows,
} from "./fixture.js";
export { type DataSourceConformanceOptions, checkDataSource, dataSourceChecks } from "./datasource.js";
export { type OperationsConformanceOptions, checkOperations, conformanceOperations, operationsChecks } from "./operations.js";
export { checkForms, conformanceForm, formsChecks } from "./forms.js";
export { type StateStorageConformanceOptions, checkStateStorage, stateStorageChecks } from "./storage.js";
export { checkSurfaceLibrary, surfaceLibraryChecks } from "./library.js";
export { type AgentBackendConformanceOptions, type AgentBackendLike, agentBackendChecks, checkAgentBackend } from "./agent.js";
