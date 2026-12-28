import { TURN_SHOTS, TURN_FADE } from '../../../src/tc-turn.js';

// ---- How evenly the Jets' ink moves ("Time + Color" with a time reversal), read off the Jets' own picture.
//
// His report of Sun 27 Dec 2026, on 432 in Peirce's chart, 4.6 times zoomed: "reverse flow looks jittery … it's not smooth as forward flow". No meter had
// seen it. Its measure in a check (turn-beat.mjs) weighs the light of each place, as it stands, with the rhythm of the film's pictures over a whole period. But an edge of the
// ink that goes a pixel or two too far and is put right six times a second is at another place each time, and in the sum of a period nothing of that is left.
//
// So here the ink is followed. Small patches of the picture are looked for in the next one (Lucas and Kanade's way), each by itself: a fluid carries a patch on about as it
// went. How much the step of a patch changes from one picture to the next, of the step itself, is told for each of the ten steps between two pictures of the film. Where the ink is put
// right at each of them, one of the ten stands out.

/** How far round itself a patch reaches, how far apart they stand, and how much every picture is softened first, in its own pixels: an edge that is sharper than its patch cannot be followed. */
const REACH = 7, APART = 6, SOFT = 1.5;
/** Of the patches of a step so many of a hundred, those that leap the most, are left out: a patch that has been lost and found elsewhere is a leap of its own (ten of 1,800 on a rosette had more than half of the sum). */
const LOST = 2;

/** The picture `P` of w by h numbers, softened. */
function softened(P, w, h) {
  const round = Array.from({ length: 2 * Math.ceil(3 * SOFT) + 1 }, (_, i) => i - Math.ceil(3 * SOFT)), weigh = round.map((i) => Math.exp((-i * i) / (2 * SOFT * SOFT))), sum = weigh.reduce((a, b) => a + b);
  const along = (A, n, step, other, stride) => { const o = new Float32Array(A.length); for (let k = 0; k < other; k++) for (let x = 0; x < n; x++) { let v = 0; round.forEach((i, j) => { v += weigh[j] * A[k * stride + Math.max(0, Math.min(n - 1, x + i)) * step]; }); o[k * stride + x * step] = v / sum; } return o; };
  return along(along(P, w, 1, h, w), h, w, w, 1);
}

/** The step [u, v] of the patch about (x, y) from the picture A to the next, B, looked for from the step `from` on; null where it cannot be told. */
function followed(A, B, w, h, x, y, from) {
  const n = (2 * REACH + 1) ** 2, gx = new Float32Array(n), gy = new Float32Array(n), a0 = new Float32Array(n);
  let xx = 0, xy = 0, yy = 0, mean = 0, square = 0, k = 0;
  for (let j = -REACH; j <= REACH; j++) for (let i = -REACH; i <= REACH; i++, k++) {
    const p = (y + j) * w + x + i, a = (A[p + 1] - A[p - 1]) / 2, b = (A[p + w] - A[p - w]) / 2;
    gx[k] = a; gy[k] = b; a0[k] = A[p]; xx += a * a; xy += a * b; yy += b * b; mean += A[p] / n; square += (A[p] * A[p]) / n;
  }
  const det = xx * yy - xy * xy, least = (xx + yy) / 2 - Math.sqrt(Math.max(0, ((xx + yy) ** 2) / 4 - det));
  // (a patch of one colour, or with one straight edge through it, may have gone anywhere along that)
  if (least < 360) return null;
  let [u, v] = from, left = 0;
  for (let turn = 0; turn < 12; turn++) {
    let bx = 0, by = 0; left = 0; k = 0;
    for (let j = -REACH; j <= REACH; j++) for (let i = -REACH; i <= REACH; i++, k++) {
      const X = Math.max(0, Math.min(w - 1.001, x + i + u)), Y = Math.max(0, Math.min(h - 1.001, y + j + v)), ix = Math.floor(X), iy = Math.floor(Y), f = X - ix, g = Y - iy, p = iy * w + ix;
      const d = (1 - g) * ((1 - f) * B[p] + f * B[p + 1]) + g * ((1 - f) * B[p + w] + f * B[p + w + 1]) - a0[k];
      bx += d * gx[k]; by += d * gy[k]; left += d * d;
    }
    const du = -(yy * bx - xy * by) / det, dv = -(xx * by - xy * bx) / det;
    u += du; v += dv;
    if (Math.hypot(du, dv) < 0.01) break;
  }
  return Math.hypot(u, v) < REACH && left / n < 0.35 * (square - mean * mean) ? [u, v] : null;
}

