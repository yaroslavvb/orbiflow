// ink-side.test.js — a closed figure whose print has its ink at a few places only opens on the side that this is on (src/ink-side.js), and the eye goes round to it when such a print is put on, if no hand has turned the figure (page-draw3.js, gl3.js).
//
// QUEUE.md, item 64: "On the Surface of oo the Clocks and Draw have nothing in sight from the side that it opens on" (mended Wed 30 Dec 2026). The class is every print of that kind, the Swirls, the Scrolls and Draw, on every closed figure. All 163 of
// them were asked that day, and 36 turn in the Swirls and 48 with a first drawing. Here stand some of each kind of figure, with the numbers of the page before. (On the whole page, with its own views and its own address: test/ink-side-page.test.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { figureOf } from './_figure-scrolls.js';
import { createProxyMockGl } from './_gl-mock.js';
import { fakeClock } from './_clock.js';
import { swapGlobals } from './_dom.js';
import { clockAt } from '../src/clocks.js';
import { discsOf, foldedItems, startPlace, starterDrawing } from '../src/draw-model.js';
import { build } from '../src/figure-layout.js';
import { EYE0 } from '../src/gl3.js';
import { firstEye } from '../src/printed-shapes.js';
import { eyeTo, inkSeen } from '../src/ink-side.js';
import { cutsOf, piecesOf } from '../src/model.js';
import { createPageDraw3 } from '../src/page-draw3.js';
import { createPageStage } from '../src/page-stage.js';
import { createPageState } from '../src/page-state.js';
import { tcLocate } from '../src/tc-kernel.js';
import { qangle, viewOf } from '../src/turn.js';
import { createMotionPacer } from '../src/vendor/motion/motion-60hz.js';

const FRAME = 1000 / 60, DEG = 180 / Math.PI, stands = (steps) => steps.every((d) => d < 1e-4);
/** What the views of the two prints tell of a closed figure's ink (clocks-view.js and draw-view.js, ink): the scroll of a copy, and a first drawing. */
function inksOf({ set, worn: { toPiece } }) {
  const at = startPlace(set), first = foldedItems(starterDrawing(set.kind, at.c, at.r), set, (x) => tcLocate(set.tc, x));
  return { clocks: { set, toPiece, discs: [{ c: set.q, r: set.r }], inside: (q) => clockAt(set, tcLocate, q, set.period / 2).inside }, draw: { set, toPiece, discs: discsOf(first, set.room > 0 ? set.room : 1) } };
}

test('a closed figure that shows next to nothing of its ink from where it opens is seen from the side that this is on, upright, and every other stays as it is', () => {
  // (of what one sees, in hundredths, as it opened before: in the Swirls, and with a first drawing)
  const WAS = { oo: [0, 0], ooo: [0, 0], 222222: [0, 1.8], ffff: [0, 0], o2: [0.5, 0.1], '22': [0.5, 0], xxx: [1, 1.2], ff: [0.8, 1.4], '***': [1.6, 0.5], 2222: [2.7, 0.5], '2.': [3, 0.2], '**xx': [0.2, 0], 3333: [8.5, 0], 222: [9.9, 0], '3xx': [5.2, 0.4], 642: [14.4, 6.9], xx: [25.6, 50.1], '*x': [22.8, 28.2], '*532': [17.9, 19.2], '23f': [39.2, 4.2], '**': [18.6, 3.4] };
  for (const [sig, was] of Object.entries(WAS)) {
    const figure = figureOf(sig), inks = inksOf(figure);
    for (const [i, kind] of ['clocks', 'draw'].entries()) {
      const ink = inks[kind], now = 100 * inkSeen(figure.shape, ink, EYE0), eye = eyeTo(figure.shape, ink, EYE0), said = `${sig} in the ${kind}: ${now.toFixed(1)} % of what one sees from the home eye`;
      assert.ok(Math.abs(now - was[i]) < 0.35 * was[i] + 0.6, `${said}, for ${was[i]}`);
      if (now >= 3) { assert.equal(eye, null, said); continue; }
      assert.ok(eye && eye.el === EYE0.el, `${said}, and it stays there, or is seen from above`);
      const then = 100 * inkSeen(figure.shape, ink, eye);
      assert.ok(then > 7, `${said}, and ${then.toFixed(1)} from the eye it is given`);
    }
  }
});

