// fluid-sparks-gl.js — GPU spark & floating speck pool, advection/drawing, and domain remap helpers for fluid-gl.js.
//
// All of them are texels of one row (`state`): the sparks, thrown by the jets and wells (fluid-spark-births.js), then the specks
// afloat. A step carries the row with the flow, draws its points into a layer of their own (`ink`) that fades, and
// lays that layer over the dye for the display (`lit`).
//
// Where the dye has a finer grid because a figure wears it (plan-surface.js, coatInk), the layer has STARS cells a side still, as fine as they were seen there before, and is not laid over the dye by a pass of its own (`apart`): the
// display reads the two (fluid-shaders-parts-h.js, uHypSparkOver). At 2048 cells a side that pass and the fading took the M4's card 2.2 to 3 ms of a frame, more than the dye's own way did (Tue 29 Dec 2026).

import { QUAD_VS, compileProgramBatch as glCompileProgramBatch, createFbo, createDoubleFbo, deleteFbo } from './gl-utils.js';
import { MAX_FLUID_WALLS, SPARK_N, SPARK_EMITTERS, SPECK_N } from './fluid-shaders-sim.js';
import { SPARK_UPDATE_FS, SPARK_DRAW_VS, SPARK_DRAW_FS, SPARK_FADE_FS, SPARK_LIT_FS } from './fluid-shaders-display.js';
import { createSparkBirths } from './fluid-spark-births.js';
import { bindInks } from './fluid-display-uniforms.js';
import { acrossOf } from './fluid-sheets.js';

export { SPARK_N, SPARK_EMITTERS, SPECK_N };

const SPARK_DEAD = 1.0e6;
/** At the end of a rosette's fluid this part of the ink goes in one step (and less further in: rosetteInk). */
export const ROSETTE_INK_OUT = 0.035;
/** How long the spark in the slot `i` lives, as a part of the engine's `life` (the shaders say the same). */
export const sparkLifePart = (i) => 0.55 + 0.9 * ((i * 0.6180339887) % 1);
/** The sparks' look as the engine opens with it (setSparkLook says what each number is). */
export const SPARK_LOOK = { life: 1.0, tau: 0.25, size: 0.88, trail: 0.45, halo: 0.08, show: 1 };
/** How long the sparks take to leave the picture when the quality takes them out, and to come back with it (s). */
const SPARK_LEAVE = 0.6;

const SPARK_ROW = SPARK_N + SPECK_N;
/** So many cells a side their layer has at the most under a figure that wears the print. */
export const STARS = 1024;
/** The specks as the engine opens: none (the page asks for them in the Jets; setSpecks says what each number is). */
export const SPECK_LOOK = { n: 0, life: 40, size: 0.011, rest: 0.7, halo: 0.3, tint: [1, 0.97, 0.86] };
/** How long the speck k stays, as a part of the engine's `life` (the shaders say the same). */
export const speckLifePart = (k) => 0.7 + 0.6 * ((k * 0.6180339887) % 1);

const clampNum = (x, d, lo, hi) => (Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : d);

/**
 * Create the GPU spark & speck state/pool controller bound to a `createFluidGL` instance (`deps`: how it asks that engine).
 */
