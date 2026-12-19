#!/usr/bin/env bash
# Runs every live Teradata check the status page lists as not yet run, in order, and writes one report.
# Each step's output goes to its own log; a step whose settings are missing is skipped and says why.
#
#   Settings, in the shell or in the git-ignored .env.local (the shell wins):
#     SURFACES_TEST_TERADATA_HOST       the system's host (port 1025 must be reachable)
#     SURFACES_TEST_TERADATA_USER       a user with CREATE TABLE and INSERT in the database below
#     TERADATA_PASSWORD                 that user's password
#     SURFACES_TEST_TERADATA_DATABASE   a database to load the samples into, e.g. surfaces_demo
#   Optional:
#     SURFACES_TEST_TERADATA            Query Service, up to /systems (and SURFACES_TEST_TERADATA_SYSTEM,
#                                       TERADATA_TEST_PASSWORD or TERADATA_TEST_TOKEN)
#     ANTHROPIC_API_KEY                 with --eval: live models write apps on Teradata (spends money)
#     SURFACES_EVAL_BUDGET              USD cap for --eval (default 20)
#
#   scripts/teradata-readiness.sh [--eval] [--replace]
#
# The Teradata MCP server step runs when `uvx` is installed; it is handed DATABASE_URI built from the settings above.
# Nothing here prints a password. The report and logs are in .surfaces/readiness/<time>/.
set -uo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

run_eval=0
replace=""
for a in "$@"; do
  case "$a" in
    --eval) run_eval=1 ;;
    --replace) replace="--replace" ;;
    *) echo "Unknown option: $a" >&2; exit 2 ;;
  esac
done

