// gl3-torus-tile.js — the pattern's tile as the torus wears it: a texture copied from the pane's canvas or from the
// fluid. And the sharp pictures of a figure at rest, one texture to each (fine-coat.js); and the finer parts of what an open tile wears, all in one (open-picture.js, finerParts).

import { createTex2D, setAnisotropy, slantExtOf } from './gl-utils.js';
import { bytesOf } from './canvas-bytes.js';

// The shutter uses units 0 and 1. Keep the print on its own unit for every moment, including the sharp
// frame. A transparent texel leaves the torus plain and the patch sampler complete on all other figures.
export const TORUS_UNIT = 2;
/** The sharp pictures', one at a time. */
export const FINE_UNIT = 3;
/** And the picture that was worn before this one, while this one comes out of it (createTorusTile, keep). The units between have the last picture of the stage, its signs, the globe's shutter and the scrolls. */
export const BEFORE_UNIT = 11;
export const fluidTile = source => !!source?.classList?.contains('fluid-gl');

/**
 * The sharp pictures of a figure at rest: put(k, canvas) copies one, bind(k) has the pass read it at FINE_UNIT, drop() gives them all back. `sound`: they are
 * all still there (a card that lost its context has none of them).
 */
export function createFineTiles(gl) {
  let held = [];
  const at = (f) => { gl.activeTexture(gl.TEXTURE0 + FINE_UNIT); try { f(); } finally { gl.activeTexture(gl.TEXTURE0); } };
  gl.canvas.addEventListener('webglcontextlost', () => { held = []; });
  return {
    unit: FINE_UNIT,
    put(k, canvas) {
      if (gl.isContextLost()) return;
      const { width: w, height: h } = canvas;
      at(() => {
        let it = held[k];
        if (it && (it.w !== w || it.h !== h)) { gl.deleteTexture(it.tex); it = null; }
        if (it) gl.bindTexture(gl.TEXTURE_2D, it.tex);
        else {
          it = held[k] = { w, h, tex: createTex2D(gl, w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR_MIPMAP_LINEAR, gl.CLAMP_TO_EDGE, gl.LINEAR) };
          setAnisotropy(gl, gl.TEXTURE_2D, slantExtOf(gl), 8);
        }
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
        gl.generateMipmap(gl.TEXTURE_2D);
      });
    },
    bind(k) { gl.activeTexture(gl.TEXTURE0 + FINE_UNIT); gl.bindTexture(gl.TEXTURE_2D, held[k]?.tex ?? null); gl.activeTexture(gl.TEXTURE0); },
    drop(from = 0) { for (const it of held.splice(from)) if (it) gl.deleteTexture(it.tex); },
    sound: (n) => { for (let k = 0; k < n; k++) if (!held[k]) return false; return true; },
  };
}

/**
 * The finer parts of the picture that what lies open wears, side by side in one texture, which the pass reads at FINE_UNIT too (no picture has both). Those that are worn stay until the next are all there:
 *   put(k, canvas, places)   the k-th of them, where it lies in that texture (open-picture.js, packed; one that is of another size, and there are none);   wear()  they take the place of the ones before;   bind();   drop()   the card has its room back;   drop(false)   of those that are
 *                        not all there yet
 *   places               those of the ones that are worn, null where none are
 */
export function createFinerTiles(gl) {
  let worn = null, next = null;
  const free = (it) => { if (it && !gl.isContextLost()) gl.deleteTexture(it.tex); return null; };
  const at = (tex, f) => { gl.activeTexture(gl.TEXTURE0 + FINE_UNIT); gl.bindTexture(gl.TEXTURE_2D, tex); f?.(); gl.activeTexture(gl.TEXTURE0); };
  gl.canvas.addEventListener('webglcontextlost', () => { worn = next = null; });
  return {
    unit: FINE_UNIT,
    put(k, canvas, places) {
      if (gl.isContextLost()) return;
      if (!k) {
        next = free(next);
        // (in one size alone: open-picture.js, SMALL. Read slantwise too, as the picture under them is: the equidistant picture of ooo is drawn out three times as far one way as the other, and there its parts came out softer than that. Found Fri 25 Dec 2026)
        at(null, () => { next = { places, tex: createTex2D(gl, places.wide, places.high, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR, gl.CLAMP_TO_EDGE) }; setAnisotropy(gl, gl.TEXTURE_2D, slantExtOf(gl), 8); });
      }
      const [x, y, w, h] = places.at[k]; if (next && (canvas.width !== w || canvas.height !== h)) next = free(next);
      if (next) at(next.tex, () => { gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, canvas); });
    },
    wear() { if (!next) return; free(worn); worn = next; next = null; },
    bind() { at(worn.tex); },
    drop(all = true) { if (all) worn = free(worn); next = free(next); },
    get places() { return worn?.places ?? null; },
  };
}

