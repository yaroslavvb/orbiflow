// The two ends of a clock's scroll, the full part and the empty one. His note of Tue 22 Dec 2026, 11:56 (n-1222-115648), at
// 3333 under the Clocks: "maybe the clocks should have less of a contrast. So, right now it's going from bright blue to faded
// black; maybe have them similar, closer in intensity to each other." Asked of every ink that a colouring gives a copy, in
// both themes, of the three painters (the canvas, the mesh and the ball), and of what a copy too small to be a scroll shows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CLOCK_FAINT, SCROLLS, clockMixRgb, clockRimColor, clockStrength, emptyRgbOf, fillRungs, fillShare } from '../src/clocks.js';
import { clockInk } from '../src/ink-palette.js';
import { createClockMesh } from '../src/clocks-mesh-gl.js';
import { createClocksPaint } from '../src/clocks-paint.js';

const GROUNDS = [[true, [19, 19, 23]], [false, [255, 255, 255]]];
/** CIELAB, of a colour of stored values 0 to 1: how light it is, how strong its colour, and which (degrees). */
function lab([r, g, b]) {
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), [R, G, B] = [r, g, b].map(lin);
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  const X = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047), Y = f(0.2126 * R + 0.7152 * G + 0.0722 * B), Z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
  const a = 500 * (X - Y), c = 200 * (Y - Z);
  return { L: 116 * Y - 16, C: Math.hypot(a, c), h: (Math.atan2(c, a) * 180) / Math.PI };
}
/** Every ink a copy can have: of one colour, and of each colouring of up to eight. */
const INKS = [...new Map(Array.from({ length: 8 }, (_, n) => Array.from({ length: n + 1 }, (_, c) => clockInk(n + 1, c))).flat().map((ink) => [ink.join(), ink])).values()];

test('in every colour and both themes the two ends stand closer in light than they did, are told apart, and are of one hue', () => {
  assert.ok(INKS.length >= 8, `${INKS.length} inks`);
  for (const [dark, ground] of GROUNDS) {
    // (until his note: a tenth of white, or of the ink of the outlines, on the ground, whatever the copy's colour)
    const was = lab(ground.map((g, i) => g / 255 + (dark ? 0.10 : 0.09) * ((dark ? 1 : [20 / 255, 30 / 255, 45 / 255][i]) - g / 255))), base = lab(ground.map((g) => g / 255));
    for (const ink of INKS) {
      const full = lab(ink), empty = lab(emptyRgbOf(ink, ground, dark)), said = `${dark ? 'dark' : 'light'}, ink ${ink.map((x) => x.toFixed(2))}: L* ${full.L.toFixed(1)} full, ${empty.L.toFixed(1)} empty, ${was.L.toFixed(1)} before`;
      const apart = Math.abs(full.L - empty.L), before = Math.abs(full.L - was.L);
      // (half as far apart as they were, or under fourteen: by day the light inks, amber and lime, never stood far from the gray)
      assert.ok(apart < before && apart <= Math.max(14, 0.56 * before), `${said}: ${apart.toFixed(1)} apart of ${before.toFixed(1)}`);
      // (told at a glance: by lightness and the strength of the colour together, twelve steps of the eye and more)
      assert.ok(Math.hypot(apart, full.C - empty.C) >= 12, `${said}: too close`);
      assert.ok(Math.abs(empty.L - base.L) >= 8 && empty.C >= 12, `${said}: the empty part goes into the ground`);
      const turn = Math.abs(((full.h - empty.h + 540) % 360) - 180);
      assert.ok(turn <= 22, `${said}: the hue turns by ${turn.toFixed(0)} degrees`);
    }
  }
});

test('a copy too small to be a scroll is as strong as its scroll is in the mean, from the empty end to the full one', () => {
  for (const [dark, ground] of GROUNDS) {
    assert.equal(clockStrength(0), CLOCK_FAINT);
    assert.equal(clockStrength(1), 1);
    for (let p = 0; p < 1; p += 0.05) assert.ok(clockStrength(p + 0.05) > clockStrength(p));
    // (a dot is the ink at that strength on the ground: at the turn of the period it is the empty scroll's own colour)
    const ink = clockInk(1, 0), dot = ground.map((g, i) => g / 255 + clockStrength(0) * (ink[i] - g / 255));
    emptyRgbOf(ink, ground, dark).forEach((x, i) => assert.ok(Math.abs(x - dot[i]) < 1e-12));
    // (and the rim, where the dots end, lies between the ground and the ink, stronger the fuller they are)
    const far = [0, 0.5, 1].map((part) => clockRimColor([{ ink, part }], dark, ground, 0.4)).map((c) => Math.max(...c.map((x, i) => Math.abs(x - ground[i]))));
    assert.ok(far[0] > 15 && far[1] > far[0] && far[2] > far[1], `the rim's distance from the ground: ${far}`);
  }
});

