#!/usr/bin/env bash
# Builds the desktop app, loom-studio, for the machine this runs on: Studio's server and a window on it.
# It is built where it will run, since the window and the database are C code for that system.
#
#   Linux:    needs gcc, libgtk-3-dev and libwebkit2gtk-4.1-dev (on older systems libwebkit2gtk-4.0-dev:
#             set WEBKIT_TAG= to empty).
#   macOS:    needs the Xcode command line tools.
#   Windows:  needs a C compiler (MinGW-w64) and the WebView2 runtime, which Windows 11 has. Run from Git Bash.
#
# The window's pages must be built first: (cd frontend && pnpm install && pnpm build).
set -euo pipefail
cd "$(dirname "$0")/.."
if [ ! -f frontend/dist/index.html ]; then
  echo "frontend/dist is missing: run (cd frontend && pnpm install && pnpm build) first" >&2
  exit 1
fi
out="${1:-loom-studio}"
tags="fts5 desktop production"
flags=""
case "$(go env GOOS)" in
  linux) tags="$tags ${WEBKIT_TAG-webkit2_41}" ;;
  windows)
    flags="-H windowsgui"
    case "$out" in *.exe) ;; *) out="$out.exe" ;; esac
    ;;
esac
CGO_ENABLED=1 go build -tags "$tags" -ldflags "-s -w $flags" -o "$out" ./cmd/loom-studio
echo "built $out"
