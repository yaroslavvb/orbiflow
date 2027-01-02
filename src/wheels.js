// wheels.js — the print that the page calls Pinwheels: a round badge at every special point of a surface, which shows the
// hand of the copy that it stands in. Its id is `wheels`, for `pinwheels` are the planks of motifs.js, in every old link.
//
// His pick of Fri 1 Jan 2027 on the Pattern Lab (pattern-lab/): "Build Pinwheels". The Quotient gives 632 and ∗632 one picture.
// Here
//   a cone point of order n   has n blades that swirl, all one way round;
//   a mirror's corner         has a star of n rays, straight, for it is its own mirror image in every mirror through it;
//   a cusp, a corner at       have the same along their horocycle: blades that lean, or bands that do not.
//   infinity
// So one counts the symbol's digits off the badges, and sees which stand on mirrors. THE HAND is the colour: blue in a copy
// that is the right way round, orange in a mirror image (`flipColor`, which every painter of strands knows), gray at a corner,
// which has no hand. Where a surface has handles, crosscaps, mirrors or funnels, badges of one blade stand in the middle of
// those hexagons that have at most one point. Where those stand is this file's choice and no fact of the surface. (∗∗2 and
// ∗2∗2 have corners in every hexagon and get none, so they are all gray.)
//
// THE DISCS never overlap. Two points share the way between them by the roots of their orders, and a disc is as large as
// the nearest of its neighbours leaves it. That is asked of the shape and never of the view, so nothing leaps under a hand,
// and under a slider each disc is the least of a few numbers that each go evenly.
//
//   wheelsOf(model)   an entry for each feature, as prints.js has them: an array (flat, round), or by the feature's key
//   badgesOf(model)   what they are made from: [{ key, kind, order, at: its frame in the feature's, home: in the model, reach }]

import { I3, ORIGIN, apply, dist, frameToward, horoDist, inv, mdot, mul, posOf, reflect, unitPt } from './hyp.js';
import { featuresOf } from './model.js';
import { playableNearH, rims, scene, CUSP_DEEP } from './pattern.js';
import { cornerFrame, cornerBase } from './collars-h.js';
import { curveFill, normalsOf, shapeKey, HORN } from './hyp-pieces.js';
import { inCollar } from './tree.js';
import { sceneByFeature } from './scene-by-feature.js';

/** Light and deep, for the right hand, its mirror image, and what has none. The same by day and by night. */
export const WHEEL_INKS = Object.freeze({
  right: Object.freeze(['#78B0DF', '#1B5383']), left: Object.freeze(['#F0AC6C', '#96510F']), none: Object.freeze(['#B9BEC7', '#5B626D']),
});
/** How far a blade is carried round from the middle of its badge to the rim, in parts of the way to the next blade. */
const LEAN = 0.42;
/** The hub that the blades of a badge hang on, as a part of its radius; the rim's line; and what is left between two badges that touch. */
const HUB = 0.03, RIM = { look: 'edge', rib: 0.011, wmax: 1.5 }, ROOM = 0.975;
/** The largest radius of a badge on the plane, in the hyperbolic plane and on the ball. */
const MOST = { E: 1.3, H: 1.3, S: 1.1 };
const weightOf = (order) => Math.sqrt(order === 1 ? 3 : Math.min(7, order));

// ---- the three geometries: a point so far off in a direction, and how far two are apart

const polar = {
  E: (r, a) => [r * Math.cos(a), r * Math.sin(a), 1],
  H: (r, a) => [Math.sinh(r) * Math.cos(a), Math.sinh(r) * Math.sin(a), Math.cosh(r)],
  S: (r, a) => [Math.sin(r) * Math.cos(a), Math.sin(r) * Math.sin(a), Math.cos(r)],
};
const apart = {
  E: (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]),
  H: dist,
  S: (p, q) => 2 * Math.asin(Math.min(1, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) / 2)),
};
/** The motion that brings the origin to p and turns nothing there. */
function stand(kind, [x, y, z]) {
  if (kind === 'E') return [1, 0, x, 0, 1, y, 0, 0, 1];
  const k = kind === 'H' ? 1 : -1, c = k / (1 + z);
  return [1 + c * x * x, c * x * y, x, c * x * y, 1 + c * y * y, y, k * x, k * y, z];
}
const undo = (kind, T) => {
  if (kind === 'H') return inv(T);
  const [a, b, x, c, d, y, e, f, g] = T;
  if (kind === 'S') return [a, c, e, b, d, f, x, y, g];
  const D = a * d - b * c;
  return [d / D, -b / D, (b * y - d * x) / D, -c / D, a / D, (c * x - a * y) / D, 0, 0, 1];
};

