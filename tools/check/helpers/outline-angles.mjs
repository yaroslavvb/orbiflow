// ---- Does one see angles in the outline of a figure? Read from the page's own picture (orbiflow.shot), whoever drew it. His note of Fri 4 Dec 2026, of the commas: "I can see angles, find a way to make it smoother".

/** In the page: its picture, `ink`, how much of `color` a pixel has on the way there from `ground`, `other`, how far it lies off that way, and k, its pixels to the CSS px. */
const PICTURE = `(({ color, ground }) => {
  const { data, w } = window.orbiflow.shot(), h = data.length / 4 / w, way = color.map((v, i) => v - ground[i]), all = way.reduce((sum, v) => sum + v * v, 0);
  const off = (x, y) => { const i = 4 * (y * w + x); return [data[i] - ground[0], data[i + 1] - ground[1], data[i + 2] - ground[2]]; };
  const ink = (x, y) => { const p = off(x, y); return (p[0] * way[0] + p[1] * way[1] + p[2] * way[2]) / all; };
  const other = (x, y) => { const p = off(x, y), t = ink(x, y); return Math.hypot(p[0] - t * way[0], p[1] - t * way[1], p[2] - t * way[2]); };
  return { w, h, ink, other, k: w / document.getElementById('c2').getBoundingClientRect().width };
})`;

/** Where a figure of that colour is thickest, as a comma is in its head: { at: the place, CSS px of the picture; r: how far it is from there to its edge }. Of all whose head lies `inside` { x0, y0, x1, y1 }, CSS px. */
export const headOf = (page, { color, ground = [0, 0, 0], inside }) => page.evaluate(`((q) => {
  const { w, h, ink, other, k } = ${PICTURE}(q), { x0, y0, x1, y1 } = q.inside, far = new Float32Array(w * h);
  // how far each pixel lies from the nearest that is not of the figure: over the picture and back
  const near = (x, y, ways) => { const i = y * w + x; if (!(x && y && x < w - 1 && y < h - 1)) far[i] = 0; else for (const [dx, dy, by] of ways) far[i] = Math.min(far[i], far[i + dy * w + dx] + by); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { far[y * w + x] = ink(x, y) > 0.85 && other(x, y) < 30 ? 1e9 : 0; near(x, y, [[-1, 0, 1], [0, -1, 1], [-1, -1, 1.414], [1, -1, 1.414]]); }
  let best = 0, at = null;
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    near(x, y, [[1, 0, 1], [0, 1, 1], [1, 1, 1.414], [-1, 1, 1.414]]);
    if (far[y * w + x] > best && x > k * x0 && x < k * x1 && y > k * y0 && y < k * y1) { best = far[y * w + x]; at = [x / k, y / k]; }
  }
  return at && { at, r: best / k };
})(${JSON.stringify({ color, ground, inside })})`);

/**
 * The angles in the outline of what has that colour, as far as `reach` CSS px from `at`: { half: the middle one of them, degrees; long: at how many places, a pixel from one another, they were read }.
 *
 * The outline is where a pixel has half the colour. The angle at a place is what the line turns there on top of its roundness: it is told by how the line goes for `w` pixels before the place and after it, and how for twice as many, for what
 * is round turns twice as much over twice the way, and a corner as much. So on a circle it is nothing, and a line of straight pieces has it at every corner, and some of it as far as twice `w` from there. A line that is round but for a place
 * or two, as a comma's is where the head goes over into the back, has next to nothing in the middle one. Left out are the tip, and what bends inward: a comma's neck is meant to.
 */
export const anglesAt = (page, { color, ground = [0, 0, 0], at, reach, w }) => page.evaluate(`((q) => {
  const { w, h, ink, k } = ${PICTURE}(q), n = q.w, [X0, X1] = [-1, 1].map((s) => Math.min(w - 2, Math.max(0, Math.round(k * (q.at[0] + s * q.reach))))), [Y0, Y1] = [-1, 1].map((s) => Math.min(h - 2, Math.max(0, Math.round(k * (q.at[1] + s * q.reach)))));
  // from square to square of four pixels: into the next one where, going round this one, the colour ends, and out of the last where it begins again
  const next = new Map(), into = new Set();
  for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
    const at = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]], v = at.map(([a, b]) => ink(a, b) - 0.5), side = [2 * (y * w + x), 2 * (y * w + x + 1) + 1, 2 * ((y + 1) * w + x), 2 * (y * w + x) + 1];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4, t = v[i] / (v[i] - v[j]);
      if (!(v[i] > 0 && v[j] <= 0)) continue;
      let e = j;
      while (!(v[e] <= 0 && v[(e + 1) % 4] > 0)) e = (e + 1) % 4;
      next.set(side[i], { p: [0, 1].map((c) => at[i][c] + t * (at[j][c] - at[i][c])), to: side[e] });
      into.add(side[e]);
    }
  }
  const angles = [], gone = new Set();
  for (const start of [...[...next.keys()].filter((s) => !into.has(s)), ...next.keys()]) {
    const line = [];
    for (let e = start; next.has(e) && !gone.has(e); e = next.get(e).to) { gone.add(e); line.push(next.get(e).p); }
    // a pixel from place to place, and each the mean of the five about it: the steps that the pixels make of an edge are no angles
    const even = [];
    for (let i = 1, left = 0; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (; left < l; left++) even.push([0, 1].map((c) => a[c] + (left / l) * (b[c] - a[c])));
      left -= l;
    }
    const P = even.map((_, i) => { const five = even.slice(Math.max(0, i - 2), i + 3); return [0, 1].map((c) => five.reduce((sum, p) => sum + p[c], 0) / five.length); });
    const turn = (i, m) => { const [a, b, c] = [P[i - m], P[i], P[i + m]], ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1]; return (180 / Math.PI) * Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy); };
    const tips = P.flatMap((_, i) => (i >= n && i < P.length - n && Math.abs(turn(i, n)) > 60 ? [i] : []));
    if (P.length >= 8 * n) for (let i = 2 * n; i < P.length - 2 * n; i++) if (turn(i, 2 * n) > 0 && !tips.some((j) => Math.abs(j - i) < 4 * n)) angles.push(Math.abs(2 * turn(i, n) - turn(i, 2 * n)));
  }
  angles.sort((a, b) => a - b);
  return { half: angles[angles.length >> 1] ?? 0, long: angles.length };
})(${JSON.stringify({ color, ground, at, reach, w })})`);
