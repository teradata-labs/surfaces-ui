/** Acronyms that stay in capitals when a code is read as words: `LTE_ADVANCED` is "LTE advanced". A fixed list, so a word is never taken for one. */
const ACRONYMS: ReadonlySet<string> = new Set(["US", "UK", "EU", "UN", "EMEA", "APAC", "LATAM", "NA", "LTE", "SMS", "API", "URL", "ID", "IP", "VIP", "SKU", "KPI", "USD", "EUR", "GBP", "SQL", "CPU", "GPU", "RAM", "SLA", "CEO", "HR", "IT", "PC", "TV", "AI", "ML", "ETL", "UI", "UX", "OS", "PDF", "CSV", "HTTP", "VPN", "DNS"]);

/** Short English words that are codes of their own (a level, a size, a state): `LOW` is "Low", not an abbreviation. A lone capitalised token of three letters or fewer is otherwise left alone. */
const SHORT_WORDS: ReadonlySet<string> = new Set(["LOW", "MID", "TOP", "NEW", "OLD", "ALL", "ANY", "OFF", "RED", "BIG", "HOT", "DRY", "WET", "TOO", "ONE", "TWO", "SIX", "TEN"]);

const CODE = /^[_-]*[A-Za-z]+(?:[_-]+[A-Za-z]+)*[_-]*$/;

/**
 * A code of the data written as words, for display only: `IN_PROGRESS` is "In progress", `ON_HOLD` "On hold",
 * `in_progress` "In progress", `high-priority` "High priority". Never used on a value that is filtered, sorted, sent or
 * exported: those keep the code.
 *
 * What is a code: letters and `_` or `-` only (ASCII), written as one case, so every part between separators is in
 * capitals or in lower case. Anything else is returned exactly as it came: text with spaces ("Salt & Pepper"),
 * mixed case ("iPhone", "Coca-Cola", "In_Progress"), numbers, dates, emails, URLs, empty text.
 *
 * Ids are left alone: a value with a digit anywhere (`CELL_R1_001`, `SKU-4411`, `A12`, `5G`) is an id, whole. So is a
 * lone capitalised token of up to three letters (`NY`, `USD`, `EMEA` stays): it reads as an abbreviation, not a word,
 * unless it is a short English word that levels and states are written with (`LOW`, `MID`, `NEW`, `OFF`: "Low", "Mid").
 *
 * The words are in sentence case: the first word has a capital and the rest are lower case, `_` and `-` become
 * spaces, repeats collapse and the ends are trimmed. A part in capitals that is a known acronym (`ACRONYMS`: US, UK, EU,
 * EMEA, APAC, LTE, SMS, API, ID, IP, VIP, SKU, KPI, USD, SQL, HR, IT and a few more) keeps them: `LTE_ADVANCED` is "LTE
 * advanced", `EU_WEST` "EU west". The list is short on purpose: an acronym it does not know is lower-cased (`XYZ_PLAN`
 * is "Xyz plan") and a lower-case part is never taken for one (`us_east` is "Us east"); for a small set where that
 * matters, write a `values` map. The case changes use the language-neutral `toLowerCase` and `toUpperCase`, so the
 * viewer's locale (Turkish dotted i) changes nothing.
 */
export function codeWords(value: string): string {
  if (typeof value !== "string" || value.length > 120) return value;
  const text = value.trim();
  if (!CODE.test(text)) return value;
  const parts = text.split(/[_-]+/).filter(Boolean);
  const upper = (part: string) => part === part.toUpperCase();
  const lower = (part: string) => part === part.toLowerCase();
  if (!parts.every((part) => upper(part) || lower(part))) return value;
  // A lone short capitalised token is an abbreviation (NY, USD), not a word to soften.
  if (parts.length === 1 && parts[0]!.length <= 3 && upper(parts[0]!) && !SHORT_WORDS.has(parts[0]!)) return value;
  const words = parts.map((part, at) => (upper(part) && part.length > 1 && ACRONYMS.has(part) ? part : at === 0 ? part.charAt(0).toUpperCase() + part.slice(1).toLowerCase() : part.toLowerCase()));
  return words.join(" ");
}

/** The words for a code when they differ from it, else nothing. */
export function wordsOf(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const words = codeWords(value);
  return words === value ? undefined : words;
}

/**
 * A column name written as words for a reader: `customer_name` is "Customer name", `orderedAt` "Ordered at",
 * `q1_2026_total` "Q1 2026 total", `HTTPCode` "HTTP code". `_`, `-` and `.` and the places a camelCase name changes
 * case become spaces, the first word has a capital and the rest are lower case. Nothing is expanded or dropped:
 * `avg_call_drop_pct` is "Avg call drop pct"; the one exception is `id`, always "ID" (`customer_id` is "Customer ID"). A name that is already words (it has
 * a space) is untouched, a part written in capitals inside a name that also has lower case (`HTTP`) is kept, and a
 * name written all in capitals is read as a code (`ORDER_ID` is "Order ID"; `QTY` stays). Never empty: a name with
 * nothing to read in it comes back as it was. Display only: the column's own name is what is filtered, sorted,
 * queried and exported.
 */
export function columnWords(name: string): string {
  if (typeof name !== "string" || name.length > 120) return name;
  const text = name.trim();
  if (text === "" || /\s/.test(text)) return name;
  const shouting = /[A-Z]/.test(text) && text === text.toUpperCase();
  const parts = text
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/(\d)([A-Z][a-z])/g, "$1 $2")
    .split(/[\s_.-]+/)
    .filter(Boolean);
  if (parts.length === 0) return name;
  if (shouting && parts.length === 1 && parts[0]!.length <= 3) return text;
  const words = parts.map((part, at) => {
    const acronym = part.length > 1 && part === part.toUpperCase() && (shouting ? ACRONYMS.has(part) : /^[A-Z]+$/.test(part));
    if (acronym) return part;
    // The one abbreviation every table has: `id` is "ID" however the name is written (`customer_id` is "Customer ID").
    if (part.toLowerCase() === "id") return "ID";
    return at === 0 ? part.charAt(0).toUpperCase() + part.slice(1).toLowerCase() : part.toLowerCase();
  });
  return words.join(" ");
}

/** `columnWords` for the middle of a sentence: the first word loses its capital unless it is an acronym or a code ("by region", "by Q1 2026 total"). */
export function columnWordsInSentence(name: string): string {
  return columnWords(name).replace(/^[A-Z][a-z]+(?=\s|$)/, (word) => word.toLowerCase());
}
