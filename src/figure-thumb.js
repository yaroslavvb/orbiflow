// figure-thumb.js: the small picture of the page's own shape of a surface, for its tile beside the drawings' (surface-view-pics.js). Pure: bytes, no page, no GL. The drawings' are made in a worker
// (surface-thumb.js), from the same light and by the same eye; this one from the mesh that stands on the stage.

import { MODEL_R, homeEye } from './surface-mesh.js';
import { RAIL, SEAM } from './drawing-lines.js';
import { standing } from './gl3-printed.js';
import { leftAt } from './rim.js';
import { pictureOf, redOf } from './surface-thumb.js';

/**
 * The page's own shape of a surface, as it stands on the stage: `record` is what the printed pass has of it (skin-sheet.js, wornShape; body-figure.js, printedNow). In the figure's two inks, without its
 * print; as large as goes into the picture. oneSided: it has a cross-cap, and so one ink. open: it has a funnel, and one sees into it. (Until Mon 28 Dec 2026 its tile was a sign for it, a ball with a mark for each handle, cross-cap and mirror.)
 */
export function figureThumb(record, { oneSided = false, open = false } = {}, size, inks, over = 3) {
  const { pos: P, norm: N, tri } = record.mesh.at(1), n = P.length / 3, stand = standing(record), axes = [stand.r, stand.u, stand.e], out = (p) => [0, 1, 2].map((i) => axes[0][i] * p[0] + axes[1][i] * p[1] + axes[2][i] * p[2]);
  const ends = record.ends || [], rails = record.rails || (record.brims || []).map((points) => ({ points, closed: true })), seams = record.seams || [], left = ends.length ? new Float32Array(n) : null, { r, up } = homeEye(), box = [Infinity, -Infinity, Infinity, -Infinity], pos = new Float32Array(3 * n), nrm = new Float32Array(3 * n), far = [];
  for (let i = 0; i < n; i++) {
    const p = [P[3 * i], P[3 * i + 1], P[3 * i + 2]], q = out(p), x = r[0] * q[0] + r[1] * q[1] + r[2] * q[2], y = up[0] * q[0] + up[1] * q[1] + up[2] * q[2];
    pos.set(q, 3 * i); nrm.set(out([N[3 * i], N[3 * i + 1], N[3 * i + 2]]), 3 * i);
    if (left && (left[i] = leftAt(ends, p)) < 0.2) continue;
    box[0] = Math.min(box[0], x); box[1] = Math.max(box[1], x); box[2] = Math.min(box[2], y); box[3] = Math.max(box[3], y);
  }
  // (which way its light leads is not the same on every sheet: out of what it encloses, or on a plate, which encloses nothing, to the eye)
  let round = 0, all = 0, ahead = 0;
  const { e } = homeEye(), c = record.centre ? out(record.centre) : [0, 0, 0];
  for (let i = 0; i < 3 * n; i += 3) {
    // (with a funnel, by how much of the view from its middle a point of the sheet takes: the bells of ff turn their outside to the middle, and are most of it)
    const d = [pos[i] - c[0], pos[i + 1] - c[1], pos[i + 2] - c[2]], l = Math.hypot(d[0], d[1], d[2]), by = open ? 1 / Math.max(1e-6, l * l * l) : 1;
    round += by * (d[0] * nrm[i] + d[1] * nrm[i + 1] + d[2] * nrm[i + 2]); all += by * l; ahead += e[0] * nrm[i] + e[1] * nrm[i + 1] + e[2] * nrm[i + 2];
  }
  if ((Math.abs(round) > 0.2 * all ? round : ahead) < 0) for (let i = 0; i < 3 * n; i++) nrm[i] = -nrm[i];
  // (its middle in the picture's middle, and out to the same edge as a model)
  const k = MODEL_R / (Math.hypot(box[1] - box[0], box[3] - box[2]) / 2 || 1), cx = (box[0] + box[1]) / 2, cy = (box[2] + box[3]) / 2, mid = [0, 1, 2].map((i) => r[i] * cx + up[i] * cy), to = (q) => q.map((v, i) => k * (v - mid[i]));
  for (let i = 0; i < 3 * n; i++) pos[i] = k * (pos[i] - mid[i % 3]);
  // (a mirror that runs on for ever fades with its sheet. A cylinder has its mirrors as brims: mirror-cylinder.js)
  const line = (l, rad) => ({ points: l.points.map((p) => to(out(p))), closed: !!l.closed, r: rad, col: redOf(inks), left: left && l.points.map((p) => leftAt(ends, p)) });
  return pictureOf({ pos, nrm, tri, left, two: !oneSided && (open || rails.length > 0 || ends.length > 0), byLight: true }, [...rails.map((l) => line(l, RAIL)), ...seams.map((l) => line(l, SEAM))], size, inks, over);
}
