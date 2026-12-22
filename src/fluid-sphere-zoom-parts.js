// fluid-sphere-zoom-parts.js — What the ball's zoom window (fluid-sphere-zoom-gl.js) keeps on the card beside its runtime's
// pictures: the table by which a place of the ball comes home to the base cell, and the cubes of the ball's own pictures,
// with an empty one for where the ball has none yet.

import { bindTex2D, setTexParams } from './gl-utils.js';
import { det3 } from './gl-math.js';
import { createSquareFbo, createNearestDataTex } from './fluid-zoom-runtime.js';
import { MAX_SPHERE_ZOOM_GROUP } from './fluid-sphere-zoom-shaders.js';

const FOLD_LUT_RES = 128;
const TRIVIAL_GROUP = [[1, 0, 0, 0, 1, 0, 0, 0, 1]];

/** The elements of the piece's group, a texture of three rows, and the table baked from them: for each place of the ball, which brings it home. */
export function createHomeTable(gl, fmt) {
  const groupData = new Float32Array(MAX_SPHERE_ZOOM_GROUP * 3 * 4);
  let bakeFoldP = null, foldOctFbo = null, groupTex = null, groupCount = 1;
  return {
    takeProgram(p) { bakeFoldP = p; },
    make() {
      foldOctFbo = createSquareFbo(gl, FOLD_LUT_RES, fmt, gl.NEAREST);
      groupTex = createNearestDataTex(gl, MAX_SPHERE_ZOOM_GROUP, 3, groupData);
      return { foldOctFbo, groupTex };
    },
    forget() { foldOctFbo = groupTex = null; },

    bake(rt, domain) {
      const group = Array.isArray(domain.group) && domain.group.length > 0 ? domain.group : TRIVIAL_GROUP;
      groupCount = Math.min(MAX_SPHERE_ZOOM_GROUP, group.length);
      groupData.fill(0);
      const rowStride = MAX_SPHERE_ZOOM_GROUP * 4;
      for (let i = 0; i < groupCount; i++) {
        const m = group[i];
        const o = i * 4;
        groupData[o] = m[0]; groupData[o + 1] = m[1]; groupData[o + 2] = m[2]; groupData[o + 3] = det3(m) < 0 ? -1 : 1;
        groupData[rowStride + o] = m[3]; groupData[rowStride + o + 1] = m[4]; groupData[rowStride + o + 2] = m[5];
        groupData[2 * rowStride + o] = m[6]; groupData[2 * rowStride + o + 1] = m[7]; groupData[2 * rowStride + o + 2] = m[8];
      }
      if (groupTex) {
        gl.bindTexture(gl.TEXTURE_2D, groupTex);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MAX_SPHERE_ZOOM_GROUP, 3, gl.RGBA, gl.FLOAT, groupData);
        gl.bindTexture(gl.TEXTURE_2D, null);
      }
      const p0 = domain.p0 || [0, 0, 1];
      const pl = Math.hypot(p0[0], p0[1], p0[2]) || 1;
      const { prog, u } = bakeFoldP;
      rt.setPassState();
      gl.useProgram(prog);
      gl.uniform1i(u.uGroupTex, bindTex2D(gl, groupTex, 0));
      gl.uniform1i(u.uGroupCount, groupCount);
      gl.uniform1i(u.uRes, FOLD_LUT_RES);
      gl.uniform3f(u.uAnchorP0, p0[0] / pl, p0[1] / pl, p0[2] / pl);
      rt.blit(foldOctFbo.fbo, FOLD_LUT_RES);
    },

    bind(u, foldUnit, groupUnit) {
      gl.uniform1i(u.uFoldOctTex, foldOctFbo.attach(foldUnit));
      if (u.uGroupTex != null) gl.uniform1i(u.uGroupTex, bindTex2D(gl, groupTex, groupUnit));
    },
    /** Whether there is anything to bring home by (1 or 0, as the shaders ask it). */
    useFold: () => (groupCount > 1 ? 1 : 0),
  };
}

/** The ball's pictures are cubes; where it has none yet, an empty one is bound in its place. */
export function createCubeSlots(gl) {
  let emptyCube = null;
  return {
    make() {
      emptyCube = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, emptyCube);
      setTexParams(gl, gl.TEXTURE_CUBE_MAP, gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE);
      if (gl.TEXTURE_WRAP_R !== undefined) gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
      const px = new Uint8Array([0, 0, 0, 0]);
      for (let f = 0; f < 6; f++) {
        gl.texImage2D((gl.TEXTURE_CUBE_MAP_POSITIVE_X || 0x8515) + f, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
      }
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
      return emptyCube;
    },
    forget() { emptyCube = null; },
    bind(texOrObj, unit) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      const raw = texOrObj && texOrObj.tex !== undefined ? texOrObj.tex : texOrObj;
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, raw || emptyCube);
      return unit;
    },
  };
}
