import { LineageProvider } from "@surfaces-ui/components";
import { type Lineage, sliceColumnLineage } from "@surfaces-ui/data";
import { create } from "@bufbuild/protobuf";
import { ColumnDerivation, ColumnLineageSchema, GetColumnLineageResponseSchema } from "@surfaces-ui/proto";
import type { ReactNode } from "react";

// The playground has no server that knows lineage, so it keeps one made-up lineage in memory: a small sales
// pipeline from raw files to two reports. It is the same whichever data is picked; the walk over it (which columns
// are reached from which, and how far) is the library's own, as a real backend would call it.
const COPIED = ColumnDerivation.COPIED;
const COMPUTED = ColumnDerivation.COMPUTED;
const AGGREGATED = ColumnDerivation.AGGREGATED;
const CONDITION = ColumnDerivation.CONDITION;

const table = (id: string, kind: string, columns: Record<string, string>) => ({ id, name: id, kind, columns: Object.entries(columns).map(([name, nativeType]) => ({ name, nativeType })) });
const edge = (from: string, to: string, derivation: ColumnDerivation, expression = "") => {
  const [fromTable, fromColumn] = from.split(".") as [string, string];
  const [toTable, toColumn] = to.split(".") as [string, string];
  return { fromTable, fromColumn, toTable, toColumn, derivation, expression };
};

export const DEMO_LINEAGE = create(ColumnLineageSchema, {
  tables: [
    table("orders_raw", "Source", { order_id: "BIGINT", customer_id: "BIGINT", price: "DECIMAL", quantity: "INTEGER", status: "VARCHAR", placed_at: "TIMESTAMP", loaded_at: "TIMESTAMP" }),
    table("customers_raw", "Source", { customer_id: "BIGINT", region: "VARCHAR", email: "VARCHAR" }),
    table("orders_clean", "Table", { order_id: "BIGINT", customer_id: "BIGINT", revenue: "DECIMAL", status: "VARCHAR", order_date: "DATE" }),
    table("daily_sales", "View", { order_date: "DATE", revenue: "DECIMAL", orders: "BIGINT" }),
    table("sales_by_region", "View", { region: "VARCHAR", revenue: "DECIMAL", customers: "BIGINT" }),
  ],
  edges: [
    edge("orders_raw.order_id", "orders_clean.order_id", COPIED),
    edge("orders_raw.customer_id", "orders_clean.customer_id", COPIED),
    edge("orders_raw.price", "orders_clean.revenue", COMPUTED, "price * quantity"),
    edge("orders_raw.quantity", "orders_clean.revenue", COMPUTED, "price * quantity"),
    edge("orders_raw.status", "orders_clean.status", COPIED),
    edge("orders_raw.placed_at", "orders_clean.order_date", COMPUTED, "CAST(placed_at AS DATE)"),
    edge("orders_clean.order_date", "daily_sales.order_date", COPIED),
    edge("orders_clean.revenue", "daily_sales.revenue", AGGREGATED, "SUM(revenue)"),
    edge("orders_clean.status", "daily_sales.revenue", CONDITION, "status = 'paid'"),
    edge("orders_clean.order_id", "daily_sales.orders", AGGREGATED, "COUNT(DISTINCT order_id)"),
    edge("orders_clean.status", "daily_sales.orders", CONDITION, "status = 'paid'"),
    edge("customers_raw.region", "sales_by_region.region", COPIED),
    edge("orders_clean.revenue", "sales_by_region.revenue", AGGREGATED, "SUM(revenue)"),
    edge("orders_clean.customer_id", "sales_by_region.revenue", CONDITION, "JOIN ON customer_id"),
    edge("customers_raw.customer_id", "sales_by_region.revenue", CONDITION, "JOIN ON customer_id"),
    edge("customers_raw.customer_id", "sales_by_region.customers", AGGREGATED, "COUNT(DISTINCT customer_id)"),
  ],
});

const demoLineage: Lineage = {
  async getColumnLineage(request) {
    return create(GetColumnLineageResponseSchema, { lineage: sliceColumnLineage(DEMO_LINEAGE, request.table ?? "", request.column ?? "", { direction: request.direction, depth: request.depth }) });
  },
};

/** Gives the components inside it the playground's made-up lineage. */
export function DemoLineage({ children }: { children: ReactNode }) {
  return <LineageProvider lineage={demoLineage}>{children}</LineageProvider>;
}
