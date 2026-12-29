import vm from "node:vm";

export interface Fence {
  lang: string;
  body: string;
  closed: boolean;
}

/** The fenced code blocks of a reply, with the language word after the opening fence. An unclosed last fence is kept and marked. */
export function fences(text: string): Fence[] {
  const out: Fence[] = [];
  const re = /```([A-Za-z0-9_-]*)[^\n]*\n([\s\S]*?)(?:\n```|$)/g;
  for (let m = re.exec(text); m; m = re.exec(text)) out.push({ lang: (m[1] ?? "").toLowerCase(), body: m[2] ?? "", closed: /\n```\s*$/.test(m[0]) });
  return out;
}

/** Splits text into its top-level JSON values (an array, one object, or several objects one after another). */
export function jsonValues(text: string): { values: unknown[]; error?: string } {
  const values: unknown[] = [];
  let i = 0;
  const n = text.length;
  while (i < n) {
    while (i < n && /[\s,]/.test(text[i]!)) i++;
    if (i >= n) break;
    const open = text[i]!;
    if (open !== "{" && open !== "[") return { values, error: `Unexpected text where JSON should start: ${JSON.stringify(text.slice(i, i + 40))}` };
    let depth = 0;
    let inString = false;
    let j = i;
    for (; j < n; j++) {
      const ch = text[j]!;
      if (inString) {
        if (ch === "\\") j++;
        else if (ch === '"') inString = false;
      } else if (ch === '"') inString = true;
      else if (ch === "{" || ch === "[") depth++;
      else if (ch === "}" || ch === "]") {
        depth--;
        if (depth === 0) break;
      }
    }
    if (depth !== 0) return { values, error: "The JSON ends before it is closed (the reply was probably cut off)." };
    try {
      values.push(JSON.parse(text.slice(i, j + 1)));
    } catch (error) {
      return { values, error: `Not valid JSON: ${error instanceof Error ? error.message : String(error)}`.slice(0, 200) };
    }
    i = j + 1;
  }
  return { values };
}

export interface A2uiReply {
  messages: unknown[];
  /** Why nothing could be read, when nothing could. */
  error?: string;
  /** The reply had words outside the code block. Noted, not a failure. */
  proseOutside: boolean;
  /** The reply was not in a code block at all. */
  unfenced: boolean;
}

/**
 * The A2UI messages in a reply: the JSON code blocks if there are any, else the whole reply, read as an array of
 * messages or as messages one after another. Nothing is repaired: text that is not JSON is an error.
 */
export function parseA2ui(reply: string): A2uiReply {
  const blocks = fences(reply).filter((f) => f.lang === "json" || f.lang === "jsonl" || f.lang === "");
  const unfenced = blocks.length === 0;
  const source = unfenced ? reply.trim() : blocks.map((b) => b.body).join("\n");
  const { values, error } = jsonValues(source);
  const messages = values.flatMap((v) => (Array.isArray(v) ? v : [v]));
  const outside = unfenced ? "" : reply.replace(/```[\s\S]*?(```|$)/g, "").trim();
  return { messages, ...(error ? { error } : messages.length === 0 ? { error: "No JSON messages found in the reply." } : {}), proseOutside: outside.length > 0, unfenced };
}

export interface HtmlReply {
  html: string;
  fenced: boolean;
  fenceClosed: boolean;
  /** Patch edits only: the changes that could not be applied (their search text was not in the page exactly once). */
  patchFailed?: string[];
}

/** True when HTML edits are asked for as search and replace blocks (`BENCH_HTML_EDITS=patch`), not as the whole file again. */
export const htmlPatches = (): boolean => process.env.BENCH_HTML_EDITS === "patch";

const PATCH = /<{5,} SEARCH\r?\n([\s\S]*?)\r?\n?={5,}\r?\n([\s\S]*?)\r?\n?>{5,} REPLACE/g;

/**
 * A page after one reply of search and replace blocks. Each block's search text must be in the page exactly once, as an
 * editor's replace tool requires; a block that is not is left out and named. If any block fails, none is applied, so the
 * page is never half changed.
 */
export function applyHtmlPatches(before: string, reply: string): { html: string; failed: string[]; blocks: number } {
  let html = before;
  const failed: string[] = [];
  let blocks = 0;
  for (const m of reply.matchAll(PATCH)) {
    blocks++;
    const search = m[1] ?? "";
    const count = search ? html.split(search).length - 1 : 0;
    if (count !== 1) failed.push(`Block ${blocks}: its SEARCH text is in the page ${count} times, not once (${JSON.stringify(search.slice(0, 80))}).`);
    else html = html.replace(search, () => m[2] ?? "");
  }
  if (blocks === 0) failed.push("The reply had no SEARCH/REPLACE block.");
  return failed.length ? { html: before, failed, blocks } : { html, failed, blocks };
}

/** The page after a chain of replies: the build's file, then each edit. In patch mode an edit is blocks applied to the page before it, unless it sent a whole file. */
export function htmlAfter(replies: string[]): HtmlReply {
  const last = replies.at(-1) ?? "";
  if (!htmlPatches() || replies.length < 2) return extractHtml(last);
  let page = extractHtml(replies[0]!);
  for (const reply of replies.slice(1)) {
    const whole = extractHtml(reply);
    if (/<!doctype html/i.test(whole.html) && !/<{5,} SEARCH/.test(reply)) page = whole;
    else {
      const next = applyHtmlPatches(page.html, reply);
      page = { html: next.html, fenced: true, fenceClosed: true, ...(next.failed.length ? { patchFailed: next.failed } : {}) };
    }
  }
  return page;
}

/** The HTML file in a reply: the html code block, else everything from `<!doctype` on, else the reply. */
export function extractHtml(reply: string): HtmlReply {
  const block = fences(reply).find((f) => f.lang === "html");
  if (block) return { html: block.body, fenced: true, fenceClosed: block.closed };
  const at = reply.search(/<!doctype html|<html[\s>]/i);
  return { html: at >= 0 ? reply.slice(at) : reply, fenced: false, fenceClosed: false };
}

export interface HtmlCheck {
  complete: boolean;
  hasDoctype: boolean;
  htmlClosed: boolean;
  scriptsBalanced: boolean;
  jsSyntaxErrors: number;
  externalHosts: string[];
  bytes: number;
  /** Patch edits only: how many changes of this step could not be applied. */
  patchFailed?: number;
}

/** Is the file a whole document that parses: a doctype, a closing html tag, balanced scripts, inline scripts that compile. */
export function checkHtml(reply: HtmlReply): HtmlCheck {
  const html = reply.html;
  const open = (html.match(/<script\b/gi) ?? []).length;
  const close = (html.match(/<\/script\b[^>]*>/gi) ?? []).length;
  let errors = 0;
  for (const [, attrs, code] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\b[^>]*>/gi)) {
    if (/\bsrc\s*=/.test(attrs ?? "") || /type\s*=\s*["'](?!module|text\/javascript)/.test(attrs ?? "") || !(code ?? "").trim()) continue;
    try {
      if (/type\s*=\s*["']module/.test(attrs ?? "")) continue;
      new vm.Script(code ?? "");
    } catch {
      errors++;
    }
  }
  const hosts = new Set<string>();
  for (const m of html.matchAll(/(?:src|href)\s*=\s*["'](https?:\/\/[^"']+)["']|@import\s+url\(["']?(https?:\/\/[^)"']+)|import\s*\(?\s*["'](https?:\/\/[^"']+)["']/gi)) {
    try {
      hosts.add(new URL(m[1] ?? m[2] ?? m[3] ?? "").host);
    } catch {
      // not a URL
    }
  }
  const hasDoctype = /<!doctype html/i.test(html);
  const htmlClosed = /<\/html\s*>\s*$/i.test(html.trim());
  const scriptsBalanced = open === close;
  const patchFailed = reply.patchFailed?.length ?? 0;
  return { complete: hasDoctype && htmlClosed && scriptsBalanced && (reply.fenced ? reply.fenceClosed : true) && patchFailed === 0, hasDoctype, htmlClosed, scriptsBalanced, jsSyntaxErrors: errors, externalHosts: [...hosts], bytes: html.length, ...(patchFailed ? { patchFailed } : {}) };
}
