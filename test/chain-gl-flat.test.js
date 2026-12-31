// chain-gl-flat.test.js — what a picture of the flat plane's Quotient or Pants asks of the card, and that it is the strands' picture (src/chain-gl-flat.js).
//
// His note: "I'm scrolling at the Star 333 on my phone, and it's a little, uh, jittery right now" (Tue 29 Dec 2026, 16:44). Counted here against a card that draws nothing, at his phone's size, over every wallpaper and every strip. Until
// that evening a picture of ∗333 was 100 draws and 1,700 calls, 37 of them places sent into a buffer that the picture before was still being drawn from; 22× had 124 draws, and none of the seventeen fewer than 28.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createChainGL } from '../src/chain-gl.js';
import { bindChartProgram } from '../src/chain-gl-insts.js';
import { flatSheetOf, isLaidFlat } from '../src/chain-gl-flat.js';
import { programsOfScene } from '../src/chain-gl-layers.js';
import { makeModel, pan } from '../src/model.js';
import { hasPantsFlat, pantsCutNamesFlat, pantsOfFlat } from '../src/pants-flat.js';
import { conesByFeature } from '../src/paint-2d.js';
import { scene } from '../src/pattern.js';
import { printOf } from '../src/prints.js';
import { parseSignature } from '../src/signature.js';
import { FINE_PX, subdivideE2 } from '../src/smooth.js';
import { subtilingOf } from '../src/subtiling.js';
import { fakeCanvas, swapGlobals } from './_dom.js';
import { createProxyMockGl } from './_gl-mock.js';
import { FLAT_LEN_MAX, FLAT_LEN_MIN } from '../src/flat.js';
import { softCard } from './_soft-card.js';

const WALLPAPERS = ['o', '2222', '**', '*x', 'xx', '22*', '22x', '*2222', '2*22', '442', '*442', '4*2', '632', '*632', '333', '*333', '3*3'], STRIPS = ['ii', 'ix', 'i*', '*ii', '22i', '2*i', '*22i'];
/** Every print that is laid so, on every flat surface that has it: [name, model, collar]. */
const PRINTS = [...WALLPAPERS, ...STRIPS].flatMap((sig) => {
  const m = makeModel(parseSignature(sig)), pants = hasPantsFlat(m) ? pantsCutNamesFlat(m).map((cut) => [`${sig} in the Pants, ${cut}`, m, pantsOfFlat(m, cut)]) : [], stones = printOf(m, {}, 'pebbles');
  return [[`${sig} in the Quotient`, m, subtilingOf(m)], ...pants, ...(isLaidFlat(stones) ? [[`${sig} in the Pebbles`, m, stones]] : [])];
});

/** The painter of the strands on such a canvas. */
function painterOn(t, canvas) {
  t.after(swapGlobals({ document: { createElement: () => canvas } }).restore);
  return createChainGL(fakeCanvas({ width: canvas.width, height: canvas.height, parentElement: canvas.parentElement, without: ['style', 'remove'] }));
}
const FLICK = { kind: 'E', X: { k: 0, br: 14, bi: 3 }, open: 1 / 30, step: 1 / 60, frameT: 1 / 60, tent: true };
/** A picture as disc.js hands it over; `scale`: how many px the plane's unit has, zoom: how many times as near that is as the page opens it. */
function pictureOf(m, collar, { W, H, dpr, scale, zoom = 1, marks = false, motion = null, dark = true, chosen = [] }) {
  const sc = scene(m, Math.hypot(W, H) / 2 / scale + 0.5), n = collar.length, its = (list) => (marks ? list : []);
  return {
    W, H, dpr, cx: W / 2, cy: H / 2, Rpx: W / 2, scaleE: scale, zoom, kind: 'E', chart: 'plane', ground: dark ? '#000000' : '#ffffff', edge: dark ? '#111817' : '#1d1d24', dark, ribbon: 0.075, collar, byF: conesByFeature(sc, n), rims: sc.rims,
    colors: ['#4A89B8', '#D99445', '#8869B0', '#7AA36B'], selC: new Set(chosen), selK: new Set(), n, scene: sc, model: m, marksOff: !marks, cones: its(sc.cones), lines: its(sc.lines), segs: its(sc.segs), glides: its(sc.glides), magnify: true, rest: !motion, motion,
  };
}

