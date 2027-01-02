// A printed shape of the plane that has come to rest wears its print sharp (src/flat-coat.js, and torus-print.js, which paints it).
//
// Found on Wed 30 Dec 2026 in a pass over all closed shapes (Hub #664), under his ask of Sat 26 Dec, "go through requests and keep improving the main orbiflow app": at a Length of 5 the ends of the stones on the donut went over 60 to 90 px
// of the laptop's screen, beside a Pattern where they were an edge. The class: every closed shape of the plane, at every Length and Twist, with the scissors and without, on each of his screens.
import test from 'node:test';
import assert from 'node:assert/strict';

import { loop } from '../src/loop.js';
import { makeModel, setLen, setTw } from '../src/model.js';
import { flatFit } from '../src/euclid-rosette.js';
import { createTorusPrint, torusCell } from '../src/torus-print.js';
import { createBodyFigure } from '../src/body-figure.js';
import { giveFigure } from '../src/printed-shapes.js';
import { torusSheet } from '../src/torus-unfold.js';
import { apply, mul, tx } from '../src/hyp.js';
import { inv3 } from '../src/gl-math.js';
import { SHARP } from '../src/fine-pictures.js';
import { planOf } from '../src/flat-coat.js';
import { createPrintMeter } from '../src/fidelity-printed.js';
import { createTorusMeter } from '../src/fidelity-torus.js';

/** The shapes of the plane that have a Length, and the others. */
const LONG = ['o', '2222', 'xx', '*x', '**', '*2222', '22*', '22x', '2*22'], REST = ['333', '442', '632', '*333', '*442', '*632', '4*2', '3*3', 'ii', 'ix', 'i*', '*ii', '22i', '2*i', '*22i'];

/** A canvas that keeps of each picture laid on it how large that was, how it lies there and how much of it. */
function canvas() {
  const at = { transform: [1, 0, 0, 1, 0, 0], laid: [] }, own = { width: 0, height: 0 };
  const g = {
    canvas: own,
    setTransform: (...m) => { at.transform = m; }, resetTransform: () => { at.transform = [1, 0, 0, 1, 0, 0]; at.laid = []; }, fillRect() {}, clearRect() {},
    translate: (x, y) => { const [a, b, c, d, e, f] = at.transform; at.transform = [a, b, c, d, e + a * x + c * y, f + b * x + d * y]; },
    drawImage: (from) => { at.laid.push({ size: from.width, to: [...at.transform], alpha: g.globalAlpha }); if (from.id === 'c2') { READ.all++; if (from.isEmptied) READ.emptied++; } },
    globalAlpha: 1, get laid() { return at.laid; },
  };
  return Object.assign(own, { getContext: () => g, ink: g });
}
globalThis.document = { createElement: canvas };
/** How often the Pattern's 2D canvas was read, and how often as one that had been emptied, with nothing drawn on it since. */
const READ = { all: 0, emptied: 0 };
globalThis.getComputedStyle ??= () => ({ display: 'block', visibility: 'visible' });

/** The page's spare time and its clock, by hand: go(n) is so many turns of 20 ms. */
function clockOf(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let now = 1000; t.mock.method(performance, 'now', () => now);
  const { afterPicture } = loop, turns = []; loop.afterPicture = (key, fn) => { if (!turns.some((x) => x.key === key)) turns.push({ key, fn }); }; t.after(() => { loop.afterPicture = afterPicture; });
  return (n) => { for (let i = 0; i < n; i++) { now += 20; t.mock.timers.tick(20); const it = turns.shift(); if (it && it.fn(4)) turns.unshift(it); } };
}

