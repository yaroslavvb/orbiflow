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
//   the partner  ρ⁻¹ y in the grid's own coordinates: on the fluid's torus a whole shuffle of it; on the hyperbolic
//                plane a table, baked once for a piece, as the hand's own are (fluid-hold-gl.js)
//   in a step    the flow of the copies that run backwards is set to the film's, turned and against itself, before
//                the fluid is kept from thinning or thickening, so that the copies that run forwards feel it across
//                the walls; and at the step's end a picture of the fluid is kept for the ring.
//   in a frame   the film's ink at the clock's time is made as a picture of its own (the layer), and the picture of
//                the piece that is shown is the two, each over the other by the mark. A zoom window lays its own fine
//                ink and the same layer over each other by the same mark (fluid-zoom-gl.js, fluid-hyp-zoom-gl.js).
//                Each shown picture is drawn on the scratch picture the ink's step keeps, so it takes no memory.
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

import { createLruPool, setTexParams } from './gl-utils.js';
import { toColMajor3, I3, mul3, det3 } from './gl-math.js';
import { TURN_MAX_WALLS, TURN_SEAM_MAX, turnEvery, turnSlots, turnNeed, turnTimes, turnBracket, turnSeams, turnZone, turnReach, turnPage } from './tc-turn.js';
import { setTablePiece, setTableMotion } from './fluid-hold-gl.js';
import { bankOf, freeTargets, waitedPrograms } from './fluid-kept-gl.js';

/** The ink's pictures together may take this much of the card's memory (bytes): on a touch device, and elsewhere. */
const INK_BUDGET_TOUCH = 48e6, INK_BUDGET = 120e6;
/** A picture of the flow is at most this many cells a side. */
const VEL_RES_MAX = 256;
/**
 * `edge`: the film's flow is all there is where the mark has reached it (the mark is a half at the seam: the fluid's
 * own side of the seam takes none of the film's flow). `flow` and `ink`: how much of the film's flow is laid and how
 * much of its ink is shown (1: all of it). `zone`: how far from the seam the two sides turn over, in the piece's own
 * measure (-1: as the nozzles' size has it, tc-turn.js TURN_ZONE; 0: a hard mark). `reach`: how far from the seam the
 * other side's ink is still shown (-1: as a copy's depth has it, TURN_REACH; 0: not at all). They are for a look at
 * what each brings to a picture (`orbiflow.jetsTurn({ band: { ink: 0 } })`), and nothing in the page sets them.
 */
const BAND = { edge: 0.9, flow: 1, ink: 1, zone: -1, reach: -1 };
/** The programs that a piece needs, those of the hyperbolic plane's table apart. */
const NEEDS = ['mask', 'shot', 'vel', 'layer', 'show'];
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
 * is told when the film starts again.
 */
