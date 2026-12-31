import { section, errors, ok } from '../harness.mjs';
import { standAt } from '../helpers/stand-at.mjs';
import { stepped } from '../helpers/stepped.mjs';

// ---- his note of Fri 18 Dec 2026, 08:54, "Zoom should also have motion blur". The telemetry of Thu 24 Dec had two in three pictures of a zoom on
// Riemann's sphere standing sharp, and a sweep over every painter and chart found why: the page says the chart before every picture, and that forgot
// where a zoom about a pointer had taken the chart's middle, so that no round chart exposed one; the balls and the Ripples exposed no zoom at all; and
// on the plane and the balls the slide that brings the place under the hand back there was exposed by itself, which smeared the one place that stands.
// One turn of the wheel with the pointer aside: the picture of the step is held against the mean, as light, of sharp pictures at the poses in between.
/** In the page: the step, and the pictures at the poses that it went through. */
function oneZoom() {
  const S = window.__step, O = window.orbiflow, D = O.disc, K = window.__ink, st = () => O.model().st;
  /** The screen's own pixels, as light, a mean for each CSS pixel. (Made small by the browser, a sharp thin line loses light that a blurred one keeps.) */
  const read = () => {
    const k = Math.round(window.devicePixelRatio), G = K.grab(k), w = Math.floor(G.w / k), h = Math.floor(G.h / k), o = new Float32Array(3 * w * h);
    for (let y = 0; y < h * k; y++) for (let x = 0, i = 3 * y * G.w; x < w * k; x++) { const q = 3 * (((y / k) | 0) * w + ((x / k) | 0)); for (let c = 0; c < 3; c++, i++) o[q + c] += G.o[i] / (k * k); }
    return { w, h, o };
  };
  const pose = () => ({ z: O.state().zoom, V: st().view.slice(), M: O.state().kind === 'H' ? O.model().geo.M.map((m) => m.slice()) : null, pan: st().peircePan ? st().peircePan.slice() : null, off: D.viewOffset(), cx: D.cx(), cy: D.cy() });
  const mul = (A, B) => A.map((_, n) => { const i = 3 * ((n / 3) | 0), j = n % 3; return A[i] * B[j] + A[i + 1] * B[3 + j] + A[i + 2] * B[6 + j]; }), back = (a) => [a[0], a[3], -a[6], a[1], a[4], -a[7], -a[2], -a[5], a[8]];
  /** The plane where it stood as its view was V, for what goes by the pattern's own camera too: the prints with a canvas of their own (as in a-flick-is-the-mean-of-the-pictures-that-it-went-through.mjs). `b`: the pose that it stands in. */
  const carry = (V, b) => {
    const g = O.model().geo, G = mul(V, back(b.V)); st().view = V; g.M = b.M.map((m) => mul(G, m)); g._originRel = null;
    if (g.cam) { g.cam = [1, 0, 0, 0, 1, 0, 0, 0, 1]; g.camPrev = null; g.camEpoch = (g.camEpoch || 0) + 2; g._expectedView = V.slice(); g._expectedRoot = st().root; }
  };
  window.__zoomed = async (dx, dy, px) => {
    // (in the geodesic strip a place goes along the line as one of the plane does, and off it as one of a round chart: shift and zoom are both of the screen)
    const flat = (O.state().kind === 'E' && O.state().chart === 'plane') || O.state().chart === 'geodesic', r = document.getElementById('c2').getBoundingClientRect(), base = D.RpxBase(), X = D.cx() + dx, Y = D.cy() + dy, at = { clientX: r.left + X, clientY: r.top + Y };
    const wheel = (by) => S.frame(() => document.elementFromPoint(at.clientX, at.clientY).dispatchEvent(Object.defineProperty(new WheelEvent('wheel', { bubbles: true, cancelable: true, composed: true, ...at, deltaX: 0, deltaY: by, deltaMode: 0, ctrlKey: true }), 'timeStamp', { value: performance.now() })));
    O.motion.set({ shutter: 2 }); await S.frames(4); await wheel(Math.sign(px) * 0.06); const a = pose(); await wheel(px);
    const b = pose(), shown = read(), N = 16, mean = new Float64Array(shown.o.length); let sharp = null;
    // (the wheel's own tail goes on for some forty pictures, and then the page is put where it was)
    O.motion.set({ shutter: 0 }); await S.frames(40);
    const f = b.z / a.z, part = (v, w) => (f === 1 ? v : v + (w - v) / (1 - 1 / f)), mx = part(b.cx, a.cx), my = part(b.cy, a.cy), home = [b.cx - b.off[0] * base, b.cy - b.off[1] * base];
    for (let i = 0; i <= N; i++) {
      const s = i === N ? 0 : (i + 0.5) / N, z = b.z * f ** -s, u = flat ? (1 / z - 1 / b.z) / (1 / a.z - 1 / b.z) : s, g = z / b.z;
      const V = b.V.map((v, k) => v + (a.V[k] - v) * u); O.setZoom(z, true); if (O.state().chart === 'geodesic') carry(V, b); else st().view.forEach((v, k, W) => { W[k] = V[k]; }); if (b.pan) st().peircePan = b.pan.map((v, k) => v + (a.pan[k] - v) * u);
      D.setViewOffset((mx + (b.cx - mx) * g - home[0]) / base, (my + (b.cy - my) * g - home[1]) / base);
      await S.frames(2); const G = read(); if (i === N) sharp = G; else for (let q = 0; q < mean.length; q++) mean[q] += G.o[q] / N;
    }
    O.motion.set({ shutter: 2 });
    // (the rim of a round chart is drawn where it is now, and at the window's edge a picture has nothing of what comes in there: neither is asked about)
    const round = /^(disc|klein|log|proj|riemann|globe|lambert|projdisc)$/.test(O.state().chart) ? 0.95 * D.Rpx() : Infinity, asked = (x, y) => x > 24 && y > 24 && x < shown.w - 24 && y < shown.h - 24 && Math.hypot(x - b.cx, y - b.cy) < round;
    /** How far a picture is from the mean, % of white: all of it, or the 60 px round the place under the hand; and how much more light it has, %. */
    const off = (P, near) => { let e = 0, n = 0, l = 0, l0 = 0; for (let y = 0; y < P.h; y++) for (let x = 0; x < P.w; x++) { if (!asked(x, y) || (near && Math.max(Math.abs(x - X), Math.abs(y - Y)) > 60)) continue; const q = 3 * (y * P.w + x); for (let c = q; c < q + 3; c++) { e += (P.o[c] - mean[c]) ** 2; l += P.o[c]; l0 += mean[c]; n++; } } return [100 * Math.sqrt(e / n), 100 * (l / l0 - 1)]; };
    const [shownOff, light] = off(shown), [sharpOff] = off(sharp);
    return { by: 100 * Math.log(f), shown: shownOff, sharp: sharpOff, near: off(shown, true)[0], nearSharp: off(sharp, true)[0], light };
  };
}

