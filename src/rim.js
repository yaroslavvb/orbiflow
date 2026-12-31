// rim.js — the rim of a cup or of a tube on the page's figure: a mirror that goes round, with its corners. And where
// every corner of a figure's mirrors stands: for its bead (gl3-mesh.js) and for the sign of its order (gl3-names.js).
//
// A corner one can reach is a tooth of the rim, with a point. At a corner at infinity the rim comes up on both sides of
// the corner's axis to the mouth of an open end (open-end.js), which stands on it and runs on: the two never meet.

import { CUSP_FADE, END_COLS, HORN_FADE, MOUTH_HALF, HORN_LEN, HORN_SLOPE, HORN_STEPS, endHalf, endThin, endLeft } from './open-end.js';
import { HOME_EYE } from './round-plate.js';
import { cross3 as cross, dot3 as dot, norm3 as unit, scale3 as scale, smoothstep, sub3 as sub } from './gl-math.js';

const TAU = 2 * Math.PI;
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];

/** How far a corner stands above the rim's lowest place: of a cup on a ball, of a tube, and of a Möbius band. */
export const CUP_TOOTH = 0.3, TUBE_TOOTH = 0.36, BAND_TOOTH = 0.2;

/**
 * The Möbius band of the page's figure (gl3-mesh.js, emitTube): how far back it is tipped about the world's x, and, with
 * a flare, how much wider it is at its edge (w (1 + MOBIUS_FLARE s^2)). Unfold's sheet starts on this band, point for
 * point (unfold-lead.js), so it reads the two from here.
 */
export const MOBIUS_TILT = 62 * (Math.PI / 180), MOBIUS_FLARE = 0.36;
/** The band's point u round it and s across it (±1 its edge; further out the band runs straight on). */
export function bandPoint(tb) {
  const ct = Math.cos(MOBIUS_TILT), st = Math.sin(MOBIUS_TILT);
  return (u, s) => {
    const thA = u / 2, w0 = s * tb.halfH, w = tb.flare[0] ? w0 * (1 + MOBIUS_FLARE * s * s) : w0;
    const rad = tb.waistR + w * Math.cos(thA), lx = rad * Math.cos(u), ly = rad * Math.sin(u), lz = w * Math.sin(thA);
    return [lx, ly * ct - lz * st, ly * st + lz * ct];
  };
}
/** Its one edge goes round twice, and so does its rim: at u (0 to 4 pi) the rim's angle is u / 2, and it stands at the
 *  share 1 + highAt(u / 2) / halfH across. Its first corner at infinity (or its first) is where the edge is furthest out
 *  (u = 0); there the edge is longer, for each unit of the angle, than where it passes through the band's hole. */
export function bandRim(tb) {
  const C = tb.corners || [], P = bandPoint(tb), long = (phi) => { const s = 1 + BAND_TOOTH / tb.halfH, a = P(2 * phi - 0.02, s), b = P(2 * phi + 0.02, s); return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.02; };
  return rimOf(C, 2 * tb.waistR, BAND_TOOTH, C.length ? -((Math.max(0, C.indexOf(Infinity)) + 0.5) * TAU) / C.length : 0, long);
}

/** The rim beside a corner at infinity, from its mouth (half of it `half` wide) to halfway to the next corner, `far`
 *  along the rim: how high it stands, 0 there and `high` at the mouth. It leaves the rim level and comes in at the
 *  mouth the way the end's own mirror goes on, SHOULDER times as far along as it is high, so that it goes round the
 *  mouth's two corners alike on a small rim and a long one (on a band's, the longest, it turned there at a stroke).
 *  A table, finest at the mouth; between its places straight. */
