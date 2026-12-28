// The colour symmetry of the Jets at ∗238c, at the level of jets (his notes of Wed 9 Dec 2026, REQUESTS.md):
// three inks that the walls permute, every jet whole in one of them, and a copy of a jet in the ink the word that
// carries it there gives.
import test from 'node:test';
import assert from 'node:assert/strict';

import { makeModel, parseSignature, sigText, encode, decode, pan, settle, restand, recentre, sigOf } from '../src/model.js';
import { sigTextOf, sigTokenOf, classifySignature } from '../src/signature.js';
import { apply, fromDisc, inv, mul } from '../src/hyp.js';
import { buildFluidDomain, picToDomMatrix, foldPoint, applyColorSwap, strokeSplats, star238cWallSwapsFromMats } from '../src/fluid-domain.js';
import { buildJets, jetPackets, jetColor, wellColor, inkOfJet, JET_INKS } from '../src/jets.js';
import {
  SYM_PERMS, SYM_INKS, permCode, permOf, swapOf, swapPerm, mulPerm, invPerm, keptBy, inkBasis, inkParts, twistRgb, untwistRgb,
  wallDistances, slotsFor,
} from '../src/color-sym.js';
import { discCell } from '../src/domain-cell.js';
import { themeOf } from '../src/marks.js';
import { FLUID_SHADERS } from '../src/fluid-gl.js';
import * as SIM from '../src/fluid-shaders-sim.js';
import * as SHOW from '../src/fluid-shaders-display.js';

const near = (a, b, eps = 1e-9) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= eps);
const rnd = (() => { let s = 0x9e3779b9; return () => { s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x7f4a7c15) | 0; return ((s >>> 0) % 100000) / 100000; }; })();

test('colour symmetry: six permutations, their numbers, and the walls\' swaps', () => {
  assert.equal(SYM_PERMS.length, 6);
  SYM_PERMS.forEach((p, c) => {
    assert.equal(permCode(p), c);
    assert.deepEqual(permOf(c), p);
    assert.deepEqual(mulPerm(p, invPerm(p)), [0, 1, 2]);
    assert.deepEqual(mulPerm(invPerm(p), p), [0, 1, 2]);
  });
  assert.deepEqual(permOf(0), [0, 1, 2], 'the identity has the number 0: a table made without a colour symmetry says "none"');
  for (const p of SYM_PERMS) for (const s of [0, 1, 2]) {
    assert.deepEqual(swapPerm(p, s), applyColorSwap(p, s), 'as tree.js multiplies');
    assert.deepEqual(swapPerm(p, s), mulPerm(p, swapOf(s)), 'crossing a wall multiplies by its swap on the right');
  }
  assert.deepEqual(keptBy(0), [0, 1, 2]);
  assert.deepEqual(keptBy(1), [2]);
  assert.deepEqual(keptBy(2), [0]);
  for (const s of [0, 1, 2]) for (const k of keptBy(s)) assert.equal(swapOf(s)[k], k);
});

