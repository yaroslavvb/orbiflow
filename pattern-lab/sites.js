// The places of a surface that a pattern can hold on to, each with a frame that says where its angle begins: every cone
// point, corner and cusp, and on a surface that has too few of them some points that are nobody's, as in Mini's Pebbles.
//
// A site is given to the shader as the motion that brings a point into its frame. That motion turns the plane over where
// the copy is a mirror image, so a pattern written in the frame of a site is left-handed there by itself.
import { copiesOf, homeOf } from '../mini/fold.js';
import { ORIGIN, TAU, TIP, apply, azimuth, dot, flip, leastBy, mul, near, placeOf, range } from '../mini/math.js';

export const MOST = 72; // sites in the shader
export const CONE = 0, CORNER = 1, CUSP = 2, HORN = 3; // what stands there, and a horn is a cusp between two mirrors

const isIdeal = (s) => s.kind >= CUSP;
/** How far q is from a site, which for a cusp is how far it is from the horocycle through its frame, less inside. */
export function gapTo(G, s, q) {
  if (!isIdeal(s)) return G.dist(placeOf(s.frame), q);
  const [, y, z] = apply(G.inverse(s.frame), q);
  return Math.log(Math.max(1e-12, y + z));
}
function between(G, a, b) {
  if (!isIdeal(a)) return gapTo(G, b, placeOf(a.frame));
  if (!isIdeal(b)) return gapTo(G, a, placeOf(b.frame));
  const [p, q] = [a, b].map((s) => apply(s.frame, TIP));
  return Math.log(Math.max(1e-12, -G.form(p, q) / 2));
}
const same = (G, a, b) =>
  isIdeal(a) === isIdeal(b) &&
  (isIdeal(a) ? Math.abs(G.form(apply(a.frame, TIP), apply(b.frame, TIP))) < 1e-5 : near(placeOf(a.frame), placeOf(b.frame), 1e-5));

/** The motions of the group that matter about the cell. */
const around = (scene, far) => copiesOf(scene, scene.center, (p) => scene.G.dist(p, scene.center), far).map((c) => c.motion);

/** A cusp's period along the horocycle of its frame, and with mirrors where one of them stands. */
function periodOf(G, frame, motions) {
  const back = G.inverse(frame);
  let period = Infinity, mirror = null;
  for (const g of motions) {
    const m = mul(back, mul(g, frame));
    const t = apply(m, TIP);
    if (Math.hypot(t[0], t[1] + 1, t[2] - 1) > 1e-4) continue;
    const [x, y, z] = apply(m, ORIGIN);
    const step = x / (y + z);
    if (G.hand(m) < 0) mirror = mirror == null || Math.abs(step / 2) < Math.abs(mirror) ? step / 2 : mirror;
    else if (Math.abs(step) > 1e-5) period = Math.min(period, Math.abs(step));
  }
  return { period, mirror };
}

/** Places all over the cell, each with how much room it has up to its own copies. */
function samples(scene, far) {
  const { G, world, walls, center, vertices } = scene;
  const spiral = range(360).map((i) => apply(world, G.polar(far * Math.sqrt((i + 0.5) / 360), 2.39996 * i)));
  const corners = vertices.filter((v) => !v.ideal).map((v) => G.mix(center, v, 0.999));
  return [...spiral, ...corners].map((at) => {
    const p = placeOf(homeOf(scene, G.lift(at)));
    return { p, own: 0.75 * Math.min(9, ...walls.map((w) => G.dist(p, apply(w.inward, p)))), depth: 9 };
  });
}

/**
 * The sites that shape the pattern in the cell. scene: a surface of Mini; cover: how far a place may be from the nearest
 * site before another is laid, in the units of the geometry.
 * { list: [{ kind, order, number, frame, hand, reach, turn }], kinds: how many there are on the surface, own: how many of them are features }
 */
