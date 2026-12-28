// kagome.test.js — the Kagome weave (src/weaving.js kagomeOf, overOf, crossOf): one band of each colour, no two of
// one colour crossing, a tie of two of one colour settled the same way every time, over and under by colour alone (on
// four point features blue over vermilion over purple over blue), and nothing that jumps while a Twist moves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { weave, linesOf, crossingsOf, rateOf } from '../src/weave.js';
import { kagomeOf, kagomeStaticStatus, kagomeStatus, overOf, crossOf, pileOf, CYCLE, KAGOME, PARTS, PLAIN } from '../src/weaving.js';
import { makeModel, parseSignature, decode, featuresOf, setTw, setLen, refresh, doCut, preview, pan } from '../src/model.js';
import { mdot, mcross } from '../src/hyp.js';
import { scene } from '../src/pattern.js';
import { chartGeom } from '../src/chart.js';
import { createKagomeCells } from '../src/kagome-geom.js';
import { drawWeaveLayer } from '../src/chain-gl-weaves.js';
import { rng } from './support.js';

const model = (sig) => (/=/.test(sig) ? decode(sig) : makeModel(parseSignature(sig)));
const copy = (m) => refresh({ kind: m.kind, st: structuredClone(m.st) });
const BLUE = PARTS[0], VERMILION = PARTS[1], PURPLE = PARTS[2];

/** The Kagome weave of a surface as the page makes it: its groups, what it picked, and the weave. */
function kagome(m, { R = 4.6, W = null, memo = new Map(), born = null } = {}) {
  W = W ? weave(m, W) : weave(m, null, { W0: 0.055 });
  const hyp = m.kind === 'H', raw = scene(m, R), lines = hyp ? linesOf(m, W, raw.tiles, R) : linesOf(m, W, null, R);
  const feats = featuresOf(m), pointy = feats.map((x, i) => ({ x, i })).filter((q) => q.x.kind === 'cone' || q.x.kind === 'cusp'), at = new Map(pointy.map((q, j) => [q.i, j]));
  const lim = Math.cosh(R - 0.05), pts = [], wit = [];
  // (as page-weave.js weaveOf lists them: in the flat plane every cone point of the scene)
  for (const c of raw.cones) { const j = at.get(c.f); if (j !== undefined && (!hyp || c.p[2] < lim)) pts.push({ f: j, p: c.p }); }
  for (const c of raw.cusps || []) { const j = at.get(c.f); if (j !== undefined && c.p[2] < lim) pts.push({ f: j, p: c.p }); }
  if (hyp) for (const r of raw.rows || []) if (r.p[2] < lim) wit.push({ g: r.c + ':' + r.s, p: r.p });
  const waists = hyp ? Object.entries(m.st.cuts).filter(([, q]) => q.o !== undefined).map(([id, q]) => [id, q.o]) : [];
  const through = (c) => { if (!c.word) return 0; const n = crossingsOf(m, c); let bits = 0; for (const [id, o] of waists) if ((n[id] || 0) & 1) bits |= 1 << o; return bits; };
  const plain = (c) => hyp && c.cut !== undefined && !!m.st.cuts[c.cut] && m.st.cuts[c.cut].o !== undefined;
  const own = (c) => {
    const q = hyp && c.cut !== undefined ? m.st.cuts[c.cut] : null;
    if (!q || !(q.open || q.mir !== undefined)) return null;
    const f = feats.find((x) => x.key === 'c' + c.cut);
    return f ? f.color : null;
  };
  const draw = m.kind === 'E' ? linesOf(m, { ...W, opt: { ...W.opt, between: true } }, null, R) : null;
  const k0 = hyp && W.lmin > 0 ? Math.min(KAGOME.W0, KAGOME.NARROW * W.lmin) : KAGOME.W0;
  // (twice, as the page does: a class's colour is told at the first picture it is seen in)
  let groups = null;
  for (let i = 0; i < 2; i++) groups = kagomeOf(W, lines, pts, at.size, memo, { colors: pointy.map((q) => q.x.color), through, plain, own, wit, draw, born, width: () => k0, rate: rateOf(m, W), hasHandles: !!(m.st && m.st.H > 0) });
  return { W, groups, picked: groups.picked, memo, lines, draw };
}
/** The classes drawn (more than a hair of their width), by colour. */
const drawnOf = (picked, at = 1e-3) => picked.map((p) => ({ color: p.color, classes: p.classes.filter((c) => c.drawn > at) })).filter((p) => p.classes.length);

