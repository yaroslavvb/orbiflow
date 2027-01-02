// The Checkerboard (src/checkerboard.js, src/kaleido.js): whole tiles, light, and their mirror images dark. His typed word of Fri 1 Jan 2027, "Yes, add the checkerboard layer", after Figure 9
// of arXiv 2507.07569. What is asked: every point lies under one fill and one only, and its colour is the count of mirrors between it and a light tile, odd or even. The mirrors are the
// scene's own, and on the hyperbolic plane the seams of its tiles, so the count knows nothing of how the layer was laid.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, decode, setLen } from '../src/model.js';
import { parseSignature, classifySignature } from '../src/signature.js';
import { scene } from '../src/pattern.js';
import { printOf } from '../src/prints.js';
import { isChecked, checkerboardOf } from '../src/checkerboard.js';
import { CHECKER_INKS } from '../src/quotient-palette.js';
import { flatLawOf } from '../src/flat-law.js';
import { PRINTS, fillsPlane } from '../src/print-kinds.js';
import { isFill } from '../src/plan-pattern.js';
import { noPrintOn } from '../src/print-on.js';
import { FAMOUS } from '../src/famous-data.js';
import { apply, det, mdot, mul, mcross, unitLn, dist } from '../src/hyp.js';
import { lawAt } from './support/flat-law-reference.js';

const on = (sig) => makeModel(parseSignature(sig));
const HYP = ['*642', '*237', '*2223', '*3232', '*4232', '*3333', '*22222', '*23i', '*2i3i', '*iii', '*222223'], FLAT = ['*632', '*442', '*333', '*2222', '**', '*22i'];
const ROUND = ['*532', '*432', '*332', '*222', '*223', '*225', '*22', '*33', '*55', '*'];

const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const det3 = (T) => T[0] * (T[4] * T[8] - T[5] * T[7]) - T[1] * (T[3] * T[8] - T[5] * T[6]) + T[2] * (T[3] * T[7] - T[4] * T[6]);
const randoms = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
function inside(poly, x) {
  let odd = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > x[1]) !== (b[1] > x[1]) && x[0] < ((b[0] - a[0]) * (x[1] - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd; }
  return odd;
}
function insideRound(poly, x) {
  let pos = 0, neg = 0;
  poly.forEach((p, i) => { const s = dot3(cross3(p, poly[(i + 1) % poly.length]), x); if (s > 1e-9) pos++; else if (s < -1e-9) neg++; });
  return !(pos && neg) && poly.reduce((s, p) => s + dot3(p, x), 0) > 0;
}