// ---- where the badges stand

/** On a flat or a round surface and on a tube: the points that its scene lists, or one beside each of its lines where it has none. */
function badgesListed(model, feats) {
  const { kind } = model, raw = scene(model, 7, { cache: false }), near = (c) => (kind === 'S' ? 0 : Math.hypot(c.p[0], c.p[1]));
  const sc = kind === 'H' ? sceneByFeature(raw, model, feats, new Map(feats.map((x) => [x.key, x])), feats.map(() => I3)) : raw;
  const homeOf = (list, f) => list.reduce((best, c) => (c.f === f && c.T && (!best || near(c) < near(best) - 1e-9) ? c : best), null);
  const out = [], copies = [], points = (sc.cones || []).filter((c) => !c.port || c.coset !== undefined || (kind === 'E' && model.st.rosette) || (kind === 'S' && c.order === 1));
  const add = (f, badge, list, home) => {
    const local = badge.at, p = posOf(mul(home.T, local));
    copies.push(...list.map((c) => ({ n: out.length, p: posOf(mul(c.T, local)) })));
    out.push({ key: f, ...badge, home: mul(home.T, local), p });
  };
  for (const f of [...new Set(points.map((c) => c.f))].sort((a, b) => a - b)) {
    const list = points.filter((c) => c.f === f), home = homeOf(list, f), feat = feats[f];
    const at = stand(kind, apply(undo(kind, home.T), home.p));
    const order = home.port || feat.kind === 'port' ? 1 : feat.order;
    add(f, { kind: home.corner ? 'corner' : 'cone', order, at }, list, home);
  }
  if (!out.length) {
    // (beside the first of its lines, as far off as half the way to the next line that lies along it)
    const lines = (sc.rims || []).filter((c) => c.T), first = lines.length ? Math.min(...lines.map((c) => c.f)) : -1, home = homeOf(lines, first);
    if (home) {
      let off = kind === 'S' ? 0 : feats[first].kind === 'funnel' ? 0 : 0.6;
      if (kind === 'E') {
        const back = undo('E', home.T);
        let next = Infinity;
        for (const c of lines) {
          const L = mul(back, c.T), d = L[5];
          if (Math.abs(L[3]) < 1e-6 && d > 1e-6) next = Math.min(next, d);
        }
        off = Number.isFinite(next) ? next / 2 : 0.6;
      }
      add(first, { kind: 'cone', order: 1, at: kind === 'H' ? stand('H', [0, Math.sinh(off), Math.cosh(off)]) : kind === 'S' ? I3 : stand('E', [0, off, 1]) }, lines.filter((c) => c.f === first), home);
    }
  }
  const far = apart[kind];
  for (const b of out) {
    let r = MOST[kind];
    for (const c of copies) {
      const d = far(b.p, c.p);
      if (d > 1e-6) r = Math.min(r, (d * weightOf(b.order)) / (weightOf(b.order) + weightOf(out[c.n].order)));
    }
    b.reach = ROOM * r;
  }
  // (every copy of each that the walk found, for who asks what stands about one: triskele.js)
  out.copies = copies;
  return out;
}

/**
 * Where the first blade of a badge begins: an angle in its frame, or a part of a cusp's turn. Its frame goes by how the surface is cut,
 * and until Sat 2 Jan 2027 every badge of 2345 turned at a Cut. So it goes by the points about it, each with a say that fades with its
 * distance and is another for each feature: a mean of their directions, taken round the n-th part of a turn that is the badge's own.
 */
