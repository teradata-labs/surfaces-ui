import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { BudgetStop, CacheSuspected, Ledger, maxTokensFor } from "./cost.ts";
import { PendingReply } from "./filemodel.ts";
import { type EvalDef, EVALS, wantsProbes, preferredChoices, type StepResult, evalById, regressions, runChecks, stepChecks, stepRequest } from "./evals.ts";
import { checkHtml, htmlAfter, parseA2ui } from "./extract.ts";
import { type Fixtures } from "./fixtures.ts";
import type { Message, Model, ModelReply } from "./gateway.ts";
import { JUDGE_MODEL, judgeMessages, parseJudge } from "./judge.ts";
import { type Exchange, type LiveMode, type LiveSchema, REPO, type Side, buildMessages, editMessages, liveEditMessages, liveMessages, writesHtml } from "./prompts.ts";
import { type ReaderKind, defaultReader, libraryRetryMessage, readReplyLibrary, replayLibrary } from "./reader.ts";
import { type LoadReport, type Retry, htmlRetry, patchRetry, sqlRetry, surfacesRetry } from "./retry.ts";
import { type CallRecord, type LiveResult, type RecordSide, type RenderResult, Store, type Validity, callId, firstId } from "./store.ts";
import { TURNS, type Turn, type TurnMode, callsPerChain, liveTurnsFor, previousTurn, turnIndex, turnsFor } from "./turns.ts";
import { type DataServer, startDataServer } from "./dataserver.ts";
import { launch, loadReport, shoot, startViewer, writeDoc } from "./render.ts";
import { type StaticSite, startStaticSite, writeDataFiles, writePageScripts } from "./staticsite.ts";
import type { Secrets } from "./env.ts";
import { validateReply } from "./validate.ts";
import { joinContinuation } from "./claudecode.ts";
import type { Probe } from "./probe.ts";
import type { Skill } from "./skill.ts";
import type { Surfaces } from "@surfaces-ui/spec";

export const DEFAULT_MODELS = ["claude-sonnet-5-5", "claude-haiku-5-5", "gpt-6-luna"];

export interface Options {
  label: string;
  models: string[];
  sides: RecordSide[];
  evals: string[];
  runs: number[];
  maxTokens: number;
  concurrency: number;
  workRoot: string;
  fixtures: Fixtures;
  liveSchema?: LiveSchema;
  /** Which tables the live track shows and the pages query: the shaped views (default on the holdout sets) or the base tables. */
  liveTables?: LiveMode;
  secrets: Secrets;
  fake: boolean;
  viewerPort: number;
  dataPort: number;
  judgeModel: string;
  /** `build` makes the first call of each chain only (a smoke test); `both` (the default) adds the first edit; `chain` goes on to edit5. */
  turns?: TurnMode;
  /** Make one retry when the first answer is broken (see `retry.ts`); the first answer is kept beside the one that stands. Off by default. */
  retry?: boolean;
  /** A skill added to the system message of the sides it names (build, edits and the retry): see `skill.ts`. Off by default. */
  skill?: Skill;
  /** Docs mode: the Surfaces side's model may call the component-docs tool (`docs.ts`). Off by default; the route must support it. */
  docsTool?: boolean;
  /**
   * How a Surfaces reply is read for the retry rule: given the replies that stand before it and the reply, its validity. The default is
   * this harness's own `replay` (the shipped validator, no forgiveness). The library's forgiving reader and one-retry loop plug in here.
   */
  /** `library` (the default where the checkout has it, else `strict`) reads Surfaces replies with the shipped forgiving reader before judging and drawing them; `strict` is this harness's first reader. */
  reader?: ReaderKind;
  surfacesReader?: (def: EvalDef, earlier: string[], reply: string) => Validity;
  /**
   * The live track's retry rule on a drawn page: given the replies that stand before the reply and the reply, the statements the page ran
   * on Teradata and how many failed. The default draws the page in Chromium against the data server (the live source, or the fixtures
   * under `--fake`).
   */
  liveCheck?: (def: EvalDef, replies: string[], id: string) => Promise<LiveResult | undefined>;
  /** How an HTML page is loaded for the retry rule. The default draws it in Chromium. */
  htmlLoad?: (html: string, id: string) => Promise<LoadReport>;
}

export interface Chain {
  side: RecordSide;
  model: string;
  eval: EvalDef;
  run: number;
}

/** Every chain asked for: a side, model, eval and run; each is a build and an edit. The live track has the evals marked `live` (e5, e6, h4 to h6, g4 to g6). */
export function plan(options: Pick<Options, "models" | "sides" | "evals" | "runs">): Chain[] {
  const chains: Chain[] = [];
  for (const run of options.runs)
    for (const evalId of options.evals) {
      const def = evalById(evalId);
      for (const model of options.models)
        for (const side of options.sides) {
          if (side === "live" && !def.live) continue;
          chains.push({ side, model, eval: def, run });
        }
    }
  return chains;
}

