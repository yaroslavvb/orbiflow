// two-taps.mjs — two taps on one place of the picture (src/two-taps.js), as a browser sends them, and what they make of it, read from the screen's own pixels: which detail stands under the finger afterwards, and how far a picture of the way
// is from the mean of the sharp ones that it went through. For a page of stepped.mjs (steppedByHand), after `await page.evaluate(wholeHand)`: `await page.evaluate(twoTaps)`, then window.__taps.

/** In the page: what is read of its pictures. */
export function twoTaps() {
  const S = window.__step, O = window.orbiflow, W = window.__whole, T = (window.__taps = { kept: {} }), LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const stage = () => document.getElementById(O.state().main === 'surface' ? 'stage3' : 'stage2');
  /** The pane as it is now, as light: at(x, y), CSS px of the pane, between its pixels; NaN beside it. */
  T.take = (name) => {
    const { w, h, k, d } = W.grab('taken'), L = new Float32Array(w * h); for (let i = 0; i < L.length; i++) L[i] = LIN[d[4 * i]] + LIN[d[4 * i + 1]] + LIN[d[4 * i + 2]];
    T.kept[name] = { w: w / k, h: h / k, at(x, y) { const X = x * k - 0.5, Y = y * k - 0.5, i = Math.floor(X), j = Math.floor(Y), u = X - i, v = Y - j, o = j * w + i; return i < 0 || j < 0 || i + 1 >= w || j + 1 >= h ? NaN : (1 - v) * ((1 - u) * L[o] + u * L[o + 1]) + v * ((1 - u) * L[o + w] + u * L[o + w + 1]); } };
  };
  /** Of the places about one of the pane, that round which the picture says the most of where it is: where it changes both ways. No key and no card lies there. → it, px of the window */
  T.telling = (name, [x, y], far = 40, r = 12) => {
    const { at } = T.kept[name], box = stage().getBoundingClientRect(); let best = -1, found = null;
    for (let v = -far; v <= far; v += 8) for (let u = -far; u <= far; u += 8) {
      const X = Math.round(x + u), Y = Math.round(y + v); let xx = 0, yy = 0, xy = 0;
      if ([[0, 0], [-r, -r], [r, -r], [r, r], [-r, r]].some(([i, j]) => !document.elementFromPoint(box.left + X + 2 * i, box.top + Y + 2 * j)?.closest('canvas'))) continue;
      for (let j = -r; j <= r; j += 2) for (let i = -r; i <= r; i += 2) { const a = at(X + i + 1, Y + j) - at(X + i - 1, Y + j), b = at(X + i, Y + j + 1) - at(X + i, Y + j - 1); xx += a * a; yy += b * b; xy += a * b; }
      const least = (xx + yy) / 2 - Math.hypot((xx - yy) / 2, xy); if (least > best) { best = least; found = [box.left + X, box.top + Y]; }
    }
    return found;
  };
  /**
   * What stood round that place of the window in the one picture, looked for in the other, larger: { by, how much; off, how far from the place it stands now, px; like, 1 for the same }. (Two straight edges that meet are found again at many sizes, each a little
   * elsewhere, and a line that is as wide in both best of all at its old size. So it is looked for between two sizes, and of the places that are about as good the nearest is the one.)   turned: and by so much, radians, clockwise
   */
  T.found = (one, other, [X, Y], [least, most], r = 13, turned = 0) => {
    const co = Math.cos(turned), si = Math.sin(turned);
    const box = stage().getBoundingClientRect(), x = X - box.left, y = Y - box.top, A = T.kept[one], B = T.kept[other], was = []; let best = { like: -1 };
    for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) was.push([u, v, A.at(x + u, y + v)]);
    const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length, m = mean(was.map((q) => q[2])), own = Math.sqrt(was.reduce((a, q) => a + (q[2] - m) ** 2, 0)), all = [];
    const look = (by, dx, dy) => { const now = was.map(([u, v]) => B.at(x + dx + by * (co * u - si * v), y + dy + by * (si * u + co * v))), n = mean(now), wide = Math.sqrt(now.reduce((a, q) => a + (q - n) ** 2, 0)), like = now.reduce((a, q, i) => a + (q - n) * (was[i][2] - m), 0) / Math.max(1e-9, own * wide); if (like >= -1) all.push({ like, by, dx, dy }); if (like > best.like) best = { like, by, dx, dy }; };
    for (let by = least; by < most + 0.01; by += 0.1) for (let dy = -10; dy <= 10; dy += 2) for (let dx = -10; dx <= 10; dx += 2) look(by, dx, dy);
    const { by, dx, dy } = best; for (let s = -0.1; s < 0.11; s += 0.05) for (let v = -2; v <= 2; v += 0.5) for (let u = -2; u <= 2; u += 0.5) look(by + s, dx + u, dy + v);
    const far = (q) => Math.hypot(q.dx, q.dy), top = best.like; for (const q of all) if (q.like > top - 0.03 && far(q) < far(best)) best = { ...q, like: best.like };
    return { by: best.by, off: far(best), like: best.like };
  };
  /**
   * A picture of the way against the mean, as light, of those that it went through: a step of it, and as much more of a soft end, up to another step, as fits it best (src/exposure.js). `sharp` are the names of the same pictures without a shutter,
   * its own first and those before it; what stands still at [X, Y] grows by exp(steps[i]) from each to the one before it in that list. → { soft, off: how far off it is, own: how far its own sharp one is, % of white }
   */
  T.blur = (moving, sharp, [X, Y], steps) => {
    const box = stage().getBoundingClientRect(), x0 = X - box.left, y0 = Y - box.top, M = T.kept[moving], N = 24, all = sharp.map((name) => T.kept[name]);
    return [0, 0.25, 0.5, 0.75, 1].map((soft) => {
      const moments = Array.from({ length: N }, (_, i) => { const t = ((1 + soft) * (i + 0.5)) / N, j = Math.min(all.length - 2, Math.floor(t)), s = t - j; return { j, s, w: soft ? Math.min(1, t / soft, (1 + soft - t) / soft) : 1, back: Math.exp(steps[j] * s), on: Math.exp(steps[j] * (s - 1)) }; }), whole = moments.reduce((a, q) => a + q.w, 0);
      let off = 0, own = 0, n = 0;
      for (let y = 30; y < M.h - 30; y += 5) for (let x = 30; x < M.w - 30; x += 5) {
        let mean = 0; for (const { j, s, w, back, on } of moments) mean += (w / whole) * ((1 - s) * all[j].at(x0 + (x - x0) * back, y0 + (y - y0) * back) + s * all[j + 1].at(x0 + (x - x0) * on, y0 + (y - y0) * on));
        const is = M.at(x, y), one = all[0].at(x, y); if (!(mean >= 0)) continue;
        off += Math.abs(is - mean); own += Math.abs(one - mean); n++;
      }
      return { soft, off: (100 * off) / (3 * n), own: (100 * own) / (3 * n) };
    }).sort((a, b) => a.off / a.own - b.off / b.own)[0];
  };
  /** So many frames, each with some time for the card, whose word on the last picture the meter waits for; `each` after each. */
  T.go = async (n, each = () => {}) => { for (let i = 0; i < n; i++) { const until = S.real() + 6; await S.frame(); while (S.real() < until) await S.tick(); if (each(i) === false) break; } };
  T.zoom = () => (O.state().main === 'surface' && !O.unfold?.state?.().open ? O.stage.view.zoom : O.state().zoom);
}
/** Two taps there as this device's hand makes them, by the browser's own events, 5 frames from one to the other. */
export async function tapTwice(page, [x, y], touch) {
  const tap = () => (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
  if (!touch) await page.mouse.move(x, y);
  await tap(); await page.evaluate(() => window.__taps.go(5)); await tap();
}
