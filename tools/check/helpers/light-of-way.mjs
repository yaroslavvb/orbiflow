import { decodePng } from '../../lib/png.mjs';
import { exposureWeights, softEnd } from '../../../src/exposure.js';

// light-of-way.mjs: a page that moves, beside the light of the sharp pages along its way. What a shutter should have shown is no matter of
// opinion: it is the average, as light, of all that was seen while it was open, each moment with its share of the page's one exposure
// (src/exposure.js). So what a section wants to know of motion blur it asks of the page as a person sees it, the signs on a figure among it,
// which are elements of the page at rest and drawn by the stage as it moves; and never of what a renderer says of itself.

const LIGHT = Float32Array.from({ length: 256 }, (_, v) => (v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4));
const seenAs = (x) => 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);

/**
 * How far the page as it stands is off that light, in levels of 255.
 *   clip                  the part of it that is read, css px
 *   step, before, span    how far the picture went in its last step and in the one before that, and its shorter side, css px
 *   back(x)               puts the page as it stood x steps ago, sharp, and tells where its signs are: [[left, top, right, bottom], ...] of the window
 *   N                     so many sharp pages
 * -> { soft      the exposure's soft end, in steps
 *      off       the mean over all that has moved;   signs: the mean over the places that the signs passed over;   torn: how many px stand out from it by more than 60 levels
 *      sharp, sharpSigns       and as much of the page as it stands now, had it been drawn sharp }
 */
export async function offTheLight(page, { clip, step, before, span, back, N = 20 }) {
  const read = async () => { await page.screenshot({ clip }); return decodePng(await page.screenshot({ clip })); };
  const { width, height, rgba: now } = await read(), soft = softEnd(step, 2, before, span), share = exposureWeights(N, soft), k = width / clip.width;
  const light = new Float32Array(3 * width * height), passed = new Uint8Array(width * height);
  let sharp = null;
  for (let i = 0; i < N; i++) {
    const signs = await back(((i + 0.5) / N) * (1 + soft)), { rgba } = await read();
    sharp ??= rgba;
    for (let q = 0, j = 0; q < rgba.length; q += 4, j += 3) for (let c = 0; c < 3; c++) light[j + c] += share[i] * LIGHT[rgba[q + c]];
    for (const [l, t, r, b] of signs) for (let y = Math.max(0, Math.floor((t - clip.y) * k)); y < Math.min(height, (b - clip.y) * k); y++) passed.fill(1, y * width + Math.max(0, Math.floor((l - clip.x) * k)), y * width + Math.max(0, Math.min(width, Math.ceil((r - clip.x) * k))));
  }
  const truth = Uint8ClampedArray.from(light, seenAs), sums = { off: 0, sharp: 0, n: 0, signs: 0, sharpSigns: 0, m: 0, torn: 0 };
  for (let q = 0, j = 0; q < now.length; q += 4, j += 3) {
    const far = (p) => (Math.abs(p[q] - truth[j]) + Math.abs(p[q + 1] - truth[j + 1]) + Math.abs(p[q + 2] - truth[j + 2])) / 3, a = far(now), b = far(sharp);
    if (Math.max(Math.abs(now[q] - truth[j]), Math.abs(now[q + 1] - truth[j + 1]), Math.abs(now[q + 2] - truth[j + 2])) > 60) sums.torn++;
    if (Math.max(Math.abs(sharp[q] - truth[j]), Math.abs(sharp[q + 1] - truth[j + 1]), Math.abs(sharp[q + 2] - truth[j + 2])) > 6) { sums.off += a; sums.sharp += b; sums.n++; }
    if (passed[q / 4]) { sums.signs += a; sums.sharpSigns += b; sums.m++; }
  }
  const per = (v, n) => Math.round((100 * v) / Math.max(1, n)) / 100;
  return { soft: Math.round(100 * soft) / 100, off: per(sums.off, sums.n), sharp: per(sums.sharp, sums.n), signs: per(sums.signs, sums.m), sharpSigns: per(sums.sharpSigns, sums.m), moved: sums.n, torn: sums.torn };
}

/**
 * Given to the page (page.evaluate): window.__hand(el, id) is a pointer over the element, { x, y, say(type) }, or (say 'gesturechange', { rotation }) two fingers on a trackpad that turn, whose events are made at the time that the
 * page's clock has, as a browser's are. (By the browser's own time a hand on a clock that a section turns has no speed that means anything, and a flick is any flick)
 */
