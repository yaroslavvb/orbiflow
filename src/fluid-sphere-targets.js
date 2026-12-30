// fluid-sphere-targets.js — the cubes and tables that the ball's fluid is drawn into, a pass over the faces of one, and the pools
// that keep them from one surface to the next.

import { createFbo, deleteFbo, setTexParams } from './gl-utils.js';
import { fmtKeyOf } from './fluid-sphere-formats.js';

/** `ball`: what the engine's parts share (fluid-sphere-gl.js); `formats`: sphereFormats. */
export function createSphereTargets(gl, ball, formats) {
  const { hwMrtWidth, vecFmt, scalarFmt, scalarNearestFmt, foldSimFmt, foldDyeFmt, foldSimArrMrtW, foldDyeArrMrtW } = formats;

  function countPass() {
    const hooks = ball.perfHooks;
    if (hooks && typeof hooks.addCount === 'function') hooks.addCount('fboPasses', 1);
  }

  /** A target for each face of the cube by itself. */
  function singleFaceFbos(tex, clear) {
    const fbos = new Array(6);
    for (let face = 0; face < 6; face++) {
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + face, tex, 0);
      if (clear) gl.clear(gl.COLOR_BUFFER_BIT);
      fbos[face] = fbo;
    }
    return fbos;
  }
  function ensureSingleFaceFbos(cube) {
    if (cube.fbos) return cube.fbos;
    const fbos = singleFaceFbos(cube.tex, false);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    cube.fbos = fbos;
    return fbos;
  }

  /** A target for every `width` faces, which `attach` puts on it. */
  function wideFbos(width, attach, clear) {
    const out = new Array(6 / width);
    for (let p = 0; p < out.length; p++) {
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      const bufs = [];
      for (let k = 0; k < width; k++) {
        const att = gl.COLOR_ATTACHMENT0 + k;
        attach(att, p * width + k);
        bufs.push(att);
      }
      gl.drawBuffers(bufs);
      if (clear) gl.clear(gl.COLOR_BUFFER_BIT);
      out[p] = fbo;
    }
    return out;
  }

  /** A cube of `res` a side, empty. `alsoMrt3`: with targets of three faces beside those of the card's own width. */
  function createCubeFbo(res, fmt, alsoMrt3 = false) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
    setTexParams(gl, gl.TEXTURE_CUBE_MAP, fmt.filter, fmt.filter, gl.CLAMP_TO_EDGE);
    if (gl.TEXTURE_WRAP_R !== undefined) {
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
    }
    // Allocate all 6 faces before attaching/clearing FBOs so the cubemap is cube-complete.
    for (let face = 0; face < 6; face++) {
      gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + face, 0, fmt.internal, res, res, 0, fmt.format, fmt.type, null);
    }
    gl.clearColor(0, 0, 0, 0);
    gl.viewport(0, 0, res, res);
    const attach = (att, face) => gl.framebufferTexture2D(gl.FRAMEBUFFER, att, gl.TEXTURE_CUBE_MAP_POSITIVE_X + face, tex, 0);
    const fbos = hwMrtWidth === 1 ? singleFaceFbos(tex, true) : null;
    const mrtFbos = hwMrtWidth > 1 ? wideFbos(hwMrtWidth, attach, true) : null;
    const mrt3Fbos = (alsoMrt3 && hwMrtWidth === 6) ? wideFbos(3, attach, false) : null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    return {
      tex,
      fbos,
      mrtFbos,
      mrt3Fbos,
      res,
      attach(unit) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
        return unit;
      },
    };
  }

  const createDoubleCubeFbo = (res, fmt, alsoMrt3 = false) => pairOf(createCubeFbo(res, fmt, alsoMrt3), createCubeFbo(res, fmt, alsoMrt3));

  /** Two cubes that take turns. */
  function pairOf(a, b) {
    return {
      res: a.res,
      get read() { return a; },
      get write() { return b; },
      swap() { const t = a; a = b; b = t; },
    };
  }

  function deleteCube(c) {
    if (!c) return;
    for (const list of [c.fbos, c.mrtFbos, c.mrt3Fbos]) if (list) for (let i = 0; i < list.length; i++) gl.deleteFramebuffer(list[i]);
    gl.deleteTexture(c.tex);
  }
  const deleteDoubleCube = (c) => { deleteCube(c.read); deleteCube(c.write); };

  // ---- the fold tables: a small picture a face, or one array of six layers

  function createFaceArrayFbo(res, fmt, bakeMrtW) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    setTexParams(gl, gl.TEXTURE_2D_ARRAY, gl.NEAREST, gl.NEAREST, gl.CLAMP_TO_EDGE);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, fmt.internal, res, res, 6, 0, fmt.format, fmt.type, null);
    gl.clearColor(0, 0, 0, 0);
    gl.viewport(0, 0, res, res);
    const mrtFbos = wideFbos(bakeMrtW, (att, layer) => gl.framebufferTextureLayer(gl.FRAMEBUFFER, att, tex, 0, layer), true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    return {
      tex,
      mrtFbos,
      bakeMrtW,
      res,
      fmtKey: fmtKeyOf(fmt),
      attach(unit) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
        return unit;
      },
    };
  }

  const face2DPool = new Map();
  function acquireFace2DFbos(res, fmt) {
    const key = `${res}|${fmtKeyOf(fmt)}`;
    let faces = face2DPool.get(key);
    if (!faces) {
      faces = Array.from({ length: 6 }, () => createFbo(gl, res, res, fmt.internal, fmt.format, fmt.type, gl.NEAREST));
      face2DPool.set(key, faces);
    }
    return faces;
  }

  // (arrays that no cached sphere holds, up to six of them)
  const faceArrayPool = new Map();
  let faceArrayPoolCount = 0;
  const arrayKey = (res, fmtKey, bakeMrtW) => `${res}|${fmtKey}|${bakeMrtW}`;
  function acquireFaceArrayFbo(res, fmt, bakeMrtW) {
    const bucket = faceArrayPool.get(arrayKey(res, fmtKeyOf(fmt), bakeMrtW));
    if (bucket && bucket.length > 0) {
      faceArrayPoolCount--;
      return bucket.pop();
    }
    return createFaceArrayFbo(res, fmt, bakeMrtW);
  }
  function releaseFaceArrayFbo(arr) {
    if (!arr) return;
    if (faceArrayPoolCount >= 6) {
      deleteFaceArrayFbo(arr);
      return;
    }
    const key = arrayKey(arr.res, arr.fmtKey, arr.bakeMrtW);
    let bucket = faceArrayPool.get(key);
    if (!bucket) { bucket = []; faceArrayPool.set(key, bucket); }
    bucket.push(arr);
    faceArrayPoolCount++;
  }
  function deleteFaceArrayFbo(arr) {
    if (!arr) return;
    for (const fbo of arr.mrtFbos) gl.deleteFramebuffer(fbo);
    gl.deleteTexture(arr.tex);
  }

  // ---- the cubes of the fluid, a set for every side that was asked for

  // Pool per-side velocity/pressure/div/curl cubemaps so switching between high-order (*532, 160)
  // and low-order (2*2, 96) spherical orbifolds avoids GPU texture delete/reallocate stalls.
  // Lazily populated on first setDomain/step so switching directly to G >= 4 (e.g. 222 -> 80) never wastes BASE_SIM_RES allocs.
  const simPool = new Map();
  /** The cubes of the flow at the side ball.simRes, put on `ball`. */
  function ensureSim() {
    let entry = simPool.get(ball.simRes);
    if (!entry) {
      entry = {
        velCube: createDoubleCubeFbo(ball.simRes, vecFmt),
        pressureCube: createDoubleCubeFbo(ball.simRes, scalarFmt),
        divCube: createCubeFbo(ball.simRes, scalarNearestFmt),
        curlCube: createCubeFbo(ball.simRes, scalarFmt),
      };
      simPool.set(ball.simRes, entry);
    }
    ball.velCube = entry.velCube;
    ball.pressureCube = entry.pressureCube;
    ball.divCube = entry.divCube;
    ball.curlCube = entry.curlCube;
  }

  const dyePool = new Map();
  let begun = { side: 0, cubes: [] };           // (cubes of a side that is not whole yet: dyeAhead)
  /**
   * One more of the ink's three cubes at such a side. -> are they all there?
   * While the ball rests that is asked for the side which a step of the quality wants, for that step comes in the hand. (Until Wed 30 Dec 2026 they were there by luck: the page made each ball for a canvas that had no size yet, 300 by 150, and
   * then once more. Since the canvas has its size first they were made in the frame of the step, nine framebuffers.)
   */
  function dyeAhead(side) {
    if (dyePool.has(side)) return true;
    if (begun.side !== side) { begun.cubes.forEach(deleteCube); begun = { side, cubes: [] }; }
    begun.cubes.push(createCubeFbo(side, vecFmt, true));
    if (begun.cubes.length < 3) return false;
    const [a, b, dyeTmpCube] = begun.cubes;
    dyePool.set(side, { dyeCube: pairOf(a, b), dyeTmpCube });
    begun = { side: 0, cubes: [] };
    return true;
  }
  /** The cubes of the ink at the side ball.dyeRes, put on `ball`. */
  function ensureDye() {
    while (!dyeAhead(ball.dyeRes)) { /* (a picture wants them: all in one go) */ }
    const entry = dyePool.get(ball.dyeRes);
    ball.dyeCube = entry.dyeCube;
    ball.dyeTmpCube = entry.dyeTmpCube;
  }

  // ---- a pass

  /** The program in use drawn over all six faces of the cube; `foldSrc`: the fold table it reads, on `foldUnit`. */
  function blitCube(cubeTarget, prog, mrtW, foldSrc = null, foldUnit = 1) {
    const res = cubeTarget.res;
    gl.viewport(0, 0, res, res);
    const fboList = mrtW === 3
      ? (cubeTarget.mrt3Fbos || (hwMrtWidth === 3 ? cubeTarget.mrtFbos : null))
      : (mrtW === 6 ? cubeTarget.mrtFbos : null);
    if (mrtW > 1 && fboList) {
      if (foldSrc && prog.u.uFoldArr != null) gl.uniform1i(prog.u.uFoldArr, foldSrc.attach(foldUnit));
      for (let p = 0; p < fboList.length; p++) {
        if (mrtW === 3 && prog.u.uFaceBase != null) gl.uniform1i(prog.u.uFaceBase, p * 3);
        drawFace(fboList[p]);
      }
      return;
    }
    const faceFbos = ensureSingleFaceFbos(cubeTarget);
    for (let face = 0; face < 6; face++) {
      gl.uniform1i(prog.u.uFace, face);
      if (foldSrc && prog.u.uFoldFace != null) gl.uniform1i(prog.u.uFoldFace, foldSrc[face].attach(foldUnit));
      drawFace(faceFbos[face]);
    }
  }
  function drawFace(fbo) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.clear(gl.COLOR_BUFFER_BIT);   // (as drawFullscreen, gl-utils.js, which has why)
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    ball.lastFbo = fbo;
    countPass();
  }

  function clearCube(cube) {
    gl.viewport(0, 0, cube.res, cube.res);
    const fbos = cube.mrtFbos || ensureSingleFaceFbos(cube);
    for (let p = 0; p < fbos.length; p++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbos[p]);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
  }
  /** Those cubes made empty. */
  function clearCubes(cubes) {
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    for (const c of cubes) clearCube(c);
    ball.lastFbo = null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Nothing of the engine's is left bound, after passes of mrtW faces. */
  function leave(mrtW) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    if (mrtW > 1 && gl.TEXTURE_2D_ARRAY !== undefined) gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
  }

  return {
    countPass, createCubeFbo, createDoubleCubeFbo, deleteCube, blitCube, clearCubes, leave, ensureSim, ensureDye, dyeAhead,
    /** A fold table of the flow's cube, or of the ink's: an array for passes of several faces, or six pictures. */
    simArray: () => acquireFaceArrayFbo(ball.simRes, foldSimFmt, foldSimArrMrtW),
    dyeArray: () => acquireFaceArrayFbo(ball.dyeRes, foldDyeFmt, foldDyeArrMrtW),
    simFaces: () => acquireFace2DFbos(ball.simRes, foldSimFmt),
    dyeFaces: () => acquireFace2DFbos(ball.dyeRes, foldDyeFmt),
    releaseArray: releaseFaceArrayFbo,
    deleteArray: deleteFaceArrayFbo,
    /** Every cube and table of the pools. */
    destroy() {
      for (const entry of simPool.values()) {
        deleteDoubleCube(entry.velCube);
        deleteDoubleCube(entry.pressureCube);
        deleteCube(entry.divCube); deleteCube(entry.curlCube);
      }
      simPool.clear();
      for (const entry of dyePool.values()) {
        deleteDoubleCube(entry.dyeCube);
        deleteCube(entry.dyeTmpCube);
      }
      dyePool.clear();
      begun.cubes.forEach(deleteCube); begun = { side: 0, cubes: [] };
      for (const faces of face2DPool.values()) for (const f of faces) deleteFbo(gl, f);
      face2DPool.clear();
      for (const bucket of faceArrayPool.values()) for (const arr of bucket) deleteFaceArrayFbo(arr);
      faceArrayPool.clear();
      faceArrayPoolCount = 0;
    },
  };
}