test('a picture of the Quotient or the Pants under a flick is a dozen draws, and its places are sent once, on every flat surface, near or far, with the marks and without', (t) => {
  const calls = new Map(), wrote = [], note = (k, a) => { calls.set(k, (calls.get(k) || 0) + 1); if (k === 'bindBuffer') bound = a[1]; if (k === 'bufferSubData') wrote.push(bound); }, gl = new Proxy(createProxyMockGl(), { get: (it, k) => { const f = it[k]; return typeof f === 'function' ? (...a) => { note(k, a); return f(...a); } : f; } });
  let bound = null;
  const chain = painterOn(t, fakeCanvas({ gl, width: 1080, height: 1880, className: 'chain-gl' })), many = (is) => [...calls].reduce((sum, [k, n]) => sum + (is(k) ? n : 0), 0), over = [];
  let views = 0;
  for (const [name, m, collar] of PRINTS) for (const scale of [60, 100, 300]) for (const marks of [false, true]) {
    const how = { W: 443, H: 771, dpr: 2.4375, scale, marks, motion: FLICK };
    for (let i = 0; i < 4; i++) { wrote.length = 0; chain.render(pictureOf(m, collar, how)); }
    const before = wrote.splice(0);
    pan(m, [0, 0], [0.11, -0.05]);
    const next = pictureOf(m, collar, how), laid = marks ? 4 : 0;                        // (the marks and the lines of the group have four draws of their own at the most, and the copies' places are not theirs)
    calls.clear();
    assert.equal(chain.render(next), true, name);
    const drawn = many((k) => /^draw(Arrays|Elements)/.test(k)), asked = many(() => true), sent = many((k) => k === 'bufferSubData') + many((k) => k === 'bufferData');
    views++;
    if (drawn < 5 || drawn > 12 + laid || asked > 150 + 20 * laid || sent > 1 + laid) over.push(`${name}, ${scale} px to the unit${marks ? ', with the marks' : ''}: ${drawn} draws, ${asked} calls, ${sent} times places sent`);
    if (!marks) assert.ok(before.length === 1 && wrote.length === 1 && wrote[0] !== before[0], `${name}: they are not written over those that the card still draws the picture before from`);
  }
  assert.ok(views >= 180, `${views} views`);
  assert.deepEqual(over, []);
  // (each strand by itself, as it was: what is counted here is what was too much)
  const [, m, collar] = PRINTS.find(([name]) => name.startsWith('*333 ')), was = pictureOf(m, asStrands(collar), { W: 443, H: 771, dpr: 2.4375, scale: 100, motion: FLICK });
  chain.render(was); calls.clear(); chain.render(was);
  assert.ok(many((k) => /^draw(Arrays|Elements)/.test(k)) >= 100 && many(() => true) > 800 && many((k) => k === 'bufferSubData') >= 30, `the strands of ∗333: ${many(() => true)} calls`);
});

/** The same print with a strand more, which is laid by no mesh: the strands' painter has it, each piece and each line by itself. */
const asStrands = (collar) => Array.from(collar, (entry) => entry && Object.assign([...entry, Object.assign([[0, 0, 1], [0, 0, 1], [0, 0, 1]], { open: false, look: 'edge', level: 0, color: '#000000' })], { ...entry, strands: true }));

