// fluid-turn-gl.js — the film run backwards ("Time + Color" with a time reversal), on the fluid's own grid.
//
// Half of the copies of the surface's piece have a value that turns time round (tc-kernel.js, tcTurnOf; tc-turn.js
// has what is asked and why a fluid cannot do it). The fluid is one fluid that runs forwards, everywhere, and nothing
// of the film is ever laid into its ink. What is asked of a copy that runs backwards,
//
//     ink(y, s)   =  σ(ρ) · ink(ρ⁻¹ y, τ(ρ) − s)
//     flow(y, s)  =  − dρ · flow(ρ⁻¹ y, τ(ρ) − s)
//
// with ρ one symmetry that turns time round, is kept by the picture: the film of the fluid, carried over by ρ and run
// backwards, is a second exposure of the same fluid. Each side shows its own ink whole and the other's under it, less
// of the other's with the way in from the seam between the two (tc-turn.js, "The seam"; fluid-shaders-common.js,
// turnOver). For that:
//
//   a mark       for each place of the grid, whose side it is on (0 the fluid's, 1 the film's, a half on the seam) and
//                how much of the other side's ink it still shows: a walk over the walls of the surface's own piece,
//                each wall with whether the symmetry across it turns time round (tcTurnSide is the same walk), and
//                then the distance to the seam from where the walk ends (turnSeams: the seam's sides, in a small
//                picture of numbers)
//   a ring       one period and a little of the fluid, a picture of its ink and one of its flow TURN_SHOTS times a
//                period. The newest picture is always the fluid as it is now.
//   the partner  ρ⁻¹ y in the grid's own coordinates: on a flat piece a shuffle of it; on the hyperbolic plane a table,
//                baked once for a piece, as the hand's own are (fluid-hold-gl.js); on the ball none is asked for, below
//   in a step    the flow of the copies that run backwards is set to the film's, turned and against itself, before
//                the fluid is kept from thinning or thickening, so that the copies that run forwards feel it across
//                the walls; and at the step's end a picture of the fluid is kept for the ring.
//   in a frame   the film's ink at the clock's time is made as a picture of its own (the layer), and the picture of
//                the piece that is shown is the two, each over the other by the mark. A zoom window lays its own fine
//                ink and the same layer over each other by the same mark (fluid-zoom-gl.js, fluid-hyp-zoom-gl.js,
//                fluid-sphere-zoom-gl.js). Each shown picture is drawn on the scratch picture the ink's step keeps, so it
//                takes no memory.
//
// The ball's fluid is on the six faces of a cube. The film's pictures there are of one page: the piece that costs nothing,
// in an even map of its own (tc-turn.js, "The page"), and the ring's are taken at the partners' places, so that a place of
// the page and its partner are the same place of the ring. The mark, the ring and the layer are flat pictures as elsewhere;
// fluid-sphere-turn.js has the page and the passes that read or write the cubes.
//
// Between two kept pictures the ink is carried along the film's own flow from each of them (two short steps each), and
// the two are faded into one another: a plain fade of pictures a sixth of a second apart would show every thread of
// ink twice. At a nozzle, where ink comes out on the spot, they are faded as they stand (fluid-turn-shaders.js, film).
//
// Until Sun 20 Dec 2026 the film's ink was laid into the fluid's own in the copies that run backwards. The flow then
// carried it across the walls into the copies that run forwards, where it was filmed again, turned and recoloured
// again, and never left: a well on such a wall drew stripes round itself, laid again in every period a little further
// along (his screenshots of that day). And the mark was a yes or a no for each cell of the grid: a wall was a stair
// of cells, and the two sides met as they were, which is a cut wherever the fluid at the wall is not the same before
// and after the turn's own moment.

import { setTexParams } from './gl-utils.js';
import { toColMajor3, I3, det3, clamp01 } from './gl-math.js';
import { TURN_MAX_WALLS, TURN_SEAM_MAX, turnEvery, turnSlots, turnNeed, turnTimes, turnBracket, turnSeams, turnZone, turnReach } from './tc-turn.js';
import { TURN_FLAT } from './fluid-turn-shaders.js';
import { setTablePiece, setTableMotion } from './fluid-hold-gl.js';
import { freeTargets, waitedPrograms } from './fluid-kept-gl.js';

