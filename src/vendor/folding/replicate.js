// replicate.js — how the tiling is made (the owner's ask, 10 Nov 2026: "add another step where it actually shows how
// the tiling and replication is done"). Pure: no DOM; tiling3d.js puts what it computes into space.
//
// The tile D is a Dirichlet domain; edge i is glued to edge j by domain.edges[i].g (g maps edge j onto edge i, and
// D ∩ g(D) is edge i). By Poincaré's polygon theorem these side pairings generate the group, and the tiling is grown
// out of D across its own edges: the copy across edge i of a copy h(D) is h g_i (D). Breadth first, layer k = the
// copies whose shortest word in the side pairings has k letters. Every copy is h(D) for a real element h; at the end
// the copies are exactly the tiles of the window (each one once: the tiling, no gap, no overlap).
//
// Each new copy comes out of its parent h(D) by the motion of its side pairing g_i, carried by h: the path
// A(s) = h ∘ m_i(s), s in [0, 1], A(0) = h (the copy lies on its parent), A(1) = h g_i. m_i(s) is the plane's view
// (from above, +z toward the viewer) of a rigid motion of space from the identity to g_i:
//   translation   slides:            m(s) = translation by s v
//   rotation      turns about its centre by s θ (a half-turn by +π, counter-clockwise)
//   reflection    turns over its mirror: a half-turn of space about the mirror line, seen from above (the copy narrows
//                 to the line and opens on the other side, mirrored)
//   glide         both at once: a half screw about the axis (turns over the axis while sliding s·dist along it)
// A copy that turns over (reflection, glide) turns UNDER the paper (the owner's comments of 13 Nov
// 2026 on ** and 22*: "tiling should appear from below (away from camera) side to give the impression of yellow side
// being the reverse side"): it leaves its parent downward, hidden by it, passes edge-on below the mirror and comes up
// on the other side with its back up — the sand side, which is the reverse of the paper. Rotations and translations
// stay in the plane and pass over it.
// So h ∘ m_i(s) h⁻¹ is the same kind of motion about h's image of the centre / mirror / axis: the half-turn about a
// 2-fold centre of the parent copy, the reflection in its mirror edge, and so on.
//
//   replicationPlan(group, domain, opts)           -> Plan (see the function)
//   copyState(plan, copy, tau)                     -> null, or { moving, s, A }: where a copy is
//   planCaption(plan, tau, short)                  -> the words for what acts at tau ('' when nothing does)
// Affine maps are { a, b, c, d, tx, ty } as geom.js's isometries (compose works for them; inverse does not).

import { compose, classify, det, rot, trans } from './geom.js';
import { symmetryElements } from './groups.js';

const TAU = 2 * Math.PI;

/**
 * Timing (seconds). The first layer is split by side pairing: the copies made by one pair of glued edges (or one
 * mirror edge) move alone, `first` s each, and the words name that element; from the next layer on, a layer moves at
 * once, `next` s, then shorter by `decay` per layer down to `min`, and all of them together take at most `later` s. The
 * plan ends `settle` s after the last copy has landed.
 */
export const REP_TIMING = Object.freeze({ first: 0.85, next: 0.9, decay: 0.8, min: 0.34, later: 4.2, settle: 0.55 });

/** Normals are measured from a generic direction, so that no lattice or mirror direction sits on the cut of the angle. */
const ANGLE0 = 0.1234;
/** The order the side pairings are taken in: the mirrors, then the seams one after the other, each by the angle of its outward normal. */
function edgeKey(e) {
  const seam = e.kind !== 'mirror', a = Math.atan2(e.ny, e.nx) - ANGLE0;
  return [seam ? 1 : 0, seam ? e.cls : -1, a - TAU * Math.floor(a / TAU)];
}
const cmpKeys = (p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2];

/** The motion's easing: at rest at both ends, no step in speed anywhere (smootherstep). */
export const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (x * (6 * x - 15) + 10));

