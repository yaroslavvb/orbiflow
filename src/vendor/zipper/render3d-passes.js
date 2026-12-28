// render3d-passes.js — the scene of the 3D pane (render3d.js) on the graphics card: its programs, buffers and textures, what
// has changed handed over before a frame, and the passes A to D that draw it (render3d.js, "How a frame is drawn").

import { SURFACE_GHOST, MOTIF_FILL_3D } from '../folding/palette.js';
import { createPassPrograms } from '../../fluid-pass-gl.js';
import { WAYS_PROGRAM } from '../../blur3.js';
import { SIGN_PROGRAM, createSigns } from '../../signs-gl.js';
import { FOV_Y } from './render3d-camera.js';
import {
  SURF_VS, DEPTH_VS, DEPTH_FS, FULL_VS, EXPOSE_ADD_FS, EXPOSE_OUT_FS, SURF_FS, LINE_VS, LINE_FS, LINE_WAY_VS, MARK_VS, MARK_FS, withCuts,
} from './render3d-shaders.js';
import { LINE_STRIDE, MARKER_STRIDE } from './render3d-lines.js';
import { accumulateNormals, roundNormals, sortTriangles, probeSheets } from './render3d-mesh.js';
import { warnOnce } from './render3d-messages.js';
import { askBack, noteUse } from '../../rooms.js';

const MAX_ANISO = 16;              // a shape print's texture: anisotropic filtering up to this (where the GPU has it)

