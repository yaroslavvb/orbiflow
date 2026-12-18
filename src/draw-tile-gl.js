// draw-tile-gl.js — the copies of the Draw print's tiles, laid by the graphics chip (draw-tile.js has the geometry
// and the reasons).
//
// The tiles are the layers of one texture, one for each value of "Time + Color", painted by the print's own
// painter on a 2D canvas and handed over once, when the drawing changes. A frame hands over the copies' meshes
// (places on the screen and places in the tile) and nothing else.
//
// A copy is cut a pixel and a half beyond the piece's walls, which are circles of the tile's chart: the distance to
// each is worked out for every pixel from the place in the tile and from how fast that place changes across the
// screen. Where two copies lie on each other the stronger value is kept (the blend is MAX): both show the same
// picture there, so that is either of them, and ink that lets the ground through is not laid twice.
//
// The picture comes out on a canvas of this module's own, which is not in the page: the print draws it into its
// own canvas, or into the pane's for the shutter.
//
// Or the tiles are made in another module's context, the pane's shutter's (createTileGl(doc, gl)), and laid straight
// onto a framebuffer of it (layOnto): first on a layer of their own, where the blend is MAX, then the layer over
// what the framebuffer holds. A texture cannot be shared between two contexts, so the tiles' pictures are painted
// and handed over once for each. Nothing of that context's state is left changed but what the Clocks' mesh
// leaves too (clocks-mesh-gl.js): the texture and the unit that were up are put back.

import { TILE_WALLS_MOST, TILE_BAND_PX } from './draw-tile.js';

const VERT = `#version 300 es
layout(location=0) in vec2 aPos;
layout(location=1) in vec3 aUv;
layout(location=2) in float aAlpha;
uniform vec2 uScale;
uniform float uUp;
out vec3 vUv;
out float vA;
void main() {
  vUv = aUv; vA = aAlpha;
  gl_Position = vec4(aPos.x * uScale.x - 1.0, uUp * (1.0 - aPos.y * uScale.y), 0.0, 1.0);
}`;