test('it asks for less than a third of the triangles that the strands did, and the stones for as many', (t) => {
  let sum = 0;
  const gl = new Proxy(createProxyMockGl(), { get: (it, k) => { const f = it[k]; return typeof f === 'function' ? (...a) => { if (/^draw(Arrays|Elements)Instanced$/.test(k)) { const [n, copies] = k === 'drawArraysInstanced' ? [a[2], a[3]] : [a[1], a[4]]; sum += copies * (a[0] === it.TRIANGLES ? n / 3 : Math.max(0, n - 2)); } return f(...a); } : f; } });
  const chain = painterOn(t, fakeCanvas({ gl, width: 1080, height: 1880, className: 'chain-gl' })), over = [];
  for (const [name, m, collar] of PRINTS) {
    const [now, was] = [collar, asStrands(collar)].map((it) => {
      sum = 0;
      for (const scale of [60, 100, 300]) for (const by of [[0, 0], [0.31, -0.17], [0.31, -0.17], [-0.62, 0.34]]) { pan(m, [0, 0], by); chain.render(pictureOf(m, it, { W: 443, H: 771, dpr: 2.4375, scale, motion: FLICK })); }
      return Math.round(sum);
    });
    if (!(now > 0 && now <= was * (name.endsWith('Pebbles') ? 1.1 : 0.33))) over.push(`${name}: ${now} triangles, and the strands ${was}`);
  }
  assert.deepEqual(over, []);
});

const SMALL = { W: 52, H: 40, dpr: 2 };
/** What the painter has on its canvas of such a picture, at rest. */
function drawn(t, m, collar, how) {
  const { canvas, begin, picture } = softCard(how.W * how.dpr, how.H * how.dpr), chain = painterOn(t, canvas);
  begin();
  assert.equal(chain.render(pictureOf(m, collar, how)), true);
  return picture();
}
/** How far two pictures are apart: the most of any channel, and how many pixels by more than 2 of 255. */
function apart(a, b) {
  let most = 0, over = 0;
  for (let i = 0; i < a.length; i += 4) { let d = 0; for (let c = i; c < i + 4; c++) d = Math.max(d, Math.abs(a[c] - b[c])); most = Math.max(most, d); if (d > 2) over++; }
  return { most, over };
}

test('it is the picture that the strands are: piece by piece and line by line, on every wallpaper and on a strip, by night and by day', (t) => {
  PRINTS.filter(([name]) => !/^(ix|i\*|\*ii|22i|2\*i|\*22i) /.test(name)).forEach(([name, m, collar], i) => {
    pan(m, [0, 0], [0.137 + 0.013 * i, -0.083]);
    const how = { ...SMALL, scale: [22, 31, 47, 60][i % 4], dark: i % 3 > 0, ...(/Pebbles/.test(name) && i % 2 ? { scale: 140, zoom: 3 } : null) }, was = drawn(t, m, asStrands(collar), how), is = drawn(t, m, collar, how);
    assert.ok(new Set(new Uint32Array(was.buffer)).size > 3, `${name}: there is a picture, of pieces and lines`);
    assert.deepEqual(apart(was, is).over, 0, `${name}, ${how.scale} px to the unit: ${JSON.stringify(apart(was, is))}`);
  });
});

test('and near by, where one kind of stone is cut finer and the other is not, as it is under the strands', (t) => {
  // (22∗ has stones of two kinds. In a mesh with one fineness for all a picture at rest was up to 28 of 255 off along those whose pieces nobody sees yet)
  const m = makeModel(parseSignature('22*')), collar = printOf(m, {}, 'pebbles'), at = (px) => flatSheetOf(collar, px).bytes.byteLength;
  const [one, other] = [...new Set(collar.flat().filter((s) => s.look === 'edge').map((s) => Math.round(FINE_PX / subdivideE2(s, { within: 0 }).off)))].sort((a, b) => a - b);
  assert.ok(one > 60 && other > 1.05 * one, `their pieces come in sight from ${one} px to the unit on, and from ${other}`);
  assert.ok(at(0) === at(0.98 * one) && at(1.02 * one) > at(0) && at(1.02 * other) > at(0.98 * other), 'finer once, and then for the others too');
  for (const px of [0.98 * one, 1.02 * one, 0.98 * other, 1.02 * other]) {
    const how = { W: 104, H: 80, dpr: 1, scale: px, zoom: 3 }, was = drawn(t, m, asStrands(collar), how), is = drawn(t, m, collar, how);
    assert.equal(apart(was, is).over, 0, `${Math.round(px)} px to the unit: ${JSON.stringify(apart(was, is))}`);
  }
});

