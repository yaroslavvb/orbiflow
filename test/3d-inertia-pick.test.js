// 3d-inertia-pick.test.js — Unit tests for Thu Dec 10 3D viewer fixes:
//   1. Unified damped quaternion flick inertia (turn.js, zipview.js, unfoldview.js, gl3.js)
//   2. 642 Q4 back-limb cone-point picking + clickable 3D feature name labels (gl3-pick.js pickFeature)
//   3. ooo (and o2..ooooooo handle surfaces) smooth 3D opening morph into Unfold (unfold-handle.js, unfold.js)

import test from 'node:test';
import assert from 'node:assert/strict';

import { makeModel, parseSignature, sigOf, piecesOf, cutsOf, featuresOf } from '../src/model.js';
import { build } from '../src/figure-layout.js';
import { pose } from '../src/figure.js';
import { pickFeature } from '../src/gl3-pick.js';
import { viewOf, axesOf, qangle, flingVelocity, createSpinStepper, SPIN_TAU, SPIN_TURN } from '../src/turn.js';
import { HOME_EYE } from '../src/round-plate.js';
import { buildUnfold, mapUnfold, layoutOf, stateWithLead } from '../src/unfold.js';
import { placeOnFigure } from '../src/unfold-figure.js';
import { mapLead, leadLook, leadSecondsOf, LEAD_SECONDS } from '../src/unfold-first-leg.js';
import { frameFor } from '../src/unfold-eye.js';
import { hypUnfoldKey } from '../src/unfold-hyp.js';
import { handleLeadSets } from '../src/unfold-handle-lead.js';
import { handleWorld } from '../src/unfold-handle-cell.js';

const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Build a perspective camera + screen projector matching gl3.js for deterministic picking tests. */
function makeCamera(P, az, el, rectW = 520, rectH = 520, zoom = 1) {
  const FOV = 0.5;
  const q = viewOf(az, el, 0);
  const { r, u, e } = axesOf(q);
  const f = [-e[0], -e[1], -e[2]];
  const aspect = rectW / rectH;
  const fit = Math.max(1, 1 / Math.min(1, aspect));
  const dist = ((P.radius * fit) / Math.sin(FOV / 2)) * 1.02 / zoom;
  const tg = P.centre;
  const eye = [tg[0] + e[0] * dist, tg[1] + e[1] * dist, tg[2] + e[2] * dist];
  const near = Math.max(0.05, dist - P.radius * 3.5), farP = dist + P.radius * 3.5;
  const ft = 1 / Math.tan(FOV / 2);
  const Pmat = new Float32Array(16);
  Pmat[0] = ft / aspect; Pmat[5] = ft;
  Pmat[10] = (farP + near) / (near - farP); Pmat[11] = -1;
  Pmat[14] = (2 * farP * near) / (near - farP);
  const V = new Float32Array([
    r[0], u[0], e[0], 0,
    r[1], u[1], e[1], 0,
    r[2], u[2], e[2], 0,
    -(r[0] * eye[0] + r[1] * eye[1] + r[2] * eye[2]),
    -(u[0] * eye[0] + u[1] * eye[1] + u[2] * eye[2]),
    -(e[0] * eye[0] + e[1] * eye[1] + e[2] * eye[2]),
    1,
  ]);
  const VP = new Float32Array(16);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    VP[i * 4 + j] = Pmat[j] * V[i * 4] + Pmat[4 + j] * V[i * 4 + 1] + Pmat[8 + j] * V[i * 4 + 2] + Pmat[12 + j] * V[i * 4 + 3];
  }
  const project = (p) => {
    const x = VP[0] * p[0] + VP[4] * p[1] + VP[8] * p[2] + VP[12];
    const y = VP[1] * p[0] + VP[5] * p[1] + VP[9] * p[2] + VP[13];
    const w = VP[3] * p[0] + VP[7] * p[1] + VP[11] * p[2] + VP[15];
    if (w <= 1e-6) return null;
    return { x: (x / w * 0.5 + 0.5) * rectW, y: (1 - (y / w * 0.5 + 0.5)) * rectH, w };
  };
  return { cam: { eye, r, u, e, f, VP }, project, rectW, rectH, fov: FOV };
}