export const handOver = () => {
  window.__hand = (el, pointerId) => {
    const box = el.getBoundingClientRect(), h = { box, x: box.left + box.width / 2, y: box.top + box.height / 2 };
    h.say = (type, more = {}) => {
      const over = type === 'pointerup' || type === 'pointercancel', all = { bubbles: true, cancelable: true, composed: true, clientX: h.x, clientY: h.y, ...more };
      const ev = type === 'wheel' ? new WheelEvent(type, all) : /^gesture/.test(type) ? Object.assign(new Event(type, all), { rotation: 0, scale: 1, clientX: h.x, clientY: h.y, ...more }) : new PointerEvent(type, { ...all, pointerId, pointerType: 'mouse', isPrimary: true, button: 0, buttons: over ? 0 : 1 });
      Object.defineProperty(ev, 'timeStamp', { value: performance.now() });
      el.dispatchEvent(ev);
    };
    return h;
  };
};

/** So much of a pane that a figure stands in the middle of it whole, and nothing of the page beside it: css px. */
export const squareOf = (box) => { const m = 0.96 * Math.min(box.width, box.height); return { x: Math.round(box.x + (box.width - m) / 2), y: Math.round(box.y + (box.height - m) / 2), width: Math.round(m), height: Math.round(m) }; };

/**
 * A figure in the Surface, on a page whose clock the section turns (helpers/stepped.mjs), moved evenly for some frames.
 *   how    'drag', so many css px a frame at the figure's silhouette; 'scroll', by two fingers (as fast); 'run', thrown at that speed, and the hand gone; 'zoom', by the wheel with a key; 'twist', two fingers that turn on a trackpad;
 *          'alt', taken along in its pane by a drag with Alt; 'round', turned in its picture by one with Shift
 * -> what offTheLight asks of it, and info: what the shutter said of the last picture;   home() puts the figure back where it stood
 */
export async function movedSurface(page, how, px) {
  await page.evaluate(handOver);
  const m = await page.evaluate(async ([how, px]) => {
    const S = window.orbiflow.stage, D = window.__step, h = window.__hand(S.canvas, 81), { box } = h, dense = S.canvas.width / box.width, home = { ...S.view };
    const alt = how === 'alt', by = alt ? px : px / (S.figurePx() / dense) / 0.008, said = [], go = () => { h.x += 0.8 * by; h.y += 0.6 * by; h.say('pointermove', { altKey: alt }); };
    const frame = async (act) => { await D.frame(act); const i = S.blurInfo(); said.push({ view: { ...S.view }, step: i.travel / (i.steps || 1) / dense, steps: i.steps, on: i.blurActive }); };
    if (how === 'drag' || how === 'run') { await D.frame(() => h.say('pointerdown')); for (let i = 0; i < 6; i++) await frame(go); if (how === 'run') { await frame(() => { go(); h.say('pointerup'); }); for (let i = 0; i < 3; i++) await frame(); } }
    else if (alt) {
      // (from as far on the other side: it would be out of the pane else)
      const key = (type) => document.body.dispatchEvent(new KeyboardEvent(type, { key: 'Alt', altKey: type === 'keydown', bubbles: true }));
      key('keydown'); await D.frame(() => h.say('pointerdown', { altKey: true })); h.x -= 5 * by; h.y -= 4 * by; await D.frame(() => h.say('pointermove', { altKey: true })); await D.frames(12); key('keyup');
      for (let i = 0; i < 9; i++) await frame(go);
    } else if (how === 'round') {
      const c = S.camera(), { x, y } = S.project(c.target), r = 0.4 * box.height, one = px / (S.figurePx() / dense); let a = 0.4; const at = () => { h.x = box.left + x + r * Math.cos(a); h.y = box.top + y - r * Math.sin(a); };
      at(); await D.frame(() => h.say('pointerdown', { shiftKey: true })); for (let i = 0; i < 16; i++) await frame(() => { a += one; at(); h.say('pointermove', { shiftKey: true }); });
    } else if (how === 'twist') {
      let turned = 0; const more = () => ({ rotation: (turned += (180 / Math.PI) * px / (S.figurePx() / dense)) });
      await D.frame(() => h.say('gesturestart')); for (let i = 0; i < 16; i++) await frame(() => h.say('gesturechange', more()));
    } else for (let i = 0; i < 16; i++) await frame(() => h.say('wheel', how === 'zoom' ? { deltaY: -px, ctrlKey: true } : { deltaX: -0.8 * px, deltaY: -0.6 * px }));
    const [two, one, now] = said.slice(-3);
    window.__way = { views: [now.view, one.view, two.view], pace: now.step / one.step, home, hand: h.say };
    return { box: { x: box.left, y: box.top, width: box.width, height: box.height }, step: now.step, before: one.step, steps: now.steps, on: now.on, said: said.map(({ step, steps, on }) => [Math.round(10 * step) / 10, on ? Math.round(100 * steps) / 100 : 0]) };
  }, [how, px]);
  return {
    ...m, clip: squareOf(m.box), span: Math.min(m.box.width, m.box.height),
    back: (x) => page.evaluate((x) => {
      const S = window.orbiflow.stage, { views: [now, one, two], pace } = window.__way;
      S.expose(x <= 1 ? S.viewBetween(now, one, x) : S.viewBetween(one, two, (x - 1) * pace));
      return [...document.querySelectorAll('#labels3 .fig-label')].filter((el) => el.style.visibility !== 'hidden').map((el) => { const r = el.getBoundingClientRect(); return [r.left - 2, r.top - 2, r.right + 2, r.bottom + 2]; });
    }, x),
    home: () => page.evaluate(async () => { const S = window.orbiflow.stage, { home, hand } = window.__way; hand('pointercancel'); hand('gestureend'); S.stop?.(); S.expose(home); await window.__step.frames(12); }),
  };
}

