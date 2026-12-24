// skin-hand.js — the side of the pattern that a closed figure wears. Pure: no DOM, no WebGL.
//
// Where a surface has a mirror or a cross-cap, its sheet is told a place in the pattern in two ways: as one tile of it, or as that tile's mirror image on the other side of the mirror. The two look
// alike in most prints, and it was left to chance which of them a figure wore. Unfold lays the tile down so that the eye sees the pattern as it is. A hat (3∗3, 2∗22, 5∗: a disc with a cone point and
// a mirror's rim), a dome, a ball with a cross-cap wore the other one; and the Pebbles, whose mirror images have colours of their own since his ask of Mon 7 Dec 2026, changed them all at the
// press of Unfold (seen on Thu 24 Dec 2026). So such a figure is told as the tile beyond the mirror. As its places would then be a mirror image themselves, their picture is turned over too, about
// the line that goes up through its middle: the pattern is still seen from its front.
//
//   asItOpens({ mesh, home, from, sheet, … }, model)  -> the same, or the figure told so (skin-sheet.js, placesOf)
//   seenOver({ pos, uv, tri }, { centre, radius })     does the eye see the pattern on that sheet as its mirror image, where the tile will lie as the sheet does? (open-shape.js, layOf)

import { PLANES, onto } from './three-planes.js';
import { det, mul } from './hyp.js';
import { overIn } from './skin-rigid.js';
import { oneSided } from './seam-light.js';

/** The mirror image left for right of a flat picture, and of its places as vectors. */
const OVER = Object.freeze([-1, 0, 0, 0, 1, 0, 0, 0, 1]);
/** A body is cut open in front, and its tile lies as what stands behind does: that much of it, by its area, has to stand so far behind the middle, in shares of the figure's radius. */
const BEHIND = 0.02, BACK = 0.1;
/** A point stands on a mirror's rim that is no farther from it, in shares of the radius. */
const ON_RIM = 2e-3;

export function seenOver({ pos, uv, tri }, { centre: [cx, cy, cz], radius }) {
  let all = 0, sum = 0, back = 0, behind = 0;
  for (let t = 0; t < tri.length; t += 3) {
    const a = 3 * tri[t], b = 3 * tri[t + 1], c = 3 * tri[t + 2], p = 2 * tri[t], q = 2 * tri[t + 1], r = 2 * tri[t + 2];
    // (the eye stands in +y, with −x to its right and z up: open-shape.js, PAPER)
    const seen = (pos[a] - pos[b]) * (pos[c + 2] - pos[a + 2]) - (pos[b + 2] - pos[a + 2]) * (pos[a] - pos[c]);
    const its = (uv[q] - uv[p]) * (uv[r + 1] - uv[p + 1]) - (uv[q + 1] - uv[p + 1]) * (uv[r] - uv[p]), signed = its < 0 ? -seen : seen;
    all += Math.abs(seen); sum += signed;
    if ((pos[a + 1] + pos[b + 1] + pos[c + 1]) / 3 - cy < -BEHIND * radius) { behind += Math.abs(seen); back += signed; }
  }
  return (behind > BACK * all ? back : sum) < 0;
}

/** Two places on one straight line of the sheet's mirrors, far apart; null where none is found. The rims are told as lines in space, and the points of the border that stand on one are asked where they lie. */
function onMirror({ pos, places, tri }, { rails, radius }, plane) {
  const n = pos.length / 3, once = new Map(), near = (ON_RIM * radius) ** 2, known = new Map();
  for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) { const a = tri[t + k], b = tri[t + (k + 1) % 3], key = a < b ? a * n + b : b * n + a; once.set(key, !once.has(key)); }
  const onRim = (i) => {
    if (known.has(i)) return known.get(i);
    const x = pos[3 * i], y = pos[3 * i + 1], z = pos[3 * i + 2];
    let on = false;
    for (const { points: l, closed } of rails) for (let j = closed ? 0 : 1; j < l.length && !on; j++) {
      const p = l[j ? j - 1 : l.length - 1], q = l[j], u = q[0] - p[0], v = q[1] - p[1], w = q[2] - p[2], s = Math.max(0, Math.min(1, ((x - p[0]) * u + (y - p[1]) * v + (z - p[2]) * w) / Math.max(1e-18, u * u + v * v + w * w)));
      on = (p[0] + s * u - x) ** 2 + (p[1] + s * v - y) ** 2 + (p[2] + s * w - z) ** 2 < near;
    }
    known.set(i, on);
    return on;
  };
  const at = (i) => [places[3 * i], places[3 * i + 1], places[3 * i + 2]], rim = [];
  for (const [key, alone] of once) if (alone) { const b = key % n, a = (key - b) / n; if (onRim(a) && onRim(b)) rim.push([a, b, plane.dist(at(a), at(b))]); }
  if (!rim.length) return null;
  const [a, b] = rim.reduce((m, e) => (e[2] > m[2] ? e : m)), line = plane.line(at(a), at(b));
  let best = null, far = 0;
  // (as far apart as its points go, for the motion is as good as they are)
  for (const i of new Set(rim.flatMap(([p, q]) => [p, q]))) if (Math.abs(plane.off(at(i), line)) < 1e-6) { const d = plane.dist(at(a), at(i)); if (d > far) { far = d; best = i; } }
  return best === null ? null : [at(a), at(best)];
}

export function asItOpens(out, model) {
  // (the rims as the mesh has them, where it has been put on the figure itself: skin-smooth.js)
  const { mesh, sheet, home, from, rails = sheet.rails } = out, plane = PLANES[model.kind === 'H' ? 1 : model.kind === 'E' ? 0 : -1];
  if (!(rails?.length || oneSided(model)) || !seenOver(mesh, sheet)) return out;
  // the motion that turns the pattern over: on a flat or a round surface it is one of the few that the group has, and on a hyperbolic one the mirror that the rim lies on
  let g = null;
  if (model.kind === 'H') { const l = onMirror(mesh, { rails, radius: sheet.radius }, plane); g = l && mul(mul(home, onto(plane, l[0], l[1], l[0], l[1], -1)), from); }
  else g = overIn(model, [home[2], home[5], home[8]]);
  if (!g || !(det(g) < 0)) return out;
  const uv = mesh.uv.slice(), places = mesh.places.slice();
  for (let i = 0; i < uv.length; i += 2) uv[i] = -uv[i];
  for (let i = 0; i < places.length; i += 3) places[i] = -places[i];
  const there = mul(mul(g, home), OVER);
  return { ...out, mesh: { ...mesh, uv, places }, home: there, from: plane.inv(there) };
}
