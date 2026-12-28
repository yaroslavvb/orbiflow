// fluid-turn-gl.js — time that runs backwards ("Time + Color" with a time reversal), on the fluid's own grid: one fluid, in which the jets of
// some copies blow and those of the others catch.
//
// Half of the copies of the surface's piece have a value that turns time round (tc-kernel.js, tcTurnOf). What is asked of one of them,
//
//     ink(y, s)   =  σ(ρ) · ink(ρ⁻¹ y, τ(ρ) − s)
//     wind(y, s)  =  − dρ · wind(ρ⁻¹ y, τ(ρ) − s)
//
// with ρ one symmetry that turns time round, no solver can be asked for: a fluid loses its motion and its ink whichever way it is run. But what
// a jet that catches does to the fluid now is what its partner, which blows, did at the mirrored moment, turned round (tc-turn.js has the whole
// of it). So the engine solves for the flow that the jets that blow make, keeps a period of it as a film, and lets both carry the fluid. For that:
//
//   a ring       one period and a little of the fluid, a picture of its flow, of the wind and of its ink TURN_SHOTS times a period.
//                The newest flow and wind are always the fluid as it is now. The ink is the film's own: a picture of it is made of the one
//                before by a single walk along the wind, on which what the mouths have laid since is laid. (The fluid's goes from cell to cell at
//                every step, and is five or six cells wide at its edges after some seconds: fluid-turn-shaders.js, TURN_GROW_FS)
//   the partner  ρ⁻¹ y in the grid's own coordinates: on a flat piece a shuffle of it; on the hyperbolic plane a table,
//                baked once for a piece, as the hand's own are (fluid-hold-gl.js); on the ball none is asked for, below
//   in a step    once the pressure is off it (its far part too, by which cells of the two kinds feel each other: fluid-far-gl.js) the flow is kept for the
//                ring, and the wind is made of it and of the film's, turned and against itself. The wind carries all that is carried: the
//                flow, the ink, the sparks, and the windows of finer ink. At the end of a step whose picture is to stay its ink is made.
//   in a frame   the ink that is going to be caught, which is the film's at the mirrored moment, is made as a picture of its own (the
//                layer), and the picture of the piece that is shown is of the two inks, one at each place (fluid-shaders-common.js,
//                TURN_MEET_GLSL). A zoom window lets its own fine ink meet the same layer by the same rule (fluid-zoom-gl.js,
//                fluid-hyp-zoom-gl.js, fluid-sphere-zoom-gl.js). Each shown picture is drawn on the scratch picture the ink's step
//                keeps, so it takes no memory, and nothing of the film's ink can reach the fluid's.
//
// The ball's fluid is on the six faces of a cube. The film's pictures there are of one page: the piece that costs nothing,
// in an even map of its own (tc-turn.js, "The page"), and the ring's are taken at the partners' places, so that a place of
// the page and its partner are the same place of the ring. The ring and the layer are flat pictures as elsewhere;
// fluid-sphere-turn.js has the page and the passes that read or write the cubes.
//
// Between two kept pictures the ink is found by that same walk, to the earlier of the two: Orbiflow Mini's way, since Sun 27 Dec 2026 (fluid-walk-shaders.js has why). So
// a frame shows one picture, moved as the wind has moved it, with the mouths' ink of the meantime on it, and never two that are faded into one another.

import { I3, toColMajor3, clamp01 } from './gl-math.js';
import { TURN_SOLVE, turnEvery, turnSlots, turnNeed, turnLag, turnTimes, turnBracket } from './tc-turn.js';
import { TURN_ON } from './fluid-turn-shaders.js';
import { STRETCH } from './fluid-walk-shaders.js';
import { createMouths } from './fluid-mouths-gl.js';
import { setTablePiece, setTableMotion } from './fluid-hold-gl.js';
import { freeTargets, waitedPrograms, wrapOf } from './fluid-kept-gl.js';

/** The ink's pictures together may take this much of the card's memory (bytes): on a touch device, and elsewhere. */
const INK_BUDGET_TOUCH = 48e6, INK_BUDGET = 120e6;
/** A picture of the flow is at most this many cells a side. */
const VEL_RES_MAX = 256;
/** A step asks for the film's flow at its own end, when the newest picture is a whole step old: up to a twelfth of a second. (In a frame the newest is of that moment: tc-turn.js, TURN_AHEAD.) */
const FLOW_AHEAD = 0.1;
/** The list of the mouths near a place, and on the ball the table by which a place comes home, have so many cells a side. */
const NEAR_RES = 192;
/** The small picture of how strong the inks are round about has so many cells a side to a copy of the surface's own piece, within these. */
const STRONG = { copy: 64, least: 64, most: 256 };
/** No jets: a film whose walk lays nothing on its way. */
const NO_JETS = Object.freeze({ jets: [], wells: [] });
/** The kinds of piece, as the programs know them (uMode). */
const KIND = { H: 0, E: 1, S: 2 };
/** What is said where the card has no room for the film's pictures, or cannot make one of its programs or of the far pressure's. */
const NO_ROOM = 'This device has no room to run the fluid backwards.';

/** What is left of an ink after a second (the engine has it for a step of a sixtieth). */
const fadeOf = (ctx) => Math.pow(ctx.dyeFade, 60);

/** How many cells a side a picture of the ink has, for a grid of `dye` cells: as many, within the memory it may take. */
export function turnInkRes(dye, slots, touch) {
  const most = Math.floor(Math.sqrt((touch ? INK_BUDGET_TOUCH : INK_BUDGET) / (4 * Math.max(1, slots))) / 64) * 64;
  return Math.max(128, Math.min(dye, most));
}

