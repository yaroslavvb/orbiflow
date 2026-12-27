// edge-shutter.js — the shutter of the edges of the tiles at the end of Unfold (open-edges.js), which the stage lays over the Pattern itself. Pure: no DOM; `createEdgeShutter` is handed the stage's context (gl3.js).
//
// His note of Sat 26 Dec 2026, 13:41: "After unfolding, if I slide, the motion blur is not applied, so that needs to be fixed also. I thought there was a shared way of doing motion blur, or why do I keep finding new cases?" At the end the
// Pattern is slid on its own canvas, through the shutter of its own painter, and the edges over it stood sharp in every picture. So they go through one that is as long, with the same soft end (exposure.js), and laid in two passes as that is
// (chain-gl-geom.js, "the soft end of a fast frame's exposure"; chain-gl.js, runPlannedBlur), along the way that the Pattern went under them (torus-print.js, `went`).
//
// They are drawn once, as they lay in the middle of the exposure. The first pass looks at the beginning of each of so many parts of the step: for each pixel, where what stood there then lies in that drawing (last-picture.js, stoodAt). The second
// does the same for so many places of one part, and of the soft end behind it, in what the first has made. (To draw each edge as the band that it sweeps would be exact, and was reckoned first: at 150 px a picture the 47,000 stretches
// of his view, tiny ones towards the rim nearly all, cover forty times the canvas.)
//
// It has the least that will do, for the Pattern pays for a shutter of its own in the same picture. The passes look at fourteen places each at the most: the edges stand in some 150 then, and over black, where the eye sees the least light, a
// swipe of 150 px a picture leaves no row of lines. A pixel's place is reckoned at the two ends of a pass and in its middle, and the way between them is a curve through the three. And a swift slide is drawn in pixels of CSS
// (plan-surface.js, edgesSwift): beside the light of 64 and more sharp pictures it was no farther off so.
//
// What is added up is light. The edges lie on a canvas of their own over one that this one knows nothing of, and the browser lays the two together in the screen's own numbers. So each is added up as it shows over two grays, a dark one and a
// light one: the light over the dark one in each colour, and over the light one all three together. Of what stands that says all there is to say, and it comes out as it went in. (The drawing is made light before anything is looked up in
// it: between two of its pixels the numbers would be mixed, and a thin line lost a seventh of itself as a slow slide began.)
//
//   planOf(step, open, soft)   in how many places the two passes look
//   createEdgeShutter(gl, { p, u })
//        size(w, h, px)   what is needed for a canvas of w x h pixels, `px` to one of CSS, is made now, and not at the first slide.  drop() gives it back
//        expose({ lies, plan, dark, swift }, draw)   the edges, exposed, onto the canvas. lies(x): how the picture lay x steps ago (printed-unfold.js, printFrame);  plan: planOf's;  dark: is the page dark;
//                         draw(f, w, h, px): they are drawn sharp as they lay in f, in a pane of w x h CSS px, px pixels to one
//        first(n, draw)   the first draws of all that, with nothing to see: 0, the edges (draw) in a picture of its own;  1, a pass into the other;  2, and one onto the canvas

import { SHUTTER_LIGHT_GLSL, setTexParams } from './gl-utils.js';
import { lightOut, srgbChanToLin } from './gl-math.js';
import { STOOD_GLSL } from './last-picture.js';
import { backTo } from './printed-unfold.js';
import { softLayout } from './chain-gl-geom.js';

/** In so many places a pass looks, at the least and at the most. */
const FEW = 3, MOST = 14;
/**
 * So much more is drawn on every side of the pane, CSS px: what comes in there was outside for a part of the exposure. (Beside a disc that is all in sight there is nothing. But a pinch brings it nearer, and as that begins is no time to
 * make larger pictures for it.)
 */
const ROUND = 64;
/**
 * The two grays, by the page's theme: those by which the edges came nearest to the light of 64 and more sharp pictures, over the Pebbles, the Weave and the Quotient. (Each is one that the card's eight bits have, as its light is kept
 * there: the dark one as a colour, the light one as a share. So where no edge comes by there is nothing, and not nearly nothing)
 */
const UNDER = { dark: [16, 81], light: [64, 255] }, underOf = ([dark, light]) => [lightOut(srgbChanToLin(dark / 255)), lightOut(light / 255)];

/**
 * For a step of so many CSS px of which the shutter is open for the part `open`, with a soft end of the part `soft` of that: { span, taps1, taps2, soft, steps }, as the Pattern's painter has it (chain-gl-geom.js, resolveBlurPlan).
 * span: that part; soft: of so many parts of the first pass more the second goes back over; steps: the whole exposure
 */
export function planOf(step, open, soft) {
  const taps1 = Math.max(FEW, Math.min(MOST, Math.ceil(Math.sqrt(3 * step * open)))), m = Math.round(soft * taps1);
  return { span: open, taps1, taps2: m ? softLayout(taps1, m, taps1 + 1).taps2 : taps1 + 1, soft: m, steps: open * (1 + m / taps1) };
}