const SHOULDER = 4.5;
function riseOf(half, far, high) {
  const room = Math.min(far - half, SHOULDER * high), slope = (HORN_SLOPE * half) / MOUTH_HALF, b = Math.min(0.8 * high, (0.4 * room) / slope), n = 18, xs = [], zs = [];
  for (let j = 0; j <= n; j++) {
    const t = Math.pow(j / n, 1.5), u = 1 - t, k0 = u * u * u, k1 = 3 * u * u * t, k2 = 3 * u * t * t, k3 = t * t * t;
    xs.push(k0 * half + k1 * (half + b * slope) + k2 * (half + 0.45 * room) + k3 * (half + room));
    zs.push(k0 * high + k1 * (high - b));
  }
  if (half + room < far) { xs.push(far); zs.push(0); }
  const at = (x) => {
    if (x <= xs[0]) return high;
    let j = 1;
    while (j < xs.length - 1 && xs[j] < x) j++;
    return zs[j - 1] + (zs[j] - zs[j - 1]) * Math.min(1, (x - xs[j - 1]) / Math.max(1e-9, xs[j] - xs[j - 1]));
  };
  return { xs, zs, at };
}

/** The rows of an open end that stands on a rim: { t, up (how far on), half, thin, left } (open-end.js). */
export const endRows = (half) => Array.from({ length: HORN_STEPS + 1 }, (_, k) => { const t = k / HORN_STEPS; return { t, up: HORN_LEN * t, half: half * endHalf(t), thin: endThin(t), left: endLeft(t) }; });

/**
 * A rim: the orders of its corners in turn (none: it is level), its radius, how high a corner stands above its lowest
 * place, and the angle it is turned by; `long(phi)`: how long it is there for each unit of the angle, where that is not
 * its radius; `way`: 1 where the corners follow one another as the angle grows, -1 the other way round. highAt(phi): how
 * high it stands there. half[i]: half the mouth of a corner i at infinity, and wide[i] the same as an angle. cols: the
 * angles at which a grid needs a column for such a corner.
 */
export function rimOf(orders, r, high, turn = 0, long = () => r, way = 1) {
  const k = orders.length, X = Math.PI / Math.max(1, k), far = orders.map((o) => o === Infinity), mid = (i) => (way * (i + 0.5) * TAU) / k + turn;
  const per = far.map((f, i) => (f ? long(mid(i)) : r)), half = per.map((l) => Math.min(MOUTH_HALF, 0.3 * X * l)), wide = per.map((l, i) => half[i] / l);
  const rise = per.map((l, i) => (far[i] ? riseOf(half[i], X * l, high) : null));
  const off = (phi) => { const w = (((way * (phi - turn)) % TAU) + TAU) % TAU, i = Math.min(k - 1, Math.floor((w * k) / TAU)); return [i, w - ((i + 0.5) * TAU) / k]; };
  const highAt = (phi) => { if (!k) return 0; const [i, d] = off(phi); return far[i] ? rise[i].at(Math.abs(d) * per[i]) : high * (1 - Math.abs(d) / X); };
  const cols = [];
  for (let i = 0; i < k; i++) {
    if (!far[i]) { if (far.includes(true)) cols.push(mid(i), mid(i) + X); continue; }
    for (let j = 0; j <= END_COLS; j++) cols.push(mid(i) + wide[i] * ((2 * j) / END_COLS - 1));
    for (const x of rise[i].xs) if (x > half[i]) cols.push(mid(i) - x / per[i], mid(i) + x / per[i]);
  }
  return { orders, k, r, high, half, wide, far, rise, mid, off, highAt, cols };
}

/** The angles of a grid that goes round: `even` of them evenly, and those its rims need; in turn, none twice. */
export function columnsFor(even, rims) {
  const all = Array.from({ length: even }, (_, j) => (TAU * j) / even);
  for (const rim of rims) for (const a of rim.cols) all.push(((a % TAU) + TAU) % TAU);
  all.sort((a, b) => a - b);
  return all.filter((a, j) => (j === 0 || a - all[j - 1] > 1e-7) && (j === 0 || a < TAU - 1e-7));
}