test('overOf: the ring of colours; on four point features blue over vermilion over purple over blue', () => {
  assert.equal(CYCLE.length % 2, 1, 'an odd ring, so that of two colours exactly one lies over the other');
  assert.ok(overOf(BLUE, VERMILION) && overOf(VERMILION, PURPLE) && overOf(PURPLE, BLUE), 'the colour cycle of the study');
  assert.ok(!overOf(VERMILION, BLUE) && !overOf(PURPLE, VERMILION) && !overOf(BLUE, PURPLE));
  for (const a of CYCLE) {
    assert.equal(overOf(a, a), false, 'one colour is one fill');
    let over = 0;
    for (const b of CYCLE) if (a !== b) { assert.notEqual(overOf(a, b), overOf(b, a), `${a} and ${b}: exactly one lies over`); if (overOf(a, b)) over++; }
    assert.equal(over, (CYCLE.length - 1) / 2, `${a} lies over as many colours as it lies under`);
  }
  assert.ok(overOf(PLAIN.toLowerCase(), PARTS[1]) === overOf(PLAIN.toUpperCase(), PARTS[1]), 'colours are read whatever their case');
  // (the pile the painter uses: blue on top of vermilion on top of purple, purple then painted again over blue)
  assert.ok(pileOf(PURPLE) < pileOf(VERMILION) && pileOf(VERMILION) < pileOf(BLUE));
});

test('four point features, as a page opens them: three bands, one of each colour, woven by the cycle', () => {
  for (const sig of ['3333', '2345', '2223', 'iiii', '2222']) {
    const m = model(sig), { groups, picked } = kagome(m), drawn = drawnOf(picked);
    assert.deepEqual(drawn.map((p) => p.color).sort(), [BLUE, VERMILION, PURPLE].sort(), `${sig}: the three colours`);
    for (const p of drawn) assert.equal(p.classes.length, 1, `${sig}: one band of ${p.color} (${p.classes.map((c) => c.len.toFixed(4) + ' ' + c.drawn.toFixed(3)).join(', ')})`);
    for (const p of drawn) assert.ok(p.classes[0].drawn > 0.999, `${sig}: ${p.color} at its full width`);
    // the groups bottom first: purple, vermilion, blue; purple painted again over blue
    const order = groups.filter((g) => !g.on).map((g) => g.color);
    assert.deepEqual(order, [PURPLE, VERMILION, BLUE], `${sig}: the pile`);
    const over = groups.filter((g) => !g.on).map((g) => g.over.map((j) => groups[j].color));
    assert.deepEqual(over, [[BLUE], [], []], `${sig}: purple alone lies over a colour above it`);
  }
});

test('the tie as a page opens a four-point sphere: of the two equally long vermilion classes one is drawn in full, the one a twist along the blue band shortens', () => {
  for (const sig of ['3333', '2345', '2223', 'iiii', '2222']) {
    const m = model(sig), { W, picked } = kagome(m), red = picked.find((p) => p.color === VERMILION), blue = picked.find((p) => p.color === BLUE);
    const tied = red.classes.filter((c) => Math.abs(c.len - red.classes[0].len) < 1e-6);
    assert.equal(tied.length, 2, `${sig}: two vermilion classes of one length`);
    const kept = tied.find((c) => c.drawn > 0.5), lost = tied.find((c) => c !== kept);
    assert.ok(kept && lost && lost.drawn < 1e-6 && kept.drawn > 0.999, `${sig}: one drawn in full, the other not (${tied.map((c) => c.drawn.toFixed(3))})`);
    // (Wolpert: twisting along the blue band changes the two mirror images' lengths at opposite rates)
    const rate = rateOf(m, W), b = blue.classes.find((c) => c.drawn > 0.999), rk = rate(kept.k, b.k), rl = rate(lost.k, b.k);
    assert.ok(Number.isFinite(rk) && Math.abs(rk + rl) < 1e-6 * (1 + Math.abs(rk)) && rk < 0, `${sig}: the one drawn is the one the blue twist shortens (${rk.toFixed(4)} against ${rl.toFixed(4)})`);
  }
});

test('no two bands of one colour cross, on every surface of the list and at shaken numbers', () => {
  const R = rng(20261203);
  const sigs = ['3333', '2223', '2345', '22222', '33333', '222222', '234567', 'iiii', 'o33', 'oo', 'o2222', '333*', 'o*', '33*23', '22*i', 'of', '222f', '2222'];
  for (const sig of sigs) {
    const base = model(sig);
    for (let s = 0; s < 3; s++) {
      let m = base;
      if (s) {
        m = copy(base);
        if (m.kind === 'E') { setLen(m, 1, 1.4 + 1.2 * R(), true); setTw(m, 1, (R() - 0.5) * 0.9, true); }
        else for (const [id, cut] of Object.entries(m.st.cuts)) { if (cut.arc !== undefined) continue; setLen(m, id, Math.min(4.2, Math.max(1, cut.len * (1 + (R() - 0.5) * 0.6))), true); if (cut.mir === undefined) setTw(m, id, (R() - 0.5) * 0.9, true); }
        refresh(m);
      }
      const { W, picked } = kagome(m);
      for (const p of picked) {
        // (any width at all: but for a band narrowing to nothing at the weave's cut, below 0.15 of its width there)
        const on = p.classes.filter((c) => c.drawn > 0 && c.fade >= 0.15);
        for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) {
          const x = crossOf(W, W.classes[on[i].k], W.classes[on[j].k]);
          assert.notEqual(x, true, `${sig} (state ${s}): two ${p.color} bands cross, ${on[i].len.toFixed(4)} (${on[i].drawn.toFixed(3)}) and ${on[j].len.toFixed(4)} (${on[j].drawn.toFixed(3)})`);
        }
      }
    }
  }
});

