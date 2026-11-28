#!/bin/bash
# Full pipeline. Usage:
#   ./run_all.sh <composite-root> [out-dir]
# composite-root must contain settings.gradle with includeBuild(...).
# Optional sibling included builds are resolved relative to that root
# (as in the project's own settings.gradle).
# PNG rendering needs mermaid-cli; skip it by setting SKIP_RENDER=1.
set -e
if [ -z "$1" ]; then
  echo "Usage: $0 <composite-root> [out-dir]" >&2
  exit 1
fi
ROOT=$(cd "$1" && pwd)
HERE=$(cd "$(dirname "$0")" && pwd)
OUT=${2:-$HERE}
mkdir -p "$OUT" "$OUT/diagrams"
python3 "$HERE/extract_model.py" "$ROOT" "$OUT/model.json"
python3 "$HERE/analyze_model.py" "$OUT/model.json" "$OUT/findings.json" > /dev/null
python3 "$HERE/make_tables.py" "$OUT/model.json" "$OUT/findings.json" "$OUT/tables_modules.md" > /dev/null
python3 "$HERE/package_cycles.py" "$OUT/model.json" "$OUT/package_cycles.json"
python3 "$HERE/make_diagrams.py" "$OUT/model.json" "$OUT/findings.json" "$OUT/diagrams"
if [ "${SKIP_RENDER:-0}" != 1 ]; then
  (cd "$HERE" && S="${S:-1}" ./render.sh "$OUT/diagrams")
fi
echo "Wrote $OUT (model.json / findings.json are local working files; do not commit proprietary scans)."
