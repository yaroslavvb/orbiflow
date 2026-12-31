// fluid-hold-gl.js — a hand on the fluid ("Time + Color"): the film that has the law, found by the fluid itself.
//
// The page lays its jets so that, with φ = (σ, τ) the assignment's map,
//     ink(g x, t + τ(g) T / m) = σ(g) · ink(x, t)        for every g of the surface's group
// holds for what is PUT IN. The fluid does not keep to it by itself: thin enough, it leaves the film that has the law
// for another (README, "Does the film come round?", and what the model fluid on Modal found, "A solver, tried off
// the page"). So here the flow is drawn, gently, towards what the law says it should be:
//
//     v(x, t)  ←  v + rate · ( A_g v(g⁻¹ x, t − τ(g) T / m) − v )        for the generators g that cost something
//
// the flow as it was one part of the period ago (or now, for a generator that only moves colours), carried by the
// generator. On a film that has the law the hand does nothing at all, so what it finds is a film of the fluid's own;
// a film with the law that the fluid alone would leave is held by it (delayed feedback, as Pyragas used it to hold
// unstable periodic orbits; here with the symmetry in it). The model fluid said: a strength of 0.1 to 1 a second
// finds the film where the film is not left too fast; a much stronger hand does not settle.
//
// On a flat surface a generator is a map of the fluid's piece in its own coordinates: a shuffle of the torus, or of a
// strip, which goes round along itself alone, and on a rosette's square a turn or a mirror about its middle. On the
// hyperbolic plane it is not: there, once for a piece of surface, a table is baked for each generator, which says for
// every place of the fluid's grid where g⁻¹ takes it, brought back into the fluid's piece by a symmetry that costs
// nothing, and how the flow there is turned on the way back (the form of the engine's own fold table). The flow
// alone is held: the ink follows a flow that has the law. The sphere's fluid is another engine (a cube of six
// faces that holds the whole sphere): there a generator is a turn or a mirror of the cube itself, and the hand has
// its own small program (createSphereHoldGL).
//
// The flow's own past is kept in a ring of small pictures of it (half the fluid's grid each way), one every
// `every` seconds of the jets' clock, as far back as the longest part any generator costs.

import { MAX_FLUID_WALLS } from './domain-capacity.js';
import { createLruPool } from './gl-utils.js';
import { toColMajor3, det3 } from './gl-math.js';
import { buildFaceShader } from './fluid-sphere-shaders.js';
import { HOLD_VEL_S_SPEC } from './fluid-hold-shaders.js';
import { bankOf, freeTargets, waitedPrograms, wrapOf } from './fluid-kept-gl.js';
import { acrossOf } from './fluid-sheets.js';
import { sheetsOf } from './tc-inks.js';

export { HOLD_VEL_FS, HOLD_LUT_H_FS, HOLD_VEL_H_FS, HOLD_VEL_S_SPEC, HOLD_PROGRAMS } from './fluid-hold-shaders.js';

/**
 * How strongly the hand pulls unless told (a second⁻¹). The model fluid found its film with 0.1 to 1; in the page
 * itself, measured on the torus, `2222` and `∗632` (tools/tc-period.mjs, Thu 10 Dec 2026), the film came round
 * better the stronger the hand, up to the 1.6 that was tried. 1.2: strong, and inside what both have seen settle.
 * On the strips (Sun 27 Dec 2026, over four periods, how far a place is from what its partner showed, of 255) 3 does more
 * where the law holds least, 26 and 17 on ∗22∞ with half a period on every mirror, and less where it holds well, 7.6 and
 * 8.7 on ∞∞ in two colours.
 */
export const HOLD_RATE = 1.2;
/**
 * ... and on the hyperbolic plane. There a stronger hand found more (the same evening, `3333`, `o2`, `2223`: the
 * law's error against the measure's floor of 4 to 5 was 13, 10, 7.5 at 1.2 a second; 8.6, 7.7, 7.4 at 2.4; 7.5, 6.4,
 * 6.9 at 4), where on the flat surfaces 2.4 and 4 found nothing more than 1.2 and made `∗632` come round less well.
 * On a rosette, whose flow is the strongest of all, too (Sun 27 Dec 2026, read as on the strips): 6• in thirds 27 at 1.2 and
 * 19 at 3, 5• in fifths 20 and 18, 4• in quarters 10 and 9.
 */
