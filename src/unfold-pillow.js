// Printed unfolding mesh for the four flat spherical-topology pillows
// (632, 442, 333, 2222). Wraps the live Pattern tile smoothly around
// the 3D spiky ball, unfolds via hinge folding, and replicates out to
// the saved Pattern camera. Pure: no DOM, no WebGL.
import { buildUnfold, mapUnfold } from './unfold.js';
import { placeOnFigure } from './unfold-figure.js';
import { clamp01 } from './unfold-scene.js';
import { whole } from './in-steps.js';
import { smooth, smoother } from './vendor/zipper/geo/vec.js';
import { featuresOf, piecesOf } from './model.js';
import { modelOfEuclid } from './euclid-model.js';
import { modelOf, AREA } from './flat.js';
import { build } from './figure-layout.js';
import { pose } from './figure.js';
import { axesOf, viewOf } from './turn.js';
import { replicationPlan, copyState } from './vendor/folding/replicate.js';

const MORPH_T = 0.68;
const LANDED = 0.8;
const FLAT_FIT = 0.82;
const SPREAD_RATIO = 0.38;
const START = viewOf(0, 0);
const { r: R0, u: U0, e: E0 } = axesOf(START);

const dot3 = (ax, ay, az, v) => ax * v[0] + ay * v[1] + az * v[2];
const wrapPi = (a) => {
  let x = (a + Math.PI) % (2 * Math.PI);
  if (x < 0) x += 2 * Math.PI;
  return x - Math.PI;
};

// Pair vertices within 1e-4 so the closed ball shares smooth normals
// and leaves zero hairline cracks along cut edges.
function closedSeams(pos) {
  const n = pos.length / 3, near = 2e-4, buckets = new Map(), seams = [];
  // (the points by their cell, a thousandth wide: of the cells about a point's own, those that a pair can reach into)
  const cellOf = (v) => Math.round(v * 1e3), keyOf = (gx, gy, gz) => (gx * 4096 + gy) * 4096 + gz;
  for (let i = 0; i < n; i++) {
    const x = pos[3 * i], y = pos[3 * i + 1], z = pos[3 * i + 2];
    for (let gx = cellOf(x - near); gx <= cellOf(x + near); gx++) {
      for (let gy = cellOf(y - near); gy <= cellOf(y + near); gy++) {
        for (let gz = cellOf(z - near); gz <= cellOf(z + near); gz++) {
          for (const j of buckets.get(keyOf(gx, gy, gz)) || []) {
            const ux = pos[3 * j] - x, uy = pos[3 * j + 1] - y, uz = pos[3 * j + 2] - z;
            if (ux * ux + uy * uy + uz * uz < 1e-8) seams.push([j, i]);
          }
        }
      }
    }
    const key = keyOf(cellOf(x), cellOf(y), cellOf(z)), list = buckets.get(key);
    if (list) list.push(i); else buckets.set(key, [i]);
  }
  return seams;
}

function snapSeams(pos, seams) {
  for (let s = 0; s < seams.length; s++) {
    const a = seams[s][0] * 3, b = seams[s][1] * 3;
    const mx = 0.5 * (pos[a] + pos[b]), my = 0.5 * (pos[a + 1] + pos[b + 1]), mz = 0.5 * (pos[a + 2] + pos[b + 2]);
    pos[a] = pos[b] = mx;
    pos[a + 1] = pos[b + 1] = my;
    pos[a + 2] = pos[b + 2] = mz;
  }
}