/**
 * The ring: one period and a little of the fluid, a picture of its flow, of the wind and of its ink each. The flow is that of the jets that blow, for the
 * others to catch; the wind is what moved the ink. The newest picture is always the fluid as it is now; it stays where a sixth of a second has gone by since the last that stayed,
 * and then it is given its ink. A picture may have none (while a solve finds the flow the ink stands still). `forgotten()` is told when the film starts again. The ring
 * holds the pictures of one film: on the ball every group has a page of its own size, and those of the last assignment would stand beside this one's.
 *
 * Beside each picture stands what the mouths lay in the time that comes after it (`laid`, fluid-mouths-gl.js) and how fast an ink fades then (`fades`), by which the next picture is made and
 * every frame before it: a hand on the Trail slider, or another number of wells, would have them apart. And whether a hand has drawn in the time before it (`drawn`).
 */
function createRing({ gl, createFbo, forgotten }) {
  let ink = [], vel = [], wind = [], laid = [], times = new Float64Array(2), fades = new Float64Array(2), inked = new Uint8Array(2), drawn = new Uint8Array(2), key = '';
  let newest = -1, count = 0, stays = true, lastStayed = -1e9, slots = 0, every = 1, need = Infinity;
  let inkRes = 0, velRes = 0, shots = 0;
  // (the film's own ink in the numbers of the fluid's, of the last two pictures that have any, and which those are; the fluid's at the same size, kept for as long as it is asked for; and for how many
  //  pictures more a hand's stroke is looked for: what it draws may be laid a step late)
  let own = [null, null], ownOf = [-1, -1], fluid = null, strokes = 0;

  function forget() { newest = -1; ownOf = [-1, -1]; count = 0; stays = true; strokes = 0; lastStayed = -1e9; inked.fill(0); drawn.fill(0); forgotten(); }
  function letGo() { ink = []; vel = []; wind = []; laid = []; own = [null, null]; fluid = null; key = ''; inkRes = velRes = 0; }
  function drop() { freeTargets(gl, [...ink, ...vel, ...wind, ...own, fluid]); letGo(); forget(); }
  /** For how long there is film, back from the newest picture; `withInk`: whose pictures have their ink (but the newest, while it does not stay: the walk goes to the one before). */
  function covered(withInk) {
    let n = 0;
    while (n < count && (!withInk || inked[(newest - n + slots) % slots] || (n === 0 && !stays))) n++;
    return n > 1 ? times[newest] - times[(newest - n + 1 + slots) % slots] : 0;
  }
  /** How many of a list's pictures there are, counted with no list made for it: the page asks in every step of a film. */
  function made(list) { let n = 0; for (const f of list) if (f) n++; return n; }

  /** A place in the ring, made when its first picture is kept. */
  function place(ctx, i, wrap) {
    try {
      ink[i] ||= createFbo(inkRes, inkRes, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR, wrap);
      vel[i] ||= ofFlow(ctx, wrap);
      wind[i] ||= ofFlow(ctx, wrap);
    } catch { return false; }
    return !!(ink[i] && vel[i] && wind[i]);
  }
  /** A picture for a flow, and a working one for ink. */
  function ofFlow(ctx, wrap) { const { internal, format, type, filter } = ctx.velFmt; return createFbo(velRes, velRes, internal, format, type, filter || gl.LINEAR, wrap); }
  function ofInk(ctx, wrap) { const { internal, format, type } = ctx.dyeFmt; return createFbo(inkRes, inkRes, internal, format, type, gl.LINEAR, wrap); }
  /** A picture taken of the fluid's `src`, by the program `shot` (`aim(u)`: what it is told besides). */
  function take(ctx, { prog, u }, src, target, res, aim) {
    gl.useProgram(prog);
    aim?.(u);
    gl.uniform1i(u.uSrc, src.attach(0));
    gl.uniform1i(u.uRes, res);
    ctx.blit(target.fbo, res, res);
  }
  return {
    forget, drop,
    /** Whether there is a film at all, whether it has run a while, and whether it has the flow of every moment that may be asked for. */
    begun: () => count > 0,
    /** Whether the newest picture is one that stays. */
    stays: () => stays,
    hasRun: () => count >= 3,
    comesRound: () => covered(false) >= need,

    /**
     * Its pictures have the size that suits the fluid's grids (`sides`: of the ink's and of the flow's) as they are when a
     * film begins; a film that is running keeps its pictures where the engine changes its grids under it (the pictures
     * are read between their own cells, whatever the grid's).
     */
    fit(ctx, turn, wrap, sides) {
      const n = turnSlots(turn.period), { internal, type } = ctx.dyeFmt, now = `${n}|${wrap}|${internal}|${type}`;
      const wantInk = turnInkRes(sides.ink, n, !!(ctx.dev && ctx.dev.isTouch)), wantVel = Math.min(sides.flow, VEL_RES_MAX);
      if (now === key && (count > 0 || (wantInk === inkRes && wantVel === velRes))) return;
      drop();
      ink = Array(n).fill(null);
      vel = Array(n).fill(null);
      wind = Array(n).fill(null);
      laid = Array(n).fill(null);
      times = new Float64Array(n);
      fades = new Float64Array(n);
      inked = new Uint8Array(n);
      drawn = new Uint8Array(n);
      slots = n; inkRes = wantInk; velRes = wantVel; key = now;
      every = turnEvery(turn.period); need = turnNeed(turn.period);
    },

    /** The flow as it is now, kept. Gives whether there is a picture for it. (At the clock of the newest that one is taken again: a step in two parts, a stroke on a stopped print. It stays if it was to stay.) */
    keepFlow(ctx, shot, from, clock, wrap) {
      if (count > 0 && clock - times[newest] > 4 * every) forget();                  // (a hole in the film: it starts again)
      const later = !count || clock - times[newest] > 1e-6;
      let w = newest;
      if (!count || (stays && later)) { w = (newest + 1) % slots; count = Math.min(slots, count + 1); inked[w] = drawn[w] = 0; }
      if (!place(ctx, w, wrap)) return false;
      take(ctx, shot, from.vel, vel[w], velRes, from.aim);
      times[w] = clock; newest = w;
      if (later) stays = count === 1 || clock - lastStayed >= every - 1e-6;
      if (stays) lastStayed = clock;
      shots++;
      return true;
    },
    /** And the wind of that moment, of `src` (the flow itself where there is no other). */
    keepWind(ctx, shot, src, aim) { if (newest >= 0 && wind[newest]) take(ctx, shot, src, wind[newest], velRes, aim); },
    /** A hand has drawn in this step. */
    stroke() { strokes = 2; },
    /**
     * The ink of the newest picture, which stays: the film's own, from the picture before by the walk between the two. `src`: the fluid's ink (on the ball its cube), which is taken where there
     * is no picture before, and where a hand has drawn. By the programs `shot`, `grow` and `keep`; `from(u, ofInk)`: what the first is told of where they stand, `aim(u, table)`: what the walk is told
     * of the piece and of what the mouths have laid; `laidAfter(t, every, out)`: that. Gives whether there was room.
     */
    growInk(ctx, { shot, grow, keep }, src, wrap, from, aim, laidAfter) {
      if (newest < 0) return true;
      const before = (newest - 1 + slots) % slots, dt = count > 1 ? times[newest] - times[before] : 0;
      if (ownOf[1] !== newest) { own.reverse(); ownOf = [ownOf[1], newest]; }
      // (a film that has only begun, or that has a hole in it, has the fluid's ink)
      const on = dt > 0 && dt < 1.6 * every && ownOf[0] === before && !!inked[before] && !!laid[before], asks = !on || strokes > 0, { u } = grow;
      try { for (const i of [0, 1]) own[i] ||= ofInk(ctx, wrap); if (asks) fluid ||= ofInk(ctx, wrap); } catch { return false; }
      if (asks) take(ctx, shot, src, fluid, inkRes, (v) => from(v, true)); else if (fluid) { freeTargets(gl, [fluid]); fluid = null; }
      gl.useProgram(grow.prog);
      aim(u, on ? [laid[before]] : null);
      gl.uniform1i(u.uInk, (fluid || own[0]).attach(0));
      gl.uniform1i(u.uWas, own[0].attach(1));
      gl.uniform1i(u.uVA, (on ? wind[before] : wind[newest]).attach(2));
      gl.uniform1i(u.uVB, wind[newest].attach(3));
      gl.uniform1i(u.uRes, inkRes);
      gl.uniform1f(u.uDt, on ? dt : 0);
      const fade = fadeOf(ctx);
      if (on) fades[before] = fade;
      fades[newest] = fade;
      gl.uniform1f(u.uFade, fade);
      gl.uniform1i(u.uDrawn, on && strokes ? 1 : 0);
      ctx.blit(own[1].fbo, inkRes, inkRes);
      gl.useProgram(keep.prog);
      gl.uniform1i(keep.u.uSrc, own[1].attach(0));
      ctx.blit(ink[newest].fbo, inkRes, inkRes);
      inked[newest] = 1; drawn[newest] = strokes ? 1 : 0; strokes = Math.max(0, strokes - 1);
      laid[newest] = laidAfter(times[newest], every, laid[newest]);
      return true;
    },
    /** The mouths have other numbers now: the tables of what they laid are told by these (`moved(table)`; null: there were none), but the newest picture's, after which these lay. */
    relay(moved, laidAfter) { for (let i = 0; i < slots; i++) if (inked[i]) laid[i] = moved && i !== newest ? moved(laid[i]) : laidAfter(times[i], every); },

    /** What the film has at the mirrored moment of the clock's: the pictures round it, or null where the ring does not hold them yet (`withInk`: the ink of the earlier). `ahead`: how far past the newest it may be asked. */
    at(turn, clock, ahead, withInk = false) {
      const t = turnTimes(clock, turn.at * turn.part, turn.period), has = (b) => b && vel[b.a] && vel[b.b] && (!withInk || (inked[b.a] && laid[b.a]));
      const b1 = turnBracket(times, newest, count, t.at, ahead);
      if (!has(b1)) return null;
      const b2 = t.w2 > 0 ? turnBracket(times, newest, count, t.at2, ahead) : null;
      if (t.w2 > 0 && !has(b2)) return null;
      return { b1, b2, w2: b2 ? t.w2 : 0 };
    },
    ink: (i) => ink[i],
    vel: (i) => vel[i],
    wind: (i) => wind[i],
    laid: (i) => laid[i],
    /** The way of the walk from the first of the two pictures of `b` (turnBracket): the seconds between them and since the first, and what is left of an ink after a second of that time. */
    way: ({ a, da, db }) => [da + db, da, fades[a]],
    /** Whether a hand has drawn between that picture and the one before it, and both have their ink. */
    drawn: (i) => !!(inked[i] && drawn[i]),
    /** How long a stretch of the walk is (seconds). */
    stretch: () => every / STRETCH,

    lost() { letGo(); forget(); },
    bytes: () => inkRes * inkRes * (4 * made(ink) + 8 * (made(own) + (fluid ? 1 : 0))) + 4 * velRes * velRes * (made(vel) + made(wind)),
    /** `full`: the film has its ink, at every moment that may be asked for. */
    stats: () => ({ covered: covered(false), full: covered(true) >= need, need: Number.isFinite(need) ? need : 0, kept: count, slots, inkRes, velRes, shots }),
  };
}

