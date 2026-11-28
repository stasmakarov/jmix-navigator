#!/bin/bash
# Render diagrams/*.mmd to PNG and SVG with mermaid-cli.
# Requirements: @mermaid-js/mermaid-cli (`mmdc` on PATH or $MMDC), a Chrome/Chromium
# for Puppeteer. Optional: $PUPPETEER_CONFIG, $MERMAID_CONFIG, $S (scale, default 1).
set -e
cd "$(dirname "$0")"
MMDC="${MMDC:-$(command -v mmdc || true)}"
if [ -z "$MMDC" ]; then
  echo "mmdc not found. Install @mermaid-js/mermaid-cli and set MMDC or PATH." >&2
  exit 1
fi
PUPPETEER_ARGS=()
MERMAID_ARGS=()
[ -n "$PUPPETEER_CONFIG" ] && PUPPETEER_ARGS=(-p "$PUPPETEER_CONFIG")
[ -n "$MERMAID_CONFIG" ] && MERMAID_ARGS=(-c "$MERMAID_CONFIG")
DIR="${1:-diagrams}"
for f in "$DIR"/*.mmd; do
  [ -e "$f" ] || continue
  b=${f%.mmd}
  "$MMDC" "${PUPPETEER_ARGS[@]}" "${MERMAID_ARGS[@]}" -i "$f" -o "$b.png" --scale "${S:-1}" -b white
  "$MMDC" "${PUPPETEER_ARGS[@]}" "${MERMAID_ARGS[@]}" -i "$f" -o "$b.svg" -b white
done
ls -la "$DIR"
