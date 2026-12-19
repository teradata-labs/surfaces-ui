// The component side of the table benchmark: DataGrid or TreeTable over N rows made in the page.
// Rows are made before the clock starts, so what is timed is the component, not the row generator.
import { createRoot } from "react-dom/client";
import { DataGrid, DataSourceProvider, ThemeProvider, TreeTable, type TreeRow } from "@surfaces-ui/components";
import { memoryDataSource, tableOf } from "@surfaces-ui/data";

const params = new URLSearchParams(location.search);
const n = Number(params.get("rows") ?? 10000);
const kind = params.get("kind") ?? "grid";
const REGIONS = ["North", "South", "East", "West", "Central", "Coastal", "Mountain", "Lakes"];
const STATUS = ["paid", "shipped", "returned", "open"];
const amount = (i: number) => Math.round(((i * 7919) % 100000) / 7) / 100;
const day = (i: number) => `2026-${String(1 + (i % 12)).padStart(2, "0")}-${String(1 + (i % 28)).padStart(2, "0")}`;

const t0 = performance.now();
let tree: TreeRow[] = [];
let source: ReturnType<typeof memoryDataSource> | undefined;
let expanded: string[] = [];
if (kind === "grid") {
  const id = new Int32Array(n), amt = new Float64Array(n);
  const region: string[] = new Array(n), customer: string[] = new Array(n), ordered: string[] = new Array(n), status: string[] = new Array(n);
  for (let i = 0; i < n; i++) {
    id[i] = i + 1; amt[i] = amount(i); region[i] = REGIONS[i % 8]; customer[i] = `Customer ${(i * 31) % 9973}`;
    ordered[i] = day(i); status[i] = STATUS[i % 4];
  }
  source = memoryDataSource({ sourceId: "bench", tables: { orders: tableOf({ id: Array.from(id), region, customer, amount: Array.from(amt), ordered_at: ordered, status }) } });
} else {
  // Parents of up to 1,000 orders each; every parent open, so every row is an open row of the tree.
  const per = 1000;
  for (let p = 0; p * per < n; p++) {
    const children: TreeRow[] = [];
    for (let i = p * per; i < Math.min(n, (p + 1) * per); i++)
      children.push({ id: `o${i}`, cells: { name: `Order ${i + 1}`, region: REGIONS[i % 8], customer: `Customer ${(i * 31) % 9973}`, amount: amount(i), ordered_at: day(i), status: STATUS[i % 4] } });
    tree.push({ id: `p${p}`, cells: { name: `Batch ${p + 1}`, region: "", customer: "", amount: "", ordered_at: "", status: "" }, children });
    expanded.push(`p${p}`);
  }
}
const made = performance.now() - t0;

const columns = ["name", "region", "customer", "amount", "ordered_at", "status"].map((id) => ({ id, label: id, align: id === "amount" ? ("end" as const) : undefined }));
const start = performance.now();
const root = createRoot(document.getElementById("root")!);
root.render(
  <ThemeProvider storage={null}>
    {kind === "grid" ? (
      <DataSourceProvider dataSource={source!}>
        <DataGrid sourceId="bench" sql="SELECT * FROM orders" height={600} />
      </DataSourceProvider>
    ) : (
      <TreeTable label="Orders by batch" columns={columns} rows={tree} defaultExpanded={expanded} height={600} />
    )}
  </ThemeProvider>,
);
const cellSel = kind === "grid" ? '[role="gridcell"]' : '[aria-level="2"]';
const wait = () => new Promise<void>((resolve) => { const tick = () => (document.querySelector(cellSel) ? resolve() : requestAnimationFrame(tick)); tick(); });
wait().then(() => requestAnimationFrame(() => {
  (window as any).bench = { made, firstRows: performance.now() - start, sinceNav: performance.now() };
}));