/** The colours of the fills over a point, where the painters lay them, and the lines of the mirrors as they stand, each once: n . x = 0. */
function laid(m, R) {
  const out = checkerboardOf(m), sc = scene(m, R, { cache: false }), S = m.kind === 'S', H = m.kind === 'H', lines = new Map(), flat = (p) => (S ? p : [p[0] / p[2], p[1] / p[2]]);
  const line = (n) => { const k = n.find((v) => Math.abs(v) > 1e-6) < 0 ? -1 : 1, u = n.map((v) => k * v); lines.set(u.map((v) => Math.round(v * 2e3)).join(':'), u); };
  const copies = H ? sc.tiles.filter((t) => t.y >= 0).map((t) => ({ it: out[t.y], T: t.Mc || mul(t.M, m.geo.C[t.y]) })) : [...sc.cones, ...(sc.rims ?? [])].filter((c) => out[c.f]?.length).map((c) => ({ it: out[c.f], T: c.T }));
  if (H) {
    for (const t of sc.tiles) if (t.y >= 0) { const { verts, sides } = m.geo.hex[t.y]; for (const s of sides) {
      const [a, b] = [verts[s.from], verts[(s.from + 1) % verts.length]].map((v) => apply(t.M, v));
      // (a pair of pants between two corners of order 2 is squeezed onto a line: some of its seams have no length)
      if (s.seam === undefined || dist(a, b) < 1e-4) continue;
      const n = unitLn(mcross(a, b));
      if (Math.abs(n[2]) < 4) line(n);                       // (the others pass the picture by)
    } }
  } else if (S) for (const g of sc.mirrors) line(g.n);
  else for (const l of [...sc.lines, ...sc.segs]) {
    if (l.open || l.cut) continue;
    const [a, b] = l.p ? [l.p, [l.p[0] + l.t[0], l.p[1] + l.t[1]]] : l, t = [b[0] - a[0], b[1] - a[1]], p = a, k = Math.hypot(...t);
    line([t[1] / k, -t[0] / k, (t[0] * p[1] - t[1] * p[0]) / k]);
  }
  const fills = [];
  for (const { it, T } of copies) {
    const turned = (H ? det(T) : S ? det3(T) : T[0] * T[4] - T[1] * T[3]) < 0;
    for (const s of it) if (s.look === 'fill') fills.push({ poly: s.map((p) => flat(apply(T, p))), ink: turned ? s.flipColor : s.color });
  }
  const side = (n, x) => (H ? mdot(n, x) : dot3(n, x));
  return {
    out, lines: [...lines.values()], over: (x) => fills.filter((f) => (S ? insideRound(f.poly, x) : inside(f.poly, flat(x)))).map((f) => f.ink),
    between: (x, y) => [...lines.values()].filter((n) => side(n, x) * side(n, y) < 0).length, near: (x) => Math.min(...[...lines.values()].map((n) => Math.abs(side(n, x)))),
  };
}
function points(m, n, R) {
  const g = randoms(11), out = [];
  while (out.length < n) {
    const a = 2 * Math.PI * g(), r = R * Math.sqrt(g());
    if (m.kind === 'H') out.push([Math.sinh(r) * Math.cos(a), Math.sinh(r) * Math.sin(a), Math.cosh(r)]);
    else if (m.kind === 'E') { const p = [r * Math.cos(a), r * Math.sin(a), 1], V = m.st.view; if (!m.st.frieze || Math.abs(-V[3] * (p[0] - V[2]) + V[0] * (p[1] - V[5])) < 0.97) out.push(p); }
    else { const u = 2 * g() - 1, k = Math.sqrt(1 - u * u); out.push([k * Math.cos(a), k * Math.sin(a), u]); }
  }
  return out;
}
function check(m, name) {
  const lay = laid(m, 6), asked = points(m, 160, 1.8).filter((x) => lay.near(x) > 1e-4), at = asked.map((x) => lay.over(x));
  assert.ok(lay.lines.length && asked.length > 120, `${name}: ${lay.lines.length} mirrors, ${asked.length} points`);
  const wrong = at.filter((its) => its.length !== 1).length, parity = asked.filter((x, i) => (at[i][0] === at[0][0]) !== (lay.between(asked[0], x) % 2 === 0)).length;
  assert.deepEqual([wrong, parity], [0, 0], `${name}: points not under one fill, and points of the other colour`);
  assert.equal(new Set(at.flat()).size, 2, `${name}: both colours`);
}

test('on every surface of mirrors a point lies under one tile, and each mirror on the way to another changes the colour', () => {
  for (const sig of [...HYP, ...FLAT, ...ROUND]) { assert.ok(isChecked(on(sig)), sig); check(on(sig), sig); }
});

test('and so it is at every Length', () => {
  for (const [sig, lens] of [['*4232', [0.7, 1.3, 2.7, 4.3]], ['*3333', [0.9, 3.5]], ['*2222', [0.9, 2.6]], ['**', [1.1, 3.2]]]) for (const len of lens) { const m = on(sig); setLen(m, 1, len); check(m, `${sig} at ${len}`); }
});

test('the five discs of Figure 9: ∗4232 with the corner of 90° in the middle, the next two at these places of the disc', () => {
  // (how far out on the paper's discs the 45° corner stands, to the right, and the 60° one, upright, read off the paper's pictures)
  for (const [len, turn, right, up] of [[4.3282, 1.258645392, 0.851, 0.348], [2.724, 0.8709466178, 0.702, 0.461], [2.0416, 0.7170982688, 0.615, 0.554], [1.3118, 0.5721971414, 0.517, 0.708], [0.6222, 0.4736231696, 0.441, 0.901]]) {
    const m = decode(`#k=*4232&p=k0-k1-c1.c1-k2-k3&c=${len}_0_1_a0&v=0_0_${turn}_-3.1415926536_f`);
    const [four, two, three] = [0, 1, 2].map((k) => { const { y, i } = m.geo.corner[k], [a, b, c] = apply(m.geo.M[y], m.geo.hex[y].end[i].P); return [a / (1 + c), b / (1 + c)]; });
    for (const [got, want] of [[four, [right, 0]], [two, [0, 0]], [three, [0, up]]]) got.forEach((v, k) => assert.ok(Math.abs(v - want[k]) < 2e-3, `Length ${len}: ${got} for ${want}`));
    check(m, `∗4232 at ${len}`);
  }
});

