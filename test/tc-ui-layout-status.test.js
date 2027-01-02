// Isolated unit tests for the 6 Hub UI/layout/status-bar requests on branch agy/tc-ui:
//   n-1213-125649: drop explanation sentences under Time + Color
//   n-1214-142530: put Color first and Time second in Time + Color, opening on Color
//   n-1214-161110: reposition floating cards under .win-foot when #sig-pad opens or closes
//   n-1213-140445: drop ' (page)' after the skip count in the status bar
//   n-1213-144642: hold the status line's script size steady while zooming in and out
//   n-1214-144244: disable double-tap page zoom via touch-action: manipulation without breaking none/pan-y
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { plainHalf } from '../src/tc-ui.js';
import { barMoved, watchBar } from '../src/float-place.js';
import { createPageMeter } from '../src/page-meter.js';
import { makeModel } from '../src/model.js';
import { baseFluidDomain } from '../src/fluid-domain.js';
import { uiSrc, tcSrc } from './support/page-src.js';
import { cardPage } from './support/card-page.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('n-1213-125649: plainHalf drops all instructional filler sentences across Time, Color, and Any permutation', () => {
  const open = { parts: [2, 3, 4, 5, 6, 8, 12], part: 2, turn: 2, empty: [] };
  assert.deepEqual(plainHalf('time', { ...open, m: 2, here: true }), { bare: false, note: '' });
  assert.deepEqual(plainHalf('color', { ...open, n: 2, here: true, generic: false }), { bare: false, note: '' });
  assert.deepEqual(plainHalf('color', { ...open, n: 3, here: false, generic: true }), { bare: false, note: '' });
  // Honest reasons when nothing can be set stay intact (Principle 6)
  assert.deepEqual(plainHalf('time', { ...open, m: 3, here: false }), { bare: false, note: 'No offsets in thirds of the period on this surface.' });
  assert.deepEqual(plainHalf('color', { ...open, turn: 3, empty: [2], n: 2, here: false, generic: false }), { bare: false, note: 'No coloring of this surface in 2 colors.' });
  assert.deepEqual(plainHalf('time', { parts: [], part: 0, turn: 0, empty: [], m: 2, here: false }), { bare: true, note: 'No offsets here' });
  assert.deepEqual(plainHalf('color', { parts: [], part: 0, turn: 0, empty: [], n: 2, here: false, generic: false }), { bare: true, note: 'No offsets here' });
});

test('n-1214-142530: Time + Color opens on Color and puts Color before Time in the tablist', async (t) => {
  const { createTcDialog } = await import('../src/tc-ui.js'), { pop } = cardPage(t), m = makeModel('*642'), base = baseFluidDomain(m);
  // (Coupled is the third, where the print has it: his ask of Mon 28 Dec 2026, 18:27, "I want to have the third tab")
  for (const [couples, tabs] of [[false, ['color', 'time']], [true, ['color', 'time', 'coupled']]]) {
    const card = createTcDialog({ pop, page: { view: { m } }, getBase: () => base, overlay: null, still: () => false, couples: () => couples });
    card.open();
    assert.equal(card.state().tab, 'color', 'opens on Color by default');
    assert.deepEqual([...pop.innerHTML.matchAll(/id="tc-tab-(\w+)"/g)].map(([, id]) => id), tabs, 'Color tab button is rendered before Time tab button');
    card.close();
  }
});