function computeNormals(pos, tri, seams, out, seamBlend) {
  out.fill(0);
  for (let i = 0; i < tri.length; i += 3) {
    const a = tri[i] * 3, b = tri[i + 1] * 3, c = tri[i + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    out[a] += nx; out[a + 1] += ny; out[a + 2] += nz;
    out[b] += nx; out[b + 1] += ny; out[b + 2] += nz;
    out[c] += nx; out[c + 1] += ny; out[c + 2] += nz;
  }
  if (seamBlend > 0 && seams.length) {
    const raw = new Float32Array(out);
    for (let s = 0; s < seams.length; s++) {
      const a = seams[s][0] * 3, b = seams[s][1] * 3;
      out[a] += seamBlend * raw[b];
      out[a + 1] += seamBlend * raw[b + 1];
      out[a + 2] += seamBlend * raw[b + 2];
      out[b] += seamBlend * raw[a];
      out[b + 1] += seamBlend * raw[a + 1];
      out[b + 2] += seamBlend * raw[a + 2];
    }
  }
  for (let i = 0; i < out.length; i += 3) {
    const l = Math.hypot(out[i], out[i + 1], out[i + 2]);
    if (l > 1e-12) {
      out[i] /= l; out[i + 1] /= l; out[i + 2] /= l;
    } else {
      out[i] = 0; out[i + 1] = 0; out[i + 2] = 1;
    }
  }
}

// Conjugate a Folding 2D affine motion A by linear map M (Folding -> Pattern).
function conjugateCopy(M, mInv, A) {
  const [m00, m01, m10, m11] = M;
  const [i00, i01, i10, i11] = mInv;
  const t00 = A.a * i00 + A.b * i10, t01 = A.a * i01 + A.b * i11;
  const t10 = A.c * i00 + A.d * i10, t11 = A.c * i01 + A.d * i11;
  return [
    m00 * t00 + m01 * t10, m00 * t01 + m01 * t11, m00 * A.tx + m01 * A.ty,
    m10 * t00 + m11 * t10, m10 * t01 + m11 * t11, m10 * A.tx + m11 * A.ty,
    0, 0, 1,
  ];
}

function buildFlatPolygon(domain, patMat) {
  const outline = domain.outline(1e9);
  const pts = [];
  for (const seg of outline) {
    const arr = seg.pts;
    for (let k = 0; k < arr.length - 2; k += 2) pts.push(arr[k], arr[k + 1]);
  }
  const n = pts.length >> 1;
  const uv = new Float32Array(n * 2);
  const [m00, m01, m10, m11] = patMat;
  for (let i = 0; i < n; i++) {
    const fx = pts[2 * i], fy = pts[2 * i + 1];
    uv[2 * i] = m00 * fx + m01 * fy;
    uv[2 * i + 1] = m10 * fx + m11 * fy;
  }
  const tri = new Uint16Array(Math.max(0, n - 2) * 3);
  for (let i = 1; i < n - 1; i++) {
    const k = (i - 1) * 3;
    tri[k] = 0; tri[k + 1] = i; tri[k + 2] = i + 1;
  }
  return { uv, tri };
}

const bodies = new Map(), pillowKey = (model) => (model.euclid ? model.st.key : '2222');
/** The closed ball, the pillow and the flat tile of one of the four, in the picture's own frame. No slider changes them, and they are made once, in steps. */
export function* pillowBody(model) {
  const key = pillowKey(model);
  if (bodies.has(key)) return bodies.get(key);
  yield;
  const figView = key === '2222'
    ? { orders: [2, 2, 2, 2], pieces: [{ ends: [0, 1, 2, 3].map((f) => ({ f })) }], cuts: [] }
    : { orders: model.st.orders.slice(), pieces: piecesOf(model), cuts: [] };
  const figPose = pose(build(figView), figView);
  const scene = buildUnfold(key, { bare: true });
  yield;
  const place = placeOnFigure(scene, { pose: figPose, feats: featuresOf(model) });
  yield;
  const { M } = scene;
  // The sheet stands the other way about in depth: the middle of the tile is the back of the closed pillow, its flaps meet at the front and open toward the
  // eye, and the tile is seen from within, as a hyperbolic pillow's always was. His note of Sun 20 Dec 2026, 20:16, at 2222: "make sure the things unfold
  // from the front so it's easier to see this way", and his yes of Wed 23 Dec. The tile lies in the picture as it did, with no turn more; what it costs is that
  // the closed pillow wears the print's mirror image. (depth, below; and the triangles run the other way, so that their front stays the outside.)
  const tri = Uint16Array.from(M.tri);
  for (let i = 0; i < tri.length; i += 3) { const b = tri[i + 1]; tri[i + 1] = tri[i + 2]; tri[i + 2] = b; }
  const n = M.xy.length / 2;

  // Map Folding coordinates -> world with fz negated so outside normals face out (gl_FrontFacing).
  const rawFrom = place.sets[0].from;
  const rawTo = place.sets[0].to;
  const worldFrom = new Float32Array(n * 3);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const w = place.toWorld([rawFrom[3 * i], rawFrom[3 * i + 1], -rawFrom[3 * i + 2]]);
    worldFrom[3 * i] = w[0]; worldFrom[3 * i + 1] = w[1]; worldFrom[3 * i + 2] = w[2];
    if (w[0] < x0) x0 = w[0]; if (w[0] > x1) x1 = w[0];
    if (w[2] < z0) z0 = w[2]; if (w[2] > z1) z1 = w[2];
  }
  const cxW = 0.5 * (x0 + x1), czW = 0.5 * (z0 + z1);
  let ballR = 0;
  for (let i = 0; i < n; i++) {
    const r = Math.hypot(worldFrom[3 * i] - cxW, worldFrom[3 * i + 1], worldFrom[3 * i + 2] - czW);
    if (r > ballR) ballR = r;
  }
  if (!(ballR > 1e-9)) ballR = 1;

  const toLocal = (fx, fy, fz, out, idx) => {
    const w = place.toWorld([fx, fy, -fz]);
    const dx = w[0] - cxW, dy = w[1], dz = w[2] - czW;
    out[idx] = dot3(dx, dy, dz, R0) / ballR;
    out[idx + 1] = dot3(dx, dy, dz, U0) / ballR;
    out[idx + 2] = -dot3(dx, dy, dz, E0) / ballR;
  };

  const ballPos = new Float32Array(n * 3);
  const pillowPos = new Float32Array(n * 3);
  const flatUnfoldPos = new Float32Array(n * 3);
  let fx0 = Infinity, fx1 = -Infinity, fy0 = Infinity, fy1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const k = 3 * i;
    ballPos[k] = dot3(worldFrom[k] - cxW, worldFrom[k + 1], worldFrom[k + 2] - czW, R0) / ballR;
    ballPos[k + 1] = dot3(worldFrom[k] - cxW, worldFrom[k + 1], worldFrom[k + 2] - czW, U0) / ballR;
    ballPos[k + 2] = -dot3(worldFrom[k] - cxW, worldFrom[k + 1], worldFrom[k + 2] - czW, E0) / ballR;
    toLocal(rawTo[k], rawTo[k + 1], rawTo[k + 2], pillowPos, k);
    toLocal(M.xy[2 * i], M.xy[2 * i + 1], 0, flatUnfoldPos, k);
    if (flatUnfoldPos[k] < fx0) fx0 = flatUnfoldPos[k];
    if (flatUnfoldPos[k] > fx1) fx1 = flatUnfoldPos[k];
    if (flatUnfoldPos[k + 1] < fy0) fy0 = flatUnfoldPos[k + 1];
    if (flatUnfoldPos[k + 1] > fy1) fy1 = flatUnfoldPos[k + 1];
  }
  const seams = closedSeams(ballPos);
  snapSeams(ballPos, seams);
  const rawMidX = 0.5 * (fx0 + fx1), rawMidY = 0.5 * (fy0 + fy1);
  const rawScale = FLAT_FIT / Math.max(0.5 * (fx1 - fx0), 0.5 * (fy1 - fy0));
  const body = { scene, tri, n, toLocal, ballPos, pillowPos, flatUnfoldPos, seams, rawMidX, rawMidY, rawScale, turn: place.turn };
  bodies.set(key, body);
  return body;
}

