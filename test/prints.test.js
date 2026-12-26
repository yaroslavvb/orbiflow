// prints.test.js — the prints made of the features' cells (src/prints.js): rings, pebbles, ripples.
// His ask of Wed 2 Dec 2026: "instead of Voronoi, have a clickable thing ... I should be able to click it and select
// other patterns. Figure out maybe five other compelling patterns."
import test from 'node:test';
import assert from 'node:assert/strict';
import { rims, collars, OVERLAP } from '../src/pattern.js';
import { printOf, runsBeyond, rippleStep, CELL_PRINTS, PEBBLE, RIPPLES_MAX } from '../src/prints.js';
import { makeModel, parseSignature, decode, encode, featuresOf, cutsOf, piecesOf, doCut, setTw, setLen } from '../src/model.js';

const SURFACES = ['3333', '2345', '23456', 'o33', 'oo', 'oo2', '23∞', '∞∞∞∞', '333*', 'o*', '33*23', '22*3', '22*∞'];
const onPlane = (q) => q.every(Number.isFinite) && Math.abs(q[0] * q[0] + q[1] * q[1] - q[2] * q[2] + 1) < 1e-6 * q[2] * q[2];
const startsOf = (m) => Object.fromEntries(featuresOf(m).map((x) => [x.key, 0]));
/** What a print is made of: the measurement of every feature's cell, with the print's own factors. */
const FACTORS = { rings: [OVERLAP, { raw: true }], pebbles: [PEBBLE, { own: PEBBLE }], ripples: [1, { own: 1, raw: true }] };
function measured(m, kind) {
  const [overlap, opts] = FACTORS[kind];
  return rims(m, startsOf(m), overlap, { ...opts, make: (info) => info });
}

test('where a run of rays reaches beyond a level: whole rings, arcs that end between two rays, arcs across the first ray', () => {
  assert.deepEqual(runsBeyond([2, 2, 2, 2], 4, 1, true), [[0, 4, true]], 'all of a closed run');
  assert.deepEqual(runsBeyond([0, 0, 0, 0], 4, 1, true), [], 'none of it');
  assert.deepEqual(runsBeyond([1, 1, 1, 1], 4, 1, true), [], 'at the level is not beyond it');
  // one ray beyond: from half way before it to half way after
  assert.deepEqual(runsBeyond([0, 2, 0, 0], 4, 1, true), [[0.5, 1.5]]);
  // across the first ray of a closed run: one arc, not two
  const across = runsBeyond([2, 0, 0, 2], 4, 1, true);
  assert.equal(across.length, 1);
  assert.ok(Math.abs(across[0][0] - 2.5) < 1e-12 && Math.abs(across[0][1] - 4.5) < 1e-12, JSON.stringify(across));
  // an open run: ray n is the first ray again, and arcs end there
  assert.deepEqual(runsBeyond([2, 0, 0, 2], 4, 1, false), [[0, 0.5], [2.5, 4]]);
  assert.deepEqual(runsBeyond([0, 2, 2, 0], 4, 1, false), [[0.5, 2.5]]);
  assert.deepEqual(runsBeyond([2, 2, 2, 2], 4, 1, false), [[0, 4]]);
  // an arc is as long as the reach, taken straight between two rays, says: it grows from nothing as a ray comes up through the level
  for (const top of [1.0001, 1.01, 1.5]) { const [[a, b]] = runsBeyond([0, top, 0, 0], 4, 1, true); assert.ok(Math.abs((b - a) - (2 * (top - 1)) / top) < 1e-12, `a ray ${top} high`); }
});

test('every print has its strands for every feature of every kind of surface: cone points, handles, cusps, mirrors, crowns, corners at infinity', () => {
  for (const text of SURFACES) {
    const m = makeModel(parseSignature(text)), F = featuresOf(m);
    for (const kind of CELL_PRINTS) {
      const got = printOf(m, startsOf(m), kind);
      for (const x of F) {
        const e = got[x.key];
        assert.ok(e && e.strands === true && Number.isFinite(e.reach) && e.reach >= 0, `${text}, ${kind}: ${x.name} has an entry`);
        for (const s of e) {
          assert.ok(s.length >= 2 && s.every(onPlane), `${text}, ${kind}: ${x.name}: points of the plane`);
          assert.ok(s.h === undefined || (Number.isFinite(s.h) && s.h >= 0), `${text}, ${kind}: ${x.name}: the spacing of its points`);
        }
      }
      // (22*3 and 22*∞ too, since Wed 2 Dec 2026: the cone points lie on the crown's neck, and the crown is measured
      // from within its collar, so that they have room: test/crown-cells.test.js)
      for (const x of F) assert.ok(got[x.key].length >= 1, `${text}, ${kind}: ${x.name} is drawn`);
    }
  }
});