test('crossOf: a cut and the band across it cross; the waists of two handles do not', () => {
  const m = model('3333'), { W } = kagome(m), cut = W.classes.find((c) => c.cut !== undefined), other = W.classes.find((c) => c.cut === undefined && Math.abs(c.len - cut.len) < 1e-6);
  assert.equal(crossOf(W, cut, other), true);
  const o = model('oo'), Wo = kagome(o).W, waists = Wo.classes.filter((c) => c.cut !== undefined && o.st.cuts[c.cut] && o.st.cuts[c.cut].o !== undefined);
  assert.equal(waists.length, 2);
  assert.equal(crossOf(Wo, waists[0], waists[1]), false);
  const two = drawnOf(kagome(o).picked).find((p) => p.color.toUpperCase() === PLAIN.toUpperCase());
  assert.equal(two && two.classes.length, 2, 'both waists are drawn: they are of one colour but do not cross');
});

// (on spheres of five or six cone points as they open, which are their own mirror images in more than one way, the
// twins cross the other colours' bands at angles whose cosines cancel, and a name the page gives the classes settles
// the tie: there a Cut may trade a band for its mirror image. README, "The Kagome weave".)
test('a Cut changes nothing on four point features and a handle: the same bands, at the same widths, before and after any first Cut', () => {
  // (the bands as the picture holds them: each line's place on the plane, by the foot of the middle on it, and its colour)
  const drawnLines = (m) => {
    const { groups } = kagome(m), out = [];
    for (const g of groups) if (!g.on) for (const l of g.lines) {
      if (l.n) { const w = Math.sqrt(1 + l.n[2] * l.n[2]); if (w < Math.cosh(2.5)) out.push({ c: g.color, x: (l.n[0] * l.n[2]) / (w * w + w), y: (l.n[1] * l.n[2]) / (w * w + w), dx: l.n[0] / w, dy: l.n[1] / w, half: l.half }); }
      else out.push({ c: g.color, x: l.p[0], y: l.p[1], dx: l.t[0], dy: l.t[1], half: l.half });
    }
    return out;
  };
  const same = (a, b) => a.c === b.c && Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6 && Math.abs(Math.abs(a.dx * b.dx + a.dy * b.dy) - 1) < 1e-6 && Math.abs(a.half - b.half) < 1e-6;
  let cuts = 0;
  for (const sig of ['2345', '3333', '2223', '2222', 'iiii', 'o2222']) {
    const n = featuresOf(model(sig)).length;
    for (let f1 = 0; f1 < n; f1++) for (let f2 = f1 + 1; f2 < n; f2++) {
      const m = model(sig);
      if (!preview(m, { f: f1 }, { f: f2 }).ok) continue;
      const before = drawnLines(m);
      doCut(m, { f: f1 }, { f: f2 });
      const after = drawnLines(m);
      // every band drawn before is drawn after at the same width, and no other
      const lost = before.filter((a) => !after.some((b) => same(a, b))), got = after.filter((b) => !before.some((a) => same(a, b)));
      assert.ok(before.length > 0 && !lost.length && !got.length, `${sig}, cut ${f1} and ${f2}: ${before.length} lines before, ${after.length} after; ${lost.length} gone, ${got.length} new (${lost.concat(got).slice(0, 3).map((l) => l.c + ' ' + l.half.toFixed(4)).join('; ')})`);
      cuts++;
    }
  }
  assert.ok(cuts >= 30, `${cuts} cuts tried`);
});

test('nothing jumps while a Twist moves: 3333 from -0.5 to 0.5 through the tie, and 2345, 2223 and 2222 across it', () => {
  for (const sig of ['3333', '2345', '2223', '2222']) {
    const m0 = model(sig), id = m0.kind === 'E' ? 1 : Object.keys(m0.st.cuts)[0], memo = new Map(), GROW = 20, bornAt = new Map();
    let W = null, prev = null, worst = 0, where = '';
    const steps = 400;
    for (let i = 0; i <= steps; i++) {
      const tw = -0.5 + i / steps, m = copy(m0);
      setTw(m, id, tw);
      // (as page-weave.js weaveOf: the numbers read again, and a new search first where a class may have come into sight;
      // what it finds that was not kept before grows in, here over GROW steps)
      let Wn = W ? weave(m, W) : weave(m, null, { W0: 0.055 });
      if (Wn.stale >= 1) { Wn = weave(m, null, { was: Wn }); for (const c of Wn.classes) if (c.born) bornAt.set(c.key, i); }
      const born = (c) => { const t = bornAt.get(c.key); return t === undefined ? 1 : Math.min(1, (i - t) / GROW); };
      const r = kagome(m, { W: Wn, memo, born });
      W = r.W;
      const now = new Map();
      for (const p of r.picked) for (const c of p.classes) now.set(c.key, c.drawn);
      if (prev) {
        for (const [k, v] of now) { const d = Math.abs(v - (prev.has(k) ? prev.get(k) : 0)); if (d > worst) { worst = d; where = `${sig} Twist ${tw.toFixed(4)}, ${k}`; } }
        for (const [k, v] of prev) if (!now.has(k) && v > worst) { worst = v; where = `${sig} Twist ${tw.toFixed(4)}, ${k} gone`; }
      }
      prev = now;
    }
    assert.ok(worst < 0.2, `a band's drawn share changes by ${worst.toFixed(3)} in a step of 1/${steps} turn (${where})`);
  }
});

