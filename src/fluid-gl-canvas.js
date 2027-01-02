// fluid-gl-canvas.js — the size of the engine's canvas, which is a question to the card: the page stands until that has come to it (card-line.js).
//
//   ctx.fitCanvas(size)   the canvas gets the size of the picture, { W, H, dpr, wPx, hPx, isShot }: at once where the pane is another one, or the figure that wears the picture, or a still is taken. Who calls it before the card is given anything of the frame stands for nothing
//   ctx.takePaper(size)   … and where it could not have it yet the frame is painted on a sheet of its own, `ctx.paper`, { fbo, tex, w, h }; null: on the canvas
//   ctx.layPaper()        that sheet is laid over the canvas
//   ctx.losePaper(isLost)   it goes; isLost: with the context
//
// A picture that is made softer because its card is late, or has a lower level of the quality, has fewer pixels in the same pane. The canvas was given its size in that very picture, behind the step's passes, and so of a card that had two to five pictures in its line: the two steps down of a wheel
// on ∗442 stood for 64 and 53 ms on his laptop (Wed 30 Dec 2026), as long as four pictures each, to spare the card a fifth of one. Now the softer picture is painted as small at once, and laid over the canvas as large as that is, as the browser lays a small canvas over its pane. The canvas has the size as a
// picture begins that finds the card free, or after a second. The same for the way back, to the finer picture. (The Waves and the Ripples keep their canvas at every level, pixel-print.js, and lay every softer picture over it so.)

import { theLine } from './card-line.js';
import { fitTarget, safeDel } from './gl-utils.js';

/** And no longer, ms: that sheet takes the card a pass over all of the canvas in every picture, and one that stays late, or a phone's, whose browser hears two or three pictures later that it is through, is never seen free under pictures that go on. */
const AT_LAST_MS = 1000;

export function installCanvas(ctx) {
  const { canvas } = ctx, sheet = {}, pane = { W: 0, H: 0, dpr: 0 };      // (pane: that of the picture whose size the canvas has)
  let isFree = false, isAsking = false;

  /** The card is through with all it was given, and a picture begins with this. (What stands stopped is drawn once more for it: it is to be as sharp as it can) */
  function cardIsFree() {
    isFree = true;
    if (!isAsking) ctx.askPicture();
  }
  /** Is the picture another one for its quality alone, and the card at work still? (A still is read in the turn that it is drawn in, and is as fine as it can be) */
  function mustWait({ W, H, dpr, isShot }) {
    if (isShot || W !== pane.W || H !== pane.H || dpr !== pane.dpr) return false;
    isAsking = true;
    if (!isFree) theLine.whenFree(cardIsFree, AT_LAST_MS);
    isAsking = false;
    return !isFree;
  }

  function fitCanvas(size) {
    const { W, H, dpr, wPx, hPx } = size;
    if (canvas.width !== wPx || canvas.height !== hPx) {
      if (mustWait(size)) return false;
      theLine.ask('size', () => { canvas.width = wPx; canvas.height = hPx; });
    }
    Object.assign(pane, { W, H, dpr });
    isFree = false;
    if (sheet.tex) losePaper();
    return true;
  }

  function takePaper(size) {
    const { gl } = ctx;
    if (fitCanvas(size)) { ctx.paper = null; return; }
    fitTarget(gl, sheet, size.wPx, size.hPx);
    ctx.paper = sheet;
    // (a canvas is empty as a picture begins, and a picture need not cover all of it)
    gl.bindFramebuffer(gl.FRAMEBUFFER, sheet.fbo); gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, null);
  }

  function layPaper() {
    const { gl, paper } = ctx;
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, paper.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    gl.blitFramebuffer(0, 0, paper.w, paper.h, 0, 0, canvas.width, canvas.height, gl.COLOR_BUFFER_BIT, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function losePaper(isLost = false) {
    if (!isLost) { safeDel(ctx.gl, 'deleteFramebuffer', sheet.fbo); safeDel(ctx.gl, 'deleteTexture', sheet.tex); }
    ctx.paper = sheet.tex = sheet.fbo = null; sheet.w = sheet.h = 0;
  }

  Object.assign(ctx, { fitCanvas, takePaper, layPaper, losePaper });
}
