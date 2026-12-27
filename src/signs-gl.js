// signs-gl.js — the signs, names, plates and letters of a figure, in a picture that a shutter takes.
//
// At rest each of them is an element of the page that lies over the canvas (gl3-names.js, guesthelp.js, render3d-labels.js), and no
// shutter takes an element: sharp beside a smeared figure, it is seen as a row of copies. His note of Sun 6 Dec 2026, 07:03: "I'm
// seeing ghosting for the generator symbols ... It's missing motion blur". From then on the element was stretched along its way, and
// was fainter by as much. But an element is stretched with its hard edges and laid on in the screen's own numbers: a sign at 30 px a
// frame was a third as strong as in the light of sharp pictures, and one that went slower than its own size was as good as sharp.
// Since Sun 27 Dec 2026 the elements are put away in an exposed frame, and the stage draws their pictures into every moment of it as it
// draws the figure, and their ways among the figure's (blur3.js, WAYS_PROGRAM). So one shutter takes them all, over what is behind them.
//
//   const signs = createSigns(gl)
//   signs.give(program)             what they are drawn with, made of SIGN_PROGRAM ({ p, u } or { prog, u });  signs.able: is it there? (Where it cannot be made, the
//                                   elements stay over the picture, sharp)
//   signs.ready(list)               their pictures are made: while nothing moves, so that a motion waits for none;  signs.first(): and one is
//                                   drawn where nobody sees it, for the card builds what it draws with at its first draw
//   signs.paint(list, at, W, H)     laid over what is drawn, sign i about the place (at[2 i], at[2 i + 1]) of a pane of W by H css px
//   signs.ways(hull, list, from, to, W, H, half, much)
//                                   the ways that they went from the places `from` to the places `to`, times `much`, drawn with the hull's
//                                   program over the figure's; half: half the size of the picture that is smeared along them, [x, y]
//   a sign   { look, left }         look: signLook();  left: how much of it there is, 0 to 1
//   A place that is no number (behind the eye) has nothing.

import { GLSL_HEAD, bindTex2D, setTexParams } from './gl-utils.js';
import { parseHexRgb } from './gl-math.js';
import { markPath } from './marks.js';

export const SIGN_PROGRAM = [`${GLSL_HEAD}layout(location=0) in vec3 aPos; uniform vec4 uAt, uCell; out vec2 vAt;
void main() { vAt = uCell.xy + uCell.zw * (0.5 + vec2(0.5, -0.5) * aPos.xy); gl_Position = vec4(uAt.xy + uAt.zw * aPos.xy, 0.0, 1.0); }`,
`${GLSL_HEAD}in vec2 vAt; uniform sampler2D uSigns; uniform float uLeft; out vec4 o;
void main() { o = uLeft * texture(uSigns, vAt); }`];

/** So much room about each for its glow, how high a row of them is, and the size of the texture that has their pictures, css px. */
const ROOM = 8, ROW = 20 + 2 * ROOM, SIDE = [512, 256];
/** The pictures are as fine as the screen: so many pixels to a css px, at the least and at the most. (Two on every screen, until Sun 27 Dec 2026: on a phone, which has 2.4 to 3, the names went soft as a turn began) */
const FEWEST = 2, FINEST = 3, fineness = () => Math.max(FEWEST, Math.min(FINEST, (typeof window !== 'undefined' && window.devicePixelRatio) || 1));
/** The texture unit they are read at: the stage and the shutters have those before it (gl3-torus-tile.js, last-picture.js, render3d-exposure.js). */
const SIGN_UNIT = 5;

/**
 * What a sign looks like, as its element does (page.css, .fig-label; render3d-labels.js).
 *   sym, box, r     the order of the point it marks (0: it has no sign; 'cusp': a dot), in a box of so many css px, and its radius there, of 18
 *   text, font      what is written beside it
 *   ink, glow       the colours of both, and of what is round them, as page.css writes a colour; null: the page's own ink and ground
 *   blurs           how far the glow of what is written reaches, css px, once for each time that it is laid there (its text-shadow)
 *   plate           what it stands on: '', 'is-on' (the yellow of what is chosen), 'is-cut' (the pill of a cut's number), or both
 */
