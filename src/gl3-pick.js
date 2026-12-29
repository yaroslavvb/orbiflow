// gl3-pick.js — which feature of the figure a tap means, and what of its mesh is there.

import { add3 as add, scale3 as scale, dot3 as dot, cross3 as cross, norm3 as norm } from './gl-math.js';
import { conesOf, funnelSpots } from './rim.js';

/**
 * The way from the eye through the place x, y (css px) of a picture rectW by rectH, by the projection that this was drawn with, for that has where the figure stands in its pane: beside the panel, aside by a hand or by two taps. (Until Mon 28 Dec
 * 2026 it asked the eye for a shift that no eye has, and went through a place so far beside.) `fov`: the angle up and down of an eye that comes without one.
 */
export function rayAt(x, y, cam, rectW, rectH, fov) {
  const nx = (x / Math.max(1, rectW)) * 2 - 1, ny = 1 - (y / Math.max(1, rectH)) * 2, tanH = Math.tan(fov / 2), { P } = cam;
  const [a, b] = P ? [(nx + P[8]) / P[0], (ny + P[9]) / P[5]] : [(nx * tanH * rectW) / Math.max(1, rectH), ny * tanH];
  return norm(add(add(cam.f, scale(cam.r, a)), scale(cam.u, b)));
}

/** So far beside a triangle, in parts of its side, a line of sight meets it yet: one that goes along the seam of two met neither, and what stood behind them was taken for what is seen. */
const SEAM = 1e-6;
/** How far along the way `way` from the eye, in lengths of that, it first meets one of the triangles `corners[0 … n)` (three corners each) of the points `at` (`stride` numbers each, the first three the place), or one of the balls { c, R }. Infinity: none of them */
export function meetsFirst(eye, way, { at, stride, corners, n, balls = [] }) {
  const [ex, ey, ez] = eye, [x, y, z] = way, ww = x * x + y * y + z * z;
  let first = Infinity;
  for (const { c, R } of balls) {
    const ox = ex - c[0], oy = ey - c[1], oz = ez - c[2], b = ox * x + oy * y + oz * z, left = b * b - ww * (ox * ox + oy * oy + oz * oz - R * R), t = (-b - Math.sqrt(Math.max(0, left))) / ww;
    if (left > 0 && t > 0 && t < first) first = t;
  }
  for (let k = 0; k + 2 < n; k += 3) {
    const a = stride * corners[k], b = stride * corners[k + 1], c = stride * corners[k + 2];
    const px = at[a], py = at[a + 1], pz = at[a + 2], ux = at[b] - px, uy = at[b + 1] - py, uz = at[b + 2] - pz, vx = at[c] - px, vy = at[c + 1] - py, vz = at[c + 2] - pz;
    const hx = y * vz - z * vy, hy = z * vx - x * vz, hz = x * vy - y * vx, det = ux * hx + uy * hy + uz * hz;
    if (det === 0) continue;
    const sx = ex - px, sy = ey - py, sz = ez - pz, s = (sx * hx + sy * hy + sz * hz) / det;
    if (!(s >= -SEAM && s <= 1 + SEAM)) continue;
    const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux, r = (x * qx + y * qy + z * qz) / det;
    if (!(r >= -SEAM && s + r <= 1 + SEAM)) continue;
    const t = (vx * qx + vy * qy + vz * qz) / det;
    if (t > 0 && t < first) first = t;
  }
  return first;
}

/**
 * Pure feature picker for 3D Surface stage: tests handle tubes, interior/ball spikes, crosscaps, necks/mirrors/crowns,
 * and visible feature label boxes with silhouette-aware back-limb tolerance and transitive front/proximity ranking.
 */