/**
 * The cup of a crown (figure.js: an end of the ball p, of kind 'crown'): beyond the gap of its neck it widens to its rim,
 * and turns about the neck with the twist. at(u, phi): its point, u from 0 at the gap to 1 at the rim. past(i, z, s): the
 * point of the end that stands at the corner i, z beyond the corners' height along the neck's axis and s off the
 * corner's own axis: the cup's wall, straight on as it stands there (lean: how far out for each unit along the axis).
 * out(phi), outPast(i, z, s): the way out from the neck's axis there, which the cup and its ends are lit by.
 */
export function cupOf(p, e) {
  const rho = e.rimR, h0 = e.rimH + 0.17, body = 0.3, d = e.dir, f0 = e.front, b0 = cross(d, f0), ca = Math.cos(e.roll || 0), sa = Math.sin(e.roll || 0);
  const e1 = [f0[0] * ca + b0[0] * sa, f0[1] * ca + b0[1] * sa, f0[2] * ca + b0[2] * sa], e2 = cross(d, e1);
  const rim = rimOf(e.corners, 1.42 * rho, CUP_TOOTH), lean = (0.63 * rho) / (body + CUP_TOOTH);
  const out = (phi) => { const cs = Math.cos(phi), sn = Math.sin(phi); return [e1[0] * cs + e2[0] * sn, e1[1] * cs + e2[1] * sn, e1[2] * cs + e2[2] * sn]; };
  const put = (h, r, w) => [p.c[0] + d[0] * h + w[0] * r, p.c[1] + d[1] * h + w[1] * r, p.c[2] + d[2] * h + w[2] * r];
  const topAt = (phi) => body + rim.highAt(phi);
  const at = (u, phi) => put(h0 + topAt(phi) * u, rho * (1 + 0.42 * Math.pow(u, 1.5)), out(phi));
  const outPast = (i, z, s) => out(rim.mid(i) + s / (rim.r + lean * z));
  const past = (i, z, s) => put(h0 + body + CUP_TOOTH + z, rim.r + lean * z, outPast(i, z, s));
  return { rho, h0, body, rim, lean, e1, out, outPast, topAt, at, past, axis: (h) => put(h, 0, d) };
}

/**
 * Where a tube's own points (its axis along z) stand in the world: { turn (a direction), put (a point) }. A tube with a
 * funnel has its middle at the height `mid` of its own, and leans by `lean` straight towards the eye at home: on the
 * picture it stands upright, and one sees into its mouth. The strip of ∗∗ rolled up stands by three ways of its own, `ways`
 * (page-surface-views.js). Every other tube stands as it is.
 */
export function tubePlace(p) {
  const { lean = 0, mid = 0, ways = null } = p.tube, cs = Math.cos(lean), sn = Math.sin(lean), ex = -Math.sin(HOME_EYE.az), ey = Math.cos(HOME_EYE.az);
  const turn = ways ? ([x, y, z]) => [0, 1, 2].map((k) => x * ways[0][k] + y * ways[1][k] + z * ways[2][k]) : lean ? ([x, y, z]) => { const f = x * ex + y * ey, d = f * cs + z * sn - f; return [x + d * ex, y + d * ey, z * cs - f * sn]; } : (q) => q;
  return { turn, put: (q) => add(p.c, turn([q[0], q[1], q[2] - mid])) };
}

/** The cone points of a plate or of a tube (figure.js), which are no ends of theirs; null of any other piece. */
export const conesOf = (p) => (p.shape === 'plate' && p.plate ? p.plate.interiorCones : p.shape === 'tube' && p.tube ? p.tube.cones : null);
/**
 * The open funnels of a piece that is no ball (a tube's bells, a plate's half funnels): [{ key (the feature's), end (as
 * a tap gives it), axis (the way out of it), rings: [{ at, wide }] (the bell, from its cuff to its lip: the middle of
 * each ring of it, and half its width), side (a half funnel's skirt is no bell but a strip, as wide as its rings this way
 * and back), name: { at, axis, wide } (the ring its name stands beyond, and on which side) }].
 * The name stands past the lip; f∗ is named for its mirror, the narrow end of its bell, and has it past that. f×: the
 * band has no mouth, and is taken as a disc before the eye (no `axis`) with its name in the hole.
 */
