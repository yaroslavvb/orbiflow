// jets-nozzle.test.js — the size of the Jets' nozzles (src/nozzle.js) as the engine lays it. (Its row in the menu is nozzle-row.test.js's.)
//
// His word, typed Mon 28 Dec 2026, about 16:54, after Orbiflow Mini had got the very small nozzle: "Can you make this a parameter to Jets, which appears on long press? I want to
// experiment with it. Identify the relevant parameter which lets me get the old view and the new view". It is the width of a jet's ink, TUNE.ink. The flow is the same at any size: so
// fluid is under a narrow nozzle for a shorter time, and laid as fast as ever its streams were dim; and it goes several of its widths in a step, and they were strings of beads. Such a
// nozzle lays its ink as many times as fast as it is narrower, along the way that the fluid goes from one lay to the next (NARROW_INK_GLSL, fluid-shaders-common.js).
//
// In the dark half of its beat it stands open to the full size: black ink widens no stream, and narrow it left the ink of the beat before bare at its sides (QUEUE.md, item 73).
//
// Held here: at the full size nothing is another; at any other the jets' ink alone is laid so, by every program there is for it, each run by its own text with the numbers that
// the engine handed it; and a stream has the same ink in it at any size. What a zoom window makes of it is in stream-ink.test.js too, and the film of time that runs backwards in
// fluid-walk.test.js.
import { createFluidStep } from '../src/fluid-step.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { buildFluidDomain, starterSplats, strokeSplats } from '../src/fluid-domain.js';
import { buildJets, jetDarkMix, jetPackets, setJetLook, TUNE } from '../src/jets.js';
import { inkPlaces } from '../src/jet-packets.js';
import { JETS_NOZZLE, nearMirror, NOZZLE_LEAST } from '../src/nozzle.js';
import { inkKind, NARROW_INK_GLSL } from '../src/fluid-shaders-common.js';
import { tellLongs } from '../src/fluid-zoom-step.js';
import { encodeSplatGain } from '../src/fluid-zoom-core.js';
import { buildSubstepSplatQueue, fluidSubstepsForQueue } from '../src/fluid-substeps.js';
import { INK_TILE } from '../src/fluid-gl-ink.js';
import { createSparkBirths } from '../src/fluid-spark-births.js';
import { resetFlags, setFlags } from '../src/flags.js';
import { dist, fromDisc, mul, rot, toDisc, tx } from '../src/hyp.js';
import { tcClear, tcParse, TC_PERIOD, tcSet } from '../src/tc-store.js';
import { tcSigOf, tcSetRetryMs } from '../src/fluid-domain.js';
import { tangentBasis } from '../src/fluid-domain-copies.js';
import { flatEngine } from './_fluid-card.js';
import { shader } from './_glsl-card.js';

/** The full size first, beside which every other is set, and among those the one that the page opens with. */
const SIZES = [1, JETS_NOZZLE, 0.5, 0.2, NOZZLE_LEAST];
/** What `go` gives with the nozzles at that size. */
function at(size, go) { const was = TUNE.ink; TUNE.ink = size; try { return go(); } finally { TUNE.ink = was; } }
const pieceOf = (sig) => { const m = makeModel(parseSignature(sig)), d = buildFluidDomain(m); return { m, d, set: buildJets(m, d) }; };
/** A packet but for where its ink is laid, if that is elsewhere than it blows (inkPlaces), and by what its nozzle is longer than wide there (inkLongs). */
const bare = ({ inkUv, inkLong, copies, splats, ...rest }) => { const of = copies?.map(({ ink, long, ...c }) => c); return { ...rest, ...(copies && { copies: of }), ...(splats && { splats: of }) }; };
const near = (a, b, by = 1e-12) => Math.abs(a - b) <= by * Math.max(1e-9, Math.abs(b));
const isBlack = (pkt) => pkt.color.every((x) => x === 0);
/** The size of the nozzle that a jet's packet is of: how many times as fast it is laid tells it. */
const sizeOf = (pkt) => 1 / pkt.inkRate;
/** When a jet that has a round of its own is at the part `ph` of it: its flash is at the beginning, and jetDarkMix is whole from .5 to .9. */
const momentOf = (j, ph) => (4.6 + 0.43 * (j.index % 5)) * (ph - 0.6180339887498949 * j.index + 40);

test('at another size a jet lays a narrower spot as many times as fast, a well is a smaller ball that is laid as fast as ever, and nothing else of a step is another', () => {
  assert.deepEqual([JETS_NOZZLE, TUNE.ink], [0.8, 0.8], 'the page opens a little below the large soft ball');
  let jets = 0, wells = 0, sparks = 0, elsewhere = 0;
  for (const look of ['glow', 'fill']) {
    setJetLook(look);
    // (a wallpaper, a strip, a rosette, the disc with corners, cusps and funnels, and balls)
    for (const sig of ['2222', '632', '22i', '6.', '*642', '*238', '3333', '*23i', 'oo', '432', '222']) {
      // (each size has jets of its own, for a jet keeps count of its sparks)
      const steps = SIZES.map((size) => at(size, () => { const { set } = pieceOf(sig); return Array.from({ length: 40 }, (_, k) => jetPackets(set, 1 + 0.11 * k, 1 / 60)); }));
      SIZES.forEach((size, n) => steps[n].forEach((packets, k) => {
        assert.equal(packets.length, steps[0][k].length);
        packets.forEach((pkt, i) => {
          const { radius, dyeRadius, inkRate, ...rest } = pkt, { radius: radius1, dyeRadius: dyeRadius1, inkRate: rate1, ...own } = steps[0][k][i], name = `${look}, ${sig} at ${size}`;
          assert.deepEqual(bare(rest), own, `${name}: the pushes, the places, the colours and the sparks`);
          const isElsewhere = !!(pkt.inkUv || pkt.copies?.[0].ink); elsewhere += isElsewhere;
          assert.ok(!isElsewhere || (size < 1 && !pkt.inkOnly), `${name}: only a jet's ink is laid elsewhere than it blows, and none at the full size`);
          // (black ink may be laid wider, up to that of the full size: the next test)
          const its = !pkt.inkOnly && isBlack(pkt) ? sizeOf(pkt) : size;
          assert.ok(near(dyeRadius, its * dyeRadius1), `${name}: ${dyeRadius} wide, for ${dyeRadius1}`);
          if (pkt.inkOnly) { assert.ok(near(radius, size * radius1) && inkRate === undefined, `${name}: a well`); wells++; } else { assert.equal(radius, radius1, `${name}: a jet pushes as wide as ever`); assert.ok(near(inkRate, 1 / its) && its > size - 1e-12 && its <= 1 && rate1 === 1, `${name}: a jet's ink ${inkRate} times as fast`); jets++; }
          sparks += pkt.sparks || 0;
        });
      }));
    }
  }
  setJetLook('glow');
  assert.ok(jets > 5000 && wells > 500 && sparks > 100 && elsewhere > 500, `${jets} jets, ${elsewhere} beside a mirror, ${wells} wells, ${sparks} sparks`);
  // (a jet that is narrow of itself has two steps of the fluid to a frame, and one where it is slow. How many it has is not to go by its ink)
  const steps = SIZES.map((size) => at(size, () => ['*238', '*248', '238', '*642', '2222'].flatMap((sig) => { const { d, set } = pieceOf(sig); return [0.15, 0.3, 0.6, 1].map((part) => Array.from({ length: 20 }, (_, k) => fluidSubstepsForQueue(jetPackets(set, 1 + 0.21 * k, 1 / 60, part * TUNE.speed), d)).join('')); })));
  assert.ok(steps[0].some((x) => x.includes('2')) && steps[0].some((x) => x.includes('1')), String(steps[0]));
  for (const other of steps) assert.deepEqual(other, steps[0]);
});

// Tue 29 Dec 2026, when the page came to open with nozzles of 0.8: beside each mouth of its own opening view two grey eyes stood in the dark half of the beat, close up on his laptop, *442 had grey-green commas and *2222 blue strips along the yellow stem. The ink of the beat before was
// left bare at the sides of the narrower black. Over 46 surfaces of every kind the light within 1.7 radii of a mouth is half of that since (2.4 of a hundred for 5.1), and what there is in the whole picture 98 of a hundred.
// (Below a half the black is twice as wide as the thread, and no wider: at 0.2 black as wide as at the full size cut the thin old threads that run past the mouth.)
test('in the dark half of its beat a narrow nozzle stands open: while its ink is black it is laid as one of the full size lays it, as wide, as fast and in the same place, or twice as wide from one below a half; and no ink that has any light is any wider', () => {
  let same = 0, lit = 0, half = 0; setJetLook('glow');
  for (const sig of ['2222', '*442', '*2222', '**', '22i', '6.', '*642', '*238', '3333', '*23i', '432', '*532', '*']) {
    const { set } = pieceOf(sig);
    for (const j of set.jets) {
      for (const size of SIZES.slice(1)) {
        // (it takes a twenty-fifth of the round to open and as long to shut at the size that the page opens with, and longer where it has farther to go: a tenth from 0.6 on)
        const open = Math.min(1, 2 * size), EDGE = size < 0.6 ? 0.1 : 0.04; let before = size, closing = false;
        for (let ph = 0.003; ph < 1; ph += 0.007) {
          const t = momentOf(j, ph), k = set.jets.indexOf(j), [mine, full] = [size, 1].map((z) => at(z, () => jetPackets(set, t, 1 / 60)[k])), its = sizeOf(mine), name = `${sig} at ${size}, ${j.name} at ${ph.toFixed(3)} of its round`;
          assert.deepEqual(mine.color, full.color, `${name}: the colour goes by no size`);
          if (!isBlack(mine)) { assert.ok(near(its, size), `${name}: ink with light in it is laid by a nozzle of ${its}`); lit++; }
          if (ph > 0.5 + EDGE + 0.001 && ph < 0.9 - EDGE - 0.001) { 
            assert.ok(jetDarkMix(j.index, t) === 1 && near(its, open), `${name}: it stands open to ${its}`);
            const { sparks: _a, ...x } = mine, { sparks: _b, ...y } = full, places = inkPlaces(j, open);
            if (open === 1) assert.deepEqual(x, y, `${name}: the packet is that of the full size`);
            else { assert.ok(near(x.dyeRadius, open * y.dyeRadius)); assert.deepEqual(x.inkUv ? [x.inkUv] : x.copies?.[0].ink ? x.copies.map((c) => c.ink) : null, places, `${name}: it lays it where one so large does`); }
            same++;
          }
          // (and it opens and shuts by degrees, for what lies about it is wiped by it: no more than a quarter of the way in a hundredth of a round)
          closing ||= its < before - 1e-12; assert.ok(closing ? its <= before + 1e-12 : its >= before - 1e-12, `${name}: it opens once, and shuts once`); assert.ok(Math.abs(its - before) < 0.3 * (open - size) + 1e-9, `${name}: from ${before} to ${its}`); if (its > size + 1e-9 && its < open - 1e-9) half++;
          // (nor does its rim go faster than by a tenth of its own width meanwhile. At 0.5 it went by a quarter: the mouths of *4• at 3 times, black in the middle of bright ink, were half as wide a sixth of a second later, each beat, and a square of the picture leapt by 79 of 255 where it leaps by 32 since and at the full size)
          assert.ok(Math.abs(its - before) < 0.11 * size, `${name}: from ${before} to ${its} in a step, ${(Math.abs(its - before) / size).toFixed(3)} of its width`); before = its;
        }
      }
    }
  }
  assert.ok(same > 5000 && lit > 5000 && half > 500, `${same} of the full size, ${half} on the way, ${lit} lit`);
  // (by day no ink goes black, and in Fill none: there nothing opens)
  const was = TUNE.hot;
  try {
    for (const [look, hot] of [['glow', 0], ['fill', was]]) { setJetLook(look); TUNE.hot = hot; for (const sig of ['*442', '3333', '432']) { const { set } = pieceOf(sig); for (let i = 0; i < 60; i++) for (const p of at(0.5, () => jetPackets(set, 1 + 0.17 * i, 1 / 60))) if (!p.inkOnly) assert.ok(near(sizeOf(p), 0.5) && !isBlack(p), `${look}, ${hot}: ${sig}`); } }
  } finally { TUNE.hot = was; setJetLook('glow'); }
});