/** The worst change of any band's drawn share in one step, as the page would draw a slider's sweep from u0 to u1 in
 *  steps of 1/400 (set(m, u) puts the numbers), with the page's searches anew and the new classes grown in. */
function sweepWorst(sig, set, u0, u1) {
  const m0 = model(sig), memo = new Map(), GROW = 20, bornAt = new Map(), steps = Math.round((u1 - u0) * 400);
  let W = null, prev = null, worst = 0, where = '';
  for (let i = 0; i <= steps; i++) {
    const u = u0 + i / 400, m = copy(m0);
    set(m, u);
    let Wn = W ? weave(m, W) : weave(m, null, { W0: 0.055 });
    if (Wn.stale >= 1) { Wn = weave(m, null, { was: Wn }); for (const c of Wn.classes) if (c.born) bornAt.set(c.key, i); }
    const born = (c) => { const t = bornAt.get(c.key); return t === undefined ? 1 : Math.min(1, (i - t) / GROW); };
    const r = kagome(m, { W: Wn, memo, born });
    W = r.W;
    const now = new Map();
    for (const p of r.picked) for (const c of p.classes) now.set(c.key, c.drawn);
    if (prev) {
      for (const [k, v] of now) { const d = Math.abs(v - (prev.has(k) ? prev.get(k) : 0)); if (d > worst) { worst = d; where = `u ${u.toFixed(4)}, ${k}`; } }
      for (const [k, v] of prev) if (!now.has(k) && v > worst) { worst = v; where = `u ${u.toFixed(4)}, ${k} gone`; }
    }
    prev = now;
  }
  return { worst, where };
}

// Found on Thu 3 Dec 2026 by sweeping every slider: at Twist 0 a sphere is its own mirror image all along its Length,
// so a tie of mirror twins holds all along, and the leaning that settles it turned over in one step (0.78 of a band's
// width on 234567, where two blue classes pass one another in length; 0.67 on 222222) until KAGOME.NEAR was 3, not
// 20; and a pink class coming into the weave took a band of its colour away in two steps until KAGOME.HOLD was 1.
test('nothing jumps while a Length moves at Twist 0, where the mirror ties hold all along: 234567 and 222222', () => {
  for (const [sig, u0, u1] of [['234567', 0.05, 0.5], ['222222', 0.25, 0.45]]) {
    const id = Object.keys(model(sig).st.cuts)[0], L0 = model(sig).st.cuts[id].len;
    const { worst, where } = sweepWorst(sig, (m, u) => setLen(m, id, L0 * (0.6 + 1.2 * u)), u0, u1);
    assert.ok(worst < 0.3, `${sig}: a band's drawn share changes by ${worst.toFixed(3)} in a step of 1/400 of the Length's sweep (${where})`);
  }
});

// The leaning rests on rateOf: how fast a class's length grows as the surface is twisted along another class, per
// turn. Along a cut that is the page's own Twist, so the two must agree (on the flat pillow rateOf had the opposite
// sign until Thu 3 Dec 2026, and kept the twin a positive Twist lengthens).
test('rateOf along a cut is the rate at which the page\'s Twist changes a length (the flat 2222, and 3333)', () => {
  for (const [sig, tw0] of [['2222', 0], ['2222', 0.159], ['2222', -0.3], ['3333', 0], ['3333', 0.2]]) {
    const m = copy(model(sig)), id = m.kind === 'E' ? 1 : Object.keys(m.st.cuts)[0];
    setTw(m, id, tw0);
    const W = weave(m, null, { W0: 0.055 }), rate = rateOf(m, W), kg = W.classes.findIndex((c) => c && String(c.cut) === String(id)), H = 1e-5;
    assert.ok(kg >= 0, `${sig}: the cut's class`);
    // (the same classes read again at the nearby numbers, as the page does under a slider)
    const at = (d) => { const c = copy(m); setTw(c, id, tw0 + d); return new Map(weave(c, W).classes.filter((x) => x && !x.lost).map((x) => [x.key, x.len])); };
    const lo = at(-H), hi = at(H);
    let n = 0;
    W.classes.forEach((a, k) => {
      if (k === kg || !a || a.lost || !(a.len < 1.6 * W.lmin) || !lo.has(a.key) || !hi.has(a.key)) return;
      const fd = (hi.get(a.key) - lo.get(a.key)) / (2 * H), r = rate(k, kg);
      if (!Number.isFinite(r) || Math.abs(fd) < 1e-6) return;
      assert.ok(Math.sign(r) === Math.sign(fd), `${sig} at Twist ${tw0}: ${a.key} rateOf ${r.toFixed(4)} against d len / d Twist ${fd.toFixed(4)}`);
      n++;
    });
    assert.ok(n > 0, `${sig} at Twist ${tw0}: some class to compare`);
  }
});

