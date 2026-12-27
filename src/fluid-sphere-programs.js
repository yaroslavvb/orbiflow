// fluid-sphere-programs.js — the programs of the ball's fluid, a set for passes of one, of three and of six faces: the sets it
// opens with are made in one batch, and in the page drawn with once before the ball is shown (first-draw.js); what no frame may
// need is linked when it is first asked for.

import {
  QUAD_VS, stageProgramSpecs, finalizeStagedProgram, cleanupStagedPrograms, compileProgramBatch, compileProgramWithUniforms, deletePrograms,
} from './gl-utils.js';
import { shaderCompile } from './shader-compile.js';
import { drawFirst, nameOfTexts } from './first-draw.js';
import {
  SPHERE_DISPLAY_VS, buildFaceShader,
  BAKE_FOLD_SPEC, BAKE_FOLD_DYE_SPEC, SPLAT_VEL_SPEC, SPLAT_DYE_SPEC, SYNC_VEL_SPEC, SYNC_DYE_SPEC,
  CURL_SPEC, VORTICITY_SPEC, DIVERGENCE_SPEC, PRESSURE_SPEC, GRAD_SUB_SPEC,
  ADVECT_VEL_SPEC, ADVECT_DYE_SPEC, MACCORMACK_DYE_SPEC, SEEP_DYE_SPEC,
  BAKE_FOLD_FS, BAKE_FOLD_DYE_FS, SPLAT_VEL_FS, SPLAT_DYE_FS, SYNC_VEL_FS, SYNC_DYE_FS,
  CURL_FS, VORTICITY_FS, DIVERGENCE_FS, PRESSURE_FS, GRAD_SUB_FS,
  ADVECT_VEL_FS, ADVECT_DYE_FS, MACCORMACK_DYE_FS, SEEP_DYE_FS,
  DISPLAY_FS,
} from './fluid-sphere-shaders.js';

// (each program: what its shader is built from for passes of several faces, and its shader for one)
const BAKE_SIM = [BAKE_FOLD_SPEC, BAKE_FOLD_FS], BAKE_DYE = [BAKE_FOLD_DYE_SPEC, BAKE_FOLD_DYE_FS], SYNC_VEL = [SYNC_VEL_SPEC, SYNC_VEL_FS];
const SYNC_DYE = [SYNC_DYE_SPEC, SYNC_DYE_FS], SEEP_DYE = [SEEP_DYE_SPEC, SEEP_DYE_FS], MACCORMACK_DYE = [MACCORMACK_DYE_SPEC, MACCORMACK_DYE_FS];
/** The nine programs of the flow, and the three of the ink, in the order of a batch. */
const SIM = [
  BAKE_SIM, [SPLAT_VEL_SPEC, SPLAT_VEL_FS], SYNC_VEL,
  [CURL_SPEC, CURL_FS], [VORTICITY_SPEC, VORTICITY_FS], [DIVERGENCE_SPEC, DIVERGENCE_FS],
  [PRESSURE_SPEC, PRESSURE_FS], [GRAD_SUB_SPEC, GRAD_SUB_FS], [ADVECT_VEL_SPEC, ADVECT_VEL_FS],
];
const DYE = [[SPLAT_DYE_SPEC, SPLAT_DYE_FS], [ADVECT_DYE_SPEC, ADVECT_DYE_FS], MACCORMACK_DYE];
const specOf = ([spec, fs1], w) => [QUAD_VS, w === 1 ? fs1 : buildFaceShader(spec, w)];
/** The kind of picture the ball is shown in: the bloom's scene, or the canvas. */
export const shownFmt = (gl) => ({ internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE });
const batchOf = (list, w) => list.map((source) => specOf(source, w));

/**
 * `parallelExt`: KHR_parallel_shader_compile, or null. An async engine's first batch makes besides what its other parts ask for,
 * `beside`: { spec, into }, `into` what each draws into, or { spec, draws }, where draws(made) gives its first draws; each program
 * of it is drawn with once, on `vao`; and `onCompiled` is told then, with those besides; with null where the card would not have one
 * that no ball can do without.
 */
