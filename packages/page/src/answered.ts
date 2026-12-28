/** What the host's `sample` resolves with, as far as this page reads it. */
export interface SampleAnswer {
  text: string;
  /** The model the page named, when it answered. The host gives no name for a model it chose itself. */
  modelApplied?: string;
  modelTierApplied?: string;
}

const TIERS: Record<string, string> = { default: "Claude, default model", complex: "Claude, most capable model", quick: "Claude, quickest model" };

/** What answered, in words: the model's own name where the host gives it, else the kind of model, else nothing. */
export function answeredBy(answer: SampleAnswer): string | undefined {
  return answer.modelApplied || (answer.modelTierApplied ? (TIERS[answer.modelTierApplied] ?? `Claude, ${answer.modelTierApplied} model`) : undefined);
}

/** A deck file or a report file (`surfaces-deck`, `surfaces-report`) as the page holds it, or why it is neither. */