/**
 * Build the printed unfolding mesh, tiling copies, and camera for 632, 442, 333, or 2222. near(V, motions, middle, stand): the copy of
 * the tile in the pattern's view V to open onto (printed-unfold.js, nearestFlat); without it the tile's own.
 */
export function createPillow(model, near = (V) => V) {
  const key = pillowKey(model), view = model.st.view;
  const { scene, tri, n, toLocal, ballPos, pillowPos, flatUnfoldPos, seams, rawMidX, rawMidY, rawScale, turn: ang0 } = whole(pillowBody(model)), { M } = scene;

  // Pattern transform M_pat (Folding xy -> Pattern xy).
  const fm = key === '2222' ? modelOf(model.st) : modelOfEuclid(model.st);
  let patMat;
  if (key === '2222') {
    const L = model.st.len, tw = model.st.tw || 0, h = AREA / L;
    patMat = [L / 1.3, 2 * tw * L, 0, 2 * h];
  } else {
    const a = Math.hypot(fm.v1[0], fm.v1[1]);
    patMat = [a, 0, 0, a];
  }
  const detPat = patMat[0] * patMat[3] - patMat[1] * patMat[2];
  const patInv = [patMat[3] / detPat, -patMat[1] / detPat, -patMat[2] / detPat, patMat[0] / detPat];

  const uv = new Float32Array(n * 2);
  const c0 = Math.cos(ang0), s0 = Math.sin(ang0);
  let rx0 = Infinity, rx1 = -Infinity, ry0 = Infinity, ry1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const ux = patMat[0] * M.xy[2 * i] + patMat[1] * M.xy[2 * i + 1];
    const uy = patMat[2] * M.xy[2 * i] + patMat[3] * M.xy[2 * i + 1];
    uv[2 * i] = ux; uv[2 * i + 1] = uy;
    const rx = c0 * ux - s0 * uy, ry = s0 * ux + c0 * uy;
    if (rx < rx0) rx0 = rx; if (rx > rx1) rx1 = rx;
    if (ry < ry0) ry0 = ry; if (ry > ry1) ry1 = ry;
  }
  const rmx = 0.5 * (rx0 + rx1), rmy = 0.5 * (ry0 + ry1);
  const uvC = [c0 * rmx + s0 * rmy, -s0 * rmx + c0 * rmy];
  const fit = FLAT_FIT / Math.max(0.5 * (rx1 - rx0), 0.5 * (ry1 - ry0));
  const spread = SPREAD_RATIO * fit;

  const a0 = fit * c0, b0 = -fit * s0, c0m = fit * s0, d0m = fit * c0;
  const tx0 = -(a0 * uvC[0] + b0 * uvC[1]), ty0 = -(c0m * uvC[0] + d0m * uvC[1]);

  const flatPos = new Float32Array(n * 3);
  const deltaXY = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const ux = uv[2 * i], uy = uv[2 * i + 1];
    const px = a0 * ux + b0 * uy + tx0, py = c0m * ux + d0m * uy + ty0;
    flatPos[3 * i] = px; flatPos[3 * i + 1] = py; flatPos[3 * i + 2] = 0;
    const sx = (flatUnfoldPos[3 * i] - rawMidX) * rawScale;
    const sy = (flatUnfoldPos[3 * i + 1] - rawMidY) * rawScale;
    deltaXY[2 * i] = px - sx;
    deltaXY[2 * i + 1] = py - sy;
  }

  // Replicate fundamental domain across the full viewport at tile = LANDED.
  let foldX0 = Infinity, foldX1 = -Infinity, foldY0 = Infinity, foldY1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = M.xy[2 * i], y = M.xy[2 * i + 1];
    if (x < foldX0) foldX0 = x; if (x > foldX1) foldX1 = x;
    if (y < foldY0) foldY0 = y; if (y > foldY1) foldY1 = y;
  }
  const seedX = 0.5 * (foldX0 + foldX1), seedY = 0.5 * (foldY0 + foldY1);
  const foldHalf = Math.max(0.5 * (foldX1 - foldX0), 0.5 * (foldY1 - foldY0));
  // Bound the Folding-space preimage of the disc of radius 3.6 in spread screen coordinates: the window, at whatever angle the tile lies.
  const hwFold = 3.6 / spread * Math.hypot(patInv[0], patInv[1]), hhFold = 3.6 / spread * Math.hypot(patInv[2], patInv[3]);
  const plan = replicationPlan(scene.group, scene.domain, {
    seedA: [seedX, seedY],
    reach: foldHalf * 2.5,
    region: { cx: seedX, cy: seedY, hw: hwFold + foldHalf, hh: hhFold + foldHalf },
    window: { cx: seedX, cy: seedY, hw: (hwFold + foldHalf) * 0.75, hh: (hhFold + foldHalf) * 0.75 },
  });
  const rest = plan.copies.map((c) => conjugateCopy(patMat, patInv, c.g));
  const copies = {
    count: plan.copies.length,
    at(index, tile) {
      const c = plan.copies[index];
      if (!c) return null;
      const time = (tile / LANDED) * plan.landed;
      if (!index || time >= c.t1) return rest[index];
      if (!(time > c.t0)) return null;
      return conjugateCopy(patMat, patInv, copyState(plan, c, time).A);
    },
  };

  const flat = buildFlatPolygon(scene.domain, patMat);

  const pos = new Float32Array(n * 3);
  const norm = new Float32Array(n * 3);
  const out = { pos, norm, uv, tri };
  let lastT = -1;
  const mesh = {
    at(t) {
      t = clamp01(t);
      if (t === lastT) return out;
      lastT = t;
      if (t >= MORPH_T) {
        const u = smooth((t - MORPH_T) / (1 - MORPH_T));
        for (let i = 0; i < pos.length; i++) pos[i] = pillowPos[i] + (ballPos[i] - pillowPos[i]) * u;
        computeNormals(pos, tri, seams, norm, u);
      } else {
        const u = t / MORPH_T;
        const s = smooth(u);
        const { pos: mPos } = mapUnfold(scene, u);
        const mixX = rawMidX * (1 - s);
        const mixY = rawMidY * (1 - s);
        const mixScale = rawScale + (1 - rawScale) * s;
        const morph2d = 1 - smooth(u / 0.6);
        for (let i = 0; i < n; i++) {
          const k = 3 * i;
          toLocal(mPos[k], mPos[k + 1], mPos[k + 2], pos, k);
          pos[k] = (pos[k] - mixX) * mixScale + deltaXY[2 * i] * morph2d;
          pos[k + 1] = (pos[k + 1] - mixY) * mixScale + deltaXY[2 * i + 1] * morph2d;
          pos[k + 2] = pos[k + 2] * mixScale;
        }
        computeNormals(pos, tri, seams, norm, 0);
      }
      return out;
    },
  };

  // The tile opens turned as it will lie in the pattern, at the copy of itself that `near` finds (printed-unfold.js).
  const own = near(view, rest, uvC, ang0);
  const flip = own[0] * own[4] - own[1] * own[3] < 0 ? -1 : 1;
  const turn = wrapPi(Math.atan2(own[3], own[0]) - ang0), ang = ang0 + turn;
  const tx1 = own[0] * uvC[0] + own[1] * uvC[1] + own[2];
  const ty1 = own[3] * uvC[0] + own[4] * uvC[1] + own[5];

  function camera(tile) {
    if (tile >= 1) return own;
    const u = smoother(tile / LANDED), v = smoother((tile - LANDED) / (1 - LANDED));
    const scale = fit * Math.pow(spread / fit, u) * Math.pow(1 / spread, v);
    const ca = scale * Math.cos(ang), sa = scale * Math.sin(ang);
    const a = ca, b = -flip * sa, c = sa, d = flip * ca;
    return [a, b, v * tx1 - (a * uvC[0] + b * uvC[1]),
      c, d, v * ty1 - (c * uvC[0] + d * uvC[1]), 0, 0, 1];
  }

  return { mesh, copies, flat, camera, start: START, view: own, turn, within: true };
}
