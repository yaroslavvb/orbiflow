// A weave as the closed shape wears it: one colour to a strand (src/weave-strands.js). "Yes, the strand should have one color" (typed Tue 29 Dec 2026, Hub #627).
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, setLen } from '../src/model.js';
import { weave } from '../src/weave.js';
import { WEAVE, euclidGroupsOf } from '../src/flat-weave.js';
import { linesWeaveEuclid, halfOf } from '../src/euclid-prints.js';
import { modelOfEuclid } from '../src/euclid-model.js';
import { motionsOf } from '../src/fluid-domain-flat.js';
import { weaveStrands } from '../src/weave-strands.js';
import { bodiesOf } from '../src/sphere-bands.js';
import { PARTS } from '../src/weaving.js';
import { FAMOUS } from '../src/famous-data.js';
import { weaveKeeps } from '../src/weave-copies.js';
import { openShape } from '../src/open-unfold.js';
import { printedUnfold } from '../src/printed-unfold.js';
import { apply } from '../src/three-planes.js';
import { CELL, openedOf } from './_open-helpers.js';

const lotOf = (seed) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const modelOf = (sig, length) => { const m = makeModel(parseSignature(sig)); if (length) setLen(m, 1, length); return m; };
const isRound = (m) => m.kind === 'S', isFlat = (m) => m.kind === 'E' && !!m.euclid, once = (list) => [...new Set(list)];
const LISTED = FAMOUS.entries.map((e) => e.ascii).filter((s) => { try { const m = modelOf(s); return isRound(m) || (isFlat(m) && !m.st.frieze && !m.st.rosette); } catch { return false; } });
const TYPED = ['44', '55', '66', '77', '*44', '*55', '3*', '4*', '5*', '4x', '5x', '224', '*224', '2*4', '2*5'], LENGTHS = { '22*': [1.1, 2.6, 3.4], '22x': [1.1, 2.6, 3.4], xx: [1.1, 2.6], '**': [1.1, 2.6], '*x': [1.1, 2.6, 3.4], '*2222': [1.1, 2.6], '2*22': [1.1, 2.6, 3.4] };
const EDGE = 1.3;

/** What is painted at a place of a ball: the ink, or the edge of an ink, of the topmost body that is there. bodies: the lowest first */
const inkRound = (bodies, p) => { for (const body of [...bodies].reverse()) { const off = Math.min(...body.map(({ n, half }) => Math.abs(Math.asin(n[0] * p[0] + n[1] * p[1] + n[2] * p[2])) / half)); if (off < 1) return body[0].color; if (off < EDGE) return `edge of ${body[0].color}`; } return 'ground'; };
const inkFlat = (groups, [x, y]) => { for (const g of [...groups].reverse()) { const off = Math.min(...g.lines.map(({ p, t, half }) => Math.abs((x - p[0]) * t[1] - (y - p[1]) * t[0]) / Math.hypot(...t) / half)); if (off < 1) return g.color; if (off < EDGE) return `edge of ${g.color}`; } return 'ground'; };

