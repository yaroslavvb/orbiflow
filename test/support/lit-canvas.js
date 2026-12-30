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
/** How far p is from the row of points, px, and how far along it that is, from the way `from` on. */
function toRow([x, y], row, from = 0) {
  let best = Infinity, at = 0, run = from;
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

/** An arc as a canvas lays it: on from where the row is, by a line to where the arc begins, and the way round that it is told. Its places are no further than a hundredth of a px beside it, and a circle has 48 at the least. (With no angles, as the tests' own dots are laid, it is a circle by itself.) */
function arcInto(rows, x, y, r, from, to, back = false) {
  const all = 2 * Math.PI, far = from === undefined ? all : back ? from - to : to - from, by = far >= all ? all : ((far % all) + all) % all, n = Math.max(1, Math.ceil(by / Math.min(all / 48, Math.sqrt(0.08 / r)))), a = from ?? 0;
  if (!rows.length || from === undefined) rows.push([]);
  for (let i = 0; i <= n; i++) { const t = a + ((back ? -1 : 1) * by * i) / n; rows[rows.length - 1].push([x + r * Math.cos(t), y + r * Math.sin(t)]); }
}
/** A path by itself, as Path2D is one: its rows. (A test that asks for one puts it in the global's place.) */
export class LitPath {
  constructor() { this.rows = []; }
  moveTo(x, y) { this.rows.push([[x, y]]); }
  lineTo(x, y) { this.rows[this.rows.length - 1].push([x, y]); }
  closePath() {}
  arc(...a) { arcInto(this.rows, ...a); }
}

// A word is written here as its letters' uprights: bars 2.4 px wide and 9 px high, one every 7 px. So a sharp word and the small canvas that a smeared one is read off have the same letters.
const LETTER = 7, BAR = 2.4, HIGH = 9;
const barsOf = (text, x, y) => Array.from(String(text), (_, i) => { const at = x + (i - (text.length - 1) / 2) * LETTER; return [at - BAR / 2, y - HIGH / 2, at + BAR / 2, y + HIGH / 2]; });
/** A document that can make the small canvases of a smeared word (src/smear.js): what is written on one can be read, and what is put on one can be laid by a canvas of litCanvas(). */
export const litDocument = () => ({ createElement: () => {
  const canvas = { width: 1, height: 1, getContext: () => g };
  let bars = [], k = 1, e = 0, f = 0;
  const over = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
  const g = {
    canvas, setTransform(a, _b, _c, _d, x, y) { k = a; e = x; f = y; bars = []; }, measureText: (text) => ({ width: LETTER * String(text).length }), fillText(text, x, y) { bars.push(...barsOf(text, x, y).map(([x0, y0, x1, y1]) => [k * x0 + e, k * y0 + f, k * x1 + e, k * y1 + f])); },
    getImageData(x, y, w, h) { const data = new Uint8ClampedArray(4 * w * h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) data[4 * (j * w + i) + 3] = 255 * Math.min(1, bars.reduce((n, [x0, y0, x1, y1]) => n + over(x0, x1, x + i, x + i + 1) * over(y0, y1, y + j, y + j + 1), 0)); return { data, width: w, height: h }; },
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(4 * w * h), width: w, height: h }), putImageData(image) { canvas.shows = { data: image.data.slice(), width: image.width }; },
  };
  return canvas;
} });

/**
 * The canvas: { ctx, clear(), ops, at(p, ground) }. `ops`: what was filled and stroked since the last clear(), { rows, line (its width; 0: filled), cap (how its ends are), dash, from (how far on its dashes begin), rgb, a, corners, out (it takes away what is there) };
 * at(p, ground, bytes): what it shows at the point p over a ground [r, g, b], stored values; `bytes`: as a real one keeps it, which has 255 steps of each and rounds to them whatever is laid. `pictures`: a small picture may be laid on it (litDocument), { picture, box } among the ops; without, that is an error.
 */