test('the mesh fills the empty part of each copy in the copy\'s own colour', () => {
  const lod = 2, pts = (x) => Float32Array.from(SCROLLS[lod].poly.flatMap(([u, v]) => [x + 20 * u, 100 - 20 * v]));
  const colours = [0, 1, 2].map((c) => clockInk(3, c)), phase = 0.2;
  const cls = colours.map((ink) => ({ ink, part: fillShare(phase), span: SCROLLS.map((M) => fillRungs(phase, M)) }));
  const scene = { items: colours.map((_, i) => [{ lod, px: 20, pts: pts(100 + 100 * i) }]), flats: [[], [], []], slid: [[], [], []], dotList: [[], [], []] };
  for (const [dark, ground] of GROUNDS) {
    const words = createClockMesh().build(scene, cls, dark, -1, { emptyFirst: true, skipCoveredEmpty: true, rimBg: ground });
    const x = new Float32Array(words.buffer, words.byteOffset, words.length), seen = colours.map(() => new Set());
    for (let i = 0; i < words.length; i += 3) seen[Math.max(0, Math.min(2, Math.round((x[i] - 100) / 100)))].add(words[i + 2] >>> 0);
    colours.forEach((ink, i) => {
      const word = (rgb) => { const [r, g, b] = rgb.map((v) => Math.round(255 * v)); return (r | (g << 8) | (b << 16) | (255 << 24)) >>> 0; };
      assert.ok(seen[i].has(word(ink)) && seen[i].has(word(emptyRgbOf(ink, ground, dark))), `copy ${i}`);
      colours.forEach((other, j) => { if (j !== i) assert.ok(!seen[i].has(word(emptyRgbOf(other, ground, dark))), `copy ${i} has nothing of copy ${j}'s`); });
    });
  }
});

test('the canvas fills the empty parts colour by colour, thin, a small scroll\'s as strong as the scroll; and the Scrolls have none', () => {
  const colours = [0, 1].map((c) => clockInk(2, c)), hues = colours.map((ink) => ink.map((x) => Math.round(255 * x)).join());
  const bucket = (body, name) => ({ both: name, fill: null, edge: null, pole: null, poled: false, body, line: body });
  const laid = {
    paths: [{ ...bucket(1, 'large 0'), sizes: [undefined, bucket(0.5, 'small 0')] }, { ...bucket(1, 'large 1'), sizes: [] }],
    items: [[], []], faint: [[], []], flats: [[], []], slid: [[], []], flatKept: [null, null], dots: [[], []], dotted: 0, frames: 0,
  };
  for (const dark of [true, false]) for (const still of [false, true]) {
    const fills = [], lines = [], g = { beginPath() {}, fill(p) { if (p) fills.push([p, this.fillStyle]); }, stroke(p) { lines.push([p, this.strokeStyle]); } };
    const cls = colours.map((ink) => ({ ph: 0.2, ink, part: 0.4, span: SCROLLS.map(() => null), sweep: null }));
    createClocksPaint({ width: 100, height: 100 })(g, { W: 100, H: 100, dark, laid, still }, cls, { dPhi: 0, soft: 0 }, null, false);
    const thin = CLOCK_FAINT;
    assert.deepEqual(fills, still ? [] : [['large 0', `rgba(${hues[0]},${thin})`], ['small 0', `rgba(${hues[0]},${thin * 0.5})`], ['large 1', `rgba(${hues[1]},${thin})`]], `${dark ? 'dark' : 'light'}, ${still ? 'Scrolls' : 'Clocks'}`);
    assert.deepEqual(lines.map(([p]) => p), ['large 0', 'small 0', 'large 1'], 'and every scroll has its outline');
  }
});