/** The ink's pictures together may take this much of the card's memory (bytes): on a touch device, and elsewhere. */
const INK_BUDGET_TOUCH = 48e6, INK_BUDGET = 120e6;
/** A picture of the flow is at most this many cells a side. */
const VEL_RES_MAX = 256;
/** A step asks for the film's flow at its own end, when the newest picture is a whole step old: up to a twelfth of a second. (In a frame the newest is of that moment: tc-turn.js, TURN_AHEAD.) */
const FLOW_AHEAD = 0.1;
/**
 * `edge`: the film's flow is all there is where the mark has reached it (the mark is a half at the seam: the fluid's
 * own side of the seam takes none of the film's flow). `flow` and `ink`: how much of the film's flow is laid and how
 * much of its ink is shown (1: all of it). `zone`: how far from the seam the two sides turn over, in the piece's own
 * measure (-1: as the nozzles' size has it, tc-turn.js TURN_ZONE; 0: a hard mark). `reach`: how far from the seam the
 * other side's ink is still shown (-1: as a copy's depth has it, TURN_REACH; 0: not at all). They are for a look at
 * what each brings to a picture (`orbiflow.jetsTurn({ band: { ink: 0 } })`), and nothing in the page sets them.
 */
const BAND = { edge: 0.9, flow: 1, ink: 1, zone: -1, reach: -1 };
/** The kinds of piece, as the mark's program and the layer's know them (uKind, uMode). */
const KIND = { H: 0, E: 1, S: 2 };
/** What is said where the card has no room for the film's pictures, or cannot make one of its programs. */
const NO_ROOM = 'This device has no room to run the fluid backwards.';

/** How many cells a side a picture of the ink has, for a grid of `dye` cells: as many, within the memory it may take. */
export function turnInkRes(dye, slots, touch) {
  const most = Math.floor(Math.sqrt((touch ? INK_BUDGET_TOUCH : INK_BUDGET) / (4 * Math.max(1, slots))) / 64) * 64;
  return Math.max(128, Math.min(dye, most));
}

/**
 * The ring: one period and a little of the fluid, a picture of its ink and one of its flow each. The newest picture is
 * always the fluid as it is now; it stays where a sixth of a second has gone by since the last that stayed. `forgotten()`
 * is told when the film starts again. It holds the pictures of one film: on the ball every group has a page of its own
 * size, and those of the last assignment would stand beside this one's.
 */
function createRing({ gl, createFbo, forgotten }) {
  let ink = [], vel = [], times = new Float64Array(2), key = '';
  let newest = -1, count = 0, stays = true, lastStayed = -1e9, slots = 0, every = 1, need = Infinity;
  let inkRes = 0, velRes = 0, shots = 0;

  function forget() { newest = -1; count = 0; stays = true; lastStayed = -1e9; forgotten(); }
  function letGo() { ink = []; vel = []; key = ''; inkRes = velRes = 0; }
  function drop() { freeTargets(gl, ink); freeTargets(gl, vel); letGo(); forget(); }
  const covered = () => (count > 1 ? times[newest] - times[(newest - count + 1 + 2 * slots) % slots] : 0);
  /** How many of a list's pictures there are, counted with no list made for it: the page asks in every step of a film. */
  function made(list) { let n = 0; for (const f of list) if (f) n++; return n; }

  /** A place in the ring, made when its first picture is kept. */
  function place(ctx, i, wraps) {
    const wrap = wraps ? gl.REPEAT : gl.CLAMP_TO_EDGE, vf = ctx.velFmt;
    try {
      ink[i] ||= createFbo(inkRes, inkRes, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR, wrap);
      vel[i] ||= createFbo(velRes, velRes, vf.internal, vf.format, vf.type, vf.filter || gl.LINEAR, wrap);
    } catch { return false; }
    return !!(ink[i] && vel[i]);
  }

  return {
    forget, drop,
    /** Whether there is a film at all, and whether it has run a while. */
    begun: () => count > 0,
    hasRun: () => count >= 3,

    /**
     * Its pictures have the size that suits the fluid's grids (`sides`: of the ink's and of the flow's) as they are when a
     * film begins; a film that is running keeps its pictures where the engine changes its grids under it (the pictures
     * are read between their own cells, whatever the grid's).
     */
    fit(ctx, turn, wraps, sides) {
      const n = turnSlots(turn.period), vf = ctx.velFmt, now = `${n}|${wraps}|${vf.internal}|${vf.type}`;
      const wantInk = turnInkRes(sides.ink, n, !!(ctx.dev && ctx.dev.isTouch)), wantVel = Math.min(sides.flow, VEL_RES_MAX);
      if (now === key && (count > 0 || (wantInk === inkRes && wantVel === velRes))) return;
      drop();
      ink = Array(n).fill(null);
      vel = Array(n).fill(null);
      times = new Float64Array(n);
      slots = n; inkRes = wantInk; velRes = wantVel; key = now;
      every = turnEvery(turn.period); need = turnNeed(turn.period);
    },

    /**
     * The fluid as it is now, kept by the program `shot`: the pictures `from` has of its ink and of its flow (`aim(u)`: what
     * the program is told besides). Gives whether there is a picture for it.
     */
    keep(ctx, { prog, u }, from, clock, wraps) {
      if (count > 0 && clock - times[newest] > 4 * every) forget();                  // (a hole in the film: it starts again)
      let w = newest;
      if (count === 0 || (stays && clock - times[newest] > 1e-6)) { w = (newest + 1) % slots; count = Math.min(slots, count + 1); }
      if (!place(ctx, w, wraps)) return false;
      gl.useProgram(prog);
      from.aim?.(u);
      gl.uniform1i(u.uSrc, from.ink.attach(0));
      gl.uniform1i(u.uRes, inkRes);
      gl.uniform1f(u.uEnc, 1);
      ctx.blit(ink[w].fbo, inkRes, inkRes);
      gl.uniform1i(u.uSrc, from.vel.attach(0));
      gl.uniform1i(u.uRes, velRes);
      gl.uniform1f(u.uEnc, 0);
      ctx.blit(vel[w].fbo, velRes, velRes);
      times[w] = clock; newest = w;
      stays = count === 1 || clock - lastStayed >= every - 1e-6;
      if (stays) lastStayed = clock;
      shots++;
      return true;
    },

    /** What the film shows at the clock's time: the pictures round it, or null where the ring does not hold them yet. `ahead`: how far past the newest it may be asked. */
    at(turn, clock, ahead) {
      const t = turnTimes(clock, turn.at * turn.part, turn.period);
      const b1 = turnBracket(times, newest, count, t.at, ahead);
      if (!b1 || !ink[b1.a] || !ink[b1.b]) return null;
      const b2 = t.w2 > 0 ? turnBracket(times, newest, count, t.at2, ahead) : null;
      if (t.w2 > 0 && (!b2 || !ink[b2.a] || !ink[b2.b])) return null;
      return { b1, b2, w2: b2 ? t.w2 : 0 };
    },
    ink: (i) => ink[i],
    vel: (i) => vel[i],
    side: () => inkRes,

    lost() { letGo(); forget(); },
    bytes: () => 4 * inkRes * inkRes * made(ink) + 4 * velRes * velRes * made(vel),
    stats: () => ({ covered: covered(), full: covered() >= need, need: Number.isFinite(need) ? need : 0, kept: count, slots, inkRes, velRes, shots }),
  };
}

