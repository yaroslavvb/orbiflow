// The ink that is going to be caught ("Time + Color" with a time reversal, the Jets) is as fine as the ink that is blown. His ask of Sat 26 Dec 2026: "see if
// you can make the backwards jets also sharper".
//
// The film of the last period had the fluid's own ink, whose edges are five or six cells wide after some seconds, for it goes from cell to cell sixty times a
// second. Now it has an ink of its own, made from picture to picture by one walk along the wind and one reading (src/fluid-turn-shaders.js, TURN_GROW_FS; the walk itself:
// fluid-walk.test.js); and a zoom's window makes an edge of it, a cell or two wide, as short as its own (src/fluid-shaders-common.js, STEEPEN_GLSL). The shaders' own
// text is run here (_glsl.js), on inks that are given by a formula.
//
// And since Mon 28 Dec 2026 ("mini version looks a lot sharper", of a strip at 1.5 times) the ink that is blown is the film's too, by the same program, and nothing of the fluid's is in either but at a film's beginning.
import test from 'node:test';
import assert from 'node:assert/strict';
import { glsl } from './_glsl.js';
import { TURN_PROGRAMS } from '../src/fluid-turn-shaders.js';
import { STRETCHES } from '../src/fluid-walk-shaders.js';
import { GLSL_HDR, STEEPEN_GLSL } from '../src/fluid-shaders-common.js';

const grow = glsl(TURN_PROGRAMS.grow[1]), SIXTH = 1 / 6, HALF_STEP = 1 / 120;
const goesRound = (i, n) => ((i % n) + n) % n;

/** A picture of n by n cells that goes round, read between its cells, and its smaller copies. */
function picture(n, of) {
  const cells = Array.from({ length: n * n }, (_, k) => of([(k % n + 0.5) / n, (Math.floor(k / n) + 0.5) / n])), smaller = new Map();
  const from = (list, side) => ([u, v]) => {
    const x = u * side - 0.5, y = v * side - 0.5, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, at = (p, q) => list[goesRound(q, side) * side + goesRound(p, side)];
    return [0, 1, 2, 3].map((k) => (1 - b) * ((1 - a) * at(i, j)[k] + a * at(i + 1, j)[k]) + b * ((1 - a) * at(i, j + 1)[k] + a * at(i + 1, j + 1)[k]));
  };
  const own = from(cells, n);
  function copy(level) {
    if (!smaller.has(level)) {
      const by = 2 ** level, side = n / by;
      smaller.set(level, from(Array.from({ length: side * side }, (_, k) => {
        const sum = [0, 0, 0, 0];
        for (let j = 0; j < by; j++) for (let i = 0; i < by; i++) cells[(Math.floor(k / side) * by + j) * n + (k % side) * by + i].forEach((x, c) => { sum[c] += x / by / by; });
        return sum;
      }), side));
    }
    return smaller.get(level);
  }
  return { size: [n, n], cells, at: (x, level) => (level ? copy(level) : own)(x) };
}
const NONE = { size: [1, 1], fetch: () => [0, 0, 0, 0], at: () => [0, 0, 0, 0] };
/**
 * The next picture of the film's own ink, of n by n cells: `was` is the one before, `wind(place)` what carried it, `fade` what is left of an ink after that time; `jet`: a mouth that lays its ink
 * meanwhile ({ at, colour, wide }). `now`: the fluid's ink, which is taken where a film begins (dt 0). `strokes`: what a hand has drawn meanwhile.
 */
function next(n, { now = null, was = NONE, wind, fade = 1, dt = SIXTH, jet = null, strokes = null }) {
  const told = {
    uInk: strokes || now || NONE, uWas: was, uWinds: { at: (x) => [...wind(x), 0, 1] }, uWindAt: Array(6 * STRETCHES).fill(0), uDt: dt, uDrawn: strokes ? 1 : 0, uFade: fade ** (1 / SIXTH), uStretch: SIXTH / 8, uLeast: 0, uMode: 1, uSides: [n, n], uInv: [1, 0, 0, 1], uE1: [1, 0], uE2: [0, 1], uFrieze: 0, uOpen: 0, uRosette: [0, 0, 0], uSpots: [60, 60], uHomes: 0, uHome: NONE, uTurns: NONE,
    // (as near to the mouth as can be: so it is asked everywhere)
    uAway: { size: [1, 1], at: () => [-1e4, -1e4, 0, 0] }, uSpan: Array(4 * STRETCHES).fill(0), uSpanBy: [0, 0], uSpanLeast: 0,
    uNear: jet ? { size: [1, 1], fetch: () => [1, 0, 0, 0] } : NONE, uPlaces: { fetch: () => [...jet.at, 0, 1 / 16] }, uLaid: { fetch: () => [...jet.colour, jet.wide] },
  };
  let k = 0;
  return picture(n, () => { const at = [k % n + 0.5, Math.floor(k / n) + 0.5]; k++; return grow(told, at).o; });
}
const apart = (a, b) => Math.max(...a.map((x, i) => Math.abs(x - b[i])));

