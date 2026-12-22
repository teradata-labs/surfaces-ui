import { FilterOperator } from "@surfaces-ui/proto";
import { describe, expect, it } from "vitest";
import { type FilterSpec, previousRange, previousRangeWords, latestMonths, monthFilters, filterWords, filtersExcept, filtersFromSpec, filtersToSpec, chosenValues, joinRelative, selectValues, sinceLabel, sinceStart, splitRelative, textOfFilters, toggleValueFilter, withTextFilter } from "./filters.js";

const now = new Date("2026-11-15T14:30:00Z");
const day = (date: Date | undefined) => date?.toISOString().slice(0, 10);

describe("relative date ranges", () => {
  it("start at the beginning of a day, so they move once a day at most", () => {
    expect(["7d", "30d", "4w", "3m", "1y", "12m"].map((r) => day(sinceStart(r, now)))).toEqual(["2026-11-08", "2026-10-16", "2026-10-18", "2026-08-15", "2025-11-15", "2025-11-15"]);
    expect(["week", "month", "quarter", "year"].map((r) => day(sinceStart(r, now)))).toEqual(["2026-11-09", "2026-11-01", "2026-10-01", "2026-01-01"]);
    expect(sinceStart("30d", now)?.getTime()).toBe(sinceStart("30d", new Date("2026-11-15T23:59:59Z"))?.getTime());
    expect([sinceStart("soon", now), sinceStart("30", now), sinceStart("", now)]).toEqual([undefined, undefined, undefined]);
  });

  it("are named in words", () => {
    expect(["30d", "1w", "12m", "month", "year"].map(sinceLabel)).toEqual(["Last 30 days", "Last week", "Last 12 months", "This month", "This year"]);
  });

  it("become 'on or after' when the query is sent, and are refused when they make no sense", () => {
    const [filter] = filtersFromSpec([{ column: "ordered_at", op: "since", values: ["30d"] }], now);
    expect(filter).toEqual({ column: "ordered_at", operator: FilterOperator.GTE, values: [{ kind: { case: "temporalValue", value: "2026-10-16" } }] });
    // The same list a day later asks for a later start: nothing was frozen.
    expect(filtersFromSpec([{ column: "ordered_at", op: "since", values: ["30d"] }], new Date("2026-11-16T01:00:00Z"))[0]!.values).toEqual([{ kind: { case: "temporalValue", value: "2026-10-17" } }]);
    expect(() => filtersFromSpec([{ column: "ordered_at", op: "since", values: ["whenever"] }], now)).toThrow(/needs one range/);
    expect(() => filtersFromSpec([{ column: "ordered_at", op: "since" }], now)).toThrow(/needs one range/);
    // A fixed "on or after" read back from a query stays "gte"; it is never mistaken for a relative range.
    expect(filtersToSpec([filter!])).toEqual([{ column: "ordered_at", op: "gte", values: ["2026-10-16"] }]);
  });

  it("are kept apart from fixed filters for editing and joined again", () => {
    const list: FilterSpec[] = [
      { column: "region", op: "eq", values: ["EU"] },
      { column: "ordered_at", op: "since", values: ["30d"] },
    ];
    const { fixed, relative } = splitRelative(list);
    expect(fixed).toEqual([list[0]]);
    expect(relative).toEqual({ ordered_at: "30d" });
    expect(joinRelative(fixed, relative)).toEqual(list);
  });
});

describe("a click on a value", () => {
  const list: FilterSpec[] = [
    { column: "ordered_at", op: "since", values: ["30d"] },
    { column: "status", op: "neq", values: ["cancelled"] },
  ];

  it("filters the column to it, replaces another value, and clears on a second click", () => {
    const eu = toggleValueFilter(list, "region", "EU");
    expect(eu).toEqual([...list, { column: "region", op: "eq", values: ["EU"] }]);
    // A second value is added, so two bars can be compared.
    const both = toggleValueFilter(eu, "region", "NA");
    expect(both).toEqual([...list, { column: "region", op: "in", values: ["EU", "NA"] }]);
    expect(chosenValues(both, "region")).toEqual(["EU", "NA"]);
    // Clicking a chosen value again takes it out; the last one out clears the column.
    expect(toggleValueFilter(both, "region", "EU")).toEqual([...list, { column: "region", op: "eq", values: ["NA"] }]);
    expect(toggleValueFilter(eu, "region", "EU")).toEqual(list);
    // A number and its text are the same bar.
    expect(toggleValueFilter([{ column: "year", op: "eq", values: [2026] }], "year", "2026")).toEqual([]);
    expect(selectValues(both, "region", [])).toEqual(list);
    // Other kinds of filter on the same column are a person's and are left alone.
    expect(toggleValueFilter(list, "status", "returned")).toEqual([...list, { column: "status", op: "eq", values: ["returned"] }]);
  });

  it("leaves a chart its own bars: filters on its column are left out of what it reads", () => {
    expect(filtersExcept([...list, { column: "region", op: "eq", values: ["EU"] }], "region")).toEqual(list);
    expect(filtersExcept(list, "status")).toEqual([list[0]]);
  });
});

