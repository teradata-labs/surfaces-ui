/**
 * Reads a Python literal, which is what some database servers written in
 * Python return as text (`str(rows)`): lists, tuples, dicts, strings, numbers,
 * `None`, `True`, `False`, and calls such as `Decimal('1.50')` or
 * `datetime.date(2026, 1, 2)`, which are read as their text or ISO form.
 * Nothing is evaluated. Returns `undefined` when the text is not one.
 */
export function pythonLiteral(source: string): unknown {
  let at = 0;
  // Each pattern is matched where the reader stands (sticky), never against a copy of the rest: copying the rest for every value would take time that grows with the square of a long answer.
  const NUMBER = /[+-]?(?:\d+\.?\d*(?:e[+-]?\d+)?|\.\d+|inf|nan)/iy;
  const WORD = /[A-Za-z_][\w.]*/y;
  const here = (pattern: RegExp): string | undefined => {
    pattern.lastIndex = at;
    return pattern.exec(source)?.[0];
  };
  const isWord = (c: string | undefined) => c !== undefined && ((c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || (c >= "0" && c <= "9") || c === "_");
  /** The length of a `name =` in front of an argument, or 0. Read a character at a time: a pattern for it has to try again from each letter of a long name. */
  const keyword = (): number => {
    let end = at;
    if (!isWord(source[end]) || (source[end]! >= "0" && source[end]! <= "9")) return 0;
    while (isWord(source[end])) end += 1;
    while (source[end] === " " || source[end] === "\t") end += 1;
    // `==` is a comparison, not a keyword; a literal has none, so it is simply not a keyword.
    return source[end] === "=" && source[end + 1] !== "=" ? end + 1 - at : 0;
  };
  const fail = (): never => {
    throw new SyntaxError("not a Python literal");
  };
  const space = () => {
    while (/\s/.test(source[at] ?? "")) at += 1;
  };
  const text = (): string => {
    const quote = source[at]!;
    at += 1;
    let out = "";
    while (at < source.length && source[at] !== quote) {
      if (source[at] === "\\") {
        const next = source[at + 1] ?? "";
        const simple: Record<string, string> = { n: "\n", t: "\t", r: "\r", "\\": "\\", "'": "'", '"': '"', "0": "\0" };
        if (next in simple) {
          out += simple[next];
          at += 2;
        } else if (next === "x" || next === "u" || next === "U") {
          const size = next === "x" ? 2 : next === "u" ? 4 : 8;
          out += String.fromCodePoint(Number.parseInt(source.slice(at + 2, at + 2 + size), 16));
          at += 2 + size;
        } else {
          out += source[at];
          at += 1;
        }
      } else {
        out += source[at];
        at += 1;
      }
    }
    if (source[at] !== quote) fail();
    at += 1;
    return out;
  };
  const list = (close: string): unknown[] => {
    const items: unknown[] = [];
    at += 1;
    for (space(); source[at] !== close; space()) {
      items.push(value());
      space();
      if (source[at] === ",") at += 1;
      else if (source[at] !== close) fail();
    }
    at += 1;
    return items;
  };
  const pad = (n: unknown, size = 2) => String(n).padStart(size, "0");
  const call = (name: string, args: unknown[]): unknown => {
    const short = name.split(".").pop();
    if (short === "Decimal" || short === "UUID") return String(args[0]);
    if (short === "date" && args.length === 3) return `${pad(args[0], 4)}-${pad(args[1])}-${pad(args[2])}`;
    if (short === "datetime" && args.length >= 3) {
      const [y, m, d, h = 0, min = 0, s = 0, micro = 0] = args.filter((a) => typeof a === "number");
      return `${pad(y, 4)}-${pad(m)}-${pad(d)}T${pad(h)}:${pad(min)}:${pad(s)}.${pad(micro, 6)}${args.some((a) => typeof a === "string" && /utc$/i.test(a)) ? "Z" : ""}`;
    }
    if (short === "time") return args.filter((a) => typeof a === "number").map((a) => pad(a)).join(":");
    if (short === "utc" || short === "timezone") return "utc";
    return args.length === 1 ? args[0] : JSON.stringify(args);
  };
  function value(): unknown {
    space();
    const c = source[at] ?? "";
    if (c === "[") return list("]");
    if (c === "(") return list(")");
    if (c === "'" || c === '"') return text();
    if (c === "{") {
      const out: Record<string, unknown> = {};
      at += 1;
      for (space(); source[at] !== "}"; space()) {
        const key = value();
        space();
        if (source[at] !== ":") fail();
        at += 1;
        out[String(key)] = value();
        space();
        if (source[at] === ",") at += 1;
        else if (source[at] !== "}") fail();
      }
      at += 1;
      return out;
    }
    const number = here(NUMBER);
    if (number !== undefined) {
      at += number.length;
      return Number(number.replace(/inf/i, "Infinity").replace(/nan/i, "NaN"));
    }
    const word = here(WORD);
    if (word === undefined) return fail();
    at += word.length;
    if (word === "None") return null;
    if (word === "True") return true;
    if (word === "False") return false;
    space();
    if (source[at] === "(") {
      const args: unknown[] = [];
      at += 1;
      for (space(); source[at] !== ")"; space()) {
        // A keyword argument (`tzinfo=...`) is read for its value.
        at += keyword();
        args.push(value());
        space();
        if (source[at] === ",") at += 1;
        else if (source[at] !== ")") fail();
      }
      at += 1;
      return call(word, args);
    }
    return word;
  }
  try {
    const out = value();
    space();
    return at === source.length ? out : undefined;
  } catch {
    return undefined;
  }
}
