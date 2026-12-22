#!/usr/bin/env node
// famous-shape.mjs — is a surface at an address made of whole triangles of a mirror group ∗pqr, and where do they lie?
//
// His pick of Sun 20 Dec 2026: "Famous shapes become places a surface can go to. This is the large one: each shape's
// lengths and twists have to be found." A shape that has been found is a line of FAMOUS_SHAPES (src/famous-shapes.js):
// its address, the group, and the frame F of one triangle in the own coordinates of one hexagon. This tool finds F.
//
// The surface's own motions (the ones that carry its root tile onto that tile's copies) must each carry the triangles
// onto triangles: a corner of the first kind onto a corner of that kind. How far a frame is from that is `miss`. The
// tool tries the first corner at the middle of the root hexagon, turned every way (Klein's surface has it there), and
// then a grid over the hexagon's neighbourhood (Bolza's: 13 s), and refines what it finds. A miss of 1e-9 or less
// with the lengths written to twelve places means the shape is the group's; with five places it stays near 1e-4.
//
//   node tools/famous-shape.mjs                                the list: each shape's miss against the page's geometry
//   node tools/famous-shape.mjs '<address>' p q r [root] [reach]   a frame for the triangles of ∗pqr at the address
//
// How the two in the list were come by. Klein's: four pairs of pants, any two sharing one cut, all six cuts one
// systole long (3.93594624883) and twisted by an eighth or three; of those gluings, the one with no closed geodesic
// shorter than the systole and 21 of its length (counted Sat 19 Dec 2026). Bolza's: the waists of the two handles a
// systole long, 2 acosh(1 + sqrt 2), the neck between them 2 acosh(3 + 2 sqrt 2), no twist. Each was then confirmed
// here: the triangles fit to 1e-11.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), src = (f) => path.join(here, '..', 'src', f);
const { decode } = await import(src('model.js'));
const { geometry, cloneState } = await import(src('tree.js'));
const { tilesWithin } = await import(src('tile-walk.js'));
const { mul, rot, I3, fromOrigin, det } = await import(src('hyp.js'));
const { FAMOUS_SHAPES, triangleOf, miss } = await import(src('famous-shapes.js'));

/** The surface's own motions near its root tile, nearest first, in the root hexagon's coordinates. */
function motionsOf(addr, root = null, reach = 5.2) {
  const m = decode(addr);
  if (!m || m.kind !== 'H') throw new Error('no hyperbolic surface at ' + addr);
  const st = cloneState(m.st);
  if (root !== null) st.root = root;
  st.view = I3.slice();
  const geo = geometry(st), out = [];
  for (const t of tilesWithin(geo, Math.cosh(reach))) if (t.y === st.root && !t.par && t.M[8] > 1 + 1e-9 && det(t.M) > 0) out.push(t.M);
  out.sort((a, b) => a[8] - b[8]);
  return { st, geo, motions: out };
}
const stepTo = (x, y) => { const r = Math.hypot(x, y); return fromOrigin([Math.sinh(r) * (x / (r || 1)), Math.sinh(r) * (y / (r || 1)), Math.cosh(r)]); };
/** Nelder-Mead on a step and a turn about a frame. */
function refine(tri, F0, motions, step) {
  const at = (v) => mul(F0, mul(stepTo(v[0], v[1]), rot(v[2]))), f = (v) => miss(tri, at(v), motions);
  let S = [[0, 0, 0], [step, 0, 0], [0, step, 0], [0, 0, step]].map((v) => ({ v, f: f(v) }));
  for (let it = 0; it < 600; it++) {
    S.sort((a, b) => a.f - b.f);
    if (S[3].f - S[0].f < 1e-14 && it > 30) break;
    const c = [0, 1, 2].map((i) => (S[0].v[i] + S[1].v[i] + S[2].v[i]) / 3), w = S[3], mix = (t) => c.map((ci, i) => ci + t * (w.v[i] - ci));
    const r = mix(-1), fr = f(r);
    if (fr < S[0].f) { const e = mix(-2), fe = f(e); S[3] = fe < fr ? { v: e, f: fe } : { v: r, f: fr }; }
    else if (fr < S[2].f) S[3] = { v: r, f: fr };
    else { const k = mix(0.5), fk = f(k); if (fk < w.f) S[3] = { v: k, f: fk }; else S = S.map((s, i) => { if (!i) return s; const v = s.v.map((x, j) => S[0].v[j] + 0.5 * (x - S[0].v[j])); return { v, f: f(v) }; }); }
  }
  S.sort((a, b) => a.f - b.f);
  return { F: at(S[0].v), miss: S[0].f };
}

const args = process.argv.slice(2);
if (!args.length) {
  let bad = 0;
  for (const sh of FAMOUS_SHAPES) {
    const { motions } = motionsOf(sh.address, sh.root, 5.3), off = miss(triangleOf(...sh.group), sh.F, motions);
    if (!(off < 1e-9)) bad++;
    console.log(`${sh.id.padEnd(8)} ${sh.sign}  ${motions.length} motions, a corner's image lands ${off.toExponential(2)} from a corner${off < 1e-9 ? '' : '   <- does not fit'}`);
  }
  process.exit(bad ? 1 : 0);
}
const [addr, p, q, r] = [args[0], Number(args[1]), Number(args[2]), Number(args[3])];
if (!(p > 1 && q > 1 && r > 1)) { console.error('usage: node tools/famous-shape.mjs [<address> p q r [root] [reach]]'); process.exit(2); }
const root = args[4] !== undefined && args[4] !== '-' ? Number(args[4]) : null, reach = Number(args[5] || 5.2);
const tri = triangleOf(p, q, r), { st, geo, motions } = motionsOf(addr, root, reach), near = motions.slice(0, 14);
console.log(`root pair of pants ${st.root} of ${st.pants.length}; ${motions.length} motions within ${reach}, the nearest ${near.length} used`);
const C0 = fromOrigin(geo.hex[st.root].centre);
let best = null;
for (let i = 0; i < 4000; i++) { const F = mul(C0, rot((2 * Math.PI * i) / 4000)), d = miss(tri, F, near); if (!best || d < best.d) best = { d, F }; }
let got = refine(tri, best.F, near, 0.004);
console.log(`the corner of order ${p} at the hexagon's middle, turned every way: miss ${best.d.toExponential(2)}, refined ${got.miss.toExponential(2)}`);
if (got.miss > 1e-6) {
  let g2 = null;
  for (let ix = -40; ix <= 40; ix++) for (let iy = -40; iy <= 40; iy++) {
    const x = ix * 0.02, y = iy * 0.02;
    if (Math.hypot(x, y) > 0.8) continue;
    const T = mul(C0, stepTo(x, y));
    for (let k = 0; k < 360; k++) { const F = mul(T, rot((2 * Math.PI * k) / (360 * p))), d = miss(tri, F, near.slice(0, 6)); if (!g2 || d < g2.d) g2 = { d, F }; }
  }
  got = refine(tri, g2.F, near, 0.01);
  console.log(`a grid about the hexagon's middle: miss ${g2.d.toExponential(2)}, refined ${got.miss.toExponential(2)}`);
}
const all = miss(tri, got.F, motions);
console.log(`over all ${motions.length} motions: miss ${all.toExponential(2)}${all < 1e-6 ? '' : '   <- the triangles of this group do not fit this shape'}`);
console.log('F: [' + got.F.map((v) => +v.toFixed(12)).join(', ') + ']');
process.exit(all < 1e-6 ? 0 : 1);