// (a wind that shears as it goes, and where it has brought a place from in t seconds)
const RISE = 0.2, wind = ([, y]) => [0.35 + 0.25 * Math.sin(2 * Math.PI * y), RISE];
const from = ([x, y], t) => [x - 0.35 * t - 0.25 * (Math.cos(2 * Math.PI * (y - RISE * t)) - Math.cos(2 * Math.PI * y)) / (2 * Math.PI * RISE), y - RISE * t];
const roundTo = (x) => x - Math.round(x), INK = [0.2, 0.9, 0.45, 1];
/** A round blot, 0.42 of the picture wide, whose edge is `soft` cells wide of n. */
const blot = (n, soft) => (x) => { const a = 0.5 - 0.5 * Math.tanh((Math.hypot(roundTo(x[0] - 0.4), roundTo(x[1] - 0.45)) - 0.21) * n / soft); return INK.map((c) => 0.8 * a * c); };

test('a walk keeps an edge sharp, picture after picture, that goes soft on its way from cell to cell, and brings it where the wind has', () => {
  const n = 28, sharp = blot(n, 1.2), fluid = (k) => picture(n, (x) => blot(n, 1.2 + 0.4 * k)(from(x, k * SIXTH)));
  const PICTURES = 10, had = fluid(PICTURES);
  let was = fluid(0);
  for (let k = 1; k <= PICTURES; k++) was = next(n, { was, wind });
  const truth = picture(n, (x) => sharp(from(x, PICTURES * SIXTH))), off = (p) => Math.sqrt(p.cells.reduce((s, c, i) => s + (c[1] - truth.cells[i][1]) ** 2, 0) / n / n);
  // (the steepest place of an edge that is one or two cells wide has a third of the ink and more to the next cell)
  const steepest = (p) => Math.max(...p.cells.map((c, i) => Math.abs(c[1] - p.cells[(i + 1) % (n * n)][1])));
  assert.ok(off(was) < 0.14 * off(had), `the film's is ${off(was).toFixed(3)} from what it should be, the fluid's ${off(had).toFixed(3)}`);
  assert.ok(steepest(was) > 2.6 * steepest(had), `${steepest(was).toFixed(2)} from a cell to the next, and ${steepest(had).toFixed(2)} in the fluid's`);
  assert.ok(was.cells.every((c) => c.every((x) => x >= 0 && x <= 0.8)), 'and no cell has more ink than there was, or less than none');
});

test('what a jet has laid since the last picture is in the next one, and where the pictures join its stream has no dents', () => {
  // (a mouth at rest in an even wind. Its stream is an even one along the middle, as wide as the spot and a little more: a place that has had so many seconds of whole spot has 1 - exp(-90 of them) of the ink. The spot is flat in
  //  the middle, exp(-(d / 1.7)²) by the square d of how many of its widths a place is off)
  const n = 36, v = [0.45, 0.12], mouth = [0.2, 0.35], wide = 5 / n, colour = INK.slice(0, 3), PARTS = 160;
  const stream = (t) => (x) => {
    let had = 0;
    for (let i = 0; i < PARTS; i++) { const ago = ((i + 0.5) / PARTS) * t + HALF_STEP, d = [0, 1].reduce((q, k) => q + roundTo(x[k] - mouth[k] - v[k] * ago) ** 2, 0) / wide ** 2; had += (t / PARTS) * Math.exp(-((d / 1.7) ** 2)); }
    return [...colour, 1].map((c) => c * (1 - Math.exp(-90 * had)));
  };
  let was = picture(n, () => [0, 0, 0, 0]), worst = 0;
  // (in the fourth its front is half way round the piece)
  for (let k = 1; k <= 3; k++) {
    was = next(n, { was, wind: () => v, jet: { at: mouth, colour, wide } });
    const now = picture(n, stream(k * SIXTH));
    worst = Math.max(worst, ...was.cells.map((c, i) => apart(c, now.cells[i])));
  }
  assert.ok(worst < 0.045, `at the worst place ${worst.toFixed(3)} of the ink is missing, or too much`);
});

