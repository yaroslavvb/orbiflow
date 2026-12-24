// fluid-pass-gl.js — what the passes over a finished picture (fluid-bloom-gl.js, fluid-shock-gl.js) have in common: their programs, which the
// card makes side by side while the pictures go on without them, and the vertex array they draw with.

import { stageProgramSpecs, finalizeReadyBatch, cleanupStagedPrograms, deletePrograms } from './gl-utils.js';

/**
 * The programs of a pass, begun at once (none with `off`), or handed over `made`, in their order. `poll()` takes them when all
 * are made, and says whether they are there; poll(true) waits for them. A pass whose programs cannot be made is a pass that
 * never draws.
 */
export function createPassPrograms(gl, specs, { off = false, made = null } = {}) {
  // (the card's word that a program is made, where it gives one; where it gives none, to ask is to wait)
  const said = typeof gl.getExtension === 'function' ? gl.getExtension('KHR_parallel_shader_compile') : null;
  const ext = said && typeof said.COMPLETION_STATUS_KHR === 'number' ? said : null;
  let pending = null, programs = made && made.every(Boolean) ? made : null, failed = off || (!!made && !programs), error = null;
  try {
    if (!failed && !programs) pending = stageProgramSpecs(gl, specs);
  } catch (err) {
    failed = true;
    error = err;
  }

  function poll(wait = false) {
    if (programs) return true;
    if (failed || !pending) return false;
    try {
      programs = finalizeReadyBatch(gl, pending, wait ? null : ext);
      if (programs) pending = null;
    } catch (err) {
      failed = true;
      error = err;
      cleanupStagedPrograms(gl, pending);
      pending = null;
    }
    return !!programs;
  }
  if (!ext) poll();

  return {
    poll,
    ready: () => !!programs,
    failed: () => failed,
    /** What the card said of a program that it could not make, or null. */
    why: () => error,
    list: () => programs,
    /** Whether another program that was begun can be taken without waiting for it. */
    linked: (st) => !ext || !!gl.getProgramParameter(st.prog, ext.COMPLETION_STATUS_KHR),
    dispose() {
      cleanupStagedPrograms(gl, pending);
      pending = null;
      deletePrograms(gl, programs);
      programs = null;
    },
  };
}

/** The engine's vertex array, or one of the pass's own where it is given none. */
export function passVao(gl, given) {
  const own = given ? null : gl.createVertexArray();
  return {
    vao: given || own,
    dispose() { if (own && typeof gl.deleteVertexArray === 'function') gl.deleteVertexArray(own); },
  };
}