/** A closed shape in a print, on a stage off the screen of w by h px, `seen` as the small pane or not: what is told, and what is painted. */
function stand(sig, { kind = 'pebbles', dec = false, len = null, tw = null, size = [900, 900], card = 'desktop_high', figure = 900, seen = true } = {}) {
  const m = makeModel(sig); if (len) setLen(m, 'len', len); if (tw) setTw(m, 'len', tw);
  const page = { view: { m, chartKind: 'plane', patZoom: 1 }, print: { kind, cut: 'own', torusMode: 'paint' }, layout: { decomposing: dec, mainTab: 'surface' }, pane: {} };
  const [w, h] = size, box = { left: 0, top: 0, width: w, height: h }, layer = { id: 'c2', width: w, height: h, hidden: false, classList: { contains: () => false }, getBoundingClientRect: () => box, getContext: () => ({ save() {}, restore() {}, resetTransform() {}, clearRect() { layer.isEmptied = false; } }) }, slot = { style: { setProperty() {} } };
  const now = { zoom: 1, chart: '', finer: 1, dark: true }, told = { frames: [], tiles: 0, parts: [], worn: null, apart: [], busy: false, larger: null, figure };
  const disc = { cellScale: 1, whole: 0, cover: 0, get scaleE() { return flatFit(w, h, disc) * now.zoom; }, setChart: (c) => { now.chart = c; }, setZoom: (z) => { now.zoom = z; }, setPart: (finer = 1) => { now.finer = finer; }, putAside() {}, invalidateSize() {}, placed: () => ({ off: [0, 0], deep: null }) };
  const stage = {
    setTorusUnfold: (f) => { told.frames.push(f); }, setSkin() {}, setFine: (k, picture) => { if (picture) told.fine = (told.fine ?? 0) + 1; }, keepLast() {}, recolour() {}, card: () => card, side: () => Math.min(w, h), figurePx: () => told.figure, eye: () => [0, 0, 1],
    setTorusTile: () => { told.tiles++; told.worn = null; }, whenLarger: (px, fn) => { told.larger = { px, fn }; },
    layTile: (k, picture, x, y, plan) => { if (!k) told.parts = []; told.parts.push({ k, x, y, wide: picture.width, high: picture.height, laid: picture.ink.laid.splice(0) }); }, wearLaid: (plan) => { told.worn = plan; return true; },
  };
  let print = null;
  // (as page-loop.js has it: the Pattern once more, as the stage is laid for it, seen from where it is to be seen)
  // (and the card has the strands: the 2D canvas is emptied for each picture, and has nothing on it)
  const drawApart = (plain) => { layer.isEmptied = true; print.through(() => { told.apart.push({ plain, view: m.st.view, zoom: now.zoom, finer: now.finer, scaleE: disc.scaleE, pen: print.px(), strands: print.inStrands() }); }, (draw) => draw()); return true; };
  print = createTorusPrint({ stage, stage2: { querySelectorAll: () => [layer], querySelector: () => null, getBoundingClientRect: () => box, parentElement: slot }, disc, page, isDark: () => now.dark, drawApart, busy: () => told.busy, isPaneSeen: () => seen });
  if (dec) giveFigure(m, createBodyFigure(m));
  print.reset('paint', 1); print.paint(true);
  return { m, page, print, told, now, layer, frame: () => told.frames.at(-1), coat: () => print.fine().flat, least: Math.min(w, h) };
}

/** Where the sheet of a closed shape reads its picture, and what the place is of the pattern: of a frame that the stage is told. The donut's own is the repeat (torus-unfold.js). */
function readsOf({ m, frame }) {
  const f = frame(), cell = torusCell(m, 'pebbles'), s = f?.shape ?? torusSheet(m, cell), { uv } = s.mesh.at(1), back = inv3(m.st.view);
  // (in the donut's a place lies where the repeat has it, whose two sides are told as the picture is seen, down the page)
  const inRepeat = ([u, v]) => { const [ax, ay, bx, by] = cell.basis; return apply(back, [ax * (u - 0.5) + bx * (v - 0.5), -ay * (u - 0.5) - by * (v - 0.5), 1]); };
  return (i) => { const p = [uv[2 * i], uv[2 * i + 1], 1], at = apply(s.view, p); return { at, place: f?.shape ? apply(s.home, p) : inRepeat(at), n: uv.length / 2 }; };
}

/** What was painted at each place of the sharp picture that it wears, `drawn` its parts, is what the shape reads there. */
function isTrue(s, drawn, name) {
  const { worn, parts } = s.told, read = readsOf(s), { n } = read(0);
  for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 60))) {
    // (a repeat begins again beside itself: a donut's, and that of ∗∗)
    const { at: [u, v], place } = read(i), wraps = worn.box.join() === '0,0,1,1', [X, Y] = [[u, worn.wide], [v, worn.high]].map(([x, px]) => (wraps ? x - Math.floor(x) : x) * px);
    assert.ok(X >= -1e-3 && Y >= -1e-3 && X <= worn.wide + 1e-3 && Y <= worn.high + 1e-3, `${name}: read at ${X.toFixed(1)}, ${Y.toFixed(1)} of ${worn.wide} by ${worn.high}`);
    const j = parts.findIndex((p) => X >= p.x - 1e-3 && X <= p.x + p.wide + 1e-3 && Y >= p.y - 1e-3 && Y <= p.y + p.high + 1e-3), p = parts[j], d = drawn[j];
    // (the place of the pattern on the stage as that part was painted, css px; from there onto the canvas that takes it, and from that one into the part)
    const q = apply(d.view, place), css = [d.scaleE * q[0], -d.scaleE * q[1]], { size } = p.laid[0], px = css.map((o) => size / 2 + (size / s.least) * o);
    const many = p.laid.length, [a, b, c, e, x, y] = p.laid.reduce((sum, { to }) => sum.map((w, o) => w + to[o] / many), [0, 0, 0, 0, 0, 0]), on = [a * px[0] + c * px[1] + x + p.x, b * px[0] + e * px[1] + y + p.y];
    const off = [[on[0] - X, worn.wide], [on[1] - Y, worn.high]].map(([o, px]) => (wraps ? o - px * Math.round(o / px) : o));
    assert.ok(Math.hypot(...off) < 0.02, `${name}: painted ${off.map((o) => o.toFixed(2))} px from where it is read, part ${j}`);
    assert.ok(wraps || px.every((o) => o > 1 && o < size - 1), `${name}: beyond what was painted, ${px.map((o) => o.toFixed(0))} of ${size}`);
  }
}

