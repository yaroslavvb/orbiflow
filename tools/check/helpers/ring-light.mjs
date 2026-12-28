/**
 * Given to a page whose clock the check turns (helpers/stepped.mjs): the light of the Pattern ring by ring, from the middle
 * of the picture to its rim, on the band from its middle line to its two edges, at the screen's own pixels and as an eye
 * takes it (CIELAB, of the mean light of a ring). What a picture loses or gains toward its rim as a hand comes down is a
 * pixel or two in the mean of the whole of it, and plain to see in the last ring.
 *
 *   __rings.read(many)    { all, rings }: L*, a*, b* of the whole picture and of each ring, twenty of them or as many as are asked for
 *   __rings.told()        what the painter says of the frame it drew: { blur, sharpMarks, path }
 *   __rings.seam(hand)    one motion from rest to rest again, `hand` a function of the frame's number that acts and answers
 *                         whether it goes on: { on, off } the change in the one frame where the exposure begins and in the one
 *                         where it ends ({ ring: the worst ring's, all: the whole light's, at }), `usual` what a frame of the
 *                         motion itself changes at its worst ring, `sharp` whether marks lay sharp over a blurred picture
 */
export function ringLight() {
  const RINGS = 20, LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116), S = window.__step, O = window.orbiflow, K = (window.__rings = {});
  const lab = (r, g, b) => { const X = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), Y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), Z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089); return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)]; };
  let cv = null, cx = null;
  K.read = (N = RINGS) => {
    const st = document.getElementById('stage2'), box = st.getBoundingClientRect(), k = window.devicePixelRatio || 1, w = Math.round(box.width * k), h = Math.round(box.height * k);
    if (!cv || cv.width !== w || cv.height !== h) { cv = document.createElement('canvas'); cv.width = w; cv.height = h; cx = cv.getContext('2d', { willReadFrequently: true }); }
    cx.globalAlpha = 1; cx.fillStyle = getComputedStyle(document.body).backgroundColor; cx.fillRect(0, 0, w, h);
    // (in the order that the page lays them in: the marks lie over the scrolls' own canvas, which comes after theirs in the document. tools/lib/frames.mjs, grab)
    for (const { c, cs } of [...st.querySelectorAll('canvas')].map((c, i) => ({ c, i, cs: getComputedStyle(c) })).sort((a, b) => (Number(a.cs.zIndex) || 0) - (Number(b.cs.zIndex) || 0) || a.i - b.i)) {
      const r = c.getBoundingClientRect(); if (cs.visibility === 'hidden' || cs.display === 'none' || !c.width || !c.height || r.width < 40) continue;
      cx.globalAlpha = Number(cs.opacity) || 0; cx.drawImage(c, (r.left - box.left) * k, (r.top - box.top) * k, r.width * k, r.height * k);
    }
    cx.globalAlpha = 1;
    const d = cx.getImageData(0, 0, w, h).data, v = O.paintView(), G = v.geom, band = !!G && G.chart === 'band', mx = v.cx * k, my = v.cy * k, R = band ? G.S * k * Math.PI / 2 : v.Rpx * k, s = new Float64Array(4 * N);
    const x0 = Math.max(0, Math.floor(band ? 0 : mx - R)), x1 = Math.min(w - 1, Math.ceil(band ? w - 1 : mx + R)), y0 = Math.max(0, Math.floor(band ? 0 : my - R)), y1 = Math.min(h - 1, Math.ceil(band ? h - 1 : my + R));
    for (let y = y0; y <= y1; y++) for (let x = x0, i = 4 * (y * w + x0); x <= x1; x++, i += 4) {
      const dx = x + 0.5 - mx, dy = y + 0.5 - my, r = band ? Math.abs(G.upright ? dx : dy) / R : Math.sqrt(dx * dx + dy * dy) / R; if (r >= 1) continue;
      const q = 4 * ((r * N) | 0); s[q] += LIN[d[i]]; s[q + 1] += LIN[d[i + 1]]; s[q + 2] += LIN[d[i + 2]]; s[q + 3]++;
    }
    const sum = [0, 0, 0, 0], rings = []; for (let i = 0; i < N; i++) { const n = s[4 * i + 3] || 1; rings.push(lab(s[4 * i] / n, s[4 * i + 1] / n, s[4 * i + 2] / n)); for (let c = 0; c < 4; c++) sum[c] += s[4 * i + c]; }
    return { rings, all: lab(sum[0] / sum[3], sum[1] / sum[3], sum[2] / sum[3]), R: band ? 0 : R };
  };
  K.told = () => { const b = O.disc.blurInfo() || {}; return { blur: !!b.blurActive, sharpMarks: !!b.unblurredMarks, path: O.disc.renderPath() }; };
  /**
   * A frame's light as it would be without what the disc's own edge takes from it. The edge goes through the shutter with a zoom since Mon 28 Dec 2026, as the print does (until then it stood sharp at its new place). Where
   * the disc grows, the strip that its edge has crossed shows the picture for half of the exposure, in the mean: the last ring has so much less light, and so has the whole. By his own pinch here that is 1.9 of L* in the
   * last ring, with no pop in it. What is left once that is taken off is what a hand would see.
   */
  const asWhole = (now, was) => {
    const went = now.blur && now.R > was.R ? 1 - was.R / now.R : 0; if (!went) return now;
    const more = ([l, a, b], lost) => { const k = 1 / Math.cbrt(1 - lost); return [(l + 16) * k - 16, a * k, b * k]; };
    return { ...now, rings: now.rings.map((x, i) => (i === RINGS - 1 ? more(x, Math.min(0.5, went * RINGS / 2)) : x)), all: more(now.all, went) };
  };
  /** (the first ring, a few hundred pixels, is left out) */
  const step = (a, b) => { let ring = 0, at = 0; for (let i = 1; i < RINGS; i++) { const e = Math.hypot(a.rings[i][0] - b.rings[i][0], a.rings[i][1] - b.rings[i][1], a.rings[i][2] - b.rings[i][2]); if (e > ring) { ring = e; at = i; } } return { ring, at: (at + 0.5) / RINGS, all: b.all[0] - a.all[0] }; };
  const pane = () => document.getElementById(document.getElementById('stage2').dataset.pane === '1' ? 'p2' : 'c2');
  K.wheel = (dx, dy, ctrlKey = false) => { const c = pane(), q = c.getBoundingClientRect(), v = O.paintView(); c.dispatchEvent(new WheelEvent('wheel', { deltaX: dx, deltaY: dy, deltaMode: 0, ctrlKey, clientX: q.left + v.cx, clientY: q.top + v.cy, bubbles: true, cancelable: true })); };
  K.seam = async (hand) => {
    const seen = [{ ...K.read(), ...K.told() }]; let on = true, stood = 0;
    for (let i = 0; i < 200 && (on || stood < 14); i++) {
      await S.frame(() => { on = on && !!hand(i); }); seen.push({ ...K.read(), ...K.told() });
      const st = O.state(); stood = !on && !seen[seen.length - 1].blur && !st.moving && !st.settling ? stood + 1 : 0;
    }
    const F = seen.map((now, i) => (i ? asWhole(now, seen[i - 1]) : now));
    const at = (from, to) => { let k = -1; for (let i = 1; i < F.length; i++) if (F[i - 1].blur === from && F[i].blur === to) { k = i; if (!from) break; } return k < 0 ? { ring: 0, at: 0, all: 0 } : step(F[k - 1], F[k]); };
    const mid = []; for (let i = 1; i < F.length; i++) if (F[i - 1].blur && F[i].blur) mid.push(step(F[i - 1], F[i]).ring); mid.sort((a, b) => a - b);
    // (a painter that gives way to another does so in frames with no exposure too: the worst of those counts as an end)
    let turn = { ring: 0, at: 0, all: 0 }; for (let i = 1; i < F.length; i++) if (F[i - 1].path !== F[i].path) { const s = step(F[i - 1], F[i]); if (s.ring > turn.ring) turn = s; }
    return { on: at(false, true), off: at(true, false), turn, usual: mid.length ? mid[mid.length >> 1] : 0, blurred: F.filter((x) => x.blur).length, sharp: F.some((x) => x.sharpMarks), paths: [...new Set(F.map((x) => x.path))], rest: F[0] };
  };
}
