#!/bin/bash
# lab/mini-lab.sh — the nightly lab on the mini, for "Orbiflow: the state of jerk, daily" (DESIGN-v3 §4, §5, §7, §8).
# lib/lab/mini.mjs copies this file, mini-result.mjs, play4x.mjs and the night's cells (cases.json) to <work>/lab/ and
# runs, over ssh:
#   bash <work>/lab/mini-lab.sh --work <work> --date <night> --out <file> --spec <work>/lab/cases.json --traces <id,id>
# It prints one JSON line last (mini-result.mjs writes it to --out as well). DRY=1 (or --dry) prints what it would do
# and touches nothing.
#
# 1. Gates: one run at a time (<work>/lock; a lock older than an hour is a run that died); at least --min-free-mb
#    (5120) free where <work> is, or nothing runs; a load average above --load-max (8) is waited out for up to
#    --load-wait-min (15) minutes, then the lab runs and says so, but the browser checks do not start while the load is
#    still over (four workers for 25 minutes would weigh on the other sessions this machine serves).
# 2. A clone of its own, <work>/orbiflow, from --remote (https://github.com/yaroslavvb/orbiflow.git), made the first
#    time; each night fetched and checked out, forced and detached, at origin/main. Never another session's clone (the
#    ones in ~/git on the mini belong to other sessions): a --work in a git folder is refused, and so is a clone whose
#    origin is not --remote. No build: the committed docs/index.html is the stamped page GitHub Pages serves. Nothing
#    is installed: Playwright is the codex runtime's, Chrome the system's.
# 3. In this order of priority, each within what is left of --deadline-min (45), keeping 90 s for the result:
#    - tools/clocks-sweep.mjs as it is (its 27 cases, eight under Play), and lab/play4x.mjs (the night's cells, then the
#      rotation), both given play4x.mjs as their Playwright: every context answers the collector's ingest path inside
#      the browser, and each post is counted;
#    - tools/perf/stepped-cost.mjs on the traces, --repeats 3 --json, at --profile's size (tools/lib/devices.mjs), with
#      the same guard;
#    - the page's own meters over as many of the net's views as its minutes are for, each night from another place of the list: tools/meter-net.mjs in the clone (--meters-min, 7).
#      Every count has to be nought where nothing is wrong, and four planted faults have to be told;
#    - main's health: the browser checks through tools/ratchet.mjs --jobs 4, which names the failures that
#      test/check-baseline.json does not. All of them take an hour and more, so a night takes those whose turn is the
#      longest ago, as many as its minutes are for (--ratchet-min, 25), in batches that are judged one by one
#      (tools/lib/night-checks.mjs in the clone; some four hundred sections are through in about three nights). What each
#      section said at its last turn is kept in <work>/health.json. On the 13 nights from 15 to 27 Dec 2026 one run of
#      them all was begun, stopped before its end, and nothing was judged.
#    --steps names a subset (clocks,play4x,stepped,meters,ratchet); --clocks-only and --play-only pass --only to the two
#    browser tools (a smoke run, or a session re-running the cases it fixes).
# 4. mini-result.mjs turns the run's files into one JSON result.
# Temporary files, browser profiles included, go to mktemp -d /tmp/jd-lab.XXXXXX (short: Chrome's socket path must stay
# under 104 characters), removed at the end. A process a step left behind when its time ran out is stopped by its path
# (the clone's tools/, or play4x.mjs here) or by that folder. Nothing else is removed.
set -u
export PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin${PATH:+:$PATH}
export GIT_TERMINAL_PROMPT=0
trap '' HUP

