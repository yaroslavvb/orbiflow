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
//   a ring       one period and a little of the fluid, a picture of its ink TURN_SHOTS times a period, and of its flow and of the wind TURN_FLOWS times as often.
//                The newest flow and wind are always the fluid as it is now. The ink is the film's own: a picture of it is made of the one
//                before by a single walk along the wind, on which what the mouths have laid since is laid. (The fluid's goes from cell to cell at
//                every step, and is five or six cells wide at its edges after some seconds: fluid-turn-shaders.js, TURN_GROW_FS)
//   the partner  ρ⁻¹ y in the grid's own coordinates: on a flat piece a shuffle of it; on the hyperbolic plane a table,
//                baked once for a piece, as the hand's own are (fluid-hold-gl.js); on the ball none is asked for, below
//   in a step    once the pressure is off it (its far part too, by which cells of the two kinds feel each other: fluid-far-gl.js) the flow is kept for the
//                ring, and the wind is made of it and of the film's, turned and against itself. The wind carries all that is carried: the
//                flow, the ink, the sparks, and the windows of finer ink. At the end of a step whose picture is to stay its ink is made.
//   in a frame   two layers are made: the ink that was blown, which is the film's of now, and the ink that is going to be caught, which is the film's of
//                the mirrored moment. The picture of the piece that is shown is of the two, which mix (fluid-shaders-common.js, TURN_MEET_GLSL). All three
//                have as many texels as the screen asks for, whatever grid the fluid is on, where the card has the time to walk to the film from each of them (plan-film.js).
//
// So both inks on show are the film's, and are found by one program (fluid-turn-shaders.js, TURN_LAYER_FS). Until Mon 28 Dec 2026 the ink that was blown was the fluid's own, which goes from cell to cell at every step, on its own grid: "mini version
// looks a lot sharper", he wrote of a strip at 1.5 times. The jets that blow ended there in hard knobs beside the others' soft ends, and everything that they had laid was softer. The fluid goes on carrying its own ink. It is on show while there is no film yet,
// cusps and a zoom's window are fed from it, and nothing of the film's ink can reach it. What a hand draws goes into both: the film has it at its next picture, and until then it is carried on a picture of its own and lies over the ink that was blown (strokesOf).
//
// The ball's fluid is on the six faces of a cube. The film's pictures there are of one page: the piece that costs nothing,
// in an even map of its own (tc-turn.js, "The page"), and the ring's are taken at the partners' places, so that a place of
// the page and its partner are the same place of the ring. The ring and the layers are flat pictures as elsewhere;
// fluid-sphere-turn.js has the page and the passes that read or write the cubes.
//
// Between two kept pictures the ink is found by that same walk, to the earlier of the two: Orbiflow Mini's way, since Sun 27 Dec 2026 (fluid-walk-shaders.js has why). So
// a frame shows one picture, moved as the wind has moved it, with the mouths' ink of the meantime on it, and never two that are faded into one another.

import { I3, toColMajor3, clamp01 } from './gl-math.js';
import { isTargetWhole, layDepth, probeFormat } from './gl-utils.js';
import { theLine } from './card-line.js';
import { TURN_SOLVE, TURN_SHOTS, TURN_FLOWS, turnEvery, turnSlots, turnNeed, turnLag, turnOdd, turnTimes, turnBracket } from './tc-turn.js';
import { LEAST, filmDev, filmSides, filmAlways, filmFlowMost, shownAs, shownSides, windowSide } from './plan-film.js';
import { TURN_ON, TURN_FREE, KIND } from './fluid-turn-shaders.js';
import { STRETCH, STRETCHES, HALF_STEP, EDGES } from './fluid-walk-shaders.js';
import { createMouths } from './fluid-mouths-gl.js';
import { inkRate } from './jet-packets.js';
import { setTablePiece, setTableMotion } from './fluid-hold-gl.js';
import { freeTargets, waitedPrograms, wrapOf, onlyNews } from './fluid-kept-gl.js';
import { FILM_KEPT, filmAt, isFilm, filmOf, filmSoon } from './fluid-turn-film.js';
import { ROSETTE_INK_OUT } from './fluid-sparks-gl.js';

/** A step asks for the film's flow at its own end, when the newest picture is a whole step old: up to a twelfth of a second. (In a frame the newest is of that moment: tc-turn.js, TURN_AHEAD.) */
const FLOW_AHEAD = 0.1;
/** The list of the mouths near a place, and on the ball the table by which a place comes home, have so many cells a side. */
const NEAR_RES = 192;
/**
 * A picture of the ink is of a moment half a step before the end of the step that makes it. A frame is drawn at a step's end, so none is ever at a picture's own moment: it would be a plain copy of that picture, and sharper than the frames about it. And sent back to the picture before instead,
 * as it was until Mon 28 Dec 2026, it had the longest walk of all to go, for both inks, in the very step that had the new picture to make: four times a second a frame took an iPad's card a third longer than the others. Now the picture that is dear is made where the frame is cheap.
 */
const EARLIER = HALF_STEP;
/**
 * A walk goes back over so many of the times between two pictures of the ink at the most: over two, for it has that many stretches. Two pictures that follow each other never stand farther apart, however uneven the fluid's steps are, while none is longer than a twelfth of a second: each of the
 * TURN_FLOWS pictures of the flow between them waits for the first step at which its third of that time has gone by. (Even steps may be twice as long)
 */
const REACH = STRETCHES / STRETCH;
/** Where no step has come for so many times between two pictures of the ink the film has a hole, and begins anew. */
const HOLE = 4;
/** No jets: a film whose walk lays nothing on its way. */
const NO_JETS = Object.freeze({ jets: [], wells: [] });
/** The two pictures of a place of the ring that a known film lays (createRing, layFilm). */
const FLOW = 1, WIND = 2;
/** What is said where the card has no room for the film's pictures, or cannot make one of its programs or of the far pressure's. */
const NO_ROOM = 'This device has no room to run the fluid backwards.';

/**
 * So many cells beyond the piece's walls a picture of the film's ink is worked out, for whoever reads it from within: the walk that makes the next one, which takes the mean of places up to fourteen cells to either side where the flow has pressed the ink together (between), and two more for the cubic; and a layer, which is read between its cells. How much a place is the mean of goes by its neighbours, and at the edge of what is worked out these have come from nowhere: so the picture that is shown has a layer's own ink two cells less far.
 * A zoom's window reads a layer farther off: where the next of its pixels has come home another way, less than thirty cells from there, it takes the mean of places up to half of that away (WINDOW_FILM_GLSL).
 */
const BESIDE = { film: 16, layer: 6, shown: 4, window: 19 };
/** The ways across the walls of a piece of the hyperbolic plane, each a unit long, the nearest walls first: by one of them a place of the hyperboloid is told the hyperbolic sine of how far beyond it lies. */
export const edgesOf = (walls) => walls.map(({ w }) => w).sort((a, b) => a[2] - b[2]).slice(0, EDGES).map(([x, y, z]) => { const long = Math.sqrt(Math.max(1e-12, 2 * (z - 1))); return [x / long, y / long, (z - 1) / long]; });

/** What is left of an ink after a second (the engine has it for a step of a sixtieth). */
const fadeOf = (ctx) => Math.pow(ctx.dyeFade, 60);

/** A picture of ink in eight bits, by its cube root (fluid-turn-shaders.js, TURN_KEEP_FS), `w` by `h`. */
const eightBits = (gl, createFbo, [w, h], wrap) => createFbo(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR, wrap);

/**
 * `n` pictures of one size in one texture, each a layer of it, for a program that asks now for the one and now for the other. The target of a layer is made when it is first drawn into. (`bytes` of the card's memory, at once.)
 * `isLost`: the card has no room for it. WebGL says nothing of that by itself: it makes a texture of nothing, and a film of the flow in that is dots of ink at the mouths and black between them. So the first layer is asked, as the next picture begins (card-line.js): the film is asked for in the
 * middle of a step, and behind that the page stood until the card had come to the question.
 */
function createLayers(gl, { internal, format, type, filter }, side, n, wrap) {
  const T = gl.TEXTURE_2D_ARRAY, tex = gl.createTexture(), fbos = [], [s, t] = Array.isArray(wrap) ? wrap : [wrap, wrap];
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(T, tex);
  for (const [k, x] of [[gl.TEXTURE_MIN_FILTER, filter || gl.LINEAR], [gl.TEXTURE_MAG_FILTER, filter || gl.LINEAR], [gl.TEXTURE_WRAP_S, s], [gl.TEXTURE_WRAP_T, t]]) gl.texParameteri(T, k, x);
  gl.texImage3D(T, 0, internal, side, side, n, 0, format, type, null);
  const layers = {
    side, bytes: 4 * side * side * n, isLost: false,
    attach(unit) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(T, tex); return unit; },
    /** The layer k as a target, { fbo, w, h }. */
    target(k) {
      if (!fbos[k]) {
        fbos[k] = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbos[k]); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tex, 0, k);
      }
      return { fbo: fbos[k], w: side, h: side };
    },
    free() { isFreed = true; try { for (const f of fbos) if (f) gl.deleteFramebuffer(f); gl.deleteTexture(tex); } catch { /* a lost context */ } },
  };
  let isFreed = false;
  layers.target(0);
  theLine.early(() => {
    if (isFreed) return;
    const was = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    gl.bindFramebuffer(gl.FRAMEBUFFER, layers.target(0).fbo);
    layers.isLost = !isTargetWhole(gl);
    gl.bindFramebuffer(gl.FRAMEBUFFER, was);
  });
  return layers;
}

/**
 * Where a picture that is made in two goes has its places marked that the first has left: a depth for each of its texels. One for all the pictures of a size, for they are made one after the other. `under(f)` lays it under the target `f`, and gives that. (A card need not take a depth beside numbers of this
 * kind, { internal, format, type }: `ask(kind)` asks it, once, and until it has said so, or where it refuses, none gets one, and all of a picture is made by the whole program, as it was before.) It is asked as a film begins, and there as a picture does (card-line.js): in the middle of the first that is made
 * by a walk the answer came behind the first draw of a program, and on the tests' phone the page stood for it for 0.14 s; and that picture is to have its depth, for with one the program was drawn with ahead (Thu 31 Dec 2026).
 */
