import fs from "node:fs";
import { checkDataSource, conformanceRows, dataSourceChecks, vitestConformance } from "@surfaces-ui/data/conformance";
import { beforeAll, describe, it } from "vitest";
import { restDataSource } from "./restDataSource.js";
import { stockApi } from "./stockApi.js";

// The API stands in for the network, holding the standard fixture rows.
const api = stockApi(conformanceRows);
const source = restDataSource({ baseUrl: "https://stock.example.test", fetch: (input, init) => api(new Request(input, init)) });

// One test per check: a rule the adapter breaks shows up by name, with what was sent and what came back.
vitestConformance({ beforeAll, describe, it }, "restDataSource keeps every rule of a DataSource", dataSourceChecks, async () => {
  const report = await checkDataSource(source, {
    sourceId: "stock",
    subject: "rest-datasource recipe (restDataSource)",
    // The stock API cannot group or aggregate. The adapter refuses each in words.
    unsupported: ["group", "count.grouped"],
  });
  if (process.env.SURFACES_CONFORMANCE_OUT) fs.appendFileSync(process.env.SURFACES_CONFORMANCE_OUT, `${JSON.stringify(report)}\n`);
  return report;
});