test('what is painted at each place of the sharp picture is what the shape reads there, at every Length and Twist, with the scissors and without', (t) => {
  const go = clockOf(t);
  let looked = 0;
  // (the scissors' pane is wider than it is high on his laptop and his iPad, and higher than it is wide in Spacesheep's frame)
  const ways = [...LONG.flatMap((k) => [[k], [k, { len: 3 }], [k, { len: 5, tw: 0.3 }], [k, { len: 4, dec: true, size: [334, 307] }]]), ...REST.map((k) => [k]), ...['2222', '*x', '632', 'ii', '22i', 'o'].map((k) => [k, { dec: true, size: [290, 328] }])];
  for (const [k, how = {}] of ways) {
    const s = stand(k, how), name = `${k} ${JSON.stringify(how)}`, before = s.told.tiles, painted = s.told.apart.length;
    go(60);
    if (!s.coat().on) { assert.ok(s.coat().was === null, `${name}: ${JSON.stringify(s.coat())}`); continue; }
    looked++;
    const { worn, parts } = s.told, drawn = s.told.apart.slice(painted).filter(({ plain }) => plain);
    assert.equal(s.told.tiles, before, `${name}: the one picture stays the page's own`);
    assert.equal(parts.length, worn.parts.length, name); assert.equal(drawn.length, parts.length, `${name}: each is painted once`);
    // (they lie side by side, and leave nothing out)
    assert.equal(parts.reduce((sum, p) => sum + p.wide * p.high, 0), worn.wide * worn.high, name);
    isTrue(s, drawn, name);
    // (each px is the mean of what it covers: the shares of the pictures laid over one another are as large)
    for (const { laid } of parts) laid.forEach(({ alpha }, i) => assert.ok(Math.abs(alpha - 1 / (i + 1)) < 1e-12));
    // (and a line is as wide on the shape as it was)
    for (const d of drawn) assert.ok(d.pen ? d.pen[0] === drawn[0].pen[0] : d.finer > 1 || worn.parts.length === 1, `${name}: ${d.finer}`);
  }
  assert.ok(looked > 40, `${looked} shapes`);
});

/** All of each part's place in the sharp picture is within what is painted for it, `size` px either way. */
function isWithin(plan, size, name) {
  for (const { rect: [, , w, h], to: [a, b, c, d, x0, y0] } of plan.parts) for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h]]) {
    const det = a * d - b * c, px = [(d * (x - x0) - c * (y - y0)) / det, (a * (y - y0) - b * (x - x0)) / det];
    assert.ok(px.every((v) => v > 0 && v < size), `${name}: painted ${size} px, and laid from ${px.map((v) => v.toFixed(0))}`);
  }
}

