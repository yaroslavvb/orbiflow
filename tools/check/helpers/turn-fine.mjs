import { onTurnsRow, carriedTo } from './turn-law.mjs';

// ---- How fine the Jets' film is ("Time + Color" with a time reversal), read off the Jets' own picture.
//
// The ink that is going to be caught, which has most of a copy that runs backwards, is a film of what its partner blew, and is read on
// its way: into the film's own pictures, into the layer at the film's moment, into what is shown (src/fluid-turn-gl.js). Each reading takes a
// little of the ink's finest detail; and under a zoom the ink that is blown has the window's own fine grid, and the film the piece's. The law says that over a whole period a copy and its partner show the same pictures. So the detail of the
// one is held against the other's.

/**
 * The stopped Jets stepped through a period, `PER` readings of it. The light (the strongest of the three colours, which a turn of the inks
 * leaves as it is) at pairs of places `part` of a nozzle's radius apart, or so many device px (`px`): in copies that run forwards, and where the first generator that
 * turns time round carries the pair, in copies that run backwards. No pair stands nearer than two of a nozzle's radii to where time turns round,
 * for there a place has as much of the one ink as of the other over the period.
 *
 *   back, forth   how much the light changes over a pair (0..255), in the two kinds of copy: the root of the mean square. (A blurred
 *                 side of the ink is as high as a sharp one, and longer: the plain mean of the change hardly falls with it.)
 *   share         back / forth: 1 where the film is as fine as the fluid
 *   pairs, apart  how many pairs, and how far apart their places stand (device px)
 *
 * Gives null where the page has no map of such a generator.
 */
export async function filmFine(page, { reach = 0.9, part = 1 / 12, px = 0, PER = 12 } = {}) {
  // (forward places of the picture's middle, round which so far away all is forward too, each with two neighbours)
  const forth = await page.evaluate(({ part, px, reach }) => {
    const f = window.orbiflow, { width, height } = document.getElementById('stage2').getBoundingClientRect(), unit = f.paintView().originScale, r = f.jets().jets[0].radius * unit;
    const d = px ? px / devicePixelRatio : part * r, z = 2 * r, R = Math.min(reach * unit, width / 2 - z, height / 2 - z), at = [];
    for (let y = -R; y <= R; y += 4) for (let x = -R; x <= R; x += 4) if (x * x + y * y <= R * R) at.push([width / 2 + x, height / 2 + y]);
    const ring = (p) => Array.from({ length: 8 }, (_, k) => [p[0] + z * Math.cos(k * Math.PI / 4), p[1] + z * Math.sin(k * Math.PI / 4)]);
    const sides = f.jetsTurn({ at: at.flatMap((p) => [p, ...ring(p)]) }).sides, inside = at.filter((_, i) => sides.slice(9 * i, 9 * i + 9).every((s) => s === 0));
    return inside.flatMap((p) => [p, [p[0] + d, p[1]], [p[0], p[1] + d]]);
  }, { part, px, reach });
  const back = await onTurnsRow(page, () => carriedTo(page, forth, reach * 1.3));
  if (!back) return null;
  return await page.evaluate(({ forth, back, PER }) => {
    const f = window.orbiflow, k = f.shot().w / document.getElementById('stage2').getBoundingClientRect().width, step = Math.round(60 * f.tc().period / PER), sum = { back: 0, forth: 0 };
    const whole = []; for (let i = 0; i < back.length; i += 3) if (back[i] && back[i + 1] && back[i + 2]) whole.push(i);
    for (let r = 0; r < PER; r++) {
      f.jetsStep(step);
      const { w, data } = f.shot(), h = data.length / 4 / w;
      const light = ([x, y]) => {
        const u = Math.max(0, Math.min(w - 1.001, x * k - 0.5)), v = Math.max(0, Math.min(h - 1.001, y * k - 0.5)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
        const at = (X, Y) => { const q = 4 * (Y * w + X); return Math.max(data[q], data[q + 1], data[q + 2]); };
        return (1 - b) * ((1 - a) * at(i, j) + a * at(i + 1, j)) + b * ((1 - a) * at(i, j + 1) + a * at(i + 1, j + 1));
      };
      for (const [name, pts] of [['forth', forth], ['back', back]]) for (const i of whole) { const own = light(pts[i]); sum[name] += (light(pts[i + 1]) - own) ** 2 + (light(pts[i + 2]) - own) ** 2; }
    }
    const n = 2 * PER * whole.length, apart = k * Math.hypot(forth[1][0] - forth[0][0], forth[1][1] - forth[0][1]);
    return n ? { back: Math.sqrt(sum.back / n), forth: Math.sqrt(sum.forth / n), share: Math.sqrt(sum.back / sum.forth), pairs: 2 * whole.length, apart } : null;
  }, { forth, back, PER });
}