/** The angle in words (|θ| only): a side pairing turns by a whole turn's half, third, quarter or sixth. */
const angleText = (theta) => ({ 2: 'π', 3: '2π/3', 4: 'π/2', 6: 'π/3' })[Math.round(TAU / Math.abs(theta))];

/**
 * The motion of a side pairing g: { kind: 'translation'|'rotation'|'reflection'|'glide', key, order (rotations: the
 * order of the centre), angle (rotations, in (-π, π], a half-turn is +π), pivot [x, y] (rotations), axis { p, u }
 * (reflections and glides), at(s) -> the affine map m(s) }.
 * at(0) is the identity, at(1) is g itself (exactly: the object g is returned).
 */
function sidePairingMotion(group, g) {
  const { type: kind, vec, angle: turn, center: pivot, point, dir, dist = 0 } = classify(g);
  if (kind === 'translation') return { kind, key: kind, at: (s) => (s >= 1 ? g : trans(s * vec[0], s * vec[1])) };
  if (kind === 'rotation') {
    const angle = turn > Math.PI - 1e-6 || turn < -Math.PI + 1e-6 ? Math.PI : turn;          // a half-turn: counter-clockwise
    const { order } = symmetryElements(group, pivot[0], pivot[1], 1e-3).centers[0];
    return { kind, key: `rotation:${order}:${angleText(angle)}`, order, angle, pivot, at: (s) => (s >= 1 ? g : rot(s * angle, pivot[0], pivot[1])) };
  }
  const [px, py] = point, [ux, uy] = dir, nx = -uy, ny = ux;
  return {
    kind, key: kind, axis: { p: point, u: dir },
    at(s) {
      if (s >= 1) return g;
      const k = Math.cos(Math.PI * s);
      // x -> p + ((x - p).u) u + k ((x - p).n) n + s dist u
      const a = ux * ux + k * nx * nx, b = ux * uy + k * nx * ny, c = uy * ux + k * ny * nx, d = uy * uy + k * ny * ny;
      return { a, b, c, d, tx: px - a * px - b * py + s * dist * ux, ty: py - c * px - d * py + s * dist * uy };
    },
  };
}

/** Kinds in the order the first layer shows them: reflections, rotations (higher order first), glides, translations. */
function kindRank(m) {
  if (m.kind === 'reflection') return 0;
  if (m.kind === 'rotation') return 1 + (12 - m.order) / 100 + Math.abs(m.angle) / 1000;
  return m.kind === 'glide' ? 2 : 3;
}

const isoKey = (g) => {
  const r = (v) => Math.round(v * 1e6) || 0;
  return r(g.a) + ',' + r(g.b) + ',' + r(g.c) + ',' + r(g.d) + ',' + r(g.tx) + ',' + r(g.ty);
};

/**
 * The plan of the replication for the tile `domain`:
 *   opts.seedA    the point whose images say where the copies are (the tile's seed), opts.reach: the largest distance from
 *                 it to the tile
 *   opts.region   { cx, cy, hw, hh }: copies whose seed image lies in this box (grown by reach) are planned
 *   opts.window   { cx, cy, hw, hh }: the window the timing is made for (the region): its copies set the number of layers
 * -> {
 *   copies: [{ index, g, depth, parent, gen, motion, phase, t0, t1 }]   index 0 = the tile (identity); phase -1: a copy
 *           deeper than the window needs
 *   phases: [{ t0, t1, text, short }]
 *   T:      total seconds,  landed: when the last copy lands (the words end there)
 *   stops:  [{ t, label }] in u = tau / T: the end of every layer, and 1
 * }
 */
