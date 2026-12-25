import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';

// The telemetry of 12 to 23 Dec 2026, which he asked to be looked through on Wed 23 Dec ("Look at the fn-telemetry to
// see problems with rendering speed, drops in frames, hitches, fix the most impactful problems"): on his M5 the largest
// single cause of lost pictures was an address written in the middle of a gesture. An extension that follows the page's
// address then read the whole document, five megabytes of it the page's own script: 20 to 45 ms each time, and a turn of
// the Surface wrote three addresses a second. The class: every pane, under every hand that moves it.
//   1. An address is written once the hand has been off for a fifth of a second and the picture rests, not before.
//   2. It is then the address of what is on the screen (his ask of Sun 29 Nov 2026).
//   3. A key of the browser's own (reload, copy the address) and the page going out of sight have it written at once.
//   4. The script's element is not in the document, so that what reads the page whole reads a page.
const NO_SOONER = 200, AFTER = 700;

/** Every address that is written from now on, with how long the hand had been off then, ms. A picture coasts on from a hand that lets go; what a `knob` moves has ended with it. */
const listen = (P, { knob = false } = {}) => P.evaluate((knob) => {
  const log = window.__wrote = [], write = history.replaceState;
  let last = -Infinity;
  for (const type of ['wheel', 'pointermove', 'input']) window.addEventListener(type, (ev) => { if (type !== 'pointermove' || ev.buttons) last = performance.now(); }, { capture: true, passive: true });
  if (knob) for (const type of ['change', 'pointerup']) window.addEventListener(type, () => { last = -Infinity; }, { capture: true, passive: true });
  history.replaceState = function (a, b, u) { log.push({ off: Math.round(performance.now() - last), u: decodeURIComponent(String(u).slice(1)) }); return write.apply(this, arguments); };
}, knob);
const takeLog = (P) => P.evaluate(() => { const got = window.__wrote.slice(); window.__wrote.length = 0; return got; });
const nowIs = (P) => P.evaluate(() => ({ bar: decodeURIComponent(location.hash.slice(1)), due: window.orbiflow.state().address, hand: JSON.stringify(window.orbiflow.unfold.state().hand ?? null) }));

/** Two fingers on a trackpad: strokes of small steps, with a pause between them that is no rest. */
const strokes = async (P, dx, dy, { n = 3, steps = 26, pause = 120 } = {}) => {
  for (let s = 0; s < n; s++) {
    for (let i = 0; i < steps; i++) await P.mouse.wheel(dx, dy);
    if (s < n - 1) await P.waitForTimeout(pause);
  }
};
const pinch = async (P) => { await P.keyboard.down('Control'); for (let i = 0; i < 45; i++) await P.mouse.wheel(0, i % 30 < 20 ? -5 : 4); await P.keyboard.up('Control'); };
const drag = async (P, at) => {
  await P.mouse.down();
  for (let i = 1; i <= 60; i++) await P.mouse.move(at.x + 90 * Math.sin(i / 9), at.y + 60 * Math.sin(i / 13));
  await P.mouse.up();
};
/** Where the knob of a slider stands on the page, and which way it has room. */
const knobOf = async (P, sel) => {
  const el = P.locator(sel).first(), b = await el.boundingBox(), part = await el.evaluate((e) => (Number(e.value) - Number(e.min)) / (Number(e.max) - Number(e.min)));
  return { x: b.x + 8 + part * (b.width - 16), y: b.y + b.height / 2, by: part > 0.5 ? -30 : 30 };
};
const dragKnob = async (P, at) => {
  await P.mouse.down();
  for (let i = 1; i <= 50; i++) { await P.mouse.move(at.x + (at.by * i) / 50, at.y); await P.waitForTimeout(16); }
  await P.mouse.up();
};
const middleOf = async (P, sel) => { const b = await P.locator(sel).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width }; };