/**
 * The picture that is worn: wear(canvas), null for none.
 *   wear.lay(k, canvas, x, y, wide, high)   the k-th part of one that is laid in parts, side by side in a texture so large (flat-coat.js);   wear.laid()   all of them are there, and that one is worn from now on, until the next that comes as a whole
 *   wear.keep()   the one of now is kept beside the next one, which the pass reads at BEFORE_UNIT meanwhile. false: there is none to be kept;   wear.drop()   and is kept no longer;   wear.keeps   is one?
 */
export function createTorusTile(gl, changed) {
  let source = null, tex = null, w = 0, h = 0, before = null, coming = null;
  const at = (it, f) => { gl.activeTexture(gl.TEXTURE0 + TORUS_UNIT); gl.bindTexture(gl.TEXTURE_2D, it); try { f(); } finally { gl.bindTexture(gl.TEXTURE_2D, tex); gl.activeTexture(gl.TEXTURE0); } };
  // Enable anisotropic filtering for every curved-surface texture (not just fluid tiles) so handles viewed
  // at grazing angles stay sharp (n-1220-112257, n-1219-151116, n-1220-114849).
  function made(wide, high) { const it = createTex2D(gl, wide, high, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT, gl.LINEAR); setAnisotropy(gl, gl.TEXTURE_2D, slantExtOf(gl), 8); return it; }
  function upload() {
    const width = source ? source.width : 1, height = source ? source.height : 1;
    gl.activeTexture(gl.TEXTURE0 + TORUS_UNIT);
    try {
      if (!tex || !source || w !== width || h !== height) {
        if (tex) gl.deleteTexture(tex);
        w = width; h = height;
        tex = made(w, h);
      } else gl.bindTexture(gl.TEXTURE_2D, tex);
      if (source && tex) {
        // The first row is y = 0. The same canvas can carry a fresh picture every frame.
        // (in WebKit as bytes, while it runs: the canvas itself holds the page up there, canvas-bytes.js)
        const bytes = bytesOf(source);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        if (bytes) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
        else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
        gl.generateMipmap(gl.TEXTURE_2D);
      }
    } finally { gl.activeTexture(gl.TEXTURE0); }
  }
  gl.canvas.addEventListener('webglcontextlost', () => { tex = before = coming = null; });
  gl.canvas.addEventListener('webglcontextrestored', () => { upload(); if (source) changed(); });
  upload();
  const drop = () => { if (before && !gl.isContextLost()) gl.deleteTexture(before); before = null; };
  function wear(canvas) {
    const next = canvas && canvas.width && canvas.height ? canvas : null;
    if (!next && !source) return;
    if (!next) drop();
    source = next;
    if (gl.isContextLost()) return;
    if (coming) { gl.deleteTexture(coming.tex); coming = null; }
    upload();
    changed();
  }
  function keep() {
    if (!source || !tex || gl.isContextLost()) return false;
    drop();
    before = tex; tex = null;
    gl.activeTexture(gl.TEXTURE0 + BEFORE_UNIT); gl.bindTexture(gl.TEXTURE_2D, before); gl.activeTexture(gl.TEXTURE0);
    return true;
  }
  function lay(k, canvas, x, y, wide, high) {
    if (gl.isContextLost()) return;
    if (!k) at(null, () => { if (coming) gl.deleteTexture(coming.tex); coming = { w: wide, h: high, tex: made(wide, high) }; });
    if (coming) at(coming.tex, () => { gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, canvas); });
  }
  /** (its canvas stays the one of the picture before: a card that loses all it has is given that again) */
  function laid() {
    if (!coming || !source || gl.isContextLost()) return false;
    at(coming.tex, () => gl.generateMipmap(gl.TEXTURE_2D));
    drop(); gl.deleteTexture(tex);
    ({ tex, w, h } = coming); coming = null;
    at(tex, () => {});
    changed();
    return true;
  }
  return Object.defineProperty(Object.assign(wear, { keep, drop, lay, laid }), 'keeps', { get: () => !!before });
}