export const SHUT_VERTEX = `uniform vec4 uBox; uniform vec2 uInto; out vec2 vAt;
void main() { vAt = mix(uBox.xy, uBox.zw, vec2(gl_VertexID & 1, gl_VertexID >> 1)); gl_Position = vec4(vAt*uInto, 0., 1.); }`;
export const SHUT_FRAGMENT = `uniform sampler2D uFrom; uniform mat3 uBack[3]; uniform vec4 uNow[3], uThen; uniform vec2 uKind, uRoom, uPart, uUnder; uniform float uFirst; uniform int uMany; uniform bool uDrawn, uShown;
in vec2 vAt; out vec4 oInk;
${STOOD_GLSL}${SHUTTER_LIGHT_GLSL}
vec4 asLight(vec4 ink) { return vec4(lightIn(ink.rgb + (1. - ink.a)*uUnder.x), dot(lightIn(ink.rgb + (1. - ink.a)*uUnder.y), vec3(1./3.))); }
// (so much brighter than over the dark gray it is over the light one, in every colour alike, for so much of the ground is seen through it: found by Newton, from the side where the curve is steep)
vec4 asInk(vec4 l) {
  vec3 v = lightOut(l.rgb);
  float most = uUnder.y - uUnder.x, by = most;
  for (int i = 0; i < 5; i++) { vec3 x = v + by; by -= (dot(lightIn(x), vec3(1.)) - 3.*l.a)/dot(x*(.915918033*x + 1.364342222) + .012522878, vec3(1.)); }
  float bare = clamp(by/most, 0., 1.);
  return vec4(max(v - bare*uUnder.x, 0.), 1. - bare);
}
// how far within the disc or the globe the pixel lay in one of the three: not over 0 beside it, which a zoom had smaller then, or larger, and a hand elsewhere in the pane
float within(vec4 now) { vec2 p = (vAt - now.zw)/now.xy; return uKind.x == 0. ? 1. : 1. - dot(p, p); }
void main() {
  vec3 a = stoodAt(vAt, uBack[0], uNow[0], uThen, uKind), b = stoodAt(vAt, uBack[1], uNow[1], uThen, uKind), c = stoodAt(vAt, uBack[2], uNow[2], uThen, uKind), goes = 4.*b - 3.*a - c, bends = 2.*(a + c) - 4.*b;
  vec3 far = vec3(within(uNow[0]), within(uNow[1]), within(uNow[2]));
  vec4 all = vec4(0.), nothing = asLight(vec4(0.));
  float n = 0., none = max(a.z, max(b.z, c.z));
  for (int i = 0; i < ${MOST + 1}; i++) {
    if (i >= uMany || none <= 0.) break;
    float s = (float(i) + uFirst)/float(uMany);
    vec3 at = a + s*(goes + s*bends);
    // (beside it nothing stood there then; and what was behind the globe, or out of the drawing, has no say)
    if (far.x + s*(4.*far.y - 3.*far.x - far.z + s*(2.*(far.x + far.z) - 4.*far.y)) <= 0.) { all += nothing; n += 1.; continue; }
    at.xy *= uRoom;
    if (at.z <= 0. || max(abs(at.x), abs(at.y)) > 1.) continue;
    vec4 ink = textureLod(uFrom, (.5*at.xy + .5)*uPart, 0.);
    all += uDrawn ? asLight(ink) : ink;
    n += 1.;
  }
  all = n > 0. ? all/n : nothing;
  oInk = uShown ? asInk(all) : all;
}`;