function createDepths(gl) {
  let store = null, w = 0, h = 0, isTaken = null;           // (isTaken: null before the card is asked, and undefined until it has said)
  const free = () => { try { if (store) gl.deleteRenderbuffer(store); } catch { /* a lost context */ } store = null; w = h = 0; };
  return {
    ask({ internal, format, type }) {
      if (isTaken !== null) return;
      isTaken = undefined;
      theLine.early(() => { isTaken = probeFormat(gl, internal, format, type, gl.LINEAR, true); });
    },
    under(f) {
      if (!f || !isTaken || (store && f.depths === store)) return f;
      gl.bindFramebuffer(gl.FRAMEBUFFER, f.fbo);
      if (store && f.w === w && f.h === h) gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, store);
      else { free(); ({ w, h } = f); store = layDepth(gl, w, h); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      f.depths = store;
      return f;
    },
    // (a card that is lost says no to everything: the one that comes back is asked anew)
    free, letGo() { store = null; w = h = 0; isTaken ||= null; }, bytes: () => 2 * w * h,
  };
}
/**
 * A picture of the walk on the target `f`, in two goes (fluid-turn-shaders.js, leaving): by the program `free` all of it, and by `whole` the places which that has left; or in one by `whole`, while the other is still to come, and where `f` has no depths. `tell(u)`: what either is told. Between the two nothing else is drawn into, so a card that works tile by tile
 * does both in one; and no one keeps the depths.
 */
function inTwoGoes(gl, ctx, f, free, whole, tell) {
  if (!free || !f.depths) { gl.useProgram(whole.prog); tell(whole.u); ctx.blit(f.fbo, f.w, f.h); return; }
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.ALWAYS);
  gl.useProgram(free.prog); tell(free.u); ctx.blit(f.fbo, f.w, f.h);
  gl.depthFunc(gl.LESS); gl.depthMask(false);
  gl.useProgram(whole.prog); tell(whole.u); gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.depthMask(true); gl.disable(gl.DEPTH_TEST);
  gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH_ATTACHMENT]);
}

/** All of the picture `src` on `target`, whatever their sizes, by the program `shot` (`aim(u)`: what it is told besides). */
function take(gl, ctx, { prog, u }, src, target, aim) {
  gl.useProgram(prog);
  aim?.(u);
  gl.uniform1i(u.uSrc, src.attach(0));
  gl.uniform2f(u.uSides, target.w, target.h);
  ctx.blit(target.fbo, target.w, target.h);
}

/**
 * Where the d-th picture of the ink back from the newest stands, both told in places back: `back` where it is kept, and `as` the same moment of a later period where the film has none before it. `first`: the newest that has an ink; `count`: how many places there are.
 * `backBy` and `asBy`: by how many periods the moment of either is later than that of the picture itself.
 */
export function inkBack(d, first, count) {
  const at = (k) => first + TURN_FLOWS * k;
  let as = d, back = d;
  while (at(back) > count - 1) back -= TURN_SHOTS;
  while (at(as + 1) > count - 1) as -= TURN_SHOTS;
  return { back: at(back), as: at(as), backBy: (d - back) / TURN_SHOTS, asBy: (d - as) / TURN_SHOTS };
}

/**
 * The ring: one period and a little of the fluid, TURN_FLOWS pictures of its flow and of the wind to each of its ink. The flow is that of the jets that blow, for the
 * others to catch; the wind is what moved the ink. The newest picture is always the fluid as it is now; it stays where so much time has gone by since the last that stayed, and each TURN_FLOWS-th that
 * does is given its ink. A picture may have none (while a solve finds the flow the ink stands still). `forgotten()` is told when the film starts again. The ring
 * holds the pictures of one film: on the ball every group has a page of its own size, and those of the last assignment would stand beside this one's.
 *
 * Beside each picture of the ink stands what the mouths lay in the time that comes after it (`laid`, fluid-mouths-gl.js), how many times as fast as jets of the full size (`rates`, jet-packets.js, inkRate), and how fast an ink fades then (`fades`), by which the next one is made and
 * every frame before it: a hand on the Trail slider or on the nozzles' size, or another number of wells, would have them apart. And whether a hand has drawn in the time before it (`drawn`), and how often the jets had laid
 * their ink by then (`given`): once in a step, however long that is.
 *
 * A film's time is told by a `way`: { ink (the picture before it that has its ink), since (the seconds from that), next (the place of the next one, or -1) }.
 *
 * How fine its ink is goes by what is seen of it (plan-film.js), and a view is zoomed into while the film runs. So each picture has a size of its own: one that is made from then on has the new one, of the picture before, whatever size that had, and those that are there
 * stay as they are until their places come round. Nothing of the film is lost by it, and no frame leaps. (A film that began again would be a solve of some seconds, or as long the fluid's own soft ink.)
 */