// (By the one aslant alone ooo showed less than half of its Swirl as the page opened, aslant in a crease, and oo 70 % of its own: found before it was live, Sat 2 Jan 2027)
test('a figure that opens to an eye of its own is seen from where more of its ink is in sight, sought from there and from the usual eye', () => {
  for (const sig of ['oo', 'ooo']) {
    const figure = figureOf(sig), first = { ...EYE0, ...firstEye(figure.model) };
    for (const [kind, ink] of Object.entries(inksOf(figure))) {
      const seen = (eye) => 100 * inkSeen(figure.shape, ink, eye), both = eyeTo(figure.shape, ink, first, null, EYE0), each = [eyeTo(figure.shape, ink, first) ?? first, eyeTo(figure.shape, ink, EYE0) ?? EYE0].map(seen), why = `${sig} in the ${kind}: ${seen(both).toFixed(1)} %, of ${each.map((v) => v.toFixed(1))}`;
      assert.ok(Math.abs(seen(both) - Math.max(...each)) < 1e-9 && seen(both) > (kind === 'draw' ? 15 : sig === 'oo' ? 12 : 7), why);
    }
    // (a drawing that its own eye sees better than the usual one, and one that neither sees: then it has its own)
    const { shape } = figure, { set, toPiece } = inksOf(figure).draw, away = { set, toPiece, discs: [{ c: [0, 0, 1], r: 1e-4 }] };
    assert.equal(eyeTo(shape, away, first, null, EYE0), null, `${sig}, and hardly any ink`);
  }
});

// (oo opens to an eye of its own: printed-shapes.js, firstEye)
const FIRST = { ...EYE0, ...firstEye(figureOf('oo').model) };
/** The page's Surface with a figure on it (surface-drawn.test.js), and a print that has its ink where `ink()` says. eye(): where it stands; turn(): one turn of the loop -> how far the eye went in it, in degrees; hands: what the page's record says that a hand did */
function openSurface(t, { sig, kind }) {
  const clock = fakeClock({ now: 1000 }).install(['timers', 'performance', 'frames']), heard = new Map(), gl = createProxyMockGl(), figure = figureOf(sig), inks = inksOf(figure), asked = { n: 0 }, hands = [];
  const canvas = { width: 0, height: 0, style: {}, parentElement: null, setAttribute() {}, setPointerCapture() {}, releasePointerCapture() {}, addEventListener: (type, f) => heard.set(type, [...(heard.get(type) || []), f]), getContext: (k) => (k === 'webgl2' ? gl : null), getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) };
  gl.canvas = canvas;
  const globals = swapGlobals({ window: { devicePixelRatio: 2, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) } });
  t.after(() => { clock.uninstall(); globals.restore(); });
  const page = createPageState(), pacer = createMotionPacer({ rate: '60hz' }), shows = { on: true };
  page.view.m = figure.model; page.layout.decomposing = false; page.print.torusMode = 'paint'; page.print.kind = kind;
  const viewNow = () => ({ orders: page.view.m.st.orders, pieces: piecesOf(page.view.m), cuts: cutsOf(page.view.m) });
  page.figure.L = page.figure.now3 = build(viewNow());
  const parts = { loop: { fstate: { drewSurface3: false } }, pacer, url: { touch() {} }, cuts: {}, meters: { recordFrame() {}, endStreak() {}, syncMon: { idle() {} }, getSkipLog: () => ({ recordAction: (what) => { hands.push(what); } }) } };
  const stage = parts.stage = createPageStage({ page, parts, dom: { $: (id) => (id === 'c3' ? canvas : null) } });
  const surface = createPageDraw3({
    page, stage, still: false, RGB: [[1, 0, 0]], spans: {}, ensureLayoutFresh() {}, viewOf: viewNow, cutNo: () => '', getDrawing: null, shown3: () => shows.on, touch() {}, pageFidelity: { getLastGlRendererSeen: () => true },
    inkPlaces: () => { asked.n++; return inks[page.print.kind] ?? null; }, closedShape: () => figure.shape,
  });
  const turn = (hand = null) => {
    clock.tick(FRAME); hand?.(); const was = stage.q;
    surface.renderSurface({ t: clock.now(), pace: pacer.step(clock.now(), { policy: 'catch' }) });
    return DEG * qangle(stage.q, was);
  };
  const fire = (type, own) => { for (const f of heard.get(type) || []) f({ type, pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, timeStamp: clock.now(), preventDefault() {}, stopPropagation() {}, ...own }); };
  const put = (k) => { page.print.kind = k; page.pane.dirty3 = true; }, isAt = (eye) => DEG * qangle(stage.q, viewOf(eye.az, eye.el)) < 0.01;
  return { page, stage, figure, inks, hands, turn, turns: (n) => Array.from({ length: n }, () => turn()), fire, put, asked, shows, isAt, home: (k) => eyeTo(figure.shape, inks[k], sig === 'oo' ? FIRST : EYE0, null, EYE0) };
}

