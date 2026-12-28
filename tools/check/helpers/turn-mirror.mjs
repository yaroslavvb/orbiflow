import { TURN_FADE } from '../../../src/tc-turn.js';
import { carriedTo, onTurnsRow, turnsOf } from './turn-law.mjs';

// ---- The equation of a time reversal, step by step and as sharp as the screen has it ("Time + Color", the Jets), read off the Jets' own picture.
//
// His ask of Sun 27 Dec 2026, 19:19, on ∗•, a rosette whose one mirror turns time round and changes its two colors over: "I want to make sure that the following runs smoothly … There's just a single mirror symmetry, so
// add some fidelity checks to see if the animation runs smoothly and it satisfies the time reversal equation across the mirror."
//
//     picture(R x, t)  =  σ picture(x, τ − t)
//
// R: the mirror (or whatever generator turns time round); τ: its part of the period; σ: the turn of the colors that it moves. turnLaw (turn-law.mjs) asks it of a small, softened picture four times a second. Here it is asked of the picture
// itself, at one step of the fluid after the other, and the mirrored moment is looked for a few steps early and late as well. So two things are told apart: how far the two sides are from each other's
// pictures, and by how much the side that runs backwards is ahead of its time or behind it. If that comes and goes from step to step the ink jitters: until that day it was put right six times a second.

/** A place under this, of 255, has no ink; and one whose colors are no farther apart than this has no color to tell. */
const LIT = 10, TINTED = 40;
/** The mirrored moment is looked for so many steps early and late. */
export const BESIDE = 3;

/**
 * How well a picture keeps the equation, by its light at n places (a number from 0 to 255 each). `now[k]`: at the k-th step, where the generator carries the places. `then[j]`: at the places themselves, one step of the fluid after
 * the other, so that `then[at(k) + d]` is d steps after the mirrored moment of the k-th step.
 *   off     how far the two are apart at the mirrored moment, in the mean of the places that either of them lights
 *   many    on how many of a hundred such places that is more than 25
 *   late    for each step, by how many steps the picture is behind the equation (before it: under 0): there the square of the difference is least
 *   jumps   how much that changes from a step to the next, at the most
 */
export function lawKept(now, then, at) {
  const off = [], many = [], late = [];
  now.forEach((A, k) => {
    const Q = [-BESIDE, 0, BESIDE].map((d) => { const B = then[at(k) + d]; let s = 0; for (let i = 0; i < A.length; i++) s += (A[i] - B[i]) ** 2; return s; });
    const bend = Q[0] - 2 * Q[1] + Q[2]; late.push(bend > 0 ? (BESIDE / 2) * (Q[0] - Q[2]) / bend : 0);
    const B = then[at(k)]; let sum = 0, over = 0, n = 0;
    for (let i = 0; i < A.length; i++) if (Math.max(A[i], B[i]) >= LIT) { const d = Math.abs(A[i] - B[i]); n++; sum += d; if (d > 25) over++; }
    off.push(sum / Math.max(1, n)); many.push((100 * over) / Math.max(1, n));
  });
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  return { off: mean(off), many: mean(many), late, jumps: late.slice(1).reduce((most, x, k) => Math.max(most, Math.abs(x - late[k])), 0) };
}

const hueOf = ([r, g, b]) => { const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b); return d < TINTED ? null : ((60 * (mx === r ? (g - b) / d : mx === g ? (b - r) / d + 2 : (r - g) / d + 4)) % 360 + 360) % 360; };
/** Of the places that have a color in both pictures (three numbers each), the part whose color is the partner's with its inks turned (`turns`, by whole degrees of the hue; null: they stay): no farther from it than a sixth of the round. */
export function sameInk(now, then, turns) {
  let right = 0, n = 0;
  for (let i = 0; i < now.length; i += 3) {
    const a = hueOf([now[i], now[i + 1], now[i + 2]]), b = hueOf([then[i], then[i + 1], then[i + 2]]); if (a === null || b === null) continue;
    const c = turns ? b + turns[Math.floor(b) % 360] : b, gap = Math.abs((((a - c) % 360) + 540) % 360 - 180); n++; if (gap <= 60) right++;
  }
  return n ? right / n : 1;
}