// ---- beside a mirror

/** How far apart two places are on a piece's surface. */
const apart = (d) => (d.kind === 'H' ? dist : d.kind === 'S' ? (a, b) => 2 * Math.asin(Math.min(1, Math.hypot(...a.map((x, i) => x - b[i])) / 2)) : (a, b) => { const u = a[0] - b[0] - Math.round(a[0] - b[0]), v = a[1] - b[1] - (d.frieze ? 0 : Math.round(a[1] - b[1])); return Math.hypot(u * d.e1[0] + v * d.e2[0], u * d.e1[1] + v * d.e2[1]); });
/** Every copy of the jets of `set`: { j, at: where it blows, ink: where its ink is laid at the size that the nozzles have }. On a flat piece the images under its own turns and mirrors. */
function copiesOfJets(d, set) {
  const images = (uv) => d.syms.map(({ M, t }) => [M[0] * uv[0] + M[1] * uv[1] + t[0], M[2] * uv[0] + M[3] * uv[1] + t[1]]);
  return set.jets.flatMap((j) => { const laid = inkPlaces(j), at = j.uv ? images(j.uv) : j.copies.map((c) => c.q || c.p), ink = !laid ? at : j.uv ? images(laid[0]) : laid; return at.map((p, i) => ({ j, at: p, ink: ink[i], laid: !!laid })); });
}

/** Surfaces with mirrors of every kind, by themselves and between corners, and some under a law of colours or of time. */
const MIRRORS = [['*442'], ['*632'], ['*2222'], ['3*3'], ['4*2'], ['2*22'], ['*22i'], ['*642'], ['*238'], ['*732'], ['*3333'], ['2*33'], ['*432'], ['*532'], ['2*3'], ['*66'], ['**'], ['22*'], ['*x'], ['***'], ['2*'], ['i*'], ['*ii'], ['*.'], ['*22*'], ['o**'], ['*3*'], ['*2*'], ['*i*'], ['f*'], ['*'], ['*3*', 't2.r0.0'], ['*2*', 't2.0.0.r0'], ['**', 't2.1.0.1'], ['22*', 't2.0.1.1'], ['*442', 't2.0.0.r0'], ['*442', 'c2.0.0.1_t2.0.0.1'], ['*642', 'c2.0.0.1_t2.0.0.1'], ['*642', 't2.r0.0.0'], ['*432', 't2.0.0.1']];
/** Such a surface with its law: its piece and its jets. */
function under(sig, text) { const m = makeModel(parseSignature(sig)); tcClear(); if (text) tcSet({ ...tcParse(text), sig: tcSigOf(m) }); const d = buildFluidDomain(m); return { d, set: buildJets(m, d), name: `${sig} ${text || ''}` }; }

// The jets of a mirrored corner blow along the mirror, each beside its image, and those of a mirror by itself away from it, back to back. At the full size the two inks just meet on it. When the page came to open at 0.8 (Tue 29 Dec 2026) a dark line stood between them in its own opening view, and in the window of a zoom a hard black slit.
test('a jet beside a mirror and its image in that are one plume at any size: their inks go as much nearer to the mirror as they are narrower and a little more, straight towards each other, and the pushes stay', () => {
  // (the little more: 5 % at the size that the page opens with, none at the full size, and never so much that the two are one spot. Without it ∗732 had a dark line down each stem from 6 times on, 249 px of it on his laptop at 3.4 s of the round where the full size has 34)
  assert.deepEqual([1, 0.8, 0.5].map((size) => +nearMirror(size).toFixed(6)), [1, 0.76, 0.4375]);
  for (let size = 1; size > 0.1; size -= 0.05) { const a = nearMirror(size), b = nearMirror(size - 0.05); assert.ok(b < a && a <= size && a > 0.75 * size, `${size.toFixed(2)}: ${a}`); }
  tcSetRetryMs(0);
  let pairs = 0;
  try {
    for (const [sig, text] of MIRRORS) {
      const { d, set, name } = under(sig, text), far = apart(d), beside = set.jets.filter((j) => j.off);
      assert.ok(beside.length > 0 && !!d.tc === !!text, `${name}: ${beside.length} stand beside a mirror${d.tc ? '' : ', and no law'}`);
      // (all of them, but where a mirror costs time or a colour: there the two sides are of two kinds)
      if (!text) assert.deepEqual(set.jets.filter((j) => j.kind === 'mirror' && !j.off).map((j) => j.name), [], `${name}: every mirror's own jet is told`);
      // (near enough for their inks to meet, which end some 1.3 of a nozzle's radii out and are soft there: those of a row, which are farthest, just touch)
      for (const j of beside) assert.ok(/^(corner|mirror)$/.test(j.kind) && j.off > 0.95 * j.radius && j.off < 1.61 * j.radius, `${name}: ${j.name} is ${(j.off / j.radius).toFixed(2)} of its radii from the mirror`);
      for (const size of SIZES) at(size, () => {
        const all = copiesOfJets(d, set);
        for (const a of all) {
          assert.equal(a.laid, !!a.j.off && size < 1, `${name} at ${size}: ${a.j.name}`);
          if (!a.laid) continue;
          // (its image is a copy of the same jet, or where colours or times are on of another; and near the piece's rim it may be none of those that are listed)
          const b = all.find((o) => o !== a && Math.abs(far(o.at, a.at) - 2 * a.j.off) < 1e-6 && Math.abs(far(o.ink, a.ink) - 2 * nearMirror(size) * a.j.off) < 1e-6);
          // (and the two are of one kind: where a mirror costs time or a colour its two sides are two plumes, and stand where they stood)
          if (b) {
            pairs++; assert.ok(Math.abs(far(a.at, a.ink) - (1 - nearMirror(size)) * a.j.off) < 1e-6, `${name} at ${size}: ${a.j.name} goes the shortest way`);
            assert.deepEqual([b.j.tph, !!b.j.tback, b.j.tccNow], [a.j.tph, !!a.j.tback, a.j.tccNow], `${name}: ${a.j.name} and its image ${b.j.name} are of one time and one colour`);
          }
          else assert.ok(all.filter((o) => o.j === a.j).indexOf(a) > 0, `${name} at ${size}: the first copy of ${a.j.name} has its image, and their inks are ${2 * nearMirror(size)} times as far apart as the mirror is`);
        }
        // Every way in which a step is handed on keeps the places: whole, and as the half of a frame's step (fluid-substeps.js). There a copy was made anew without its own once, and the ink was laid where the jet blows.
        const packets = jetPackets(set, 2.3, 1 / 60), halves = [false, true].map((last) => buildSubstepSplatQueue(packets, 0.5, last)), places = (p) => p.inkUv || p.copies?.map((c) => c.ink), longs = (p) => p.inkLong || p.copies?.map((c) => c.long);
        // (each at the size that it has at that moment: the one that is set, or in the dark half of its beat a larger one)
        set.jets.forEach((j, i) => { const its = inkPlaces(j, sizeOf(packets[i])), want = !its ? (d.kind === 'E' ? undefined : j.copies.map(() => undefined)) : d.kind === 'E' ? its[0] : its; for (const list of [packets, ...halves]) { assert.deepEqual(places(list[i]), want, `${name} at ${size}: the packet of ${j.name}`); assert.deepEqual(longs(list[i]), longs(packets[i]), `${name} at ${size}: and how long its nozzle is`); } });
      });
    }
  } finally { tcClear(); tcSetRetryMs(400); }
  assert.ok(pairs > 1000, `${pairs} pairs`);
});

/** How far behind the i-th copy of a jet its ink is laid when that is `at`, in the jet's radii: so much of the way there lies against the way that it blows. */
function behindOf(d, j, at, i) {
  if (d.kind === 'E') { const [u, v] = at.map((x, k) => x - j.uv[k]); return -dot([u * d.e1[0] + v * d.e2[0], u * d.e1[1] + v * d.e2[1]], j.ahead) / j.radius; }
  const c = j.copies[i], s = apart(d)(c.q || c.p, at); if (d.kind === 'S') return (-dot(at, c.a) * (s / Math.sin(s))) / j.radius;
  const { e1, e2 } = tangentBasis(toDisc(c.q)), a = e1.map((x, k) => c.a[0] * x + c.a[1] * e2[k]); return (-(at[0] * a[0] + at[1] * a[1] - at[2] * a[2]) * (s / Math.sinh(s))) / j.radius;
}
/** On a curved piece, the i-th copy of a jet: [its way, the way that is told at the place `at` of its ink, `l`], each by how much of it goes along the shortest line from the one to the other, and across it. */
function waysAlong(d, { copies }, l, at, i) {
  const c = copies[i], p = c.q || c.p, isH = d.kind === 'H', sign = isH ? -1 : 1, inner = (u, v) => u[0] * v[0] + u[1] * v[1] + sign * u[2] * v[2], [C, S] = isH ? [-inner(p, at), Math.sqrt(inner(p, at) ** 2 - 1)] : [inner(p, at), Math.sqrt(1 - inner(p, at) ** 2)];
  const [t, t2] = [p.map((x, k) => (at[k] - C * x) / S), at.map((x, k) => (C * x - p[k]) / S)], side = [0, 1, 2].map((k) => (k === 2 ? sign : 1) * (p[(k + 1) % 3] * at[(k + 2) % 3] - p[(k + 2) % 3] * at[(k + 1) % 3]) / S);
  const inSpace = (v, q) => { if (!isH) return v; const { e1, e2 } = tangentBasis(toDisc(q)); return e1.map((x, k) => v[0] * x + v[1] * e2[k]); };
  return [[inSpace(c.a, p), t], [inSpace(l, at), t2]].map(([v, on]) => [inner(v, on), inner(v, side)]);
}
/**
 * How much fluid has ink on it in a step once it is past a nozzle beside a mirror and its image there, which lay theirs `at` from it, `size` wide and `long` times as long (all in radii of the full size; `off`: where one of that size stands): where the fluid goes along the mirror,
 * a radius a step; and `away`, where it goes away from it, ever faster, as it does before a jet that blows away from a mirror by itself.
 */
function inkedFlow({ off, at, size, long }, away) {
  const wide = 2 / 200, spots = (x, y, l) => Math.min(1.2, Math.exp(-(((x - at) / l) ** 2 + y * y) / size ** 2) + Math.exp(-(((x + at) / l) ** 2 + y * y) / size ** 2)); let flow = 0;
  for (let i = 0; i < (away ? 200 : 500); i++) {
    const beside = (i + 0.5) * wide; let depth = 0;
    // (the way of the fluid that comes by there, so far beside the middle of the stream 6 radii from the mirror, back to where it was; or by there from the mirror)
    if (away) for (let t = 0.05; t < 12 * off; t += 0.1) { const far = Math.exp(t / off), y = beside * far; if (y > 5) break; depth += (0.15 / size) * spots(6 / far, y, long); } else for (let x = -4; x < 4; x += 0.1) depth += (0.15 / size) * spots(beside, x, 1);
    flow += (away ? 6 / off : 1) * wide * (1 - Math.exp(-depth));
  }
  return flow;
}

