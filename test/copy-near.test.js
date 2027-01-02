// The copy of a place that is nearest the middle of the picture (place-target.js, copyNear). A press on Reload, a hover on
// Reload's or Play's list and the start of Play wait for it, so the tiles are walked no farther than the answer needs: until
// Wed 23 Dec 2026 Reload walked 52,000 of them on ∗642, and his phone lost pictures at 12 of 21 such presses. Held here for
// every surface the page has a name for: how many tiles a press walks, and that it finds what the whole walk found; and that
// a press has the page draw once.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CARDS } from '../src/cards.js';
import { FAMOUS } from '../src/famous-data.js';
import { makeModel, parseSignature, sigText, pan, recentre, shift, settle, refreshView, cutsOf, setLen, setTw, rangeOf } from '../src/model.js';
import { I3, ORIGIN, apply, dist, footOn, slide, slideOn, unitPt } from '../src/hyp.js';
import { scene } from '../src/pattern.js';
import { namedPlaces, slideShown } from '../src/gen-names.js';
import { copyNear, findSpecialTarget } from '../src/place-target.js';
import { nearestOf } from '../src/play-way-near.js';
import { frameOfLine } from '../src/play-line.js';
import { createPlayController } from '../src/play-controller.js';
import { createPagePlaces } from '../src/page-places.js';
import { baseFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { tcGens, tcGroup, withSlides } from '../src/tc-kernel.js';
import { seenIso } from '../src/play-iso.js';
import { playState } from './support/play-state.js';

/** Every hyperbolic surface of the cards, of the famous ones and of the list of supported ones, once each. */
const SURFACES = (() => {
  const supported = JSON.parse(readFileSync(new URL('../data/supported-surfaces.json', import.meta.url), 'utf8')), out = new Map();
  for (const sig of [...Object.values(CARDS).map((c) => c.sig), ...FAMOUS.entries.map((e) => e.ascii || e.id), ...supported, 'ooxx', 'of', '23f']) {
    let m;
    try { m = makeModel(parseSignature(sig)); } catch { continue; }
    if (m.kind === 'H' && !out.has(sigText(m))) out.set(sigText(m), { sig, make: () => makeModel(parseSignature(sig)) });
  }
  return [...out.values()];
})();

const cutsWithLength = (m) => cutsOf(m).filter((c) => c.len);
/** The surface's sliders moved: each cut longer or shorter than it opens, and twisted where it can be. */
function moveSliders(m) {
  const { lo, hi } = rangeOf(m);
  cutsWithLength(m).forEach((c, i) => {
    setLen(m, c.id, Math.max(lo, Math.min(hi, c.len * (i % 2 ? 0.6 : 1.7))));
    try { setTw(m, c.id, 0.1 + 0.17 * i); } catch { /* a cut with no twist */ }
  });
}
/** The picture dragged by d in the direction a. */
const drag = (m, d, a) => { shift(m, slide(ORIGIN, unitPt([Math.sinh(d) * Math.cos(a), Math.sinh(d) * Math.sin(a), Math.cosh(d)]))); if (!m.st.elementary) settle(m); };
/** How many tiles f goes on from: each asks the surface's geometry for its neighbours once. */
function tilesOf(m, f) {
  let n = 0;
  const { nb } = m.geo, was = nb.slice();
  was.forEach((l, y) => { nb[y] = { get 0() { n++; return l[0]; }, get 1() { n++; return l[1]; } }; });
  try { f(); } finally { was.forEach((l, y) => { nb[y] = l; }); }
  return n;
}
const playOf = (m) => createPlayController({
  ...playState(() => m), getSphereChart: () => 'globe', activeEuclidChart: () => 'plane', getWeave: () => null, getWeaveOpts: () => ({ W0: 0.055 }),
  looseWeave: () => ({ classes: [], lmin: 0 }), isRosette: () => false, isFrieze: () => false, orderAt: (f) => (Number.isFinite(m.st.orders[f]) ? m.st.orders[f] : 0),
});

// (the page's own way home, page-places.js, over the model m; whatever else of the page it speaks to does nothing. told: what
// it has the page draw and write, in order; on: Play goes)
const nobody = new Proxy(function () {}, { get: () => nobody, apply: () => nobody });
globalThis.requestAnimationFrame ??= () => 0;
function wayHomeOf(m, play, { told = [], on = false } = {}) {
  const page = { view: { m, chartKind: 'disc', gone: I3 }, pane: {}, hand: {}, choice: { centreAt: null }, layout: {} }, path = { dir: null };
  let made = null;
  const places = createPagePlaces({
    page, dom: { $: () => null }, ask: { hasPattern: () => true, onBand: () => false, activeEuclidChart: () => 'plane', zoomTold: () => 1 },
    parts: {
      disc: nobody, fluid: nobody, meters: nobody, loop: nobody, charts: nobody, cuts: nobody, words: nobody, print: { lent: () => false },
      url: { address: () => told.push('address'), touch() {} },
      pane: { pane: null, paneBuild: () => told.push(m.st.view.slice()), panePush() {}, settleAll: () => settle(m) },
      aim: { uhpAngleFor: () => 0, aim: {}, aimNow() {}, aimedDisc: () => false },
      camera: { standAnew() {}, fenceFlat() {}, moveStep: ({ S }) => { made = S; shift(m, S); return true; } },
      timeColor: { tcCardBase: () => null },
      play: { ...play, asked: () => (on ? {} : null), takeUp: () => on, stopPlay() {}, clearPlay() {}, getPath: () => path },
    },
  });
  /** Reload is pressed, with that place kept or that way chosen: the motion it makes from home; null: home itself. Or the row of a generator of Time + Color has a right press: { base, gen: which of the set `set`, the usual one }. */
  return ({ place = null, way = null, base = null, set = 0, gen = 0 }) => { page.choice.centreAt = place; path.dir = way; made = null; if (base) assert.ok(places.centreOnGen(base, set, gen)); else places.wayHome(); return made; };
}

/** The most tiles that one press or one hover may walk. */
const FEW = 2000;
/** Each surface, with Play and Reload over it and the ways that Play lists there. */
const RIGS = SURFACES.map(({ sig, make }) => ({ sig, m: make() })).filter(({ m }) => !m.st.elementary).map(({ sig, m }) => { recentre(m); const play = playOf(m); return { sig, m, play, press: wayHomeOf(m, play), ways: play.pathWays().map((w) => w.id) }; });

test('a press on Reload walks few tiles, whatever place or generator it goes to, and brings the copy it always brought', () => {
  let presses = 0, most = [0];
  for (const { sig, m, press, ways } of RIGS) {
    recentre(m);
    const whole = scene(m, 8, { cache: false }), places = namedPlaces(m), at = places.map((pt) => findSpecialTarget(m, pt, whole));
    const asked = [...places.map(({ id, label }) => [label, { place: id }]), ...ways.map((id) => [id, { way: id }])];
    asked.forEach(([name, what], i) => {
      recentre(m); drag(m, 0.7, 0.9);
      let made = null;
      const n = tilesOf(m, () => { made = press(what); });
      if (what.place) assert.deepEqual(made, dist(ORIGIN, at[i].p) > 1e-9 ? at[i].S : null, `${sig} ${name}: the picture moves as it did when all the tiles within 8 were walked`);
      if (n > most[0]) most = [n, `${sig} ${name}`];
      presses++;
    });
  }
  assert.ok(presses > 1000, `${presses} presses`);
  assert.ok(most[0] <= FEW, `the most: ${most[0]} tiles, ${most[1]}`);
});

test('a right press on a generator\'s row in Time + Color brings its point or its line to the middle, however far off that is', () => {
  let presses = 0;
  for (const sig of ['3333', '*642', 'ooo', 'oof', '23x', '(12)*498', '*7*3722x', '*(12)449*23', 'o4*23*47xx']) {
    const m = makeModel(parseSignature(sig)), base = baseFluidDomain(m), press = wayHomeOf(m, playOf(m));
    tcGroup(base).std.forEach(({ M, move }, gen) => {
      recentre(m);
      const { type, centre, axis } = seenIso(m, picToDomMatrix(m, base), M);
      drag(m, 0.7, 0.9);
      const S = press({ base, gen }) || I3, off = centre ? dist(ORIGIN, apply(S, centre)) : Math.asinh(Math.abs(apply(S, axis)[2]));
      assert.ok(off < 1e-3, `${sig}: the ${type} that leads ${move.toFixed(1)} off is ${off} from the middle`);
      presses++;
    });
  }
  assert.ok(presses > 50, `${presses} presses`);
});

test('n-1231-210050: a right press on the row of a translation of the plane brings the step that is lit for it to the middle, on every wallpaper and strip', () => {
  // (the card says "right-click to center" on every row, and on those of `o` and `∗∗` nothing came of it, for a slide of the plane has no line of its own)
  let presses = 0;
  for (const sig of ['o', '2222', '442', '333', '632', '**', '*x', 'xx', '*2222', '22*', '22x', '2*22', '*442', '4*2', '*333', '3*3', '*632', 'ii', 'ix', 'i*', '*ii', '22i', '2*i', '*22i']) {
    const m = makeModel(parseSignature(sig)), base = baseFluidDomain(m), { p0 } = tcGroup(base), set = withSlides(0), press = wayHomeOf(m, playOf(m));
    tcGens(base, set).forEach(({ M, what }, gen) => {
      if (what.type !== 'slide') return;
      recentre(m);
      const far = m.st.view[2];
      pan(m, [1.3, m.st.frieze ? 0 : 0.7], [0, 0]);
      press({ base, set, gen });
      assert.notEqual(m.st.view[2], far, `${sig}: the picture has come from home`);
      const { steps, mid } = slideShown(m, base, p0, M), at = apply(m.st.view, mid);
      assert.ok(Math.abs(at[0]) < 1e-9 && (m.st.frieze || Math.abs(at[1]) < 1e-9), `${sig}: the middle of the step is at ${at}, ${steps} steps on`);
      presses++;
    });
  }
  assert.equal(presses, 17 * 2 + 7);
});

test('the first press of a visit is as quick: to go to the point one way goes round, the ways of the surface are not all looked up', () => {
  let presses = 0, most = [0];
  for (const { sig, m, ways } of RIGS) for (const way of ways.filter((id) => id.startsWith('orbit'))) {
    const press = wayHomeOf(m, playOf(m));                                  // (a Play that nothing was asked of before)
    recentre(m); drag(m, 0.7, 0.9);
    const n = tilesOf(m, () => press({ way }));
    if (n > most[0]) most = [n, `${sig} ${way}`];
    presses++;
  }
  assert.ok(presses > 300, `${presses} presses`);
  assert.ok(most[0] <= 50, `the most: ${most[0]} tiles, ${most[1]}`);       // (the page looks at a few itself, to bring the picture home)
});

test('a press on Reload draws the picture once, where it ends, and the address is written once: by Play, where Play goes on', () => {
  for (const sig of ['3333', '*642', '246', 'ooo']) for (const on of [false, true]) {
    const m = makeModel(parseSignature(sig)), play = playOf(m), told = [], press = wayHomeOf(m, play, { told, on });
    for (const what of [{ place: namedPlaces(m).at(-1).id }, { way: play.pathWays()[0].id }, {}]) {
      recentre(m); drag(m, 0.7, 0.9); told.length = 0;
      press(what);
      assert.deepEqual(told, on ? [m.st.view] : [m.st.view, 'address'], `${sig} ${JSON.stringify(what)}${on ? ', Play on' : ''}`);
    }
  }
});

test('the generator of a way of Play is looked for no farther than it stands', () => {
  const far = new Map();
  let asked = 0;
  for (const { sig, m, play, ways } of RIGS) for (const id of ways) for (const aside of [0, 0.6]) {
    recentre(m); if (aside) drag(m, aside, 2.2);
    const n = tilesOf(m, () => play.wayMatrix(id));
    if (n > FEW) far.set(sig, Math.max(n, far.get(sig) || 0));
    asked++;
  }
  assert.ok(asked > 1000, `${asked} asked`);
  // (one surface is so wide that its mirror's corners stand 7 and 8 from its middle, and the walk has to go there)
  assert.deepEqual([...far.keys()], ['33*234567'], [...far].join('; '));
});

/** What of a surface can be looked for, each by what finds the nearest one in a scene: { id: find(sc) }. */
function thingsOf(m) {
  const things = {}, point = (list, is) => (sc) => nearestOf(sc[list], (x) => (is(x) ? x.p[2] : Infinity)), end = (list, is) => (sc) => nearestOf(sc[list], (x) => (is(x) ? x.X[2] : Infinity));
  m.st.orders.forEach((o, f) => { if (o === Infinity) things['cusp ' + f] = end('ideal', (c) => c.f === f); else if (o > 1) things['cone ' + f] = point('cones', (c) => c.f === f); });
  (m.st.corners || []).forEach((o, k) => { things['corner ' + k] = Number.isFinite(o) ? point('corners', (c) => c.k === k) : end('tips', (c) => c.k === k); });
  for (const { id } of cutsOf(m)) {
    for (const s of [0, 1]) things[`port ${id} ${s}`] = point('rows', (r) => r.c === id && r.s === s);
    things['line ' + id] = (sc) => nearestOf([...sc.lines, ...sc.funnels], (l) => (l.c === id ? Math.abs(l.n[2]) : Infinity));
  }
  return things;
}
const farOff = (x) => (x === null ? NaN : x.p ? dist(ORIGIN, x.p) : x.n ? Math.asinh(Math.abs(x.n[2])) : Math.log(x.X[2]));
/** Everything there is to look for, by copyNear and in the whole scene: the same distance, or neither has it. */
function sameAsWhole(m, most, where) {
  const whole = scene(m, most, { cache: false });
  let n = 0;
  for (const [id, find] of Object.entries(thingsOf(m))) {
    const got = farOff(copyNear(m, most, find)), want = farOff(find(whole));
    assert.ok(Object.is(got, want) || Math.abs(got - want) < 1e-9, `${where}, ${id}: found at ${got}, and the nearest is at ${want}`);
    n++;
  }
  return n;
}

test('what copyNear finds is the nearest of all, on every surface, its sliders moved and its picture dragged', () => {
  let n = 0;
  for (const { sig, make } of SURFACES) for (const moved of [false, true]) {
    const m = make();
    if (moved && !cutsWithLength(m).length) continue;
    if (moved) moveSliders(m);
    recentre(m);
    n += sameAsWhole(m, 6, `${sig}${moved ? ', its sliders moved' : ''}, at home`);
    drag(m, 1.3, 2.6 + (moved ? 2 : 0));
    n += sameAsWhole(m, 6, `${sig}${moved ? ', its sliders moved' : ''}, dragged`);
  }
  assert.ok(n > 2500, `${n} looked for`);
});

test('the same where it stands far, and from an open funnel with the page\'s own tile far along its waist', () => {
  for (const sig of ['33*234567', '2*32', 'ooxx', 'oof']) { const m = makeModel(parseSignature(sig)); recentre(m); sameAsWhole(m, 8, sig); drag(m, 0.9, 1); sameAsWhole(m, 8, `${sig}, dragged`); }
  const m = makeModel(parseSignature('23f'));
  recentre(m);
  const waist = (R) => nearestOf(scene(m, R, { cache: false }).funnels, (l) => Math.abs(l.n[2]));
  shift(m, slide(footOn(ORIGIN, waist(5).n), ORIGIN));
  for (const along of [4.5, 6, -6]) {
    const keep = m.st.view, { F, Fi } = frameOfLine(waist(3).n);
    shift(m, slideOn(F, Fi, along));
    const { n } = waist(7);
    for (const side of [1, -1]) { const at = m.st.view; shift(m, slide(ORIGIN, unitPt([side * Math.sinh(1) * n[0], side * Math.sinh(1) * n[1], Math.cosh(1)]))); sameAsWhole(m, 8, `23f, ${along} along its funnel's waist and 1 ${side > 0 ? 'to one side' : 'to the other'}`); m.st.view = at; refreshView(m); }
    m.st.view = keep; refreshView(m);
  }
});
