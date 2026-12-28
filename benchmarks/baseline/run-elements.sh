#!/bin/zsh
# usage: run-elements.sh <sonnet|haiku|opus> <viewer port> <data port> <cap core> <cap index>
# The elements arm for one model: the core reference, then the index-only one. One harness process at a time, each under a
# watchdog that stops only the process this script started. Resumable: a call already made is not made again.
export PATH="/opt/homebrew/bin:$PATH"
cd "$(dirname "$0")" || exit 1
M=$1; export BENCH_VIEWER_PORT=$2 BENCH_DATA_PORT=$3
L=.logs
SK=$HOME/.claude/plugins/marketplaces/claude-plugins-official/plugins/frontend-design/skills/frontend-design/SKILL.md
step() { # label limit args...
  local label=$1 limit=$2; shift 2
  node src/cli.ts "$@" >> $L/$label.log 2>&1 &
  local pid=$!
  ( sleep $limit; kill -9 $pid 2>/dev/null && echo "WATCHDOG stopped $pid ($label)" >> $L/$label.log ) &
  local wd=$!
  wait $pid; local code=$?
  kill $wd 2>/dev/null
  echo "$label ${@[-1]} exit $code" >> $L/status-$M.txt
  return $code
}
one() { # label reference cap
  local label=$1 ref=$2 cap=$3
  local A=(run --route claude-code --set holdout2 --label $label --sides elements --models claude-$M-5-5 --runs 1-2 --turns both --retry --docs-tool --elements-reference $ref --skill $SK --skill-sides elements --budget $cap)
  step $label 10800 $A --phase generate || return 1
  step $label 2400 $A --phase render || return 1
}
one holdout2-$M-el-core core $4
one holdout2-$M-el-index index $5
echo "ALLDONE" >> $L/status-$M.txt
