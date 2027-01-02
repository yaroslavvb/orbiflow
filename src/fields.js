// fields.js — the Waves print: the waves of a differential equation on the surface, one of a few to choose from, that keep to the colors and the times of its symmetries ("Time + Color").
// His typed ask of Wed 30 Dec 2026: "implement another layer … with some extra choices of layers using other differential equations. Differential equations that obey the color and time
// symmetries … I basically want to play around with novel animations after specifying orbifolds/symmetries". And that evening: "I want to avoid the visible boundary that defines fundamental domain".
//
// The film is A(x, t) = e^{iωt} B(x), and B is worked out once, on the surface's own piece (field-piece.js has the law of its walls, field-gl.js the steps on the card, fields-gl.js the picture). An
// equation belongs here if it is one that a turn of the phase leaves as it is: then an offset of time is a turn, and a reversal of time is the field turned over, whatever surface and law he sets. And a color is a field of its own,
// which goes everywhere and passes through those of the other colors, so that where a symmetry changes them they mix, and no copy of the piece has an edge.
// Where time by itself moves the colors on (the card's tab "Coupled"; his word of Thu 31 Dec 2026: "also add the coupled tab"), those that a beat carries into one another are one field, a family, which each of them has a beat after the one
// before: a crest of every color goes by in its turn. Then the film's period is as many beats as it takes until the first is back, and a beat is what the period was.
// Each row says what the card is told of it: how long its waves are, how fine its grid, its numbers, what it begins with, how many steps it takes to form.
//
//   buildFields(model, domain, tc, look) -> the set that the loop and the card go by; carryFields(prev, next)
//
// Pure: no DOM, no WebGL (test/fields.test.js).

import { TC_PERIOD } from './tc-store.js';
import { JET_INKS, swatchOf, tcInk } from './ink-palette.js';
import { POOL } from './field-look.js';
import { fieldPiece, gridOf, isSamePiece, sourcesOf } from './field-piece.js';
import { besideOf, patchesOf, ringsOf, startOf, stirOf, stirsOf, tileOf } from './field-start.js';
import { createStates, quantumGrid, quantumKeeps } from './field-quantum.js';
import { clamp, labOf, rgbOfLab } from './gl-math.js';

const TAU = 2 * Math.PI;
/** The grid has so many texels either way at the most. */
const MOST = 250;
/** So many steps the Crystal and the Spirals are to form in, about, and no more than so many whatever that costs; and of so many texels in all the Pool's water, and the Storm. */
const LONG = 3600, LONGEST = 25000, WATER = 1.3e8, WEATHER = 1.2e9;
/**
 * The Pool's water has a level that it comes back to: a force so much of that of its waves, squared. Without it an even rise lay at the edge of what the loss holds, and the little that the walls of a coarse grid put wrong tipped it over: with large
 * waves on a small surface, 3*4 at twice the size, the water rose 71 times in as many steps as it forms in, and stayed dark when the size came back (a reader's find, Thu 31 Dec 2026).
 */
const LEVEL = 0.4;
/** How far out of its middle a piece with a cusp or a funnel is asked how fine its grid is to be, in the disc's radius: beyond it the waves are let grow too small for it. */
const BODY = 0.8;

/** What the grid is measured by: the least and the most that the chart's unit is long on the piece, on its body and on all of it, and the mean. */
function unitsOf(P) {
  const R = P.ways.reduce((a, r) => Math.max(a, r), 0);
  if (P.kind === 'E') return { least: 1, most: 1, mean: 1 };
  if (P.kind === 'S') return { least: 2 / (1 + R * R), most: 2, mean: 2 / (1 + R * R / 3) };
  const r = P.hasIdeal ? Math.min(BODY, R) : R;
  return { least: 2, most: 2 / (1 - r * r), mean: 2 / (1 - r * r / 2) };
}
/** How wide a texel is in the chart where the finest place of the piece is to have `texels` of them to a length `long` of the surface, and no more than the card has room for. */
const texelFor = (P, long, texels, unit) => Math.max(long / (texels * unit), Math.max(P.box[2] - P.box[0], P.box[3] - P.box[1]) / MOST);

/** Texels as wide as `dx`, or up to half as wide again where a field would be too long in forming: `time` of the equation's own, in steps that are as long as `stepOf` says for a texel. (Wider still where it would never come to an end, on a surface of many handles, whose farthest corners are then left without waves.) */
const coarser = (dx, time, stepOf) => { const steps = time / stepOf(dx); return dx * Math.max(clamp(Math.sqrt(steps / LONG), 1, 1.5), Math.sqrt(steps / LONGEST)); };

/**
 * How long a wave is, as a part of the piece's size. On a wallpaper, whose piece is some 255 px across at the opening view of a laptop, it is `px` long there; on a larger piece longer, and on a smaller one shorter, but by less
 * than the piece is (`by`), so that a triangle of the hyperbolic plane has a few of them and a surface with two handles no single one; and never more than the part `most`. (By eye, on the sheets of the first evening)
 */
