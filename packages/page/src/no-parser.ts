// Stands in for `@polyglot-sql/sdk` in the connected bundle. The parser is
// 28 MB of WebAssembly, more than a page with no server of its own can load,
// so `@surfaces-ui/sql` checks each base query as text and wraps it as
// written (see `parserLeftOut` in its rewrite.ts).
export const leftOut = true;

export async function init(): Promise<void> {}

export function parse(): { success: false; error: string } {
  return { success: false, error: "This build has no SQL parser." };
}

export function generate(): { success: false; error: string } {
  return { success: false, error: "This build has no SQL parser." };
}
