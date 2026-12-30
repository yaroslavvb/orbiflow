import { section, errors, ok } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';
import { wentUnder } from '../../../src/open-hand.js';
import { exposureShare } from '../../../src/exposure.js';

// ---- His note of Sat 26 Dec 2026, 13:41, on o3× in the Pebbles, on the laptop: "If I'm in the shape view and I scroll, I don't get motion blur … After unfolding, if I slide, the motion blur is not applied, so that needs to be fixed also. I
// thought there was a shared way of doing motion blur, or why do I keep finding new cases?" At the end of Unfold the Pattern itself is slid, and exposed; and the edges of the tiles, which the stage lays over it, stood sharp in every picture.
// The class: every kind of surface that has edges there, in the disc, in Klein's, in the plane and on the globe, a strip and the donut; two fingers on a trackpad and the run after them, a mouse that holds still and one that lets go, a turn, a
// zoom, a finger on a phone. Asked in two ways: how long each of the two says that its picture was exposed, and of the edges the picture itself, at three moments of a swipe, beside the light of 72 sharp ones along the same way.
const HIS = 'k=o3x&p=aAc.c0b&c=2_0_1_o0/2.4_0_2_x0/3.6_0_0&print=pebbles&v=0_-0.6934452593_1.4125851653_-1.3645567411&eye=0.173_-0.464_1_0.064&dec=0';
section('his note of Sat 26 Dec 2026, 13:41, on o3× unfolded ("After unfolding, if I slide, the motion blur is not applied"): at the end of Unfold the edges of the tiles are exposed as the Pattern under them is, and are sharp when it is', async () => {
  const err0 = errors.length, apart = [], beyond = [], said = [];
  // (fast: is the picture itself looked at as well?)
  const VIEWS = [
    ['his view', HIS, ['zoom', 'swipe', 'turn', 'mouse'], true], ['∗642', 'k=*642&print=quotient', ['swipe'], true], ['3333 in Klein’s disc', 'k=3333&print=quotient&chart=klein', ['swipe', 'zoom'], true], ['442', 'k=442&print=weave', ['swipe', 'zoom', 'turn'], true],
    ['532', 'k=532&print=pebbles', ['swipe', 'zoom'], true], ['the donut', 'k=o&print=weave', ['swipe']], ['∗∗', 'k=**&print=quotient', ['swipe']], ['2222 by day', 'k=2222&print=quotient&theme=light', ['swipe'], true], ['his view on a phone', HIS, ['finger'], false, 'pixel-9'], ['442 in the Jets', 'k=442&print=jets', ['swipe']],
  ];
  for (const [name, hash, hands, fast = false, device = 'laptop'] of VIEWS) {
    const { ctx, page } = await stepped(`${hash}&tab=surface&unf=1`, device);
    await page.evaluate((gray) => {
      const O = window.orbiflow, D = window.__step, S = O.stage, tell = S.setTorusUnfold, E = (window.__edges = { told: null }), light = (c) => c * (c * (0.305306011 * c + 0.682171111) + 0.012522878), LIGHT = Float32Array.from({ length: 256 }, (_, i) => light(i / 255));
      S.setTorusUnfold = (f) => { E.told = f; return tell(f); };
      const box = S.canvas.getBoundingClientRect(), X = box.left + 0.47 * box.width, Y = box.top + 0.46 * box.height, at = (x, y) => document.elementFromPoint(x, y), jets = O.state().print === 'jets';
      const told = () => { const p = O.disc.blurInfo(), e = S.edges?.() ?? null; return { edges: e?.exposed ? e.steps : 0, pattern: jets ? null : p.blurActive ? p.blurSteps : 0, there: !!E.told?.lines, step: e?.step ?? 0 }; };
      // (told at the time of the page's own clock: a swipe's pace is reckoned by that)
      const send = (ev) => { Object.defineProperty(ev, 'timeStamp', { value: performance.now() }); at(X, Y).dispatchEvent(ev); };
      const wheel = (dx, dy, more) => send(new WheelEvent('wheel', { bubbles: true, cancelable: true, composed: true, clientX: X, clientY: Y, deltaX: dx, deltaY: dy, wheelDeltaX: -3 * dx, wheelDeltaY: -3 * dy, deltaMode: 0, ...more }));
      const pointer = (type, x, y, how) => send(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: how === 'touch' ? 7 : 1, pointerType: how, isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1 }));
      const each = async (n, act = null) => { const all = []; for (let i = 0; i < n; i++) { await D.frame(act && (() => act(i))); all.push(told()); } return all; };
      const drag = async (how) => { pointer('pointerdown', X, Y, how); const all = await each(9, (i) => pointer('pointermove', X + 16 * (i + 1), Y + 5 * (i + 1), how)); all.push(...await each(12)); pointer('pointermove', X + 170, Y + 52, how); pointer('pointermove', X + 190, Y + 58, how); pointer('pointerup', X + 190, Y + 58, how); all.push(...await each(6)); return all; };
      E.hands = { swipe: () => each(4, () => wheel(-34, -9)), zoom: () => each(10, () => wheel(0, -9, { ctrlKey: true })), turn: () => each(10, () => wheel(-20, 0, { shiftKey: true })), mouse: () => drag('mouse'), finger: () => drag('touch') };
      E.rests = async () => { const all = await each(4); for (let i = 0; i < 260 && O.disc.moving(); i++) await D.frame(); await D.frames(45); all.push(told()); return all; };
      // ---- the picture of the edges itself, in the middle of the pane, over the dark gray of its theme (edge-shutter.js, UNDER)
      const cv = Object.assign(document.createElement('canvas'), { width: 1000, height: 760 }), g = cv.getContext('2d', { willReadFrequently: true });
      const read = () => { g.fillStyle = `rgb(${gray},${gray},${gray})`; g.fillRect(0, 0, 1000, 760); g.drawImage(S.canvas, (cv.width - S.canvas.width) / 2, (cv.height - S.canvas.height) / 2); return g.getImageData(0, 0, 1000, 760).data; };
      E.now = () => { const { told: t } = E, { went, hand, zoom, off, shape } = t; return { went: went ?? null, hand: hand && { by: hand.by, zoom: hand.zoom, off: hand.off, goes: hand.goes }, zoom, off, goes: shape.goes, kappa: shape.kappa ?? 0, steps: S.edges?.()?.steps ?? 0 }; };
      /** How far off the picture that stands there is from the light of those of the way (each { hand, zoom, off, w }), and how far the sharp one is: levels of 255, summed over the places (on) where any of them has an edge. */
      E.beside = (way) => {
        const t = E.told, shown = read(), sum = new Float32Array(3 * 760000), sharpAt = (it) => { tell({ ...t, ...it, went: null }); S.render(performance.now()); return read(); };
        for (const { w, ...it } of way) { const d = sharpAt(it); for (let i = 0, q = 0; i < d.length; i += 4, q += 3) { sum[q] += w * LIGHT[d[i]]; sum[q + 1] += w * LIGHT[d[i + 1]]; sum[q + 2] += w * LIGHT[d[i + 2]]; } }
        const sharp = sharpAt({}), out = [0, 0, 0], enc = (l) => { let x = (Math.sqrt(0.00015682247 + 2.728684444 * l) - 0.012522878) / 1.364342222; for (let k = 0; k < 2; k++) x -= (light(x) - l) / (x * (0.915918033 * x + 1.364342222) + 0.012522878); return 255 * x; };
        for (let i = 0, q = 0; i < shown.length; i += 4, q += 3) { let a = 0, b = 0, on = 0; for (let c = 0; c < 3; c++) { const want = enc(sum[q + c]); a = Math.max(a, Math.abs(shown[i + c] - want)); b = Math.max(b, Math.abs(sharp[i + c] - want)); on = Math.max(on, ...[want, shown[i + c], sharp[i + c]].map((x) => Math.abs(x - gray))); } if (on > 2) { out[0]++; out[1] += a; out[2] += b; } }
        tell(t); S.render(performance.now());
        return { on: out[0], exposed: out[1], sharp: out[2] };
      };
    }, hash.includes('theme=light') ? 64 : 16);
    for (const how of hands) {
      const all = [], off = { on: 0, exposed: 0, sharp: 0 }, looks = fast && how === 'swipe';
      for (let part = 0; part < (how === 'swipe' ? 3 : 1); part++) {
        all.push(...await page.evaluate((how) => window.__edges.hands[how](), how));
        if (!looks) continue;
        const now = await page.evaluate(() => window.__edges.now()), { went, hand, zoom, off: at, goes, kappa, steps } = now, moves = went && steps ? wentUnder({ hand, zoom, off: at, shape: { goes } }, went, kappa) : null;
        if (!moves) { beyond.push(`${name}: the stage is not told how the Pattern goes under the edges`); break; }
        const n = 72, soft = steps - 1, way = Array.from({ length: n }, (_, i) => ({ ...moves(((i + 0.5) / n) * steps), w: exposureShare(((i + 1) / n) * steps, soft) - exposureShare((i / n) * steps, soft) }));
        const one = await page.evaluate((way) => window.__edges.beside(way), way);
        for (const key in off) off[key] += one[key];
      }
      if (off.on) {
        const exposed = off.exposed / off.on, sharp = off.sharp / off.on, words = `${all.at(-1).step.toFixed(0)} px a picture: ${exposed.toFixed(1)} levels off the light of the sharp pictures, where the sharp one is ${sharp.toFixed(1)} off`;
        if (!(off.on > 9000 && exposed < 7 && exposed < 0.3 * sharp)) beyond.push(`${name}, by ${words}, at ${off.on} places`);
        said.push(`${name}: ${words}`);
      }
      const rest = await page.evaluate(() => window.__edges.rests()), told = [...all, ...rest], end = rest.at(-1);
      // (as a hand sets out, and as a run ends, the shutter comes on and goes by and by over a px or two, and the Pattern's painter does not say how far it is)
      // (A twentieth of a step and less is none: since Tue 29 Dec 2026 a finger's picture slows evenly to its stand, pattern-gestures.js, slowEvenly, and its last step is a third of a px. There the Pattern says 0 and the edges 0.02,
      // a hundredth of a px)
      const bad = told.filter((x) => !x.there || (x.pattern !== null && ((x.pattern ? !x.edges : x.edges > 0.05) || (x.step > 2 && Math.abs(x.edges - x.pattern) > 0.25))));
      if (bad.length || end.edges || end.pattern || told.filter((x) => x.edges).length < 6) apart.push(`${name}, ${how}: in ${bad.length} of ${told.length} pictures not as the Pattern (${bad.slice(0, 3).map((x) => `${x.edges.toFixed(2)} steps for ${x.pattern}`).join(', ')}), ${told.filter((x) => x.edges).length} exposed, and at rest ${end.edges}`);
    }
    await ctx.close();
  }
  ok(apart.length === 0, 'on ten views, under a swipe and its run, a mouse that holds still and one that lets go, a turn, a zoom and a finger, the edges are exposed for as long as the Pattern in each picture, to a quarter of a step, and sharp when it is', apart.join('; '));
  ok(beyond.length === 0 && said.length === 6, 'by the picture, on six of them: the edges of a swipe are the light of 72 sharp pictures of them along its way, to less than seven levels of 255 in the mean and to less than a third of what the sharp ones are off', beyond.length ? beyond.join('; ') : `(${said.join('; ')})`);
  ok(errors.length === err0, 'no error on the page through it', errors.slice(err0, err0 + 4).join(' | '));
}, 60);
