#!/usr/bin/env node
// kaleido-scroll.mjs — what the hero figure (code/figs/kaleido.js) takes from the app, read from the worktree's src/
// and written to code/figs/kaleido-scroll.js, so the page itself imports nothing of the app at run time:
//
//   - ∗442 as Orbiflow opens it (makeModel('*442'), its fluid domain): the lattice, the point p0, and the three
//     standard generators a, b, c in code order (tcGens: mirrors, ordered by how far each carries p0), each as the
//     motion of the plane and its mirror line; the corners where two walls meet; the relations read off the piece
//     (tcRelations, Poincaré's polygon theorem).
//   - The address tc=t4.r1.0.r2 read as the app reads it (tcParse) and its generators' values (tcImages), and the
//     period TC_PERIOD.
//   - The Clocks' scroll, laid where the Clocks lay it in ∗442's piece (buildClocks, called as clocks-view.js calls
//     it): the outline of SCROLL (72 points along the band, 9 round each end: the one clockAt reads the picture by),
//     its ladder (tip, rung distances) and the band's length, in the plane's own coordinates.
//
//   node docs/reports/time-reversal/code/kaleido-scroll.mjs          write code/figs/kaleido-scroll.js
//   node docs/reports/time-reversal/code/kaleido-scroll.mjs --check  say whether it is current (exit 1 if not)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..', '..');
const OUT = path.join(HERE, 'figs', 'kaleido-scroll.js');
const src = (f) => import(pathToFileURL(path.join(ROOT, 'src', f)).href);

const { makeModel } = await src('model.js');
const { baseFluidDomain } = await src('fluid-domain.js');
const { tcClear, tcParse, tcImages, tcText, TC_PERIOD } = await src('tc-store.js');
const { tcGroup, tcGens, tcRelations } = await src('tc-kernel.js');
const { wordText, reduceWord } = await src('tc-group.js');
const { buildClocks, SCROLL } = await src('clocks.js');

const SIG = '*442', ADDRESS = 't4.r1.0.r2';
const r7 = (x) => Math.round(x * 1e7) / 1e7 + 0; // (+0: no −0 in the file)

tcClear();
const model = makeModel(SIG), base = baseFluidDomain(model), grp = tcGroup(base);
if (!grp || grp.kind !== 'E') throw new Error(`${SIG}: no flat group`);
const gens = tcGens(base, 0);
const lines = gens.map((g) => {
  if (g.what.type !== 'mirror') throw new Error(`${SIG}: generator ${g.name} is a ${g.what.type}, not a mirror`);
  return { name: g.name, at: g.what.axis.at, dir: g.what.axis.dir, M: [g.M[0], g.M[1], g.M[2], g.M[3], g.M[4], g.M[5]], move: g.move };
});
// (the corner where two walls meet, and how many copies meet there: π over the angle between them)
const meet = (L1, L2) => {
  const [x1, y1] = L1.at, [u1, v1] = L1.dir, [x2, y2] = L2.at, [u2, v2] = L2.dir, den = u1 * v2 - v1 * u2;
  const s = ((x2 - x1) * v2 - (y2 - y1) * u2) / den;
  const ang = Math.acos(Math.min(1, Math.abs(u1 * u2 + v1 * v2)));
  return { at: [x1 + s * u1, y1 + s * v1], order: Math.round(Math.PI / ang) };
};
const corners = {};
for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
  const c = meet(lines[i], lines[j]);
  corners[lines[i].name + lines[j].name] = { at: c.at.map(r7), order: c.order };
}
const rel = tcRelations(base);

const parsed = tcParse(ADDRESS), images = tcImages(parsed, gens.length);

const flat = { e1: base.e1, e2: base.e2, inv: base.inv, frieze: !!base.frieze, stripHalf: base.stripHalf || 0, scrollAngle: base.scrollAngle };
const set = buildClocks(grp, null, flat, !!(base.rosette || base.hasFunnel));
const S = SCROLL;
const laid = set.lay(S.poly);

const data = {
  sig: SIG,
  address: ADDRESS,
  addressText: tcText({ ...parsed, sig: SIG }),
  period: TC_PERIOD,
  m: parsed.m,
  images: images.map((v) => (v.r ? { p: v.p, t: v.t, r: 1 } : { p: v.p, t: v.t })),
  lattice: { e1: base.e1, e2: base.e2 },
  p0: [r7(grp.p0[0]), r7(grp.p0[1])],
  gens: lines.map((L) => ({ name: L.name, M: L.M.map(r7), at: L.at.map(r7), dir: L.dir.map(r7), move: r7(L.move) })),
  corners,
  relations: rel.words.map((w) => wordText(reduceWord(w))),
  scroll: {
    place: [r7(set.q[0]), r7(set.q[1])], reach: r7(set.r), turn: set.turn,
    n: S.n, tip: S.tip, total: r7(S.total), rl: Array.from(S.rl, r7),
    poly: laid.map((p) => [r7(p[0]), r7(p[1])]),
  },
};
tcClear();

const text = `// kaleido-scroll.js — written by code/kaleido-scroll.mjs from the app's src/ (do not edit; run it again, or with
// --check). ∗442 as Orbiflow opens it: its walls a, b, c (tcGens), their corners and relations (tcRelations); the
// address ${ADDRESS} as the app reads it (tcParse, tcImages); and the Clocks' scroll (SCROLL) laid where the Clocks lay
// it in ∗442's piece (buildClocks), in the plane's own coordinates.
export default ${JSON.stringify(data)};
`;

if (process.argv.includes('--check')) {
  const now = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
  if (now === text) { console.log('code/figs/kaleido-scroll.js is current'); process.exit(0); }
  console.log('code/figs/kaleido-scroll.js is not what the app gives now: run code/kaleido-scroll.mjs'); process.exit(1);
}
fs.writeFileSync(OUT, text);
console.log(`wrote ${path.relative(process.cwd(), OUT)}: ${SIG} walls ${data.gens.map((g) => g.name).join(', ')}; corners ${Object.entries(corners).map(([k, c]) => k + ' ' + c.order + '-fold at (' + c.at.join(', ') + ')').join('; ')}; relations ${data.relations.join(', ')}; scroll at (${data.scroll.place.join(', ')}) reach ${data.scroll.reach}, ${data.scroll.n} outline points`);