test('2222, the flat one, has them too', () => {
  const m = makeModel([2, 2, 2, 2]);
  assert.equal(m.kind, 'E');
  for (const kind of CELL_PRINTS) {
    const got = printOf(m, [0, 0, 0, 0], kind);
    assert.equal(got.length, 4);
    for (const e of got) {
      assert.ok(e.strands && e.length >= 1, kind);
      for (const s of e) assert.ok(s.every((q) => q.every(Number.isFinite)), kind + ': points');
    }
  }
  // the rings of the default 2222 (a square of cone points): four equal circles
  const R = printOf(m, [0, 0, 0, 0], 'rings').map((e) => { const s = e[0]; let cx = 0, cy = 0; for (const q of s) { cx += q[0] / s.length; cy += q[1] / s.length; } return Math.hypot(s[0][0] - cx, s[0][1] - cy); });
  assert.ok(Math.max(...R) - Math.min(...R) < 1e-9 && R[0] > 0.1, 'four equal rings: ' + R.map((x) => x.toFixed(4)).join(' '));
});

test('rings: one ring a feature, at one distance from it, the largest that stays inside its link of mail', () => {
  for (const text of ['3333', '2345', 'o33', '23∞', '333*']) {
    const m = makeModel(parseSignature(text)), info = measured(m, 'rings'), got = printOf(m, startsOf(m), 'rings'), mail = rims(m, startsOf(m), OVERLAP, { raw: true });
    for (const x of featuresOf(m)) {
      const I = info[x.key], r = Math.min(...I.rs), ring = got[x.key][0];
      assert.equal(got[x.key].length, 1, `${text}: ${x.name}: one ring`);
      assert.equal(ring.length, I.open ? I.n + 1 : I.n);
      // every point of it is the feature's own point of that ray, r off
      for (let k = 0; k < ring.length; k += 5) { const q = I.pt(k, r); assert.ok(Math.max(Math.abs(q[0] - ring[k][0]), Math.abs(q[1] - ring[k][1]), Math.abs(q[2] - ring[k][2])) < 1e-9 * q[2], `${text}: ${x.name}: ray ${k}`); }
      // a band's ring stands at one distance beside its line: sinh of it is the middle coordinate
      if (I.kind === 'band') for (const q of ring) assert.ok(Math.abs(Math.asinh(q[1]) - r) < 1e-9, `${text}: ${x.name}: at one distance`);
      // and the mail's own rim (not rounded) is nowhere nearer than the ring
      if (I.kind === 'band') for (const q of mail[x.key].pts) assert.ok(Math.asinh(q[1]) >= r - 1e-9, `${text}: ${x.name}: inside its mail`);
    }
  }
});