// (A second reader, that evening: at the least Length and at the greatest the stones are so long and thin that from afar the lines of two neighbours lie over each other, and the tip of each is a sharp bend. With all that a feature has in one part of
// the mesh, and a mirror image's line halved the other way, up to 5,600 of a phone's 709,000 pixels were up to 104 of 255 off)
test('and the stones at both ends of a Length, looked at from afar, where the lines of two of them lie over each other', (t) => {
  ['**', 'xx', '22*', '22x'].forEach((sig, i) => [FLAT_LEN_MIN, FLAT_LEN_MAX].forEach((len) => {
    const m = makeModel(parseSignature(sig)), how = { W: 40, H: 31, dpr: 1.5, scale: 20 + 3 * i, dark: i % 2 > 0 };
    m.st.len = len;
    pan(m, [0, 0], [0.21, -0.17]);
    const collar = printOf(m, {}, 'pebbles');
    assert.equal(apart(drawn(t, m, asStrands(collar), how), drawn(t, m, collar, how)).over, 0, `${sig} at Length ${len}, ${how.scale} px to the unit`);
  }));
});

test('a stone that has gone out of the picture but for its line is there still', (t) => {
  // (2∗∞'s stone about its cone point is longest straight up and down. The end of it is to be one px above the picture, where its line is some five px wide)
  const m = makeModel(parseSignature('2*i')), collar = printOf(m, {}, 'pebbles'), how = { W: 60, H: 46, dpr: 1, scale: 200, zoom: 4 }, up = Math.max(...collar[0].flat().map(([, y]) => Math.abs(y))), { T } = conesByFeature(scene(m, 1), collar.length)[0][0];
  assert.ok(Math.abs(up - Math.max(...collar[0].flat().map(([x, y]) => Math.hypot(x, y)))) < 1e-9);
  pan(m, [0, 0], [-T[2], (how.H / 2 + 1) / how.scale + up - T[5]]);
  const was = drawn(t, m, asStrands(collar), how), top = was.slice(4 * how.W * (how.H - 1));
  assert.ok(top.some((v, i) => i % 4 < 3 && v > 24), 'some of its line is seen at the top');
  assert.equal(apart(was, drawn(t, m, collar, how)).over, 0);
});

test('a stone that is chosen has its light, which the strands lay, and the Quotient has none', (t) => {
  const m = makeModel(parseSignature('22x')), how = { ...SMALL, scale: 31 }, stones = printOf(m, {}, 'pebbles'), pieces = subtilingOf(m);
  assert.ok(apart(drawn(t, m, stones, how), drawn(t, m, stones, { ...how, chosen: [0] })).over > 100);
  assert.equal(apart(drawn(t, m, asStrands(stones), { ...how, chosen: [0] }), drawn(t, m, stones, { ...how, chosen: [0] })).over, 0);
  assert.equal(apart(drawn(t, m, pieces, how), drawn(t, m, pieces, { ...how, chosen: [0] })).most, 0, 'its pieces are no part of a feature');
});

test('and that is seen: with the inks laid in another order, or one line left out, the pictures part', (t) => {
  const m = makeModel(parseSignature('*333')), collar = subtilingOf(m), how = { W: 64, H: 52, dpr: 2, scale: 30 }, was = drawn(t, m, asStrands(collar), how), sheet = flatSheetOf(collar), part = sheet.parts.find(Boolean), laid = part.laid.slice();
  assert.equal(apart(was, drawn(t, m, collar, how)).over, 0);
  part.laid = [laid[1], laid[0], laid[2]];
  assert.ok(apart(was, drawn(t, m, collar, how)).over > 100, 'the deep pieces under the light ones');
  part.laid = [laid[0], laid[1], { from: laid[2].from, many: laid[2].many - 60 }];
  assert.ok(apart(was, drawn(t, m, collar, how)).over > 5, `ten lines less: ${JSON.stringify(apart(was, drawn(t, m, collar, how)))}`);
  part.laid = laid;
});