// (the layer over the framebuffer, pixel for pixel)
const OVER_VERT = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
const OVER_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uLayer;
uniform sampler2D uCut;
uniform float uCutOn;
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  // (cut out where the frame's regions are: there the painter's own lines stand, draw-prims-gl.js)
  if (uCutOn > 0.5 && texelFetch(uCut, p, 0).r > 0.5) discard;
  o = texelFetch(uLayer, p, 0);
}`;

const FRAG = `#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform sampler2DArray uTex;
uniform vec4 uWall[${TILE_WALLS_MOST}];
uniform int uWalls;
uniform float uBand;
uniform float uBias;
in vec3 vUv;
in float vA;
out vec4 o;
void main() {
  vec4 ink = texture(uTex, vUv, uBias);
  vec2 c = vUv.xy * 2.0 - 1.0;
  float r2 = dot(c, c);
  // (beyond the chart's round reach there is nothing of the piece)
  if (r2 > 1.0) discard;
  vec2 dx = dFdx(c), dy = dFdy(c);
  float room = 1.0e9;
  for (int i = 0; i < ${TILE_WALLS_MOST}; i++) {
    if (i >= uWalls) break;
    vec4 w = uWall[i];
    float f = w.x * r2 + w.y * c.x + w.z * c.y + w.w;
    vec2 g = vec2(2.0 * w.x * c.x + w.y, 2.0 * w.x * c.y + w.z);
    // (how fast f changes across the screen: the wall is f / that many pixels away)
    float gs = length(vec2(dot(g, dx), dot(g, dy)));
    room = min(room, f / max(gs, 1.0e-12));
  }
  if (room < -uBand) discard;
  o = ink * vA;
}`;

const POLE_VERT = `#version 300 es
layout(location=0) in vec2 aPos;
uniform vec2 uScale;
uniform float uUp;
out vec2 vPos;
void main() {
  vPos = aPos;
  gl_Position = vec4(aPos.x * uScale.x - 1.0, uUp * (1.0 - aPos.y * uScale.y), 0.0, 1.0);
}`;

const POLE_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec4 uGeom;
uniform vec4 uPx;
uniform mat3 uR;
uniform vec4 uPieceA;
uniform vec4 uPieceB;
uniform vec2 uCellO;
uniform vec4 uCellLi;
uniform vec4 uMean;
uniform float uMaxLod;
in vec2 vPos;
out vec4 o;
vec2 picToUv(vec2 pic) {
  vec2 w = vec2(uPieceA.x * pic.x + uPieceA.y * pic.y + uPieceA.z, uPieceB.x * pic.x + uPieceB.y * pic.y + uPieceB.z) - uCellO;
  return vec2(dot(uCellLi.xy, w), dot(uCellLi.zw, w));
}
void main() {
  vec2 d = vPos - uGeom.xy;
  float r = length(d), Rpx = uGeom.z;
  float rim = clamp((Rpx - r) * uPx.x + 0.5, 0.0, 1.0);
  if (rim <= 0.0) discard;
  vec2 u = vec2(d.x, -d.y) / Rpx;
  float pz = sqrt(max(0.0, 1.0 - dot(u, u)));
  vec3 q = uR * vec3(u, pz);
  float px = uPx.y * (Rpx / uGeom.w) * (1.0 + q.z) * (0.82 + 0.18 * pz);
  if (px >= uPx.w) discard;
  float w = 1.0 - smoothstep(uPx.z, uPx.w, px);
  float rxy2 = dot(q.xy, q.xy);
  float denom = q.z < 0.0 ? max(1.0e-12, rxy2 / (1.0 - q.z)) : (1.0 + q.z);
  vec2 uv = picToUv(uGeom.w * q.xy / denom);
  float pzSafe = max(1.0e-3, pz);
  vec3 d0 = uR * vec3(1.0, 0.0, -u.x / pzSafe), d1 = uR * vec3(0.0, -1.0, u.y / pzSafe);
  float inv = 1.0 / max(1.0e-5, 1.0 + q.z), k = uGeom.w * inv / (Rpx * uPx.x);
  vec2 pDx = k * (d0.xy - q.xy * inv * d0.z), pDy = k * (d1.xy - q.xy * inv * d1.z);
  vec2 mDx = vec2(uPieceA.x * pDx.x + uPieceA.y * pDx.y, uPieceB.x * pDx.x + uPieceB.y * pDx.y);
  vec2 mDy = vec2(uPieceA.x * pDy.x + uPieceA.y * pDy.y, uPieceB.x * pDy.x + uPieceB.y * pDy.y);
  vec2 uvDx = vec2(dot(uCellLi.xy, mDx), dot(uCellLi.zw, mDx));
  vec2 uvDy = vec2(dot(uCellLi.xy, mDy), dot(uCellLi.zw, mDy));
  vec4 texCol = textureGrad(uTex, uv, uvDx, uvDy);
  float texSize = exp2(uMaxLod);
  vec2 tx = uvDx * texSize, ty = uvDy * texSize;
  float lod = 0.5 * log2(max(1.0, max(dot(tx, tx), dot(ty, ty))));
  vec4 col = mix(texCol, uMean, smoothstep(uMaxLod - 2.5, uMaxLod - 0.5, lod));
  o = col * (w * rim);
}`;

/**
 * { ok() (whether the chip can be asked: makes the context the first time),
 *   setTiles(cell, layers, paint) (the tiles' pictures: `paint(v, g)` paints the layer v on the 2D context g of a
 *     canvas `cell` px a side, cleared; false where it could not be done),
 *   draw(list, { W, H, pxW, pxH, walls, bias }) (the meshes of the list (draw-tile.js, createTileList) into a canvas
 *     pxW by pxH for a picture W by H css px: the canvas, or null),
 *   layOnto(list, { W, H, pxW, pxH, walls, bias, flip, cut }, dst) (with a context that is not this module's own: the
 *     meshes onto the framebuffer dst, pxW by pxH, over what it holds; `flip`: dst is kept upside down),
 *   lost(), counts() }
 * `ext`: a WebGL 2 context of another module's to make the tiles in, where this one's own canvas is not wanted.
 */