test('pebbles: the cell drawn in from its walls; ripples: rings a fixed step apart, each as far round as the cell goes, fewer the farther out', () => {
  for (const text of ['3333', '2345', 'o33', '23∞', '333*', '22*∞']) {
    const m = makeModel(parseSignature(text)), full = measured(m, 'ripples'), inner = measured(m, 'pebbles'), step = rippleStep(m);
    const peb = printOf(m, startsOf(m), 'pebbles'), rip = printOf(m, startsOf(m), 'ripples');
    assert.ok(step > 0.05 && step < 1.2, `${text}: a step of ${step.toFixed(3)}`);
    for (const x of featuresOf(m)) {
      const A = full[x.key], B = inner[x.key];
      // (a cusp's cell is measured from a horocycle: its reach may be negative, and nine tenths of it means nothing there)
      if (A.kind !== 'cusp') for (let k = 0; k < A.n; k++) assert.ok(Math.abs(B.rs[k] - PEBBLE * A.rs[k]) < 1e-6 * (1 + A.rs[k]), `${text}: ${x.name}: ray ${k}: ${B.rs[k]} is not ${PEBBLE} of ${A.rs[k]}`);
      const e = peb[x.key];
      if (!e.length) continue;
      // (a crown's goes on past its neck, and has as much again there: test/crown-cells.test.js)
      assert.deepEqual(e.map((s) => s.look), x.kind === 'crown' ? ['fill', 'edge', 'fill', 'edge'] : ['fill', 'edge'], `${text}: ${x.name}: a filled shape and its rim`);
      assert.equal(e[0].open, false);
      assert.equal(e[1].open, A.open);
      // the ripples: level by level
      const top = Math.max(...A.rs), levels = new Map();
      for (const s of rip[x.key]) {
        assert.equal(s.look, 'plain');
        assert.ok(Number.isInteger(s.level) && s.level <= RIPPLES_MAX && (A.kind === 'cusp' || s.level >= 1), `${text}: ${x.name}: level ${s.level}`);
        assert.ok(s.level * step < top + 1e-9, `${text}: ${x.name}: no ring beyond the cell`);
        // (every point of a ring is the feature's own point of some ray at that level: its first, for one)
        const q = s[0], want = s.open ? null : A.pt(0, s.level * step);
        if (want) assert.ok(Math.max(Math.abs(q[0] - want[0]), Math.abs(q[1] - want[1]), Math.abs(q[2] - want[2])) < 1e-9 * q[2]);
        // (a band measured from a curve beyond its line, A.deep off: a crown whose neck runs through cone points, 22*∞)
        if (A.kind === 'band') for (const p of s) assert.ok(Math.abs(Math.asinh(p[1]) + (A.deep || 0) - s.level * step) < 1e-9, `${text}: ${x.name}: a ring at one distance`);
        levels.set(s.level, (levels.get(s.level) || 0) + (s.open ? s.length - 1 : s.length));
      }
      // (nested: a ring farther out goes no farther round than the one inside it, to a ray or two at each end of an arc)
      const L = [...levels.keys()].filter((j) => j >= 1).sort((a, b) => a - b);
      for (let i = 1; i < L.length; i++) assert.ok(levels.get(L[i]) <= levels.get(L[i - 1]) + 2 * rip[x.key].length, `${text}: ${x.name}: level ${L[i]} has ${levels.get(L[i])} stretches, the one inside it ${levels.get(L[i - 1])}`);
      if (A.kind !== 'cusp' && top > step * 1.05) assert.ok(L[0] === 1, `${text}: ${x.name}: the first ring is there`);
    }
  }
});

test('the step between ripples is the surface\'s own: no Length, no Twist and no Cut changes it', () => {
  for (const text of ['3333', '23456', 'o33', '23∞', '333*', '33*23']) {
    const m = makeModel(parseSignature(text)), s0 = rippleStep(m);
    const open = piecesOf(m).find((p) => p.ends.length >= 4);
    if (open) doCut(m, open.ends[0], open.ends[1]);
    assert.ok(Math.abs(rippleStep(m) - s0) < 1e-12, text + ': after a cut');
    for (const c of cutsOf(m)) { setLen(m, c.id, Math.max(0.8, c.len * 1.7)); if (c.mir === undefined) setTw(m, c.id, 0.31); }
    assert.ok(Math.abs(rippleStep(m) - s0) < 1e-12, text + ': after its sliders moved');
  }
});

// ---- no abrupt changes under a slider. A print is drawn from how far a feature's cell reaches, ray by ray, with the
// print's own factors (the mail: 1.08 and 0.84; a pebble 0.9 and 0.9; the ripples 1 and 1). Rings, pebbles and ripples
// follow that reach continuously, ring by ring and arc by arc (an arc grows from nothing: the first test here). So
// what is swept is the reach, as the chainmail's own tests sweep it (chain-steady.test.js).
function profiles(m, kind) {
  const info = measured(m, kind), out = {};
  for (const x of featuresOf(m)) {
    const I = info[x.key];
    if (I.kind !== 'band') { out[x.key] = Array.from(I.rs); continue; }
    // (a band: at 160 places along one turn of its line, counted from the row's own point)
    const len = m.st.cuts[x.cut].len, n = I.n, p0 = I.pt(0, 0), u0 = Math.atanh(p0[0] / p0[2]), row = [];
    for (let j = 0; j < 160; j++) { let t = (((j / 160) * len - u0) / len) % 1; if (t < 0) t += 1; const i = Math.min(n - 1, Math.floor(t * n)), f = t * n - i; row.push(I.rs[i] * (1 - f) + I.rs[(i + 1) % n] * f); }
    out[x.key] = row;
  }
  return out;
}
function apart(M, A, B = null) {
  let worst = 0, where = '';
  for (const key of Object.keys(M)) {
    let d = 0;
    for (let k = 0; k < M[key].length; k++) d = Math.max(d, Math.abs(M[key][k] - (B ? (A[key][k] + B[key][k]) / 2 : A[key][k])));
    if (d > worst) { worst = d; where = key; }
  }
  return { d: worst, where };
}
function jumpsAlong(addr, kind, set, lo, hi, steps, tol = 0.02) {
  const shape = (v) => { const m = decode(addr); set(m, v); return profiles(m, kind); }, found = [];
  const check = (va, A, vb, B, depth) => {
    const vm = (va + vb) / 2, M = shape(vm), off = apart(M, A, B);
    if (off.d <= tol / 2) return;
    if (vb - va < 1e-6 || depth > 24) { found.push(`at ${vm.toFixed(5)} the cell of ${off.where} jumps by ${apart(A, B).d.toFixed(3)}`); return; }
    check(va, A, vm, M, depth + 1); check(vm, M, vb, B, depth + 1);
  };
  let va = lo, A = shape(lo);
  for (let i = 1; i <= steps; i++) { const vb = lo + ((hi - lo) * i) / steps, B = shape(vb); check(va, A, vb, B, 0); va = vb; A = B; }
  return found;
}