const PX = { H: 211, E: 180, S: 423 };
const sideOf = (P) => P.size * PX[P.kind];
const partOf = (P, px, by, most) => Math.min(most, (px * (sideOf(P) / 255) ** by) / sideOf(P));
/**
 * How much longer the slider of the size makes the waves. Where a beat moves the colors on it goes from 1 to 1.4 in place of 2: a law that sends a color to the other over every wall is a board of cells there once a wave is longer than the piece
 * (at twice the length the rings drew every mirror of *22222, and the nets of the Pool every wall of iiii).
 */
const longerBy = (P, size) => (P.beats > 1 && size > 1 ? Math.sqrt(size) : size);
/** How many of its own units an equation has across a piece larger than a wallpaper's, by the many that it has across that. */
const unitsAcross = (P, many) => many * Math.max(1, sideOf(P) / 255) ** 0.5;
/** Are all of its symmetries slides? (The plane without a symmetry has none, and no longest wave.) */
const isSlid = (P) => P.kind === 'E' && P.walls.length > 0 && P.walls.every(({ g }) => Math.abs(g[0] - 1) < 1e-9 && Math.abs(g[1]) < 1e-9);
/** Is there a mirror, or a glide, that changes the colors? */
const isMirrored = (P) => P.walls.some((w) => w.flip && P.kinds[w.vi].p.some((to, c) => to !== c));
/**
 * Does a wall hand a field over as itself, some of the period later? Its waves are turned there, by half a round into their opposite: then the longest that go are a board of cells, one to a tile, blue and orange by turns where the colors change too.
 * (The torus with a color swapped over either slide, Thu 31 Dec 2026: with waves a quarter shorter, and a second place for a water that has one source alone, it is a net as elsewhere. field-start.js, besideOf)
 */
const isOpposed = (P) => P.kinds.some(({ t, r, p, late }) => !r && p.some((to, c) => to === c && (t + (late?.[c] ?? 0)) % 1 > 1e-9));
/**
 * How many fields each of K colors has: `ways`, one, and where time turns round one for the other way too, and as many again where a mirror costs half a period (field-piece.js, twoSided), for the `sides` of the surface, as long as the card
 * has the room for them (field-shaders.js, sixteen).
 */
const waysOf = (P) => (P.kinds.some((k) => k.r) ? 2 : 1);
const eachOf = (P, K) => { const backs = waysOf(P), sides = K * backs <= 8 ? P.sides : 1; return { ways: backs * sides, sides }; };
/** The kinds of the copies that there are: with a side each, not every value is met on both. */
function metOf({ N, mul, kinds, walls, lat, sides }) {
  if (sides < 2) return kinds;
  const met = new Set([0]), by = new Set([...walls.map((w) => w.vi), ...(lat ? [...lat.pa, ...lat.pb] : [])]);
  for (const v of met) for (const w of by) met.add(mul[v * N + w]);
  return [...met].map((v) => kinds[v]);
}
/** Which of all those tiles have a field: of the law's colors those that the piece's own, the first, becomes in some copy, that way and on that side. (Of four colors that go on by two steps at a time there are two.) `waters`: each has a first of its own. */
function usedOf(P, K, { ways, sides, waters = 1 }) {
  const used = new Array(K * ways).fill(false), firsts = P.n < 2 ? Array.from({ length: K }, (_, c) => c) : Array.from({ length: waters }, (_, w) => (K / waters) * w);
  for (const k of metOf(P)) for (const c of firsts) used[tileOf(k, c, K, ways / sides, sides)] = true;
  return used;
}
/**
 * Where a beat moves all of the colors on as one family the Pool has two waters for it, each stirred at other centers, where there are several: by one alone its nets were few. With half a beat between the two one is to be up as the other goes; but
 * a water answers its stir with a lag of its own, so what is read of the second is turned until it is so (field-shaders.js, CREST). Two families have a water each, whose centers follow one another within the beat.
 * `its`: the piece with a place in its law for each. (The same one for the same piece: the card goes by it.)
 */
function watersOf(P) {
  if (P.beats < 2 || P.n > 1) return { its: P, waters: 1 };
  return P.pool ??= (() => {
    const waters = 2, all = Array.from({ length: P.n * waters }, (_, i) => i);
    return { waters, its: { ...P, n: all.length, kinds: P.kinds.map((k) => ({ ...k, p: all.map((i) => k.p[i % P.n] + P.n * Math.floor(i / P.n)), late: k.late && all.map((i) => k.late[i % P.n]) })) } };
  })();
}
/**
 * What all the copies of the piece together make of the square of a wave that stands in it, x, and of that of one that is turned over, y: two numbers each. A copy that is later by a part of the round turns it by twice as much, so that nothing of it is left
 * where a wall costs other than half a round. And nothing where a beat moves the colors on. (By it the card knows how much of the Pool's water stands in the whole picture, and in which phase: field-shaders.js, CREST.)
 */