/** The number of model calls a plan makes: one per step of the mode for a page chain, a build and one edit for the live track. Judge calls are extra. */
export const callCount = (chains: Chain[], turns: TurnMode = "both") => chains.reduce((n, c) => n + callsPerChain(turns, c.side === "live"), 0);

/** One conversation: a side, model, eval and run. */
export const chainKey = (c: Chain) => `${c.side}-${c.model}-${c.eval.id}-r${c.run}`;

const slug = (s: string) => s.replace(/[^a-z0-9.-]+/gi, "_");
/** The name of every component a surface holds, one entry per component. */
export const componentNames = (surface: unknown): string[] =>
  Object.values((surface as { components?: Record<string, { component?: unknown }> }).components ?? {}).flatMap((c) => (typeof c?.component === "string" ? [c.component] : []));

/** The page drawn by a reply, and what the package said about it. For the Surfaces side the edit is applied on top of the build. */
export function replay(def: EvalDef, replies: string[], reader: ReaderKind = "strict"): { surfaces: Surfaces; validity: Validity[] } {
  if (reader === "library") {
    // What a developer's app would accept: the shipped reader first. Each reply also records whether the strict reader would have taken it.
    const strict = replay(def, replies, "strict").validity;
    const { surfaces, validity } = replayLibrary(def, replies);
    return { surfaces, validity: validity.map((v, i) => ({ ...v, strictValid: strict[i]?.valid ?? false })) };
  }
  let surfaces: Surfaces = {};
  const validity: Validity[] = [];
  for (const reply of replies) {
    const parsed = parseA2ui(reply);
    if (parsed.error && parsed.messages.length === 0) {
      validity.push({ valid: false, parseError: parsed.error, proseOutside: parsed.proseOutside, unfenced: parsed.unfenced, slips: [] });
      continue;
    }
    const result = validateReply(def.catalog, parsed.messages, surfaces);
    surfaces = result.surfaces;
    validity.push({ valid: result.valid && !parsed.error, slips: result.slips, ...(parsed.error ? { parseError: parsed.error } : {}), proseOutside: parsed.proseOutside, unfenced: parsed.unfenced });
  }
  return { surfaces, validity };
}

export class Bench {
  stop: string | undefined;
  /** Set when the judge phase was skipped because the judge could not be reached. */
  judgeSkipped: string | undefined;
  readonly options: Options;
  readonly model: Model;
  readonly ledger: Ledger;
  readonly store: Store;
  readonly log: (line: string) => void;
  /** Answers the judge's calls. The same as `model` unless the route that made the pages cannot reach the judge (headless Claude Code has no Gemini). */
  readonly judger: Model;
  constructor(options: Options, model: Model, ledger: Ledger, store: Store, log: (line: string) => void = console.log, judger?: Model) {
    this.options = options;
    this.judger = judger ?? model;
    this.model = model;
    this.ledger = ledger;
    this.store = store;
    this.log = log;
  }

  get work() {
    return path.join(this.options.workRoot, this.options.label);
  }
  private rawPath = (id: string) => path.join(this.work, "raw", `${slug(id)}.txt`);
  private readRaw = (record: CallRecord | undefined) => (record?.rawFile ? readFileSync(path.join(this.work, record.rawFile), "utf8") : undefined);

  /** What the earlier steps of this record's chain showed: for each, which of its checks passed. */
  private history(record: CallRecord): StepResult[] {
    const out: StepResult[] = [];
    for (const turn of turnsFor("chain")) {
      if (turnIndex(turn) >= turnIndex(record.turn)) break;
      const before = this.store.get(callId(record.side, record.model, record.eval, turn, record.run));
      if (before?.render) out.push({ turn, checks: before.render.checks.map((c) => ({ id: c.id, pass: c.pass })) });
    }
    return out;
  }

  /** One model call and its record. Returns undefined when the run must stop (budget, cache copy). */
  private async callOnce(chain: Chain, turn: Turn, messages: Message[]): Promise<CallRecord | undefined> {
    const id = callId(chain.side, chain.model, chain.eval.id, turn, chain.run);
    const done = this.store.get(id);
    if (done?.status === "ok") return done;
    if (this.stop) return undefined;
    const maxTokens = maxTokensFor(this.options.maxTokens, chain.run);
    const base = { id, side: chain.side, model: chain.model, eval: chain.eval.id, turn, run: chain.run, maxTokens, at: new Date().toISOString() };
    let reply: ModelReply;
    try {
      reply = await this.model.call({ id, kind: chain.side === "live" ? "live" : turn === "build" ? "build" : "edit", model: chain.model, messages, maxTokens, meta: { side: chain.side, eval: chain.eval.id, turn, chain: chainKey(chain), ...(this.options.docsTool && (chain.side === "surfaces" || chain.side === "elements") ? { docs: true } : {}) } });
    } catch (error) {
      // The file route: the conversation is written and waits for its reply. This chain stops here; the others go on.
      if (error instanceof PendingReply) {
        this.log(`  ${error.message}`);
        return undefined;
      }
      if (error instanceof BudgetStop || error instanceof CacheSuspected) {
        this.stop = error.message;
        this.log(`STOP: ${error.message}`);
        return undefined;
      }
      const message = error instanceof Error ? error.message : String(error);
      this.log(`  ${id}: error: ${message.slice(0, 160)}`);
      const record: CallRecord = { ...base, status: "error", error: message.slice(0, 400) };
      this.store.put(record);
      return record;
    }
    const file = path.join("raw", `${slug(id)}.txt`);
    mkdirSync(path.dirname(this.rawPath(id)), { recursive: true });
    writeFileSync(this.rawPath(id), reply.text);
    const record: CallRecord = { ...base, status: "ok", usage: reply.usage, usd: reply.usd, costSource: reply.costSource, seconds: reply.seconds, answeredBy: reply.answeredBy, finish: reply.finish, attempts: reply.attempts, rawFile: file, ...(reply.continued ? { continued: reply.continued } : {}), ...(reply.overhead?.length ? { overhead: reply.overhead } : {}), ...(reply.docs ? { docs: reply.docs } : {}) };
    this.store.put(record);
    this.log(`  ${id}: ${reply.usage.output} out, ${reply.seconds.toFixed(1)} s, $${(reply.usd ?? 0).toFixed(3)}`);
    return record;
  }

