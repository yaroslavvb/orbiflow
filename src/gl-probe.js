// gl-probe.js — a small copy of the picture that was just drawn, for the page's meters, without the page waiting for it.
//
// The meters of pops and of sharpness look at the picture in a thumbnail of 32 x 32. Taken through a 2D canvas
// (drawImage, then getImageData) it makes the script wait until the graphics card has drawn the frame: in Safari on his
// laptop, Sun 13 Dec 2026, 12 to 14 ms in every eleventh frame of the Ripples, so that the meter itself cost the pictures
// it was to count (57 a second where there are 60), and in WebKit a worker that reads the copy does not help, for the
// copying waits already. So the card makes the thumbnail into a buffer that is fetched some frames later, when a fence
// says that it has come: 0.4 ms. It goes down by halves, so that every pixel of the picture counts: read at one point in
// a hundred, the rings of the Ripples came out otherwise in every copy, and a meter of pops takes that for a change.
// (The pane has one like it in its own renderer, chain-gl.js.)

/**
 * `gl`: the context whose canvas is looked at (no multisampled backing: antialias false). `size`: the thumbnail's side.
 *   warm(w, h)         the pictures on the way down made ahead, at rest: each is memory the card gives in its own time
 *   take(w, h, meta)   the canvas's picture now, in the very task it was drawn in; false where two are on their way still
 *   poll()             those that have come: [{ buf, w, h, meta }], the lowest row first, the older one first
 *   pending()          whether one is on its way
 *   reset()            the context is another one: nothing of the old is kept
 */
export function createGlProbe(gl, size = 32) {
  const able = () => !!gl && typeof gl.blitFramebuffer === 'function' && typeof gl.fenceSync === 'function' && typeof gl.clientWaitSync === 'function'
    && typeof gl.getBufferSubData === 'function' && !!gl.PIXEL_PACK_BUFFER && !(gl.isContextLost && gl.isContextLost());
  const slots = [0, 1].map(() => ({ pbo: null, sync: null, meta: null, no: 0, buf: new Uint8Array(4 * size * size) }));
  let steps = null, ofW = 0, ofH = 0, failed = false, no = 0;

  /** The pictures on the way down from a canvas of w x h: each half of the one before, the last one the thumbnail. */
  function make(w, h) {
    if (steps && ofW === w && ofH === h) return true;
    if (failed || !able()) return false;
    for (const s of steps || []) { gl.deleteFramebuffer(s.fbo); gl.deleteTexture(s.tex); }
    const sides = [];
    for (let a = w, b = h; a > 2 * size || b > 2 * size;) { a = Math.max(size, Math.ceil(a / 2)); b = Math.max(size, Math.ceil(b / 2)); sides.push([a, b]); }
    const made = [...sides, [size, size]].map(([a, b]) => {
      const tex = gl.createTexture(), fbo = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, a, b, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return { w: a, h: b, tex, fbo, whole: gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE };
    });
    for (const s of slots) {
      if (s.pbo) continue;
      s.pbo = gl.createBuffer();
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, s.pbo);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, s.buf.byteLength, gl.STREAM_READ);
    }
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    failed = !made.every((m) => m.whole) || !slots.every((s) => s.pbo);
    steps = failed ? null : made; ofW = w; ofH = h;
    return !failed;
  }

  return {
    warm: (w, h) => w >= size && h >= size && make(w, h),
    take(w, h, meta = null) {
      const slot = slots.find((s) => !s.sync);
      if (!slot || !(w >= size && h >= size) || !make(w, h) || !able()) return false;
      let from = null, fw = w, fh = h;
      for (const to of steps) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.fbo);
        gl.blitFramebuffer(0, 0, fw, fh, 0, 0, to.w, to.h, gl.COLOR_BUFFER_BIT, gl.LINEAR);
        from = to.fbo; fw = to.w; fh = to.h;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, from);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, slot.pbo);
      gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, 0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      slot.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      slot.meta = meta; slot.no = ++no;
      return !!slot.sync;
    },
    poll() {
      const got = [];
      if (!steps || !able()) return got;
      for (const s of slots.filter((x) => x.sync).sort((a, b) => a.no - b.no)) {
        const st = gl.clientWaitSync(s.sync, 0, 0);
        if (st === gl.TIMEOUT_EXPIRED) continue;
        gl.deleteSync(s.sync);
        s.sync = null;
        if (st !== gl.ALREADY_SIGNALED && st !== gl.CONDITION_SATISFIED) continue;
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, s.pbo);
        gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, s.buf);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        got.push({ buf: s.buf, w: size, h: size, meta: s.meta });
      }
      return got;
    },
    pending: () => slots.some((s) => !!s.sync),
    reset() { steps = null; failed = false; for (const s of slots) s.pbo = s.sync = s.meta = null; },
  };
}