# .env.local without overriding the shell.
if [ -f .env.local ]; then
  while IFS='=' read -r key value; do
    [[ "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue
    [ -n "${!key+x}" ] && continue
    value="${value%\"}"; value="${value#\"}"; value="${value%\'}"; value="${value#\'}"
    export "$key=$value"
  done < <(grep -E '^[A-Za-z_][A-Za-z0-9_]*=' .env.local)
fi

missing=()
for name in SURFACES_TEST_TERADATA_HOST SURFACES_TEST_TERADATA_USER TERADATA_PASSWORD SURFACES_TEST_TERADATA_DATABASE; do
  [ -n "${!name:-}" ] || missing+=("$name")
done
if [ ${#missing[@]} -gt 0 ]; then
  echo "Set these first (in the shell or .env.local): ${missing[*]}" >&2
  exit 2
fi

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
out="$root/.surfaces/readiness/$stamp"
mkdir -p "$out"
report="$out/summary.md"
driver="${SURFACES_TERADATA_DRIVER:-$HOME/.cache/surfaces/teradata-driver}"
export SURFACES_TERADATA_DRIVER="$driver"
port="${SURFACES_READINESS_PORT:-5220}"
server_url="http://127.0.0.1:$port"
results=()

step() { # step <id> <title> <command...>
  local id="$1" title="$2"; shift 2
  local log="$out/$id.log" started=$SECONDS
  printf '%-58s' "$title"
  if "$@" >"$log" 2>&1; then
    # A vitest run whose tests all skipped exits 0: that is not a pass.
    if grep -q "Test Files" "$log" && ! grep -qE "Tests +[0-9]+ passed" "$log"; then
      results+=("| $title | **ran nothing** | $((SECONDS - started)) s | $id.log |"); echo "RAN NOTHING (every test skipped), see $log"; return
    fi
    results+=("| $title | passed | $((SECONDS - started)) s | $id.log |"); echo "passed ($((SECONDS - started)) s)"
  else
    results+=("| $title | **failed** | $((SECONDS - started)) s | $id.log |"); echo "FAILED, see $log"
  fi
}
skip() { results+=("| $1 | skipped | | $2 |"); printf '%-58s%s\n' "$1" "skipped: $2"; }

echo "Teradata readiness, $stamp, host ${SURFACES_TEST_TERADATA_HOST}, database ${SURFACES_TEST_TERADATA_DATABASE}"
echo "Logs: $out"
echo

# 1. Build what the steps import.
step build "Install and build" bash -c 'pnpm install --frozen-lockfile && pnpm exec turbo run build --filter=@surfaces-ui/dev-server... --filter=@surfaces-ui/recipes^... --filter=@surfaces-ui/engine-mcp... --filter=@surfaces-ui/mcp'

# 2. The driver, outside the repo.
if [ ! -d "$driver/node_modules/teradatasql" ]; then
  step driver "Install teradatasql in $driver" npm install --prefix "$driver" teradatasql
fi

# 3. The samples.
step load "Load conformance fixture and retail sample" node scripts/teradata-load.mjs $replace

# 4. The live suites over the driver. Query Service is left out of these runs on purpose.
step driver-suite "Live suite, teradatasql driver" env -u SURFACES_TEST_TERADATA pnpm --filter @surfaces-ui/dev-server exec vitest run src/teradata.test.ts
step driver-conformance "Conformance (DataSource), teradatasql driver" env -u SURFACES_TEST_TERADATA pnpm --filter @surfaces-ui/dev-server exec vitest run src/conformance.test.ts -t Teradata

# 5. Query Service, when there is one.
if [ -n "${SURFACES_TEST_TERADATA:-}" ]; then
  step qs-suite "Live suite, Query Service" env -u SURFACES_TEST_TERADATA_HOST pnpm --filter @surfaces-ui/dev-server exec vitest run src/teradata.test.ts
  step qs-conformance "Conformance (DataSource), Query Service" env -u SURFACES_TEST_TERADATA_HOST pnpm --filter @surfaces-ui/dev-server exec vitest run src/conformance.test.ts -t Teradata
else
  skip "Live suite and conformance, Query Service" "SURFACES_TEST_TERADATA is not set"
fi

# 6. The Teradata MCP server.
if command -v uvx >/dev/null 2>&1; then
  DATABASE_URI="$(node -e 'const e=process.env,c=encodeURIComponent;process.stdout.write(`teradata://${c(e.SURFACES_TEST_TERADATA_USER)}:${c(e.TERADATA_PASSWORD)}@${e.SURFACES_TEST_TERADATA_HOST}:1025/${e.SURFACES_TEST_TERADATA_DATABASE}`)')"
  step mcp "Live suite, Teradata MCP server" env DATABASE_URI="$DATABASE_URI" SURFACES_TEST_MCP_TERADATA='["uvx","teradata-mcp-server"]' pnpm --filter @surfaces-ui/engine-mcp exec vitest run src/teradata-live.test.ts
  unset DATABASE_URI
else
  skip "Live suite, Teradata MCP server" "uvx is not installed (brew install uv)"
fi

# 7. The dev server with the Teradata source, for the app check, the timings and the eval.
SURFACES_TERADATA_HOST="$SURFACES_TEST_TERADATA_HOST" SURFACES_TERADATA_USER="$SURFACES_TEST_TERADATA_USER" \
  SURFACES_TERADATA_DATABASE="$SURFACES_TEST_TERADATA_DATABASE" SURFACES_TERADATA_DATABASES="$SURFACES_TEST_TERADATA_DATABASE" \
  node packages/dev-server/dist/cli.js --port "$port" >"$out/server.log" 2>&1 &
server_pid=$!
trap 'kill $server_pid 2>/dev/null' EXIT
for _ in $(seq 1 90); do
  curl -s -o /dev/null "$server_url" && break
  sleep 2
done

if curl -s -o /dev/null "$server_url"; then
  step app-data "validateAppData: the template app on Teradata" env SURFACES_TEST_APP_SERVER="$server_url" SURFACES_TEST_APP_SOURCE=teradata pnpm --filter @surfaces-ui/recipes exec vitest run src/generate-app/retail.test.ts
  step timings "Timings: DuckDB retail and Teradata, 5 runs" node scripts/view-timings.mjs --server "$server_url" --sources retail,teradata --runs 5 --out "$out/timings.json"
  if [ "$run_eval" = 1 ]; then
    if [ -n "${ANTHROPIC_API_KEY:-}" ]; then
      step eval "Live models write apps on Teradata (cap \$${SURFACES_EVAL_BUDGET:-20})" env SURFACES_EVAL_APPS=1 SURFACES_EVAL_SOURCE=teradata SURFACES_EVAL_LABEL="teradata-$stamp" SURFACES_EVAL_BUDGET="${SURFACES_EVAL_BUDGET:-20}" SURFACES_EVAL_SERVER="$server_url" pnpm --filter @surfaces-ui/recipes exec vitest run src/generate-app/eval/eval.live.test.ts
    else
      skip "Live models write apps on Teradata" "ANTHROPIC_API_KEY is not set"
    fi
  else
    skip "Live models write apps on Teradata" "not asked for (--eval)"
  fi
else
  skip "App check, timings and eval" "the dev server did not start: see server.log"
fi

{
  echo "# Teradata readiness, $stamp"
  echo
  echo "Host \`${SURFACES_TEST_TERADATA_HOST}\`, database \`${SURFACES_TEST_TERADATA_DATABASE}\`, git \`$(git rev-parse --short HEAD)\`."
  echo
  echo "| Step | Result | Time | Log |"
  echo "|---|---|---|---|"
  printf '%s\n' "${results[@]}"
  if [ -f "$out/timings.json" ]; then
    echo
    echo "## Timings (ms: cold / median / slowest of 5)"
    echo
    node -e '
      const t = require(process.argv[1]);
      const steps = [...new Set(t.results.map((r) => r.step))];
      const sources = [...new Set(t.results.map((r) => r.source))];
      const cell = (r) => !r ? "" : r.error ? "failed" : [r.coldMs, r.medianMs, r.maxMs].map((v) => v === undefined ? "-" : Math.round(v)).join(" / ");
      console.log(`| Step | ${sources.join(" | ")} |`);
      console.log(`|---|${sources.map(() => "---").join("|")}|`);
      for (const s of steps) console.log(`| ${s} | ${sources.map((src) => cell(t.results.find((r) => r.step === s && r.source === src))).join(" | ")} |`);
      if (t.mismatches?.length) console.log(`\nRow counts differ between sources: ${t.mismatches.join("; ")}`);
    ' "$out/timings.json"
  fi
} >"$report"

echo
echo "Report: $report"
grep -qE "\*\*(failed|ran nothing)\*\*" "$report" && exit 1 || exit 0
