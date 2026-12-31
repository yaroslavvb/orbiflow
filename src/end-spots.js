// end-spots.js — the ends of the figure that are no ball's and no point's: the mirrors of a tube, of a band and of a strip, the edge of a round plate, a cross-cap without a cap, and where a strip or a rosette
// runs on for ever. Pure: no DOM, no WebGL.
//
// Under the scissors every end of a surface has its name on the shape, a tap on it chooses it, and it is lit while it is chosen. A ball says where its own ends stand (figure.js, `ends`), a corner and a cone point
// are places (rim.js, cornerSpots and conesOf), and a funnel is a bell (rim.js, funnelSpots). These stood nowhere until Wed 30 Dec 2026: on ∗∗ a press on ∗₁ in the row under the shape, or a tap on the red rim
// itself, did nothing that one saw, and so on every band, strip and rosette, on ∗ and on 5∗.
//
//   endSpots(p)   of a piece of the figure: [{ key, on, end, lines, pale, name, mouth, round }], for each of its own ends (`own`: model.js, piecesOf)
//        key      the feature's, by which it has its name and its colour;  on: the word that it is chosen by (keyOf);  end: what a tap on it gives (page-stage.js, endOf)
//        lines    where it runs: [{ points, closed, rail }]. A mirror's is its `rail`; a cross-cap's is its middle line; an end that runs on has it where the pattern of the strip is at an end
//        pale     the part of such an end that pales away, in rows of points across it, as many in each as in its line: a tap on it means the end
//        name     { at, axis, wide, room }: the ring that the name stands beyond, and on which side (gl3-names.js, pastLip). null: it is named as a funnel (f∗, f×)
//        mouth    { at, axis, wide } of a rim that one looks into: a tap in it means the rim, as on a ball
//        round    { at, wide } of a cross-cap: as far as that its band goes round, and what it goes round is its as well
//   litLines(p)   [{ on, lines }]: what is lit on the piece for each of its ends that has a line, those of a ball and the funnels among them (gl3-figure.js)

import { conesOf, bandPoint, funnelSpots, tubePlace, tubeRims } from './rim.js';
import { keyOf } from './figure-sizes.js';
import { RAIL } from './drawing-lines.js';
import { endAt } from './strip-bend.js';
import { add3 as add, cross3 as cross, norm3 as unit, scale3 as scale, smooth, sub3 as sub } from './gl-math.js';

const TAU = 2 * Math.PI, ROUND = 72;
/** From so much of the way out on an end that runs on pales (rim.js, PALES). A rosette has no line in the pattern at which it is at an end, as a strip has (strip-bend.js, endAt), and is lit where it is half gone. */
const PALES = 0.66, HALF_GONE = 0.86;