function phaseOf(model, b) {
  if (b.kind !== 'cone' && b.kind !== 'cusp') return 0;
  const near = b.near || playableNearH(model, posOf(b.home), b.kind === 'cusp' ? 1.6 : 1.8), back = inv(b.home);
  let x = 0, y = 0;
  for (const c of near ? [...near.cones.map((c) => [c.f, c.p]), ...near.corners.map((c) => [-1 - c.k, c.p])] : []) {
    const q = apply(back, c[1]), up = 1 / (q[1] + q[2]), d = Math.hypot(q[0], q[1]);
    if (b.kind === 'cone' && d < 1e-5) continue;
    const a = b.kind === 'cusp' ? (2 * Math.PI * q[0]) * up : b.order * Math.atan2(q[1], q[0]), w = (b.kind === 'cusp' ? up ** 4 : Math.exp(-4 * Math.acosh(Math.max(1, q[2])))) * (1 + 0.37 * Math.abs(c[0]));
    x += w * Math.cos(a); y += w * Math.sin(a);
  }
  return x || y ? Math.atan2(y, x) / (b.kind === 'cusp' ? 2 * Math.PI : b.order) : 0;
}

/** On a surface of pairs of pants: its points, and the middles of those hexagons that have at most one. */
function badgesOfPants(model, feats) {
  const { st, geo } = model, out = [], world = (y, F) => mul(geo.M[y], F);
  const cusps = feats.some((x) => x.kind === 'cusp' || x.kind === 'ideal-corner') ? rims(model, {}, 1, { own: 1, raw: true, make: (info) => Math.min(...info.rs) - (info.kind === 'cusp' ? CUSP_DEEP : 0) }) : {};
  st.orders.forEach((order, f) => {
    const h = geo.home[f], own = cornerFrame(geo, f), ideal = order === Infinity;
    out.push({ key: 'f' + f, kind: ideal ? 'cusp' : 'cone', order, at: ideal ? I3 : own, home: world(h.y, own), y: h.y, i: h.i });
  });
  (st.corners || []).forEach((order, k) => {
    const h = geo.corner && geo.corner[k];
    if (!h) return;
    const ideal = order === Infinity;
    out.push({ key: 'k' + k, kind: ideal ? 'horn' : 'corner', order, at: I3, home: world(h.y, cornerBase(geo.hex[h.y], h.i, !!st.pants[h.y][1].twin)), y: h.y, i: h.i });
  });
  const isIdeal = (b) => b.kind === 'cusp' || b.kind === 'horn', numbered = new Map(out.map((b) => [b.key, b]));
  for (const b of out) b.reach = isIdeal(b) ? Math.min(0.9, cusps[b.key] ?? 0) : MOST.H;
  for (const b of out) {
    if (isIdeal(b)) continue;
    const p = posOf(b.home), w = weightOf(b.order);
    // (where so many copies stand about that the walk gives up, the next ones are near: what lies beyond a shorter walk leaves a disc at least that large)
    let got = null, seen = 2 * MOST.H;
    for (; seen > 0.2 && !got; seen *= 0.7) { got = playableNearH(model, p, seen); if (got) break; }
    b.reach = Math.min(b.reach, got ? (seen * w) / (w + Math.sqrt(7)) : 0.1);
    if (!got) continue;
    b.near = got;
    for (const c of [...got.cones.map((c) => ({ key: 'f' + c.f, p: c.p })), ...got.corners.map((c) => ({ key: 'k' + c.k, p: c.p }))]) {
      const d = dist(p, c.p), other = numbered.get(c.key);
      if (d > 1e-5 && other) b.reach = Math.min(b.reach, (d * w) / (w + weightOf(other.order)));
    }
    for (const c of [...got.ideal.map((c) => ({ key: 'f' + c.f, X: c.X })), ...got.tips.map((c) => ({ key: 'k' + c.k, X: c.X }))]) {
      const other = numbered.get(c.key);
      if (other) b.reach = Math.min(b.reach, horoDist(p, c.X) - other.reach);
    }
  }

  // A cusp goes as far as the points about it leave room, and half-way to the next cusp: asked at its horocycle, where one turn of it goes by.
  for (const b of out) {
    if (!isIdeal(b) || (cusps[b.key] !== undefined && (st.pants.length > 1 || feats.some((x) => x.key[0] === 'c')))) continue;
    const X = apply(b.home, [0, -1, 1]), got = playableNearH(model, posOf(b.home), 2.4) || playableNearH(model, posOf(b.home), 1.4);
    if (!got) continue;
    let most = 0.9;
    for (const c of [...got.cones.map((c) => ({ key: 'f' + c.f, p: c.p })), ...got.corners.map((c) => ({ key: 'k' + c.k, p: c.p }))]) { const other = numbered.get(c.key); if (other) most = Math.min(most, horoDist(c.p, X) - other.reach); }
    for (const z of [...got.ideal, ...got.tips]) { const g = -mdot(X, z.X) / 2; if (g > 1e-6) most = Math.min(most, Math.log(g) / 2); }
    b.reach = Math.max(b.reach, most);
  }

  // The lines of the surface list each of its copies once, and so a badge anywhere can hang on one of them.
  const hosts = [];
  for (const x of feats) {
    const id = x.key[0] === 'c' ? x.key.replace(/^c|[+-]$/g, '') : '';
    const sides = id && geo.sides[id];
    if (!sides) continue;
    const sd = x.key.endsWith('-') ? sides[0] : x.key.endsWith('+') ? sides[1] : st.mirrorDouble === 'half-funnel' || st.mirrorDouble === 'two-border' ? sides[0] : sides.find((s) => s && !inCollar(st.pants[s.y]));
    if (sd) hosts.push({ key: x.key, back: inv(world(sd.y, geo.hex[sd.y].end[sd.i].K)) });
  }
  if (hosts.length) {
    const ownOf = (y) => out.filter((b) => b.y === y), takes = (y) => { const H = geo.hex[y]; return !H.flat && H.verts.length >= 3 && !inCollar(st.pants[y]) && ownOf(y).length < 2; };
    const offCuff = (p, e) => Math.abs(Math.asinh(mdot(p, e.n))), cuffOf = (y, i) => st.pants[y][i].c;
    // (a point's disc may reach over a cuff, and the badge beyond it gives way, but by less than half)
    // (where no hexagon takes one, nothing has to: a disc that ended at the cuffs there changed with every Cut, `2345`, Sat 2 Jan 2027)
    const over = new Map(), sideKey = (y, i) => y + ':' + i, any = st.pants.some((_, y) => takes(y));
    for (const b of any ? out : []) {
      if (isIdeal(b)) continue;
      const H = geo.hex[b.y], P = H.end[b.i].P;
      H.end.forEach((e, i) => {
        const beyond = e.kind === 'cuff' && (geo.sides[cuffOf(b.y, i)] || []).find((x) => x && !(x.y === b.y && x.i === i));
        if (!beyond) return;
        // (nor through a narrow pair of pants beyond it and out of that again, where a badge may stand once more: 222∗ at long Lengths)
        const room = offCuff(P, e), G = geo.hex[beyond.y], key = sideKey(beyond.y, beyond.i);
        b.reach = Math.min(b.reach, Math.max(0.05, room + (G.flat ? 0 : 0.45 * offCuff(G.centre, G.end[beyond.i]))));
        over.set(key, Math.max(over.get(key) || 0, b.reach - room));
      });
    }
    const w1 = weightOf(1), added = [];
    st.pants.forEach((ends, y) => {
      if (!takes(y)) return;
      const H = geo.hex[y], c = H.centre;
      let r = Math.min(MOST.H, ...normalsOf(H.verts).map((n) => Math.asinh(-mdot(c, n))));
      H.end.forEach((e, i) => { if (e.kind === 'cuff') r = Math.min(r, offCuff(c, e) - (over.get(sideKey(y, i)) || 0)); });
      for (const b of ownOf(y)) {
        const e = H.end[b.i];
        if (isIdeal(b)) { const g = horoDist(c, e.X); b.reach = Math.min(b.reach, g - 0.7 * r); r = Math.min(r, g - b.reach); continue; }
        const d = dist(c, e.P), w = weightOf(b.order);
        b.reach = Math.min(b.reach, (d * w) / (w + w1));
        r = Math.min(r, d - b.reach);
      }
      if (!(r > 0.12)) return;
      const toward = H.verts[0], frames = [frameToward(c, toward)], seam = H.sides.find((s) => s.seam !== undefined);
      // (the other hexagon of the pair of pants is this one beyond a seam. Where the seams are mirrors it is no other)
      if (seam && !st.mirrorDouble) {
        const S = reflect(normalsOf([H.verts[seam.from], H.verts[(seam.from + 1) % H.verts.length], c])[0]);
        frames.push(frameToward(unitPt(apply(S, c)), unitPt(apply(S, toward))));
      }
      frames.forEach((F, par) => {
        const home = world(y, F), host = hosts.reduce((best, h) => { const at = mul(h.back, home); return !best || at[8] < best.at[8] - 1e-6 ? { key: h.key, at } : best; }, null);
        added.push({ key: host.key, kind: 'cone', order: 1, at: host.at, home, reach: r, tile: { y, par, c } });
      });
    });
    out.push(...added);
  }
  for (const b of out) b.reach = isIdeal(b) ? b.reach - 0.02 : ROOM * b.reach;
  for (const b of out) b.phase = phaseOf(model, b);
  return out;
}