/** The scene's side of the card, for one pane (createRenderer's record). `fast`: never the passes for three sheets. */
export function createPasses(pane, { fast }) {
  const { canvas, gl, style, surf, lineState, markState, M, stats, expo } = pane;
  let threeHold = 0;                       // > 0 while the passes for three overlapping sheets are switched on
  let card = null;                         // what the card can do, and the programs it was given to make (begin)

  /**
   * The start, and a lost context come back: the card is asked what it can do, and then given all its programs to make at
   * once. Nothing is asked of it while it makes them, for an answer waits for all that was begun before the question: made
   * one after another they held the page still for 0.4 s of the press of Unfold (Wed 23 Dec 2026). ready() takes them up.
   */
  function begin() {
    const an = gl.getExtension('EXT_texture_filter_anisotropic');
    const anMax = an ? +gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT) : 0;
    const stencil = !fast && gl.getParameter(gl.STENCIL_BITS) >= 8, maxTex = +gl.getParameter(gl.MAX_TEXTURE_SIZE) || 0;
    expo.float = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    pane.aniso = an && anMax > 1 ? [an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(MAX_ANISO, anMax)] : null;
    const made = (list) => createPassPrograms(gl, list.map(([vs, fs]) => [vs, fs, { label: 'render3d' }]));
    const sheet = [[SURF_VS, SURF_FS], [DEPTH_VS, DEPTH_FS]];
    card = {
      stencil, maxTex,
      scene: made([...(pane.cuts ? sheet.map(withCuts) : sheet), [LINE_VS, LINE_FS], [MARK_VS, MARK_FS], ...(stencil ? [[FULL_VS, DEPTH_FS]] : [])]),
      shutter: made([[FULL_VS, EXPOSE_ADD_FS], [FULL_VS, EXPOSE_OUT_FS], WAYS_PROGRAM, [LINE_WAY_VS, WAYS_PROGRAM[1]], SIGN_PROGRAM]),
    };
  }
  /** Is there anything left to wait for before a frame can be drawn? The programs that are made are taken up here; `now`: the rest are waited for. */
  function ready(now = false) {
    if (pane.G) { noteUse(gl); return true; }
    if (pane.lost) return !pane.ok || (!askBack(gl) && now);         // (its context is on the way back: rooms.js)
    const { scene, shutter } = card;
    if (!(scene.poll(now) || scene.failed()) || !(shutter.poll(now) || shutter.failed())) return false;
    if (gl.isContextLost()) return true;                 // (its event is on its way, and all is begun again once it is back)
    if (scene.failed()) { pane.lost = true; pane.ok = false; console.error(scene.why()); return true; }
    if (shutter.failed()) warnOnce('render3d: the shutter cannot be made here, every frame is drawn sharp: ' + shutter.why()?.message);
    initGL();
    return true;
  }
  /** Everything else the renderer keeps on the card, once its programs are made. */
  function initGL() {
    const [surfP, depthP, lineP, markP, fullP] = card.scene.list();
    const g = { surfP, depthP, lineP, markP, fullP, stencil: card.stencil, maxTex: card.maxTex };
    // the shutter's two passes, and the one triangle they are drawn with (a context that cannot make them draws sharp); the ways of the sheet and of its lines, and the signs
    let signP;
    [g.addP, g.outP, g.wayP, g.lineWayP, signP = null] = card.shutter.list() || [null, null, null, null];
    g.signs = createSigns(gl); g.signs.give(signP);
    g.triVao = gl.createVertexArray();
    expo.arr = expo.depth = expo.layers = expo.sum = expo.sumFbo = expo.ways = expo.waysFbo = expo.waysDepth = null; expo.w = expo.h = 0; expo.ok = null; expo.joins = true; expo.warm = false;   // (a new context has none of the old one's)
    // surface
    g.surfVao = gl.createVertexArray();
    g.posBuf = gl.createBuffer(); g.nrmBuf = gl.createBuffer(); g.tintBuf = gl.createBuffer(); g.uvBuf = gl.createBuffer(); g.fadeBuf = gl.createBuffer(); g.idxBuf = gl.createBuffer();
    gl.bindVertexArray(g.surfVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, g.posBuf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, g.nrmBuf); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, g.tintBuf); gl.vertexAttribPointer(2, 1, gl.UNSIGNED_BYTE, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, g.uvBuf); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, g.fadeBuf); gl.vertexAttribPointer(4, 1, gl.UNSIGNED_BYTE, true, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.idxBuf);
    // lines and markers: the four corners of a quad, and the instances' numbers, stride of them each: [location, how many]
    const quads = (corners, stride, parts) => {
      const cornerBuf = gl.createBuffer();
      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(corners), gl.STATIC_DRAW);
      const vao = gl.createVertexArray(), buf = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      let off = 0;
      for (const [loc, size] of parts) {
        gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 4 * stride, 4 * off); gl.vertexAttribDivisor(loc, 1);
        off += size;
      }
      return { vao, buf };
    };
    g.lines = quads([0, -1, 1, -1, 0, 1, 1, 1], LINE_STRIDE, [[1, 3], [2, 3], [3, 3], [4, 3], [5, 4], [6, 4], [7, 4]]);
    g.marks = quads([-1, -1, 1, -1, -1, 1, 1, 1], MARKER_STRIDE, [[1, 3], [2, 4], [3, 3]]);
    gl.bindVertexArray(null);
    if (g.stencil) g.fullVao = gl.createVertexArray();
    // The print's texture (mode 3), on unit 0. While there is none a 1 x 1 stand-in is bound, so the surface shader's
    // sampler always has a complete texture (the modes that never read it draw without a browser's warning).
    // patTex is the texture of the field patData (the array itself) of patSize texels a side: printTexture().
    g.blankTex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, g.blankTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    g.patTex = null; g.patData = null; g.patSize = 0;
    pane.G = g;
    // everything has to be uploaded again (the print's texture too: a new G has none)
    surf.topoDirty = surf.n > 0; surf.posDirty = surf.n > 0; surf.sortDirty = surf.n > 0; surf.order = '';
    lineState.dirty = true; markState.dirty = true;
  }
  /**
   * The GL texture of a shape print's field (tex = { size, data }, see the top of render3d.js), uploaded when the
   * data array or the size is another one than last time; the texture before it is deleted. null: this GPU cannot
   * hold it. Leaves the texture bound to unit 0.
   */
  function printTexture(tex) {
    const { G } = pane;
    if (G.patTex && G.patData === tex.data && G.patSize === tex.size) return G.patTex;
    dropPrintTexture();
    if (G.maxTex > 0 && tex.size > G.maxTex) {
      warnOnce(`render3d: a shape print's texture of ${tex.size} x ${tex.size} texels is more than this GPU takes (${G.maxTex}): the sheet is drawn without its print`);
      return null;
    }
    const t = gl.createTexture();
    if (!t) return null;                               // the context has just gone (its event is still on its way)
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t);
    // one byte a texel, rows of any length, in the order given: row j is the lattice coordinate t = (j + 0.5) / size
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, tex.size, tex.size, 0, gl.RED, gl.UNSIGNED_BYTE, tex.data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (pane.aniso) gl.texParameterf(gl.TEXTURE_2D, ...pane.aniso);
    gl.generateMipmap(gl.TEXTURE_2D);
    G.patTex = t; G.patData = tex.data; G.patSize = tex.size;
    stats.printUploads++;
    return t;
  }
  function dropPrintTexture() {
    const { G } = pane;
    if (G.patTex) gl.deleteTexture(G.patTex);
    G.patTex = null; G.patData = null; G.patSize = 0;
  }

  // What the passes of one frame's scene share (toCard fills it in before the first of them).
  const fr = { m: 0, solid: false, pr: null, sdfTex: null, materialBound: false };
  // Camera uniforms vary between moments. The material, sampler on
  // unit zero and palette belong to the same program for the whole frame.
  function bindMaterial(u, pr, sdfTex) {
    gl.uniform3fv(u.uFront, style.front); gl.uniform3fv(u.uBack, style.back); gl.uniform3fv(u.uGhost, SURFACE_GHOST);
    gl.uniform3fv(u.uFill, MOTIF_FILL_3D);
    gl.uniform1f(u.uOpacity, style.opacity);
    // the print (pr, toCard); a shape print whose texture this GPU cannot hold is no print
    gl.uniform1i(u.uPat, !sdfTex ? 0 : pr.picture ? 4 : 3);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sdfTex || pane.G.blankTex); gl.uniform1i(u.uPatT, 0);
    if (pr && pr.picture) { gl.uniform4fv(u.uPatI, pr.I); gl.uniform3f(u.uPatO, pr.sides, 0, 0); }
    else if (pr) {
      gl.uniform4fv(u.uPatI, pr.I); gl.uniform3fv(u.uPatO, pr.O);
      gl.uniform3fv(u.uPatF0, style.printFront[0]); gl.uniform3fv(u.uPatF1, style.printFront[1]);
      gl.uniform3fv(u.uPatB0, style.printBack[0]); gl.uniform3fv(u.uPatB1, style.printBack[1]);
    }
    gl.uniform1f(u.uGhostMix, 1);
    if (u['uPalF[0]']) gl.uniform3fv(u['uPalF[0]'], style.palF);
    if (u['uPalB[0]']) gl.uniform3fv(u['uPalB[0]'], style.palB);
    // the rim that fades: only on a surface that brought its paper coordinates
    const fd = surf.uv ? style.fade : null;
    if (u.uFade) gl.uniform1i(u.uFade, fd ? fd.mode : 0);
    if (fd && u.uFadeP) { gl.uniform3fv(u.uFadeP, fd.p); gl.uniform3fv(u.uFadeQ, fd.q); gl.uniform3fv(u.uFadeK, fd.k); gl.uniform3fv(u.uFadeC, fd.c); }
  }

  function upload(target, buf, data, length) {
    gl.bindBuffer(target, buf);
    gl.bufferData(target, data, gl.DYNAMIC_DRAW, 0, length);   // re-specify: no stall on buffers still in flight
  }
  /**
   * What has changed of the surface, to the card: its colours and papers, its points and normals, the order of its
   * triangles. -> the ms their sort took.
   */
  function sheetToCard(solid) {
    const { G } = pane;
    const m = surf.m, n = surf.n;
    let sortMs = 0;
    if (surf.topoDirty) {
      gl.bindVertexArray(G.surfVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, G.tintBuf);
      if (surf.tint) { gl.bufferData(gl.ARRAY_BUFFER, surf.tint, gl.STATIC_DRAW); gl.enableVertexAttribArray(2); }
      else { gl.disableVertexAttribArray(2); gl.vertexAttrib1f(2, 0); }
      gl.bindBuffer(gl.ARRAY_BUFFER, G.uvBuf);
      if (surf.uv) { gl.bufferData(gl.ARRAY_BUFFER, surf.uv, gl.STATIC_DRAW); gl.enableVertexAttribArray(3); }
      else { gl.disableVertexAttribArray(3); gl.vertexAttrib2f(3, 0, 0); }
      gl.bindBuffer(gl.ARRAY_BUFFER, G.fadeBuf);
      if (surf.fade) { gl.bufferData(gl.ARRAY_BUFFER, surf.fade, gl.STATIC_DRAW); gl.enableVertexAttribArray(4); }
      else { gl.disableVertexAttribArray(4); gl.vertexAttrib1f(4, 0); }
      gl.bindVertexArray(null);
      surf.topoDirty = false;
    }
    if (surf.posDirty) {
      accumulateNormals(surf.pos, surf.tri, m, surf.nrm);
      if (surf.round) roundNormals(surf.pos, n, surf.nrm, surf.round);
      upload(gl.ARRAY_BUFFER, G.posBuf, surf.pos, 3 * n);
      upload(gl.ARRAY_BUFFER, G.nrmBuf, surf.nrm, 3 * n);
      surf.posDirty = false; surf.sortDirty = true;
    }
    if (surf.sortDirty && solid) {
      // (the triangles in the order they came in, handed over once for each surface)
      if (surf.order !== 'own') { gl.bindVertexArray(G.surfVao); upload(gl.ELEMENT_ARRAY_BUFFER, G.idxBuf, surf.tri, 3 * m); surf.order = 'own'; }
      surf.sortDirty = false; threeHold = 0;
    } else if (surf.sortDirty) {
      const a = performance.now(), r = M.rot;
      sortTriangles(surf.pos, n, surf.tri, m, r[6], r[7], r[8], surf.scratch, surf.sorted);
      sortMs = performance.now() - a;
      gl.bindVertexArray(G.surfVao);
      upload(gl.ELEMENT_ARRAY_BUFFER, G.idxBuf, surf.sorted, 3 * m);
      surf.sortDirty = false; surf.order = 'sorted';
      // Does any part of the picture show exactly three sheets? Only then are the extra passes worth their
      // fill. (Kept on for a while after the last sighting, so they do not flicker on and off.)
      if (G.stencil) { if (probeSheets(surf.pos, n, surf.tri, m, M.pv, 3, surf.probe) > 0) threeHold = 40; else if (threeHold > 0) threeHold--; }
    }
    return sortMs;
  }
  /** What has changed since the last frame, to the card, and `fr` made ready for this one's passes. -> the ms of the sort. */
  function toCard() {
    const { G } = pane;
    // A solid sheet (setStyle's opacity 1) hides all that lies behind it. So the sheets behind the nearest need
    // no order and are not drawn: no sort of the triangles at every turn of the camera, no probe for three
    // sheets, no pass B. (The Unfold view's sheets since his note of Fri 11 Dec 2026, 22:06: "make it, solid, no
    // transparency".)
    const solid = style.opacity >= 0.999;
    if (solid !== surf.solid) { surf.solid = solid; surf.sortDirty = true; surf.order = ''; }
    const m = surf.m, sortMs = m ? sheetToCard(solid) : 0;
    if (lineState.dirty) { if (lineState.count) upload(gl.ARRAY_BUFFER, G.lines.buf, lineState.data, lineState.count * LINE_STRIDE); lineState.dirty = false; }
    if (markState.dirty) { if (markState.count) upload(gl.ARRAY_BUFFER, G.marks.buf, markState.data, markState.count * MARKER_STRIDE); markState.dirty = false; }
    // The print: only on a surface that brought its paper coordinates. A shape print's texture goes to the GPU here,
    // when it is another one than last time; it is let go once the style holds no shape print any more.
    const pr = m && surf.uv ? style.print : null, sdfTex = pr ? pr.picture || printTexture(pr.tex) : null;
    if (G.patTex && !(style.print && style.print.tex)) dropPrintTexture();
    fr.m = m; fr.solid = solid; fr.pr = pr; fr.sdfTex = sdfTex; fr.materialBound = false;
    return sortMs;
  }

  const opaqueSheet = () => style.opacity === 1 && !(surf.uv && style.fade);
  function drawSurface() { gl.drawElements(gl.TRIANGLES, 3 * fr.m, gl.UNSIGNED_INT, 0); }

  /** The sheet's passes without colour (a minimal shader: same positions, nothing to shade). */
  function drawDepth(Mc, three) {
    const { G } = pane;
    gl.useProgram(G.depthP.prog);
    gl.uniformMatrix4fv(G.depthP.u.uProj, false, Mc.proj); gl.uniformMatrix4fv(G.depthP.u.uView, false, Mc.view);
    if (pane.cuts) gl.uniform4fv(G.depthP.u['uCut[0]'], pane.cuts);
    gl.disable(gl.BLEND); gl.colorMask(false, false, false, false);
    if (three) {
      // F: which way the FARTHEST sheet faces, into stencil bit 7. (The last fragment to pass GREATER is the
      // farthest; front faces set the bit, back faces clear it. WebGL wants one reference value for both
      // faces, hence two operations and not two references.) Its depth is thrown away again.
      gl.enable(gl.STENCIL_TEST);
      gl.clearDepth(0); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.depthFunc(gl.GREATER);
      gl.stencilMask(0x80); gl.stencilFunc(gl.ALWAYS, 0x80, 0xFF);
      gl.stencilOpSeparate(gl.FRONT, gl.KEEP, gl.KEEP, gl.REPLACE); gl.stencilOpSeparate(gl.BACK, gl.KEEP, gl.KEEP, gl.ZERO);
      drawSurface();
      gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
      // ... and A also counts the sheets over every sample, into stencil bits 0-6
      gl.stencilMask(0x7F); gl.stencilFunc(gl.ALWAYS, 0, 0xFF); gl.stencilOp(gl.KEEP, gl.INCR, gl.INCR);
    }
    // A: depth of the nearest sheet
    gl.depthFunc(gl.LESS);
    drawSurface();
    if (three) {
      // Z: forget everything except where there are exactly three sheets (one triangle over the whole canvas).
      // Afterwards the stencil reads 0 (not three sheets), 0x03 (three; the farthest shows its back) or
      // 0x83 (three; the farthest shows its front).
      gl.depthMask(false); gl.disable(gl.DEPTH_TEST);
      gl.stencilMask(0xFF); gl.stencilFunc(gl.NOTEQUAL, 3, 0x7F); gl.stencilOp(gl.KEEP, gl.ZERO, gl.ZERO);
      gl.useProgram(G.fullP.prog); gl.bindVertexArray(G.fullVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST); gl.bindVertexArray(G.surfVao);
      gl.stencilMask(0); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
    }
  }

  /**
   * The quads of all lines or of all marks, by their program P from what initGL made for them (own): where the sheet
   * hides them, if `hidden`, then where it does not. bias: how far they are pulled toward the eye.
   */
  function drawQuads(P, own, count, hidden, Mc, bias) {
    const u = P.u, H = canvas.height;
    gl.useProgram(P.prog);
    gl.uniformMatrix4fv(u.uPV, false, Mc.pv); gl.uniform2f(u.uViewport, canvas.width, H); gl.uniform1f(u.uDpr, pane.dpr);
    // (one device px at distance w covers w * 2 tan(FOV_Y / 2) / H world units)
    gl.uniform1f(u.uNear, Mc.near * 0.5); gl.uniform3f(u.uBias, Mc.proj[10], 3.0 * (2 * Math.tan(FOV_Y / 2) / H), bias);
    gl.bindVertexArray(own.vao);
    if (hidden) {
      gl.depthFunc(gl.GREATER); gl.uniform1f(u.uHidden, 1);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    }
    gl.depthFunc(gl.LEQUAL); gl.uniform1f(u.uHidden, 0);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
  }

  /** The surface as the camera Mc sees it: the passes A to C of the top of render3d.js. */
  function drawSheet(Mc) {
    const { G } = pane;
    const three = !fr.solid && G.stencil && threeHold > 0;       // three overlapping sheets somewhere: put them in exact order
    gl.bindVertexArray(G.surfVao);
    // Fully opaque, unfaded sheets can write their own depth. Equal depth
    // still selects the last fragment. A faded rim needs the separate depth
    // pass, even when its interior is opaque.
    const opaque = opaqueSheet();
    if (opaque) gl.disable(gl.BLEND);
    else drawDepth(Mc, three);
    // ---- colour ----
    const u = G.surfP.u;
    gl.useProgram(G.surfP.prog);
    gl.uniformMatrix4fv(u.uProj, false, Mc.proj); gl.uniformMatrix4fv(u.uView, false, Mc.view);
    if (pane.cuts) gl.uniform4fv(u['uCut[0]'], pane.cuts);
    if (!fr.materialBound) {
      bindMaterial(u, fr.pr, fr.sdfTex);
      fr.materialBound = true;
    }
    // B: everything behind the nearest sheet, back to front. B and C split the fragments at "two depth steps
    // behind the nearest sheet" instead of at exact equality with it, so a GPU whose depths are not
    // bit-identical from pass to pass still puts every fragment of the nearest sheet into C and nowhere else.
    if (!opaque) {
      gl.colorMask(true, true, true, true); gl.depthMask(false); gl.enable(gl.BLEND); gl.depthFunc(gl.GREATER);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(0, -2);
    }
    if (three) {
      // Where there are exactly three sheets, two lie behind the nearest one. This draw takes, there, only the
      // faces turned the way the farthest sheet is turned; the next draw takes the faces turned the other way.
      // When the two hidden sheets face opposite ways — a sheet folded back on itself, which is how two sheets
      // usually come to lie almost on top of each other — that is their true order, per pixel, with no help
      // from the sort. (When they face the same way both fall into this draw, in sorted order; and everywhere
      // else this draw is simply the sorted pass.)   Stencil & 0x81: 0 not three, 0x01 / 0x81 three, back / front.
      gl.stencilFuncSeparate(gl.FRONT, gl.NOTEQUAL, 0x01, 0x81); gl.stencilFuncSeparate(gl.BACK, gl.GEQUAL, 0x01, 0x81);
      drawSurface();
      gl.stencilFuncSeparate(gl.FRONT, gl.EQUAL, 0x01, 0x81); gl.stencilFuncSeparate(gl.BACK, gl.LESS, 0x01, 0x81);
      drawSurface();
      gl.disable(gl.STENCIL_TEST); gl.stencilMask(0xFF);
    } else if (!fr.solid) drawSurface();
    // C: the nearest sheet, exact per pixel
    gl.depthFunc(gl.LEQUAL);
    drawSurface();
    gl.disable(gl.POLYGON_OFFSET_FILL);
  }

  /**
   * A pixel sees the sheet and its lines in turn while the shutter is open, and one way is told for all of it. Of those the line is the fine thing: by the sheet's way, as that lay at another moment, the moments of a line were smeared too short
   * or too far, and stood side by side in stripes. So a line has the say, as if it lay nearer to the eye by so much of the frame's radius: more than a piece of the sheet comes and goes in an exposure, and less than a ball is thick.
   */
  const LINE_FIRST = 0.25;
  /** The ways of the sheet and of its lines, from where the camera `then` saw each point to where `now` does, times `much`, in px of the canvas (blur3.js). The sheet's normals may point either way: it is drawn with both. */
  function drawHull(now, then, much) {
    const { wayP, lineWayP, surfVao, lines } = pane.G, r = now.rot;
    const begin = ({ prog, u }, vao) => {
      gl.useProgram(prog); gl.bindVertexArray(vao);
      gl.uniformMatrix4fv(u.uVP, false, now.pv); gl.uniformMatrix4fv(u.uVPs, false, then.pv);
      gl.uniform2f(u.uHalf, canvas.width / 2, canvas.height / 2); gl.uniform1f(u.uStepScale, much);
    };
    if (surf.m) {
      const { u } = wayP;
      begin(wayP, surfVao);
      gl.uniform4f(u.uBall, 0, 0, 0, 0); gl.uniform4f(u.uPrevBall, 0, 0, 0, 0); gl.uniform1f(u.uBack, 0);
      gl.uniform3f(u.uRight, r[0], r[1], r[2]); gl.uniform3f(u.uUp, r[3], r[4], r[5]);
      for (const out of [1, -1]) { gl.uniform1f(u.uOut, out); gl.drawElements(gl.TRIANGLES, 3 * surf.m, gl.UNSIGNED_INT, 0); }
    }
    if (lineState.count) { begin(lineWayP, lines.vao); gl.uniform1f(lineWayP.u.uDpr, pane.dpr); gl.uniform2f(lineWayP.u.uNearer, now.proj[10], LINE_FIRST * pane.cam.radius); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, lineState.count); }
  }

  /**
   * The scene as the camera Mc sees it (its frame's sphere of radius `radius`), into the framebuffer that is bound:
   * the passes A to D of the top of render3d.js. ground: null for the canvas itself (cleared to style.background, or to
   * nothing); [r, g, b] for a moment of an exposure, drawn over that ground with no cover of its own, so that its
   * colours are what the eye is shown and its alpha is the scene's cover still.
   */
  function drawScene(Mc, radius, ground) {
    const { G } = pane;
    const W = canvas.width, H = canvas.height, bg = style.background;
    gl.viewport(0, 0, W, H);
    gl.colorMask(true, true, true, true); gl.depthMask(true); gl.stencilMask(0xFF);
    if (bg) gl.clearColor(bg[0], bg[1], bg[2], 1); else if (ground) gl.clearColor(ground[0], ground[1], ground[2], 0); else gl.clearColor(0, 0, 0, 0);
    gl.clearDepth(1); gl.clearStencil(0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.STENCIL_TEST);
    gl.enable(gl.DEPTH_TEST);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);     // premultiplied alpha everywhere
    if (fr.m) drawSheet(Mc);
    gl.depthMask(false); gl.enable(gl.BLEND);
    const biasConst = 0.003 * radius;
    if (lineState.count) drawQuads(G.lineP, G.lines, lineState.count, lineState.xray, Mc, biasConst);
    // a marker is pulled further toward the eye than a line, so that a sheet rising through it (a cone point
    // on a seam, a point on a double line) does not cut it in half
    if (markState.count) drawQuads(G.markP, G.marks, markState.count, true, Mc, 2 * biasConst);
    gl.bindVertexArray(null);
    gl.depthMask(true); gl.depthFunc(gl.LESS);
  }

  return { begin, ready, toCard, drawScene, drawHull };
}