export function sitesOf(scene, cover = { S: 0.95, E: 1.1, H: 1.15 }[scene.kind]) {
  const { G, center, reach, inradius, kind, walls } = scene;
  const ball = kind === 'S', open = !ball && walls.some((w) => !w.to);
  const far = ball ? Math.PI : Math.max(reach, inradius) + (open ? 1.5 : 0);
  const places = samples(scene, far);
  const motions = around(scene, ball ? 9 : 2 * far + 1);
  const kinds = [], all = [];

  function lay(site) {
    const number = kinds.length;
    const copies = [];
    for (const g of motions) {
      const frame = mul(g, site.frame);
      const copy = { ...site, number, frame, hand: G.hand(frame) };
      if (!copies.some((c) => same(G, c, copy))) copies.push(copy);
    }
    for (const c of copies) places.forEach((place) => (place.depth = Math.min(place.depth, Math.max(0, gapTo(G, c, place.p)))));
    kinds.push(copies[0]);
    all.push(...copies);
  }
  // From a place on to where it is farthest from its own copies and from the sites there are.
  function roomiest(p) {
    const size = (p) => {
      let least = ball ? 1.6 : open ? 2 : 3.2;
      for (const g of motions) {
        const d = G.dist(p, apply(g, p));
        if (d > 1e-7) least = Math.min(least, d);
      }
      for (const c of all) least = Math.min(least, 1.15 * (gapTo(G, c, p) + (isIdeal(c) ? 0.7 : 0)));
      return least;
    };
    let best = p, most = size(p), step = 0.3;
    for (let round = 0; round < 40 && step > 1e-3; round++) {
      const next = range(8).map((i) => placeOf(mul(G.lift(best), G.slide(step, (i * TAU) / 8 + round))));
      const sizes = next.map(size), i = sizes.indexOf(Math.max(...sizes));
      if (sizes[i] > most + 1e-6) [best, most] = [next[i], sizes[i]];
      else step *= 0.6;
    }
    return placeOf(homeOf(scene, G.lift(best)));
  }
  for (const f of scene.features) {
    if (!f.order) continue;
    const home = mul(f.home, flip(G.hand(f.home), 1)); // the right way round
    if (f.order === Infinity) {
      const { period, mirror } = periodOf(G, home, motions);
      if (!isFinite(period)) continue;
      const frame = mirror == null ? home : mul(home, horoBy(mirror));
      lay({ kind: mirror == null ? CUSP : HORN, order: Infinity, period, frame });
    } else lay({ kind: f.kind === 'corner' ? CORNER : CONE, order: f.order, frame: home });
  }
  const own = kinds.length;
  const widest = () => Math.max(...places.map((p) => p.depth));
  const room = ({ own, depth }) => Math.sqrt(depth * Math.min(own, depth));
  // Features that do not lie too thin need nobody's points between them.
  const enough = own > 1 ? 1.6 * cover : cover;
  const most = own + Math.max(1, Math.min(10, Math.ceil(scene.area / 3)));
  const sparse = Math.max(enough, 0.5 * Math.sqrt(scene.area / Math.PI));
  while (kinds.length < most && (!kinds.length || widest() > sparse)) {
    // In an open surface there is ever more room outward. Begin in the middle, where one looks.
    const middle = open && !kinds.some((s) => s.order === 1);
    lay({ kind: CONE, order: 1, frame: G.lift(roomiest(middle ? center : leastBy(places, (place) => -room(place), 1e-6).p)) });
  }

  // An angle begins on the way to the nearest other site, and at a corner along the mirror that is nearest to that way.
  for (const s of kinds) {
    if (isIdeal(s)) continue;
    const p = placeOf(s.frame);
    const others = all.filter((c) => !same(G, c, s) && !isIdeal(c));
    const next = others.length ? leastBy(others, (c) => G.dist(p, placeOf(c.frame)) + 1e-3 * c.number, 1e-6) : null;
    const to = next ? azimuth(apply(G.inverse(s.frame), placeOf(next.frame))) : 0;
    s.turn = to;
    if (s.kind !== CORNER) continue;
    const back = G.inverse(s.frame);
    const rays = motions.flatMap((g) => {
      const m = mul(back, mul(g, s.frame));
      if (G.hand(m) > 0 || !near(placeOf(m), ORIGIN, 1e-5)) return [];
      const a = Math.atan2(m[3], m[0]) / 2;
      return [a, a + TAU / 2];
    });
    if (rays.length) s.turn = leastBy(rays, (a) => -Math.cos(a - to), 1e-6);
  }
  for (const s of all) s.turn = kinds[s.number].turn;

  // Discs about the sites that touch and do not overlap. One of a high order gets the larger share.
  const weight = (s) => Math.sqrt(Math.min(7, s.order === 1 ? 3 : s.order));
  for (const s of kinds) {
    if (isIdeal(s)) continue;
    const shares = all.filter((c) => !isIdeal(c) && !same(G, c, s)).map((c) => (between(G, s, c) * weight(s)) / (weight(s) + weight(c)));
    s.reach = Math.min(ball ? 1.2 : 1.6, ...shares);
  }
  for (const s of kinds.filter(isIdeal)) {
    const shares = all.filter((c) => !same(G, c, s)).map((c) => (isIdeal(c) ? between(G, s, c) / 2 : between(G, s, c) - kinds[c.number].reach));
    s.reach = Math.min(...shares);
    if (!isFinite(s.reach)) s.reach = 0;
  }
  for (const s of all) s.reach = kinds[s.number].reach;

  // Only what is nearest to some place of the cell, or next to nearest, can be seen in it.
  for (const s of all) s.share = Infinity;
  const near2 = places.map((place) => {
    const gaps = all.map((s) => gapTo(G, s, place.p) - s.reach);
    const least = Math.min(...gaps);
    gaps.forEach((g, i) => (all[i].share = Math.min(all[i].share, g - least)));
    return least;
  });
  const list = all.filter((s) => s.share < 0.9).sort((a, b) => a.share - b.share).slice(0, MOST);
  // In the widest cells the motions above are not all there are, so look once more at those that are seen together.
  for (const s of list) for (const c of list) {
    if (s === c || isIdeal(s) || isIdeal(c)) continue;
    kinds[s.number].reach = Math.min(kinds[s.number].reach, (between(G, s, c) * weight(s)) / (weight(s) + weight(c)));
  }
  for (const s of all) s.reach = kinds[s.number].reach;
  return { list, kinds, own, widest: Math.max(...near2), motions };
}
function horoBy(t) {
  const h = (t * t) / 2;
  return [1, t, t, -t, 1 - h, -h, t, h, 1 + h];
}
/** The frame of a site with its angle from where that begins. */
export function standing(s) {
  if (isIdeal(s)) return s.frame;
  const [c, n] = [Math.cos(s.turn), Math.sin(s.turn)];
  return mul(s.frame, [c, -n, 0, n, c, 0, 0, 0, 1]);
}
export const lineAt = (w, p) => dot(w.normal, p);
