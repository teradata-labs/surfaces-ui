/** The steps of a conversation: the build, the first edit (`edit`), and in a chain four more. */
export const TURNS = ["build", "edit", "edit2", "edit3", "edit4", "edit5"] as const;
export type Turn = (typeof TURNS)[number];
export type TurnMode = "build" | "both" | "chain";

/** 0 for the build, 1 for `edit`, 2 to 5 for `edit2` to `edit5`. */
export const turnIndex = (turn: Turn): number => TURNS.indexOf(turn);
export const previousTurn = (turn: Turn): Turn | undefined => TURNS[turnIndex(turn) - 1];
/** The turns a mode makes, in order. */
export const turnsFor = (mode: TurnMode): readonly Turn[] => (mode === "build" ? TURNS.slice(0, 1) : mode === "both" ? TURNS.slice(0, 2) : TURNS);
export const isEditTurn = (turn: Turn): boolean => turn !== "build";
/** The turns the live track makes: the build, and in the default mode the first edit. It has no chain: `chain` makes the same two. */
export const liveTurnsFor = (mode: TurnMode): readonly Turn[] => turnsFor(mode === "chain" ? "both" : mode);
/** Calls one chain makes in a mode: a page chain's steps, or the live track's build and (unless `build`) one edit. */
export const callsPerChain = (mode: TurnMode, live: boolean): number => (live ? liveTurnsFor(mode) : turnsFor(mode)).length;