const keyOf = (model) => {
  const { st } = model;
  if (model.kind === 'H') return 'H' + shapeKey(st);
  return [model.kind, st.key, st.len, st.tw, st.n, (st.pair || []).join(''), (st.other || []).join('')].join(':');
};
const standing = (model, feats) => (model.kind === 'H' && !model.st.elementary ? badgesOfPants(model, feats) : badgesListed(model, feats));
function made(model) {
  const key = keyOf(model);
  if (!model._wheels || model._wheels.key !== key) {
    const feats = featuresOf(model);
    model._wheels = { key, feats, badges: standing(model, feats), frames: model.geo?.M, entries: null };
  }
  return model._wheels;
}
/**
 * The badges of a surface, as they stand in the picture now: each has its `home` there, and the picture slides on. Kept from before a hand had moved it, the homes had other neighbors in the picture of now, and the
 * Triskele's cells, which are made only once it is chosen, came out in pieces on every hyperbolic surface (found Sat 2 Jan 2027).
 */
export function badgesOf(model) {
  if (model.kind === 'B') return [];
  const got = made(model), frames = model.geo?.M;
  if (got.frames !== frames) Object.assign(got, { badges: standing(model, got.feats), frames });
  return got.badges;
}

// ---- what a badge looks like, in its feature's frame