const turns = (n, at, whole = TAU) => Array.from({ length: n }, (_, i) => at((whole * i) / n)), steps = (n, at) => Array.from({ length: n + 1 }, (_, i) => at(i / n));
const loop = (points, more = null) => ({ points, closed: true, ...more }), path = (points, more = null) => ({ points, closed: false, ...more });
/** The circle about `at`, `wide` across its middle, that `axis` stands on. */
const circle = ({ at, axis, wide }) => { const a = unit(cross(axis, Math.abs(axis[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), b = cross(axis, a); return turns(ROUND, (t) => add(at, add(scale(a, wide * Math.cos(t)), scale(b, wide * Math.sin(t))))); };
/** A name stands clear of a mirror's rail, and of its light. */
const ROOM = 1.3 * RAIL, past = (at, axis, room = 0) => ({ at, axis, wide: 0, room });
/** A rim that goes round the way in. */
const mouthed = (mouth) => ({ lines: [loop(circle(mouth), { rail: true })], name: { ...mouth, room: ROOM }, mouth });
/** An end that runs on. row(s): its points across, a part s of the way out;  lit: the part at which its line lies. */
const open = (row, closed, name, lit) => ({ lines: [{ points: row(lit), closed }], pale: [row(Math.min(PALES, lit)), row(lit), row(1)], name });

/** By the kind of an end, where those of a tube stand, in the order in which the surface has them. */
const TUBES = {
  /** (∗₁ is the lower one, as the pattern has it, and the upper where that is seen turned over: `over`) */
  annulus(tb, { put, turn }) {
    const rims = tubeRims(tb).filter(({ rim }) => !rim.k).map(({ way, foot }) => mouthed({ at: put([0, 0, way * foot]), axis: turn([0, 0, way]), wide: tb.waistR, way })).sort((a, b) => a.mouth.way - b.mouth.way);
    return { mirror: tb.over ? rims.reverse() : rims };
  },
  mobius(tb, { put }) {
    const P = bandPoint(tb), on = (u, s) => put(P(u, s)), edge = (s, more) => loop(turns(2 * ROUND, (u) => on(u, s), 2 * TAU), more), out = past(on(0, 1), unit(sub(on(0, 1), on(0, 0.9))), ROOM);
    return {
      mirror: [{ lines: [edge(1, { rail: true })], name: out }],
      end: [open((s) => edge(s).points, true, out, endAt(tb.halfH, TAU * tb.waistR))],
      cross: [{ lines: [loop(turns(ROUND, (u) => on(u, 0)))], name: past(put([0, 0, 0]), [0, 0, 1]), round: { at: put([0, 0, 0]), wide: tb.waistR + tb.halfH } }],
    };
  },
  hyperboloid(tb, { put, turn }) {
    const ring = (s, way) => ({ at: put([0, 0, s * way * tb.halfH]), axis: turn([0, 0, way]), wide: tb.waistR });
    return { end: [1, -1].map((way) => open((s) => circle(ring(s, way)), true, ring(1, way), endAt(tb.halfH, TAU * tb.waistR))) };
  },
  strip(tb, { put }) { return STRIPS[tb.style](tb, put); },
  rosette(tb, { put }) {
    const R = tb.reach, [, , z0] = tb.apex, rim = (row, closed, name) => open((s) => row(s * R), closed, name, HALF_GONE);
    if (tb.style === 'cone') { const ring = (r) => ({ at: put([0, 0, z0 - r * tb.cosA]), axis: [0, 0, -1], wide: r * tb.sinA }); return { end: [rim((r) => circle(ring(r)), true, ring(R))] }; }
    if (tb.style === 'wedge') { const w = Math.PI / tb.n; return { end: [rim((r) => steps(24, (t) => { const a = (t - 0.5) * w; return put([-r * Math.sin(a), 0, z0 + r * Math.cos(a)]); }), false, past(put([0, 0, z0 + R]), [0, 0, 1]))] }; }
    const at = (r, a) => put([-r * Math.cos(a), 0, -r * Math.sin(a)]);
    if (tb.style === 'plane') return { end: [rim((r) => turns(ROUND, (a) => at(r, a)), true, past(put([0, 0, -R]), [0, 0, -1]))] };
    return {
      // (told by many places, and not by its two ends alone: how much of a light there is goes by its points, and there is nothing of it at either end, for the mirror runs out with the shape)
      mirror: [{ lines: [path(steps(24, (t) => put([0, 0, (2 * t - 1) * R])), { rail: true })], name: past(put([0, 0, 0]), [1, 0, 0], ROOM) }],
      end: [rim((r) => steps(40, (t) => at(r, Math.PI * (t - 0.5))), false, past(put([-R, 0, 0]), [-1, 0, 0]))],
    };
  },
};
/** The strips of the friezes, by their style: as gl3-mesh.js draws them (emitHalfCylinder, emitPillow, emitRibbon). x: along the strip, to the right in the picture as −x. */
const STRIPS = {
  'half-cylinder'(tb, put) {
    const near = 0.85 * tb.halfH, long = near + tb.halfH, ring = (s, way) => ({ at: put([near - s * long, 0, 0]), axis: [way, 0, 0], wide: tb.waistR });
    return { mirror: [mouthed(ring(0, 1))], end: [open((s) => circle(ring(s, -1)), true, ring(1, -1), endAt(long, TAU * tb.waistR))] };
  },
  'half-pillow'(tb, put) {
    // (ovals, that go over from the pillow's flat end into a round one: gl3-mesh.js, emitPillow)
    const near = tb.seamAt * tb.halfH, long = near + tb.halfH, flat = 0.42, high = (s) => flat * (0.28 + 0.72 * smooth(s) ** 0.65), oval = (s) => turns(ROUND, (a) => [near - s * long, high(s) * Math.sin(a), tb.waistR * Math.cos(a)]);
    const round = oval(1).reduce((sum, q, i, all) => sum + Math.hypot(...sub(q, all[(i || all.length) - 1])), 0);
    return { end: [open((s) => oval(s).map(put), true, { at: put([-tb.halfH, 0, 0]), axis: [-1, 0, 0], wide: tb.waistR }, endAt(long, round))] };
  },
  parallel(tb, put) {
    return { mirror: [{ lines: [1, -1].map((v) => path(steps(16, (t) => put([tb.halfH * (2 * t - 1), 0, v * tb.waistR])), { rail: true })), name: past(put([0, 0, tb.waistR]), [0, 0, 1], ROOM) }], end: [-1, 1].map((way) => farEnd(tb, put, 0, way, endAt(tb.halfH, 4 * tb.waistR))) };
  },
  'cone-strip'(tb, put) {
    // (one mirror: in along the one edge, round the near end, and out along the other. The pattern is told from the cone point on, in the middle of the round)
    const w = tb.waistR, near = 0.85 * tb.halfH, long = near + tb.halfH, round = steps(24, (t) => { const a = Math.PI * (t - 0.5); return put([near - w + w * Math.cos(a), 0, w * Math.sin(a)]); }), side = (v) => steps(12, (t) => put([-tb.halfH + t * (near - w + tb.halfH), 0, v * w]));
    return { mirror: [{ lines: [path([...side(-1), ...round, ...side(1).reverse()], { rail: true })], name: past(put([near, 0, 0]), [1, 0, 0], ROOM) }], end: [farEnd(tb, put, near, -1, (w + endAt(long - w, 4 * w) * (long - w)) / long)] };
  },
  'corner-strip': (tb, put) => ({ end: [farEnd(tb, put, 0.85 * tb.halfH, -1, endAt(1.85 * tb.halfH, 4 * tb.waistR))] }),
};
/** Where a flat strip runs on, from x0 on along it to its end on that side: its rows go over the swell of its sheet, and its name stands beyond the middle of the last. (On the line below that it was behind the sheet in a window as high as his laptop's) */
const farEnd = (tb, put, x0, way, lit) => { const at = (s, v) => put([x0 + s * (way * tb.halfH - x0), 0.16 * (1 - v * v), v * tb.waistR]); return open((s) => steps(16, (t) => at(s, 2 * t - 1)), false, past(at(1, 0), [way, 0, 0]), lit); };

/** The edge of a plate that has no corner on it is one mirror: the rim of a dome, that one looks into from below (∗), or of a disc with a cone point (5∗), whose name stands under it. */
function plateEnds({ c, plate: { contour, round } }) {
  const at = ({ u, v, h = 0 }) => add(c, [-u, h, v]), points = contour.map(at);
  if (!round) return { mirror: [{ lines: [loop(points, { rail: true })], name: past(at(contour.reduce((low, q) => (q.v < low.v ? q : low))), [0, 0, -1], ROOM) }] };
  const mid = scale(points.reduce(add), 1 / points.length), [u, v, h] = round.mid, mouth = { at: mid, axis: [u, -h, -v], wide: Math.hypot(...sub(points[0], mid)) };
  return { mirror: [{ lines: [loop(points, { rail: true })], name: { ...mouth, room: ROOM }, mouth }] };
}

const kept = new WeakMap();
export function endSpots(p) {
  if (!p.own?.length || !conesOf(p)) return [];
  if (kept.has(p)) return kept.get(p);
  const all = p.tube ? TUBES[p.tube.variant](p.tube, tubePlace(p)) : plateEnds(p), next = {}, named = new Set(funnelSpots(p).map((f) => f.key));
  const out = p.own.flatMap(({ key, end, kind }) => { const spot = all[kind]?.[next[kind] = (next[kind] ?? -1) + 1]; return spot ? [{ key, on: keyOf(end), end, ...spot, ...(named.has(key) ? { name: null } : {}) }] : []; });
  kept.set(p, out);
  return out;
}

/** The line that a cross-cap on a ball passes through itself along (gl3-mesh.js, emitCrosscap). */
const seamOf = (p, e) => path([-1, 1].map((k) => add(p.c, scale(e.dir, p.R + e.H + k * e.k))));
export function litLines(p) {
  if (!conesOf(p)) return (p.ends || []).flatMap((e) => (e.kind === 'mirror' ? [{ on: e.key, lines: [loop(circle({ at: e.rimC, axis: e.dir, wide: e.rimR }), { rail: true })] }] : e.kind === 'cross' ? [{ on: e.key, lines: [seamOf(p, e)] }] : []));
  // (a funnel is lit round its waist, where its bell begins. That of f× is the middle line of its band: endSpots)
  return [...endSpots(p), ...funnelSpots(p).filter((f) => f.axis).map((f) => ({ on: f.key, lines: [f.side ? path([-1, 1].map((s) => add(f.rings[0].at, scale(f.side, s * f.rings[0].wide)))) : loop(circle({ at: f.rings[0].at, axis: f.axis, wide: f.rings[0].wide }))] }))];
}
