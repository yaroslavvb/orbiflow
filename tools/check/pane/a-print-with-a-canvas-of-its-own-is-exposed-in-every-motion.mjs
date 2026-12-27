import { section, errors, ok } from '../harness.mjs';
import { standAt } from '../helpers/stand-at.mjs';
import { stepped } from '../helpers/stepped.mjs';

// ---- his question of Sat 26 Dec 2026, 13:41: "I thought there was a shared way of doing motion blur, or why do I keep finding new cases?" A sweep over 483 moving views found the prints
// with a canvas of their own where no shutter reached them: the ball turned by two fingers on Peirce's square, Lee's triangle and Mercator's strip, under the Clocks, the Scrolls and a drawing;
// a drawing, the Kagome and a rosette's figures on Riemann's sphere and the projective disc, in every motion; and a rosette's marks over the Clocks there. They stood as sharp as at rest.
// One step of a hand from rest: the picture of the step is held against the mean, as light, of sharp pictures at the poses in between. (A zoom has a section of its own.)
/** In the page: the step, and the pictures at the poses that it went through. */
function oneStep() {
  const S = window.__step, O = window.orbiflow, D = O.disc, K = window.__ink, st = () => O.model().st, mul = (A, B) => A.map((_, n) => { const i = (n / 3) | 0, j = n % 3; return A[3 * i] * B[j] + A[3 * i + 1] * B[3 + j] + A[3 * i + 2] * B[6 + j]; }), flip = (A) => [0, 3, 6, 1, 4, 7, 2, 5, 8].map((i) => A[i]);
  /** The screen's own pixels, as light, a mean for each CSS pixel. */
  const read = () => {
    const k = Math.round(window.devicePixelRatio), G = K.grab(k), w = Math.floor(G.w / k), h = Math.floor(G.h / k), o = new Float32Array(3 * w * h);
    for (let y = 0; y < h * k; y++) for (let x = 0, i = 3 * y * G.w; x < w * k; x++) { const q = 3 * (((y / k) | 0) * w + ((x / k) | 0)); for (let c = 0; c < 3; c++, i++) o[q + c] += G.o[i] / (k * k); }
    return { w, h, o };
  };
  /** The turn from A to B as a vector, and a turn by one. */
  const turnOf = (A, B) => { const R = mul(B, flip(A)), v = [R[7] - R[5], R[2] - R[6], R[3] - R[1]], s = 0.5 * Math.hypot(...v), a = Math.atan2(s, 0.5 * (R[0] + R[4] + R[8] - 1)); return v.map((x) => (s > 1e-12 ? (x * a) / (2 * s) : 0)); };
  const turnBy = ([x, y, z]) => { const a = Math.hypot(x, y, z) || 1e-30, [u, v, w] = [x / a, y / a, z / a], c = Math.cos(a), s = Math.sin(a), t = 1 - c; return [c + u * u * t, u * v * t - w * s, u * w * t + v * s, v * u * t + w * s, c + v * v * t, v * w * t - u * s, w * u * t - v * s, w * v * t + u * s, c + w * w * t]; };
  // (Riemann's sphere stands as the page says it with every picture, so here it is put in the page's words)
  let ball = null; const draw = D.draw; D.draw = (o) => draw.call(D, ball && o.riemannView !== undefined ? { ...o, riemannView: ball } : o);
  const pose = () => ({ V: st().view.slice(), pan: st().peircePan ? st().peircePan.slice() : null, R: D.riemannView.slice() });
  window.__stepped = async (how, by) => {
    const c2 = document.getElementById('c2'), r = c2.getBoundingClientRect(), X = r.left + 0.42 * r.width, Y = r.top + 0.44 * r.height, isBall = O.state().kind === 'S';
    const say = (type, dx, dy, up = false) => c2.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: X + dx, clientY: Y + dy, pointerId: 7, isPrimary: true, pointerType: 'mouse', button: type === 'pointermove' ? -1 : 0, buttons: up ? 0 : 1 }));
    const twist = (type, deg) => c2.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true, composed: true }), { rotation: deg, scale: 1, clientX: X, clientY: Y }));
    const [begin, go, end] = how === 'turn' ? [() => twist('gesturestart', 0), (u) => twist('gesturechange', u * by), () => twist('gestureend', by)] : [() => say('pointerdown', 0, 0), (u) => say('pointermove', 12 + u * by, 5 + 0.4 * u * by), () => say('pointerup', 12 + by, 5 + 0.4 * by, true)];
    O.motion.set({ shutter: 2 }); await S.frames(4);
    // (it takes hold, stands for a tenth of a second, and goes: a step from rest, with no soft end behind it)
    await S.frame(begin); await S.frame(() => go(0)); await S.frames(9);
    const a = pose(); await S.frame(() => go(1)); const b = pose(), shown = read(), told = D.blurInfo();
    O.motion.set({ shutter: 0 }); await S.frame(end); await S.frames(60);
    const zoom = O.state().zoom, wV = isBall ? turnOf(a.V, b.V) : null, wR = turnOf(a.R, b.R), N = 16, mean = new Float64Array(shown.o.length); let sharp = null;
    for (let i = 0; i <= N; i++) {
      const s = i === N ? 0 : (i + 0.5) / N, V = isBall ? mul(turnBy(wV.map((x) => -s * x)), b.V) : b.V.map((v, k) => v + (a.V[k] - v) * s);
      V.forEach((v, k) => { st().view[k] = v; }); if (b.pan) st().peircePan = b.pan.map((v, k) => v + (a.pan[k] - v) * s); ball = mul(turnBy(wR.map((x) => -s * x)), b.R);
      O.setZoom(zoom * (i % 2 ? 1 : 1 + 1e-7), true); await S.frames(2);      // (a hair larger and smaller by turns: a picture is drawn anew for it)
      const G = read(); if (i === N) sharp = G; else for (let q = 0; q < mean.length; q++) mean[q] += G.o[q] / N;
    }
    ball = null; O.motion.set({ shutter: 2 });
    // (at the window's edge a picture has nothing of what comes in there, and the outline of a round chart stands where it is)
    const round = /^(proj|riemann)$/.test(O.state().chart) ? 0.95 * D.Rpx() : Infinity, asked = (x, y) => x > 24 && y > 24 && x < shown.w - 24 && y < shown.h - 24 && Math.hypot(x - D.cx(), y - D.cy()) < round;
    const off = (P) => { let e = 0, n = 0, l = 0, l0 = 0; for (let y = 0; y < P.h; y++) for (let x = 0; x < P.w; x++) if (asked(x, y)) for (let c = 3 * (y * P.w + x), i = 0; i < 3; i++, c++) { e += (P.o[c] - mean[c]) ** 2; l += P.o[c]; l0 += mean[c]; n++; } return [100 * Math.sqrt(e / n), 100 * (l / l0 - 1)]; };
    const [shownOff, light] = off(shown), [sharpOff] = off(sharp);
    return { shown: shownOff, sharp: sharpOff, light, active: !!told.blurActive };
  };
}

