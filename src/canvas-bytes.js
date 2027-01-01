// canvas-bytes.js — a WebGL canvas taken for a texture of another context as bytes, one picture late (WebKit alone).
//
// A figure that wears the Jets has their canvas copied into its own texture with every picture (gl3-torus-tile.js). In
// Chrome the card makes that copy, and the page loses a millisecond or so. In WebKit, and so on his iPad, the page stands
// still in that one call until the card has drawn the canvas and its pixels have come over: 13 to 25 ms of the 16.7 that a
// picture has (Tue 22 Dec 2026: 2567 pictures lost in 37 minutes of one torus). The page's own time for a picture, in the
// WebKit of an M4 like the iPad's:
//
//                                         856 by 1927   1160 by 1160
//   texSubImage2D of the canvas           13.3 ms       12.7 ms
//   the same by way of a 2D canvas        10.8
//   VideoFrame, ImageBitmap               10.1 to 13.7
//   readPixels, and the bytes at once     11.3
//   the bytes fetched a picture later     4.0           4.0
//
// So the card is asked to copy a picture into a buffer, which the page does not wait for, and the page fetches it with the
// next one, when it is long done. A print that runs is then one picture behind its figure, which nobody sees. Where it could
// be seen the canvas itself is taken, at once, as before: the first picture after a rest, and one for another place, theme,
// size or print. And the last of a run is put on a moment after it, with none to come.
//
// It goes by the browser and not by a clock of the page's own: one long picture in Chrome, for whatever reason, would send
// the page down a way that has never been timed there.

import { begunLate } from './rhythm.js';
import { nowMs } from './browser.js';
import { theLine } from './card-line.js';
import { mayDrawFirst, turnsOf } from './first-draw.js';
import { GLSL_HEAD, QUAD_VS, cleanupStagedPrograms, createGlBuffer, deletePrograms, finalizeReadyBatch, fitTarget, safeDel, stageProgramSpecs, errorOf } from './gl-utils.js';

/** A picture of four pixels, for all of the way once (ahead); and so long at the most waits the question whether the card has refused a step of it, where it has gone the way before, ms. */
const TRIAL = Object.freeze({ size: 4, to: [1, 0, 0, 1], mid: [2, 2], where: [0, 0, 4, 4], ground: [0, 0, 0] }), ASK_MS = 1000;
const RUN_MS = 100;        // pictures no farther apart than this are a run, and with no other for so long the last one is fetched by itself (no sooner: the page draws the print once more in the frame that this wakes, and were that still the run, it would wake itself for ever)

const held = new WeakMap();
/** The bytes that stand for what `canvas` shows, from its upper left corner; null: read the canvas itself. */
export function bytesOf(canvas) {
  const it = held.get(canvas);
  return it && it.w === canvas.width && it.h === canvas.height ? it.px : null;
}
const askers = new WeakMap();
/** Is the last picture of an engine's canvas on its way? (The page has not waited for the card then, as it does where it reads the canvas itself.) */
export const onItsWay = (canvas) => !!askers.get(canvas)?.();

/** For the middle of a pixel of the tile, the place on the picture (0..1, from its upper left corner) that a 2D canvas draws there with setTransform(...to, size / 2, size / 2), translate(-mid) and drawImage(picture, ...where). */
export function placeOf({ size, to: [a, b, c, d], mid, where: [x, y, w, h] }) {
  const det = a * d - b * c, s = size / 2;
  return [d / det / w, -b / det / h, 0, -c / det / w, a / det / h, 0, ((c - d) * s / det + mid[0] - x) / w, ((b - a) * s / det + mid[1] - y) / h, 1];
}
const LAY = `${GLSL_HEAD}
uniform sampler2D uPicture;
uniform mat3 uPlace;
uniform vec3 uGround;
out vec4 o;
void main() {
  vec2 at = (uPlace * vec3(gl_FragCoord.xy, 1.0)).xy;
  vec4 p = at == clamp(at, 0.0, 1.0) ? textureLod(uPicture, at, 0.0) : vec4(0.0);
  o = vec4(p.rgb + uGround * (1.0 - p.a), 1.0);
}`;