/**
 * How evenly what is in the pictures moves: each a list of w by h numbers from 0 to 255, one a step of the fluid after the other. `steps`: how many steps there are from one picture of the film to the next.
 *   patches   how many steps of patches were read
 *   step      how far they go from picture to picture, px
 *   uneven    how much that changes from one step to the next, of the step
 *   rhythm    the same for each of the steps between two pictures of the film
 *   beat      how far the most uneven of these stands out from the middle one: about 1 where nothing goes by the film's rhythm
 */
export function evenness(pictures, w, h, { steps = 10 } = {}) {
  const P = pictures.map((p) => softened(Float32Array.from(p), w, h)), read = P.map(() => []);
  for (let y = REACH + 2; y < h - REACH - 2; y += APART) for (let x = REACH + 2; x < w - REACH - 2; x += APART) {
    let last = null;
    for (let k = 1; k < P.length; k++) {
      const now = followed(P[k - 1], P[k], w, h, x, y, last || [0, 0]);
      if (now && last) read[k].push([(now[0] - last[0]) ** 2 + (now[1] - last[1]) ** 2, now[0] ** 2 + now[1] ** 2]);
      last = now;
    }
  }
  const sums = Array.from({ length: steps }, () => [0, 0, 0]);
  read.forEach((list, k) => { const s = sums[k % steps]; for (const [leap, way] of list.sort((a, b) => a[0] - b[0]).slice(0, Math.ceil(((100 - LOST) / 100) * list.length))) { s[0] += leap; s[1] += way; s[2]++; } });
  const all = sums.reduce((a, b) => a.map((x, i) => x + b[i]), [0, 0, 0]), rhythm = sums.map(([a, b]) => Math.sqrt(a / Math.max(1e-9, b))), sorted = [...rhythm].sort((a, b) => a - b);
  return { patches: all[2], step: Math.sqrt(all[1] / Math.max(1, all[2])), uneven: Math.sqrt(all[0] / Math.max(1e-9, all[1])), rhythm, beat: sorted[steps - 1] / Math.max(1e-9, (sorted[Math.floor(steps / 2) - 1] + sorted[Math.floor(steps / 2)]) / 2) };
}

/**
 * The same of the stopped Jets on a page, stepped a sixtieth at a time from one picture of the film to the one after the next and a little on: { both, alone }, with the film's ink and without it, at the same
 * steps. `by`: how many CSS px of the pane are one of the picture's that is read. Gives null where the page has no film, or the time between two of its pictures is not a whole number of steps.
 *
 * Twice in a period the film's moment comes round to now, and the film goes over to that of the next period within two tenths of a second (src/tc-turn.js, TURN_FADE). Where a fluid has not quite settled, as a
 * rosette's has not when its solve ends, the ink changes there. That is another matter, and no such moment is among the steps that are read.
 */
export async function inkMoves(page, { frames = 24, by = 3 } = {}) {
  const read = await page.evaluate(async ({ frames, by, PICTURES, FADE }) => {
    const f = window.orbiflow, { period } = f.tc(), steps = (60 * period) / PICTURES, box = document.getElementById('stage2').getBoundingClientRect(), out = [[], []];
    if (!Number.isInteger(steps) || !f.jetsTurn().ready) return null;
    // (the lag grows by two steps in each)
    for (let k = 0; k < 90; k++) { const { lag } = f.jetsTurn(); if (lag > FADE + 0.05 && lag + (2 * frames) / 60 < period - 0.05) break; f.jetsStep(1); }
    let w = 0, h = 0;
    function look() {
      const { w: wide, data: d } = f.shot(), q = Math.max(1, Math.round((by * wide) / box.width)), high = d.length / 4 / wide;
      w = Math.floor(wide / q); h = Math.floor(high / q);
      const small = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let j = 0; j < q; j++) for (let i = 0; i < q; i++) { const p = 4 * ((y * q + j) * wide + x * q + i); s += d[p] + d[p + 1] + d[p + 2]; } small[y * w + x] = Math.round(s / (3 * q * q)); }
      let text = ''; for (let i = 0; i < small.length; i += 8192) text += String.fromCharCode(...small.subarray(i, i + 8192));
      return btoa(text);
    }
    for (let k = 0; k < frames; k++) {
      f.jetsStep(1);
      for (const i of [0, 1]) { f.jetsTurn({ band: { ink: 1 - i } }); out[i].push(look()); }
      if (k % 4 === 3) await new Promise((r) => setTimeout(r, 0));           // (the page's own turn, now and then)
    }
    f.jetsTurn({ band: { ink: 1 } });
    return { w, h, steps, out };
  }, { frames, by, PICTURES: TURN_SHOTS, FADE: TURN_FADE });
  if (!read) return null;
  const [both, alone] = read.out.map((list) => evenness(list.map((text) => new Uint8Array(Buffer.from(text, 'base64'))), read.w, read.h, { steps: read.steps }));
  return { both, alone };
}
