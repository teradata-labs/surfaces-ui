// What the package exports is chosen here by name. The engine is in `engine.ts`, whose other export (`secretSql`)
// is for this package's own tests.
export {
  type DuckDbCatalog,
  type DuckDbConnection,
  type DuckDbEngineOptions,
  type DuckDbSecretValues,
  type DuckDbTable,
  type DuckDbTableFormat,
  createDuckDbEngine,
  duckDbLibraryPath,
  isRemotePath,
} from "./engine.js";
