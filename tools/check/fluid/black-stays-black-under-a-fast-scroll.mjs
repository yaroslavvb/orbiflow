import { pick as pickDevices } from '../../lib/devices.mjs';
import { pictureOf } from '../../lib/stepped-page.mjs';
import { errors, ok, section } from '../harness.mjs';
import { steppedAt } from '../helpers/stepped-at.mjs';

// His typed ask of Wed 23 Dec 2026, 23:08, Hub #560: "there's something wrong with the turbulence visualizer in the main app …
// if I scroll fast with my fingers, then the black areas end up being filled with some traces of liquid. In the Orbiflow Mini,
// I don't have this problem". His view stands in a cusp of ∞∞∞, black over most of the window with rings of jets about it.
//
// The Jets draw a finer picture of the ink over the middle of the disc, which goes with the camera and is filled anew out of
// itself. Ink from its corners, where a texel stands for a hundred times as much of the plane, came to lie over the middle,
// drawn out as much, and stood there for two seconds (HYP_ZOOM_SHIFT_INIT_FS, src/fluid-hyp-zoom-shaders.js). Mini has no
// such window, and neither has the second page here: the two go under the same hand on the same clock, and where that one is
// black the first has to be black too, while the hand moves and after it. That the smear itself is the mean of the sharp
// pictures, at his paces, is asked in a-moving-picture-of-the-jets-is-the-mean-as-light-of-the.mjs.
const VIEWS = [
  ['laptop', 'k=iii&p=012&c=&print=jets&v=0_-2.5665517605_2.1228480365_3.1158679361', 100],
  ['laptop', 'k=3333&print=jets&z=1.6', 350],
  ['ipad-chrome', 'k=iii&print=jets&chart=uhp', 60],
  ['pixel-10', 'k=3333&print=jets&z=1.6', 40],
];
const STROKE = 14, CELL = 6, ABOUT = 4;   // (the finer picture is a fluid of its own: the edge of a jet lies up to 24 px from where the piece has it)

/** In the page: a stroke along a diagonal, `pace` px a frame: two fingers on the laptop's pad, one on the glass elsewhere. */
const stroke = ([pace, frames, touch]) => {
  const S = window.__step, c = document.getElementById('c2'), r = c.getBoundingClientRect(), d = pace * Math.SQRT1_2;
  let i = 0;
  S.hand = () => {
    const k = i++;
    if (!touch) { if (k < frames) c.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX: -d, deltaY: d, deltaMode: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })); return; }
    const u = Math.min(k, frames) - frames / 2;
    if (k <= frames + 6) S.pointer(k === 0 ? 'pointerdown' : k === frames + 6 ? 'pointerup' : 'pointermove', 0.5 + (u * d) / r.width, 0.5 - (u * d) / r.height);
  };
};

/** Of a thousand places of the picture, how many are lit in `a` where `b` is black for ABOUT cells all about; and how many of them `b` has black. */
function lit(a, b) {
  const w = Math.floor(a.w / CELL), h = Math.floor(a.h / CELL), mean = (g) => {
    const o = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const sum = [0, 0, 0];
      for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) for (let k = 0; k < 3; k++) sum[k] += g.px[4 * ((y * CELL + j) * g.w + x * CELL + i) + k];
      o[y * w + x] = Math.max(...sum) / (CELL * CELL);
    }
    return o;
  };
  const A = mean(a), B = mean(b); let black = 0, wrong = 0;
  for (let y = ABOUT; y < h - ABOUT; y++) for (let x = ABOUT; x < w - ABOUT; x++) {
    let most = 0;
    for (let j = -ABOUT; j <= ABOUT; j++) for (let i = -ABOUT; i <= ABOUT; i++) most = Math.max(most, B[(y + j) * w + x + i]);
    if (most > 8) continue;
    black++;
    if (A[y * w + x] > 24) wrong++;
  }
  return { black: (1000 * black) / (w * h), wrong: (1000 * wrong) / (w * h) };
}

section('his ask of Wed 23 Dec 2026, 23:08 ("if I scroll fast with my fingers, then the black areas end up being filled with some traces of liquid"): under a fast scroll over the Jets black stays black, on his laptop, his iPad and his phone, and the page counts no ghost in it', async () => {
  const err0 = errors.length, bad = [], said = [], counted = [];
  for (const [id, hash, pace] of VIEWS) {
    const device = pickDevices(id)[0], pages = [await steppedAt(device, hash, 'tier=0'), await steppedAt(device, hash, 'tier=0')], shots = [], name = `${['k', 'chart', 'z'].map((q) => new URLSearchParams(hash).get(q)).filter(Boolean).join(', ')} on ${id}`;
    for (const [i, { page }] of pages.entries()) {
      await page.evaluate((off) => { if (off) window.orbiflow.flags.set({ 'fluid.hypZoom': false }); }, i === 1);
      await page.evaluate(() => window.__step.frames(120));
      const open = await page.evaluate(() => { const f = window.orbiflow; f.fidelity.reset(); return !!f.fidelity.get().childActive; });
      await page.evaluate(stroke, [pace, STROKE, device.touch]);
      const frames = [];
      for (let k = 0; k < STROKE + 14; k++) { const g = await pictureOf(page, { hand: true }); if (k % 4 === 3) frames.push(g); }
      shots.push({ frames, open, ghost: await page.evaluate(() => window.orbiflow.fidelity.get().ghost) });
    }
    for (const { ctx } of pages) await ctx.close();
    const [now, piece] = shots, seen = now.frames.map((g, k) => lit(g, piece.frames[k])), worst = Math.max(...seen.map((s) => s.wrong)), black = Math.min(...seen.map((s) => s.black));
    const line = `${name}: ${worst.toFixed(1)} of a thousand places at the most, over ${black.toFixed(0)} that are black`;
    said.push(line);
    if (!(now.open && worst <= 4 && black > 40)) bad.push(line + (now.open ? '' : ', and the finer picture was not open'));
    counted.push({ name, ...now.ghost });
  }
  const say = (g) => `${g.name}: ${g.ghostFrames} of ${g.movingFrames} frames, the worst ${(g.maxScore || 0).toFixed(2)}`, ghosts = counted.filter((g) => !(g.ghostFrames === 0 && g.movingFrames >= 8));
  ok(bad.length === 0 && said.length === VIEWS.length, 'while the hand moves and after it, no place is lit that the ink of the piece has black', bad.length ? bad.join('; ') : `(${said.join('; ')})`);
  ok(ghosts.length === 0 && counted.length === VIEWS.length, 'and the page counts no ghost in it', (ghosts.length ? ghosts : counted).map(say).join('; '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);