/** Of so many places by lot, the share at which the picture is another one than at a place that a motion of the group takes them to; and how many of them have ink. strands: as the closed shape has it; else as the Pattern has */
function differs(m, strands, n, lot) {
  let other = 0, inked = 0;
  if (isRound(m)) {
    const W = weave(m, null, WEAVE), bodies = bodiesOf((strands && weaveStrands(m, W) || W).bands);
    for (let i = 0; i < n; i++) {
      const z = 2 * lot() - 1, a = 2 * Math.PI * lot(), r = Math.sqrt(1 - z * z), p = [r * Math.cos(a), r * Math.sin(a), z], ink = inkRound(bodies, p), { M } = m.st.group[Math.floor(lot() * m.st.group.length)];
      if (ink !== 'ground') { inked++; other += inkRound(bodies, [0, 3, 6].map((k) => M[k] * p[0] + M[k + 1] * p[1] + M[k + 2] * p[2])) !== ink; }
    }
  } else {
    const W = weave(m, null, WEAVE), fm = modelOfEuclid(m.st), st = { ...m.st, view: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, groups = euclidGroupsOf(W, linesWeaveEuclid(st, W, 16), () => false, strands ? weaveStrands(m, W) : null), ways = motionsOf(fm), steps = [fm.v1, fm.v2];
    for (let i = 0; i < n; i++) {
      const p = [6 * lot() - 3, 6 * lot() - 3], ink = inkFlat(groups, p); let q = p;
      for (let k = Math.floor(6 * lot()); k >= 0; k--) { const g = ways[Math.floor(lot() * ways.length)]; if (g) q = [g[0] * q[0] + g[1] * q[1] + g[2], g[3] * q[0] + g[4] * q[1] + g[5]]; }
      // (and back to the middle by whole steps, as far as the lines are listed)
      const [v1, v2] = steps, det = v1[0] * v2[1] - v1[1] * v2[0], a = Math.round((q[0] * v2[1] - q[1] * v2[0]) / det), b = Math.round((v1[0] * q[1] - v1[1] * q[0]) / det); q = [q[0] - a * v1[0] - b * v2[0], q[1] - a * v1[1] - b * v2[1]];
      if (ink !== 'ground') { inked++; other += inkFlat(groups, q) !== ink; }
    }
  }
  return { other: other / Math.max(1, inked), inked };
}

/** So many colours the bands of one strand have in the Pattern, at the most. */
function inksOf(m) {
  const W = weave(m, null, WEAVE), s = weaveStrands(m, W), by = new Map(), put = (strand, ink) => by.set(strand, once([...(by.get(strand) ?? []), ink])); if (!s) return 1;
  if (isRound(m)) s.bands.forEach((b) => put(b.strand, b.tier)); else W.classes.forEach((c, k) => { if (halfOf(W, c) > 0) for (let j = 0; j < Math.round(W.D / (c.step * c.len)); j++) put(s.of(k, j), c.color); });
  return Math.max(...[...by.values()].map((l) => l.length));
}

test('on the closed shape every motion of the surface takes the weave onto itself: its colours, its edges, and which strand is on top', () => {
  const lot = lotOf(11); let had = 0, asked = 0;
  for (const [sig, lengths] of [...LISTED, ...TYPED].map((s) => [s, [0, ...(LENGTHS[s] ?? [])]])) for (const length of lengths) {
    const m = modelOf(sig, length), at = `${sig}${length ? ` at Length ${length}` : ''}`, { other, inked } = differs(m, true, 400, lot); if (inked < 20) continue;
    asked++;
    assert.ok(other < 0.004, `${at}: at ${(100 * other).toFixed(1)} % of the ink the picture is another one across a border of the tile`);
    if (inksOf(m) > 1) { had++; assert.ok(differs(m, false, 400, lot).other > 0.004, `${at}: and the Pattern's own picture would not do`); }
  }
  assert.ok(asked > 60 && had > 40, `${asked} surfaces, ${had} of them with a strand of several colours in the Pattern`);
});

/** What the strands have to choose from: of each the colours of its own bands in the Pattern; and what each has. */
function choiceOf(m) {
  const W = weave(m, null, WEAVE), s = weaveStrands(m, W), own = [], ink = isRound(m) ? [] : s.colours, put = (k, c) => { if (!(own[k] ??= []).includes(c)) own[k].push(c); };
  if (isRound(m)) for (const b of s.bands) { put(b.strand, PARTS[b.tier]); assert.equal(ink[b.strand] ??= b.color, b.color, 'one colour to a strand'); }
  else W.classes.forEach((c, k) => { if (halfOf(W, c) > 0) for (let j = 0; j < Math.round(W.D / (c.step * c.len)); j++) put(s.of(k, j), c.color); });
  return { W, s, own, ink };
}
/** All the ways to give each strand one of its own. */
const ways = (own) => own.reduce((all, colours) => all.flatMap((w) => colours.map((c) => [...w, c])), [[]]);
const STRANDED = [...LISTED, ...TYPED, '66', '*66', '2*6', '6x'].filter((sig) => { const m = modelOf(sig); return !!weaveStrands(m, weave(m, null, WEAVE)); });

test('the strands have colours that their own bands have in the Pattern, and different ones where there are enough', () => {
  const [blue, orange, purple, green, amber] = PARTS;
  for (const sig of STRANDED) {
    const m = modelOf(sig), { own, ink } = choiceOf(m), words = own.map((c) => [...c].sort().join());
    ink.forEach((c, k) => assert.ok(own[k].includes(c), `${sig}: strand ${k} has a colour that none of its bands has`));
    // (the strands that have the same ones to choose from; and on a ball, where any two of them meet, all of them)
    words.forEach((w, k) => { const same = ink.filter((_, n) => words[n] === w); assert.equal(once(same).length, Math.min(same.length, own[k].length), `${sig}: ${same}`); });
    if (isRound(m)) assert.equal(once(ink).length, Math.max(...ways(own).map((w) => once(w).length)), `${sig}: ${ink}`);
  }
  // (what he was told before he said yes: these have one alone)
  for (const sig of ['532', '332', '*532', '*332', '3*2', '2*2', '*33', '2*3']) assert.equal(choiceOf(modelOf(sig)).own.length, 1, sig);
  for (const [sig, inks] of [['432', [purple, orange]], ['*432', [orange, purple]], ['*44', [purple, blue]], ['442', [blue, orange, purple, green]], ['*2222', [blue, blue, orange, orange, purple, green]], ['632', [blue, orange, green, amber]], ['333', [blue, green]]]) assert.deepEqual(choiceOf(modelOf(sig)).ink, inks, sig);
  // (the Pattern keeps what it has)
  const m = modelOf('532'), W = weave(m, null, WEAVE), was = W.bands.map((b) => b.color); weaveStrands(m, W); assert.deepEqual(W.bands.map((b) => b.color), was); assert.equal(once(was).length, 3);
});

test('as the tile opens out of the shape, no other choice of colours would keep a tenth more of its ink as it is', () => {
  const lot = lotOf(5); let asked = 0;
  for (const sig of STRANDED) {
    const { model: m, o } = openedOf(sig); if (!o) continue;                       // (∗∗ rolls out by a way of its own)
    asked++;
    // the copy of the tile that it lands on, from the view that the surface opens with; and so many places of it by lot, evenly over the area
    const { home } = openShape(m, printedUnfold(m, CELL), weaveKeeps(m)), { tri, places = o.places } = o.mesh.at(0), at = (i) => [0, 1, 2].map((k) => places[3 * i + k]), whole = []; let area = 0;
    for (let f = 0; f < tri.length; f += 3) { const [a, b, c] = [0, 1, 2].map((k) => at(tri[f + k])), u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]); whole.push(area += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0])); }
    const { W, s, own, ink } = choiceOf(m), st = { ...m.st, view: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, lines = isRound(m) ? null : linesWeaveEuclid(st, W, 12), many = own.map((_, k) => k), seen = own.map(() => new Map()); let n = 0;
    const strandAt = isRound(m) ? (p) => inkRound(bodiesOf(s.bands.map((b) => ({ ...b, color: b.strand }))), p) : ([x, y]) => inkFlat(painted, [x, y]), painted = lines && euclidGroupsOf(W, lines, () => false, { ...s, colours: many.map((k) => k + 1) });
    const inkAt = isRound(m) ? (p) => inkRound(bodiesOf(W.bands), p) : (p) => inkFlat(pattern, p), pattern = lines && euclidGroupsOf(W, lines, () => false);
    for (let i = 0; i < 1500; i++) {
      const x = lot() * area, f = 3 * whole.findIndex((v) => v >= x), [a, b, c] = [0, 1, 2].map((k) => at(tri[f + k])); let r = lot(), q = lot(); if (r + q > 1) { r = 1 - r; q = 1 - q; }
      const p = o.plane.unit(apply(home, o.plane.unit(a.map((v, k) => v + r * (b[k] - v) + q * (c[k] - v))))), strand = strandAt(p), colour = inkAt(p);
      if (typeof strand !== 'number' || !PARTS.includes(colour)) continue;
      const by = seen[isRound(m) ? strand : strand - 1]; n++; by.set(colour, (by.get(colour) ?? 0) + 1);
    }
    assert.ok(n > 100, `${sig}: ${n} places have ink`);
    const kept = (w) => w.reduce((sum, c, k) => sum + (seen[k].get(c) ?? 0), 0) / n, most = Math.max(...ways(own).filter((w) => once(w).length >= once(ink).length).map(kept));
    assert.ok(kept(ink) > most - 0.1, `${sig}: ${(100 * (1 - kept(ink))).toFixed(0)} % of the ink of the open tile takes another colour, and ${(100 * (1 - most)).toFixed(0)} % would at the least`);
  }
  assert.ok(asked > 35, `${asked} surfaces`);
});

