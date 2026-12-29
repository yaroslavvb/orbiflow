// fluid-turn-film.js — the flow of one period where time runs backwards ("Time + Color" with a time reversal, the Jets; fluid-turn-gl.js), as numbers: taken off the card after a solve, and laid on it again in the
// place of the next one for the same piece. His ask of Mon 28 Dec 2026: "is it possible to add some caching so that commonly opened examples take less time?"
//
// A film is { period, side: [w, h], shots, start, data }: `shots` pictures of the flow, evenly through the period (seconds), the first at the jets' clock `start` or any whole number of periods from it. `data` (Float32Array) has two numbers for each of w by h places, along e1's plane axes x and y (or the
// disc's own), a row after another from the lowest, picture after picture. The places are those of the piece's own coordinates, whatever grid the fluid is on. The flow goes by the surface, its shape, the assignment, and what the jets are set to; and by nothing of the view.

/**
 * How a film is kept: so many places a side at the most, and so many pictures. Read off his view of *442 on a phone's grid of 160: the flow itself is off by 5.5 % so, by 7 % with 96 places and by 13 % with 64, and 72 pictures are no better than these. The picture at the end of a solve that took such a film was 7.2 of 255
 * from the settled one, with 96 places and 24 pictures 8.3, and at the end of a whole solve 9.5 (Mon 28 Dec 2026).
 */
export const FILM_KEPT = Object.freeze({ side: 128, shots: 36 });

/** Whether that is a film of such a period. */
export const isFilm = (film, period) => !!film && Math.abs(film.period - period) < 1e-6 && film.shots >= 2 && Array.isArray(film.side) && Number.isFinite(film.start) && film.data?.length === 2 * film.side[0] * film.side[1] * film.shots;

/** The flow at the time t into `out`, `wide` numbers to a place (2, or 4 for a card that has no picture of two). */
export function filmAt({ period, side, shots, start, data }, t, out, wide = 2) {
  const n = 2 * side[0] * side[1], x = (((t - start) / period % 1) + 1) % 1 * shots, near = Math.round(x), even = Math.abs(x - near) < 1e-3, i = even ? near : Math.floor(x), f = even ? 0 : x - i, a = n * (i % shots), b = n * ((i + 1) % shots);
  if (wide === 2 && !f) { out.set(data.subarray(a, a + n)); return out; }
  for (let k = 0, o = 0; k < n; k += 2, o += wide) { out[o] = data[a + k] + f * (data[b + k] - data[a + k]); out[o + 1] = data[a + k + 1] + f * (data[b + k + 1] - data[a + k + 1]); }
  return out;
}

/** The ring's pictures `list`, [{ t, target }…], side by side on one sheet, each `w` places a side at the most: { sheet, w, across, down, times, free() }. */
function sheetOf(gl, createFbo, fmt, list, side) {
  const w = Math.min(side, list[0].target.w), across = Math.ceil(Math.sqrt(list.length)), down = Math.ceil(list.length / across), sheet = createFbo(w * across, w * down, fmt.internal, fmt.format, fmt.type);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, sheet.fbo);
  list.forEach(({ target }, i) => {
    const x = w * (i % across), y = w * Math.floor(i / across);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, target.fbo);
    gl.blitFramebuffer(0, 0, target.w, target.h, x, y, x + w, y + w, gl.COLOR_BUFFER_BIT, gl.LINEAR);
  });
  return { sheet, w, across, down, times: list.map((x) => x.t), free() { gl.deleteTexture(sheet.tex); gl.deleteFramebuffer(sheet.fbo); } };
}
/** The film of such a sheet's numbers `all`. (The steps do not fall on the film's own times: a picture is taken between the two about it.) */
function filmFrom(all, { sheet, w, across, times }, period, shots) {
  const data = new Float32Array(2 * w * w * shots), start = times.at(-1) - period, at = (i, y) => 4 * ((w * Math.floor(i / across) + y) * sheet.w + w * (i % across));
  for (let s = 0, b = 1, o = 0; s < shots; s++) {
    const t = start + s * period / shots;
    while (b < times.length - 1 && times[b] < t) b++;
    const f = Math.max(0, Math.min(1, (t - times[b - 1]) / Math.max(1e-9, times[b] - times[b - 1])));
    for (let y = 0; y < w; y++) for (let x = 0, p = at(b - 1, y), q = at(b, y); x < w; x++, p += 4, q += 4, o += 2) {
      data[o] = all[p] + f * (all[q] - all[p]); data[o + 1] = all[p + 1] + f * (all[q + 1] - all[p + 1]);
    }
  }
  return { period, side: [w, w], shots, start: ((start % period) + period) % period, data };
}

/** The film of the ring's pictures, the oldest first, of a period and a little: they are brought to its size side by side on one sheet, and read off the card in one go. */
export function filmOf(gl, createFbo, fmt, list, period, { side = FILM_KEPT.side, shots = FILM_KEPT.shots } = {}) {
  const laid = sheetOf(gl, createFbo, fmt, list, side), { sheet } = laid, all = new Float32Array(4 * sheet.w * sheet.h);
  gl.bindFramebuffer(gl.FRAMEBUFFER, sheet.fbo);
  gl.readPixels(0, 0, sheet.w, sheet.h, gl.RGBA, gl.FLOAT, all);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  laid.free();
  return filmFrom(all, laid, period, shots);
}

/** How often it is asked whether the card is through (ms), and how often at the most. */
const ASK_MS = 40, ASKS = 250;
/**
 * The same with nobody waiting for the card, for a print that runs: it puts the sheet by, and once it has, that comes over a row of pictures at a time. `soon(film)` is told, or `soon(null)` where the card went away meanwhile. (At one go the page stood still for 0.26 to 0.4 s on a busy machine.)
 */
export function filmSoon(gl, createFbo, fmt, list, period, { side = FILM_KEPT.side, shots = FILM_KEPT.shots, soon, later = (go, ms) => setTimeout(go, ms) }) {
  const laid = sheetOf(gl, createFbo, fmt, list, side), { sheet, w, down } = laid, row = 4 * w * sheet.w, buffer = gl.createBuffer(), all = new Float32Array(row * down);
  const held = (use) => { const was = gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer); use(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, was); };
  gl.bindFramebuffer(gl.FRAMEBUFFER, sheet.fbo);
  held(() => { gl.bufferData(gl.PIXEL_PACK_BUFFER, all.byteLength, gl.STREAM_READ); gl.readPixels(0, 0, sheet.w, sheet.h, gl.RGBA, gl.FLOAT, 0); });
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  laid.free();
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  let asks = 0, rows = 0;
  const over = (film) => { gl.deleteSync(fence); gl.deleteBuffer(buffer); soon(film); };
  const ask = () => {
    if (gl.isContextLost()) { over(null); return; }
    if (!rows) {
      const is = gl.clientWaitSync(fence, 0, 0);
      if (is !== gl.ALREADY_SIGNALED && is !== gl.CONDITION_SATISFIED) { if (is === gl.WAIT_FAILED || ++asks > ASKS) over(null); else later(ask, ASK_MS); return; }
    }
    if (rows < down) { held(() => gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 4 * row * rows, all, row * rows, row)); rows++; later(ask, 0); return; }
    over(filmFrom(all, laid, period, shots));
  };
  later(ask, ASK_MS);
}