test('at rest no px of it lies over more of the screen than a sharp picture\'s does, on each of his screens; and more is not asked of the card than of a hyperbolic shape', () => {
  // (px of the screen in the figure's radius, and the picture's side: laptop, iPad, iPad upright, phone)
  const said = [];
  for (const [screen, scale, size, paints, most] of [['laptop', 860, 2048, 12, 8e6], ['iPad', 850, 1160, 12, 5e6], ['iPad upright', 610, 1160, 12, 5e6], ['phone', 400, 886, 12, 5e6]]) for (const k of [...LONG, ...REST]) for (const len of LONG.includes(k) ? [null, 1.2, 2, 3, 4, 5] : [null]) {
    const s = stand(k, { len, card: size === 2048 ? 'desktop_high' : 'tablet_high', figure: scale }), f = s.frame(), own = f?.shape ?? torusSheet(s.m, torusCell(s.m, 'pebbles')), { pos } = own.mesh.at(1), cell = f?.cell ?? torusCell(s.m, 'pebbles');
    let r = 0; const lo = [9, 9, 9], hi = [-9, -9, -9]; for (let i = 0; i < pos.length; i++) { lo[i % 3] = Math.min(lo[i % 3], pos[i]); hi[i % 3] = Math.max(hi[i % 3], pos[i]); } for (let i = 0; i < pos.length; i += 3) r = Math.max(r, Math.hypot(...[0, 1, 2].map((c) => pos[i + c] - (lo[c] + hi[c]) / 2)));
    const { basis } = cell, fit = basis ? 0.94 / cell.span : 0, plan = planOf({ mesh: own.mesh.at(1), view: own.view, lie: basis ? [basis[0], basis[2], basis[1], basis[3]].map((v) => v * fit) : [1, 0, 0, 1], scale: scale / r, size, whole: !!basis });
    if (!plan) continue;
    said.push([screen, k, len, plan]);
    const name = `${screen}, ${k} at ${len ?? 'home'}: ${plan.was.toFixed(1)} → ${plan.soft.toFixed(1)}, ${plan.parts.length} parts, ${plan.wide} by ${plan.high}`;
    assert.ok(plan.parts.length <= paints && plan.wide * plan.high <= 1.01 * most && Math.max(plan.wide, plan.high) <= 8192, name);
    // (and each part has all of its place in the sharp picture within what is painted for it, however the repeat lies there)
    isWithin(plan, size, name);
    // (sharp, or as near to that as so much lets it be: a donut of 5 has thirty times as many px round its tube as the one picture gives it)
    assert.ok(plan.soft < 1.1 * SHARP || (plan.soft < 0.62 * plan.was && plan.soft < (k === 'xx' ? 9 : 5.5)), name);
  }
  // (and of a repeat that lies aslant, as no surface has it yet: the parts are painted turned with it)
  const long = makeModel('o'); setLen(long, 'len', 3);
  const aslant = planOf({ mesh: torusSheet(long, torusCell(long, 'pebbles')).mesh.at(1), view: [1, 0, 0, 0, 1, 0, 0, 0, 1], lie: [0.66, -0.3, 0.36, 0.55], scale: 860, size: 2048, whole: true });
  assert.ok(aslant.parts.length > 2 && Math.abs(aslant.parts[0].turn) > 0.4); isWithin(aslant, 2048, 'aslant');
  const soft = (k, len) => said.filter(([, x, l]) => x === k && l === len).map(([, , , p]) => p.soft), all = said.map(([, , , p]) => p.soft).sort((a, b) => a - b);
  assert.ok(said.length > 150 && all[Math.floor(all.length / 2)] < 1.6, `${said.length}, the middle one ${all[Math.floor(all.length / 2)].toFixed(2)}`);
  assert.ok(soft('*2222', 5).every((v) => v < 1.5), `∗2222 at 5: ${soft('*2222', 5).map((v) => v.toFixed(2))}`);
});

test('the card is given no more px than were painted, and by those the page\'s top line says of a long donut what it is', (t) => {
  // (the donut at a Length of 5 has twelve parts round its long circle, which make 1900 px there on his laptop, where the shape shows 5000. Laid 5000 px high all the same it took 43 MB of the card for what fits into 19, and by them the top line said
  // 1.2 px of the screen to one of the print, "sharp", where there were three. Thu 31 Dec 2026, before it was live)
  const go = clockOf(t); let bound = 0;
  for (const card of ['desktop_high', 'tablet_high']) for (const k of [...LONG, ...REST]) for (const len of LONG.includes(k) ? [null, 3, 5] : [null]) {
    const s = stand(k, { len, card }); go(60); if (!s.coat().on) continue;
    // (over so many px of what is laid one of what was painted is drawn, along it and down)
    const { wide, high, parts: [{ to: [a, b, c, d] }] } = s.told.worn, over = [Math.hypot(a, c), Math.hypot(b, d)];
    assert.ok(over.every((v) => v < 1.02), `${k} at ${len ?? 'home'}, ${wide} by ${high}: one px that was painted lies over ${over.map((v) => v.toFixed(2))}`);
    if (over.some((v) => v > 0.98)) bound++;
  }
  assert.ok(bound >= 4, `${bound} that have all that were painted`);
  // (as large on the screen as the one picture is there: 1024 px in a figure of 450, as on his laptop 2048 in one of 900)
  const s = stand('o', { len: 5, figure: 450 }); go(60); const { wide, high, soft } = s.told.worn, scale = 0.8, vp = [scale, 0, 0, 0, 0, scale, 0, 0, 0, 0, -0.05, 0, 0, 0, 0, 1], says = createTorusMeter(8)({ vp, width: wide, height: high }, 1000, 1000);
  assert.ok(wide * high < 0.9e6 && soft > 2.4 && soft < 3.4, `${wide} by ${high}, ${soft}`);
  assert.ok(says.ppt > 1.6, `the top line says ${says.ppt.toFixed(2)} of a picture with ${soft.toFixed(2)} px of the screen to one of its own`);
});