/**
 * Time that runs backwards. deps: { gl, program(name), createFbo(w, h, internal, format, type, filter, wrap) }; `program`
 * gives one of TURN_PROGRAMS or the hand's 'table', or null while the card is still making it: nothing runs
 * backwards until all are there, and the ring is kept from then on.
 *   wind(ctx, turn, domain, keeps, far)   in a step, once the flow has its pressure: it is kept for the ring (`keeps`), and the wind is made. Gives its picture (on
 *                             the ball the cube), or null while there is no film of the flow, or the turn cannot be worked: the flow is the wind then. `turn`:
 *                             tc-kernel.js's (tcTurnOf), with `hues` where it moves the colours (tc-turn.js), or null. `far`: whether the pressure had its far part,
 *                             without which the cells of the two kinds would blow into each other, and there is no film.
 *   ink(ctx, turn, domain, keeps)   at the end of a step: the ink is kept for the ring (`keeps`: it has moved).
 *   show(ctx, turn, domain, src)   before a frame is drawn: the film's ink at the clock's time (the layer), and the
 *                             picture of the piece where it meets `src` (the fluid's own ink as it is shown; on the ball the
 *                             cube of it, and none is given). Gives that picture, or null where nothing of the film is
 *                             shown: the fluid's own is then the picture.
 *   layer()                   what a zoom window lets its own ink meet, after a show() that gave a picture:
 *                             { layer, strong, res, gain, page } (pictures of the piece, on the ball of its `page`, { cols, half }:
 *                             fluid-sphere-turn.js), else null
 *   setFilms(on)              whether there is a film: the flow is the wind while there is none, and the next begins anew
 *   setClock(t)               the jets' clock at the end of the step (a clock that goes back starts the film again)
 *   setGain(k)                how much of the film's ink is shown, 0 to 1
 *   setNozzle(r)              the nozzles' radius, by which the ball's page has its margin
 *   setJets(set)              the jets themselves (jets.js, buildJets): what the film's walk lays on its way is what they lay (none: nothing)
 *   setBand({ ink, flow })    for a look at what each brings to a picture (`orbiflow.jetsTurn({ band: { ink: 0 } })`): so much of the film's
 *                             ink is shown, and so much of its flow is in the wind. Nothing in the page sets them.
 *   made()                    its programs are all there
 *   isStuck(ctx, turn, domain)   the card cannot do it on this piece, and nothing will change that (another piece is tried anew)
 *   stats()                   { on, ready, covered, need, kept, slots, inkRes, velRes, bytes, gain, wind, far, shown, shots, bakes, misses, problem, stuck, and `lag`: how long ago the film's
 *                             moment was (tc-turn.js, turnLag) }
 */