export const HOLD_RATE_H = 3;
/** ... and on the sphere (measured the same evening on `∗532`, `332`, `422`, with 1.2 and 3). */
export const HOLD_RATE_S = 3;
// Three input slots per shader pass, not a limit on the assignment. A cyclic
// window of three consecutive generators gives each the same number of visits.
// The full list determines the history horizon and the cached table indices.
const MAX_GENS = 3, MAX_SLOTS = 36;
/** The uniforms of each slot: its two pictures, its weights, its table, and its generator's own. */
const UNIS = [0, 1, 2].map((i) => ({ pastA: 'uPastA' + i, pastB: 'uPastB' + i, mix: 'uMixW' + i, lut: 'uLut' + i, M: 'uGM' + i, t: 'uGT' + i, A: 'uGA' + i, G: 'uG' + i }));
/** Why a step pulls nothing, as the page says it under the picture. */
const NO_PAST = 'No loop found. Velocity history is unavailable.', IS_OFF = 'Loop feedback is off.', NO_HAND = 'Loop feedback is unavailable.';

const isHold = (hold) => !!(hold && Array.isArray(hold.list) && hold.list.length && hold.part > 0);

/**
 * Which two kept pictures stand round the time `at`, and how far from the first to the second: { a, b, mix } with a
 * and b places in the ring, or null where the ring does not reach back to `at` yet. `times[k]`: when the picture at
 * the place k was taken; `head`: the place the next one goes to; `count`: how many are kept. Pure.
 */
export function holdBracket(times, head, count, at) {
  if (count < 2) return null;
  const n = times.length, oldest = (head - count + n * 2) % n, newest = (head - 1 + n) % n;
  if (!(at >= times[oldest]) || !(at <= times[newest])) return null;
  let a = oldest;
  for (let i = 0; i < count - 1; i++) {
    const k = (oldest + i) % n, k1 = (k + 1) % n;
    if (times[k] <= at && at <= times[k1]) { a = k; break; }
  }
  const b = (a + 1) % n, span = times[b] - times[a];
  return { a, b, mix: span > 1e-9 ? Math.max(0, Math.min(1, (at - times[a]) / span)) : 0 };
}

/**
 * What the two hands have in common: the jets' clock, how strongly they pull (`opensAt()`, unless told), the flow's own
 * past in a ring of pictures, and which of them each generator of a step reads. `free(list)` lets pictures go.
 *   begin(hold)       a step under that assignment; another one than the last's begins a new past. Gives whether there is
 *                     something to do. Whoever stops a step says why with fail(reason), which gives false.
 *   makeRing(key)     the ring for this step, of pictures of that kind. A place in it is made when its first picture is
 *                     kept, not all in one frame: due() says whether one is to be kept now, takePlace(make, …) gives the
 *                     place for it, or null, and kept() is said when it is there. keeps(): whether any ever is.
 *   choose(hold)      which pictures this step reads, slot by slot (`slots`: the generator and its place in the list, its
 *                     weight, 0 while its past is not there yet, the two pictures and how far from the one to the other).
 *                     Gives whether any pulls.
 */