test('it comes a moment after the last move, a part in each turn of the page, and goes as soon as the print is painted anew: under a slider the shape has the one picture, as ever', (t) => {
  const go = clockOf(t), s = stand('*2222', { len: 5 }), parts = () => s.told.parts.length;
  go(10); assert.equal(parts(), 0, 'not before the page has stood still');
  let last = 0; const each = []; for (let i = 0; i < 40; i++) { go(1); each.push(parts() - last); last = parts(); }
  assert.ok(s.coat().on && Math.max(...each) === 1, `${each}`); assert.ok(s.told.worn && s.frame().shape.view !== s.print.closed().view);
  const { told } = s, seen = s.frame().shape.view;
  // (a slider: another Length in each picture)
  for (let i = 0; i < 12; i++) { setLen(s.m, 'len', 5 - 0.1 * i); s.print.reset('paint', 1, true); const n = told.apart.length; s.print.paint(true); go(3); assert.ok(!told.worn && !s.coat().on, 'it is gone'); assert.equal(told.apart.length, n, 'and nothing is painted beside the slider'); assert.notDeepEqual(s.frame().shape.view, seen); }
  go(60); assert.ok(s.coat().on, 'and is there again once that rests');
  // (nothing goes on: at rest no picture is asked for any more)
  const n = told.apart.length, f = told.frames.length; go(200); assert.equal(told.apart.length, n); assert.equal(told.frames.length, f);
  // (a page that is at something else waits, and a hand that comes down between two parts breaks it off)
  const longer = () => { setLen(s.m, 'len', s.m.st.len + 0.1); s.print.reset('paint', 1, true); s.print.paint(true); };
  longer(); told.busy = true; go(60); assert.ok(!s.coat().on); told.busy = false; go(60); assert.ok(s.coat().on);
  longer(); for (let i = 0; parts() !== 3 && i < 60; i++) { if (!i) told.parts = []; go(1); } told.busy = true; const half = told.apart.length; go(40); assert.equal(told.apart.length, half); assert.ok(!s.coat().on && !told.worn);
  told.busy = false; go(60); assert.ok(s.coat().on);
});

test('under the scissors a press that chooses an end leaves the sharp picture on the shape, and the small pane its own colours: the print is painted once more as it was', (t) => {
  // (the small pane shows what is chosen, and is painted for it; and once a second by itself, for as long as the page makes ready what a press may bring)
  const go = clockOf(t), s = stand('*2222', { len: 5, dec: true, size: [334, 307], kind: 'weave' }), { told } = s, press = () => { go(1); s.page.hand = { lastInputAt: performance.now() }; go(1); s.print.paint(true); }, on = () => s.coat().on && !!told.worn;
  go(60); assert.ok(on()); const each = s.coat().parts;
  let { tiles } = told, n = told.apart.length;
  press(); assert.ok(on() && told.tiles === tiles, 'it stays'); for (let i = 0; i < 40; i++) { go(1); assert.ok(on()); }
  assert.equal(told.tiles, tiles); assert.equal(told.apart.slice(n).filter(({ plain, finer }) => plain && finer > 1).length, each, 'and is painted once more');
  n = told.apart.length; go(200); assert.equal(told.apart.length, n, 'once');
  // (as from picture to picture under a hand: nobody can say what it draws, and the shape is to show it at once)
  press(); press(); assert.ok(!on() && told.tiles === tiles + 1, 'a second press before that is done takes it off'); go(60); assert.ok(on());
  ({ tiles } = told); n = told.apart.length;
  for (let i = 0; i < 6; i++) { s.print.paint(true); for (let j = 0; j < 50; j++) { go(1); assert.ok(on()); } }
  assert.equal(told.apart.slice(n).filter(({ finer }) => finer > 1).length, 0, 'the page alone, once a second: it stays, and nothing is painted for it'); go(60); assert.ok(on()); assert.ok(told.apart.length > n);
  // (and as the page goes from dark to light it goes with it, and does not stand in the old colours until the next rest)
  ({ tiles } = told); go(1); s.page.hand = { lastInputAt: performance.now() }; s.now.dark = false; go(1); s.print.paint(true); assert.ok(!on() && told.tiles === tiles + 1); go(60); assert.ok(on());
  // (and in another print it goes at once)
  s.page.print.kind = 'pebbles'; s.print.reset('paint', 1, true); s.print.paint(true); assert.ok(!on()); go(60); assert.ok(on());
  // (each time the small pane has its picture back, a strand in the colours that the Pattern has)
  const xx = stand('xx', { dec: true, size: [334, 307], kind: 'weave' }); go(60); assert.ok(xx.coat().on);
  const [apart, back] = [true, false].map((is) => xx.told.apart.filter(({ plain }) => plain === is)); assert.ok(apart.length > 1 && apart.every(({ strands, pen }) => strands && pen)); assert.ok(back.length > 1 && back.every(({ strands, pen }) => !strands && !pen), `${back.map(({ strands }) => strands)}`);
});

