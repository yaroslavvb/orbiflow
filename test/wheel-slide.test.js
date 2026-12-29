// Two fingers on a trackpad slide any slider of the page. His note of Sat 12 Dec 2026, 19:50, in Unfold: "the slider
// should support the two-fingered left and right ... I shouldn't need to click the button. I should be able to slide
// left and right with two fingers, and it will advance the animation left and right."
import test, { beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { wheelSlide } from '../src/wheel-slide.js';
import { fakeClock } from './_clock.js';
import { pageSrc } from './support/page-src.js';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');

/** A range input as a browser keeps one: its value within its ends, on its steps. */
class Slider extends EventTarget {
  constructor({ min = 0, max = 1, step = 'any', value = 0, width = 200 } = {}) { super(); Object.assign(this, { min: String(min), max: String(max), step: String(step), width, disabled: false }); this._v = String(value); }
  get value() { return this._v; }
  set value(v) { const lo = Number(this.min), hi = Number(this.max), st = Number(this.step); let x = Math.max(lo, Math.min(hi, Number(v) || 0)); if (st > 0) x = Math.min(hi, lo + Math.round((x - lo) / st) * st); this._v = String(Number(x.toFixed(9))); }
  getBoundingClientRect() { return { width: this.width }; }
}
const wheel = (dx, dy = 0, more = {}) => Object.assign(new Event('wheel', { cancelable: true }), { deltaX: dx, deltaY: dy, deltaMode: 0, ctrlKey: false, ...more });
const hear = (el) => { const log = []; for (const type of ['input', 'change']) el.addEventListener(type, () => log.push(type + ' ' + el.value)); return log; };
// (the slider's rest, 180 ms after the last move, is a timer: each test's timers are a clock of its own, which a wait moves
// on, so no test sleeps on the wall clock and none goes by a busy machine's late timer: _clock.js)
let clock = null;
beforeEach(() => { clock = fakeClock().install(['timers']); });
afterEach(() => { clock.uninstall(); });
const wait = (ms) => clock.tick(ms);

test('the knob goes as far as the fingers, the way they go, and says so once they are still', async () => {
  const s = new Slider({ value: 0.2 }), log = hear(s);
  let begun = 0;
  wheelSlide(s, { track: () => 400, onStart: () => begun++ });
  const took = [];
  for (let i = 0; i < 10; i++) { const ev = wheel(-8); s.dispatchEvent(ev); took.push(ev.defaultPrevented); }   // (macOS: fingers right, a negative deltaX)
  assert.ok(Math.abs(Number(s.value) - 0.4) < 1e-9, `80 px of 400: ${s.value}`);
  assert.ok(took.every(Boolean), 'the page does not scroll, and does not go back a page');
  assert.equal(begun, 1, 'a slide begins once');
  assert.ok(log.length === 10 && log.every((l) => l.startsWith('input')));
  await wait(260);
  assert.equal(log.at(-1), 'change 0.4');
  s.dispatchEvent(wheel(8)); assert.ok(Math.abs(Number(s.value) - 0.38) < 1e-9, 'and back'); assert.equal(begun, 2, 'the next slide is another');
  for (let i = 0; i < 100; i++) s.dispatchEvent(wheel(-20));
  assert.equal(Number(s.value), 1, 'to the end and no further');
  await wait(260);
});

test('up and down is the page\'s, a pinch is nobody\'s here, and a slider that is off stays', async () => {
  const s = new Slider({ value: 0.5 }), log = hear(s);
  wheelSlide(s);
  for (let i = 0; i < 6; i++) { const ev = wheel(i % 2 ? 1 : -1, 30); s.dispatchEvent(ev); assert.equal(ev.defaultPrevented, false); }
  const side = wheel(-30, 2); s.dispatchEvent(side); assert.equal(side.defaultPrevented, false, 'a slide that began up and down goes on so');
  await wait(260);
  s.dispatchEvent(wheel(-30, 0, { ctrlKey: true }));
  s.disabled = true; s.dispatchEvent(wheel(-30));
  assert.equal(s.value, '0.5'); assert.deepEqual(log, []);
});

test('on a slider with steps the small moves add up, and the other way of scrolling is turned round', async () => {
  const s = new Slider({ step: 0.05, value: 0.5, width: 200 });
  wheelSlide(s);
  for (let i = 0; i < 20; i++) s.dispatchEvent(wheel(-1));
  assert.ok(Math.abs(Number(s.value) - 0.6) < 1e-9, `20 px of 200: ${s.value}`);
  await wait(260);
  for (let i = 0; i < 20; i++) s.dispatchEvent(wheel(1, 0, { webkitDirectionInvertedFromDevice: false }));
  assert.ok(Math.abs(Number(s.value) - 0.7) < 1e-9, 'with natural scrolling off the fingers going right give a positive deltaX');
  await wait(260);
});

test('a slow creep with pauses in it goes as far as one slide; a value set meanwhile by other means is where the next begins', async () => {
  const s = new Slider({ step: 0.05, value: 0.5, width: 200 });
  wheelSlide(s);
  for (let i = 0; i < 4; i++) { for (let k = 0; k < 4; k++) s.dispatchEvent(wheel(-1)); await wait(230); }   // (4 px of 200 are less than half a step)
  assert.ok(Math.abs(Number(s.value) - 0.6) < 1e-9, `16 px of 200 in four parts, 0.08 and so the step at 0.6: ${s.value}`);
  s.value = 0.3;
  for (let k = 0; k < 4; k++) s.dispatchEvent(wheel(-1));
  assert.ok(Math.abs(Number(s.value) - 0.3) < 1e-9, `from 0.3 and not from what was left over at 0.6: ${s.value}`);
  for (let k = 0; k < 4; k++) s.dispatchEvent(wheel(-1));
  assert.ok(Math.abs(Number(s.value) - 0.35) < 1e-9, s.value);
  await wait(260);
});

test('every slider of the page has it', () => {
  const ids = [...read('src/page.template.html').matchAll(/<input type="range" id="([\w-]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids.sort(), ['cut-range', 'jet-curl', 'jet-kick', 'jet-speed', 'jet-trail', 'nozzle-range', 'path-rate', 'unf-range', 'view-param', 'view-zoom', 'visc-range', 'wells-range', 'zip-range'], 'a new slider comes with two fingers: name it here and where it gets them');
  const has = (file, text) => assert.ok(read(file).includes(text), `${file}: ${text}`);
  has('src/unfoldview.js', "wheelSlide(els.range, { over: els.nav || els.scrub, track: () => railTrack(els.scrub), onStart: handOn });");
  has('src/zipview.js', "wheelSlide(els.range, { over: els.nav || els.scrub, track: () => railTrack(els.scrub), onStart: grab });");
  has('src/path-pop.js', 'wheelSlide(rate, { over: rate.parentElement || rate });');
  has('src/view-pop-rows.js', 'wheelSlide(zoomIn, { over: zoomIn.parentElement || zoomIn });');
  has('src/view-pop-rows.js', 'wheelSlide(paramIn, { over: paramIn.parentElement || paramIn });');
  has('src/print-settings.js', 'wheelSlide(range, { over: row, onStart: tune });');
  has('src/print-settings.js', 'wheelSlide(viscRangeEl, { over: printViscEl || viscRangeEl, onStart: () => setPrintTuning(true) });');
  has('src/print-settings.js', 'wheelSlide(wellsRangeEl, { over: printWellsEl, onStart: tuneWells });');
  has('src/print-settings.js', 'wheelSlide(cutRangeEl, { over: printCutEl, onStart: tuneCut });');
  has('src/print-settings.js', 'wheelSlide(range, { over: range.parentElement, onStart: tuneStyle });');
  has('src/cut-card.js', 'for (const el of [len, tw]) if (el) wheelSlide(el);');
  assert.ok(pageSrc().includes("nav: $('zip-nav')"));
});
