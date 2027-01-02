// The figure with the box of balls, in a small stand-in for a browser: what it shows and says belongs to the film that was asked for, however quickly one asks for another.
import assert from 'node:assert/strict';
import { test } from 'node:test';

// ---- the stand-in: elements that only remember, a pen that writes down where it put each ball and its shadow since the table was last laid, and pictures that come when next() asks for them
class Node_ {
  constructor(tag) { Object.assign(this, { tag, attrs: {}, kids: [], heard: {}, dataset: {}, clientWidth: 900, width: 0, height: 0, value: '0', style: { setProperty() {} } }); }
  setAttribute(k, v) { this.attrs[k] = `${v}`; } getAttribute(k) { return this.attrs[k] ?? null; } removeAttribute(k) { delete this.attrs[k]; }
  append(...kids) { this.kids.push(...kids); } replaceChildren(...kids) { this.kids = kids; }
  get textContent() { return this.kids.map((k) => (k instanceof Node_ ? k.textContent : `${k}`)).join(''); } set textContent(v) { this.kids = [v]; }
  set className(v) { this.attrs.class = v; } get className() { return this.attrs.class ?? ''; }
  get classList() { return { add() {}, remove() {}, toggle: (name, on) => { this.attrs[name] = on; }, contains: (name) => !!this.attrs[name] }; }
  addEventListener(type, f) { (this.heard[type] ??= []).push(f); } removeEventListener() {} contains() { return true; } closest() { return null; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 900, height: 517, right: 900, bottom: 517 }; }
  getContext() { const canvas = this, pen = { discs: [], drawImage(what, x, y) { if (x === 0 && y === 0) pen.discs = []; else pen.discs.push([x + what.width / 2, y + what.height / 2, what.width]); } }; for (const f of ['beginPath', 'fill', 'arc', 'fillRect']) pen[f] = () => {}; for (const f of ['createRadialGradient', 'createLinearGradient']) pen[f] = () => ({ addColorStop() {} }); return (canvas.pen = pen); }
  all() { return [this, ...this.kids.flatMap((k) => (k instanceof Node_ ? k.all() : []))]; }
  named(name) { return this.all().filter((e) => e.className.split(' ').includes(name)); }
}
const pictures = new Map(), watchers = []; let ids = 0, clock = 0, calm = false;
Object.assign(globalThis, {
  document: Object.assign(new Node_('document'), { createElement: (tag) => new Node_(tag), createElementNS: (_, tag) => new Node_(tag) }), addEventListener() {}, removeEventListener() {}, devicePixelRatio: 1,
  matchMedia: (q) => ({ matches: q.includes('reduced') && calm, addEventListener() {} }), getComputedStyle: () => ({ getPropertyValue: () => '' }), ResizeObserver: class { observe() {} },
  requestAnimationFrame: (f) => { pictures.set(++ids, f); return ids; }, cancelAnimationFrame: (id) => pictures.delete(id),
  IntersectionObserver: class { constructor(f) { this.f = f; watchers.push(this); } observe() {} disconnect() {} },
});
/** The next picture of the browser, a sixtieth of a second later. */
const next = () => { clock += 1000 / 60; const now = [...pictures.values()]; pictures.clear(); for (const f of now) f(clock); };
const { HALF } = await import('../tutorial/particles.js'), { RAIL } = await import('../tutorial/table.js');
const { BALLS } = await import('../tutorial/balls.js'), { grains, solveParticles } = await import('../tutorial/particles.js');