section('a zoom is exposed about the place under the hand, by every painter and on every chart: the picture of the step is the mean of the sharp ones that it went through ("Zoom should also have motion blur")', async () => {
  const err0 = errors.length, seen = [], away = [], still = [], n1 = (v) => v.toFixed(1), HYP = 'k=3333', FLAT = 'k=632', BALL = 'k=*532', RING = 'k=22i&chart=ring', TUBE = 'k=ff&chart=geodesic', ROUND = 'k=ff&chart=ring';
  const { ctx, page } = await stepped(`${HYP}&print=quotient&marks=0&dec=0&theme=dark`, 'ipad-chrome');
  for (let i = 0; i < 200 && !(await page.evaluate(async () => { await window.__step.frames(2); await window.__step.breathe(); return window.orbiflow.disc.hasChainGL(); })); i++) await new Promise((r) => setTimeout(r, 50));
  await page.evaluate(oneZoom);
  for (const [hash, px = -14, dx = 260, dy = 70] of [
    [`${HYP}&chart=disc&print=quotient`], [`${HYP}&chart=disc&print=commas`], [`k=5•&chart=plane&print=clocks`], [`k=5•&chart=plane&print=commas`], [`${HYP}&chart=klein&print=weave`, 14], [`${HYP}&chart=disc&print=clocks`], [`${HYP}&chart=disc&print=draw`, 14, -230, 120], [`${HYP}&chart=disc&print=waves`], [`${HYP}&chart=disc&print=fields`],
    [`${FLAT}&chart=plane&print=quotient`], [`${FLAT}&chart=plane&print=jets`], [`${FLAT}&chart=plane&print=clocks`, 14, -230, 120], [`${FLAT}&chart=plane&print=waves`], [`${FLAT}&chart=plane&print=fields`], [`${FLAT}&chart=plane&print=quotient&marks=1`],
    [`${FLAT}&chart=riemann&print=pebbles`], [`${FLAT}&chart=riemann&print=clocks&marks=1`, 14, -230, 120], [`${FLAT}&chart=proj&print=quotient`], [`${FLAT}&chart=proj&print=jets`], [`${FLAT}&chart=riemann&print=fields`, 14, -230, 120],
    // (none of these had a shutter for it until Sat 26 Dec 2026: a frieze's ring, where the exposure knew only its turn, and on the two round charts what is painted or drawn)
    [`${RING}&print=clocks&marks=1`], [`${RING}&print=draw`, 14, 60, -250], [`${RING}&print=weave`], [`${RING}&print=jets`], [`${FLAT}&chart=riemann&print=draw`], [`${FLAT}&chart=proj&print=draw&marks=1`, 14, -230, 120], [`${FLAT}&chart=riemann&print=kagome`],
    // (the geodesic strip, whose own scale is the zoom's: src/strip-chart.js, Mon 28 Dec 2026)
    [`${TUBE}&print=quotient`], [`${TUBE}&print=commas&marks=1`, 14, -230, 120], [`${TUBE}&print=clocks&marks=1`], [`${TUBE}&print=weave`, 14], [`${TUBE}&print=jets`], [`${TUBE}&print=waves`], [`${TUBE}&print=fields`], [`${TUBE}&print=draw`, 14, -230, 120], [`k=22f&chart=geodesic&print=pebbles`],
    // (and that tube's ring: src/ring-chart.js, Tue 29 Dec 2026)
    [`${ROUND}&print=quotient`], [`${ROUND}&print=commas&marks=1`, 14, -230, 120], [`${ROUND}&print=clocks&marks=1`], [`${ROUND}&print=weave`, 14], [`${ROUND}&print=jets`], [`${ROUND}&print=waves`], [`${ROUND}&print=fields`], [`${ROUND}&print=draw`, 14, -230, 120], [`k=22f&chart=ring&print=pebbles`],
    [`${BALL}&chart=globe&print=quotient`], [`${BALL}&chart=globe&print=clocks`, 14], [`${BALL}&chart=stereo&print=quotient`], [`${BALL}&chart=stereo&print=clocks`], [`${BALL}&chart=stereo&print=waves`, 14], [`${BALL}&chart=stereo&print=fields`, 14], [`${BALL}&chart=mercator&print=quotient`], [`${BALL}&chart=peirce&print=draw`],
  ]) {
    await standAt(page, `${/marks=/.test(hash) ? hash : `${hash}&marks=0`}&dec=0&theme=dark`);
    const is = await page.evaluate(async () => {
      const S = window.__step, O = window.orbiflow, p = O.state().print; if (p === 'clocks') O.clocks(1.5); if (p === 'draw') { O.draw(1.5); O.drawDo('tool', 'hand'); }
      if (/^(jets|fields|waves)$/.test(p)) { O.setPrintPaused(false); await S.pictured(); await S.frames(110); O.setPrintPaused(true); }
      // (the lines of the cuts, which the page lays over the Commas' own pane, have no shutter in any motion: that pane is looked at alone)
      document.getElementById('c2').style.opacity = O.pane() ? '0' : '';
      await S.frames(30); return `${O.state().sig} ${O.state().chart} ${p}${O.state().marksOn ? ' with its marks' : ''}`;
    });
    const r = await page.evaluate((a) => window.__zoomed(...a), [dx, dy, px]), line = `${is} by ${n1(r.by)} %: ${n1(r.shown)} of ${n1(r.sharp)}, under the hand ${n1(r.near)} of ${n1(r.nearSharp)}, light ${n1(r.light)} %`;
    seen.push(line);
    if (!(Math.abs(r.by) > 1.5 && r.shown < 0.3 * r.sharp && Math.abs(r.light) < 4)) away.push(line);
    if (!(r.near < Math.max(2.5, r.nearSharp))) still.push(line);
  }
  await ctx.close();
  ok(!away.length, 'the picture of a step of 2 % and more is three times as near to the mean of the sharp ones as a sharp one is, and has its light (off it, % of white)', `(${(away.length ? away : seen).join('; ')})`);
  ok(!still.length, 'and round the place under the hand, which stands still, nothing is smeared', `(${(still.length ? still : seen).join('; ')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);
