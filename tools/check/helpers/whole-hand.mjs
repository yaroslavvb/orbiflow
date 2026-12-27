// ---- The whole picture taken along by a hand (src/place-hand.js), and what of the pane is read: its picture at the screen's own pixels, how far one is from another moved by so much, and how far a frame of a slide is from the mean of the sharp ones that it went
// through. For a page of stepped.mjs: `await page.evaluate(wholeHand)`, then window.__whole.
/** In the page: a hand that takes the whole picture along, and what of the pane it is read from. */
export function wholeHand() {
  const S = window.__step, O = window.orbiflow, W = (window.__whole = {}), $ = (id) => document.getElementById(id), kept = {}, LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const stage = () => $(O.state().main === 'surface' ? 'stage3' : 'stage2'), FINGERS = [[-46, 10], [0, -22], [46, 10]];
  /** Every canvas of the pane on one, at the screen's own pixels. */
  W.grab = (name) => {
    const st = stage(), box = st.getBoundingClientRect(), k = devicePixelRatio, w = Math.round(box.width * k), h = Math.round(box.height * k), cv = document.createElement('canvas'), cx = (cv.width = w, cv.height = h, cv.getContext('2d', { willReadFrequently: true }));
    cx.fillStyle = getComputedStyle(document.body).backgroundColor; cx.fillRect(0, 0, w, h);
    const layers = [...st.querySelectorAll('canvas')].map((c, i) => ({ c, i, cs: getComputedStyle(c) })).filter(({ c, cs }) => cs.visibility !== 'hidden' && cs.display !== 'none' && c.width && c.getBoundingClientRect().width >= 40).sort((a, b) => (+a.cs.zIndex || 0) - (+b.cs.zIndex || 0) || a.i - b.i);
    for (const { c, cs } of layers) { const r = c.getBoundingClientRect(); cx.globalAlpha = +cs.opacity || 0; cx.drawImage(c, (r.left - box.left) * k, (r.top - box.top) * k, r.width * k, r.height * k); }
    return (kept[name] = { w, h, k, d: cx.getImageData(0, 0, w, h).data });
  };
  /** How far the picture b is from a, taken by (dx, dy) CSS px, over what is in both, levels of 255. */
  W.apart = (a, b, dx = 0, dy = 0) => {
    const A = kept[a], B = kept[b], sx = Math.round(dx * A.k), sy = Math.round(dy * A.k), m = 8 * A.k; let sum = 0, n = 0;
    for (let y = m; y < A.h - m; y += 2) for (let x = m; x < A.w - m; x++) { const u = x - sx, v = y - sy; if (u < m || v < m || u >= A.w - m || v >= A.h - m) continue; const i = 4 * (y * A.w + x), j = 4 * (v * A.w + u); for (let c = 0; c < 3; c++) sum += Math.abs(B.d[i + c] - A.d[j + c]); n += 3; }
    return +(sum / n).toFixed(3);
  };
  const say = (type, id, x, y, on, more) => on.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: id, isPrimary: id === 1, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, ...more }));
  /** It goes (dx, dy) px in n frames from there and rests: Alt with a mouse, or three fingers. at(i): asked after each of those frames. */
  W.take = async (three, dx, dy, n = 9, at = () => {}) => {
    const box = stage().getBoundingClientRect(), x = box.left + 0.34 * box.width, y = box.top + 0.5 * box.height, on = document.elementFromPoint(x, y), hands = three ? FINGERS : [[0, 0]], more = three ? { pointerType: 'touch' } : { pointerType: 'mouse', altKey: true };
    for (const [i, f] of hands.entries()) await S.frame(() => say('pointerdown', i + 1, x + f[0], y + f[1], on, more));
    for (let i = 1; i <= n; i++) { await S.frame(() => { for (const [k, f] of hands.entries()) say('pointermove', k + 1, x + f[0] + (dx * i) / n, y + f[1] + (dy * i) / n, on, more); }); at(i); }
    await S.frames(50); await S.frame(() => { for (const [k, f] of hands.entries()) say('pointerup', k + 1, x + f[0] + dx, y + f[1] + dy, on, more); }); await S.frames(50); await S.breathe(); await S.made(); await S.frames(4);
  };
  /**
   * A frame in the middle of a slide by (vx, vy) px a frame, against the mean of the sharp picture's way up to it, so many steps of that as one of `lengths` says, whichever is nearest: how far off, and how far a sharp one is, % of white.
   * (It is read inside the rim of a round picture, which is drawn where it is now)
   */
  W.blur = async (three, vx, vy, lengths) => {
    const D = O.disc, n = 8, spot = () => (O.state().main === 'surface' ? [O.stage.view.x, O.stage.view.y] : [D.cx(), D.cy()]), at = []; let moving = null;
    await W.take(three, vx * n, vy * n, n, (i) => { if (i >= n - 1) at.push(spot()); if (i === n) moving = W.grab('moving'); });
    const end = spot(), sharp = W.grab('sharp'), px = O.state().main === 'surface' ? (n * Math.hypot(vx, vy)) / Math.hypot(...end) : 1, [was, now] = at.map((p) => p.map((v) => v * px)), { w, h, k, d } = sharp, M = 24;
    const way = [now[0] - was[0], now[1] - was[1]], lag = [now[0] - end[0] * px, now[1] - end[1] * px], round = /^(disc|klein|soft|equi|area|log|proj|riemann|globe|lambert|projdisc)$/.test(O.state().chart) && O.state().main !== 'surface' ? 0.95 * D.Rpx() - Math.hypot(...way) : Infinity;
    const read = (X, Y, c) => { const x0 = Math.floor(X), y0 = Math.floor(Y), fx = X - x0, fy = Y - y0; if (x0 < 0 || y0 < 0 || x0 + 1 >= w || y0 + 1 >= h) return NaN; const q = 4 * (y0 * w + x0) + c; return (1 - fy) * ((1 - fx) * LIN[d[q]] + fx * LIN[d[q + 4]]) + fy * ((1 - fx) * LIN[d[q + 4 * w]] + fx * LIN[d[q + 4 * w + 4]]); };
    const against = (steps) => {
      let off = 0, own = 0, count = 0;
      for (let y = 40; y < h - 40; y += 5) for (let x = 40; x < w - 40; x += 5) if (Math.hypot(x / k - now[0], y / k - now[1]) <= round) for (let c = 0; c < 3; c++) {
        let m = 0; for (let i = 0; i < M; i++) { const u = (steps * (i + 0.5)) / M; m += read(x - (lag[0] - u * way[0]) * k, y - (lag[1] - u * way[1]) * k, c) / M; }
        const s = read(x - lag[0] * k, y - lag[1] * k, c); if (!(m >= 0 && s >= 0)) continue;
        off += Math.abs(LIN[moving.d[4 * (y * w + x) + c]] - m); own += Math.abs(s - m); count++;
      }
      return { steps, off: (100 * off) / count, own: (100 * own) / count };
    };
    return { way, ...lengths.map(against).sort((a, b) => a.off / a.own - b.off / b.own)[0] };
  };
  /** How many of the screen's pixels are not the ground's, which is what the picture shows in the corner of it that is nearest to the ground's own color. */
  W.inked = (name) => { const { w, h, d } = kept[name]; let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.max(...[0, 1, 2].map((c) => Math.abs(d[i + c] - d[4 * (3 * w + 3) + c]))) > 14 && Math.max(...[0, 1, 2].map((c) => Math.abs(d[i + c] - d[4 * ((h - 4) * w + w - 4) + c]))) > 14) n++; return n; };
  /** Two taps on the patch of Zip it up. */
  W.twoTaps = async () => { const box = stage().getBoundingClientRect(), x = box.left + 0.5 * box.width, y = box.top + 0.5 * box.height, on = document.elementFromPoint(x, y); for (let i = 0; i < 2; i++) { await S.frame(() => say('pointerdown', 1, x, y, on, { pointerType: 'mouse' })); await S.frame(() => say('pointerup', 1, x, y, on, { pointerType: 'mouse' })); await S.frames(3); } await S.frames(60); };
  W.words = (key) => (location.hash.match(new RegExp(`[#&]${key}=([^&]*)`)) || ['', ''])[1];
}
