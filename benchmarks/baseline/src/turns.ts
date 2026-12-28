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
/** Calls one page chain makes in a mode (the live track is always one). */
export const callsPerChain = (mode: TurnMode, live: boolean): number => (live ? 1 : turnsFor(mode).length);
