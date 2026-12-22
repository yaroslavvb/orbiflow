// fluid-shaders-display.js — The fluid's shaders by name: the table of its own passes (FLUID_SHADERS), and the door by which the
// engines take what the files beside it hold: the step's programs (fluid-shaders-sim.js), the hyperbolic display and its parts
// (fluid-shaders-display-h.js, fluid-shaders-parts-h.js), the shutter that slides a finished picture (fluid-shaders-flow-h.js),
// the flat display (fluid-shaders-display-e.js), the light on the ink (fluid-shaders-shade.js), and the sparks
// (fluid-shaders-sparks.js).

import { QUAD_VS } from './gl-utils.js';
import {
  MAX_FLUID_WALLS, CURL_FS, VORTICITY_FS, DIVERGENCE_FS, CLEAR_PRESSURE_FS, PRESSURE_FS, GRAD_SUB_FS, ADVECT_VEL_FS,
  ADVECT_DYE_FS, MACCORMACK_DYE_FS, SEEP_DYE_FS,
} from './fluid-shaders-sim.js';
import {
  MAX_SPLAT_COPIES, MAX_BATCH_COPIES, MAX_BATCH_JETS, SPLAT_VEL_FS, SPLAT_DYE_FS, BATCH_SPLAT_VEL_FS, BATCH_SPLAT_DYE_FS,
} from './fluid-shaders-splat.js';
import { BAKE_FOLD_LUT_FS, REMAP_FS, SYNC_VEL_FS, SYNC_DYE_FS } from './fluid-shaders-fold.js';
import { DISPLAY_H_FS, DISPLAY_H_FAST_FS, BAKE_DISPLAY_UV_FS, DISPLAY_CACHED_H_FS } from './fluid-shaders-display-h.js';
import { FLOW_FLUID_H_FS } from './fluid-shaders-flow-h.js';
import { DISPLAY_E_FS } from './fluid-shaders-display-e.js';
export {
  SPARK_UPDATE_FS, SPARK_DRAW_VS, SPARK_DRAW_FS, SPARK_FADE_FS, SPARK_LIT_FS, SPARK_SHADERS,
} from './fluid-shaders-sparks.js';
export { SHADE_FLUID_GLSL, LIN_MIP_OPTICAL_GLSL } from './fluid-shaders-shade.js';
export { CUSP_DISPLAY_GLSL, SCREEN_TO_QPIC_GLSL, HYP_CHILD_SAMPLE_GLSL } from './fluid-shaders-parts-h.js';
export { DISPLAY_H_FS, DISPLAY_H_FAST_FS, BAKE_DISPLAY_UV_FS, DISPLAY_CACHED_H_FS } from './fluid-shaders-display-h.js';
export { FLOW_FLUID_H_FS } from './fluid-shaders-flow-h.js';
export {
  E_CHART_UNIFORMS_GLSL, E_CHART_SCREEN_GLSL, E_CHART_UNPROJECT_GLSL, E_CHILD_DYE_GLSL, DISPLAY_E_FS,
} from './fluid-shaders-display-e.js';

export const DISPLAY_VS = `#version 300 es
precision highp float;
precision highp int;
uniform int uMeshMode;
uniform vec2 uCenter;
uniform float uMeshR;
uniform vec2 uSize;
uniform float uMeshYMax;
void main() {
  if (uMeshMode == 1) {
    // Circumscribed regular 12-gon as 10 wide chord triangles (30 verts, zero hub overdraw)
    int tri = gl_VertexID / 3;
    int s = tri + (gl_VertexID - tri * 3);
    int k = (s & 1) == 0 ? ((12 - (s >> 1)) % 12) : ((s + 1) >> 1);
    float a = float(k) * 0.5235987755982988;
    vec2 p = uCenter + uMeshR * vec2(cos(a), sin(a));
    gl_Position = vec4((p.x / uSize.x) * 2.0 - 1.0, 1.0 - (p.y / uSize.y) * 2.0, 0.0, 1.0);
    return;
  }
  if (uMeshMode == 2) {
    int id = gl_VertexID;
    float px = (id == 1 || id == 2 || id == 5) ? 1.0 : -1.0;
    float nyBot = 1.0 - (uMeshYMax / uSize.y) * 2.0;
    float py = (id == 0 || id == 1 || id == 3) ? 1.0 : nyBot;
    gl_Position = vec4(px, py, 0.0, 1.0);
    return;
  }
  float x = float((gl_VertexID & 1) << 2) - 1.0;
  float y = float((gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(x, y, 0.0, 1.0);
}`;

export const FLUID_SHADERS = Object.freeze({
  QUAD_VS,
  DISPLAY_VS,
  BAKE_FOLD_LUT_FS,
  REMAP_FS,
  SPLAT_VEL_FS,
  SPLAT_DYE_FS,
  BATCH_SPLAT_VEL_FS,
  BATCH_SPLAT_DYE_FS,
  SYNC_VEL_FS,
  SYNC_DYE_FS,
  CURL_FS,
  VORTICITY_FS,
  DIVERGENCE_FS,
  CLEAR_PRESSURE_FS,
  PRESSURE_FS,
  GRAD_SUB_FS,
  ADVECT_VEL_FS,
  ADVECT_DYE_FS,
  MACCORMACK_DYE_FS,
  SEEP_DYE_FS,
  DISPLAY_H_FS,
  DISPLAY_H_FAST_FS,
  FLOW_FLUID_H_FS,
  BAKE_DISPLAY_UV_FS,
  DISPLAY_CACHED_H_FS,
  DISPLAY_E_FS,
  uboName: 'WallBlock',
  splatUboName: 'SplatBlock',
  maxWalls: MAX_FLUID_WALLS,
  maxSplatCopies: MAX_SPLAT_COPIES,
  maxBatchCopies: MAX_BATCH_COPIES,
  maxBatchJets: MAX_BATCH_JETS,
});