test('colour symmetry: the inks are permuted exactly, tones and all, and white and black stay', () => {
  const B = inkBasis();
  assert.ok(B);
  // (the first tones add up to a grey, and each second tone is the first drawn the same way towards white)
  const sum = [0, 1, 2].map((c) => SYM_INKS[0].a[c] + SYM_INKS[1].a[c] + SYM_INKS[2].a[c]);
  assert.ok(Math.abs(sum[0] - sum[1]) < 1e-12 && Math.abs(sum[1] - sum[2]) < 1e-12, `a grey: ${sum}`);
  const k0 = (SYM_INKS[0].b[0] - SYM_INKS[0].b[1]) / (SYM_INKS[0].a[0] - SYM_INKS[0].a[1]);
  for (const ink of SYM_INKS) {
    const off = ink.b.map((x, c) => x - k0 * ink.a[c]);
    assert.ok(Math.abs(off[0] - off[1]) < 1e-12 && Math.abs(off[1] - off[2]) < 1e-12, `${ink.name}: its second tone is its first towards white`);
    assert.ok(ink.a.every((x) => x >= 0 && x <= 1) && ink.b.every((x) => x >= 0 && x <= 1));
  }
  for (const p of SYM_PERMS) {
    assert.ok(near(twistRgb([1, 1, 1], p), [1, 1, 1], 1e-12), 'white stays: the white of a flash');
    assert.ok(near(twistRgb([0, 0, 0], p), [0, 0, 0], 1e-12));
    for (let k = 0; k < 3; k++) {
      assert.ok(near(twistRgb(SYM_INKS[k].a, p), SYM_INKS[p[k]].a, 1e-12), `first tone of ${k} under ${p}`);
      assert.ok(near(twistRgb(SYM_INKS[k].b, p), SYM_INKS[p[k]].b, 1e-12), `second tone of ${k} under ${p}`);
      // (every colour a jet lays: a tone between the two, whitened by a flash)
      const t = 0.37, w = 0.6, mixOf = (ink) => ink.a.map((x, c) => { const m = x + (ink.b[c] - x) * t; return m + (1 - m) * w; });
      assert.ok(near(twistRgb(mixOf(SYM_INKS[k]), p), mixOf(SYM_INKS[p[k]]), 1e-12));
    }
    for (const q of SYM_PERMS) {
      const c = [0.3, 0.52, 0.71];
      assert.ok(near(twistRgb(twistRgb(c, q), p), twistRgb(c, mulPerm(p, q)), 1e-12), 'one after another is the product');
    }
    assert.ok(near(untwistRgb(twistRgb([0.2, 0.9, 0.4], p), p), [0.2, 0.9, 0.4], 1e-12));
  }
  // (a mixture's parts are permuted, and that is all)
  const w = inkParts([0.4, 0.45, 0.5]);
  assert.ok(near(inkParts(twistRgb([0.4, 0.45, 0.5], [1, 2, 0])), [w[2], w[0], w[1]], 1e-12));
  assert.equal(inkBasis([{ a: [1, 0, 0] }, { a: [0, 1, 0] }, { a: [1, 1, 0] }]), null, 'three colours in a plane permute nothing');
});

const ready = () => {
  const m = makeModel('*238c'), dom = buildFluidDomain(m), set = buildJets(m, dom);
  return { m, dom, set, swaps: dom.walls.map((w) => w.colorSwap || 0) };
};

test('colour symmetry: the fold says by which permutation a place stands, as the word that carries it there does', () => {
  const { dom, swaps } = ready();
  assert.equal(dom.colorSym.inks, SYM_INKS);
  assert.ok(dom.colorSym.basis && dom.colorSym.basis.M.length === 9 && dom.colorSym.basis.Minv.length === 9);
  assert.deepEqual(swaps.slice().sort(), [0, 1, 2]);
  let moved = 0;
  for (let trial = 0; trial < 300; trial++) {
    // a place well inside the triangle, and a word in the walls
    const z = [0.005 + 0.02 * rnd(), 0.005 + 0.02 * rnd()], home = fromDisc(z[0], z[1]);
    assert.equal(foldPoint(dom, home).steps, 0, 'a place of the triangle');
    const n = 1 + Math.floor(8 * rnd()), word = Array.from({ length: n }, () => Math.floor(3 * rnd()));
    let x = home, perm = [0, 1, 2];
    for (let i = n - 1; i >= 0; i--) x = apply(dom.walls[word[i]].g, x);          // x = R_1 R_2 … R_n home
    for (let i = 0; i < n; i++) perm = swapPerm(perm, swaps[word[i]]);           // pi(R_1) pi(R_2) … pi(R_n)
    const f = foldPoint(dom, x);
    assert.ok(Math.hypot(f.q[0] - home[0], f.q[1] - home[1]) < 1e-7, 'it folds back to where it came from');
    assert.deepEqual(f.colorPerm, perm, `word ${word.join('')}`);
    if (permCode(perm)) moved++;
  }
  assert.ok(moved > 150, 'most words permute');
});