// How finely a side is laid: curveFill takes two steps a side and one more for every .45 of its length. Few do, for the painters lay a curve through them. Twice as many points and the canvas,
// which gives a first picture so many and no more, left most badges of Riemann's sphere out for their mean. (On the ball it draws straight from point to point, and there are few badges.)
const steps = (n) => 0.45 * n;
const fillOf = (sides, [light, flip], reach, h) => {
  const got = curveFill(sides, light, flip);
  return got && Object.assign(got, { reach, h });
};
function wheel(kind, { kind: what, order, at, reach: R, phase = 0 }) {
  const on = (r, a) => apply(at, polar[kind](r, a)), isStar = what === 'corner', tau = 2 * Math.PI, w = tau / order;
  const inks = isStar ? [WHEEL_INKS.none, WHEEL_INKS.none] : [WHEEL_INKS.right, WHEEL_INKS.left], light = inks.map((x) => x[0]), deep = inks.map((x) => x[1]);
  const more = kind === 'S' ? 2 : 1, fine = (order > 24 ? 2 : order > 9 ? 4 : order > 4 ? 6 : 8) * more, hub = HUB * R, lean = isStar ? 0 : -LEAN * w, h = 0.16 * R;
  // (a corner's first mirror is its axis: its deep rays lie on one sort of mirror and its light ones on the other)
  const first = isStar ? -w / 4 : phase;
  const turned = (r, a) => on(r, a + lean * (r / R) ** 2), sides = [], blades = [];
  for (let k = 0; k < order; k++) {
    const a = first + k * w, b = a + w / 2, c = a + w;
    sides.push({ len: steps(fine), at: (t) => turned(hub + (R - hub) * t, a) });
    sides.push({ len: steps(Math.max(1, Math.ceil((14 * more) / order))), at: (t) => turned(R, a + (b - a) * t) });
    sides.push({ len: steps(fine), at: (t) => turned(R - (R - hub) * t, b) });
    // (On the ball each blade is an outline of its own. The first picture there is the canvas's, which goes round by the ball's limb where an outline comes back over it
    // once. One with all the blades comes back at each of them, and the whole ball was filled.)
    if (kind === 'S') blades.push(fillOf([...sides.splice(0), { len: steps(2), at: (t) => turned(hub, b + (a - b) * t) }], deep, R, h));
    else sides.push({ len: steps(2), at: (t) => turned(hub, b + (c - b) * t) });
  }
  const N = (R > 0.8 ? 48 : 32) * more, rim = Array.from({ length: N }, (_, k) => on(R, (tau * k) / N)), ring = () => rim.map((p) => p.slice());
  // (light: a copy of a few pixels is laid with a tenth of the corners, chain-gl-geom.js. Most copies on a disc are such ones)
  return [
    Object.assign(ring(), { open: false, look: 'fill', light: true, color: light[0], flipColor: light[1], reach: R, h: (tau / N) * R }),
    ...(blades.length ? blades : [Object.assign(fillOf(sides, deep, R, h), { light: 'cut' })]),
    Object.assign(ring(), { open: false, ...RIM, color: deep[0], flipColor: deep[1], reach: R, h: (tau / N) * R }),
  ];
}
/** One turn of a cusp, or of a corner at infinity, in the frame on its horocycle of length 1 with the cusp on its right. */
function comb({ kind: what, reach: R, phase = 0 }) {
  const isStar = what === 'horn', inks = isStar ? [WHEEL_INKS.none, WHEEL_INKS.none] : [WHEEL_INKS.right, WHEEL_INKS.left], light = inks.map((x) => x[0]), deep = inks.map((x) => x[1]);
  const pt = (u, b) => { const Y = Math.exp(-b), q = u * u + Y * Y; return [u / Y, (1 - q) / (2 * Y), (1 + q) / (2 * Y)]; };
  const low = R - HORN, lean = isStar ? 0 : -0.5 * LEAN, edge = (u) => (b) => pt(u + lean * (b - R), b), side = (u, down) => { const at = edge(u); return { len: steps(20), at: (t) => at(down ? R + (low - R) * t : low + (R - low) * t) }; };
  const along = (u, v, b) => ({ len: steps(b === R ? 10 : 2), at: (t) => pt(u + (v - u) * t + lean * (b - R), b) });
  // (a hair wider than its turn, so that no ground shows between two of them)
  const band = (u, v, ink) => fillOf([side(u, true), along(u, v, low), side(v, false), along(v, u, R)], ink, Math.max(0.5, Math.abs(R) + 0.5), 0.1);
  const N = 16, rim = Array.from({ length: N + 1 }, (_, k) => pt(k / N - 0.5, R));
  return [
    band(-0.502, 0.502, light),
    ...(isStar ? [band(-0.125, 0.125, deep), band(0.375, 0.5, deep), band(-0.5, -0.375, deep)] : [band(phase - 0.25, phase + 0.25, deep)]),
    Object.assign(rim, { open: true, ...RIM, color: deep[0], flipColor: deep[1], h: Math.exp(R) / N, i0: 0, prev: pt(-0.5 - 1 / N, R), next: pt(0.5 + 1 / N, R) }),
  ];
}