test('no print jumps: the cells the pebbles and the ripples are drawn from, over the whole run of every Twist and every Length', () => {
  for (const text of ['3333', 'o33', '23∞', '333*', '22*∞']) {
    const m = makeModel(parseSignature(text)), open = piecesOf(m).find((p) => p.ends.length >= 4);
    if (open) doCut(m, open.ends[0], open.ends[1]);
    const addr = encode(m);
    for (const kind of ['pebbles', 'ripples']) for (const c of cutsOf(decode(addr))) {
      if (c.mir === undefined) assert.deepEqual(jumpsAlong(addr, kind, (q, v) => setTw(q, c.id, v), -0.5, 0.5, 8), [], `${text}, ${kind}: the Twist of cut ${c.id}`);
      assert.deepEqual(jumpsAlong(addr, kind, (q, v) => setLen(q, c.id, v), 0.6, 7, 12), [], `${text}, ${kind}: the Length of cut ${c.id}`);
    }
  }
});

test('a ring\'s radius follows the sliders without a jump too', () => {
  for (const text of ['3333', 'o33', '23∞']) {
    const m = makeModel(parseSignature(text)), open = piecesOf(m).find((p) => p.ends.length >= 4);
    if (open) doCut(m, open.ends[0], open.ends[1]);
    const addr = encode(m), radii = (q) => { const info = measured(q, 'rings'), out = {}; for (const x of featuresOf(q)) out[x.key] = [Math.min(...info[x.key].rs)]; return out; };
    for (const c of cutsOf(decode(addr))) {
      let prev = null;
      for (let i = 0; i <= 120; i++) {
        const q = decode(addr); setLen(q, c.id, 0.6 + (6.4 * i) / 120);
        const now = radii(q);
        if (prev) { const d = apart(now, prev); assert.ok(d.d < 0.06, `${text}: the Length of cut ${c.id} at ${(0.6 + (6.4 * i) / 120).toFixed(3)}: the ring of ${d.where} moves by ${d.d.toFixed(3)} in a step of 0.053`); }
        prev = now;
      }
    }
  }
});

test('the flat 2222: its prints follow its Twist and its Length without a jump', () => {
  const theta = [0.3, -0.4, 1.1, 0.2];
  for (const kind of CELL_PRINTS) {
    const cells = (set, v) => { const m = makeModel(parseSignature('2222')); doCut(m, { f: 0 }, { f: 1 }); set(m, 1, v); return collars(m, FACTORS[kind][0], theta, { ...FACTORS[kind][1], make: (info) => Array.from(info.rs) }); };
    for (const [what, set, lo, hi] of [['Twist', setTw, -0.5, 0.5], ['Length', setLen, 0.8, 5]]) {
      const found = [];
      const far = (M, A, B) => { let d = 0; for (let f = 0; f < 4; f++) for (let k = 0; k < M[f].length; k++) d = Math.max(d, Math.abs(M[f][k] - (A[f][k] + B[f][k]) / 2)); return d; };
      const check = (va, A, vb, B, depth) => {
        const vm = (va + vb) / 2, M = cells(set, vm);
        if (far(M, A, B) <= 0.006) return;
        if (vb - va < 1e-6 || depth > 24) { found.push(`at ${vm.toFixed(5)}`); return; }
        check(va, A, vm, M, depth + 1); check(vm, M, vb, B, depth + 1);
      };
      let va = lo, A = cells(set, lo);
      assert.ok(A.length === 4 && A.every((r) => r.length >= 24 && r.every(Number.isFinite)), `${kind}: four cells, measured`);
      for (let i = 1; i <= 24; i++) { const vb = lo + ((hi - lo) * i) / 24, B = cells(set, vb); check(va, A, vb, B, 0); va = vb; A = B; }
      assert.deepEqual(found, [], `2222, ${kind}: its ${what}`);
    }
  }
});