export function replicationPlan(group, domain, { seedA = domain.seed, reach, region, window: win = region }) {
  const T = REP_TIMING, E = domain.edges, keys = E.map(edgeKey);
  const inBox = (g, B) => {
    const x = g.a * seedA[0] + g.b * seedA[1] + g.tx, y = g.c * seedA[0] + g.d * seedA[1] + g.ty;
    return Math.abs(x - B.cx) <= B.hw + reach && Math.abs(y - B.cy) <= B.hh + reach;
  };

  // breadth first over the side pairings, inside the region
  const pairings = E.map((e, i) => ({ i, motion: sidePairingMotion(group, e.g) })).sort((p, q) => cmpKeys(keys[p.i], keys[q.i]));
  const copyOf = (index, g, depth, parent, gen, motion) => ({ index, g, depth, parent, gen, motion, phase: -1, t0: 0, t1: 0 });
  const copies = [copyOf(0, trans(0, 0), 0, -1, -1, null)], seen = new Set([isoKey(copies[0].g)]);
  for (let q = 0; q < copies.length && copies.length < 4000; q++) {
    const h = copies[q];
    for (const { i, motion } of pairings) {
      const g = compose(h.g, E[i].g), key = isoKey(g);
      if (seen.has(key) || !inBox(g, region)) continue;
      seen.add(key);
      copies.push(copyOf(copies.length, g, h.depth + 1, q, i, motion));
    }
  }
  // the layers the window needs
  let waves = 0;
  for (const c of copies) if (c.depth > waves && inBox(c.g, win)) waves = c.depth;

  /** The first layer's phases: one per side pairing (a pair of glued edges, or a mirror), by kind, then in the edges' order. */
  const split = (layer) => {
    const by = new Map();
    for (const c of layer) {
      const pair = Math.min(c.gen, E[c.gen].partner);
      if (by.has(pair)) by.get(pair).push(c); else by.set(pair, [c]);
    }
    return [...by.values()].sort(([a], [b]) => kindRank(a.motion) - kindRank(b.motion) || cmpKeys(keys[a.gen], keys[b.gen]));
  };
  const later = [];
  for (let k = 2; k <= waves; k++) later.push(Math.max(T.min, T.next * Math.pow(T.decay, k - 2)));
  const laterSum = later.reduce((a, b) => a + b, 0);
  const squeeze = laterSum > T.later ? T.later / laterSum : 1;               // the later layers take at most T.later s
  const phases = [], ends = [];
  let t = 0;
  for (let k = 1; k <= waves; k++) {
    const layer = copies.filter((c) => c.depth === k), dur = k === 1 ? T.first : Math.max(0.8 * T.min, later[k - 2] * squeeze);
    for (const list of k === 1 ? split(layer) : [layer]) {
      const t1 = t + dur;
      for (const c of list) { c.phase = phases.length; c.t0 = t; c.t1 = t1; }
      phases.push({ t0: t, t1, ...phaseText(list, k, waves, copies) });
      t = t1;
    }
    ends.push(t);
  }
  // copies deeper than the window needs (off screen): they are there once the last one has landed
  for (const c of copies) if (c.depth > waves) c.t0 = c.t1 = t;

  const total = t + T.settle;
  const stops = ends.map((end, i) => ({ t: end / total, label: `layer ${i + 1}` }));
  stops.push({ t: 1, label: 'tiled' });
  return { copies, phases, T: total, landed: t, stops };
}

/** Where a copy's motion acts, in the plane: its centre (rotations) or its line (reflections, glides), as a key. */
function placeKey(c, copies) {
  const m = c.motion, h = copies[c.parent].g, r = (v) => Math.round(v * 1e5);
  if (m.kind === 'rotation') return r(h.a * m.pivot[0] + h.b * m.pivot[1] + h.tx) + ',' + r(h.c * m.pivot[0] + h.d * m.pivot[1] + h.ty);
  if (m.kind === 'reflection' || m.kind === 'glide') {
    const px = h.a * m.axis.p[0] + h.b * m.axis.p[1] + h.tx, py = h.c * m.axis.p[0] + h.d * m.axis.p[1] + h.ty;
    let ux = h.a * m.axis.u[0] + h.b * m.axis.u[1], uy = h.c * m.axis.u[0] + h.d * m.axis.u[1];
    if (ux < -1e-9 || (Math.abs(ux) <= 1e-9 && uy < 0)) { ux = -ux; uy = -uy; }
    return r(Math.atan2(uy, ux)) + '|' + r(px * -uy + py * ux);               // direction and offset of the line
  }
  return 'v';
}

