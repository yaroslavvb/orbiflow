// fluid-sphere-tent.js — what the two passes of the turning ball's shutter need, their programs and the small sheet between them:
// the programs come with the page's first batch (give), or are made while the page idles, as the sheet is, so that the first turn
// finds them.

import { warmShutterMapSide } from './plan-fluid-sphere.js';
import {
  QUAD_VS, stageProgramSpecs, finalizeStagedProgram, cleanupStagedPrograms, createFbo, createLruPool, deleteFbo, deletePrograms,
} from './gl-utils.js';
import { SPHERE_DISPLAY_VS, TENT_PASS1_FS, TENT_PASS2_FS } from './fluid-sphere-shaders.js';
import { shownFmt } from './fluid-sphere-programs.js';

const TENT_BATCH = [
  [QUAD_VS, TENT_PASS1_FS],
  [SPHERE_DISPLAY_VS, TENT_PASS2_FS],
];

/** The two with what each draws into, for the batch of an async engine (fluid-sphere-programs.js, `beside`); `fmt`: the format of the sheet. */
export const tentPrograms = (gl, fmt) => [{ spec: TENT_BATCH[0], into: fmt }, { spec: TENT_BATCH[1], into: shownFmt(gl) }];

/** `dev`: the engine's view of the device; `fmt`: the format of the sheet; `parallelExt`: KHR_parallel_shader_compile, or null; `linkMade`: links what else the card has made by now. */
export function createSphereTent(gl, { dev, fmt, parallelExt, linkMade }) {
  let pass1 = null, pass2 = null, sheet = null;
  let pending = null;                       // the two as the card is making them
  let failed = false;
  const sheets = createLruPool(3, (fbo) => deleteFbo(gl, fbo));

  /** The sheet of the side `side`: the one of the last frame, or one of the last three sides. */
  function fitSheet(side) {
    if (sheet && sheet.w === side) return;
    let hit = sheets.get(side);
    if (!hit) {
      hit = createFbo(gl, side, side, fmt.internal, fmt.format, fmt.type, gl.LINEAR);
      sheets.set(side, hit);
      sheets.trim(side);
    }
    sheet = hit;
  }

  const take = (st) => {
    const compiled = finalizeStagedProgram(gl, st);
    if (!pass1) pass1 = compiled;
    else pass2 = compiled;
  };
  const fail = (staged) => {
    failed = true;
    cleanupStagedPrograms(gl, staged);
    pending = null;
    pass1 = pass2 = null;
    return false;
  };
  const stage = () => stageProgramSpecs(gl, TENT_BATCH);

  /** One idle step towards them, linking at most `budget` programs; true once all is there. */
  function warm(budget) {
    linkMade();
    if (pass1 && pass2 && sheet) return true;
    if (failed) return false;
    try {
      if (!pending && (!pass1 || !pass2)) {
        pending = stage();
        return false;
      }
      // Allocate the temporary shutter target while shaders compile in parallel so the last rest frame never links both programs without it.
      if (!sheet) fitSheet(warmShutterMapSide(dev));
      if (pending) {
        const limit = Math.max(1, budget | 0);
        for (let linked = 0; pending.length > 0 && linked < limit; linked++) {
          if (parallelExt && !gl.getProgramParameter(pending[0].prog, parallelExt.COMPLETION_STATUS_KHR)) return false;
          take(pending.shift());
        }
        if (pending.length === 0) pending = null;
        if (!pass1 || !pass2 || budget <= 1) return false;
      }
      return true;
    } catch {
      return fail(pending);
    }
  }

  /** They are wanted now, with a sheet of the side `side`: whether they are there. Where the card makes programs beside the frames, no frame waits for them. */
  function ensure(side) {
    if (!pass1 || !pass2) {
      if (failed) return false;
      if (parallelExt) {
        if (!warm(2)) return false;
      } else {
        const batch = pending || stage();
        pending = null;
        try {
          for (const st of batch) take(st);
        } catch {
          return fail(batch);
        }
      }
    }
    fitSheet(side);
    return true;
  }

  return {
    warm, ensure,
    /** The two, made already; one the card would not have is null, and a turn is then exposed in one pass. */
    give(first, second) {
      failed = !first || !second;
      if (failed) deletePrograms(gl, [first, second]); else { pass1 = first; pass2 = second; }
    },
    hasFailed: () => failed,
    isReady: () => !!(pass1 && pass2 && sheet),
    pass1: () => pass1,
    pass2: () => pass2,
    sheet: () => sheet,
    deletePrograms() {
      deletePrograms(gl, [pass1, pass2]);
      pass1 = pass2 = null;
    },
    destroy() {
      if (pending) { cleanupStagedPrograms(gl, pending); pending = null; }
      for (const fbo of sheets.values()) deleteFbo(gl, fbo);
      sheets.clear();
      sheet = null;
    },
  };
}