test('642 Q4 back-angle picking: selectable well past the old -0.35 cutoff while peeking past the ball limb', () => {
  const m = makeModel(parseSignature('642'));
  const view = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) };
  const P = pose(build(view), view);
  const ball = P.pieces[0];
  const q4 = ball.ends.find((e) => e.f === 1); // Q4 (order 4)
  assert.ok(q4 && q4.kind === 'spike');

  // Sweep azimuths where Q4 turns behind the equator (-0.15 down to -0.75) while still sticking out past the limb
  let testedBackLimb = 0;
  for (let deg = 0; deg < 360; deg += 10) {
    const az = (deg * Math.PI) / 180;
    const ctx = makeCamera(P, az, HOME_EYE.el);
    const toEye = sub3(ctx.cam.eye, ball.c);
    const l = Math.hypot(toEye[0], toEye[1], toEye[2]);
    const facing = dot3(q4.dir, [toEye[0] / l, toEye[1] / l, toEye[2] / l]);
    if (facing < -0.36 && facing > -0.76) {
      testedBackLimb++;
      const tipPx = ctx.project(q4.tip);
      assert.ok(tipPx, `Q4 tip projects at az=${deg}`);
      const hit = pickFeature(tipPx.x, tipPx.y, { pose: P, ...ctx });
      assert.equal(hit && hit.key, q4.key, `Q4 picked at az=${deg} deg (facing=${facing.toFixed(3)})`);
      // Forgiving touch hit slightly off the tip (18 px outward along screen direction from center)
      const cPx = ctx.project(ball.c);
      const dx = tipPx.x - cPx.x, dy = tipPx.y - cPx.y, dl = Math.hypot(dx, dy) || 1;
      const touchHit = pickFeature(tipPx.x + (dx / dl) * 18, tipPx.y + (dy / dl) * 18, { pose: P, ...ctx, touch: true });
      assert.equal(touchHit && touchHit.key, q4.key, `Q4 touch-picked 18px past tip at az=${deg} deg`);
    }
  }
  assert.ok(testedBackLimb >= 6, `covered ${testedBackLimb} back-limb angles where old -0.35 cutoff failed`);

  // When Q4 is straight behind the center of the ball (facing < -0.92), geometry hit alone is rejected
  const backAz = Math.atan2(-q4.dir[0], q4.dir[1]); // approximate opposite
  // Compute exact az/el putting eye opposite q4.dir = [-0.866, 0, 0.5] -> eye along [+0.866, 0, -0.5]
  // viewOf(az, el) has e = [-sin(az)*cos(el), cos(az)*cos(el), sin(el)]
  const oppAz = -Math.PI / 2, oppEl = -Math.PI / 6; // e = [+0.866, 0, -0.5] = -q4.dir
  const oppCtx = makeCamera(P, oppAz, oppEl);
  const toEyeOpp = sub3(oppCtx.cam.eye, ball.c);
  const lOpp = Math.hypot(...toEyeOpp);
  const oppFacing = dot3(q4.dir, toEyeOpp.map((v) => v / lOpp));
  assert.ok(oppFacing < -0.95, `Q4 is directly behind ball (${oppFacing.toFixed(3)})`);
  const oppTip = oppCtx.project(q4.tip);
  const oppHit = pickFeature(oppTip.x, oppTip.y, { pose: P, ...oppCtx });
  assert.notEqual(oppHit && oppHit.key, q4.key, 'hidden spike dead-center behind ball is not falsely picked without a label');
});