test('it opens there with its first picture, and stands round to it, and back, by and by, as the print changes; a print of the same side asks for no step', (t) => {
  const F = openSurface(t, { sig: 'oo', kind: 'clocks' }), there = F.home('clocks');
  F.turn();
  assert.ok(F.isAt(there), `the first picture is seen from ${JSON.stringify(F.stage.view)}`);
  F.put('chain');
  const back = F.turns(70), all = back.reduce((a, b) => a + b, 0);
  assert.ok(F.isAt(FIRST), 'the other prints are seen from where they were');
  assert.ok(all > 100 && Math.max(...back) < 0.05 * all && back.filter((d) => d > 1e-3).length > 40 && stands(back.slice(-10)), `${all.toFixed(0)} degrees, ${Math.max(...back).toFixed(1)} of them in one picture, in ${back.filter((d) => d > 1e-3).length}`);
  F.put('clocks'); F.turns(70);
  assert.ok(F.isAt(there), 'and there again');
  // (a first drawing on oo is seen from there as well, though its own side is a quarter of a turn on)
  F.put('draw');
  assert.ok(stands(F.turns(20)) && F.isAt(there));
  // (a page that is loaded again has that eye from its address, to the thousandth)
  F.stage.view = { az: +there.az.toFixed(3), el: +there.el.toFixed(3), zoom: 1, roll: 0 }; F.turns(2);
  F.put('chain'); F.turns(70);
  assert.ok(F.isAt(FIRST));
  assert.deepEqual(F.hands, [], 'and no hand is said to have turned it');
});

test('whatever ends that way, and is no hand on the figure, leaves the eye at its home, and not half way round for good', (t) => {
  // (until the evening of Wed 30 Dec 2026, before it was live, the tab pressed in those 0.8 s left oo 28 degrees round, as if he had turned it so, and it stood there in every print)
  const F = openSurface(t, { sig: 'oo', kind: 'chain' });
  F.turns(3); F.put('clocks'); assert.ok(F.turns(12).some((d) => d > 1));
  F.stage.stop(); assert.ok(F.isAt(F.home('clocks')), 'the tab, or another surface');
  F.put('chain'); F.turns(70); assert.ok(F.isAt(FIRST), 'and it goes home with the next print');
  // (a key that brings it nearer meanwhile does so, and it goes on)
  F.put('clocks'); F.turns(12); F.stage.zoomBy(1.3); F.turns(90);
  assert.ok(F.isAt(F.home('clocks')) && Math.abs(F.stage.view.zoom - 1.3) < 1e-6, JSON.stringify(F.stage.view));
  assert.ok(!F.stage.isHome(), 'and by then it is as he wants it');
});