export function signLook({ sym = 0, box = 13, r = 6, text = '', font = '700 13.5px', ink = null, glow = null, blurs = [6, 3], plate = '' }) {
  return { sym, box, r, text, font, ink, glow, blurs, plate, key: [sym, box, text, font, ink, glow, plate].join('|') };
}

const feet = new Map();
/**
 * How far under the middle of its line the browser sets the foot of what is written in a font, css px: asked of a line of it, once. (By what the font says of
 * itself, and by a canvas's own middle, the letters lay up to 0.7 px off those of the page, and stepped by that as a turn began)
 */
function footOf(font) {
  if (feet.has(font)) return feet.get(font);
  const line = document.createElement('span'), foot = document.createElement('i');
  line.style.cssText = `position:absolute;visibility:hidden;font:${font};line-height:1`; foot.style.display = 'inline-block';
  line.append('0', foot); document.body.append(line);
  const { top, bottom } = line.getBoundingClientRect(), under = foot.getBoundingClientRect().bottom - (top + bottom) / 2;
  line.remove();
  feet.set(font, under);
  return under;
}

/**
 * Draws a look about (0, 0) of the 2D context `g`, in css px, `fine` pixels to one: all of it but the glow of what is written, or of three parts one, which are laid over one another in this order: what stands before the words, their glow
 * (in white), and they. -> how wide and how high it is
 * (A canvas that is read keeps a colour times how much of it there is, in whole numbers and rounded down. Of the page's dark ground, laid softly twice, a tenth was gone so, and round each name that moved there was a shade that was
 * darker than the ground, until Sun 27 Dec 2026. White loses nothing, and its colour comes to it afterwards: pictureOf)
 */
function drawLook(g, fine, { sym, box, r, text, font, ink, glow, blurs, plate }, part = 'all') {
  const page = getComputedStyle(document.documentElement), tone = (name) => page.getPropertyValue(name).trim(), ground = glow || tone('--ground');
  const cut = /is-cut/.test(plate), on = /is-on/.test(plate), colour = on ? '#1a1a1f' : cut ? tone('--ground') : ink || tone('--ink');
  g.font = `${cut ? '700 12px' : font} ${getComputedStyle(document.body).fontFamily}`; g.lineJoin = 'round';
  const wide = text ? g.measureText(text).width : 0, foot = text ? footOf(g.font) : 0, across = (sym ? box : 0) + (sym && text ? 3 : 0) + wide, left = -across / 2;
  const size = cut ? [Math.max(19, wide + 10), 19] : on ? [across + 12, Math.max(box, 13.5) + 6] : [across, Math.max(sym ? box : 0, text ? 13.5 : 0)];
  if (plate) { g.fillStyle = on ? tone('--hi') : tone('--ink'); g.beginPath(); g.roundRect(-size[0] / 2, -size[1] / 2, ...size, cut ? size[1] / 2 : 6); g.fill(); }
  if (sym && (part === 'all' || part === 'sign')) {
    const shape = new Path2D(sym === 'cusp' ? 'M3.8 0A3.8 3.8 0 1 1 -3.8 0A3.8 3.8 0 1 1 3.8 0Z' : markPath(sym, r));
    g.save(); g.translate(left + box / 2, 0); g.scale(box / 18, box / 18);
    if (!on) { g.strokeStyle = ground; g.lineWidth = 1.4; g.stroke(shape); }
    g.fillStyle = colour; g.fill(shape); g.restore();
  }
  const x = left + (sym ? box + 3 : 0);
  // (each shadow alone, of letters that stand far outside)
  if (part === 'glow') { g.shadowColor = '#fff'; g.shadowOffsetX = fine * 999; for (const blur of blurs) { g.shadowBlur = fine * blur; g.fillText(text, x - 999, foot); } g.shadowColor = 'transparent'; }
  if (text && (part === 'all' || part === 'words')) { g.fillStyle = colour; g.fillText(text, x, foot); }
  return size;
}