function createHand({ free, opensAt }) {
  const pool = createLruPool(2, free);
  let bank = [], ring = [], ringKey = '', times = new Float64Array(MAX_SLOTS), head = 0, count = 0;
  let clock = 0, lastShot = -1e9, every = 0, places = 0, lastKey = '';
  let rate = null, pulls = 0, shots = 0;                 // (`rate`: null is "as it opens")
  let next = 0, start = 0, size = 0, problem = '';
  const weights = [0, 0, 0];
  const slots = Array.from({ length: MAX_GENS }, () => ({ g: null, at: 0, w: 0, mixAB: 0, a: null, b: null, ua: 0, ub: 0 }));

  const rateNow = () => (rate === null ? opensAt() : rate);
  const forgetPast = () => { head = 0; count = 0; lastShot = -1e9; };
  const reset = () => { next = start = size = 0; problem = ''; forgetPast(); };
  const letRingGo = () => { pool.clear(); bank = []; ring = []; ringKey = ''; forgetPast(); };
  const fail = (reason) => { problem = reason; return false; };
  // (a strength of zero stops the pull)
  const isOff = () => !(rateNow() > 0);

  return {
    slots, reset, fail, isOff,
    begin(hold) {
      const key = hold.key || '', n = hold.list.length;
      if (key !== lastKey) { reset(); lastKey = key; }
      size = n;
      start = n > MAX_GENS ? next % n : 0;
      next = n > MAX_GENS ? (start + MAX_GENS) % n : 0;
      problem = '';
      // (with no pull, an existing history is kept current, so that restoring
      // the strength never interpolates across a gap)
      if (isOff() && !count) return fail(IS_OFF);
      let far = 0;
      for (let i = 0; i < n; i++) far = Math.max(far, (hold.list[i].parts || 0) * hold.part);
      // (a picture of the flow about two dozen times in the longest part: the flow changes little in a tenth of a second)
      every = far > 0 ? Math.max(1 / 24, far / (MAX_SLOTS - 4)) : 0;
      places = far > 0 ? Math.min(MAX_SLOTS, Math.ceil(far / every) + 3) : 2;
      return true;
    },
    /** A step with no assignment, or none that costs anything: what was kept is of no use. */
    rest() { if (count) reset(); lastKey = ''; return false; },

    makeRing(key) {
      if (ring.length === places && ringKey === key) return;
      bank = bankOf(pool, key);
      ring = Array.from({ length: places }, (_, i) => bank[i] || null);
      ringKey = key;
      times = new Float64Array(places);                    // (as many times as pictures: the ring goes round both alike)
      forgetPast();
    },
    /** Does it need the flow of before: does a generator cost time? And is a picture of it to be kept now? */
    keeps: () => every > 0,
    due: () => every > 0 && clock - lastShot >= every - 1e-6,
    takePlace(make, ...how) {
      if (!ring[head]) { try { ring[head] = bank[head] = make(...how); } catch { ring[head] = null; } }
      return ring[head];
    },
    kept() {
      times[head] = clock; head = (head + 1) % ring.length; count = Math.min(ring.length, count + 1);
      lastShot = clock; shots++;
    },

    choose(hold) {
      let any = false;
      for (let i = 0; i < MAX_GENS; i++) {
        const slot = slots[i], at = (start + i) % hold.list.length, g = i < hold.list.length ? hold.list[at] : null;
        slot.g = g; slot.at = at; slot.w = 0; slot.mixAB = 0; slot.a = slot.b = null;
        if (g) {
          const delay = (g.parts || 0) * hold.part;
          if (!(delay > 0)) slot.w = 1;                                               // (no time: the flow as it is now)
          else {
            const br = holdBracket(times, head, count, clock - delay);
            if (br && ring[br.a] && ring[br.b]) { slot.w = 1; slot.a = ring[br.a]; slot.b = ring[br.b]; slot.mixAB = br.a === br.b ? 0 : br.mix; }
          }
        }
        weights[i] = slot.w;
        if (slot.w > 0) any = true;
      }
      return any;
    },
    /** Put the pictures of the i-th slot on two units from `unit` on. (A sampler that is not used still names a unit that holds a picture of the right kind: the flow's own, 0.) */
    attachPast(i, unit) {
      const slot = slots[i], { a, b, mixAB } = slot;
      slot.ua = slot.ub = 0;
      if (!a || !b) return;
      if (mixAB <= 0) slot.ua = slot.ub = a.attach(unit);
      else if (mixAB >= 1) slot.ua = slot.ub = b.attach(unit + 1);
      else { slot.ua = a.attach(unit); slot.ub = b.attach(unit + 1); }
    },
    setPast(gl, u, i) {
      const { ua, ub, mixAB, w } = slots[i], names = UNIS[i];
      gl.uniform1i(u[names.pastA], ua);
      gl.uniform1i(u[names.pastB], ub);
      gl.uniform2f(u[names.mix], mixAB, w);
    },
    /** How far the flow is drawn in a step of `dt` seconds, 0 to 1. */
    pullOver: (dt) => 1 - Math.exp(-rateNow() * Math.max(0, Math.min(0.1, dt))),
    pulled() { pulls++; return true; },

    setClock: (t) => { if (Number.isFinite(t)) { if (t < clock - 1e-6) reset(); clock = t; } },
    setRate: (k) => { rate = k === null || k === undefined ? null : Math.max(0, Math.min(4, Number(k) || 0)); return rateNow(); },
    getRate: () => rateNow(),
    drop() { for (const list of pool.values()) free(list); letRingGo(); },
    /** The card's context is gone, and the pictures with it. */
    lost() { reset(); letRingGo(); },
    stats: () => ({ firstGenerator: start, generators: size, problem, rate: rateNow(), clock, kept: count, slots: ring.length, res: ring[0] ? ring[0].res : 0, pulls, shots, weights: weights.slice() }),
  };
}