export function wheelsOf(model) {
  if (!model || model.kind === 'B') return [];
  const got = made(model);
  if (got.entries) return got.entries;
  const byKey = new Map();
  for (const b of got.badges) {
    if (!(b.reach > 0.01) && b.kind !== 'cusp' && b.kind !== 'horn') continue;
    const strands = (b.kind === 'cusp' || b.kind === 'horn' ? comb(b) : wheel(model.kind, b)).filter(Boolean);
    const list = byKey.get(b.key) || byKey.set(b.key, []).get(b.key), off = model.kind === 'E' ? Math.hypot(b.at[2], b.at[5]) : model.kind === 'H' && b.kind === 'cone' ? dist(ORIGIN, posOf(b.at)) : 0;
    list.push(...strands);
    list.reach = Math.max(list.reach || 0, off + Math.abs(b.reach));
  }
  const entryAt = (key) => { const list = byKey.get(key) || []; return Object.assign(list, { strands: true, asSeen: true, reach: list.reach || 0 }); };
  if (model.kind === 'H') {
    got.entries = {};
    for (const x of got.feats) got.entries[x.key] = entryAt(model.st.elementary ? x.i : x.key);
    for (const key of byKey.keys()) if (typeof key === 'string') got.entries[key] = entryAt(key);
  } else got.entries = got.feats.map((x) => entryAt(x.i));
  return got.entries;
}
