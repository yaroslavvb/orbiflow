// A spherical cross-cap ×, or n× with a cone opposite the cap. One disc, not a
// kaleidoscope: the ends of each diameter are the SAME point of the closed surface.
// Cut that seam, open the disc to a hemisphere, then slit a meridian and unroll
// the cone to its sector. The two halves of the rim run in the SAME direction.
// Sat 12 Dec 2026, 17:38, on × in Peirce with Clocks.

import { crosscapPoint, CROSSCAP_ANGLE_POWER, cross, safeNorm } from './gl3-mesh.js';
import { defaultSphere } from './sphere.js';
import { ballReach } from './unfold-lead.js';
import { smooth } from './unfold-handle.js';

const PI = Math.PI, HALF = PI / 2;
export const MERIDIAN_CUT = 0.34;
const tiltOf = (n) => n === 1 ? -0.95 : 0.56;

// r runs from the cone (a regular pole for ×) to the rim. a runs once round
// the *uncut* disc. Do not lose the two banks of the cut at a = ±π.
function point(n, r, a) {
  const s = Math.sin(r * HALF);
  return [s * Math.cos(a / n), s * Math.sin(a / n), Math.cos(r * HALF)];
}

function meshOf(n, rows, cols) {
  const count = 1 + rows * (cols + 1), X = new Float64Array(3 * count), uv = new Float32Array(2 * count);
  const tri = new Uint32Array(3 * cols * (2 * rows - 1));
  X[2] = 1;
  for (let i = 1, v = 1, k = 0; i <= rows; i++) for (let j = 0; j <= cols; j++, v++) {
    const p = point(n, i / rows, PI * (2 * j / cols - 1));
    X.set(p, 3 * v);
    uv[2 * v] = p[0] / (1 + p[2]); uv[2 * v + 1] = p[1] / (1 + p[2]);
    if (!j) continue;
    const b = v - cols - 1;
    tri[k++] = i === 1 ? 0 : b - 1; tri[k++] = v - 1; tri[k++] = v;
    if (i > 1) { tri[k++] = b - 1; tri[k++] = v; tri[k++] = b; }
  }
  return { X, uv, tri, rows, cols, n: count, piece: new Int32Array(count) };
}

function linesOf(n) {
  const rims = [];
  const edge = (g, cls, k, at) => {
    const X = new Float64Array(3 * (k + 1));
    for (let i = 0; i <= k; i++) X.set(at(i / k), 3 * i);
    rims.push({ edge: rims.length, piece: 0, kind: 'seam', g, cls, X });
  };
  // Two colours distinguish consecutive arcs. Each has its twin half a turn away.
  for (let i = 0; i < 4; i++) edge(i < 2 ? 2 * n - 1 : 1, i % 2 ? 1 : 4, 48, (s) => point(n, 1, HALF * (i + s - 2)));
  if (n > 1) {
    edge(2 * n - 2, 2, 48, (s) => point(n, s, -PI));
    edge(2, 2, 48, (s) => point(n, s, PI));
  }
  return { rims, gs: [...new Set(rims.map((e) => e.g))], creases: [] };
}

// In the closed disc its rim visits a small oval twice (angle 2a). The first
// leg draws it out of the figure's pinched seam. Only then separate opposite
// points. The meridian stays shut until the hemisphere has opened.
function foldOf(n, mesh) {
  const { rows, cols } = mesh;
  const ca = new Float64Array(cols + 1), sa = new Float64Array(cols + 1);
  const arc = new Float64Array(cols + 1), deep = new Float64Array(cols + 1);
  for (let j = 0; j <= cols; j++) {
    const a = PI * (2 * j / cols - 1);
    arc[j] = Math.sin(2 * a); deep[j] = Math.cos(2 * a);
  }
  let last = NaN, span, width, c, s, zip;
  function set(t) {
    if (t === last) return;
    last = t;
    const cut = n === 1 ? 0 : MERIDIAN_CUT;
    zip = smooth((t - cut) / (1 - cut));
    span = (1 + zip) * HALF;
    width = n === 1 ? 1 : 1 / n + (1 - 1 / n) * smooth(t / cut);
    const tilt = n === 1 ? -tiltOf(n) * smooth(t) : -(tiltOf(n) + 0.42) * smooth(t / cut) + 0.42 * zip;
    c = Math.cos(tilt); s = Math.sin(tilt);
  }
  function put(x, y, z, out, k) {
    out[k] = c * x + s * z; out[k + 1] = y; out[k + 2] = c * z - s * x - 1;
    return out;
  }
  const cleft = (r) => zip * smooth((r - 0.72) / 0.28);
  function place(r, a, out, k) {
    const h = cleft(r), d = Math.sin(span * r);
    return put(d * Math.cos(width * a), d * Math.sin(width * a) + 0.23 * h * Math.sin(2 * a),
      Math.cos(span * r) + h * (0.24 * Math.cos(2 * a) - 0.17), out, k);
  }
  return {
    still: false, duration: n === 1 ? 5 : 7,
    stops: [{ t: 0, label: 'tile' }, ...(n > 1 ? [{ t: MERIDIAN_CUT, label: 'hemisphere' }] : []), { t: 1, label: 'cross-cap' }],
    heightOf: () => 0,
    // One arrow per arc, at the same position on its mate. Across a
    // hemisphere's lip, keep the barbs in the plane of its opening so
    // they read from above. On a sector follow the last meridian.
    arrows(t, edges) {
      set(t);
      const size = Math.min(0.12, width * 0.36), q = [0, 0, 0];
      for (let i = 0; i < 4; i++) {
        const e = edges[i], a = (i - (n === 1 ? 1.35 : 1.5)) * HALF, b = a - size / width;
        e.arrow ||= new Float32Array(9);
        e.arrowAlpha = smooth((0.92 - zip) / 0.3);
        place(1, a, e.arrow, 3);
        place(1, b, q, 0);
        if (n === 1) {
          const u = size * 0.65 * Math.cos(b);
          e.arrow[0] = q[0] - c * u; e.arrow[1] = q[1] - size * 0.65 * Math.sin(b); e.arrow[2] = q[2] + s * u;
        } else place(1 - 0.65 * size / span, b, e.arrow, 0);
        for (let k = 0; k < 3; k++) e.arrow[6 + k] = 2 * q[k] - e.arrow[k];
      }
    },
    poser(t) {
      set(t);
      return (p, piece, h, out = [0, 0, 0], k = 0) => place(Math.acos(p[2]) / HALF, n * Math.atan2(p[1], p[0]), out, k);
    },
    fill(t, pos) {
      set(t);
      put(0, 0, 1, pos, 0);
      for (let j = 0; j <= cols; j++) {
        const a = width * PI * (2 * j / cols - 1);
        ca[j] = Math.cos(a); sa[j] = Math.sin(a);
      }
      for (let i = 1, k = 3; i <= rows; i++) {
        const r = i / rows, d = Math.sin(span * r), z = Math.cos(span * r), h = cleft(r);
        for (let j = 0; j <= cols; j++, k += 3) put(d * ca[j], d * sa[j] + 0.23 * h * arc[j], z + h * (0.24 * deep[j] - 0.17), pos, k);
      }
      return pos;
    },
  };
}

