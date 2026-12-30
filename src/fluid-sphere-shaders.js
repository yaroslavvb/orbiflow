// fluid-sphere-shaders.js — The ball's shaders by name (SPHERE_FLUID_SHADERS), as programs that draw one face of the cube or
// several at once (buildSphereMrtShader), how many splats and elements they take, and the pace of a chart; and the door by
// which the engines take what the files beside it hold: a face's pass and what it knows of the cube (fluid-sphere-cube.js), the
// step (fluid-sphere-step-shaders.js), and the picture and its shutter (fluid-sphere-display-shaders.js).

import { QUAD_VS } from './gl-utils.js';
import { buildFaceShader } from './fluid-sphere-cube.js';
import {
  BAKE_FOLD_SPEC, BAKE_FOLD_DYE_SPEC, SPLAT_VEL_SPEC, SPLAT_DYE_SPEC, SYNC_VEL_SPEC, SYNC_DYE_SPEC, CURL_SPEC, VORTICITY_SPEC,
  DIVERGENCE_SPEC, PRESSURE_SPEC, GRAD_SUB_SPEC, ADVECT_VEL_SPEC, ADVECT_DYE_SPEC, MACCORMACK_DYE_SPEC, SEEP_DYE_SPEC,
} from './fluid-sphere-step-shaders.js';
import { DISPLAY_FS } from './fluid-sphere-display-shaders.js';
export { buildFaceShader } from './fluid-sphere-cube.js';
export {
  BAKE_FOLD_SPEC, BAKE_FOLD_DYE_SPEC, SPLAT_VEL_SPEC, SPLAT_DYE_SPEC, SYNC_VEL_SPEC, SYNC_DYE_SPEC, CURL_SPEC, VORTICITY_SPEC,
  DIVERGENCE_SPEC, PRESSURE_SPEC, GRAD_SUB_SPEC, ADVECT_VEL_SPEC, ADVECT_DYE_SPEC, MACCORMACK_DYE_SPEC, SEEP_DYE_SPEC,
} from './fluid-sphere-step-shaders.js';
export {
  SPHERE_DISPLAY_VS, SPHERE_PEIRCE_PROJ_GLSL, sphereChartScreenGLSL, DISPLAY_FS, TENT_PASS1_FS, TENT_PASS2_FS,
} from './fluid-sphere-display-shaders.js';
export { PEIRCE_GLSL, PEIRCE_LUT_GLSL } from './sphere-chart.js';

export const MAX_SPHERE_SPLAT_COPIES = 12;
export const MAX_SPHERE_SPLAT_BATCH = 8;
export const MAX_SPHERE_BATCH_COPIES = 64;
export const MAX_SPHERE_GROUP = 512;

/**
 * Default-view screen-area advection pace relative to the 3D globe (1.0):
 * compensates for smaller CSS-px-per-radian scale on projdisc, lambert, stereo, and peirce
 * without altering wall-clock dye/velocity decay or blowing up high-order spheres.
 * (stereo and peirce stayed as they were when they came to open 1.54 and 1.21 times as large, on Wed 30 Dec 2026: a link of before has
 * its Jets as it had them, and in the middle of the opening view the ink goes 0.93 and 0.71 of the globe's px a second, projdisc's 0.73)
 */
export const SPHERE_CHART_PACE = Object.freeze({
  globe: 1.0,
  projdisc: 1.45,
  lambert: 1.55,
  stereo: 1.85,
  peirce: 1.85,
});

export function sphereChartPace(chart) {
  return (typeof chart === 'string' && SPHERE_CHART_PACE[chart]) || 1.0;
}

export const BAKE_FOLD_FS = buildFaceShader(BAKE_FOLD_SPEC, 1);
export const BAKE_FOLD_DYE_FS = buildFaceShader(BAKE_FOLD_DYE_SPEC, 1);
export const SPLAT_VEL_FS = buildFaceShader(SPLAT_VEL_SPEC, 1);
export const SPLAT_DYE_FS = buildFaceShader(SPLAT_DYE_SPEC, 1);
export const SYNC_VEL_FS = buildFaceShader(SYNC_VEL_SPEC, 1);
export const SYNC_DYE_FS = buildFaceShader(SYNC_DYE_SPEC, 1);
export const CURL_FS = buildFaceShader(CURL_SPEC, 1);
export const VORTICITY_FS = buildFaceShader(VORTICITY_SPEC, 1);
export const DIVERGENCE_FS = buildFaceShader(DIVERGENCE_SPEC, 1);
export const PRESSURE_FS = buildFaceShader(PRESSURE_SPEC, 1);
export const GRAD_SUB_FS = buildFaceShader(GRAD_SUB_SPEC, 1);
export const ADVECT_VEL_FS = buildFaceShader(ADVECT_VEL_SPEC, 1);
export const ADVECT_DYE_FS = buildFaceShader(ADVECT_DYE_SPEC, 1);
export const MACCORMACK_DYE_FS = buildFaceShader(MACCORMACK_DYE_SPEC, 1);
export const SEEP_DYE_FS = buildFaceShader(SEEP_DYE_SPEC, 1);

export const SPHERE_FLUID_SHADERS = Object.freeze({
  QUAD_VS,
  BAKE_FOLD_FS,
  SPLAT_VEL_FS,
  SPLAT_DYE_FS,
  SYNC_VEL_FS,
  SYNC_DYE_FS,
  CURL_FS,
  VORTICITY_FS,
  DIVERGENCE_FS,
  PRESSURE_FS,
  GRAD_SUB_FS,
  ADVECT_VEL_FS,
  ADVECT_DYE_FS,
  MACCORMACK_DYE_FS,
  SEEP_DYE_FS,
  DISPLAY_FS,
  maxSplatCopies: MAX_SPHERE_SPLAT_COPIES,
});

const MRT_SHADER_SPECS = {
  BAKE_FOLD_FS: BAKE_FOLD_SPEC,
  SPLAT_VEL_FS: SPLAT_VEL_SPEC,
  SPLAT_DYE_FS: SPLAT_DYE_SPEC,
  SYNC_VEL_FS: SYNC_VEL_SPEC,
  SYNC_DYE_FS: SYNC_DYE_SPEC,
  CURL_FS: CURL_SPEC,
  VORTICITY_FS: VORTICITY_SPEC,
  DIVERGENCE_FS: DIVERGENCE_SPEC,
  PRESSURE_FS: PRESSURE_SPEC,
  GRAD_SUB_FS: GRAD_SUB_SPEC,
  ADVECT_VEL_FS: ADVECT_VEL_SPEC,
  ADVECT_DYE_FS: ADVECT_DYE_SPEC,
  MACCORMACK_DYE_FS: MACCORMACK_DYE_SPEC,
  SEEP_DYE_FS: SEEP_DYE_SPEC,
};

/** Build the MRT-variant source for a named shader (exported for unit tests). */
export function buildSphereMrtShader(name, mrtWidth = 6) {
  const spec = MRT_SHADER_SPECS[name];
  return spec ? buildFaceShader(spec, mrtWidth) : null;
}
