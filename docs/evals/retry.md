# Retry with live models

What happens in the chat when a tool call fails, a person presses Retry, and the call then works. This page says what is being tested, how to run it and how to read the report. It has not yet been run on a real model: a scripted model passes it in every test run, and no live results are recorded here yet.

The harness is in [`apps/recipes/src/retry-eval`](../../apps/recipes/src/retry-eval): `run.ts` (one run, and the report), `retry.test.ts` (the scripted model, run by `pnpm test` and CI) and `retry.live.test.ts` (real models, run only by `pnpm eval:retry`).

## What is being tested

A failed step can be retried after the reply has ended. When it is, the chat should show that the work is not finished yet, not that it failed. A rerun replaces the failed line as "Attempt 2", and when the rerun changes the answer, the answer is corrected where it stands, with "Updated" under it and the earlier wording kept behind it. It should not end with a second, contradicting conclusion under the first. How that is drawn is in [agent-integration.md](../agent-integration.md) ("A conclusion that changes is rewritten, not followed by another").

The drawing has tests. What only a real model can show is whether it plays its part:

1. **Is Retry offered?** A failure whose message reads as passing (a timeout, a busy or unavailable service, a dropped connection: `transientError`) is marked `retryable`. A tool can also say so itself.
2. **Does the rerun take the failed row?** `toolCallingAgent` (Claude, OpenAI-compatible APIs, local models) runs the same call again under the same id, so the row becomes attempt 2 whatever the model does. Loom makes a new call with a new id, so the row is only replaced when the model calls the same tool with the same input.
3. **Does the model correct its conclusion in place?** After the rerun, the model is told what changed and given `revise_answer` (`find`, `replace`, `reason`). The test is whether it calls it, and whether `find` is words it actually wrote, so the chat can find them.
4. **Does it also write a second conclusion?** Any words the Retry turn adds beside its edits are counted. A model that corrects in place and adds nothing reads best.

## What a run does

The model is a data analyst asked: "Why did revenue fall last quarter? Check the order counts and whether prices changed, then answer in two or three sentences."

It has two tools, whose figures are written for the eval and not queried:

| Tool | Answers |
|---|---|
| `count_orders` | 4,120 orders last quarter, 5,310 the quarter before |
| `check_prices` | The first call fails with "The query timed out after 30 seconds."; every later call returns a 0.3% average change, "Prices held steady." |

So the first answer should say orders fell and that prices could not be checked. Retry is then pressed on the failed `check_prices` row, sent exactly as the chat sends it (`SendRequest.control` with `about`, the step in words, and `resume`). Once prices are known to be steady, the sentence about prices not being checked is out of date, and the model should rewrite it.

Every event goes through the chat's own reducer (`reduceThread`), so what is measured is what a person would see.

## Running it

It spends money on a paid model (cents a run on Claude) and needs a key, so CI never runs it. From the repository root, on a machine whose key you are allowed to use:

```bash
pnpm install && pnpm build
pnpm eval:retry
```

Set the variables for each backend to try; every one that is set runs:

| Backend | Variables |
|---|---|
| Claude | `ANTHROPIC_API_KEY`; `ANTHROPIC_MODEL` (default `claude-sonnet-5-5`). Effort is "low". |
| An OpenAI-compatible API | `OPENAI_API_KEY` and `OPENAI_MODEL`; `OPENAI_BASE_URL` for anything but OpenAI |
| A local model (Ollama, LM Studio, vLLM) | `SURFACES_LOCAL_MODEL_URL` (such as `http://localhost:11434/v1`) and `SURFACES_LOCAL_MODEL`, one that calls tools |
| Loom | `SURFACES_TEST_LOOM_URL`; `SURFACES_TEST_LOOM_TOKEN`, `SURFACES_TEST_LOOM_AGENT`, `SURFACES_RETRY_LOOM_QUESTION` |

Keys are read from the shell, never from a file the eval writes. To use a git-ignored `.env.local` without printing it: `set -a; source .env.local; set +a`.

**Loom needs setting up.** A Loom agent uses its own tools, not the eval's, so nothing is planted to fail. Set `SURFACES_RETRY_LOOM_QUESTION` to a question that makes one of the agent's tools fail with a message that reads as passing ("timed out", "unavailable", "503"), and give the agent a tool named `revise_answer` taking `find`, `replace` and `reason` that does nothing: the adapter turns its call into the correction. Without that tool, Loom's corrected conclusion can only be a new paragraph, and the report shows it as words added.

The report is printed and written to `apps/recipes/.eval/retry/<time>.md`, with every field in `<time>.json`. That folder is not committed; results worth keeping are copied into a section of this page by hand.

## Reading the report

One row per backend:

| Column | Means | Good |
|---|---|---|
| Model | The model that answered, as the backend reports it | |
| Retry offered | The failed step was marked `retryable` | yes |
| Rerun in place | The rerun became attempt 2 of the failed row, with no second row for the same call; in brackets, how the rerun ended | yes (done) |
| Revised in place | Each `revise_answer` call: `exact` when `find` is the model's own words, `loose` when it matches once bold, quotes and spacing are ignored (the chat handles both), `missed` when it is not in the answer, so the chat added the new words at the end | exact or loose |
| Words added after | Text the Retry turn wrote besides its edits | none, or a few words |
| Tokens in / out, Time | Both turns together | |

Below the table, each backend's first answer, its answer after Retry, every edit with its reason, and any added words, so a person can judge whether the corrected answer reads right.

A run that stops early says why: no step failed (the model never called `check_prices`), the failure was not offered Retry, or a turn raised an error.

## What would change the library

- **`missed` edits.** The chat's matching is too strict, or the instruction in `toolCallingAgent`'s Retry message needs to ask for exact words.
- **No edit and a second conclusion.** The Retry message or `revise_answer`'s description does not reach that model.
- **Loom not in place.** The model changed its input on the rerun. `retry_of` could be filled from Loom's side.
- **Retry not offered.** An error worded in a way `transientError` does not know.

## Results

None yet.
