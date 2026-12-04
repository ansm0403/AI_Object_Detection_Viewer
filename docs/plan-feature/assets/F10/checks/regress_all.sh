#!/usr/bin/env bash
# The full regression of the browser checks: every check script, ONE AT A TIME, against the production
# build on :3100 (start it first: `npm run build` at the repository root, then `npx next start -p 3100` in
# apps/ai_detection_viewer_client; restore next-env.d.ts after the build).
#
#   usage: bash regress_all.sh <repoRoot> <outDir> <summary.txt> <megvii_val.json> <megvii_val_mini4.json> <nuscenes root>
#
#   <outDir>       where each script's captures and stdout go (one folder per script). Give a folder OUTSIDE
#                  the repository: the captures committed with each feature must not be overwritten.
#   <summary.txt>  one line per script (passed / failed / exit code / seconds), the FAIL lines of a script
#                  that failed, and the total. This is the file to keep.
#   the last three are what the F10 scripts need; they are outside the repository
#   (C:\data\sets\nuscenes_detections\ and C:\data\sets\nuscenes on the machine this was written on).
#
# One at a time on purpose: a browser that draws the 3D view in software uses most of the CPU by itself,
# and eight at once made 15 checks fail that pass alone (HANDOFF section 8). About 50 minutes.
# While it runs: do not edit a check script (each is read when its turn comes) and do not run the unit tests.
REPO="${1:?repo root}"; OUT="${2:?out dir}"; SUMMARY="${3:?summary file}"
BIG="${4:?megvii_val.json}"; MINI="${5:?megvii_val_mini4.json}"; NUSC="${6:?nuscenes root}"
A="$REPO/docs/plan-feature/assets"
mkdir -p "$OUT"
cd "$REPO" || exit 2

{
  echo "full regression · production build on :3100 · started $(date '+%Y-%m-%d %H:%M:%S') (clock of the shell)"
  echo "source: branch $(git rev-parse --abbrev-ref HEAD), HEAD $(git rev-parse --short HEAD), working tree: $(git status --short | wc -l | tr -d ' ') changed files"
  echo
} > "$SUMMARY"

# Oldest feature last touched first; add a new feature's scripts at the end.
SCRIPTS="
fix-usage-2/checks/a.js fix-usage-2/checks/b.js fix-usage-2/checks/c.js fix-usage-2/checks/d.js fix-usage-2/checks/e.js fix-usage-2/checks/f.js
fix-usage/checks/a.js fix-usage/checks/b.js fix-usage/checks/c.js fix-usage/checks/d.js fix-usage/checks/e.js
F8/checks/b.js F8/checks/c.js F8/checks/d.js F8/checks/e.js F8/checks/f.js F8/checks/f2.js F8/checks/g.js F8/checks/h.js
F7.5/checks/b.js F7.5/checks/c.js F7.5/checks/d.js F7.5/checks/edge.js F7.5/checks/reg.js F7.5/checks/perf.js
hide-coco/checks/hide.js
F9/checks/b.js F9/checks/c.js F9/checks/d.js
F10/checks/step0.js F10/checks/a.js F10/checks/b.js F10/checks/c.js
fix-usage-3/checks/a.js fix-usage-3/checks/b.js fix-usage-3/checks/c.js
F11/checks/a.js F11/checks/b.js F11/checks/edge.js
fix-usage-4/checks/a.js fix-usage-4/checks/b.js fix-usage-4/checks/c.js fix-usage-4/checks/d.js
F12/checks/a.js F12/checks/b.js F12/checks/c.js F12/checks/edge.js
F13/checks/a.js F13/checks/edge.js
"
TOTAL_PASS=0; TOTAL_FAIL=0; COUNT=0; UNFINISHED=0
for s in $SCRIPTS; do
  name=$(echo "$s" | tr '/' '_' | sed 's/_checks_/_/; s/\.js$//')
  dir="$OUT/$name"; mkdir -p "$dir"
  extra=()
  case "$s" in
    F10/checks/a.js) extra=("$BIG" "$MINI") ;;
    F10/checks/b.js|F10/checks/c.js) extra=("$BIG" "$MINI" "$NUSC") ;;
    fix-usage-3/checks/a.js) extra=("$MINI") ;;
  esac
  start=$(date +%s)
  node "$A/$s" "$REPO" "$dir" "${extra[@]}" > "$dir/stdout.txt" 2>&1
  code=$?
  secs=$(( $(date +%s) - start ))
  # The scripts end in two different forms ("b: 32 passed, 0 failed → …" and "b: 142 / 142 passed"), so the
  # totals are not read from that line: the PASS and FAIL lines are counted. (The first version of this
  # runner read only the first form and wrote "0 passed" for 15 scripts that had passed.)
  pass=$(grep -c '^PASS' "$dir/stdout.txt"); fail=$(grep -c '^FAIL' "$dir/stdout.txt")
  line=$(grep -E "^[a-z0-9_.-]+: [0-9]+ (passed|/ [0-9]+ passed)" "$dir/stdout.txt" | tail -1)
  # A script that stopped before its last line did not finish, whatever it had passed so far.
  if [ -z "$line" ]; then line="(no summary line)"; fi
  TOTAL_PASS=$((TOTAL_PASS + pass)); TOTAL_FAIL=$((TOTAL_FAIL + fail)); COUNT=$((COUNT + 1))
  echo "$s: $pass passed, $fail failed, exit $code, $secs s" >> "$SUMMARY"
  if [ "$fail" != "0" ] || [ "$code" != "0" ] || [ "$line" = "(no summary line)" ]; then
    grep -E "^FAIL" "$dir/stdout.txt" | cut -c1-300 | sed 's/^/    /' >> "$SUMMARY"
    if [ "$line" = "(no summary line)" ]; then
      echo "    DID NOT FINISH (no last line). The end of its output:" >> "$SUMMARY"
      tail -5 "$dir/stdout.txt" | cut -c1-300 | sed 's/^/    | /' >> "$SUMMARY"
      UNFINISHED=$((UNFINISHED + 1))
    fi
  fi
done
{
  echo
  echo "finished $(date '+%Y-%m-%d %H:%M:%S')"
  echo "TOTAL: $TOTAL_PASS passed, $TOTAL_FAIL failed ($COUNT scripts, one at a time; $UNFINISHED did not finish)"
} >> "$SUMMARY"
cat "$SUMMARY"
