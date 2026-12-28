import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadSecrets, parseEnv, redact } from "./env.ts";

describe("env", () => {
  it("parses a dotenv file", () => {
    expect(parseEnv(`# c\nA=1\nexport B="two words"\n C = 'x' \nbad line\n`)).toEqual({ A: "1", B: "two words", C: "x" });
  });

  it("reads only the names it needs, the environment winning over the file", () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), "env-")), ".env");
    writeFileSync(file, "LITE_LLM_API_KEY=from-file\nFIELD_HOST=h\nOTHER=nope\n");
    const secrets = loadSecrets({ LITE_LLM_API_KEY: "from-env" }, file);
    expect(secrets).toEqual({ LITE_LLM_API_KEY: "from-env", FIELD_HOST: "h" });
  });

  it("works with no file", () => {
    expect(loadSecrets({}, "/no/such/file")).toEqual({});
  });

  it("redacts secret values and anything shaped like a credential", () => {
    const secrets = { LITE_LLM_API_KEY: "abcd1234efgh", FIELD_PASSWORD: "hunter22" };
    const text = redact("failed with abcd1234efgh and Bearer zzzzzzzzzzzz and password=hunter22 and sk-ant-abcdefghijk", secrets);
    expect(text).not.toMatch(/abcd1234efgh|zzzzzzzzzzzz|hunter22|sk-ant-abcdefghijk/);
    expect(text).toContain("<redacted>");
  });
});
