import test from 'node:test';
import assert from 'node:assert/strict';
import {
  makeModel, doCut, setLen, setTw, pan, settle, recentre, cutsOf, decode, encode, viewToken,
} from '../src/model.js';
import { AREA, modelOf, move } from '../src/flat.js';
import { modelOfEuclid } from '../src/euclid-model.js';
import { mul } from '../src/hyp.js';
import { buildFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';

function latticeCoordAtCenter(m) {
  const V = m.st.view;
  const detV = V[0] * V[4] - V[1] * V[3];
  const ox = (-V[4] * V[2] + V[1] * V[5]) / detV;
  const oy = (V[3] * V[2] - V[0] * V[5]) / detV;
  const { v1, v2 } = m.euclid ? modelOfEuclid(m.st) : modelOf(m.st);
  const detL = v1[0] * v2[1] - v1[1] * v2[0];
  return [(ox * v2[1] - oy * v2[0]) / detL, (v1[0] * oy - v1[1] * ox) / detL];
}

function screenPosOfLatticeCoord(m, [alpha, beta]) {
  const { v1, v2 } = m.euclid ? modelOfEuclid(m.st) : modelOf(m.st);
  const mx = alpha * v1[0] + beta * v2[0];
  const my = alpha * v1[1] + beta * v2[1];
  const V = m.st.view;
  return [V[0] * mx + V[1] * my + V[2], V[3] * mx + V[4] * my + V[5]];
}

test('2222: Cut twist keeps the scrolled & rotated flat-view centre anchored across all 6 cuts', () => {
  const pairs = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];
  const pans = [[0, 0], [0, 12], [-7.5, -18.25], [14.3, 6.4]];
  const angles = [0, 0.71, -1.93];
  for (const [a, b] of pairs) {
    for (const [px, py] of pans) {
      for (const ang of angles) {
        const m = makeModel('2222');
        doCut(m, { f: a }, { f: b });
        if (ang) m.st.view = mul(move(0, 0, ang), m.st.view);
        if (px || py) pan(m, [0, 0], [px, py]);
        for (const len of [m.st.len, 1.1, 3.6]) {
          setLen(m, 1, len);
          const V0 = m.st.view.slice();
          const tw0 = m.st.tw;
          const ref = latticeCoordAtCenter(m);
          for (const tw of [-0.5, -0.37, -0.1, 0, 0.18, 0.45, 0.5, tw0]) {
            setTw(m, 1, tw);
            const [sx, sy] = screenPosOfLatticeCoord(m, ref);
            assert.ok(Math.hypot(sx, sy) < 1e-11, `2222 cut(${a},${b}) pan(${px},${py}) ang=${ang} len=${len} tw=${tw}: drift ${Math.hypot(sx, sy)}`);
          }
          // Returning to starting twist restores the exact view matrix.
          for (let i = 0; i < 9; i++) {
            assert.ok(Math.abs(m.st.view[i] - V0[i]) < 1e-11, `2222 reversibility view[${i}]`);
          }
        }
      }
    }
  }
});

test('2222: scrubbing twist from default centered view matches recentre(m)', () => {
  const m = makeModel('2222');
  doCut(m, { f: 0 }, { f: 1 });
  for (const tw of [-0.4, -0.15, 0.25, 0.5]) {
    setTw(m, 1, tw);
    const viewTw = m.st.view.slice();
    const r = decode(encode(m));
    recentre(r);
    for (let i = 0; i < 9; i++) {
      assert.ok(Math.abs(viewTw[i] - r.st.view[i]) < 1e-12, `recentre parity at tw=${tw} idx=${i}`);
    }
  }
});

