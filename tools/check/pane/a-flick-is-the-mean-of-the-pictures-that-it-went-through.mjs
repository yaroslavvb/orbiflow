import { exposureWeights } from '../../../src/exposure.js';
import { psuToSO21Mat } from '../../../src/fidelity-math.js';
import { mul3 } from '../../../src/gl-math.js';
import { genExp, genLog, so21StepToPSU } from '../../../src/vendor/motion/motion-60hz.js';
import { section, errors, ok } from '../harness.mjs';
import { standAt } from '../helpers/stand-at.mjs';
import { stepped } from '../helpers/stepped.mjs';

// ---- his note of Wed 23 Dec 2026, 23:08, of the Jets of ∞∞∞ under a fast scroll, 350 to 660 px a picture: "the black areas end up being filled with some traces of liquid". The Jets were
// mended for it. The prints beside them had the same: a moving picture was averaged from one sharp one, its own, and in a flick the light of its first moments lay where that one has nothing. In
// the disc that is the dark ring in which what is laid tile by tile ends, and it was drawn over the print a step wide; on the half-plane, the strip and a disc that is zoomed into it is past the
// window, and wedges along its edges stood as sharp as at rest. Since Sun 27 Dec 2026 those moments are read from the pictures before (src/chain-gl-kept.js).
// Some even turns of the wheel, and the last picture is held against the mean, as light, of sharp pictures at the poses that it went through: over the whole window, from edge to edge.
// (A touch screen shows its last picture again, moved, where a hand goes on by so little as from the one of those poses to the next, and draws by and by: of 64 of them the mean was itself off by
// 5 % of white in 7 squares of a thousand on the half-plane, and by 9 % in 43 on the strip. Of 160 in none.)

/** In the page: the flick, and the sharp pictures along its way. */
function oneFlick() {
  const S = window.__step, O = window.orbiflow, K = window.__ink, F = (window.__flick = {}), CELL = 16, model = () => O.model(), st = () => model().st;
  const mul = (A, B) => A.map((_, n) => { const i = (n / 3) | 0, j = n % 3; return A[3 * i] * B[j] + A[3 * i + 1] * B[3 + j] + A[3 * i + 2] * B[6 + j]; });
  /** The light of the pane, a mean for each square of 16 CSS px. */
  const read = () => {
    const k = Math.round(window.devicePixelRatio), G = K.grab(k), c = CELL * k, w = Math.floor(G.w / c), h = Math.floor(G.h / c), o = new Float64Array(3 * w * h);
    for (let y = 0; y < h * c; y++) for (let x = 0, i = 3 * y * G.w; x < w * c; x++) { const q = 3 * (((y / c) | 0) * w + ((x / c) | 0)); for (let n = 0; n < 3; n++, i++) o[q + n] += G.o[i] / (c * c); }
    return { w, h, o };
  };
  let pose = null, shown = null;
  /** The view put as the motion G takes it from where the flick left it. (The lists of tiles count by the camera: they are walked anew.) */
  const put = (G) => {
    const s = st(), g = model().geo;
    s.view = mul(G, pose.V); s.root = pose.root; if (pose.perm) s.colorPerm = pose.perm.slice();
    g.M = pose.M.map((m) => mul(G, m)); g._originRel = null;
    if (g.cam) { g.cam = [1, 0, 0, 0, 1, 0, 0, 0, 1]; g.camPrev = null; g.camEpoch = (g.camEpoch || 0) + 2; g._expectedView = s.view.slice(); g._expectedRoot = s.root; }
  };
  // (the pointer in the picture's middle; and on a tube's ring at the top of its waist, for in its middle a hand turns nothing)
  const wheel = (dx, dy) => { const r = document.getElementById('c2').getBoundingClientRect(), v = O.paintView(), at = { clientX: r.left + Math.min(r.width - 4, v.cx), clientY: r.top + Math.min(r.height - 4, Math.max(4, v.chart === 'uhp' ? v.geom.y0 - v.geom.S : v.chart === 'ring' ? v.cy - v.geom.S / v.geom.rn : v.cy)) }; document.elementFromPoint(at.clientX, at.clientY).dispatchEvent(Object.defineProperty(new WheelEvent('wheel', { bubbles: true, cancelable: true, composed: true, ...at, deltaX: dx, deltaY: dy, deltaMode: 0 }), 'timeStamp', { value: performance.now() })); };
  /** Five even turns of the wheel. What the page says of its last picture's exposure, and its whole motion at the last three. */
  F.go = async (px, aslant = Math.PI / 6) => {
    const dx = -px * Math.cos(aslant), dy = px * Math.sin(aslant), gone = [];
    O.motion.set({ shutter: 2 }); await S.frames(4);
    for (let i = 0; i < 4; i++) await S.frame(() => wheel(-dx, -dy));
    await S.frames(50);
    for (let i = 0; i < 5; i++) { await S.frame(() => wheel(dx, dy)); gone.push(O.gone()); }
    shown = read();
    const s = st(), g = model().geo, b = O.disc.blurInfo();
    pose = { V: s.view.slice(), root: s.root, M: g.M.map((m) => m.slice()), perm: s.colorPerm ? s.colorPerm.slice() : null };
    return { steps: b.blurSteps, active: !!b.blurActive, gone: gone.slice(-3) };
  };
  /** Beside the mean of the sharp pictures at the poses told, each with its share: how many squares of a thousand are off by more than 5 % of white, by how much the farthest, and the light; and the same of the picture as it stands, sharp. */
  F.beside = async (poses, share) => {
    O.motion.set({ shutter: 0 });
    const mean = new Float64Array(shown.o.length), at = async (G) => { put(G); await S.frame(() => wheel(1e-3, 0)); return read(); };
    for (let i = 0; i < share.length; i++) { const { o } = await at(poses[i]); for (let q = 0; q < o.length; q++) mean[q] += share[i] * o[q]; }
    const sharp = await at([1, 0, 0, 0, 1, 0, 0, 0, 1]), v = O.paintView(), round = !['uhp', 'band', 'geodesic'].includes(v.chart);
    O.motion.set({ shutter: 2 }); await S.frames(20);
    const off = (P) => {
      let n = 0, over = 0, most = 0, l = 0, l0 = 0;
      for (let y = 0; y < P.h; y++) for (let x = 0; x < P.w; x++) {
        if (round && Math.hypot((x + 0.5) * CELL - v.cx, (y + 0.5) * CELL - v.cy) > v.Rpx - 4) continue;
        let d = 0; for (let c = 3 * (y * P.w + x), i = 0; i < 3; i++, c++) { d = Math.max(d, Math.abs(P.o[c] - mean[c])); l += P.o[c]; l0 += mean[c]; }
        n++; if (d > 0.05) over++; most = Math.max(most, d);
      }
      return { over: (1000 * over) / n, most: 100 * most, light: 100 * (l / l0 - 1) };
    };
    return { shown: off(shown), sharp: off(sharp) };
  };
}
/** The motion that takes the picture back to where it stood `t` steps before: along its last step, and past that along the one before. `gone`: the page's whole motion at the last three pictures. */
const wayBack = (gone) => {
  const back = (a) => [a[0], a[3], -a[6], a[1], a[4], -a[7], -a[2], -a[5], a[8]], [last, before] = [2, 1].map((n) => genLog(so21StepToPSU(mul3(gone[n], back(gone[n - 1]))), 1)), along = (X, t) => psuToSO21Mat(genExp(X, t));
  return (t) => (t <= 1 ? along(last, -t) : mul3(along(before, 1 - t), along(last, -1)));
};