test('a chart of the whole flat plane has it by a law, which says the same as the tiles', () => {
  for (const sig of ['*632', '*442', '*333', '*2222', '**']) for (const len of sig === '*2222' || sig === '**' ? [0, 1.1, 3.3] : [0]) {
    const m = on(sig); if (len) setLen(m, 1, len);
    const law = flatLawOf(m, 'checker'), home = { ...m, st: { ...m.st, view: [1, 0, 0, 0, 1, 0, 0, 0, 1] } }, lay = laid(home, 6);
    assert.ok(law && law.fams.every((f) => f.flips === 'tone' && f.line === null), sig);
    for (const [x, y] of points(home, 120, 1.8)) { const said = lawAt(law, x, y), its = lay.over([x, y, 1]); if (said.off > 0.012) assert.deepEqual([said.color], its, `${sig} ${len}: ${x}, ${y}`); }
  }
  for (const sig of ['632', '*22i', '4*2']) assert.equal(flatLawOf(on(sig), 'checker'), null, sig);
});

test('it is offered where the tile has mirrors for all its sides, and nowhere else', () => {
  for (const sig of ['642', '4*3', '3333', 'oo', '2*33', '23*', '*x', 'xx', 'o', '632', '3*3', '4*2', '2*22', '22*', '*ii', '*5.', '5.', '532', '3*2', '2*', 'x', 'f*', '*|*|*', '*i*i', '2*i']) {
    const m = on(sig);
    assert.ok(noPrintOn(m, 'checker') && !isChecked(m), sig);
    assert.deepEqual(printOf(m, [], 'checker'), [], sig);
  }
  for (const { ascii } of FAMOUS.entries) {
    const sig = parseSignature(ascii);
    if (classifySignature(sig).kind === 'B') continue;
    const m = makeModel(sig), its = isChecked(m);
    if (its) assert.match(ascii, /^\*(?:[\di()]*|\*)$/, ascii);
    else assert.ok(!/^\*\d+$/.test(ascii), `${ascii} is a polygon of mirrors`);
  }
});

test('a line lies where two hexagons of one tile meet, and never on a border of two tiles', () => {
  for (const [sig, some] of [['*4232', true], ['*3333', true], ['*222223', true], ['*22222', false], ['*2223', false], ['*2233', false], ['*22ii', false], ['*642', false]]) {
    const m = on(sig), lay = laid(m, 6), out = checkerboardOf(m);
    let lines = 0;
    for (const t of scene(m, 3, { cache: false }).tiles.filter((t) => t.y >= 0)) for (const s of out[t.y]) {
      if (s.look === 'fill') continue;
      const T = t.Mc || mul(t.M, m.geo.C[t.y]), [a, b] = [s[0], s.at(-1)].map((p) => apply(T, p)), n = unitLn(mcross(a, b)), mid = [0, 1, 2].map((i) => a[i] + b[i]), k = Math.sqrt(-mdot(mid, mid));
      if (mid[2] / k > 3) continue;
      const beside = [0.01, -0.01].map((d) => [0, 1, 2].map((i) => Math.cosh(d) * (mid[i] / k) + Math.sinh(d) * n[i])).map(lay.over), ink = det(T) < 0 ? s.flipColor : s.color;
      assert.deepEqual(beside, [[ink], [ink]], `${sig}: a line of ${ink}`); lines++;
    }
    assert.equal(lines > 0, some, `${sig}: ${lines} lines`);
  }
});

test('two inks, each the other\'s in a mirror image; and the planner\'s list of fills is the page\'s', () => {
  for (const sig of [...HYP, ...FLAT, ...ROUND]) for (const entry of checkerboardOf(on(sig))) {
    assert.ok(entry.strands && Number.isFinite(entry.reach), sig);
    for (const s of entry) assert.deepEqual([s.color, s.flipColor].sort(), [...CHECKER_INKS].sort(), sig);
  }
  for (const print of PRINTS) assert.equal(isFill(print), fillsPlane(print), print);
});
