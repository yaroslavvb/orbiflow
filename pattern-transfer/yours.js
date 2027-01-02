// What a hand draws on the page: strokes in the plane, laid by every turn of the group into the one piece V, M, C, M' that
// the card reads. So whoever draws on a surface draws on the plane, and on every other surface at once.
import { PLANES, mirrorsOf } from './carry.js';

const N = 1024, ROOT3 = Math.sqrt(3);
export const strokes = []; // { color, width, points: [[x, y], ...] } in steps of the lattice
export const hand = { plane: 6, mirrors: false, color: '#D2472F', width: 0.05, ground: null };
const sheets = {};

/** The turns of a plane's group that bring something near the origin back to near it, as [a, b, x, c, d, y]. */
function motions(plane, mirrors) {
  const out = [], n = PLANES[plane].degree[0];
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
    const at = plane === 6 ? [i + j / 2, (j * ROOT3) / 2] : [i, j];
    if (Math.hypot(...at) > 2.7) continue;
    for (let k = 0; k < n; k++) for (const s of mirrors ? [1, -1] : [1]) {
      const a = (2 * Math.PI * k) / n, c = Math.cos(a), d = Math.sin(a);
      out.push([c, -s * d, at[0], d, s * c, at[1]]);
    }
  }
  return out;
}
const near = {};
/** The image of a place that is nearest to another one. */
export function nextTo(plane, a, b) {
  const all = (near[plane] ??= motions(plane, false));
  let best = b, least = Infinity;
  for (const [p, q, x, r, s, y] of all) { const c = [p * b[0] + q * b[1] + x, r * b[0] + s * b[1] + y], d = Math.hypot(c[0] - a[0], c[1] - a[1]); if (d < least - 1e-9) [least, best] = [d, c]; }
  return best;
}
/** The sheet with all strokes on it. A place (x, y) of the piece stands at (x, y) / 0.6 of it. */
export function sheetOf(plane) {
  const canvas = (sheets[plane] ??= Object.assign(document.createElement('canvas'), { width: N, height: N })), c = canvas.getContext('2d');
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, N, N);
  c.lineCap = c.lineJoin = 'round';
  const all = motions(plane, hand.mirrors), k = N / 0.6;
  for (const { color, width, points } of strokes) {
    c.strokeStyle = c.fillStyle = color;
    c.lineWidth = width;
    const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]), mid = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2], wide = Math.hypot(Math.max(...xs) - mid[0], Math.max(...ys) - mid[1]) + width;
    for (const [p, q, x, r, s, y] of all) {
      if (Math.hypot(p * mid[0] + q * mid[1] + x - 0.27, r * mid[0] + s * mid[1] + y - 0.27) > wide + 0.45) continue;
      c.setTransform(k * p, k * r, k * q, k * s, k * x, k * y);
      c.beginPath();
      points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      if (points.length === 1) c.lineTo(points[0][0] + 1e-4, points[0][1]);
      c.stroke();
    }
  }
  return canvas;
}
export const mirrorOf = (plane) => mirrorsOf(PLANES[plane].corners)[1];
export const yours = {
  id: 'yours', name: 'Your own', plane: 6, group: '632', yours: true,
  glsl: `
    uniform sampler2D drawn;
    vec3 design(vec2 p, float px) {
      vec2 q = wedge(p);
      float wide = px*${(N / 0.6).toFixed(1)};
      vec4 ink = vec4(0.);
      // (a few looks across a pixel that is wider than a dot of the sheet)
      for (int i = 0; i < 4; i++) ink += .25*texture(drawn,(q+.33*px*vec2(float(i&1)*2.-1.,float(i>>1)*2.-1.)*step(1.,wide))/.6);
      vec3 ground = day == 1 ? vec3(.975,.965,.94) : vec3(.07,.08,.11);
      return ink.rgb+ground*(1.-ink.a);
    }`,
};
/** Something to begin with, so that the sheet is not empty. */
export function begin() {
  strokes.length = 0;
  const arm = Array.from({ length: 24 }, (_, i) => { const t = i / 23, a = 0.1 + 1.5 * t, r = 0.06 + 0.34 * t; return [r * Math.cos(a), r * Math.sin(a)]; });
  strokes.push({ color: '#1F5E8C', width: 0.07, points: arm }, { color: '#E0A030', width: 0.05, points: [[0.5, 0.5 / ROOT3]] });
}