HERE=$(cd "$(dirname "$0")" && pwd)
WORK="${HOME:?}/work/orbiflow-jerk-daily" DATE='' TRACES='' OUT='' SPEC='' REMOTE='https://github.com/yaroslavvb/orbiflow.git'
STEPS='clocks,play4x,stepped,meters,ratchet' PROFILE='laptop' ROTATION=1 DRY=${DRY:-} CLOCKS_ONLY='' PLAY_ONLY=''
JOBS=4 REPEATS=3 FRAMES=150 MAX_CASES=60 DEADLINE_MIN=45 LOAD_MAX=8 LOAD_WAIT_MIN=15 MIN_FREE_MB=5120
CLOCKS_MIN=8 PLAY_MIN=12 STEPPED_MIN=8 METERS_MIN=7 RATCHET_MIN=25 RATCHET_NEED_MIN=16
say_no() { printf '{"reached":false,"why":"%s"}\n' "$1"; exit 2; }
while [ $# -gt 0 ]; do
  case "$1" in
    --dry) DRY=1; shift; continue ;;
  esac
  [ $# -ge 2 ] || say_no 'mini-lab.sh: an argument needs a value'
  case "$1" in
    --work) WORK=$2 ;;
    --date) DATE=$2 ;;
    --traces) TRACES=$2 ;;
    --out) OUT=$2 ;;
    --spec) SPEC=$2 ;;
    --remote) REMOTE=$2 ;;
    --steps) STEPS=$2 ;;
    --profile) PROFILE=$2 ;;
    --rotation) ROTATION=$2 ;;
    --jobs) JOBS=$2 ;;
    --repeats) REPEATS=$2 ;;
    --frames) FRAMES=$2 ;;
    --max-cases) MAX_CASES=$2 ;;
    --deadline-min) DEADLINE_MIN=$2 ;;
    --load-max) LOAD_MAX=$2 ;;
    --load-wait-min) LOAD_WAIT_MIN=$2 ;;
    --min-free-mb) MIN_FREE_MB=$2 ;;
    --clocks-min) CLOCKS_MIN=$2 ;;
    --play-min) PLAY_MIN=$2 ;;
    --stepped-min) STEPPED_MIN=$2 ;;
    --meters-min) METERS_MIN=$2 ;;
    --ratchet-min) RATCHET_MIN=$2 ;;
    --ratchet-need-min) RATCHET_NEED_MIN=$2 ;;
    --clocks-only) CLOCKS_ONLY=$2 ;;
    --play-only) PLAY_ONLY=$2 ;;
    *) say_no 'mini-lab.sh: unknown argument' ;;
  esac
  shift 2
done
for n in "$JOBS" "$REPEATS" "$FRAMES" "$MAX_CASES" "$DEADLINE_MIN" "$LOAD_WAIT_MIN" "$MIN_FREE_MB" "$CLOCKS_MIN" "$PLAY_MIN" "$STEPPED_MIN" "$METERS_MIN" "$RATCHET_MIN" "$RATCHET_NEED_MIN" "$ROTATION"; do
  case "$n" in ''|*[!0-9]*) say_no 'mini-lab.sh: a count or a number of minutes is not a whole number' ;; esac