const says = ({ knocks, mixed }) => `${knocks.length.toLocaleString('en')} knocks, ${mixed.length} of them between red and blue`, WAIT = 'counting the knocks …';
const films = Object.fromEntries(BALLS.flatMap((balls, size) => [false, true].map((nudged) => [`${size}${nudged}`, solveParticles(balls, { nudged })])));
/** The figure on a page: `near` tells it that it is seen. */
function open() {
  watchers.length = 0; pictures.clear(); const el = grains(), [canvas] = el.all().filter((e) => e.tag === 'canvas'), chip = (name) => el.named('chip').find((b) => b.textContent === name);
  return { el, canvas, press: (name) => chip(name).onclick(), on: (name) => chip(name).attrs['aria-pressed'], count: () => el.named('choicelaw')[0].textContent, words: () => el.named('grains-says-b')[0]?.textContent.slice(0, -3), time: () => parseFloat(el.named('decktime')[0].textContent),
    near(entries = [true]) { for (const w of watchers) w.f(entries.map((isIntersecting) => ({ isIntersecting })), w); },
    /** Pictures until the film is there. */
    until(wait = 600) { let k = 0; while (el.named('choicelaw')[0].textContent === WAIT && k++ < wait) next(); return k; } };
}

test('before it is near it says what it is and works nothing out; then it begins with the break, 32 balls, and plays', () => {
  const f = open(); assert.match(f.canvas.attrs['aria-label'], /^16 red and 16 blue balls .* come together to one$/); for (let k = 0; k < 20; k++) next(); assert.equal(f.count(), WAIT);
  f.near(); assert.ok(f.until() < 600); assert.equal(f.count(), says(films['0false'])); assert.equal(f.words(), 'ends tidy'); assert.equal(f.on('32'), 'true'); for (let k = 0; k < 60; k++) next(); assert.ok(f.time() > 0.7, `${f.time()}`);
});
test('it hears that it is near though it is told in one breath that it was not', () => { const f = open(); f.near([false, true]); f.until(); assert.equal(f.count(), says(films['0false'])); });
test('while another film is worked out nothing is said of the one before, and the balls stand where it starts', () => {
  const f = open(); f.near(); f.until(); for (let k = 0; k < 30; k++) next();
  for (const [press, key, words, label] of [['342', '2false', 'ends tidy', /^171 red .* come together to one$/], ['Nudge one ball', '2true', 'should end tidy', /^171 red .* miss their places in one$/], ['156', '1true', 'should end tidy', /^78 red .* miss their places in one$/]]) {
    f.press(press); assert.equal(f.count(), WAIT); assert.equal(f.words(), undefined); assert.equal(f.time(), 0); assert.match(f.canvas.attrs['aria-label'], label);
    const { n, r, at } = films[key], from = at(0), k = f.canvas.width / (2 * (HALF[0] + RAIL)); assert.equal(f.canvas.pen.discs.length, 4 * n); f.canvas.pen.discs.slice(2 * n).forEach(([x, y, by], i) => assert.ok(Math.hypot(x / k - HALF[0] - RAIL - from[2 * i], HALF[1] + RAIL - y / k - from[2 * i + 1]) < 2e-3 && Math.abs(by / 2 / k - r) < 5e-3, `ball ${i}`));
    f.until(); assert.equal(f.count(), says(films[key])); assert.equal(f.words(), words);
  }
});
test('who presses one after the other gets the last, and one that was there before is there at once', () => {
  const f = open(); f.near(); f.until(); f.press('342'); next(); f.press('156'); f.press('Nudge one ball'); next(); f.press('Nudge one ball'); f.press('342'); f.until(); assert.equal(f.count(), says(films['2false'])); assert.equal(f.on('342'), 'true'); assert.equal(f.on('156'), 'false');
  f.press('32'); assert.equal(f.count(), says(films['0false'])); assert.equal(f.words(), 'ends tidy');
  f.press('Nudge one ball'); next(); f.press('156'); f.until(); for (let k = 0; k < 200; k++) next(); assert.equal(f.count(), says(films['1true']), 'the one that was given up does not come after all');
});
test('who wants no motion sees the film stand, and gets another one standing at its start', () => {
  calm = true; const f = open(); calm = false; f.near(); f.until(); const at = f.time(); for (let k = 0; k < 30; k++) next(); assert.equal(f.time(), at); assert.ok(at > 1);
  f.press('156'); f.until(); for (let k = 0; k < 30; k++) next(); assert.equal(f.time(), 0); assert.equal(f.count(), says(films['1false']));
});