test('beside the Pattern, in its two colours, the figure stays as it stands, for its print is not taken off', (t) => {
  // (222222 in the Swirls with the scissors on, then the Pattern's tab: it turned back by itself in the small pane, by 131 degrees, and stood so when the scissors were put away, with 6 % of what one saw of it in ink for 37)
  const F = openSurface(t, { sig: '222222', kind: 'clocks' }), there = F.home('clocks');
  F.turns(3); F.page.print.torusMode = 'beside'; F.page.pane.dirty3 = true;
  assert.ok(stands(F.turns(40)) && F.isAt(there));
  F.page.print.torusMode = 'paint'; F.page.pane.dirty3 = true;
  assert.ok(stands(F.turns(40)) && F.isAt(there));
});

test('a drawing that is another by the time the figure comes into sight again is asked for anew, and the figure is on its side at once', (t) => {
  const F = openSurface(t, { sig: 'oo', kind: 'draw' }), first = F.home('draw'), { shape } = F.figure;
  F.turns(3); assert.ok(F.isAt(first));
  // (the first place of the tile, going out from its middle and round, whose drawing is seen from another side alone)
  const places = [0.4, 0.8, 1.2, 1.6].flatMap((r) => [0, 1, 2, 3, 4, 5].map((k) => { const a = (k * Math.PI) / 3; return [Math.sinh(r) * Math.cos(a), Math.sinh(r) * Math.sin(a), Math.cosh(r)]; }));
  const drawn = (c) => ({ ...F.inks.draw, discs: [{ c, r: 0.6 }] }), c = places.find((q) => inkSeen(shape, drawn(q), first) < 0.01 && inkSeen(shape, drawn(q), eyeTo(shape, drawn(q), FIRST, null, EYE0) ?? FIRST) > 0.04);
  assert.ok(c, 'there is such a place'); F.inks.draw.discs = drawn(c).discs;
  assert.ok(stands(F.turns(20)), 'a stroke of the pencil turns nothing');
  F.shows.on = false; F.turns(2); F.shows.on = true; F.turn();
  assert.ok(!F.isAt(first) && F.isAt(F.home('draw') ?? FIRST) && inkSeen(shape, F.inks.draw, F.stage.view) > 0.04, JSON.stringify(F.stage.view));
  assert.ok(stands(F.turns(5)));
});

test('a figure that a hand has turned stays as it stands, in every print; so does one under a slider or a pencil, for it is not asked then; and the key for home brings it to the side of its ink', (t) => {
  const F = openSurface(t, { sig: 'oo', kind: 'chain' }), at = (x) => ({ clientX: x, clientY: 300 });
  F.turns(3);
  F.fire('pointerdown', at(400)); for (let i = 1; i <= 8; i++) F.turn(() => F.fire('pointermove', at(400 + 5 * i))); F.turns(12); F.fire('pointerup', at(440)); F.turns(120);
  const his = F.stage.q;
  F.put('clocks');
  assert.ok(stands(F.turns(60)) && qangle(F.stage.q, his) < 1e-6 && !F.isAt(FIRST), 'his own view');
  const n = F.asked.n;
  for (let i = 0; i < 20; i++) { F.page.pane.dirty3 = true; F.turn(); }
  assert.equal(F.asked.n, n, 'a figure that is drawn anew in the same print is not asked again');
  F.stage.resetView(); F.turn();
  assert.ok(F.isAt(F.home('clocks')));
});

test('the figure is on that side as it comes into sight, with no way to go: a print that was put on while the Pattern was in front', (t) => {
  const F = openSurface(t, { sig: '222222', kind: 'chain' });
  F.turns(3); assert.ok(F.isAt(EYE0));
  F.shows.on = false; F.turns(2); F.put('draw'); F.turns(2); F.shows.on = true;
  F.turn();
  assert.ok(F.isAt(F.home('draw')) && stands(F.turns(5)));
});
