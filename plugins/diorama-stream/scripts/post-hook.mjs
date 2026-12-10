#!/usr/bin/env node
// A Claude Code hook: reads the hook's payload on stdin and posts a short summary of it to Diorama's live feed.
//
// Sent: the hook's name, the session id, the tool's name and call id, whether it failed and the first line of its error,
// a subagent's type, id and short description, a notification's text, and (unless the setting says "off") the first 200
// characters of a prompt you typed. A background subagent's result, which Claude Code hands in as a prompt, is sent
// only as "a subagent reported back" and the call id it answers, never its text. Never sent: what a tool was given or returned, file contents, the transcript, the working
// folder. It waits at most a second, prints nothing and always exits 0, so Diorama not running never slows or stops
// a session.
import { stdin } from "node:process";

const url = (process.env.CLAUDE_PLUGIN_OPTION_DIORAMA_URL || process.env.DIORAMA_URL || "http://127.0.0.1:5230").replace(/\/+$/, "");
const prompts = (process.env.CLAUDE_PLUGIN_OPTION_SEND_PROMPTS || "short") !== "off";

const clip = (value, max) => {
  if (typeof value !== "string") return undefined;
  const flat = value.replace(/\s+/g, " ").trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1)}…`;
};

/** The summary: only flat, named fields, each one chosen here. */
export function summarize(hook, sendPrompts = true) {
  const input = hook.tool_input && typeof hook.tool_input === "object" ? hook.tool_input : {};
  const prompt = hook.hook_event_name === "UserPromptSubmit" && typeof hook.prompt === "string" ? hook.prompt : "";
  const notification = /^\s*<task-notification>/.test(prompt);
  const out = {
    hook_event_name: hook.hook_event_name,
    session_id: hook.session_id,
    tool_name: hook.tool_name,
    tool_use_id: hook.tool_use_id,
    // A subagent: its kind and what it was sent to do, in a few words. Nothing else of the tool's input.
    diorama_subagent: hook.tool_name === "Task" || hook.tool_name === "Agent" ? clip(input.subagent_type, 40) : undefined,
    diorama_description: hook.tool_name === "Task" || hook.tool_name === "Agent" ? clip(input.description, 80) : undefined,
    agent_type: clip(hook.agent_type, 40),
    // Which subagent a tool call is from, as Claude Code numbers it.
    agent_id: clip(hook.agent_id, 64),
    diorama_task_notification: notification ? true : undefined,
    diorama_tool_use_id: notification ? clip(/<tool-use-id>([\w-]{1,64})<\/tool-use-id>/.exec(prompt)?.[1], 64) : undefined,
    message: hook.hook_event_name === "Notification" ? clip(hook.message, 160) : undefined,
    prompt: prompt && !notification && sendPrompts ? clip(prompt, 200) : undefined,
    is_error: hook.hook_event_name === "PostToolUseFailure" ? true : undefined,
    error: hook.hook_event_name === "PostToolUseFailure" ? clip(String(hook.error ?? "").split("\n")[0], 160) : undefined,
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined && v !== ""));
}

async function main() {
  let text = "";
  for await (const chunk of stdin) text += chunk;
  let hook;
  try {
    hook = JSON.parse(text);
  } catch {
    return;
  }
  await fetch(`${url}/api/diorama/feed?format=hook&source=claude-code`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(summarize(hook, prompts)),
    signal: AbortSignal.timeout(1000),
  }).catch(() => undefined);
}

if (import.meta.url === `file://${process.argv[1]}`) main().finally(() => process.exit(0));
