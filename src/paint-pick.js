// paint-pick.js — Sample the ink colour under a stroke start (pre-bloom) and map between ink and shaded screen colour.

import { smoothstep } from './gl-math.js';

export const PICK = Object.freeze({
  box: 7,       // px of the drawing: the side of the square that is read
  least: 0.5,   // the share of the square that must be picture (not the page beyond the picture's rim) for a colour to be taken
  wait: 150,    // ms: a stroke waits no longer than this for its colour; after that it is drawn as strokes were
  dim: 0.12,    // an ink no brighter than this is a dark one: its stroke throws no sparks
});

/** How bright a colour is, as the picture's shading weighs it. */
export const luma = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];

/**
 * The colour of a square of the drawing. bytes: RGBA, a byte each, the colour already times its cover (as the
 * drawing keeps them). The middle value of each of red, green and blue over the pixels that are picture, so that a
 * spark or a speck that crosses the square is not taken for the ink under it. Null where fewer than `least` of the
 * pixels are picture (the press was on the page beyond the picture's rim).
 */
export function squareColor(bytes, P = PICK) {
  const n = bytes ? Math.floor(bytes.length / 4) : 0, ch = [[], [], []];
  for (let i = 0; i < n; i++) {
    const a = bytes[4 * i + 3];
    if (a < 128) continue;
    for (let k = 0; k < 3; k++) ch[k].push(Math.min(1, bytes[4 * i + k] / a));
  }
  if (!n || ch[0].length < P.least * n) return null;
  return ch.map((v) => { v.sort((x, y) => x - y); const m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; });
}

// (the picture's shading of an ink that lies full: fluid-shaders-shade.js and fluid-shaders-common.js, `litInk` on a
//  dark ground and `jewel` on a light one. test/paint-pick.test.js reads those lines, so a change there is told here.)
export const SHADE = Object.freeze({ lift: 0.18, from: 0.15, to: 0.75, power: 1.18, jewel: 0.9 });

/** What the picture shows of an ink that lies full, on a dark ground or a light one (its highlights and its glow left out). */
export function shownAs(ink, dark, S = SHADE) {
  if (dark) { const g = 1 + S.lift * smoothstep(S.from, S.to, luma(ink)); return ink.map((v) => Math.min(1, v * g)); }
  return ink.map((v) => S.jewel * Math.pow(Math.max(0, v), S.power));
}

/** The ink that shows as this colour where it lies full: the picture's shading undone. Each part between 0 and 1. */
export function inkFor(seen, dark, S = SHADE) {
  if (!dark) return seen.map((v) => Math.min(1, Math.pow(Math.max(0, v) / S.jewel, 1 / S.power)));
  let ink = seen.map((v) => Math.max(0, Math.min(1, v)));
  for (let i = 0; i < 6; i++) { const g = 1 + S.lift * smoothstep(S.from, S.to, luma(ink)); ink = seen.map((v) => Math.max(0, Math.min(1, v / g))); }
  return ink;
}

/** A dark ink: its stroke throws no sparks. */
export const isDim = (ink, P = PICK) => luma(ink) <= P.dim;

// A stroke throws sparks (fluid-paint-light.js, createBrushSparks). A spark is a fleck of ink laid over the picture's ink
// (fluid-shaders-sparks.js, SPARK_LIT_FS), and on a dark ground a wheel stroke's flecks are its ink drawn `white` of
// the way to white: on a stroke of a dim blue that was a string of white lights, brighter than anything the pencil
// had come down on (seen Tue 8 Dec 2026). So where the ink was taken from the picture a fleck is whitened by as much
// as that ink is bright: not at all where the ink's brightest part is no more than `none` (a fleck of the ink
// itself), as a wheel stroke's where it is `full` and more. (The brightest part, not luma: a bright blue is bright to
// the eye and low in luma.) On a light ground a fleck is the ink, `deep` as dark: as it was.
export const SPARK = Object.freeze({ white: 0.72, none: 0.2, full: 0.85, deep: 0.75 });

/** How much of a wheel stroke's whitening the flecks of a stroke of this ink get on a dark ground: 0 to 1. */
export const sparkShare = (ink, K = SPARK) => smoothstep(K.none, K.full, Math.max(ink[0], ink[1], ink[2]));

/** The colour of the sparks of a stroke whose ink was taken from the picture. */
export function sparkTint(ink, dark, K = SPARK) {
  if (!dark) return ink.map((v) => v * K.deep);
  const b = sparkShare(ink, K);
  return ink.map((v) => v + (1 - v) * K.white * b);
}