test('colour symmetry: every jet is whole, in a slot the wall it runs beside keeps, and three corners are three inks', () => {
  const { dom, set, swaps } = ready();
  assert.equal(set.jets.length, 3);
  assert.deepEqual(set.jets.map((j) => j.cslot).sort(), [0, 1, 2], 'three inks');
  for (const j of set.jets) {
    assert.equal(j.kind, 'corner');
    const d = wallDistances(dom, j.q), nearest = d.indexOf(Math.min(...d));
    assert.equal(j.beside, nearest, 'the wall it runs beside is the nearest');
    assert.ok(keptBy(swaps[j.beside]).includes(j.cslot), `the ${j.order}-corner's slot ${j.cslot} is one its wall (swap ${swaps[j.beside]}) keeps`);
    assert.equal(j.hue, SYM_INKS[j.cslot]);
    assert.equal(inkOfJet(j), j.hue);
    // its mirror image across that wall is the copy nearest to it, and lays the same ink: one plume of one colour
    const others = j.copies.slice(1).map((c) => ({ c, ch: j.q[2] * c.q[2] - j.q[0] * c.q[0] - j.q[1] * c.q[1] })).sort((a, b) => a.ch - b.ch);
    assert.ok(others.length >= 1);
    const twin = others[0].c, img = apply(dom.walls[j.beside].g, j.q);
    assert.ok(Math.hypot(twin.q[0] - img[0], twin.q[1] - img[1]) < 1e-6, 'the nearest copy is the image across that wall');
    assert.equal(permOf(twin.c)[j.cslot], j.cslot, 'and it is in the same ink');
    assert.equal(j.copies[0].c, 0, 'the jet itself lays its ink as it is');
    for (const c of j.copies) assert.equal(c.c, permCode(foldPoint(dom, c.q).colorPerm));
    // the colour it lays is its slot's ink, between that ink's two tones
    for (const t of [0, 1.3, 7.7]) {
      const col = jetColor(j, t), a = j.hue.a, b = j.hue.b;
      for (let c = 0; c < 3; c++) assert.ok(col[c] >= Math.min(a[c], b[c]) - 1e-12 && col[c] <= Math.max(a[c], b[c]) + 1e-12);
    }
  }
  // (as the page colours ∗238 without the symmetry, in the triangle the fluid lives in)
  const by = Object.fromEntries(set.jets.map((j) => [j.order, j]));
  assert.equal(by[2].hue.name, 'azure');
  assert.equal(by[3].hue.name, 'vermilion');
  assert.equal(by[8].hue.name, 'emerald');
  for (const j of set.jets) assert.equal(JET_INKS[j.ink].name, j.hue.name);
  // the 2-corner's stream runs along the octagon's edge (the wall that swaps two octagons), the 3-corner's along
  // the line from a vertex to the middle, the 8-corner's along the apothem (the wall that keeps every colour)
  assert.equal(swaps[by[2].beside], 1);
  assert.equal(swaps[by[3].beside], 2);
  assert.equal(swaps[by[8].beside], 0);
});

test('colour symmetry: a well takes a slot both of its walls keep, and at the 3-corner its jet\'s', () => {
  const { dom, set, swaps } = ready();
  assert.equal(set.wells.length, 3);
  const jetOf = (w) => set.jets.find((j) => j.fi === w.fi);
  let none = 0;
  for (const w of set.wells) {
    const d = wallDistances(dom, w.copies[0].q), on = d.map((x, i) => (Math.abs(x) < 1e-6 ? i : -1)).filter((i) => i >= 0);
    assert.equal(on.length, 2, 'a well stands on its corner: on two walls');
    const keep = [0, 1, 2].filter((s) => on.every((i) => keptBy(swaps[i]).includes(s)));
    if (keep.length) assert.ok(keep.includes(w.cslot), `the ${jetOf(w).order}-corner's well is whole`);
    else { none++; assert.equal(w.cslot, jetOf(w).cslot); assert.equal(jetOf(w).order, 3); }
    assert.equal(w.hue, SYM_INKS[w.cslot]);
    const col = wellColor(w, 2.1);
    for (let c = 0; c < 3; c++) assert.ok(col[c] >= Math.min(w.hue.a[c], w.hue.b[c]) - 1e-12 && col[c] <= Math.max(w.hue.a[c], w.hue.b[c]) + 1e-12);
  }
  assert.equal(none, 1, 'only the 3-corner has no slot of its own: the six triangles round it carry all six permutations');
  // slotsFor by itself: a jet away from every wall is free, and jets with one choice choose first
  const far = { q: [0.015, 0.01, Math.hypot(1, 0.015, 0.01)], kind: 'cone', radius: 0.001 };
  const s = slotsFor(dom, [...set.jets, far]);
  assert.equal(s.walls[3], -1, 'beside no wall');
  assert.deepEqual(s.jets.slice(0, 3), set.jets.map((j) => j.cslot));
  // (three jets that may take any slot take three)
  assert.deepEqual(slotsFor(dom, [far, far, far]).jets, [0, 1, 2]);
});

