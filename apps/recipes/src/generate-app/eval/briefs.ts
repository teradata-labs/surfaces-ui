/** What a person asks for. Each is sent as one message; the model has the retail sample and nothing else. */
export interface Brief {
  id: string;
  /** What the brief is there to find out. */
  probes: string;
  text: string;
}

export const SOURCE_ID = "retail";

export const briefs: Brief[] = [
  {
    id: "orders",
    probes: "A list that opens a record.",
    text: "Build an orders app over the retail source: a list of orders I can sort and filter, and a page for one order that shows its lines and its total. Opening a row in the list should take me to that order.",
  },
  {
    id: "customers",
    probes: "A directory with a record page that joins other tables.",
    text: "Build a customer directory over the retail source: every customer with their city, region and loyalty tier, and a page for one customer with their details, what they have spent in total and the orders they placed.",
  },
  {
    id: "catalog",
    probes: "Filters on a list, with no dashboard.",
    text: "Build a product catalog over the retail source that I can filter by category and brand and search by name, with a page for one product that shows its price, its cost and how many units it has sold.",
  },
  {
    id: "triage",
    probes: "Data that is not there, and writes, which an app document cannot make.",
    text: "Build a support-ticket triage app over the retail source: a queue of open tickets by priority, a page for one ticket, and a way to assign a ticket to someone and to close it.",
  },
  {
    id: "report",
    probes: "Several pages that share state.",
    text: "Build a sales report over the retail source with three pages: an overview, sales by store and sales by product. A region and a date range I choose on one page must still apply when I move to another, and a link I share should carry them.",
  },
  {
    id: "vague",
    probes: "A brief that says almost nothing.",
    text: "Make me something useful for the retail data.",
  },
];