// A mirror by itself has one jet, which blows away from it. Near to the mirror the fluid is slow, and a nozzle that stands nearer to it because it is narrow takes less of it along than one of its width does beside a corner: the streams of ** at 0.2 were lit over 10.3 % of a fine
// picture, and are over 14.6 since the nozzle is longer there (Wed 30 Dec 2026; QUEUE.md, item 73).
test('a nozzle whose ink went back towards the mirror behind it is as much longer along its jet: so the stream that leaves a mirror by itself has at any size about the part of its ink that one along a mirrored corner has; and at the full size every nozzle is round', () => {
  tcSetRetryMs(0); let straight = 0, aslant = 0, round = 0; const seen = new Set();
  try {
    for (const [sig, text] of MIRRORS) {
      const { d, set, name } = under(sig, text);
      for (const size of SIZES) at(size, () => jetPackets(set, 2.3, 1 / 60).slice(0, set.jets.length).forEach((pkt, k) => {
        const j = set.jets[k], its = sizeOf(pkt), places = pkt.uv ? [pkt.inkUv] : pkt.copies.map((c) => c.ink), told = pkt.uv ? [[pkt.inkLong, j.ahead]] : pkt.copies.map((c, i) => [c.long, j.copies[i].a]), what = `${name} at ${size}: ${j.name}`;
        told.forEach(([l, a], i) => {
          if (!places[i]) { assert.equal(l, undefined, `${what}: a nozzle that stands where the jet blows is round`); round++; return; }
          const behind = behindOf(d, j, places[i], i), long = 1 / (1 - dot(l || [0, 0, 0], l || [0, 0, 0]));
          assert.ok(Math.abs(long - 1 - Math.max(0, behind)) < 1e-6, `${what}, copy ${i}: ${long.toFixed(3)} times as long as wide, and its ink ${behind.toFixed(3)} radii behind it`);
          // (along its jet: on a curved piece as that way lies where the ink is laid)
          const many = Math.hypot(...l); if (d.kind === 'E') assert.ok(Math.abs(dot(l, a) - many) < 1e-9, `${what}: along its jet`);
          else { const [own, its] = waysAlong(d, j, l, places[i], i); assert.ok(Math.hypot(its[0] - many * own[0], its[1] - many * own[1]) < 1e-6 * many, `${what}, copy ${i}: along its jet, ${own} and ${its.map((x) => x / many)}`); }
          // (a mirror by itself is straight behind its jet; behind those of a row, which are turned a little, and of a corner it is aside)
          const isStraight = Math.abs(behind * j.radius - (1 - nearMirror(its)) * j.off) < 1e-6; if (isStraight) straight++; else { assert.ok(behind * j.radius < 0.9 * (1 - nearMirror(its)) * j.off, what); aslant++; }
          const off = j.off / j.radius, key = `${off.toFixed(2)} ${its.toFixed(3)}`; if (!isStraight || its > size + 1e-9 || seen.has(key)) return;
          seen.add(key);
          const part = (away, l) => inkedFlow({ off, at: nearMirror(its) * off, size: its, long: l }, away) / inkedFlow({ off, at: off, size: 1, long: 1 }, away), corner = part(false, 1), mine = part(true, long), least = { 0.8: 0.93, 0.5: 0.8, 0.2: 0.45, 0.1: 0.35 }[size];
          assert.ok(mine > least * corner && mine < 1.1 * corner, `${what}: its stream has ${mine.toFixed(3)} of the ink of the full size's, a corner's ${corner.toFixed(3)}, and a round one's there ${part(true, 1).toFixed(3)}`);
        });
      }));
    }
  } finally { tcClear(); tcSetRetryMs(400); }
  assert.ok(straight > 200 && aslant > 1000 && round > 1000 && seen.size >= 4, `${straight} straight before a mirror, ${aslant} at corners, ${round} round, ${seen.size} streams`);
});

test('only the ink of a jet is laid faster: a stroke of the pencil, a well, and the splats of the prints that are no Jets are told to the programs as ever, whatever size the nozzles have', () => {
  const kinds = {};
  for (const size of SIZES) at(size, () => {
    for (const [sig, from, to] of [['442', { z: [0.1, 0.05] }, { z: [0.16, 0.06] }], ['*642', { z: [0.1, 0.05] }, { z: [0.13, 0.06] }], ['432', { z: [0.1, 0.2] }, { z: [0.15, 0.2] }]]) {
      const { m, d, set } = pieceOf(sig), jets = [], wells = [];
      for (let k = 0; k < 12; k++) for (const p of jetPackets(set, 1 + 0.3 * k, 1 / 60)) if (p.inkOnly) wells.push(p); else if (!isBlack(p)) jets.push(p);
      const told = (list, push = true) => [...new Set(list.map((p) => `${inkKind(p)} ${p.stream ? 'stream' : encodeSplatGain(p, push).toFixed(2)}`))];
      const strokes = [{}, { inkScale: 0.4, zoom: 6 }].flatMap((o) => strokeSplats(m, d, from, to, [0.3, 0.8, 0.8], o));
      assert.ok(strokes.length > 1 && strokes.some((p) => p.alphaGain !== 1) && wells.length && jets.length, `${sig}: strokes, wells and jets`);
      const mine = { strokes: told(strokes), starters: told(starterSplats(d, 2)), wells: told(wells, false) };
      assert.deepEqual(mine, (kinds[sig] ||= mine), `${sig} at ${size}: these are told what they are told at the full size`);
      assert.deepEqual(mine.wells, ['1 1.00']); for (const s of [...mine.strokes, ...mine.starters]) assert.ok(s.startsWith('0 '), `${sig}: ${s}`);
      // (a jet's: 0 at the full size, as a soft spot always was; and below that minus so many times as fast. On the ball its window is told so too, and in the others by a number of their own)
      const rate = 1 / size, kind = size === 1 ? 0 : -rate;
      assert.deepEqual(told(jets), [`${kind} ${d.kind === 'S' ? kind.toFixed(2) : 'stream'}`], `${sig} at ${size}`);
    }
  });
});

// ---- the law, by itself

const law = shader(`#version 300 es\n${NARROW_INK_GLSL}void main() {}`), dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
/** How much of a soft spot `wide` fluid has that goes past it, `d` from its middle to the place: the mean over the way from `from` to `from + 1` of `way`, and how much where that comes nearest. Added up, and not by the shaders' own formula. */
function onWay(d, way, wide, from = -0.5) {
  const parts = 400; let sum = 0, most = 0;
  for (let i = 0; i < parts; i++) { const t = from + (i + 0.5) / parts, w = Math.exp(-d.reduce((s, x, k) => s + (x + t * way[k]) ** 2, 0) / (wide * wide)); sum += w / parts; most = Math.max(most, w); }
  return [sum, most];
}
/** How many times as fast a nozzle is laid that is `rate` times narrower than the full size and asks to be `r` wide, where nothing is laid narrower than `least`. */
const timesOf = (rate, r, least) => (rate > 1 ? Math.max(1, (rate * r) / Math.max(r, least)) : 1);

test('a stream has the same ink in it at any size, whole along its length: what fluid gets on its way past a nozzle is one number', () => {
  // (the ink that a place y beside the middle of a stream has once it is past, laid once a step on fluid that goes `pace` of a full size's radii in one; `phase`: where in a step it comes by)
  const laid = (size, pace, y, phase) => {
    let depth = 0; const steps = Math.ceil(4 / pace) + 1, r = size, times = law.call('inkTimes', size < 1 ? -1 / size : 0, r, r);
    for (let k = -steps; k <= steps; k++) { const x = (k + phase) * pace; depth += 1.5 * times * (times > 1 ? law.call('spotOnWay', x * x + y * y, x * pace, pace * pace, 1 / (r * r)) : Math.exp(-(x * x + y * y) / (r * r))); }
    return 1 - Math.exp(-depth);
  };
  let worst = 0, uneven = 0, beads = 0;
  for (const pace of [0.2, 0.4, 0.8, 1.2, 1.6]) for (const y of [0, 0.4, 0.8, 1.2, 1.8]) {
    const phases = [0, 0.2, 0.4, 0.6, 0.8], own = phases.map((p) => laid(1, pace, y, p)), mean = own.reduce((a, b) => a + b, 0) / 5;
    for (const size of SIZES.slice(1)) {
      const mine = phases.map((p) => laid(size, pace, y * size, p));
      worst = Math.max(worst, ...mine.map((x) => Math.abs(x - mean))); uneven = Math.max(uneven, Math.max(...mine) - Math.min(...mine));
      // (as the round spots themselves would have it, laid as many times as fast)
      const round = phases.map((p) => { let depth = 0; for (let k = -30; k <= 30; k++) depth += (1.5 / size) * Math.exp(-((((k + p) * pace) / size) ** 2 + y * y)); return 1 - Math.exp(-depth); });
      beads = Math.max(beads, Math.max(...round) - Math.min(...round));
    }
  }
  assert.ok(worst < 0.02 && uneven < 0.002, `a stream's ink is off by ${worst.toFixed(4)} at the most, and by ${uneven.toFixed(4)} along its length`);
  assert.ok(beads > 0.9, `round spots at that rate are a string of beads: ${beads.toFixed(2)} from one to the gap beside it`);

  // The formula beside the sum itself, for ways short and long; what it leaves out is no ink; and fluid at rest has the round spot.
  let off = 0;
  for (const long of [0, 0.003, 0.1, 0.4, 0.63, 0.64, 1, 4, 16]) for (const x of [0, 0.4, 1.5, 6, 9, 14]) for (const y of [0, 0.6, 1.7, 3]) off = Math.max(off, Math.abs(law.call('spotOnWay', x * x + y * y, x * long, long * long, 1) - onWay([x, y], [long, 0], 1)[0]));
  assert.ok(off < 1.5e-3, `the mean is off by ${off}`);
  assert.equal(law.call('spotOnWay', 0.25, 0, 0, 4), Math.fround(Math.exp(-1)));
  // How many times as fast: by the width that is really laid, and one outright at the full size, whatever a card finds in a division of two like numbers.
  assert.deepEqual([[0, 1, 1], [-1, 1.0000001, 1], [1, 1, 1], [0.48, 1, 1], [-5, 1, 1], [-5, 1, 2], [-5, 1, 9]].map((a) => law.call('inkTimes', ...a)), [1, 1, 1, 1, 5, 2.5, 1]);
});

// ---- every program that lays a jet's ink, as the engine hands it its numbers

/** (the runner knows no unsigned numbers: a list of 255s is a row of -1; and no name for a call: the ball's of the table that brings a texel home) */
const plainInts = (t) => t.replace(/0xffffffffu/g, '-1').replace(/uvec4/g, 'ivec4').replace(/\buint\b/g, 'int').replace(/\b(\d+)u\b/g, '$1').replace(/^#define FETCH_FOLD.*$/m, '').replace(/FETCH_FOLD\(face, ij\)/g, 'texelFetch(uFoldFace, ij, 0)');
const rows = (f, n) => Array.from({ length: Math.floor(f.length / n) }, (_, i) => Array.from(f.slice(n * i, n * i + n))), READY = new Map();
/** A draw of the engine's, ready to run: `sh`, the text of its fragments, and `corner`, that of its corners (asked for by itself); and what it was told, the numbers of its blocks among it. */
function ready({ src, u, blocks }) {
  const [corners, text] = src.split('#version 300 es').slice(-2).map((t) => `#version 300 es${plainInts(t)}`), told = { ...u }, of = (t) => { if (!READY.has(t)) READY.set(t, shader(t)); return READY.get(t); };
  // (a list that the engine never told it is of zeros)
  for (const [, wide, name, many] of text.matchAll(/uniform vec(\d) (\w+)\[(\w+)\]/g)) told[name] = [...rows(u[name] || [], +wide), ...Array.from({ length: +many || 0 }, () => Array(+wide).fill(0))];
  for (const [, name] of text.matchAll(/uniform mat3 (\w+);/g)) if (u[name]) told[name] = rows(u[name], 3);
  for (const [, block, fields] of text.matchAll(/uniform (SplatBlock|InkBlock) \{([^}]*)\}/g)) {
    let from = 0;
    for (const [, name, many] of fields.matchAll(/vec4 (\w+)\[(\d+)\]/g)) { told[name] = rows(blocks[block].subarray(from, from + 4 * many), 4); from += 4 * many; }
  }
  return { sh: of(text), corner: () => of(corners), told };
}

