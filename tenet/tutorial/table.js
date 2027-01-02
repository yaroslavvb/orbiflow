// table.js — a billiard table without pockets and its balls, from above, on a 2D canvas. It knows places and colours only, and no time.
export const RAIL = 0.075; // how broad the rail is, in half widths of the cloth

/** A picture that is drawn once for a size and then copied. */
function once(w, h, draw) { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); draw(c.getContext('2d')); return c; }
/** A ball of radius p pixels, lit from above on the left; a cue ball is white and has a spot of its side's colour. */
const ball = (p, colour, cue) => once(2 * p + 2, 2 * p + 2, (pen) => {
  const m = p + 1, disc = () => { pen.beginPath(); pen.arc(m, m, p, 0, 2 * Math.PI); };
  pen.fillStyle = cue ? '#f4f1e6' : colour; disc(); pen.fill();
  if (cue) { pen.fillStyle = colour; pen.beginPath(); pen.arc(m, m, 0.34 * p, 0, 2 * Math.PI); pen.fill(); }
  const shade = pen.createRadialGradient(m - 0.3 * p, m - 0.35 * p, 0.1 * p, m, m, p); shade.addColorStop(0, 'rgba(255,255,255,0.28)'); shade.addColorStop(0.45, 'rgba(255,255,255,0)'); shade.addColorStop(0.75, 'rgba(0,0,0,0.08)'); shade.addColorStop(1, 'rgba(0,0,0,0.42)'); pen.fillStyle = shade; disc(); pen.fill();
  const light = pen.createRadialGradient(m - 0.36 * p, m - 0.42 * p, 0, m - 0.36 * p, m - 0.42 * p, 0.3 * p); light.addColorStop(0, 'rgba(255,255,255,0.95)'); light.addColorStop(1, 'rgba(255,255,255,0)'); pen.fillStyle = light; disc(); pen.fill();
});

/** A table for a canvas w pixels wide, whose cloth reaches from −half to half. draw(pen, spots, n, cued, dim): x and y of each ball, n red ones and then n blue; where `cued`, the last of each colour is its cue ball. */
export function createTable(w, half, r, [red, blue]) {
  const k = w / (2 * (half[0] + RAIL)), h = Math.round(2 * (half[1] + RAIL) * k), X = (x) => (x + half[0] + RAIL) * k, Y = (y) => (half[1] + RAIL - y) * k, p = r * k;
  const bare = once(w, h, (pen) => {
    const wood = pen.createLinearGradient(0, 0, 0, h); wood.addColorStop(0, '#6b4024'); wood.addColorStop(0.5, '#4d2c18'); wood.addColorStop(1, '#3a2012'); pen.fillStyle = wood; pen.fillRect(0, 0, w, h);
    const box = (by, colour) => { pen.fillStyle = colour; pen.fillRect(X(-half[0]) - by * k, Y(half[1]) - by * k, 2 * (half[0] + by) * k, 2 * (half[1] + by) * k); };
    box(0.03, '#0d4733'); // the cushion
    const cloth = pen.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, 0.62 * w); cloth.addColorStop(0, '#1f7d58'); cloth.addColorStop(1, '#145a3f'); box(0, cloth);
    const edge = 0.02 * k; for (const [x, y, a, b, u, v] of [[X(-half[0]), Y(half[1]), 2 * half[0] * k, edge, 0, 1], [X(-half[0]), Y(half[1]), edge, 2 * half[1] * k, 1, 0]]) { const s = pen.createLinearGradient(x, y, x + u * edge, y + v * edge); s.addColorStop(0, 'rgba(0,0,0,0.35)'); s.addColorStop(1, 'rgba(0,0,0,0)'); pen.fillStyle = s; pen.fillRect(x, y, a, b); } // the shadow of the cushion
    pen.fillStyle = '#e9dcc0'; const spot = (x, y) => { pen.beginPath(); pen.arc(X(x), Y(y), 0.0075 * k, 0, 2 * Math.PI); pen.fill(); }, out = 0.053; // the sights
    for (let q = -3; q <= 3; q++) for (const s of [-1, 1]) spot((q / 4) * half[0], s * (half[1] + out)); for (const q of [-1, 0, 1]) for (const s of [-1, 1]) spot(s * (half[0] + out), (q / 2) * half[1]);
  });
  const kinds = [red, blue].map((c) => [ball(p, c, false), ball(p, c, true)]), shadow = once(4 * p, 4 * p, (pen) => { const s = pen.createRadialGradient(2 * p, 2 * p, 0.5 * p, 2 * p, 2 * p, 1.45 * p); s.addColorStop(0, 'rgba(0,0,0,0.5)'); s.addColorStop(1, 'rgba(0,0,0,0)'); pen.fillStyle = s; pen.fillRect(0, 0, 4 * p, 4 * p); });
  return { width: w, height: h, r, draw(pen, spots, n, cued, dim = 1) {
    pen.globalAlpha = 1; pen.drawImage(bare, 0, 0); pen.globalAlpha = dim;
    for (let i = 0; i < 2 * n; i++) pen.drawImage(shadow, X(spots[2 * i]) - 1.78 * p, Y(spots[2 * i + 1]) - 1.72 * p);
    for (let i = 0; i < 2 * n; i++) pen.drawImage(kinds[i < n ? 0 : 1][cued && i % n === n - 1 ? 1 : 0], X(spots[2 * i]) - p - 1, Y(spots[2 * i + 1]) - p - 1);
    pen.globalAlpha = 1;
  } };
}
