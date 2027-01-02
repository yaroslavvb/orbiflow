// programs-ahead.js: a painter's programs, made before the picture that needs them and never inside it.
//
// The first picture of a print on a chart linked its programs in the draw and asked at once whether they had linked, and
// the browser keeps that answer until the driver is through with them: 60 to 225 ms with the picture standing, in the
// middle of what he was looking at (his ask of Wed 23 Dec 2026: "drops in frames, hitches"). So a draw asks here, and is
// answered at once: the programs, where they are done; or not yet, and then it draws what it can without them. They are
// begun in the turns between pictures (loop.js, soon), by the first who asks, be it that draw or whoever saw it coming.

import { shaderCompile } from './shader-compile.js';
import { mayDrawFirst, nameOfTexts, thePace, turnsOf } from './first-draw.js';
import { asMade } from './gpu-monitor.js';
import { metBefore } from './card-programs.js';
import { attachTex2D, compileProgramBatch, createColorTex } from './gl-utils.js';
import { soon as soonInTheLoop } from './loop.js';
import { hasRoomForAll } from './rooms.js';

/**
 * Are a painter's programs there for next to nothing, and its context too? Where the system has kept what is built of them, and the browser has room for every painter. Then they may be made beside a picture that moves.
 */
export const isAtHand = () => thePace.isKept() && hasRoomForAll();
/** Or does the page's record say so, of what this visit was opened with? Then they are begun as soon. (What is not in that record is new to the card all the same, and goes to it one at a time.) */
export const isBackAtHand = () => thePace.isBack() && hasRoomForAll();

const NO_MORE = () => [];
let makings = 0;
/**
 * o: { context()    the WebGL2 context they are for. In a turn of its own, for it may open one; null: there is none
 *      specs        the programs, as stageProgramSpec takes them (gl-utils.js)
 *      furnish(programs)   what more their first picture needs, made in a turn of its own; and it may answer more steps,
 *                   one to a turn (one that answers true comes again). At a program's first draw into a kind of picture the
 *                   driver builds a pipeline, and shows nothing of the page meanwhile: the last steps make these draws, one
 *                   to a step, small, where nobody sees them }
 *   ask(told, atOnce)   the programs, in the order of `specs`; false where the card refused one of them; null while they are made.
 *               `told()`: called once they are there, for whoever could do more with them then (a picture drawn again).
 *               `atOnce`: made here and now, where nothing is begun: for a picture that takes longer without them than they do
 *   isMet()     whether the card made all of it on an earlier visit, by the page's record: then it may be made beside a picture that moves
 *   forget()    the context is lost, and what stood on it: the next to ask begins anew
 */
export function programsAhead({ context, specs, furnish = NO_MORE }, { soon = soonInTheLoop, compiler = shaderCompile } = {}) {
  const label = 'Compiling pattern shaders', key = 'programs-ahead-' + (++makings), texts = specs.flat().filter((text) => typeof text === 'string');
  let name = '';
  /** By which the record has it (card-programs.js). Worked out once, by the first who asks. */
  const nameOf = () => (name ||= nameOfTexts(...texts));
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
    if (!mayDrawFirst(metBefore.has(it.name) || isAtHand())) return true;     // (at the first draw of the step before, or of another painter: what is asked of it now, it answers after that. Or it has as many to link as would hold up this one)
    try {
      if (!it.steps) { it.steps = furnish(programs); it.weight = it.steps.length ? it.size / it.steps.length : 0; }
      else if (it.steps.length && it.steps[0]() !== true) it.steps.shift();
      // (sent, each in its own turn: what a canvas that nobody sees is told stays with the page until its first picture, and
      // the driver built there what these steps had been to build before it, 125 to 145 ms on an M4. What the card made on an
      // earlier visit takes next to nothing, and no step waits for it: the look at the card comes a picture later, for each. Nor
      // for what the system has kept: the card would pass for one that is at a first draw, and the Surface's programs waited for it)
      const turns = turnsOf(it.gl), key = it.steps.length ? '' : it.name;
      if (turns.isMet(it.name) || isAtHand()) { it.gl.flush?.(); turns.noted(key, it.weight); } else turns.sent(key, it.weight);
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
    it.name = nameOf();
    it.size = texts.reduce((n, text) => n + text.length, 0);
    compiler.compileBatchAsync(gl, specs, {
      label, quiet: true, stageSliceMs: 0,               // (one to a turn)
      isCancelled: () => now !== it,
      onDone: (programs) => soon(key, () => step(it, programs)),
      onError: (err) => refuse(it, err),
      onCancel: () => settle(it, false),
    });
  }
  function makeNow(it) {
    try {
      const programs = (it.gl = context()) ? compileProgramBatch(it.gl, specs) : false;
      if (programs) for (const make of furnish(programs)) while (make() === true);
      settle(it, programs);
    } catch (err) { refuse(it, err); }
  }
  return {
    ask(told = null, atOnce = false) {
      if (!now) {
        const it = now = { gl: null, programs: null, steps: null, told: new Set(), task: compiler.beginTask(label, 1, { quiet: true }) };
        if (atOnce) makeNow(it); else soon(key, () => begin(it));
      }
      if (told && now.programs === null) now.told.add(told);
      return now.programs;
    },
    isMet: () => metBefore.has(nameOf()),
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
 *   .isMet()                whether the card made it on an earlier visit
 */
export function painterAhead({ specs, before = () => {}, make, rehearse }) {
  const contexts = new WeakMap(), { isMet } = programsAhead({ context: () => null, specs });
  return Object.assign((gl, told = null) => {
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
  }, { isMet });
}

/** A small picture of the pane's own kind (RGBA8; `srgb`: one kept as light) for such a draw: draw(target, texture), and it is gone after it. */
export function onSmallPicture(gl, draw, side = 2, srgb = false) {
  asMade(gl, () => {
    const tex = createColorTex(gl, side, side, srgb), fbo = gl.createFramebuffer();
    attachTex2D(gl, fbo, tex);
    gl.bindTexture(gl.TEXTURE_2D, null);
    try { draw(fbo, tex); } finally { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fbo); gl.deleteTexture(tex); }
  });
}
