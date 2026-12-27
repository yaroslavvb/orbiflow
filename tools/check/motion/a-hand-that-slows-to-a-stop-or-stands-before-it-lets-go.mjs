import { section, ok, open, rest } from '../harness.mjs';
import { turnBy } from '../helpers/turn-by.mjs';

// ---- a picture let go by a hand that had slowed to a stop, or stood (his note of Sun 6 Dec 2026, 13:03, of 22∞:
// "When I drag and release, there is a little jerk, so it basically stops and then starts going again. So this jerk
// is kind of noticeable, so I need to get rid of it"). A picture that was let go ran on at the hand's mean speed over
// its last 90 ms whenever the hand had made its last move less than 70 ms before: so did one let go by a hand that
// had slowed to a stop, and one let go by a hand that had stood three frames. release.js.
section('his note of Sun 6 Dec 2026, 13:03: a hand that slows to a stop, or stands, before it lets go leaves the picture where it is; one that lets go as it moves sends it on as before', async () => {
  const TAU = 500, END = 0.02, EVERY = 10, SLACK = 1.25, RAMP = 30, TURN = 0.008; // (release.js: RUN_TAU, RUN_END, REST_SLACK, REST_RAMP; turn.js: SPIN_TURN)
  /**
   * In the page: a pointer comes down on `sel`, makes the moves `xs` (px to the right of where it came down), EVERY
   * ms apart BY THE EVENTS' OWN TIMES, and lets go o.hold ms after the last of them, by those times too. The page
   * reads them (release.js), so a timer of this check that fires late is no rest of the hand and no slowing.
   * What comes back: how far the picture went under the hand, and after it (px; of the 3D figure: its three turns),
   * and whether it was running two frames after the hand let go.
   */
  const hand = (pg, sel, xs, o = {}) => pg.evaluate(async ([sel, xs, o, EVERY]) => {
    const box = document.querySelector(sel).getBoundingClientRect(), cx = box.left + box.width / 2 - xs[xs.length - 1] / 2, cy = box.top + box.height / 2;
    const el = document.elementFromPoint(cx, cy), fr = () => new Promise((res) => requestAnimationFrame(() => res(0))), wait = (ms) => new Promise((res) => setTimeout(res, ms));
    const t0 = performance.now(), fig = sel === '#c3';
    const ev = (type, x, at) => { const e = new PointerEvent(type, { pointerId: o.id || 77, pointerType: o.type || 'mouse', isPrimary: true, clientX: cx + x, clientY: cy, bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }); Object.defineProperty(e, 'timeStamp', { value: t0 + at }); el.dispatchEvent(e); };
    const scale = fig ? 1 : (() => { const pv = window.orbiflow.paintView(); return window.orbiflow.state().kind === 'E' ? pv.scaleE : pv.originScale; })();
    const mark = () => (fig ? [...window.orbiflow.stage.q] : window.orbiflow.trip());
    const m0 = mark();
    ev('pointerdown', 0, 0);
    let at = 0;
    for (const x of xs) { await wait(EVERY); at += EVERY; ev('pointermove', x, at); }
    ev('pointerup', xs[xs.length - 1], at + (o.hold || 0));
    const m1 = mark();
    await fr(); await fr();
    const going = window.orbiflow.state().moving;
    for (let i = 0; i < 1500 && (window.orbiflow.state().moving || i < 8); i++) await fr();
    const m2 = mark();
    return fig ? { q0: m0, q1: m1, q2: m2, going } : { under: (m1 - m0) * scale, after: (m2 - m1) * scale, all: (m2 - m0) * scale, going, kind: window.orbiflow.state().kind, on: el.id };
  }, [sel, xs, o, EVERY]);
  // the hands: one at 8 px a move, and one that comes in at twice that and slows evenly to a stop at its last move
  const even = (step, n = 10) => Array.from({ length: n }, (_, i) => step * (i + 1));
  const slowing = (far, n = 10) => Array.from({ length: n }, (_, i) => far * (1 - ((n - 1 - i) / n) ** 2));
  const V = 8 / EVERY, thrown = (V - END) * TAU, half = (0.5 * V - END) * TAU, mean = (slowing(80)[9] - slowing(80)[0]) / (9 * EVERY), before = (mean - END) * TAU;
  const px = (x) => `${x.toFixed(1)} px`;
  // (how far a picture goes beyond the hand's own 80 px. The moves that a mouse has made since the last picture, three of these at the most, are played out with the run since Fri 25 Dec 2026: until then they were made at one
  // stroke as it let go, and the run's first step with them)
  const beyond = (h) => h.all - 80, isUnder = (h) => h.under < 81 && h.under > 80 - 3.1 * 8;

  // -- the picture of 22∞ under a mouse: the page as it opens, as he had it
  let { ctx, page: F } = await open({ viewport: { width: 1280, height: 800 } }, 'k=22i', true, true);
  await rest(F);
  const a = await hand(F, '#c2', even(8));
  ok(a.kind === 'E' && isUnder(a) && a.going && Math.abs(beyond(a) / thrown - 1) < 0.04,
    '22∞ under a mouse that lets go as it moves, 0.8 px a ms: the picture runs on as far as a run of that speed goes, as before', `(${px(a.under)} under the hand, ${px(beyond(a))} beyond its 80; a run of that speed goes ${px(thrown)})`);
  await F.keyboard.press('Home'); await rest(F);
  const b = await hand(F, '#c2', slowing(80));
  ok(Math.abs(b.under - 80) < 1 && !b.going && Math.abs(b.after) < 0.5,
    'a mouse that slows evenly to a stop and then lets go: the picture stays where the hand left it (it "basically stops and then starts going again", his note: the rule before sent it on at the hand\'s mean speed)', `(${px(b.under)} under the hand, ${px(b.after)} after it; the hand's mean speed over its last 90 ms was ${mean.toFixed(2)} px a ms, a run of ${px(before)})`);
  await F.keyboard.press('Home'); await rest(F);
  const c = await hand(F, '#c2', even(8), { hold: 45 });
  ok(Math.abs(c.under - 80) < 1 && !c.going && Math.abs(c.after) < 0.5,
    'a mouse that stands 45 ms before it lets go: the picture stays (it ran on whole, after standing three frames)', `(${px(c.under)} under the hand, ${px(c.after)} after it)`);
  await F.keyboard.press('Home'); await rest(F);
  const d = await hand(F, '#c2', even(8), { hold: SLACK * EVERY + RAMP / 2 });
  ok(d.going && Math.abs(beyond(d) / half - 1) < 0.06,
    `one that stands ${SLACK * EVERY + RAMP / 2} ms (a step of its own moves and a quarter, and half of the ${RAMP} ms it takes to lose all): the picture runs on at half the speed`, `(${px(beyond(d))} beyond the hand; a run of half that speed goes ${px(half)})`);
  await F.keyboard.press('Home'); await rest(F);
  const e = await hand(F, '#c2', even(8), { hold: SLACK * EVERY - 0.5 });
  ok(e.going && Math.abs(beyond(e) / thrown - 1) < 0.04, 'and one whose last move is a step old when it lets go, as a moving hand\'s is: all of the run', `(${px(beyond(e))} beyond the hand)`);
  await ctx.close();

  // -- a finger: its moves are played out by a filter, so the whole way is compared, with the way of a finger that rests long
  ({ ctx, page: F } = await open({ viewport: { width: 1180, height: 820 }, hasTouch: true }, 'k=22i', true, true));
  await rest(F);
  const t0 = await hand(F, '#c2', slowing(80), { type: 'touch', hold: 450 });
  await F.keyboard.press('Home'); await rest(F);
  const t1 = await hand(F, '#c2', slowing(80), { type: 'touch' });
  await F.keyboard.press('Home'); await rest(F);
  const t2 = await hand(F, '#c2', even(8), { type: 'touch' });
  await F.keyboard.press('Home'); await rest(F);
  const t3 = await hand(F, '#c2', even(8), { type: 'touch', hold: 45 });
  ok(Math.abs(t0.all - 80) < 1.5 && Math.abs(t1.all - t0.all) < 1.5 && Math.abs(t3.all - 80) < 1.5 && t2.all > 80 + 0.8 * thrown,
    'a finger on 22∞ that slows to a stop and lifts, or stands 45 ms and lifts, takes the picture as far as its own stroke goes, no further; one that lifts as it moves sends it on', `(${px(t1.all)} and ${px(t3.all)} in all, against ${px(t0.all)} for a finger that rests long before it lifts; thrown, ${px(t2.all)})`);
  await ctx.close();

  // -- the commas (the pane's picture) and a hyperbolic picture: the same rule
  ({ ctx, page: F } = await open({ viewport: { width: 1280, height: 800 } }, 'k=3333&print=commas', true, true));
  await rest(F);
  const p0 = await hand(F, '#slot-main', slowing(80));
  await F.keyboard.press('Home'); await rest(F);
  const p1 = await hand(F, '#slot-main', even(8));
  ok(p0.on === 'p2' && p0.under > 40 && !p0.going && Math.abs(p0.after) < 0.5 && p1.going && p1.after > 0.5 * thrown,
    'the commas of 3333 (the hand is on the pane\'s picture there): slowed to a stop it stays, thrown it runs on', `(the hand on ${p0.on}; ${px(p0.under)} under it and ${px(p0.after)} after it, slowing${p0.going ? ', still running' : ''}; ${px(p1.after)} after the thrown one${p1.going ? '' : ', not running'}, as lengths at the middle)`);
  await ctx.close();
  ({ ctx, page: F } = await open({ viewport: { width: 1280, height: 800 } }, 'k=237', true, true));
  await rest(F);
  const h0 = await hand(F, '#c2', slowing(80));
  await F.keyboard.press('Home'); await rest(F);
  const h1 = await hand(F, '#c2', even(8), { hold: 45 });
  await F.keyboard.press('Home'); await rest(F);
  const h2 = await hand(F, '#c2', even(8));
  ok(h0.kind === 'H' && !h0.going && Math.abs(h0.after) < 0.5 && !h1.going && Math.abs(h1.after) < 0.5 && h2.going && h2.after > 0.5 * thrown,
    '237 in the Poincaré disc: slowed to a stop, or stood 45 ms, the picture stays; thrown, it runs on', `(${px(h0.after)}, ${px(h1.after)} and ${px(h2.after)} after the hand, as lengths at the middle)`);
  await ctx.close();

  // -- the 3D figure of 22∞: the same rule turns it (half the speed, so that the run is under half a turn)
  ({ ctx, page: F } = await open({ viewport: { width: 1280, height: 800 } }, 'k=22i&tab=surface', true, true));
  await rest(F);
  const ang = (q) => Math.hypot(...turnBy(q.q1, q.q2)), stroke = (q) => Math.hypot(...turnBy(q.q0, q.q1));
  const turned = (0.5 * V - END) * TAU * TURN;
  const f0 = await hand(F, '#c3', even(4));
  await F.keyboard.press('Home'); await rest(F);
  const f1 = await hand(F, '#c3', slowing(40));
  await F.keyboard.press('Home'); await rest(F);
  const f2 = await hand(F, '#c3', even(4), { hold: 45 });
  // (the figure turns by the hand's moves once it has gone 5 px: of the even hand's 40 px the first 4 turn nothing)
  ok(Math.abs(stroke(f0) - 36 * TURN) < 1e-6 && f0.going && Math.abs(ang(f0) / turned - 1) < 0.05 && Math.abs(stroke(f1) - 40 * TURN) < 1e-6 && ang(f1) < 1e-9 && Math.abs(stroke(f2) - 36 * TURN) < 1e-6 && ang(f2) < 1e-9,
    'the 3D figure of 22∞ under a mouse: let go as it moves it turns on as far as a run of that speed goes; slowed to a stop, or stood 45 ms, it stays where the hand left it', `(the strokes turn it ${stroke(f0).toFixed(3)}, ${stroke(f1).toFixed(3)} and ${stroke(f2).toFixed(3)} radians; let go as it moved it turned on ${ang(f0).toFixed(3)}${f0.going ? '' : ', not running'}, a run of that speed ${turned.toFixed(3)}; after the other two ${ang(f1).toExponential(1)} and ${ang(f2).toExponential(1)})`);
  await ctx.close();
}, 10);
