// skin-print.test.js — the Quotient and the Pants as a rule (src/skin-print.js), held to the layers that the Pattern draws.
//
// His notes of Tue 22 Dec 2026, 12:02 and 12:04, on oo and ooo in the Surface: "it's actually quite blurry and pixelated",
// "the pixelation on the border between black and white". The Surface now asks a rule for the colour of each of its own
// pixels, where it wore a picture of the pattern. What is held here: a point has the very colour the painters' strands
// give it, fill for fill and line for line, on every surface of the catalogue, with its sliders moved, slid, cut anew by
// the scissors, and at Klein's shape and Bolza's; an edge is one pixel soft at any size; a mesh is told to the card in
// parts whose numbers stay small. The shader is held to this file's own steps in the browser
// (tools/check/ui/the-surface-wears-the-print.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, decode, featuresOf, cutsOf, setLen, setTw, shift, settle, canCutM, doCut } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { subtilingOf } from '../src/subtiling.js';
import { pantsOf } from '../src/pants-print.js';
import { hasPants, pantsCutNames } from '../src/pants-cuts.js';
import { FAMOUS } from '../src/famous-data.js';
import { FAMOUS_SHAPES, famousAt } from '../src/famous-shapes.js';
import { EUCLID_WALLPAPERS, EUCLID_FRIEZES } from '../src/euclid-rosette.js';
import { apply, inv, det, mul, rot, tx, dist } from '../src/hyp.js';
import { inv3, det3, parseHexRgb, rgbToLin } from '../src/gl-math.js';
import { rimRgb } from '../src/chain-gl-geom.js';
import { rimInk, themeOf } from '../src/marks.js';
import { printedUnfold } from '../src/printed-unfold.js';
import { torusCell } from '../src/torus-print.js';
import { AT, ROWS, SKIN, WIDE, skinPrint, skinInk, skinParts, skinStart, liftOf } from '../src/skin-print.js';

// ---- the painters, in small: which strands lie over a point of the picture

const klein = (p) => [p[0] / p[2], p[1] / p[2]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm3 = (v) => { const r = Math.hypot(...v) || 1; return v.map((x) => x / r); };
const inside2 = (poly, x) => { let odd = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > x[1]) !== (b[1] > x[1]) && x[0] < ((b[0] - a[0]) * (x[1] - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd; } return odd; };
const inside3 = (poly, x) => { let pos = 0, neg = 0; for (let i = 0; i < poly.length; i++) { const s = dot3(cross3(poly[i], poly[(i + 1) % poly.length]), x); if (s > 1e-9) pos++; else if (s < -1e-9) neg++; } return (pos === 0 || neg === 0) && dot3(poly[0], x) > 0; };
function rnd(seed = 5) { let s = seed; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; }
const mirrored = (m, T) => (m.kind === 'H' ? det(T) : det3(T)) < 0;

/** Where the painters lay each entry of a layer (disc.js, page-scene.js). */
function copiesOf(m, sc, out) {
  if (out.byTile) {
    const list = [];
    for (const t of sc.tiles) { const e = t && t.y >= 0 && m.geo.C[t.y] && out[out.byPar ? t.y + t.par * out.byPar : t.y]; if (e) list.push({ strands: e, T: mul(t.M, m.geo.C[t.y]) }); }
    return list;
  }
  if (m.kind === 'H') {
    const at = new Map(featuresOf(m).map((x) => [x.key, x])), list = [];
    for (const e of sc.edges) { const x = (e.s !== undefined ? at.get('c' + e.c + (e.s ? '+' : '-')) : null) || at.get('c' + e.c); if (x && out[x.key]) list.push({ strands: out[x.key], T: e.F }); }
    return list;
  }
  return (sc.cones || []).concat(sc.rims || []).filter((c) => out[c.f] && out[c.f].length).map((c) => ({ strands: out[c.f], T: c.T }));
}
/** A layer laid over the picture as far as R: at(x) -> the colours of the fills over x. copies: the entries, each where it lies. */
function laid(m, out, R, margin) {
  const { kind } = m, copies = copiesOf(m, scene(m, R + margin, { cache: false }), out), shapes = [];
  for (const { strands, T } of copies) {
    const flip = mirrored(m, T);
    for (const s of strands) {
      if (s.look !== 'fill') continue;
      const world = s.map((p) => apply(T, p)), colour = flip && s.flipColor ? s.flipColor : s.color;
      if (kind === 'S') { const mid = norm3(world.reduce((a, p) => [a[0] + p[0], a[1] + p[1], a[2] + p[2]], [0, 0, 0])); shapes.push({ poly: world, mid, cos: Math.min(...world.map((p) => dot3(mid, p))) - 1e-9, colour }); continue; }
      const poly = kind === 'H' ? world.map(klein) : world.map((p) => [p[0], p[1]]), xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
      shapes.push({ poly, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), colour });
    }
  }
  const at = (x) => {
    if (kind === 'S') return shapes.filter((sh) => dot3(sh.mid, x) >= sh.cos && inside3(sh.poly, x)).map((sh) => sh.colour);
    const k = kind === 'H' ? klein(x) : x;
    return shapes.filter((sh) => k[0] >= sh.x0 && k[0] <= sh.x1 && k[1] >= sh.y0 && k[1] <= sh.y1 && inside2(sh.poly, k)).map((sh) => sh.colour);
  };
  return { at, copies };
}
/** Points of the picture: of the disc as far as R, of the square of half side R, of the whole sphere. */
function pointsOf(kind, n, R, g) {
  return Array.from({ length: n }, () => {
    if (kind === 'H') { const r = R * Math.sqrt(g()), t = 2 * Math.PI * g(); return [Math.sinh(r) * Math.cos(t), Math.sinh(r) * Math.sin(t), Math.cosh(r)]; }
    if (kind === 'E') return [(2 * g() - 1) * R, (2 * g() - 1) * R, 1];
    const u = 2 * g() - 1, t = 2 * Math.PI * g(), r = Math.sqrt(1 - u * u);
    return [r * Math.cos(t), r * Math.sin(t), u];
  });
}

