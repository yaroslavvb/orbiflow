import { section, errors, ok } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';

// ---- His ask of Wed 23 Dec 2026, 22:53: "go through the telemetry and look at the hitches and pops". His devices had counted 2,133 pops on
// Sat 19 Dec. Of thirty of them tried again picture by picture one was a step: the others were what the seven pictures between two looks of
// the meter had moved. The class: a print of each painter under a hand that goes evenly, at three paces, and the Surface turned; and in the
// same motion one picture that is another one than its motion makes it, which is one pop (here the one picture has no shutter).
section('his ask of Wed 23 Dec 2026, 22:53 ("look at the hitches and pops"): a picture that only moves is no pop, at any pace, and one picture that steps out of its motion is one', async () => {
  const err0 = errors.length, moved = [], missed = [], said = [];
  // Each view with its paces, px a picture, and those at which one picture is a step (a blur of ten px is most of a line of the Weave, and little of Kagome).
  const VIEWS = [
    ['Quotient in the disc', 'k=ooo&print=quotient&marks=0', [10, 60, 170], []],
    ['Weave in the disc', 'k=237&print=weave&marks=0', [10, 60, 170], [10, 60, 170]],
    ['Kagome in the plane', 'k=oo&print=kagome&marks=0', [10, 60, 170], [60, 170]],
    ['Voronoi in the disc', 'k=ooo&print=chain&marks=0', [60, 170], [60, 170]],
    ['Drops on the ball', 'k=*225&print=drops&marks=0', [60], []],
    ['the Clocks through the pane\'s shutter', 'k=oo&print=clocks&marks=0', [60, 170], []],
    ['the Commas\' lines, a 2D canvas', 'k=3333&print=commas&marks=0', [60], []],
    ['the Jets', 'k=3333&print=jets&marks=0', [60], [60]],
    ['the Surface, turned', 'k=ooo&print=quotient&marks=0&tab=surface', [10, 60], []],
    ['the copies that Unfold has laid out, slid, the Quotient', 'k=3333&print=quotient&marks=0&tab=surface&unf=0.7', [10, 40], []],
    ['the copies that Unfold has laid out, slid, the Pebbles', 'k=442&print=pebbles&marks=0&tab=surface&unf=0.7', [10, 40], []],
    ['the globe that Unfold makes, turned', 'k=532&print=quotient&marks=0&tab=surface&unf=0.7', [10, 40], []],
  ];
  for (const [name, hash, paces, stepsAt] of VIEWS) {
    const { ctx, page } = await stepped(hash, 'laptop');
    for (const pace of paces) {
      const steps = stepsAt.includes(pace);
      const r = await page.evaluate(async ({ pace, steps, turned }) => {
        const S = window.__step, O = window.orbiflow, box = document.getElementById(turned ? 'stage3' : 'stage2').getBoundingClientRect();
        const cx = box.left + box.width / 2, cy = box.top + box.height / 2, R = 0.27 * Math.min(box.width, box.height), el = document.elementFromPoint(cx, cy);
        let a = 0;
        const pointer = (type, buttons) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: cx + R * Math.cos(a), clientY: cy + R * Math.sin(a), pointerId: 7, pointerType: 'mouse', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons }));
        // (a turn goes round a circle, for a hand that turns back at an edge makes a step of its own)
        const hand = () => { if (turned) { a += pace / R; pointer('pointermove', 1); } else el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, composed: true, deltaX: 0.97 * pace, deltaY: 0.24 * pace, clientX: cx, clientY: cy })); };
        // (each picture gets some time, as on a screen: the meter's looks come back from the card some ms after it)
        const go = async (n, act = () => {}, ms = 6) => { for (let i = 0; i < n; i++) { const until = S.real() + ms; await S.frame(() => { act(i); hand(); }); while (S.real() < until) await S.tick(); } };
        const pops = () => O.fidelity.get().events.map((e) => `${e.channel || e.kind} ${(e.score / e.thresh).toFixed(1)}`);
        if (turned) pointer('pointerdown', 1);
        await go(30); O.fidelity.reset();
        await go(110); const even = pops();
        O.fidelity.reset(); await go(30);
        // (round the step each picture has more of it: a look that comes back eighteen pictures late is let go, as on a machine that other checks keep busy)
        if (steps) { await go(4, () => {}, 40); await go(2, (i) => O.motion.set({ shutter: i ? 1 : 0 }), 40); await go(8, () => {}, 40); }
        await go(40); const stepped = pops(), went = !O.unfold.state().open || !!O.unfold.state().hand;
        if (turned) pointer('pointerup', 0);
        await S.frames(60);
        return { even, stepped, went };
      }, { pace, steps, turned: /surface/.test(hash) });
      if (!r.went) moved.push(`${name} at ${pace}: nothing has gone with the hand`);
      if (r.even.length) moved.push(`${name} at ${pace} px a picture: ${r.even.length} (${r.even.slice(0, 3).join(', ')})`);
      if (steps && r.stepped.length !== 1) missed.push(`${name} at ${pace}: ${r.stepped.length}${r.stepped.length ? ` (${r.stepped.slice(0, 3).join(', ')})` : ''}`);
      if (steps) said.push(`${name} at ${pace}: ${r.stepped[0]}`);
    }
    await ctx.close();
  }
  // A finger that sets out, stops and stands still before it is lifted. The blur comes with it and goes: by the values it is stored in the
  // picture reads up to a half lighter then, with the same light.
  const blurred = [];
  for (const [name, hash] of [['Weave', 'k=237&print=weave'], ['Drops', 'k=*642&print=drops'], ['Rings', 'k=3333&print=rings'], ['Pebbles', 'k=oo&print=pebbles']]) {
    const { ctx, page } = await stepped(`${hash}&marks=0`, 'ipad-chrome');
    const pops = await page.evaluate(async () => {
      const S = window.__step, O = window.orbiflow, box = document.getElementById('c2').getBoundingClientRect(), y = box.top + box.height / 2; let x = box.left + 0.45 * box.width;
      const el = document.elementFromPoint(x, y), finger = (type, buttons) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 7, pointerType: 'touch', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons }));
      const go = async (n, act = () => {}) => { for (let i = 0; i < n; i++) { const until = S.real() + 6; await S.frame(act); while (S.real() < until) await S.tick(); } };
      O.fidelity.reset();
      await go(1, () => finger('pointerdown', 1)); await go(20, () => { x += 14; finger('pointermove', 1); });
      await go(30); await go(1, () => finger('pointerup', 0)); await go(40);
      return O.fidelity.get().events.map((e) => `${e.channel || e.kind} ${(e.score / e.thresh).toFixed(1)}`);
    });
    if (pops.length) blurred.push(`${name}: ${pops.join(', ')}`);
    await ctx.close();
  }
  // What Unfold has laid open under a hand that swipes it and lets go: its run, and the way back that the picture makes of itself, on a key 0 and before the tile folds up.
  const swiped = [];
  for (const [name, hash] of [['3333 in the Quotient', 'k=3333&print=quotient'], ['442 in the Pebbles', 'k=442&print=pebbles'], ['532 in the Quotient', 'k=532&print=quotient']]) {
    const { ctx, page } = await stepped(`${hash}&marks=0&tab=surface&unf=0.7`, 'laptop');
    const pops = await page.evaluate(async () => {
      const S = window.__step, O = window.orbiflow, el = document.getElementById('c3'), box = el.getBoundingClientRect(), y = box.top + 0.45 * box.height, out = [];
      const go = async (n, act = () => {}) => { for (let i = 0; i < n; i++) { const until = S.real() + 6; await S.frame(() => act(i)); while (S.real() < until) await S.tick(); } };
      const wheel = (dx) => el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, composed: true, deltaX: dx, deltaY: 0.3 * dx, clientX: box.left + 0.4 * box.width, clientY: y }));
      const swipe = async (dx) => { let x = box.left + 0.4 * box.width; const mouse = (type, buttons) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons })); await go(1, () => mouse('pointerdown', 1)); await go(7, () => { x += dx; mouse('pointermove', 1); }); await go(1, () => mouse('pointerup', 0)); };
      const looked = async (what, act) => { O.fidelity.reset(); await act(); out.push(...O.fidelity.get().events.map((e) => `${what}: ${e.channel || e.kind} ${(e.score / e.thresh).toFixed(1)}`)); };
      await go(60);
      await looked('two fingers', async () => { await go(20, (i) => wheel(i < 10 ? 9 : -9)); await go(40); });
      await looked('a run', async () => { await swipe(9); await go(140); });
      if (!O.unfold.state().hand) out.push('nothing has gone with the hand');
      await looked('the way back', async () => { document.activeElement?.blur?.(); el.focus?.(); el.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: '0' })); await go(90); });
      if (O.unfold.state().hand) out.push('it is not at home after 0');
      await looked('a run and the way back at once', async () => { await swipe(-9); await go(4); O.unfold.play('surface'); await go(40); });
      return out;
    });
    if (pops.length) swiped.push(`${name}: ${pops.join(', ')}`);
    await ctx.close();
  }
  ok(moved.length === 0, 'a hundred pictures of an even motion are no pop: each painter at three paces, the Surface turned, and what Unfold has laid open slid', moved.join('; '));
  ok(swiped.length === 0, 'nor are two fingers over the copies of an open surface, the run of a swipe, and the picture\'s own way back', swiped.join('; '));
  ok(missed.length === 0, 'and one picture among them without its shutter is one pop', missed.join('; ') || `(${said.join('; ')})`);
  ok(blurred.length === 0, 'nor is the blur that comes as a finger sets out, and goes as it stops', blurred.join('; '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
});