function squaresOf({ N, kinds, beats }) {
  const out = [0, 0, 0, 0];
  if (beats < 2) for (const { t, r } of kinds) { const o = r ? 2 : 0; out[o] += Math.cos(2 * TAU * t) / N; out[o + 1] -= Math.sin(2 * TAU * t) / N; }
  return out.map((v) => Math.round(1e6 * v) / 1e6);
}
const numbersOf = (list) => { const out = new Array(16).fill(0); list.forEach((four, i) => four.forEach((v, j) => { out[4 * i + j] = v; })); return out; };

/**
 * The equations. `make(P, sources, { size, shape, K, colorOf })` gives what the card is told; K: how many colors have a field of their own, all of them, or one of each family that a beat goes round in.
 *   wave            how long its waves are, in the surface's measure
 *   dx, dt, num     how wide a texel is in the chart, how long a step, and the equation's numbers, four fours (field-equations.js)
 *   forms, lives    how many steps until it has formed; and for how much of its own time a second it goes on after that (0: it stands)
 *   tiles, ways     a field for each color, side by side; and so many for each of them (eachOf), of which `sides` for the sides of the surface
 *   families        how many colors have one as the picture asks for them, where that is not how many tiles there are; its: the piece as the steps have it, where they have a place for more than the colors in it
 *   states(G, from)   of those by the processor: what finds them, a little at a time, and `from` what stood before, under a slider
 *   begin(G, begins)   what it begins with on the grid (field-start.js); `begins` false: what stays with it alone, for the field goes on
 * `by` is how it is worked out (field-gl.js): `plain`, `crystal` or `pool`, by steps on the card, or `states`, by the processor (field-quantum.js); `look` is how it is lit (field-look.js); `name` and `says` are the list's; `shape` is what the third slider is, { name, min, max, step, value, says }.
 */
