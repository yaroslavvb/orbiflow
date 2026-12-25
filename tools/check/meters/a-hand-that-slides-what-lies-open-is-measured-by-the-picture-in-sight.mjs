import { section, errors, ok } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';

// ---- His answer of Thu 24 Dec 2026, 22:32, "Slide it": from the flat tile of Unfold on a hand slides the picture, as it does at the end. The hand is the Pattern's own there, and the Pattern stands behind the
// stage, out of sight. The meters went by it: of 110 pictures of an even slide, all well exposed, 110 were severe ghosts. The class: the disc, the plane and the globe, the tile alone, its copies, and Plain to
// its very end, on the laptop and on a phone; an even slide, its run, one that stops at once, one that ends out of sight, a zoom, a deep one, the way home, that way at a stroke where little motion is asked for, and the way back, and at the
// end the Pattern's own hand; and in each the faults that have to be counted, a shutter that stays shut, a picture that leaps, and a stage that draws nothing any more.
section('his answer of Thu 24 Dec 2026, 22:32 ("Slide it"): a hand that slides what lies open is measured by the picture in sight: no ghost, no pop and no blank screen where there is none, and each where there is', async () => {
  const err0 = errors.length, wrong = [], unseen = [];
  // (on a phone the meter looks at three pictures and then for half a second at none, and its pane is a quarter as wide: until Fri 25 Dec 2026 this ran on the laptop alone, and there a slide in three was a pop)
  const VIEWS = [
    ['the tile of 3333', 'k=3333&print=pebbles', 0.5], ['the copies of 442', 'k=442&print=weave', 0.78], ['the tile of 532', 'k=532&print=pebbles', 0.5], ['3333 under Plain, at its end', 'k=3333&print=plain', 1], ['the Pattern of 442, at its end', 'k=442&print=weave', 1],
    ['the tile of oo on a phone', 'k=oo&print=pebbles', 0.5, 'pixel-9'], ['the copies of 442 on a phone', 'k=442&print=weave', 0.7, 'pixel-9'],
  ];
  for (const [name, hash, at, device = 'laptop'] of VIEWS) {
    const { ctx, page } = await stepped(`${hash}&tab=surface&unf=${at}`, device), plain = /plain/.test(hash), open = at < 1 || plain;
    // (while it is idle a phone is looked at every second and a half)
    const r = await page.evaluate(async ({ open, plain, from, rest }) => {
      const S = window.__step, O = window.orbiflow, stage = O.stage, el = document.getElementById(open ? 'c3' : 'c2'), box = el.getBoundingClientRect(), seen = stage.sheetSeen(), cx = seen.left + seen.x, cy = seen.top + seen.y, R = 0.2 * Math.min(box.width, box.height), out = {};
      let x = cx, y = cy, a = 0, told = null;
      const tell = stage.setTorusUnfold;
      stage.setTorusUnfold = (frame) => { told = frame; return tell(frame); };
      const send = (ev) => { Object.defineProperty(ev, 'timeStamp', { value: performance.now() }); el.dispatchEvent(ev); };
      const pointer = (type, buttons) => send(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 7, pointerType: 'mouse', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons }));
      const wheel = (dy) => send(new WheelEvent('wheel', { bubbles: true, cancelable: true, composed: true, clientX: cx, clientY: cy, deltaY: dy, ctrlKey: true }));
      // (each picture gets some time, as on a screen: the meter's looks come back from the card some ms after it)
      const go = async (n, act = () => {}) => { for (let i = 0; i < n; i++) { const until = S.real() + 6; await S.frame(() => act(i)); while (S.real() < until) await S.tick(); } };
      const round = () => { a += 20 / R; x = cx + R * (Math.cos(a) - 1); y = cy + R * Math.sin(a); pointer('pointermove', 1); };
      const read = () => { const g = O.fidelity.get(), n = (k) => g.anomalies.filter((e) => k.test(e.kind)).length; O.fidelity.reset(); return { ghosts: g.ghost.ghostFrames, of: g.ghost.samples, covered: g.ghost.shutterCoveredFrames, moving: g.ghost.movingFrames, step: Math.round(g.ghost.stepPx), pops: g.events.map((e) => e.channel || e.kind), blank: n(/blank|vanish/), drifts: n(/pan-drift/) }; };
      const add = (sum, got) => { for (const k of Object.keys(got)) sum[k] = k === 'pops' ? [...sum.pops ?? [], ...got.pops] : k === 'step' ? Math.max(got.step, sum.step ?? 0) : got[k] + (sum[k] ?? 0); return sum; };
      /** The stage goes on clearing its canvas, and draws nothing on it. */
      const drawsNothing = async () => {
        const gl = stage.canvas.getContext('webgl2'), calls = ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'blitFramebuffer'];
        await go(40); O.fidelity.reset(); await go(2, () => stage.request());
        for (const f of calls) gl[f] = () => {};
        await go(rest, () => stage.request()); const got = read(); for (const f of calls) delete gl[f];
        await go(40, () => stage.request()); O.fidelity.reset(); return got;
      };
      pointer('pointerdown', 1); await go(12, round); O.fidelity.reset();
      await go(60, round); out.even = read();
      O.motion.set({ shutter: 0 }); await go(24, round); out.shut = read();
      O.motion.set({ shutter: 2 }); await go(4, round); O.fidelity.reset();
      pointer('pointerup', 0); await go(90); out.run = read();
      // (a double click brings the picture home. Not without one: under Plain it is torn from seven units of the plane on, in each picture elsewhere, and those are pops)
      const home = async (n = 70) => { if (!open) return; send(new MouseEvent('dblclick', { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y })); await go(n); };
      await home(); out.home = read();
      // (a fast one that stops at once, there and back, at eight phases of the meter's looks: of 22 of them 8 to 10 were a step of colour to it)
      out.stops = {};
      for (let n = 0; n < 8; n++) {
        const s = n % 2 ? 1 : -1;
        x = cx - 202 * s; y = cy; pointer('pointerdown', 1); await go(4 + 3 * n); O.fidelity.reset();
        await go(9, () => { x += 45 * s; pointer('pointermove', 1); }); await go(26); add(out.stops, read());
        pointer('pointerup', 0); await go(4);
      }
      // (what is held goes where the hand takes it, out of the pane too: page-open-hand.js. Nothing is to be seen then, and that is no blank screen)
      if (open && !plain) {
        await home(); O.fidelity.reset();
        const across = (t) => { x = box.left + box.width * (0.94 - 0.91 * t); y = box.top + box.height * 0.5; };
        across(0); pointer('pointerdown', 1); await go(24, (i) => { across((i + 1) / 24); pointer('pointermove', 1); }); await go(rest); out.held = read();
        await go(24, (i) => { across(1 - (i + 1) / 24); pointer('pointermove', 1); }); await go(20); pointer('pointerup', 0); await go(40); out.fetched = read();
      }
      // (once a hand had slid it, no pane was blank any more, though the stage drew nothing)
      if (open) out.gone = await drawsNothing();
      await home(); O.fidelity.reset();
      await go(14, () => wheel(7)); await go(40); out.nearer = read();
      if (open) {
        // (at rest under a hand that holds still the picture is put a dozen px aside, which nothing that moves it has done)
        const { hand } = told, k = told.shape.kappa ?? 0, d = ((k > 0 ? 2 : 1) * 12) / stage.sheetSeen().r, M = k > 0 ? [Math.cosh(d), 0, Math.sinh(d), 0, 1, 0, Math.sinh(d), 0, Math.cosh(d)] : k ? [Math.cos(d), 0, Math.sin(d), 0, 1, 0, -Math.sin(d), 0, Math.cos(d)] : [1, 0, d, 0, 1, 0, 0, 0, 1];
        const mul = (A, B) => [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => A[3 * i] * B[j] + A[3 * i + 1] * B[3 + j] + A[3 * i + 2] * B[6 + j]));
        stage.setTorusUnfold({ ...told, hand: { ...hand, by: mul(hand.by, M) } }); await go(20); out.leapt = read();
        stage.setTorusUnfold({ ...told, hand }); await go(4); O.fidelity.reset();
        // (the gap between the Pebbles of 3333 fills the pane, and that is no blank screen. With nothing drawn it is one)
        if (!plain) { await go(40, () => wheel(-8)); await go(40); out.deep = read(); out.goneDeep = await drawsNothing(); await go(40, () => wheel(8)); await go(30); O.fidelity.reset(); }
        // (little motion asked for: home at a stroke)
        const { matchMedia } = window; window.matchMedia = (q) => (/reduced-motion/.test(q) ? { matches: true, addEventListener() {}, removeEventListener() {} } : matchMedia.call(window, q)); out.calm = {};
        for (const [dx, dy] of [[14, 6], [-10, 12], [22, 0], [-24, -8]]) { x = cx - 3 * dx; y = cy - 3 * dy; pointer('pointerdown', 1); await go(7, () => { x += dx; y += dy; pointer('pointermove', 1); }); await go(12); pointer('pointerup', 0); await go(6); O.fidelity.reset(); await home(34); add(out.calm, read()); }
        window.matchMedia = matchMedia;
      }
      if (plain) { await home(); O.fidelity.reset(); }
      await go(90, (i) => O.unfold.to(from + (0.4 - from) * (i + 1) / 90)); await go(60); out.back = read();
      return out;
    }, { open, plain, from: at, rest: device === 'laptop' ? 90 : 230 });
    await ctx.close();
    for (const [what, m] of Object.entries(r)) {
      if (what === 'shut') { if (m.ghosts < 0.8 * m.of || m.of < 20) unseen.push(`${name}, its shutter shut: ${m.ghosts} ghosts in ${m.of} pictures`); } else if (what === 'leapt') { if (m.pops.length !== 1) unseen.push(`${name}, leapt: ${m.pops.length} pops`); } else if (/^gone/.test(what)) { if (!m.blank) unseen.push(`${name}, nothing drawn${what === 'gone' ? ' after some slides' : ' where one piece fills the pane'}: no word of a blank screen`); } else {
        if (m.ghosts || m.pops.length || m.blank || m.drifts) wrong.push(`${name}, ${what}: ${m.ghosts} ghosts in ${m.of} pictures, the longest step ${m.step} px, pops: ${m.pops.join(', ') || 'none'}, blank: ${m.blank}, drifts: ${m.drifts}`);
        if (what === 'even' && (m.of < 58 || m.covered < m.moving)) wrong.push(`${name}, even: ${m.of} of 60 pictures looked at, ${m.covered} of ${m.moving} exposed`);
      }
    }
  }
  ok(wrong.length === 0, 'an even slide, its run, the way home, by itself and at a stroke, a slide that stops at once, one that ends out of sight, a zoom, a deep one and the way back: every picture is exposed, and none is a ghost, a pop, a drift or a blank screen', wrong.join('; '));
  ok(unseen.length === 0, 'with the shutter shut each of them is a ghost, a picture that leaps by a dozen px under a still hand is one pop, and one with nothing drawn on it is blank, whatever a hand has done before', unseen.join('; '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
});