function createRing({ gl, createFbo, forgotten }) {
  let ink = [], laid = [], flows = null, winds = null, times = new Float64Array(2), fades = new Float64Array(2), rates = new Float64Array(2), given = new Float64Array(2), gifts = 0, inked = new Uint8Array(2), drawn = new Uint8Array(2), key = '';
  let newest = -1, count = 0, stays = true, lastStayed = -1e9, slots = 0, every = 1, need = Infinity;
  let inkSides = [0, 0], velRes = 0, shots = 0, finest = 0;   // (the sides of the next picture of the ink; when one as fine as these was last asked for)
  // (the film's own ink in the numbers of the fluid's, of the last two pictures that have any, and which those are; and on the ball what is taken off a cube)
  let own = [null, null], ownOf = [-1, -1], page = null;
  const depths = createDepths(gl);
  // (which two winds a walk asks for in each of its stretches, of the first film and of the one a period before: WALK_GLSL, uWindAt)
  const windAt = new Float32Array(6 * STRETCHES);
  // (of a film that is known: what lays its pictures, and which of each place's two are still to be laid. layFilm)
  let known = null, owes = new Uint8Array(2), owing = 0, isHanded = false;     // (isHanded: this film is such a one)

  // (with what the mouths laid after its pictures, too. The ring stays where the next film is of a piece as long and as wide, and the first picture of that was told what the last one's jets had laid; where these were more than twice as many there was no room for them. From four beats to two on *442, 22 mouths
  // and 7, the step threw, and the page stood black: it was so before the two goes too, and was found by the second reader, Thu 31 Dec 2026)
  function forget() { newest = -1; ownOf = [-1, -1]; count = 0; stays = true; lastStayed = finest = -1e9; inked.fill(0); drawn.fill(0); laid.fill(null); letKnown(); isHanded = false; forgotten(); }
  function letKnown() { known?.free(); known = null; owes.fill(0); owing = 0; }
  /** The picture `which` of the place i is there now: laid, or written over. */
  function paid(i, which) { if (owes[i] & which) { owes[i] &= ~which; if (!--owing) letKnown(); } }
  /** These pictures of the flow are read now: those of a known film that are not there yet are laid. */
  function readFlows(...list) {
    if (owing) for (const i of list) if (owes[i] & FLOW) { known.flow(times[i], flows.target(i)); paid(i, FLOW); }
  }
  /** And this one of the wind: the flow of its moment, and the film's of the mirrored one. */
  function readWind(i) {
    if (!owing || !(owes[i] & WIND)) return;
    const at = times[newest] - turnLag(0.5 * (times[newest] + times[i]), known.tau, known.period), b1 = turnBracket(times, newest, count, at);
    readFlows(i, b1.a, b1.b);
    known.wind({ b1, b2: null, w2: 0 }, flows.target(i), winds.target(i)); paid(i, WIND);
  }
  function letGo() { ink = []; laid = []; flows = winds = null; own = [null, null]; page = null; key = ''; inkSides = [0, 0]; velRes = 0; depths.letGo(); }
  function drop() { freeTargets(gl, [...ink, ...own, page]); depths.free(); flows?.free(); winds?.free(); letGo(); forget(); }
  /** Whether a place of the ring is one of those that have an ink, and how many places it is behind the newest. */
  const hasInk = (i) => i % TURN_FLOWS === 0, behind = (i) => (newest - i + slots) % slots;
  /** For how long there is film, back from the newest picture; `withInk`: whose ink can be found (a walk goes back to a picture that has its own; the newest needs none while it does not stay). */
  function covered(withInk) {
    let last = -1;
    for (let n = 0; n < count; n++) {
      const i = (newest - n + slots) % slots;
      if (!withInk) last = i;
      else if (hasInk(i)) { if (inked[i]) last = i; else if (n || stays) break; }
    }
    return last < 0 ? 0 : times[newest] - times[last];
  }
  /** How many texels the pictures of a list have, counted with no list made for it: the page asks in every step of a film. */
  function texels(list) { let n = 0; for (const f of list) if (f) n += f.w * f.h; return n; }
  /** The picture `f` where it is as large as the next one of the ink is to be, or another in its place, by `make`; the old one is given back. */
  function sized(f, make) { if (f && f.w === inkSides[0] && f.h === inkSides[1]) return f; freeTargets(gl, [f]); return make(); }
  /** The two stacks, of the flow and of the wind. Gives whether there is room for them, as far as the card has said. */
  function stacks(ctx, wrap) {
    try { flows ||= createLayers(gl, ctx.velFmt, velRes, slots, wrap); winds ||= createLayers(gl, ctx.velFmt, velRes, slots, wrap); } catch { return false; }
    return !flows.isLost && !winds.isLost;
  }
  /** The film goes over to pictures of these sides: at once to finer ones, and to coarser ones when nothing as fine as it has them has been asked for in as long as a film is. So a zoom that comes back finds what it left. (`asked`: by a frame, and not by the engine before the first of them) */
  function goOver(want, asked) {
    const at = times[newest], now = asked ? at : -1e9, finer = want[0] > inkSides[0] || want[1] > inkSides[1];
    if (finer || (want[0] === inkSides[0] && want[1] === inkSides[1])) finest = now; else if (at - finest <= need) return;
    inkSides = want; finest = now;
  }

  /** How often a second the jets laid their ink from the picture a to the picture b. */
  const pace = (a, b) => (times[b] - times[a] > 1e-6 ? (given[b] - given[a]) / (times[b] - times[a]) : 60);
  /**
   * The ink of the picture `at`: the film's own, by the walk to the picture `as` from the one before that. (`as` is `at` itself, or the same moment of another period: walkInk.) `src`: the fluid's ink (on the ball its cube), which is taken where there is none before (or where that has rested, a layer of the last frame's, which lies as the film does);
   * `strokes`: what a hand has drawn since that one, or null. By the programs `shot`, `grow` with `growFree`, and `keep`; `from(u, ofInk)`: what the first is told of where they stand (onPage), `aim(ways)`: gives what tells a program of the walk of the piece, of the winds and of what the
   * mouths have laid; `laidAfter(t, every, out)`: that. Gives whether there was room.
   */
  function makeInk(ctx, { shot, grow, growFree, keep }, at, as, src, strokes, wrap, from, aim, laidAfter) {
    const before = (as - TURN_FLOWS + slots) % slots, dt = behind(before) < count ? times[as] - times[before] : 0;
    if (ownOf[1] !== as) { own.reverse(); ownOf = [ownOf[1], as]; }
    // (a film that has only begun, or that has a hole in it which no walk goes over, has the fluid's ink)
    const on = dt > 0 && dt < REACH * every + 1e-6 && ownOf[0] === before && !!inked[before] && !!laid[before];
    let its = null;
    // (the picture before keeps its size: it is read between its own texels)
    try { ink[at] = sized(ink[at], () => eightBits(gl, createFbo, inkSides, wrap)); own[0] ||= ofInk(ctx, wrap); own[1] = depths.under(sized(own[1], () => ofInk(ctx, wrap))); its = on && !strokes ? own[0] : !on && src.isLayer ? src : onPage(ctx, shot, on ? strokes : src, wrap, from); } catch { return false; }
    if (!ink[at]) return false;
    const fade = fadeOf(ctx), ways = [{ ink: on ? before : as, since: dt, next: -1 }];
    if (on) fades[before] = fade;
    fades[at] = fade;
    readWinds(ways);
    const tells = aim(ways), tell = (u) => {
      tells(u);
      gl.uniform1i(u.uInk, its.attach(0));
      gl.uniform1i(u.uWas, own[0].attach(1));
      gl.uniform2f(u.uSides, ...inkSides);
      gl.uniform1f(u.uDt, on ? dt : 0);
      gl.uniform1f(u.uFade, fade);
      gl.uniform1i(u.uDrawn, on && strokes ? 1 : 0);
    };
    if (on) inTwoGoes(gl, ctx, own[1], growFree, grow, tell); else { gl.useProgram(grow.prog); tell(grow.u); ctx.blit(own[1].fbo, ...inkSides); }
    gl.useProgram(keep.prog);
    gl.uniform1i(keep.u.uSrc, own[1].attach(0));
    ctx.blit(ink[at].fbo, ...inkSides);
    inked[at] = 1; drawn[at] = on && strokes ? 1 : 0;
    laid[at] = laidAfter(inkTime(at), every, laid[at]); rates[at] = inkRate();
    return true;
  }
  function ofInk(ctx, wrap) { const { internal, format, type } = ctx.dyeFmt; return createFbo(...inkSides, internal, format, type, gl.LINEAR, wrap); }
  /** An ink of the fluid's where the film has its places: `src`, or on the ball a picture of the page taken of that (`from`: where its places stand; null: the ink lies as the film does, and is read as it is). */
  function onPage(ctx, shot, src, wrap, from) {
    if (!from) return src;
    page = sized(page, () => ofInk(ctx, wrap));
    take(gl, ctx, shot, src, page, (u) => from(u, true));
    return page;
  }
  /** The two pictures round the time t for a program: [the one, the other, how far from the one to the other], into `out` from `at` on. The first is looked for from the place `from` on; past the newest it is that alone. */
  function between(t, from, out, at) {
    let a = from, n = behind(from); while (n > 1 && times[(a + 1) % slots] <= t) { a = (a + 1) % slots; n--; }
    const b = n > 0 ? (a + 1) % slots : a, span = times[b] - times[a];
    out[at] = a; out[at + 1] = b; out[at + 2] = span > 1e-9 ? clamp01((t - times[a]) / span) : 1;
    return a;
  }
  /** The moment that the ink of the picture i is of. */
  const inkTime = (i) => times[i] - EARLIER;
  /** The winds of these ways are read next: those of a known film that are not there yet are laid. (Before the program that reads them is told anything, for they have passes of their own.) */
  function readWinds(ways) {
    if (!owing) return;
    const at = [0, 0, 0];
    for (const { ink: from, since, next } of ways) {
      const until = next >= 0 ? times[next] - times[from] : since;
      for (let a = from, i = 0; i < STRETCHES && (i * every) / STRETCH < until + 1e-6; i++) { a = between(inkTime(from) + ((i + 0.5) * every) / STRETCH, a, at, 0); readWind(at[0]); readWind(at[1]); }
    }
  }
  /** The way to the time `at` from the last picture before it that has its ink, or null; `ahead`: how far past the newest it may be asked. */
  function wayTo(at, ahead) {
    const b = turnBracket(times, newest, count, at + EARLIER, ahead);
    if (!b) return null;
    const a = inked[newest] && at >= inkTime(newest) ? newest : b.a, i = a - (a % TURN_FLOWS);
    if (behind(i) >= count || !inked[i] || !laid[i]) return null;
    const next = (i + TURN_FLOWS) % slots;
    return { ink: i, since: at - inkTime(i), next: behind(next) < behind(i) && inked[next] ? next : -1 };
  }
  return {
    forget, drop, onPage, readWinds,
    /** Whether some of a known film is still to be laid. */
    isOwing: () => owing > 0,
    /** Whether there is a film at all, whether it has run a while, and whether it has the flow of every moment that may be asked for. */
    begun: () => count > 0,
    /** Whether the newest picture is to have its ink. */
    wantsInk: () => stays && hasInk(newest),
    /** Whether a step that ends at that clock goes on with the film there is (keepFlow). */
    goesOn: (clock) => count > 0 && clock - times[newest] <= HOLE * every,
    hasRun: () => count >= 3,
    comesRound: () => covered(false) >= need,
    /** Whether it is being found, by a solve: the picture stands till then (fluid-turn-solve.js). One that is known is there in half a second. */
    isFinding: () => !isHanded && covered(true) < need,

    /**
     * Its pictures of the ink have the sides `wantInk`, and those of the flow the grid that this has when a film begins; a film that is running keeps the latter where the engine changes its grids under
     * it (the pictures are read between their own cells, whatever the grid's), and goes over to the former.
     */
    fit(ctx, turn, wrap, { ink: wantInk, flow, asked }) {
      depths.ask(ctx.dyeFmt);
      const inks = turnSlots(turn.period), { internal, type } = ctx.dyeFmt, now = `${inks}|${wrap}|${internal}|${type}`, wantVel = Math.min(flow, filmFlowMost(ctx.dev || {}));
      if (now === key && count > 0) { goOver(wantInk, asked); return; }
      if (now === key && wantInk.every((x, i) => x === inkSides[i]) && wantVel === velRes) return;
      drop();
      slots = TURN_FLOWS * inks;
      ink = Array(slots).fill(null);
      laid = Array(slots).fill(null);
      times = new Float64Array(slots);
      fades = new Float64Array(slots);
      rates = new Float64Array(slots);
      given = new Float64Array(slots);
      inked = new Uint8Array(slots);
      drawn = new Uint8Array(slots);
      owes = new Uint8Array(slots);
      inkSides = wantInk; velRes = wantVel; key = now; finest = -1e9;
      every = turnEvery(turn.period); need = turnNeed(turn.period);
    },

    /** The flow as it is now, kept. Gives whether there is a picture for it. (At the clock of the newest that one is taken again: a step in two parts, a stroke on a stopped print. It stays if it was to stay.) */
    keepFlow(ctx, shot, from, clock, wrap) {
      const apart = every / TURN_FLOWS;
      if (count > 0 && clock - times[newest] > HOLE * every) forget();               // (a hole in the film: it starts again)
      if (!stacks(ctx, wrap)) return false;
      const later = !count || clock - times[newest] > 1e-6;
      if (!count || (stays && later)) { newest = (newest + 1) % slots; count = Math.min(slots, count + 1); inked[newest] = drawn[newest] = 0; }
      take(gl, ctx, shot, from.vel, flows.target(newest), from.aim); paid(newest, FLOW);
      times[newest] = clock; given[newest] = gifts;
      if (later) stays = count === 1 || clock - lastStayed >= apart - 1e-6;
      if (stays) lastStayed = clock;
      shots++;
      return true;
    },
    /** And the wind of that moment, of `src` (the flow itself where there is no other). */
    keepWind(ctx, shot, src, aim) { if (newest >= 0 && winds) { take(gl, ctx, shot, src, winds.target(newest), aim); paid(newest, WIND); } },
    /** Whether the film has an ink of its own yet. */
    hasInk: () => ownOf[1] >= 0,
    /** How often the jets have laid their ink (where it is not said: once more). */
    gave(times = gifts + 1) { gifts = times; },
    /** The ink of the newest picture, which is to have one, from the last that has (makeInk). */
    growInk: (ctx, programs, ...rest) => newest < 0 || makeInk(ctx, programs, newest, newest, ...rest),
    /**
     * The same for the picture that is the d-th of those with an ink back from the newest, of a film that has the winds of a whole period: they come round, and so an ink can be walked with them for as long as is asked (d from 2 TURN_SHOTS on down to 0, a call each; `begins`: the first of
     * them, which has the fluid's ink). One that would stand before the film has its place at the same moment of a later period, and is written over when its own turn comes.
     */
    walkInk(ctx, programs, d, begins, ...rest) {
      const { back, as, backBy, asBy } = inkBack(d, newest % TURN_FLOWS + (hasInk(newest) && !stays ? TURN_FLOWS : 0), count), place = (n) => (newest - n + slots) % slots, before = place(as + TURN_FLOWS);
      // (the mouths are asked what they lay at the moment that the picture is walked for, and not at the later one that its place has: where time by itself moves the colours, tc-store.js, `step`, they laid others a period before)
      const laidAfter = rest.pop(), laidAt = (periods) => (t, ...more) => laidAfter(t - periods * TURN_SHOTS * every, ...more);
      if (begins) ownOf = [-1, -1];
      else { ownOf[1] = before; if (!inked[before]) { laid[before] = laidAt(asBy)(inkTime(before), every, laid[before]); rates[before] = inkRate(); inked[before] = 1; } }
      return makeInk(ctx, programs, place(back), place(as), ...rest, laidAt(backBy));
    },
    /**
     * The film is that of a flow that is known: `its` = { flow(t, target): that of the time t is put on a target; wind(now, flow, target): the wind of the flow `flow`, a target, and of the film's at the mirrored moment (flowAt, of any period); tau, period; free() }.
     * Its pictures stand at the times that `kept` has pictures of, and the newest at the clock, and each is laid when it is first read: in the steps that bring the pressure some eight flows, and the rest with the walks, a few in each (readFlows, readWind). Until Wed 30 Dec 2026 all of
     * them were laid at once, and again as the pressure had come: 262 passes, 87 copies and 87 pictures handed over within one frame. His phone stood there for 0.07 to 0.11 s each time, twice in the first second of every visit of a view with a time reversal.
     * Gives whether there was room.
     */
    layFilm(ctx, its, clock, start, wrap) {
      const apart = every / TURN_FLOWS, last = clock - (((clock - start) % apart) + apart) % apart;
      forget();
      if (!stacks(ctx, wrap)) { its.free(); return false; }
      known = its; owes.fill(FLOW | WIND); owing = 2 * slots; isHanded = true;
      for (let i = 0; i < slots; i++) { times[i] = i < slots - 1 ? last - (slots - 2 - i) * apart : clock; given[i] = 60 * (times[i] - clock) + gifts; }
      newest = slots - 1; count = slots; stays = false; lastStayed = last;
      return true;
    },
    /** The flow of a whole period, back from the newest picture: the pictures' targets and their times, the oldest first; or null while there is none. */
    period(turn) {
      const list = [];
      for (let n = 0; flows && n < count; n++) { const i = (newest - n + slots) % slots; readFlows(i); list.unshift({ t: times[i], target: flows.target(i) }); if (times[newest] - times[i] >= turn.period) return list; }
      return null;
    },

    /** The mouths have other numbers now: the tables of what they laid are told by these (`moved(table)`; null: there were none), but the newest picture's, after which these lay. */
    relay(moved, laidAfter) {
      for (let i = 0; i < slots; i++) {
        if (!inked[i]) continue;
        if (moved && i !== newest) laid[i] = moved(laid[i]); else { laid[i] = laidAfter(inkTime(i), every); rates[i] = inkRate(); }
      }
    },

    /** The film's flow at the mirrored moment of the clock's: the pictures round it, or null where the ring does not hold them yet: { b1, b2 (of the film a period before, or null), w2 (how much of that) }. `ahead`: how far past the newest it may be asked. */
    flowAt(turn, clock, ahead) {
      const t = turnTimes(clock, turn.at * turn.part, turn.period), b1 = turnBracket(times, newest, count, t.at, ahead), b2 = b1 && t.w2 > 0 ? turnBracket(times, newest, count, t.at2, ahead) : null;
      if (!b1 || (!b2 && t.w2 > 0)) return null;
      readFlows(b1.a, b1.b); if (b2) readFlows(b2.a, b2.b);
      return { b1, b2, w2: b2 ? t.w2 : 0 };
    },
    /** The ways to the ink of that moment, { w1, w2, much (how much of the second) }, or null; and to the ink of now. */
    inkAt(turn, clock) {
      const t = turnTimes(clock, turn.at * turn.part, turn.period), w1 = wayTo(t.at), w2 = w1 && t.w2 > 0 ? wayTo(t.at2) : null;
      return w1 && (w2 || !(t.w2 > 0)) ? { w1, w2, much: w2 ? t.w2 : 0 } : null;
    },
    now(clock) { const w1 = wayTo(clock); return w1 && { w1, w2: null, much: 0 }; },
    ink: (i) => ink[i],
    inkSides: () => inkSides,
    laid: (i) => laid[i],
    flows: () => flows,
    winds: () => winds,
    /** What a walk is told of a way: how long it is to the next picture that has its ink (seconds), how long to its end, and what is left of an ink after a second of that time. */
    timesOf: ({ ink: i, since, next }) => [next >= 0 ? times[next] - times[i] : since, since, fades[i]],
    /** How often a second the jets laid their ink on the way; and on one from the picture of this very step, as often as on the last there was. */
    paceOf({ ink: i }) { const n = Math.min(TURN_FLOWS, behind(i)); return n > 0 ? pace(i, (i + n) % slots) : count > 1 ? pace((i - 1 + slots) % slots, i) : 60; },
    /** How many times as fast as jets of the full size they laid it. */
    rateOf: ({ ink: i }) => rates[i],
    /** The winds of the stretches of one or two ways (windAt). */
    windsOf(ways) {
      ways.forEach((w, k) => { let a = w.ink; for (let i = 0; i < STRETCHES; i++) a = between(inkTime(w.ink) + ((i + 0.5) * every) / STRETCH, a, windAt, 3 * (STRETCHES * k + i)); });
      return windAt;
    },
    /** The next picture on a way, where a hand has drawn before it and it has it; or null. */
    drawnOn: ({ next }) => (next >= 0 && drawn[next] ? ink[next] : null),
    /** Whether a picture of the film has a stroke in it. (Each is of the last period and a little.) */
    hasStrokes: () => drawn.includes(1),
    /** How long a stretch of the walk is (seconds). */
    stretch: () => every / STRETCH,

    lost() { letGo(); forget(); },
    bytes: () => 4 * texels(ink) + 8 * (texels(own) + texels([page])) + depths.bytes() + (flows?.bytes || 0) + (winds?.bytes || 0),
    /** `full`: the film has its ink, at every moment that may be asked for. */
    stats: () => ({ covered: covered(false), full: covered(true) >= need, need: Number.isFinite(need) ? need : 0, kept: Math.ceil(count / TURN_FLOWS), slots: slots / TURN_FLOWS, inkSides, velRes, shots }),
  };
}