test('what is chosen under the scissors is painted into the sharp picture from the next turn on, whichever end it is and however soon after another; and the cut to come, and a card that is pointed at', (t) => {
  const go = clockOf(t), s = stand('*2222', { len: 5, dec: true, size: [334, 307], kind: 'weave' }), { told } = s, on = () => s.coat().on && !!told.worn;
  s.page.choice = { sel: [], active: null, pv: null }; s.print.paint(true); go(90); assert.ok(on()); const each = s.coat().parts, { tiles } = told, turns = [];
  const choose = (how) => { go(1); Object.assign(s.page.choice, how); s.page.hand = { lastInputAt: performance.now() }; const n = told.apart.length; s.print.paint(true); return () => told.apart.slice(n).filter(({ plain, finer }) => plain && finer > 1).length; };
  for (const how of [{ sel: [{ k: 0 }] }, { sel: [{ k: 0 }, { k: 1 }] }, { pv: { ok: true } }, { active: 1 }, { active: null, pv: null, sel: [] }]) { const painted = choose(how); let i = 0; for (; painted() < each && i < 40; i++) { go(1); assert.ok(on(), JSON.stringify(how)); } turns.push(i); go(80); assert.equal(painted(), each, `${JSON.stringify(how)}: once`); }
  assert.ok(turns.every((n) => n <= each + 2), `${each} parts, in ${turns} turns`);
  // (one behind the other: the second is painted from its first part on, and the shape is as sharp all the while)
  choose({ sel: [{ k: 2 }] }); go(2); const painted = choose({ sel: [{ k: 3 }] }); for (let i = 0; i < 40; i++) { go(1); assert.ok(on()); } assert.equal(painted(), each);
  assert.equal(told.tiles, tiles, 'and the one picture is never worn');
});

test('what is another print comes sharp a quarter of a second later, also where the page had it painted by itself just before; and the stage is given back to a small pane that is in sight, and to none on a phone', (t) => {
  const go = clockOf(t);
  for (const main of ['surface', 'phone']) {
    const s = stand('*2222', { len: 5, dec: true, size: [334, 307], seen: main === 'surface' }), { told } = s, on = () => s.coat().on && !!told.worn; go(60); assert.ok(on());
    s.print.paint(true); go(3); setLen(s.m, 'len', 4.6); s.print.reset('paint', 1, true); s.print.paint(true); assert.ok(!on());
    const n = told.apart.length; let turns = 0; for (; !on() && turns < 90; turns++) go(1); const { parts } = s.coat();
    assert.ok(20 * turns <= 230 + 20 * (parts + 3), `${main}: ${20 * turns} ms, ${parts} parts`); assert.equal(told.apart.slice(n).filter(({ plain }) => !plain).length, main === 'surface' ? parts : 0, main);
  }
});

test('painted once more over a program\'s first draw, as it stands, nothing is painted for the shape; and where a program that the picture had waited for comes before that, the sharp one is painted over, once', (t) => {
  // (until its painter's programs are there the 2D canvas paints the Pattern in its place, and the shape's parts with it: what that has laid is not to stay)
  const go = clockOf(t), s = stand('*2222', { len: 5, dec: true, size: [334, 307] }), { print, told } = s; go(60); assert.ok(s.coat().on); const { parts } = s.coat();
  const painted = () => told.apart.filter(({ plain, finer }) => plain && finer > 1).length, after = (...words) => { const n = painted(), { tiles } = told; for (const is of words) print.comesAgain(is); print.paint(true); go(150); assert.ok(s.coat().on); assert.equal(told.tiles, tiles, 'and the one picture is never worn'); return painted() - n; };
  assert.deepEqual([after(true), after(true, true), after(true, false), after()], [0, 0, parts, parts]);
});

