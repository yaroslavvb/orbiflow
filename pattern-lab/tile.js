// One tile for each copy of the surface: all that is nearer to a point than to any of its images. Mini folds into such a
// cell about a point of its own. Here the point can be moved, and the sides of the tile can be bent as Escher bent them.
import { copiesOf } from '../mini/fold.js';
import { apply, azimuth, clamp, minus, mul, near, placeOf, unit } from '../mini/math.js';
import { standing } from './sites.js';

export const SIDES = 84;

/** Cut a convex polygon of the map in which every line is straight by a line, positive outside. */
function cut(poly, line, mark) {
  const side = poly.map(({ p }) => line[0] * p[0] + line[1] * p[1] + line[2]);
  if (!side.some((d) => d > 1e-9)) return poly;
  const out = [];
  poly.forEach((a, i) => {
    const j = (i + 1) % poly.length, b = poly[j], [d, e] = [side[i], side[j]];
    const at = () => ({ p: a.p.map((x, k) => x + ((b.p[k] - x) * d) / (d - e)) });
    if (d <= 1e-9) out.push(a);
    if (d <= 1e-9 && e > 1e-9) out.push({ ...at(), mark });
    if (d > 1e-9 && e <= 1e-9) out.push({ ...at(), mark: a.mark });
  });
  return out;
}

/**
 * The tile of the point `seed`. scene: a surface of Mini.
 * { seed, frame, inradius, sides: [{ normal, inward, outward, hand, distance, shown, from, to, angle, frame, bow, wave, image }] }
 */
export function tileOf(scene, seed) {
  const { G, kind } = scene, H = kind === 'H';
  const frame = G.lift(seed), local = G.inverse(frame);
  const far = H ? 2 * Math.max(scene.reach, scene.inradius) + 3 : 99;
  const images = copiesOf(scene, seed, (p) => G.dist(p, seed), far).slice(1).filter(({ p }) => G.dist(p, seed) > 1e-4);
  const sides = images.map(({ motion, p, hand, far }) => {
    const [x, y, z] = minus(p, seed), half = far / 2;
    const offset = G.curvature ? G.curvature * z : -(x * (seed[0] + x / 2) + y * (seed[1] + y / 2));
    return { outward: motion, inward: G.inverse(motion), hand, image: p, distance: half, normal: unit([x, y, offset], 2 * G.sine(half)) };
  });
  const edge = H ? 1 : 40;
  let poly = [[-edge, -edge], [edge, -edge], [edge, edge], [-edge, edge]].map((p) => ({ p, mark: -1 }));
  sides.forEach((s, i) => {
    // The line as the tile's own frame has it, where the tile is near the pole.
    const [a, b, c] = lineFrom(frame, s.normal);
    poly = cut(poly, [a, b, c], i);
  });
  poly.forEach(({ p, mark }, i) => {
    if (mark < 0) return;
    const s = sides[mark], q = poly[(i + 1) % poly.length].p;
    Object.assign(s, { shown: true, ends: [p, q] });
  });
  // On a ball a tile can be as large as half of it, and none of its sides is on that map then.
  const kept = sides.filter((s, i) => s.shown || (kind === 'S' && i < 8)).slice(0, SIDES);
  for (const s of kept) {
    const foot = G.mix(seed, s.image, 0.5);
    s.frame = G.frame(foot, s.image, -Math.PI / 2); // along the side, with the neighbor above
    s.angle = azimuth(apply(local, s.image));
    const along = (p) => {
      const q = apply(G.inverse(s.frame), apply(frame, lifted(kind, p)));
      return kind === 'S' ? Math.atan2(q[0], q[2]) : kind === 'E' ? q[0] : Math.atanh(clamp(q[0] / q[2], -0.999999, 0.999999));
    };
    const ends = (s.ends ?? [[0, 0], [0, 0]]).map(along).map((t) => clamp(t, -1.7, 1.7)).sort((a, b) => a - b);
    [s.from, s.to] = ends;
    s.bow = s.wave = 0;
    if (s.shown && s.to - s.from < 1e-6) s.shown = false; // it only touches a corner
  }
  bend(G, kept);
  return { seed, frame, inradius: Math.min(...kept.map((s) => s.distance), 9), sides: kept };
}
const lifted = (kind, [x, y]) => {
  const k = kind === 'E' ? 1 : 1 / Math.sqrt(Math.max(1e-9, 1 + (kind === 'H' ? -1 : 1) * (x * x + y * y)));
  return [k * x, k * y, k];
};
/** A covector of the world as the frame has it. */
const lineFrom = (m, [a, b, c]) => [a * m[0] + b * m[3] + c * m[6], a * m[1] + b * m[4] + c * m[7], a * m[2] + b * m[5] + c * m[8]];

