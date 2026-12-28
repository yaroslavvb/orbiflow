// jet-anchors.js — the picture's frame of every feature that carries a jet, read off a scene, and the motion from the picture to
// the fluid's ground.

import { mul, I3 } from './hyp.js';
import { clamp, transpose3 } from './gl-math.js';
import { TUNE } from './jet-look.js';
import { featureScene } from './feature-scene.js';
import { cornerFrame } from './collars-h.js';
import { featuresOf } from './model.js';
import { frameE, invE, modelOfEuclid } from './euclid-model.js';
import { ROSETTE_CELL } from './euclid-rosette.js';
import { CONES, modelOf } from './flat.js';
import { picToDomMatrix } from './fluid-domain-frame.js';
import { SCENE_REACH, SELF, handleRoom, hyperbolicAnchors, treeAnchors } from './jet-anchors-hyp.js';
import { tcSquareIn } from './tc-kernel.js';

/** The picture's frame of every feature that carries a jet: [{ kind, order, B, fi, len? }]. */
export function jetAnchors(model, sc) {
  const out = [];
  if (model.kind === 'B' || !sc) return out;
  out.missing = 0;
  return model.kind === 'H' ? hyperbolicOnes(model, sc, out) : flatOrRoundOnes(model, sc, out);
}

const HEIGHT = { H: (c) => c.p[2], E: (c) => Math.hypot(c.p[0], c.p[1]), S: (c) => -c.p[2] };
/** Of the copies in the scene's list that are `ok`, the one nearest the picture's middle: every copy would do, and this one is the best conditioned. */
function nearest(K, list, ok) {
  const height = HEIGHT[K];
  let best = null, hb = Infinity;
  for (const c of list || []) { if (!ok(c)) continue; const h = height(c); if (h < hb) { hb = h; best = c; } }
  return best;
}

/** How far from the point p of the scene its nearest other cone point or corner stands, in each geometry. */
const ROOM = {
  H(sc, p) {
    // Self-distance floor SELF(p2) filters out coincident tile-corner copies of the same point.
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
  },
  E(sc, p) {
    let best = Infinity;
    for (const q of sc.cones || []) {
      if (q.ideal) continue;
      const d = Math.hypot(p[0] - q.p[0], p[1] - q.p[1]);
      if (d > 1e-5 && d < best) best = d;
    }
    return best;
  },
  S(sc, p) {
    const cosOwn = Math.cos(1e-5);
    let bestDot = -Infinity;
    for (const q of sc.cones || []) {
      if (q.ideal) continue;
      const dp = clamp(p[0] * q.p[0] + p[1] * q.p[1] + p[2] * q.p[2], -1, 1);
      if (dp < cosOwn && dp > bestDot) bestDot = dp;
    }
    return bestDot > -Infinity ? Math.acos(bestDot) : Infinity;
  },
};

/** The anchors of a hyperbolic surface, into `out`; `out.missing` counts the features that the scene does not reach. */
function hyperbolicOnes(model, sc, out) {
  const { st, geo } = model;
  const eq = (a, b) => String(a) === String(b);
  const take = (list, ok, anchor) => { const c = nearest('H', list, ok); if (c) out.push(anchor(c)); else out.missing++; };
  const cornerAnchor = (c, order, fi, more) => ({ kind: c.ideal ? 'ideal-corner' : 'corner', order: c.ideal ? Infinity : order, B: c.T, fi, ...more, room: c.ideal ? Infinity : ROOM.H(sc, c.p) });
  for (const x of featuresOf(model)) {
    const e = x.end || {}, cut = st.cuts && st.cuts[e.c], len = cut ? cut.len : 0;
    if (x.kind === 'cone') {
      take(sc.cones, (q) => q.f === e.f, (c) => ({ kind: 'cone', order: x.order, B: st.elementary ? c.T : mul(c.T, cornerFrame(geo, e.f)), fi: x.i, room: ROOM.H(sc, c.p) }));
    } else if (x.kind === 'cusp') {
      take(sc.cusps, (q) => q.f === e.f, (c) => ({ kind: 'cusp', order: Infinity, B: c.F, fi: x.i }));
    } else if (x.kind === 'port') {
      // (a handle is two ports and two jets, laid from the frame of its first side into each half of the body so
      // adjacent handles' streams meet and swirl across the separating cuff rather than circling isolated waists)
      take(sc.rows, (q) => eq(q.c, e.c) && q.s === 0, (r) => ({ kind: e.s === 0 ? 'port' : 'round', B: r.F, fi: x.i, len, tw: cut?.tw || 0, room: roomAtHandle(geo, e) }));
    } else if (x.kind === 'mirror' || x.kind === 'cross' || x.kind === 'funnel' || x.kind === 'halfFunnel') {
      take(sc.edges, (q) => eq(q.c, e.c) && (e.s === undefined || q.s === undefined || q.s === e.s), (r) => ({ kind: x.kind, B: r.F, fi: x.i, len, side: e.s }));
    } else if (x.kind === 'crown') {
      (x.corners || []).forEach((k, j) => take(sc.corners, (q) => q.k === k, (c) => cornerAnchor(c, (x.orders && x.orders[j]) || 2, x.i, { sub: j })));
    } else if (x.kind === 'corner' || x.kind === 'ideal-corner') {
      take(sc.corners, (q) => q.k === e.k, (c) => cornerAnchor(c, x.order, x.i, null));
    }
  }
  return out;
}