test('ink that fades fades in the film as in the fluid, and a film that has only begun has the fluid\'s', () => {
  const n = 20, still = () => [0, 0], fluid = (k) => picture(n, (x) => blot(n, 2)(x).map((c) => c * 0.9 ** k));
  const first = next(n, { now: fluid(0), wind: still, dt: 0 });
  assert.deepEqual(first.cells.map((c) => c.map((x) => x.toFixed(9))), fluid(0).cells.map((c) => c.map((x) => x.toFixed(9))));
  let was = first;
  for (let k = 1; k <= 5; k++) was = next(n, { was, wind: still, fade: 0.9 });
  assert.ok(Math.max(...was.cells.map((c, i) => apart(c, fluid(5).cells[i]))) < 1e-3);
});

test('a picture is of half a step before the end of the step that makes it: what the fluid has then, at a film\'s beginning, and what a hand has drawn are taken back by that much', () => {
  // (a frame at a picture's own moment would be a plain copy of it, or have the longest walk of all: fluid-turn-gl.js, EARLIER)
  const n = 24, v = [0.6, -0.35], of = ([x, y]) => { const a = 0.5 + 0.4 * Math.sin(2 * Math.PI * x) * Math.cos(2 * Math.PI * y); return INK.map((c) => a * c); }, ink = { size: [n, n], at: of };
  const first = next(n, { now: ink, wind: () => v, dt: 0 }), drawn = next(n, { was: { size: [n, n], at: () => [0, 0, 0, 0] }, wind: () => v, strokes: ink });
  for (const p of [first, drawn]) p.cells.forEach((c, i) => { const x = [(i % n + 0.5) / n, (Math.floor(i / n) + 0.5) / n]; assert.ok(apart(c, of(x.map((a, k) => a + v[k] * HALF_STEP))) < 1e-9, `the cell ${i}`); });
});

test('what a hand has drawn since the last picture lies over the film\'s own ink, and nothing else of the picture changes', () => {
  // (until Mon 28 Dec 2026 the fluid\'s ink was taken wherever it was far from the film\'s. That is at every edge, where the one ink is sharper than the other: all of the picture went soft while a hand drew)
  const n = 28, still = () => [0, 0], line = (x) => Math.max(0, 1 - ((x[1] - 0.7) * n / 1.6) ** 2), film = picture(n, blot(n, 1.1)), COLOUR = [0.9, 0.3, 0.6, 1];
  const strokes = picture(n, (x) => COLOUR.map((c) => c * line(x))), drawn = next(n, { was: film, wind: still, strokes }), not = next(n, { was: film, wind: still });
  drawn.cells.forEach((c, i) => { const a = strokes.cells[i][3]; assert.ok(apart(c, not.cells[i].map((x, k) => x * (1 - a) + strokes.cells[i][k])) < 1e-9, `the cell ${i}`); });
  assert.ok(Math.max(...not.cells.map((c, i) => apart(c, film.cells[i]))) < 0.03 && drawn.cells.some((c) => c[0] > 0.85), 'the line is there, over an ink that rests');
});

test('where the flow presses fine threads together the film has their mean, and not one here and one there', () => {
  // (stripes three cells wide, pressed together two and a half times: no picture could show them. In the fluid they are gone already. And seven times, with stripes as much wider: until Mon 28 Dec 2026 a place that was pressed more than six
  //  times was read once, like any other, and three looks were all there ever were. The ends of old threads had teeth)
  for (const [times, waves, most] of [[2.5, 16, 0.2], [7, 8, 0.06]]) {
    const n = 48, rate = Math.log(times) / SIXTH, presses = ([x, y]) => [-rate * (x - 0.5), rate * (y - 0.5)], stripes = picture(n, ([x]) => { const a = 0.5 + 0.5 * Math.sin(2 * Math.PI * waves * x); return [a, a, a, a]; });
    const middle = next(n, { was: stripes, wind: presses }).cells.filter((_, i) => Math.abs((i % n) / n - 0.5) < 0.4 / times).map((c) => Math.abs(c[0] - 0.5));
    assert.ok(middle.length > 60 && Math.max(...middle) < most, `pressed ${times} times: a cell is ${Math.max(...middle).toFixed(2)} from the mean`);
  }
});

const steep = glsl(GLSL_HDR + `
uniform sampler2D uSheet;
uniform vec2 uCell;
uniform vec4 uGrid;
out vec4 o;` + STEEPEN_GLSL + `
void main() { vec2 u = gl_FragCoord.xy; vec4 c = textureLod(uSheet, u, 0.0); float by; vec4 s = steepen(uSheet, u, uCell, uGrid, c, by); o = mix(c, s, by); }`);