describe("a filter in words", () => {
  it("reads as a person would say it", () => {
    expect(
      [
        { column: "region", op: "eq", values: ["South"] },
        { column: "amount", op: "between", values: [10, 20] },
        { column: "status", op: "in", values: ["open", "held"] },
        { column: "email", op: "is_null" },
        { column: "ordered_at", op: "since", values: ["30d"] },
        { column: "ordered_at", op: "since", values: ["month"] },
      ].map((f) => filterWords(f as FilterSpec)),
    ).toEqual(["region is South", "amount is between 10 and 20", "status is one of open, held", "email is empty", "ordered_at in the last 30 days", "ordered_at in this month"]);
  });
});

describe("a search on one column", () => {
  const list: FilterSpec[] = [
    { column: "region", op: "eq", values: ["EU"] },
    { column: "ordered_at", op: "since", values: ["30d"] },
  ];
  it("is one contains filter that replaces the last and keeps every other", () => {
    const found = withTextFilter(list, "name", "  ann ");
    expect(found).toEqual([...list, { column: "name", op: "contains", values: ["ann"] }]);
    expect(textOfFilters(found, "name")).toBe("ann");
    expect(withTextFilter([{ column: "name", op: "contains", values: ["a"] }, ...list], "name", "an")).toEqual([{ column: "name", op: "contains", values: ["an"] }, ...list]);
    expect(withTextFilter(found, "name", "   ")).toEqual(list);
    // Another column's search, and another kind of filter on this column, are not this search.
    expect(withTextFilter([{ column: "email", op: "contains", values: ["x"] }, { column: "name", op: "starts_with", values: ["A"] }], "name", "b")).toEqual([
      { column: "email", op: "contains", values: ["x"] },
      { column: "name", op: "starts_with", values: ["A"] },
      { column: "name", op: "contains", values: ["b"] },
    ]);
    expect(textOfFilters(list, "name")).toBe("");
  });
});

