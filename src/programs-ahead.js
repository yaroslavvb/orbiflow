// programs-ahead.js: a painter's programs, made before the picture that needs them and never inside it.
//
// The first picture of a print on a chart linked its programs in the draw and asked at once whether they had linked, and
// the browser keeps that answer until the driver is through with them: 60 to 225 ms with the picture standing, in the
// middle of what he was looking at (his ask of Wed 23 Dec 2026: "drops in frames, hitches"). So a draw asks here, and is
// answered at once: the programs, where they are done; or not yet, and then it draws what it can without them. They are
// begun in the turns between pictures (loop.js, later), by the first who asks, be it that draw or whoever saw it coming.

import { shaderCompile } from './shader-compile.js';
import { attachTex2D, compileProgramBatch, createColorTex } from './gl-utils.js';
import { later as laterInTheLoop } from './loop.js';

const NO_MORE = () => [];
/**
 * How long a step waits for a turn between two pictures. Where each takes longer than the screen's own beat there may be none (WebKit
 * begins the next frame before the turn that comes after this one), and all of them go on being drawn the slower way for want of
 * these programs. So from then on the steps have turns of their own.
 */
const PATIENCE_MS = 120;
/** `fn` between the pictures (loop.js, later), and again while it answers true; or in turns of its own, once they have left it none for PATIENCE_MS. */
export function inTurns(key, fn, later = laterInTheLoop) {
  let more = true, timer = setTimeout(own, PATIENCE_MS);
  const turn = () => (more = more && fn() === true);
  function own() { if (turn()) timer = setTimeout(own, 0); }
  later(key, () => { clearTimeout(timer); if (turn()) timer = setTimeout(own, PATIENCE_MS); return more; });
}

let makings = 0;
/**
 * o: { context()    the WebGL2 context they are for. In a turn of its own, for it may open one; null: there is none
 *      specs        the programs, as stageProgramSpec takes them (gl-utils.js)
 *      furnish(programs)   what more their first picture needs, made in a turn of its own; and it may answer more steps,
 *                   one to a turn (one that answers true comes again). At a program's first draw into a kind of picture the
 *                   driver builds a pipeline, and shows nothing of the page meanwhile: the last steps make these draws, one
 *                   to a step, small, where nobody sees them }
 *   ask(told)   the programs, in the order of `specs`; false where the card refused one of them; null while they are made.
 *               `told()`: called once they are there, for whoever could do more with them then (a picture drawn again)
 *   forget()    the context is lost, and what stood on it: the next to ask begins anew
 */
export function programsAhead({ context, specs, furnish = NO_MORE }, { later = laterInTheLoop, compiler = shaderCompile } = {}) {
  const label = 'Compiling pattern shaders', key = 'programs-ahead-' + (++makings);
  let now = null;                                        // this making of them: { gl, programs, steps, told, task }; or none yet
  function settle(it, programs) {
    it.programs = programs;
    if (now === it && programs) for (const told of it.told) told();
    it.told.clear();
    it.task.finish();                                    // (after them: whoever waits for the page to be idle waits for what they began too)
  }
  function refuse(it, err) {
    if (now === it) console.warn('A painter was not made:', err && err.message);
    settle(it, false);
  }
  /** One step more. True while there is another: so the queue takes it in a later turn. (Handed to it anew, it would come in this one.) */
  function step(it, programs) {
    if (now !== it) { settle(it, false); return false; }
    try {
      it.steps ??= furnish(programs);
      if (it.steps.length && it.steps[0]() !== true) it.steps.shift();
      // (sent, each in its own turn: what a canvas that nobody sees is told stays with the page until its first picture, and
      // the driver built there what these steps had been to build before it, 125 to 145 ms on an M4)
      it.gl.flush?.();
    } catch (err) { refuse(it, err); return false; }
    if (it.steps.length) return true;
    settle(it, programs);
    return false;
  }
  function begin(it) {
    let gl = null;
    try { if (now === it) gl = context(); } catch { /* as if there were none */ }
    if (!gl) { settle(it, false); return; }
    it.gl = gl;
    compiler.compileBatchAsync(gl, specs, {
      label, quiet: true, stageSliceMs: 0,               // (one to a turn)
      isCancelled: () => now !== it,
      onDone: (programs) => inTurns(key, () => step(it, programs), later),
      onError: (err) => refuse(it, err),
      onCancel: () => settle(it, false),
    });
  }
  return {
    ask(told = null) {
      if (!now) {
        const it = now = { gl: null, programs: null, steps: null, told: new Set(), task: compiler.beginTask(label, 1, { quiet: true }) };
        inTurns(key, () => begin(it), later);
      }
      if (told && now.programs === null) now.told.add(told);
      return now.programs;
    },
    forget() { const it = now; now = null; if (it) settle(it, false); },   // (at once: the next making takes its place in the queue)
  };
}

/** The same for a painter that compiles where it draws (one made without `asyncCompile`): by the first who asks, and no rehearsal. */
export function programsAtOnce({ context, specs, furnish = NO_MORE }) {
  let programs = null;
  return {
    ask() {
      if (programs === null) { try { furnish(programs = compileProgramBatch(context(), specs)); } catch { programs = false; } }
      return programs;
    },
    forget() { programs = null; },
  };
}

/**
 * A painter for each of the page's WebGL2 contexts that asks for one, made ahead as above: (gl, told) => the painter; null while it is
 * made; false where the context cannot have it, or is none.
 *   specs                   its programs
 *   before()                a step that comes first, if any
 *   make(gl, programs)      the painter
 *   rehearse                its first draws, (painter, gl) each, where nobody sees them: one for each pipeline
 * `told()` is called when the context is lost too, and the painter with it: what stood by it is to be drawn by another.
 */
export function painterAhead({ specs, before = () => {}, make, rehearse }) {
  const contexts = new WeakMap();
  return (gl, told = null) => {
    if (!gl || !gl.createVertexArray || (gl.isContextLost && gl.isContextLost())) return false;
    let at = contexts.get(gl);
    if (!at) {
      let painter = null;
      const users = new Set(), made = programsAhead({
        context: () => gl, specs,
        furnish: (programs) => [before, () => { painter = make(gl, programs); }, ...rehearse.map((draw) => () => draw(painter, gl))],
      });
      contexts.set(gl, (at = { users, ask: (f) => made.ask(f) && painter }));
      gl.canvas?.addEventListener?.('webglcontextlost', () => { contexts.delete(gl); made.forget(); for (const f of users) f(); }, { once: true });
    }
    if (told) at.users.add(told);
    return at.ask(told);
  };
}

/** A small picture of the pane's own kind (RGBA8) for such a draw: draw(target, texture), and it is gone after it. */
export function onSmallPicture(gl, draw, side = 2) {
  const tex = createColorTex(gl, side, side), fbo = gl.createFramebuffer();
  attachTex2D(gl, fbo, tex);
  gl.bindTexture(gl.TEXTURE_2D, null);
  try { draw(fbo, tex); } finally { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fbo); gl.deleteTexture(tex); }
}