  /**
   * The replies to replay for a chain's standing records, in order, and where each record's own reply sits in that list.
   * A step retried because its page ran SQL Teradata refused (`sql-error`) had a valid first answer that was drawn, and the
   * model's retry may send only the components it corrected, so the page that stands is the retry applied on top of the first
   * answer. A step retried because its first answer was invalid (or for another reason) stands on its own, as before.
   */
  private sequence(records: (CallRecord | undefined)[]): { replies: string[]; at: number[] } {
    const replies: string[] = [];
    const at: number[] = [];
    for (const r of records) {
      const first = r?.retry?.happened && !r.retry.error && r.retry.trigger === "sql-error" && !writesHtml(r.side) ? this.readRaw(this.store.get(firstId(r.id))) : undefined;
      if (first !== undefined) replies.push(first);
      at.push(replies.length);
      replies.push(this.readRaw(r) ?? "");
    }
    return { replies, at };
  }

  private setValidity(chain: Chain, records: (CallRecord | undefined)[]) {
    const ok = records.filter((r): r is CallRecord => !!r && r.status === "ok");
    if (ok.length === 0) return;
    if (writesHtml(chain.side)) {
      for (const [at, r] of ok.entries()) {
        r.validity = { valid: false, html: undefined };
        const html = htmlAfter(ok.slice(0, at + 1).map((x) => this.readRaw(x) ?? ""));
        const check = checkHtml(html);
        r.validity = { valid: check.complete && check.jsSyntaxErrors === 0, html: check };
        this.store.put(r);
      }
      return;
    }
    const { replies, at } = this.sequence(ok);
    const { validity } = replay(chain.eval, replies, this.reader);
    ok.forEach((r, i) => {
      r.validity = validity[at[i]!]!;
      this.store.put(r);
    });
  }

  /** The validity of a reply as a first answer, after the replies that stand before it. */
  private firstValidity(chain: Chain, earlier: string[], reply: string): Validity {
    if (writesHtml(chain.side)) {
      const check = checkHtml(htmlAfter([...earlier, reply]));
      return { valid: check.complete && check.jsSyntaxErrors === 0, html: check };
    }
    if (this.options.surfacesReader) return this.options.surfacesReader(chain.eval, earlier, reply);
    return replay(chain.eval, [...earlier, reply], this.reader).validity.at(-1)!;
  }

  private get reader(): ReaderKind {
    return this.options.reader ?? defaultReader();
  }

  /**
   * A Surfaces first answer and whether it is retried. With the library reader the message is what the shipped repair loop sends
   * (`withRepair`: its request text, the repairs it made, the problems that remain); with the strict reader it is this harness's
   * own wording (`surfacesRetry`).
   */
  private firstSurfaces(chain: Chain, earlier: string[], reply: string): { validity: Validity; trigger: Retry | undefined } {
    if (this.options.surfacesReader || this.reader === "strict") {
      const validity = this.firstValidity(chain, earlier, reply);
      return { validity, trigger: surfacesRetry(validity) };
    }
    const read = readReplyLibrary(chain.eval.catalog, reply, replayLibrary(chain.eval, earlier).surfaces);
    const strictValid = replay(chain.eval, [...earlier, reply], "strict").validity.at(-1)!.valid;
    const validity = { ...read.validity, strictValid };
    if (validity.valid) return { validity, trigger: undefined };
    const first = read.problems[0]?.message ?? "The reply did not make a surface.";
    return { validity, trigger: { trigger: "validation", reason: first.slice(0, 140), message: libraryRetryMessage(read) } };
  }