/** The table's program (HOLD_LUT_H_FS) set for a hyperbolic piece that lies in `box`, has `walls` walls and in its pictures so many `sheets` (fluid-sheets.js). */
export function setTablePiece(gl, u, ctx, box, walls, sheets = 0) {
  gl.uniform2f(u.uDomCenter, box.cx, box.cy);
  gl.uniform2f(u.uDomHalf, acrossOf(sheets) * box.hx, acrossOf(sheets) * box.hy);
  if (u.uSheets != null) gl.uniform1i(u.uSheets, sheets);
  gl.uniform1i(u.uWallCount, Math.min(MAX_FLUID_WALLS, walls));
  gl.uniform1i(u.uMaxFoldSteps, ctx.MAX_FOLD_STEPS || 40);
  gl.uniform1f(u.uInradiusCosh, ctx.inradiusCosh);
}
/** ... and for the motion whose table it bakes next, `on` so many sheets on. */
export function setTableMotion(gl, u, G, scratch, on = 0) {
  if (u.uOn != null) gl.uniform1i(u.uOn, on);
  gl.uniformMatrix3fv(u.uPreM, false, toColMajor3(G, scratch));
  gl.uniform1f(u.uPreDet, det3(G) < 0 ? -1 : 1);
}

/**
 * The hand. deps: { gl, program(name), createFbo(w, h, internal, format, type, filter, wrap) }; `program` gives one of
 * HOLD_PROGRAMS, or null while the card is still making it: the hand then waits, and nothing is lost by it, for it has
 * nothing to pull towards before a part of the period has gone by.
 *   step(ctx, dt, hold, domain, mayPull)   one step of the fluid: keep a picture of the flow if it is time, and pull the flow (unless not mayPull: what the engine does after a pull is not there yet).
 *                         `hold`: { part (s), list: [{ M, t, A, parts }] } of a flat piece, { kind: 'H', part, list:
 *                         [{ G, parts }] } of a hyperbolic one (tc-kernel.js), or null; `domain`: the fluid's piece.
 *   setClock(t)           the jets' clock (the period is the jets')
 *   setRate(k)            how strongly the hand pulls (a second⁻¹; 0: not at all); null: as it opens (HOLD_RATE on
 *                         a torus and a strip, HOLD_RATE_H on a rosette and a hyperbolic piece)
 *   reset()               forget the flow's past (another piece of surface, another assignment)
 */
