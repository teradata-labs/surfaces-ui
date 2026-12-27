import { DataSourceProvider, ThemeProvider } from "@surfaces-ui/components";
import "@surfaces-ui/components/styles.css";
import type { DataSource, Operations } from "@surfaces-ui/data";
import { validateApp } from "@surfaces-ui/document";
import type { OperationDefinition } from "@surfaces-ui/proto";
import { appOperationChecks } from "@surfaces-ui/spec";
import { AppView, useHashLocation } from "@surfaces-ui/spec/react";
import { shopApp } from "./shopApp.js";
import { shopCatalog } from "./catalog.js";
import { shopRenderers } from "./renderers.js";

export interface ShopProps {
  /** Where the pages read: the shop's products, cart and orders. */
  dataSource: DataSource;
  /** Where the cart changes and an order is placed, and the operations as the backend lists them. */
  operations: Operations;
  operationDefinitions: readonly OperationDefinition[];
  /** Turns a picture's name (`product-103`) into an address. */
  resolveImage?(name: string): string | undefined;
  mode?: "light" | "dark";
}

/** The shop: one document, this library's components and the shop's sale banner, the address kept in the hash. */
export function Shop({ dataSource, operations, operationDefinitions, resolveImage, mode = "light" }: ShopProps) {
  const location = useHashLocation();
  const problems = validateApp(shopApp, shopCatalog, appOperationChecks(operationDefinitions));
  if (problems.length > 0) return <pre role="alert">{problems.map((p) => `${p.path}: ${p.message}`).join("\n")}</pre>;
  return (
    <ThemeProvider initialMode={mode} storage={null} scope="scoped">
      <DataSourceProvider dataSource={dataSource}>
        <AppView app={shopApp} catalog={shopCatalog} renderers={shopRenderers} operations={operations} operationDefinitions={operationDefinitions} resolveImage={resolveImage} storage={null} {...location} />
      </DataSourceProvider>
    </ThemeProvider>
  );
}