export function funnelSpots(p) {
  const out = [], tb = p.tube;
  const tell = (key, axis, rings, name, side = null) => { const [, c, s] = /^c(\d+)([-+]?)/.exec(key) || [0, 0, '']; out.push({ key, end: { key, kind: 'mirror', c: Number(c), ...(s ? { s: s === '+' ? 1 : 0 } : {}) }, axis, rings, side, name }); };
  if (tb && tb.funnels) {
    const { turn, put } = tubePlace(p);
    for (const f of tb.funnels) {
      if (!f.way) { tell(f.key, null, [{ at: p.c, wide: 0 }, { at: p.c, wide: tb.waistR + tb.halfH }], { at: p.c, axis: [0, 0, 1], wide: 0 }); continue; }
      const axis = turn([0, 0, f.way]), rings = tb.bell.rings.filter((_, i, all) => i % 3 === 0 || i === all.length - 1).map((q) => ({ at: put([0, 0, f.way * tb.waistR * q.A]), wide: tb.waistR * q.B }));
      tell(f.key, axis, rings, tb.style === 'funnel' && !tb.body ? { ...rings[0], axis: turn([0, 0, -f.way]) } : { ...rings[rings.length - 1], axis });
    }
  }
  for (const hf of (p.plate && p.plate.halfFunnels) || []) {
    const skirt = skirtOf(hf), axis = [-hf.rHat[0], 0, hf.rHat[1]], rings = [0, 0.25, 0.5, 0.75, 1].map((t) => ({ at: add(p.c, axis, hf.R_hf + skirt.long * t), wide: skirt.at(t) }));
    tell(hf.key, axis, rings, { at: rings[4].at, axis, wide: 0 }, [-hf.tHat[0], 0, hf.tHat[1]]);
  }
  return out;
}
/** A half funnel's skirt beyond its mouth on a plate: how far it runs on, and half its width a part `t` of the way. */
export const skirtOf = (hf) => ({ long: 1.55 * Math.max(0.14, 0.44 * hf.hw), at: (t) => hf.hw * (1 + 0.55 * (Math.cosh(1.15 * t) - 1)) });

/** The mirrors' rims of a tube (figure.js, buildTubePose) that go round it level: [{ rim, way: 1 up, -1 down, foot (how
 *  far that way from the middle the rim stands) }]. A tube with a corner at infinity stands with the first of them to the
 *  front, where its open end is seen across. The surface is on the left of either mirror as its corners are read, so that
 *  those of the lower rim follow one another the other way round the tube than those of the upper: ∗234∗234 is another
 *  surface than ∗234∗243. And they start from half-way round, for as the surface opens the middle of the one mirror's corners
 *  is across from the side between the other's last and first. */
export function tubeRims(tb) {
  if (tb.variant !== 'annulus') return [];
  const A = tb.corners || [], B = tb.corners2 || [], first = (list) => ((list.indexOf(Infinity) + 0.5) * TAU) / list.length;
  const front = A.includes(Infinity) ? TAU / 4 - first(A) : B.includes(Infinity) ? first(B) - TAU / 4 : 0;
  const at = (way, orders, turn, foot = tb.halfH, round = 1) => ({ rim: rimOf(orders, tb.waistR, TUBE_TOOTH, front + turn, undefined, round), way, foot });
  return tb.style === 'funnel' ? [at(-1, A, 0, tb.body)] : [at(1, A, 0), at(-1, B, TAU * (0.5 + (tb.tw || 0)), tb.halfH, -1)];
}