section('no address is written while a picture moves: the pattern, the Surface, Unfold and the sliders, under a scroll, a drag and a pinch', async () => {
  const err0 = errors.length, desk = contextOf(pickDevices('laptop')[0]);
  const PANES = [
    ['the pattern, Jets', 'k=246&print=jets', '#c2'],
    ['the pattern, Quotient on the flat torus', 'k=o&print=chain&chart=plane', '#c2'],
    ['the pattern on the sphere', 'k=532&print=jets', '#c2'],
    ['the Surface, Jets', 'k=246&print=jets&tab=surface', '#c3'],
    ['the Surface, painted', 'k=2222&print=chain&tab=surface', '#c3'],
    // (a hand turns the surface while it is open part of the way. From its flat tile on it slides what lies open, which is the Pattern's as it will be at the end, and goes with that: page-open-hand.js. Until Thu 24 Dec
    // 2026 none of the hands moved anything there)
    ['Unfold over the Surface', 'k=333&print=chain&tab=surface&coat=plane&unf=0.25', '#c3'],
    ['Unfold at the flat tile, Jets', 'k=246&print=jets&tab=surface&unf=0.5', '#c3'],
    ['Unfold among the copies', 'k=333&print=chain&tab=surface&unf=0.7', '#c3'],
    ['Unfold on a ball\'s flat tile', 'k=532&print=quotient&tab=surface&unf=0.5', '#c3'],
    ['Unfold on the globe', 'k=532&print=jets&tab=surface&unf=0.97', '#c3'],
    ['Unfold at its pattern, Jets', 'k=246&print=jets&tab=surface&unf=1', '#c2'],
    ['Unfold at its pattern, under Plain', 'k=2222&tab=surface&coat=plane&unf=1', '#c3'],
  ];
  const HANDS = [['a scroll', (P) => strokes(P, 3, 5)], ['a drag', drag], ['a pinch', pinch]];
  for (const [pane, hash, sel] of PANES) {
    const { ctx, page: P } = await openBare(desk, hash);
    await rest(P); await P.waitForTimeout(400);
    await listen(P);
    const said = [];
    let early = 0, right = 0, moved = 0;
    for (const [hand, does] of HANDS) {
      const at = await middleOf(P, sel), before = await nowIs(P);
      await P.mouse.move(at.x, at.y);
      await takeLog(P);
      await does(P, at);
      await rest(P); await P.waitForTimeout(AFTER);
      const wrote = await takeLog(P), now = await nowIs(P), soon = wrote.filter((w) => w.off < NO_SOONER);
      if (now.due !== before.due || now.hand !== before.hand) moved++;
      if (soon.length) early++;
      if (now.bar === now.due) right++;
      said.push(`${hand}: ${wrote.length} written, ${wrote.map((w) => w.off).join(', ')} ms after the hand`);
    }
    ok(moved === HANDS.length && early === 0, `${pane}: no address while it moves`, `(${said.join('; ')})`);
    ok(right === HANDS.length, `${pane}: once it rests, the address is what is on the screen`);
    await ctx.close();
  }

  // What a knob moves, dragged by it for a second and by two fingers over its row.
  const TWIST = '#cards .card[data-open="1"] input[id^="tw"]';
  const KNOBS = [
    ['a cut\'s Twist, the Jets', 'k=oo&print=jets&dec=1', TWIST],
    ['a cut\'s Twist, the Quotient', 'k=3333&p=01a.a23&c=0.31_0.1_1&print=chain&dec=1', TWIST],
    ['Unfold\'s strip', 'k=333&print=chain&tab=surface&coat=plane&unf=0.5', '#unf-range'],
    ['Zip\'s strip', 'k=x&tab=surface&zip=0.5', '#zip-range'],
  ];
  const BY = [['the knob dragged', dragKnob], ['two fingers over it', async (P, at) => { for (let i = 0; i < 50; i++) { await P.mouse.wheel(i % 40 < 20 ? 6 : -5, 0); await P.waitForTimeout(16); } }]];
  for (const [knob, hash, sel] of KNOBS) {
    const { ctx, page: P } = await openBare(desk, hash);
    await rest(P); await P.waitForTimeout(400);
    if (sel === '#zip-range') await P.waitForFunction(() => { const z = window.orbiflow.zip.state(); return z.open && z.drawn && !z.busy; }, null, { timeout: 60000 }).catch(() => {});
    if (!(await P.locator(sel).first().isVisible())) { ok(false, `${knob}: it is in sight`); await ctx.close(); continue; }
    await P.locator(sel).first().scrollIntoViewIfNeeded();
    await listen(P, { knob: true });
    const said = [];
    let early = 0, right = 0, moved = 0;
    for (const [hand, does] of BY) {
      const at = await knobOf(P, sel), before = (await nowIs(P)).due;
      await P.mouse.move(at.x, at.y);
      await takeLog(P);
      await does(P, at);
      await rest(P); await P.waitForTimeout(AFTER);
      const wrote = await takeLog(P), now = await nowIs(P);
      if (now.due !== before) moved++;
      if (wrote.some((w) => w.off < NO_SOONER)) early++;
      if (now.bar === now.due) right++;
      said.push(`${hand}: ${wrote.length} written, ${wrote.map((w) => (Number.isFinite(w.off) ? w.off + ' ms after the hand' : 'let go')).join(', ')}`);
    }
    ok(moved === BY.length && early === 0, `${knob}: no address while it moves`, `(${said.join('; ')})`);
    ok(right === BY.length, `${knob}: once it is let go, the address is what is on the screen`);
    await ctx.close();
  }

  const { ctx, page: P } = await openBare(desk, 'k=246&print=jets&tab=surface');
  await rest(P); await P.waitForTimeout(400);
  await listen(P);
  const at = await middleOf(P, '#c3');
  await P.mouse.move(at.x, at.y);
  await strokes(P, 4, 2, { n: 1, steps: 30 });
  const key = await P.evaluate(() => {
    const before = decodeURIComponent(location.hash.slice(1));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Meta', metaKey: true }));
    return { before, bar: decodeURIComponent(location.hash.slice(1)), due: window.orbiflow.state().address };
  });
  ok(key.bar === key.due && key.before !== key.due, 'the first key of a reload, or of copying the address, has it written at once, in the middle of a turn');
  await rest(P); await P.waitForTimeout(AFTER);
  const last = await nowIs(P);
  ok(last.bar === last.due, 'and it is written again where the turn ends');
  const size = await P.evaluate(() => ({ scripts: document.scripts.length, chars: document.documentElement.outerHTML.length, build: String(window.__ORBIFLOW_BUILD__ || '') }));
  ok(size.scripts === 0 && size.chars < 600000 && size.build !== '', 'the page\'s script is not in the document that it runs', `(the document is ${size.chars} characters)`);
  await waitFrames(P, 2);
  await ctx.close();
  ok(errors.length === err0, 'and nothing went wrong', errors.slice(err0).join(' | ').slice(0, 300));
}, 30);
