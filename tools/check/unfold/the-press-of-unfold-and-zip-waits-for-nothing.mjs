import { pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok } from '../harness.mjs';
import { steppedAt } from '../helpers/stepped-at.mjs';

// The telemetry of 12 to 23 Dec 2026, which he asked to be looked through on Wed 23 Dec ("Look at the fn-telemetry to
// see problems with rendering speed, drops in frames, hitches, fix the most impactful problems"): the first Unfold or
// Zip of a page load made all it needed inside the press, in one piece: a second context of the card and its seven or
// eight programs, one waited for after another, the copies of the tile, and a print that nobody saw. The page stood
// still for 83 to 150 ms on his M5, and for 236 ms at the 75th percentile and 422 at worst on his Pixel.
// The class: the surfaces by what opens them (a kaleidoscope, the sphere, a cusp, a flat plate), and Zip.
//   1. The press asks the card nothing.
//   2. While the card makes a guest's programs the strip is up, the page's own figure stands there as it was, and nothing of
//      the guest is drawn. When they are made the journey begins, and it never waits longer than a second and a half.
//      (Since Thu 24 Dec 2026 the stage itself opens a surface: src/open-unfold.js. Then there is no guest, nothing to wait for
//      but the eye's own moment at the figure, and the stage's programs are there by the press. (Under Plain the closed figure
//      is drawn with others than the one it opens with: pressed in the first second of a page, those are still on their way. Then
//      the figure stands there until they have come, and none is made under the journey.) Zip is a guest still. What is asked of a guest's
//      wait is asked of Zip alone since then: a sheet of paper, which opened the torus and the tube that he has as a ball with a
//      handle and as a ball with a tube, opens nothing any more that there is a name for)
//   3. A key pressed in that time does what it says, and a view shut in that time is shut.
//   4. The Pattern's painter is not warmed under a journey (episode 39271: 60 pictures lost in 2 s on his Pixel). Since Sun 27 Dec 2026 a press
//      opens every surface in the Quotient, which that painter may never have drawn: then it is warmed while nothing moves, at the
//      closed figure or at the tile.
// The page goes by a clock of its own, a sixtieth of a second to a frame, so a slow machine sees the same moments.
const WAIT = 42, WITHIN = 90, HOLD = 9;                   // (frames: 0.7 s, by which the hold for the eye is long over; the second and a half; and what is left of the hold after so long a wait)