function createRing({ gl, createFbo, forgotten }) {
  const free = (list) => freeTargets(gl, list), inkPool = createLruPool(1, free), velPool = createLruPool(2, free);
  let inkBank = [], velBank = [], ink = [], vel = [], times = new Float64Array(2), key = '';
  let newest = -1, count = 0, stays = true, lastStayed = -1e9, slots = 0, every = 1, need = Infinity;
  let inkRes = 0, velRes = 0, shots = 0;

  function forget() { newest = -1; count = 0; stays = true; lastStayed = -1e9; forgotten(); }
  function letGo() { inkPool.clear(); velPool.clear(); inkBank = []; velBank = []; ink = []; vel = []; key = ''; }
  const covered = () => (count > 1 ? times[newest] - times[(newest - count + 1 + 2 * slots) % slots] : 0);
  /** How many of a list's pictures there are, counted with no list made for it: the page asks in every step of a film. */
  function made(list) { let n = 0; for (const f of list) if (f) n++; return n; }

  /** A place in the ring, made when its first picture is kept. */
  function place(ctx, i, isE) {
    const wrap = isE ? gl.REPEAT : gl.CLAMP_TO_EDGE, vf = ctx.velFmt;
    try {
      if (!ink[i]) ink[i] = inkBank[i] = createFbo(inkRes, inkRes, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR, wrap);
      if (!vel[i]) vel[i] = velBank[i] = createFbo(velRes, velRes, vf.internal, vf.format, vf.type, vf.filter || gl.LINEAR, wrap);
    } catch { return false; }
    return !!(ink[i] && vel[i]);
  }

  return {
    forget,
    /** Whether there is a film at all, and whether it has run a while. */
    begun: () => count > 0,
    hasRun: () => count >= 3,

    /**
     * Its pictures have the size that suits the fluid's grids as they are when a film begins; a film that is running
     * keeps its pictures where the engine changes its grids under it (the pictures are read between their own cells,
     * whatever the grid's).
     */
    fit(ctx, turn, isE, inkSide = ctx.DYE_RES, flowSide = ctx.SIM_RES) {
      const n = turnSlots(turn.period), vf = ctx.velFmt, wrap = isE ? 'r' : 'c', now = `${n}|${wrap}|${vf.internal}|${vf.type}`;
      const wantInk = turnInkRes(inkSide, n, !!(ctx.dev && ctx.dev.isTouch)), wantVel = Math.min(flowSide, VEL_RES_MAX);
      if (now === key && (count > 0 || (wantInk === inkRes && wantVel === velRes))) return;
      inkBank = bankOf(inkPool, `${wantInk}|${wrap}`);
      velBank = bankOf(velPool, `${wantVel}|${wrap}|${vf.internal}|${vf.type}`);
      ink = Array.from({ length: n }, (_, i) => inkBank[i] || null);
      vel = Array.from({ length: n }, (_, i) => velBank[i] || null);
      times = new Float64Array(n);
      slots = n; inkRes = wantInk; velRes = wantVel; key = now;
      every = turnEvery(turn.period); need = turnNeed(turn.period);
      forget();
    },

    /** The fluid as it is now, kept by the program `shot` (`aim`: what the ball's is told besides). Gives whether there is a picture for it. */
    keep(ctx, { prog, u }, clock, isE, { ink: inkSrc, vel: velSrc, aim } = { ink: ctx.dyeFbo?.read, vel: ctx.velFbo?.read }) {
      if (count > 0 && clock - times[newest] > 4 * every) forget();                  // (a hole in the film: it starts again)
      let w = newest;
      if (count === 0 || (stays && clock - times[newest] > 1e-6)) { w = (newest + 1) % slots; count = Math.min(slots, count + 1); }
      if (!place(ctx, w, isE)) return false;
      gl.useProgram(prog);
      aim?.(u);
      gl.uniform1i(u.uSrc, inkSrc.attach(0));
      gl.uniform1i(u.uRes, inkRes);
      gl.uniform1f(u.uEnc, 1);
      ctx.blit(ink[w].fbo, inkRes, inkRes);
      gl.uniform1i(u.uSrc, velSrc.attach(0));
      gl.uniform1i(u.uRes, velRes);
      gl.uniform1f(u.uEnc, 0);
      ctx.blit(vel[w].fbo, velRes, velRes);
      times[w] = clock; newest = w;
      stays = count === 1 || clock - lastStayed >= every - 1e-6;
      if (stays) lastStayed = clock;
      shots++;
      return true;
    },

    /** What the film shows at the clock's time: the pictures round it, or null where the ring does not hold them yet. */
    at(turn, clock) {
      const t = turnTimes(clock, turn.at * turn.part, turn.period);
      const b1 = turnBracket(times, newest, count, t.at);
      if (!b1 || !ink[b1.a] || !ink[b1.b]) return null;
      const b2 = t.w2 > 0 ? turnBracket(times, newest, count, t.at2) : null;
      if (t.w2 > 0 && (!b2 || !ink[b2.a] || !ink[b2.b])) return null;
      return { b1, b2, w2: b2 ? t.w2 : 0 };
    },
    ink: (i) => ink[i],
    vel: (i) => vel[i],
    side: () => inkRes,

    drop() { for (const pool of [inkPool, velPool]) for (const list of pool.values()) free(list); letGo(); forget(); },
    lost() { letGo(); inkRes = velRes = 0; forget(); },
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
 *                             picture of the piece with it, of `src` (the fluid's own ink as it is shown). Gives that
 *                             picture, or null where nothing of the film is shown: `src` is then the picture.
 *   layer()                   what a zoom window weighs its own ink with, after a show() that gave a picture:
 *                             { mark, layer, res, gain, flip, key } (the mark and the layer are pictures of the piece), else null
 *   setClock(t)               the jets' clock at the end of the step (a clock that goes back starts the film again)
 *   setGain(k)                how much of the film is shown, 0 to 1 (0: the ring is kept and nothing is shown)
 *   setFlip(on)               the other half of the copies is the one that is shown backwards
 *   setNozzle(r)              the nozzles' radius, by which the zone at the seam is sized (tc-turn.js, turnZone)
 *   stats()                   { on, ready, covered, need, kept, slots, inkRes, velRes, bytes, gain, flip, shown, shots, bakes, misses,
 *                               zone, reach, seam, depth, problem, stuck (the card cannot do it: nothing will change that for this piece) }
 */
export function createTurnGL({ gl, program, createFbo }) {
  const programs = waitedPrograms(program);
  let clock = 0, gain = 0, flip = 0, nozzle = 0, on = false, made = false, baked = false, stuck = false, problem = '', filmKey = '';
  let shown = 0, bakes = 0, misses = 0;
  const band = { ...BAND }, mat3 = new Float32Array(9);
  // (the film's layer: made once for each step of the fluid, at the size the mark and the table have)
  let layerFbo = null, showDims = '', serial = 0, shownOf = -1, shownAt = -1, shownOk = false;
  const layerOut = { mark: null, layer: null, res: 0, gain: 0, flip: 0, key: '', page: null };
  const ring = createRing({ gl, createFbo, forgotten() { serial++; shownOk = false; } });
  const fail = (why) => { problem = why; return false; };
  const noRoom = () => { ring.forget(); stuck = true; return fail(NO_ROOM); };
  const notShown = () => { shownOk = false; return null; };
  const attempt = (make) => { try { return make(); } catch { return null; } };
  /** A picture of the piece, read smoothly: past its sides a torus begins again, and a piece of the disc ends. */
  const pictureOf = (res, internal, format, type, isE) => attempt(() => createFbo(res, res, internal, format, type, gl.LINEAR, isE ? gl.REPEAT : gl.CLAMP_TO_EDGE));

  /** What of the fluid's piece the film, the mark and the table are of. */
  function pieceKey(ctx, domain) {
    if (domain.kind === 'S') return `S|${domain.key}`;
    if (domain.kind === 'E') return `E|${domain.e1[0]},${domain.e1[1]}|${domain.e2[0]},${domain.e2[1]}`;
    const box = ctx.domainBox(domain), walls = Array.isArray(domain.walls) ? domain.walls.length : 0;
    return `H|${box.cx}|${box.cy}|${box.hx}|${box.hy}|${walls}|${ctx.inradiusCosh}`;
  }

  // ---- the ball: its page (tc-turn.js, "The page"), and what its engine does for the film (fluid-sphere-turn.js)

  let page = null, pageFor = '', shownCube = null, shownKey = '';
  const pageM = new Float32Array(9), fromM = new Float32Array(9);
  function ensurePage(turn, domain, pk) {
    const key = `${pk}|${nozzle.toFixed(5)}`;
    if (pageFor === key) return;
    const { B, half } = turnPage(domain.group, turn, nozzle);
    page = { B, half }; pageFor = key;
    toColMajor3(B, pageM); toColMajor3(mul3(turn.G, B), fromM);
  }
  const setPage = (u) => { gl.uniformMatrix3fv(u.uPage, false, pageM); gl.uniform2f(u.uHalf, page.half[0], page.half[1]); };
  /** As many cells to a page as the cube has texels to the same part of the ball. */
  const pageSide = (face) => 64 * Math.ceil(2 * Math.sqrt(page.half[0] * page.half[1]) * face / 64);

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

  /** Baked when the piece, the assignment, the grid or the zone is another. */
  function ensureMask(ctx, turn, domain, isE, pk) {
    const isS = domain.kind === 'S', res = isS ? ring.side() : ctx.DYE_RES, key = `${turn.key}|${pk}|${res}|${nozzle.toFixed(5)}|${band.zone}|${band.reach}`;
    if (mask && key === maskKey) return true;
    const p = programs.get('mask');
    if (!p) return false;
    if (!mask || maskRes !== res || maskWraps !== isE) {
      freeTargets(gl, [mask]);
      mask = pictureOf(res, gl.RG8, gl.RG, gl.UNSIGNED_BYTE, isE);
      if (!mask) return false;
      maskRes = res; maskWraps = isE;
    }
    measureSeam(turn);
    const { u } = p, n = packWalls(turn);
    gl.useProgram(p.prog);
    gl.uniform1i(u.uKind, isE ? 1 : isS ? 2 : 0);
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
    if (isS) setPage(u);
    else if (isE) {
      const L = turn.lat;
      gl.uniform1f(u.uMid, domain.frieze ? 0.5 : 0);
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

  /** Whether the turn can be worked on this piece at all, and what it needs is there: programs, the ring, the mark, the tables. */
  function ready(ctx, turn, domain) {
    on = false;
    if (!turn || !domain || !(turn.period > 0)) { if (ring.begun()) ring.forget(); filmKey = ''; problem = ''; stuck = false; return false; }
    const isE = domain.kind === 'E', isS = domain.kind === 'S', ball = isS ? ctx.sphereGL?.film : null;
    on = true;
    if (isS && !ball) return fail('');
    if (isS && !ball.canFold) { stuck = true; return fail(NO_ROOM); }
    // (each is asked for, so that the card makes them side by side)
    let all = true;
    for (const name of isS ? ['mask', 'pageShot', 'layer', ...ball.programs()] : NEEDS) if (!programs.get(name)) all = false;
    if (domain.kind === 'H' && !programs.get('table')) all = false;
    made = all;
    if (!all) {
      stuck = programs.failed();
      return fail(stuck ? NO_ROOM : '');
    }
    const pk = pieceKey(ctx, domain), key = `${turn.key}|${pk}|${flip}`;
    if (key !== filmKey) { ring.forget(); filmKey = key; stuck = false; }
    if (stuck) return fail(NO_ROOM);
    if (isS) { ensurePage(turn, domain, pk); const { flow: f, ink: k } = ball.sides(); ring.fit(ctx, turn, false, pageSide(k), pageSide(f)); } else ring.fit(ctx, turn, isE);
    problem = '';
    // (the mark and the tables are baked once the film has run a while: under a slider the piece is another at every
    // step, the film starts again with each, and nothing is baked for a piece that is gone the next moment)
    baked = false;
    if (!ring.hasRun()) return true;
    baked = ensureMask(ctx, turn, domain, isE, pk) && (isE || isS || ensureTables(ctx, turn, domain, pk));
    // (the programs are there, so what is missing is a picture the card would not give: it will not give it later)
    return baked || noRoom();
  }

  function setPlace(u, turn, domain, res, lut) {
    const isE = domain.kind === 'E';
    gl.uniform1i(u.uMode, isE ? 1 : domain.kind === 'S' ? 2 : 0);
    gl.uniform1i(u.uRes, res);
    gl.uniform1i(u.uMask, mask.attach(1));
    gl.uniform1i(u.uLut, lut ? lut.attach(2) : 1);
    if (isE) {
      const F = turn.flat;
      gl.uniform4f(u.uGM, F.M[0], F.M[1], F.M[2], F.M[3]);
      gl.uniform2f(u.uGT, F.t[0], F.t[1]);
    }
    gl.uniform1f(u.uGain, gain);
    gl.uniform1f(u.uFlip, flip);
    gl.uniform1f(u.uEdge, band.edge);
  }

  const setMark = (u, share) => { gl.uniform1i(u.uMask, mask.attach(1)); gl.uniform1f(u.uGain, share); gl.uniform1f(u.uFlip, flip); };

  function flow(ctx, turn, domain) {
    if (!ready(ctx, turn, domain) || !baked || !(gain > 0)) return false;
    const now = ring.at(turn, clock);
    if (!now) { misses++; return false; }
    const { b1, b2, w2 } = now, setFlow = (u) => {
    const ua = ring.vel(b1.a).attach(3), ub = ring.vel(b1.b).attach(4);
    gl.uniform1i(u.uVA, ua); gl.uniform1i(u.uVB, ub);
    gl.uniform1i(u.uVA2, b2 ? ring.vel(b2.a).attach(5) : ua); gl.uniform1i(u.uVB2, b2 ? ring.vel(b2.b).attach(6) : ub);
    gl.uniform2f(u.uMix, Math.max(0, Math.min(1, b1.mix)), b2 ? Math.max(0, Math.min(1, b2.mix)) : 0);
    gl.uniform1f(u.uW2, w2);
    };
    const part = gain * Math.max(0, Math.min(1, band.flow));
    if (domain.kind === 'S') {
      const ball = ctx.sphereGL.film;
      ball.flow(programs.get(ball.programs()[0]), (u) => { setPage(u); setMark(u, part); setFlow(u); gl.uniform1f(u.uEdge, band.edge); gl.uniform1f(u.uPace, ball.pace()); });
      ctx.setVp(0, 0);
      return true;
    }
    const { prog, u } = programs.get('vel'), SIM = ctx.SIM_RES;
    gl.useProgram(prog);
    setPlace(u, turn, domain, SIM, domain.kind === 'E' ? null : lutSim);
    if (band.flow !== 1) gl.uniform1f(u.uGain, part);
    gl.uniform1i(u.uVelocity, ctx.velFbo.read.attach(0));
    setFlow(u);
    if (domain.kind === 'E') { const A = turn.flat.A; gl.uniform4f(u.uGA, A[0], A[1], A[2], A[3]); }
    ctx.blit(ctx.velFbo.write.fbo, SIM, SIM);
    ctx.velFbo.swap();
    return true;
  }

  /** The end of a step: a picture of the fluid for the ring. Gives whether a film is there to be shown. */
  function inkStep(ctx, turn, domain) {
    serial++;
    if (!ready(ctx, turn, domain)) return false;
    if (domain.kind === 'S') {
      const ball = ctx.sphereGL.film, aim = (u) => { setPage(u); gl.uniformMatrix3fv(u.uFrom, false, fromM); gl.uniform1f(u.uPace, ball.pace()); };
      ctx.setVp(0, 0);
      if (!ring.keep(ctx, programs.get('pageShot'), clock, false, { ink: { attach: ball.attachInk }, vel: { attach: ball.attachFlow }, aim })) noRoom();
    } else if (!ring.keep(ctx, programs.get('shot'), clock, domain.kind === 'E')) noRoom();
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
  function ensureLayer(ctx, isE) {
    const df = ctx.dyeFmt, dims = df ? `${maskRes}|${df.internal}|${df.type}|${isE ? 'r' : 'c'}` : '';
    if (!df) return false;
    if (layerFbo && dims === showDims) return true;
    freeTargets(gl, [layerFbo]); shownOk = false;
    layerFbo = pictureOf(maskRes, df.internal, df.format, df.type, isE);
    showDims = layerFbo ? dims : '';
    return !!showDims;
  }

  const hueBuf = new Float32Array(16);
  /** The film's ink at the clock's time, by the pictures round it, carried over and turned, and its colours with it. */
  function drawLayer(ctx, turn, domain, { b1, b2, w2 }) {
    const { prog, u } = programs.get('layer'), res = layerFbo.w;
    gl.useProgram(prog);
    setPlace(u, turn, domain, res, domain.kind === 'H' ? lutDye : null);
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
    shownOk = true; shownOf = serial; shownAt = clock;
    shown++;
  }

  /**
   * Before a frame is drawn: the layer at the clock's time, and the picture of the piece with it. The same picture is
   * given again where nothing has stepped since (a frame of a stopped print, under a hand that moves the view).
   */
  function show(ctx, turn, domain, src) {
    layerOut.mark = null;
    const isS = domain?.kind === 'S';
    if (!turn || !domain || !(src || isS) || !on || !baked || !mask || !(gain > 0) || stuck || `${turn.key}|${pieceKey(ctx, domain)}|${flip}` !== filmKey) return notShown();
    const share = Math.max(0, Math.min(1, band.ink)) * gain;
    if (!(share > 0)) return notShown();
    const isE = domain.kind === 'E', DYE = ctx.DYE_RES, out = ctx.dyeTmpFbo;
    if (!isS && (!out || (!isE && !lutDye))) return notShown();
    // (the layer: once for each step of the fluid; the ball's, whose steps may be held back, by the clock)
    if (!(shownOk && (isS ? shownAt === clock : shownOf === serial) && layerFbo)) {
      shownOk = false;
      const now = ring.at(turn, clock);
      if (!now) { misses++; return null; }
      if (!ensureLayer(ctx, isE)) { noRoom(); return null; }
      drawLayer(ctx, turn, domain, now);
    }
    // (the picture: at every frame, on the scratch picture of the ink's step, which nothing reads between two steps.
    // So the two exposures hold no picture of their own but the layer, and nothing of the film can reach the fluid.)
    const tell = () => { layerOut.mark = mask; layerOut.layer = layerFbo; layerOut.res = layerFbo.w; layerOut.gain = share; layerOut.flip = flip; layerOut.key = maskKey; layerOut.page = isS ? { cols: pageM, half: page.half } : null; };
    if (isS) {
      const ball = ctx.sphereGL.film, now = `${ball.stands()}|${shown}|${share}|${flip}|${maskKey}`;
      // (a print that stands, under a hand that turns the view: the cube of the frame before is this one's)
      if (!(shownCube && now === shownKey)) shownCube = ball.show(programs.get(ball.programs()[1]), (u) => { setPage(u); setMark(u, share); gl.uniform1i(u.uLayer, layerFbo.attach(2)); });
      shownKey = `${ball.stands()}|${shown}|${share}|${flip}|${maskKey}`;
      const cube = shownCube;
      ctx.setVp(0, 0);
      tell();
      return cube;
    }
    const { prog, u } = programs.get('show');
    gl.useProgram(prog);
    gl.uniform1i(u.uSrc, src.attach(0));
    gl.uniform1i(u.uLayer, layerFbo.attach(1));
    gl.uniform1i(u.uMask, mask.attach(2));
    gl.uniform1i(u.uRes, DYE);
    gl.uniform1f(u.uGain, share);
    gl.uniform1f(u.uFlip, flip);
    ctx.blit(out.fbo, DYE, DYE);
    tell();
    return out;
  }

  // ---- letting go, and what it says

  /** The mark, the tables and the layer are gone from the card, or let go of. */
  function forgetBaked() {
    mask = lutSim = lutDye = layerFbo = seamTex = null;
    maskKey = lutKey = lutDims = showDims = '';
    maskRes = 0;
    page = null; pageFor = ''; shownCube = null; shownKey = '';
    shownOk = false;
  }
  const bytes = () => ring.bytes() + (mask ? 2 * maskRes * maskRes : 0) + (lutSim ? 16 * lutSim.w * lutSim.h : 0)
    + (lutDye ? 8 * lutDye.w * lutDye.h : 0) + (layerFbo ? 8 * layerFbo.w * layerFbo.h : 0);

  return {
    flow, ink: inkStep, show,
    /** Whether its programs are all there; and whether the card cannot do it, which nothing will change for this piece. */
    made: () => made, stuck: () => stuck,
    /** What a zoom window weighs its own ink with, after a show() that gave a picture; else null. */
    layer: () => (shownOk && layerOut.mark ? layerOut : null),
    setClock: (t) => { if (Number.isFinite(t)) { if (t < clock - 1e-6) ring.forget(); clock = t; } },
    setGain: (k) => { gain = Math.max(0, Math.min(1, Number(k) || 0)); return gain; },
    setFlip: (v) => { const f = v ? 1 : 0; if (f !== flip) { flip = f; ring.forget(); } return flip; },
    setNozzle: (r) => { if (Number.isFinite(r) && r >= 0) nozzle = r; return nozzle; },
    setBand: (b) => { if (b && typeof b === 'object') for (const k of Object.keys(band)) if (Number.isFinite(b[k])) band[k] = b[k]; return { ...band }; },
    dispose() {
      ring.drop();
      freeTargets(gl, [mask, lutSim, lutDye, layerFbo]);
      if (seamTex) { try { gl.deleteTexture(seamTex); } catch { /* a lost context */ } }
      forgetBaked();
      programs.forget();
    },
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
