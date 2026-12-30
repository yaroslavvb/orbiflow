// sewn-places.mjs — of a printed figure (src/skin-sheet.js, src/printed-shapes.js), for the checks of what it wears: whether the picture that it reads has one ink at all the places where one point of the surface is read, and its ends that run on for ever.
import { makeModel, parseSignature } from '../../../src/model.js';
import { wornShape } from '../../../src/skin-sheet.js';

/**
 * A corner of the mesh that lies on a seam of the figure's sheet, or where the figure goes from one copy of the surface to the next, is read at several places of its picture. For the figure that stands on the page now, on the clock of
 * tools/lib/stepped-page.mjs: how many pairs of such places there are, how many of them have ink, how many have another ink at the one than at the other (`apart`), and how the figure is read.
 * Where a corner is read is the stage's own word (gl3-printed.js, sampleAt): a list made here from the mesh alone said that the Jets were torn on `of`, once they were read off copies about another middle (src/coat-place.js).
 */
export const seamsOf = (page) => page.evaluate(async () => {
  const P = WebGL2RenderingContext.prototype, { texSubImage2D } = P;
  let tile = null;
  P.texSubImage2D = function (...a) { if (this.canvas.id === 'c3' && a[6] instanceof HTMLCanvasElement) tile = a[6]; return texSubImage2D.apply(this, a); };
  for (let i = 0; i < 60 && !tile; i++) await window.__step.frame();
  P.texSubImage2D = texSubImage2D;
  const { frame: { near, view, shape, cell } } = window.orbiflow.stage.printSampling(), { pos, uv, tri } = shape.mesh.at(1), { reach = 0, lens = 1 } = cell;
  const { width: w, height: h } = tile, d = tile.getContext('2d').getImageData(0, 0, w, h).data, times = (M, v) => [0, 1, 2].map((r) => M[3 * r] * v[0] + M[3 * r + 1] * v[1] + M[3 * r + 2] * v[2]);
  const points = new Map(), read = (j, q, over) => {
    let x = q[0] / over, y = q[1] / over;
    const p = Math.hypot(x, y); if (reach > 0 && p > 1e-6) { const k = Math.min(1, (2 * Math.atanh(Math.min(p, 0.99999))) / reach) / p; x *= k; y *= k; }
    const key = [0, 1, 2].map((k) => Math.round(pos[3 * j + k] * 1e4)).join(), there = points.get(key), at = [0.5 + 0.47 * lens * x, 0.5 - 0.47 * lens * y];
    if (!there) points.set(key, [at]); else if (there.every((o) => Math.hypot(o[0] - at[0], o[1] - at[1]) > 0.002)) there.push(at);
  };
  if (near) for (const p of near.parts) for (let i = p.first; i < p.first + p.count; i++) { const o = 3 * (p.from + near.tri[i]), q = times(view, times(p.at, near.places.slice(o, o + 3))); read(near.tri[i], q, 1 + q[2]); }
  else for (const j of new Set(tri)) { const x = uv[2 * j], y = uv[2 * j + 1], r = x * x + y * y, q = times(shape.view, [2 * x, 2 * y, 1 + r]); read(j, q, q[2] + 1 - r); }
  const ink = ([x, y]) => { const i = 4 * (Math.floor(y * h) * w + Math.floor(x * w)); return [d[i], d[i + 1], d[i + 2]]; };
  let n = 0, lit = 0, apart = 0;
  for (const [first, ...others] of points.values()) for (const at of others) { const a = ink(first), b = ink(at); n++; if (Math.max(...a, ...b) > 60) lit++; if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) > 90) apart++; }
  return { n, lit, apart, how: near ? `off ${near.parts.length} parts, the picture ${lens.toFixed(2)} times nearer than the whole disc` : `off its sheet, ${reach > 0 ? `true radii, reach ${reach.toFixed(1)}` : 'in Poincaré\'s disc'}` };
});

/** The ends of the painted figure that run on for ever, as places of the figure: for each, `at` shares of the way out along its axis. */
export function endPlaces(sig, at) {
  const { ends } = wornShape(makeModel(parseSignature(sig)));
  return ends.map((e) => { const l = e.way.reduce((s, x) => s + x * x, 0); return at.map((t) => e.at.map((x, k) => x + (e.way[k] / l) * t)); });
}