export function createEdgeShutter(gl, { p, u }) {
  const corners = gl.createVertexArray(), ALL = gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT;
  // (two pictures, each looked up in for the other: the first has the edges drawn in it, and then what the first pass makes of them)
  let made = null;
  function target(w, h, deep) {
    const tex = gl.createTexture(), fbo = gl.createFramebuffer(), depth = deep ? gl.createRenderbuffer() : null;
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.SRGB8_ALPHA8, w, h); setTexParams(gl, gl.TEXTURE_2D, gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (deep) { gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth); gl.bindRenderbuffer(gl.RENDERBUFFER, null); }
    return { tex, fbo, depth };
  }
  function drop() {
    for (const { tex, fbo, depth } of made ? [made.one, made.two] : []) { gl.deleteFramebuffer(fbo); gl.deleteTexture(tex); if (depth) gl.deleteRenderbuffer(depth); }
    made = null;
  }
  // (a canvas of a laptop's size takes 68 MB for this, and it is there at the end of Unfold alone)
  function size(w, h, px) {
    if (made?.w === w && made.h === h && made.px === px) return;
    drop();
    const round = Math.round(ROUND * px), W = w + 2 * round, H = h + 2 * round;
    made = { w, h, px, W, H, room: [w / W, h / H], one: target(W, H, true), two: target(W, H, false) };
    // (the card finds the room for a picture as it is first drawn in, some 2 ms of an M4, and the first picture of a slide is no time for that)
    for (const { fbo } of [made.one, made.two]) { on(fbo, [W, H]); gl.clear(ALL); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, null);
  }
  const on = (fbo, [w, h]) => { gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, w, h); };
  /** They are drawn as they lay in the picture f, on so large a part of the first, `dense` pixels to one of CSS. */
  function lay(f, dense, part, draw) {
    const { W, H, px, room: [x, y], one } = made;
    on(one.fbo, part);
    gl.clearColor(0, 0, 0, 0); gl.clear(ALL); gl.enable(gl.DEPTH_TEST);
    draw({ ...f, x: f.x * x, y: f.y * y, shift: [f.shift[0] * x, f.shift[1] * y] }, W / px, H / px, dense);
  }
  function begin({ kappa, pole }, part, dark) {
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.useProgram(p); gl.bindVertexArray(corners); gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(u.uFrom, 0); gl.uniform2f(u.uKind, kappa, pole); gl.uniform2f(u.uRoom, ...made.room); gl.uniform2f(u.uPart, part[0] / made.W, part[1] / made.H); gl.uniform2f(u.uUnder, ...underOf(dark ? UNDER.dark : UNDER.light));
  }
  /**
   * One pass: each pixel is looked up in the picture `was`, which `from` has, at so many places (many) of the way through the pictures `of`, its two ends and its middle, the first of them so much (first) of a part along.
   * how: is that the drawing itself, and no light as yet (drawn); and is what comes of it to be seen (shown)
   */
  function pass(from, was, of, many, first, box, how = '') {
    const ways = of.map((now) => backTo(was, now)), shown = how === 'shown';
    gl.bindTexture(gl.TEXTURE_2D, from.tex);
    gl.uniform1i(u.uDrawn, +(how === 'drawn')); gl.uniform1i(u.uShown, +shown); gl.uniform1i(u.uMany, many); gl.uniform1f(u.uFirst, first);
    gl.uniformMatrix3fv(u.uBack, false, ways.flatMap((w) => w.back)); gl.uniform4fv(u.uNow, ways.flatMap((w) => w.now));
    gl.uniform4f(u.uThen, was.x, was.y, ...was.shift);
    gl.uniform4f(u.uBox, ...box); gl.uniform2f(u.uInto, ...(shown ? [1, 1] : made.room));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  const end = () => { gl.bindTexture(gl.TEXTURE_2D, null); gl.bindVertexArray(null); gl.enable(gl.DEPTH_TEST); };
  return {
    size, drop,
    expose({ lies, plan: { span, taps1, taps2, soft }, dark, swift }, draw) {
      const { w, h, W, H, px, room, one, two } = made, dense = swift ? Math.min(1, px) : px, all = [Math.round((W * dense) / px), Math.round((H * dense) / px)];
      // (the places of the first pass stand at the beginnings of the parts of the step, and those of the second in the middles of theirs, over one part and as many more as the soft end has)
      const part = span / taps1, now = lies(0), mid = lies((span + soft * part) / 2), over = (way) => [0, way / 2, way].map(lies);
      // (nothing is looked for beside a disc or a globe. A zoom had it larger half-way, or smaller, and elsewhere in the pane)
      const reach = [0, 1].map((k) => Math.max(...[now, mid].map((f) => (k ? f.y : f.x) + Math.abs(f.shift[k] - now.shift[k]))) + 4 / (k ? h : w));
      const boxIn = (most) => (now.kappa ? [-1, 1].flatMap((side) => [0, 1].map((k) => Math.max(-most[k], Math.min(most[k], now.shift[k] + side * reach[k])))) : [-most[0], -most[1], ...most]), box = boxIn([1 / room[0], 1 / room[1]]);
      lay(mid, dense, all, draw);
      begin(now, all, dark);
      on(two.fbo, all); pass(one, mid, [mid, mid, mid], 1, 0, box, 'drawn');
      on(one.fbo, all); pass(two, mid, over(span), taps1, 0, box);
      on(two.fbo, all); pass(one, now, over((1 + soft) * part), taps2, 0.5, box);
      on(null, [w, h]); gl.clear(ALL); pass(two, now, [now, now, now], 1, 0, boxIn([1, 1]), 'shown');
      end();
    },
    first(n, draw) {
      const f = { x: 1, y: 1, shift: [0, 0], kappa: 0, pole: 1, camera: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, had = made, small = [4, 4];
      made = null; size(...small, 1);
      if (!n) lay(f, 1, small, draw);
      else { begin(f, small, true); on(n > 1 ? null : made.two.fbo, small); pass(made.one, f, [f, f, f], 1, 0, [0, 0, 0, 0], n > 1 ? 'shown' : 'drawn'); end(); }
      drop(); made = had;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    },
  };
}