/**
 * Time that runs backwards. deps: { gl, program(name), createFbo(w, h, internal, format, type, filter, wrap) }; `program`
 * gives one of TURN_PROGRAMS or the hand's 'table', or null while the card is still making it: nothing runs
 * backwards until all are there, and the ring is kept from then on.
 *   wind(ctx, turn, domain, keeps, far)   in a step, once the flow has its pressure: it is kept for the ring (`keeps`), and the wind is made. Gives its picture (on
 *                             the ball the cube), or null while there is no film of the flow, or the turn cannot be worked: the flow is the wind then. `turn`:
 *                             tc-kernel.js's (tcTurnOf), with `hues` where it moves the colours, and `huesOn` where time does (tc-turn.js, tellHues), or null. `far`: whether the pressure had its far part,
 *                             without which the cells of the two kinds would blow into each other, and there is no film.
 *   ink(ctx, turn, domain, keeps)   at the end of a step: the ink is kept for the ring (`keeps`: it has moved).
 *   strokes(ctx, turn, domain, begins)   in a step, its clock set: the picture for what a hand draws in it (`begins`: it does), which is carried like the ink until the film has it; or null
 *   walk(ctx, turn, domain, k, all)   once a period of the flow is there: the film's ink with no step of the fluid, the k-th of `all` walks. Gives whether it was done
 *   read(ctx, turn, domain, asked), give(ctx, turn, domain, kept)   the flow of a period as numbers, or null, and such a flow in the place of one that is to be found (fluid-turn-film.js). The second gives whether it did; both not on a ball
 *   show(ctx, turn, domain, { need, near, fine, isWindowed, own, stars, shine })   before a frame is drawn: the two inks at the clock's time (the layers), and the picture of the piece
 *                             that is of both. `need`: how many texels it wants along and up, to have one to a pixel of the screen (plan-film.js; null: as many as the fluid's ink has, laid as the piece lies); `near`: the plane is so near that there would be a zoom's window without the film; `fine`: on the ball, how many texels of its cube to a radian the screen can show (0: all); `isWindowed`: a zoom's window is made of the two inks as well; `own`: the fluid's own
 *                             ink as it is shown without a film, over which the film's picture comes in; `stars`: the sparks and the specks alone, or null, and `shine`, how much
 *                             of them is shown (on the ball neither is given). Gives that picture, or null where nothing of the film is shown: the fluid's own is then the picture.
 *   layers()                  what a zoom window makes its picture of, after a show() that gave one: { shown, blown, caught, sides, cells, finer, gain, much, page, tellPartner } (the first on a flat or a hyperbolic piece; the next two, on the ball, pictures of
 *                             its `page`, { cols, half }: fluid-sphere-turn.js; `cells`: how many cells of the film they have along and up; `finer`: how many texels a side a ball's window may make its picture of, or 0), else null
 *   setFilms(on)              whether there is a film: the flow is the wind while there is none, and the next begins anew
 *   setClock(t, given)        the jets' clock at the end of the step (a clock that goes back starts the film again), and how often they have laid their ink by then (where it is not said: once at each
 *                             new time)
 *   setGain(k)                how much of the film's picture is shown, 0 to 1, and not of the fluid's own
 *   setNozzle(r)              the nozzles' radius, by which the ball's page has its margin
 *   setSeen(need, near)       what the frame asks for, as show() has the two, also where nothing of a film is shown yet: how fine the film is goes by it
 *   setJets(set)              the jets themselves (jets.js, buildJets): what the film's walk lays on its way is what they lay (none: nothing)
 *   setBand({ ink, own, flow })   for a look at what each brings to a picture (`orbiflow.jetsTurn({ band: { ink: 0 } })`): so much is shown of the ink that is going to
 *                             be caught and of the ink that was blown, and so much of the film's flow is in the wind. Nothing in the page sets them.
 *   hasBoth(ctx, turn, domain), goesOn(ctx, turn, domain)   whether a frame has both inks of this moment from the film, and whether a step up to it goes on with the film there is: neither draws (fluid-gl-film.js, readUnseen)
 *   leaveInk(ctx, domain)     what the last frame showed of the two inks becomes the fluid's own, which had rested meanwhile. `leaving()` is told before the pictures of them go
 *   made()                    its programs are all there
 *   isStuck(ctx, turn, domain)   the card cannot do it on this piece, and nothing will change that (another piece is tried anew)
 *   stats()                   { on, ready, covered, need, kept, slots, inkSides, velRes, shownSides, bytes, gain, wind, far, shown, shots, bakes, misses, problem, stuck, `inkRes`: how many texels a side the film's pictures of the ink have in the
 *                             mean, and `lag`: how long ago the film's moment was (tc-turn.js, turnLag) }
 */
