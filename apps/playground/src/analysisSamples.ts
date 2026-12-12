/**
 * Rows for the analysis components, written out as SQL: a cohort grid needs each row's group and how many periods
 * after the group began it happened, a forecast needs the range that was expected, and a metric tree needs the same
 * numbers for two periods. No sample table holds those, so they are made here, the same on every visit, and run as
 * real SQL on whichever source is picked.
 */
const rows = (lines: string[], columns: string) => `SELECT * FROM (VALUES\n${lines.map((line) => `  (${line})`).join(",\n")}\n) AS t(${columns})`;

const MONTHS = ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09"];

/** `signup_month`, `months_since_signup`, `customers`: how many of each month's new customers ordered again in each month after. */
export const RETENTION = rows(
  MONTHS.flatMap((month, cohort) => {
    const started = 820 + ((cohort * 137) % 260);
    // Each group loses most in its first month and less after; later groups hold a little better.
    return Array.from({ length: MONTHS.length - cohort }, (_, period) => {
      const kept = period === 0 ? 1 : (0.46 + cohort * 0.012) * 0.86 ** (period - 1) + (((cohort + period) * 7) % 5) / 100;
      return `'${month}', ${period}, ${Math.round(started * kept)}`;
    });
  }),
  "signup_month, months_since_signup, customers",
);

/** `month`, `sales`, `forecast_low`, `forecast_high`: a year of sales beside the range forecast for each month. Two months fall outside it. */
export const SALES_FORECAST = rows(
  Array.from({ length: 12 }, (_, i) => {
    const month = `2026-${String(i + 1).padStart(2, "0")}`;
    const expected = 410 + i * 14 + Math.round(60 * Math.sin((i / 12) * Math.PI * 2));
    const noise = ((i * 53) % 41) - 20;
    // March ran well over and September well under.
    const sales = i === 2 ? expected + 96 : i === 8 ? expected - 88 : expected + noise;
    return `CAST('${month}-01' AS DATE), ${sales * 1000}, ${(expected - 48) * 1000}, ${(expected + 48) * 1000}`;
  }),
  "month, sales, forecast_low, forecast_high",
);

const REGIONS: [string, number, number][] = [
  ["Europe", 1.18, 1.02],
  ["North America", 0.97, 1.04],
  ["Asia Pacific", 1.31, 0.94],
];
const CHANNELS: [string, number][] = [
  ["Online", 1.12],
  ["Stores", 0.96],
];

/** `period` ("this month", "last month"), `region`, `channel`, `orders`, `revenue`, `refunds`. */
export const REVENUE_PARTS = rows(
  ["last month", "this month"].flatMap((period, now) =>
    REGIONS.flatMap(([region, orderGrowth, valueGrowth], r) =>
      CHANNELS.map(([channel, channelGrowth], c) => {
        const orders = Math.round((900 + r * 340 + c * 210) * (now ? orderGrowth * channelGrowth : 1));
        const value = (64 + r * 9 - c * 6) * (now ? valueGrowth : 1);
        const revenue = Math.round(orders * value);
        return `'${period}', '${region}', '${channel}', ${orders}, ${revenue}, ${Math.round(revenue * (0.031 + r * 0.004 + (now ? 0.006 : 0)))}`;
      }),
    ),
  ),
  "period, region, channel, orders, revenue, refunds",
);

const only = (column: string, value: string) => [{ column, op: "eq", values: [value] }];

/** The catalog props of each, over the rows above. */
export const cohortExample = (sourceId: string) => ({
  sourceId,
  sql: RETENTION,
  cohort: "signup_month",
  period: "months_since_signup",
  column: "customers",
  aggregate: "sum",
  periodLabel: "Month",
  label: "Customers still ordering, by the month they signed up",
});

export const bandExample = (sourceId: string) => ({
  sourceId,
  sql: SALES_FORECAST,
  type: "line",
  x: "month",
  xGrain: "month",
  y: [{ column: "sales", aggregate: "sum", label: "Sales" }],
  band: { lower: "forecast_low", upper: "forecast_high", label: "Forecast" },
  yFormat: "compact",
  label: "Sales by month against the range forecast for each",
});

export const treeExample = (sourceId: string) => ({
  sourceId,
  sql: REVENUE_PARTS,
  filters: only("period", "this month"),
  compare: { filters: only("period", "last month"), label: "last month" },
  additive: true,
  openDepth: 2,
  nodes: [
    { id: "revenue", label: "Revenue", column: "revenue", aggregate: "sum", format: "currency", better: "up", note: "Adds up from its regions" },
    ...REGIONS.flatMap(([region]) => {
      const id = region.toLowerCase().replaceAll(" ", "-");
      return [
        { id, parent: "revenue", label: region, column: "revenue", aggregate: "sum", format: "currency", better: "up", filters: only("region", region) },
        ...CHANNELS.map(([channel]) => ({ id: `${id}-${channel.toLowerCase()}`, parent: id, label: `${region}, ${channel.toLowerCase()}`, column: "revenue", aggregate: "sum", format: "currency", better: "up", filters: [...only("region", region), ...only("channel", channel)] })),
      ];
    }),
  ],
});

/** Revenue as what multiplies to it and what is taken off it: not parts that add up, so no shares. */
export const driversExample = (sourceId: string) => ({
  sourceId,
  sql: REVENUE_PARTS,
  filters: only("period", "this month"),
  compare: { filters: only("period", "last month"), label: "last month" },
  nodes: [
    { id: "revenue", label: "Revenue", column: "revenue", aggregate: "sum", format: "currency", better: "up", note: "Rises with orders; refunds are taken off" },
    { id: "orders", parent: "revenue", label: "Orders", column: "orders", aggregate: "sum", better: "up" },
    { id: "refunds", parent: "revenue", label: "Refunds", column: "refunds", aggregate: "sum", format: "currency", better: "down" },
  ],
});