/** What the guests' canvases ask of the card and draw, and what is painted for the Pattern (a picture: what warms a program draws two pixels by two); and the guests' programs not done for as long as __held says so. */
const spy = () => {
  window.__held = true;
  const S = window.__spy = { asks: 0, guest: 0, pattern: 0, made: 0 }, P = WebGL2RenderingContext.prototype, guests = /^(unfc|zipc)$/, DONE = 0x91b1;      // (COMPLETION_STATUS_KHR)
  const said = P.getProgramParameter, offers = P.getExtension;
  P.getProgramParameter = function (p, name) { return name === DONE ? !(window.__held && guests.test(this.canvas.id)) : said.call(this, p, name); };
  P.getExtension = function (name) { return offers.call(this, name) || (name === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: DONE } : null); };
  const wrap = (of, name, f) => { const was = of[name]; of[name] = function (...a) { f(this.canvas.id, this, a); return was.apply(this, a); }; };
  wrap(P, 'linkProgram', (id) => { if (id === 'c3') S.made++; });
  wrap(P, 'viewport', (id, gl, a) => { gl.__wide = a[2]; });
  for (const name of ['getParameter', 'getShaderParameter', 'getProgramParameter', 'getProgramInfoLog', 'getShaderInfoLog', 'getActiveUniform', 'getUniformLocation', 'getAttribLocation', 'getExtension', 'getError', 'checkFramebufferStatus', 'readPixels']) wrap(P, name, (id) => { if (guests.test(id)) S.asks++; });
  for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) wrap(P, name, (id, gl) => { if (guests.test(id)) S.guest++; else if (id !== 'c3' && gl.__wide > 100) S.pattern++; });
  for (const name of ['fill', 'stroke', 'drawImage', 'fillRect']) wrap(CanvasRenderingContext2D.prototype, name, (id) => { if (id === 'c2') S.pattern++; });
};
const openHeld = async (hash) => {
  const { ctx, page: P } = await steppedAt(pickDevices('laptop')[0], hash + '&tab=surface', '', false);
  await P.evaluate(spy);
  await P.evaluate(async () => { const S = window.__step; for (let n = 0, still = 0; n < 900 && still < 30; n++) { await S.frame(); const s = window.orbiflow.state(); still = s.moving || s.settling ? 0 : still + 1; } });
  return { ctx, P };
};
/** The press, and what was asked of the card before it was over. */
const press = (P) => P.evaluate(() => { const S = window.__spy; window.__at = performance.now(); S.asks = S.guest = S.pattern = S.made = 0; document.getElementById('unf-open').click(); return S.asks; });
/** So many frames on: both views' own word, what has been drawn since the press, how the page's own figure stands, and its colours. */
const after = (P, frames) => P.evaluate(async (frames) => {
  await window.__step.frames(frames);
  const c3 = document.getElementById('c3'), u = window.orbiflow.unfold.state(), z = window.orbiflow.zip.state(), strip = document.getElementById(z.open ? 'zip-range' : 'unf-range').getBoundingClientRect();
  const said = { ms: performance.now() - window.__at, unf: { open: u.open, holding: !!u.holding, playing: !!u.playing, j: u.j }, zip: { open: z.open, busy: z.busy, auto: z.auto, pos: z.pos }, ...window.__spy, page: Number(getComputedStyle(c3).opacity), strip: strip.width > 40 && strip.height > 0, prints: document.getElementById('print-pick').checkVisibility({ visibilityProperty: true }) };
  window.orbiflow.stage.render(performance.now());
  const t = document.createElement('canvas'), n = 120; t.width = t.height = n;
  const g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(c3, 0, 0, n, n);
  return { ...said, look: [...g.getImageData(0, 0, n, n).data] };
}, frames);
const same = (a, b) => a.look.every((v, i) => Math.abs(v - b.look[i]) < 12);
/** Frame after frame until the journey goes; how long after the press that was, ms, or 0. */
const going = (P) => P.evaluate(async () => {
  for (let n = 0; n < 240; n++) {
    const u = window.orbiflow.unfold.state(), z = window.orbiflow.zip.state();
    if ((u.playing && u.j > 0) || (z.auto && z.pos > 0)) return performance.now() - window.__at;
    await window.__step.frame();
  }
  return 0;
});
/** The way to its end, frame after frame: how much is painted for the Pattern while the closed figure stands there, while its tile rests, and in the motion itself. */
const paintedOnTheWay = (P) => P.evaluate(async () => {
  const S = window.__spy, said = () => window.orbiflow.unfold.state(), n = { wait: 0, tile: 0, motion: 0, frames: 0, end: false };
  for (let k = 0; k < 1200 && !n.end; k++) {
    const { playing, resting } = said(), had = S.pattern;
    await window.__step.frame();
    const now = said();
    n.end = now.j >= 1;                                     // (from there on the Pattern stands in the pane, and is painted for the eye)
    if (!n.end) n[resting || now.resting ? 'tile' : playing ? 'motion' : 'wait'] += S.pattern - had;
    if (playing) n.frames++;
  }
  return n;
});
const release = (P) => P.evaluate(() => { window.__held = false; });

