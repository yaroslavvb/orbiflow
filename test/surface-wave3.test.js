import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, refresh } from '../src/model.js';
import { apply, dist, inv, mul, mdot, lineThrough, mcross, unitLn, unitPt, toDisc, rot, tx } from '../src/hyp.js';
import { handleWorld } from '../src/unfold-handle-cell.js';
import { buildUnfoldHandle } from '../src/unfold-handle.js';
import { isStandardTriple, tripleDomain, createTripleMesh, createTripleCopies } from '../src/triple-domain.js';
import { isHypPillow, hypPillowDomain, createHypPillowMesh, createHypPillowCopies } from '../src/hyp-pillow-domain.js';
import { isDiscShape, printedShape } from '../src/printed-shapes.js';
import { printedUnfold } from '../src/printed-unfold.js';
import { fitsEqui } from '../src/torus-print.js';
import { glue } from '../src/pants.js';

const ALL_HYP_PILLOWS = [
  '237', '238', '245', '2,3,30', '248', '337', '433', '642', '335', '552', '288',
  '3333', '2223', '2225', '2233', '22222', '222222',
];

const close = (a, b, tol = 1e-6, msg = '') => {
  assert.ok(a.every((x, i) => Math.abs(x - b[i]) < tol), `${msg}: ${a} vs ${b}`);
};

test('isDiscShape classifies disc-backed printed shapes', () => {
  for (const id of ['double', 'triple', 'hyp-pillow']) assert.equal(isDiscShape(id), true, id);
  for (const id of ['torus', 'cylinder', 'pillow', '', 'figure']) assert.equal(isDiscShape(id), false, id);
});

test('ooo tripleDomain glues all 4 hexagons across waists and hinge seam at default and deformed lengths/twists', () => {
  const cases = [
    { m: makeModel('ooo'), twisted: false },
    {
      m: (() => {
        const m = makeModel('ooo');
        [2.4, 1.85, 2.2, 3.1, 3.8, 3.4].forEach((len, i) => { m.st.cuts[i + 1].len = len; });
        m.st.view = mul(rot(0.41), tx(0.55));
        refresh(m);
        return m;
      })(),
      twisted: false,
    },
    {
      m: (() => {
        const m = makeModel('ooo');
        [2.4, 1.85, 2.2, 3.1, 3.8, 3.4].forEach((len, i) => { m.st.cuts[i + 1].len = len; });
        [0.14, -0.19, 0.08, 0.12, -0.15, 0.06].forEach((tw, i) => { m.st.cuts[i + 1].tw = tw; });
        m.st.view = mul(rot(0.41), tx(0.55));
        refresh(m);
        return m;
      })(),
      twisted: true,
    },
  ];

  const W = handleWorld('h:ooo');
  const V = W.cell.verts;
  const outerN = [lineThrough(V[3], V[4]), lineThrough(V[7], V[8]), lineThrough(V[11], V[0])];
  const waists = [0, 1, 2].map((i) => {
    const n = unitLn(mcross(outerN[(i + 2) % 3], outerN[i]));
    return mdot([0, 0, 1], n) < 0 ? [-n[0], -n[1], -n[2]] : n;
  });
  const fL = [0, 1, 2].map((i) => unitPt(mcross(outerN[(i + 2) % 3], waists[i])));
  const fR = [0, 1, 2].map((i) => unitPt(mcross(outerN[i], waists[i])));

  for (const { m, twisted } of cases) {
    assert.equal(isStandardTriple(m), true);
    assert.equal(printedShape(m), 'triple');
    const d = tripleDomain(m);
    assert.ok(d);
    close(mul(d.camera, m.st.view), d.view, 1e-8, 'camera*st.view === view');

    // All 6 waist corners match identically when untwisted; when twisted, check d.point continuity across each waist.
    for (let i = 0; i < 3; i++) {
      for (const p of [0, 1]) {
        if (!twisted) {
          const Lm = apply(d.frames[3][p], m.geo.hex[3].verts[2 * i]);
          const Rm = apply(d.frames[3][p], m.geo.hex[3].verts[2 * i + 1]);
          const Lo = apply(d.frames[i][p], m.geo.hex[i].verts[5]);
          const Ro = apply(d.frames[i][p], m.geo.hex[i].verts[4]);
          assert.ok(dist(Lm, Lo) < 1e-6, `waist ${i} p${p} L gap ${dist(Lm, Lo)}`);
          assert.ok(dist(Rm, Ro) < 1e-6, `waist ${i} p${p} R gap ${dist(Rm, Ro)}`);
        }
        const mid = unitPt([fL[i][0] + fR[i][0], fL[i][1] + fR[i][1], fL[i][2] + fR[i][2]]);
        const eps = 1e-6;
        const inC = unitPt([mid[0] + eps * waists[i][0], mid[1] + eps * waists[i][1], mid[2] + eps * waists[i][2]]);
        const inO = unitPt([mid[0] - eps * waists[i][0], mid[1] - eps * waists[i][1], mid[2] - eps * waists[i][2]]);
        assert.ok(dist(d.point(inC, p), d.point(inO, p)) < 1e-4, `waist ${i} p${p} mid continuity`);
      }
    }
    // Hinge seam V[1]-V[2] (seam 2 of hex[0]) agrees between piece 0 and piece 1.
    for (const u of [V[1], V[2]]) {
      const gap = dist(d.point(u, 0), d.point(u, 1));
      assert.ok(gap < 1e-6, `hinge seam gap ${gap}`);
    }
    // Handle 0 cuff pairing matches geo.hex[0] glue.
    const H0 = m.geo.hex[0];
    const deck0 = mul(d.frames[0][0], mul(glue(H0, 0, H0, 1, m.st.cuts[1].tw), inv(d.frames[0][0])));
    assert.ok(dist(d.point(V[0], 0), apply(deck0, d.point(V[3], 0))) < 1e-5, 'cuff 0 deck');
  }
});

