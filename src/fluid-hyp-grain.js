// fluid-hyp-grain.js — How coarse the ink of the hyperbolic zoom window is (fluid-hyp-zoom-gl.js) and how coarse it may be,
// place by place and in numbers alone: its picture is on the card, where the page's meter cannot look.
//
// The window goes with the camera, and its picture is filled anew out of itself (HYP_ZOOM_SHIFT_INIT_FS). Towards the rim a
// texel of it stands for more and more of the plane, and ink that was read there stays as coarse wherever it is carried to
// afterwards. So a small grid of places goes along with the window: each says how much of the plane the texel stood for that
// its ink was last read from.
//
// His note of Wed 23 Dec 2026, 23:08, of the Jets of ∞∞∞ under a fast scroll: "the black areas end up being filled with some
// traces of liquid". It was this ink, from the window's corners, where a texel stands for a hundred times as much as in the
// middle. Nothing asked how coarse ink was before it was kept, and nothing on the page had counted it.

/**
 * How coarse ink may have lain in the window and still be kept as the window's own: the length of its texel there, in the
 * plane's units. Half as much again as the finest texel of the piece's picture, `finest`: from about there on the piece's is
 * the better one. Or 2.4 CSS px in the window's middle, where `unitPx` of them are a unit: on a small screen the piece can be
 * finer than the window, and nobody sees so little of a picture that moves. From here to OWN_FADE times as much the ink gives
 * way to the piece's.
 */
export const ownInkTo = (finest, unitPx) => Math.max(1.5 * finest, unitPx > 0 ? 2.4 / unitPx : 0);
export const OWN_FADE = 4 / 3;

/** Ink counts as coarse where a texel of it is wider on the screen than so many times what may be kept, in the window's middle. */
export const COARSE = 10 / 3;
// (the grid's places to a side: the coarse ink comes out of the window's corners, which a grid of 24 passes over)
const SIDE = 40;

/** What a length of the plane takes of a window's own chart, at the place (x, y) there: 1 over the plane's unit. */
const shrinkAt = (mode, x, y) => (mode === 1 ? Math.max(1e-4, y) : Math.max(1e-4, 1 - x * x - y * y) / 2);

export function createInkGrain() {
  // (0: the piece's own ink. wide: what the ink's texel takes of the screen, in parts of what counts as coarse)
  let now = new Float32Array(SIDE * SIDE), before = new Float32Array(SIDE * SIDE), kept = 1, places = 0;
  const wide = new Float32Array(SIDE * SIDE);

  /** What stood at (u, v) of the old window, between the four places about it. */
  function was(u, v) {
    const x = Math.max(0, Math.min(SIDE - 1.001, u * SIDE - 0.5)), y = Math.max(0, Math.min(SIDE - 1.001, v * SIDE - 0.5));
    const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, o = j * SIDE + i;
    return (1 - b) * ((1 - a) * before[o] + a * before[o + 1]) + b * ((1 - a) * before[o + SIDE] + a * before[o + SIDE + 1]);
  }

  return {
    /** The window `win` was filled anew from its picture as it lay, `from` (fluid-hyp-zoom-sync.js), and elsewhere from the piece's. */
    fill(from, win) {
      const S = from.shiftM, texel = Math.max(2 * from.half[0] / Math.max(1, from.w), 2 * from.half[1] / Math.max(1, from.h));
      const least = COARSE * from.ownTo * shrinkAt(win.mode, win.center[0], win.center[1]);
      [now, before] = [before, now];
      places = 0;
      for (let j = 0, o = 0; j < SIDE; j++) {
        const y = win.center[1] + (2 * (j + 0.5) / SIDE - 1) * win.half[1];
        for (let i = 0; i < SIDE; i++, o++) {
          const x = win.center[0] + (2 * (i + 0.5) / SIDE - 1) * win.half[0], r2 = x * x + y * y;
          now[o] = wide[o] = 0;
          if (win.mode === 1 ? !(y > 0) : r2 >= 0.9995) continue;
          places++;
          if (from.fresh) continue;
          // (the place on the hyperboloid, where the old window's camera saw it, and there on the old window's chart)
          const k = win.mode === 1 ? 0.5 / y : 1 / (1 - r2);
          const p0 = 2 * x * k, p1 = win.mode === 1 ? (r2 - 1) * k : 2 * y * k, p2 = (1 + r2) * k;
          const q0 = S[0] * p0 + S[1] * p1 + S[2] * p2, q1 = S[3] * p0 + S[4] * p1 + S[5] * p2, q2 = S[6] * p0 + S[7] * p1 + S[8] * p2;
          const d = Math.max(1e-6, from.mode === 1 ? q2 - q1 : 1 + q2), X = q0 / d, Y = from.mode === 1 ? 1 / d : q1 / d;
          const u = (X - from.center[0]) / (2 * from.half[0]) + 0.5, v = (Y - from.center[1]) / (2 * from.half[1]) + 0.5;
          if (!(u > 0 && u < 1 && v > 0 && v < 1)) continue;
          const took = texel / shrinkAt(from.mode, X, Y);
          if (took >= OWN_FADE * from.ownTo) continue;
          // (the anchor has drawn the ink towards the piece's since: `kept` is what is left of the difference)
          now[o] = Math.max(took, was(u, v) * kept);
          wide[o] = now[o] * shrinkAt(win.mode, x, y) / least;
        }
      }
      kept = 1;
    },
    /** The anchor drew the ink a step nearer to the piece's: `left` of the difference is what stays. */
    heal(left) { kept *= left; },
    /** The part of the window's picture, 0 to 1, whose ink is coarse. */
    coarse() {
      let n = 0;
      for (let o = 0; o < wide.length; o++) if (wide[o] * kept > 1) n++;
      return places ? n / places : 0;
    },
    forget() { now.fill(0); wide.fill(0); kept = 1; places = 0; },
  };
}
