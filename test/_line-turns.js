// _line-turns.js — by how much a straight line of the pattern turns on a painted figure within a short way: what the eye sees as a tooth on a stone's edge and as a spike on a line (crown-mouths.test.js).
import { dot3 as dot } from '../src/gl-math.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], long = (a) => Math.hypot(...a), next = (h) => (h % 3 === 2 ? h - 2 : h + 1);

/**
 * At `many` points spread evenly over the figure by its area, those that near(p) picks, the greatest turn over twelve ways through each: from where a line of the pattern comes in, the share `within` of the figure's radius before the
 * point, to where it goes out, as far behind it. In degrees, the least first. (A hundredth of the radius is four or five pixels on his laptop.)
 */
export function turnsOf({ mesh, radius }, near = () => true, { within = 0.01, many = 1500, ways = 12 } = {}) {
  const { pos, places, tri } = mesh.at(1), n = pos.length / 3, far = within * radius, twin = new Int32Array(tri.length).fill(-1), open = new Map(), at = (A, v) => [A[3 * v], A[3 * v + 1], A[3 * v + 2]], area = [0], out = [];
  for (let h = 0; h < tri.length; h++) { const a = tri[h], b = tri[next(h)], g = open.get(b * n + a); if (g === undefined) open.set(a * n + b, h); else { twin[h] = g; twin[g] = h; } }
  for (let t = 0; t < tri.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => at(pos, tri[t + k])); area.push(area.at(-1) + (near([0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3)) ? long(cross(sub(b, a), sub(c, a))) : 0)); }
  for (let k = 0, t = 0; k < many; k++) {
    while (area[t + 1] < ((k + 0.5) / many) * area.at(-1)) t++;
    let f = (k * 0.7548776662) % 1, g = (k * 0.5698402909) % 1;
    if (f + g > 1) { f = 1 - f; g = 1 - g; }
    const v = [0, 1, 2].map((i) => tri[3 * t + i]), mix = (A) => { const [a, b, c] = v.map((i) => at(A, i)); return [0, 1, 2].map((i) => (1 - f - g) * a[i] + f * b[i] + g * c[i]); }, from = mix(pos), p = mix(places), r = Math.hypot(p[0], p[1]) || 1, [x, y] = [p[0] / r, p[1] / r], e = [[x * p[2], y * p[2], r], [-y, x, 0]];
    let worst = -1;
    for (let w = 0; w < ways; w++) {
      const c = Math.cos((Math.PI * w) / ways), s = Math.sin((Math.PI * w) / ways), line = cross(p, [0, 1, 2].map((i) => c * e[0][i] + s * e[1][i])), along = cross(p, [0, 1, 2].map((i) => c * e[1][i] - s * e[0][i]));
      /** Along the line from the point, one way or the other, over the triangles: where it is after so long a way on the figure. */
      const go = (sign) => {
        for (let q = t, came = -1, here = from, gone = 0, left = 400; left > 0; left--) {
          let best = null;
          for (let h = 3 * q; h < 3 * q + 3 && !best; h++) {
            const a = tri[h], b = tri[next(h)], la = dot(line, at(places, a)), lb = dot(line, at(places, b));
            if (h === came || la > 0 === lb > 0) continue;
            const m = la / (la - lb), on = dot(along, at(places, a)) * (1 - m) + dot(along, at(places, b)) * m;
            if (came >= 0 || sign * on < 0) best = { h, to: [0, 1, 2].map((i) => pos[3 * a + i] + m * (pos[3 * b + i] - pos[3 * a + i])) };
          }
          if (!best) return null;
          const step = sub(best.to, here), l = long(step);
          if (gone + l >= far) return here.map((z, i) => z + (step[i] * (far - gone)) / (l || 1));
          gone += l; here = best.to; came = twin[best.h];
          if (came < 0) return gone > 0.6 * far ? here : null;
          q = Math.floor(came / 3);
        }
        return null;
      };
      const a = go(1), b = go(-1);
      if (!a || !b) continue;
      const u = sub(a, from), z = sub(from, b);
      worst = Math.max(worst, (180 / Math.PI) * Math.acos(Math.max(-1, Math.min(1, dot(u, z) / (long(u) * long(z) || 1)))));
    }
    if (worst >= 0) out.push(worst);
  }
  return out.sort((a, b) => a - b);
}
/** What so many in a hundred are under. */
export const under = (list, share) => list[Math.min(list.length - 1, Math.floor((share / 100) * list.length))];
/** Is a point by the mouth of an open end of the figure (rim.js, openEndsOf): below it, within `far` of its middle? */
export const byMouths = ({ ends, radius }, far = 0.45) => { const own = ends.filter((e) => e.pow === 1 && !e.round); return (p) => own.some(({ at, way }) => { const d = sub(p, at); return dot(d, way) <= 0.02 && long(d) < far; }); };
