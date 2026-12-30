// path.js — a Path2D for tests in plain Node: what is traced into it, as rows of places, and what is laid into it of another one (addPath), as a browser lays it: by the matrix that comes with it. And how many calls of it there were, of all paths together.
//
//   rows       each a row of places [x, y], a curve in eight parts; `closed` where closePath ended it, `bent`: how many curves it has, `round`: it is a circle
//   calls.n    set it to nought and read it: the calls that the budgets count (tools/lib/frame-count.mjs)
//   windsAbout(rows, x, y)   how many times they go round the place, and which way. (Rows that nothing is added to any more: each is kept with the box round it)
//   isIn(rows, x, y, odd)    whether a fill of them covers it: where that is not nought, or by the even-odd rule
export const calls = { n: 0 };
const PARTS = 8;
/** Where the matrix that addPath takes brings a place; with none it stays. */
export const broughtBy = (m) => (m ? ([x, y]) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f] : (p) => p.slice());
/** The rows of a path as addPath lays them in another. */
export const rowsBy = (rows, m) => rows.map((row) => Object.assign(row.map(broughtBy(m)), { bent: row.bent, closed: row.closed, round: row.round }));
export class Path {
  constructor(p) { this.rows = p ? rowsBy(p.rows) : []; this.row = null; }
  at() { return this.row.at(-1); }
  begin(x, y) { this.rows.push((this.row = Object.assign([[x, y]], { bent: 0, closed: false, round: false }))); }
  on(x, y) { if (this.row) this.row.push([x, y]); else this.begin(x, y); }
  moveTo(x, y) { calls.n++; this.begin(x, y); }
  lineTo(x, y) { calls.n++; this.on(x, y); }
  quadraticCurveTo(a, b, x, y) { calls.n++; const [u, v] = this.at(); this.row.bent++; for (let i = 1; i <= PARTS; i++) { const t = i / PARTS, s = 1 - t; this.on(s * s * u + 2 * s * t * a + t * t * x, s * s * v + 2 * s * t * b + t * t * y); } }
  bezierCurveTo(a, b, c, d, x, y) { calls.n++; const [u, v] = this.at(); this.row.bent++; for (let i = 1; i <= PARTS; i++) { const t = i / PARTS, s = 1 - t, [p, q, r, w] = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t]; this.on(p * u + q * a + r * c + w * x, p * v + q * b + r * d + w * y); } }
  arc(x, y, r, a, b, back = false) {
    calls.n++;
    const all = 2 * Math.PI, d = back ? a - b : b - a, by = (Math.abs(d) >= all ? all : ((d % all) + all) % all) * (back ? -1 : 1), n = Math.max(1, Math.ceil((32 * Math.abs(by)) / all));
    for (let i = 0; i <= n; i++) this.on(x + r * Math.cos(a + (by * i) / n), y + r * Math.sin(a + (by * i) / n));
    if (Math.abs(by) === all) this.row.round = this.row.closed = true;
  }
  ellipse(x, y, r) { this.arc(x, y, r, 0, 2 * Math.PI); }
  rect(x, y, w, h) { calls.n++; this.begin(x, y); this.on(x + w, y); this.on(x + w, y + h); this.on(x, y + h); this.row.closed = true; }
  closePath() { calls.n++; if (this.row) this.row.closed = true; }
  addPath(p, m) { calls.n++; this.rows.push(...rowsBy(p.rows, m)); this.row = null; }
}
const boxes = new WeakMap(), boxOf = (row) => { let b = boxes.get(row); if (!b) boxes.set(row, (b = row.reduce((c, [x, y]) => [Math.min(c[0], x), Math.min(c[1], y), Math.max(c[2], x), Math.max(c[3], y)], [Infinity, Infinity, -Infinity, -Infinity]))); return b; };
export function windsAbout(rows, x, y) {
  let round = 0;
  for (const row of rows) {
    const [x0, y0, x1, y1] = boxOf(row);
    if (x < x0 || x > x1 || y < y0 || y > y1) continue;
    for (let i = 0, j = row.length - 1; i < row.length; j = i++) {
      const [a, b] = row[j], [c, d] = row[i];
      if (b <= y !== d <= y && x < a + ((y - b) * (c - a)) / (d - b)) round += d > b ? 1 : -1;
    }
  }
  return round;
}
export const isIn = (rows, x, y, odd = false) => { const n = windsAbout(rows, x, y); return odd ? n % 2 !== 0 : n !== 0; };