describe("previousRange", () => {
  const at = (iso: string) => new Date(`${iso}T15:30:00Z`);
  const bounds = (found: ReturnType<typeof previousRange>, column = "d") => {
    const own = found?.filters.filter((f) => f.column === column) ?? [];
    return [own.find((f) => f.op === "gte")?.values?.[0], own.find((f) => f.op === "lt")?.values?.[0]];
  };
  const since = (range: string, column = "d"): FilterSpec[] => [{ column, op: "since", values: [range] }];

  // [range, today, previous from, previous to (the day after its last), label]
  it.each([
    ["7d", "2026-04-20", "2026-04-06", "2026-04-13", "previous 7 days"],
    ["30d", "2026-04-20", "2026-02-19", "2026-03-21", "previous 30 days"],
    ["90d", "2026-04-20", "2025-10-22", "2026-01-20", "previous 90 days"],
    ["1d", "2026-04-20", "2026-04-18", "2026-04-19", "previous day"],
    ["4w", "2026-04-20", "2026-02-23", "2026-03-23", "previous 4 weeks"],
    ["3m", "2026-04-20", "2025-10-20", "2026-01-20", "previous 3 months"],
    ["12m", "2026-04-20", "2024-04-20", "2025-04-20", "previous 12 months"],
    ["1y", "2026-04-20", "2024-04-20", "2025-04-20", "previous year"],
    // A month-end day: 31 May less three months is 31 February, which `sinceStart` makes 3 March, and the three months before start on 3 December.
    ["3m", "2026-05-31", "2025-12-03", "2026-03-03", "previous 3 months"],
    ["1m", "2026-03-31", "2026-02-03", "2026-03-03", "previous month"],
    // A start that is a month end is not pushed past the end of the month before it: the three months before 31 May start on 28 February.
    ["3m", "2026-08-31", "2026-02-28", "2026-05-31", "previous 3 months"],
    ["30d", "2026-03-05", "2026-01-04", "2026-02-03", "previous 30 days"],
  ])("a rolling %s on %s reads the %s to %s before it", (range, day, from, to, words) => {
    const found = previousRange(since(range), "d", "period", at(day));
    expect(bounds(found)).toEqual([from, to]);
    expect(found?.label).toBe(words);
  });

  it("keeps a rolling range relative: the same range, a day later, is a day later", () => {
    expect(bounds(previousRange(since("30d"), "d", "period", at("2026-04-20")))).toEqual(["2026-02-19", "2026-03-21"]);
    expect(bounds(previousRange(since("30d"), "d", "period", at("2026-04-21")))).toEqual(["2026-02-20", "2026-03-22"]);
    // Within one UTC day it does not move, whatever the hour.
    expect(previousRange(since("30d"), "d", "period", new Date("2026-04-20T00:00:00Z"))).toEqual(previousRange(since("30d"), "d", "period", new Date("2026-04-20T23:59:59Z")));
  });

  it("ends the previous range where the selected one starts, as sinceStart works it out", () => {
    for (const range of ["7d", "30d", "4w", "3m", "1y"]) {
      const now = at("2026-07-31");
      expect(bounds(previousRange(since(range), "d", "period", now))[1]).toBe(sinceStart(range, now)!.toISOString().slice(0, 10));
    }
  });

  // [range, today, previous from, previous to, label]
  it.each([
    ["month", "2026-04-12", "2026-03-01", "2026-03-13"],
    ["month", "2026-03-31", "2026-02-01", "2026-03-01"],
    ["month", "2026-03-30", "2026-02-01", "2026-03-01"],
    ["month", "2026-03-01", "2026-02-01", "2026-02-02"],
    ["month", "2026-01-15", "2025-12-01", "2025-12-16"],
    ["quarter", "2026-05-10", "2026-01-01", "2026-02-10"],
    ["quarter", "2026-02-20", "2025-10-01", "2025-11-21"],
    ["year", "2026-04-20", "2025-01-01", "2025-04-21"],
    ["year", "2028-12-31", "2027-01-01", "2028-01-01"],
    ["week", "2026-04-22", "2026-04-13", "2026-04-16"],
    ["week", "2026-04-26", "2026-04-13", "2026-04-20"],
  ])("a calendar %s on %s reads the same days of the one before: %s to %s", (range, day, from, to) => {
    const found = previousRange(since(range), "d", "period", at(day));
    expect(bounds(found)).toEqual([from, to]);
    expect(found?.label).toBe(`same days last ${range}`);
    expect(found?.period).toEqual({ kind: "calendar", unit: range });
  });

  it("reads a custom range written as on or after and before the next day, as the date range picker writes it", () => {
    const list: FilterSpec[] = [{ column: "d", op: "gte", values: ["2026-03-01"] }, { column: "d", op: "lt", values: ["2026-03-15"] }];
    const found = previousRange(list, "d", "period", at("2026-06-01"));
    expect(bounds(found)).toEqual(["2026-02-15", "2026-03-01"]);
    expect(found?.period).toEqual({ kind: "custom", from: "2026-02-15", to: "2026-02-28" });
    expect(found?.label).toBe("Feb 15 – Feb 28");
  });

  it("reads between, inclusive of both days, and on or after with on or before", () => {
    const between = previousRange([{ column: "d", op: "between", values: ["2026-03-01", "2026-03-14"] }], "d", "period", at("2026-06-01"));
    expect(bounds(between)).toEqual(["2026-02-15", "2026-03-01"]);
    const lte = previousRange([{ column: "d", op: "gte", values: ["2026-03-10"] }, { column: "d", op: "lte", values: ["2026-03-10"] }], "d", "period", at("2026-06-01"));
    expect(bounds(lte)).toEqual(["2026-03-09", "2026-03-10"]);
    expect(lte?.label).toBe("Mar 9");
  });

  it("gives a range across years its years", () => {
    const found = previousRange([{ column: "d", op: "between", values: ["2026-01-01", "2026-01-10"] }], "d", "period", at("2026-06-01"));
    expect(found?.label).toBe("Dec 22, 2025 – Dec 31, 2025");
  });

  // Whole calendar months are set against the same number of whole months before, written three ways.
  // [first day, last day, how it is written, previous from, previous to (the day after its last), label, today]
  const written = {
    between: (from: string, last: string): FilterSpec[] => [{ column: "d", op: "between", values: [from, last] }],
    lte: (from: string, last: string): FilterSpec[] => [{ column: "d", op: "gte", values: [from] }, { column: "d", op: "lte", values: [last] }],
    lt: (from: string, last: string): FilterSpec[] => [{ column: "d", op: "gte", values: [from] }, { column: "d", op: "lt", values: [isoNext(last)] }],
  };
  const isoNext = (last: string) => new Date(Date.parse(`${last}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  it.each([
    ["March", "2026-03-01", "2026-03-31", "2026-02-01", "2026-03-01", "February"],
    ["a 30-day month", "2026-04-01", "2026-04-30", "2026-03-01", "2026-04-01", "March"],
    ["leap February", "2028-02-01", "2028-02-29", "2028-01-01", "2028-02-01", "January 2028"],
    ["March after a leap February", "2028-03-01", "2028-03-31", "2028-02-01", "2028-03-01", "February 2028"],
    ["an ordinary February", "2026-02-01", "2026-02-28", "2026-01-01", "2026-02-01", "January"],
    ["December", "2026-12-01", "2026-12-31", "2026-11-01", "2026-12-01", "November"],
    ["January", "2026-01-01", "2026-01-31", "2025-12-01", "2026-01-01", "December 2025"],
    ["a month of last year", "2025-03-01", "2025-03-31", "2025-02-01", "2025-03-01", "February 2025"],
    ["a quarter", "2026-01-01", "2026-03-31", "2025-10-01", "2026-01-01", "Oct 1, 2025 – Dec 31, 2025"],
    ["the second quarter", "2026-04-01", "2026-06-30", "2026-01-01", "2026-04-01", "Jan 1 – Mar 31"],
    ["two months", "2026-05-01", "2026-06-30", "2026-03-01", "2026-05-01", "Mar 1 – Apr 30"],
    ["a year", "2025-01-01", "2025-12-31", "2024-01-01", "2025-01-01", "2024"],
    ["a leap year", "2024-01-01", "2024-12-31", "2023-01-01", "2024-01-01", "2023"],
    ["twelve months from July", "2025-07-01", "2026-06-30", "2024-07-01", "2025-07-01", "Jul 1, 2024 – Jun 30, 2025"],
  ] as const)("reads %s (%s to %s) as the whole months before: %s to %s, %s", (_name, from, last, previousFrom, previousTo, words) => {
    for (const make of Object.values(written)) {
      const found = previousRange(make(from, last), "d", "period", at("2026-09-15"));
      expect(bounds(found)).toEqual([previousFrom, previousTo]);
      expect(found?.label).toBe(words);
    }
  });

  it("names the period of one whole month and of one whole year, and dates the rest", () => {
    const now = at("2026-09-15");
    expect(previousRange(written.between("2026-03-01", "2026-03-31"), "d", "period", now)?.period).toEqual({ kind: "month", year: 2026, month: 2 });
    expect(previousRange(written.between("2025-01-01", "2025-12-31"), "d", "period", now)?.period).toEqual({ kind: "year", year: 2024 });
    expect(previousRange(written.between("2026-01-01", "2026-03-31"), "d", "period", now)?.period).toEqual({ kind: "custom", from: "2025-10-01", to: "2025-12-31" });
  });

  it("keeps whole days for a range that is almost whole months", () => {
    // From the 2nd, to the 30th of a 31-day month, or to a time other than midnight: the same number of days.
    expect(bounds(previousRange(written.between("2026-03-02", "2026-03-31"), "d", "period", at("2026-06-01")))).toEqual(["2026-01-31", "2026-03-02"]);
    expect(bounds(previousRange(written.between("2026-03-01", "2026-03-30"), "d", "period", at("2026-06-01")))).toEqual(["2026-01-30", "2026-03-01"]);
  });

  it("leaves the same range a year earlier as it was, for whole months too", () => {
    const found = previousRange(written.between("2026-03-01", "2026-03-31"), "d", "year", at("2026-09-15"));
    expect(bounds(found)).toEqual(["2025-03-01", "2025-04-01"]);
    expect(found?.period).toEqual({ kind: "lastYear" });
  });

  it("reads timestamps at midnight UTC as days", () => {
    const found = previousRange([{ column: "d", op: "gte", values: ["2026-03-01T00:00:00Z"] }, { column: "d", op: "lt", values: ["2026-03-08T00:00:00.000Z"] }], "d", "period", at("2026-06-01"));
    expect(bounds(found)).toEqual(["2026-02-22", "2026-03-01"]);
  });

  it.each([
    ["no filters", []],
    ["an unrelated column", [{ column: "other", op: "since", values: ["30d"] }]],
    ["only a start", [{ column: "d", op: "gte", values: ["2026-03-01"] }]],
    ["only a greater than", [{ column: "d", op: "gt", values: ["2026-03-01"] }]],
    ["only an end", [{ column: "d", op: "lt", values: ["2026-03-01"] }]],
    ["only an on or before", [{ column: "d", op: "lte", values: ["2026-03-01"] }]],
    ["a range that runs backwards", [{ column: "d", op: "between", values: ["2026-03-10", "2026-03-01"] }]],
    ["a start that is not a day", [{ column: "d", op: "gte", values: ["2026-03-01T09:00:00Z"] }, { column: "d", op: "lt", values: ["2026-03-08"] }]],
    ["a range that is not a range", [{ column: "d", op: "since", values: ["fortnight"] }]],
    ["a value that is not a day", [{ column: "d", op: "between", values: ["March", "April"] }]],
    ["an equality", [{ column: "d", op: "eq", values: ["2026-03-01"] }]],
  ] as [string, FilterSpec[]][])("has no previous range for %s", (_, list) => {
    expect(previousRange(list, "d", "period", at("2026-06-01"))).toBeUndefined();
    expect(previousRange(list, "d", "year", at("2026-06-01"))).toBeUndefined();
  });

  it("keeps every other filter, and replaces only the range on the column", () => {
    const list: FilterSpec[] = [
      { column: "tier", op: "in", values: ["gold", "silver"] },
      { column: "d", op: "since", values: ["30d"] },
      { column: "d", op: "neq", values: ["2026-04-01"] },
      { column: "region", op: "eq", values: ["EU"] },
    ];
    const found = previousRange(list, "d", "period", at("2026-04-20"))!;
    expect(found.filters).toEqual([
      { column: "tier", op: "in", values: ["gold", "silver"] },
      { column: "d", op: "neq", values: ["2026-04-01"] },
      { column: "region", op: "eq", values: ["EU"] },
      { column: "d", op: "gte", values: ["2026-02-19"] },
      { column: "d", op: "lt", values: ["2026-03-21"] },
    ]);
  });

  it("lets since decide when a column holds several kinds of range, and takes a range on another column as no range", () => {
    const list: FilterSpec[] = [{ column: "d", op: "between", values: ["2026-01-01", "2026-01-02"] }, { column: "d", op: "since", values: ["7d"] }];
    expect(bounds(previousRange(list, "d", "period", at("2026-04-20")))).toEqual(["2026-04-06", "2026-04-13"]);
    expect(previousRange(since("7d", "shipped"), "ordered_at", "period", at("2026-04-20"))).toBeUndefined();
  });

  describe("a year earlier", () => {
    it.each([
      ["30d", "2026-04-20", "2025-03-21", "2025-04-21"],
      ["3m", "2026-05-31", "2025-03-03", "2025-06-01"],
      ["month", "2026-04-12", "2025-04-01", "2025-04-13"],
      ["year", "2026-04-20", "2025-01-01", "2025-04-21"],
      // From a leap day: 29 February 2028 is 28 February 2027 and the day after is 1 March.
      ["1d", "2028-02-29", "2027-02-28", "2027-03-01"],
      ["month", "2028-02-29", "2027-02-01", "2027-03-01"],
      ["30d", "2028-03-01", "2027-01-31", "2027-03-02"],
    ])("%s on %s is %s to %s", (range, day, from, to) => {
      const found = previousRange(since(range), "d", "year", at(day));
      expect(bounds(found)).toEqual([from, to]);
      expect(found?.label).toBe("same period last year");
      expect(found?.period).toEqual({ kind: "lastYear" });
    });

    it("moves a custom range back a year, ends and all", () => {
      const list: FilterSpec[] = [{ column: "d", op: "between", values: ["2028-02-20", "2028-02-29"] }];
      expect(bounds(previousRange(list, "d", "year", at("2028-06-01")))).toEqual(["2027-02-20", "2027-03-01"]);
      expect(bounds(previousRange([{ column: "d", op: "between", values: ["2026-03-01", "2026-03-14"] }], "d", "year", at("2026-06-01")))).toEqual(["2025-03-01", "2025-03-15"]);
    });
  });

  it("writes the words of each period", () => {
    expect(previousRangeWords({ kind: "rolling", count: 2, unit: "year" })).toBe("previous 2 years");
    expect(previousRangeWords({ kind: "custom", from: "2026-03-01", to: "2026-03-01" })).toBe("Mar 1");
  });
});

describe("latestMonths", () => {
  const months = (found: ReturnType<typeof latestMonths>) => found && `${found.latest.year}-${String(found.latest.month).padStart(2, "0")} vs ${found.against.year}-${String(found.against.month).padStart(2, "0")}${found.years ? " (years)" : ""}`;
  // [latest date, earliest date, previous, result]
  it.each([
    ["mid-month: still filling, so the month before", "2026-04-17", "2024-02-01", "period", "2026-03 vs 2026-02"],
    ["the last day of a month: complete", "2026-04-30", "2024-02-01", "period", "2026-04 vs 2026-03"],
    ["the first of a month (a month-start column): that month", "2026-04-01", "2024-02-01", "period", "2026-04 vs 2026-03"],
    ["a timestamp at the end of the month", "2026-04-30T23:59:59.000Z", "2024-02-01T00:00:00Z", "period", "2026-04 vs 2026-03"],
    ["a timestamp mid-month", "2026-04-17T10:00:00Z", "2024-02-01T00:00:00Z", "period", "2026-03 vs 2026-02"],
    ["January month start: the year boundary", "2026-01-01", "2024-02-01", "period", "2026-01 vs 2025-12 (years)"],
    ["a latest date early in January: December against November, years named", "2026-01-09", "2024-02-01", "period", "2025-12 vs 2025-11 (years)"],
    ["a latest date early in February: January against December", "2026-02-09", "2024-02-01", "period", "2026-01 vs 2025-12 (years)"],
    ["leap February ends on the 29th", "2028-02-29", "2026-01-01", "period", "2028-02 vs 2028-01"],
    ["28 February of an ordinary year is its last day", "2027-02-28", "2026-01-01", "period", "2027-02 vs 2027-01"],
    ["28 February of a leap year is not", "2028-02-28", "2026-01-01", "period", "2028-01 vs 2027-12 (years)"],
    ["year on year", "2026-04-30", "2024-02-01", "year", "2026-04 vs 2025-04 (years)"],
    ["a date in the future is the data's latest date all the same", "2031-06-30", "2024-02-01", "period", "2031-06 vs 2031-05"],
    ["a month text is a month start", "2026-04", "2025-01", "period", "2026-04 vs 2026-03"],
  ] as const)("%s", (_name, latest, earliest, previous, expected) => {
    expect(months(latestMonths(latest, earliest, previous))).toBe(expected);
  });

  it("has no comparison with one month of data, or when the data starts after the month it is compared with", () => {
    expect(latestMonths("2026-04-30", "2026-04-01", "period")).toBeUndefined();
    expect(latestMonths("2026-04-30", "2026-04-15", "period")).toBeUndefined();
    expect(latestMonths("2026-04-17", "2026-04-01", "period")).toBeUndefined();
    // Two months: March against February needs February to start no later than the earliest date.
    expect(latestMonths("2026-04-30", "2026-03-10", "period")?.against).toEqual({ year: 2026, month: 3 });
    expect(latestMonths("2026-04-30", "2026-03-10", "year")).toBeUndefined();
  });

  it("has no latest month from nothing, text that is not a date, or a number", () => {
    for (const bad of [null, undefined, "", "soon", 20260430, "2026-13-01", "2026-02-30", {}]) expect(latestMonths(bad, "2024-01-01", "period")).toBeUndefined();
    expect(latestMonths("2026-04-30", null, "period")).toBeUndefined();
    expect(latestMonths(new Date("2026-04-30T00:00:00Z"), new Date("2024-01-01T00:00:00Z"), "period")?.latest).toEqual({ year: 2026, month: 4 });
  });

  it("writes the filters of one whole month, without the others on the column", () => {
    const others: FilterSpec[] = [{ column: "tier", op: "eq", values: ["GOLD"] }, { column: "d", op: "gte", values: ["2026-01-15"] }];
    expect(monthFilters(others, "d", { year: 2026, month: 12 })).toEqual([{ column: "tier", op: "eq", values: ["GOLD"] }, { column: "d", op: "gte", values: ["2026-12-01"] }, { column: "d", op: "lt", values: ["2027-01-01"] }]);
  });
});