test('642 clickable 3D feature labels: clicking P6, Q4, or R2 label text selects the exact feature at all angles', () => {
  const m = makeModel(parseSignature('642'));
  const view = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) };
  const P = pose(build(view), view);
  const ball = P.pieces[0];
  const off = 0.2 * P.radius * 0.16 + 0.13; // gl3-names.js, how far a name stands off

  for (let deg = 0; deg < 360; deg += 20) {
    const az = (deg * Math.PI) / 180;
    const ctx = makeCamera(P, az, HOME_EYE.el);
    const toEye = sub3(ctx.cam.eye, ball.c);
    const l = Math.hypot(...toEye);
    const fn = toEye.map((v) => v / l);
    const labelBoxes = ball.ends.map((e) => {
      const lp = [e.tip[0] + e.dir[0] * off, e.tip[1] + e.dir[1] * off, e.tip[2] + e.dir[2] * off];
      const q = ctx.project(lp);
      const facing = dot3(e.dir, fn);
      return {
        key: e.key, end: e,
        left: q.x - 16, right: q.x + 16, top: q.y - 9, bottom: q.y + 9,
        depth: q.w, away: facing < -0.25,
      };
    });
    for (const lb of labelBoxes) {
      const cx = (lb.left + lb.right) / 2, cy = (lb.top + lb.bottom) / 2;
      // Only assert unambiguous label clicks where no OTHER feature's front spike/label sits directly on top
      const otherCloser = labelBoxes.some((o) => o !== lb && o.depth < lb.depth && cx >= o.left - 18 && cx <= o.right + 18 && cy >= o.top - 18 && cy <= o.bottom + 18);
      if (otherCloser) continue;
      const hit = pickFeature(cx, cy, { pose: P, ...ctx, labelBoxes });
      assert.equal(hit && hit.key, lb.key, `clicking label ${lb.key} at az=${deg} deg selects ${lb.key}`);
    }
  }
});

