// fluid-late-programs.js — the display's programs that are compiled when their picture is first wanted, and handed over only
// once the driver has linked them: a frame never waits for one, and is drawn the plain way until then.

import { DISPLAY_VS } from './fluid-shaders-display.js';
import { stageProgramSpecs, finalizeStagedProgram, cleanupStagedPrograms } from './gl-utils.js';

/**
 * A full-screen program for each fragment shader of `sources`, made once for each key (a display's program, or a context) and
 * kept with it. `make` says what is kept of them, once they are all linked: the first alone, if it is not given.
 */
export function createLatePrograms(sources, make = (programs) => programs[0]) {
  const cache = new WeakMap();
  return {
    /**
     * What was made of them, or null while the driver is still at them, and for good where one did not compile. The call that
     * begins them gives null at once, unless it is told to ask the driver (`now`).
     */
    get(gl, key, now) {
      let item = cache.get(key);
      if (!item) cache.set(key, item = { stages: null, linked: null, made: null, failed: false });
      if (item.made || item.failed) return item.made;
      try {
        if (!item.stages) {
          item.linked = gl.getExtension('KHR_parallel_shader_compile')?.COMPLETION_STATUS_KHR;
          item.stages = stageProgramSpecs(gl, sources.map((fs) => [DISPLAY_VS, fs, false]));
          if (!now) return null;
        }
        // (a driver that cannot say whether they are linked is not asked: finishing them waits for it)
        if (item.linked != null && !item.stages.every((st) => gl.getProgramParameter(st.prog, item.linked))) return null;
        item.made = make(item.stages.map((st) => finalizeStagedProgram(gl, st)));
      } catch {
        cleanupStagedPrograms(gl, item.stages);
        item.failed = true;
      }
      return item.made;
    },
    /** What was made for this key, with no question to the driver. */
    made: (key) => cache.get(key)?.made || null,
    /** They could not be used after all: null from now on. */
    drop(key) { Object.assign(cache.get(key), { made: null, failed: true }); },
  };
}