test('the bands are as wide as KAGOME says, and the flat pillow lays them half way between its cone points', () => {
  assert.ok(KAGOME.W0 > 0 && KAGOME.NARROW > 0 && KAGOME.EPS > KAGOME.MU / 2, 'a tie is settled before the change begins');
  const m = model('2222'), { W, draw } = kagome(m);
  // (a line half way between two rows of cone points: its distance to the nearest cone point is a quarter of the rows' spacing)
  const cls = W.classes[0], step = W.D / (2 * cls.len);
  const through = linesOf(m, W, null, 3).filter((l) => l.k === 0), between = draw.filter((l) => l.k === 0);
  assert.ok(through.length && between.length);
  const offsetOf = (l) => { const nx = -l.t[1], ny = l.t[0]; return nx * l.p[0] + ny * l.p[1]; };
  const frac = (x) => { const u = x / step - Math.floor(x / step); return Math.min(u, 1 - u); };
  for (const l of through) assert.ok(frac(offsetOf(l) - offsetOf(through[0])) < 1e-9);
  for (const l of between) assert.ok(Math.abs(frac(offsetOf(l) - offsetOf(through[0])) - 0.5) < 1e-9, 'half a step from the lines through the cone points');
});

/** Independent disc-wide verification: count triple-halo and disjoint-halo collisions across all drawn bands. */
function discCollisions(kind, groups, Rcheck = 2.6) {
  const HALO = 1.34 + KAGOME.GAP;
  const ls = [];
  for (const g of groups) {
    if (g.on) continue;
    for (const l of g.lines) {
      if (!(l.half > 0)) continue;
      const halo = l.half * HALO;
      if (kind === 'H') {
        const s = 1 / Math.sqrt(Math.max(1e-300, mdot(l.n, l.n))), n = [l.n[0] * s, l.n[1] * s, l.n[2] * s];
        if (Math.abs(n[2]) <= Math.sinh(Rcheck + 0.5)) ls.push({ n, halo });
      } else {
        const nx = -l.t[1], ny = l.t[0], c = nx * l.p[0] + ny * l.p[1];
        if (Math.abs(c) <= Rcheck + 0.5) ls.push({ nx, ny, c, halo });
      }
    }
  }
  const tripleH = (n1, n2, n3, X) => {
    let best = Math.asinh(Math.abs(mdot(X, n3)));
    for (const s2 of [1, -1]) {
      const d12 = [n1[0] - s2 * n2[0], n1[1] - s2 * n2[1], n1[2] - s2 * n2[2]];
      for (const s3 of [1, -1]) {
        const d13 = [n1[0] - s3 * n3[0], n1[1] - s3 * n3[1], n1[2] - s3 * n3[2]];
        const u = mcross(d12, d13), q = -mdot(u, u);
        if (q > 1e-18) {
          const invQ = (u[2] < 0 ? -1 : 1) / Math.sqrt(q);
          const r = Math.asinh(Math.abs(mdot([u[0] * invQ, u[1] * invQ, u[2] * invQ], n1)));
          if (r < best) best = r;
        }
      }
    }
    return best;
  };
  const tripleE = (a, b, l, X) => {
    let best = Math.abs(l.nx * X[0] + l.ny * X[1] - l.c);
    for (const s2 of [1, -1]) {
      const a1 = a.nx - s2 * b.nx, b1 = a.ny - s2 * b.ny, c1 = a.c - s2 * b.c;
      for (const s3 of [1, -1]) {
        const a2 = a.nx - s3 * l.nx, b2 = a.ny - s3 * l.ny, c2 = a.c - s3 * l.c;
        const det = a1 * b2 - a2 * b1;
        if (Math.abs(det) > 1e-12) {
          const x = (c1 * b2 - c2 * b1) / det, y = (a1 * c2 - a2 * c1) / det;
          const r = Math.abs(a.nx * x + a.ny * y - a.c);
          if (r < best) best = r;
        }
      }
    }
    return best;
  };
  let haloTriples = 0, disjHits = 0;
  const zLim = kind === 'H' ? Math.cosh(Rcheck) : Rcheck;
  for (let i = 0; i < ls.length; i++) {
    const a = ls[i];
    for (let j = i + 1; j < ls.length; j++) {
      const b = ls[j];
      if (kind === 'H') {
        const g = mdot(a.n, b.n);
        if (Math.abs(g) >= 1 - 1e-12) { if (Math.acosh(Math.max(1, Math.abs(g))) < a.halo + b.halo - 1e-6) disjHits++; continue; }
        const c = mcross(a.n, b.n), cc = -mdot(c, c);
        if (!(cc > 0)) continue;
        const invC = (c[2] < 0 ? -1 : 1) / Math.sqrt(cc), X = [c[0] * invC, c[1] * invC, c[2] * invC];
        if (X[2] > zLim) continue;
        const sin12 = Math.sqrt(Math.max(1e-8, 1 - g * g));
        const maxSh = Math.sinh(Math.min(6, Math.asinh(Math.sinh(a.halo + b.halo) / sin12) + 0.3));
        for (let m = 0; m < ls.length; m++) {
          if (m === i || m === j) continue;
          const l = ls[m];
          if (Math.abs(mdot(X, l.n)) > maxSh) continue;
          if (tripleH(a.n, b.n, l.n, X) < Math.max(a.halo, b.halo, l.halo) - 1e-6) haloTriples++;
        }
      } else {
        const det = a.nx * b.ny - a.ny * b.nx;
        if (Math.abs(det) < 1e-9) {
          const d = Math.abs(a.c - (a.nx * b.nx + a.ny * b.ny > 0 ? b.c : -b.c));
          if (d < a.halo + b.halo - 1e-6) disjHits++;
          continue;
        }
        const X = [(a.c * b.ny - a.ny * b.c) / det, (a.nx * b.c - b.nx * a.c) / det];
        if (Math.hypot(X[0], X[1]) > zLim) continue;
        const maxD = (a.halo + b.halo) / Math.max(1e-4, Math.abs(det)) + 0.3;
        for (let m = 0; m < ls.length; m++) {
          if (m === i || m === j) continue;
          const l = ls[m];
          if (Math.abs(l.nx * X[0] + l.ny * X[1] - l.c) > maxD) continue;
          if (tripleE(a, b, l, X) < Math.max(a.halo, b.halo, l.halo) - 1e-6) haloTriples++;
        }
      }
    }
  }
  return { haloTriples, disjHits };
}