export function createTileGl(doc = typeof document !== 'undefined' ? document : null, ext = null) {
  let cv = null, gl = null, dead = false, tried = false, prog = null, U = null, vao = null, vbo = null, ibo = null;
  let overP = null, overU = null, overVao = null, layerTex = null, layerFbo = null, layerW = 0, layerH = 0, madeIn = null;
  let poleP = null, poleU = null, poleVao = null, poleVbo = null, poleTex = null, poleDead = false;
  let tex = null, texCell = 0, texLayers = 0, vCap = 0, iCap = 0, scratch = null, made = 0, uploads = 0, draws = 0, aniso = null;
  const wallBuf = new Float32Array(4 * TILE_WALLS_MOST), poleVerts = new Float32Array(8), poleR = new Float32Array(9);

  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  }
  function init() {
    prog = gl.createProgram();
    const vs = compile(gl.VERTEX_SHADER, VERT), fs = compile(gl.FRAGMENT_SHADER, FRAG);
    gl.attachShader(prog, vs); gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs); gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { gl.deleteProgram(prog); prog = null; return false; }
    U = {
      scale: gl.getUniformLocation(prog, 'uScale'), tex: gl.getUniformLocation(prog, 'uTex'), wall: gl.getUniformLocation(prog, 'uWall[0]'),
      walls: gl.getUniformLocation(prog, 'uWalls'), band: gl.getUniformLocation(prog, 'uBand'), bias: gl.getUniformLocation(prog, 'uBias'), up: gl.getUniformLocation(prog, 'uUp'),
    };
    vao = gl.createVertexArray(); vbo = gl.createBuffer(); ibo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 8);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 24, 20);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bindVertexArray(null);
    vCap = 0; iCap = 0;
    aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (ext) {
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      overP = gl.createProgram();
      const ov = compile(gl.VERTEX_SHADER, OVER_VERT), of = compile(gl.FRAGMENT_SHADER, OVER_FRAG);
      gl.attachShader(overP, ov); gl.attachShader(overP, of);
      gl.linkProgram(overP);
      gl.deleteShader(ov); gl.deleteShader(of);
      if (!gl.getProgramParameter(overP, gl.LINK_STATUS)) { gl.deleteProgram(overP); overP = null; return false; }
      overU = { layer: gl.getUniformLocation(overP, 'uLayer'), cut: gl.getUniformLocation(overP, 'uCut'), cutOn: gl.getUniformLocation(overP, 'uCutOn') };
      overVao = gl.createVertexArray();
      return true;
    }
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    return true;
  }
  function ok() {
    if (dead) return false;
    if (gl) return !gl.isContextLost();
    if (tried || !doc) return false;
    tried = true;
    if (ext) {
      // (another module's context: made there, lost and found again with it)
      try {
        if (typeof ext.createVertexArray !== 'function' || ext.isContextLost()) { tried = false; return false; }
        gl = ext;
        if (!init()) { dead = true; gl = null; return false; }
        if (gl.canvas && gl.canvas.addEventListener) gl.canvas.addEventListener('webglcontextlost', () => { gl = null; prog = null; overP = null; poleP = null; poleTex = null; poleVao = null; poleVbo = null; poleDead = false; tex = null; texCell = 0; texLayers = 0; layerTex = null; layerFbo = null; layerW = 0; layerH = 0; vCap = 0; iCap = 0; tried = false; }, { once: true });
        made++;
        return true;
      } catch { dead = true; gl = null; return false; }
    }
    try {
      cv = doc.createElement('canvas');
      cv.width = 2; cv.height = 2;
      gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true });
      if (!gl) { dead = true; return false; }
      cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); gl = null; prog = null; poleP = null; poleTex = null; poleVao = null; poleVbo = null; poleDead = false; tex = null; texCell = 0; texLayers = 0; dead = true; });
      cv.addEventListener('webglcontextrestored', () => { dead = false; tried = false; });
      if (!init()) { dead = true; gl = null; return false; }
      made++;
      return true;
    } catch { dead = true; gl = null; return false; }
  }

  function setTiles(cell, layers, paint) {
    if (!ok() || !(cell > 0) || !(layers > 0)) return false;
    if (cell > gl.getParameter(gl.MAX_TEXTURE_SIZE) || layers > gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS)) return false;
    if (!scratch) scratch = doc.createElement('canvas');
    if (scratch.width !== cell || scratch.height !== cell) { scratch.width = cell; scratch.height = cell; }
    const g = scratch.getContext('2d');
    if (!g) return false;
    const was = ext ? { unit: gl.getParameter(gl.ACTIVE_TEXTURE), prem: gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL), flipY: gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL) } : null;
    if (was) gl.activeTexture(gl.TEXTURE0);
    const arrWas = was ? gl.getParameter(gl.TEXTURE_BINDING_2D_ARRAY) : null;
    if (!tex || texCell !== cell || texLayers !== layers) {
      if (tex) gl.deleteTexture(tex);
      tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1 + Math.floor(Math.log2(cell)), gl.RGBA8, cell, cell, layers);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1));
      texCell = cell; texLayers = layers;
    } else gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    const clk = () => (typeof performance !== 'undefined' ? performance.now() : 0);
    let tp = 0, tu = 0;
    for (let v = 0; v < layers; v++) {
      const a = clk();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      g.clearRect(0, 0, cell, cell);
      paint(v, g);
      const b = clk();
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, v, cell, cell, 1, gl.RGBA, gl.UNSIGNED_BYTE, scratch);
      uploads++;
      tp += b - a; tu += clk() - b;
    }
    const c = clk();
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    madeIn = { paint: tp, upload: tu, mips: clk() - c };
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, arrWas);
    if (was) { gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, was.prem); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, was.flipY); gl.activeTexture(was.unit); }
    return !gl.isContextLost() && gl.getError() === gl.NO_ERROR;
  }

  /** The meshes into the framebuffer that is bound, cleared first, the blend MAX. `up`: -1 where the target is kept upside down. */
  function lay(list, { W, H, pxW, pxH, walls, bias = -0.25, band = TILE_BAND_PX }, up = 1) {
    gl.viewport(0, 0, pxW, pxH);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    draws++;
    if (!(list.ni > 0)) return;
    gl.useProgram(prog);
    gl.uniform2f(U.scale, 2 / W, 2 / H);
    gl.uniform1f(U.up, up);
    const n = walls ? Math.min(TILE_WALLS_MOST, walls.length >> 2) : 0;
    wallBuf.fill(0);
    if (n) wallBuf.set(walls.subarray(0, 4 * n));
    gl.uniform4fv(U.wall, wallBuf);
    gl.uniform1i(U.walls, n);
    // (the band is in pixels of the canvas, which has pxW / W of them to a css pixel)
    gl.uniform1f(U.band, band * (pxW / W));
    gl.uniform1f(U.bias, bias);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    gl.uniform1i(U.tex, 0);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MAX);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    const verts = list.verts.subarray(0, 6 * list.nv), idx = list.idx.subarray(0, list.ni);
    if (verts.length > vCap) { vCap = Math.max(verts.length, 2 * vCap); gl.bufferData(gl.ARRAY_BUFFER, 4 * vCap, gl.DYNAMIC_DRAW); }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, verts);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    if (idx.length > iCap) { iCap = Math.max(idx.length, 2 * iCap); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, 4 * iCap, gl.DYNAMIC_DRAW); }
    gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, idx);
    gl.drawElements(gl.TRIANGLES, list.ni, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    gl.blendEquation(gl.FUNC_ADD);
    gl.disable(gl.BLEND);
  }
  function draw(list, o) {
    if (ext || !ok() || !tex || !(o.pxW > 0) || !(o.pxH > 0)) return null;
    if (cv.width !== o.pxW || cv.height !== o.pxH) { cv.width = o.pxW; cv.height = o.pxH; }
    lay(list, o);
    return gl.isContextLost() ? null : cv;
  }
  function layOnto(list, o, dst) {
    if (!ext || !ok() || !tex || !(o.pxW > 0) || !(o.pxH > 0)) return false;
    const unit = gl.getParameter(gl.ACTIVE_TEXTURE);
    gl.activeTexture(gl.TEXTURE0);
    const was2d = gl.getParameter(gl.TEXTURE_BINDING_2D), wasArr = gl.getParameter(gl.TEXTURE_BINDING_2D_ARRAY);
    if (!layerTex || layerW !== o.pxW || layerH !== o.pxH) {
      if (!layerTex) layerTex = gl.createTexture();
      if (!layerFbo) layerFbo = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, layerTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, o.pxW, o.pxH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, layerFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, layerTex, 0);
      const whole = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      layerW = whole ? o.pxW : 0; layerH = whole ? o.pxH : 0;
      if (!whole) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, was2d); gl.activeTexture(unit); return false; }
    }
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, layerFbo);
    lay(list, o, o.flip ? -1 : 1);
    // (the layer over what dst holds: the inks come times their strength)
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst);
    gl.viewport(0, 0, o.pxW, o.pxH);
    gl.useProgram(overP);
    gl.bindTexture(gl.TEXTURE_2D, layerTex);
    gl.uniform1i(overU.layer, 0);
    // (the regions to cut out, `o.cut`, on the second unit. Something of this module's stands there at this draw
    // whether it is read or not: left to the host's, it could be the picture that is drawn into)
    gl.activeTexture(gl.TEXTURE1);
    const was1 = gl.getParameter(gl.TEXTURE_BINDING_2D);
    gl.bindTexture(gl.TEXTURE_2D, o.cut || layerTex);
    gl.uniform1i(overU.cut, 1);
    gl.uniform1f(overU.cutOn, o.cut ? 1 : 0);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(overVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
    gl.bindTexture(gl.TEXTURE_2D, was1);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, was2d);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, wasArr);
    gl.activeTexture(unit);
    return !gl.isContextLost();
  }

  function ensurePole() {
    if (poleP) return true;
    if (poleDead || !ok()) return false;
    poleP = gl.createProgram();
    const vs = compile(gl.VERTEX_SHADER, POLE_VERT), fs = compile(gl.FRAGMENT_SHADER, POLE_FRAG);
    gl.attachShader(poleP, vs); gl.attachShader(poleP, fs);
    gl.linkProgram(poleP);
    gl.deleteShader(vs); gl.deleteShader(fs);
    if (!gl.getProgramParameter(poleP, gl.LINK_STATUS)) { gl.deleteProgram(poleP); poleP = null; poleDead = true; return false; }
    poleU = {
      scale: gl.getUniformLocation(poleP, 'uScale'), up: gl.getUniformLocation(poleP, 'uUp'), tex: gl.getUniformLocation(poleP, 'uTex'),
      geom: gl.getUniformLocation(poleP, 'uGeom'), px: gl.getUniformLocation(poleP, 'uPx'), R: gl.getUniformLocation(poleP, 'uR'),
      pieceA: gl.getUniformLocation(poleP, 'uPieceA'), pieceB: gl.getUniformLocation(poleP, 'uPieceB'),
      cellO: gl.getUniformLocation(poleP, 'uCellO'), cellLi: gl.getUniformLocation(poleP, 'uCellLi'),
      mean: gl.getUniformLocation(poleP, 'uMean'), maxLod: gl.getUniformLocation(poleP, 'uMaxLod'),
    };
    const wasVao = ext ? gl.getParameter(gl.VERTEX_ARRAY_BINDING) : null;
    const wasBuf = ext ? gl.getParameter(gl.ARRAY_BUFFER_BINDING) : null;
    poleVao = gl.createVertexArray(); poleVbo = gl.createBuffer();
    gl.bindVertexArray(poleVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, poleVbo);
    gl.bufferData(gl.ARRAY_BUFFER, 32, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(wasVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, wasBuf);
    return true;
  }

  function setPole(canvas) {
    const side = canvas ? canvas.width : 0;
    if (!ok() || !(side > 0) || canvas.height !== side || !ensurePole()) return false;
    if (side > gl.getParameter(gl.MAX_TEXTURE_SIZE)) return false;
    const was = ext ? { unit: gl.getParameter(gl.ACTIVE_TEXTURE), prem: gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL), flipY: gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL) } : null;
    if (was) gl.activeTexture(gl.TEXTURE0);
    const was2d = was ? gl.getParameter(gl.TEXTURE_BINDING_2D) : null;
    if (!poleTex) {
      poleTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, poleTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1));
    } else gl.bindTexture(gl.TEXTURE_2D, poleTex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.generateMipmap(gl.TEXTURE_2D);
    uploads++;
    gl.bindTexture(gl.TEXTURE_2D, was2d);
    if (was) { gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, was.prem); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, was.flipY); gl.activeTexture(was.unit); }
    return !gl.isContextLost() && gl.getError() === gl.NO_ERROR;
  }

  function layPole(o, up = 1) {
    const [cx, cy, Rpx, stereoR] = o.geom;
    const x0 = Math.max(0, cx - Rpx - 2), y0 = Math.max(0, cy - Rpx - 2);
    const x1 = Math.min(o.W, cx + Rpx + 2), y1 = Math.min(o.H, cy + Rpx + 2);
    if (!(x1 > x0 && y1 > y0)) return;
    poleVerts[0] = x0; poleVerts[1] = y0; poleVerts[2] = x1; poleVerts[3] = y0;
    poleVerts[4] = x0; poleVerts[5] = y1; poleVerts[6] = x1; poleVerts[7] = y1;
    const R = o.R;
    poleR[0] = R[0]; poleR[1] = R[1]; poleR[2] = R[2];
    poleR[3] = R[3]; poleR[4] = R[4]; poleR[5] = R[5];
    poleR[6] = R[6]; poleR[7] = R[7]; poleR[8] = R[8];
    gl.useProgram(poleP);
    gl.uniform2f(poleU.scale, 2 / o.W, 2 / o.H);
    gl.uniform1f(poleU.up, up);
    gl.uniform4f(poleU.geom, cx, cy, Rpx, stereoR);
    gl.uniform4f(poleU.px, o.pxW / o.W, o.span, o.pxLo, o.pxHi);
    gl.uniformMatrix3fv(poleU.R, false, poleR);
    gl.uniform4f(poleU.pieceA, o.pieceA[0], o.pieceA[1], o.pieceA[2], 0);
    gl.uniform4f(poleU.pieceB, o.pieceB[0], o.pieceB[1], o.pieceB[2], 0);
    gl.uniform2f(poleU.cellO, o.cellO[0], o.cellO[1]);
    gl.uniform4f(poleU.cellLi, o.cellLi[0], o.cellLi[1], o.cellLi[2], o.cellLi[3]);
    gl.uniform4f(poleU.mean, o.mean[0], o.mean[1], o.mean[2], o.mean[3]);
    gl.uniform1f(poleU.maxLod, o.maxLod);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, poleTex);
    gl.uniform1i(poleU.tex, 0);
    gl.bindVertexArray(poleVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, poleVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, poleVerts);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    draws++;
  }

  function drawPole(o) {
    if (ext || !ok() || !poleP || !poleTex || !(o.pxW > 0) || !(o.pxH > 0)) return null;
    if (cv.width !== o.pxW || cv.height !== o.pxH) { cv.width = o.pxW; cv.height = o.pxH; }
    gl.viewport(0, 0, o.pxW, o.pxH);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.BLEND);
    layPole(o, 1);
    return gl.isContextLost() ? null : cv;
  }

  function layPoleOnto(o, dst) {
    if (!ext || !ok() || !poleP || !poleTex || !(o.pxW > 0) || !(o.pxH > 0)) return false;
    const unit = gl.getParameter(gl.ACTIVE_TEXTURE);
    gl.activeTexture(gl.TEXTURE0);
    const was2d = gl.getParameter(gl.TEXTURE_BINDING_2D);
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst);
    gl.viewport(0, 0, o.pxW, o.pxH);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    layPole(o, o.flip ? -1 : 1);
    gl.disable(gl.BLEND);
    gl.bindTexture(gl.TEXTURE_2D, was2d);
    gl.activeTexture(unit);
    return !gl.isContextLost();
  }

  /**
   * For a check: this module's own context taken away as a browser takes it (a tab put away on a phone loses its
   * pictures), and given back a moment later. False where the context is another module's, or there is none.
   */
  function lose() {
    if (ext || !gl) return false;
    const e = gl.getExtension('WEBGL_lose_context');
    if (!e) return false;
    e.loseContext();
    setTimeout(() => { try { e.restoreContext(); } catch { /* gone for good */ } }, 0);
    return true;
  }
  return { ok, setTiles, draw, layOnto, setPole, drawPole, layPoleOnto, lose, lost: () => dead, counts: () => ({ made, uploads, draws, cell: texCell, layers: texLayers, madeIn }) };
}
