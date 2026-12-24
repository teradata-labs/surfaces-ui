/**
 * What the app page tells the model about its views, as the one context the host keeps (it keeps the latest only, so
 * every part is rewritten each time). Two kinds, kept apart: what the person did (context, not a request), and advice on
 * what the model drew (not errors: the view is valid, and the person looking does not see it).
 */
export interface AdviceNote {
  message: string;
  instead?: string;
}

/** One line of advice about a view, in the words a turn in chat uses (`turnText` in `@surfaces-ui/agent`). */
export function adviceLine(view: string, notes: readonly AdviceNote[]): string {
  return `- ${view}: ${notes.map((note) => `${note.message}${note.instead ? ` Better: ${note.instead}` : ""}`).join(" ")}`;
}

export function contextText(done: readonly string[], advice: ReadonlyMap<string, string>): string {
  const parts: string[] = [];
  if (done.length > 0) parts.push(["What the person did in the Surfaces app (context, not a request):", ...done.slice(-20)].join("\n"));
  if (advice.size > 0) parts.push(["Advice on what you drew (not errors: each view is valid, and the person reading the page does not see this; use it when you next change a view):", ...advice.values()].join("\n"));
  return parts.join("\n\n");
}