test('SCG-Kagome: 10-hue palette eliminates 5-point colour wrapping and preserves original 9-colour overOf identically', () => {
  assert.equal(PARTS.length, 10);
  assert.equal(CYCLE.length, 11);
  // Check exact parity match with the original 9-element ring [PARTS[0..7], PLAIN]
  const old9 = [...PARTS.slice(0, 8), PLAIN].map((h) => h.toUpperCase());
  for (let i = 0; i < old9.length; i++) for (let j = 0; j < old9.length; j++) {
    const expected = i !== j && ((((j - i) % 9) + 9) % 9) % 2 === 1;
    assert.equal(overOf(old9[i], old9[j]), expected, `overOf(${old9[i]}, ${old9[j]}) preserved`);
  }
});

test('SCG-Kagome: zero halo/triple/disjoint overlaps on 33333 (user URL), 22222, 44444, 222222, 234567, 2345, 2233, 3333, 2222', () => {
  const cases = [
    ['k=33333&p=01a.a2b.b34&c=3.47319_0_0/3.47319_0_0', 5, 0.074],
    ['33333', 5, 0.074],
    ['22222', 5, 0.074],
    ['44444', 5, 0.074],
    ['222222', 8, 0.074],
    ['234567', 7, 0.074],
    ['2345', 3, 0.030],
    ['2333', 3, 0.040],
    ['2233', 2, 0.070],
    ['2244', 2, 0.070],
    ['3333', 3, 0.074],
    ['2223', 3, 0.055],
    ['2222', 3, 0.074],
  ];
  for (const [sig, minBands, minW] of cases) {
    const m = model(sig), { W, groups } = kagome(m), st = kagomeStatus(m, W, groups);
    assert.equal(st.ok, true, `${sig}: feasible (${JSON.stringify(st)})`);
    assert.ok(st.bands >= minBands, `${sig}: expected >= ${minBands} bands, got ${st.bands}`);
    assert.ok(st.crossings >= 1, `${sig}: has crossings (${st.crossings})`);
    assert.ok(st.wAdapt >= minW, `${sig}: adapted width ${st.wAdapt.toFixed(4)} >= ${minW}`);
    const col = discCollisions(m.kind, groups, 2.5);
    assert.equal(col.haloTriples, 0, `${sig}: zero halo triple overlaps (got ${col.haloTriples})`);
    assert.equal(col.disjHits, 0, `${sig}: zero disjoint halo collisions (got ${col.disjHits})`);
  }
});