export function createSpherePrograms(gl, { formats, parallelExt, asyncCompile, vao = null, beside = [], onCompiled }) {
  const simSets = { 1: null, 3: null, 6: null }, dyeSets = { 1: null, 3: null, 6: null };
  let display = null, ready = !asyncCompile, stopped = false, job = null;

  // The programs of the first batch that the card is still making and no frame has asked for: each with what it is staged as.
  const later = new Map();
  const linkLater = (one, st) => { later.delete(one); one.p = finalizeStagedProgram(gl, st); };
  /** A program for passes of w faces that is linked, or compiled, when it is first asked for (`p`: it is made already). */
  function onDemand(source, w, p = null) {
    const one = {
      p,
      get() {
        if (one.p) return one.p;
        const st = later.get(one);
        if (st) linkLater(one, st); else one.p = compileProgramWithUniforms(gl, ...specOf(source, w));
        return one.p;
      },
    };
    return one;
  }
  // (the bake of the flow's folds in passes of another width than the flow's own, and the bakes of the ink's)
  const bakeSimAlone = {}, bakeDye = {};
  for (const w of [1, 3, 6]) { bakeSimAlone[w] = onDemand(BAKE_SIM, w); bakeDye[w] = onDemand(BAKE_DYE, w); }

  function putSimSet(w, p) {
    return (simSets[w] = {
      bakeFold: onDemand(BAKE_SIM, w, p[0]), splatVelP: p[1], syncVel: onDemand(SYNC_VEL, w, p[2]),
      curlP: p[3], vorticityP: p[4], divP: p[5], pressureP: p[6], gradSubP: p[7], advectVelP: p[8],
    });
  }
  function putDyeSet(w, p) {
    return (dyeSets[w] = { splatDyeP: p[0], advectDyeP: p[1], macCormackDye: onDemand(MACCORMACK_DYE, w, p[2]), syncDye: onDemand(SYNC_DYE, w), seepDye: onDemand(SEEP_DYE, w) });
  }

  // Compile all active initial programs + display shader in ONE parallel batch (lazy-compiling syncDye/seepDye only if unfused,
  // and deferring LINK_STATUS on optional/domain-specific shaders via KHR_parallel_shader_compile).
  {
    const simW = formats.mrtWidth(), dyeW = formats.dyeMrtWidth(simW);
    const bakeSimW = simW > 1 ? formats.foldSimArrMrtW : 1, bakeDyeW = simW > 1 ? formats.foldDyeArrMrtW : 1;
    const specs = [...batchOf(SIM, simW), ...batchOf(DYE, dyeW), [SPHERE_DISPLAY_VS, DISPLAY_FS], specOf(BAKE_DYE, bakeDyeW)];
    if (bakeSimW !== simW) specs.push(specOf(BAKE_SIM, bakeSimW));
    const take = (compiled) => {
      putSimSet(simW, compiled.slice(0, 9));
      putDyeSet(dyeW, compiled.slice(9, 12));
      display = compiled[12];
      bakeDye[bakeDyeW].p = compiled[13];
      if (bakeSimW !== simW) bakeSimAlone[bakeSimW].p = compiled[14];
    };
    if (asyncCompile) {
      // (what each draws into, in the order of the batch: a picture for each face of its pass. The bake of the flow's folds is not
      //  drawn with at a width that the card does not bake at: it would not complete such a target)
      const { vecFmt, scalarFmt, foldSimFmt, foldDyeFmt } = formats, faces = (fmt, w) => Array(w).fill(fmt);
      const flow = faces(vecFmt, simW), field = faces(scalarFmt, simW), ink = faces(vecFmt, dyeW), table = faces(foldSimFmt, bakeSimW);
      const into = [
        bakeSimW === simW ? table : null, flow, flow, field, flow, field, field, flow, flow, ink, ink, ink, shownFmt(gl), faces(foldDyeFmt, bakeDyeW),
        ...(bakeSimW === simW ? [] : [table]), ...beside.map((one) => one.into),
      ];
      const all = [...specs, ...beside.map((one) => one.spec)];
      job = shaderCompile.compileBatchAsync(gl, all, {
        label: 'Compiling sphere fluid shaders',
        priority: 3,
        allowItemError: true,
        isCancelled: () => stopped,
        firstDraws(i, made) {
          const { draws } = beside[i - specs.length] || {};
          if (draws) return draws(made);
          const [vs, fs] = all[i], n = into[i]?.length ?? 1;
          return into[i] ? [{ weight: vs.length + fs.length, key: `${nameOfTexts(vs, fs)}faces${n}`, draw: () => drawFirst(gl, vao, made, { into: into[i] }) }] : [];
        },
        onDone(compiled) {
          job = null;
          if (stopped) return;
          ready = specs.every((_, i) => compiled[i]);
          if (ready) take(compiled);
          onCompiled(ready ? compiled.slice(specs.length) : null);
        },
        onError() {
          job = null;
          if (!stopped) onCompiled(null);
        },
      });
    } else if (parallelExt) {
      const wait = [0, 2, 11, 13, 14], staged = stageProgramSpecs(gl, specs);
      take(staged.map((st, i) => (wait.includes(i) ? null : finalizeStagedProgram(gl, st))));
      const places = { 0: simSets[simW].bakeFold, 2: simSets[simW].syncVel, 11: dyeSets[dyeW].macCormackDye, 13: bakeDye[bakeDyeW], 14: bakeSimAlone[bakeSimW] };
      for (const i of wait) if (staged[i]) later.set(places[i], staged[i]);
    } else {
      take(compileProgramBatch(gl, specs));
    }
  }

  return {
    isReady: () => ready && !stopped,
    isMaking: () => !!job,
    display: () => display,
    /** The programs for passes of w faces: of the flow, and of the ink. */
    sim: (w) => simSets[w] || putSimSet(w, compileProgramBatch(gl, batchOf(SIM, w))),
    dye: (w) => dyeSets[w] || putDyeSet(w, compileProgramBatch(gl, batchOf(DYE, w))),
    /** The bakes of the two fold tables, in passes of w faces. */
    bakeSim: (w) => (simSets[w] ? simSets[w].bakeFold : bakeSimAlone[w]).get(),
    bakeDye: (w) => bakeDye[w].get(),
    /** An idle step: link those of the first batch that the card has made by now. */
    linkMade() {
      for (const [one, st] of later) if (gl.getProgramParameter(st.prog, parallelExt.COMPLETION_STATUS_KHR)) linkLater(one, st);
    },
    /** No more is made, nor drawn with. */
    stop() {
      stopped = true;
      ready = false;
      if (job) { job.cancel(); job = null; }
    },
    destroy() {
      if (later.size > 0) {
        cleanupStagedPrograms(gl, [...later.values()]);
        later.clear();
      }
      for (const w of [1, 3, 6]) {
        const s = simSets[w], d = dyeSets[w];
        if (s) deletePrograms(gl, [s.bakeFold.p, s.splatVelP, s.syncVel.p, s.curlP, s.vorticityP, s.divP, s.pressureP, s.gradSubP, s.advectVelP]);
        if (d) deletePrograms(gl, [d.splatDyeP, d.advectDyeP, d.macCormackDye.p, d.syncDye.p, d.seepDye.p]);
        deletePrograms(gl, [bakeSimAlone[w].p, bakeDye[w].p]);
        simSets[w] = dyeSets[w] = bakeSimAlone[w].p = bakeDye[w].p = null;
      }
      deletePrograms(gl, [display]);
      display = null;
    },
  };
}