export const EQUATIONS = [
  {
    id: 'pool', name: 'Pool', says: 'the wave equation, stirred at every center: nets of light on the floor of a pool', by: 'pool', look: 4,
    shape: { name: 'Depth', min: 0.25, max: 0.7, step: 0.05, value: 0.45, says: 'how deep the floor lies: soft light, then burning lines' },
    make(P, sources, { size, shape, K }) {
      // (a wave has run out after three and a half of its lengths; and the pool is at rest after five times as long.)
      const { its, waters } = watersOf(P), tiles = K * waters, isTurned = isOpposed(P), wave = partOf(P, P.beats > 1 && isTurned && P.sides < 2 ? 105 : 140, 0.4, 0.8) * size * P.size, unit = unitsOf(P), { ways, sides } = eachOf(P, tiles), wayOf = (dx) => 0.6 * dx * unit.least, work = (dx) => ((17.5 * wave) / wayOf(dx)) * ((P.box[2] - P.box[0]) * (P.box[3] - P.box[1]) * tiles * ways) / (dx * dx);
      // (22 texels to a wave at the piece's farthest corner; and down to 16 where that is too much work, on a surface of many handles: in the middle of its piece they are two and three times as many. On a small piece, a wallpaper's, up to 44: the
      // light goes by how the water bends, and with fewer a line had a fine step where it crosses a wall, by which the tiles could be read from near)
      const fine = texelFor(P, wave, 22, unit.most), dx = Math.max(texelFor(P, wave, 44, unit.most), fine * clamp(Math.cbrt(work(fine) / WATER), 0.5, 1.4)), way = wayOf(dx), held = (LEVEL * TAU * way / wave) ** 2, turn = Math.acos(1 - 0.5 * ((TAU * way / wave) ** 2 + held)), lost = Math.exp(-way / (3.5 * wave)), wide = 0.22 * wave;
      const stirs = stirsOf(P, sources, { wave, colorOf: () => 0, bySide: true }), kinds = stirs.length;
      // (each source a part of the period after the one before, so that the light never goes out everywhere at once; without a law of colors each has a color of its own, and a color that has none the first's, later. And so of a family's two
      // waters the second is half a beat behind)
      const some = (n, of) => Array.from({ length: Math.max(n, kinds) }, (_, i) => ({ ...stirs[i % kinds], ...of(i % n, i) }));
      const first = P.beats > 1 ? some(waters, (w, i) => ({ color: K * w, late: (waters > 1 ? 0.5 * w : (i % 3) / 3) / P.beats })) : P.n > 1 ? stirs.map((s) => ({ ...s, late: (s.f % 3) / 3 })) : some(K, (color, i) => ({ color, late: (i % 3) / 3 }));
      const list = (isTurned && kinds < 3) || (P.beats > 1 && kinds < 2) ? first.flatMap((s, i) => [s, besideOf(P, s, i)]) : first;
      return {
        wave, dx, dt: 1, ways, sides, tiles, its, waters, extra: [shape, 0], forms: Math.ceil((17.5 * wave) / way), lives: 0, rounds: TAU / turn,
        num: numbersOf([[lost * Math.cos(turn), -lost * Math.sin(turn), lost * lost * Math.cos(2 * turn), -lost * lost * Math.sin(2 * turn)], [(way / dx) ** 2, 0.00625, (1.42 * way * way) / (wide * wide), 0.25], [held], squaresOf(P)]),
        begin: (G) => stirOf(its, list, G, { wave, wide, tiles, ways, sides, sources }),
      };
    },
  },
  {
    id: 'quantum', name: 'Quantum', says: 'Schrödinger: two standing waves of the surface, one that turns once in the period and one twice', by: 'states', look: 3,
    shape: { name: 'Beat', min: 0, max: 1, step: 0.05, value: 0.45, says: 'how much there is of the second wave: with none the figure stands and only its hues go round' },
    make(P, sources, { size, shape }) {
      // (the colors go round with the phase, a wheel of them where the law has none, and two inks where time turns round, for there a wheel would run back. Where a mirror changes the colors, or they change otherwise than by a step round,
      // each has a wave of its own, and of either way: by one phase the wave would be nothing all along that mirror. Those of the other way stand turned over already, and the walls exchange them. A mirror that only turns time round
      // needs no second: the wave is real along it, but by the time that the first state is nothing there the second is at its height. And where a beat moves the colors on, each is a family's wave so many beats later: by the phase of the first
      // state alone it would be so of that one, and not of the second)
      const wave = partOf(P, 115, 0.4, 0.7) * size * P.size, back = waysOf(P), isParted = P.beats > 1 || isMirrored(P) || P.sides > 1 || !quantumKeeps(P), K = P.colors > 1 ? P.n : back, tiles = isParted ? K : 1, { ways, sides } = isParted ? eachOf(P, K) : { ways: 1, sides: 1 }, backs = ways / sides, all = tiles * ways;
      const wayIn = (k, w) => (backs > 1 && k.r ? 1 - (w % backs) : w % backs) + backs * (sides > 1 && k.f ? 1 - Math.floor(w / backs) : Math.floor(w / backs));
      const its = isParted ? { ...P, n: all, kinds: P.kinds.map((k) => ({ ...k, p: Array.from({ length: all }, (_, i) => (P.n > 1 ? k.p[i % K] : i % K) + K * wayIn(k, Math.floor(i / K))), late: k.late && Array.from({ length: all }, (_, i) => k.late[i % K]) })) } : P;
      return {
        wave, dx: quantumGrid(its, { wave, tiles: all }), dt: 1, num: numbersOf([]), forms: 1, lives: 0, tiles, ways, sides, families: K, extra: [shape, P.colors < 2 && back < 2 ? 0 : isParted ? 2 : 1], ...(P.colors < 2 && back > 1 ? { K, inks: [JET_INKS[0], JET_INKS[4]] } : {}),
        states: (G, from) => createStates(its, G, sources, { wave, tiles: all, from }), begin: () => ({}),
      };
    },
  },
  {
    id: 'crystal', name: 'Crystal', says: 'Swift–Hohenberg: gems in a setting, another crystal for every surface', by: 'crystal', look: 1,
    shape: { name: 'Another', min: 1, max: 9, step: 1, value: 1, says: 'a surface has several crystals that stand: this one begins from another seed' },
    make(P, sources, { size, shape, K }) {
      // (fifteen texels to a wave where the piece is as crowded as in its mean, and nine at its farthest corner: with ten and six a gem in a sharp corner of mirrors had a faint star. Where the crystal would be too long in forming, fewer)
      // (and on a torus no wave longer than 1.1 of the longest that it has, its area over its shortest slide: a crystal has only waves near its own length, and from 1.65 of the size on it was one brown. By the piece's size alone the torus of six sides still was)
      const wave = Math.min(partOf(P, 204, 0.4, 0.8) * size * P.size, isSlid(P) ? (1.1 * P.area) / Math.min(...P.walls.map(({ w }) => Math.hypot(w[0], w[1]))) : Infinity), q = TAU / wave, tau = 0.5, unit = unitsOf(P), stepOf = (dx) => Math.min(0.2, (0.75 * 2 * Math.sqrt(tau)) / Math.max(1, 5.334 / (q * dx * unit.least) ** 2 - 1));
      const fine = Math.min(texelFor(P, wave, 15, unit.mean), texelFor(P, wave, 9, unit.most)), dx = coarser(fine, 100, stepOf), dt = stepOf(dx);
      // (its colors crowd one another and take turns, g and β. Where a mirror changes them that would make both nothing along it, and the mirror a line: there they hardly heed one another. By the last number of the four and the third of the next they
      // take turns: field-equations.js)
      const { ways, sides } = eachOf(P, K), used = usedOf(P, K, { ways, sides }), [g, beta] = isMirrored(P) || sides > 1 ? [0.2, 0] : [0.7, K > 1 ? 0.8 : 0];
      return { wave, dx, dt, num: numbersOf([[q, 0.5, g, beta], [tau, 0.25, Math.max(2, P.beats)]]), forms: Math.ceil(100 / dt), lives: 0, tiles: K, ways, sides, begin: (G) => ringsOf(P, G, { wave, tiles: K * ways, used, seed: Math.round(shape) }) };
    },
  },
  {
    id: 'spirals', name: 'Spirals', says: 'Ginzburg–Landau: rings run out of every center, and spirals where a turn costs time', by: 'plain', look: 0,
    shape: { name: 'Winding', min: 0.4, max: 2, step: 0.05, value: 1, says: 'how tightly the spirals wind and how the rings push one another' },
    make(P, sources, { size, shape: c, K, colorOf }) {
      // (with the first q2 a spiral and a ring come to rest together. Without a spiral the waves are stronger with the second. And of a family the rings follow one another, a color each: a wave has as many of them as there are beats, and they lie
      // about as near one another on a surface of seven handles as on four cusps: with waves that grew with the surface too the middle of those was dark but for one flash of a color. On a wallpaper half the piece is the most, from three colors on)
      const { ways, sides } = eachOf(P, K), many = usedOf(P, K, { ways, sides }).filter(Boolean).length, wave = (P.beats > 1 ? partOf(P, 62 * many ** 0.35 * P.beats, 0.15, 0.5) : partOf(P, 62 * many ** 0.35, 0.45, 0.55)) * size * P.size, stirs = stirsOf(P, sources, { wave, colorOf }), q2 = stirs.some((s) => s.arms) ? 0.096 : 0.2, D = q2 * (wave / TAU) ** 2, unit = unitsOf(P);
      const time = q2 < 0.1 ? 190 : 90, stepOf = (dx) => Math.min(0.1, (0.2 * dx * dx * unit.least ** 2) / D), dx = coarser(texelFor(P, wave, 18, unit.most), time, stepOf), dt = stepOf(dx);
      return {
        wave, dx, dt, num: numbersOf([[c - q2 * c, 0, c, D], [3, 1 / wave]]), forms: Math.ceil(time / dt), lives: 0, tiles: K, ways, sides,
        begin: (G, begins) => startOf(P, stirs, G, { wave, tiles: K, ways, sides, begins }),
      };
    },
  },
  {
    id: 'storm', name: 'Storm', says: 'Ginzburg–Landau past where any wave is stable: weather in two lights, or one for each color', by: 'plain', look: 2,
    shape: { name: 'Wildness', min: 1.4, max: 3, step: 0.05, value: 2, says: 'from large soft shapes to fine dark ones' },
    make(P, sources, { size, shape: c, K }) {
      const own = (P.size * size) / unitsAcross(P, 26), D = own * own, unit = unitsOf(P), { ways, sides } = eachOf(P, K), used = usedOf(P, K, { ways, sides }), stepOf = (dx) => Math.min(0.12, (0.3 * dx * dx * unit.least ** 2) / (2 * D));
      // (by the piece's mean, and as fine as its farthest corner wants it as long as that is not too much work: where a wave has too few texels the storm is let go out, and on four handles that was a third of the surface)
      const mean = texelFor(P, own, 1 / 0.8, unit.mean), fine = Math.min(mean, texelFor(P, 6 * own, 5.5, unit.most)), work = ((40 / stepOf(fine)) * (P.box[2] - P.box[0]) * (P.box[3] - P.box[1]) * K * ways) / (fine * fine), dx = Math.min(mean, fine * Math.max(1, (work / WEATHER) ** 0.25)), dt = stepOf(dx);
      return { wave: 10 * own, dx, dt, num: numbersOf([[0.8 + 0.5 * (c - 1.4), -1, c, D], [0, 1 / (6 * own)]]), forms: Math.ceil(40 / dt), lives: 0.35, tiles: K, ways, sides, begin: (G) => patchesOf(P, G, { tiles: K * ways, used, count: 12 }) };
    },
  },
];
export const EQUATION_IDS = EQUATIONS.map((e) => e.id);
export const equationOf = (id) => EQUATIONS.find((e) => e.id === id) ?? EQUATIONS[0];

