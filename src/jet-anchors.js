// jet-anchors.js — the picture's frame of every feature that carries a jet, read off a scene, and the motion from the picture to
// the fluid's ground.

import { mul, I3 } from './hyp.js';
import { transpose3 } from './gl-math.js';
import { featureScene } from './feature-scene.js';
import { cornerFrame } from './collars-h.js';
import { featuresOf } from './model.js';
import { ROSETTE_CELL } from './euclidean.js';
import { invE, picToDomMatrix } from './fluid-domain-frame.js';
import { SCENE_REACH, SELF, handleRoom, hyperbolicAnchors } from './jet-anchors-hyp.js';
import { clamp } from './jet-look.js';

/** The picture's frame of every feature that carries a jet: [{ kind, order, B, fi, len? }]. */
export function jetAnchors(model, sc) {
  const K = model.kind, out = [];
  if (K === 'B' || !sc) return out;
  const height = K === 'H' ? (c) => c.p[2] : K === 'E' ? (c) => Math.hypot(c.p[0], c.p[1]) : (c) => -c.p[2];
  // (the copy nearest the picture's middle: every copy would do, and this one is the best conditioned)
  const nearest = (list, ok) => { let best = null, hb = Infinity; for (const c of list || []) { if (!ok(c)) continue; const h = height(c); if (h < hb) { hb = h; best = c; } } return best; };
  const eq = (a, b) => String(a) === String(b);
  // Self-distance floor SELF(p2) filters out coincident tile-corner copies of the same point.
  const roomOf = K === 'H'
    ? (p) => {
      const p0 = p[0], p1 = p[1], p2 = p[2], chOwn = Math.cosh(SELF(p2));
      let bestCh = Infinity;
      for (const list of [sc.cones, sc.corners]) {
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const q = list[i];
          if (q.ideal) continue;
          const qp = q.p, ch = p2 * qp[2] - p0 * qp[0] - p1 * qp[1];
          if (ch > chOwn && ch < bestCh) bestCh = ch;
        }
      }
      return bestCh < Infinity ? Math.acosh(Math.max(1, bestCh)) : Infinity;
    }
    : K === 'E'
    ? (p) => {
      let best = Infinity;
      for (const q of sc.cones || []) {
        if (q.ideal) continue;
        const d = Math.hypot(p[0] - q.p[0], p[1] - q.p[1]);
        if (d > 1e-5 && d < best) best = d;
      }
      return best;
    }
    : (p) => {
      const cosOwn = Math.cos(1e-5);
      let bestDot = -Infinity;
      for (const q of sc.cones || []) {
        if (q.ideal) continue;
        const dp = clamp(p[0] * q.p[0] + p[1] * q.p[1] + p[2] * q.p[2], -1, 1);
        if (dp < cosOwn && dp > bestDot) bestDot = dp;
      }
      return bestDot > -Infinity ? Math.acos(bestDot) : Infinity;
    };
  out.missing = 0;
  if (K === 'H') {
    const st = model.st, feats = featuresOf(model);
    const take = (c, a) => { if (c) out.push(a(c)); else out.missing++; };
    for (const x of feats) {
      const e = x.end || {};
      if (x.kind === 'cone') {
        take(nearest(sc.cones, (q) => q.f === e.f), (c) => ({ kind: 'cone', order: x.order, B: st.elementary ? c.T : mul(c.T, cornerFrame(model.geo, e.f)), fi: x.i, room: roomOf(c.p) }));
      } else if (x.kind === 'cusp') {
        take(nearest(sc.cusps, (q) => q.f === e.f), (c) => ({ kind: 'cusp', order: Infinity, B: c.F, fi: x.i }));
      } else if (x.kind === 'port') {
        // (a handle is two ports and two jets, laid from the frame of its first side into each half of the body so
        // adjacent handles' streams meet and swirl across the separating cuff rather than circling isolated waists)
        const cut = st.cuts && st.cuts[e.c];
        take(nearest(sc.rows, (q) => eq(q.c, e.c) && q.s === 0), (r) => {
          let room = Infinity;
          if (cut && model.geo && model.geo.hex) {
            const L = cut.len || 2;
            for (let y = 0; y < st.pants.length; y++) {
              const idx = st.pants[y].findIndex((pe) => pe.c === e.c && pe.s === 0);
              if (idx >= 0) { room = handleRoom(model.geo.hex[y], model.geo.hex[y].end[idx], 0.16 * L); break; }
            }
          }
          return { kind: e.s === 0 ? 'port' : 'round', B: r.F, fi: x.i, len: cut ? cut.len : 0, room };
        });
      } else if (x.kind === 'mirror' || x.kind === 'cross' || x.kind === 'funnel' || x.kind === 'halfFunnel') {
        const cut = st.cuts && st.cuts[e.c];
        take(nearest(sc.edges, (q) => eq(q.c, e.c) && (e.s === undefined || q.s === undefined || q.s === e.s)), (r) => ({ kind: x.kind, B: r.F, fi: x.i, len: cut ? cut.len : 0, side: e.s }));
      } else if (x.kind === 'crown') {
        (x.corners || []).forEach((k, j) => {
          take(nearest(sc.corners, (q) => q.k === k), (c) => ({ kind: c.ideal ? 'ideal-corner' : 'corner', order: c.ideal ? Infinity : (x.orders && x.orders[j]) || 2, B: c.T, fi: x.i, sub: j, room: c.ideal ? Infinity : roomOf(c.p) }));
        });
      } else if (x.kind === 'corner' || x.kind === 'ideal-corner') {
        take(nearest(sc.corners, (q) => q.k === e.k), (c) => ({ kind: c.ideal ? 'ideal-corner' : 'corner', order: c.ideal ? Infinity : x.order, B: c.T, fi: x.i, room: c.ideal ? Infinity : roomOf(c.p) }));
      }
    }
    return out;
  }
  // (the plane and the sphere: the scene lists the point features as `cones`, the line features as `rims`, and
  // their `f` is the feature's own number)
  const seenP = new Set(), seenR = new Set(), orders = (model.st && model.st.orders) || [];
  const points = [], lines = [];
  const ro = K === 'E' && sc.rosette ? sc.rosette : null;
  for (const c of sc.cones || []) if (!seenP.has(c.f)) { seenP.add(c.f); points.push(c.f); }
  for (const c of sc.rims || []) if (!seenR.has(c.f)) { seenR.add(c.f); lines.push(c.f); }
  for (const f of points) {
    const c = nearest(sc.cones, (q) => q.f === f);
    // (the plain plane, •: its one point is the picture's own and no point of the group. The dot's jets are all it has.)
    if (ro && c.port) continue;
    const order = c.order || orders[f] || 1;
    // (the flat 2222 of flat.js lists a cone point with its tile's frame: its own frame is at the point)
    const B = K === 'E' && !model.euclid ? [1, 0, c.p[0], 0, 1, c.p[1], 0, 0, 1] : c.T;
    out.push({ kind: c.corner ? 'corner' : c.port || !(order >= 2) ? 'free' : 'cone', order, B, fi: f, room: roomOf(c.p) });
  }
  for (const f of lines) {
    const c = nearest(sc.rims, (q) => q.f === f);
    // (on the sphere the scene's frame of a line stands at the line's pole, the line being its equator: the frame
    // on the line itself, heading along it with that pole to its left, is this one)
    out.push({ kind: c.kind === 'cross' ? 'cross' : c.kind === 'end' ? 'end' : 'mirror', B: K === 'S' ? mul(c.T, [0, 0, 1, 1, 0, 0, 0, 1, 0]) : c.T, fi: f });
  }
  if (ro) {
    // (a rosette's dot: it stands nowhere in the plane, so its frame is the kept point's, with the model's own axes)
    const end = featuresOf(model).find((x) => x.kind === 'end'), c = 0.5 * ROSETTE_CELL;
    if (end) out.push({ kind: 'dot', order: Infinity, B: mul(model.st.view, [1, 0, c, 0, 1, c, 0, 0, 1]), fi: end.i, n: ro.n || 1, mirror: !!ro.mirror });
  }
  out.sort((a, b) => a.fi - b.fi);
  return out;
}

/**
 * The frame of every feature that carries a jet, as the picture has it (jetAnchors), and the motion that takes the
 * picture to the fluid's own ground.
 */
export function anchorsIn(model, domain, sc = null) {
  const K = domain.kind;
  let anchors = null;
  if (sc) anchors = jetAnchors(model, sc);
  else if (K !== 'H') anchors = jetAnchors(model, featureScene(model, 3.2, { cache: false }));
  else if (model.st && model.st.elementary) {
    for (const reach of SCENE_REACH) {
      anchors = jetAnchors(model, featureScene(model, reach, { cache: false }));
      if (!anchors.missing) break;
    }
  } else {
    anchors = hyperbolicAnchors(model);
  }
  const P2D = K === 'H' ? picToDomMatrix(model, domain).M : K === 'E' ? invE(model.st.view) : transpose3(model.st.view || I3);
  return { anchors, P2D };
}