test('ooo and handle surfaces (o2..ooooooo) Unfold transition: smooth 3D morph, zero cuff gap, zero camera jump, preserves fade invariants', () => {
  for (const sig of ['o2', 'o3', 'o33', 'o2222', 'oo', 'oo3', 'ooo', 'oooo', 'ooooooo']) {
    const m = makeModel(parseSignature(sig));
    const view = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) };
    const fig = { pose: pose(build(view), view), feats: featuresOf(m) };
    const sc = buildUnfold(hypUnfoldKey(sigOf(m)));
    const pl = placeOnFigure(sc, fig);
    assert.ok(pl, `${sig}: placeOnFigure succeeds`);
    assert.equal(pl.kind, 'fade', `${sig}: preserves kind=fade contract`);
    assert.ok(Array.isArray(pl.sets) && pl.sets.length >= 2, `${sig}: has 3D morph start sets`);
    assert.equal(leadSecondsOf(pl), LEAD_SECONDS, `${sig}: uses smooth LEAD_SECONDS=${LEAD_SECONDS} s`);

    // Cross-fade happens while shape === 0 (identical 3D figure, zero double-vision ghosting), then morphs smoothly
    const l0 = leadLook(pl, 0), lEarly = leadLook(pl, 0.2), lMid = leadLook(pl, 0.5), lEnd = leadLook(pl, 1);
    assert.deepEqual(l0, { shape: 0, guest: 0, page: 1, tone: 0 }, `${sig}: starts cleanly on page figure`);
    assert.equal(lEarly.shape, 0, `${sig}: shape stays fixed on page figure while guest fades in`);
    assert.ok(lEarly.guest > 0.5 && lMid.shape > 0.1 && lMid.shape < 0.9 && lMid.page === 0, `${sig}: morphs after handover`);
    assert.deepEqual(lEnd, { shape: 1, guest: 1, page: 0, tone: 1 }, `${sig}: lands on closed Unfold surface`);

    // At w = 0, every morphed point stays inside the page's home frame (zero camera jump on open)
    mapLead(sc, pl, 0);
    const f0 = frameFor(pl, sc.pos, sc.n, 1);
    assert.ok(Math.abs(f0.r - pl.home.r) < 1e-9 && dist3(f0.c, pl.home.c) < 1e-9, `${sig}: exact home frame at w=0`);

    // Check cuff continuity at w = 0 (partner cuff seams meet with zero gap on the figure's handle waists)
    const D = handleWorld(sc.id).D;
    let cuffGap = 0;
    for (const E of sc.edges) {
      if (D.edges[E.edge].type !== 'cuff') continue;
      const P2 = sc.edges.find((x) => x.edge === D.edges[E.edge].partner);
      const len = E.out.length / 3;
      for (let i = 0; i < len; i++) {
        const j = len - 1 - i;
        cuffGap = Math.max(cuffGap, Math.hypot(E.out[3 * i] - P2.out[3 * j], E.out[3 * i + 1] - P2.out[3 * j + 1], E.out[3 * i + 2] - P2.out[3 * j + 2]));
      }
    }
    assert.ok(cuffGap < 1e-5, `${sig}: cuff seams meet tightly at w=0 (gap=${cuffGap})`);

    // Sweep entire first leg w = 0..1: smooth camera frame, low/zero triangle flips, lands bit-exact on mapUnfold(sc, 1)
    const L = layoutOf(sc, leadSecondsOf(pl)), a = L.lay.a;
    let maxStep = 0, prevF = f0;
    const ROOM = 1.16, smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
    for (let i = 1; i <= 40; i++) {
      const j = (i / 40) * a * L.lam;
      const st = stateWithLead(L, j);
      mapLead(sc, pl, st.w);
      assert.equal(sc.nonFinite, 0, `${sig}: finite at w=${st.w}`);
      const f = frameFor(pl, sc.pos, sc.n, 1 + (ROOM - 1) * smooth(st.w));
      maxStep = Math.max(maxStep, Math.abs(Math.log(f.r / prevF.r)), dist3(f.c, prevF.c) / prevF.r);
      prevF = f;
    }
    assert.ok(maxStep < 0.01, `${sig}: smooth camera along first leg (maxStep=${maxStep})`);

    // Zero triangle inversions on ooo (and < 0.1% across all handle surfaces)
    const tri = sc.M.tri, nT = tri.length / 3;
    const normsAt = (w) => {
      mapLead(sc, pl, w);
      const out = new Float64Array(3 * nT), P3 = sc.pos;
      for (let t = 0; t < nT; t++) {
        const ia = 3 * tri[3 * t], ib = 3 * tri[3 * t + 1], ic = 3 * tri[3 * t + 2];
        const n = cross3([P3[ib] - P3[ia], P3[ib + 1] - P3[ia + 1], P3[ib + 2] - P3[ia + 2]], [P3[ic] - P3[ia], P3[ic + 1] - P3[ia + 1], P3[ic + 2] - P3[ia + 2]]);
        out[3 * t] = n[0]; out[3 * t + 1] = n[1]; out[3 * t + 2] = n[2];
      }
      return out;
    };
    let lastN = normsAt(0), flips = 0;
    for (let i = 1; i <= 10; i++) {
      const curN = normsAt(0.22 + (0.78 * i) / 10);
      for (let t = 0; t < nT; t++) if (lastN[3 * t] * curN[3 * t] + lastN[3 * t + 1] * curN[3 * t + 1] + lastN[3 * t + 2] * curN[3 * t + 2] < 0) flips++;
      lastN = curN;
    }
    if (sig === 'ooo' || sig === 'oo' || sig === 'oooo' || sig === 'ooooooo') {
      assert.equal(flips, 0, `${sig}: zero triangle flips during 3D morph (${flips})`);
    } else {
      assert.ok(flips / (nT * 10) < 0.001, `${sig}: negligible triangle flips (${flips}/${nT * 10})`);
    }

    mapLead(sc, pl, 1);
    const atEnd = Float32Array.from(sc.pos);
    mapUnfold(sc, 1);
    let diff = 0;
    for (let k = 0; k < atEnd.length; k++) diff = Math.max(diff, Math.abs(atEnd[k] - sc.pos[k]));
    assert.ok(diff < 1e-6, `${sig}: morph lands identically on closed Unfold surface (diff=${diff})`);
  }

  // Fallback: handleLeadSets returns null cleanly on mismatched / null input
  assert.equal(handleLeadSets(null, null, null), null);
});

test('short touch flick (2-3 pointermove samples without duplicate point) yields full inertial coast', () => {
  const shortFlick = [
    { x: 200, y: 300, s: 1000 },
    { x: 228, y: 300, s: 1016 },
    { x: 264, y: 300, s: 1032 },
  ];
  const fv = flingVelocity(shortFlick, 1044);
  assert.ok(fv && fv.vx > 1.5, `short touch flick yields strong velocity (${fv && fv.vx})`);
  const sp = createSpinStepper({ tau: SPIN_TAU, turn: SPIN_TURN });
  sp.start(fv.vx, fv.vy, SPIN_TURN);
  let q = [0, 0, 0, 1];
  const q0 = q;
  for (let i = 1; i <= 10; i++) q = sp.applyTo(q, 1044 + i * 16.67, 16.67).q;
  assert.ok(qangle(q0, q) > 1.0, `coasts substantially after pointerup (${qangle(q0, q).toFixed(2)} rad in 167 ms)`);
});