/** How large the waves are, by what each equation has as its own; and what the page opens with. */
export const FIELD_SIZE = Object.freeze({ min: 0.5, max: 2, step: 0.05, value: 1 });
export const FIELD_LOOK = Object.freeze({ equation: EQUATIONS[0].id, size: FIELD_SIZE.value, shape: null });
/** A size, or a shape of the equation `id`, brought onto the slider's own steps; null for one that is no number. */
const onSteps = ({ min, max, step }, v) => (Number.isFinite(v) ? clamp(Number((min + Math.round((v - min) / step) * step).toFixed(3)), min, max) : null);
export const sizeOf = (v) => onSteps(FIELD_SIZE, v);
export const shapeOf = (id, v) => onSteps(equationOf(id).shape, v);

/** What the Pool has in place of inks under no law of colors: the light of one sun, which each of its three nets has a little of its own. */
const SUNLIGHT = [['sand', [0.90, 0.84, 0.70]], ['reed', [0.76, 0.88, 0.78]], ['aqua', [0.70, 0.88, 0.91]]].map(([name, a]) => ({ name, a, b: a }));
/**
 * The inks of a set, and with them its fields: { K, tones: [{ a, b }], colorOf(source) }. Under a law of colors those of the law, and the piece at home sends the first of them, so that every copy sends its own. Else the Rings have
 * the features' own, as their marks and their jets have them, three at the most, and one fewer where there are rings that run in as well, or two sides; the Nets three tints of sunlight, the Gems two, and the Storm its two lights.
 */