export function litCanvas({ pictures = false } = {}) {
  let rows = [], ops = [];
  const s = { globalAlpha: 1, globalCompositeOperation: 'source-over', lineWidth: 1, lineCap: 'butt', lineDashOffset: 0, fillStyle: '#000000', strokeStyle: '#000000' }, saved = [];
  let dash = [];
  const put = (line, style, path = null) => { const [r, g, b, a] = rgba(style), all = path ? path.rows : rows; ops.push({ rows: all.map(boxed), line, cap: line ? s.lineCap : '', dash: line ? dash : [], from: line ? s.lineDashOffset : 0, out: s.globalCompositeOperation === 'destination-out', rgb: [r, g, b], a: a * s.globalAlpha, corners: all.reduce((n, q) => n + q.length, 0) }); };
  const own = {
    beginPath() { rows = []; }, moveTo(x, y) { rows.push([[x, y]]); }, lineTo(x, y) { rows[rows.length - 1].push([x, y]); }, closePath() {},
    arc(...a) { arcInto(rows, ...a); },
    fill(path) { put(0, s.fillStyle, path); }, stroke(path) { put(s.lineWidth, s.strokeStyle, path); }, setLineDash(d) { dash = d.slice(); },
    roundRect(x, y, w, h, r) { rows.push([[x + r, y], [x + w - r, y], [x + w, y + r], [x + w, y + h - r], [x + w - r, y + h], [x + r, y + h], [x, y + h - r], [x, y + r]]); },
    measureText: (text) => ({ width: LETTER * String(text).length }), fillText(text, x, y) { const was = rows; rows = barsOf(text, x, y).map(([x0, y0, x1, y1]) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]); put(0, s.fillStyle); rows = was; },
    clearRect() { ops = []; },
    drawImage(canvas, sx, sy, sw, sh, x, y, w, h) { if (!pictures) throw new Error('a small picture was laid'); ops.push({ rows: [], corners: 0, picture: canvas.shows, of: [sx, sy, sw, sh], box: [x, y, w, h], a: s.globalAlpha }); },
    save() { saved.push({ ...s }); }, restore() { Object.assign(s, saved.pop()); }, setTransform() {}, clip() {}, rect() {},
  };
  // (a strength over 1 is not taken, as on a real one)
  const ctx = new Proxy(own, { get: (t, k) => (k in t ? t[k] : s[k]), set: (t, k, v) => { if (k !== 'globalAlpha' || (v >= 0 && v <= 1)) s[k] = v; return true; } });
  return {
    ctx, get ops() { return ops; }, clear() { ops = []; },
    at(p, ground, bytes = false) {
      // (what is laid is a picture by itself, over the ground as the page has it: a stroke may take away from it)
      let c = [0, 0, 0], all = 0; const kept = bytes ? (x) => Math.round(255 * x) / 255 : (x) => x;
      const lay = (rgb, a, out = false) => { c = c.map((x, i) => kept((1 - a) * x + (out ? 0 : a * rgb[i]))); all = kept((1 - a) * all + (out ? 0 : a)); };
      for (const { rows: rs, line, cap, dash: d, from, rgb, a, out, picture, of, box } of ops) {
        if (picture) {
          const i = Math.floor(of[0] + ((p[0] - box[0]) * of[2]) / box[2]), j = Math.floor(of[1] + ((p[1] - box[1]) * of[3]) / box[3]), q = 4 * (j * picture.width + i);
          if (p[0] >= box[0] && p[0] < box[0] + box[2] && p[1] >= box[1] && p[1] < box[1] + box[3]) lay([0, 1, 2].map((n) => picture.data[q + n] / 255), (a * picture.data[q + 3]) / 255);
          continue;
        }
        const on = line ? rs.some((r) => { if (!near(p, r, line)) return false; const [far, along] = toRow(p, r, from), lap = d.length ? d[0] + d[1] : 0, u = lap ? along % lap : 0, past = lap && u > d[0] ? Math.min(u - d[0], lap - u) : 0; return (cap === 'round' ? Math.hypot(far, past) : past ? Infinity : far) < line / 2; }) : inside(p, rs);
        if (on) lay(rgb, a, out);
      }
      c = c.map((x, i) => x + (1 - all) * ground[i]);
      return c;
    },
  };
}

/** The lightness L* of a colour of stored values. */
export const lightness = (c) => { const y = 0.2126 * lightIn(c[0]) + 0.7152 * lightIn(c[1]) + 0.0722 * lightIn(c[2]); return y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y; };
/** The average, as light, of colours with their weights. */
export const average = (list) => [0, 1, 2].map((i) => lightOut(list.reduce((n, [c, w]) => n + w * lightIn(c[i]), 0)));