/** The room beside the waist of a handle, on the side that the end `e` is. */
function roomAtHandle(geo, e) {
  const { y, i } = geo.sides[e.c][e.s], H = geo.hex[y], end = H.end[i];
  return handleRoom(H, end, TUNE.beside * end.len);
}

/** The numbers `f` of a list's items, each once, in their order. */
const numbersOf = (list) => [...new Set((list || []).map((c) => c.f))];

/** The anchors of a flat surface or a sphere: the scene lists the point features as `cones`, the line features as `rims`, and their `f` is the feature's own number. */
function flatOrRoundOnes(model, sc, out) {
  const K = model.kind, orders = (model.st && model.st.orders) || [];
  const ro = K === 'E' && sc.rosette ? sc.rosette : null;
  for (const f of numbersOf(sc.cones)) {
    const c = nearest(K, sc.cones, (q) => q.f === f);
    // (the plain plane, •: its one point is the picture's own and no point of the group. The dot's jets are all it has.)
    if (ro && c.port) continue;
    const order = c.order || orders[f] || 1;
    // (the flat 2222 of flat.js lists a cone point with its tile's frame: its own frame is at the point)
    const B = K === 'E' && !model.euclid ? [1, 0, c.p[0], 0, 1, c.p[1], 0, 0, 1] : c.T;
    out.push({ kind: c.corner ? 'corner' : c.port || !(order >= 2) ? 'free' : 'cone', order, B, fi: f, room: ROOM[K](sc, c.p) });
  }
  for (const f of numbersOf(sc.rims)) {
    const c = nearest(K, sc.rims, (q) => q.f === f);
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

/**
 * Which copy of a feature is its own one: (a, D) -> the frame that this has on the fluid's ground, for the anchor `a` whose frame there is D. The two are images of one another, and it is the same copy whatever a slider, a hand or another point of view
 * has made of the picture: on the hyperbolic plane the one in the tree of pants, from the pair that the piece stands on, and on a flat surface the group's own first. What a jet has under "Time + Color" is told from there (jet-copies.js). Null for a
 * feature that has none: on a ball and on a flat surface with one shape only, where nothing moves, and on a tube, where no offset goes over from one shape to the next. A place between the features (one with a `share`) is laid on its own copy (jet-between.js).
 */
export function homesOf(model, domain) {
  const { kind, st } = model, none = () => null;
  if (kind === 'H' && !st.elementary) { const at = treeAnchors(model, domain.domPants); return (a, D) => { const F = a.share === undefined ? at.get(`${a.fi}.${a.sub || 0}`) : null; return F ? mul(domain.C0, F) : a.share === undefined ? null : D; }; }
  if (kind !== 'E' || (model.euclid && !(st.dim > 0))) return none;
  if (model.euclid) {
    const { pointSites, bandSites, v2 } = modelOfEuclid(st), first = (list, fi) => list.find((x) => x.f === fi);
    return ({ fi, share }, D) => {
      if (share !== undefined) return D;
      const point = first(pointSites, fi), s = point || first(bandSites, fi);
      // (in 22* and 22x every other row of the mirrors, or of the crosscaps, is listed looking the way that the first one does, and an image of that looks the other way: for those rows the own copy is taken from its other end)
      return s ? frameE(s.x, s.y, s.ang + (!point && v2 && Math.round((2 * (D[5] - s.y)) / v2[1]) % 2 ? Math.PI : 0), s.flip) : null;
    };
  }
  // (2222 is told from other points after a cut: its own copies are those of the square pillow that it opens as. A frame at a cone point is turned as the picture is, and of the two that this can be, half a turn apart, it is the one that looks along that one's side)
  const { v1, v2 } = modelOf(st), at = (uv) => { const [u, v] = tcSquareIn(st, uv); return [u * v1[0] + v * v2[0], u * v1[1] + v * v2[1]]; }, o = at([0, 0]), e = at([1, 0]);
  return ({ fi, share }, D) => {
    if (share !== undefined) return D;
    const [x, y] = at(CONES[fi].map((v) => v / 2)), s = D[0] * (e[0] - o[0]) + D[3] * (e[1] - o[1]) < 0 ? -1 : 1;
    return [s * D[0], s * D[1], x, s * D[3], s * D[4], y, 0, 0, 1];
  };
}