/** A patch in Zip it up that a hand turns, or two fingers that twist on a trackpad (how: 'drag', 'twist'), `px` css px a frame at its fastest point: as movedSurface. (The sharp ones are the hand's own way back, with the page's shutter off) */
export async function movedPatch(page, px, how = 'drag') {
  await page.evaluate(handOver);
  const m = await page.evaluate(async ([px, twist]) => {
    const f = window.orbiflow, D = window.__step, h = window.__hand(document.getElementById('zipc'), 82), { box } = h, blur = () => f.zip.state().blur; let rotation = 0;
    const go = (d) => D.frame(() => { if (twist) { h.say('gesturechange', { rotation: (rotation += d) }); return; } h.x += 0.8 * d; h.y += 0.6 * d; h.say('pointermove'); }), said = [];
    await D.frame(() => h.say(twist ? 'gesturestart' : 'pointerdown')); await go(9); await D.frames(20); await go(10);
    const by = (10 * px) / blur().travel;
    await D.frames(20);
    for (let i = 0; i < 4; i++) { await go(by); const b = blur(); said.push({ step: b.travel, steps: b.steps, on: b.blurActive }); }
    window.__way = { go, hand: h.say, by, at: 0, gone: 19 + 4 * by };
    const [one, now] = said.slice(-2);
    return { box: { x: box.left, y: box.top, width: box.width, height: box.height }, step: now.step, before: one.step, steps: now.steps, on: now.on, said: said.map(({ step, steps, on }) => [Math.round(10 * step) / 10, on ? Math.round(100 * steps) / 100 : 0]) };
  }, [px, how === 'twist']);
  return {
    ...m, clip: squareOf(m.box), span: Math.min(m.box.width, m.box.height),
    back: (x) => page.evaluate(async (x) => {
      window.orbiflow.motion.set({ shutter: 0 });
      const w = window.__way;
      await w.go((w.at - x) * w.by); w.at = x;
      return [...document.querySelectorAll('.zip-marks > *, #zip-labels > *')].filter((el) => el.style.visibility !== 'hidden' && el.style.display !== 'none').map((el) => { const r = el.getBoundingClientRect(); return [r.left - 2, r.top - 2, r.right + 2, r.bottom + 2]; });
    }, x),
    home: () => page.evaluate(async () => { const w = window.__way; await w.go(w.at * w.by - w.gone); window.orbiflow.motion.set({ shutter: 2 }); w.hand('pointercancel'); w.hand('gestureend'); await window.__step.frames(20); }),
  };
}