/**
 * Where in the drawing the square is read. x, y: the press, in the picture's own px from its top left; W, H: the
 * picture's size in those px; bw, bh: the drawing's size in its own px (its rows count from the bottom). The square
 * is kept inside the drawing. Returns [x, y, side] in the drawing's px, or null where there is no drawing.
 */
export function squareAt(x, y, W, H, bw, bh, P = PICK) {
  if (!(W > 0) || !(H > 0) || !(bw > 0) || !(bh > 0) || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  const n = Math.min(P.box, bw, bh), h = (n - 1) / 2;
  const cx = (x / W) * bw, cy = (1 - y / H) * bh;
  const at = (c, most) => Math.max(0, Math.min(most - n, Math.round(c - 0.5 - h)));
  return [at(cx, bw), at(cy, bh), n];
}

// ---- Asking the drawing ------------------------------------------------------------------------------------------
// A drawing's frame cannot be read once it has been shown, and a read that waits for the graphics card inside a
// frame costs that frame. So the square is asked for right after a frame is drawn, into a buffer of the drawing's
// own, and fetched in a later frame, once the drawing says it is there (as fidelity.js reads its samples).

/** Can this drawing be asked without waiting? */
export const canPick = (gl) => !!gl && typeof gl.readPixels === 'function' && typeof gl.fenceSync === 'function' && typeof gl.clientWaitSync === 'function' && typeof gl.getBufferSubData === 'function' && typeof gl.framebufferTexture2D === 'function' && !!gl.PIXEL_PACK_BUFFER;

// (a frame kept as a texture is read through a frame buffer of the pick's own: one for each drawing)
const readers = new WeakMap();
function readerOf(gl) {
  let f = readers.get(gl);
  if (!f) { f = gl.createFramebuffer(); if (f) { readers.set(gl, f); gl.canvas?.addEventListener?.('webglcontextlost', () => readers.delete(gl), { once: true }); } }
  return f || null;
}

/**
 * Ask the drawing for the square under a press at (x, y) of a picture W by H: to be called right after the frame is
 * drawn, before it is shown. tex: the frame as it is before its glow, where the engine keeps it (a texture of the
 * drawing's own size, a byte for each part); without one the drawing itself is read, which then has no glow on it.
 * What the drawing had bound is bound again, and the texture is let go of. Returns a ticket for pickRead, or null
 * where the drawing cannot be asked. Nothing here waits for the graphics card: no status is asked for either (a
 * texture that cannot be read leaves the square empty, and an empty square is no picture: squareColor).
 */
export function pickBegin(gl, x, y, W, H, P = PICK, tex = null) {
  if (!canPick(gl)) return null;
  const at = squareAt(x, y, W, H, gl.drawingBufferWidth, gl.drawingBufferHeight, P);
  if (!at) return null;
  const reader = tex ? readerOf(gl) : null;
  if (tex && !reader) return null;
  const [px, py, n] = at, buf = gl.createBuffer();
  if (!buf) return null;
  const fb = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING) || null, pb = gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING) || null;
  if (reader) {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, reader);
    gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  } else if (fb) gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf);
  gl.bufferData(gl.PIXEL_PACK_BUFFER, 4 * n * n, gl.STREAM_READ);
  gl.readPixels(px, py, n, n, gl.RGBA, gl.UNSIGNED_BYTE, 0);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pb);
  if (reader) gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
  if (reader || fb) gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!sync) { gl.deleteBuffer(buf); return null; }
  gl.flush();
  return { buf, sync, n };
}

/** Has the drawing answered? undefined: not yet. Otherwise the square's colour (squareColor: null where it was no picture), and the ticket is spent. Never waits. */
export function pickRead(gl, ticket, P = PICK) {
  const st = gl.clientWaitSync(ticket.sync, 0, 0);
  if (st !== gl.ALREADY_SIGNALED && st !== gl.CONDITION_SATISFIED) return undefined;
  const bytes = new Uint8Array(4 * ticket.n * ticket.n), pb = gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING) || null;
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, ticket.buf);
  gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, bytes);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pb);
  pickDrop(gl, ticket);
  return squareColor(bytes, P);
}

/** A ticket that will not be read: its buffer and its marker are given back. */
export function pickDrop(gl, ticket) {
  if (!gl || !ticket) return;
  try { gl.deleteSync(ticket.sync); gl.deleteBuffer(ticket.buf); } catch { /* a drawing that is lost has nothing to give back */ }
}
