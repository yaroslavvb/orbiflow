// film-key.js — what a flow with a time reversal goes by, as a short word: two views that have the same word have the same film (film-store.js). Pure.
//
// The word is told from the very numbers that the engine is handed: the piece, its turn, the jets on it and what the fluid runs on. Not from the address: that has the colours, the chart, the zoom and the place in it, on which the flow does not go, and a change of the code that lays the
// jets would not show there. A colouring counts only by the copies that it makes.
//
// An address rounds a surface's lengths, so the numbers of one surface may be some millionths apart, and engines round a sine differently. So what is whole, or a constant of ours, is told as it is, and all the rest (places, directions, widths) by SUMS sums of them, each by weights of its own, that are
// then rounded. Such a sum moves with every number in it: one step of a slider changes them all. And as there are few, nearly none stands so near the edge of its rounding that a millionth takes it over. (Where one does, the film is not found, and is solved for.)

import { TUNE } from './jet-look.js';
import { turnFor, TURN_SHOTS, TURN_FLOWS } from './tc-turn.js';

/** The version of the fluid: to be raised with every change after which the same jets make another flow (`node tools/films.mjs --check` says when the files of the solver are no longer those that the shipped films were made with). */
export const FLOW = 1;

/**
 * And the grid counts, by whether it is a coarse one: with fewer cells a side than this. A phone's flow has 128 or 160 of them, on a wallpaper, and a laptop's 256, and what the one finds is 26 to 45 % off what the other does (on ∗442, 2222 and 4∗2; 128 from 160 is 11 to 15 %, and two solves on one grid 4 to 19 %). On the hyperbolic plane it is 128
 * against 160 to 256, and 18 to 31 % (∗642, ∗2223, 444). With the laptop's film a phone opened on another picture than its own, and went over to that for three periods (Mon 28 Dec 2026).
 */
const COARSE = { E: 192, H: 144 };

const SUMS = 4, FINE = 3e-3;

/** `text` as 53 bits, in letters and digits (cyrb53). */
function hashOf(text) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36).padStart(11, '0');
}

/** The sums: `add(x, much)` takes the next number, `much` times as strong. */
function createSums() {
  const sums = new Float64Array(SUMS);
  let seed = 1, count = 0;
  return {
    add(x, much = 1) { for (let i = 0; i < SUMS; i++) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; sums[i] += (seed / 2147483648 - 1) * much * x; } count++; },
    all(list, much) { for (const x of list) this.add(x, much); },
    // (nothing of ours is a whole number of steps and a third)
    text: () => `${count}:${Array.from(sums, (x) => Math.floor(x / FINE + 1 / 3)).join(',')}`,
  };
}

/** A place on a torus: 0 and 1 are the same one. */
const round = (sums, x) => { sums.add(Math.cos(2 * Math.PI * x)); sums.add(Math.sin(2 * Math.PI * x)); };

/**
 * The word for the flow of what is up, or '' where no time runs backwards on it, and on a ball, whose film cannot be given back yet (fluid-turn-film.js): then nothing is looked for, and nothing kept. `domain`: the fluid's piece; `set`: the jets on it (jets.js, buildJets); `engine`: the fluid's numbers for the jets (fluid-settings.js, numbersFor); `speed`: how hard they push, where a visitor has set it; `grid`: how many cells a side the flow is to have (not said: a fine one).
 * What of a jet goes by degrees as it comes (its strength, its width) is told as it will be.
 */
export function filmKey({ domain, set, engine, speed = TUNE.speed, grid = Infinity }) {
  const turn = turnFor(domain);
  if (!turn || turn.kind === 'S' || !(turn.period > 0) || !set?.jets?.length || !engine) return '';
  const { kind } = domain, sums = createSums(), said = [FLOW, kind, turn.period, turn.at, TURN_SHOTS * TURN_FLOWS, domain.tc.hold ? 1 : 0, domain.times?.N || 0, domain.frieze ? 1 : 0, domain.rosette ? 1 : 0];
  for (const x of [engine.velFade, engine.curl, engine.viscosity, engine.multiscale, engine.far, speed, TUNE.flash, TUNE.sway, TUNE.up]) said.push(typeof x === 'number' ? +x.toFixed(4) : x);
  // the piece, and the way its film lies
  sums.all(turn.flat ? [...turn.flat.M, ...turn.flat.A] : turn.G);
  if (turn.flat) for (const x of turn.flat.t) round(sums, x);
  if (kind === 'E') { sums.all([...domain.e1, ...domain.e2]); if (domain.rosette) sums.all([domain.rosette.rim, domain.rosette.fade]); }
  if (kind === 'H') { for (const { w } of domain.walls) sums.all(w); if (domain.domCenter) sums.all([...domain.domCenter, ...domain.domHalf]); said.push(domain.walls.length, (domain.cusps || []).length); }
  // the jets
  for (const j of set.jets) {
    said.push(`${j.kind}${j.beatBy || 0}${j.tback ? 'b' : ''}${j.tfwd === false ? 'c' : ''}${j.up ? 'u' : ''}${Math.round(720720 * (j.tph || 0))}`);
    sums.all([j.radius, j.base], 20); sums.all([j.gain, j.sway || 0, j.turn || 0]);
    if (j.uv) { round(sums, j.uv[0]); round(sums, j.uv[1]); sums.all([...j.ahead, ...j.left]); } else sums.all([...j.q, ...j.ahead, ...j.left]);
  }
  return `${kind.toLowerCase()}${grid < COARSE[kind] ? 'c' : ''}${FLOW}${hashOf(`${said.join('|')}#${sums.text()}`)}`;
}

/** Whether that is such a word, of this version of the fluid. */
export const isFilmKey = (key) => typeof key === 'string' && new RegExp(`^[eh]c?${FLOW}[0-9a-z]{11}$`).test(key);