/** Where the open ends of a tube or a band run out: the figure is given room for them (figure.js, poseFrameInput). */
export function tubeTips(p) {
  const tb = p.tube, tips = [];
  const { put } = tubePlace(p);
  for (const { rim, way, foot } of tubeRims(tb)) rim.far.forEach((far, i) => { const a = rim.mid(i); if (far) tips.push(put([tb.waistR * Math.cos(a), tb.waistR * Math.sin(a), way * (foot + rim.high + HORN_LEN)])); });
  if (tb.variant === 'mobius') { const rim = bandRim(tb), P = bandPoint(tb); rim.far.forEach((far, i) => { if (far) tips.push(add(p.c, P(2 * rim.mid(i), 1 + (rim.high + HORN_LEN) / tb.halfH))); }); }
  return tips;
}

/**
 * Every corner one can reach of the mirrors of a piece of the figure: [{ idx, order, at, out, from, e? }]: which of the
 * mirror's corners it is, the point, the way out of it, past the corner, along its own axis, and the way to it from the
 * middle of what it is a corner of (a plate, a rim). e: the crown it is a corner of, where the crown is the feature;
 * elsewhere each corner is one. `ends`: and those at infinity that are features of their own ({ ..., end: true }): the
 * place where the open end runs out, and the way it runs.
 * (∗22∞'s first corner is the upper one, as its print has it: skin-open.js, stripMap. The two names stood the other way about until Wed 30 Dec 2026)
 */
export function cornerSpots(p, ends = false) {
  const spots = [], put = (idx, order, at, out, mid = p.c, e = null) => { if (Number.isFinite(order)) spots.push({ idx, order, at, out: unit(out), from: unit(add(at, mid, -1)), ...(e ? { e } : {}) }); };
  const putEnd = (idx, at, way) => { if (ends) spots.push({ idx, order: Infinity, at, out: unit(way), from: unit(way), end: true }); };
  if (p.plate) {
    const C = p.plate.contour, N = C.length, at3 = (j) => { const q = C[((j % N) + N) % N]; return [-q.u, q.h || 0, q.v]; };
    for (const cp of p.plate.cornerPts || []) {
      if (cp.ideal) { if (cp.tip) putEnd(cp.idx, add(p.c, cp.tip), add(cp.tip, [-cp.u, 0, cp.v], -1)); continue; }
      const a = [-cp.u, cp.h || 0, cp.v], d1 = unit(add(at3(cp.contourIdx + 2), a, -1)), d2 = unit(add(at3(cp.contourIdx - 2), a, -1)), s = add(d1, d2);
      put(cp.idx, cp.order, add(p.c, a), Math.hypot(...s) > 0.05 ? [-s[0], -s[1], -s[2]] : a);
    }
    return spots;
  }
  const tb = p.tube;
  if (tb) {
    if (tb.variant === 'mobius') {
      const rim = bandRim(tb), P = bandPoint(tb), top = 1 + rim.high / tb.halfH;
      rim.orders.forEach((o, i) => { const u = 2 * rim.mid(i), a = P(u, top), b = P(u, top + HORN_LEN / tb.halfH); if (rim.far[i]) putEnd(i, add(p.c, b), add(b, a, -1)); else put(i, o, add(p.c, a), add(P(u, top + 0.2), a, -1)); });
      return spots;
    }
    if (tb.style === 'wedge') { put(0, tb.n, add(p.c, tb.apex), [0, 0, -1]); return spots; }
    if (tb.style === 'corner-strip') { (tb.corners || []).slice(0, 2).forEach((o, i) => { const w = i ? -1 : 1; put(i, o, add(p.c, [0.85 * tb.halfH, 0, w * tb.waistR]), [1, 0, w]); }); return spots; }
    const place = tubePlace(p);
    let base = 0;
    for (const { rim, way, foot } of tubeRims(tb)) {
      const z = way * (foot + rim.high);
      rim.orders.forEach((o, i) => {
        const a = rim.mid(i), x = tb.waistR * Math.cos(a), y = tb.waistR * Math.sin(a);
        if (rim.far[i]) putEnd(base + i, place.put([x, y, z + way * HORN_LEN]), place.turn([0, 0, way]));
        else put(base + i, o, place.put([x, y, z]), place.turn([0.6 * Math.cos(a), 0.6 * Math.sin(a), way]), place.put([0, 0, z]));
      });
      base += rim.k;
    }
    return spots;
  }
  for (const e of p.ends || []) {
    if (e.kind !== 'crown') continue;
    const cup = cupOf(p, e);
    e.corners.forEach((o, i) => { const w = cup.out(cup.rim.mid(i)); put(i, o, cup.at(1, cup.rim.mid(i)), [e.dir[0] + cup.lean * w[0], e.dir[1] + cup.lean * w[1], e.dir[2] + cup.lean * w[2]], cup.axis(cup.h0 + cup.body + cup.rim.high), e); });
  }
  return spots;
}

