// fluid-cusp-programs.js — the programs of the cusps' fluid: the thirteen that every cusp needs, made in one batch, and three that
// are made when a slider's remap or an unfused pass first asks for them.

import {
  QUAD_VS, compileProgramWithUniforms, compileProgramBatch, stageProgramSpecs, finalizeStagedProgram, cleanupStagedPrograms, deletePrograms,
} from './gl-utils.js';
import { shaderCompile } from './shader-compile.js';
import {
  CUSP_BAKE_COUPLE_FS, CUSP_COUPLE_VEL_FS, CUSP_COUPLE_DYE_FS, CUSP_SHIFT_FS, CUSP_SPLAT_VEL_FS, CUSP_SPLAT_DYE_FS,
  CUSP_SYNC_VEL_FS, CUSP_SYNC_DYE_FS, CUSP_CURL_FS, CUSP_VORTICITY_FS, CUSP_DIV_FS, CUSP_PRESSURE_FS, CUSP_GRAD_SUB_FS,
  CUSP_ADVECT_VEL_FS, CUSP_ADVECT_DYE_FS, CUSP_MACCORMACK_DYE_FS,
} from './fluid-cusp-shaders.js';

// (name, shader, whether it reads the walls' block; in the order of the batch)
const ACTIVE = [
  ['bakeCouple', CUSP_BAKE_COUPLE_FS, true],
  ['coupleVel', CUSP_COUPLE_VEL_FS, false],
  ['coupleDye', CUSP_COUPLE_DYE_FS, false],
  ['splatVel', CUSP_SPLAT_VEL_FS, false],
  ['splatDye', CUSP_SPLAT_DYE_FS, false],
  ['curl', CUSP_CURL_FS, false],
  ['vorticity', CUSP_VORTICITY_FS, false],
  ['div', CUSP_DIV_FS, false],
  ['pressure', CUSP_PRESSURE_FS, false],
  ['gradSub', CUSP_GRAD_SUB_FS, false],
  ['advectVel', CUSP_ADVECT_VEL_FS, false],
  ['advectDye', CUSP_ADVECT_DYE_FS, false],
  ['macCormackDye', CUSP_MACCORMACK_DYE_FS, false],
];
const LATER = { shift: CUSP_SHIFT_FS, syncVel: CUSP_SYNC_VEL_FS, syncDye: CUSP_SYNC_DYE_FS };

/** Gives { p, … }: `p` the programs that are made, by their names. `onCompiled`: told once the batch of an async solver is made. */
export function createCuspPrograms(gl, { asyncCompile, onCompiled }) {
  // Keep parallel compilation owned by shader-compile.js when asyncCompile is enabled,
  // avoiding duplicate polling/extension state.
  const ext = (!asyncCompile && typeof gl.getExtension === 'function') ? gl.getExtension('KHR_parallel_shader_compile') : null;
  const parallelExt = ext && typeof ext.COMPLETION_STATUS_KHR === 'number' ? ext : null;
  const p = {}, all = [], staged = [];
  let ready = false, stopped = false, job = null;
  const take = (compiled) => {
    ACTIVE.forEach(([name], i) => { p[name] = compiled[i]; });
    all.push(...compiled);
    ready = true;
  };

  if (asyncCompile) {
    job = shaderCompile.compileBatchAsync(gl, ACTIVE.map(([, fs, wall]) => [QUAD_VS, fs, wall ? { wall: true } : false]), {
      label: 'Compiling cusp fluid shaders',
      priority: 2,
      isCancelled: () => stopped,
      onDone(compiled) {
        job = null;
        if (stopped) return;
        take(compiled);
        onCompiled();
      },
      onError() {
        job = null;
      },
    });
  } else if (parallelExt) {
    // Stage active cusp programs in one driver batch and leave the other three, so switching to cusped surfaces never blocks.
    stageProgramSpecs(gl, ACTIVE.map(([, fs, wall]) => [QUAD_VS, fs, wall])).forEach((st, i) => staged.push({ name: ACTIVE[i][0], st }));
  } else {
    const names = Object.keys(LATER);
    const compiled = compileProgramBatch(gl, [...ACTIVE.map(([, fs, wall]) => [QUAD_VS, fs, wall]), ...names.map((name) => [QUAD_VS, LATER[name], false])]);
    names.forEach((name, i) => { p[name] = compiled[ACTIVE.length + i]; });
    take(compiled);
  }

  return {
    p,
    isReady: () => ready && !stopped,
    /** One of the three that wait, made now where it is not yet. */
    later(name) {
      if (!p[name]) {
        p[name] = compileProgramWithUniforms(gl, QUAD_VS, LATER[name], false);
        all.push(p[name]);
      }
      return p[name];
    },
    /** Link those of the batch that the card has made by now, `maxLinks` at most. */
    poll(maxLinks) {
      if (ready || staged.length === 0) return;
      let linked = 0;
      for (let i = staged.length - 1; i >= 0 && linked < maxLinks; i--) {
        const { name, st } = staged[i];
        if (!gl.getProgramParameter(st.prog, parallelExt.COMPLETION_STATUS_KHR)) continue;
        staged.splice(i, 1);
        try {
          p[name] = finalizeStagedProgram(gl, st);
          all.push(p[name]);
        } catch (err) {
          cleanupStagedPrograms(gl, [st]);
          throw err;
        }
        linked++;
      }
      if (staged.length === 0) ready = true;
    },
    /** No more is made, nor drawn with. */
    stop() {
      stopped = true;
      ready = false;
      if (job) { job.cancel(); job = null; }
    },
    destroy() {
      deletePrograms(gl, all);
      all.length = 0;
      if (staged.length > 0) {
        cleanupStagedPrograms(gl, staged.map((item) => item.st));
        staged.length = 0;
      }
    },
  };
}
