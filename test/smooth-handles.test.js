// n-1214-130604, n-1214-212149, n-1212-220206: smooth 3D handle tube arches across all handled surfaces.
// Verifies C2 continuity, non-self-intersecting curvature (minCurvR > rho), y=0 planarity (unfold-lead.js),
// ball clearance, twist-sweep continuity across cuts, and sub-pixel / sub-threshold projected silhouette error
// at Yaroslav's device sizes (ipad-chrome, pixel-10, laptop) in both HQ and coarse/MQ tessellations.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pick } from '../tools/lib/devices.mjs';
import { makeModel, parseSignature, piecesOf, cutsOf, doCut, setLen, setTw } from '../src/model.js';
import { build, retarget } from '../src/figure-layout.js';
import { planCut } from '../src/figure-cut.js';
import { pose } from '../src/figure.js';
import { tubePath } from '../src/figure-tube.js';
import { keyOf } from '../src/figure-sizes.js';
import { handleSilhouetteError } from '../src/handle-faceting.js';

const viewOf = (m) => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm3 = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

const HANDLED_SURFACES = [
  'o', 'oo', 'ooo', 'oooo', 'ooooo', 'ooooooo',
  'o×', 'o××', 'of', 'o**', 'o2', 'o33', 'oo33', 'o222', 'o2222',
];

/** Build the same tube ring vertices gl3.tube() emits, for pure-Node silhouette error sweeps. */
function buildTubeVerts(tubes, HALF_K, SECT) {
  let totalVerts = 0;
  for (const t of tubes) totalVerts += 2 * (HALF_K + 1) * SECT;
  const V = new Float32Array(totalVerts * 12);
  let idx = 0;
  for (const t of tubes) {
    const P = t.path, n = P.length, rho = t.rho;
    const acc = [0];
    for (let i = 1; i < n; i++) acc.push(acc[i - 1] + dist3(P[i], P[i - 1]));
    const total = acc[n - 1];
    const T = [];
    for (let i = 0; i < n; i++) {
      if (i === 0 && t.a?.dir) T.push(norm3(t.a.dir));
      else if (i === n - 1 && t.b?.dir) T.push(norm3([-t.b.dir[0], -t.b.dir[1], -t.b.dir[2]]));
      else {
        const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)];
        T.push(norm3([b[0] - a[0], b[1] - a[1], b[2] - a[2]]));
      }
    }
    const N = [];
    let nn = t.a.front || [0, 1, 0];
    for (let i = 0; i < n; i++) {
      const d = dot3(nn, T[i]);
      nn = norm3([nn[0] - T[i][0] * d, nn[1] - T[i][1] * d, nn[2] - T[i][2] * d]);
      N.push(nn);
    }
    const at = (sArc) => {
      let i = 1;
      while (i < n - 1 && acc[i] < sArc) i++;
      const u = clamp((sArc - acc[i - 1]) / Math.max(1e-9, acc[i] - acc[i - 1]), 0, 1);
      const mix = (a, b) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
      const c = mix(P[i - 1], P[i]), tg = norm3(mix(T[i - 1], T[i]));
      let nv = mix(N[i - 1], N[i]);
      const d = dot3(nv, tg);
      nv = norm3([nv[0] - tg[0] * d, nv[1] - tg[1] * d, nv[2] - tg[2] * d]);
      return { c, nv, bv: cross3(tg, nv) };
    };
    const emitHalf = (from, to) => {
      for (let k = 0; k <= HALF_K; k++) {
        const f = at(from + ((to - from) * k) / HALF_K);
        for (let j = 0; j < SECT; j++) {
          const ph = (2 * Math.PI * j) / SECT, cs = Math.cos(ph), sn = Math.sin(ph);
          const o = idx++ * 12;
          V[o] = f.c[0] + (f.nv[0] * cs + f.bv[0] * sn) * rho;
          V[o + 1] = f.c[1] + (f.nv[1] * cs + f.bv[1] * sn) * rho;
          V[o + 2] = f.c[2] + (f.nv[2] * cs + f.bv[2] * sn) * rho;
        }
      }
    };
    emitHalf(0, total / 2);
    emitHalf(total, total / 2);
  }
  return { V, count: idx };
}