test('an entry whose copies are said to stand apart has none that touches another, whatever the Length and the Twist', () => {
  let asked = 0;
  for (const [sig, shapes] of [['2222', [{}, { len: 0.8 }, { len: 3.1, tw: 0.3 }]], ['*2222', [{}, { len: 0.7 }, { len: 2.6 }]], ['2*22', [{}, { len: 0.9 }, { len: 2.4 }]]]) for (const shape of shapes) {
    const m = makeModel(parseSignature(sig));
    Object.assign(m.st, shape);
    const sc = scene(m, 4);
    for (const cut of pantsCutNamesFlat(m)) {
      const collar = pantsOfFlat(m, cut), byF = conesByFeature(sc, collar.length);
      assert.equal(collar.filter((e) => e.apart).length, sig === '2*22' ? 2 : 4, `${sig}, ${cut}`);
      collar.forEach((entry, f) => {
        if (!entry.apart) return;
        // (a cell is a rectangle, its first strand that has corners the whole of it: two that do not touch are parted by the line of a side of the one)
        const corners = entry.filter((s) => s.look === 'fill').flat(), placed = byF[f].map(({ T }) => corners.map(([x, y]) => [T[0] * x + T[1] * y + T[2], T[3] * x + T[4] * y + T[5]]));
        const ways = [[1, 0], [0, 1]].map(([u, v]) => { const { e, n } = sideOf(corners); return [u * e[0] + v * n[0], u * e[1] + v * n[1]]; });
        for (let i = 1; i < placed.length; i++) {
          const parted = ways.some((w) => { const along = (list) => list.map((p) => p[0] * w[0] + p[1] * w[1]), a = along(placed[0]), b = along(placed[i]); return Math.min(...a) > Math.max(...b) + 0.05 || Math.min(...b) > Math.max(...a) + 0.05; });
          assert.ok(parted, `${sig} at ${JSON.stringify(shape)}, ${cut}: entry ${f} touches its copy ${i}`);
          asked++;
        }
      });
    }
  }
  assert.ok(asked > 200, `${asked} pairs`);
});
/** The two ways that the sides of a cell run. */
function sideOf(corners) {
  let e = [1, 0], long = 0;
  for (let i = 1; i < 12; i++) { const d = [corners[i][0] - corners[0][0], corners[i][1] - corners[0][1]], l = Math.hypot(...d); if (l > long && i < 4) { long = l; e = [d[0] / l, d[1] / l]; } }
  return { e, n: [-e[1], e[0]] };
}

test('the other prints of the flat plane are the strands\' as before, and a picture of these asks for one program less than it did', () => {
  const m = makeModel(parseSignature('*333'));
  assert.equal(isLaidFlat(subtilingOf(m)), true);
  assert.equal(isLaidFlat(subtilingOf(makeModel(parseSignature('*642')))), false, 'the hyperbolic plane has its own: chain-gl-sheets.js');
  assert.equal(isLaidFlat([]), false);
  const line = (more) => isLaidFlat(Object.assign([Object.assign([Object.assign([[0, 0, 1], [1, 0, 1], [1, 1, 1]], { open: true, look: 'edge', color: '#ffffff' }, more)], { strands: true })], { ofNone: true }));
  assert.deepEqual([line(), line({ prev: [-1, 0, 1] }), line({ level: 2 }), line({ look: 'mail' })], [true, false, false, false], 'a line that goes on in its next turn, the rings of the Ripples, and the bands of Rings');
  assert.deepEqual([...programsOfScene({ kind: 'E', collar: subtilingOf(m) })], ['ground', 'flatSheet']);
  assert.deepEqual([...programsOfScene({ kind: 'E', collar: subtilingOf(m), cones: [{}], lines: [{}], isChosen: true })], ['cone', 'line', 'ground', 'flatSheet']);
  // (stones: those of a surface with bands have inks of their own, which the painter that folds a cell does not take; and one that is chosen has a light about it, for which the strands have to be there)
  const stones = (sig) => printOf(makeModel(parseSignature(sig)), {}, 'pebbles');
  assert.deepEqual(WALLPAPERS.filter((sig) => isLaidFlat(stones(sig))), ['**', '*x', 'xx', '22*', '22x']);
  assert.deepEqual([...programsOfScene({ kind: 'E', collar: stones('xx') })], ['ground', 'flatSheet']);
  assert.deepEqual([...programsOfScene({ kind: 'E', collar: stones('xx'), isChosen: true })], ['ground', 'flatSheet', 'comma', 'ribbon']);
});