  private loadSite: { site: StaticSite; root: string; browser: Awaited<ReturnType<typeof launch>> } | undefined;
  private defaultHtmlLoad = async (html: string, id: string): Promise<LoadReport> => {
    if (!this.loadSite) {
      const root = path.join(this.work, "html-first");
      writeDataFiles(root, this.options.fixtures);
      if (this.options.sides.includes("elements")) writePageScripts(root, REPO);
      this.loadSite = { root, site: await startStaticSite(root), browser: await launch() };
    }
    const name = `${slug(id)}.html`;
    writeFileSync(path.join(this.loadSite.root, name), html);
    return loadReport(this.loadSite.browser, `${this.loadSite.site.url}/${encodeURIComponent(name)}`);
  };

  private liveSite: { server: DataServer; viewer: Awaited<ReturnType<typeof startViewer>>; browser: Awaited<ReturnType<typeof launch>>; docs: string } | undefined;
  private liveTurn: Promise<unknown> = Promise.resolve();

  /** Draws a live page against Teradata (the fixtures under `--fake`) and returns what it ran; one at a time, as they share the server's list of statements. */
  private defaultLiveCheck = async (def: EvalDef, replies: string[], id: string): Promise<LiveResult | undefined> => {
    const { surfaces } = replay(def, replies, this.reader);
    const surface = Object.values(surfaces)[0];
    if (!surface) return undefined;
    const run = async (): Promise<LiveResult> => {
      if (!this.liveSite) {
        const docs = path.join(this.work, "live-try-docs");
        mkdirSync(docs, { recursive: true });
        const server = await startDataServer({ fixtures: this.options.fixtures, workDir: path.join(this.work, "live-try"), port: this.options.dataPort, ...(this.options.fake ? { fakeLive: true } : { live: this.options.secrets, ...(this.options.liveTables ? { liveTables: this.options.liveTables } : {}) }) });
        this.liveSite = { server, viewer: await startViewer(docs, this.options.viewerPort), browser: await launch(), docs };
      }
      const { server, browser, docs } = this.liveSite;
      const name = `${slug(id)}~try`;
      writeDoc(docs, name, surface);
      const before = server.statements.length;
      await loadReport(browser, `http://127.0.0.1:${this.options.viewerPort}/?doc=${encodeURIComponent(name)}&server=${encodeURIComponent(server.url)}&catalog=${def.catalog}`);
      return liveStats(server.statements.slice(before));
    };
    const turn = this.liveTurn.then(run, run);
    this.liveTurn = turn.catch(() => undefined);
    return turn;
  };

  /** The retry reason for a live page that read fine: it is drawn, and the statements it ran that Teradata refused are quoted. */
  private async liveRetry(chain: Chain, replies: string[], id: string): Promise<Retry | undefined> {
    const live = await (this.options.liveCheck ?? this.defaultLiveCheck)(chain.eval, replies, id);
    return live ? sqlRetry(live) : undefined;
  }

  /**
   * One retry, at most, when the first answer is broken by the side's rule: Surfaces fails validation, HTML throws, logs a
   * console error as it loads, or draws blank. The conversation goes on: the first reply, then the message, then the model's answer.
   * The record becomes the answer after the retry (cost and time added on top) and the first answer is kept as `<id>~first`.
   * A budget stop leaves the record unconsidered, so a resumed run tries again.
   */
  private async maybeRetry(chain: Chain, turn: Turn, messages: Message[], record: CallRecord, earlier: string[]): Promise<CallRecord | undefined> {
    if (!this.options.retry || record.retry || record.status !== "ok" || record.firstOf) return record;
    const reply = this.readRaw(record) ?? "";
    const surfaces = writesHtml(chain.side) ? undefined : this.firstSurfaces(chain, earlier, reply);
    const firstValidity = surfaces?.validity ?? this.firstValidity(chain, earlier, reply);
    const page = surfaces ? undefined : htmlAfter([...earlier, reply]);
    // The live track is read as the Surfaces side is; a page that reads fine is then drawn against Teradata, and statements it ran that failed are a second reason.
    const trigger: Retry | undefined = surfaces ? (surfaces.trigger ?? (chain.side === "live" ? await this.liveRetry(chain, [...earlier, reply], record.id) : undefined)) : (patchRetry(page!.patchFailed) ?? htmlRetry(await (this.options.htmlLoad ?? this.defaultHtmlLoad)(page!.html, record.id)));
    if (!trigger) {
      record.retry = { happened: false };
      this.store.put(record);
      return record;
    }
    if (this.stop) return record;
    let again: ModelReply;
    try {
      again = await this.model.call({ id: `${record.id}~retry`, kind: turn === "build" ? "build" : "edit", model: chain.model, messages: [...messages, { role: "assistant", content: reply }, { role: "user", content: trigger.message }], maxTokens: record.maxTokens, meta: { side: chain.side, eval: chain.eval.id, turn, chain: chainKey(chain), ...(this.options.docsTool && (chain.side === "surfaces" || chain.side === "elements") ? { docs: true } : {}) } });
    } catch (error) {
      if (error instanceof PendingReply) {
        this.log(`  ${error.message}`);
        return undefined;
      }
      if (error instanceof BudgetStop || error instanceof CacheSuspected) {
        this.stop = error.message;
        this.log(`STOP: ${error.message}`);
        return record;
      }
      record.retry = { happened: true, trigger: trigger.trigger, reason: trigger.reason, message: trigger.message, error: (error instanceof Error ? error.message : String(error)).slice(0, 300) };
      this.store.put(record);
      return record;
    }
    // The first answer, as a record of its own, drawn and checked like any page.
    const shadowFile = path.join("raw", `${slug(firstId(record.id))}.txt`);
    mkdirSync(path.dirname(this.rawPath(record.id)), { recursive: true });
    writeFileSync(path.join(this.work, shadowFile), reply);
    const { retry: _r, render: _d, judge: _j, ...rest } = record;
    this.store.put({ ...rest, id: firstId(record.id), firstOf: record.id, rawFile: shadowFile, validity: firstValidity });
    // The record now holds the answer that stands, with the retry's cost and time on top.
    writeFileSync(this.rawPath(record.id), again.text);
    const sum = (a: number | undefined, b: number | undefined) => (a === undefined || b === undefined ? undefined : a + b);
    const usd = sum(record.usd, again.usd);
    const prior = record.usage!;
    const stood: CallRecord = {
      ...rest,
      usage: { input: prior.input + again.usage.input, output: prior.output + again.usage.output, cacheRead: prior.cacheRead + again.usage.cacheRead, cacheWrite: prior.cacheWrite + again.usage.cacheWrite },
      seconds: (record.seconds ?? 0) + again.seconds,
      finish: again.finish,
      answeredBy: again.answeredBy,
      retry: { happened: true, trigger: trigger.trigger, reason: trigger.reason, message: trigger.message, ...(again.usd !== undefined ? { usd: again.usd } : {}), seconds: again.seconds, usage: again.usage },
    };
    if (usd !== undefined) stood.usd = usd;
    else delete stood.usd;
    delete stood.validity;
    this.store.put(stood);
    this.log(`  ${record.id}: retried (${trigger.trigger}: ${trigger.reason.slice(0, 80)}), +$${(again.usd ?? 0).toFixed(3)}, +${again.seconds.toFixed(1)} s`);
    return stood;
  }

