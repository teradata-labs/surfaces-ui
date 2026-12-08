#!/usr/bin/env bash
# Regenerates the code made from contracts. Needs protoc-gen-go and protoc-gen-connect-go on the path
# (go install google.golang.org/protobuf/cmd/protoc-gen-go@latest connectrpc.com/connect/cmd/protoc-gen-connect-go@latest).
#
# SURFACES_PROTO is the Surfaces UI contracts: a checkout's proto folder. Without it they are read from the
# repository at the ref in SURFACES_REF.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$PWD/frontend/node_modules/.bin:$PATH"
buf lint
buf generate
surfaces="${SURFACES_PROTO:-https://github.com/teradata-labs/surfaces-ui.git#ref=${SURFACES_REF:-main},subdir=proto}"
buf generate "$surfaces" --template buf.gen.surfaces.yaml
(cd frontend && node scripts/agent-files.mjs)
gofmt -l gen gensurfaces