export function createSigns(gl) {
  const S = { night: false, get able() { return !!program; } }, cells = new Map();         // night: is the page dark (the same look has other colours then)
  let program = null, tex = null, quad = null, sheet = null, x = 0, y = 0, fine = 0, side = SIDE;

  /** An empty texture for their pictures, as fine as the screen is now. (A window may go to another screen, and the page be made larger in it) */
  function empty() {
    if (fine === fineness()) return;
    fine = fineness(); side = SIDE.map((v) => Math.round(fine * v));
    cells.clear(); x = y = 0;
    if (tex) gl.deleteTexture(tex);
    tex = gl.createTexture();
    bindTex2D(gl, tex, SIGN_UNIT); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, ...side); setTexParams(gl, gl.TEXTURE_2D, gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE); unbind();
  }
  function begin() {
    empty();
    // (a square whose corners' normals point out of it: the ways are drawn by those, blur3.js)
    const corners = gl.createBuffer();
    quad = gl.createVertexArray();
    gl.bindVertexArray(quad); gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.bufferData(gl.ARRAY_BUFFER, Float32Array.of(-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0), gl.STATIC_DRAW);
    for (const at of [0, 1]) { gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 3, gl.FLOAT, false, 0, 0); }
    gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }
  const unbind = () => { bindTex2D(gl, null, SIGN_UNIT); gl.activeTexture(gl.TEXTURE0); };
  /** The picture of a look, drawn at its first sight: { cell: its corner and its size, as parts of the texture, w, h: how large it is, css px, r: how far the look reaches from its middle }. */
  function pictureOf(look) {
    const key = S.night + look.key, had = cells.get(key);
    if (had) return had;
    const g = sheet, H = 2 * Math.ceil((ROW * fine) / 2);
    const draw = (W, part) => { g.canvas.width = W; g.canvas.height = H; g.setTransform(fine, 0, 0, fine, W / 2, H / 2); return drawLook(g, fine, look, part); };
    const size = draw(1), W = Math.min(side[0], 2 * Math.ceil((size[0] / 2 + ROOM) * fine));
    if (x + W > side[0]) { x = 0; y += H; }
    if (y + H > side[1]) { cells.clear(); x = y = 0; }   // (it is full: what is looked at now is drawn anew)
    // (its colours times how much they cover, which is how a canvas on the page has them: each part over the ones before)
    const all = new Float32Array(4 * W * H), glow = parseHexRgb(look.glow || getComputedStyle(document.documentElement).getPropertyValue('--ground').trim());
    for (const part of look.text && !look.plate ? ['sign', 'glow', 'words'] : ['all']) {
      draw(W, part);
      const { data } = g.getImageData(0, 0, W, H);
      for (let i = 0; i < data.length; i += 4) {
        const a = data[i + 3] / 255;
        for (let k = 0; a && k < 4; k++) all[i + k] = (1 - a) * all[i + k] + a * (k === 3 ? 255 : part === 'glow' ? 255 * glow[k] : data[i + k]);
      }
    }
    const was = [gl.UNPACK_FLIP_Y_WEBGL, gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL].map((name) => [name, gl.getParameter(name)]);
    for (const [name] of was) gl.pixelStorei(name, false);
    bindTex2D(gl, tex, SIGN_UNIT); gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, W, H, gl.RGBA, gl.UNSIGNED_BYTE, Uint8Array.from(all, Math.round)); unbind();
    for (const [name, v] of was) gl.pixelStorei(name, v);
    const c = { cell: [x / side[0], y / side[1], W / side[0], H / side[1]], w: W / fine, h: H / fine, r: Math.hypot(...size) / 2 + 1 };
    x += W;
    cells.set(key, c);
    return c;
  }

  S.give = (made) => { program = made; };
  S.ready = (list) => {
    if (!program || !list.length) return false;
    if (!quad) begin(); else empty();
    sheet ??= (typeof document !== 'undefined' && document.createElement('canvas').getContext?.('2d', { willReadFrequently: true })) || null;
    if (sheet) for (const { look } of list) pictureOf(look); else program = null;
    return !!sheet;
  };
  /** The square drawn with the program `by`, as often as `draw` has it drawn, over all that is there. */
  function withSquare(by, draw) {
    gl.useProgram(by.p ?? by.prog); gl.bindVertexArray(quad); gl.disable(gl.DEPTH_TEST);
    draw(by.u, () => gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4));
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.bindVertexArray(null);
  }
  const laidOn = () => { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); };
  /** f(sign, its picture, x, y, i) for every sign that stands somewhere. */
  const each = (list, at, f) => list.forEach((s, i) => { const x = at[2 * i], y = at[2 * i + 1]; if (s.left > 0.02 && Number.isFinite(x + y)) f(s, pictureOf(s.look), x, y, i); });
  S.first = () => {
    if (!program) return;
    if (!quad) begin();
    withSquare(program, (u, draw) => { laidOn(); gl.uniform4f(u.uAt, 9, 9, 0, 0); draw(); });
  };
  S.paint = (list, at, W, H) => {
    if (!S.ready(list)) return;
    withSquare(program, (u, draw) => {
      laidOn(); gl.uniform1i(u.uSigns, SIGN_UNIT);
      each(list, at, (s, { cell, w, h }, x, y) => { bindTex2D(gl, tex, SIGN_UNIT); gl.uniform4f(u.uAt, (2 * x) / W - 1, 1 - (2 * y) / H, w / W, h / H); gl.uniform4f(u.uCell, ...cell); gl.uniform1f(u.uLeft, s.left); draw(); });
    });
    unbind();
  };
  /** A square about the place (x, y) of a pane of W by H, r css px from its middle to each side, and turned so that its first axis goes along (c, s): the matrix that draws it. */
  const squareAt = (x, y, r, c, s, W, H) => Float32Array.of((2 * r * c) / W, (2 * r * s) / H, 0, 0, (-2 * r * s) / W, (2 * r * c) / H, 0, 0, 0, 0, 1, 0, (2 * x) / W - 1, 1 - (2 * y) / H, 0, 1);
  S.ways = (hull, list, from, to, W, H, half, much = 1) => {
    if (S.ready(list)) withSquare(hull, (u, draw) => {
      gl.disable(gl.BLEND);
      gl.uniform4f(u.uBall, 0, 0, 0, 0); gl.uniform4f(u.uPrevBall, 0, 0, 0, 0); gl.uniform1f(u.uBack, 0); gl.uniform1f(u.uOut, 1);
      gl.uniform2f(u.uHalf, ...half); gl.uniform1f(u.uStepScale, much);
      // (turned to lie along the way, so that between its two places it covers all that the sign has passed over)
      each(list, to, (s, { r }, x, y, i) => {
        const x0 = Number.isFinite(from[2 * i]) ? from[2 * i] : x, y0 = Number.isFinite(from[2 * i + 1]) ? from[2 * i + 1] : y, l = Math.hypot(x - x0, y - y0), [cos, sin] = l > 1e-6 ? [(x - x0) / l, (y0 - y) / l] : [1, 0];
        gl.uniformMatrix4fv(u.uVP, false, squareAt(x, y, r, cos, sin, W, H)); gl.uniformMatrix4fv(u.uVPs, false, squareAt(x0, y0, r, cos, sin, W, H));
        gl.uniform3f(u.uRight, cos, -sin, 0); gl.uniform3f(u.uUp, sin, cos, 0);
        draw();
      });
    });
  };
  return S;
}