export function createHoldGL({ gl, program, createFbo }) {
  const free = (list) => freeTargets(gl, list), programs = waitedPrograms(program);
  let kind = '', firm = false, ringRes = 0, ringWrap = gl.REPEAT;
  const hand = createHand({ free, opensAt: () => (firm ? HOLD_RATE_H : HOLD_RATE) });
  const makePicture = (fmt) => createFbo(ringRes, ringRes, fmt.internal, fmt.format, fmt.type, fmt.filter || gl.LINEAR, ringWrap);
  let pastBound = false;                                   // (the flat program's samplers name the pictures of a pull)

  // The tables of a hyperbolic piece's generators, in the order of the assignment's list.
  const tablePool = createLruPool(2, free), tableKeys = [], mat3 = new Float32Array(9);
  let tables = [], tableGrid = '', tablePiece = '', bakes = 0;
  function letTablesGo() { tablePool.clear(); tables = []; tableGrid = tablePiece = ''; tableKeys.length = 0; }
  function dropTables() { for (const list of tablePool.values()) free(list); letTablesGo(); }

  /**
   * The tables, baked when the piece, the assignment or the grid is another: one pass per generator in the assignment.
   * Keep spare targets in the grid's bank for later reuse.
   */
  function ensureTables(ctx, list, domain) {
    const SIM = ctx.texSide(ctx.SIM_RES), box = ctx.domainBox(domain), fmt = ctx.lutFmt, walls = Array.isArray(domain.walls) ? domain.walls.length : 0, sheets = sheetsOf(domain);
    if (!fmt || !box || !walls) return false;
    const grid = `${SIM}|${fmt.internal}|${fmt.format}|${fmt.type}`;
    const piece = `${grid}|${box.cx}|${box.cy}|${box.hx}|${box.hy}|${walls}|${ctx.inradiusCosh}|${sheets}`;
    if (piece !== tablePiece) { tableKeys.length = 0; tablePiece = piece; }
    if (tables.length < list.length || tableGrid !== grid) {
      tables = bankOf(tablePool, grid);
      tableKeys.length = 0;
      try { while (tables.length < list.length) tables.push(createFbo(SIM, SIM, fmt.internal, fmt.format, fmt.type, gl.NEAREST)); } catch { dropTables(); return false; }
      tableGrid = grid;
    }
    let set = null;                                        // (the program's uniforms, once there is a table to bake)
    for (let i = 0; i < list.length; i++) {
      const { G, on = 0 } = list[i], key = `${G.join()}|${on}`;
      if (tableKeys[i] === key) continue;
      if (!set) {
        const p = programs.get('table');
        if (!p) return false;
        set = p.u;
        gl.useProgram(p.prog);
        if (set.uHasFoldSim !== undefined) {
          const fold = ctx.foldSimFbo, has = !!(fold && typeof fold.attach === 'function');
          if (has) gl.uniform1i(set.uFoldSim, fold.attach(0));
          gl.uniform1i(set.uHasFoldSim, has ? 1 : 0);
        }
        setTablePiece(gl, set, ctx, box, walls, sheets);
        gl.uniform1i(set.uRes, SIM);
      }
      setTableMotion(gl, set, G, mat3, on);
      ctx.blitPiece(tables[i].fbo, ctx.SIM_RES);
      tableKeys[i] = key;
    }
    if (set) bakes++;
    return true;
  }

  /** The flow as it is now, kept, before the hand has touched it in this step. */
  function keepFlow(ctx, { prog, u }) {
    const place = hand.takePlace(makePicture, ctx.velFmt);
    if (!place) return hand.fail(NO_PAST);
    gl.useProgram(prog);
    if (pastBound) {
      for (const names of UNIS) {
        gl.uniform1i(u[names.pastA], 0);
        gl.uniform1i(u[names.pastB], 0);
      }
      pastBound = false;
    }
    gl.uniform1i(u.uRes, ringRes);
    gl.uniform1i(u.uCopy, 1);
    gl.uniform1i(u.uVelocity, ctx.velFbo.read.attach(0));
    ctx.blit(place.fbo, ringRes, (ringRes / ctx.across) * ctx.down);
    hand.kept();
    return true;
  }

  /** The pull. (The units: the flat one has the flow at 0 and the pasts from 1; the hyperbolic one the flow at 0, the piece's own fold at 1, the generators' tables at 2 to 4 and the pasts from 5.) */
  function pull(ctx, { prog, u }, dt, isH, isDisc) {
    const { SIM_RES, velFbo } = ctx;
    gl.useProgram(prog);
    if (isH) {
      gl.uniform1i(u.uFoldSim, ctx.foldSimFbo.attach(1));
      // The unused samplers have zero weight. Point them at the first live table on every pull,
      // including the first one after changing to a shorter list.
      for (let i = 0; i < MAX_GENS; i++) gl.uniform1i(u[UNIS[i].lut], hand.slots[i].g ? tables[hand.slots[i].at].attach(2 + i) : 2);
    } else {
      gl.uniform1i(u.uRes, SIM_RES);
      gl.uniform1i(u.uCopy, 0);
      gl.uniform1i(u.uDisc, isDisc ? 1 : 0);
      pastBound = true;
    }
    gl.uniform1i(u.uVelocity, velFbo.read.attach(0));
    for (let i = 0; i < MAX_GENS; i++) {
      const { g } = hand.slots[i], names = UNIS[i];
      hand.attachPast(i, (isH ? 5 : 1) + 2 * i);
      hand.setPast(gl, u, i);
      if (g && !isH) {
        gl.uniform4f(u[names.M], g.M[0], g.M[1], g.M[2], g.M[3]);
        gl.uniform2f(u[names.t], g.t[0], g.t[1]);
        gl.uniform4f(u[names.A], g.A[0], g.A[1], g.A[2], g.A[3]);
      }
    }
    gl.uniform1f(u.uRate, hand.pullOver(dt));
    ctx.blitPiece(velFbo.write.fbo, SIM_RES);
    velFbo.swap();
    return hand.pulled();
  }

  function step(ctx, dt, hold, domain = null, mayPull = true) {
    if (!isHold(hold)) { kind = ''; firm = false; return hand.rest(); }
    const isH = hold.kind === 'H', isDisc = !!domain?.rosette;
    kind = isH ? 'H' : 'E';
    firm = isH || isDisc;
    if (!hand.begin(hold)) return false;
    // (each is asked for, so that the card makes them side by side. The flat piece's keeps the flow on either kind, where a generator costs time)
    const flatP = !isH || hand.keeps() ? programs.get('flat') : null, planeP = isH ? programs.get('plane') : null, tableP = isH ? programs.get('table') : null;
    // (a program the card is still making is no problem yet, and nothing is said of it: the line under the picture
    // would show for a moment at every opening; one that the card could not make is)
    const waits = () => hand.fail(programs.failed() || (isH && !domain) ? NO_HAND : '');
    if (programs.failed() || (isH && !domain)) return waits();
    // (half the fluid's grid each way, at least 64 on a side. What is read past the ends of a strip is its end, and not its other side)
    const fmt = ctx.velFmt;
    ringRes = Math.max(64, ctx.texSide(ctx.SIM_RES) >> 1);
    ringWrap = domain ? wrapOf(gl, domain) : gl.REPEAT;
    hand.makeRing(`${ringRes}|${fmt.internal}|${fmt.format}|${fmt.type}|${ringWrap}`);
    if (hand.due()) { if (!flatP) return waits(); if (!keepFlow(ctx, flatP)) return false; }
    if (hand.isOff()) return hand.fail(IS_OFF);
    if (!hand.choose(hold)) return false;
    // (the flow is kept by the flat piece's program alone, and the others come while it is: the first picture of a visit waits for none of them, and the hand pulls no later for that. fluid-gl-first.js)
    if (!mayPull || (isH ? !planeP || !tableP : !flatP)) return waits();
    // (the hyperbolic plane: the generators' tables, baked now that there is something to pull with, so that a
    // slider, under which the flow's past starts again with every shape, bakes none for a generator that costs time)
    if (isH && !ensureTables(ctx, hold.list, domain)) return hand.fail('No loop found. The symmetry map is unavailable.');
    return pull(ctx, isH ? planeP : flatP, dt, isH, isDisc);
  }

  const { reset, setClock, setRate, getRate } = hand;
  return {
    step, reset, setClock, setRate, getRate,
    dispose: () => { hand.drop(); ringRes = 0; dropTables(); programs.forget(); },
    lost: () => { hand.lost(); ringRes = 0; letTablesGo(); pastBound = false; programs.forget(); },
    stats: () => ({ ...hand.stats(), res: ringRes, ready: programs.has(kind === 'H' ? 'plane' : 'flat'), kind, tables: kind === 'H' ? bakes : 0 }),
  };
}

