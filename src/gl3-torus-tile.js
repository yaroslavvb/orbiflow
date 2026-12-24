// gl3-torus-tile.js — the pattern's tile as the torus wears it: a texture copied from the pane's canvas or from the
// fluid.

import { createTex2D } from './gl-utils.js';
import { bytesOf } from './canvas-bytes.js';

// The shutter uses units 0 and 1. Keep the print on its own unit for every moment, including the sharp
// frame. A transparent texel leaves the torus plain and the patch sampler complete on all other figures.
export const TORUS_UNIT = 2;
export const fluidTile = source => !!source?.classList?.contains('fluid-gl');

/** `slant`: along how many places of a slant this card can read, where it has been asked; a card that has not is asked once, at the first picture. */
export function createTorusTile(gl, changed, slant = 0) {
  let source = null, tex = null, w = 0, h = 0;
  function upload() {
    const width = source ? source.width : 1, height = source ? source.height : 1;
    gl.activeTexture(gl.TEXTURE0 + TORUS_UNIT);
    try {
      if (!tex || !source || w !== width || h !== height) {
        if (tex) gl.deleteTexture(tex);
        w = width; h = height;
        tex = createTex2D(gl, w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT, gl.LINEAR);
        // Enable anisotropic filtering for every curved-surface texture (not just fluid tiles) so handles viewed
        // at grazing angles stay sharp (n-1220-112257, n-1219-151116, n-1220-114849).
        const ext = gl.getExtension?.('EXT_texture_filter_anisotropic');
        if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT,
          Math.min(8, slant ||= gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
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
  gl.canvas.addEventListener('webglcontextlost', () => { tex = null; });
  gl.canvas.addEventListener('webglcontextrestored', () => { upload(); if (source) changed(); });
  upload();
  return (canvas) => {
    const next = canvas && canvas.width && canvas.height ? canvas : null;
    if (!next && !source) return;
    source = next;
    if (gl.isContextLost()) return;
    upload();
    changed();
  };
}
