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
// swipe of 150 px a picture leaves no row of lines. A pixel's place is reckoned at the two ends of a pass and in its middle, and the way between them is a curve through the three. A slow slide is drawn as fine as the canvas, and the second
// pass is laid on that itself. A swift one is drawn in pixels of CSS (plan-surface.js, edgesSwift), a quarter as many, and looked up once more for the canvas; and so is every one on a card that comes late with the fine ones (gl3.js, edgeGuard).
// Each has pictures of its own size, for a card that draws by tiles goes over all of a picture whatever is drawn in it. (Until Sun 27 Dec 2026 there were four passes, all of them over the larger size, and what was in a picture before was
// fetched for each: 4 to 7 ms of an M4 for a slide of a flat surface at the laptop's size, where it is 1.1 to 2.2 now, and one picture in ten came late there on a busy day.)
//
// What is added up is light. The edges lie on a canvas of their own over one that this one knows nothing of, and the browser lays the two together in the screen's own numbers. So each is added up as it shows over two grays, a dark one and a
// light one: the light over the dark one in each colour, and over the light one all three together. Of what stands that says all there is to say, and it comes out as it went in. (Of the drawing each of the four pixels about a place is made
// light, and those are mixed: between two of its pixels the numbers would be, and a thin line lost a seventh of itself as a slow slide began.)
//
//   planOf(step, open, soft)   in how many places the two passes look
//   createEdgeShutter(gl, { p, u })
//        size(w, h, px)   what is needed for a canvas of w x h pixels, `px` to one of CSS, is made now, and not at the first slide: true where that is another canvas than the last time.  drop() gives it back
//        expose({ lies, step, plan, dark, coarse }, draw)   the edges, exposed, onto the canvas. lies(x): how the picture lay x steps ago (printed-unfold.js, printFrame);  step: how far any of it goes in one, CSS px;  plan: planOf's;
//                         dark: is the page dark;  coarse: they are drawn in pixels of CSS;  draw(f, w, h, px): they are drawn sharp as they lay in f, in a pane of w x h CSS px, as hard at their sides as px pixels to one make them: the canvas's (lay)
//        first(n, draw)   the first draws of all that, with nothing to see: 0, the edges (draw) in a picture of its own;  1, a pass into each of a pair;  2, and one onto the canvas

import { SHUTTER_LIGHT_GLSL, setTexParams } from './gl-utils.js';
import { lightOut, srgbChanToLin } from './gl-math.js';
import { STOOD_GLSL } from './last-picture.js';
import { backTo } from './printed-unfold.js';
import { softLayout } from './chain-gl-geom.js';

/** In so many places a pass looks, at the least and at the most. */
const FEW = 3, MOST = 14;
/**
 * So much more is drawn on every side of the pane, CSS px: what comes in there was outside for a part of the exposure. A slide that is slow enough to be drawn as fine as the canvas has no need of more than the first. (Beside a disc that
 * is all in sight there is nothing. But a pinch brings it nearer, and as that begins is no time to make larger pictures for it.)
 */
const ROUND = Object.freeze({ fine: 16, coarse: 64 });
/**
 * The two grays, by the page's theme: those by which the edges came nearest to the light of 64 and more sharp pictures, over the Pebbles, the Weave and the Quotient. (Each is one that the card's eight bits have, as its light is kept
 * there: the dark one as a colour, the light one as a share. So where no edge comes by there is nothing, and not nearly nothing)
 */
const UNDER = { dark: [16, 81], light: [64, 255] }, underOf = ([dark, light]) => [lightOut(srgbChanToLin(dark / 255)), lightOut(light / 255)];
/** What there is of light where no edge is, as the shader has it (asLight). */
const nothingOf = ([dark, light]) => { const l = srgbChanToLin(dark / 255); return [l, l, l, light / 255]; };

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
export const SHUT_FRAGMENT = `uniform sampler2D uFrom; uniform mat3 uBack[3]; uniform vec4 uNow[3], uThen; uniform vec2 uKind, uRoom, uUnder; uniform float uFirst; uniform int uMany; uniform bool uDrawn, uShown;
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
// what lies at a place of the picture that is looked up in. Of the drawing (uDrawn) the four pixels about it are each made light, and then mixed; most of it has nothing in it, and there one look is enough
vec4 lightAt(vec2 at, vec4 nothing) {
  vec4 ink = textureLod(uFrom, at, 0.);
  if (!uDrawn) return ink;
  if (ink.a <= 0.) return nothing;
  ivec2 size = textureSize(uFrom, 0);
  vec2 p = at*vec2(size) - .5, f = fract(p);
  ivec2 i = ivec2(floor(p)), j = min(i + 1, size - 1);
  i = max(i, ivec2(0));
  return mix(mix(asLight(texelFetch(uFrom, i, 0)), asLight(texelFetch(uFrom, ivec2(j.x, i.y), 0)), f.x), mix(asLight(texelFetch(uFrom, ivec2(i.x, j.y), 0)), asLight(texelFetch(uFrom, j, 0)), f.x), f.y);
}
void main() {
  vec3 a = stoodAt(vAt, uBack[0], uNow[0], uThen, uKind, 1.), b = stoodAt(vAt, uBack[1], uNow[1], uThen, uKind, 1.), c = stoodAt(vAt, uBack[2], uNow[2], uThen, uKind, 1.), goes = 4.*b - 3.*a - c, bends = 2.*(a + c) - 4.*b;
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
    all += lightAt(.5*at.xy + .5, nothing);
    n += 1.;
  }
  all = n > 0. ? all/n : nothing;
  vec4 off = abs(all - nothing);
  oInk = !uShown ? all : max(max(off.x, off.y), max(off.z, off.w)) < 1e-5 ? vec4(0.) : asInk(all);
}`;