test('Principle 0 sweep: every handled surface has smooth non-pinching C2 handle arches (R_curv > rho, even turn, y=0 planar)', () => {
  for (const sig of HANDLED_SURFACES) {
    for (const lenTest of [null, 0.8, 4.0]) {
      const m = makeModel(parseSignature(sig));
      if (lenTest !== null) {
        const c = cutsOf(m)[0];
        if (c) setLen(m, c.id, lenTest, true);
      }
      const P = pose(build(viewOf(m)), viewOf(m));
      const ball = P.pieces[0];
      assert.ok(P.tubes.length >= 1, `${sig} has at least one handle tube`);
      for (const t of P.tubes) {
        const pts = t.path;
        assert.equal(pts.length, 49, `${sig}: tubePath keeps 49 points`);
        assert.ok(dist3(pts[0], t.a.rimC) < 1e-12, `${sig}: starts at a.rimC`);
        assert.ok(dist3(pts[48], t.b.rimC) < 1e-12, `${sig}: ends at b.rimC`);

        // Port tangents match a.dir and -b.dir
        const startDir = norm3([pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]]);
        const endDir = norm3([pts[48][0] - pts[47][0], pts[48][1] - pts[47][1], pts[48][2] - pts[47][2]]);
        assert.ok(dot3(startDir, t.a.dir) > 0.99, `${sig}: smooth tangent exit at port a`);
        assert.ok(dot3(endDir, [-t.b.dir[0], -t.b.dir[1], -t.b.dir[2]]) > 0.99, `${sig}: smooth tangent entry at port b`);

        // Planarity preserved when ports lie in y = ball.c[1] (required by unfold-lead.js on o)
        const planarPorts = Math.abs(t.a.rimC[1] - ball.c[1]) < 1e-6 && Math.abs(t.b.rimC[1] - ball.c[1]) < 1e-6
          && Math.abs(t.a.dir[1]) < 1e-6 && Math.abs(t.b.dir[1]) < 1e-6;
        if (planarPorts) {
          const maxOff = Math.max(...pts.map((q) => Math.abs(q[1] - ball.c[1])));
          assert.ok(maxOff < 1e-9, `${sig}: preserves y=0 plane (maxOff=${maxOff})`);
        }

        // Ball clearance and finite points
        for (const q of pts) {
          assert.ok(q.every(Number.isFinite), `${sig}: finite path point`);
          assert.ok(dist3(q, ball.c) > ball.R - 1e-6, `${sig}: tube stays outside ball`);
        }
        assert.ok(dist3(pts[24], ball.c) > ball.R + t.rho + 0.3, `${sig}: arch midpoint generously clears ball`);

        // Discrete curvature & turning angle: min radius of curvature strictly exceeds tube radius rho (zero inner crease)
        const segs = [];
        for (let i = 1; i < pts.length; i++) {
          const d = [pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]];
          const l = Math.hypot(d[0], d[1], d[2]);
          assert.ok(l > 1e-6, `${sig}: non-degenerate segment`);
          segs.push([d[0] / l, d[1] / l, d[2] / l, l]);
        }
        let minCurvR = Infinity, maxTurnDeg = 0;
        for (let i = 1; i < segs.length; i++) {
          const u = segs[i - 1], v = segs[i];
          const ang = Math.acos(clamp(dot3(u, v), -1, 1));
          const deg = (ang * 180) / Math.PI;
          if (deg > maxTurnDeg) maxTurnDeg = deg;
          if (ang > 1e-9) minCurvR = Math.min(minCurvR, (0.5 * (u[3] + v[3])) / ang);
        }
        const ratio = t.rho / minCurvR;
        const limit = lenTest === 4.0 ? 0.8 : 0.65;
        assert.ok(ratio < limit, `${sig} (len=${lenTest ?? 'def'}): rho/minCurvR=${ratio.toFixed(3)} must stay < ${limit} (minCurvR=${minCurvR.toFixed(3)}, rho=${t.rho.toFixed(3)})`);
        assert.ok(maxTurnDeg < 11, `${sig} (len=${lenTest ?? 'def'}): max turn ${maxTurnDeg.toFixed(1)} deg must stay < 11 deg`);

        // C2 check across midpoint i=24: curvature vectors on left and right of M match smoothly
        const d2L = [pts[22][0] - 2 * pts[23][0] + pts[24][0], pts[22][1] - 2 * pts[23][1] + pts[24][1], pts[22][2] - 2 * pts[23][2] + pts[24][2]];
        const d2M = [pts[23][0] - 2 * pts[24][0] + pts[25][0], pts[23][1] - 2 * pts[24][1] + pts[25][1], pts[23][2] - 2 * pts[24][2] + pts[25][2]];
        const d2R = [pts[24][0] - 2 * pts[25][0] + pts[26][0], pts[24][1] - 2 * pts[25][1] + pts[26][1], pts[24][2] - 2 * pts[25][2] + pts[26][2]];
        const jumpL = dist3(d2L, d2M), jumpR = dist3(d2M, d2R);
        assert.ok(jumpL < 0.005 && jumpR < 0.005, `${sig}: smooth C2 second difference at midpoint (${jumpL.toFixed(5)}, ${jumpR.toFixed(5)})`);
      }
    }
  }
});