test('colour symmetry: a copy of a jet is in the ink the word that carries it there gives', () => {
  const { m, dom, set, swaps } = ready();
  const pic = picToDomMatrix(m, dom);
  assert.deepEqual(pic.colorPerm, [0, 1, 2]);
  for (const j of set.jets) {
    const seen = new Set();
    for (let trial = 0; trial < 120; trial++) {
      const n = Math.floor(7 * rnd()), word = Array.from({ length: n }, () => Math.floor(3 * rnd()));
      let x = j.q, perm = [0, 1, 2];
      for (let i = n - 1; i >= 0; i--) x = apply(dom.walls[word[i]].g, x);
      for (let i = 0; i < n; i++) perm = swapPerm(perm, swaps[word[i]]);
      const shown = foldPoint(dom, x, 48, pic.colorPerm).colorPerm;
      assert.equal(SYM_INKS[shown[j.cslot]], SYM_INKS[perm[j.cslot]], `the ${j.order}-corner's jet under ${word.join('')}`);
      seen.add(shown[j.cslot]);
    }
    assert.equal(seen.size, 3, 'its copies are in all three inks: the colouring is transitive');
  }
  // what the engine is handed: every copy with its permutation
  const pk = jetPackets(set, 3.2, 1 / 60).filter((p) => p.kind === 'H' && !p.inkOnly);
  assert.equal(pk.length, 3);
  pk.forEach((p, i) => p.copies.forEach((c, k) => assert.equal(c.c, set.jets[i].copies[k].c)));
  // and without the symmetry nothing of this
  const m0 = makeModel('*238'), d0 = buildFluidDomain(m0), s0 = buildJets(m0, d0);
  assert.equal(d0.colorSym, undefined);
  for (const j of s0.jets) { assert.equal(j.hue, undefined); assert.equal(j.cslot, undefined); assert.equal(inkOfJet(j), JET_INKS[j.ink]); for (const c of j.copies) assert.equal(c.c, undefined); }
});

test('colour symmetry: a stroke is the colour it is drawn in under the hand, whichever triangle that is', () => {
  const { m, dom } = ready();
  const rgb = [0.9, 0.35, 0.2];
  const perms = new Set();
  for (let i = 0; i < 24; i++) {
    const r = 0.75 * Math.sqrt((i + 0.5) / 24), z = [r * Math.cos(i * 2.39996), r * Math.sin(i * 2.39996)];
    const from = { z }, to = { z: [z[0] + 0.004, z[1] + 0.003] };
    const out = strokeSplats(m, dom, from, to, rgb, { zoom: 1 });
    assert.ok(out.length >= 1);
    const pic = picToDomMatrix(m, dom);
    for (const pk of out) {
      assert.ok(pk.symPerm);
      perms.add(permCode(pk.symPerm));
      assert.ok(near(twistRgb(pk.color, pk.symPerm), rgb, 1e-9), 'shown there, it is the colour it was drawn in');
      assert.equal(pk.copies[0].c, 0);
      for (const c of pk.copies) assert.equal(c.c, permCode(foldPoint(dom, c.q).colorPerm));
    }
    const at = foldPoint(dom, apply(pic.M, fromDisc(to.z[0], to.z[1])), 48, pic.colorPerm);
    assert.deepEqual(out[out.length - 1].symPerm, at.colorPerm);
  }
  assert.ok(perms.size >= 4, `the places tried lie in triangles of several permutations: ${perms.size}`);
  const m0 = makeModel('*238'), d0 = buildFluidDomain(m0);
  for (const pk of strokeSplats(m0, d0, { z: [0.3, 0.1] }, { z: [0.304, 0.103] }, rgb, { zoom: 1 })) { assert.equal(pk.symPerm, undefined); assert.deepEqual(pk.color, rgb); }
});