/**
 * How the sides may be bent, by Heesch's rule: what is added at one side is taken away at the side that the same motion
 * brings there. A side that is its own partner by a half-turn can only wave, and one on a mirror has to stay straight.
 */
function bend(G, sides) {
  let sign = 1;
  for (const s of sides) {
    if (!s.shown || s.done) continue;
    const t = sides.find((u) => near(u.outward, s.inward, 1e-4));
    if (!t) continue;
    // Where a step along this side goes on that one, and a step outward goes inward.
    const m = mul(G.inverse(t.frame), mul(s.inward, s.frame));
    const along = Math.sign(m[0]);
    if (t === s) s.wave = along < 0 ? 1 : 0;
    else {
      s.bow = sign;
      t.bow = -sign;
      s.wave = 0.35 * sign;
      t.wave = -0.35 * sign * along;
      sign = -sign;
    }
    s.done = t.done = true;
  }
}

/** Where the images of the point stand about each site: their angle from where that of the site begins, and how far away. */
export function cornersAt(scene, sites, seed) {
  const { G } = scene;
  return sites.list.map((s) => {
    const back = G.inverse(standing(s));
    let best = [0, 0], least = Infinity;
    if (s.order === 1) return best;
    // The stabilizer of the site brings any image to any other, so the nearest will do.
    for (const g of sites.motions) {
      const q = apply(back, apply(g, seed));
      const ideal = s.kind >= 2;
      const d = ideal ? Math.log(q[1] + q[2]) : G.dist([0, 0, 1], q);
      if (d < least - 1e-7) [least, best] = [d, ideal ? [-q[0] / (q[1] + q[2]), 1 / (q[1] + q[2])] : [azimuth(q), d]];
    }
    return best;
  });
}

/** The point whose images are as far apart as they can be, which makes the sides of a snub tiling alike where it can. */
export function evenSeed(scene, motions) {
  const { G } = scene;
  const room = (p) => {
    let least = Infinity;
    for (const g of motions) {
      const q = apply(g, p), d = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
      if (d < 2 * least + 1e-9 && g !== motions[0]) least = Math.min(least, G.dist(p, q));
    }
    return least;
  };
  // (out in a funnel there is ever more room, and no tile to see)
  const inside = (p) => G.dist(p, scene.center) < 1.5 * Math.max(scene.inradius, 0.5) && scene.walls.every((w) => w.normal[0] * p[0] + w.normal[1] * p[1] + w.normal[2] * p[2] < 1e-6);
  let best = scene.center, size = Math.max(scene.inradius, Math.min(scene.reach, 2)), most = room(best);
  for (let round = 0; round < 120; round++) {
    let found = false;
    for (let i = 0; i < 24; i++) {
      const p = placeOf(mul(G.lift(best), G.slide(size * (i % 2 ? 1 : 0.5), ((i + round / 7) * Math.PI) / 12)));
      const r = inside(p) ? room(p) : -1;
      if (r > most + 1e-9) [best, most, found] = [p, r, true];
    }
    if (!found) size *= 0.7;
  }
  return best;
}