  /** What the conversation holds for this step: the reply that stands, with the retry exchange when there was one. */
  private stepReply(record: CallRecord): string | Exchange {
    const final = this.readRaw(record) ?? "";
    if (!record.retry?.happened || !record.retry.message || record.retry.error) return final;
    const first = this.readRaw(this.store.get(firstId(record.id)));
    return first === undefined ? final : { first, message: record.retry.message, final };
  }

  /** Phase 1: the model calls. Resumable: a call already made is not made again. */
  async generate(): Promise<void> {
    const chains = plan(this.options);
    this.log(`${chains.length} chains, ${callCount(chains, this.options.turns)} model calls planned. Spent so far: $${this.ledger.spent.toFixed(2)} of $${this.ledger.ceiling.toFixed(2)}.`);
    let next = 0;
    const worker = async () => {
      while (next < chains.length && !this.stop) {
        const chain = chains[next++]!;
        const steps = chain.side === "live" ? liveTurnsFor(this.options.turns ?? "both") : turnsFor(this.options.turns ?? "both");
        const records: CallRecord[] = [];
        const replies: (string | Exchange)[] = [];
        const finalReplies: string[] = [];
        for (const turn of steps) {
          const live = chain.side === "live";
          const messages = turn === "build" ? (live ? liveMessages(chain.eval, this.options.liveSchema ?? emptyLive, undefined, this.options.liveTables) : buildMessages(chain.side as Side, chain.eval, this.options.fixtures, undefined, this.options.skill)) : live ? liveEditMessages(chain.eval, this.options.liveSchema ?? emptyLive, this.options.fixtures, replies, turn, undefined, this.options.liveTables) : editMessages(chain.side as Side, chain.eval, this.options.fixtures, replies, turn, undefined, this.options.skill);
          let record = await this.callOnce(chain, turn, messages);
          if (record) record = await this.maybeRetry(chain, turn, messages, record, finalReplies);
          // A budget stop, or a call that failed at the gateway: the chain cannot go on, since each step needs the reply before it.
          if (!record) break;
          records.push(record);
          if (record.status !== "ok") break;
          replies.push(this.stepReply(record));
          finalReplies.push(...this.sequence([record]).replies);
        }
        this.setValidity(chain, records);
        // A chain that has made all of its steps no longer needs its sessions; a shorter mode keeps them so the chain can be extended later.
        if (records.length === steps.length && records.every((r) => r.status === "ok") && steps.at(-1) === (chain.side === "live" ? "edit" : "edit5")) this.model.endChain?.(chainKey(chain));
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, this.options.concurrency) }, worker));
    if (this.liveSite) {
      await this.liveSite.browser.close().catch(() => undefined);
      await this.liveSite.viewer.close().catch(() => undefined);
      await this.liveSite.server.close().catch(() => undefined);
      this.liveSite = undefined;
    }
    // The browser and file server the retry rule loads HTML first answers in: left open, they kept the process from exiting.
    if (this.loadSite) {
      await this.loadSite.browser.close().catch(() => undefined);
      await this.loadSite.site.close().catch(() => undefined);
      this.loadSite = undefined;
    }
  }

  /** Phase 2: draw every page that has not been drawn, photograph it, run axe and the required-element checks. */
  async render(): Promise<void> {
    // Earliest step first: a step's regressions are counted against what the steps before it showed.
    const wanted = this.store.calls.filter((c) => c.status === "ok" && !c.render && this.options.sides.includes(c.side) && this.options.models.includes(c.model) && this.options.evals.includes(c.eval)).sort((a, b) => turnIndex(a.turn) - turnIndex(b.turn));
    if (wanted.length === 0) return this.log("Nothing to draw.");
    const docs = path.join(this.work, "docs");
    const shots = path.join(this.work, "shots");
    mkdirSync(docs, { recursive: true });
    const needsData = wanted.some((c) => !writesHtml(c.side));
    const server: DataServer | undefined = needsData ? await startDataServer({ fixtures: this.options.fixtures, workDir: this.work, port: this.options.dataPort, ...(this.options.fake ? { fakeLive: true } : wanted.some((c) => c.side === "live") ? { live: this.options.secrets, ...(this.options.liveTables ? { liveTables: this.options.liveTables } : {}) } : {}) }) : undefined;
    const viewer = needsData ? await startViewer(docs, this.options.viewerPort) : undefined;
    const htmlRoot = path.join(this.work, "html");
    let site: StaticSite | undefined;
    if (wanted.some((c) => writesHtml(c.side))) {
      writeDataFiles(htmlRoot, this.options.fixtures);
      if (wanted.some((c) => c.side === "elements")) writePageScripts(htmlRoot, REPO);
      site = await startStaticSite(htmlRoot);
    }
    const browser = await launch();
    try {
      for (const record of wanted) {
        const def = evalById(record.eval);
        // The page's own reply is the record's (a first answer kept beside a retry is drawn from its own file); the steps before it are the ones that stand.
        const chainReplies = (turn: Turn) => (turn === record.turn ? this.readRaw(record) : this.readRaw(this.store.get(callId(record.side, record.model, record.eval, turn, record.run))));
        let url: string;
        let source: string;
        let placed: string[] | undefined;
        if (writesHtml(record.side)) {
          const html = htmlAfter(TURNS.slice(0, turnIndex(record.turn) + 1).map((t) => chainReplies(t) ?? "")).html;
          const file = path.join(htmlRoot, `${slug(record.id)}.html`);
          mkdirSync(path.dirname(file), { recursive: true });
          writeFileSync(file, html);
          url = `${site!.url}/${encodeURIComponent(path.basename(file))}`;
          source = html;
        } else {
          // The page at this step: every reply up to it applied in order, as a developer's host would keep it.
          const standing = turnsFor("chain").slice(0, turnIndex(record.turn) + 1).map((t) => (t === record.turn ? record : this.store.get(callId(record.side, record.model, record.eval, t, record.run))));
          const { replies } = this.sequence(standing);
          const { surfaces } = replay(def, replies, this.reader);
          const surface = Object.values(surfaces)[0];
          source = replies[replies.length - 1] ?? "";
          if (!surface) {
            record.render = { rendered: false, consoleErrors: 0, failedRequests: 0, notices: [], alerts: ["No surface could be built from the reply."], axeRules: 0, axeNodes: 0, axeSerious: 0, checks: runChecks(stepChecks(def, record.turn), (await import("./probe.ts")).emptyProbe(), { fixtures: this.options.fixtures }), regressions: regressions(def, record.turn, (await import("./probe.ts")).emptyProbe(), { fixtures: this.options.fixtures }, this.history(record)), overflowX: false, height: 0, probe: null };
            this.store.put(record);
            continue;
          }
          writeDoc(docs, record.id, surface);
          placed = componentNames(surface);
          url = `http://127.0.0.1:${this.options.viewerPort}/?doc=${encodeURIComponent(record.id)}&server=${encodeURIComponent(server!.url)}&catalog=${def.catalog}`;
        }
        const statementsBefore = server?.statements.length ?? 0;
        const started = Date.now();
        const page = await shoot(browser, { url, out: path.join(shots, `${slug(record.id)}.jpg`), ...wantsProbes(def), prefer: preferredChoices(def, this.options.fixtures) });
        const prior = previousTurn(record.turn);
        const before = prior ? (this.store.get(callId(record.side, record.model, record.eval, prior, record.run))?.render?.probe as import("./probe.ts").Probe | undefined) : undefined;
        const checks = runChecks(stepChecks(def, record.turn), page.probe, { fixtures: this.options.fixtures, ...(before ? { before } : {}), ...(placed ? { components: placed } : {}) });
        const regress = regressions(def, record.turn, page.probe, { fixtures: this.options.fixtures }, this.history(record));
        const render: RenderResult = {
          rendered: page.rendered,
          ...(page.screenshot ? { screenshot: path.relative(this.work, page.screenshot) } : {}),
          consoleErrors: page.consoleErrors.length,
          failedRequests: page.failedRequests.length,
          notices: page.notices,
          alerts: page.alerts,
          axeRules: page.axe.length,
          axeNodes: page.axe.reduce((n, a) => n + a.nodes, 0),
          axeSerious: page.axe.filter((a) => a.impact === "serious" || a.impact === "critical").length,
          checks,
          regressions: regress,
          overflowX: page.probe.overflowX,
          height: page.height,
          probe: page.probe,
          ...(placed ? { components: placed } : {}),
        };
        record.render = render;
        if (record.side === "live" && server) {
          record.live = { ...liveStats(server.statements.slice(statementsBefore)), ...(this.options.liveTables ? { tables: this.options.liveTables } : {}) };
        }
        this.store.put(record);
        this.log(`  drew ${record.id}: ${checks.filter((c) => c.pass).length}/${checks.length} checks, axe ${render.axeRules}, ${((Date.now() - started) / 1000).toFixed(1)} s`);
      }
    } finally {
      await browser.close();
      await viewer?.close();
      await site?.close();
      await server?.close();
    }
  }

  /**
   * Repairs replies that reached the output limit under headless Claude Code, which continued them and returned only the last
   * piece: the pieces are joined again from the chain's session transcript (`transcript(chainKey)` returns it), the reply file
   * is rewritten, and the page's drawing, checks and validity are cleared to be made again (`--phase render`). No model call.
   */
  recover(transcript: (chain: string) => string | undefined): string[] {
    const fixed: string[] = [];
    const chains = new Map<string, CallRecord[]>();
    for (const c of this.store.calls) if (c.status === "ok" && c.usage && c.usage.output > c.maxTokens && !c.continued && c.rawFile) chains.set(`${c.side}-${c.model}-${c.eval}-r${c.run}`, [...(chains.get(`${c.side}-${c.model}-${c.eval}-r${c.run}`) ?? []), c]);
    for (const [key, records] of chains) {
      const jsonl = transcript(key);
      if (!jsonl) continue;
      for (const record of records) {
        const joined = joinContinuation(jsonl, turnIndex(record.turn));
        if (!joined || joined.pieces < 2) continue;
        writeFileSync(path.join(this.work, record.rawFile!), joined.text);
        record.continued = joined.pieces - 1;
        delete record.render;
        delete record.judge;
        this.store.put(record);
        fixed.push(record.id);
      }
      const first = records[0]!;
      this.setValidity({ side: first.side, model: first.model, eval: evalById(first.eval), run: first.run }, turnsFor("chain").map((t) => this.store.get(callId(first.side, first.model, first.eval, t, first.run))).filter((r): r is CallRecord => !!r));
    }
    return fixed;
  }

  /**
   * Re-runs every stored page's required-element checks and regressions with the checks as they are now, from the probes
   * stored with each page: no model call and no drawing. A page whose probe is missing is left as it was. Returns what
   * changed, as `id: check now pass/fail (was ...)`, so a corrected check can be told from a corrected page.
   */
  recheck(): { id: string; changes: string[] }[] {
    const changed: { id: string; changes: string[] }[] = [];
    // Validity is read again from the replies, as a chain's page is built (a retry after a valid first answer stands on top of it).
    const chains = new Map<string, CallRecord[]>();
    for (const c of this.store.calls) if (c.status === "ok" && !c.firstOf && !writesHtml(c.side) && this.options.sides.includes(c.side) && this.options.models.includes(c.model) && this.options.evals.includes(c.eval) && c.rawFile) chains.set(`${c.side}-${c.model}-${c.eval}-r${c.run}`, [...(chains.get(`${c.side}-${c.model}-${c.eval}-r${c.run}`) ?? []), c]);
    for (const records of chains.values()) {
      const first = records[0]!;
      const was = new Map(records.map((r) => [r.id, r.validity?.valid]));
      this.setValidity({ side: first.side, model: first.model, eval: evalById(first.eval), run: first.run }, turnsFor("chain").map((t) => records.find((r) => r.turn === t)));
      for (const r of records) if (was.get(r.id) !== r.validity?.valid) changed.push({ id: r.id, changes: [`valid: ${was.get(r.id)} -> ${r.validity?.valid}`] });
    }
    const wanted = this.store.calls.filter((c) => c.status === "ok" && c.render?.probe && this.options.sides.includes(c.side) && this.options.models.includes(c.model) && this.options.evals.includes(c.eval)).sort((a, b) => turnIndex(a.turn) - turnIndex(b.turn));
    for (const record of wanted) {
      const render = record.render!;
      const def = evalById(record.eval);
      const probe = render.probe as Probe;
      const prior = previousTurn(record.turn);
      const before = prior ? (this.store.get(callId(record.side, record.model, record.eval, prior, record.run))?.render?.probe as Probe | undefined) : undefined;
      const checks = runChecks(stepChecks(def, record.turn), probe, { fixtures: this.options.fixtures, ...(before ? { before } : {}), ...(render.components ? { components: render.components } : {}) });
      const regress = regressions(def, record.turn, probe, { fixtures: this.options.fixtures }, this.history(record));
      const changes = checks.flatMap((c) => {
        const was = render.checks.find((x) => x.id === c.id);
        return !was ? [`${c.id}: new, ${c.pass ? "pass" : "fail"}`] : was.pass !== c.pass ? [`${c.id}: ${was.pass ? "pass" : "fail"} -> ${c.pass ? "pass" : "fail"}`] : [];
      });
      if ((render.regressions?.count ?? 0) !== regress.count) changes.push(`regressions: ${render.regressions?.count ?? 0} -> ${regress.count}`);
      render.checks = checks;
      render.regressions = regress;
      this.store.put(record);
      if (changes.length) changed.push({ id: record.id, changes });
    }
    return changed;
  }

  /** Phase 3: the judge, from a different vendor than any model under test, with a fixed rubric, the screenshot and the source. */
  async judge(): Promise<void> {
    // A chain is judged at its last step only (edit5), to keep the cost down; in the other modes every page is.
    const chained = this.options.turns === "chain";
    const wanted = this.store.calls.filter((c) => c.status === "ok" && !c.firstOf && c.render && !c.judge && this.options.sides.includes(c.side) && this.options.models.includes(c.model) && this.options.evals.includes(c.eval) && (chained ? c.side === "live" || c.turn === "edit5" : turnIndex(c.turn) <= 1));
    this.log(`${wanted.length} pages to judge with ${this.options.judgeModel}.`);
    let judged = 0;
    for (const record of wanted) {
      if (this.stop) return;
      const def = evalById(record.eval);
      const raw = this.readRaw(record) ?? "";
      const source = writesHtml(record.side) ? htmlAfter([...TURNS.slice(0, turnIndex(record.turn)).map((t) => this.readRaw(this.store.get(callId(record.side, record.model, record.eval, t, record.run))) ?? ""), raw]).html : raw;
      const screenshot = record.render?.screenshot ? path.join(this.work, record.render.screenshot) : undefined;
      const id = `judge-${record.id}`;
      try {
        const reply = await this.judger.call({ id, kind: "judge", model: this.options.judgeModel, maxTokens: 1500, messages: judgeMessages({ def, turn: record.turn === "build" ? "build" : "edit", request: turnRequests(def, record.turn, this.options.fixtures), source, ...(screenshot && record.render?.rendered ? { screenshotFile: screenshot } : {}), fixtures: this.options.fixtures }) });
        try {
          const judged = parseJudge(reply.text);
          record.judge = { model: this.options.judgeModel, ...judged, ...(reply.usd !== undefined ? { usd: reply.usd } : {}) };
        } catch (error) {
          record.judge = { model: this.options.judgeModel, scores: {}, overall: 0, summary: "", error: error instanceof Error ? error.message : String(error), ...(reply.usd !== undefined ? { usd: reply.usd } : {}) };
        }
        this.store.put(record);
        judged++;
      } catch (error) {
        if (error instanceof BudgetStop || error instanceof CacheSuspected) {
          this.stop = error.message;
          this.log(`STOP: ${error.message}`);
          return;
        }
        const message = error instanceof Error ? error.message : String(error);
        this.log(`  ${id}: error: ${message.slice(0, 160)}`);
        // The judge cannot be reached (its route is down): leave every page unjudged, say so, and do not use another judge.
        if (judged === 0) {
          this.log(`Judge skipped: ${this.options.judgeModel} could not be reached (${message.slice(0, 120)}). ${wanted.length} pages are left unjudged; run \`--phase judge\` once it is back. No other model is used as the judge.`);
          this.judgeSkipped = message;
          return;
        }
      }
    }
  }
}

