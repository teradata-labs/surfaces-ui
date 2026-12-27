const DICTIONARY = "dictionary<";
const SPACE = /\s/;

/**
 * Each `dictionary<codes, values>` in a type replaced by its values' type, as
 * `text.replace(/dictionary<[^,>]+,\s*([^>]+)>/g, "$1")` gave it. Read once from left to right: the pattern went back
 * over a long type that repeats `dictionary<` or runs of spaces many times.
 */
export function withoutDictionaries(text: string): string {
  let out = "";
  let from = 0;
  let search = 0;
  for (;;) {
    const start = text.indexOf(DICTIONARY, search);
    if (start === -1) break;
    // The codes' type: at least one character, up to a comma.
    const codes = start + DICTIONARY.length;
    let comma = codes;
    while (comma < text.length && text[comma] !== "," && text[comma] !== ">") comma++;
    if (comma === text.length) break;
    if (text[comma] === ">") {
      // Any `dictionary<` before this `>` ends at it too, with no comma.
      search = comma;
      continue;
    }
    if (comma === codes) {
      search = start + 1;
      continue;
    }
    // The values' type: after any spaces, at least one character, up to the `>`.
    let values = comma + 1;
    while (values < text.length && SPACE.test(text[values]!)) values++;
    const close = text.indexOf(">", values);
    if (close === -1) break;
    // With only spaces before the `>`, the last of them is the values' type, as the pattern read it.
    if (close === values && values === comma + 1) {
      search = start + 1;
      continue;
    }
    out += text.slice(from, start) + text.slice(close === values ? values - 1 : values, close);
    from = close + 1;
    search = from;
  }
  return out + text.slice(from);
}