section('a print with a canvas of its own is exposed in every motion: a ball turned on its flat sheets, and a drawing, the Kagome and a rosette\'s marks on Riemann\'s sphere and the projective disc ("I thought there was a shared way of doing motion blur, or why do I keep finding new cases?")', async () => {
  const err0 = errors.length, seen = [], away = [], n1 = (v) => v.toFixed(1), BALL = 'k=*532', FLAT = 'k=632';
  const { ctx, page } = await stepped(`${BALL}&chart=peirce&print=clocks&marks=0&dec=0&theme=dark`, 'ipad-chrome');
  for (let i = 0; i < 200 && !(await page.evaluate(async () => { await window.__step.frames(2); await window.__step.breathe(); return window.orbiflow.disc.hasChainGL(); })); i++) await new Promise((r) => setTimeout(r, 50));
  await page.evaluate(oneStep);
  for (const [hash, how, by] of [
    [`${BALL}&chart=peirce&print=clocks&marks=1`, 'turn', 5], [`${BALL}&chart=lee&print=scrolls`, 'turn', -5], [`${BALL}&chart=mercator&print=draw`, 'turn', 5], ['k=432&chart=peirce&print=draw', 'turn', 5],
    [`${FLAT}&chart=riemann&print=draw`, 'drag', 22], [`${FLAT}&chart=proj&print=draw&marks=1`, 'drag', 22], [`${FLAT}&chart=riemann&print=kagome`, 'turn', 5], [`${FLAT}&chart=proj&print=kagome&marks=1`, 'drag', -22],
    [`${BALL}&chart=projdisc&print=draw`, 'drag', 22], ['k=5.&chart=riemann&print=draw&marks=1', 'drag', 22], ['k=*4.&chart=riemann&print=scrolls&marks=1', 'turn', 5], ['k=6.&chart=riemann&print=drops', 'drag', 22],
  ]) {
    const is = await standAt(page, `${/marks=/.test(hash) ? hash : `${hash}&marks=0`}&dec=0&theme=dark`);
    await page.evaluate(async () => { const S = window.__step, O = window.orbiflow, p = O.state().print; if (p === 'clocks') O.clocks(1.5); if (p === 'draw') { O.draw(1.5); O.drawDo('tool', 'hand'); } await S.frames(30); });
    const r = await page.evaluate((a) => window.__stepped(...a), [how, by]), line = `${is}${/marks=1/.test(hash) ? ' with its marks' : ''}, a ${how}: ${n1(r.shown)} of ${n1(r.sharp)}, light ${n1(r.light)} %${r.active ? '' : ', and told as sharp'}`;
    seen.push(line);
    // (what is painted for the shutter is painted at a little over one pixel to a CSS pixel, and its hair lines lose a twentieth of their light by that, in the ring and on the plane as here)
    if (!(r.sharp > 0.8 && r.shown < 0.3 * r.sharp && Math.abs(r.light) < 6 && r.active)) away.push(line);
  }
  await ctx.close();
  ok(!away.length, 'the picture of one step is three times as near to the mean of the sharp ones as a sharp one is, has its light, and is told as exposed (off it, % of white)', `(${(away.length ? away : seen).join('; ')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);
