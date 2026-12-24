// fluid-sphere-folds.js — the ball under its group: for every texel of a face, which symmetry brings it into the surface's piece.
// Two tables of that, for the flow's faces and the ink's, baked once a sphere and kept, and the passes that make a cube
// symmetric again by them.

import { det3 } from './gl-math.js';
import { setTexParams } from './gl-utils.js';
import { MAX_SPHERE_GROUP } from './fluid-sphere-shaders.js';

/** `ball`: what the engine's parts share (fluid-sphere-gl.js); `most`: how many spheres' tables are kept (the plan's `caches`). */
export function createSphereFolds(gl, ball, { most, formats, targets, programs, setPassState }) {
  // LRU cache of baked MRT fold LUTs & group textures (keyed by the sphere and the two sides):
  // ~4 MB per sphere (3.1 MB R16F foldDye + 0.88 MB RGBA32F foldSim) -> 0.0 ms revisits while browsing!
  const cache = new Map();
  // Lazily allocated on first domain with |G| > 1 so bare sphere `1` allocates zero fold LUTs.
  let simFaces = null, dyeFaces = null;      // a picture a face, for passes of one
  let simArr = null, dyeArr = null;          // an array of six, for passes of several
  let groupTex = null;
  let uploadedKey = null;                    // whose group is in groupTex
  let bakedSingleKey = null;                 // whose tables the pictures hold

  function createGroupTex() {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    setTexParams(gl, gl.TEXTURE_2D, gl.NEAREST, gl.NEAREST, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return tex;
  }
  function attachGroupTex(unit) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, groupTex);
    return unit;
  }

  /** The tables of a sphere baked lately, put back: whether there were any (eliminates GPU re-bake when browsing between spheres!). */
  function takeKept(cacheKey, domainKey) {
    const kept = cache.get(cacheKey);
    if (!kept) return false;
    cache.delete(cacheKey);
    cache.set(cacheKey, kept);
    ({ simArr, dyeArr, groupTex } = kept);
    ball.idIdx = kept.idIdx;
    ball.groupSize = kept.groupSize;
    uploadedKey = domainKey;
    return true;
  }

  /** Arrays and a group's texture for a sphere that has none: those of the oldest one kept where they fit, else new ones. */
  function takeRoom() {
    let sim = null, dye = null, tex = null;
    if (cache.size >= most) {
      const oldK = cache.keys().next().value;
      const old = cache.get(oldK);
      cache.delete(oldK);
      if (old) {
        if (old.simArr && old.simArr.res === ball.simRes) sim = old.simArr;
        else targets.releaseArray(old.simArr);
        if (old.dyeArr && old.dyeArr.res === ball.dyeRes) dye = old.dyeArr;
        else targets.releaseArray(old.dyeArr);
        tex = old.groupTex;
      }
    }
    simArr = sim || targets.simArray();
    dyeArr = dye || targets.dyeArray();
    groupTex = tex || createGroupTex();
    uploadedKey = null;
  }

  /** The group put into its texture, and which of its elements is nearest to doing nothing (ball.idIdx). */
  function uploadGroup(domain, group, G) {
    uploadedKey = domain.key;
    const p0raw = domain.p0 || [0.17, 0.31, 0.935];
    const p0Len = Math.hypot(p0raw[0], p0raw[1], p0raw[2]) || 1;
    const p0x = p0raw[0] / p0Len, p0y = p0raw[1] / p0Len, p0z = p0raw[2] / p0Len;

    let bestId = 0;
    let bestIdErr = Infinity;
    // 4 texels wide x G rows tall RGBA32F:
    //   x=0: row 0 of g_k, x=1: row 1 of g_k, x=2: row 2 of g_k, x=3: (g_k * p0, det(g_k))
    const gData = new Float32Array(4 * G * 4);
    for (let k = 0; k < G; k++) {
      const g = group[k];
      const err = Math.abs(g[0] - 1) + Math.abs(g[4] - 1) + Math.abs(g[8] - 1)
        + Math.abs(g[1]) + Math.abs(g[2]) + Math.abs(g[3])
        + Math.abs(g[5]) + Math.abs(g[6]) + Math.abs(g[7]);
      if (err < bestIdErr) { bestIdErr = err; bestId = k; }

      const qx = g[0] * p0x + g[1] * p0y + g[2] * p0z;
      const qy = g[3] * p0x + g[4] * p0y + g[5] * p0z;
      const qz = g[6] * p0x + g[7] * p0y + g[8] * p0z;
      const ql = Math.hypot(qx, qy, qz) || 1;
      const d = det3(g) >= 0 ? 1.0 : -1.0;

      const row = k * 16;
      gData[row] = g[0];     gData[row + 1] = g[1];  gData[row + 2] = g[2];  gData[row + 3] = 0.0;
      gData[row + 4] = g[3]; gData[row + 5] = g[4];  gData[row + 6] = g[5];  gData[row + 7] = 0.0;
      gData[row + 8] = g[6]; gData[row + 9] = g[7];  gData[row + 10] = g[8]; gData[row + 11] = 0.0;
      gData[row + 12] = qx / ql; gData[row + 13] = qy / ql; gData[row + 14] = qz / ql; gData[row + 15] = d;
    }
    ball.idIdx = bestId;

    gl.bindTexture(gl.TEXTURE_2D, groupTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 4, G, 0, gl.RGBA, gl.FLOAT, gData);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  /** One table baked: into `fbos`, `width` faces a pass. */
  function bakeTable(prog, res, isVel, fbos, width) {
    const u = prog.u;
    gl.useProgram(prog.prog);
    gl.uniform1i(u.uGroupTex, attachGroupTex(0));
    gl.uniform1i(u.uGroupSize, ball.groupSize);
    gl.uniform1i(u.uIdIdx, ball.idIdx);
    gl.uniform1i(u.uRes, res);
    if (isVel && u.uIsVel != null) gl.uniform1i(u.uIsVel, 1);
    gl.viewport(0, 0, res, res);
    for (let p = 0; p < fbos.length; p++) {
      if (width === 1 && u.uFace != null) gl.uniform1i(u.uFace, p);
      else if (width === 3 && u.uFaceBase != null) gl.uniform1i(u.uFaceBase, p * 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbos[p]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      targets.countPass();
    }
  }
  const fbosOf = (faces) => faces.map((f) => f.fbo);

  /** The tables of the sphere `domain` for passes of `mrtW` faces, baked where they are not at hand. */
  function bake(domain, mrtW = formats.mrtWidth()) {
    const group = Array.isArray(domain.group) && domain.group.length > 0
      ? domain.group
      : [[1, 0, 0, 0, 1, 0, 0, 0, 1]];
    const G = Math.min(MAX_SPHERE_GROUP, group.length);
    ball.groupSize = G;
    if (G <= 1) {
      ball.idIdx = 0;
      return;
    }

    const cacheKey = `${domain.key}|${ball.simRes}|${ball.dyeRes}`;
    if (mrtW > 1) {
      if (takeKept(cacheKey, domain.key)) return;
      takeRoom();
    } else {
      if (!groupTex) groupTex = createGroupTex();
      if (!simFaces) simFaces = targets.simFaces();
      if (!dyeFaces) dyeFaces = targets.dyeFaces();
      if (bakedSingleKey === domain.key) return;
    }
    if (uploadedKey !== domain.key) uploadGroup(domain, group, G);

    setPassState();
    if (mrtW > 1) {
      bakeTable(programs.bakeSim(simArr.bakeMrtW), ball.simRes, true, simArr.mrtFbos, simArr.bakeMrtW);
      bakeTable(programs.bakeDye(dyeArr.bakeMrtW), ball.dyeRes, false, dyeArr.mrtFbos, dyeArr.bakeMrtW);
      cache.set(cacheKey, { simArr, dyeArr, groupTex, idIdx: ball.idIdx, groupSize: G });
    } else {
      bakedSingleKey = domain.key;
      bakeTable(programs.sim(1).bakeFold.get(), ball.simRes, true, fbosOf(simFaces), 1);
      bakeTable(programs.bakeDye(1), ball.dyeRes, false, fbosOf(dyeFaces), 1);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** The table that a pass of `mrtW` faces of the flow, or of the ink, reads; null on a sphere with no group. */
  const simTable = (mrtW) => (ball.groupSize > 1 ? (mrtW > 1 ? simArr : simFaces) : null);
  const dyeTable = (mrtW) => (ball.groupSize > 1 ? (mrtW > 1 ? dyeArr : dyeFaces) : null);

  /** The cube `src` made symmetric by the group, into `dst`. */
  function syncCube(p, srcLoc, src, dst, mrtW, table) {
    gl.useProgram(p.prog);
    gl.uniform1i(srcLoc, src.attach(0));
    gl.uniform1i(p.u.uGroupTex, attachGroupTex(2));
    gl.uniform1i(p.u.uIdIdx, ball.idIdx);
    gl.uniform1i(p.u.uRes, dst.res);
    targets.blitCube(dst, p, mrtW, table, 1);
  }

  return {
    bake, simTable, dyeTable,
    /** Whether the tables bring a texel home. On a card that draws in bytes they do not: a symmetry's number comes back as 0 or 1. */
    bringsHome: formats.isFloat,
    syncVel(mrtW) {
      if (ball.groupSize <= 1) return;
      const p = programs.sim(mrtW).syncVel.get(), { velCube } = ball;
      syncCube(p, p.u.uVelocity, velCube.read, velCube.write, mrtW, simTable(mrtW));
      velCube.swap();
    },
    syncDye(src, dst, mrtW) {
      if (ball.groupSize <= 1) return;
      const p = programs.dye(mrtW).syncDye.get();
      syncCube(p, p.u.uDye, src, dst, mrtW, dyeTable(mrtW));
    },
    /** What a pass is told that folds as it goes: the units of the table and of the group (bound only where `attachGrp`), and the side of a face. */
    bindState(u, foldUnit, grpUnit, res, attachGrp) {
      if (u.uFoldFace != null) gl.uniform1i(u.uFoldFace, foldUnit);
      if (u.uFoldArr != null) gl.uniform1i(u.uFoldArr, foldUnit);
      gl.uniform1i(u.uGrpTex, attachGrp ? attachGroupTex(grpUnit) : grpUnit);
      gl.uniform1i(u.uIdIdx, ball.idIdx);
      gl.uniform1i(u.uRes, res);
    },
    /** The side of the flow's faces, or of the ink's, has changed: the tables at hand are for the old one. */
    forgetSim() { simFaces = simArr = null; bakedSingleKey = null; },
    forgetDye() { dyeFaces = dyeArr = null; bakedSingleKey = null; },
    destroy() {
      const deletedTex = new Set();
      for (const kept of cache.values()) {
        targets.deleteArray(kept.simArr);
        targets.deleteArray(kept.dyeArr);
        if (kept.groupTex && !deletedTex.has(kept.groupTex)) {
          gl.deleteTexture(kept.groupTex);
          deletedTex.add(kept.groupTex);
        }
      }
      cache.clear();
      if (groupTex && !deletedTex.has(groupTex)) gl.deleteTexture(groupTex);
    },
  };
}