export function projectiveWorld(def) {
  const n = def.cross, order = 2 * n;
  // g rotates by π/n and reverses latitude. g² identifies the meridians.
  // In particular g = −I for ×. Both signs of the twist use the north normal.
  const els = defaultSphere({ cross: 1, orders: n > 1 ? [n] : [], mirrors: [] }).group;
  const G = { els, find: (M) => (order + Math.round(Math.atan2(M[3], M[0]) * n / PI)) % order };
  const K = { orders: [n], verts: [[0, 0, 1]], inradius: Math.min(0.72, Math.asin(Math.sin(0.82) * Math.sin(PI / Math.max(2, n)))) };
  const P = Array.from({ length: 8 }, (_, j) => ({ p: point(n, 1, (j / 4 - 1) * PI) }));
  if (n > 1) P.push({ p: point(n, 1, PI) }, { p: [0, 0, 1] });
  const mesh = meshOf(n, 48, 96), lines = linesOf(n);
  return {
    def, K, G, order, P, area: 2 * PI / n, centre: point(n, 0.5, 0), mesh, lines, pieces: [{ index: 0, depth: 0 }],
    fold: foldOf(n, mesh), features: n === 1 ? [] : [{ kind: 'cone', order: n, label: String(n) }],
    coarse: (step) => meshOf(n, Math.ceil(HALF / step), 4 * Math.ceil(HALF / (n * step))),
  };
}

// Fit the sheet to the *posed* ball. The cap and spike use the very profiles
// the Surface draws. All vertices, seams and the cone travel together.
export function placeProjective(scene, pose, feats, { home, makeXform }) {
  const ball = pose.pieces.length === 1 && pose.pieces[0], ends = ball?.ends;
  const cap = ends?.find((e) => e.kind === 'cross'), spikes = ends?.filter((e) => e.kind === 'spike');
  if (!cap || spikes.length !== scene.cones.length) return null;
  const n = scene.hyp.W.def.cross, atCap = crosscapPoint(ball, cap), reach = ballReach({ R: ball.R, ends: spikes });
  const axis = cap.dir.map((x) => -x), across = safeNorm(cross(axis, cap.front), [1, 0, 0]), front = cross(across, axis);
  const c = Math.cos(tiltOf(n)), s = Math.sin(tiltOf(n)), ax = front.map((x, i) => c * x - s * axis[i]), az = axis.map((x, i) => c * x + s * front[i]);
  const cf = [0, 0, -1], cw = home.c, sc = home.r * 0.79, sim = makeXform(sc, ax, across, cf, cw, az);
  const D = [0, 0, 0], Q = [0, 0, 0];
  function start(x, y, z) {
    const a = n * Math.atan2(y, x), b = PI - 2 * Math.acos(z);
    if (b <= cap.thB) atCap(Math.pow(Math.max(0, b) / cap.thB, 1 / CROSSCAP_ANGLE_POWER), -a, D);
    else {
      const cs = Math.cos(b), sn = Math.sin(b);
      for (let i = 0; i < 3; i++) D[i] = cs * cap.dir[i] + sn * (Math.cos(a) * front[i] + Math.sin(a) * across[i]);
      const h = reach(D);
      for (let i = 0; i < 3; i++) D[i] = ball.c[i] + h * D[i];
    }
    return sim.toFold(D, Q);
  }
  const pair = (arr, X) => {
    const from = new Float32Array(arr.length);
    for (let i = 0; i < arr.length; i += 3) from.set(start(X[i], X[i + 1], X[i + 2]), i);
    return { arr, from, to: Float32Array.from(arr) };
  };
  const sets = [pair(scene.pos, scene.hyp.W.mesh.X)];
  for (const e of scene.edges) sets.push(pair(e.out, e.X));
  for (const p of scene.cones) sets.push(pair(p.p, p.q));
  const match = new Map(spikes.map((e) => [0, e.f]));
  return { ...sim, id: scene.id, kind: 'projective', turn: 0, cf, cw, sc, home, match, err: 0, sets };
}