test('SCG-Kagome: smooth 400-step Twist sweeps on 33333 and 22222 with zero width jumps and zero overlaps', () => {
  for (const sig of ['33333', '22222']) {
    const m0 = model(sig), id = Object.keys(m0.st.cuts)[0], memo = new Map(), GROW = 20, bornAt = new Map();
    let W = null, prevV = null, prevW = null, worstV = 0, worstW = 0;
    const steps = 400;
    for (let i = 0; i <= steps; i++) {
      const tw = -0.5 + i / steps, m = copy(m0);
      setTw(m, id, tw);
      let Wn = W ? weave(m, W) : weave(m, null, { W0: 0.055 });
      if (Wn.stale >= 1) { Wn = weave(m, null, { was: Wn }); for (const c of Wn.classes) if (c.born) bornAt.set(c.key, i); }
      const born = (c) => { const t = bornAt.get(c.key); return t === undefined ? 1 : Math.min(1, (i - t) / GROW); };
      const r = kagome(m, { W: Wn, memo, born });
      W = r.W;
      assert.equal(r.groups.status.ok, true, `${sig} tw=${tw.toFixed(4)}: feasible`);
      const nowV = new Map();
      for (const p of r.picked) for (const c of p.classes) nowV.set(c.key, c.drawn);
      if (prevV) {
        for (const [k, v] of nowV) worstV = Math.max(worstV, Math.abs(v - (prevV.get(k) || 0)));
        for (const [k, v] of prevV) if (!nowV.has(k)) worstV = Math.max(worstV, v);
        worstW = Math.max(worstW, Math.abs(r.groups.wAdapt - prevW));
      }
      prevV = nowV; prevW = r.groups.wAdapt;
      if (i % 40 === 0) {
        const col = discCollisions(m.kind, r.groups, 2.2);
        assert.equal(col.haloTriples + col.disjHits, 0, `${sig} tw=${tw.toFixed(3)}: zero disc collisions`);
      }
    }
    assert.ok(worstV < 0.35, `${sig}: worst dv ${worstV.toFixed(4)} < 0.35`);
    assert.ok(worstW < 0.01, `${sig}: worst dw ${worstW.toFixed(5)} < 0.01`);
  }
});

test('SCG-Kagome: Cut invariance on 33333 and 22222 (10/10 first cuts) and pan invariance on 33333 and 2345', () => {
  for (const sig of ['33333', '22222']) {
    const m0 = model(sig), r0 = kagome(m0);
    const sigOf = (r) => r.picked.flatMap((p) => p.classes.filter((c) => c.drawn > 1e-3).map((c) => `${p.color}:${c.len.toFixed(4)}:${c.drawn.toFixed(3)}`)).sort().join('|');
    const base = sigOf(r0), n = featuresOf(m0).length;
    let cuts = 0;
    for (let f1 = 0; f1 < n; f1++) for (let f2 = f1 + 1; f2 < n; f2++) {
      const m = model(sig);
      if (!preview(m, { f: f1 }, { f: f2 }).ok) continue;
      doCut(m, { f: f1 }, { f: f2 });
      const r1 = kagome(m);
      assert.equal(sigOf(r1), base, `${sig} cut (${f1},${f2}) preserves the 5-band pentagon`);
      assert.ok(Math.abs(r1.groups.wAdapt - r0.groups.wAdapt) < 1e-4, `${sig} cut (${f1},${f2}) preserves wAdapt`);
      cuts++;
    }
    assert.equal(cuts, 10, `${sig}: all 10 first cuts checked`);
  }
  // Pan invariance: shifting view does not alter wAdapt or status (bit-identical with cached W, <=1e-12 after again())
  for (const sig of ['33333', '2345']) {
    const m = model(sig), r0 = kagome(m);
    pan(m, [0.45, -0.35], [0, 0]);
    const r1 = kagome(m, { W: r0.W, memo: r0.memo });
    assert.ok(Math.abs(r1.groups.wAdapt - r0.groups.wAdapt) < 1e-12, `${sig}: wAdapt pan-invariant (${r1.groups.wAdapt} vs ${r0.groups.wAdapt})`);
    assert.equal(r1.groups.status.ok, r0.groups.status.ok, `${sig}: status.ok pan-invariant`);
    assert.equal(r1.groups.status.bands, r0.groups.status.bands, `${sig}: status.bands pan-invariant`);
    assert.equal(r1.groups.status.crossings, r0.groups.status.crossings, `${sig}: status.crossings pan-invariant`);
  }
});