/**
 * The hand on the sphere's own fluid. deps: { gl, compile(fragment source) → { prog, u }, or null while the card is
 * still making it, createCube(res, fmt), deleteCube(cube), blitCube(target cube, program, faces a pass) }, all the
 * sphere engine's (fluid-sphere-gl.js).
 *   step({ hold, dt, velCube, simRes, fmt, mrtW })   one step: keep a picture of the flow if it is time, and pull
 *                         the flow (velCube is written and swapped). `hold`: { kind: 'S', part, list: [{ G, parts }] }
 *                         (tc-kernel.js), or null. Gives whether the flow was pulled.
 *   setClock(t), setRate(k), reset(), lost(), stats()   as createHoldGL has them.
 */
export function createSphereHoldGL({ gl, compile, createCube, deleteCube, blitCube }) {
  const progs = new Map(), sources = new Map(), mat3 = new Float32Array(9);
  const free = (list) => { for (const c of list) { try { if (c) deleteCube(c); } catch { /* a lost context */ } } };
  const hand = createHand({ free, opensAt: () => HOLD_RATE_S });
  let on = false;
  const program = (w) => {
    if (progs.has(w)) return progs.get(w);
    if (!sources.has(w)) sources.set(w, buildFaceShader(HOLD_VEL_S_SPEC, w));
    let p = null;
    try { p = compile(sources.get(w), w); } catch { progs.set(w, null); }
    if (p) progs.set(w, p);
    return p;
  };

  function step({ hold, dt, velCube, simRes, fmt, mrtW }) {
    on = isHold(hold);
    if (!on) return hand.rest();
    if (!hand.begin(hold)) return false;
    const p = program(mrtW);
    // (as on the other surfaces: said of a program that could not be made, not of one still being made)
    if (!p) return hand.fail(progs.has(mrtW) ? NO_HAND : '');
    const { u } = p;
    // (a kept picture is a cube of six faces: at most 96 a side, so that the ring stays under 16 MB on a fine sphere)
    const ringRes = Math.min(simRes, 96);
    hand.makeRing(`${ringRes}|${fmt.internal}|${fmt.format}|${fmt.type}`);
    // (the new place is made before anything is bound: making it takes the texture unit that is in use)
    const place = hand.due() ? hand.takePlace(createCube, ringRes, fmt) : null;
    if (hand.due() && !place) return hand.fail(NO_PAST);
    gl.useProgram(p.prog);
    // (every sampler names a unit that holds a cube: the flow's own, until a kept picture is put there)
    gl.uniform1i(u.uVelocity, velCube.read.attach(0));
    // 1. the flow as it is now, kept
    if (place) {
      for (const names of UNIS) {
        gl.uniform1i(u[names.pastA], 0);
        gl.uniform1i(u[names.pastB], 0);
      }
      gl.uniform1i(u.uRes, ringRes);
      gl.uniform1i(u.uCopy, 1);
      blitCube(place, p, mrtW);
      hand.kept();
    }
    if (hand.isOff()) return hand.fail(IS_OFF);
    // 2. the pull
    const any = hand.choose(hold);
    gl.uniform1i(u.uRes, simRes);
    gl.uniform1i(u.uCopy, 0);
    for (let i = 0; i < MAX_GENS; i++) {
      const { g } = hand.slots[i];
      hand.attachPast(i, 1 + 2 * i);
      if (g) gl.uniformMatrix3fv(u[UNIS[i].G], false, toColMajor3(g.G, mat3));
      hand.setPast(gl, u, i);
    }
    if (!any) return false;
    gl.uniform1f(u.uRate, hand.pullOver(dt));
    blitCube(velCube.write, p, mrtW);
    velCube.swap();
    return hand.pulled();
  }

  const { reset, setClock, setRate, getRate } = hand;
  return {
    step, reset, setClock, setRate, getRate,
    /** Have the card make the program, in its idle time: whether it is there. */
    warm: (mrtW) => !!program(mrtW),
    /** The program for passes of w faces, made already. */
    give(w, p) { progs.set(w, p); },
    dispose: () => { hand.drop(); for (const p of progs.values()) if (p && p.prog) gl.deleteProgram(p.prog); progs.clear(); },
    lost: () => { hand.lost(); progs.clear(); },
    stats: () => ({ ...hand.stats(), ready: progs.size > 0, kind: on ? 'S' : '', tables: 0 }),
  };
}