export function createEdgeShutter(gl, { p, u }) {
  const corners = gl.createVertexArray(), ALL = gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT;
  // (a pair of pictures as fine as the canvas and a coarse one. Of a pair the first has the edges drawn in it, and each is looked up in for the other)
  let made = null, asked = '';                                                // (asked: for which canvas they were made last)
  function target(w, h, deep) {
    const tex = gl.createTexture(), fbo = gl.createFramebuffer(), depth = deep ? gl.createRenderbuffer() : null;
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.SRGB8_ALPHA8, w, h); setTexParams(gl, gl.TEXTURE_2D, gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (deep) { gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth); gl.bindRenderbuffer(gl.RENDERBUFFER, null); }
    return { tex, fbo, depth, w, h };
  }
  /** For a pane of w x h CSS px, `dense` pixels to one, and `round` more of CSS on every side. room: how much of it the pane is */
  function pair(w, h, dense, round) {
    const W = Math.round((w + 2 * round) * dense), H = Math.round((h + 2 * round) * dense);
    return { dense, room: [(w * dense) / W, (h * dense) / H], one: target(W, H, true), two: target(W, H, false) };
  }
  function drop() {
    for (const { one, two } of made ? new Set([made.fine, made.coarse]) : []) for (const { tex, fbo, depth } of [one, two]) { gl.deleteFramebuffer(fbo); gl.deleteTexture(tex); if (depth) gl.deleteRenderbuffer(depth); }
    made = null;
  }
  // (a canvas of a laptop's size takes 75 MB for this, and it is there at the end of Unfold alone)
  function size(w, h, px) {
    const word = [w, h, px].join(), other = word !== asked;
    if (made && !other) return false;
    drop();
    asked = word;
    const coarse = pair(w / px, h / px, Math.min(1, px), ROUND.coarse), fine = px > 1 ? pair(w / px, h / px, px, ROUND.fine) : coarse;
    made = { w, h, px, fine, coarse };
    // (the card finds the room for a picture as it is first drawn in, some 2 ms of an M4, and the first picture of a slide is no time for that)
    for (const { one, two } of [coarse, fine]) for (const it of [one, two]) into(it);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, null);
    return other;
  }
  /**
   * What a pass draws in is empty before it, and (flat) the depth in it is nobody's when it has been drawn: a card that draws by tiles need not fetch the one, nor put away the other, and those were the half of what it carried to and fro.
   * (By a clear: WebKit answers an invalidateFramebuffer that comes before the drawing by waiting for the card, sphere-gl.js)
   */
  const on = ({ fbo, w, h }) => { gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, w, h); };
  const into = (it, [r, g, b, a] = [0, 0, 0, 0]) => { on(it); gl.clearColor(r, g, b, a); gl.clear(ALL); };
  const flat = () => gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH_ATTACHMENT]);
  /**
   * They are drawn as they lay in the picture f, in the first of a pair, and each as hard at its sides as on the canvas, however coarse that one is. (Half a pixel covered has a fifth of the light and not half of it, so a line as soft as a
   * coarse pixel is wide had less than the fine one: 14 to 21 of a hundred on the thinnest. All the edges went paler by so much as a hand came past 10 px a picture, and brighter again under 8: found before the release of Sun 27 Dec 2026)
   */
  function lay(f, { one, dense, room: [x, y] }, draw) {
    into(one); gl.enable(gl.DEPTH_TEST);
    draw({ ...f, x: f.x * x, y: f.y * y, shift: [f.shift[0] * x, f.shift[1] * y] }, one.w / dense, one.h / dense, made.px);
    flat();
  }
  function begin({ kappa, pole }, { room }, dark) {
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.useProgram(p); gl.bindVertexArray(corners); gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(u.uFrom, 0); gl.uniform2f(u.uKind, kappa, pole); gl.uniform2f(u.uRoom, ...room); gl.uniform2f(u.uUnder, ...underOf(dark ? UNDER.dark : UNDER.light));
  }
  /**
   * One pass: each pixel is looked up in the picture `was`, which `from` has, at so many places (many) of the way through the pictures `of`, its two ends and its middle, the first of them so much (first) of a part along.
   * all: how much of the picture that is drawn the pane is;  how: is that the drawing itself, and no light as yet (drawn); and is what comes of it to be seen (shown)
   */
  function pass(from, was, of, many, first, box, all, how = '') {
    const ways = of.map((now) => backTo(was, now));
    gl.bindTexture(gl.TEXTURE_2D, from.tex);
    gl.uniform1i(u.uDrawn, +(how === 'drawn')); gl.uniform1i(u.uShown, +(how === 'shown')); gl.uniform1i(u.uMany, many); gl.uniform1f(u.uFirst, first);
    gl.uniformMatrix3fv(u.uBack, false, ways.flatMap((w) => w.back)); gl.uniform4fv(u.uNow, ways.flatMap((w) => w.now));
    gl.uniform4f(u.uThen, was.x, was.y, ...was.shift);
    gl.uniform4f(u.uBox, ...box); gl.uniform2f(u.uInto, ...all);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  const end = () => { gl.bindTexture(gl.TEXTURE_2D, null); gl.bindVertexArray(null); gl.enable(gl.DEPTH_TEST); }, WHOLE = [1, 1];
  return {
    size, drop,
    expose({ lies, step = Infinity, plan: { span, taps1, taps2, soft }, dark, coarse }, draw) {
      const { w, h, px } = made, pair = coarse ? made.coarse : made.fine, { one, two, room } = pair, canvas = { fbo: null, w, h };
      // (the places of the first pass stand at the beginnings of the parts of the step, and those of the second in the middles of theirs, over one part and as many more as the soft end has)
      const part = span / taps1, now = lies(0), mid = lies((span + soft * part) / 2), over = (way) => [0, way / 2, way].map(lies), ends = over((1 + soft) * part);
      // (nothing is looked for beside a disc or a globe. A zoom had it larger half-way, or smaller, and elsewhere in the pane)
      const reach = [0, 1].map((k) => Math.max(...[now, mid].map((f) => (k ? f.y : f.x) + Math.abs(f.shift[k] - now.shift[k]))) + 4 / (k ? h : w));
      const boxIn = (most) => (now.kappa ? [-1, 1].flatMap((side) => [0, 1].map((k) => Math.max(-most[k], Math.min(most[k], now.shift[k] + side * reach[k])))) : [-most[0], -most[1], ...most]);
      // (what the second pass looks up lies no farther beyond the pane than so many px)
      const beyond = 2 + (1 + soft) * part * step, box = boxIn(WHOLE.map((v, k) => Math.min(1 / room[k], v + (2 * beyond * px) / (k ? h : w)))), none = nothingOf(dark ? UNDER.dark : UNDER.light);
      lay(mid, pair, draw);
      begin(now, pair, dark);
      into(two, none); pass(one, mid, over(span), taps1, 0, box, room, 'drawn');
      // (where that is as fine as the canvas the second is laid on the canvas itself. What is coarser is looked up once more for it)
      if (pair.dense >= px) { into(canvas); pass(two, now, ends, taps2, 0.5, boxIn(WHOLE), WHOLE, 'shown'); } else {
        into(one, none); pass(two, now, ends, taps2, 0.5, box, room); flat();
        into(canvas); pass(one, now, [now, now, now], 1, 0, boxIn(WHOLE), WHOLE, 'shown');
      }
      end();
    },
    first(n, draw) {
      const f = { x: 1, y: 1, shift: [0, 0], kappa: 0, pole: 1, camera: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, had = made, word = asked;
      made = null; size(4, 4, 1);
      const { fine } = made, { one, two } = fine;
      if (!n) lay(f, fine, draw);
      else {
        begin(f, fine, true);
        for (const [to, from, how] of n > 1 ? [[{ fbo: null, w: 4, h: 4 }, one, 'shown']] : [[two, one, 'drawn'], [one, two, '']]) { on(to); pass(from, f, [f, f, f], 1, 0, [0, 0, 0, 0], WHOLE, how); }
        end();
      }
      drop(); made = had; asked = word;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    },
  };
}
