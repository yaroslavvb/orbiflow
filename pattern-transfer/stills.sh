#!/bin/sh
# Make the page's stills again, after a change of a pattern or of the engine. About two minutes on four cores.
#   sh pattern-transfer/stills.sh          PLAYWRIGHT_MJS has to name Playwright's index.mjs where the repository has none
set -e
cd "$(dirname "$0")/.."
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
SIX='632,532,237,*642,23i,3*3,xx,oo'; FOUR='442,432,245,*642,24i,4*2,o,22222'
B="node pattern-transfer/bench.mjs --px 180 --ratio 2"
$B --prints vine-whirl,star-twelve,wave-tomoe --sigs "$SIX" --out "$T/a" &
$B --prints beast-birds,knot-ring,knot-scroll --sigs "$SIX" --out "$T/b" &
$B --prints tile-star,bloom-shutter --sigs "$SIX" --out "$T/c" &
{ $B --prints tile-swell,bloom-lotus --sigs "$FOUR" --out "$T/d"
  $B --prints knot-scroll --sigs 632 --px 300 --knobs '{"net":1}' --out "$T/1"; $B --prints knot-scroll --sigs 532 --px 300 --knobs '{"net":1}' --out "$T/2"
  $B --prints wave-tomoe --sigs 2.3.30 --px 300 --knobs '{"settled":0}' --out "$T/3"; $B --prints wave-tomoe --sigs 2.3.30 --px 300 --out "$T/4"; } &
wait
python3 - "$T" <<'PY'
import glob, os, sys
from PIL import Image
t, out = sys.argv[1], 'docs/pattern-transfer/img/'
os.makedirs(out, exist_ok=True)
for f in glob.glob(t + '/[a-d]/*--*.png'): Image.open(f).convert('RGB').save(out + os.path.basename(f)[:-4] + '.webp', quality=82, method=6)
for i in '1234': Image.open(glob.glob(f'{t}/{i}/*--*.png')[0]).convert('RGB').save(out + f'step-{i}.webp', quality=82, method=6)
print(len(os.listdir(out)), 'stills')
PY