const [R, WELL, STROKE] = [0.05, 0.06, 0.03];
/** A nozzle that is so many times as long as wide, along the jet's way AIM, as its packet tells it: on the ball the way is one of space (inkLongs). */
const LONG = 1.9, AIM = [0.6, -0.8], longOf = (name) => [...AIM, 0].slice(0, name.startsWith('the ball') || name === 'S' ? 3 : 2).map((x) => x * Math.sqrt(1 - 1 / LONG));
/** A line from such a nozzle as it would lie about a round one: so many times shorter along the jet. */
const asRound = (d, l) => (l ? d.map((x, i) => x - dot(d, l) * l[i]) : d);
/** Three splats on a piece of each kind: a jet's in its middle, and a well and a stroke of the pencil's so far off that none of its ink is there. `long`: by what the jet's nozzle is longer than wide (inkLongs), in the directions that its push is told in. */
function threeOf(kind, size, long = null) {
  const place = (x, y) => (kind === 'E' ? { uv: [0.5 + 1.5 * x, 0.5 + 1.5 * y] } : kind === 'H' ? { copies: [{ q: fromDisc(x, y), v: [0.4, 0.2] }] } : (() => { const n = Math.hypot(2 * x, 2 * y, 1), c = [{ p: [(2 * x) / n, (2 * y) / n, 1 / n], v: [0.4, 0.2, 0] }]; return { copies: c, splats: c }; })());
  const one = (x, y, more) => ({ kind, color: [1, 0.5, 0.2], radius: R, ...place(x, y), ...(kind === 'E' ? { v: [0.4, 0.2] } : null), ...more });
  const jet = one(0, 0, { dyeRadius: size * R, inkRate: 1 / size, ...(kind === 'S' ? null : { colorWas: [1, 0.5, 0.2], stream: true }) });
  if (long && kind === 'E') Object.assign(jet, { inkUv: jet.uv, inkLong: long }); else if (long) Object.assign(jet.copies[0], { ink: jet.copies[0].q || jet.copies[0].p, long });
  return [
    jet,
    one(0.12, 0.02, { dyeRadius: WELL, inkOnly: true }), one(-0.02, 0.13, { dyeRadius: STROKE, alphaGain: 3 }),
  ];
}

