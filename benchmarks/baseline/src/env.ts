import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Where the secrets live: the git-ignored `.env.local` at the root of the main checkout (found through git, so a
 * worktree reads the main checkout's file and no path is written into the repo). `BENCH_ENV_FILE` overrides.
 * Nothing here is ever copied or written out.
 */
export function defaultEnvFile(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  try {
    const common = execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: here, encoding: "utf8" }).trim();
    return path.join(path.dirname(common), ".env.local");
  } catch {
    return path.resolve(here, "../../../.env.local");
  }
}
export const DEFAULT_ENV_FILE = defaultEnvFile();

export const SECRET_NAMES = ["LITE_LLM_API_KEY", "LITE_LLM_API_URL", "FIELD_HOST", "FIELD_USER", "FIELD_PASSWORD"] as const;
export type SecretName = (typeof SECRET_NAMES)[number];
export type Secrets = Partial<Record<SecretName, string>>;

/** The `KEY=value` lines of a dotenv file (comments and blank lines skipped, quotes stripped). */
export function parseEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match || line.trimStart().startsWith("#")) continue;
    let value = match[2] ?? "";
    if (/^(".*"|'.*')$/.test(value)) value = value.slice(1, -1);
    out[match[1]!] = value;
  }
  return out;
}

/** The secrets this benchmark uses: the process environment first, then the env file. The values stay in the returned object only. */
export function loadSecrets(env: Record<string, string | undefined> = process.env, file = env.BENCH_ENV_FILE ?? DEFAULT_ENV_FILE): Secrets {
  let fromFile: Record<string, string> = {};
  try {
    fromFile = parseEnv(readFileSync(file, "utf8"));
  } catch {
    // No file: the environment alone may be enough.
  }
  const secrets: Secrets = {};
  for (const name of SECRET_NAMES) {
    const value = env[name] ?? fromFile[name];
    if (value) secrets[name] = value;
  }
  return secrets;
}

/** Text with every secret value, and anything shaped like a bearer token or key, replaced. Run on every error message before it is logged or stored. */
export function redact(text: string, secrets: Secrets): string {
  let out = String(text);
  for (const value of Object.values(secrets)) if (value && value.length >= 4) out = out.split(value).join("<redacted>");
  return out
    .replace(/(bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, "$1<redacted>")
    .replace(/\bsk-[A-Za-z0-9_-]{8,}/g, "<redacted>")
    .replace(/(password|passwd|secret|api[_-]?key)(["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, "$1$2<redacted>");
}