test('colour symmetry: the whole permutation, not only the first colour, stays with the picture when the page stands anew', () => {
  const m = makeModel('*238c'), dom = buildFluidDomain(m);
  const pts = [];
  for (let i = 0; i < 80; i++) { const r = 0.85 * Math.sqrt((i + 0.5) / 80); pts.push([r * Math.cos(i * 2.39996), r * Math.sin(i * 2.39996)]); }
  const permAt = (z) => { const pic = picToDomMatrix(m, dom); return foldPoint(dom, apply(pic.M, fromDisc(z[0], z[1])), 48, pic.colorPerm).colorPerm.join(''); };
  assert.equal(new Set(pts.map(permAt)).size, 6, 'all six permutations are in sight');
  for (const [a, b] of [[[0, 0], [0.31, 0.12]], [[0.1, -0.05], [-0.27, 0.33]], [[-0.2, 0.1], [0.35, -0.3]], [[0.05, 0.2], [-0.2, -0.38]], [[0, 0], [0.4, 0.4]]]) {
    pan(m, a, b);
    const before = pts.map(permAt), view = m.st.view.slice(), root = m.st.root;
    settle(m);
    assert.deepEqual(pts.map(permAt), before, 'after settle');
    assert.equal(restand(m, view, root), true);
    assert.deepEqual(pts.map(permAt), before, 'after restand');
    settle(m);
  }
});

