/** One piece of a line of Markdown: plain words, or words marked bold, italic, code or as a link. */
export interface Mark {
  kind: "text" | "bold" | "italic" | "code" | "link";
  text: string;
  /** Where a link goes. */
  address?: string;
}

/** Which marks to read; the rest stay as written. */
export interface MarksTaken {
  /** `**bold**`, `*italic*` and `` `code` ``. */
  emphasis?: boolean;
  /** `[words](address)`. */
  links?: boolean;
}

/**
 * The marks in some Markdown, in order, read in one pass over each line.
 * It is a scan and not a pattern so that text with many unclosed marks takes no longer than its length.
 */
export function marks(text: string, take: MarksTaken = { emphasis: true, links: true }): Mark[] {
  const out: Mark[] = [];
  const add = (mark: Mark) => {
    const last = out[out.length - 1];
    if (mark.kind === "text" && last?.kind === "text") last.text += mark.text;
    else out.push(mark);
  };
  const lines = text.split("\n");
  lines.forEach((line, n) => {
    scan(line, take, add);
    if (n < lines.length - 1) add({ kind: "text", text: "\n" });
  });
  return out;
}

function scan(line: string, take: MarksTaken, add: (mark: Mark) => void): void {
  // Where each closing mark next is, kept so a line is searched for it once and not once for every opening mark.
  const next = new Map<string, number>();
  const find = (token: string, from: number): number => {
    const known = next.get(token);
    if (known !== undefined && (known === -1 || known >= from)) return known;
    const at = line.indexOf(token, from);
    next.set(token, at);
    return at;
  };
  let stop = -1;
  /** Where an address that starts at `from` ends: the next `)` or space, or the end of the line. */
  const addressEnd = (from: number): number => {
    if (stop >= from) return stop;
    for (stop = from; stop < line.length && line[stop] !== ")" && !/\s/.test(line[stop]!); stop++);
    return stop;
  };
  let at = 0;
  let plain = 0;
  while (at < line.length) {
    const ch = line[at]!;
    let mark: Mark | undefined;
    let end = at;
    if (take.emphasis && (ch === "*" || ch === "_")) {
      const both = line[at + 1] === ch ? find(ch + ch, at + 3) : -1;
      if (both !== -1) {
        mark = { kind: "bold", text: line.slice(at + 2, both) };
        end = both + 2;
      } else {
        const one = find(ch, at + 2);
        if (one !== -1) {
          mark = { kind: "italic", text: line.slice(at + 1, one) };
          end = one + 1;
        }
      }
    } else if (take.emphasis && ch === "`") {
      const close = find("`", at + 1);
      if (close > at + 1) {
        mark = { kind: "code", text: line.slice(at + 1, close) };
        end = close + 1;
      }
    } else if (take.links && ch === "[") {
      const close = find("]", at + 1);
      if (close > at + 1 && line[close + 1] === "(") {
        const last = addressEnd(close + 2);
        if (line[last] === ")") {
          mark = { kind: "link", text: line.slice(at + 1, close), address: line.slice(close + 2, last) };
          end = last + 1;
        }
      }
    }
    if (!mark) {
      at++;
      continue;
    }
    if (at > plain) add({ kind: "text", text: line.slice(plain, at) });
    add(mark);
    at = plain = end;
  }
  if (line.length > plain) add({ kind: "text", text: line.slice(plain) });
}