// The mesh is a sheet of its own since Tue 22 Dec 2026 (handle-sheet.js; his note of 12:04, "a more aesthetically pleasing
// shape"), cut evenly over the closed surface, where it was Unfold's fold mesh of 9716 points and 18648 triangles.
test('ooo createTripleMesh and createTripleCopies produce finite closed geometry with UVs inside the disc', () => {
  const m = makeModel('ooo');
  const d = tripleDomain(m);
  const meshCtrl = createTripleMesh(d);
  const closed = meshCtrl.at(1);
  const n = closed.pos.length / 3;
  assert.ok(n > 12000 && n < 16000, `n=${n}`);
  assert.equal(closed.norm.length, 3 * n);
  assert.equal(closed.uv.length, 2 * n);
  assert.ok(closed.tri instanceof Uint16Array);
  for (let i = 0; i < closed.pos.length; i++) assert.ok(Number.isFinite(closed.pos[i]), 'pos finite');
  for (let i = 0; i < closed.norm.length; i++) assert.ok(Number.isFinite(closed.norm[i]), 'norm finite');
  let maxR = 0, posTri = 0, negTri = 0;
  for (let i = 0; i < closed.uv.length; i += 2) {
    const r = Math.hypot(closed.uv[i], closed.uv[i + 1]);
    assert.ok(Number.isFinite(r) && r < 1, `uv in disc r=${r}`);
    if (r > maxR) maxR = r;
  }
  for (let i = 0; i < closed.tri.length; i += 3) {
    const a = 2 * closed.tri[i], b = 2 * closed.tri[i + 1], c = 2 * closed.tri[i + 2];
    const area = (closed.uv[b] - closed.uv[a]) * (closed.uv[c + 1] - closed.uv[a + 1]) -
      (closed.uv[b + 1] - closed.uv[a + 1]) * (closed.uv[c] - closed.uv[a]);
    if (area > 0) posTri++; else if (area < 0) negTri++;
  }
  assert.ok(maxR < 0.999, `maxR=${maxR}`);
  assert.equal(posTri, closed.tri.length / 3, `posTri=${posTri}`);
  assert.equal(negTri, 0, `negTri=${negTri}`);

  const flat = meshCtrl.at(0);
  assert.ok(Number.isFinite(flat.pos[0]));

  const copies = createTripleCopies(m, d);
  assert.ok(copies.count >= 1 && copies.count <= 121, `copies=${copies.count}`);
  for (let i = 0; i < copies.count; i++) {
    const g = copies.at(i, 1);
    assert.ok(g && g.every(Number.isFinite), `copy ${i} finite`);
  }
  assert.equal(typeof fitsEqui(m, 3), 'boolean');
  assert.ok(printedUnfold(m, { disc: true }));
});

test('all 17 finite-cone hyperbolic pillows match exactly and produce valid closed meshes', () => {
  for (const sig of ALL_HYP_PILLOWS) {
    const m = makeModel(sig);
    assert.equal(isHypPillow(m), true, sig);
    assert.equal(printedShape(m), 'hyp-pillow', sig);
    const d = hypPillowDomain(m);
    assert.ok(d, sig);
    close(mul(d.camera, m.st.view), d.view, 1e-8, `${sig} camera*view`);

    // Panning st.view must preserve UV coordinates identically.
    const uv0 = d.uv();
    const mPan = makeModel(sig);
    mPan.st.view = mul(rot(0.53), tx(0.72));
    refresh(mPan);
    const dPan = hypPillowDomain(mPan);
    assert.ok(dPan, `${sig} panned`);
    const uvPan = dPan.uv();
    let maxPanDiff = 0;
    for (let i = 0; i < uv0.length; i++) maxPanDiff = Math.max(maxPanDiff, Math.abs(uv0[i] - uvPan[i]));
    assert.ok(maxPanDiff < 1e-6, `${sig} pan UV drift ${maxPanDiff}`);

    const meshCtrl = createHypPillowMesh(d);
    const closed = meshCtrl.at(1);
    assert.ok(closed.tri instanceof Uint16Array, `${sig} Uint16Array`);
    assert.ok(closed.pos.length > 0 && closed.pos.every(Number.isFinite), `${sig} pos finite`);
    assert.ok(closed.norm.every(Number.isFinite), `${sig} norm finite`);
    let maxR = 0;
    for (let i = 0; i < closed.uv.length; i += 2) {
      const r = Math.hypot(closed.uv[i], closed.uv[i + 1]);
      assert.ok(Number.isFinite(r) && r < 1, `${sig} uv r=${r}`);
      if (r > maxR) maxR = r;
    }
    assert.ok(maxR < 0.90, `${sig} maxR=${maxR}`);
    // (a pillow opens in its print since his note of Tue 22 Dec 2026, 12:28: there was one copy here, a stand-in)
    const copies = createHypPillowCopies(d);
    assert.ok(copies.count > 40 && copies.count <= 3001, `${sig} copies ${copies.count}`);
  }
  for (const excluded of ['*642', 'o**', '*632', 'o2', 'x', '23i', '222i']) {
    assert.notEqual(printedShape(makeModel(excluded)), 'hyp-pillow', excluded);
  }
});