const hex = (c) => '#' + c.slice(0, 3).map((v) => Math.round(255 * v).toString(16).padStart(2, '0')).join('').toUpperCase();
const homeOf = (m) => (m.kind === 'H' ? inv(m.st.view) : inv3(m.st.view));
/** Two directions of the sheet at q, a unit long: a pixel's step is so much of them. */
function axesAt(K, q) {
  if (K === 0) return [[1, 0, 0], [0, 1, 0]];
  if (K < 0) { const a = norm3(cross3(Math.abs(q[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], q)); return [a, cross3(q, a)]; }
  const F = mul([1, 0, 0, 0, 1, 0, 0, 0, 1], [q[2] === 1 ? 1 : 1 + (q[0] * q[0]) / (q[2] + 1), (q[0] * q[1]) / (q[2] + 1), q[0], (q[0] * q[1]) / (q[2] + 1), 1 + (q[1] * q[1]) / (q[2] + 1), q[1], q[0], q[1], q[2]]);
  return [[F[0], F[3], F[6]], [F[1], F[4], F[7]]];
}
/** A look at the place q with so many pixels to a unit. */
const lookAt = (rule, q, pxPerUnit, more = {}) => { const [a, b] = axesAt(rule.kappa, q), k = 1 / pxPerUnit; return { dx: a.map((v) => v * k), dy: b.map((v) => v * k), px: 1, wide: 1, ...more }; };
const layerOf = (m, kind, cut) => (kind === 'pants' ? pantsOf(m, cut) : subtilingOf(m));
const waysOf = (m) => [['quotient', 'own'], ...(hasPants(m) ? pantsCutNames(m).map((cut) => ['pants', cut]) : [])];

/** The rule set against the layer at n points of the picture as it stands: how many differ, away from every edge. */
function compare(m, kind, cut, { n, g, R = m.kind === 'H' ? 1.7 : 2.2, margin = 4 }) {
  const rule = skinPrint(m, kind, { cut }), lay = laid(m, layerOf(m, kind, cut), R, margin), home = homeOf(m), wrong = [];
  let asked = 0;
  for (const x of pointsOf(m.kind, n, R, g)) {
    // (a strand's side is a smooth curve through points; within a hundredth of a unit of an edge it may lie on either side)
    const q = apply(home, x), near = skinInk(rule, q, lookAt(rule, q, 60)), got = skinInk(rule, q), seen = lay.at(x);
    if (Math.max(...near.slice(0, 3).map((v, i) => Math.abs(v - got[i]))) > 0.004 || Math.abs(near[3] - got[3]) > 0.01) continue;
    asked++;
    const want = seen.length ? seen[seen.length - 1].toUpperCase() : null, have = got[3] > 0.5 ? hex(got) : null;
    if (want !== have) wrong.push(`${x.map((v) => v.toFixed(3))}: the layer ${want}, the rule ${have}`);
  }
  return { asked, wrong };
}

const CATALOGUE = FAMOUS.entries.map((e) => e.ascii);
const FLAT = ['2222', ...EUCLID_WALLPAPERS, ...EUCLID_FRIEZES];
const ROUND = ['532', '*532', '432', '*432', '332', '*332', '3*2', '22', '33', '55', '*22', '*33', '3*', '4*', '2x', '3x', '222', '223', '224', '*222', '*223', '*225', '2*2', '2*3', '2*4', '1', '*', 'x', '*(99)(99)', '(99)(99)'];
const TUBES = ['ff', 'f*', 'fx', '22f'];
const modelOf = (sig) => { try { return makeModel(sig); } catch { return null; } };

test('a rule for every surface that has the layer, and for no other', () => {
  let ruled = 0;
  for (const sig of [...new Set([...CATALOGUE, ...FLAT, ...ROUND, ...TUBES])]) {
    const m = modelOf(sig);
    if (!m) continue;
    const none = m.kind === 'B' || (m.kind === 'E' && !!m.st.rosette), rule = skinPrint(m, 'quotient');
    assert.equal(!rule, none, `${sig}: the Quotient`);
    assert.equal(!!skinPrint(m, 'pants'), m.kind !== 'B' && hasPants(m), `${sig}: the Pants`);
    if (!rule) continue;
    ruled++;
    assert.equal(rule.kappa, { H: 1, E: 0, S: -1 }[m.kind], sig);
    assert.ok(rule.table instanceof Float32Array && rule.table.length === 4 * WIDE * rule.rows && rule.table.every(Number.isFinite), `${sig}: a whole table`);
    assert.ok(rule.rows <= 64, `${sig}: a small one`);
  }
  assert.ok(ruled > 130, `${ruled} surfaces`);
  for (const kind of ['jets', 'chain', 'weave', 'pebbles', 'draw', '']) assert.equal(skinPrint(makeModel('oo'), kind), null, `${kind} is a picture`);
});

test('the colours are the layer\'s, on every surface of the catalogue: the Quotient, and the Pants in their own cut and in the last they have', () => {
  const g = rnd(3);
  let ways = 0, asked = 0;
  for (const sig of [...new Set([...CATALOGUE, ...FLAT, ...ROUND, ...TUBES])]) {
    const m = modelOf(sig);
    if (!m || m.kind === 'B' || (m.kind === 'E' && m.st.rosette)) continue;
    for (const [kind, cut] of waysOf(m).filter((_, i, all) => i < 2 || i === all.length - 1)) {
      const r = compare(m, kind, cut, { n: 26, g, R: 1.3, margin: 3.2 });
      assert.deepEqual(r.wrong, [], `${sig}, ${kind}, ${cut}`);
      ways++; asked += r.asked;
    }
  }
  assert.ok(ways > 210 && asked > 4000, `${ways} ways, ${asked} points`);
});

/** The model with every Length and Twist somewhere else, and slid. */
function moved(m, g) {
  for (const c of cutsOf(m)) {
    setLen(m, c.id, m.kind === 'H' ? 0.9 + 3 * g() : 1.1 + 2.2 * g());
    if (c.tw !== undefined) setTw(m, c.id, 0.9 * (g() - 0.5));
  }
  if (m.kind === 'H') { shift(m, mul(rot(6.28 * g()), tx(2.2 * g()))); settle(m); } else if (m.kind === 'E') { const a = 6.28 * g(), c = Math.cos(a), s = Math.sin(a); m.st.view = mul([c, -s, 2 * g(), s, c, 3 * g(), 0, 0, 1], m.st.view); }
  return m;
}
test('… with the sliders moved and the pattern slid, on surfaces of every sort', () => {
  const g = rnd(11);
  let asked = 0;
  for (const sig of ['oo', 'ooo', '3333', '22222', 'o3', '23f', 'fff', 'oi', 'o*', '33x', '*2345', '2*33', '*3*3', '3*x', 'iii', '4*3', '22f', 'ff', 'fx', '2222', 'o', '**', '*2222', '2*22', '22x', '*x', '632', '532']) {
    const m = moved(modelOf(sig), g);
    for (const [kind, cut] of waysOf(m).slice(0, 3)) {
      const r = compare(m, kind, cut, { n: 60, g, R: 1.5, margin: m.kind === 'E' ? 7 : 4 });
      assert.deepEqual(r.wrong, [], `${sig}, ${kind}, ${cut}`);
      asked += r.asked;
    }
  }
  assert.ok(asked > 2000, `${asked} points`);
});

test('… cut anew by the scissors, and at Klein\'s shape and Bolza\'s', () => {
  const g = rnd(29);
  let cuts = 0;
  for (const sig of ['3333', '22222', 'o33', '222222', '2222']) {
    const m = makeModel(sig);
    for (let k = 0; k < 3; k++) {
      const feats = featuresOf(m), a = feats[Math.floor(feats.length * g())], b = feats[Math.floor(feats.length * g())], can = a === b ? null : canCutM(m, a.end, b.end);
      if (!can || !can.ok) continue;
      doCut(m, a.end, b.end); cuts++;
      for (const [kind, cut] of waysOf(m).slice(0, 2)) assert.deepEqual(compare(m, kind, cut, { n: 50, g }).wrong, [], `${sig} cut round ${a.name} and ${b.name}: ${kind}`);
    }
  }
  assert.ok(cuts >= 4, `${cuts} cuts made`);
  for (const sh of FAMOUS_SHAPES) {
    const m = decode(sh.address);
    for (let k = 0; k < 2; k++) {
      assert.ok(famousAt(m), sh.id);
      const r = compare(m, 'quotient', 'own', { n: 160, g });
      assert.deepEqual(r.wrong, [], `${sh.id}, slid ${k} times`);
      assert.ok(r.asked > 90);
      shift(m, mul(rot(6.28 * g()), tx(1.4))); settle(m);
    }
  }
});

// ---- the lines

/** The ink of a strand's line, as the painters mix it (chain-gl-ribbons.js: an edge's own colour is mixed with the theme's edge). */
const inkOf = (s, dark) => (s.look === 'edge' ? rimRgb(parseHexRgb(s.color), parseHexRgb(themeOf(dark).edge)) : parseHexRgb(s.color));
test('every line of the layer is a line of the rule, as wide and in its ink; and the rule has no other', () => {
  const g = rnd(17);
  let lines = 0, off = 0;
  for (const sig of ['oo', '3333', '237', '334', '444', '23i', '*237', '*2345', 'o*', '33x', '23f', '22f', 'ff', 'f*', 'fx', '2222', '*2222', '2*22', 'o', '632', '*333', 'i*', '22i', '532', '*225', '2*3', 'x']) for (const dark of [true, false]) {
    const m = modelOf(sig), home = homeOf(m), R = m.kind === 'H' ? 1.4 : 1.6;
    for (const [kind, cut] of waysOf(m).slice(0, 2)) {
      const rule = skinPrint(m, kind, { cut, dark }), lay = laid(m, layerOf(m, kind, cut), R, 3.4), mid = [], label = `${sig}, ${kind}, ${dark ? 'dark' : 'light'}`;
      for (const { strands, T } of lay.copies) for (const s of strands) {
        if (s.look === 'fill') continue;
        const k = 1 + Math.floor((s.length - 2) * g()), p = s[k] || s[0], q = s[k + 1] || p, x = [0, 1, 2].map((i) => (p[i] + q[i]) / 2), y = apply(T, m.kind === 'S' ? norm3(x) : m.kind === 'E' ? x : x.map((v) => v / Math.sqrt(x[2] * x[2] - x[0] * x[0] - x[1] * x[1])));
        if (m.kind === 'H' ? y[2] < Math.cosh(R) : m.kind === 'E' ? Math.hypot(y[0], y[1]) < R : true) mid.push({ at: y, s });
      }
      // the ink on the line, at a scale where it is as wide as it can be; and none a little beyond half its width
      // (237 is one pair of pants, and nothing cuts it)
      const some = mid.filter(() => g() < 40 / mid.length);
      assert.equal(mid.length > 0, layerOf(m, kind, cut).some?.((e) => (e || []).some((s) => s.look !== 'fill')) ?? true, `${label}: ${mid.length} lines in sight`);
      for (const { at, s } of some) {
        const q = apply(home, at), c = skinInk(rule, q, lookAt(rule, q, 400));
        // (where a cut runs along an edge it is drawn over it)
        const same = (want) => Math.max(...want.map((v, i) => Math.abs(v - c[i]))) < 0.012;
        assert.ok(same(inkOf(s, dark)) || (s.look === 'edge' && mid.some((o) => o.s.look === 'plain' && same(inkOf(o.s, dark)))), `${label}: a line's ink at ${at.map((v) => v.toFixed(3))} is ${hex(c)}, the painters' ${hex(inkOf(s, dark))}`);
        lines++;
      }
      // and where the rule has a line, a strand is near
      for (const x of pointsOf(m.kind, 40, R * 0.9, g)) {
        // (a line, and not the soft border of two tones that meet with none: it has the ink of one)
        const q = apply(home, x), c = skinInk(rule, q, lookAt(rule, q, 400)), lineHere = mid.some(({ s }) => Math.max(...inkOf(s, dark).map((v, i) => Math.abs(v - c[i]))) < 0.02);
        if (!lineHere || c[3] < 0.5) continue;
        const near = lay.copies.some(({ strands, T }) => strands.some((s) => s.look !== 'fill' && s.some((p, i) => { const a = apply(T, p), b = apply(T, s[Math.min(i + 1, s.length - 1)]); return offOf(m.kind, a, b, x) < s.rib + 0.006; })));
        assert.ok(near, `${label}: a line at ${x.map((v) => v.toFixed(3))} that the painters have not`);
        off++;
      }
    }
  }
  assert.ok(lines > 1200 && off > 25, `${lines} lines, ${off} points on one`);
});
/** How far x is from the stretch between a and b, near enough for a short one. */
function offOf(kind, a, b, x) {
  const d = (p, q) => (kind === 'H' ? dist(p, q) : Math.hypot(p[0] - q[0], p[1] - q[1], kind === 'S' ? p[2] - q[2] : 0));
  let best = Infinity;
  for (let k = 0; k <= 16; k++) { const t = k / 16, p = [0, 1, 2].map((i) => (1 - t) * a[i] + t * b[i]), n = kind === 'H' ? 1 / Math.sqrt(Math.max(1e-12, p[2] * p[2] - p[0] * p[0] - p[1] * p[1])) : 1; best = Math.min(best, d(p.map((v) => v * n), x)); }
  return best - d(a, b) / 32;
}

test('an edge is one pixel soft at any size, and a line as wide as the Pattern has it', () => {
  // (across a cut of oo, walked along the way off it: how many pixels are neither the piece's own colour nor the ink's)
  const m = makeModel('oo'), rule = skinPrint(m, 'quotient'), end = m.geo.hex[0].end[2], on = apply(end.K, [Math.sinh(0.45), 0, Math.cosh(0.45)]), n = end.n;
  const across = (s) => { const c = Math.cosh(s), h = Math.sinh(s); return on.map((v, i) => c * v + h * n[i]); };
  // (how much of the ink a colour has, by its light, beside the piece's own)
  const ink = rgbToLin(parseHexRgb('#17212b')), share = (c, bare) => { const a = rgbToLin(c), b = rgbToLin(bare), d = ink.map((v, i) => b[i] - v); return dot3(b.map((v, i) => v - a[i]), d) / dot3(d, d); };
  for (const [scale, wide, want] of [[20, 1, 1.12], [60, 1, 3.36], [200, 1, 4.2], [2000, 1, 4.2], [2000, 2, 8.4], [40000, 1, 4.2]]) for (const px of [1, 2]) {
    let covered = 0, soft = 0;
    const far = Math.ceil((0.5 * want + 2) * px);
    for (let i = -far; i <= far; i++) { const q = across((i + 0.3) / (scale * px)), k = share(skinInk(rule, q, lookAt(rule, q, scale * px, { px, wide })), skinInk(rule, q)); covered += k; if (k > 0.02 && k < 0.98) soft++; }
    assert.ok(soft <= 2, `${scale} px to a unit: ${soft} pixels across the cut are neither ink nor print`);
    assert.ok(Math.abs(covered / px - want) < 0.06, `${scale} px to a unit, ${px} to a CSS pixel, ${wide} times its most: ${(covered / px).toFixed(2)} px of ink, wanted ${want}`);
  }
  // where a pixel holds a whole piece it has the light of both tones together, and no ray of the fan stands out
  const mid = m.geo.hex[0].centre, tones = [3, 0.5].map((scale) => skinInk(rule, mid, lookAt(rule, mid, scale)));
  for (const c of tones) assert.ok(c.every((v) => v > 0.05 && v <= 1), `${c}`);
});

test('the key stands while the pattern is slid, and changes with all that changes a colour', () => {
  const m = makeModel('ooo'), key = (o, k = 'pants') => skinPrint(m, k, o).key, a = key({});
  assert.equal(skinPrint(m, 'pants', {}), skinPrint(m, 'pants', {}), 'made once');
  shift(m, tx(0.2));
  assert.equal(key({}), a);
  const keys = new Set([a, key({ dark: false }), key({ cut: 'linked' }), key({}, 'quotient')]);
  assert.equal(key({ cut: 'no such cut' }), a);
  setLen(m, 1, 2.4); keys.add(key({}));
  setTw(m, 1, 0.2); keys.add(key({}));
  assert.equal(keys.size, 6);
});

// ---- a mesh for the card

test('a printed mesh goes to the card in parts: every triangle once, the numbers small, the colours the same', () => {
  const g = rnd(41);
  for (const [sig, most] of [['oo', 8], ['ooo', 8], ['3333', 6], ['237', 4], ['2222222222', 12], ['632', 3], ['2222', 3], ['**', 3]]) for (const kind of ['quotient', 'pants']) {
    const m = makeModel(sig), rule = skinPrint(m, kind);
    if (!rule) continue;
    const cell = rule.kappa ? { disc: true } : { inverse: [0.5, 0, 0, -0.5] }, shape = printedUnfold(m, cell), mesh = shape.mesh.at(1), n = mesh.uv.length / 2, made = skinParts(rule, mesh, shape.home);
    assert.equal(made.tri.length, mesh.tri.length);
    assert.equal(made.tri.constructor, mesh.tri.constructor);
    const names = (tri) => { const out = []; for (let i = 0; i < tri.length; i += 3) out.push(`${tri[i]},${tri[i + 1]},${tri[i + 2]}`); return out.sort().join(' '); };
    assert.equal(names(made.tri), names(mesh.tri), `${sig}: the same triangles, turned the same way`);
    assert.equal(made.parts.reduce((s, p) => { assert.equal(p.first, s); return s + p.count; }, 0), mesh.tri.length);
    made.parts.forEach(({ first, count, start, from }, k) => {
      for (let j = 0; j < 12; j++) {
        // (a point inside a triangle, by its corners' vectors as the card mixes them, and by the disc)
        const i = first + 3 * Math.floor((count / 3) * g()), w = [g(), g(), g()], s = w[0] + w[1] + w[2], near = [0, 0, 0], home = [0, 0, 0];
        for (let c = 0; c < 3; c++) {
          const v = made.tri[i + c], o = 3 * (from + v), lift = apply(shape.home, liftOf(rule.kappa, mesh.uv[2 * v], mesh.uv[2 * v + 1]));
          assert.ok(made.places[o + 2] < most, `${sig}: a vector ${made.places[o + 2]} long`);
          for (let e = 0; e < 3; e++) { near[e] += (w[c] / s) * made.places[o + e]; home[e] += (w[c] / s) * lift[e]; }
        }
        const a = skinInk(rule, near, null, { ...start, M: [1, 0, 0, 0, 1, 0, 0, 0, 1] }), b = skinInk(rule, home), soft = skinInk(rule, home, lookAt(rule, home, 300));
        if (Math.max(...b.map((v, e) => Math.abs(v - soft[e]))) > 0.01) continue;   // (on an edge)
        assert.equal(hex(a), hex(b), `${sig}, ${kind}, part ${k}`);
      }
    });
  }
});

test('a way that begins anywhere ends in the same colour, and is short where it begins near', () => {
  const g = rnd(7);
  for (const m of [makeModel('ooo'), decode(FAMOUS_SHAPES[1].address), makeModel('632'), makeModel('*(12)(12)'), makeModel('ff')]) for (const kind of ['quotient', 'pants']) {
    const rule = skinPrint(m, kind);
    if (!rule) continue;
    for (const c of pointsOf(m.kind, 12, m.kind === 'H' ? 3.5 : 9, g)) {
      const start = skinStart(rule, undefined, c);
      for (const x of pointsOf(m.kind, 6, 1.5, g)) assert.equal(hex(skinInk(rule, x, null, start)), hex(skinInk(rule, x)), `${rule.key}`);
      if (rule.rule === SKIN.walk) assert.ok(apply(start.M, c)[2] < 14, `${rule.key}: ${apply(start.M, c)}`);
    }
  }
});

test('the torus: from the tile\'s two coordinates to the plane, wherever the pattern has been slid to', () => {
  const g = rnd(13), m = moved(makeModel('o'), g), cell = torusCell(m, 'quotient'), rule = skinPrint(m, 'quotient'), [a, b, c, d] = cell.inverse;
  for (const x of pointsOf('E', 30, 1.2, g)) {
    // (CSS's y points down: torus-print.js, periodCell)
    const uv = [a * x[0] - c * x[1] + 0.5, b * x[0] - d * x[1] + 0.5, 1], home = apply(inv3(m.st.view), x), back = apply(cell.home, uv);
    assert.ok(Math.hypot(back[0] - home[0], back[1] - home[1]) < 1e-9, `${back} for ${home}`);
    assert.equal(hex(skinInk(rule, back)), hex(skinInk(rule, home)));
  }
});

test('the table of every rule fits the block of uniforms that every card has, on the largest surface the page takes too', () => {
  assert.throws(() => makeModel('2'.repeat(25)), /24 features at most/);
  assert.equal(4 * 4 * WIDE * ROWS, 16384);
  for (const sig of ['2'.repeat(24), 'o'.repeat(12), 'x'.repeat(24), '*'.repeat(24), 'f'.repeat(24), 'oo', 'ooo', '3333', '*642', '632', '532', 'ff', '*2222']) for (const kind of ['quotient', 'pants']) {
    const r = skinPrint(makeModel(sig), kind);
    if (sig.length > 20) assert.ok(r && r.rows === 24, `${sig} ${kind}: ${r && r.rows} rows`);
    if (r) assert.ok(r.rows <= ROWS && r.width === WIDE && r.table.length === 4 * WIDE * r.rows, sig);
  }
});

test('a rule knows the ground and the line of the Pattern\'s disc in each theme, and how far its pieces go from their middle', () => {
  const at = (r, x, y) => Array.from(r.table.slice(4 * (WIDE * y + x), 4 * (WIDE * y + x) + 3)), lin = (h) => rgbToLin(parseHexRgb(h));
  for (const dark of [true, false]) {
    const r = skinPrint(makeModel('oo'), 'quotient', { dark });
    at(r, AT.ground, 1).forEach((v, k) => assert.ok(Math.abs(v - lin(themeOf(dark).ground)[k]) < 1e-6));
    at(r, AT.rim, 1).forEach((v, k) => assert.ok(Math.abs(v - lin(rimInk(dark))[k]) < 1e-6));
  }
  // (as far as the layer that the painters draw: page-scene-reach.js goes by the same number)
  for (const sig of ['oo', 'ooo', '3333', '222222']) { const m = makeModel(sig); assert.ok(Math.abs(skinPrint(m, 'quotient').reach - Math.max(...subtilingOf(m).map((e) => (e && e.reach) || 0))) < 0.02, sig); }
});
