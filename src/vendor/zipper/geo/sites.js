// sites.js — a SITE is a place on a body where a feature (hole, crosscap, tube foot) is built, with a local chart:
// local (x, y) are coordinates on the bare sheet around the site, z is the height above it (outward).
//
//   site.toWorld(x, y, z, out, k)   writes the world point into out[k .. k + 2]
//   site.blend(a, b, w)             a point of the bare sheet between the sheet points a and b (w in 0..1)
//   site.n, site.e1, site.e2        the frame at the site: outward normal and the two tangent axes (e2 = n x e1)
//   site.origin                     the world point of the site itself
//
// Two kinds: a flat sheet (the patch), of which only the chart is asked, and a sphere (the tidy surfaces). On the sphere the chart is
// azimuthal-equidistant about the site: a circle of radius r in the chart is a true small circle of the sphere,
// which is what lets a tube foot or a crosscap sit on a round rim wherever the site is.

import { cross, dot, norm, sub, scale, slerp, addScaled } from './vec.js';

/** The plane through o that faces the front, as the pieces and the patch lie before any zip. */
export function flatSite(o) {
  return { toWorld(x, y, z, out, k) { out[k] = o[0] + x; out[k + 1] = o[1] + y; out[k + 2] = o[2] + z; } };
}

export function sphereSite(c, R, n, e1hint) {
  n = norm(n);
  const e1 = norm(sub(e1hint, scale(n, dot(e1hint, n))));
  const e2 = cross(n, e1);
  return {
    c, R, n, e1, e2, origin: addScaled(c, n, R),
    toWorld(x, y, z, out, k) {
      const rho = Math.hypot(x, y), a = rho / R, ca = Math.cos(a), sa = rho > 1e-12 ? Math.sin(a) / rho : 1 / R, r = R + z;
      const tx = x * sa, ty = y * sa;
      out[k] = c[0] + r * (ca * n[0] + tx * e1[0] + ty * e2[0]);
      out[k + 1] = c[1] + r * (ca * n[1] + tx * e1[1] + ty * e2[1]);
      out[k + 2] = c[2] + r * (ca * n[2] + tx * e1[2] + ty * e2[2]);
    },
    blend(a, b, w) { return addScaled(c, slerp(norm(sub(a, c)), norm(sub(b, c)), w), R); },
  };
}

/** The direction round `site` in which v points, as an angle from its first axis. */
export const angleOf = (site, v) => Math.atan2(dot(v, site.e2), dot(v, site.e1));

/** The place that lies `far` from `site` along its ball, in the direction a round it, as a site of its own: its first axis looks back to `site`. */
export function siteBeside(site, far, a) {
  const { c, R, n, e1, e2 } = site, co = Math.cos(far / R), si = Math.sin(far / R), out = [0, 1, 2].map((i) => Math.cos(a) * e1[i] + Math.sin(a) * e2[i]);
  return sphereSite(c, R, [0, 1, 2].map((i) => co * n[i] + si * out[i]), [0, 1, 2].map((i) => si * n[i] - co * out[i]));
}