export function createSparkSystem(deps) {
  // (the four programs, of a step, the points, the fading and the laying over the dye; and the three targets)
  let progs = null;
  let stateFbo = null, inkFbo = null, litFbo = null;
  let ok = false;                                // the programs and the targets are there
  let lit = false;                               // the last step laid the layer over the dye, or it is to be seen over it (apart)
  let apart = false;                             // the layer has a grid of its own, and there is no litFbo
  let head = 0;                                  // the slot of the row that the next spark takes
  let born = 0, aliveUntil = 0, glowUntil = 0;   // how many there have been, and until when one is alive or its trail is seen
  let inkDirty = false;                          // there is something in the layer
  const look = { ...SPARK_LOOK, show: true };
  // How much of the sparks the picture shows: all of it, but while a lower quality takes them out or a higher one gives
  // them back. They are the fine detail of the Jets: taken out in one frame the picture was a quarter softer at once, in
  // the middle of a slow drag on a phone ("Maybe the quality should drop gradually", Fri 11 Dec 2026, 17:57).
  let shown = 1;
  const death = new Float64Array(SPARK_N);       // when the spark of each slot dies
  const births = createSparkBirths(deps);

  // (`want`: how many specks were asked for; `n`: the slots they take, whole ones)
  const specks = { want: SPECK_LOOK.n, n: Math.ceil(SPECK_LOOK.n), life: SPECK_LOOK.life, size: SPECK_LOOK.size, rest: SPECK_LOOK.rest, halo: SPECK_LOOK.halo, seed: 0, tint: [...SPECK_LOOK.tint] };
  const speckOffBuf = new Float32Array(SPECK_N * 4);
  for (let i = 0; i < SPECK_N; i++) speckOffBuf[4 * i + 2] = SPARK_DEAD;

  /** The card, where the pool is on it and may be written to; else null. */
  const card = () => { const gl = deps.getGl(); return ok && gl && !deps.isLost() ? gl : null; };

  function inkWipe() {
    const gl = card();
    inkDirty = false;
    if (!gl || !inkFbo) return;
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, inkFbo.fbo);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function uploadDeadRows(clearSparks, clearSpecks) {
    const gl = card();
    if (!gl || !stateFbo) return;
    for (const { tex } of [stateFbo.read, stateFbo.write]) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      if (clearSparks) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, SPARK_N, 1, gl.RGBA, gl.FLOAT, births.rows);
      if (clearSpecks) gl.texSubImage2D(gl.TEXTURE_2D, 0, SPARK_N, 0, SPECK_N, 1, gl.RGBA, gl.FLOAT, speckOffBuf);
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  function kill(keepSpecks = false) {
    births.forget();
    lit = false;
    aliveUntil = glowUntil = 0;
    death.fill(0);
    if (!card()) return;
    for (let i = 0; i < SPARK_N; i++) {
      births.rows[4 * i] = births.rows[4 * i + 1] = births.rows[4 * i + 3] = 0;
      births.rows[4 * i + 2] = SPARK_DEAD;
    }
    uploadDeadRows(true, !keepSpecks);
    if (!keepSpecks) specks.seed = (specks.seed + 0.6180339887) % 1;
    inkWipe();
  }

  /** The sparks born since the last step written into the row, over the oldest. */
  function upload() {
    const gl = deps.getGl();
    const simTime = deps.getSimTime();
    const n = births.count();
    if (n === 0) return;
    births.forget();
    gl.bindTexture(gl.TEXTURE_2D, stateFbo.read.tex);
    let done = 0;
    while (done < n) {
      const run = Math.min(n - done, SPARK_N - head);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, head, 0, run, 1, gl.RGBA, gl.FLOAT, births.rows.subarray(4 * done, 4 * (done + run)));
      for (let i = 0; i < run; i++) {
        const until = simTime + look.life * sparkLifePart(head + i);
        death[head + i] = until;
        if (until > aliveUntil) aliveUntil = until;
      }
      head = (head + run) % SPARK_N;
      done += run;
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
    born += n;
    glowUntil = aliveUntil + 0.6;
  }

  /** The step of a quality that has no sparks: what is seen of them fades, and then nothing of them is worked out. */
  function leave(dt) {
    if (lit && shown > 0) step(dt, 0);
    if (lit && shown > 0) return;
    if (lit || shown > 0) kill();
    shown = 0;
  }

  /** The row carried by the flow for `dt` seconds. */
  function carry(dt) {
    const gl = deps.getGl(), d = deps.getDomain(), p = progs.update, u = p.u;
    gl.useProgram(p.prog);
    gl.uniform1i(u.uState, stateFbo.read.attach(0));
    gl.uniform1i(u.uVelocity, deps.getVelRead().attach(1));
    gl.uniform1i(u.uFoldDye, deps.attachFoldDye(2));
    gl.uniform1i(u.uFoldSim, deps.attachFoldSim(3));
    deps.setDomainModeUniforms(u);
    gl.uniform1i(u.uRes, deps.getDyeRes());
    gl.uniform1f(u.uDt, dt);
    gl.uniform1f(u.uLife, look.life);
    gl.uniform1f(u.uKickTau, look.tau);
    gl.uniform1fv(u.uKick, births.kick);
    gl.uniform1i(u.uSpeckFrom, SPARK_N);
    gl.uniform1f(u.uSpecks, specks.want);
    gl.uniform1f(u.uSpeckLife, specks.life);
    gl.uniform1f(u.uSeed, specks.seed);
    if (u.uWallCount != null) gl.uniform1i(u.uWallCount, d && d.kind === 'H' && d.walls ? Math.min(MAX_FLUID_WALLS, d.walls.length) : 0);
    deps.blit(stateFbo.write.fbo, SPARK_ROW, 1);
    stateFbo.swap();
  }

  /** How many slots back from the next one the oldest spark that is alive stands: what lies further round the ring is dead, and is not drawn. */
  function sparksBack(now) {
    let n = SPARK_N;
    while (n > 0 && !(death[(head - n + SPARK_N) % SPARK_N] > now)) n--;
    return n;
  }

  /** The layer opened, and what was drawn before in it faded: `keep`, the part that is left. */
  function fadeInk(keep) {
    const gl = deps.getGl(), res = inkFbo.w;
    gl.bindFramebuffer(gl.FRAMEBUFFER, inkFbo.fbo);
    gl.viewport(0, 0, res, apart ? res : deps.getDyeRows());
    gl.enable(gl.BLEND);
    gl.blendColor(keep, keep, keep, keep);
    gl.blendFunc(gl.ZERO, gl.CONSTANT_COLOR);
    gl.useProgram(progs.fade.prog);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // (the points are placed by the whole picture)
    gl.viewport(0, 0, res, res);
    deps.setViewportCache(res, res);
    inkDirty = true;
  }

  /** The points drawn into the layer: the living sparks (`alive`) with their halos, and the specks; each with its images over the piece's walls (SPARK_DRAW_VS). */
  function drawPoints(alive) {
    const gl = deps.getGl(), d = deps.getDomain(), res = inkFbo.w, { domHx, domHy } = deps.getDomBox(), across = deps.getAcross(), p = progs.draw, u = p.u;
    // (a texel of the layer as two steps on the surface, and the shorter way across it, by which a point is no smaller)
    let ta = (2 * across * domHx) / res, tb = 0, tc = 0, td = (2 * across * domHy) / res;
    if (d.kind === 'E') { ta = d.e1[0] / res; tb = d.e1[1] / res; tc = d.e2[0] / res; td = d.e2[1] / res; }
    const det = Math.abs(ta * td - tb * tc);
    const q = 0.5 * (ta * ta + tb * tb + tc * tc + td * td);
    const sigma = Math.sqrt(Math.max(1e-14, q - Math.sqrt(Math.max(0, q * q - det * det))));
    const max = typeof gl.blendEquation === 'function' && gl.MAX !== undefined;
    if (max) gl.blendEquation(gl.MAX);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(p.prog);
    gl.uniform1i(u.uState, stateFbo.read.attach(0));
    deps.setDomainModeUniforms(u);
    gl.uniform1i(u.uRes, res);
    gl.uniform1f(u.uLife, look.life);
    gl.uniform4f(u.uTexel, ta, tb, tc, td);
    gl.uniform1f(u.uSigma, sigma);
    gl.uniform4fv(u.uTint, births.tint);
    gl.uniform1fv(u.uRad, births.size);
    gl.uniform1i(u.uSpeckFrom, SPARK_N);
    const images = d.kind === 'E' ? 4 * Math.min(12, Math.max(1, d.syms ? d.syms.length : 1)) : 1 + Math.min(MAX_FLUID_WALLS, d.walls ? d.walls.length : 0);
    const drawPts = (first, n, scale, gain) => {
      gl.uniform1i(u.uFirst, first);
      gl.uniform1i(u.uMany, n);
      gl.uniform1f(u.uScale, scale);
      gl.uniform1f(u.uGain, gain);
      gl.drawArrays(gl.TRIANGLES, 0, 6 * n * images);
    };
    const back = alive ? sparksBack(deps.getSimTime()) : 0, first = (head - back + SPARK_N) % SPARK_N;
    if (back > 0) {
      if (look.halo > 0) drawPts(first, back, 2.2 * look.size, look.halo);
      drawPts(first, back, look.size, 1);
    }
    if (specks.n > 0) {
      gl.uniform1f(u.uSpecks, specks.want);
      gl.uniform1f(u.uSpeckLife, specks.life);
      gl.uniform4f(u.uSpeckTint, specks.tint[0], specks.tint[1], specks.tint[2], specks.rest);
      gl.uniform1f(u.uSpeckRad, specks.size);
      gl.uniform1f(u.uTime, deps.getSimTime());
      if (specks.halo > 0) { gl.uniform1f(u.uSpeckHalo, 1); drawPts(SPARK_N, specks.n, 4, specks.halo); }
      gl.uniform1f(u.uSpeckHalo, 0);
      drawPts(SPARK_N, specks.n, 1, 1);
    }
    if (max) gl.blendEquation(gl.FUNC_ADD);
  }

  /** The dye with the layer over it, for the display. (Not while a film is all that is seen of the ink, which has the layer laid over its own: fluid-gl-film.js, readUnseen) */
  function layOverDye() {
    lit = true;
    if (apart || deps.isUnseen?.()) return;
    const gl = deps.getGl(), res = deps.getDyeRes(), p = progs.lit, u = p.u;
    gl.useProgram(p.prog);
    deps.setDomainModeUniforms(u, true);
    gl.uniform1i(u.uDye, deps.getDyeRead().attach(0));
    gl.uniform1i(u.uSpark, inkFbo.attach(1));
    gl.uniform1i(u.uFoldDye, deps.attachFoldDye(2));
    gl.uniform1f(u.uShown, shown);
    deps.blit(litFbo.fbo, res, deps.getDyeRows());
  }

  function step(dt, to = 1) {
    if (!ok) return;
    shown = to > shown ? Math.min(to, shown + dt / SPARK_LEAVE) : Math.max(to, shown - dt / SPARK_LEAVE);
    const simTime = deps.getSimTime(), perfHooks = deps.getPerfHooks();
    upload();
    const alive = simTime < aliveUntil, some = alive || specks.n > 0;
    // When leaving to tier 2 (`to === 0`), fade existing spark/speck ink over SPARK_LEAVE via uShown
    // rather than wiping inkFbo in a single frame (which produces an abrupt sharpness cliff on 3333).
    if (!some && !(simTime < glowUntil) && !(to === 0 && shown > 0 && inkDirty)) {
      lit = false;
      if (inkDirty) inkWipe();
      return;
    }
    if (some) carry(dt);
    // While leaving to tier 2 without speck redraws, hold inkFbo gently instead of decaying specks by 0.45/frame.
    const trail = (to === 0 && !(specks.n > 0)) ? Math.max(look.trail, 0.96) : look.trail;
    fadeInk(Math.pow(trail, dt * 60.0));
    if (some) drawPoints(alive);
    const gl = deps.getGl();
    gl.disable(gl.BLEND);
    if (perfHooks && typeof perfHooks.addCount === 'function') perfHooks.addCount('fboPasses', 1);
    layOverDye();
  }

  function count() {
    const simTime = deps.getSimTime();
    if (!(simTime < aliveUntil)) return 0;
    let n = 0;
    for (let i = 0; i < SPARK_N; i++) if (death[i] > simTime) n++;
    return n;
  }

  // ---- the programs and the targets

  // (each with what it draws into: fluid-gl-warm.js. The row is kept in the numbers of the fold's tables)
  const getProgramSpecs = () => [
    [QUAD_VS, SPARK_UPDATE_FS, { into: 'table' }],
    [SPARK_DRAW_VS, SPARK_DRAW_FS, { into: 'points' }],
    [QUAD_VS, SPARK_FADE_FS, { into: 'fade' }],
    [QUAD_VS, SPARK_LIT_FS, { into: 'dye' }],
  ];

  function applyCompiledPrograms(list) {
    lit = false;
    ok = Array.isArray(list) && list.length === 4 && list.every(Boolean);
    progs = ok ? { update: list[0], draw: list[1], fade: list[2], lit: list[3] } : null;
    return ok;
  }

  function initPrograms(rgba32fNearestCap, compileProgramBatch = null) {
    let list = null;
    if (rgba32fNearestCap) {
      const batchCompile = compileProgramBatch || ((specs) => glCompileProgramBatch(deps.getGl(), specs));
      try { list = batchCompile(getProgramSpecs()); } catch { list = null; }
    }
    applyCompiledPrograms(list);
  }

  /** The layer, of `own` cells a side, and the lit dye at the ink's size, where the two have one grid. */
  function createGridFbos(gl, res, fmt, own) {
    apart = own !== res;
    inkFbo = createFbo(gl, own, own, fmt.internal, fmt.format, fmt.type, fmt.filter);
    litFbo = apart ? null : createFbo(gl, res, res, fmt.internal, fmt.format, fmt.type, fmt.filter);
  }

  function initFbos(dyeRes, dyeFmt, own = dyeRes) {
    const gl = deps.getGl();
    stateFbo = inkFbo = litFbo = null;
    if (!ok) return;
    try {
      stateFbo = createDoubleFbo(gl, SPARK_ROW, 1, gl.RGBA32F, gl.RGBA, gl.FLOAT, gl.NEAREST);
      createGridFbos(gl, dyeRes, dyeFmt, own);
      kill();
    } catch {
      ok = lit = false;
    }
  }

  /** The layer at another size. Gives the old one where it is worth carrying over (remapOldInk), after which the ink has it over it again (layAgain). (`keepSpecks`: they stay where the layer does not, for they are carried over by themselves: remapH;  own: how many cells a side the layer has) */
  function resizeGridFbos(canKeep, dyeRes, dyeFmt, keepSpecks = false, own = dyeRes) {
    const gl = deps.getGl();
    const old = (canKeep && ok && inkFbo && (glowUntil > 0 || (inkDirty && shown > 0))) ? inkFbo : null;
    if (!ok) return old;
    try {
      deleteFbo(gl, litFbo);
      if (inkFbo && inkFbo !== old) deleteFbo(gl, inkFbo);
      inkFbo = litFbo = null;
      createGridFbos(gl, dyeRes, dyeFmt, own);
      if (!canKeep) kill(keepSpecks);
    } catch {
      ok = lit = false;
    }
    return old;
  }

  // ---- a new piece of surface, or a new size: what is there carried over by the engine's remap program

  function remapOldInk(oldInk, remapP) {
    const gl = deps.getGl();
    if (oldInk && ok && inkFbo) {
      gl.uniform1i(remapP.u.uSrc, oldInk.attach(0));
      gl.uniform1i(remapP.u.uRes, inkFbo.w);
      deps.blit(inkFbo.fbo, inkFbo.w, inkFbo.w);
    }
    deleteFbo(gl, oldInk);
  }

  /** The row carried over by the remap program in use, whose motion is set; or in several passes, each of which `ready` sets its own motion for and which take over what is not another's. */
  function remapState(u, passes = 1, ready = null) {
    const gl = deps.getGl();
    gl.uniform1i(u.uSrc, stateFbo.read.attach(0));
    gl.uniform1i(u.uRes, SPARK_ROW);
    gl.uniform1i(u.uIsVel, 2);
    for (let i = 0; i < passes; i++) { ready?.(i); if (i) gl.drawArrays(gl.TRIANGLES, 0, 3); else deps.blit(stateFbo.write.fbo, SPARK_ROW, 1); }
    stateFbo.swap();
  }

  /** Is there anything in the row: a speck, or a spark that is alive? */
  const hasRow = () => !!(ok && stateFbo && (specks.n > 0 || deps.getSimTime() < aliveUntil));
  /** What the sparks have drawn, where any of it is seen; and another picture as large for it, in exchange for that one (fluid-slide-gl.js). */
  const drawn = () => (ok && inkFbo && (glowUntil > 0 || inkDirty) ? inkFbo : null);
  function takeDrawn(fbo) { const was = inkFbo; inkFbo = fbo; return was; }

  /**
   * `ways`: from the old piece's frame to that of the new one's first sheet, for each of the sheets that the old one had, or once; `spread`: over all of the new one's sheets (tc-inks.js, specksBetween). `places`: instead of those, a picture laid out as the old
   * piece's, with where each of its places lies on the disc of the new one (fluid-slide-gl.js): by that the living sparks go over too. So they do by one motion that has every place right (`isWhole`).
   */
  function remapH(oldDomain, newDomain, { ways, spread }, mat3Scratch, places = null, isWhole = false) {
    const all = !!places || isWhole;
    if (all) births.forget();                 // (they were to be born on the old piece)
    if (!ok || !stateFbo || !(all ? hasRow() : specks.n > 0)) return;
    const gl = deps.getGl();
    const remapP = deps.ensureRemapP();
    if (!remapP || remapP.u.uRemapInv == null) return;
    const u = remapP.u, oldBox = deps.domainBox(oldDomain), newBox = deps.domainBox(newDomain), across = deps.getAcross(), was = acrossOf(oldDomain.colorSym?.sheets || 0);
    gl.useProgram(remapP.prog);
    if (u.uMode != null) gl.uniform1i(u.uMode, 0);
    gl.uniform1i(u.uWallCount, Math.min(MAX_FLUID_WALLS, newDomain.walls ? newDomain.walls.length : 0));
    gl.uniform1i(u.uMaxFoldSteps, deps.getMaxFoldSteps());
    gl.uniform2f(u.uNewDomCenter, newBox.cx, newBox.cy);
    gl.uniform2f(u.uNewDomHalf, across * newBox.hx, across * newBox.hy);
    gl.uniform2f(u.uOldDomCenter, oldBox.cx, oldBox.cy);
    gl.uniform2f(u.uOldDomHalf, oldBox.hx, oldBox.hy);
    bindInks(gl, u, newDomain.colorSym || null, null);
    if (u.uSpread != null) gl.uniform1i(u.uSpread, spread ? 1 : 0);
    if (u.uByPlaces != null) gl.uniform1i(u.uByPlaces, places ? 1 : 0);
    if (places) { gl.uniform1i(u.uPlaces, places.attach(2)); remapState(u); return; }
    remapState(u, ways.length, (s) => {
      gl.uniformMatrix3fv(u.uRemapInv, false, deps.toColMajor3(ways[s], mat3Scratch));
      if (u.uOldSquare != null) gl.uniform3f(u.uOldSquare, s % was, Math.floor(s / was), was);
    });
  }

  function remapE(remapP, { Uinv, Tinv = [0, 0] }, dyeRes, dyeTmpFbo) {
    const gl = deps.getGl(), u = remapP.u;
    if (ok && inkFbo && dyeTmpFbo && (glowUntil > 0 || inkDirty)) {
      gl.uniform1i(u.uSrc, inkFbo.attach(0));
      gl.uniform1i(u.uRes, dyeRes);
      gl.uniform1i(u.uIsVel, 0);
      deps.blit(dyeTmpFbo.fbo, dyeRes, dyeRes);
      gl.uniform4f(u.uEuclidU, 1, 0, 0, 1);
      gl.uniform3f(u.uEuclidT, 0, 0, 0);
      gl.uniform1i(u.uSrc, dyeTmpFbo.attach(0));
      deps.blit(inkFbo.fbo, dyeRes, dyeRes);
    }
    if (ok && stateFbo && (aliveUntil > 0 || specks.n > 0)) {
      gl.uniform4f(u.uEuclidU, Uinv[0], Uinv[1], Uinv[2], Uinv[3]);
      gl.uniform3f(u.uEuclidT, Tinv[0], Tinv[1], 0);
      remapState(u);
    }
  }

  /**
   * The picture of both made again, once the ink under it has been carried over. (A step does it anyway. While the print is stopped there is none, and until Sat 26 Dec 2026 the picture of the last step was shown on the
   * new torus as it lay on the old: after a Cut of 2222, and where a slider changed the two sides. And where the ink goes to another grid, as a zoom begins or ends, the picture comes before the next step:
   * until Sun 27 Dec 2026 that one had no star in it)
   */
  const layAgain = () => { if (lit && (litFbo || apart)) layOverDye(); };

  // ---- what may be set, and what is said

  function setSparkLook(o = null) {
    if (o) {
      look.life = clampNum(o.life, look.life, 0.1, 6);
      look.tau = clampNum(o.tau, look.tau, 0.02, 3);
      look.size = clampNum(o.size, look.size, 0.2, 6);
      look.trail = clampNum(o.trail, look.trail, 0, 0.99);
      look.halo = clampNum(o.halo, look.halo, 0, 1);
      if (o.show !== undefined) look.show = !!o.show;
    }
    return { ...look, show: look.show ? 1 : 0 };
  }

  function setSpecks(o = null) {
    if (o) {
      const was = specks.n;
      specks.want = clampNum(o.n, specks.want, 0, SPECK_N);
      specks.n = Math.ceil(specks.want - 1e-9);
      specks.life = clampNum(o.life, specks.life, 0.5, 600);
      specks.size = clampNum(o.size, specks.size, 0, 1);
      specks.rest = clampNum(o.rest, specks.rest, 0, 1);
      specks.halo = clampNum(o.halo, specks.halo, 0, 1);
      if (Array.isArray(o.tint) && o.tint.length >= 3) {
        for (let i = 0; i < 3; i++) specks.tint[i] = clampNum(o.tint[i], specks.tint[i], 0, 1);
      }
      if (was > 0 && specks.n === 0) uploadDeadRows(false, true);
    }
    return { n: specks.want, life: specks.life, size: specks.size, rest: specks.rest, halo: specks.halo, tint: [...specks.tint] };
  }

  function readSpecks() {
    const out = [];
    const gl = card();
    if (!gl || !stateFbo || !deps.isReady() || specks.n <= 0 || typeof gl.readPixels !== 'function') return out;
    const buf = new Float32Array(4 * specks.n);
    try {
      gl.bindFramebuffer(gl.FRAMEBUFFER, stateFbo.read.fbo);
      gl.readPixels(SPARK_N, 0, specks.n, 1, gl.RGBA, gl.FLOAT, buf);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    } catch {
      return out;
    }
    for (let i = 0; i < specks.n; i++) out.push([buf[4 * i], buf[4 * i + 1], buf[4 * i + 2], buf[4 * i + 3]]);
    return out;
  }

  function resetState() {
    ok = lit = apart = false;
    progs = stateFbo = inkFbo = litFbo = null;
  }
  /** Whether the picture shows the dye with the layer over it. */
  const showsLit = () => look.show && lit && !!(apart ? inkFbo : litFbo);

  return {
    getProgramSpecs,
    applyCompiledPrograms,
    initPrograms,
    initFbos,
    resizeGridFbos,
    remapOldInk,
    remapH, hasRow, drawn, takeDrawn,
    remapE,
    layAgain,
    resetOnInit: resetState,
    onContextLost: resetState,
    wrapTextures(list) {
      if (litFbo) list.push(litFbo);
      if (inkFbo) list.push(inkFbo);
    },
    kill,
    spawn(pkt) { if (ok) births.spawn(pkt); },
    step,
    leave,
    count,
    setSparkLook,
    setSpecks,
    readSpecks,
    // The zoom solver transports dye alone. Its display needs the same
    // transient layer and governor fade as the already-lit parent.
    get ink() { return showsLit() ? inkFbo : null; },
    get inkGain() { return shown; },
    /** Is the layer to be laid over the dye by the display itself, on the piece's own ink too? */
    get apart() { return apart && showsLit(); },
    /** The same for a program that lays the layer over the ink of a flat surface's window (fluid-shaders-display-e.js, withStarsE). `on`: the window is shown. (Units 0 to 4 are the ink, the window's, a sheet's two and the light's average) */
    bindOver(u, on) {
      if (u.uChildStars == null) return;
      const gl = deps.getGl(), has = on && showsLit();
      gl.uniform1i(u.uChildStars, has ? inkFbo.attach(5) : 0);
      gl.uniform1f(u.uChildStarGain, has ? shown : 0);
    },
    shownDye: (dyeRead) => (showsLit() && !apart ? litFbo : dyeRead),
    isOk: () => ok,
    getStats: (currentDomain) => ({
      sparks: { on: ok, alive: count(), born, lit },
      specks: { on: ok && specks.n > 0 && !(currentDomain && currentDomain.kind === 'S'), n: specks.want },
    }),
  };
}