const VIEWS = {
  'the plane, by tiles': ['o', 'plane', 1, {}], 'the plane, by a pass for all': ['o', 'plane', 1, { 'fluid.inkTiles': false }], 'the plane, by a pass for each': ['o', 'plane', 1, { 'fluid.batchSplat': false }],
  'the disc, by tiles': ['3333', 'disc', 1, {}], 'the disc, by a pass for all': ['3333', 'disc', 1, { 'fluid.inkTiles': false }], 'the disc, by a pass for each': ['3333', 'disc', 1, { 'fluid.batchSplat': false }],
  'a cusp': ['23i', 'disc', 1, {}], 'the ball': ['1', 'globe', 1, {}],
  'the plane\'s window, by tiles': ['o', 'plane', 7, {}], 'the plane\'s window, by passes': ['o', 'plane', 7, { 'fluid.inkTiles': false }],
  'the disc\'s window, by tiles': ['3333', 'disc', 6, {}], 'the disc\'s window, by passes': ['3333', 'disc', 6, { 'fluid.inkTiles': false }], 'the ball\'s window': ['1', 'globe', 4, {}],
};
/** And pieces with mirrors, for jets of their own. */
const MIRRORED = {
  'the plane with mirrors, by tiles': ['*442', 'plane', 1, {}], 'the plane with mirrors, by a pass for all': ['*442', 'plane', 1, { 'fluid.inkTiles': false }], 'the plane with mirrors, by a pass for each': ['*442', 'plane', 1, { 'fluid.batchSplat': false }],
  'the disc with mirrors, by tiles': ['*642', 'disc', 1, {}], 'the disc with mirrors, by a pass for all': ['*642', 'disc', 1, { 'fluid.inkTiles': false }], 'the disc with mirrors, by a pass for each': ['*642', 'disc', 1, { 'fluid.batchSplat': false }],
  'the ball with mirrors': ['*432', 'globe', 1, {}], 'the ball\'s window with mirrors': ['*432', 'globe', 4, {}],
};
const CUSPED = { 'a cusp between mirrors': ['*23i', 'disc', 1, {}] };
/** And flat pieces with turns and mirrors, on which each splat has as many images. */
const IMAGED = Object.fromEntries(['*632', '22*'].flatMap((sig) => [
  ...[['by tiles', {}], ['by a pass for all', { 'fluid.inkTiles': false }], ['by a pass for each', { 'fluid.batchSplat': false }]].map(([how, flags]) => [`the plane of ${sig}, ${how}`, [sig, 'plane', 1, flags]]),
  ...[['by tiles', {}], ['by passes', { 'fluid.inkTiles': false }]].map(([how, flags]) => [`the plane's window of ${sig}, ${how}`, [sig, 'plane', 2.4, flags]]),
]));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** A view of the ball that has the place p in the middle: its two ways on the screen, and p. */
const facing = (p) => { const x = cross(Math.abs(p[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0], p).map((c, _, v) => c / Math.hypot(...v)); return [...x, ...cross(p, x), ...p]; };
const isWindow = (name) => name.includes('window'), isCusp = (name) => name.startsWith('a cusp');
/** The rate at which a window lays a round soft spot, by its level (SOFT_RATE, stream-ink.js). */
const softRate = (w) => { const s = Math.min(1, Math.max(0, (w - 0.24) / 0.56)); return 0.42 + 1.13 * s * s * (3 - 2 * s); };
/** Whether a draw that is told the numbers `u` lays ink, and whether it pushes the fluid. */
const LAYS = { ink: (u) => 'uInkWay' in u || 'uInkRate' in u, push: (u) => ['uBatchCount', 'uSplatVelE', 'uSplatV', 'uSplatXYV', 'uSplatV3'].some((k) => k in u) };

/** The draws of a step of the engine that lay the ink of the splats `queue`, or that push for them (`what`), of the view of that name: those of the window where it is one's, of the cusps where it is theirs. `mid`: the place of a ball that stands in the middle, if not the first. */
function draw(name, queue, what = 'ink', mid = null) {
  const [sig, chart, zoom, flags] = VIEWS[name] || MIRRORED[name] || CUSPED[name] || IMAGED[name];
  resetFlags(); setFlags(flags);
  const { f, gl, draws, size: [W, H], wait, restore } = flatEngine('desktop'), kept = [];
  try {
    // (the numbers of a block are those that its buffer holds when it is drawn with: what was sent there last, and before)
    const bases = {}; let now = null;
    const { drawArrays } = gl;
    Object.assign(gl, {
      clientWaitSync: () => gl.ALREADY_SIGNALED, bindBuffer: (_t, b) => { now = b; }, bufferSubData: (_t, at, data) => { if (now) (now.data ||= new Float32Array(4096)).set(data, at / 4); }, bindBufferBase: (_t, i, b) => { bases[i] = b; },
      drawArrays: (...a) => { drawArrays(...a); if (draws.length) Object.assign(draws.at(-1), { blocks: { SplatBlock: bases[1]?.data?.slice(), InkBlock: bases[2]?.data?.slice() } }); },
    });
    const d = buildFluidDomain(makeModel(parseSignature(sig)));
    // (a view of a place near the jet's, a little aside of it and turned: a window has the jet well inside)
    const view = { W, H, dpr: 2, chart, picToDom: { E: { kind: 'E', Vi: [1, 0, 0.6, 0, 1, 0.7] }, H: { kind: 'H', M: mul(rot(0.7), tx(0.08)), flip: false }, S: mid && { kind: 'S', view: facing(mid) } }[d.kind], zoom, playing: true };
    f.setTuning({ multiscale: false }); f.setDomain(d, { burst: false, preserve: false, chart });
    // (a window opens, and its programs come, within some frames)
    for (let i = 0; i < (isWindow(name) ? 40 : 3); i++) { wait(1000 / 60); f.render(view); for (const pkt of queue(d.kind)) f.queueSplat(pkt); draws.length = 0; f.step(1 / 60, { playing: true, gpuClass: 'desktop_high' }); }
    for (const x of draws) if (LAYS[what](x.u)) kept.push(x);
  } finally { restore(); resetFlags(); }
  const own = kept.filter((x) => (isWindow(name) ? 'uInkRate' in x.u || 'uHalfR' in x.u : isCusp(name) ? 'uYRange' in x.u : !('uInkRate' in x.u) && !('uHalfR' in x.u) && !('uYRange' in x.u)));
  assert.ok(own.length > 0, `${name}: the engine lays its ${what}`);
  return own.map(ready);
}

const line = (z, from) => { const k = Math.sqrt((2 * (1 + from[2])) / (1 - dot(z, z))); return z.map((x, i) => (x - from[i] / (1 + from[2])) * k); };   // (on the disc, as long as it is on the surface)
/**
 * How the texels of a program lie: `off(texel)`, the line from the splat of the number n to that texel, in lengths of the surface; `least(texel)`: how narrow a spot may be there. `told`: what the program was told. `sides`: how many texels it has each way.
 * `way(v)`: a way at the splat that its packet tells as v (in the plane, by the disc's two directions there, or on the ball in space), as those lines have it. (Told by the numbers alone, and by no word of the shaders.)
 */
function gridOf(name, { sh, told }, n) {
  const res = told.uRes2 || told.uSize || [told.uRes, told.uRes], uvOf = (t) => t.map((x, i) => (x + 0.5) / res[i]), wrap = (x) => x - Math.round(x);
  if (name === 'a cusp') {
    const [S0, S1] = told.uSRange, [xs, ss] = told.uSplatXS[n];
    return { res, off: (t) => { const [x, v] = uvOf(t), s = S0 + (S1 - S0) * v; return [Math.exp(-0.5 * (s + ss)) * wrap(x - xs), 2 * Math.sinh(0.5 * (s - ss))]; }, least: () => (0.85 * (S1 - S0)) / res[1], way: null };
  }
  if (name.startsWith('the ball')) {
    const at0 = (told.uSplatPR || told.uSplatQ)[n].slice(0, 3), B = told.uBNow;
    const dir = (t) => { const st = uvOf(t).map((x) => 2 * x - 1); if (!B) return sh.call('cubeUnitPre', 4, st, 1 / Math.sqrt(1 + dot(st, st))); const w = st.map((x) => x * told.uHalfR), k = 1 + dot(w, w), p = [2 * w[0] / k, 2 * w[1] / k, (2 - k) / k]; return [0, 1, 2].map((r) => B[0][r] * p[0] + B[1][r] * p[1] + B[2][r] * p[2]); };
    return { res, way: (v) => v, off: (t) => dir(t).map((x, i) => x - at0[i]), least: (t) => { const st = uvOf(t).map((x) => 2 * x - 1); if (!B) return (1.7 / res[0]) / Math.sqrt(1 + dot(st, st)); const w = st.map((x) => x * told.uHalfR); return ((1.7 * told.uHalfR) / res[0]) * (2 / (1 + dot(w, w))); } };
  }
  const at0 = told.uInkAt ? told.uInkAt[n] : told.uBatchQ ? told.uBatchQ[n] : told.uSplatUVR ? told.uSplatUVR[n] : told.uSplatQR ? told.uSplatQR[n] : name.startsWith('the plane') ? told.uSplatUV : told.uSplatQ[0];
  if (name.startsWith('the plane')) {
    const [e1, e2] = [told.uE1, told.uE2], I = told.uInv, long = isWindow(name) ? told.uSpan : Math.max(Math.hypot(...e1), Math.hypot(...e2));
    const cell = (t) => { const uv = uvOf(t); if (!isWindow(name)) return uv; const x = uv.map((c, i) => told.uOrigin[i] + c * told.uSpan); return [I[0] * x[0] + I[1] * x[1], I[2] * x[0] + I[3] * x[1]]; };
    return { res, way: (v) => v, off: (t) => { const [u, v] = cell(t).map((x, i) => wrap(x - at0[i])); return [u * e1[0] + v * e2[0], u * e1[1] + v * e2[1]]; }, least: () => (0.85 * long) / res[0] };
  }
  const c = told.uWinCenter || told.uDomCenter, h = told.uWinHalf || told.uDomHalf, zOf = (t) => uvOf(t).map((x, i) => c[i] + (2 * x - 1) * h[i]), M = told.uMNow;
  // (the window's camera takes a place of it to one of the piece: the splat stands in the window where that comes from)
  const q = at0.slice(0, 3), back = (p) => (M ? [0, 1, 2].map((i) => (i < 2 ? 1 : -1) * (M[i][0] * p[0] + M[i][1] * p[1] - M[i][2] * p[2])) : p), from = back(q), side = M ? Math.max((2 * h[0]) / res[0], (2 * h[1]) / res[1]) : (h[0] + h[1]) / res[0];
  const way = (v) => { const { e1, e2 } = tangentBasis(toDisc(q)), s = 1e-4; return line(toDisc(back(q.map((x, i) => x + s * (v[0] * e1[i] + v[1] * e2[i])))), from).map((x) => x / s); };
  return { res, way, off: (t) => line(zOf(t), from), least: (t) => { const z = zOf(t); return (0.85 * side * 2) / (1 - dot(z, z)); } };
}
/** The texel that is nearest to where `off` is the line d (its first two numbers). */
function texelAt({ res, off }, d) {
  let t = res.map((n) => n / 2);
  for (let i = 0; i < 12; i++) {
    const a = off(t), x = off([t[0] + 1, t[1]]), y = off([t[0], t[1] + 1]), J = [x[0] - a[0], y[0] - a[0], x[1] - a[1], y[1] - a[1]], det = J[0] * J[3] - J[1] * J[2], e = [d[0] - a[0], d[1] - a[1]];
    t = [t[0] + (J[3] * e[0] - J[1] * e[1]) / det, t[1] + (J[0] * e[1] - J[2] * e[0]) / det].map((v, k) => Math.min(res[k] - 2, Math.max(0, v)));
  }
  return t.map(Math.round);
}

const NOTHING = () => [0, 0, 0, 0], HOME = () => [-1000, 0, 1, 0];
/** The ink that the draws lay at a texel where there was none, on fluid that goes by `v` lengths a second, at every place or by a place of the picture (u, v); null: it is asked of nobody. */
function inkAt(draws, texel, v) {
  const flow = v ? Object.assign((uv) => [...(typeof v === 'function' ? v(uv) : v), 0, 0].slice(0, 4), { size: [512, 512] }) : () => { throw new Error('the flow is asked for'); };
  let most = 0;
  for (const { sh, told } of draws) {
    if (told.uFace !== undefined && told.uFace !== 4) continue;
    // (every copy that the draw has is asked, and no place is brought home: the splats stand on this piece itself)
    sh.set({ ...told, uTarget: NOTHING, uFoldDye: HOME, uWallCount: 0, uUseFold: 0, uInkFlow: flow, vAll: 1 });
    const got = sh.run({ gl_FragCoord: [texel[0] + 0.5, texel[1] + 0.5, 0, 1] });
    most = Math.max(most, (got.o || got.o0)[3]);
  }
  return most;
}

test('every program lays a narrow nozzle\'s ink along the fluid\'s way, as many times as fast as it is really narrower; and at the full size the round spot that it laid, and asks for no flow', () => {
  let inked = 0; const dt = 1 / 60;
  for (const name of Object.keys(VIEWS).filter((n) => !isWindow(n))) {
    const own = draw(name, (kind) => threeOf(kind, 1)), ownGrid = gridOf(name, own[0], 0);
    for (const { told } of own) assert.equal(told.uInkWay, 0, `${name}: at the full size`);
    for (const x of [0, 0.5, 1.1, 1.9]) for (const y of [0, 0.7, 1.6]) {
      const t = texelAt(ownGrid, [x * R, y * R]), d = ownGrid.off(t), got = inkAt(own, t, null), want = 1 - Math.exp(-1.5 * Math.exp(-dot(d, d) / (R * R)));
      assert.ok(Math.abs(got - want) < 2e-3, `${name} at the full size, ${x}, ${y}: ${got} for ${want}`);
    }
    // (and one that is longer than wide, beside a mirror: what lies along its jet is as many times nearer to it)
    for (const size of SIZES.slice(1)) for (const isLong of [false, true]) {
      const queue = (kind) => threeOf(kind, size, isLong ? longOf(kind) : null), laid = draw(name, queue), grid = gridOf(name, laid[0], 0), r = size * R, l = !isLong ? null : grid.way ? grid.way(longOf(name)) : laid[0].told.uSplatLong[0];
      assert.ok(laid.some(({ told }) => near(told.uInkWay, dt, 1e-6)), `${name} at ${size}: for how long the ink is carried from one lay to the next`);
      // (a cusp has directions of its own: there the nozzle is long the way that a push along the jet goes)
      if (isLong && !grid.way) { const [x, y] = draw(name, (kind) => { const [jet] = queue(kind); return [{ ...jet, copies: jet.copies.map((c) => ({ ...c, v: AIM })) }]; }, 'push')[0].told.uSplatXYV[0].slice(2), k = Math.hypot(...l) / Math.hypot(x, y); assert.ok(near(dot(l, l), 1 - 1 / LONG, 1e-6) && Math.hypot(l[0] - k * x, l[1] - k * y) < 1e-6, `${name}: ${l} beside a push of ${[x, y]}`); }
      for (const pace of [0, 0.3, 1.1]) {
        // (the fluid's way in a step, aslant to the grid)
        const way = [0.8 * pace * R, 0.6 * pace * R], v = [...way.map((c) => c / dt), ...(name === 'the ball' ? [0] : [])], long = Math.hypot(...way);
        for (const along of [-0.62, -0.5, -0.2, 0, 0.35, 0.5, 0.62]) for (const beside of [0, 0.5, -1.2]) {
          const t = texelAt(grid, [0, 1].map((i) => along * (way[i] || r) + beside * r * (i ? 0.8 : -0.6))), d = grid.off(t), least = grid.least(t), wide = Math.max(r, least);
          const times = timesOf(1 / size, r, least), want = 1 - Math.exp(-1.5 * times * Math.min(1.2, onWay(asRound(d, l), asRound([...way, 0].slice(0, d.length), l), wide)[0])), got = inkAt(laid, t, v);
          assert.ok(Math.abs(got - want) < 0.012, `${name}, a ${isLong ? 'long ' : ''}nozzle of ${size}, the fluid ${pace} radii a step, ${along} of its way on and ${beside} widths beside: ${got.toFixed(4)} for ${want.toFixed(4)}`);
          // (under a colour symmetry the pass for all sums the copies of each colour by themselves: these are of one)
          if (name === 'the disc, by a pass for all') assert.equal(inkAt(laid.map(({ sh, told }) => ({ sh, told: { ...told, uColorSym: 1 } })), t, v), got, `${name}, by colours`);
          if (want > 0.2 && long > 0) inked++;
        }
      }
    }
  }
  assert.ok(inked > 800, `${inked} places with ink`);
});

test('every program lays a jet\'s ink where its packet says that it is laid, and pushes where the jet stands', () => {
  const placeOf = (kind, x, y) => { const n = Math.hypot(2 * x, 2 * y, 1); return kind === 'E' ? [0.5 + 1.5 * x, 0.5 + 1.5 * y] : kind === 'H' ? fromDisc(x, y) : [(2 * x) / n, (2 * y) / n, 1 / n]; };
  /** One jet that stands at `at`, with its ink laid at `ink`. */
  const jet = (at, ink = null) => (kind) => {
    const [one] = threeOf(kind, 0.8), p = placeOf(kind, ...at), q = ink && placeOf(kind, ...ink);
    if (kind === 'E') return [{ ...one, uv: p, ...(q && { inkUv: q }) }];
    const copies = [{ ...one.copies[0], [kind === 'H' ? 'q' : 'p']: p, ...(q && { ink: q }) }];
    return [{ ...one, copies, ...(one.splats && { splats: copies }) }];
  };
  const NAMES = ['uInkAt', 'uBatchQ', 'uSplatUVR', 'uSplatQR', 'uSplatPR', 'uSplatXS', 'uSplatXYV', 'uSplatUV', 'uSplatQ'];
  const told = (name, queue, what) => { const [{ told: u }] = draw(name, queue, what), k = NAMES.find((n) => u[n]), at = Array.isArray(u[k][0]) ? u[k][0] : u[k]; return [k, ...Array.from(at).slice(0, k === 'uSplatXYV' || name.startsWith('the plane') ? 2 : 3)]; };
  const [HERE, THERE] = [[0, 0], [0.03, 0.02]], off = (a, b) => Math.max(...a.slice(1).map((x, i) => Math.abs(x - b[i + 1])));
  for (const name of Object.keys(VIEWS)) {
    const ink = told(name, jet(HERE, THERE), 'ink');
    assert.deepEqual(ink, told(name, jet(THERE), 'ink'), `${name}: the ink`);
    assert.ok(off(ink, told(name, jet(HERE), 'ink')) > 0.01, `${name}: which is another place than the jet's`);
    // (a window has the piece's own flow, and pushes nothing)
    if (!isWindow(name)) assert.deepEqual(told(name, jet(HERE, THERE), 'push'), told(name, jet(HERE), 'push'), `${name}: the push`);
  }
});

test('a program is told how long the nozzles are where one is longer than wide, of as many as are laid, and once more where one was: it reads what they are, and on a piece with none it is told nothing', () => {
  const has = new Float32Array(192), told = [], gl = { uniform3fv: (at, list) => { assert.equal(at, 'its'); told.push(list.length / 3); has.set(list); } }, u = { uSplatLong: 'its' };
  for (const [n, isLong, many] of [[6, 0, []], [30, 1, [30]], [8, 0, [30]], [40, 0, []], [20, 1, [20]], [5, 1, [5]], [60, 0, [20]], [60, 0, []]]) {
    const list = Float32Array.from({ length: 192 }, (_, i) => (isLong && i < 3 * n ? 0.1 + i / 500 : 0)); told.length = 0; tellLongs(gl, u, list, n, 3);
    assert.deepEqual(told, many, `${n} nozzles`); assert.deepEqual(has.subarray(0, 3 * n), list.subarray(0, 3 * n), `${n} nozzles, as they are read`);
  }
  tellLongs({ uniform2fv: () => assert.fail('another program knows of none') }, { uSplatLong: 'its' }, new Float32Array(8), 4, 2);
});

// (Wed 30 Dec 2026: the views above have a nozzle's own copy alone. With each image as long the way that the first one is, or a cusp's image as long the way that its copy is, every check passed)
test('at every image of a nozzle that is longer than wide it is long the way that its jet has there: under the turns and the mirrors of a flat piece, by every program, and across the mirrors of a cusp', () => {
  const size = 0.5, r = size * R, uv = [0.31, 0.17], long = longOf('E'), wrap = (x) => x - Math.round(x);
  for (const name of Object.keys(IMAGED)) {
    const { e1, e2, syms } = buildFluidDomain(makeModel(parseSignature(IMAGED[name][0]))), [{ sh, told }] = draw(name, () => [{ ...threeOf('E', size)[0], uv, inkUv: uv, inkLong: long }]), draws = [{ sh, told }], res = told.uSize?.[0] || told.uRes, { least } = gridOf(name, draws[0], 0);
    const plane = ([u, v]) => [u * e1[0] + v * e2[0], u * e1[1] + v * e2[1]], [a, b, c, e] = [e2[1], -e2[0], -e1[1], e1[0]].map((x) => x / (e1[0] * e2[1] - e1[1] * e2[0])), images = syms.map(({ M, t, A }) => ({ at: [M[0] * uv[0] + M[1] * uv[1] + t[0], M[2] * uv[0] + M[3] * uv[1] + t[1]], l: [A[0] * long[0] + A[1] * long[1], A[2] * long[0] + A[3] * long[1]], A }));
    // (the texel whose middle is nearest to a place of the plane, and the place of that middle; null where a window does not have it)
    const texelOf = (p) => { const c0 = isWindow(name) ? p.map((x, i) => (x - told.uOrigin[i]) / told.uSpan) : [a * p[0] + b * p[1], c * p[0] + e * p[1]].map((x) => x - Math.floor(x)), t = c0.map((x) => Math.round(x * res - 0.5)); return t.some((x) => x < 2 || x > res - 3) ? null : { t, p: isWindow(name) ? t.map((x, i) => told.uOrigin[i] + ((x + 0.5) / res) * told.uSpan) : plane(t.map((x) => (x + 0.5) / res)) }; };
    const seen = new Set(); let inked = 0;
    images.forEach(({ at: [u, v], A }, k) => { for (const du of [-2, -1, 0, 1]) for (const dv of [-2, -1, 0, 1]) for (const [along, across] of [[0, 0], [1.6, 0], [-1.6, 0.4], [0.3, 1.1], [0.9, -0.8], [0.2, 2]]) {
      // (places beside this image as they lie in its own frame, along its jet and across it)
      const o = [AIM[0] * along - AIM[1] * across, AIM[1] * along + AIM[0] * across].map((x) => x * r), from = plane([u + du, v + dv]), it = texelOf([from[0] + A[0] * o[0] + A[1] * o[1], from[1] + A[2] * o[0] + A[3] * o[1]]); if (!it) continue;
      const sum = images.reduce((s, { at, l }) => { const w = [a * it.p[0] + b * it.p[1] - at[0], c * it.p[0] + e * it.p[1] - at[1]].map(wrap), d = asRound(plane(w), l); return s + Math.exp(-dot(d, d) / (r * r)); }, 0);
      const want = 1 - Math.exp(-1.5 * timesOf(1 / size, r, least(it.t)) * Math.min(1.2, sum)), got = inkAt(draws, it.t, [0, 0]);
      assert.ok(Math.abs(got - want) < 0.01, `${name}, the image ${k}, ${along} along its jet and ${across} across: ${got.toFixed(4)} for ${want.toFixed(4)}`); seen.add(k); inked += want > 0.05 && want < 0.9;
    } });
    assert.ok(seen.size > 2 && inked > 4 * seen.size, `${name}: ${seen.size} images, ${inked} places at their sides`);
  }
  // (a cusp between mirrors: the engine tells the copy on the one side of its mirror, at x = 0, and the program lays that and its image, which is as long the other way round the cusp)
  const { set } = pieceOf('*23i'); let sides = 0;
  set.jets.forEach((j, k) => at(size, () => {
    if (!j.off) return;
    const draws = draw('a cusp between mirrors', () => jetPackets(set, momentOf(j, 0.3), 1 / 60).slice(k, k + 1)), { told } = draws[0], [w, h] = told.uSize, [S0, S1] = told.uSRange, [, many, wide] = told.uPktRange[0], least = (0.85 * (S1 - S0)) / h, lie = Math.max(wide, least);
    const both = told.uSplatXS.slice(0, many).flatMap(([x, s0], n) => { const [a, b] = told.uSplatLong[n]; return [{ x, s0, l: [a, b] }, { x: 1 - x, s0, l: [-a, b] }]; });
    for (const { x, s0 } of both) for (const [dx, ds] of [[0, 0], [1.2, 0.9], [-1.2, 0.9], [0.9, -0.9], [-0.9, -0.9], [0.4, 1.6], [-0.4, -1.6]]) {
      const i = Math.round((((x + dx * wide * Math.exp(s0)) % 1) + 1) % 1 * w - 0.5), m = Math.round(((s0 + ds * wide - S0) / (S1 - S0)) * h - 0.5); if (i < 0 || i >= w || m < 0 || m >= h) continue;
      const u = (i + 0.5) / w, s = S0 + ((m + 0.5) / h) * (S1 - S0), sum = both.reduce((all, o) => { const d = asRound([Math.exp(-0.5 * (s + o.s0)) * wrap(u - o.x), 2 * Math.sinh(0.5 * (s - o.s0))], o.l); return all + Math.exp(-dot(d, d) / (lie * lie)); }, 0);
      const want = 1 - Math.exp(-1.5 * timesOf(1 / size, wide, least) * Math.min(1.2, sum)), got = inkAt(draws, [i, m], [0, 0]);
      assert.ok(Math.abs(got - want) < 0.01, `${j.name}, ${dx} and ${ds} from a place of its in the cusp: ${got.toFixed(4)} for ${want.toFixed(4)}`); sides += want > 0.05 && want < 0.9 && Math.min(x, Math.abs(x - 0.5), 1 - x) < 3 * wide;
    }
  }));
  assert.ok(sides > 5, `${sides} places by a cusp's mirror`);
});

test('beside a cusp a jet lays its ink in as many places at any size as at the full one, though two that lie across a mirror come nearer to each other', () => {
  const NAME = 'a cusp between mirrors', { set } = pieceOf('*23i'), count = (size) => at(size, () => set.jets.map((_, k) => draw(NAME, () => jetPackets(set, 2.3, 1 / 60).slice(k, k + 1)).map(({ told }) => told.uPktRange.slice(0, told.uPktCount).reduce((n, [from, to]) => n + to - from, 0)).join()));
  const full = count(1); assert.ok(set.jets.some((j) => j.off) && full.some((n) => +n > 1), `${full}`);
  for (const size of SIZES.slice(1)) assert.deepEqual(count(size), full, `at ${size}`);
});

test('a jet\'s sparks come up where its ink is laid', () => {
  let n = 0;
  for (const sig of ['*442', '*2222', '*22i', '**', '*642', '***', '3333']) for (const size of SIZES) at(size, () => {
    const { d, set } = pieceOf(sig), c = d.domCenter || [0, 0], h = d.domHalf || [d.rBox, d.rBox], packets = jetPackets(set, 2.3, 1 / 60);
    set.jets.forEach((j, k) => {
      const births = createSparkBirths({ getDomain: () => d, getDomBox: () => ({ domCx: c[0], domCy: c[1], domHx: h[0], domHy: h[1], cx: c[0], cy: c[1], hx: h[0], hy: h[1] }) });
      // (one, with no way off the middle)
      births.spawn({ ...packets[k], sparks: 1, sparkFrom: 0, sparkRho: 0 });
      if (!births.count()) return;
      const [u, w] = births.rows, its = inkPlaces(j, sizeOf(packets[k])), want = d.kind === 'E' ? (its ? its[0] : j.uv).map((x, i) => (i && d.frieze ? x : x - Math.floor(x))) : toDisc(its ? its[0] : j.copies[0].q).map((x, i) => (x - c[i]) / (2 * h[i]) + 0.5);
      assert.ok(Math.abs(u - want[0]) < 1e-6 && Math.abs(w - want[1]) < 1e-6, `${sig} at ${size}: ${j.name}: ${[u, w]} for ${want}`); n += !!its;
    });
  });
  assert.ok(n > 40, `${n} of jets beside a mirror`);
});

// (In the window of a ball drawn near a jet's ink is a soft spot, whose rate goes by its level. So there was the less of it on the mirror, where two spots have two thirds of the level that each has in its middle, and a narrow nozzle's rate took more of that away: a dark line
// went down the front of the plumes of *432 at 0.8, at 24 of a hundred places along them, for 10 in the piece's own picture. Wed 30 Dec 2026: 10 there too)
test('the fluid that goes past a jet along its mirror has as much ink on the mirror itself at any size as at the full one', () => {
  const PACE = 1.2, dt = 1 / 60, PHASES = 3;   // (radii of the jet in a step)
  setJetLook('glow');
  let n = 0; const has = {};
  for (const name of Object.keys(MIRRORED)) for (const k of name.startsWith('the ball') ? [0, 1] : [0, 1, 2]) {
    // (all that is laid on a parcel of the fluid while it goes past, each step's lay over the one before: at the place on the mirror that is nearest to the jet, and at some that the parcel has before and after)
    const depth = (size) => at(size, () => {
      const { d, set } = pieceOf(MIRRORED[name][0]), j = set.jets[k], r = j.radius, draws = draw(name, () => jetPackets(set, momentOf(j, 0.3), dt).slice(k, k + 1), 'ink', j.copies?.[0].p), { sh, told } = draws[0], res = told.uRes;
      let texel, flow;
      if (d.kind === 'S') {
        const { p, to } = j.copies[0], go = (a, w, s) => a.map((x, i) => Math.cos(s) * x + Math.sin(s) * w[i]), foot = go(p, to, j.off), on = cross(to.map((x, i) => Math.cos(j.off) * x - Math.sin(j.off) * p[i]), foot);
        if (isWindow(name)) {
          const here = (g) => told.uBNow.map((c) => dot(c, g)), wOf = (g) => { const [x, y, z] = here(g); return [x / (1 + z), y / (1 + z)]; };
          flow = ['sE1Vec', 'sE2Vec'].map((e) => (dot(here(on), sh.call(e, wOf(foot))) * PACE * r) / dt); texel = (s) => wOf(go(foot, on, s)).map((x) => ((x / told.uHalfR + 1) / 2) * res - 0.5);
        } else {
          // (on the ball itself, whose flow is one of space: all of it is on one face of the cube, whose middle and two ways these are)
          const [o, a, b] = [[0, 0], [1, 0], [0, 1]].map((st) => sh.call('cubeUnitPre', 4, st, 1)), u = a.map((x, i) => x - o[i]), v = b.map((x, i) => x - o[i]);
          flow = on.map((x) => (x * PACE * r) / dt); texel = (s) => { const g = go(foot, on, s), k = 1 / dot(g, o); return [u, v].map((w) => ((k * dot(g, w) + 1) / 2) * res - 0.5); };
        }
      } else if (d.kind === 'E') {
        const [a, b, c, e] = d.inv, away = [j.to[0] * d.e1[0] + j.to[1] * d.e2[0], j.to[0] * d.e1[1] + j.to[1] * d.e2[1]], on = [-away[1], away[0]], foot = j.uv.map((x, i) => x + j.off * j.to[i]);
        flow = on.map((x) => (x * PACE * r) / dt); texel = (s) => [foot[0] + s * (a * on[0] + b * on[1]), foot[1] + s * (c * on[0] + e * on[1])].map((x) => (x - Math.floor(x)) * res - 0.5);
      } else {
        const { q, to } = j.copies[0], go = (p, w, s) => p.map((x, i) => Math.cosh(s) * x + Math.sinh(s) * w[i]), foot = go(q, to, j.off), dotH = (u, v) => u[0] * v[0] + u[1] * v[1] - u[2] * v[2], z = toDisc(foot), { e1, e2 } = tangentBasis(z);
        const w = to.map((x, i) => Math.sinh(j.off) * q[i] + Math.cosh(j.off) * x), [x, y] = [dotH(w, e1), dotH(w, e2)], on = e1.map((v, i) => -y * v + x * e2[i]), c = told.uDomCenter, h = told.uDomHalf;
        flow = [-y, x].map((v) => (v * PACE * r) / dt); texel = (s) => toDisc(go(foot, on, s)).map((v, i) => ((v - c[i]) / (2 * h[i]) + 0.5) * res - 0.5);
      }
      let sum = 0; for (let p = 0; p < PHASES; p++) for (let i = -3; i <= 3; i++) sum -= Math.log(1 - inkAt(draws, texel((i + p / PHASES) * PACE * r), size < 1 ? flow : null)) / PHASES;
      return sum;
    }), full = depth(1);
    assert.ok(full > 0.4, `${name}, jet ${k}: at the full size ${full.toFixed(2)}`);
    for (const size of SIZES.slice(1)) { const got = depth(size); (has[name] ||= {})[`${k} at ${size}`] = got;  assert.ok(got > 0.93 * full, `${name}, jet ${k}: of a nozzle of ${size} ${got.toFixed(2)}, and of the full size ${full.toFixed(2)}`); n++; }
  }
  assert.equal(n, 88);
  for (const [which, got] of Object.entries(has['the ball\'s window with mirrors'])) { const part = got / has['the ball with mirrors'][which]; assert.ok(part > (which.endsWith('0.8') ? 0.7 : 0.97), `on the ball jet ${which}: the window has ${part.toFixed(3)} of what the ball's own picture has there`); }
});

test('in the same passes a well and a stroke of the pencil are laid as they are beside nozzles of the full size, however the fluid goes', () => {
  for (const name of Object.keys(VIEWS)) {
    const own = draw(name, (kind) => threeOf(kind, 1)), small = draw(name, (kind) => threeOf(kind, 0.2)), v = [2.4, 1.3, ...(name === 'the ball' ? [0] : [])];
    // (a pass for each: the splats are the draws' own, one to each)
    const alone = name.endsWith('for each'); let most = 0;
    for (const [n, r] of [[1, WELL], [2, STROKE]]) {
      const grid = gridOf(name, small[alone ? n : 0], alone ? 0 : n);
      for (const [x, y] of [[0, 0], [0.4, 0.3], [-0.8, 0.2], [0.1, -1.1]]) {
        const t = texelAt(grid, [x * r, y * r]), had = inkAt(own, t, v), has = inkAt(small, t, v);
        assert.equal(has, had, `${name}: ${n === 1 ? 'the well' : 'the stroke'} at ${x}, ${y}`); most = Math.max(most, has);
      }
    }
    assert.ok(most > 0.5, `${name}: there is ink`);
  }
});

test('beside narrow nozzles one that stands open in the dark half of its beat is laid as one of the full size, by every program: how fast an ink is laid is its own number', () => {
  // (two jets in one step, a narrow one and one that is as wide as at the full size, whose ink is held beside that of a step in which both are. A window that lays its ink in passes was told one rate for all of them; and by each a window's ribbon had the line of the
  // size that is set, not that of its own: such a black mouth was an eighth wider under a zoom than one of the full size)
  let most = 0;
  for (const name of Object.keys(VIEWS)) {
    const two = (size) => (kind) => { const [one, other] = threeOf(kind, 1), { inkOnly: _, ...place } = other; return [{ ...one, dyeRadius: size * R, inkRate: 1 / size }, { ...one, ...place, dyeRadius: R, color: [0, 0, 0], ...(one.colorWas && { colorWas: [0, 0, 0] }), inkRate: 1 }]; };
    const own = draw(name, two(1)), beside = draw(name, two(0.2)), v = [1.4, 0.8, ...(name.startsWith('the ball') ? [0] : [])], n = name.endsWith('for each') ? [1, 0] : [0, 1], grid = gridOf(name, beside[n[0]], n[1]);
    for (const [x, y] of [[0, 0], [0.5, 0.4], [-0.9, 0.3], [0.2, -1.2], [1.4, 0.6]]) {
      const t = texelAt(grid, [x * R, y * R]), want = inkAt(own, t, v), got = inkAt(beside, t, v); assert.ok(Math.abs(got - want) < 1e-6, `${name}, at ${x}, ${y}: ${got} for ${want}`); most = Math.max(most, want);
      // (and by the law itself, for a wrong number may be told both times: on fluid at rest one lay of the full size's round spot, at the rate of the piece's spots or of a window's)
      if (name === 'the ball\'s window') continue;
      const d = grid.off(t), w = Math.exp(-dot(d, d) / (R * R)), still = 1 - Math.exp(-w * (isWindow(name) ? softRate(w) : 1.5)), at0 = inkAt(beside, t, v.map(() => 0)); assert.ok(Math.abs(at0 - still) < 3e-3, `${name}, at ${x}, ${y}, at rest: ${at0} for ${still}`);
    }
  }
  assert.ok(most > 0.7, `${most}: there is ink`);
});

test('a window lays a narrow nozzle as a ribbon as much narrower, at the same line of its spot, and one with few texels to it as a soft spot along the fluid\'s way', () => {
  const dt = 1 / 60;
  /** How far from the middle of a nozzle its ribbon goes along `u`, the mean of both sides, on fluid that goes by `v`: to a quarter of a texel, which is `texel` wide. */
  const reach = (laid, grid, u, v, texel) => [1, -1].reduce((sum, side) => { let [a, b] = [0, 3 * R]; while (b - a > 0.25 * texel) { const y = (a + b) / 2; if (inkAt(laid, texelAt(grid, u.map((x) => side * y * x)), v) >= 0.5) a = y; else b = y; } return sum + (a + b) / 4; }, 0);
  for (const name of Object.keys(VIEWS).filter(isWindow)) {
    const isBall = name.startsWith('the ball'), out = [];
    for (const size of SIZES) {
      const laid = draw(name, (kind) => threeOf(kind, size)), grid = gridOf(name, laid[0], 0), r = size * R, long = Math.hypot(...grid.off(texelAt(grid, [0, 0])).map((x, i) => x - grid.off(texelAt(grid, [0, 0]).map((c, k) => c + (k ? 0 : 1)))[i]));
      if (!isBall) {
        for (const { told } of laid) assert.ok(near(told.uInkRate, 1 / size, 1e-6), `${name}: how many times as fast`);
        // (how far out the ribbon goes across a stream of 0.6 of a full size's radii a step, in the nozzle's own radii. The texels are many to the nozzle)
        out.push([size, reach(laid, grid, [0, 1], [(0.6 * R) / dt, 0], long) / r, long / r, laid[0].sh]);
      }
      if (size === 1) continue;
      const longer = draw(name, (kind) => threeOf(kind, size, longOf(kind))), lies = grid.way(longOf(name));
      // (a nozzle that is longer than wide has the line of a round one past which the fluid goes as many times slower, as that of its jet does, and along the jet that is as many times farther out)
      if (!isBall) {
        const u = lies.map((x) => x / Math.hypot(...lies)), across = [-u[1], u[0]], by = (w, part) => w.map((x) => (part * x * R) / dt);
        for (const [what, got, want] of [['across', reach(longer, grid, u, by(across, 0.6), long), LONG * reach(laid, grid, u, by(across, 0.6 / LONG), long)], ['along', reach(longer, grid, across, by(u, 0.9), long), reach(laid, grid, across, by(u, 0.9 / LONG), long)]]) assert.ok(Math.abs(got - want) < 1.2 * long + 0.02 * r, `${name}, a long nozzle of ${size}, the fluid ${what} its jet: ${(got / r).toFixed(3)} for ${(want / r).toFixed(3)} of its radii`);
      }
      // (the same program with so few texels that the nozzle has no side to keep: its text is told another number of them)
      const few = isBall ? 200 : 60, more = isBall ? null : { uRes: few, uSize: [few, few], uRes2: [few, few] }, coarsely = (of) => of.map(({ sh, told }) => ({ sh, told: { ...told, ...more } })), coarse = gridOf(name, coarsely(laid)[0], 0);
      // (at the rate of the window's own spots, and the narrower the nozzles the nearer to the piece's: stream-ink.test.js)
      const alike = Math.min(1, 2 - 2 * size), softly = (w) => softRate(w) + alike * (1.5 - softRate(w));
      let inked = 0;
      // (fluid that goes straight on, and fluid that turns by a part of a radian in a step: as it goes past the nozzle's middle, `pace` of a full size's radii)
      for (const [told, l] of [[coarsely(laid), null], [coarsely(longer), lies]]) for (const turn of [0, 0.35]) for (const pace of [0.3, 1.1]) for (const along of [-0.1, 0.3, 0.5, 0.9, 1.1]) for (const beside of [0, 0.6, -1.1]) {
        const past = [0.8 * pace * R, 0.6 * pace * R], goes = ([x, y]) => [past[0] - turn * y, past[1] + turn * x], t = texelAt(coarse, [0, 1].map((i) => along * past[i] + beside * r * (i ? 0.8 : -0.6))), d = coarse.off(t), least = coarse.least(t), wide = Math.max(r, least), times = timesOf(1 / size, r, least);
        if (times <= 1.01) continue;
        // (the way is the one that the fluid has come, from the texel back by the flow in its middle, as the dye is carried; what it has at the texel tells how it bends. On the ball it is told half to either side)
        const here = goes(d), back = goes(d.map((x, i) => x - 0.5 * (here[i] || 0))).map((x) => -x), bend = back.map((x, i) => x + here[i]), [after, before] = [0.5, -0.5].map((part) => goes(d.map((x, i) => x + part * (here[i] || 0))));
        const place = isBall ? (s) => d.map((x, i) => x + (s - 0.5) * (here[i] || 0) + 0.5 * (s - 0.5) ** 2 * ((after[i] || 0) - (before[i] || 0))) : (s) => d.map((x, i) => x + s * back[i] - s * (1 - s) * bend[i]);
        let spot = 0, nearest = 0; for (let i = 0; i < 400; i++) { const p = asRound(place((i + 0.5) / 400), l), w = Math.exp(-dot(p, p) / (wide * wide)); spot += w / 400; nearest = Math.max(nearest, w); }
        const want = 1 - Math.exp(-Math.min(1.2, spot) * softly(0.8 * nearest) * times), got = inkAt(told, t, ([u, v]) => goes(coarse.off([u * coarse.res[0] - 0.5, v * coarse.res[1] - 0.5])).map((c) => c / dt));
        assert.ok(Math.abs(got - want) < (turn ? 0.035 : 0.02), `${name}, few texels to a ${l ? 'long ' : ''}nozzle of ${size}, ${pace} radii and ${turn} radians a step, ${along} of the way on and ${beside} beside: ${got.toFixed(4)} for ${want.toFixed(4)}`);
        if (want > 0.15) inked++;
      }
      // (and as far out along its jet as a long one has ink: on fluid at rest, one lay)
      const u = lies.map((x) => x / Math.hypot(...lies));
      for (const out of [1.5, 2.6, 3.4, 3.9, 4.3]) {
        const t = texelAt(coarse, u.map((x) => x * out * r)), d = asRound(coarse.off(t), lies), wide = Math.max(r, coarse.least(t)), w = Math.exp(-dot(d, d) / (wide * wide)), want = 1 - Math.exp(-w * softly(0.8 * w) * timesOf(1 / size, r, coarse.least(t))), got = inkAt(coarsely(longer), t, u.map(() => 0));
        assert.ok(Math.abs(got - want) < 0.015, `${name}, ${out} radii out along the jet of a long nozzle of ${size}: ${got.toFixed(4)} for ${want.toFixed(4)}`);
      }
      assert.ok(inked > 50, `${name} at ${size}: ${inked} places with ink`);
    }
    // (its line is that of the full size, and the narrower it is the nearer to the one that has the ink of the piece's stream)
    for (const [size, far, texel, sh] of out) { const [a, b] = [Math.min(1, 2 - 2 * size), 0].map((by) => Math.sqrt(Math.log(1 / sh.call('zStreamLevel', sh.call('zStreamAsked', 0.55 * 0.6, by))))); assert.ok(Math.abs(far - out[0][1] * (a / b)) < Math.max(0.03, 0.6 * texel), `${name}: the ribbon of a nozzle of ${size} ends ${far.toFixed(3)} of its radii out, and that of the full size ${out[0][1].toFixed(3)}, for ${(a / b).toFixed(3)} times that`); }
  }
});

test('the copies of a narrow nozzle are listed as far out as those of one of the full size: the way past it may be as long', () => {
  // (what the engine hands the programs for the jets of a step: how many copies there are, and for the tiles how wide the widest is taken. The ball has its own in fluid-sphere-splats.test.js)
  const seen = {};
  for (const size of SIZES) at(size, () => {
    for (const name of ['the disc, by tiles', 'the disc\'s window, by tiles', 'a cusp']) {
      const { set } = pieceOf(VIEWS[name][0]), jets = () => jetPackets(set, 2.3, 1 / 60).filter((p) => !p.inkOnly);
      const list = draw(name, jets).map(({ told }) => (told.uInkHow ? [told.uInkCount, told.uInkHow[0][1].toFixed(5)] : told.uPktRange.slice(0, told.uPktCount).map((x) => x.slice(0, 2))));
      assert.ok(list.flat(3).some((x) => x > 0), `${name}: some are listed`);
      assert.deepEqual(list, (seen[name] ||= list), `${name} at ${size}`);
    }
  });
});

test('a tile names a narrow nozzle wherever the fluid brings its ink in a step: by the tile\'s own list a texel has what it has when every copy is asked', () => {
  const dt = 1 / 60, SPEED = 1.2;   // (radii of a nozzle of the full size in a step: about the fastest there is)
  for (const name of Object.keys(VIEWS).filter((n) => n.endsWith('by tiles'))) for (const size of SIZES.slice(1)) for (const most of [0, 1.61]) {
    // (and the longest nozzle that there is at that size: a jet stands 1.6 of its radii from a mirror at the most)
    const aim = most ? AIM.map((x) => x * Math.sqrt(1 - 1 / (1 + (1 - nearMirror(size)) * most))) : null, [{ sh, corner, told }] = draw(name, (kind) => threeOf(kind, size, aim).slice(0, 1)), grid = gridOf(name, { sh, told }, 0), across = Math.ceil(grid.res[0] / INK_TILE), down = Math.ceil(grid.res[1] / INK_TILE);
    const v = [0.8, 0.6].map((c) => (c * SPEED * R) / dt), flow = Object.assign(() => [...v, 0, 0], { size: [512, 512] }), numbers = { ...told, uFoldDye: HOME, uWallCount: 0, uWallTex: NOTHING, uInkFlow: flow };
    corner().set(numbers); sh.set(numbers);
    const [i0, j0] = texelAt(grid, [0, 0]).map((x) => Math.floor(x / INK_TILE)), long = Math.hypot(...grid.off([(i0 + 1) * INK_TILE, j0 * INK_TILE]).map((x, i) => x - grid.off([i0 * INK_TILE, j0 * INK_TILE])[i])), far = Math.ceil((4.5 * R) / long), by = Math.ceil(far / 11);   // (a window has many tiles to a nozzle: one in so many)
    let named = 0, left = 0, full = 0;
    for (let i = -far; i <= far; i += by) for (let j = -far; j <= far; j += by) {
      const [a, b] = [i0 + i, j0 + j]; if (a < 0 || b < 0 || a >= across || b >= down) continue;
      const c = corner().run({ gl_VertexID: 6 * (b * across + a) + 2 }), isGone = c.gl_Position[0] === 2;
      if (isGone) left++; else named++;
      for (const [x, y] of [[0, 0], [15, 15], [15, 0], [0, 15], [7, 8], [3, 4], [11, 12], [4, 11], [12, 3]]) {
        const at = { gl_FragCoord: [a * INK_TILE + x + 0.5, b * INK_TILE + y + 0.5, 0, 1], ...(c.vHome ? { vHome: c.vHome, vInk: c.vInk } : null) }, whole = sh.run({ ...at, vAll: 1 }).o[3], got = isGone ? 0 : sh.run({ ...at, vAll: c.vAll, vList: c.vList }).o[3];
        assert.ok(Math.abs(got - whole) < 1 / 512, `${name} at ${size}: the tile ${i}, ${j} beside the nozzle's has ${got.toFixed(4)} there, for ${whole.toFixed(4)}`); full = Math.max(full, whole);
      }
    }
    assert.ok(named > 0 && left > 0 && full > 0.4, `${name} at ${size}: ${named} tiles name it, ${left} do not, ${full.toFixed(2)} of its ink at the most`);
  }
});

// (Wed 30 Dec 2026: a line from a long nozzle was shortened along the jet though it lay in no plane at that place, and its square went below nothing from one or two units on: "no distance at all", and whole ink. A window that is laid by passes asks for every copy at every
// texel, and the picture of *** at 3 times was one flood of ink at 0.8. The tiles ask as far as that after a late picture, on a surface with large nozzles: white patches on o** at 0.2)
test('however far away along its jet, a nozzle that is longer than wide has no ink there: so every program on the disc has it, a window after a late lay too', () => {
  const r = 0.12, dt = 0.05;
  for (const name of Object.keys(VIEWS).filter((n) => n.startsWith('the disc'))) for (const size of [0.8, 0.5, 0.2]) {
    // (as long as one of that size is at the most: a jet stands 1.6 of its radii from a mirror)
    const long = 1 + (1 - nearMirror(size)) * 1.61, l = AIM.map((x) => x * Math.sqrt(1 - 1 / long)), q = fromDisc(0.1, 0.05);
    const laid = draw(name, () => [{ kind: 'H', copies: [{ q, ink: q, long: l, v: [0.4, 0.2] }], color: [1, 0.5, 0.2], colorWas: [1, 0.5, 0.2], radius: r, dyeRadius: size * r, inkRate: 1 / size, stream: true }]);
    // (a window that shows all of the disc)
    const all = laid.map(({ sh, told }) => ({ sh, told: { ...told, ...(isWindow(name) && { uWinCenter: [0, 0], uWinHalf: [0.97, 0.97], uInkLate: 3, uInkGap: dt }) } })), grid = gridOf(name, all[0], 0), v = [(0.6 * r) / dt, (0.5 * r) / dt];
    let inked = 0, away = 0, farthest = 0;
    for (let i = 0; i < 31; i++) for (let j = 0; j < 31; j++) {
      const t = [i, j].map((k, c) => Math.floor(((k + 0.5) / 31) * grid.res[c])), far = Math.hypot(...grid.off(t)); if (!Number.isFinite(far)) continue;
      const got = inkAt(all, t, v); if (far < 4 * size * r * long + 1.2 * r) { inked += got > 0.2; continue; }
      away++; farthest = Math.max(farthest, far); assert.ok(got < 1e-3, `${name}, a nozzle of ${size}, ${long.toFixed(2)} times as long as wide: ${got.toFixed(3)} of its ink ${far.toFixed(2)} away`);
    }
    assert.ok(inked > 0 && away > 400 && farthest > 3, `${name} at ${size}: ${inked} places with ink, ${away} away, as far as ${farthest.toFixed(1)}`);
  }
});

test('a print that is stopped grows on at each new size until the older ink has gone, and ends at the moment at which it stood; under Time + Color it goes on round its period, and its clock never back; and where time turns round it does so twice, for half of the picture is the ink of a round before', () => {
  const none = () => {}, no = () => false, yes = () => true, ROUND = 360;
  for (const [period, rounds] of [[0, 1], [TC_PERIOD, 1], [TC_PERIOD, 2]]) {
    const loop = { needsSeed: false, seedRemaining: 0, jetClock: 20, brushPending: false, fluidNeedsRender: false, fluidDomain: period ? { tc: { period, ...(rounds > 1 && { turn: { period } }) } } : {} }, is = { paused: true, due: false }; let steps = 0, back = 0, last = 20;
    const { run, growOn } = createFluidStep({
      loop, reqFrame: none, ensureFluidDomain: none, sideAt: none, isPrintPaused: () => is.paused, settings: { checkFeedback: none },
      ask: { isJetsOn: yes, isWaves: no, isClocksOverlay: no, engineLive: yes, turnWanted: no }, feed: { run(dt) { loop.jetClock += dt; } },
      solve: { follow: none, canBegin: no, hasFilm: no, isDue: () => is.due, left: () => 0, flowOnly: no, drive: none, told: none, took: none, frameSteps: () => 0 },
      fluidGL: { isShadersReady: yes, isFarAwaited: no, setHoldClock(t) { back += t < last; last = t; }, step: () => { steps++; return true; } },
    }), name = rounds > 1 ? 'time that turns round' : period ? 'Time + Color' : 'no period', idle = () => !loop.needsSeed && !loop.seedRemaining;
    // (under a slider a change comes in every picture, long before the one before it is through)
    for (let k = 0; k < 9; k++) { growOn(); run(1 / 60, {}); }
    const under = steps;
    for (let k = 0; k < 900 && loop.seedRemaining > 0; k++) run(1 / 60, {});
    assert.ok(under >= 9 && steps - under >= rounds * ROUND - 2 && steps - under <= (rounds + (period ? 1 : 0)) * ROUND, `${name}: ${under} steps under the slider and ${steps - under} after it`);
    const off = loop.jetClock - 20;
    assert.ok(Math.abs(off - (rounds + 1) * period) < 1e-9 && back > 0 === !period, `${name}: the clock ends ${off} s on, and has gone back ${back} times`);
    const all = steps; run(1 / 60, {}); assert.equal(steps, all, `${name}: and then it stands`);
    // (one that runs has the new ink anyway; a first picture that is still to come, or a solve, has no other)
    is.paused = false; growOn(); assert.ok(idle(), `${name}: one that runs just runs on`);
    is.paused = is.due = true; growOn(); assert.ok(idle(), `${name}: with a solve to come`);
    is.due = false; loop.needsSeed = true; growOn(); assert.equal(loop.seedRemaining, 0, `${name}: with a first picture to come`);
  }
});
