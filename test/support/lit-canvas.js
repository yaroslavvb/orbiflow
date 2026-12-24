// lit-canvas.js — a 2D canvas that draws nothing and can be asked what it would show: what the overlay of the lit generator (tc-over.js) asks of one,
// kept as outlines, so that a picture of a motion can be held against the average of the sharp pictures along its way, in Node.
import { lightIn, lightOut } from '../../src/gl-math.js';

const rgba = (style) => {
  const s = String(style);
  if (s[0] === '#') return [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255).concat(1);
  const v = s.match(/[\d.]+/g).map(Number);
  return [v[0] / 255, v[1] / 255, v[2] / 255, v.length > 3 ? v[3] : 1];
};
/** A row, kept, with the box it lies in: a point outside that need not be looked at. */
const boxed = (row) => { const q = row.slice(); q.box = row.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [1e9, 1e9, -1e9, -1e9]); return q; };
const near = ([x, y], { box }, by) => x > box[0] - by && x < box[2] + by && y > box[1] - by && y < box[3] + by;
/** How far p is from the row of points, px, and how far along it that is. */
function toRow([x, y], row) {
  let best = Infinity, at = 0, run = 0;
  for (let i = 1; i < row.length; i++) {
    const [ax, ay] = row[i - 1], ux = row[i][0] - ax, uy = row[i][1] - ay, l = Math.hypot(ux, uy), t = l > 0 ? Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / (l * l))) : 0, d = Math.hypot(x - ax - t * ux, y - ay - t * uy);
    if (d < best) { best = d; at = run + t * l; }
    run += l;
  }
  return [best, at];
}
/** Does p lie in the outlines, by the rule of a canvas (a place that they go round)? */
function inside([x, y], rows) {
  let round = 0;
  for (const row of rows) if (near([x, y], row, 0)) for (let i = 0; i < row.length; i++) {
    const [ax, ay] = row[i], [bx, by] = row[(i + 1) % row.length];
    if (ay <= y !== by <= y && (bx - ax) * (y - ay) - (x - ax) * (by - ay) > 0 === by > ay) round += by > ay ? 1 : -1;
  }
  return round !== 0;
}

/**
 * The canvas: { ctx, clear(), ops, at(p, ground) }. `ops`: what was filled and stroked since the last clear(), { rows, line (its width; 0: filled), cap (how its ends are), dash, rgb, a, corners };
 * at(p, ground): what it shows at the point p over a ground [r, g, b], stored values.
 */
export function litCanvas() {
  let rows = [], ops = [];
  const s = { globalAlpha: 1, lineWidth: 1, lineCap: 'butt', fillStyle: '#000000', strokeStyle: '#000000' }, saved = [];
  let dash = [];
  const put = (line, style) => { const [r, g, b, a] = rgba(style); ops.push({ rows: rows.map(boxed), line, cap: line ? s.lineCap : '', dash: line ? dash : [], rgb: [r, g, b], a: a * s.globalAlpha, corners: rows.reduce((n, q) => n + q.length, 0) }); };
  const own = {
    beginPath() { rows = []; }, moveTo(x, y) { rows.push([[x, y]]); }, lineTo(x, y) { rows[rows.length - 1].push([x, y]); }, closePath() {},
    arc(x, y, r) { rows.push(Array.from({ length: 48 }, (_, i) => [x + r * Math.cos((i * Math.PI) / 24), y + r * Math.sin((i * Math.PI) / 24)])); },
    fill() { put(0, s.fillStyle); }, stroke() { put(s.lineWidth, s.strokeStyle); }, setLineDash(d) { dash = d.slice(); },
    clearRect() { ops = []; }, drawImage() { throw new Error('a small picture was laid'); },
    save() { saved.push({ ...s }); }, restore() { Object.assign(s, saved.pop()); }, setTransform() {}, clip() {}, rect() {},
  };
  // (a strength over 1 is not taken, as on a real one)
  const ctx = new Proxy(own, { get: (t, k) => (k in t ? t[k] : s[k]), set: (t, k, v) => { if (k !== 'globalAlpha' || (v >= 0 && v <= 1)) s[k] = v; return true; } });
  return {
    ctx, get ops() { return ops; }, clear() { ops = []; },
    at(p, ground) {
      let c = ground;
      for (const { rows: rs, line, dash: d, rgb, a } of ops) {
        const on = line ? rs.some((r) => { if (!near(p, r, line)) return false; const [far, along] = toRow(p, r), lap = d.length ? d[0] + d[1] : 0, u = lap ? along % lap : 0; return far < line / 2 && (!lap || u < d[0] + line / 2 || u > lap - line / 2); }) : inside(p, rs);
        if (on) c = c.map((x, i) => x + a * (rgb[i] - x));
      }
      return c;
    },
  };
}

/** The lightness L* of a colour of stored values. */
export const lightness = (c) => { const y = 0.2126 * lightIn(c[0]) + 0.7152 * lightIn(c[1]) + 0.0722 * lightIn(c[2]); return y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y; };
/** The average, as light, of colours with their weights. */
export const average = (list) => [0, 1, 2].map((i) => lightOut(list.reduce((n, [c, w]) => n + w * lightIn(c[i]), 0)));