export function pickFeature(x, y, { pose, cam, rectW, rectH, fov = 0.5, tubeLines = [], project, labelBoxes = [], touch = false } = {}) {
  if (!pose || !cam || typeof project !== 'function') return null;
  const spikeR = touch ? 24 : 18;
  const crossMin = touch ? 24 : 18, crossPad = touch ? 10 : 7;
  const neckMin = touch ? 22 : 16, neckPad = touch ? 10 : 7;
  const tubeMin = touch ? 16 : 12, tubePad = touch ? 6 : 4;
  const labelPad = touch ? 10 : 6;
  const corePx = touch ? 8 : 6, labelCorePx = touch ? 4 : 2;
  const dir = rayAt(x, y, cam, rectW, rectH, fov);
  const hidden = (p, self) => {
    const tp = dot([p[0] - cam.eye[0], p[1] - cam.eye[1], p[2] - cam.eye[2]], dir);
    for (const q of pose.pieces) {
      if (q.id === self || (q.shape && q.shape !== 'ball')) continue;
      const oc = [cam.eye[0] - q.c[0], cam.eye[1] - q.c[1], cam.eye[2] - q.c[2]], b = dot(oc, dir), c2 = dot(oc, oc) - q.R * q.R, disc = b * b - c2;
      if (disc > 0 && -b - Math.sqrt(disc) < tp - 0.05 && -b - Math.sqrt(disc) > 0) return true;
    }
    return false;
  };
  const selfOccluded = (at, p, shrink = 0.90) => {
    if (!p || (p.shape && p.shape !== 'ball')) return false;
    const vx = at[0] - cam.eye[0], vy = at[1] - cam.eye[1], vz = at[2] - cam.eye[2];
    const far = Math.hypot(vx, vy, vz);
    if (!(far > 1e-9)) return false;
    const ux = vx / far, uy = vy / far, uz = vz / far;
    const ocx = cam.eye[0] - p.c[0], ocy = cam.eye[1] - p.c[1], ocz = cam.eye[2] - p.c[2];
    const b = ocx * ux + ocy * uy + ocz * uz;
    const r = p.R * shrink;
    const disc = b * b - (ocx * ocx + ocy * ocy + ocz * ocz - r * r);
    if (disc <= 0) return false;
    const hit = -b - Math.sqrt(disc);
    return hit > 0 && hit < far - 0.02;
  };
  const seg = (a, b) => { const vx = b.x - a.x, vy = b.y - a.y, l2 = vx * vx + vy * vy || 1, t = Math.max(0, Math.min(1, ((x - a.x) * vx + (y - a.y) * vy) / l2)); return Math.hypot(x - a.x - t * vx, y - a.y - t * vy); };
  const turns = (a, b) => (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x), inFace = (a, b, c) => { const p = turns(a, b), q = turns(b, c), r = turns(c, a); return (p >= 0 && q >= 0 && r >= 0) || (p <= 0 && q <= 0 && r <= 0); };
  /** How far off the tap is a round thing of the figure, `wide` from its middle to its rim (0: the tap is on it), and how deep that lies; null past a finger's slack. */
  const onRound = (mid, wide, min, pad) => {
    const a = project(mid), b = project(add(mid, scale(cam.r, wide)));
    if (!a || !b) return null;
    const coreR = Math.hypot(b.x - a.x, b.y - a.y), rawD = Math.hypot(x - a.x, y - a.y);
    return rawD > Math.max(min, coreR + pad) ? null : { dist: Math.max(0, rawD - coreR), depth: a.w };
  };
  let best = null;
  const offer = (key, end, depth, dist, tier) => {
    if (!end) return;
    if (!best) { best = { key, end, depth, dist, tier }; return; }
    if (tier !== best.tier) { if (tier < best.tier) best = { key, end, depth, dist, tier }; return; }
    if (tier <= 1) {
      if (depth < best.depth - 1e-6 || (Math.abs(depth - best.depth) <= 1e-6 && dist < best.dist)) best = { key, end, depth, dist, tier };
    } else if (dist < best.dist - 1e-6 || (Math.abs(dist - best.dist) <= 1e-6 && depth < best.depth)) {
      best = { key, end, depth, dist, tier };
    }
  };
  // an end of a handle: by its half of the tube
  for (const tl of tubeLines || []) {
    const end = pose.byId && pose.byId[tl.piece] && pose.byId[tl.piece].ends.find((q) => q.key === tl.key);
    if (!end) continue;
    for (const q of tl.line) {
      const hit = onRound(q, tl.rho, tubeMin, tubePad);
      if (!hit || hidden(q, -1)) continue;
      offer(tl.key, end, hit.depth, hit.dist, hit.dist <= corePx ? 0 : 2);
    }
  }
  for (const p of pose.pieces) {
    const pieceCones = conesOf(p);
    if (pieceCones) {
      for (const ic of pieceCones) {
        const a = project(add(p.c, ic.base)), b = project(add(p.c, ic.tip));
        if (!a || !b) continue;
        const rawD = seg(a, b);
        if (rawD <= spikeR) offer(ic.key, { key: ic.key, f: ic.f, kind: 'spike' }, b.w, rawD, rawD <= corePx ? 0 : 2);
      }
      // (an open funnel of a tube or a plate: anywhere on it as the eye sees it, which is on a face between two of its
      // rings, or beside one by a finger's slack. Where two bells lie one behind the other, the one in front)
      let near = null;
      for (const f of funnelSpots(p)) {
        const ax = f.axis || cam.f, e = norm(cross(ax, Math.abs(ax[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), s = cross(ax, e);
        const ways = f.side ? [scale(f.side, -1), f.side] : Array.from({ length: 17 }, (_, j) => add(scale(e, Math.cos((j * Math.PI) / 8)), scale(s, Math.sin((j * Math.PI) / 8))));
        const rows = f.rings.map((q) => ways.map((d) => project(add(q.at, scale(d, q.wide)))));
        for (let i = 1; i < rows.length; i++) for (let j = 1; j < ways.length; j++) {
          const q = [rows[i - 1][j - 1], rows[i - 1][j], rows[i][j], rows[i][j - 1]];
          if (!q.every(Boolean)) continue;
          const dist = inFace(q[0], q[1], q[2]) || inFace(q[0], q[2], q[3]) ? 0 : Math.min(...q.map((g, k) => seg(g, q[(k + 1) % 4]))), w = (q[0].w + q[1].w + q[2].w + q[3].w) / 4;
          if (!near || dist < near.dist || (dist === near.dist && w < near.w)) near = { f, dist, w };
        }
      }
      if (near && near.dist <= neckPad) offer(near.f.key, near.f.end, near.w, near.dist, near.dist <= corePx ? 0 : 2);
      continue;
    }
    const toEye = norm([cam.eye[0] - p.c[0], cam.eye[1] - p.c[1], cam.eye[2] - p.c[2]]);
    for (const e of p.ends) {
      let hit, at;
      if (e.kind === 'port') continue;
      if (e.kind === 'spike') {
        const a = project(add(p.c, scale(e.dir, p.R * 0.96))), b = project(e.tip);
        if (!a || !b) continue;
        const rawD = seg(a, b);
        if (rawD > spikeR) continue;
        hit = { dist: rawD, depth: b.w }; at = e.tip;
      } else if (e.kind === 'cross') {
        at = e.rimC || e.top;
        hit = onRound(at, e.rc || e.rimR, crossMin, crossPad);
      } else {
        // (an open funnel is tapped on its bell: round the middle of it, as wide as its lip)
        const bell = e.flare && e.bell ? e.bell : null;
        at = bell ? add(e.rimC, scale(e.dir, 0.6 * bell.len * e.rimR)) : e.rimC;
        hit = onRound(at, bell ? bell.wide * e.rimR : e.rimR, neckMin, neckPad);
      }
      if (!hit || hidden(at, p.id)) continue;
      // An end pointing slightly around the back limb stays selectable as long as its tip/feature still peeks past the
      // ball's silhouette (selfOccluded = false) or sits within the extended back-facing angular band.
      const facing = dot(e.dir, toEye);
      const selfOcc = selfOccluded(at, p, 0.90);
      const backLim = e.kind === 'spike' ? -0.60 : -0.55;
      if (facing < backLim && selfOcc) continue;
      offer(e.key, e, hit.depth, hit.dist, (hit.dist <= corePx ? 0 : 2) + (selfOcc ? 1 : 0));
    }
  }
  // Visible feature name labels: tapping/clicking directly on a label (e.g. P6, Q4, R2) selects that feature while
  // keeping .labels pointer-events:none so dragging starting on a label still rotates the 3D surface.
  for (const lb of labelBoxes || []) {
    if (!lb || !lb.end) continue;
    const rx = x < lb.left ? lb.left - x : x > lb.right ? x - lb.right : 0;
    const ry = y < lb.top ? lb.top - y : y > lb.bottom ? y - lb.bottom : 0;
    const dist = Math.hypot(rx, ry);
    if (dist > labelPad) continue;
    offer(lb.key, lb.end, Number.isFinite(lb.depth) ? lb.depth : 1e6, dist, (dist <= labelCorePx ? 0 : 2) + (lb.away ? 1 : 0));
  }
  // (a shape that is cut says itself what a tap on it means: page-body.js)
  return best ? best.end : pose.hit?.(x, y, { cam, rectW, rectH, fov, project, touch }) ?? null;
}