/**
 * What the page knows of the corners of a piece (`spots`, cornerSpots): for each of them the answer of `port`, the page's
 * { name, color, order } by a feature's key, or null. A crown is one feature with all its corners. Elsewhere each corner
 * is one (k0, k1, ...), and is told by its order: the corner feature of its own number if that has its order, and else
 * the first of its order that no other point has (a kaleidoscope of the sphere lists the corners of ∗22N as 2, 2, N on
 * its plate and as N, 2, 2 among its features: cornerFeatsOf in unfold-figure-place.js tells them the same way).
 */
export function cornerFeats(spots, port) {
  const own = spots.some((q) => !q.e), list = [], taken = new Set();
  for (let j = 0; own && port && j < 64; j++) { const x = port('k' + j); if (!x) break; list.push({ key: 'k' + j, ...x }); }
  const take = (x) => { taken.add(x); return x; }, out = spots.map((q) => {
    if (q.e) { const x = port ? port(q.e.key) : null; return x ? { key: q.e.key, ...x } : null; }
    const x = list[q.idx];
    return x && (x.order === undefined || x.order === q.order) ? take(x) : null;
  });
  return out.map((x, i) => x || (spots[i].e ? null : take(list.find((y) => y.order === spots[i].order && !taken.has(y)) || null)));
}

/**
 * Every end of a figure that runs on for ever and fades, a cusp's horn or a corner at infinity: { at, way, pow, from }. A point p is the part
 * ((p − at) · way) ^ (1 / pow) of the way out, and from the part `from` on there is less of it to see, down to nothing at the end. For a figure that is
 * drawn as one sheet and not piece by piece (skin-sheet.js): `leftAt` says how much is left at a point, and gl3-printed.js the same on the card.
 * An end with a `round` goes out every way at once, and is so far off at its rim: from the point `at`, a rosette's; or from the ring about it that has `way`
 * for its axis, as long as the ring is wide, the band's middle line. One that is `wide` has its far wall in sight through the near one where that pales (gl3-printed.js): a tube's, a band's. A horn has no room for it.
 */