/**
 * The film run backwards. deps: { gl, program(name), createFbo(w, h, internal, format, type, filter, wrap) }; `program`
 * gives one of TURN_PROGRAMS or the hand's 'table', or null while the card is still making it: nothing is shown
 * backwards until all are there, and the ring is kept from then on.
 *   flow(ctx, turn, domain)   in a step, before the fluid is kept from thinning: the flow of the copies that run
 *                             backwards. Gives whether it wrote the flow.
 *   ink(ctx, turn, domain)    at the end of a step: a picture of the fluid for the ring. Nothing is laid into the ink.
 *                             `turn`: tc-kernel.js's (tcTurnOf), with `hues` where it moves the colours (tc-turn.js), or null.
 *   show(ctx, turn, domain, src)   before a frame is drawn: the film's ink at the clock's time (the layer), and the
 *                             picture of the piece with it, of `src` (the fluid's own ink as it is shown; on the ball the
 *                             cube of it, and none is given). Gives that picture, or null where nothing of the film is
 *                             shown: the fluid's own is then the picture.
 *   layer()                   what a zoom window weighs its own ink with, after a show() that gave a picture:
 *                             { mark, layer, res, gain, flip, key, page } (the mark and the layer are pictures of the piece, on the
 *                             ball of its `page`, { cols, half }: fluid-sphere-turn.js), else null
 *   setClock(t)               the jets' clock at the end of the step (a clock that goes back starts the film again)
 *   setGain(k)                how much of the film is shown, 0 to 1 (0: the ring is kept and nothing is shown)
 *   setFlip(on)               the other half of the copies is the one that is shown backwards
 *   setNozzle(r)              the nozzles' radius, by which the zone at the seam is sized (tc-turn.js, turnZone)
 *   made()                    its programs are all there
 *   isStuck(ctx, turn, domain)   the card cannot do it on this piece, and nothing will change that (another piece is tried anew)
 *   stats()                   { on, ready, covered, need, kept, slots, inkRes, velRes, bytes, gain, flip, shown, shots, bakes, misses,
 *                               zone, reach, seam, depth, problem, stuck }
 */