test('where time by itself moves the colours the empty part has an ink of its own, the next round\'s as the scroll empties: laid by the kind of copy, with the full part whole over it; the outlines have none of either', () => {
  // (n-1228-182757, the third tab of Time + Color. Two kinds of copy of one colour at home may be in different rounds: here the first fills in the colour 0 over its own, and the second empties of it over the colour 1)
  const [a, b] = [0, 1].map((c) => clockInk(2, c)), hue = (ink) => ink.map((x) => Math.round(255 * x)).join(), lod = 2, at = (x) => ({ lod, px: 20, pts: Float32Array.from(SCROLLS[lod].poly.flatMap(([u, v]) => [x + 20 * u, 100 - 20 * v])), runs: [0, SCROLLS[lod].rl.length - 1] });
  const kind = (ph, empty) => ({ ph, ink: a, empty, colour: 0, emptyColour: empty === a ? 0 : 1, part: fillShare(ph), span: SCROLLS.map((m) => fillRungs(ph, m)), sweep: null }), cls = [kind(0.2, a), kind(0.8, b)];
  const bucket = (name) => ({ both: name, fill: null, edge: null, pole: null, poled: false, body: 1, line: 1, sizes: [] });
  const laid = { byKind: true, paths: [bucket('kind 0'), bucket('kind 1')], items: [[at(100)], [at(200)]], faint: [[], []], flats: [[], []], slid: [[], []], flatKept: [null, null], dots: [[], []], dotted: 0, frames: 0 };
  const empties = [], full = [], lines = [], g = { globalCompositeOperation: 'source-over', beginPath() {}, moveTo() {}, lineTo() {}, bezierCurveTo() {}, stroke(p) { if (p) lines.push(p); }, fill(p) { if (p) empties.push([p, this.fillStyle]); else full.push([this.globalCompositeOperation, this.fillStyle]); } };
  createClocksPaint({ width: 300, height: 200 })(g, { W: 300, H: 200, dark: true, laid, still: false }, cls, { dPhi: 0, soft: 0 }, null, false);
  assert.deepEqual(empties, [['kind 0', `rgba(${hue(a)},${CLOCK_FAINT})`], ['kind 1', `rgba(${hue(b)},${CLOCK_FAINT})`]]);
  assert.deepEqual(full, [['lighter', `rgba(${hue(a)},${1 - CLOCK_FAINT})`], ['source-over', `rgba(${hue(a)},1)`]], 'what is added up is of one colour');
  assert.deepEqual(lines, ['kind 0', 'kind 1']);
  // and the mesh of a moving picture has the same two
  for (const [dark, ground] of GROUNDS) {
    const words = createClockMesh().build({ items: laid.items, flats: [[], []], slid: [[], []], dotList: [[], []] }, cls, dark, -1, { emptyFirst: true, skipCoveredEmpty: true, rimBg: ground }), x = new Float32Array(words.buffer, words.byteOffset, words.length), seen = [new Set(), new Set()];
    for (let i = 0; i < words.length; i += 3) seen[x[i] < 150 ? 0 : 1].add(words[i + 2] >>> 0);
    const word = (rgb) => { const [r, gr, bl] = rgb.map((v) => Math.round(255 * v)); return (r | (gr << 8) | (bl << 16) | (255 << 24)) >>> 0; };
    for (const [i, empty] of [[0, a], [1, b]]) assert.ok(seen[i].has(word(a)) && seen[i].has(word(emptyRgbOf(empty, ground, dark))) && !seen[i].has(word(emptyRgbOf(empty === a ? b : a, ground, dark))), `kind ${i}, ${dark ? 'dark' : 'light'}`);
  }
});

test('the full part of a clock is the rest of its ink, added: where a scroll is full the two make the whole ink, at its edge as inside; a scroll of the still print has all of it at once', () => {
  const lod = 2, M = SCROLLS[lod], ink = clockInk(1, 0), hue = ink.map((x) => Math.round(255 * x)).join(), last = M.rl.length - 1;
  const it = { lod, px: 20, pts: Float32Array.from(M.poly.flatMap(([u, v]) => [100 + 20 * u, 100 - 20 * v])), runs: [0, last] };
  const laid = {
    paths: [{ both: 'the scroll', fill: null, edge: null, pole: null, poled: false, body: 1, line: 1, sizes: [] }],
    items: [[it]], faint: [[]], flats: [[]], slid: [[]], flatKept: [null], dots: [[]], dotted: 0, frames: 0,
  };
  for (const still of [false, true]) {
    const said = [], g = { globalCompositeOperation: 'source-over', beginPath() {}, moveTo() {}, lineTo() {}, bezierCurveTo() {}, stroke() {}, fill() { said.push([this.globalCompositeOperation, this.fillStyle]); } };
    const cls = [{ ph: 0.5, ink, part: 1, span: SCROLLS.map((m) => fillRungs(0.5, m)), sweep: null }];
    createClocksPaint({ width: 100, height: 100 })(g, { W: 200, H: 200, dark: true, laid, still }, cls, { dPhi: 0, soft: 0 }, null, false);
    const strong = (x) => Number(/,([\d.]+)\)$/.exec(x)[1]);
    if (still) assert.deepEqual(said, [['source-over', `rgba(${hue},1)`]]);
    else {
      assert.deepEqual(said.map(([how, colour]) => [how, colour.startsWith(`rgba(${hue},`)]), [['source-over', true], ['lighter', true]]);
      assert.ok(Math.abs(strong(said[0][1]) + strong(said[1][1]) - 1) < 1e-12, said.join(' and '));
    }
    assert.equal(g.globalCompositeOperation, 'source-over', 'and nothing after it is added');
  }
});

test('what a front sweeps in an exposure goes from the empty part\'s colour to the full one\'s', () => {
  for (const [dark, ground] of GROUNDS) for (const ink of INKS) {
    const empty = emptyRgbOf(ink, ground, dark);
    assert.deepEqual(clockMixRgb(empty, ink, 0), empty);
    assert.deepEqual(clockMixRgb(empty, ink, 1), ink);
  }
});