function inksOf(P, sources, look) {
  if (P.colors > 1) return { K: P.colors, tones: P.shown.map((c) => tcInk(P.of, c)), colorOf: () => 0 };
  if (look) { const tones = look === 4 ? SUNLIGHT : JET_INKS.slice(0, look === 1 ? 2 : 1); return { K: tones.length, tones, colorOf: () => 0 }; }
  const numberOf = (s) => ((s.fi % 8) + 8) % 8, own = [...new Set(sources.map(numberOf))], K = Math.min(5 - waysOf(P) - P.sides, own.length);
  return { K, tones: own.slice(0, K).map((i) => JET_INKS[i]), colorOf: (s) => own.indexOf(numberOf(s)) % K };
}

/** The piece of a surface's own domain under a law, and its sources: a slider of the print's own changes neither, nor the grid of a texel's width that it had. */
const pieces = new WeakMap();
function pieceOf(model, domain, tc) {
  const law = tc ? tc.uid : 0, had = pieces.get(domain);
  if (had?.law === law) return had;
  const P = fieldPiece(domain, tc), it = P && { law, P, sources: sourcesOf(model, domain, P), grid: null, isWide: false };
  if (it) pieces.set(domain, it);
  return it;
}

/**
 * The Waves on the surface: what the loop keeps as its set, with neither jets nor wells. `domain`: the surface's own piece (baseFluidDomain); `tc`: the plan of the assignment that is on, on it, or null; `look`: { equation,
 * size, shape (null: the equation's own) }. `problem`: why the law is not kept in full, or ''.
 */
export function buildFields(model, domain, tc, look = FIELD_LOOK) {
  const eq = equationOf(look.equation), it = pieceOf(model, domain, tc);
  if (!it) return null;
  const { P, sources, law } = it, size = sizeOf(look.size) ?? FIELD_SIZE.value, shape = shapeOf(eq.id, look.shape) ?? eq.shape.value, inks = inksOf(P, sources, eq.look), { begin: make, ...made } = eq.make(P, sources, { size: longerBy(P, size), shape, K: P.colors > 1 ? P.n : inks.K, colorOf: inks.colorOf });
  const isWide = eq.by === 'states';
  if (it.grid?.dx !== made.dx || it.isWide !== isWide) Object.assign(it, { grid: gridOf(P, made.dx, isWide), isWide });
  // (what the field begins with, or keeps: a slider that changes neither the grid nor the waves changes nothing of it. And a piece that stands where it stood has the same after a cut, its numbers told to nine digits: from the thirteenth on
  //  they are others then, and the card took two fifths of its steps again, 46 s of the Storm's weather in a moment)
  const starts = [P.sign, eq.id, size, eq.id === 'crystal' ? shape : ''].join('|');
  return {
    fields: true, kind: P.kind, key: domain.key, sig: domain.tcSig || '', radius: 0, jets: [], wells: [], beat: tc?.period ?? TC_PERIOD, period: (tc?.period ?? TC_PERIOD) * P.beats, tc, law, equation: eq.id, by: eq.by, look: eq.look, size, shape, problem: '',
    piece: P, sources, grid: it.grid, make, begin: null, inks: inks.tones, K: inks.K, extra: null, ...made, ...fieldsOf(P, made.families ?? made.tiles, eq.by, made), starts, stamp: `${starts}|${made.num.map((v) => v.toPrecision(9))}`, goesOn: false, heals: Math.ceil(0.4 * made.forms),
  };
}
/**
 * What the picture has: how many tiles its pictures have side by side (`shows`), how many colors have a field of their own (`families`; of the Pool's waters each), how many fields each of those has there, and which of them there are, a bit
 * for each. The Pool's two ways are one water when it is read; and the Quantum has a tile for each, or one for all of its colors.
 */