section('the first press of Unfold and of Zip asks the card for nothing: the page\'s own figure stands there until the programs are made, and the painter is not warmed under the journey', async () => {
  const err0 = errors.length;
  // ---- the surfaces by what they are, which the stage opens itself
  for (const [what, hash] of [['a kaleidoscope', 'k=*642&print=quotient'], ['the sphere, in the Jets', 'k=532&print=jets'], ['a cusp', 'k=23i&print=quotient'], ['a flat plate', 'k=*442&print=quotient'], ['a cross-cap, under Plain', 'k=x&coat=plane'],
    ['a torus that stands as a ball with a handle', 'k=o&sv=figure&print=quotient'], ['a tube with mirrors for its rims, as a ball with a tube', 'k=**&sv=figure&print=quotient']]) {
    const { ctx, P } = await openHeld(hash);
    const before = await after(P, 0), asked = await press(P);
    ok(asked === 0, `Unfold on ${what}: the press asks the card nothing`, `(${asked} questions)`);
    // (where another drawing stood in front, the page's own shape comes in its place. And another print than the Quotient, or none, goes over into that from the press on: unfold-opens-in-the-quotient.mjs has it picture by picture)
    const first = await after(P, 2), other = /sv=figure/.test(hash), stays = /quotient/.test(hash) && !other;
    ok(first.unf.open && first.unf.j === 0 && first.strip && first.page === 1 && first.guest === 0 && (!stays || same(before, first)), `Unfold on ${what}: at once the strip is up, and the page's own ${other ? 'shape' : 'figure'} stands there${stays ? ' as it was' : ''}`, `(${first.ms.toFixed(0)} ms after the press, the figure at ${first.page})`);
    // (Plain, and another drawing in front: the stage has not drawn this surface with its print yet, and makes what it needs for that before the journey sets off. None is made on the way)
    const at = await going(P), set = await after(P, 0), went = await after(P, 60), fresh = /plane/.test(hash) || other;
    ok(at > 0 && at < 1500 && went.unf.j > 0 && went.guest === 0 && went.page === 1 && (set.made === 0 || fresh) && went.made === set.made && !same(before, went), `Unfold on ${what}: then the journey begins by itself. It is the page's own figure that opens, no guest draws anything, and ${fresh ? 'the stage has made its programs before that' : 'the stage makes no program for it'}`, `(${at.toFixed(0)} ms after the press; ${set.made} programs made by then, ${went.made} a second on, and ${went.guest} draws of a guest)`);
    await ctx.close();
  }

  // ---- the card never says that it is done; a guest's view shut in the wait
  {
    const { ctx, P } = await openHeld('k=x&print=quotient&gk=zip');
    await press(P);
    await P.evaluate(() => document.getElementById('zip-next').click());
    const at = await going(P) * 0.06;
    ok(at > WITHIN && at < WITHIN + HOLD + 5, 'a card that never says that its programs are done is waited for a second and a half, and then the journey begins all the same', `(${at.toFixed(0)} frames after the press)`);
    await ctx.close();
  }
  {
    const { ctx, P } = await openHeld('k=x&print=quotient&gk=zip'), before = await after(P, 0);
    await press(P); await after(P, 8);
    const shut = await P.evaluate(() => { document.getElementById('unf-open').click(); window.__held = false; return !window.orbiflow.zip.state().open; }), gone = await after(P, 30);
    ok(shut && !gone.zip.open && gone.guest === 0 && gone.page === 1 && same(before, gone), 'shut before its first picture, a guest is shut: the page\'s own figure stands there as it was, and nothing of the patch comes', `(${gone.guest} draws, the figure at ${gone.page})`);
    await ctx.close();
  }
  {
    const { ctx, P } = await openHeld('k=532&print=quotient'), before = await after(P, 0);
    await press(P); await after(P, 2);
    const shut = await P.evaluate(() => { document.getElementById('unf-open').click(); return !window.orbiflow.unfold.state().open; }), gone = await after(P, 40);
    await press(P); await after(P, 2);
    const now = await P.evaluate(() => { document.getElementById('unf-next').click(); return window.orbiflow.unfold.state().playing; }), went = await after(P, 30);
    ok(shut && !gone.unf.open && same(before, gone) && now && went.unf.j > 0, 'and where the stage opens the surface: shut before it began to open, it stands there as it was; opened again, and its key pressed at once, it goes at once', `(at ${went.unf.j.toFixed(3)} of the way half a second after the key)`);
    await ctx.close();
  }

  // ---- Zip; and before the patch is there its key pressed, a hand on it, or two fingers over it
  const keys = [];
  for (const [what, hash] of [['the projective plane', 'k=x&print=quotient&gk=zip'], ['the torus', 'k=oo&print=quotient&gk=zip'], ['a pillow', 'k=2222&print=quotient&gk=zip']]) {
    const { ctx, P } = await openHeld(hash);
    const before = await after(P, 0), asked = await press(P);
    ok(asked === 0, `Zip on ${what}: the press asks the card nothing`, `(${asked} questions)`);
    const wait = await after(P, WAIT);
    keys.push([what, before.prints, wait.prints]);
    ok(wait.zip.open && wait.zip.busy && wait.strip && wait.guest === 0 && wait.page === 1 && same(before, wait),
      `Zip on ${what}: while the programs are made the strip is up, the page's own figure stands there with its print, and nothing of the patch is drawn`, `(${wait.ms.toFixed(0)} ms after the press: ${wait.guest} draws, the figure at ${wait.page})`);
    if (/k=x/.test(hash)) {
      // (pressed, taken back, and pressed again)
      const says = await P.evaluate(() => { const key = document.getElementById('zip-next'); return [1, 2, 3].map(() => { key.click(); return key.dataset.state; }); });
      const kept = await after(P, 4);
      await release(P);
      const at = await going(P), went = await after(P, 1);
      ok(says.join() === 'pause,zip,pause' && kept.guest === 0 && at > 0 && went.guest > 0, `Zip on ${what}: its key pressed before the patch is there says at once that it plays, and plays it when it comes`, `(the key: ${says.join(', ')}; ${at.toFixed(0)} ms after the press)`);
    } else if (/k=2222/.test(hash)) {
      const had = await P.evaluate(() => {
        const c = document.getElementById('zipc'), r = c.getBoundingClientRect(), zip = window.orbiflow.zip;
        c.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, composed: true, deltaX: 40, deltaY: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
        const first = zip.state(), guest = window.__spy.guest;
        document.getElementById('reset3').click();
        return { busy: first.busy, guest, first: first.q, straight: zip.state().q };
      });
      ok(!had.busy && had.guest > 0 && had.first.some((v, i) => Math.abs(v - had.straight[i]) > 0.02), `Zip on ${what}: two fingers that move over it before the patch is there have it at once, and the first step turns it`, `(${had.guest} draws, the eye ${had.first}, and ${had.straight} set right)`);
    } else {
      const had = await P.evaluate(async () => {
        const c = document.getElementById('zipc'), r = c.getBoundingClientRect(), zip = window.orbiflow.zip;
        const hand = (type, x) => c.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: r.left + r.width / 2 + x, clientY: r.top + r.height / 2, pointerId: 7, pointerType: 'mouse', isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
        hand('pointerdown', 0);
        const first = zip.state();
        for (let x = 10; x <= 60; x += 10) { hand('pointermove', x); await window.__step.frame(); }
        const then = zip.state();
        hand('pointerup', 60);
        return { busy: first.busy, guest: window.__spy.guest, first: first.q, then: then.q };
      });
      ok(!had.busy && had.guest > 0 && had.first.some((v, i) => Math.abs(v - had.then[i]) > 0.02), `Zip on ${what}: a hand that comes down before the patch is there has it at once, and turns it`, `(${had.guest} draws, the eye from ${had.first} to ${had.then})`);
    }
    await ctx.close();
  }

  // (the patch wears no print: the prints' key is gone with the press, though the painted figure still stands there. It went when the patch came, under the finger)
  ok(keys.some(([, had]) => had) && keys.every(([, , has]) => !has), 'the prints\' key, which Zip it up has none of, goes with the press and not when the patch comes', `(${keys.map(([what, had, has]) => `${what}: ${had ? 'there' : 'none'} before, ${has ? 'there' : 'none'} after`).join('; ')})`);

  // ---- the Pattern's painter, in which the way ends, and which may never have drawn the Quotient that every surface opens in
  for (const [what, hash, rests] of [['a kaleidoscope, in the Jets', 'k=*642&print=jets', false], ['a cross-cap, in the Jets', 'k=x&print=jets', true]]) {
    const { ctx, P } = await openHeld(hash);
    await P.evaluate(() => { window.__held = false; });
    await press(P);
    const n = await paintedOnTheWay(P), first = rests ? 'its tile rests' : 'the closed figure stands there', ready = rests ? n.tile : n.wait;
    ok(n.end && ready > 0 && n.motion === 0, `Unfold on ${what}: the Pattern's first pictures are painted while ${first}, and none while anything moves`, `(${ready} draws there, ${n.motion} in the ${n.frames} frames of the motion)`);
    await ctx.close();
  }
  {
    const { ctx, P } = await openHeld('k=*642&print=jets');
    await P.evaluate(async () => { window.__held = false; window.orbiflow.setPrint('quotient'); await window.__step.frames(3); window.__spy.pattern = 0; });
    const rest = await after(P, 120);
    ok(!rest.unf.open && rest.pattern > 0, 'and where the Quotient is chosen, and the page left at rest, they are painted then', `(${rest.pattern} draws)`);
    await ctx.close();
  }
  ok(errors.length === err0, 'and nothing went wrong', errors.slice(err0).join(' | ').slice(0, 300));
}, 24);