test('Principle 0 sweep: projected handleSilhouetteError stays well below 2 px across all handled surfaces, devices, HQ and MQ', () => {
  const devices = pick('ipad-chrome,pixel-10,laptop');
  const configs = [
    { name: 'HQ', halfK: (n) => (n > 3 ? 24 : 48), SECT: 48, maxErr: 0.75 },
    { name: 'MQ', halfK: () => 24, SECT: 32, maxErr: 1.6 },
  ];
  // Check triangle budget stays mobile-friendly: MQ tube tris (3072/handle) strictly below legacy HQ (4224/handle)
  assert.ok(2 * 24 * 32 * 2 < 4224, 'coarse/MQ tube mesh remains lighter than legacy HQ');

  for (const sig of HANDLED_SURFACES) {
    const m = makeModel(parseSignature(sig));
    const P = pose(build(viewOf(m)), viewOf(m));
    const balls = P.pieces.filter((p) => !p.shape).map((p) => ({ c: p.c, R: p.R }));
    // Frame the surface at zoom=1.6 looking straight onto the handle plane (worst-case silhouette exposure)
    const invR = 1.6 / (P.radius * 1.15);
    for (const dev of devices) {
      const { width, height } = dev.viewport;
      const sx = invR * Math.min(1, height / width), sy = invR * Math.min(1, width / height);
      const VP = [
        sx, 0, 0, 0,
        0, 0, sy, 0,
        0, -sy, 0, 0,
        -P.centre[0] * sx, -P.centre[2] * sy, P.centre[1] * sy, 1,
      ];
      for (const cfg of configs) {
        const { V, count } = buildTubeVerts(P.tubes, cfg.halfK(P.tubes.length), cfg.SECT);
        const err = handleSilhouetteError(P.tubes, V, count, balls, [], VP, width, height);
        assert.ok(err !== null && err < cfg.maxErr, `${sig} on ${dev.id} (${cfg.name}): handleErrorPx=${err} >= ${cfg.maxErr}`);
      }
    }
  }
});

test('multi-ball cuts and full 360-degree twist sweeps keep smooth, continuous, framed handle tubes', () => {
  for (const [sig, pair] of [['o33', ['c1-', 'f0']], ['oo', ['c1-', 'c2-']]]) {
    const m = makeModel(parseSignature(sig));
    let L = build(viewOf(m));
    const open = piecesOf(m).find((p) => (p.ends || []).length >= 4);
    const eA = open.ends.find((e) => keyOf(e) === pair[0]);
    const eB = open.ends.find((e) => keyOf(e) === pair[1]);
    const r = doCut(m, eA, eB);
    const phases = planCut(L, viewOf(m), { x: pair[0], y: pair[1], id: r.id });
    L = retarget(phases[phases.length - 1].to, viewOf(m));
    const cutId = r.id;
    let prevMid = null;
    for (let step = 0; step <= 36; step++) {
      const tw = -0.5 + step / 36;
      setTw(m, cutId, tw, true);
      L = retarget(L, viewOf(m));
      const P = pose(L, viewOf(m));
      const t = P.tubes.find((tb) => tb.a.piece !== tb.b.piece);
      assert.ok(t, `${sig}: handle spans two pieces`);
      for (const q of t.path) {
        assert.ok(q.every(Number.isFinite), `${sig} tw=${tw}: finite point`);
        assert.ok(dist3(q, P.centre) + t.rho < P.radius - 0.15, `${sig} tw=${tw}: stays inside twist-invariant frame`);
      }
      if (prevMid) {
        const jump = dist3(prevMid, t.path[24]);
        assert.ok(jump < 0.75, `${sig} tw=${tw}: smooth midpoint motion without sudden flip (jump=${jump.toFixed(3)})`);
      }
      prevMid = t.path[24];
    }
  }
  // Exact subdivision invariant for arbitrary steps
  const a = { rimC: [0, 0, -1], dir: [0, 0, -1] }, b = { rimC: [-0.866, 0, 0.5], dir: [-0.866, 0, 0.5] };
  const p96 = tubePath(a, b, 96), p48 = tubePath(a, b, 48), p12 = tubePath(a, b, 12);
  for (let i = 0; i <= 12; i++) {
    assert.ok(dist3(p12[i], p48[4 * i]) < 1e-12);
    assert.ok(dist3(p12[i], p96[8 * i]) < 1e-12);
  }
});