test('a flat weave is painted as it is told: each strand in its colour, the first on top, wherever its lines are listed from', () => {
  for (const sig of ['442', '632', '333', '*x', 'xx', '*2222', '4*2']) for (const at of [[0, 0], [0.37, -1.21], [-2.6, 0.9]]) {
    const m = modelOf(sig), W = weave(m, null, WEAVE), s = weaveStrands(m, W), st = { ...m.st, view: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
    assert.deepEqual(euclidGroupsOf(W, linesWeaveEuclid(st, W, 3, at), () => false, s).map((g) => g.color), [...s.colours].reverse(), `${sig} from ${at}`);
  }
});

test('no strand changes its colour as a Length goes from its one end to the other', () => {
  for (const sig of Object.keys(LENGTHS)) {
    let was = new Map(), seen = 0;
    for (let L = 0.8; L <= 5; L += 0.02) {
      const m = modelOf(sig, L), W = weave(m, null, WEAVE), s = weaveStrands(m, W), now = new Map(); if (!s) { was = now; continue; }
      W.classes.forEach((c, k) => { if (halfOf(W, c) > 0) for (let j = 0; j < Math.round(W.D / (c.step * c.len)); j++) now.set(`${c.key}, line ${j}`, s.colours[s.of(k, j)]); });
      for (const [line, ink] of now) if (was.has(line)) { seen++; assert.equal(ink, was.get(line), `${sig} at Length ${L.toFixed(2)}: ${line}`); }
      was = now;
    }
    assert.ok(seen > 100, `${sig}: ${seen}`);
  }
});

test('where no strand meets itself the Pattern\'s own picture is right on the shape, and it is told of no strands', () => {
  for (const sig of ['222', '*222', '22', '*22', '2*', 'x', '*', '1', 'o', '22x', 'ii', '*ii', '22i', 'i*', 'ix', '2*i', '*22i', '5.', '*5.']) { const m = modelOf(sig); assert.equal(weaveStrands(m, weave(m, null, WEAVE)), null, sig); }
  for (const [sig, length] of [['22x', 2.6], ['22*', 3.4], ['226', 0], ['44', 0]]) { const m = modelOf(sig, length); assert.ok(weaveStrands(m, weave(m, null, WEAVE)), `${sig} ${length || ''}`); }
});

test('the bands of a ball are painted body by body: each by itself in the Pattern, and all of one strand together on the shape', () => {
  const m = modelOf('432'), W = weave(m, null, WEAVE), s = weaveStrands(m, W);
  assert.deepEqual(bodiesOf(W.bands), W.bands.map((b) => [b]));
  assert.deepEqual(bodiesOf(s.bands).map((body) => body.length).sort(), [3, 6]);
  assert.equal(s.bands.length, W.bands.length); assert.deepEqual(s.bands.map((b) => b.index), s.bands.map((_, i) => i)); assert.deepEqual(s.crossings, []); assert.ok(s.strands === 2 && W.strands === undefined);
});