// (a hyperbolic shape has several sharp pictures, each seen from a place of its own, and a slide is none of theirs: fine-coat.js. Where the painter's programs came while the hand slid, nobody painted over what the 2D canvas had laid in its place: read off the source,
// Thu 31 Dec 2026, before it was live)
test('beside a hyperbolic shape the pattern slides, and nothing is painted for that; but where a program that it had waited for comes meanwhile the sharp pictures are painted over, once, when the hand rests', (t) => {
  const go = clockOf(t), s = stand('oo', { dec: true, size: [334, 307] }), { print, told } = s, on = () => print.fine().on; go(90); assert.ok(on()); const { pictures } = print.fine();
  const slides = (comes) => { const n = told.fine; for (let i = 1; i <= 8; i++) { s.m.st.view = mul(tx(0.02), s.m.st.view); if (comes && i === 5) print.comesAgain(false); told.busy = true; print.paint(true); go(1); assert.ok(on()); } told.busy = false; go(120); assert.ok(on()); return told.fine - n; };
  assert.ok(pictures > 1); assert.deepEqual([slides(false), slides(true), slides(false)], [0, pictures, 0]);
});

test('under the scissors the pattern slides in the small pane, and the shape reads what was painted for it, wherever that lies', (t) => {
  const go = clockOf(t); let stays = 0;
  for (const k of ['*2222', '2222', 'xx', '*x', 'o', '632', 'ii', '*ii', '22i', '5.']) {
    const s = stand(k, { len: LONG.includes(k) ? 4 : null, dec: true, size: [334, 307] }); let n = 0; const sharp = () => s.told.apart.slice(n).filter(({ plain, finer }) => plain && finer > 1);
    go(60); assert.ok(s.coat().on, k); let drawn = sharp(); if (drawn.length !== s.told.parts.length) continue;
    for (const [x, y] of [[0.1, 0.05], [0.35, -0.2], [-0.4, 0.3]]) {
      s.m.st.view = [1, 0, x, 0, 1, y, 0, 0, 1]; n = s.told.apart.length; s.print.paint(true);
      if (s.told.worn) { stays++; isTrue(s, drawn, `${k} slid by ${x}, ${y}`); }
      go(90); assert.ok(s.coat().on, k); if (sharp().length) drawn = sharp(); isTrue(s, drawn, `${k} at rest at ${x}, ${y}`);
    }
  }
  assert.ok(stays > 5, `${stays}`);
});

test('the shape opens from the picture that it has, a print that runs and one that is a rule have none, and one that is sharp as it is is left as it is', (t) => {
  const go = clockOf(t), s = stand('*2222', { len: 5 });
  go(60); assert.ok(s.coat().on);
  // (from the press on it is told as it is worn, until the tile has a picture of its own)
  s.print.unfold({ t: 1, tile: 0 }); assert.ok(s.frame().shape.opens || s.told.worn, 'the closed one still');
  s.print.unfold({ t: 0.5, tile: 0 }); s.print.paint(true); go(60); assert.ok(!s.told.worn && !s.coat().on, 'none while it is open'); assert.ok(!s.frame().shape.opens || s.frame().shape.view, 'and what opens reads the one picture');
  for (const kind of ['quotient', 'jets', 'waves', 'clocks']) { const x = stand('*2222', { len: 5, kind }); go(60); assert.ok(!x.coat().on, kind); }
  // (a screen with one px to a CSS px has a picture of 1024, and a figure half as large)
  for (const [k, how] of [['*2222', { figure: 430 }], ['*22i', { figure: 430 }], ['*333', { figure: 430 }]]) { const x = stand(k, how); go(60); assert.ok(!x.coat().on && x.told.parts.length === 0, `${k}: ${JSON.stringify(x.coat())}`); }
  // (and the shapes of the hyperbolic plane and the balls have their own)
  for (const k of ['oo', '332']) { const x = stand(k); go(30); assert.ok(!x.coat().on, k); }
});

test('a shape that was opened before it was sharp is sharp once it has been shut, though no picture comes with that', (t) => {
  // (the donut and the strip of ∗∗ wear one picture closed and open. Opened by a link half way and shut, they stayed soft for good: Thu 31 Dec 2026, before it was live)
  const go = clockOf(t);
  for (const k of ['o', '**', '2222', '*2222', 'ii']) {
    const s = stand(k, { len: LONG.includes(k) ? 4 : null }), { print, told } = s;
    print.unfold({ t: 1, tile: 0 }); print.paint(true); go(3); for (const u of [0.8, 0.4, 0]) { print.unfold({ t: u, tile: 0 }); print.paint(true); go(4); } go(60); assert.ok(!s.coat().on, `${k}: none while it is open`);
    for (const u of [0.4, 0.8]) { print.unfold({ t: u, tile: 0 }); go(2); }
    const { tiles } = told; print.unfold(null); go(60); assert.ok(s.coat().on && told.worn && told.tiles === tiles, `${k}: ${JSON.stringify(s.coat())}`);
  }
});