export function createTurnGL({ gl, program, createFbo }) {
  const programs = waitedPrograms(program);
  let clock = 0, gain = 0, flip = 0, nozzle = 0, on = false, made = false, baked = false, stuck = false, problem = '', filmKey = '';
  let shown = 0, bakes = 0, misses = 0;
  const band = { ...BAND }, mat3 = new Float32Array(9);
  // (the film's layer: made once for each step of the fluid, at the size the mark and the table have)
  let layerFbo = null, showDims = '', serial = 0, shownOf = -1, shownOk = false;
  const layerOut = { mark: null, layer: null, res: 0, gain: 0, flip: 0, key: '', page: null };
  const ring = createRing({ gl, createFbo, forgotten() { serial++; shownOk = false; } });
  const fail = (why) => { problem = why; return false; };
  const noRoom = () => { letGo(); stuck = true; return fail(NO_ROOM); };
  const notShown = () => { shownOk = false; return null; };
  const attempt = (make) => { try { return make(); } catch { return null; } };
  /** A picture of the piece, read smoothly: past its sides a flat piece begins again, and a piece of the disc or a page ends. */
  const pictureOf = (res, internal, format, type, wraps) => attempt(() => createFbo(res, res, internal, format, type, gl.LINEAR, wraps ? gl.REPEAT : gl.CLAMP_TO_EDGE));

  /** What of the fluid's piece the film, the mark and the table are of. (On the ball a page, whose margin goes by the nozzles' size.) */
  function pieceKey(ctx, domain) {
    if (domain.kind === 'S') return `S|${domain.key}|${nozzle.toFixed(5)}`;
    if (domain.kind === 'E') return `E|${domain.e1[0]},${domain.e1[1]}|${domain.e2[0]},${domain.e2[1]}`;
    const box = ctx.domainBox(domain), walls = Array.isArray(domain.walls) ? domain.walls.length : 0;
    return `H|${box.cx}|${box.cy}|${box.hx}|${box.hy}|${walls}|${ctx.inradiusCosh}`;
  }
  /** What a film is of, on a piece by its key: another word, another film. */
  const keyOf = (turn, piece) => `${turn.key}|${piece}|${flip}`;
  /** The ball's own side of the film (fluid-sphere-turn.js), or null on another kind of piece, and until the ball's engine is there. */
  const ballOf = (ctx, domain) => (domain?.kind === 'S' ? ctx.sphereGL?.film || null : null);
  /** The program for a part of the film (TURN_FLAT has the parts), or null while the card is making it. */
  const programFor = (part, ball) => programs.get(ball ? ball.programs()[part] : part);

  // ---- the mark: how much of the film each place shows (TURN_MASK_FS)

  let mask = null, maskKey = '', maskRes = 0, maskWraps = null, seamTex = null, zone = 0, reach = 0, seamN = 0, depth = 0;
  const wallW = new Float32Array(4 * TURN_MAX_WALLS), wallG0 = new Float32Array(4 * TURN_MAX_WALLS), wallG1 = new Float32Array(4 * TURN_MAX_WALLS);
  const seamNone = new Float32Array(12 * TURN_SEAM_MAX);

  /** The seam's sides as a picture of numbers, three cells a side (tc-turn.js, turnSeams): made once, written at each bake. */
  function seamPicture(data) {
    try {
      const fresh = !seamTex;
      if (fresh) seamTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, seamTex);
      if (fresh) setTexParams(gl, gl.TEXTURE_2D, gl.NEAREST, gl.NEAREST, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 3, TURN_SEAM_MAX, 0, gl.RGBA, gl.FLOAT, data);
      gl.bindTexture(gl.TEXTURE_2D, null);
    } catch { seamTex = null; }
    return !!seamTex;
  }

  /** The seam: first how deep a copy is, by which the zone and the reach are held, then the sides within the reach (a few milliseconds at most). */
  function measureSeam(turn) {
    const s0 = turnSeams(turn, 0);
    depth = s0 ? s0.depth : 0;
    zone = !s0 ? 0 : band.zone >= 0 ? band.zone : turnZone(s0, nozzle);
    reach = !s0 ? 0 : band.reach >= 0 ? band.reach : turnReach(s0, zone);
    const seams = zone > 0 || reach > 0 ? turnSeams(turn, Math.max(zone, reach)) : null;
    seamN = seams ? seams.n : 0;
    if (!seamPicture(seams ? seams.data : seamNone)) { seamN = 0; zone = 0; reach = 0; }
  }

  /** The walls of the surface's own piece, for the walk over them. Gives how many. */
  function packWalls({ walls, kind }) {
    const n = Math.min(TURN_MAX_WALLS, walls.length);
    wallW.fill(0); wallG0.fill(0); wallG1.fill(0);
    for (let i = 0; i < n; i++) {
      const wl = walls[i], g = wl.gInv, o = 4 * i;
      wallW[o] = wl.w[0]; wallW[o + 1] = wl.w[1]; wallW[o + 2] = wl.w[2]; wallW[o + 3] = wl.r ? 1 : 0;
      wallG0[o] = g[0]; wallG0[o + 1] = g[1]; wallG0[o + 2] = g[2]; wallG0[o + 3] = kind === 'S' ? Math.sign(det3(g)) : 0;
      wallG1[o] = g[3]; wallG1[o + 1] = g[4]; wallG1[o + 2] = g[5];
    }
    return n;
  }

  /** Baked when the piece, the assignment, the grid or the zone is another. On the ball it is as large as the ring's pictures of the page. */
  function ensureMask(ctx, turn, domain, pk, ball) {
    const wraps = domain.kind === 'E', res = ball ? ring.side() : ctx.DYE_RES, key = `${turn.key}|${pk}|${res}|${nozzle.toFixed(5)}|${band.zone}|${band.reach}`;
    if (mask && key === maskKey) return true;
    const p = programFor('mask', ball);
    if (!p) return false;
    if (!mask || maskRes !== res || maskWraps !== wraps) {
      freeTargets(gl, [mask]);
      mask = pictureOf(res, gl.RG8, gl.RG, gl.UNSIGNED_BYTE, wraps);
      if (!mask) return false;
      maskRes = res; maskWraps = wraps;
    }
    measureSeam(turn);
    const { u } = p, n = packWalls(turn);
    gl.useProgram(p.prog);
    gl.uniform1i(u.uKind, KIND[domain.kind]);
    gl.uniform1i(u.uRes, res);
    gl.uniform1i(u.uWalls, n);
    gl.uniform4fv(u.uTW, wallW); gl.uniform4fv(u.uTG0, wallG0); gl.uniform4fv(u.uTG1, wallG1);
    gl.uniform3f(u.uP0, turn.p0[0], turn.p0[1], turn.p0[2] === undefined ? 1 : turn.p0[2]);
    gl.uniform1i(u.uSeamN, seamN);
    gl.uniform1f(u.uZone, seamN > 0 ? zone : 0);
    gl.uniform1f(u.uReach, seamN > 0 ? reach : 0);
    gl.activeTexture(gl.TEXTURE0 + 3);
    gl.bindTexture(gl.TEXTURE_2D, seamTex);
    gl.uniform1i(u.uSeam, 3);
    if (ball) ball.setPage(u);
    else if (wraps) {
      const L = turn.lat;
      gl.uniform1f(u.uMid, domain.frieze ? 0.5 : 0);
      gl.uniform1f(u.uRim, domain.rosette ? 0.5 * domain.rosette.rim : 0);
      gl.uniform2f(u.uE1, domain.e1[0], domain.e1[1]);
      gl.uniform2f(u.uE2, domain.e2[0], domain.e2[1]);
      gl.uniform4f(u.uLatE, L.e1[0], L.e1[1], L.e2[0], L.e2[1]);
      gl.uniform4f(u.uLatInv, L.inv[0], L.inv[1], L.inv[2], L.inv[3]);
      gl.uniform2f(u.uLatR, L.ra, L.rb);
    } else {
      setBox(ctx, u, domain);
      gl.uniformMatrix3fv(u.uPre, false, toColMajor3(turn.pre || I3, mat3));
    }
    ctx.blit(mask.fbo, res, res);
    gl.activeTexture(gl.TEXTURE0 + 3);
    gl.bindTexture(gl.TEXTURE_2D, null);
    maskKey = key; bakes++; shownOk = false;
    return true;
  }

  function setBox(ctx, u, domain) {
    const box = ctx.domainBox(domain);
    gl.uniform2f(u.uDomCenter, box.cx, box.cy);
    gl.uniform2f(u.uDomHalf, box.hx, box.hy);
  }

  // ---- the partner's place on the hyperbolic plane

  let lutSim = null, lutDye = null, lutKey = '', lutDims = '';

  /**
   * The hyperbolic plane: where ρ⁻¹ takes each place of the two grids, brought home into the fluid's piece, and how
   * the flow is turned on the way (the hand's own table program, here for every place of the grid: the places beside
   * the piece are given their film as the piece's own are).
   */
  function ensureTables(ctx, turn, domain, pk) {
    const SIM = ctx.SIM_RES, DYE = ctx.DYE_RES, fs = ctx.lutFmt, fd = ctx.displayUvFmt || ctx.lutFmt;
    const walls = Array.isArray(domain.walls) ? domain.walls.length : 0;
    if (!fs || !fd || !walls) return false;
    const dims = `${SIM}|${DYE}|${fs.internal}|${fd.internal}`, key = `${turn.key}|${pk}|${dims}`;
    if (lutSim && lutDye && key === lutKey) return true;
    const p = programs.get('table');
    if (!p) return false;
    if (!lutSim || !lutDye || dims !== lutDims) {
      freeTargets(gl, [lutSim, lutDye]);
      lutSim = attempt(() => createFbo(SIM, SIM, fs.internal, fs.format, fs.type, gl.NEAREST));
      lutDye = lutSim && attempt(() => createFbo(DYE, DYE, fd.internal, fd.format, fd.type, gl.NEAREST));
      if (!lutDye) { freeTargets(gl, [lutSim]); lutSim = null; return false; }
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
    lutKey = key; bakes++; shownOk = false;
    return true;
  }

  // ---- a step

  /** The programs that a film draws with on such a piece. */
  function programsOf(kind, ball) {
    const names = Object.values(ball ? ball.programs() : TURN_FLAT);
    if (kind === 'H') names.push('table');
    return names;
  }
  /** Whether they are there. Each is asked for, so that the card makes them side by side. */
  function haveAll(names) {
    let all = true;
    for (const name of names) if (!programs.get(name)) all = false;
    return all;
  }

  /** Whether the turn can be worked on this piece at all, and what it needs is there: programs, the ring, the mark, the tables. */
  function ready(ctx, turn, domain) {
    on = baked = false;
    if (!turn || !domain || !(turn.period > 0)) { if (ring.begun()) ring.forget(); filmKey = ''; problem = ''; stuck = false; return false; }
    const { kind } = domain, ball = ballOf(ctx, domain);
    on = true;
    if (kind === 'S' && !ball) return fail('');
    const pk = pieceKey(ctx, domain), key = keyOf(turn, pk);
    if (key !== filmKey) { ring.forget(); filmKey = key; stuck = false; }
    if (stuck) return fail(NO_ROOM);
    if (ball && !ball.canFold) return noRoom();
    const names = programsOf(kind, ball);
    made = haveAll(names);
    // (one that the card refuses a ball is no loss to a wallpaper, whose own are still being made)
    if (!made) return programs.failed(names) ? noRoom() : fail('');
    // (the ball's own passes set the viewport themselves, and the engine's account of it is no longer so)
    if (ball) { ctx.setVp(0, 0); ball.fitPage(turn, domain, nozzle); }
    ring.fit(ctx, turn, kind === 'E', ball ? ball.sides() : { ink: ctx.DYE_RES, flow: ctx.SIM_RES });
    problem = '';
    // (the mark and the tables are baked once the film has run a while: under a slider the piece is another at every
    // step, the film starts again with each, and nothing is baked for a piece that is gone the next moment)
    if (!ring.hasRun()) return true;
    baked = ensureMask(ctx, turn, domain, pk, ball) && (kind !== 'H' || ensureTables(ctx, turn, domain, pk));
    // (the programs are there, so what is missing is a picture the card would not give: it will not give it later)
    return baked || noRoom();
  }

  /** The mark, for a pass that weighs the film by it: how much of the film is there, and which side is the film's. */
  function setMark(u, unit, share) {
    gl.uniform1i(u.uMask, mask.attach(unit));
    gl.uniform1f(u.uGain, share);
    gl.uniform1f(u.uFlip, flip);
  }
  function setPlace(u, turn, domain, res, lut, share) {
    gl.uniform1i(u.uMode, KIND[domain.kind]);
    gl.uniform1i(u.uRes, res);
    setMark(u, 1, share);
    gl.uniform1i(u.uLut, lut ? lut.attach(2) : 1);
    if (domain.kind === 'E') {
      const F = turn.flat;
      gl.uniform4f(u.uGM, F.M[0], F.M[1], F.M[2], F.M[3]);
      gl.uniform2f(u.uGT, F.t[0], F.t[1]);
    }
    gl.uniform1f(u.uEdge, band.edge);
  }
  /** The film's flow at a moment: the pictures round it, on the units 3 to 6, and how far it is from the one to the other. */
  function setFlow(u, { b1, b2, w2 }) {
    const ua = ring.vel(b1.a).attach(3), ub = ring.vel(b1.b).attach(4);
    gl.uniform1i(u.uVA, ua); gl.uniform1i(u.uVB, ub);
    gl.uniform1i(u.uVA2, b2 ? ring.vel(b2.a).attach(5) : ua); gl.uniform1i(u.uVB2, b2 ? ring.vel(b2.b).attach(6) : ub);
    gl.uniform2f(u.uMix, clamp01(b1.mix), b2 ? clamp01(b2.mix) : 0);
    gl.uniform1f(u.uW2, w2);
  }

  /** The flow of the copies that run backwards, before the pressure. Gives whether it was written. */
  function flow(ctx, turn, domain) {
    if (!ready(ctx, turn, domain) || !baked || !(gain > 0)) return false;
    const now = ring.at(turn, clock, FLOW_AHEAD), ball = ballOf(ctx, domain), share = gain * clamp01(band.flow);
    if (!now) { misses++; return false; }
    const p = programFor('vel', ball), { u } = p, SIM = ctx.SIM_RES;
    if (ball) {
      ball.flow(p, () => { setMark(u, 1, share); gl.uniform1f(u.uEdge, band.edge); setFlow(u, now); });
      return true;
    }
    gl.useProgram(p.prog);
    setPlace(u, turn, domain, SIM, domain.kind === 'H' ? lutSim : null, share);
    gl.uniform1i(u.uVelocity, ctx.velFbo.read.attach(0));
    setFlow(u, now);
    if (domain.kind === 'E') { const A = turn.flat.A; gl.uniform4f(u.uGA, A[0], A[1], A[2], A[3]); }
    ctx.blit(ctx.velFbo.write.fbo, SIM, SIM);
    ctx.velFbo.swap();
    return true;
  }

  /** The end of a step: a picture of the fluid for the ring. Gives whether a film is there to be shown. */
  function inkStep(ctx, turn, domain) {
    serial++;
    if (!ready(ctx, turn, domain)) return false;
    const ball = ballOf(ctx, domain), from = ball ? ball.source() : { ink: ctx.dyeFbo.read, vel: ctx.velFbo.read };
    if (!ring.keep(ctx, programFor('shot', ball), from, clock, domain.kind === 'E')) noRoom();
    return baked && gain > 0;
  }

  // ---- a frame

  /**
   * The film's layer, of the ink's kind: the one picture the two exposures keep. It is as large as the mark and the
   * table, which are baked together in a step at the ink's own size. A frame that gives the ink another grid
   * (fluid-gl-frame.js, fitGrids) comes between two steps, so for one picture theirs is the size from before, and the
   * table is read cell by cell: a layer of the ink's new size stood beside a table of the old one, and the half that
   * runs backwards was a flat colour or the wrong place, for one picture, at each zoom in and each zoom out (the pops
   * named "dye-res" on `*642`, Tue 22 Dec 2026). What shows the layer reads it by its place, whatever its size.
   */
  function ensureLayer(ctx, wraps) {
    const df = ctx.dyeFmt, dims = df ? `${maskRes}|${df.internal}|${df.type}|${wraps}` : '';
    if (!df) return false;
    if (layerFbo && dims === showDims) return true;
    freeTargets(gl, [layerFbo]); shownOk = false;
    layerFbo = pictureOf(maskRes, df.internal, df.format, df.type, wraps);
    showDims = layerFbo ? dims : '';
    return !!showDims;
  }

  const hueBuf = new Float32Array(16);
  /** The film's ink at the clock's time, by the pictures round it, carried over and turned, and its colours with it. */
  function drawLayer(ctx, turn, domain, { b1, b2, w2 }) {
    const { prog, u } = programs.get('layer'), res = layerFbo.w;
    gl.useProgram(prog);
    setPlace(u, turn, domain, res, domain.kind === 'H' ? lutDye : null, gain);
    const ia = ring.ink(b1.a).attach(3), ib = ring.ink(b1.b).attach(4), va = ring.vel(b1.a).attach(5), vb = ring.vel(b1.b).attach(6);
    gl.uniform1i(u.uIA, ia); gl.uniform1i(u.uIB, ib); gl.uniform1i(u.uVA, va); gl.uniform1i(u.uVB, vb);
    gl.uniform1i(u.uIA2, b2 ? ring.ink(b2.a).attach(7) : ia); gl.uniform1i(u.uIB2, b2 ? ring.ink(b2.b).attach(8) : ib);
    gl.uniform1i(u.uVA2, b2 ? ring.vel(b2.a).attach(9) : va); gl.uniform1i(u.uVB2, b2 ? ring.vel(b2.b).attach(10) : vb);
    gl.uniform3f(u.uT1, b1.mix, b1.da, b1.db);
    if (b2) gl.uniform3f(u.uT2, b2.mix, b2.da, b2.db); else gl.uniform3f(u.uT2, 0, 0, 0);
    gl.uniform1f(u.uW2, w2);
    gl.uniform1f(u.uEnc, 1);
    if (domain.kind === 'E') {
      const { inv } = domain;
      gl.uniform4f(u.uInv, inv[0], inv[1], inv[2], inv[3]);
    } else if (domain.kind === 'H') setBox(ctx, u, domain);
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
    const now = ring.at(turn, clock);
    if (!now) { misses++; return false; }
    if (!ensureLayer(ctx, domain.kind === 'E')) return noRoom();
    if (ball) ctx.setVp(0, 0);
    drawLayer(ctx, turn, domain, now);
    shownOf = moment;
    return true;
  }

  /** The picture of a flat or a hyperbolic piece with the film in it, of the fluid's own ink `src`, as large as the ink. */
  function overPiece(ctx, src, share) {
    const { prog, u } = programs.get('show'), out = ctx.dyeTmpFbo, DYE = ctx.DYE_RES;
    gl.useProgram(prog);
    gl.uniform1i(u.uSrc, src.attach(0));
    gl.uniform1i(u.uLayer, layerFbo.attach(1));
    setMark(u, 2, share);
    gl.uniform1i(u.uRes, DYE);
    ctx.blit(out.fbo, DYE, DYE);
    return out;
  }

  let cube = null, cubeOf = '';
  /** The ball's cube with the film in it. While nothing that it is made of is another it is that of the frame before: a print that stands, under a hand that turns the view. */
  function overBall(ctx, ball, share) {
    const of = `${ball.stands()}|${shown}|${share}|${flip}|${maskKey}`;
    if (cube && of === cubeOf) return cube;
    const p = programFor('show', ball), { u } = p;
    cube = ball.show(p, () => { setMark(u, 1, share); gl.uniform1i(u.uLayer, layerFbo.attach(2)); });
    cubeOf = of;
    ctx.setVp(0, 0);
    return cube;
  }

  /**
   * Before a frame is drawn: the layer at the clock's time, and the picture of the piece with it. The same picture is
   * given again where nothing has stepped since (a frame of a stopped print, under a hand that moves the view).
   */
  function show(ctx, turn, domain, src) {
    layerOut.mark = null;
    const share = clamp01(band.ink) * gain, ball = ballOf(ctx, domain);
    if (!turn || !domain || !on || !baked || !mask || stuck || !(share > 0) || keyOf(turn, pieceKey(ctx, domain)) !== filmKey) return notShown();
    if (!ball && !(src && ctx.dyeTmpFbo && (domain.kind !== 'H' || lutDye))) return notShown();
    if (!freshLayer(ctx, turn, domain, ball)) return null;
    // (the picture: on a flat or a hyperbolic piece at every frame, on the ball where something is another; on the scratch
    // picture of the ink's step, which nothing reads between two steps. So the two exposures hold no picture of their
    // own but the layer, and nothing of the film can reach the fluid.)
    const out = ball ? overBall(ctx, ball, share) : overPiece(ctx, src, share);
    layerOut.mark = mask; layerOut.layer = layerFbo; layerOut.res = layerFbo.w;
    layerOut.gain = share; layerOut.flip = flip; layerOut.key = maskKey; layerOut.page = ball ? ball.page : null;
    return out;
  }

  // ---- letting go, and what it says

  /** The mark, the tables and the layer are gone from the card, or let go of. */
  function forgetBaked() {
    mask = lutSim = lutDye = layerFbo = seamTex = cube = null;
    maskKey = lutKey = lutDims = showDims = cubeOf = '';
    maskRes = 0;
    shownOk = baked = false;
  }
  /** Every picture of the film, given back. */
  function letGo() {
    ring.drop();
    freeTargets(gl, [mask, lutSim, lutDye, layerFbo]);
    if (seamTex) { try { gl.deleteTexture(seamTex); } catch { /* a lost context */ } }
    forgetBaked();
  }
  const bytes = () => ring.bytes() + (mask ? 2 * maskRes * maskRes : 0) + (lutSim ? 16 * lutSim.w * lutSim.h : 0)
    + (lutDye ? 8 * lutDye.w * lutDye.h : 0) + (layerFbo ? 8 * layerFbo.w * layerFbo.h : 0) + (seamTex ? 16 * 3 * TURN_SEAM_MAX : 0);

  return {
    flow, ink: inkStep, show,
    made: () => made,
    isStuck: (ctx, turn, domain) => stuck && keyOf(turn, pieceKey(ctx, domain)) === filmKey,
    /** What a zoom window weighs its own ink with, after a show() that gave a picture; else null. */
    layer: () => (shownOk && layerOut.mark ? layerOut : null),
    setClock: (t) => { if (Number.isFinite(t)) { if (t < clock - 1e-6) ring.forget(); clock = t; } },
    setGain: (k) => { gain = Math.max(0, Math.min(1, Number(k) || 0)); return gain; },
    setFlip: (v) => { const f = v ? 1 : 0; if (f !== flip) { flip = f; ring.forget(); } return flip; },
    setNozzle: (r) => { if (Number.isFinite(r) && r >= 0) nozzle = r; return nozzle; },
    setBand: (b) => { if (b && typeof b === 'object') for (const k of Object.keys(band)) if (Number.isFinite(b[k])) band[k] = b[k]; return { ...band }; },
    dispose() { letGo(); programs.forget(); },
    lost() { ring.lost(); forgetBaked(); filmKey = ''; stuck = made = false; programs.forget(); },
    stats() {
      const { covered, full, need, kept, slots, inkRes, velRes, shots } = ring.stats();
      return {
        on, ready: on && !problem && baked && full, covered, need, kept, slots,
        inkRes, velRes, bytes: bytes(), gain, flip, clock, shown, shots, bakes, misses, zone, reach, seam: seamN, depth, problem, stuck,
        // (the mark is a yes or a no, and the picture has a cut at the seam: no side of the seam was found for it)
        hard: !!mask && (seamN === 0 || !(zone > 0 || reach > 0)),
      };
    },
  };
}