section('a flick is the mean of the sharp pictures that it went through from edge to edge of the window, in every print that is laid by tiles and on every chart ("the black areas end up being filled with some traces of liquid")', async () => {
  const err0 = errors.length, seen = [], away = [], n1 = (v) => v.toFixed(1);
  for (const [device, N, views] of [
    ['laptop', 64, [['k=3333&chart=disc&print=quotient', 650], ['k=3333&chart=uhp&print=quotient', 350], ['k=3333&chart=log&print=weave', 350],
      // (a cusp is a wall there: this hand's last step is less than half of the one before it)
      ['k=iii&chart=disc&print=pebbles', 650]]],
    ['ipad-chrome', 160, [['k=iii&chart=disc&print=quotient', 350], ['k=3333&chart=uhp&print=pebbles', 350], ['k=3333&chart=band&print=scrolls', 350],
      // (the geodesic strip: along its line, for up and down its ends the picture goes in its pane)
      ['k=ff&chart=geodesic&print=quotient', 350, 0], ['k=22f&chart=geodesic&print=pebbles', 350, 0], ['k=ff&chart=geodesic&print=scrolls', 350, 0],
      // (and a tube's ring, which such a hand turns by a third of a radian a picture and more)
      ['k=ff&chart=ring&print=quotient', 120, 0], ['k=22f&chart=ring&print=pebbles', 120, 0], ['k=ff&chart=ring&print=scrolls', 120, 0]]],
  ]) {
    const { ctx, page } = await stepped(`${views[0][0]}&marks=0&dec=0&theme=dark`, device);
    for (let i = 0; i < 200 && !(await page.evaluate(async () => { await window.__step.frames(2); await window.__step.breathe(); return window.orbiflow.disc.hasChainGL(); })); i++) await new Promise((r) => setTimeout(r, 50));
    await page.evaluate(oneFlick);
    for (const [hash, px, aslant] of views) {
      const is = await standAt(page, `${hash}&marks=0&dec=0&theme=dark`);
      await page.evaluate(async () => { const S = window.__step, O = window.orbiflow; if (O.state().print === 'scrolls') O.clocks(1.5); await S.frames(30); await S.breathe(); await S.made(); });
      const { steps, active, gone } = await page.evaluate((v) => window.__flick.go(...v), aslant === undefined ? [px] : [px, aslant]), stood = wayBack(gone);
      const r = await page.evaluate((a) => window.__flick.beside(...a), [Array.from({ length: N }, (_, i) => stood(((i + 0.5) / N) * steps)), Array.from(exposureWeights(N, steps - 1))]);
      const line = `${is}, ${device}, ${px} px a picture: ${n1(r.shown.over)} of 1000 squares, ${n1(r.shown.most)} % the farthest, light ${n1(r.shown.light)} % (sharp ${n1(r.sharp.over)}, ${n1(r.sharp.most)} %)`;
      seen.push(line);
      if (!(active && r.sharp.over > 100 && r.shown.over < 5 && Math.abs(r.shown.light) < 1)) away.push(line);
    }
    await ctx.close();
  }
  ok(!away.length, 'in a flick of 350 and of 650 px a picture fewer than one square of 16 px in 200 is off the mean of the sharp pictures by more than a twentieth of white, and there is as much light', `(${(away.length ? away : seen).join('; ')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 80);