test('brought so much nearer it is painted finer, and until that is there it wears the one before; and one that has all it may have is not painted again', (t) => {
  const go = clockOf(t), s = stand('*2222', { len: 2, figure: 500 }), { told } = s, nearer = (by) => { told.figure *= by; if (told.figure >= told.larger.px) told.larger.fn(); };
  go(60); const { worn } = told; assert.ok(worn); let n = told.apart.length;
  nearer(1.2); go(60); assert.equal(told.apart.length, n, 'not for a little');
  nearer(1.5); go(13); let half = 0; for (let i = 0; i < 40; i++) { go(1); if (told.apart.length > n && told.worn === worn) half++; if (half) assert.ok(s.coat().on && s.frame().shape.view, 'with the one before on it'); }
  assert.ok(half && told.worn !== worn && told.worn.wide > 1.4 * worn.wide && told.worn.high > 1.4 * worn.high, `${worn.wide} and ${told.worn.wide}`);
  for (let i = 0; i < 4; i++) { nearer(1.7); go(60); } const { wide, high } = told.worn; assert.ok(wide * high > 4.9e6 && wide * high < 5.1e6, `${wide} by ${high}`);
  n = told.apart.length; nearer(1.7); go(60); assert.equal(told.apart.length, n); assert.ok(s.coat().on);
});

test('the page\'s own meter counts the px of the picture that is worn, as many as it has either way', (t) => {
  // (the shape seen from afar, straight from the front: a unit of it is `scale` px of the screen)
  const go = clockOf(t), s = stand('*2222', { len: 5 }), W = 1000, meter = createPrintMeter(), scale = 400, vp = [2 * scale / W, 0, 0, 0, 0, 2 * scale / W, 0, 0, 0, 0, 0.1, 0, 0, 0, 0, 1];
  const read = (more) => { const frame = s.frame(); return meter({ vp, corners: frame.shape.mesh.at(1).pos, stride: 3, frame, ...more }, W, W); };
  const one = read({ size: 1024 }); go(60); const { wide, high } = s.told.worn, sharp = read({ size: Math.sqrt(wide * high), texels: [wide, high] });
  assert.ok(one && sharp && one.ppt > 5 * sharp.ppt && sharp.ppt < 1.3, `${one?.ppt} and ${sharp?.ppt}`);
});

test('the Pattern\'s 2D canvas is never read as one that has been emptied and no more, for a browser may hand out what it showed before', (t) => {
  // (Chrome 161 does: with the scissors on the names of the small pane stood on the shape, on ∗2222 as a row of sixteen dark plates, one from each part of its sharp picture. Thu 31 Dec 2026)
  const go = clockOf(t), its = () => { const { all, emptied } = READ; READ.all = READ.emptied = 0; return [all, emptied]; };
  for (const k of ['*2222', '22x', '2222', 'o', 'xx', '**', '632']) for (const dec of [true, false]) {
    its(); const s = stand(k, { len: LONG.includes(k) ? 4 : null, dec, size: dec ? [334, 307] : [900, 900] }), says = `${k}${dec ? ' under the scissors' : ''}`;
    go(60); assert.ok(s.coat().on && s.told.parts.length > 1, says);
    const [all, emptied] = its(); assert.ok(all > s.told.parts.length, `${says}: read ${all} times`); assert.equal(emptied, 0, `${says}: read ${emptied} times of ${all} with nothing on it`);
    // (nor where the names are left out of the shape's picture alone, as in the Jets)
    s.layer.isEmptied = true; s.print.beforeNames(s.layer); assert.deepEqual(its(), [1, 0], says);
  }
});

test('under the scissors the print of a strip lies on the shape as it does without them', () => {
  // (the small pane is a tenth wider than it is high on his laptop and his iPad, and the picture was told by its width: two stones of 22∞ that a gap parts in the Pattern touched each other. Until Wed 30 Dec 2026)
  for (const k of ['ii', 'ix', 'i*', '*ii', '22i', '2*i', '*22i', '5.', '*5.']) for (const size of [[900, 900], [334, 307], [290, 328]]) {
    const s = stand(k, { dec: size[0] < 900, size }), f = s.frame(), read = readsOf(s), { zoom } = s.now, scaleE = flatFit(...size) * zoom, { n } = read(0), V = s.print.through(() => s.m.st.view, () => s.m.st.view);
    for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 40))) {
      const { at: [u, v], place } = read(i), [x, y] = apply(V, place), least = Math.min(...size);
      // (a picture is laid by the smaller side of its pane: layDown)
      assert.ok(Math.abs(0.5 + (scaleE * x) / least - u) < 1e-6 && Math.abs(0.5 - (scaleE * y) / least - v) < 1e-6, `${k} in ${size}: drawn at ${(0.5 + (scaleE * x) / least).toFixed(3)} and read at ${u.toFixed(3)}`);
    }
    assert.ok(f);
  }
});