/**
 * The words of a phase: { text, short }. A phase of the first layer is one side pairing: its full name
 * ("rotations by ±π/2 about a 4-fold centre"), short form the kind alone ("rotations by ±π/2"). A later layer:
 * "layer k · " and the kinds acting in it, short ("reflections, rotations by ±π/2"); its short form "layer k of K".
 */
function phaseText(list, wave, waves, copies) {
  const byKey = new Map();
  for (const c of list) {
    let e = byKey.get(c.motion.key);
    if (!e) { e = { motion: c.motion, count: 0, signs: new Set(), places: new Set() }; byKey.set(c.motion.key, e); }
    e.count++;
    e.places.add(placeKey(c, copies));
    // the sense seen in the plane: the side pairing's, reversed by a parent of the other hand
    if (c.motion.kind === 'rotation') e.signs.add(Math.sign(c.motion.angle * det(copies[c.parent].g)));
  }
  const kinds = [...byKey.values()].sort((a, b) => kindRank(a.motion) - kindRank(b.motion)), short = kinds.map(kindShort).join(', ');
  if (wave === 1) return { text: kinds.map(kindText).join(', '), short };
  // the first later layer says once what a layer is (finding 14): the copies whose shortest word in the side pairings
  // has that many letters
  const gloss = wave === 2 ? ` (words of length ${wave} in the side pairings)` : '';
  return { text: `layer ${wave}${gloss} · ` + short, short: `layer ${wave} of ${waves}` };
}

/** The kind alone, `signs` the senses of the rotations as seen in the plane: "half-turns", "rotations by ±2π/3", "reflection", "glide reflections", "translations". */
function kindShort({ motion: m, count, signs }) {
  const s = count > 1 ? 's' : '';
  if (m.kind === 'glide') return 'glide reflection' + s;
  if (m.kind !== 'rotation') return m.kind + s;
  if (m.angle === Math.PI) return 'half-turn' + s;
  return `rotation${s} by ${signs.size > 1 ? '±' : signs.has(-1) ? '−' : ''}${angleText(m.angle)}`;
}

/** The kind and where it acts: "half-turn about a 2-fold centre", "rotations by ±2π/3 about 3-fold centres", "reflections in a mirror". */
function kindText(e) {
  const { motion: m, places } = e, spots = places.size > 1;
  if (m.kind === 'reflection') return kindShort(e) + (spots ? ' in mirrors' : ' in a mirror');
  if (m.kind === 'rotation') return `${kindShort(e)} about ${spots ? '' : 'a '}${m.order}-fold centre${spots ? 's' : ''}`;
  return kindShort(e);
}

/**
 * Where a copy is at time tau (seconds): null before its phase begins, else { moving, s, A }: on its way, how far its motion
 * has come (eased, 1 once it has landed) and the affine map of it, parent ∘ m(s), the copy's own element at the end.
 */
export function copyState(plan, c, tau) {
  if (tau < c.t0) return null;
  if (!(tau < c.t1)) return { moving: false, s: 1, A: c.g };
  const s = ease((tau - c.t0) / (c.t1 - c.t0));
  return { moving: true, s, A: compose(plan.copies[c.parent].g, c.motion.at(s)) };
}

/** The caption at tau: the phase that moves now; '' once the last copy has landed. `short`: the short words. */
export function planCaption(plan, tau, short = false) {
  if (tau >= plan.landed - 1e-9) return '';
  let cur = plan.phases[0];
  for (const p of plan.phases) if (tau >= p.t0) cur = p;
  return short ? cur.short : cur.text;
}
