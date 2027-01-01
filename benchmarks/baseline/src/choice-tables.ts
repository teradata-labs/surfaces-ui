/**
 * The tables the choice set reads. It has none of its own: each is a table of an earlier set, with that set's invented
 * rows. Kept apart from `choice.ts` so `tables.ts` can name them without importing the evals.
 */
export const CHOICE_TABLES = ["purchases_monthly", "k3_monthly", "k3_causes", "line_facts"] as const;