done
case "$LOAD_MAX" in ''|*[!0-9.]*) say_no 'mini-lab.sh: --load-max is not a number' ;; esac
case "$PROFILE" in ''|*[!a-z0-9-]*) say_no 'mini-lab.sh: --profile is not a screen of tools/lib/devices.mjs' ;; esac
case "$TRACES" in *[!a-zA-Z0-9,-]*) say_no 'mini-lab.sh: --traces holds more than trace ids' ;; esac
case "$CLOCKS_ONLY$PLAY_ONLY" in *[!A-Za-z0-9*_.=-]*) say_no 'mini-lab.sh: --clocks-only and --play-only take plain words' ;; esac
case "$WORK" in /*) ;; *) say_no 'mini-lab.sh: --work must be an absolute path' ;; esac
WORK=${WORK%/}
# (the lab's folder is its own: never the home folder, and never in or under a git folder, where other sessions keep
# their clones)
case "$WORK" in ''|"$HOME"|*/git|*/git/*|*..*) say_no 'mini-lab.sh: --work must be a folder of its own, not the home folder and not in a git folder (other sessions'"'"' clones)' ;; esac
case "$WORK" in *[!A-Za-z0-9._/_-]*) say_no 'mini-lab.sh: --work must be a path of plain characters' ;; esac
case "$STEPS" in ''|*[!a-z0-9,]*) say_no 'mini-lab.sh: --steps is a list of clocks, play4x, stepped, meters and ratchet' ;; esac
OLDIFS=$IFS
IFS=,
for s in $STEPS; do
  case "$s" in clocks|play4x|stepped|meters|ratchet) ;; *) IFS=$OLDIFS; say_no 'mini-lab.sh: --steps names a step that is not clocks, play4x, stepped, meters or ratchet' ;; esac
done
IFS=$OLDIFS
case "$DATE" in
  [0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]) ;;
  '') [ -n "$DRY" ] && DATE='YYYY-MM-DD' || say_no 'mini-lab.sh: --date must be YYYY-MM-DD' ;;
  *) say_no 'mini-lab.sh: --date must be YYYY-MM-DD' ;;
esac
case "$REMOTE" in https://*|file://*) ;; *) say_no 'mini-lab.sh: --remote must be an https:// or file:// address' ;; esac
case "$REMOTE" in *[!A-Za-z0-9._/:@%+_-]*) say_no 'mini-lab.sh: --remote must be an address of plain characters' ;; esac

CLONE="$WORK/orbiflow"
RUN="$WORK/runs/$DATE"
[ -n "$OUT" ] || OUT="$RUN/lab-mini.json"
want() { case ",$STEPS," in *",$1,"*) return 0 ;; esac; return 1; }

if [ -n "$DRY" ]; then
  echo "dry run: nothing is touched"
  echo "clone: $CLONE (from $REMOTE: made if missing, then fetched and checked out detached at origin/main; no build)"
  echo "run:   $RUN (result $OUT)"
  echo "gates: one run at a time; $MIN_FREE_MB MB free; a load average over $LOAD_MAX waited out for up to $LOAD_WAIT_MIN min"
  echo "steps: $STEPS, in that order, within $DEADLINE_MIN min (play4x at $PROFILE, $FRAMES frames a case; a night's part of the browser checks with $JOBS workers, up to $RATCHET_MIN min)"
  printf '{"reached":false,"dry":true,"why":"dry run: nothing was touched"}\n'
  exit 0
fi

# One run at a time, taken before the run folder is touched (a lock older than an hour is a run that died).
mkdir -p "$WORK" || say_no 'mini-lab.sh: cannot make the work folder'
LOCK="$WORK/lock"
if ! mkdir "$LOCK" 2>/dev/null; then
  if [ -n "$(find "$LOCK" -maxdepth 0 -mmin +60 2>/dev/null)" ]; then
    rmdir "$LOCK" 2>/dev/null
    mkdir "$LOCK" 2>/dev/null || say_no 'another lab run holds the lock'
  else
    say_no 'another lab run is going on the mini'
  fi
fi
LABTMP=''
trap 'rmdir "$LOCK" 2>/dev/null; case "$LABTMP" in /tmp/jd-lab.?*) rm -rf -- "${LABTMP:?}" ;; esac' EXIT
mkdir -p "$RUN" || say_no 'mini-lab.sh: cannot make the run folder'
LABTMP=$(mktemp -d /tmp/jd-lab.XXXXXX) || say_no 'mini-lab.sh: cannot make a temporary folder'
export TMPDIR="$LABTMP/"
# Stops what still runs from the temporary folder (only ever a /tmp/jd-lab.* path): reaptmp TERM|KILL
reaptmp() { case "$LABTMP" in /tmp/jd-lab.?*) pkill "-$1" -f "$LABTMP/" 2>/dev/null ;; esac; true; }
for f in notes.txt problems.txt head.txt cases.json load-first.txt load-waited.txt load-before.txt load-ratchet.txt load-after.txt free-kb.txt \
         clocks.out clocks.err clocks.code clocks.sec clocks.cap clocks-posts.txt \
         play4x.json play4x.out play4x.err play4x.code play4x.sec play4x.cap \
         traces.txt stepped.json stepped.err stepped.code stepped.sec stepped.size stepped-posts.txt \
         meters.json meters.out meters.err meters.code meters.sec \
         ratchet.out ratchet.err ratchet.code ratchet.sec ratchet.cap ratchet.skip sections.json batches.txt result.log; do
  rm -f "${RUN:?}/$f"
done
exec 3>&1
exec >"$RUN/lab.log" 2>&1

START=$(date +%s)
DEADLINE=$((START + DEADLINE_MIN * 60))
note() { echo "$*" >> "$RUN/notes.txt"; }
problem() { echo "$*" >> "$RUN/problems.txt"; }
left() { echo $((DEADLINE - $(date +%s))); }
# cap <seconds wanted> -> what is left of them before the deadline, keeping 90 s for the result
cap() { local want=$1 l; l=$(( $(left) - 90 )); [ "$l" -lt "$want" ] && want=$l; [ "$want" -lt 0 ] && want=0; echo "$want"; }
load1() { local l; l=$(sysctl -n vm.loadavg 2>/dev/null | awk '{print $2}'); [ -n "$l" ] || l=$(cut -d' ' -f1 /proc/loadavg 2>/dev/null); echo "${l:-0}"; }
over() { awk -v a="$1" -v b="$2" 'BEGIN { exit !(a + 0 > b + 0) }'; }
finish() {
  reaptmp TERM
  node "$HERE/mini-result.mjs" --run "$RUN" --out "$OUT" --repo "$CLONE" --work "$WORK" --date "$DATE" --started "$START" \
    --load-max "$LOAD_MAX" --load-wait-min "$LOAD_WAIT_MIN" --deadline-min "$DEADLINE_MIN" --steps "$STEPS" --profile "$PROFILE" > "$RUN/result.log" 2>&1 \
    || printf '{"reached":false,"why":"mini-result.mjs failed on the mini"}\n' > "$OUT"
  tr -d '\n' < "$OUT" >&3
  echo >&3
  exit 0
}

TO=$(command -v timeout || command -v gtimeout || true)
[ -n "$TO" ] || { problem 'no timeout command on the mini (coreutils)'; finish; }
# A step that ran out of time may leave a node, a worker or a browser behind: stopped by its path, or by the temporary
# folder its profile is in, which only this run uses.
reap() {
  pkill -TERM -f "$CLONE/tools/" 2>/dev/null; pkill -TERM -f "$HERE/play4x.mjs" 2>/dev/null; reaptmp TERM
  sleep 3
  pkill -KILL -f "$CLONE/tools/" 2>/dev/null; pkill -KILL -f "$HERE/play4x.mjs" 2>/dev/null; reaptmp KILL
}

# ---------------------------------------------------------------------------------------------- disk, then load
FREE_KB=$(df -k "$WORK" | awk 'NR == 2 { print $4 }')
echo "${FREE_KB:-0}" > "$RUN/free-kb.txt"
if [ "${FREE_KB:-0}" -lt $((MIN_FREE_MB * 1024)) ]; then
  problem "only $(( ${FREE_KB:-0} / 1024 )) MB free on the mini: the lab needs $MIN_FREE_MB MB"
  finish
fi
L0=$(load1)
echo "$L0" > "$RUN/load-first.txt"
WAITED=0
while over "$(load1)" "$LOAD_MAX" && [ "$WAITED" -lt $((LOAD_WAIT_MIN * 60)) ]; do
  sleep 30
  WAITED=$((WAITED + 30))
done
echo "$WAITED" > "$RUN/load-waited.txt"

# ---------------------------------------------------------------------------------------------- the lab's own clone
if [ ! -e "$CLONE/.git" ]; then
  if [ -e "$CLONE" ]; then problem "the lab's clone folder holds something that is not a clone: left alone"; finish; fi
  git clone -q "$REMOTE" "$CLONE" || { problem 'git clone of orbiflow failed'; finish; }
  note "made the lab's own clone of orbiflow"
fi
if [ "$(git -C "$CLONE" config --get remote.origin.url 2>/dev/null)" != "$REMOTE" ]; then
  problem "the lab's clone does not come from orbiflow's address: left alone"
  finish
fi
if [ "$(cd "$CLONE" && git rev-parse --show-toplevel 2>/dev/null)" != "$(cd "$CLONE" && pwd -P)" ]; then
  problem "the lab's clone folder is not the top of its own clone: left alone"
  finish
fi
if ! git -C "$CLONE" fetch -q origin; then
  sleep 5
  git -C "$CLONE" fetch -q origin || note 'git fetch failed: measured the origin/main the lab had'
fi
if ! git -C "$CLONE" checkout -q --force --detach origin/main; then
  problem 'git checkout of origin/main failed in the lab'"'"'s clone'
  finish
fi
git -C "$CLONE" log -1 --format='%H %ct' > "$RUN/head.txt"
if [ -n "$SPEC" ] && [ -f "$SPEC" ]; then cp "$SPEC" "$RUN/cases.json"; else printf '{"cases":[]}\n' > "$RUN/cases.json"; fi
JD_PLAYWRIGHT="$CLONE/node_modules/playwright/index.mjs"
[ -f "$JD_PLAYWRIGHT" ] || JD_PLAYWRIGHT="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs"
[ -f "$JD_PLAYWRIGHT" ] || note 'no Playwright was found (the codex runtime'"'"'s): the browser steps will say why they failed'
export JD_PLAYWRIGHT
# (the load the measured steps start under, and below the one they leave: the page's "load a → b")
load1 > "$RUN/load-before.txt"

# ---------------------------------------------------------------------------------------------- clocks-sweep, as it is
if want clocks; then
  T=$(cap $((CLOCKS_MIN * 60)))
  if [ "$T" -ge 60 ]; then
    : > "$RUN/clocks-posts.txt"
    echo "$T" > "$RUN/clocks.cap"
    S0=$(date +%s)
    ( cd "$CLONE" && PLAYWRIGHT_MJS="$HERE/play4x.mjs" JD_POSTS_FILE="$RUN/clocks-posts.txt" "$TO" -k 15 "$T" node "$CLONE/tools/clocks-sweep.mjs" "$CLONE/docs/index.html" "$LABTMP/clocks" \
        ${CLOCKS_ONLY:+"--only=$CLOCKS_ONLY"} ) > "$RUN/clocks.out" 2> "$RUN/clocks.err"
    echo $? > "$RUN/clocks.code"
    echo $(( $(date +%s) - S0 )) > "$RUN/clocks.sec"
    case "$(cat "$RUN/clocks.code")" in 124|137) reap ;; esac
  else
    note 'no time was left for clocks-sweep'
  fi
fi

# ---------------------------------------------------------------------------------------------- Play at ×4
if want play4x; then
  T=$(cap $((PLAY_MIN * 60)))
  if [ "$T" -ge 60 ]; then
    echo "$T" > "$RUN/play4x.cap"
    S0=$(date +%s)
    ROT=''
    [ "$ROTATION" = 1 ] && ROT=--rotation
    # (the cells first, then the rotation; the browser's profile goes in the temporary folder, by TMPDIR)
    ( cd "$CLONE" && "$TO" -k 15 "$T" node "$HERE/play4x.mjs" --repo "$CLONE" --spec "$RUN/cases.json" $ROT --night "$DATE" --out "$RUN/play4x.json" \
        --frames "$FRAMES" --profile "$PROFILE" --deadline-s $((T - 30)) --max-cases "$MAX_CASES" ${PLAY_ONLY:+--only "$PLAY_ONLY"} ) > "$RUN/play4x.out" 2> "$RUN/play4x.err"
    echo $? > "$RUN/play4x.code"
    echo $(( $(date +%s) - S0 )) > "$RUN/play4x.sec"
    case "$(cat "$RUN/play4x.code")" in 124|137) reap ;; esac
  else
    note 'no time was left for Play at ×4'
  fi
fi

# ---------------------------------------------------------------------------------------------- cost per frame
if want stepped; then
  KNOWN=$(node "$HERE/mini-result.mjs" --known-traces "$TRACES" --traces-file "$CLONE/tools/perf/traces.mjs" 2>> "$RUN/stepped.err")
  echo "$KNOWN" > "$RUN/traces.txt"
  SIZE=$(node "$HERE/play4x.mjs" --repo "$CLONE" --size-of "$PROFILE" 2>> "$RUN/stepped.err")
  T=$(cap $((STEPPED_MIN * 60)))
  if [ -n "$KNOWN" ] && [ "$T" -ge 60 ]; then
    : > "$RUN/stepped-posts.txt"
    S0=$(date +%s)
    case "$SIZE" in
      [0-9]*x[0-9]*' '[0-9]*)
        echo "$SIZE" > "$RUN/stepped.size"
        ( cd "$CLONE" && PLAYWRIGHT_MJS="$HERE/play4x.mjs" JD_POSTS_FILE="$RUN/stepped-posts.txt" "$TO" -k 15 "$T" node "$CLONE/tools/perf/stepped-cost.mjs" \
            --trace "$KNOWN" --repeats "$REPEATS" --json --viewport "${SIZE% *}" --dpr "${SIZE#* }" ) > "$RUN/stepped.json" 2>> "$RUN/stepped.err" ;;
      *)
        note "stepped-cost ran at its own size: the $PROFILE screen's could not be read from tools/lib/devices.mjs"
        ( cd "$CLONE" && PLAYWRIGHT_MJS="$HERE/play4x.mjs" JD_POSTS_FILE="$RUN/stepped-posts.txt" "$TO" -k 15 "$T" node "$CLONE/tools/perf/stepped-cost.mjs" \
            --trace "$KNOWN" --repeats "$REPEATS" --json ) > "$RUN/stepped.json" 2>> "$RUN/stepped.err" ;;
    esac
    echo $? > "$RUN/stepped.code"
    echo $(( $(date +%s) - S0 )) > "$RUN/stepped.sec"
    case "$(cat "$RUN/stepped.code")" in 124|137) reap ;; esac
  else
    note 'no trace to time (none known, or no time left)'
  fi
fi

# ---------------------------------------------------------------------------------------------- the page's own meters
if want meters; then
  T=$(cap $((METERS_MIN * 60)))
  if [ "$T" -ge 180 ]; then
    S0=$(date +%s)
    # (it begins no view in its last minute, and writes its answer at its end)
    ( cd "$CLONE" && "$TO" -k 15 "$T" node "$CLONE/tools/meter-net.mjs" --night "$DATE" --jobs "$JOBS" --minutes $(( (T - 60) / 60 )) --out "$RUN/meters.json" ) > "$RUN/meters.out" 2> "$RUN/meters.err"
    echo $? > "$RUN/meters.code"
    echo $(( $(date +%s) - S0 )) > "$RUN/meters.sec"
    case "$(cat "$RUN/meters.code")" in 124|137) reap ;; esac
  else
    note "no time was left for the page's own meters"
  fi
fi

# ---------------------------------------------------------------------------------------------- main's health
if want ratchet; then
  # (a batch takes some four minutes: with five there is something to begin. The knob is from the time of the one run, which needed 16)
  [ "$RATCHET_NEED_MIN" -gt 5 ] && RATCHET_NEED_MIN=5
  # (a load that is still over is waited out while there is time for a batch)
  while over "$(load1)" "$LOAD_MAX" && [ "$(cap $((RATCHET_MIN * 60)))" -ge $((RATCHET_NEED_MIN * 60 + 30)) ]; do sleep 30; done
  LB=$(load1)
  echo "$LB" > "$RUN/load-ratchet.txt"
  T=$(cap $((RATCHET_MIN * 60)))
  if over "$LB" "$LOAD_MAX"; then
    echo "the load average was $LB, over $LOAD_MAX: the browser checks were not started" > "$RUN/ratchet.skip"
  elif [ "$T" -lt $((RATCHET_NEED_MIN * 60)) ]; then
    echo "only $((T / 60)) min were left of the lab's $DEADLINE_MIN: no batch of the browser checks was started" > "$RUN/ratchet.skip"
  else
    echo "$T" > "$RUN/ratchet.cap"
    S0=$(date +%s)
    ENDS=$((S0 + T))
    CODE=0
    : > "$RUN/ratchet.out"
    node "$HERE/mini-result.mjs" --plan-checks --run "$RUN" --repo "$CLONE" --work "$WORK" --seconds "$T" --jobs "$JOBS" > "$RUN/batches.txt" 2> "$RUN/ratchet.err"
    [ -s "$RUN/batches.txt" ] || note 'no batch of the browser checks could be made: see ratchet.err'
    while read -r LIMIT IDS; do
      T=$((ENDS - $(date +%s)))
      [ "$T" -ge 60 ] || break
      [ "$LIMIT" -lt "$T" ] && T=$LIMIT
      set --
      for id in $IDS; do set -- "$@" --section-id "$id"; done
      ( cd "$CLONE" && "$TO" -k 20 "$T" node "$CLONE/tools/ratchet.mjs" --jobs "$JOBS" "$@" < /dev/null ) >> "$RUN/ratchet.out" 2>> "$RUN/ratchet.err"
      CODE=$?
      # (one that is cut by the night's end and not by its own limit has no such line, and is not held against its sections)
      case "$CODE" in 124|137) reap; [ "$T" -eq "$LIMIT" ] || break ;; esac
      printf '\n@@batch %s\n' "$CODE" >> "$RUN/ratchet.out"
    done < "$RUN/batches.txt"
    echo "$CODE" > "$RUN/ratchet.code"
    echo $(( $(date +%s) - S0 )) > "$RUN/ratchet.sec"
  fi
fi
load1 > "$RUN/load-after.txt"
finish