// (The class of his note is each print that the strands lay with many draws. The Pebbles of the plane's five groups that have bands are 36 of them, in colours that the folding painter does not take: 434 numbers told of a picture for 32 of
// them, 206 since a program is told of the chart once in it)
test('a program that draws many times in a picture is told of the chart once, and of a picture that is another, anew', (t) => {
  const told = [], gl = new Proxy({}, { get: (_t, k) => (/^uniform/.test(String(k)) ? (name, ...v) => told.push([name, ...v]) : () => {}) }), u = new Proxy({}, { get: (_t, k) => k }), ctx = { gl, setChartUniforms: () => told.push(['uChart']) };
  const G = { cx: 10, cy: 20, chartId: 0 }, frame = { W: 100, H: 80, G, fboDpr: 2, sceneR: 3, chartRpx: 40, isEuclid: false, lineRoom: 5, told: new Map() }, a = { prog: 'a', u }, b = { prog: 'b', u }, bind = (...v) => { told.length = 0; bindChartProgram(ctx, ...v); return told.map(([name]) => name); };
  const whole = ['uSize', 'uCenter', 'uRpx', 'uDpr', 'uChart', 'uPen', 'uLineRoom', 'uLinePen', 'uSmall', 'uFadeZ'];
  assert.deepEqual([bind(frame, a), bind(frame, a), bind(frame, b), bind(frame, a, null, false, 40, true)], [whole, ['uFadeZ'], whole, ['uFadeZ']], 'the fade goes by the strand too, and is told each time');
  assert.deepEqual([bind(frame, a, null, true, 40), bind(frame, a)], [whole, whole], 'on the other plane, and back');
  assert.deepEqual([bind({ ...frame, told: new Map() }, a), bind({ ...frame, told: undefined }, a), bind({ ...frame, told: undefined }, a)], [whole, whole, whole]);
  const m = makeModel(parseSignature('xx')), collar = asStrands(printOf(m, {}, 'pebbles')), calls = new Map(), card = new Proxy(createProxyMockGl(), { get: (it, k) => { const f = it[k]; return typeof f === 'function' ? (...v) => { calls.set(k, (calls.get(k) || 0) + 1); return f(...v); } : f; } });
  const chain = painterOn(t, fakeCanvas({ gl: card, width: 1080, height: 1880, className: 'chain-gl' })), args = pictureOf(m, collar, { W: 443, H: 771, dpr: 2.4375, scale: 100, motion: FLICK });
  chain.render(args); calls.clear(); chain.render(args);
  const many = [...calls].reduce((sum, [k, n]) => sum + (/^uniform/.test(k) ? n : 0), 0);
  assert.ok(calls.get('drawArraysInstanced') >= 32 && many < 230, `the Pebbles of ××: ${calls.get('drawArraysInstanced')} draws, ${many} numbers told`);
});

