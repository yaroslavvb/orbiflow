import test from 'node:test';
import assert from 'node:assert/strict';

import { createGenOmit, everyMirror, filterMarksForOmit } from '../src/gen-omit.js';
import { flatMarksOf } from '../src/flat-marks.js';
import { makeModel, featuresOf } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { baseFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { tcGroup, tcGenSets } from '../src/tc-kernel.js';
import { mul3, invIso } from '../src/tc-group.js';
import { CARDS } from '../src/cards.js';

function sceneFor(sig, panTransform = null) {
  const m = makeModel(sig);
  if (panTransform) panTransform(m);
  const d = baseFluidDomain(m);
  const grp = tcGroup(d);
  const sets = tcGenSets(d);
  const rMax = m.kind === 'H' ? 4.5 : m.kind === 'E' ? 8 : 2;
  const sc = scene(m, rMax);
  const feats = featuresOf(m);
  const P = picToDomMatrix(m, d);
  let fromMat = null;
  if (m.kind === 'H') fromMat = d.mid ? mul3(d.midInv, P.M) : P.M;
  else if (m.kind === 'E') fromMat = invIso('E', m.st.view);
  else fromMat = invIso('S', P.view);
  return { m, d, grp, sets, sc, feats, fromMat };
}

/** The points that keep the picture's own ink. The others are lit, and none is left out: until Mon 28 Dec 2026 they were, and most of them had no mark at all. */
const own = (res, sc) => { assert.equal(res.cones.length, sc.cones.length, 'every point is there'); return res.cones.filter((c) => !c.lit); };
/** … and of a list of lines those that keep theirs. */
const plain = (list) => [...(list || [])].filter((l) => !l.lit);

test('H turn generators (23i): hovering a lights the 3-fold cones while the 2-fold cones keep their ink, and vice versa', () => {
  for (const pan of [null, (m) => { m.st.view = [Math.cosh(0.6), 0, Math.sinh(0.6), 0, 1, 0, Math.sinh(0.6), 0, Math.cosh(0.6)]; }]) {
    const { grp, sets, sc, feats, fromMat } = sceneFor('23i', pan);
    const gens = sets[0];
    const g3 = gens.find((g) => g.what.type === 'turn' && g.what.order === 3);
    const g2 = gens.find((g) => g.what.type === 'turn' && g.what.order === 2);
    assert.ok(g3 && g2);
    const ord = (c) => (c.order !== undefined ? c.order : feats[c.f]?.order);

    const omit3 = createGenOmit('H', grp, g3.M);
    const res3 = filterMarksForOmit(omit3, fromMat, sc);
    assert.ok(sc.cones.some((c) => ord(c) === 3), 'unfiltered scene has 3-fold cones');
    assert.equal(own(res3, sc).filter((c) => ord(c) === 3).length, 0, 'all 3-fold cones are lit');
    assert.equal(own(res3, sc).filter((c) => ord(c) === 2).length, sc.cones.filter((c) => ord(c) === 2).length, 'all 2-fold cones kept');

    const omit2 = createGenOmit('H', grp, g2.M);
    const res2 = filterMarksForOmit(omit2, fromMat, sc);
    assert.equal(own(res2, sc).filter((c) => ord(c) === 2).length, 0, 'all 2-fold cones are lit');
    assert.equal(own(res2, sc).filter((c) => ord(c) === 3).length, sc.cones.filter((c) => ord(c) === 3).length, 'all 3-fold cones kept');
  }
});

test('H mirror & cusp generators (*23i, *iii, 22*i): mirror lights only its conjugacy class and preserves corners and cusps', () => {
  for (const sig of ['*23i', '*iii', '22*i']) {
    const { grp, sets, sc, fromMat } = sceneFor(sig);
    const mirrors = sets[0].filter((g) => g.what.type === 'mirror');
    assert.ok(mirrors.length >= (sig === '22*i' ? 1 : 2), `${sig} has mirror generators`);
    const scMirLines = (sc.lines || []).filter((l) => l.mirror);
    const scSegs = sc.segs || [];
    let totalOmittedLines = 0;
    let totalOmittedSegs = 0;
    for (const g of mirrors) {
      const omit = createGenOmit('H', grp, g.M);
      assert.equal(omit.lineKind, 'mirror');
      const res = filterMarksForOmit(omit, fromMat, sc);
      assert.equal(own(res, sc).length, sc.cones.length, `${sig} keeps all corner/cone marks when mirror highlighted`);
      const droppedL = scMirLines.length - plain(res.lines).filter((l) => l.mirror).length;
      const droppedS = scSegs.length - plain(res.segs).length;
      if (scMirLines.length) {
        assert.ok(droppedL > 0 && (mirrors.length === 1 || droppedL < scMirLines.length), `${sig} mirror omits only its lines`);
      }
      if (scSegs.length) {
        assert.ok(droppedS > 0 && (mirrors.length === 1 || droppedS < scSegs.length), `${sig} mirror omits only matching segments`);
      }
      totalOmittedLines += droppedL;
      totalOmittedSegs += droppedS;
    }
    assert.ok(totalOmittedLines + totalOmittedSegs > 0, `${sig} omitted mirror lines/segs`);
  }
});

test('H glide generators (222x, 23x): omits matching glide lines without false-omitting distinct geodesics', () => {
  for (const sig of ['222x']) {
    const { grp, sets, sc, fromMat } = sceneFor(sig);
    const glides = sets[0].filter((g) => g.what.type === 'glide');
    assert.ok(glides.length >= 1, `${sig} has glide generator`);
    const scGlides = (sc.lines || []).filter((l) => l.cross);
    assert.ok(scGlides.length > 0, `${sig} scene has crosscap glide lines`);
    for (const g of glides) {
      const omit = createGenOmit('H', grp, g.M);
      assert.equal(omit.lineKind, 'glide');
      const res = filterMarksForOmit(omit, fromMat, sc);
      assert.ok(res.lines.filter((l) => l.cross).length < scGlides.length, `${sig} omits its glide lines`);
      assert.equal(own(res, sc).length, sc.cones.length, `${sig} glide keeps cones`);
    }
  }
  // On 23x set0 b, the glide axis is distinct from the crosscap core l.cross and must not false-match.
  const s23x = sceneFor('23x');
  const gl23x = s23x.sets[0].find((g) => g.what.type === 'glide');
  assert.ok(gl23x);
  const omit23x = createGenOmit('H', s23x.grp, gl23x.M);
  const res23x = filterMarksForOmit(omit23x, s23x.fromMat, s23x.sc);
  assert.equal(res23x.lines.length, s23x.sc.lines.length, '23x distinct crosscap core is not false-omitted');
});

test('E generator classes (2222, *442, 22x, xx, o): sweeps turns, mirrors, glides, and slides across views', () => {
  // 2222 has 3 generating 2-fold rotations (a, b, c); highlighting one lights 1/4 of cones even under camera pan+turn.
  const { grp, sets, sc, fromMat } = sceneFor('2222', (m) => {
    const a = 0.45, c = Math.cos(a), s = Math.sin(a);
    m.st.view = [c, -s, 1.3, s, c, -0.8, 0, 0, 1];
  });
  const byGen = new Map();
  for (const g of sets[0]) {
    const omit = createGenOmit('E', grp, g.M);
    const res = filterMarksForOmit(omit, fromMat, sc);
    assert.ok(own(res, sc).length < sc.cones.length, '2222 lights the matching 2-fold class');
    assert.ok(own(res, sc).length >= sc.cones.length * 0.65, '2222 keeps the other three 2-fold classes');
    byGen.set(g.M.join(','), own(res, sc).length);
  }
  assert.equal(byGen.size, 3);

  // *442 mirrors omit only their conjugacy class of mirror lines.
  const eStar442 = sceneFor('*442');
  const eMir = eStar442.sets[0].filter((g) => g.what.type === 'mirror');
  assert.ok(eMir.length >= 2);
  for (const g of eMir) {
    const omit = createGenOmit('E', eStar442.grp, g.M);
    const res = filterMarksForOmit(omit, eStar442.fromMat, eStar442.sc);
    const scM = eStar442.sc.lines.filter((l) => l.mirror).length;
    const resM = plain(res.lines).filter((l) => l.mirror).length;
    assert.ok(resM < scM && resM > 0, `*442 mirror omitted ${scM - resM} of ${scM} mirror lines`);
    assert.equal(own(res, eStar442.sc).length, eStar442.sc.cones.length, '*442 mirror preserves corner marks');
  }

  // 22x and xx glides omit matching glide axis lines.
  for (const sig of ['22x', 'xx']) {
    const eGlSc = sceneFor(sig);
    const eGl = eGlSc.sets[0].filter((g) => g.what.type === 'glide');
    assert.ok(eGl.length >= 1, `${sig} has glide generator`);
    const omitGl = createGenOmit('E', eGlSc.grp, eGl[0].M);
    const resGl = filterMarksForOmit(omitGl, eGlSc.fromMat, eGlSc.sc);
    assert.ok(resGl.glides.length < eGlSc.sc.glides.length, `${sig} omits matching glide lines`);
  }

  // o (torus) slides omit nothing.
  const eO = sceneFor('o');
  for (const g of eO.sets[0]) {
    const omit = createGenOmit('E', eO.grp, g.M);
    assert.equal(omit, null, 'pure translation slide creates no omission filter');
  }
});

test('S generator classes (332, 225, *432, 5x, x): turns, mirrors, rotoinversions, and glides under rotated view', () => {
  const turnView = (m) => {
    const a = 0.52, c = Math.cos(a), s = Math.sin(a);
    m.st.view = [c, 0, s, 0, 1, 0, -s, 0, c];
  };
  // 332 has two distinct conjugacy classes of 3-fold cone points (4 + 4) and one 2-fold class (6).
  const s332 = sceneFor('332', turnView);
  const g3 = s332.sets[0].find((g) => g.what.type === 'turn' && g.what.order === 3);
  const res3 = filterMarksForOmit(createGenOmit('S', s332.grp, g3.M), s332.fromMat, s332.sc);
  assert.equal(own(res3, s332.sc).filter((c) => c.order === 3).length, 4, 'lights one tetrahedral 3-fold orbit (4) and keeps the other (4)');
  assert.equal(own(res3, s332.sc).filter((c) => c.order === 2).length, s332.sc.cones.filter((c) => c.order === 2).length);

  // 225 has distinct 5-fold and 2-fold turn generators.
  const s225 = sceneFor('225', turnView);
  const g5 = s225.sets[0].find((g) => g.what.type === 'turn' && g.what.order === 5);
  const g2 = s225.sets[0].find((g) => g.what.type === 'turn' && g.what.order === 2);
  const res5 = filterMarksForOmit(createGenOmit('S', s225.grp, g5.M), s225.fromMat, s225.sc);
  assert.equal(own(res5, s225.sc).filter((c) => c.order === 5).length, 0);
  assert.equal(own(res5, s225.sc).filter((c) => c.order === 2).length, s225.sc.cones.filter((c) => c.order === 2).length);
  const res2 = filterMarksForOmit(createGenOmit('S', s225.grp, g2.M), s225.fromMat, s225.sc);
  assert.equal(own(res2, s225.sc).filter((c) => c.order === 2).length, 5, 'lights one 2-fold orbit (5) and keeps the other 2-fold orbit (5)');
  assert.equal(own(res2, s225.sc).filter((c) => c.order === 5).length, s225.sc.cones.filter((c) => c.order === 5).length);

  const sStar = sceneFor('*432', turnView);
  const mirS = sStar.sets[0].filter((g) => g.what.type === 'mirror');
  assert.ok(mirS.length >= 2);
  for (const g of mirS) {
    const res = filterMarksForOmit(createGenOmit('S', sStar.grp, g.M), sStar.fromMat, sStar.sc);
    assert.ok(res.mirrors.length < sStar.sc.mirrors.length && res.mirrors.length > 0);
    assert.equal(own(res, sStar.sc).length, sStar.sc.cones.length);
  }

  const s5x = sceneFor('5x', turnView);
  const rotoG = s5x.sets[0].find((g) => g.what.type === 'roto');
  assert.ok(rotoG, '5x has rotoinversion generator');
  const resRoto = filterMarksForOmit(createGenOmit('S', s5x.grp, rotoG.M), s5x.fromMat, s5x.sc);
  assert.equal(own(resRoto, s5x.sc).length, 0, '5x rotoinversion lights its fixed antipodal cone points');
  assert.equal(resRoto.glides.length, 0, '5x rotoinversion omits its antipodal glide circle');

  const sX = sceneFor('x', turnView);
  const rotoX = sX.sets[0].find((g) => g.what.type === 'roto');
  assert.ok(rotoX, 'x has antipodal roto generator');
  const resX = filterMarksForOmit(createGenOmit('S', sX.grp, rotoX.M), sX.fromMat, sX.sc);
  assert.equal(resX.glides.length, 0, 'x omits its antipodal glide circle');
});

test('Cut selections (selC, selK, lit) keep their own ink even when matching generator is highlighted', () => {
  const { grp, sets, sc, feats, fromMat } = sceneFor('23i');
  const g3 = sets[0].find((g) => g.what.type === 'turn' && g.what.order === 3);
  const omit3 = createGenOmit('H', grp, g3.M);
  const c3 = sc.cones.find((c) => (c.order !== undefined ? c.order : feats[c.f]?.order) === 3);
  assert.ok(c3);
  const resSel = filterMarksForOmit(omit3, fromMat, { ...sc, selC: new Set([c3.f]) });
  assert.ok(own(resSel, sc).some((c) => c.f === c3.f), 'selC preserves cut-selected feature cone');
  const resLit = filterMarksForOmit(omit3, fromMat, { ...sc, lit: new Set([c3.f]) });
  assert.ok(own(resLit, sc).some((c) => c.f === c3.f), 'lit preserves cut-highlighted feature cone');
});

test('Limit (parabolic) and slide (hyperbolic) generators do not omit marks', () => {
  const sOo = sceneFor('oo');
  for (const g of sOo.sets[0]) {
    assert.equal(createGenOmit('H', sOo.grp, g.M), null);
  }
  const sIii = sceneFor('iii');
  const lim = sIii.sets[0].find((g) => g.what.type === 'limit');
  assert.ok(lim);
  assert.equal(createGenOmit('H', sIii.grp, lim.M), null);
});

test('All precoded cards with fluid domains: every turn/roto/mirror generator produces a consistent omission', () => {
  let checked = 0;
  for (const [id, card] of Object.entries(CARDS)) {
    if (!card || !card.sig) continue;
    const m = makeModel(card.sig);
    if (m.kind === 'B') continue;
    const d = baseFluidDomain(m);
    if (!d || typeof d === 'string') continue;
    const grp = tcGroup(d);
    if (!grp) continue;
    const sets = tcGenSets(d);
    const sc = scene(m, m.kind === 'H' ? 4.2 : m.kind === 'E' ? 7 : 2);
    const P = picToDomMatrix(m, d);
    const fromMat = m.kind === 'H' ? (d.mid ? mul3(d.midInv, P.M) : P.M) : m.kind === 'E' ? invIso('E', m.st.view) : invIso('S', P.view);
    for (const g of sets[0] || []) {
      const w = g.what;
      if (w.type === 'turn' || w.type === 'roto') {
        const omit = createGenOmit(m.kind, grp, g.M);
        assert.ok(omit && omit.hasCentre, `${id} ${card.sig}: turn/roto hasCentre`);
        const res = filterMarksForOmit(omit, fromMat, sc);
        if (sc.cones && sc.cones.some((c) => !c.port || c.corner)) {
          const lit = sc.cones.length - own(res, sc).length;
          assert.ok(lit > 0, `${id} ${card.sig} ${g.name} (${w.type}): lights ${lit} cones`);
        }
        checked++;
      }
    }
  }
  assert.ok(checked > 50, `checked ${checked} generators across cards`);
});

test('every mirror left out: no mirror is drawn, and all else is as it was', () => {
  // (the Pattern at the end of Unfold, under the edges of the tiles, which are its mirrors in the figure's red: torus-print.js, omits)
  for (const sig of ['*642', '*237', '*2223', '3*2', '*632', '4*2', '22*', '*x', '*532', '3*2', '*22i', 'i*', '532', 'xx']) {
    const { sc } = sceneFor(sig), cut = { cones: sc.cones, lines: sc.lines, segs: sc.segs, glides: sc.glides, mirrors: sc.mirrors }, left = filterMarksForOmit(everyMirror, null, cut);
    const mirrors = (o) => [(o.lines || []).filter((l) => l.mirror).length, (o.segs || []).length, (o.mirrors || []).length];
    if (/\*/.test(sig)) assert.ok(mirrors(cut).some((n) => n > 0), `${sig} has mirrors: ${mirrors(cut)}`);
    assert.deepEqual(mirrors(left), [0, 0, 0], sig);
    assert.equal(left.cones, cut.cones, `${sig}: its points`);
    assert.equal(left.glides ?? undefined, cut.glides, `${sig}: its glides`);
    if (cut.lines) assert.deepEqual(left.lines, cut.lines.filter((l) => !l.mirror), `${sig}: its other lines`);
  }
  // A line that is chosen stays in sight, as under every other thing left out.
  const { sc } = sceneFor('*632'), one = sc.lines.find((l) => l.mirror), kept = filterMarksForOmit(everyMirror, null, { ...sc, selK: new Set([one.c]) }).lines.filter((l) => l.mirror);
  assert.ok(kept.length && kept.every((l) => l.c === one.c));
  // And so in a flat group's marks that are told once for the whole plane.
  for (const sig of ['*632', '*442', '4*2', '2*22', '*x', '**']) {
    const m = makeModel(sig), d = baseFluidDomain(m), all = flatMarksOf(m, d), less = flatMarksOf(m, d, { omit: everyMirror });
    assert.ok(all.lines.some((l) => l.kind === 'mirror'), sig);
    assert.deepEqual(less.lines, all.lines.filter((l) => l.kind !== 'mirror'), sig);
    assert.deepEqual(less.points, all.points, sig);
  }
});