test('o (Euclidean handle torus): Cut twist keeps the scrolled & rotated flat-view centre anchored', () => {
  const pans = [[0, 0], [0, 14], [6.2, -19.5]];
  const angles = [0, 0.85, -2.1];
  for (const [px, py] of pans) {
    for (const ang of angles) {
      const m = makeModel('o');
      if (ang) m.st.view = mul(move(0, 0, ang), m.st.view);
      if (px || py) pan(m, [0, 0], [px, py]);
      for (const len of [0.9, Math.SQRT2, 3.2]) {
        setLen(m, 1, len);
        const V0 = m.st.view.slice();
        const ref = latticeCoordAtCenter(m);
        for (const tw of [-0.5, -0.33, 0, 0.22, 0.5, 0.72, 0]) {
          setTw(m, 1, tw);
          const [sx, sy] = screenPosOfLatticeCoord(m, ref);
          assert.ok(Math.hypot(sx, sy) < 1e-11, `o pan(${px},${py}) ang=${ang} len=${len} tw=${tw}: drift ${Math.hypot(sx, sy)}`);
        }
        for (let i = 0; i < 9; i++) {
          assert.ok(Math.abs(m.st.view[i] - V0[i]) < 1e-11, `o reversibility view[${i}]`);
        }
      }
    }
  }
});

test('Hyperbolic Cut surfaces keep M[st.root] anchored across Twist after panning & settle', () => {
  for (const [sig, cutPair] of [['3333', [0, 1]], ['3333', [0, 2]], ['oo', null], ['oooo', null], ['o33', [0, 1]], ['333*4', null], ['*2*2', null]]) {
    const m = makeModel(sig);
    if (cutPair) doCut(m, { f: cutPair[0] }, { f: cutPair[1] });
    pan(m, [0, 0], [0.45, -0.55]); settle(m);
    pan(m, [0, 0], [-0.25, 0.65]); settle(m);
    const root0 = m.st.root;
    const M0 = m.geo.M[root0].slice();
    for (const c of cutsOf(m)) {
      if (c.mir !== undefined || c.cross !== undefined || c.open) continue;
      for (const tw of [-0.45, 0, 0.45]) {
        setTw(m, c.id, tw);
        const M1 = m.geo.M[root0];
        const diff = Math.max(...M1.map((v, i) => Math.abs(v - M0[i])));
        assert.ok(diff < 1e-12, `${sig} cut ${c.id} tw=${tw} drifted M[root] by ${diff}`);
      }
    }
  }
});

test('Deferred fluid picToDomMatrix stays aligned with old domain twist until domain rebuilds', () => {
  for (const [sig, cutPair] of [['2222', [0, 1]], ['o', null]]) {
    const m = makeModel(sig);
    if (cutPair) doCut(m, { f: cutPair[0] }, { f: cutPair[1] });
    pan(m, [0, 0], [1.5, -14.0]);
    const dom0 = buildFluidDomain(m);
    const p0 = picToDomMatrix(m, dom0);
    const uvAtCenter = (dom, p) => {
      const mx = p.Vi[2], my = p.Vi[5];
      return [dom.inv[0] * mx + dom.inv[1] * my, dom.inv[2] * mx + dom.inv[3] * my];
    };
    const uv0 = uvAtCenter(dom0, p0);

    // Twist without rebuilding dom0 (deferred frame)
    setTw(m, 1, 0.35);
    const pDeferred = picToDomMatrix(m, dom0);
    const uvDeferred = uvAtCenter(dom0, pDeferred);
    assert.ok(Math.hypot(uvDeferred[0] - uv0[0], uvDeferred[1] - uv0[1]) < 1e-11, `${sig} deferred picToDom drift`);

    // Rebuild domain and verify uv matches (mod 1)
    const dom1 = buildFluidDomain(m);
    const p1 = picToDomMatrix(m, dom1);
    const uv1 = uvAtCenter(dom1, p1);
    const g0 = dom0.gaussU || [1, 0, 0, 1], g1 = dom1.gaussU || [1, 0, 0, 1];
    const s0 = [g0[0] * uv0[0] + g0[1] * uv0[1], g0[2] * uv0[0] + g0[3] * uv0[1]];
    const s1 = [g1[0] * uv1[0] + g1[1] * uv1[1], g1[2] * uv1[0] + g1[3] * uv1[1]];
    const du = s1[0] - s0[0], dv = s1[1] - s0[1];
    assert.ok(Math.hypot(du - Math.round(du), dv - Math.round(dv)) < 1e-11, `${sig} rebuilt picToDom drift`);

    // URL round-trip preserves scrolled twisted view
    const addr = encode(m) + '&v=' + viewToken(m);
    const back = decode(addr);
    for (let i = 0; i < 9; i++) {
      assert.ok(Math.abs(back.st.view[i] - m.st.view[i]) < 1e-5, `${sig} URL view[${i}] round-trip`);
    }
  }
});
