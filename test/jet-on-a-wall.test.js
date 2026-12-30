// jet-on-a-wall.test.js — a jet that stands on a wall of the fluid's piece over which the inks change (src/jets.js, foldJet) is one ball of one ink, as every other jet is.
//
// Seen on Tue 29 Dec 2026 in ff's Jets in three colors: in each of its funnels one ball was half green and half blue, parted by a straight line, and so was the stream that came out of it. A jet stood just where one repeat of the surface meets the next, its image on the other side
// was told by the inks of this one, and so each side showed its half in an ink of its own. The class (principle 0): every surface whose piece carries the colors or the times on its walls, each of its generators given a color, or a part of the period, by itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, setLen, shift } from '../src/model.js';
import { baseFluidDomain, buildFluidDomain, foldPoint, tcSetRetryMs, tcSigOf } from '../src/fluid-domain.js';
import { tcClear, tcInfo, tcParse, tcSet } from '../src/tc-store.js';
import { tcGens } from '../src/tc-kernel.js';
import { inkOfCode, turnInk } from '../src/color-sym.js';
import { buildJets } from '../src/jets.js';
import { dist, frameAt, apply, tx } from '../src/hyp.js';
import { precoded } from '../tools/jets-list.mjs';

tcSetRetryMs(0);
const TUBES = ['ff', 'fx', 'f*', '22f'], RGB = [0.9, 0.3, 0.1];
const LIST = [...new Set([...TUBES, ...precoded().map((x) => x.sig ?? x)])].filter((s) => typeof s === 'string');

/** The jets of a surface under an assignment, on a piece whose walls carry it; null where it has no such piece. */
function laid(sig, law) {
  tcClear();
  const m = makeModel(sig);
  if (m.kind !== 'H') return null;
  tcSet({ ...tcParse(law), sig: tcSigOf(m) });
  const d = buildFluidDomain(m);
  return d.tc && d.colorSym && !tcInfo().problem ? { d, jets: buildJets(m, d).jets } : null;
}
/** What is shown a little way from the jet j, all round it: [the ink that the copy there shows, how far the sheet that the jet is laid on there is from the one that this copy shows]; what a mirror shows of it is left out. */
function round(d, j) {
  const { q } = j, F = frameAt(q, [1 + (q[0] * q[0]) / (1 + q[2]), (q[0] * q[1]) / (1 + q[2]), q[0]]), out = [], r = 0.25 * j.radius;
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * 2 * Math.PI, x = apply(F, [Math.sinh(r) * Math.cos(a), Math.sinh(r) * Math.sin(a), Math.cosh(r)]), f = foldPoint(d, x);
    if (f.flip) continue;
    const c = j.copies.reduce((best, o) => (dist(o.q, f.q) < dist(best.q, f.q) ? o : best));
    // (its image there, as far off as it is: near a point of an order another one may be nearer)
    if (Math.abs(dist(c.q, f.q) - r) > 1e-3 * r) continue;
    const sheets = d.colorSym.sheets || 1;
    out.push([turnInk(d.colorSym, turnInk(d.colorSym, RGB, inkOfCode(d.colorSym, c.c)), f.colorPerm), ((c.s || 0) + sheets - f.colorPerm[2]) % sheets]);
  }
  return out;
}

test('all round a jet the picture shows one ink and one time, wherever on the piece it stands', () => {
  let pieces = 0, places = 0, over = 0;
  for (const sig of LIST) {
    tcClear();
    const m = makeModel(sig); if (m.kind !== 'H') continue;
    const k = tcGens(baseFluidDomain(m)).length, one = (g, by) => Array.from({ length: k }, (_, i) => (i === g ? by : 0)).join('.');
    for (let g = 0; g < Math.min(k, TUBES.includes(sig) ? 4 : 2); g++) for (const law of [`c2.${one(g, 1)}`, `c3.${one(g, 1)}`, `t3.${one(g, 1)}`]) {
      const is = laid(sig, law); if (!is) continue;
      pieces++;
      // (which side of the wall a jet comes to by rounding is another for each of the times, so two of them were on one sheet for a while, and none on the third)
      const sheets = is.d.colorSym.sheets || 1, on = Map.groupBy(is.jets, ({ src }) => src);
      for (const list of on.values()) assert.equal(new Set(list.map(({ inkAt }) => inkAt[2])).size, sheets, `${sig} ${law}: ${list[0].name} has a jet on each of ${sheets} sheets`);
      for (const j of is.jets) {
        const seen = round(is.d, j); if (seen.length < 2) continue;
        places += seen.length;
        const [first] = seen;
        for (const [rgb, sheet] of seen) assert.ok(sheet === first[1] && rgb.every((v, i) => Math.abs(v - first[0][i]) < 1e-6), `${sig} ${law}: ${j.kind}${j.fi} shows ${rgb.map((v) => v.toFixed(2))} on sheet ${sheet} on one side, and ${first[0].map((v) => v.toFixed(2))} on sheet ${first[1]} on the other`);
        over += is.d.walls.some(({ w, colorSwap }) => colorSwap && Math.abs(j.q[2] * w[2] - j.q[0] * w[0] - j.q[1] * w[1] - j.q[2]) < 1e-3 * j.q[2]);
      }
    }
  }
  assert.ok(pieces >= 70 && places > 20000 && over >= 12, `${pieces} pieces, ${places} places, ${over} jets on such a wall`);
});