test('SCG-Kagome: nF = 0 memo fix (***, xxx, *3333, *3*) and kagomeStaticStatus / kagomeStatus across all categories', () => {
  // Static-infeasible categories
  for (const [sig, reason] of [['23', 'no-geometry'], ['*532', 'spherical'], ['*632', 'euclidean'], ['o', 'euclidean'], ['ff', 'no-crossings'], ['237', 'no-simple'], ['23i', 'no-simple']]) {
    const m = model(sig), st = kagomeStaticStatus(m, null);
    assert.ok(st && !st.ok && st.staticInfeasible && st.reason === reason, `${sig}: static ${reason} (${JSON.stringify(st)})`);
  }
  // lmin === 0 (no simple geodesics) and looseWeave (simple: false) -> staticInfeasible 'no-simple'
  const m22f = model('22f'), W22f = weave(m22f, null, { W0: 0.055 });
  const stZeroLmin = kagomeStaticStatus(m22f, { ...W22f, lmin: 0 });
  assert.ok(stZeroLmin && !stZeroLmin.ok && stZeroLmin.staticInfeasible && stZeroLmin.reason === 'no-simple', `lmin=0: ${JSON.stringify(stZeroLmin)}`);
  const m23i = model('23i'), Wloose = weave(m23i, null, { W0: 0.055, simple: false, CUT: 1.4, FADE0: 1.15 });
  const stLoose = kagomeStaticStatus(m23i, Wloose);
  assert.ok(stLoose && !stLoose.ok && stLoose.staticInfeasible && stLoose.reason === 'no-simple', `23i looseWeave: ${JSON.stringify(stLoose)}`);

  // nF = 0 memo fix: *** has 6 crossing bands (3 mirrors x 3 perpendicular arcs), 22f/fff/xxx/*3333/*3* have >= 1 band (0 crossings -> no-crossings)
  const mStars = model('***'), rStars = kagome(mStars), stStars = kagomeStatus(mStars, rStars.W, rStars.groups);
  assert.equal(stStars.ok, true, `***: feasible with 6 bands, 6 crossings (${JSON.stringify(stStars)})`);
  assert.equal(stStars.bands, 6);
  for (const sig of ['fff', 'ffff', '22f', '33*23', '22*i', '*3333', '*22222', 'xxx', '*3*', '23x']) {
    const m = model(sig), r = kagome(m), st = kagomeStatus(m, r.W, r.groups);
    assert.ok(st.bands >= 1, `${sig}: nF=0 classes not silently dropped (bands=${st.bands})`);
    assert.equal(st.ok, false, `${sig}: 0-crossing surface reports ok=false`);
    assert.equal(st.reason, 'no-crossings', `${sig}: reason=no-crossings (${JSON.stringify(st)})`);
    assert.equal(st.crossings, 0, `${sig}: crossings=0`);
  }
});

// (A cell bends as its band does, and is hollow on one side. Until Sun 27 Dec 2026 all of its triangles met in its first corner, and those along a hollow side lay outside it, with a hard edge: half of the cells here, and in the window by up to 2 px in the disc, 4 in the band and 7 in the half-plane)
test('the card fills each cell of the Kagome with itself and nothing beside it, in the four charts: its triangles have the area of its outline', () => {
  const nothing = () => {}, gl = new Proxy({}, { get: () => nothing }), prog = { prog: 1, u: {} }, [W, H] = [1427, 963];
  for (const chart of ['disc', 'uhp', 'klein', 'band']) for (const sig of ['3333', '222222']) {
    const cells = createKagomeCells(), off = [];
    let n = 0;
    const lay = (...told) => {
      const emit = told.pop();
      return cells.lay(...told, (layer, at, corners) => {
        const was = layer.len, twice = (p) => Math.abs(p.reduce((a, [x, y], i) => a + x * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * y, 0)), its = Array.from({ length: corners }, (_, i) => [at[2 * i], at[2 * i + 1]]);
        emit(layer, at, corners);
        if (layer.len === was) return;
        // (the triangles that are all ink come first, x, y and how much of it a corner; the soft edge after them)
        let filled = 0;
        for (let t = was; t < was + 9 * (corners - 2); t += 9) { const v = layer.buf.subarray(t, t + 9); assert.ok(v[2] === 1 && v[5] === 1 && v[8] === 1); filled += twice([[v[0], v[1]], [v[3], v[4]], [v[6], v[7]]]); }
        n++; if (filled - twice(its) > 0.2 + 1e-4 * filled) off.push((filled - twice(its)) / 2);
      });
    };
    drawWeaveLayer(
      { gl, weaveP: prog, kagomePolyP: prog, weaveBuf: new Float32Array(1e5), ensureWeaveCap: nothing, kagomeVtxBuf: new Float32Array(2e6), ensureKagomeCap: nothing, kagEnx: new Float64Array(400), kagEny: new Float64Array(400), kagCellPool: new Map(), kagCells: { lay }, setChartUniforms: nothing },
      { weave: kagome(model(sig)).groups, woven: true, gap: 0.5, isEuclid: false, G: chartGeom(chart, W, H, 0, 1), W, H, scaleE: 1, finer: 1, sharpLinear: false, edgeRgb: [0, 0, 0], gCol: [0, 0, 0], hiCol: [1, 1, 1, 1], fboDpr: 2, sceneR: 0, [{ disc: 'isDisc', uhp: 'isUhp', klein: 'isKlein', band: 'isBand' }[chart]]: true },
    );
    assert.ok(n > 60, `${sig}, ${chart}: ${n} cells`);
    assert.deepEqual(off.map((a) => a.toFixed(1)), [], `${sig}, ${chart}: of ${n} cells ${off.length} cover more than themselves, by so many px²`);
  }
});