test('n-1214-161110: watchBar + barMoved notify all floating cards under the bar and clean up on unsubscribe', () => {
  let callsA = 0, callsB = 0;
  const resized = [];
  const fakeDoc = {
    defaultView: {
      addEventListener: (ev, fn) => { if (ev === 'resize') resized.push(fn); },
      removeEventListener: (ev, fn) => { const i = resized.indexOf(fn); if (i >= 0) resized.splice(i, 1); },
    },
    getElementById: () => null,
  };
  const stopA = watchBar(fakeDoc, () => { callsA++; });
  const stopB = watchBar(fakeDoc, () => { callsB++; });
  barMoved();
  assert.equal(callsA, 1);
  assert.equal(callsB, 1);
  assert.equal(resized.length, 2);
  stopA();
  barMoved();
  assert.equal(callsA, 1, 'unsubscribed card is not moved');
  assert.equal(callsB, 2, 'active card still moves');
  assert.equal(resized.length, 1);
  stopB();
  assert.equal(resized.length, 0);

  // Wiring check: showPad calls barMoved(), and both #tc-pop and #path-pop use watchBar (#path-pop by the frame it
  // shares with the other cards of the bar, pop-card.js)
  const ui = uiSrc();
  const tc = tcSrc();
  const pp = read('src/pop-card.js');
  assert.match(ui, /const showPad = \(on\) => \{[^}]*pad\.hidden = !on;\s*barMoved\(\);\s*\};/);
  assert.ok(tc.includes('watchBar(pop.ownerDocument, stand)'));
  assert.ok(pp.includes('watchBar(pop.ownerDocument, place)'));
  assert.match(read('src/path-pop.js'), /createPopFrame\(\{ pop, key: deps\.key, place,/);
});

test('n-1213-140445 & n-1213-144642: status bar omits (page) and holds script size steady across zoom/grade/ghost changes', (t) => {
  const prevWin = globalThis.window;
  globalThis.window = { devicePixelRatio: 2 };
  t.after(() => { if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin; });
  let fontPx = 11, painted = '';
  const ctx = {
    set font(v) { const m = /(\d+(?:\.\d+)?)px/.exec(v); if (m) fontPx = Number(m[1]); },
    get font() { return `${fontPx}px monospace`; },
    setTransform() {}, clearRect() { painted = ''; }, beginPath() {}, arc() {}, stroke() {}, fill() {}, fillText(s) { painted += s; },
    measureText: (s) => ({ width: s.length * fontPx * 0.56 }),
  };
  let canvasW = 336;
  const canvas = { width: 672, height: 32, get clientWidth() { return canvasW; }, getContext: () => ctx };
  const meter = createPageMeter({
    host: 'localhost',
    fpsCanvas: canvas,
    getMotionPacer: () => ({ hz: () => 120, div: () => 2 }),
    isDark: () => true,
    getTimes: () => null,
    getSkipLog: () => null,
  });
  meter.setQualityNow({ tier: 0, mode: 'auto' });
  meter.sizeLatencyCanvas();

  // 1) No "(page)" in status bar text, nor any other word of what was timed: where that is the page alone the rate has an asterisk, and the
  // rest is in the line's note. (His ask of Thu 17 Dec 2026, 12:36: "Simplify the telemetry line so it's shorter". The Hertz, the sharpness and the
  // level of quality left it as well, and since Sat 19 Dec, 16:23, it counts hitches, a late start and a skip of one draw together)
  assert.match(meter.meterFace().text, /^\S+ fps · 0 hitches · 0 pops$/);
  const paintAs = (as) => { const { px } = meter.syncApi().paintAs(as); return { px, painted }; };
  assert.equal(paintAs({ fps: '57', fpsUnit: 'fps*', hitchText: '3 hitches', pops: '1 pop', scope: ' (page)', hz: '120', grade: 'soft', quality: 'low' }).painted.replace(/\s*·\s*/g, ' · '), '57 fps* · 3 hitches · 1 pop', 'what is painted is the rate and the counts');

  // 2) At iPad width (336px), px stays 11 across rest, soft, blurry, pops, and ghosts
  const fits = [
    paintAs({ fps: '60', hitchText: '0 hitches', pops: '0 pops', ghost: '' }),
    paintAs({ fps: '60', hitchText: '14 hitches', pops: '0 pops', ghost: '25 ghosts' }),
    paintAs({ fps: '60', hitchText: '114 hitches', pops: '2 pops', ghost: '89 ghosts' }),
    paintAs({ fps: '60', hitchText: '0 hitches', pops: '0 pops', ghost: '' }),
  ];
  assert.ok(fits[1].painted.includes('14 hitches') && fits[2].painted.includes('89 ghosts'), `each is painted: ${JSON.stringify(fits)}`);
  assert.deepEqual(fits.map((f) => f.px), [11, 11, 11, 11], `px changed across iPad zoom states: ${JSON.stringify(fits)}`);

  // 3) On an ultra-narrow canvas (200px; 220 while the line had its other words) where live paint MUST shrink px below 11, live px stays monotonic (never oscillates small -> large) until reset or resize
  canvasW = 200;
  meter.sizeLatencyCanvas();
  const narrowBasePx = meter.getMeterFit().px;
  const tBase = Math.ceil(performance.now()) + 1200;
  meter.fidelity.sampleGhosting({ stepPx: 22, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: false, t: tBase });
  meter.fidelity.sampleGhosting({ stepPx: 22, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: false, t: tBase + 250 });
  meter.paintLatency(true, tBase + 250);
  const narrowGhostPx = meter.getMeterFit().px;
  assert.ok(narrowGhostPx <= narrowBasePx && narrowGhostPx < 11, `narrow viewport shrank (${narrowBasePx} -> ${narrowGhostPx})`);
  // Clear ghosting without resetting meter: px must hold steady at narrowGhostPx instead of bouncing back up
  meter.fidelity.reset();
  meter.paintLatency(true, tBase + 500);
  assert.equal(meter.getMeterFit().px, narrowGhostPx, 'live px holds steady instead of oscillating back up');
  // Clicking reset or resizing back to iPad width restores 11 px
  canvasW = 336;
  meter.sizeLatencyCanvas();
  assert.equal(meter.getMeterFit().px, 11, 'resizing to iPad width restores 11 px');
  meter.fidelity.dispose();

  // Hub #194.1 regression guard: .fps-hide::after must have 0 downward overhang so it never covers #new-build below .fps-row
  const css = read('src/page.css');
  assert.match(css, /\.fps-hide::after\s*\{[^}]*inset:\s*-6px\s+-4px\s+0\s+-2px;/);
});

test('n-1214-144244: page.css sets touch-action: manipulation globally via zero-specificity rule while preserving none and pan-y', () => {
  const css = read('src/page.css');
  assert.match(css, /:where\(\*\)\s*\{\s*touch-action:\s*manipulation;\s*\}/);
  assert.match(css, /html\s*\{[^}]*touch-action:\s*manipulation;/);
  // (and two fingers magnify nothing either, but where the page is magnified already: test/keys-after-a-press.test.js, and in Chromium tools/check/ui/a-pinch-over-a-key-or-a-card-is-the-pictures.mjs. Not in Safari on glass, which takes the double tap for its own under `pan-x pan-y`)
  assert.match(css, /@supports not \(-webkit-touch-callout: none\) \{ html:not\(\[data-magnified\]\) \{ touch-action: pan-x pan-y; \} \}/);
  // (the book, which lies over all of a phone's page, gives the browser one finger alone: a page that was enlarged stayed so for as long as the book was up)
  const book = /\n\.famous-body \{[^}]*touch-action: (\w[\w-]*);/.exec(css); assert.ok(book); assert.ok(/pinch-zoom|manipulation|auto/.test(book[1]) || /html\[data-magnified\] \.famous-body \{ touch-action: pan-y pinch-zoom; \}/.test(css), 'two fingers bring an enlarged page back over the book too');
  // Higher-specificity rules for interactive canvases/stages/grips/dials/wires and scrollable controls remain after it
  const iGlobal = css.indexOf(':where(*)');
  for (const needle of [
    '.stage {',
    '.stage > canvas,',
    '.zip-stage > canvas {',
    '.jscrub {',
    '.path-dial {',
    '.tc-perm-strip {',
    '.famous-tile {',
  ]) {
    const idx = css.indexOf(needle);
    assert.ok(idx > iGlobal, `${needle} must appear after :where(*) touch-action rule`);
  }
});