/** A card on which every buffer and array is known by when it was made: { gl, made: those that are there, heard: the canvas's listeners, old: what a loss took, refused: how often one of those was asked for }. */
function watchedCard() {
  const got = { made: new Set(), old: new Set(), refused: 0, heard: {}, told: [], wrote: [] };
  got.gl = new Proxy(createProxyMockGl(), { get: (it, k) => {
    const f = it[k];
    if (typeof f !== 'function') return f;
    if (/^create(Buffer|VertexArray)$/.test(k)) return (...a) => { const one = f(...a); got.made.add(one); return one; };
    if (/^(delete|bind)(Buffer|VertexArray)$/.test(k)) return (...a) => { const one = a.at(-1); if (got.old.has(one)) got.refused++; if (k.startsWith('delete')) got.made.delete(one); return f(...a); };
    if (/^uniform[234]fv?$/.test(k)) return (loc, ...v) => { got.told.push([loc?.name, ...v.flatMap((x) => (typeof x === 'number' ? [x] : Array.from(x)))]); return f(loc, ...v); };
    if (k === 'bufferSubData') return (what, off, data) => { got.wrote.push(data.length); return f(what, off, data); };
    return f;
  } });
  got.canvas = fakeCanvas({ gl: got.gl, width: 1080, height: 1880, className: 'chain-gl' });
  got.canvas.addEventListener = (what, f) => { got.heard[what] = f; };
  return got;
}
const PHONE = { W: 443, H: 771, dpr: 2.4375, scale: 100 };

test('a card that is lost and comes back has the mesh and its places anew', (t) => {
  const card = watchedCard(), chain = painterOn(t, card.canvas), m = makeModel(parseSignature('*333')), args = () => pictureOf(m, subtilingOf(m), PHONE);
  assert.equal(chain.render(args()), true);
  card.heard.webglcontextlost({ preventDefault() {} });
  for (const one of card.made) card.old.add(one);
  card.heard.webglcontextrestored();
  for (let i = 0; i < 4; i++) assert.equal(chain.render(args()), true, `picture ${i} after it`);
  assert.equal(card.refused, 0, 'nothing that went with it is asked for');
});

test('under a slider, which makes another print at every step, the card keeps the last few', (t) => {
  const card = watchedCard(), chain = painterOn(t, card.canvas), m = makeModel(parseSignature('2222')), many = [];
  for (let i = 0; i < 24; i++) {
    m.st.len = 1 + 0.05 * i;
    assert.equal(chain.render(pictureOf(m, subtilingOf(m), PHONE)), true);
    many.push(card.made.size);
  }
  assert.ok(many[23] === many[8] && many[8] <= many[0] + 9, `buffers and arrays of corners: ${many}`);
});

test('a wide pane looked at from afar has more copies than the list of places begins with, and all of them are sent', (t) => {
  const card = watchedCard(), chain = painterOn(t, card.canvas), m = makeModel(parseSignature('2222'));
  assert.equal(chain.render(pictureOf(m, pantsOfFlat(m, 'own'), { W: 1100, H: 1000, dpr: 2, scale: 60 })), true);
  assert.ok(Math.max(...card.wrote) > 6 * 256, `${Math.max(...card.wrote) / 6} places in one go`);
});

test('the inks are the strands\' in stored colours and in light, by night and by day, and another size of the picture is told', (t) => {
  const m = makeModel(parseSignature('*2222')), collar = subtilingOf(m), round = (l) => l.map((v) => v.toFixed(4)).join(' ');
  for (const dark of [true, false]) for (const srgb of [true, false]) {
    const card = watchedCard(), chain = painterOn(t, card.canvas), sc = scene(m, 4), of = (it, W = 200) => { card.told.length = 0; assert.equal(chain.renderToFbo({}, 2 * W, 300, { ...pictureOf(m, it, { ...PHONE, W, H: 150, dark }), scene: sc, dpr: 2, srgb }), true); return card.told.slice(); };
    of(collar);
    const mesh = of(collar).filter(([name]) => name === 'uInk').at(-1).slice(1), inks = new Set(), strands = new Set(of(asStrands(collar)).filter(([name]) => name === 'uColor').map(([, r, g, b]) => round([r, g, b])));
    for (let i = 0; i < 3 * flatSheetOf(collar).inks.length; i += 3) inks.add(round(mesh.slice(i, i + 3)));
    for (const one of inks) assert.ok(strands.has(one), `${one} is one of the strands' ${[...strands].join(', ')}`);
    assert.ok(inks.size >= 5, `${inks.size} inks`);
    assert.deepEqual([200, 240].map((W) => of(collar, W).filter(([name, w]) => name === 'uSize' && w === W).length > 0), [true, true], 'the size');
  }
});