/**
 *   take(worn, layer, lay, by, wear, asGood)   `worn`, the canvas that the figure wears, is to show what `layer`, a WebGL canvas, has just
 *                drawn. true: it is on its way, and wear() is called when bytesOf(worn) has it. false: draw it and wear it now.
 *                  layer  none where the picture is more than one such canvas
 *                  lay    null where worn is the layer itself; else how the layer lies on it (placeOf), and `ground`, [r, g, b] of 0..1, under it
 *                  by     what else the picture goes by: where one of these is not what it was a picture ago, the figure is not to wait
 *                  asGood the one that it wears is right until this one comes, whatever it goes by: the first of a run waits too (torus-print.js, drawnFrom)
 *   ahead(layer)   a figure that wears that layer may be about to come: a step of all that the card is to be shown and asked for it, as a picture begins; true: there is another to come, once its program is linked
 *   rest()       a frame without a picture: the one on its way is put on
 *   drop(keep)   it is not wanted any more, and what was made for its size goes (keep: it stays, for the next is of that size)
 * What it holds: a texture and a buffer on the card and an array of the tile's size, and one more texture where the layer has to be
 * laid. 20 MB for the 856 by 1927 of his torus, 22 for 1160 by 1160.
 */
export function createCanvasBytes({ webkit = begunLate(), now = nowMs } = {}) {
  let gl = null, w = 0, h = 0, W = 0, H = 0;                                    // the layer's context and size, and the tile's size
  let turned = null, tile = null, buffer = null, px = null, untried = false, isSure = false;      // (isSure: the card has gone this way before, on this context)
  let staged = null, program = null, isDrawnWith = false, vao = null, off = !webkit;
  let coming = null, stood = null, last = 0, timer = 0;                         // the picture on its way; what the one before stood by, and when it came

  function drop(keep = false) {
    clearTimeout(timer);
    coming = stood = null;
    if (!gl) return;
    held.delete(gl.canvas);
    if (keep) return;
    for (const t of [turned, tile]) if (t) { safeDel(gl, 'deleteTexture', t.tex); safeDel(gl, 'deleteFramebuffer', t.fbo); }
    safeDel(gl, 'deleteBuffer', buffer);
    turned = tile = buffer = px = null;
  }
  /** Another engine draws now, or the context is lost: the program goes too. */
  function leave() {
    drop();
    if (!gl) return;
    cleanupStagedPrograms(gl, staged); deletePrograms(gl, [program]); safeDel(gl, 'deleteVertexArray', vao);
    gl.canvas.removeEventListener('webglcontextlost', leave);
    gl = staged = program = vao = null; isDrawnWith = isSure = false;
  }

  /** The painter whose context this is finds it as it left it. */
  function keeping(f) {
    const t = gl.getParameter(gl.TEXTURE_BINDING_2D), r = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), d = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING), p = gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING);
    f();
    gl.bindTexture(gl.TEXTURE_2D, t); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, r); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, d); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, p);
  }

  /** All that a picture of this size needs is there. (Its program is made beside the page, and the canvas itself is taken meanwhile; and until the card can draw with it for the first time.) */
  function ready(layer, lay) {
    const g = layer.getContext('webgl2'), tw = lay ? lay.size : layer.width, th = lay ? lay.size : layer.height;
    if (!g || g.isContextLost()) return false;
    if (g !== gl) { leave(); gl = g; layer.addEventListener('webglcontextlost', leave); askers.set(layer, () => !!coming); }
    if (!px || layer.width !== w || layer.height !== h || tw !== W || th !== H || !lay !== !tile) {
      drop();
      w = layer.width; h = layer.height; W = tw; H = th; untried = true;
      if (!isSure) while (errorOf(gl) !== gl.NO_ERROR && !gl.isContextLost()) { /* what others left */ }
      keeping(() => {
        fitTarget(gl, turned = {}, w, h);
        if (lay) {
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          fitTarget(gl, tile = {}, W, H);
        }
        buffer = createGlBuffer(gl, gl.PIXEL_PACK_BUFFER, W * H * 4, gl.STREAM_READ);
      });
      px = new Uint8Array(W * H * 4);
    }
    if (!lay || isDrawnWith) return true;
    if (program) return mayDrawFirst();
    try {
      staged ??= stageProgramSpecs(gl, [[QUAD_VS, LAY, { label: 'canvas-bytes' }]]);
      const made = finalizeReadyBatch(gl, staged, gl.getExtension('KHR_parallel_shader_compile'));
      if (!made) return false;
      [program] = made; staged = null; vao = gl.createVertexArray();
      return mayDrawFirst();
    } catch {
      // (a card that will not have it gets the canvas from now on; one that was lost meanwhile says the same, and is asked again)
      off = !gl.isContextLost();
      leave();
      return false;
    }
  }

  /** The picture on its way is taken out of the buffer: what puts it on, or null. */
  function landed() {
    clearTimeout(timer);
    const it = coming;
    coming = null;
    if (!it) return null;
    const p = gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, px);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, p);
    // (asked once for each size: a card that refused a step would dress the figure in black. Where it has gone the way before that is for want of room alone, and the question waits until it is answered at once)
    if (untried) { untried = false; if (isSure) theLine.whenFree(refuses, ASK_MS); else refuses(); if (off) return null; isSure = true; }
    held.set(it.worn, { w: W, h: H, px });
    return it.wear;
  }
  function refuses() { if (gl && errorOf(gl) !== gl.NO_ERROR) { off = true; leave(); } }
  function rest() { landed()?.(); }
  /** No other has followed it for so long: it is put on once the card is through with it. (Until Thu 31 Dec 2026 at once; and as a figure came for the first time, with programs that the card had never drawn with, the page stood for all of them: 0.12 and 0.18 s of the tests' iPad) */
  const putOn = () => theLine.whenFree(rest, RUN_MS);

  /** The ground, and the picture where it lies on it, as a 2D canvas draws them. */
  function laid(lay) {
    const at = gl.getParameter(gl.VIEWPORT), blends = gl.isEnabled(gl.BLEND), unit = gl.getParameter(gl.ACTIVE_TEXTURE), p = gl.getParameter(gl.CURRENT_PROGRAM), v = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
    gl.activeTexture(gl.TEXTURE0);
    const t = gl.getParameter(gl.TEXTURE_BINDING_2D);
    gl.bindTexture(gl.TEXTURE_2D, turned.tex);
    gl.bindFramebuffer(gl.FRAMEBUFFER, tile.fbo);
    gl.viewport(0, 0, W, H);
    gl.disable(gl.BLEND);
    gl.useProgram(program.prog);
    gl.bindVertexArray(vao);
    gl.uniform1i(program.u.uPicture, 0);
    gl.uniformMatrix3fv(program.u.uPlace, false, placeOf(lay));
    gl.uniform3fv(program.u.uGround, lay.ground);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(v); gl.useProgram(p);
    gl.bindTexture(gl.TEXTURE_2D, t); gl.activeTexture(unit);
    if (blends) gl.enable(gl.BLEND);
    gl.viewport(...at);
    if (!isDrawnWith) { isDrawnWith = true; turnsOf(gl).sent(); }
  }

  /** The card copies the picture of this frame into the buffer, upside down: its rows are told from the foot, and a tile's begin at the top. */
  function ask(lay) {
    keeping(() => {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, turned.fbo);
      gl.blitFramebuffer(0, 0, w, h, 0, h, w, 0, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      if (lay) laid(lay);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, (tile || turned).fbo);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    });
    gl.flush();
  }

  function take(worn, layer, lay, by, wear, asGood = false) {
    if (off) { held.delete(worn); return false; }
    const t = now(), stands = [layer, layer?.width, layer?.height, lay?.size, ...by];
    const runs = layer && (asGood || (stood && t - last < RUN_MS && stands.every((x, i) => x === stood[i]))) && ready(layer, lay);
    last = t; stood = stands;
    const wearLast = runs ? landed() : (coming = null);
    if (!runs || off) { held.delete(worn); return false; }
    // (asked before the figure takes the one before: a question to this context would wait until it has)
    ask(lay);
    coming = { worn, wear };
    timer = setTimeout(putOn, RUN_MS);
    wearLast?.();
    return true;
  }
  /**
   * All of the way once, for a picture of four pixels. It was gone for the first time with the second and the third picture that the figure wore: the page asked in the middle of each whether there was an error, and of the second what the card had to say of the program, and stood for all that the card had been given of it
   * (until Thu 31 Dec 2026: 47 ms of the tests' iPad on 3333). Here it is asked as a picture begins.
   */
  function ahead(layer) {
    if (off || coming || !layer || (isSure && layer.getContext('webgl2') === gl)) return false;
    if (!ready(layer, TRIAL)) return !off;
    ask(TRIAL); refuses();
    if (!off) { isSure = true; drop(); }
    return false;
  }
  return { take, ahead, rest, drop };
}
