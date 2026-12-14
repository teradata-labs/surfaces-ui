// Splits a stylesheet into parts that load one after the other, cut only between top-level rules: never inside a
// rule, an @media, @container, @layer, @supports or @keyframes block, a string or a comment. Loaded in order, the
// parts are the same stylesheet, so the cascade does not change. The analytics plugin carries the page stylesheet
// this way because Claude's plugin directory holds any file over 256 KiB for a reviewer.

/** Offsets just after each top-level rule or statement (a `}` or `;` at depth 0), in order. */
export function ruleEnds(css) {
  const ends = [];
  let depth = 0;
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === "/" && css[i + 1] === "*") {
      const close = css.indexOf("*/", i + 2);
      if (close < 0) throw new Error("The stylesheet has a comment that never ends.");
      i = close + 1;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < css.length && css[j] !== c) j += css[j] === "\\" ? 2 : 1;
      if (j >= css.length) throw new Error("The stylesheet has a string that never ends.");
      i = j;
    } else if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth < 0) throw new Error("The stylesheet closes a block it never opened.");
      if (depth === 0) ends.push(i + 1);
    } else if (c === ";" && depth === 0) ends.push(i + 1);
  }
  if (depth !== 0) throw new Error("The stylesheet leaves a block open.");
  return ends;
}

/**
 * The stylesheet as `count` parts of about equal size, in order: joined, they are the stylesheet byte for byte.
 * Each cut is the top-level rule boundary nearest an equal share, so the parts grow together and the limit a
 * part must keep is reached only when the whole is `count` times that limit.
 */
export function splitStylesheet(css, count = 2) {
  const ends = ruleEnds(css);
  const cuts = [];
  for (let part = 1; part < count; part++) {
    const target = (css.length * part) / count;
    const after = cuts.at(-1) ?? 0;
    let best;
    for (const end of ends) {
      if (end <= after || end >= css.length) continue;
      if (best === undefined || Math.abs(end - target) < Math.abs(best - target)) best = end;
    }
    if (best === undefined) throw new Error(`The stylesheet has too few rules to split into ${count} parts.`);
    cuts.push(best);
  }
  return [0, ...cuts].map((start, index) => css.slice(start, cuts[index] ?? css.length));
}

/** The files the analytics plugin's artifact-pages skill carries, in the order a page links them. */
export const CARRIED_PARTS = ["surfaces-page-1.css", "surfaces-page-2.css"];