/** Every follow-up request that led to a page, numbered, for the judge. */
export function turnRequests(def: EvalDef, turn: Turn, fixtures: Fixtures): string {
  const at = turnIndex(turn);
  if (at <= 1) return stepRequest(def, "edit", fixtures);
  return turnsFor("chain").slice(1, at + 1).map((t, i) => `${i + 1}. ${stepRequest(def, t, fixtures)}`).join("\n");
}

const emptyLive: LiveSchema = { loyalty: [], telco: [] };

/** What a live page ran: the statements that were its own queries (not the engine's catalog lookups), how many Teradata refused, and why. */
export function liveStats(statements: { sql: string; ms: number; error?: string }[]): LiveResult {
  const ran = statements.filter((s) => s.ms >= 0);
  const isCatalog = (s: { sql: string }) => /\bdbc\.|\bsys_calendar\b|information_schema/i.test(s.sql) || /^\s*(SET|SELECT\s+(CURRENT|SESSION))/i.test(s.sql);
  const queries = ran.filter((s) => !isCatalog(s));
  return { statements: queries.length, failed: queries.filter((s) => s.error).length, errors: [...new Set(queries.filter((s) => s.error).map((s) => s.error!))].slice(0, 6), sqlMs: queries.reduce((n, s) => n + s.ms, 0), catalog: ran.length - queries.length };
}
export const ALL_EVAL_IDS = EVALS.map((e) => e.id);
export { JUDGE_MODEL };