test('under a zoom an edge of the film\'s ink is made as short as a pixel or two, the colours on both sides stay, and what goes on evenly is left as it is', () => {
  const n = 32, A = [0.1, 0.6, 0.9, 1], B = [0.02, 0.05, 0.02, 0.1], between = (a) => A.map((x, k) => x + (B[k] - x) * a);
  const edge = picture(n, ([x, y]) => between(0.5 + 0.5 * Math.tanh((x + 0.3 * y - 0.65) * n / 1.3))), told = (wide) => ({ uSheet: edge, uCell: [1 / n, 1 / n], uGrid: [1 / wide, 0, 0, 1 / wide] });
  const partOf = (c) => (A[1] - c[1]) / (A[1] - B[1]);
  /** How many pixels it takes from a tenth of the way to nine tenths, `wide` pixels to a cell. */
  const width = (wide) => { let k = 0; for (let x = 0.3; x < 0.7; x += 1 / n / wide) { const p = partOf(steep(told(wide), [x, 0.5]).o); if (p > 0.1 && p < 0.9) k++; } return k; };
  for (const x of [0.45, 0.5, 0.52]) assert.deepEqual(steep(told(1.2), [x, 0.5]).o, edge.at([x, 0.5]), 'one that is hardly magnified is read as it is');
  for (const wide of [3, 6]) {
    const soft = (() => { let k = 0; for (let x = 0.3; x < 0.7; x += 1 / n / wide) { const p = partOf(edge.at([x, 0.5])); if (p > 0.1 && p < 0.9) k++; } return k; })();
    assert.ok(width(wide) <= 0.55 * soft, `${wide} pixels to a cell: ${width(wide)} pixels wide, and ${soft} as it was`);
  }
  for (let x = 0.2; x < 0.8; x += 0.004) {
    const c = steep(told(5), [x, 0.5]).o;
    assert.ok(c.every((v, k) => v >= Math.min(A[k], B[k]) - 1e-3 && v <= Math.max(A[k], B[k]) + 1e-3), 'no colour that was on neither side');
  }
  // (a slope that goes on and on, over twenty cells: no step is made of it)
  const slope = { size: [n, n], at: ([x]) => between(Math.max(0, Math.min(1, (x - 0.2) / 0.62))) };
  for (let x = 0.3; x < 0.7; x += 0.01) assert.ok(apart(steep({ ...told(5), uSheet: slope }, [x, 0.5]).o, slope.at([x, 0.5])) < 0.004);
});

test('where the cells of the piece are not as high as they are long, an edge is as short whichever way it runs, and one across cells that are hardly a pixel high is read as it is', () => {
  // (read in the code on Sat 26 Dec 2026: one number was told, the longer side's, and an edge across the short side was made half a pixel wide, a stair)
  const n = 48, across = (way) => picture(n, ([x, y]) => { const a = 0.5 + 0.5 * Math.tanh(((way ? y : x) - 0.502) * n / 1.1); return [a, a, a, a]; }), edges = [across(0), across(1)];
  /** How many pixels an edge takes that runs up the picture (way 0) or along it (1), on cells of `wide` pixels, turned by `turn` against the window. */
  const width = (way, wide, turn) => {
    const c = Math.cos(turn), s = Math.sin(turn), grid = [c / wide[0], s / wide[0], -s / wide[1], c / wide[1]];
    let lo = null, hi = null;
    for (let t = 0.35; t < 0.65; t += 0.02 / n) { const at = way ? [0.51, t] : [t, 0.51], p = steep({ uSheet: edges[way], uCell: [1 / n, 1 / n], uGrid: grid }, at).o[0]; if (p > 0.1 && lo === null) lo = t; if (p > 0.9 && hi === null) hi = t; }
    return (hi - lo) * n * wide[way];
  };
  for (const turn of [0, 0.4, 2]) for (const [long, high] of [[5, 5], [5, 2.5], [2.5, 5], [12, 3]]) {
    const w = [width(0, [long, high], turn), width(1, [long, high], turn)];
    assert.ok(w.every((x) => x > 1.1 && x < 4.6), `cells of ${long} by ${high} pixels: ${w.map((x) => x.toFixed(1))} pixels wide`);
  }
  const flat = { uSheet: edges[1], uCell: [1 / n, 1 / n], uGrid: [1 / 6, 0, 0, 1] };
  for (let t = 0.45; t < 0.55; t += 0.005) assert.ok(Math.abs(steep(flat, [0.51, t]).o[0] - edges[1].at([0.51, t])[0]) < 1e-9, 'a cell of one pixel');
});