test('colour symmetry: the fluid\'s passes and its painter carry the permutation', () => {
  const T = SIM.COLOR_TWIST_GLSL;
  assert.match(T, /uniform int uColorSym;/);
  assert.match(T, /vec3 inkTwist\(vec3 rgb, int code\)/);
  // (the shaders' numbers of the permutations are color-sym.js's)
  const inGlsl = [...T.matchAll(/code == (\d) \? ivec3\((\d), (\d), (\d)\)/g)].map((x) => [Number(x[1]), [Number(x[2]), Number(x[3]), Number(x[4])]]);
  assert.equal(inGlsl.length, 5);
  for (const [c, p] of inGlsl) assert.deepEqual(SYM_PERMS[c], p);
  assert.match(T, /: ivec3\(0, 1, 2\);/);
  // the fold table writes the permutation's number, by the same rule as permCode (that the chunk's crossInk and inkCode do as color-sym.js does is
  // worked out in tc-inks.test.js)
  assert.ok(SIM.BAKE_FOLD_LUT_FS.includes(T));
  assert.match(SIM.BAKE_FOLD_LUT_FS, /if \(uColorSym != 0\) perm = crossInk\(perm, int\(uWallInv0\[best\]\.w \+ 0\.5\)\);/);
  assert.match(SIM.BAKE_FOLD_LUT_FS, /float code = uColorSym != 0 \? float\(inkCode\(perm\)\) : 0\.0;\s+o = vec4\(uvIn\.x \+ uInkBeside \* code, uvIn\.y, 0\.0, code \/ 64\.0\);/);
  assert.match(T, /return int\(f\.w \* 64\.0 \+ 0\.5\);/);
  // every pass that fills the texels beyond the walls permutes what it puts there
  for (const name of ['SYNC_DYE_FS', 'ADVECT_DYE_FS', 'MACCORMACK_DYE_FS', 'BATCH_SPLAT_DYE_FS']) {
    assert.ok(SIM[name].includes(T), `${name} has the chunk`);
    assert.match(SIM[name], /if \(uColorSym != 0[^\n]*inkTwist\(/, `${name} uses it`);
  }
  assert.match(SIM.BATCH_SPLAT_DYE_FS, /wOf\[clamp\(int\(uBatchV\[i\]\.w \+ 0\.5\), 0, 15\)\] \+= batchSplatW/);
  assert.ok(SHOW.SPARK_LIT_FS.includes(T));
  // the painter: the whole permutation, as a map of the inks (it was a turn of the colour's channels by its first entry)
  const src = Object.values(FLUID_SHADERS).filter((x) => typeof x === 'string').join('\n') + SHOW.DISPLAY_H_FS;
  assert.ok(!/applyColorSym3\([^;]*\.x\);/.test(src), 'no call by the first entry alone');
  assert.ok(!/dye\.gbr|dye\.brg/.test(src), 'no turn of the channels');
  assert.match(SHOW.DISPLAY_H_FS, /vec4 applyColorSym3\(vec4 dye, ivec3 perm\)/);
  assert.match(SHOW.DISPLAY_H_FS, /uInk\[perm\.x\] \* w\.x \+ uInk\[perm\.y\] \* w\.y \+ uInk\[perm\.z\] \* w\.z/);
});

test('colour symmetry: the chainmail\'s collars are in the slots of what stands on their corners', async () => {
  const { cornerSlots, pointSlots, hexOfRgb } = await import('../src/color-sym.js');
  const { symCollarColors, buildDomainBakeKey } = await import('../src/domain-bake.js');
  const { featuresOf } = await import('../src/model.js');
  const { m, dom, set, swaps } = ready();
  const slots = cornerSlots(dom);
  // a collar is whole round its corner where both of the corner's walls keep its slot: round the 8-corner the
  // octagon's own colour, round the 2-corner (across the octagon's edge) the third; the 3-corner takes what is left
  assert.deepEqual([...slots.keys()].sort((a, b) => a - b), [2, 3, 8]);
  assert.equal(slots.get(8), 0);
  assert.equal(slots.get(2), 2);
  assert.equal(slots.get(3), 1);
  // (the same rule, asked of the corners' own places: the wells stand on them)
  const byOrder = new Map(set.jets.map((j) => [j.fi, j.order]));
  const places = set.wells.map((w) => w.copies[0].q), asked = pointSlots(dom, places);
  set.wells.forEach((w, i) => assert.equal(asked[i], slots.get(byOrder.get(w.fi)), `the ${byOrder.get(w.fi)}-corner`));
  for (const w of set.wells) {
    const d = wallDistances(dom, w.copies[0].q), on = d.map((x, i) => (Math.abs(x) < 1e-6 ? i : -1)).filter((i) => i >= 0);
    const keep = [0, 1, 2].filter((s) => on.every((i) => keptBy(swaps[i]).includes(s)));
    if (keep.length) assert.ok(keep.includes(slots.get(byOrder.get(w.fi))));
  }
  assert.equal(hexOfRgb([1, 0, 0.5]), '#ff0080');
  assert.equal(hexOfRgb([-1, 2, 0.2]), '#00ff33');
  // the colours the collars are baked in: the three inks, by the corners' orders; and the bake knows them from the page's
  const feats = featuresOf(m), page = feats.map((x) => x.color), got = symCollarColors(dom, { model: m, colors: page });
  assert.equal(got.length, page.length);
  feats.forEach((f, i) => assert.equal(got[i], hexOfRgb(SYM_INKS[slots.get(f.order)].a), `the ${f.order}-corner's collar`));
  assert.equal(new Set(got).size, 3);
  assert.notEqual(buildDomainBakeKey({ model: m, kind: 'H', colors: got }, dom, 1024, 1), buildDomainBakeKey({ model: m, kind: 'H', colors: page }, dom, 1024, 1), 'a bake in the inks is not taken for one in the page\'s colours');
  const m0 = makeModel('*238'), d0 = buildFluidDomain(m0);
  assert.equal(symCollarColors(d0, { model: m0, colors: page }), null, 'and without the symmetry the page\'s colours stand');
});

// ---- ∗238c itself: its signature, the S3 its walls give, and the colours under a moving picture (until Sun 13 Dec
// 2026 color-sym.test.js)
function evalScreenColor(m, dom, z) {
  const ptD = picToDomMatrix(m, dom);
  const qDom = apply(ptD.M, fromDisc(z[0], z[1]));
  const folded = foldPoint(dom, qDom, 48, ptD.colorPerm);
  return { colorId: folded.colorId, perm: folded.colorPerm, qDomFolded: folded.q };
}

test('star238c: parsing, formatting, classification, and encode/decode round-trip', () => {
  for (const txt of ['*238c', '∗238c', 's238c', '*238C']) {
    const r = parseSignature(txt);
    assert.deepEqual(r, { orders: [], handles: 0, mirrors: [[2, 3, 8]], colorSym: 'star238c' }, txt);
    assert.equal(sigTextOf(r), '*238c');
    assert.equal(sigTokenOf(r), '*238c');
    const cl = classifySignature(r);
    assert.equal(cl.kind, 'H');
  }
  const m = makeModel('*238c');
  assert.equal(sigText(m), '*238c');
  assert.equal(m.st.colorSym, 'star238c');
  assert.deepEqual(m.st.colorPerm, [0, 1, 2]);

  const enc = encode(m);
  const m2 = decode(enc);
  assert.ok(m2);
  assert.equal(sigText(m2), '*238c');
  assert.equal(m2.st.colorSym, 'star238c');
  assert.deepEqual(sigOf(m2), sigOf(m));
});

test('star238c: unique S3 Coxeter quotient with non-normal index-3 stabilizer *248', () => {
  const m = makeModel('*238c');
  const dom = buildFluidDomain(m);
  assert.ok(dom && dom.colorSym);
  assert.equal(dom.walls.length, 3);
  const swaps = star238cWallSwapsFromMats(dom.walls.map((w) => w.g));
  assert.deepEqual(swaps.slice().sort((a, b) => a - b), [0, 1, 2], 'one wall each gets swap 0, 1, 2');

  const i0 = swaps.indexOf(0); // opposite 3 -> (2,8) wall -> e
  const i1 = swaps.indexOf(1); // opposite 8 -> (2,3) wall -> (0 1)
  const i2 = swaps.indexOf(2); // opposite 2 -> (3,8) wall -> (1 2)

  // Verify Coxeter relations on S3 action (right-composition on 3-element perm):
  const applyWord = (word) => {
    let p = [0, 1, 2];
    for (const w of word) p = applyColorSwap(p, w);
    return p;
  };
  // Reflections square to identity
  assert.deepEqual(applyWord([0, 0]), [0, 1, 2]);
  assert.deepEqual(applyWord([1, 1]), [0, 1, 2]);
  assert.deepEqual(applyWord([2, 2]), [0, 1, 2]);
  // Corner (2): angle between opp3 (swap 0) and opp8 (swap 1) is pi/2 -> (0*1)^2 = id
  assert.deepEqual(applyWord([0, 1, 0, 1]), [0, 1, 2]);
  // Corner (3): angle between opp8 (swap 1) and opp2 (swap 2) is pi/3 -> (1*2)^3 = id (order 3!)
  assert.deepEqual(applyWord([1, 2, 1, 2, 1, 2]), [0, 1, 2]);
  assert.notDeepEqual(applyWord([1, 2]), [0, 1, 2]);
  // Corner (8): angle between opp3 (swap 0) and opp2 (swap 2) is pi/8 -> (0*2)^8 = id
  // Here swap 0 = e and swap 2 = (1 2), so (0*2)^2 = id which divides 8 (order 2 | 8)!
  assert.deepEqual(applyWord([0, 2, 0, 2]), [0, 1, 2]);

  // Verify surjection onto all 6 elements of S3
  const seen = new Set();
  const queue = [[]];
  while (queue.length) {
    const w = queue.shift();
    const key = applyWord(w).join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    for (const s of [0, 1, 2]) queue.push([...w, s]);
  }
  assert.equal(seen.size, 6, 'image is full S3');

  // Verify geometric dihedral angles at walls match (2,3,8) assignment
  const angleBetween = (A, B) => {
    const M = mul(A, B);
    const tr = M[0] + M[4] + M[8];
    return 0.5 * Math.acos(Math.max(-1, Math.min(1, 0.5 * (tr - 1))));
  };
  assert.ok(Math.abs(angleBetween(dom.walls[i0].g, dom.walls[i1].g) - Math.PI / 2) < 1e-5, 'wall(opp3)-wall(opp8) is pi/2');
  assert.ok(Math.abs(angleBetween(dom.walls[i1].g, dom.walls[i2].g) - Math.PI / 3) < 1e-5, 'wall(opp8)-wall(opp2) is pi/3');
  assert.ok(Math.abs(angleBetween(dom.walls[i0].g, dom.walls[i2].g) - Math.PI / 8) < 1e-5, 'wall(opp3)-wall(opp2) is pi/8');

  // Verify non-normality of stabilizer H = Stab(0): wall[i2] fixes color 0, conjugate r1 * wall[i2] * r1 moves 0 -> 1!
  assert.equal(applyWord([2])[0], 0, 'opp2 mirror fixes color 0');
  assert.notEqual(applyWord([1, 2, 1])[0], 0, 'conjugate by opp8 sends color 0 -> 1, so Stab(0) is NOT normal');
});

test('star238c: exact screen-space color invariance across multi-step pan, settle/reroot, restand, and recentre', () => {
  const m = makeModel('*238c');
  const dom = buildFluidDomain(m);
  const samplePts = [];
  for (const r of [0.15, 0.35, 0.58, 0.78]) {
    for (let k = 0; k < 5; k++) {
      const a = (k * 2 * Math.PI) / 5 + 0.21 + r;
      samplePts.push([r * Math.cos(a), r * Math.sin(a)]);
    }
  }

  // All 3 colors must actually appear in the disc
  const seenColors = new Set(samplePts.map((z) => evalScreenColor(m, dom, z).colorId));
  assert.equal(seenColors.size, 3, 'all 3 colors must appear on the *238c disc');

  // Pan step-by-step and call settle(m) after every step: NO sample point may change color relative to fixed picture
  // Wait: track a fixed set of physical orbifold points! Notice pan(m, p0, p1) moves the world relative to the screen,
  // whereas settle(m) ONLY re-expresses the CURRENT screen view around the new root tile WITHOUT moving the picture!
  const panSteps = [
    [[0, 0], [0.28, 0.14]],
    [[0.12, -0.05], [-0.24, 0.31]],
    [[-0.2, 0.1], [0.33, -0.27]],
    [[0.05, 0.2], [-0.18, -0.35]],
  ];
  for (const [p0, p1] of panSteps) {
    pan(m, p0, p1);
    const beforeSettle = samplePts.map((z) => evalScreenColor(m, dom, z).colorId);
    const prevView = m.st.view.slice();
    const prevRoot = m.st.root;
    settle(m);
    const afterSettle = samplePts.map((z) => evalScreenColor(m, dom, z).colorId);
    for (let i = 0; i < samplePts.length; i++) {
      assert.equal(
        afterSettle[i],
        beforeSettle[i],
        `point ${i} (${samplePts[i].join(',')}) jumped color across settle(): before=${beforeSettle[i]} after=${afterSettle[i]} (perm=${m.st.colorPerm})`,
      );
    }
    // Check restand() restores and matches too
    assert.equal(restand(m, prevView, prevRoot), true);
    const afterRestand = samplePts.map((z) => evalScreenColor(m, dom, z).colorId);
    assert.deepEqual(afterRestand, beforeSettle, 'restand must preserve exact pixel colors');
    settle(m);
  }

  // Verify recentre resets colorPerm back to canonical [0, 1, 2]
  recentre(m);
  assert.deepEqual(m.st.colorPerm, [0, 1, 2]);
});

// (the folding painter, domain-gl-shaders.js, turns every colour of the atlas by the permutation of the triangle that it lays it in)
test('∗238c: the picture that is folded has the pattern alone, with no ground in it, which by day the inks\' permutations would change', () => {
  const day = themeOf(false).ground, rgb = [1, 3, 5].map((i) => parseInt(day.slice(i, i + 2), 16) / 255);
  const off = Math.max(...SYM_PERMS.map((p) => Math.max(...twistRgb(rgb, p).map((x, c) => Math.abs(x - rgb[c])))));
  assert.ok(off > 5 / 255, `a permutation takes ${day} ${(255 * off).toFixed(1)} of 255 away from itself`);
  for (const [sig, ground] of [['*238c', false], ['*238', true]]) {
    const model = makeModel(sig), dom = buildFluidDomain(model);
    assert.equal(discCell({ kind: 'H', model, Rpx: 268, zoom: 1, dpr: 1, chart: 'disc', collar: [], ground: day }, dom, 2048, false, 5.5).drawGround, ground, `${sig}: is the ground in it?`);
  }
});