export function createTurnGL({ gl, program, free = program, createFbo, leaving = () => {} }) {
  const programs = waitedPrograms(program), frees = waitedPrograms((name) => free(name, ring.isFinding())), say = onlyNews(gl), mouths = createMouths({ gl, createFbo, say });
  let films = true, clock = 0, gain = 0, nozzle = 0, jets = NO_JETS, on = false, made = false, baked = false, stuck = false, problem = '', filmKey = '';
  let shown = 0, bakes = 0, misses = 0, own = null;
  const band = { ink: 1, own: 1, flow: 1 }, mat3 = new Float32Array(9);
  // (the wind: its picture, and how much of the film's flow is in it, which comes in by degrees when the film first has it)
  let windFbo = null, windDims = '', share = 0, sharedAt = 0;
  // (the two layers, of the ink that was blown and of the other, made once for each step of the fluid; and on a flat or a hyperbolic piece the picture that is shown, as large as they are)
  let blownFbo = null, caughtFbo = null, pieceFbo = null, layerDims = '', layerSides = null, cells = [0, 0], layerPiece = '', serial = 0, shownOf = -1, shownOk = false, beside = 0;
  const depths = createDepths(gl);
  const seen = { need: null, near: false, asked: false };              // (what the last frame asked for, and whether there has been one)
  const layersOut = { shown: null, blown: null, caught: null, sides: [0, 0], cells: [0, 0], finer: 0, gain: 0, much: [1, 1], page: null, tellPartner: (u, unit) => mouths.tellPartner(u, unit) };
  const ring = createRing({ gl, createFbo, forgotten() { serial++; shownOk = false; share = 0; } });
  const fail = (why) => { problem = why; return false; };
  const noRoom = () => { letGo(); stuck = true; fail(NO_ROOM); return null; };
  const notShown = () => { shownOk = false; return null; };
  const attempt = (make) => { try { return make(); } catch { return null; } };
  /** A picture of the piece, `w` by `h`, read smoothly. */
  const pictureOf = ([w, h], { internal, format, type }, wrap) => attempt(() => createFbo(w, h, internal, format, type, gl.LINEAR, wrap));

  /** Where the mouths of a ball stand by which its page is laid out: all of them where that is the whole ball (tc-turn.js, turnPage). */
  const mouthsOn = ({ group }) => (group.length > 1 ? [] : (jets.jets || []).map((j) => j.copies?.[0]?.p).filter(Boolean));
  /** What of the fluid's piece the film and the table are of. (On the ball a page, whose margin goes by the nozzles' size.) */
  function pieceKey(ctx, domain) {
    if (domain.kind === 'S') return `S|${domain.key}|${nozzle.toFixed(5)}|${mouthsOn(domain)}`;
    if (domain.kind === 'E') return `E|${domain.e1[0]},${domain.e1[1]}|${domain.e2[0]},${domain.e2[1]}`;
    const box = ctx.domainBox(domain), walls = Array.isArray(domain.walls) ? domain.walls.length : 0;
    return `H|${box.cx}|${box.cy}|${box.hx}|${box.hy}|${walls}|${ctx.inradiusCosh}`;
  }
  /** What a film is of, on a piece by its key: another word, another film. */
  const keyOf = (turn, piece) => `${turn.key}|${piece}`;
  /** The ball's own side of the film (fluid-sphere-turn.js), or null on another kind of piece, and until the ball's engine is there. */
  const ballOf = (ctx, domain) => (domain?.kind === 'S' ? ctx.sphereGL?.film || null : null);
  let ballHeld = null;                                   // (the ball that has cubes of the film's)
  /** The names of the programs that a film draws with on a piece of that kind, by their parts. */
  const partsOf = (kind, ball) => (ball ? ball.programs() : TURN_ON[kind]);
  /** The program for a part of the film on the piece that it is of, or null while the card is making it; and the one that a picture's first go is made by (inTwoGoes). */
  let kindOn = 'E';
  const programFor = (part, ball) => programs.get(partsOf(kindOn, ball)[part]), freeFor = (part) => frees.get(TURN_FREE[kindOn][part]);

  // ---- the partner's place on the hyperbolic plane

  let lutSim = null, lutHome = null, lutKey = '', lutDims = '';

  /**
   * The hyperbolic plane: where ρ⁻¹ takes each place of the flow's grid, brought home into the fluid's piece, and how
   * the flow is turned on the way (the hand's own table program, here for every place of the grid: the places beside
   * the piece are given their film as the piece's own are). And the same for no motion at all: where a place beside the piece
   * comes home, by which the film's walk comes back into the piece where it has left it. A picture of the ink has more texels, and finds the
   * place of each beside that of its cell (fluid-walk-shaders.js, broughtBy).
   */
  function ensureTables(ctx, turn, domain, pk) {
    const SIM = ctx.SIM_RES, fmt = ctx.lutFmt, walls = Array.isArray(domain.walls) ? domain.walls.length : 0;
    if (!fmt || !walls) return false;
    const dims = `${SIM}|${fmt.internal}`, key = `${turn.key}|${pk}|${dims}`;
    if (lutSim && lutHome && key === lutKey) return true;
    const p = programs.get('table');
    if (!p) return false;
    if (!lutSim || !lutHome || dims !== lutDims) {
      freeTargets(gl, [lutSim, lutHome]);
      const table = () => attempt(() => createFbo(SIM, SIM, fmt.internal, fmt.format, fmt.type, gl.NEAREST));
      lutSim = table(); lutHome = lutSim && table();
      if (!lutHome) { freeTargets(gl, [lutSim]); lutSim = null; return false; }
      lutDims = dims;
    }
    const { u } = p;
    gl.useProgram(p.prog);
    // (this program is the hand's as well, which tells it other things: so by the card's own words)
    if (u.uFoldSim != null) gl.uniform1i(u.uFoldSim, ctx.foldSimFbo.attach(0));
    if (u.uHasFoldSim != null) gl.uniform1i(u.uHasFoldSim, 0);
    setTablePiece(gl, u, ctx, ctx.domainBox(domain), walls);
    gl.uniform1i(u.uRes, SIM);
    for (const [to, G] of [[lutSim, turn.G], [lutHome, I3]]) { setTableMotion(gl, u, G, mat3); ctx.blit(to.fbo, SIM, SIM); }
    lutKey = key; bakes++; shownOk = false;
    return true;
  }

  // ---- a step

  /** How long the piece is on the surface, along and up its pictures (in what measure is all one). */
  function longOf(ctx, domain, ball) {
    if (ball) return ball.page.half;
    if (domain.kind === 'E') return [Math.hypot(...domain.e1), Math.hypot(...domain.e2)];
    const { hx, hy } = ctx.domainBox(domain);
    return [hx, hy];
  }
  /**
   * No spot is narrower than a cell of the film's pictures, of which there are so many along the piece: as none of the fluid's own ink is than one of that (fluid-shaders-splat.js, minR). A half side of the disc's box is a half of the box, and a step on the page √2 of itself in angle.
   */
  const spotOf = (ctx, domain, ball, along) => 0.85 * longOf(ctx, domain, ball)[0] * { E: 1, H: 2, S: 2 * Math.SQRT2 }[domain.kind] / along;
  function setSeen(need = null, near = false) { seen.need = need; seen.near = !!near; seen.asked = true; }
  /**
   * How large the film's pictures of the ink are to be, and the layers in which a frame finds it (plan-film.js), by what the last frame asked for: { film, shown }. Until one has asked the film is as fine as its class allows: a still is made in one go, steps first (fluid-loop.js, stepForShot), and its film was
   * half as fine as the page's. And on the largest cards it is as fine from the first picture on as it can ever be shown (filmAlways).
   */
  function sidesOf(ctx, turn, domain, ball) {
    const dev = filmDev(ctx), long = longOf(ctx, domain, ball), slots = turnSlots(turn.period), ink = ball ? ball.inkSide() : ctx.DYE_RES, film = filmSides(dev, long, slots, ink), was = filmKey === layerPiece ? layerSides : null;
    const shown = shownSides(dev, { need: ball ? ball.texelsShown(seen.need?.[0]) : seen.need, long: shownAs(domain.kind, long), ink, film, near: seen.near, was, ball: !!ball });
    return { film: dev.vast ? filmAlways(dev, long, slots, ink, domain.kind) : seen.asked ? filmSides(dev, long, slots, ink, shown) : film, shown };
  }
  /** The programs that a film draws with on such a piece. */
  function programsOf(kind, ball) {
    const names = Object.values(partsOf(kind, ball));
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
    on = true; own = turn; kindOn = kind;
    if (kind === 'S' && !ball) return fail('');
    const pk = pieceKey(ctx, domain), key = keyOf(turn, pk);
    if (key !== filmKey) { ring.forget(); letStrokes(); filmKey = key; stuck = false; }
    if (stuck) return fail(NO_ROOM);
    if ((ball && !ball.canFold) || ctx.farRefused()) return !!noRoom();
    const names = programsOf(kind, ball);
    made = haveAll(names);
    // (one that the card refuses a ball is no loss to a wallpaper, whose own are still being made)
    if (!made) return programs.failed(names) ? !!noRoom() : fail('');
    // (the ball's own passes set the viewport themselves, and the engine's account of it is no longer so)
    if (ball) { ctx.setVp(0, 0); ball.fitPage(turn, domain, nozzle, mouthsOn(domain)); ballHeld = ball; }
    depths.ask(ctx.dyeFmt);
    ring.fit(ctx, turn, wrapOf(gl, domain), { ink: sidesOf(ctx, turn, domain, ball).film, flow: ball ? ball.flowSide() : ctx.SIM_RES, asked: seen.asked });
    problem = '';
    // (the tables are baked once the film has run a while: under a slider the piece is another at every
    // step, the film starts again with each, and nothing is baked for a piece that is gone the next moment)
    if (!ring.hasRun()) return true;
    baked = (kind !== 'H' || ensureTables(ctx, turn, domain, pk)) && ensureMouths(ctx, turn, domain, key, ball);
    // (what makes the film's pictures the sooner is asked for once the solve is under way: a card stands for as long as it builds one, and the solve would begin the later. Where there is none it comes later still: fluid-gl-compile.js, freeProgram)
    if (baked) for (const part of ['grow', 'layer']) freeFor(part);
    // (the programs are there, so what is missing is a picture the card would not give: it will not give it later)
    return baked || !!noRoom();
  }

  /**
   * Where the partner of a place stands: on the hyperbolic plane by its table, on the unit 2. Elsewhere none is read, and the sampler is told the unit `other`, on which the pass has a flat picture that it reads: on a unit that nobody has filled for this
   * pass there may stand the very picture that it draws into, and a browser refuses such a draw. (A bare OpenGL lets it go by. In Chrome the ink that is going to be caught stayed black on every print that stood.)
   */
  function setPartner(u, turn, domain, other) {
    say.uniform1i(u.uMode, KIND[domain.kind]);
    say.uniform1i(u.uLut, domain.kind === 'H' ? lutSim.attach(2) : other);
    if (domain.kind === 'E') {
      const F = turn.flat;
      say.uniform4f(u.uGM, F.M[0], F.M[1], F.M[2], F.M[3]);
      say.uniform2f(u.uGT, F.t[0], F.t[1]);
      say.uniform1i(u.uOpen, domain.rosette ? 1 : 0);
    }
  }
  /** How the piece lies in its own coordinates, for a program of the walk (fluid-walk-shaders.js, PIECE_GLSL). */
  function setPiece(ctx, u, domain, ball) {
    say.uniform1i(u.uMode, KIND[domain.kind]);
    if (domain.kind === 'E') {
      const { inv, e1, e2 } = domain;
      if (u.uInv != null) say.uniform4f(u.uInv, inv[0], inv[1], inv[2], inv[3]);
      if (u.uE1 != null) { say.uniform2f(u.uE1, e1[0], e1[1]); say.uniform2f(u.uE2, e2[0], e2[1]); }
    } else if (domain.kind === 'H') {
      const box = ctx.domainBox(domain);
      say.uniform2f(u.uDomCenter, box.cx, box.cy);
      say.uniform2f(u.uDomHalf, box.hx, box.hy);
    } else ball.setPage(u);
    if (u.uFrieze != null) say.uniform1i(u.uFrieze, domain.frieze ? 1 : 0);
    if (u.uOpen != null) say.uniform1i(u.uOpen, domain.rosette ? 1 : 0);
    if (u.uRosette != null) { const { rim, fade } = domain.rosette || { rim: 0, fade: 0 }; say.uniform3f(u.uRosette, 0.5 * rim, 0.5 * fade, rim ? ROSETTE_INK_OUT : 0); }
  }
  /** The mouths of the jets there are now, told to the card. Gives whether it had the room. */
  function ensureMouths(ctx, turn, domain, piece, ball) {
    if (mouths.isOf(jets, piece)) return true;
    const page = ball ? { B: ball.page.B, half: ball.page.half, G: turn.G, group: domain.group, p0: turn.p0 } : null, near = programFor('near', ball), home = ball ? programFor('home', ball) : null;
    const fitted = attempt(() => mouths.fit(ctx, { jets, piece, domain, page, res: NEAR_RES, near, home, least: spotOf(ctx, domain, ball, LEAST), setPiece: (u) => setPiece(ctx, u, domain, ball) }));
    if (!fitted) return false;
    ring.relay(fitted.moved, mouths.laidAfter); shownOk = false;
    return true;
  }
  /**
   * What the walk is told: the piece, the time, and of the one or two ways that it goes (the ring's) the winds, the jets' pace and the tables of what the mouths lay after the picture. On the units 8 to 14. Worked out here once, for the two programs by which each picture is made (inTwoGoes). Gives { rows (how
   * many such a table has), tell(u) }.
   */
  function walkOf(ctx, domain, ball, ways) {
    // (a way over one film has its rate twice: nobody asks for the second, and the places that go by the two stay as they are written)
    const rates = [ways[0], ways[1] || ways[0]].map(ring.rateOf), winds = ring.windsOf(ways), spots = [ring.paceOf(ways[0]), ways[1] ? ring.paceOf(ways[1]) : 60], least = spotOf(ctx, domain, ball, ring.inkSides()[0]);
    const rows = mouths.write(ways.map((w) => ring.laid(w.ink)).filter(Boolean), rates, domain.kind === 'H' ? null : least);
    return { rows, tell(u) {
      setPiece(ctx, u, domain, ball);
      say.uniform1f(u.uStretch, ring.stretch());
      say.uniform1i(u.uWinds, ring.winds().attach(8));
      gl.uniform3fv(u.uWindAt, winds);
      say.uniform2f(u.uSpots, ...spots);
      say.uniform2f(u.uInkRate, ...rates);
      say.uniform1f(u.uLeast, least);
      mouths.tell(u, 9, domain.kind === 'H' ? lutHome : null);
    } };
  }
  // (the walls of the piece that was asked for last, and how many)
  const edges = new Float32Array(3 * EDGES); let edgesFor = null, edgeN = 0;
  /**
   * What of a picture lies beside the piece, for a program that does not walk there, or brings it home (OWN_GLSL). `beside`: so far beyond the walls it is worked out all the same, in parts of the picture (and as far as a cell of the table by which that comes home).
   */
  function setBeside(u, domain, ball, beside) {
    const walls = domain.kind === 'E' ? null : ball ? ball.page.edges : domain.walls;
    if (walls && walls !== edgesFor) { const list = ball ? walls.slice(0, EDGES) : edgesOf(walls); list.forEach((e, i) => edges.set(e, 3 * i)); edgesFor = walls; edgeN = list.length; }
    say.uniform1i(u.uEdgeN, walls ? edgeN : 0);
    if (!walls || !edgeN) return;
    gl.uniform3fv(u.uEdges, edges);
    say.uniform2f(u.uBeside, ...beside.map((x) => x + 1 / (domain.kind === 'H' ? lutHome.w : NEAR_RES)));
  }
  /** The film's flow at a moment: its flows, on the unit 3, and which two of them stand round that. */
  function setFlow(u, { b1, b2, w2 }, much) {
    say.uniform1i(u.uFlows, ring.flows().attach(3));
    say.uniform3f(u.uAt, b1.a, b1.b, clamp01(b1.mix));
    say.uniform3f(u.uAt2, b2 ? b2.a : 0, b2 ? b2.b : 0, b2 ? clamp01(b2.mix) : 0);
    say.uniform1f(u.uW2, w2);
    say.uniform1f(u.uGain, much);
  }

  function fitWind(ctx, wrap) {
    const res = ctx.SIM_RES, vf = ctx.velFmt, dims = `${res}|${vf.internal}|${vf.type}|${wrap}`;
    if (windFbo && dims === windDims) return windFbo;
    freeTargets(gl, [windFbo]);
    windFbo = pictureOf([res, res], vf, wrap);
    windDims = windFbo ? dims : '';
    return windFbo;
  }
  /** The wind of this step, or null while there is no film of its moment. */
  function blow(ctx, turn, domain, keeps, ball) {
    if (!baked) return null;
    const now = ring.flowAt(turn, clock, FLOW_AHEAD);
    // (in the first period the ring has some of the mirrored moments and not others: what the film brings comes in anew by degrees after each gap)
    if (!now) { if (ring.comesRound()) misses++; share = 0; return null; }
    if (keeps) { share = Math.min(1, share + (share > 0 ? clamp01(clock - sharedAt) : 1 / 60) / TURN_SOLVE.ramp); sharedAt = clock; }
    const p = programFor('wind', ball), much = share * clamp01(band.flow);
    if (ball) return ball.wind(p, () => setFlow(p.u, now, much)) || noRoom();
    return blowPiece(ctx, turn, domain, now, much, ctx.velFbo.read) || noRoom();
  }
  /** That of a flat or a hyperbolic piece: the flow `vel` with so much of the film's at the moment `now` (flowAt), on the picture `into`. Null: no room. */
  function blowPiece(ctx, turn, domain, now, much, vel, into = fitWind(ctx, wrapOf(gl, domain))) {
    const p = programFor('wind'), { u } = p, SIM = ctx.SIM_RES;
    if (!into) return null;
    gl.useProgram(p.prog);
    setPartner(u, turn, domain, 0);
    say.uniform1i(u.uRes, SIM);
    say.uniform1i(u.uVelocity, vel.attach(0));
    setFlow(u, now, much);
    if (domain.kind === 'E') { const { A } = turn.flat; say.uniform4f(u.uGA, A[0], A[1], A[2], A[3]); }
    ctx.blit(into.fbo, SIM, SIM);
    return into;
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

  // ---- a film that is known (fluid-turn-film.js)

  /** The flow of a period, taken off the card, where there is one; or null; with `asked.soon` it is told that, a little later. (Of a ball there is none: its film is of a page, at the partners' places, and its flow on a cube.) */
  function read(ctx, turn, domain, asked) {
    if (ring.isOwing()) { ctx.setPassState(); ctx.setVp(0, 0); }
    const list = on && baked && !stuck && domain.kind !== 'S' ? ring.period(turn) : null;
    return list && attempt(() => (asked?.soon ? filmSoon : filmOf)(gl, createFbo, ctx.velFmt, list, turn.period, asked)) || null;
  }
  /**
   * The film `kept` takes the place of the flow's part of a solve: the ring has the flow of every moment and its wind, and the fluid the flow of now, as if they had been found. Gives whether it did.
   */
  function give(ctx, turn, domain, kept) {
    if (domain.kind === 'S' || !films || !isFilm(kept, turn.period)) return false;
    ready(ctx, turn, domain);
    if (!on || !made || stuck) return false;
    const { velFbo, SIM_RES } = ctx, its = fitWind(ctx, wrapOf(gl, domain)) && knownFilm(ctx, turn, domain, kept);
    if (!its) return false;
    const laid = ring.layFilm(ctx, its, clock, kept.start, wrapOf(gl, domain)) && ready(ctx, turn, domain);
    if (laid) { its.flow(clock, { fbo: velFbo.write.fbo, w: SIM_RES, h: SIM_RES }); velFbo.swap(); share = 1; sharedAt = clock; } else ring.forget();
    return laid;
  }
  /** How the pictures of the film `kept` are laid (ring.layFilm), on three small pictures of its own, for they are laid in the middle of a step and before a frame, and nothing of those is touched. Null: no room. */
  function knownFilm(ctx, turn, domain, kept) {
    const wrap = wrapOf(gl, domain), { velFmt } = ctx, [w, h] = kept.side, shot = programFor('shot'), wide = velFmt.format === gl.RGBA ? 4 : 2, numbers = new Float32Array(wide * w * h);
    const sheet = attempt(() => createFbo(w, h, velFmt.internal, velFmt.format, gl.FLOAT, gl.LINEAR, wrap));
    let from = null, blown = null;
    const free = () => { freeTargets(gl, [sheet, from, blown]); from = blown = null; };
    /** (As large as the flow is now: the engine may go over to another grid meanwhile.) */
    function fit() {
      const res = ctx.SIM_RES;
      if (from?.w !== res) { freeTargets(gl, [from, blown]); from = pictureOf([res, res], velFmt, wrap); blown = from && pictureOf([res, res], velFmt, wrap); }
      return blown;
    }
    if (!sheet || !fit()) { free(); return null; }
    return {
      tau: turn.at * turn.part, period: turn.period, free,
      flow(t, target) {
        filmAt(kept, t, numbers, wide);
        sheet.attach(0); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, velFmt.format, gl.FLOAT, numbers);
        take(gl, ctx, shot, sheet, target);
      },
      wind(now, flow, target) {
        // (no room for the two on another grid: that wind is the flow alone)
        if (!fit()) { copy(flow, target); return; }
        copy(flow, from);
        take(gl, ctx, shot, blowPiece(ctx, turn, domain, now, 1, from, blown), target);
      },
    };
  }
  /** A picture into another, whatever their sizes. */
  function copy(from, to) {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.fbo);
    gl.blitFramebuffer(0, 0, from.w, from.h, 0, 0, to.w, to.h, gl.COLOR_BUFFER_BIT, gl.LINEAR);
  }

  // ---- what a hand draws

  // (the picture of it; whether anything lies there; and when the film's picture was taken that has all of that too: Infinity while none has)
  let strokes = null, drew = false, hadAt = Infinity;
  function letStrokes() { strokes?.free(); strokes = null; drew = false; }
  /** A double picture as the fluid's ink has, `side` a side, empty or with what lies on `was`, one of another side; or null where the card has no room for it. (On the ball a double cube: fluid-sphere-turn.js.) */
  function doublePicture(ctx, domain, side, was) {
    const picture = () => pictureOf([side, side], ctx.dyeFmt, wrapOf(gl, domain)), read = picture(), write = read && picture();
    if (!write) { freeTargets(gl, [read]); return null; }
    if (was) take(gl, ctx, programFor('shot'), was.read, read);
    return {
      side, texels: 2 * side * side, read, write,
      swap() { [this.read, this.write] = [this.write, this.read]; },
      wipe() { gl.bindFramebuffer(gl.FRAMEBUFFER, this.read.fbo); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); },
      free() { freeTargets(gl, [this.read, this.write]); },
    };
  }
  /**
   * What a hand draws while there is a film, on a picture of its own besides the fluid's: the step lays it there too, and carries it as it does the ink (fluid-gl-step.js, onStrokes). It is as large as the fluid's ink, and goes over to another grid with that.
   * `begins`: a hand draws in this step. Null: there is nothing to carry, or no film that would miss it. (The film's own ink and the fluid's are not alike, so a stroke cannot be told by where the two are apart: the whole picture went soft while a hand drew.)
   *
   * The film has all of it from its next picture on, and the frame of that very step is found from there. But where the print stops at that moment the film's picture is made again at every step of the hand, of all that lies here. So this is
   * wiped by the first step after that moment, and not as the film takes it. (Until Mon 28 Dec 2026 it was: a stroke went out for one frame in fifteen, and of one that was drawn on a print which had stopped there the last dab alone was left.)
   */
  function strokesOf(ctx, turn, domain, begins) {
    // (a stroke that is the first thing on another piece finds the film of the last one still)
    if (!(begins || drew) || !on || !baked || stuck || !films || !ring.hasInk() || keyOf(turn, pieceKey(ctx, domain)) !== filmKey) return null;
    if (drew && clock > hadAt + 1e-6) { ctx.setPassState(); strokes.wipe(); ctx.setVp(0, 0); drew = false; }
    const ball = ballOf(ctx, domain), side = ball ? ball.inkSide() : ctx.texSide(ctx.DYE_RES), anew = (was) => (ball ? ball.strokes(was) : doublePicture(ctx, domain, side, was));
    if (strokes && strokes.side !== side) { const was = strokes; strokes = drew ? anew(was) : null; drew = !!strokes; was.free(); }
    if (begins) { strokes ||= anew(null); drew = !!strokes; hadAt = Infinity; }
    return drew ? strokes : null;
  }

  /** The ink of the newest picture is made, by the walk from the one before. Where there is no room for that all of the film is given back. */
  function growInk(ctx, domain) { return makeInk(ctx, domain, ring.growInk, drew ? strokes.read : null); }
  function makeInk(ctx, domain, by, drawn = null) {
    const ball = ballOf(ctx, domain), from = ball ? ball.source() : { ink: ctx.dyeFbo.read, aim: null };
    const parts = { shot: programFor('shot', ball), grow: programFor('grow', ball), growFree: freeFor('grow'), keep: programFor('keep', ball) };
    const sides = ring.inkSides(), aim = (ways) => { const { tell } = walkOf(ctx, domain, ball, ways); return (u) => { tell(u); setBeside(u, domain, ball, sides.map((n) => BESIDE.film / n)); }; };
    const done = by(ctx, parts, ctx.isInkOld?.() && blownFbo ? blownFbo : from.ink, drawn, wrapOf(gl, domain), from.aim, aim, mouths.laidAfter);
    // (one that begins the film has the fluid's own ink, and so all that a hand has drawn as well)
    hadAt = clock;
    // (while the print runs their picture stays as long as the film has a stroke in it, some seconds after the last: 57 MB on 432, and a hand that draws in strokes would wait for them at each. On a print that stands it stays)
    if (!drew && !ring.hasStrokes()) letStrokes();
    return done || !!noRoom();
  }
  /**
   * The film's ink, once its flow is known, with no step of the fluid: the k-th of `all` walks, from picture to picture of the film, round and round (ring.walkInk). The first has the ink that the fluid has. After the last the fluid has the ink that was blown, as the film has it now. Gives whether it was done.
   */
  function walk(ctx, turn, domain, k, all) {
    serial++;
    if (!on || !baked || stuck || !films || !ring.comesRound()) return false;
    const ball = ballOf(ctx, domain);
    if (ball) ctx.setVp(0, 0);
    if (!makeInk(ctx, domain, (c, programs, ...of) => ring.walkInk(c, programs, all - 1 - k, k === 0, ...of))) return false;
    if (k < all - 1) return true;
    if (!freshLayers(ctx, turn, domain, ball)) return false;
    if (ball) { const p = programFor('show', ball), { u } = p; ball.takeInk(p, () => { setMeeting(u, 1); say.uniform2f(u.uMuch, 1, 0); say.uniform1f(u.uGain, 1); mouths.tellPartner(u, 3); say.uniform1f(u.uFine, ball.fine()); }); ctx.setVp(0, 0); } else {
      take(gl, ctx, programFor('shot'), blownFbo, ctx.dyeFbo.write);
      ctx.dyeFbo.swap();
    }
    return true;
  }
  function inkStep(ctx, turn, domain, keeps) {
    serial++;
    if (!on || !made || !baked || stuck || !films || !turn || !keeps) return;
    // (a picture that the next step takes again needs no ink, nor one between two that have it: the walk goes to the last that has)
    if (!ring.wantsInk()) return;
    if (ballOf(ctx, domain)) ctx.setVp(0, 0);
    growInk(ctx, domain);
  }

  // ---- a frame

  /**
   * The two layers and the picture of both, as large as the view asks (sidesOf). They are made anew where another size is due, and hold the very same inks then, found again from
   * the film. On the ball the picture of both is a cube of the ink's own.
   */
  function ensureLayers(ctx, turn, domain, ball) {
    const df = ctx.dyeFmt, wrap = wrapOf(gl, domain);
    if (!df) return false;
    const sides = sidesOf(ctx, turn, domain, ball).shown, dims = `${sides}|${df.internal}|${df.type}|${wrap}|${ball ? 'S' : ''}`;
    layerPiece = filmKey;
    if (caughtFbo && dims === layerDims) return true;
    // (the last ones go when the next are there: where the card has no room for these, what those show is all there is of the ink. fluid-gl-film.js, renewInk)
    const next = [];
    while (next.length < (ball ? 2 : 3) && next.at(-1) !== null) next.push(pictureOf(sides, df, wrap));
    if (next.includes(null)) { freeTargets(gl, next); return false; }
    freeLayers();
    [blownFbo, caughtFbo, pieceFbo = null] = next;
    blownFbo.isLayer = true;
    layerDims = dims; layerSides = sides;
    return true;
  }
  function freeLayers() { freeTargets(gl, [blownFbo, caughtFbo, pieceFbo]); depths.free(); blownFbo = caughtFbo = pieceFbo = layerSides = null; layerDims = ''; shownOk = false; }

  const hueBuf = new Float32Array(32);
  /** How the ink of a film is recoloured, and that of the film a period before where that is told by itself: tc-turn.js, turnHues (null, or nothing: not at all). */
  function setHues(u, first, second) {
    hueBuf.fill(0);
    const [n, n2] = [first, second].map((hues, half) => {
      const list = Array.isArray(hues) ? hues.slice(0, 8) : [];
      list.forEach(([hue, shift], i) => hueBuf.set([hue, shift], 16 * half + 2 * i));
      return list.length;
    });
    say.uniform1i(u.uHueN, n);
    if (u.uHueN2 != null) say.uniform1i(u.uHueN2, n2);
    if ((n || n2) && u.uHue != null) gl.uniform2fv(u.uHue, hueBuf);
  }
  /**
   * One of the two inks into its layer, by the walk to the picture before its time: what was blown, at its own place, or what is going to be caught, carried over and turned, and its colours with it (`isCaught`). `mine`: what a hand has drawn since that
   * picture, for the first; or null.
   */
  function drawLayer(ctx, turn, domain, ball, into, way, isCaught, mine = null) {
    const ways = way.w2 ? [way.w1, way.w2] : [way.w1];
    ring.readWinds(ways);
    const walk = walkOf(ctx, domain, ball, ways);
    inTwoGoes(gl, ctx, depths.under(into), freeFor('layer'), programFor('layer', ball), (u) => tellLayer(u, turn, domain, ball, into, walk, way, isCaught, mine));
  }
  /** What a program of the layers is told. */
  function tellLayer(u, turn, domain, ball, into, walk, { w1, w2, much }, isCaught, mine) {
    const drawn = isCaught ? ring.drawnOn(w1) : mine;
    walk.tell(u);
    setPartner(u, turn, domain, 3);
    setBeside(u, domain, ball, besideLayer(beside));
    say.uniform1i(u.uTurned, isCaught ? 1 : 0);
    say.uniform2f(u.uSides, into.w, into.h);
    const ia = ring.ink(w1.ink).attach(3);
    say.uniform1i(u.uIA, ia); say.uniform1i(u.uIA2, w2 ? ring.ink(w2.ink).attach(4) : ia);
    say.uniform1i(u.uIB, drawn ? drawn.attach(5) : ia); say.uniform1i(u.uDrawn, !drawn ? 0 : isCaught ? 1 : 2);
    say.uniform3f(u.uT1, ...ring.timesOf(w1));
    say.uniform3f(u.uT2, ...(w2 ? ring.timesOf(w2) : [1, 0, 1]));
    say.uniform1f(u.uW2, much);
    say.uniform1i(u.uRow2, walk.rows);
    // (where time moves the colours too the two films are a beat apart and in other colours, so each is recoloured by itself: turnOdd says which way)
    const isApart = isCaught && !!turn.step, odd = isApart && turnOdd(clock, turn.at * turn.part, turn.period);
    if (u.uApart != null) say.uniform1i(u.uApart, isApart ? 1 : 0);
    setHues(u, isCaught && (odd ? turn.huesOn : turn.hues), isApart && (odd ? turn.hues : turn.huesOn));
  }
  /** So many cells of a layer beside the piece, or of the film's where these are wider, in parts of the picture. */
  const besideLayer = (cells) => layerSides.map((n, i) => cells / Math.min(n, ring.inkSides()[i]));
  /** The two layers made for this frame, where those there are are of an earlier moment, or not worked out as far beside the piece as a window wants them. Gives whether there are any. */
  function freshLayers(ctx, turn, domain, ball, isWindowed) {
    if (!ensureLayers(ctx, turn, domain, ball)) return !!noRoom();
    // (once for each step of the fluid. The ball's steps may be held back while the jets go on, so there for each time of the clock too; but not by that alone, for it stands while a hand draws on a stopped print)
    const moment = ball ? `${clock}|${serial}` : serial;
    const wanted = isWindowed ? BESIDE.window : BESIDE.layer;
    if (shownOk && shownOf === moment && (beside >= wanted || domain.kind === 'E')) return true;
    shownOk = false; beside = wanted;
    const now = ring.now(clock), then = ring.inkAt(turn, clock);
    if (!now || !then) { misses++; return false; }
    if (ball) ctx.setVp(0, 0);
    // (what a hand has drawn lies over the ink that was blown, until the newest picture of the film has all of it: from there on every frame of now goes back to that one)
    const mine = drew && clock < hadAt ? attempt(() => ring.onPage(ctx, programFor('shot', ball), strokes.read, wrapOf(gl, domain), ball ? ball.source().aim : null)) : null;
    drawLayer(ctx, turn, domain, ball, blownFbo, now, false, mine);
    drawLayer(ctx, turn, domain, ball, caughtFbo, then, true);
    // (how many cells of the film they have at the least: a film that goes over to finer pictures has coarse ones for a period, and a print that stands keeps those it has)
    cells = [0, 1].map((i) => Math.min(layerSides[i], ...[now.w1, then.w1].map(({ ink: k }) => [ring.ink(k).w, ring.ink(k).h][i])));
    shownOk = true; shownOf = moment; shown++;
    return true;
  }

  /** What the picture is told of the two inks: the layers, on the units from `unit` on, and how much is shown of each; and how much of the film there is (`much`). */
  function setMeeting(u, unit, much = gain) {
    say.uniform1i(u.uBlown, blownFbo.attach(unit)); say.uniform1i(u.uCaught, caughtFbo.attach(unit + 1));
    say.uniform2f(u.uMuch, clamp01(band.own), clamp01(band.ink));
    say.uniform1f(u.uGain, much);
  }
  /** The picture of a flat or a hyperbolic piece, of its two layers; `out`: another than the one that is shown; `much`: how much of the film is in it. */
  function overPiece(ctx, domain, { own: its, stars, shine }, out = pieceFbo, much = gain) {
    const { prog, u } = programFor('show');
    gl.useProgram(prog);
    say.uniform1i(u.uOwn, its.attach(0));
    setMeeting(u, 1, much);
    setPiece(ctx, u, domain, null); setBeside(u, domain, null, besideLayer(BESIDE.shown));
    // (where a place beside a piece of the hyperbolic plane comes home. A flat one asks no table, and its sampler is told the unit of a picture that stands there anyhow)
    const home = domain.kind === 'H' ? lutHome.attach(4) : 1;
    say.uniform1i(u.uHomes, domain.kind === 'H' ? 1 : 0); say.uniform1i(u.uHome, home); say.uniform1i(u.uTurns, home);
    say.uniform1i(u.uStars, (stars || its).attach(3)); say.uniform1f(u.uShine, stars ? shine : 0);
    say.uniform2f(u.uSides, out.w, out.h);
    ctx.blit(out.fbo, out.w, out.h);
    return out;
  }

  let cube = null, cubeOf = '';
  /** The ball's cube of the same. While nothing that it is made of is another it is that of the frame before: a print that stands, under a hand that turns the view. */
  function overBall(ctx, ball, { fine }) {
    // (told apart by eighths of an octave, so that a zoom does not have it made anew at every frame)
    const most = ball.fine(), each = fine > 0 ? Math.min(most, 2 ** (Math.ceil(8 * Math.log2(fine)) / 8)) : most, of = `${ball.stands()}|${shown}|${gain}|${band.own}|${band.ink}|${each}`;
    if (cube && of === cubeOf) return cube;
    const p = programFor('show', ball), { u } = p;
    cube = ball.show(p, () => { setMeeting(u, 1); mouths.tellPartner(u, 3); say.uniform1f(u.uFine, each); });
    cubeOf = of;
    ctx.setVp(0, 0);
    return cube;
  }

  /**
   * Before a frame is drawn: the two layers at the clock's time, and the picture of the piece of them. The same layers are
   * taken again where nothing has stepped since (a frame of a stopped print, under a hand that moves the view).
   */
  function show(ctx, turn, domain, frame) {
    layersOut.shown = layersOut.caught = null; setSeen(frame.need, frame.near);
    const ball = ballOf(ctx, domain);
    if (!turn || !domain || !on || !baked || stuck || !(gain > 0) || keyOf(turn, pieceKey(ctx, domain)) !== filmKey) return notShown();
    if (!ball && !frame.own) return notShown();
    if (!freshLayers(ctx, turn, domain, ball, frame.isWindowed)) return null;
    // (the picture: on a flat or a hyperbolic piece at every frame, on the ball where something is another. It is a picture of its own, or on the ball the scratch cube of the ink's step, which nothing reads between two steps. So nothing of
    // the film's ink can reach the fluid's.)
    const out = ball ? overBall(ctx, ball, frame) : overPiece(ctx, domain, frame);
    if (!out) return null;
    Object.assign(layersOut, { shown: ball ? null : out, blown: blownFbo, caught: caughtFbo, sides: layerSides, cells, gain, much: [clamp01(band.own), clamp01(band.ink)], page: ball ? ball.page : null, finer: ball ? windowSide(filmDev(ctx)) : 0 });
    return out;
  }

  // ---- while the film is all that is seen (fluid-gl-film.js, readUnseen)

  const isOf = (ctx, turn, domain) => on && baked && !stuck && keyOf(turn, pieceKey(ctx, domain)) === filmKey;
  /** The ink that the fluid carries by itself has rested for as long as a film was shown alone, and is seen again or read: what the last frame had, both inks as they met there and without a star, is it from now on. (No frame has been drawn since the last of the film's: the two layers are that one's.) */
  function leaveInk(ctx, domain) {
    const ball = ballOf(ctx, domain);
    if (!caughtFbo || layerPiece !== filmKey) return;
    if (ball) { const p = programFor('show', ball), { u } = p; ball.takeInk(p, () => { setMeeting(u, 1, 1); mouths.tellPartner(u, 3); say.uniform1f(u.uFine, ball.fine()); }); return; }
    overPiece(ctx, domain, { own: ctx.dyeFbo.read, stars: null, shine: 0 }, ctx.dyeFbo.write, 1);
    ctx.dyeFbo.swap();
  }

  // ---- letting go, and what it says

  /** The tables, the wind and the layers are gone from the card, or let go of. */
  function forgetPictures() {
    strokes = null; drew = false;
    lutSim = lutHome = windFbo = blownFbo = caughtFbo = pieceFbo = layerSides = cube = null;
    lutKey = lutDims = windDims = layerDims = cubeOf = '';
    shownOk = baked = false; depths.letGo();
  }
  /** Every picture of the film, given back. */
  function letGo() {
    leaving();
    letStrokes();
    ring.drop();
    freeTargets(gl, [lutSim, lutHome, windFbo, blownFbo, caughtFbo, pieceFbo]); depths.free();
    mouths.drop();
    if (ballHeld) { ballHeld.letGo(); ballHeld = null; }
    forgetPictures();
  }
  const texelsOf = (f) => (f ? f.w * f.h : 0);
  const bytes = () => ring.bytes() + (ballHeld ? ballHeld.bytes() : 0) + 4 * texelsOf(windFbo) + 8 * (texelsOf(blownFbo) + texelsOf(caughtFbo) + texelsOf(pieceFbo) + (strokes ? strokes.texels : 0)) + 16 * (texelsOf(lutSim) + texelsOf(lutHome)) + depths.bytes() + mouths.bytes();

  return {
    wind, ink: inkStep, show, strokes: strokesOf, read, give, walk, leaveInk,
    hasBoth: (ctx, turn, domain) => isOf(ctx, turn, domain) && !!ring.now(clock) && !!ring.inkAt(turn, clock),
    goesOn: (ctx, turn, domain) => films && isOf(ctx, turn, domain) && ring.goesOn(clock),
    layers: () => (layersOut.caught ? layersOut : null),
    setFilms(k) { if (films && !k) ring.forget(); films = k; },
    setClock(t, given) { if (Number.isFinite(t)) { if (t < clock - 1e-6) ring.forget(); else if (t > clock + 1e-6) ring.gave(given); clock = t; } },
    setGain(k) { gain = clamp01(Number(k) || 0); },
    setNozzle(r) { nozzle = r > 0 ? r : 0; },
    setSeen,
    setJets(set) { jets = set?.jets ? set : NO_JETS; },
    setBand(o = {}) { for (const k of Object.keys(band)) if (Number.isFinite(o[k])) band[k] = o[k]; shownOk = false; return { ...band }; },
    made: () => made,
    /** Whether there is a film that no solve has still to find: all of it is there, or its flow was given and the walks over that are on their way (give). */
    isKnown: () => on && ring.begun() && !ring.isFinding(), hasBegun: () => ring.begun(),
    /** Whether the card is still making what the film is drawn with, all of which is asked for by this. (Not where it has refused one: there is nothing to wait for.) */
    isAwaited(ctx, turn, domain) {
      const ball = ballOf(ctx, domain);
      if (domain.kind === 'S' && !ball) return true;
      const names = programsOf(domain.kind, ball), all = haveAll(names);
      return !ctx.farRefused() && (ctx.farAwaited() || (!all && !programs.failed(names)));
    },
    isStuck: (ctx, turn, domain) => stuck && !!turn && keyOf(turn, pieceKey(ctx, domain)) === filmKey,
    dispose() { letGo(); programs.forget(); frees.forget(); filmKey = ''; stuck = made = false; },
    /** The card's context is gone, and all of the film with it. */
    lost() { ring.lost(); mouths.lost(); ballHeld = null; forgetPictures(); programs.forget(); frees.forget(); filmKey = ''; stuck = made = false; },
    stats() {
      const { full, ...of } = ring.stats(), [w, h] = of.inkSides;
      return { on, ready: on && !problem && baked && full, ...of, inkRes: Math.round(Math.sqrt(w * h)), shownSides: layerSides || [0, 0], bytes: bytes(), gain, clock, lag: on ? turnLag(clock, own.at * own.part, own.period) : 0, wind: share, shown, bakes, misses, problem, stuck };
    },
  };
}