export function openEndsOf(pose) {
  const out = [], end = (at, tip, pow, from) => { const v = sub(tip, at), l = dot(v, v); if (l > 1e-9) out.push({ at, way: scale(v, 1 / l), pow, from }); };
  for (const p of pose.pieces) {
    for (const e of p.ends || []) {
      if (e.cusp) end(add(p.c, e.dir, p.R), add(p.c, e.dir, p.R + e.h), 1.5, CUSP_FADE);
      else if (e.kind === 'crown' && e.corners.includes(Infinity)) { const cup = cupOf(p, e), up = HORN_LEN / Math.hypot(1, cup.lean); cup.rim.far.forEach((far, i) => { if (far) end(cup.past(i, 0, 0), cup.past(i, up, 0), 1, HORN_FADE); }); }
    }
    const on = ([u, v]) => [p.c[0] - u, p.c[1], p.c[2] + v];
    for (const hn of (p.plate && p.plate.horns) || []) end(on(hn.mouth), on(hn.tip), 1, HORN_FADE);
    // (a cusp in the middle of a plate stands out of it as gl3-mesh.js draws it there, emitLocalSpike)
    for (const ic of (p.plate && p.plate.interiorCones) || []) if (ic.cusp) end(ic.base, ic.tip, 1.35, CUSP_FADE);
    if (p.shape === 'tube' && p.tube) {
      const tb = p.tube, { put } = tubePlace(p);
      out.push(...runsOut(tb, put).map((e) => ({ ...e, wide: true })));
      for (const { rim, way, foot } of tubeRims(tb)) rim.far.forEach((far, i) => { const a = rim.mid(i), to = (z) => put([tb.waistR * Math.cos(a), tb.waistR * Math.sin(a), way * z]); if (far) end(to(foot + rim.high), to(foot + rim.high + HORN_LEN), 1, HORN_FADE); });
    }
  }
  return out;
}
/** From here on the figure of a flat surface that runs on pales, as a share of the way out: a strip, a wedge or a disc; a cone's side; the band (gl3-mesh.js, emitRosette and its neighbours). */
const PALES = { strip: 0.66, cone: 1 - 0.34 * 0.7, band: 0.64 };
/** The same for a flat surface's strip, tube, band or rosette. An end is longer than its tube is wide, for that is how far about its axis it reaches (leftAt). */
function runsOut(tb, put) {
  const LONG = 1.5, along = (tip, back, pale) => ({ at: put(back.map((x, k) => tip[k] + LONG * x)), way: scale(sub(put(tip), put(back.map((x, k) => tip[k] + LONG * x))), 1 / LONG ** 2), pow: 1, from: 1 - ((1 - PALES.strip) * pale) / LONG });
  const H = tb.halfH;
  if (tb.variant === 'hyperboloid' && tb.style === 'cylinder') return [1, -1].map((s) => along([0, 0, s * H], [0, 0, -s], H));
  if (tb.variant === 'strip') return tb.style === 'parallel' ? [1, -1].map((s) => along([s * H, 0, 0], [-s, 0, 0], H)) : [along([-H, 0, 0], [1, 0, 0], 1.85 * H)];
  if (tb.variant === 'rosette') return [{ at: put(tb.apex), way: [0, 0, 0], pow: 1, from: tb.style === 'cone' ? PALES.cone : PALES.strip, round: tb.reach }];
  if (tb.variant === 'mobius' && tb.style === 'open') { const P = bandPoint(tb), n = cross(P(0, 0), P(Math.PI / 2, 0)); return [{ at: put([0, 0, 0]), way: scale(n, 1 / tb.waistR), pow: 1, from: PALES.band, round: H }]; }
  return [];
}
/** The same for the Möbius band, whose open ends go on across it from its rim. */
export function bandEndsOf(p) {
  const tb = p.tube, P = bandPoint(tb), rim = bandRim(tb), at = (i, z) => add(p.c, P(2 * rim.mid(i), 1 + (rim.high + z) / tb.halfH), 1);
  return rim.far.flatMap((far, i) => { const a = far && at(i, 0), v = far && sub(at(i, HORN_LEN), a); return far ? [{ at: a, way: scale(v, 1 / dot(v, v)), pow: 1, from: HORN_FADE }] : []; });
}
/** How much is left to see of the point p: 1 all of it, 0 nothing. (An end's own points stand within 0.4 of its length from its axis) */
export function leftAt(ends, p) {
  let left = 1;
  for (const { at, way, pow, from, round } of ends) {
    const v = sub(p, at), t = dot(v, way), ww = dot(way, way);
    if (round) { const r = Math.sqrt(ww), h = r && t / r, far = Math.hypot(Math.sqrt(Math.max(0, dot(v, v) - h * h)) - r, h); left = Math.min(left, 1 - smoothstep(from, 1, far / round)); }
    else if (t > 0 && dot(v, v) - (t * t) / ww < 0.16 / ww) left = Math.min(left, 1 - smoothstep(from, 1, Math.pow(t, 1 / pow)));
  }
  return left;
}