/**
 * The same of the stopped Jets on a page, over `steps` steps that follow each other (twenty: two pictures of the film), at places `every` css px apart that the first generator that turns time round carries into a copy that runs backwards.
 *   off, many, late, jumps   as above, of the light (the most of the three colors)
 *   near      the same difference as `off`, but only as far as the light lies outside of all that stands within `room` css px about the partner: an edge that is as sharp here and softer there, or a pixel aside, does not count
 *   inks      the part of the colored places whose color is the partner's, turned as the generator turns it
 *   other     how far the picture is from what a mirror that keeps time's way would ask: the partner at the same moment
 *   places    how many places were read
 * Gives { why } where there is nothing to read. (In the first two or three rounds after a solve a rosette is still settling. `rounds`: so many go by first, drawn as the page draws them.)
 */
export async function acrossTheMirror(page, { steps = 20, every = 6, room = 2, reach = 1e9, rounds = 0 } = {}) {
  const box = await page.evaluate(() => { const { width, height } = document.getElementById('stage2').getBoundingClientRect(); return { width, height }; }), pts = [];
  for (let y = 6; y < box.height - 6; y += every) for (let x = 6; x < box.width - 6; x += every) pts.push([x, y]);
  const asked = await onTurnsRow(page, async (card, gi) => ({ card, gi, to: await carriedTo(page, pts, reach) }));
  if (!asked) return { why: 'no generator of the card turns time round' };
  const { card, gi, to } = asked;
  if (!to) return { why: 'the page gave no map of the generator' };
  const gen = card.gens[gi], pairs = pts.map((x, i) => [x, to[i]]).filter(([, y]) => y && y[0] > 6 && y[1] > 6 && y[0] < box.width - 6 && y[1] < box.height - 6);
  const read = await page.evaluate(async ({ pairs, steps, room, rounds, tau, BESIDE, FADE }) => {
    const f = window.orbiflow, { period } = f.tc(), N = Math.round(60 * period), box = document.getElementById('stage2').getBoundingClientRect(), clock = () => ((Math.round(60 * f.jets().clock) % N) + N) % N;
    if (Math.abs(N - 60 * period) > 1e-6 || !f.jetsTurn().ready) return null;
    let count = 0;
    /** A step, and as often as the film has a picture a frame, as the page draws one in its own turn. */
    async function go() { f.jetsStep(1); if (++count % 10 === 0) f.shot(); if (count % 30 === 0) await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))); }
    // (sparks and specks go where chance sends them and keep no law; the pictures are read without them)
    const { sparks, sparkWell, specks } = f.jetsTune().jets; f.jetsTune({ jets: { sparks: 0, sparkWell: 0, specks: 0 } });
    // (the clock may stand between two sixtieths, and then no step comes to the mirrored moment of another: a short one brings it to a whole step)
    const part = 60 * f.jets().clock, wants = Math.ceil(part - 1e-4) - part; if (wants > 1e-4) f.jetsStep(1, wants / 60);
    for (let k = 0; k < 60 + rounds * N; k++) await go();
    const sides = f.jetsTurn({ at: pairs.map(([, y]) => y) }).sides || [], P = pairs.filter((_, i) => sides[i] === 1);
    // (not where the film's moment comes round to now, and the film goes over to that of the next period: turn-even.mjs)
    for (let k = 0; k < N; k++) { const { lag } = f.jetsTurn(); if (lag > FADE + 0.05 && lag + (2 * steps) / 60 < period - 0.05) break; await go(); }
    function shot() {
      const { w, data } = f.shot(), h = data.length / 4 / w, scale = w / box.width;
      return ([x, y]) => {
        const u = Math.max(0, Math.min(w - 1.001, x * scale - 0.5)), v = Math.max(0, Math.min(h - 1.001, y * scale - 0.5)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, p = 4 * (j * w + i), q = p + 4 * w;
        return [0, 1, 2].map((c) => (1 - b) * ((1 - a) * data[p + c] + a * data[p + 4 + c]) + b * ((1 - a) * data[q + c] + a * data[q + 4 + c]));
      };
    }
    const text = (list) => { const o = Uint8Array.from(list, (v) => Math.round(v)); let s = ''; for (let i = 0; i < o.length; i += 8192) s += String.fromCharCode(...o.subarray(i, i + 8192)); return btoa(s); };
    // the steps that are read: so many from here on; and the mirrored ones, with a few on either side
    const first = clock(), mod = (a) => ((a % N) + N) % N, from = mod(Math.round(tau * N) - first - steps + 1 - BESIDE), mirrored = steps + 2 * BESIDE;
    const now = new Array(steps).fill(null), then = new Array(mirrored).fill(null), about = [], same = [];
    for (let k = 0; k <= N + steps && (now.includes(null) || then.includes(null)); k++) {
      const c = clock(), a = mod(c - first), b = mod(c - from);
      if ((a < steps && !now[a]) || (b < mirrored && !then[b])) {
        const at = shot();
        if (a < steps && !now[a]) { now[a] = text(P.flatMap(([, y]) => at(y))); if (a % 10 === 0) same.push([a, text(P.flatMap(([x]) => at(x)))]); }
        if (b < mirrored && !then[b]) {
          then[b] = text(P.flatMap(([x]) => at(x)));
          // (of a mirrored step in ten, the least and the most light round about each place)
          const s = mirrored - 1 - BESIDE - b;
          if (s >= 0 && s < steps && s % 10 === 0) { const low = [], high = []; for (const [x] of P) { let l = 255, m = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const v = Math.max(...at([x[0] + i * room, x[1] + j * room])); l = Math.min(l, v); m = Math.max(m, v); } low.push(l); high.push(m); } about.push([s, text(low), text(high)]); }
        }
      }
      await go();
    }
    f.jetsTune({ jets: { sparks, sparkWell, specks } });
    return { places: P.length, now, then, about, same };
  }, { pairs, steps, room, rounds, tau: gen.time / card.m, BESIDE, FADE: TURN_FADE });
  if (!read) return { why: 'the page has no film of these jets' };
  const of = (s) => new Uint8Array(Buffer.from(s, 'base64')), light = (A) => Uint8Array.from({ length: A.length / 3 }, (_, i) => Math.max(A[3 * i], A[3 * i + 1], A[3 * i + 2])), now = read.now.map(of), then = read.then.map(of), nowL = now.map(light), thenL = then.map(light), last = then.length - 1 - BESIDE;
  // (the mirrored steps go the other way: the partner of the k-th is the one that is k before the last)
  const kept = lawKept(nowL, thenL, (k) => last - k), turns = turnsOf(card.text, gi, card.gens.length);
  const mean = (list) => { let sum = 0, n = 0; for (const [A, B, gap] of list) for (let i = 0; i < A.length; i++) if (Math.max(A[i], B[i]) >= LIT) { n++; sum += gap(A[i], i); } return sum / Math.max(1, n); };
  const near = mean(read.about.map(([k, l, m]) => { const L = of(l), M = of(m); return [nowL[k], M, (a, i) => Math.max(0, L[i] - a, a - M[i])]; })), other = mean(read.same.map(([k, s]) => { const B = light(of(s)); return [nowL[k], B, (a, i) => Math.abs(a - B[i])]; }));
  const inks = [0, steps >> 1].map((k) => sameInk(now[k], then[last - k], turns)).reduce((a, b) => a + b) / 2;
  return { gen: gi, name: gen.name, places: read.places, ...kept, near, inks, other };
}
