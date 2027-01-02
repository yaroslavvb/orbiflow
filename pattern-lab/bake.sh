#!/bin/sh
# Make the page's stills and its table again, after a change of a pattern. About a minute on four cores.
#   sh pattern-lab/bake.sh          PLAYWRIGHT_MJS has to name Playwright's index.mjs where the repository has none
set -e
cd "$(dirname "$0")/.."
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
CHIRAL=632,442,333,2222,532,433,237,23i,o,oo; MIRRORED='*632,3*3,4*2,2*32,*532,xx,*x'
for P in quotient,stirred ratchet,pinwheel snub,bent figure,grain; do
  node pattern-lab/bench.mjs sheet --ratio 2 --px 180 --patterns $P --sigs '632,*632,3*3,o,xx,532,237,oo' --out "$T/img" &
done; wait
for S in "$CHIRAL" "$MIRRORED"; do for P in quotient,stirred ratchet,pinwheel snub,bent figure,grain; do
  node pattern-lab/bench.mjs score --patterns $P --sigs "$S" --knobs '{"colours":0,"pitch":3}' --out "$T/score-$P-${#S}.json" > /dev/null &
done; wait; done
python3 - "$T" "$CHIRAL" "$MIRRORED" <<'PY'
import glob, json, os, sys
from PIL import Image
t, chiral, mirrored = sys.argv[1:]
os.makedirs('docs/pattern-lab/img', exist_ok=True)
for f in glob.glob(t + '/img/*.png'):
    Image.open(f).convert('RGB').save('docs/pattern-lab/img/' + os.path.basename(f)[:-4] + '.webp', quality=80, method=6)
left = {}
for f in glob.glob(t + '/score-*.json'):
    for k, v in json.load(open(f)).items(): left.setdefault(k, {}).update(v)
json.dump({'chiral': chiral.split(','), 'mirrored': mirrored.split(','), 'least': .15, 'most': .2, 'left': left}, open('pattern-lab/scores.json', 'w'), indent=1)
PY