test('and it has the first color in the copy that it blows into: of ff in three colors every ball of a repeat blows in the color of that repeat', () => {
  for (const [sig, law] of [['ff', 'c3.1'], ['f*', 'c3.0.1']]) {
    const { d, jets } = laid(sig, law), on = jets.filter(({ q }) => d.walls.some(({ w, colorSwap }) => colorSwap && Math.abs(q[2] * w[2] - q[0] * w[0] - q[1] * w[1] - q[2]) < 1e-3 * q[2]));
    assert.ok(on.length, `${sig}: none stands on such a wall any more`);
    assert.ok(jets.every(({ tccNow }) => tccNow === 0), `${sig}: ${jets.map(({ tccNow }) => tccNow)}`);
    for (const { q, ahead } of on) assert.ok(q[0] * ahead[0] < 0, `${sig}: a jet at ${q[0].toFixed(2)} blows out of the piece, ${ahead}`);
  }
});

// (short tubes have a piece of as many copies as there are colors, and from a Length of 2.28 on, in three, its walls carry them. The rule held on the walls alone at first, and as the slider went by that Length one ball in each of ff's funnels went from blue to green)
test('and so it is at every Length, whether the piece has copies for the colors or carries them on its walls: under a slider no ball of ff changes its color or its time', () => {
  const along = ({ q }) => Math.asinh(q[0] / Math.hypot(1, q[1])), main = (rgb) => 'rgb'[rgb.indexOf(Math.max(...rgb))];
  for (const law of ['c2.1', 'c3.1', 't2.1']) {
    tcClear();
    const m = makeModel('ff'), kinds = new Set(), seen = new Set(); tcSet({ ...tcParse(law), sig: tcSigOf(m) });
    for (let len = 0.8; len < 3.4; len += 0.0471) {
      setLen(m, Number(Object.keys(m.st.cuts)[0]), len);
      const d = buildFluidDomain(m), { jets } = buildJets(m, d); assert.ok(d.tc && !tcInfo().problem, `${law} at ${len}: ${tcInfo().problem}`); kinds.add(!!d.times);
      /** What the ball of the funnel `fi` that stands at `x` along the line shows there. */
      const shown = (fi, x) => { for (const j of jets) if (j.kind === 'funnel' && j.fi === fi) for (const c of j.copies) if (Math.abs(along(c) - x) < 2e-3) return law[0] === 't' ? j.tph : main(d.times ? turnInk(d.colorSym, j.hue.a, inkOfCode(d.colorSym, c.c)) : j.hue.a); return null; };
      // (the one where the middle repeat ends on the left blows on to the left: into the repeat that has the other funnel's ball at its middle, a Length away)
      const ball = shown(1, -len / 2), next = shown(0, -len); seen.add(ball);
      assert.ok(ball !== null && ball === next && ball !== shown(0, 0), `ff ${law} at a Length of ${len.toFixed(3)}: it shows ${ball}, and the repeat that it blows into ${next}`);
    }
    assert.equal(seen.size, 1, `${law}: ${[...seen]}`); if (law === 'c3.1') assert.equal(kinds.size, 2);
  }
});

// (the page lays the jets of the surface of now on a piece of a moment ago: slider-pace.js. Held to a piece of its own Length alone the rule above was true, and under the hand it was not: with the first new piece of a pull ff's ball on the wall, or the small ones far out, took the next
//  repeat's color, and their streams had two until the slider stopped. On the page before it was so as the tube grew longer, on every chart. Seen in Chrome, Tue 29 Dec 2026)
test('so it is while the slider moves too, when the piece is of a moment ago: each jet of a tube stands at its share of the way round, and has the color and the time that it has at rest', () => {
  const along = (q) => Math.asinh(q[0] / Math.hypot(1, q[1])), off = (q) => Math.asinh(q[1]), LAWS = { ff: ['c2.1', 'c3.1', 't2.1', 't3.1'], fx: ['c2.1', 'c3.1', 't2.1'], 'f*': ['c2.1.0', 'c2.0.1', 'c3.0.1', 't2.0.1'] };
  const all = (m, d) => buildJets(m, d).jets.flatMap((j) => j.copies.map((c) => ({ x: along(c.q), y: off(c.q), of: j.kind + j.fi, says: `${(d.times && j.hue ? turnInk(d.colorSym, j.hue.a, inkOfCode(d.colorSym, c.c)) : j.hue?.a ?? []).map((v) => v.toFixed(3))} ${j.tph ?? ''} ${c.on ?? ''}` })));
  let n = 0;
  for (const [sig, laws] of Object.entries(LAWS)) for (const law of laws) for (const len of [1.1, 1.9, 2.4, 3.7]) for (const slid of [0, 0.37]) for (const by of [-0.04, -0.01, 0.01, 0.04]) {
    tcClear();
    const m = makeModel(sig), cut = Number(Object.keys(m.st.cuts)[0]); setLen(m, cut, len); shift(m, tx(slid)); tcSet({ ...tcParse(law), sig: tcSigOf(m) });
    const d = buildFluidDomain(m); if (!d.tc || tcInfo().problem) continue;
    const rest = all(m, d); setLen(m, cut, len + by); const now = all(m, d);
    for (const a of rest) {
      const there = now.find((b) => b.of === a.of && Math.hypot(b.x - a.x, b.y - a.y) < 0.02 && b.says === a.says);
      n++; assert.ok(there, `${sig} ${law}, ${len} long and by now ${(len + by).toFixed(2)}, slid by ${slid}: ${a.of} at ${a.x.toFixed(3)}, ${a.y.toFixed(3)} shows ${a.says}, and by now ${now.filter((b) => b.of === a.of && Math.hypot(b.x - a.x, b.y - a.y) < 0.1).map((b) => `${b.says} at ${b.x.toFixed(3)}`)}`);
    }
  }
  tcClear(); assert.ok(n > 8000, `${n} places`);
});