function fieldsOf(P, families, by, { tiles, ways, sides, its = P }) {
  const seen = by === 'pool' ? sides : ways, used = usedOf(by === 'pool' ? { ...its, kinds: its.kinds.map((k) => ({ ...k, r: 0 })) } : P, families, { ways: seen, sides, waters: its.n / P.n });
  return { shows: tiles * seen, families, seen, used: used.reduce((bits, is, i) => bits | (is ? 1 << i : 0), 0) };
}
/** What the card is to have for an equation before anybody has pressed the print, as a set of it would say (field-gl.js, wants). */
export const needsOf = (id) => ({ fields: true, by: equationOf(id).by });

/** The next set goes on from what the card has of the last, under a slider: the same equation, on the same surface reshaped, or in another size, and under the same law. Else it begins; and what it begins with is worked out here. */
export function carryFields(prev, next) {
  if (!next) return next;
  // (or it is the very same piece under the very same law, called otherwise: after a cut. `first`: the one that the card's numbers were made for. By the piece of the last step a slow slide of a Length was no slide at all, and the field stood as it was)
  const first = prev?.fields ? prev.first ?? prev.piece : null, isAsBefore = !!first && isSamePiece(first, next.piece);
  next.goesOn = !!prev?.fields && prev.equation === next.equation && prev.K === next.K && prev.kind === next.kind && (isAsBefore || (prev.law === next.law && prev.sig === next.sig)) && !(next.equation === 'crystal' && prev.shape !== next.shape);
  if (next.goesOn && isAsBefore) {
    // (the features' inks go by their numbers, which a cut changes. Those of a law are its own: of four colors that go on by two the film is that of two, in other inks)
    if (next.piece.of < 2) next.inks = prev.inks;
    // (and what the card goes by: its numbers are those of before, but for their last digits)
    if (prev.size === next.size && prev.grid.w === next.grid.w && prev.grid.h === next.grid.h) { next.starts = prev.starts; if (prev.shape === next.shape) { next.num = prev.num; next.stamp = prev.stamp; next.first = first; } }
  }
  // (the same word for all the sets that go on from one another. The card goes by it, for it may have taken none of them yet: field-gl.js, take)
  next.born = next.goesOn ? prev.born : {};
  next.begin = next.goesOn && prev.starts === next.starts && prev.grid.w === next.grid.w && prev.grid.h === next.grid.h ? prev.begin : next.make(next.grid, !next.goesOn);
  return next;
}

/** When a wave is at its height at a source, in a copy of the value `value` (tc-group.js): { every, at }, seconds of the print's clock (play-legs.js). Where time moves the colors on, one is with every beat, of the next color. */
export const crestAt = (set, value) => ({ every: set.beat, at: set.beat * (((value ? value.t * set.piece.beats / set.tc.m : 0)) % 1) });

