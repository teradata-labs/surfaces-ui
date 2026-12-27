import { DataSourceProvider, ThemeProvider } from "@surfaces-ui/components";
import "@surfaces-ui/components/styles.css";
import type { DataSource, Operations } from "@surfaces-ui/data";
import { validateApp } from "@surfaces-ui/document";
import type { OperationDefinition } from "@surfaces-ui/proto";
import { analyticsCatalog, appOperationChecks } from "@surfaces-ui/spec";
import { AppView, analyticsRenderers, useHashLocation } from "@surfaces-ui/spec/react";
import { computeApp } from "./computeApp.js";

export interface ComputeProps {
  dataSource: DataSource;
  operations: Operations;
  operationDefinitions: readonly OperationDefinition[];
  mode?: "light" | "dark";
}

/** The compute console: one document, this library's components, and the address kept in the hash. */
export function ComputeConsole({ dataSource, operations, operationDefinitions, mode = "light" }: ComputeProps) {
  const location = useHashLocation();
  const problems = validateApp(computeApp, analyticsCatalog, appOperationChecks(operationDefinitions));
  if (problems.length > 0) return <pre role="alert">{problems.map((p) => `${p.path}: ${p.message}`).join("\n")}</pre>;
  return (
    <ThemeProvider initialMode={mode} storage={null} scope="scoped">
      <DataSourceProvider dataSource={dataSource}>
        <AppView app={computeApp} catalog={analyticsCatalog} renderers={analyticsRenderers} operations={operations} operationDefinitions={operationDefinitions} storage={null} {...location} />
      </DataSourceProvider>
    </ThemeProvider>
  );
}