export function createTurnGL({ gl, program, createFbo }) {
  const programs = waitedPrograms(program), mouths = createMouths({ gl, createFbo });
  let films = true, clock = 0, gain = 0, nozzle = 0, jets = NO_JETS, brushes = 0, on = false, made = false, baked = false, stuck = false, problem = '', filmKey = '';
  let shown = 0, bakes = 0, misses = 0, own = null;
  const band = { ink: 1, flow: 1 }, mat3 = new Float32Array(9);
  // (the wind: its picture, and how much of the film's flow is in it, which comes in by degrees when the film first has it)
  let windFbo = null, windDims = '', share = 0, sharedAt = 0;
  // (the film's layer: made once for each step of the fluid)
  let layerFbo = null, layerDims = '', serial = 0, shownOf = -1, shownOk = false;
  const layerOut = { layer: null, strong: null, res: 0, gain: 0, page: null };
  const ring = createRing({ gl, createFbo, forgotten() { serial++; shownOk = false; share = 0; } });
  const fail = (why) => { problem = why; return false; };
  const noRoom = () => { letGo(); stuck = true; fail(NO_ROOM); return null; };
  const notShown = () => { shownOk = false; return null; };
  const attempt = (make) => { try { return make(); } catch { return null; } };
  /** A picture of the piece, read smoothly. */
  const pictureOf = (res, internal, format, type, wrap) => attempt(() => createFbo(res, res, internal, format, type, gl.LINEAR, wrap));

  /** What of the fluid's piece the film and the table are of. (On the ball a page, whose margin goes by the nozzles' size.) */
  function pieceKey(ctx, domain) {
    if (domain.kind === 'S') return `S|${domain.key}|${nozzle.toFixed(5)}`;
    if (domain.kind === 'E') return `E|${domain.e1[0]},${domain.e1[1]}|${domain.e2[0]},${domain.e2[1]}`;
    const box = ctx.domainBox(domain), walls = Array.isArray(domain.walls) ? domain.walls.length : 0;
    return `H|${box.cx}|${box.cy}|${box.hx}|${box.hy}|${walls}|${ctx.inradiusCosh}`;
  }
  /** What a film is of, on a piece by its key: another word, another film. */
  const keyOf = (turn, piece) => `${turn.key}|${piece}`;
  /** The ball's own side of the film (fluid-sphere-turn.js), or null on another kind of piece, and until the ball's engine is there. */
  const ballOf = (ctx, domain) => (domain?.kind === 'S' ? ctx.sphereGL?.film || null : null);
  let ballHeld = null;                                   // (the ball that has cubes of the film's)
  /** The program for a part of the film (TURN_ON has the parts), or null while the card is making it. */
  const programFor = (part, ball) => programs.get((ball ? ball.programs() : TURN_ON)[part]);

  // ---- the partner's place on the hyperbolic plane

  let lutSim = null, lutDye = null, lutHome = null, lutKey = '', lutDims = '';

  /**
   * The hyperbolic plane: where ρ⁻¹ takes each place of the two grids, brought home into the fluid's piece, and how
   * the flow is turned on the way (the hand's own table program, here for every place of the grid: the places beside
   * the piece are given their film as the piece's own are). And the same for no motion at all: where a place beside the piece
   * comes home, by which the film's walk comes back into the piece where it has left it.
   */
  function ensureTables(ctx, turn, domain, pk) {
    const SIM = ctx.SIM_RES, DYE = ctx.DYE_RES, fs = ctx.lutFmt, fd = ctx.displayUvFmt || ctx.lutFmt;
    const walls = Array.isArray(domain.walls) ? domain.walls.length : 0;
    if (!fs || !fd || !walls) return false;
    const dims = `${SIM}|${DYE}|${fs.internal}|${fd.internal}`, key = `${turn.key}|${pk}|${dims}`;
    if (lutSim && lutDye && lutHome && key === lutKey) return true;
    const p = programs.get('table');
    if (!p) return false;
    if (!lutSim || !lutDye || !lutHome || dims !== lutDims) {
      freeTargets(gl, [lutSim, lutDye, lutHome]);
      const table = (res, f) => attempt(() => createFbo(res, res, f.internal, f.format, f.type, gl.NEAREST));
      lutSim = table(SIM, fs); lutHome = lutSim && table(SIM, fs); lutDye = lutHome && table(DYE, fd);
      if (!lutDye) { freeTargets(gl, [lutSim, lutHome]); lutSim = lutHome = null; return false; }
      lutDims = dims;
    }
    const { u } = p;
    gl.useProgram(p.prog);
    if (u.uFoldSim != null) gl.uniform1i(u.uFoldSim, ctx.foldSimFbo.attach(0));
    if (u.uHasFoldSim != null) gl.uniform1i(u.uHasFoldSim, 0);
    setTablePiece(gl, u, ctx, ctx.domainBox(domain), walls);
    setTableMotion(gl, u, turn.G, mat3);
    gl.uniform1i(u.uRes, SIM);
    ctx.blit(lutSim.fbo, SIM, SIM);
    gl.uniform1i(u.uRes, DYE);
    ctx.blit(lutDye.fbo, DYE, DYE);
    setTableMotion(gl, u, I3, mat3);
    gl.uniform1i(u.uRes, SIM);
    ctx.blit(lutHome.fbo, SIM, SIM);
    lutKey = key; bakes++; shownOk = false;
    return true;
  }

  // ---- a step

  /** The programs that a film draws with on such a piece. */
  function programsOf(kind, ball) {
    const names = Object.values(ball ? ball.programs() : TURN_ON);
    if (kind === 'H') names.push('table');
    return names;
  }
  /** Whether they are there. Each is asked for, so that the card makes them side by side. */
  function haveAll(names) {
    let all = true;
    for (const name of names) if (!programs.get(name)) all = false;
    return all;
  }

  /** Whether the turn can be worked on this piece at all, and what it needs is there: programs, the ring, the tables. */
  function ready(ctx, turn, domain) {
    on = baked = false;
    if (!turn || !domain || !(turn.period > 0)) { if (ring.begun()) ring.forget(); filmKey = ''; problem = ''; stuck = false; return false; }
    const { kind } = domain, ball = ballOf(ctx, domain);
    on = true; own = turn;
    if (kind === 'S' && !ball) return fail('');
    const pk = pieceKey(ctx, domain), key = keyOf(turn, pk);
    if (key !== filmKey) { ring.forget(); filmKey = key; stuck = false; }
    if (stuck) return fail(NO_ROOM);
    if ((ball && !ball.canFold) || ctx.farRefused()) return !!noRoom();
    const names = programsOf(kind, ball);
    made = haveAll(names);
    // (one that the card refuses a ball is no loss to a wallpaper, whose own are still being made)
    if (!made) return programs.failed(names) ? !!noRoom() : fail('');
    // (the ball's own passes set the viewport themselves, and the engine's account of it is no longer so)
    if (ball) { ctx.setVp(0, 0); ball.fitPage(turn, domain, nozzle); ballHeld = ball; }
    ring.fit(ctx, turn, wrapOf(gl, domain), ball ? ball.sides() : { ink: ctx.DYE_RES, flow: ctx.SIM_RES });
    problem = '';
    // (the tables are baked once the film has run a while: under a slider the piece is another at every
    // step, the film starts again with each, and nothing is baked for a piece that is gone the next moment)
    if (!ring.hasRun()) return true;
    baked = (kind !== 'H' || ensureTables(ctx, turn, domain, pk)) && ensureMouths(ctx, turn, domain, key, ball);
    // (the programs are there, so what is missing is a picture the card would not give: it will not give it later)
    return baked || !!noRoom();
  }

  function setPartner(u, turn, domain, res, lut) {
    gl.uniform1i(u.uMode, KIND[domain.kind]);
    gl.uniform1i(u.uRes, res);
    gl.uniform1i(u.uLut, lut ? lut.attach(2) : 2);
    if (domain.kind === 'E') {
      const F = turn.flat;
      gl.uniform4f(u.uGM, F.M[0], F.M[1], F.M[2], F.M[3]);
      gl.uniform2f(u.uGT, F.t[0], F.t[1]);
      gl.uniform1i(u.uOpen, domain.rosette ? 1 : 0);
    }
  }
  /** How the piece lies in its own coordinates, for a program of the walk (fluid-walk-shaders.js, PIECE_GLSL). */
  function setPiece(ctx, u, domain, ball) {
    gl.uniform1i(u.uMode, KIND[domain.kind]);
    if (domain.kind === 'E') {
      const { inv, e1, e2 } = domain;
      if (u.uInv != null) gl.uniform4f(u.uInv, inv[0], inv[1], inv[2], inv[3]);
      if (u.uE1 != null) { gl.uniform2f(u.uE1, e1[0], e1[1]); gl.uniform2f(u.uE2, e2[0], e2[1]); }
    } else if (domain.kind === 'H') {
      const box = ctx.domainBox(domain);
      gl.uniform2f(u.uDomCenter, box.cx, box.cy);
      gl.uniform2f(u.uDomHalf, box.hx, box.hy);
    } else ball.setPage(u);
    if (u.uFrieze != null) gl.uniform1i(u.uFrieze, domain.frieze ? 1 : 0);
    if (u.uOpen != null) gl.uniform1i(u.uOpen, domain.rosette ? 1 : 0);
  }
  /** The mouths of the jets there are now, told to the card. Gives whether it had the room. */
  function ensureMouths(ctx, turn, domain, piece, ball) {
    if (mouths.isOf(jets, piece)) return true;
    const page = ball ? { B: ball.page.B, half: ball.page.half, G: turn.G, group: domain.group, p0: turn.p0 } : null, near = programFor('near', ball), home = ball ? programFor('home', ball) : null;
    const fitted = attempt(() => mouths.fit(ctx, { jets, piece, domain, page, res: NEAR_RES, near, home, setPiece: (u) => setPiece(ctx, u, domain, ball) }));
    if (!fitted) return false;
    ring.relay(fitted.moved, mouths.laidAfter); shownOk = false;
    return true;
  }
  /** What the walk is told: the piece, the time, and the tables of what the mouths lay after each of its pictures (none: there is no walk). On the units 9 to 13. Gives how many rows such a table has. */
  function setWalk(ctx, u, domain, ball, tables) {
    setPiece(ctx, u, domain, ball);
    if (!tables) return 0;
    gl.uniform1f(u.uStretch, ring.stretch());
    // (the least a spot is wide in the fluid's own ink: fluid-shaders-splat.js and fluid-sphere-step-shaders.js, minR)
    const { kind, e1, e2 } = domain, box = kind === 'H' ? ctx.domainBox(domain) : null;
    gl.uniform1f(u.uLeast, 0.85 * (kind === 'E' ? Math.max(Math.hypot(...e1), Math.hypot(...e2)) / ctx.DYE_RES : box ? (box.hx + box.hy) / ctx.DYE_RES : 1.6 / ball.inkSide()));
    return mouths.tell(u, 9, tables, kind === 'H' ? lutHome : null);
  }
  /** The film's flow at a moment: the pictures round it, on the units 3 to 6, and how far it is from the one to the other. */
  function setFlow(u, { b1, b2, w2 }, much) {
    const ua = ring.vel(b1.a).attach(3), ub = ring.vel(b1.b).attach(4);
    gl.uniform1i(u.uVA, ua); gl.uniform1i(u.uVB, ub);
    gl.uniform1i(u.uVA2, b2 ? ring.vel(b2.a).attach(5) : ua); gl.uniform1i(u.uVB2, b2 ? ring.vel(b2.b).attach(6) : ub);
    gl.uniform2f(u.uMix, clamp01(b1.mix), b2 ? clamp01(b2.mix) : 0);
    gl.uniform1f(u.uW2, w2);
    gl.uniform1f(u.uGain, much);
  }

  function fitWind(ctx, wrap) {
    const res = ctx.SIM_RES, vf = ctx.velFmt, dims = `${res}|${vf.internal}|${vf.type}|${wrap}`;
    if (windFbo && dims === windDims) return true;
    freeTargets(gl, [windFbo]);
    windFbo = pictureOf(res, vf.internal, vf.format, vf.type, wrap);
    windDims = windFbo ? dims : '';
    return !!windFbo;
  }
  /** The wind of this step, or null while there is no film of its moment. */
  function blow(ctx, turn, domain, keeps, ball) {
    if (!baked) return null;
    const now = ring.at(turn, clock, FLOW_AHEAD);
    // (in the first period the ring has some of the mirrored moments and not others: what the film brings comes in anew by degrees after each gap)
    if (!now) { if (ring.comesRound()) misses++; share = 0; return null; }
    if (keeps) { share = Math.min(1, share + (share > 0 ? clamp01(clock - sharedAt) : 1 / 60) / TURN_SOLVE.ramp); sharedAt = clock; }
    const p = programFor('wind', ball), { u } = p, much = share * clamp01(band.flow), SIM = ctx.SIM_RES;
    if (ball) return ball.wind(p, () => setFlow(u, now, much)) || noRoom();
    if (!fitWind(ctx, wrapOf(gl, domain))) return noRoom();
    gl.useProgram(p.prog);
    setPartner(u, turn, domain, SIM, domain.kind === 'H' ? lutSim : null);
    gl.uniform1i(u.uVelocity, ctx.velFbo.read.attach(0));
    setFlow(u, now, much);
    if (domain.kind === 'E') { const { A } = turn.flat; gl.uniform4f(u.uGA, A[0], A[1], A[2], A[3]); }
    ctx.blit(windFbo.fbo, SIM, SIM);
    return windFbo;
  }
  function wind(ctx, turn, domain, keeps, far) {
    if (!ready(ctx, turn, domain) || !far || !films) return null;
    const ball = ballOf(ctx, domain), from = ball ? ball.source() : { vel: ctx.velFbo.read }, shot = programFor('shot', ball);
    if (keeps && !ring.keepFlow(ctx, shot, from, clock, wrapOf(gl, domain))) return noRoom();
    const out = blow(ctx, turn, domain, keeps, ball);
    if (!keeps || stuck) return out;
    // (the ball's wind is drawn by its own passes, which set the viewport: what stood in the engine's account of it is no longer so)
    if (ball) ctx.setVp(0, 0);
    ring.keepWind(ctx, shot, out || from.vel, from.aim);
    return out;
  }

  /** The ink of the newest picture is made, by the walk from the one before. Where there is no room for that all of the film is given back. */
  function growInk(ctx, domain) {
    const ball = ballOf(ctx, domain), from = ball ? ball.source() : { ink: ctx.dyeFbo.read, aim() {} };
    const programs = { shot: programFor('shot', ball), grow: programFor('grow', ball), keep: programFor('keep', ball) };
    const done = ring.growInk(ctx, programs, from.ink, wrapOf(gl, domain), from.aim, (u, tables) => setWalk(ctx, u, domain, ball, tables), mouths.laidAfter);
    return done || !!noRoom();
  }
  function inkStep(ctx, turn, domain, keeps) {
    serial++;
    const drew = ctx.brushQueued !== brushes; brushes = ctx.brushQueued;
    if (!on || !made || !baked || stuck || !films || !turn || !keeps) return;
    if (drew) ring.stroke();
    // (a picture that the next step takes again needs no ink: the walk goes to the one before it)
    if (!ring.stays()) return;
    if (ballOf(ctx, domain)) ctx.setVp(0, 0);
    growInk(ctx, domain);
  }

  // ---- a frame

  /**
   * The film's layer, of the ink's kind. It is as large as the table, which is baked in a step at the ink's own size. A frame that gives the ink
   * another grid (fluid-gl-frame.js, fitGrids) comes between two steps, so for one picture the table's is the size from before, and it
   * is read cell by cell: a layer of the ink's new size stood beside a table of the old one, and the half that
   * runs backwards was a flat colour or the wrong place, for one picture, at each zoom in and each zoom out (the pops
   * named "dye-res" on `*642`, Tue 22 Dec 2026). What shows the layer reads it by its place, whatever its size.
   */
  function ensureLayer(ctx, domain) {
    const { kind } = domain, df = ctx.dyeFmt, res = kind === 'H' ? lutDye.w : kind === 'S' ? ring.stats().inkRes : ctx.DYE_RES, wrap = wrapOf(gl, domain), dims = df ? `${res}|${df.internal}|${df.type}|${wrap}` : '';
    if (!df) return false;
    if (layerFbo && dims === layerDims) return true;
    freeTargets(gl, [layerFbo]); shownOk = false;
    layerFbo = pictureOf(res, df.internal, df.format, df.type, wrap);
    layerDims = layerFbo ? dims : '';
    return !!layerFbo;
  }

  const hueBuf = new Float32Array(16);
  /** The film's ink at the clock's time, by the walk to the picture before it, carried over and turned, and its colours with it. */
  function drawLayer(ctx, turn, domain, ball, { b1, b2, w2 }) {
    const { prog, u } = programs.get('layer'), res = layerFbo.w;
    gl.useProgram(prog);
    const rows = setWalk(ctx, u, domain, ball, [b1, b2].filter(Boolean).map((b) => ring.laid(b.a)));
    setPartner(u, turn, domain, res, domain.kind === 'H' ? lutDye : null);
    const ia = ring.ink(b1.a).attach(3), va = ring.wind(b1.a).attach(4), vb = ring.wind(b1.b).attach(5), drawn = ring.drawn(b1.b);
    gl.uniform1i(u.uIA, ia); gl.uniform1i(u.uVA, va); gl.uniform1i(u.uVB, vb);
    gl.uniform1i(u.uIA2, b2 ? ring.ink(b2.a).attach(6) : ia); gl.uniform1i(u.uVA2, b2 ? ring.wind(b2.a).attach(7) : va); gl.uniform1i(u.uVB2, b2 ? ring.wind(b2.b).attach(8) : vb);
    gl.uniform1i(u.uIB, drawn ? ring.ink(b1.b).attach(14) : ia); gl.uniform1i(u.uDrawn, drawn ? 1 : 0);
    gl.uniform3f(u.uT1, ...ring.way(b1));
    gl.uniform3f(u.uT2, ...(b2 ? ring.way(b2) : [1, 0, 1]));
    gl.uniform1f(u.uW2, w2);
    gl.uniform1i(u.uRow2, rows);
    const hues = Array.isArray(turn.hues) ? turn.hues : null, hn = hues ? Math.min(8, hues.length) : 0;
    gl.uniform1i(u.uHueN, hn);
    if (hn && u.uHue != null) {
      hueBuf.fill(0);
      for (let i = 0; i < hn; i++) { hueBuf[2 * i] = hues[i][0]; hueBuf[2 * i + 1] = hues[i][1]; }
      gl.uniform2fv(u.uHue, hueBuf);
    }
    ctx.blit(layerFbo.fbo, res, res);
    shownOk = true;
    shown++;
  }
  /** The layer made for this frame, where the one there is is of an earlier moment. Gives whether there is one. */
  function freshLayer(ctx, turn, domain, ball) {
    // (once for each step of the fluid; on the ball, whose steps may be held back while the jets go on, once for each time of the clock)
    const moment = ball ? clock : serial;
    if (shownOk && shownOf === moment && layerFbo) return true;
    shownOk = false;
    const now = ring.at(turn, clock, undefined, true);
    if (!now) { misses++; return false; }
    if (!ensureLayer(ctx, domain)) return !!noRoom();
    if (ball) ctx.setVp(0, 0);
    drawLayer(ctx, turn, domain, ball, now);
    shownOf = moment;
    return true;
  }

  const strong = [null, null];
  let strongDims = '';
  /** How strong the two inks are round about: a small picture of their squares, spread twice. `src`: the fluid's own, on the ball its cube. */
  function measureStrong(ctx, domain, ball, src) {
    const wrap = wrapOf(gl, domain), copies = domain.tc.N * (domain.kind === 'E' ? domain.syms?.length || 1 : 1), vf = ctx.velFmt;
    const res = Math.max(STRONG.least, Math.min(STRONG.most, Math.round(STRONG.copy * Math.sqrt(copies)))), dims = `${res}|${vf.internal}|${vf.type}|${wrap}`;
    if (dims !== strongDims) {
      freeTargets(gl, strong);
      strong[0] = pictureOf(res, vf.internal, vf.format, vf.type, wrap);
      strong[1] = strong[0] && pictureOf(res, vf.internal, vf.format, vf.type, wrap);
      strongDims = strong[1] ? dims : '';
    }
    if (!strongDims) return false;
    const { prog, u } = programFor('strong', ball);
    gl.useProgram(prog);
    ball?.setPage(u);
    gl.uniform1i(u.uRes, res);
    gl.uniform1i(u.uSrc, src.attach(0));
    gl.uniform1i(u.uLayer, layerFbo.attach(1));
    const pass = (to, was, spread) => { gl.uniform1i(u.uWas, was.attach(2)); gl.uniform1i(u.uSpread, spread); ctx.blit(to.fbo, res, res); };
    pass(strong[0], strong[1], 0);
    pass(strong[1], strong[0], 1);
    pass(strong[0], strong[1], 1);
    return true;
  }

  function setMeeting(u, unit, much) {
    gl.uniform1i(u.uLayer, layerFbo.attach(unit));
    gl.uniform1i(u.uStrong, strong[0].attach(unit + 1));
    gl.uniform1f(u.uGain, much);
  }
  /** The picture of a flat or a hyperbolic piece where the fluid's own ink `src` meets the film's, as large as the ink. */
  function overPiece(ctx, src, much) {
    const { prog, u } = programs.get('show'), out = ctx.dyeTmpFbo, DYE = ctx.DYE_RES;
    gl.useProgram(prog);
    gl.uniform1i(u.uSrc, src.attach(0));
    setMeeting(u, 1, much);
    gl.uniform1i(u.uRes, DYE);
    ctx.blit(out.fbo, DYE, DYE);
    return out;
  }

  let cube = null, cubeOf = '';
  /** The ball's cube of the same. While nothing that it is made of is another it is that of the frame before: a print that stands, under a hand that turns the view. */
  function overBall(ctx, domain, ball, much) {
    const of = `${ball.stands()}|${shown}|${much}`;
    if (cube && of === cubeOf) return cube;
    if (!measureStrong(ctx, domain, ball, ball.source().ink)) return noRoom();
    const p = programFor('show', ball), { u } = p;
    cube = ball.show(p, () => setMeeting(u, 1, much));
    cubeOf = of;
    ctx.setVp(0, 0);
    return cube;
  }

  /**
   * Before a frame is drawn: the layer at the clock's time, and the picture of the piece with it. The same picture is
   * given again where nothing has stepped since (a frame of a stopped print, under a hand that moves the view).
   */
  function show(ctx, turn, domain, src) {
    layerOut.layer = null;
    const much = clamp01(band.ink) * gain, ball = ballOf(ctx, domain);
    if (!turn || !domain || !on || !baked || stuck || !(much > 0) || keyOf(turn, pieceKey(ctx, domain)) !== filmKey) return notShown();
    if (!ball && !(src && ctx.dyeTmpFbo && (domain.kind !== 'H' || lutDye))) return notShown();
    if (!freshLayer(ctx, turn, domain, ball)) return null;
    // (the picture: on a flat or a hyperbolic piece at every frame, on the ball where something is another; on the scratch
    // picture of the ink's step, which nothing reads between two steps. So nothing of the film's ink can reach the fluid's.)
    if (!ball && !measureStrong(ctx, domain, null, src)) return noRoom();
    const out = ball ? overBall(ctx, domain, ball, much) : overPiece(ctx, src, much);
    if (!out) return null;
    layerOut.layer = layerFbo; layerOut.strong = strong[0]; layerOut.res = layerFbo.w;
    layerOut.gain = much; layerOut.page = ball ? ball.page : null;
    return out;
  }

  // ---- letting go, and what it says

  /** The tables, the wind, the layer and its small pictures are gone from the card, or let go of. */
  function forgetPictures() {
    lutSim = lutDye = lutHome = windFbo = layerFbo = strong[0] = strong[1] = cube = null;
    lutKey = lutDims = windDims = layerDims = strongDims = cubeOf = '';
    shownOk = baked = false;
  }
  /** Every picture of the film, given back. */
  function letGo() {
    ring.drop();
    freeTargets(gl, [lutSim, lutDye, lutHome, windFbo, layerFbo, ...strong]);
    mouths.drop();
    if (ballHeld) { ballHeld.letGo(); ballHeld = null; }
    forgetPictures();
  }
  const bytes = () => ring.bytes() + (ballHeld ? ballHeld.bytes() : 0) + (windFbo ? 4 * windFbo.w * windFbo.h : 0) + (layerFbo ? 8 * layerFbo.w * layerFbo.h : 0)
    + (strong[0] ? 8 * strong[0].w * strong[0].h : 0) + (lutSim ? 32 * lutSim.w * lutSim.h + 8 * lutDye.w * lutDye.h : 0) + mouths.bytes();

  return {
    wind, ink: inkStep, show,
    layer: () => (layerOut.layer ? layerOut : null),
    setFilms(k) { if (films && !k) ring.forget(); films = k; },
    setClock(t) { if (Number.isFinite(t)) { if (t < clock - 1e-6) ring.forget(); clock = t; } },
    setGain(k) { gain = clamp01(Number(k) || 0); },
    setNozzle(r) { nozzle = r > 0 ? r : 0; },
    setJets(set) { jets = set?.jets ? set : NO_JETS; },
    setBand({ ink, flow } = {}) { if (Number.isFinite(ink)) band.ink = ink; if (Number.isFinite(flow)) band.flow = flow; shownOk = false; return { ...band }; },
    made: () => made,
    /** Whether the card is still making what the film is drawn with, all of which is asked for by this. (Not where it has refused one: there is nothing to wait for.) */
    isAwaited(ctx, turn, domain) {
      const ball = ballOf(ctx, domain);
      if (domain.kind === 'S' && !ball) return true;
      const names = programsOf(domain.kind, ball), all = haveAll(names);
      return !ctx.farRefused() && (ctx.farAwaited() || (!all && !programs.failed(names)));
    },
    isStuck: (ctx, turn, domain) => stuck && !!turn && keyOf(turn, pieceKey(ctx, domain)) === filmKey,
    dispose() { letGo(); programs.forget(); filmKey = ''; stuck = made = false; },
    /** The card's context is gone, and all of the film with it. */
    lost() { ring.lost(); mouths.lost(); ballHeld = null; forgetPictures(); programs.forget(); filmKey = ''; stuck = made = false; },
    stats() {
      const { full, ...of } = ring.stats();
      return { on, ready: on && !problem && baked && full, ...of, bytes: bytes(), gain, clock, lag: on ? turnLag(clock, own.at * own.part, own.period) : 0, wind: share, shown, bakes, misses, problem, stuck };
    },
  };
}