const toLight = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), fromLight = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055), meanOf = (list) => fromLight(list.reduce((s, v) => s + toLight(Math.min(1, v)), 0) / list.length);
/** How strong each color's light is in the mean, by the look: 0 the Rings, 2 the Storm's colors, 3 the Quantum's inks (field-look.js, mixed), and by the theme: with one field to a color, and with more. As the mean of their pictures has it, over a piece and a period. */
const MUCH = { dark: { 0: [0.21, 0.35], 2: [0.27, 0.27], 3: [0.26, 0.26] }, light: { 0: [0.12, 0.21], 2: [0.16, 0.2], 3: [0.105, 0.2] } };
/** And how strong that of a family is where a beat moves the colors on: all of its colors have it in turn, a part of the round each. */
const FAMILY = { dark: { 0: [0.39, 0.53], 2: [0.43, 0.9], 3: [0.57, 0.95] }, light: { 0: [0.17, 0.28], 2: [0.26, 0.51], 3: [0.26, 0.42] } };
const BACK = { dark: [0.030, 0.035, 0.050], light: [0.975, 0.970, 0.955] };
/** How many fields there are, of `used`, a bit for each (fieldsOf). */
export const manyOf = (used) => { let n = 0; for (let b = used; b; b &= b - 1) n++; return n; };
/** The inks that there is something of. (A law that leaves the first color alone has inks that nobody sees: field-piece.js, colorsOf. Counted with them the far copies were a light ring at the picture's rim) */
const inksSeen = ({ inks, seen, families, used, piece: { beats } }) => (beats > 1 ? inks : inks.filter((_, i) => Array.from({ length: seen }, (__, way) => i + way * families).some((tile) => (used >> tile) & 1)));
/** The Pool's water, in OKLab, so far from its hollows to where its light is gathered. */
const waterAt = (l, dark) => { const { deep, pale } = POOL[dark ? 'dark' : 'light']; return deep.map((v, i) => v + l * (pale[i] - v)); };
/** The picture of a set in the mean, over all of a period and all of its inks: what a place shows where the copies are smaller than its pixels. The Pool's is that of still water, whatever its colors (field-look.js, netOf: what it gathers here it spreads there). */
export function evenTone(set, dark) {
  if (set.look === 4) return rgbOfLab(waterAt(POOL[dark ? 'dark' : 'light'].still, dark));
  // (each: how many fields a color has, of those that are there. And families lie over one another, so that several are not as many times as light as one)
  const { look, K, extra, families, used, piece: { beats, of, n } } = set, theme = dark ? 'dark' : 'light', each = manyOf(used) / families, two = each > 1.5 ? 1 : 0, gems = beats > 1 ? (dark ? 1.3 : 1.08) : 1;
  const inks = inksSeen(set), much = look === 1 ? 0 : beats > 1 ? ((FAMILY[theme][look][two] * families) / K) * n ** -0.4 : MUCH[theme][look][two];
  return [0, 1, 2].map((i) => {
    if (look === 1) return gems * (dark ? 0.3 * meanOf(inks.map(({ a }) => a[i])) + 0.24 * (of > 3 ? [0.62, 0.66, 0.74] : [0.98, 0.72, 0.26])[i] : 0.55 * meanOf(inks.map(({ a }) => a[i])) + 0.34 * [0.95, 0.9, 0.8][i]);
    if (look === 2 && K < 2) return dark ? 0.35 * [1.2, 1.22, 1.27][i] : 0.35 * [1.15, 1.13, 1.09][i] + 0.29;
    if (look === 3 && !extra[1]) return dark ? [0.36, 0.34, 0.5][i] : [0.62, 0.55, 0.62][i];
    const sum = inks.reduce((s, { a }) => s + much * (dark ? a[i] : 1.02 - a[i]), 0), gone = Math.exp(-1.5 * sum);
    return dark ? BACK.dark[i] * gone + 1 - gone : BACK.light[i] * gone;
  });
}

/**
 * An ink as the look's shader takes it (field-look.js), one of so `many`: the Gems mix theirs as light; the Nets have its hue alone, that of its swatch in the card of "Time + Color", as strong as the water lets a tint be, and with less than three colors a
 * third of that for each, for two are told apart with less; the others lay it over the dark as it is, and by day take away what it takes away.
 */
export function toneOf(look, dark, ink, many) {
  if (look === 4) { const [, a, b] = labOf(swatchOf(ink)), k = Math.min(1, POOL[dark ? 'dark' : 'light'].tint * Math.min(1, many / 3) / Math.max(1e-6, Math.hypot(a, b))); return [k * a, k * b, 0]; }
  return look === 1 ? ink.a.map(toLight) : dark ? ink.a : ink.a.map((v) => 1.02 - v);
}
/**
 * What the picture's shader is told of a set, by the names that it has for it (field-shaders.js, FIELD_HEAD; field-look.js). Whatever is the same at every pixel is worked out here, once for a picture, and not by the card at each of them.
 */
export function pictureOf(set, dark) {
  const { piece: { beats, step, size, of }, inks, look, K, families, seen, sides, used, wave, extra } = set, own = K / beats, backs = seen / sides, eight = (make) => Array.from({ length: 8 }, (_, i) => make(i));
  // (the deeper the Pool's floor the stronger its light; and a net has its tint the sooner the more there are, for each has the less of the light, and at any Depth alike)
  const strong = look === 4 ? (extra[0] / equationOf('pool').shape.value) ** 0.6 : 1, lit = inksSeen(set);
  const list = Array.from({ length: 16 }, (_, tile) => tile).filter((tile) => (used >> tile) & 1).map((tile) => [tile, tile % families % own, Math.floor(tile / families) % backs]);
  return {
    uLook: look, uWave: wave, uPiece: size, uExtra: look === 4 ? [extra[0], POOL[dark ? 'dark' : 'light'].much * strong] : [extra?.[0] ?? 0, extra?.[1] ?? 0], uGoldless: of > 3 ? 1 : 0, uEven: evenTone(set, dark), uMean: look === 1 ? [0, 1, 2].map((e) => meanOf(lit.map(({ a }) => a[e]))) : look === 4 ? [(3.2 * Math.sqrt(0.5 * list.length)) / strong, set.begin?.rests === false ? 0 : 1, 0] : [0, 0, 0],
    uInks: K, uWays: seen, uUsed: used, uMany: list.length, uFields: list, uFamilies: [families, beats, step, own],
    uBeats: eight((b) => [Math.cos((TAU * b) / beats), -Math.sin((TAU * b) / beats), (b * step) % K]), uTone: eight((i) => toneOf(look, dark, inks[i % inks.length], lit.length)),
  };
}
