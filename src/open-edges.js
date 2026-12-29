// open-edges.js — the edges of the tile that a surface opens into, and of the copies of it (open-unfold.js), as the stage draws them over the print (gl3-printed.js).
//
// His notes. On ∞∞∞ in the Jets, Tue 15 Dec 2026, 09:55: "some of the seams are not visible, so I think maybe I need to improve my rendering so that the seams are always
// visible when unfolding". On 24∞, Mon 14 Dec: "after a couple of recursions, the edges are essentially invisible". On 732, Fri 18 Dec: "I want the edges between tiles to
// extend all the way to infinity". A sheet of the Jets is black on a black page, and says nothing of its own shape.
//
// The line along which the figure is cut comes up as it begins to open; the two sides of a cut have one colour, and stay so round the tile among its copies. A mirror is red,
// as on the figure. Between the copies there is a thin line of ink, out to the rim: where the tile itself runs out to the rim, only for the first few of them.
//
// A line is as wide as so many pixels wherever it stands, and is drawn by the card between two points: of the mesh on its way, or of the flat tile, once for every copy.
//
//   edgesOf(border, seams, rim)   of an open sheet: its border (open-sheet.js), the number of the seam that each of its glued sides is one side of, and the few points that draw the
//                                 border of a copy, in turn (null: all of them do) -> { opening, flat, sides, mirrors, goesOn, round }. The first two are each { ends: the numbers of two points to
//                                 a stretch, kind: the stretch's seam (0 …), or −1, a mirror }; how many sides the tile has, and how many of those are mirrors; whether the surface
//                                 goes on over some of its border, which is neither: past the waist of a funnel, at a cusp; and round: the numbers of the two points of every stretch of it, those among them.
//                                 (Of a tile with funnels the lists tell which stretches lie past a waist: open-beyond.js, edgesPast.) Pure
//   createEdgePass(gl, program)   -> { onSheet, onCopies, outline, comes, first }, what gl3-printed.js calls when the print is drawn

import { pageLook } from './unfold-look.js';
import { POLE_GLSL } from './disc-pole.js';
import { det, mul } from './three-planes.js';
import { rimInk } from './marks.js';
import { linChanToSrgb, parseHexRgb, srgbChanToLin } from './gl-math.js';

export const MIRROR = -1, RIM = -2;
/** How wide the lines are, CSS px: the tile's own, those of its copies, and a mirror's among those; and a globe's outline, as the Pattern has it. */
export const WIDE = Object.freeze({ own: 2.8, copy: 1.1, copyMirror: 1.5, rim: 1.3 });
/** The cut's line is all there when so much of the way is made. */
const COMES = 0.05;
/** The border of a copy that the page has to reckon comes up when that has come to rest: in so many steps, each so much of the way of the copies. */
const COMING = 4, STEP = 0.008;
/** How much is left of the edges of a tile that runs out to the rim, by how many tiles lie between it and the first; and beyond. */
export const AWAY = Object.freeze([1, 1, 0.55, 0.25, 0.1]);

export function edgesOf(border, seams, rim, near = null) {
  // (the stretch that begins at a point; a stretch's own last point begins the next)
  const at = new Map();
  border.forEach((b) => { const kind = b.mirror >= 0 ? MIRROR : b.side >= 0 ? seams[b.side] : null; for (let i = 0; i + 1 < b.points.length; i++) at.set(b.points[i], { kind, to: b.points[i + 1] }); });
  const list = (pairs) => { const ends = [], kind = []; for (const [a, b] of pairs) { const k = at.get(a)?.kind ?? null; if (k !== null) { ends.push(a, b); kind.push(k); } } return { ends: Uint32Array.from(ends), kind: Int16Array.from(kind) }; };
  const opening = list([...at].map(([a, { to }]) => [a, to]));
  // (on the globe an edge that is long goes by the points it has on the figure, as its tile does)
  const by = (a, b) => { const out = []; for (let from = a, p = a, n = at.size; near && n-- > 0 && p !== b;) { const q = at.get(p)?.to; if (q === undefined) break; if (q !== b && !near(from, q) && p !== from) { out.push([from, p]); from = p; } p = q; if (p === b) out.push([from, b]); } return out.length ? out : [[a, b]]; };
  // (a side may be told in two stretches, one after the other: where the tile was put together of two)
  const glued = (b) => b.side >= 0 || b.mirror >= 0, own = border.filter((b, i) => { const a = border.at(i - 1); return glued(b) && (border.length < 2 || a.side !== b.side || a.mirror !== b.mirror); }), its = own.length ? own : border.filter(glued).slice(0, 1);
  return { opening, round: Uint32Array.from([...at].flatMap(([a, { to }]) => [a, to])), flat: rim ? list(rim.flatMap((a, i) => by(a, rim[(i + 1) % rim.length]))) : opening, sides: its.length, mirrors: its.filter((b) => b.mirror >= 0).length, goesOn: !border.every(glued) };
}

let look = null;
/** Their colours, by the figure's own; its ink is light where the page is dark. The same object for as long as the theme stands. */
function inksOf(theme) {
  if (look?.ink !== theme.ink || look.red !== theme.mirror) { const dark = theme.ink[0] > 0.5, { seams, mirror, copy } = pageLook(theme, dark); look = { ink: theme.ink, red: theme.mirror, seams, mirror: theme.mirror || mirror, copy, rim: parseHexRgb(rimInk(dark)) }; }
  return look;
}

/**
 * How deep a place of the globe is: z, how near the eye the globe has it, of its radius; layer, as the copies lie (layerOf). All that is on the near half stands before all that is on the far one, and on
 * either half the layer alone tells which of two is seen. A sheet is of flat pieces, which hang a little below the globe, and no two copies hang alike: by that depth two that lay in one place, the one on
 * its way under the other, came through each other in specks (until Thu 24 Dec 2026).
 */
export const GLOBE_DEPTH_GLSL = 'float globeDepth(float layer, float z) { return .4*layer - .5*clamp(20.*z, -1., 1.); }';
/** So much of its light has what is so high on a ball: seen from within it lies in the shade. */
export const SHADE_GLSL = 'float shadeAt(float z) { return mix(.42, 1., smoothstep(-.12, .06, z)); }';

export const EDGE_VERTEX = `
layout(location=0) in vec4 aFrom;    // the two ends, as the mesh has them (in a copy: of the flat picture), and how much of the line there is left there (-1: it lies past a funnel's waist, uBells)
layout(location=1) in vec4 aTo;
layout(location=2) in vec4 aInk;     // the colour, and how wide, CSS px
layout(location=3) in vec4 aRow0;    // where the copy stands, row by row; and how deep,
layout(location=4) in vec4 aRow1;    // how much of its edges there is left (-1: they come with the end of the way),
layout(location=5) in vec4 aRow2;    // and whether it is on its way over a mirror (of a ball: through the inside of it)
uniform mat4 uVP;
uniform mat3 uAxes, uPlace;
uniform vec3 uCentre, uEye;
uniform vec4 uFrame;
uniform vec4 uPen;                   // a pixel across and up in the picture's own units; the pixels of the screen to it; how much of their width all the lines have
uniform vec3 uCopy;                  // how far the tile reaches in the disc, or 0: its copies' edges are as strong wherever they are; how much of the way to the eye a line stands before its sheet;
                                     // and how much there is of the edges that come with the end of the way
uniform vec2 uShift;                 // where the picture's middle is, on the screen
uniform float uPole;                 // uPole: the disc that the hyperbolic plane is drawn in (disc-pole.js). The mesh on its way has the places of the picture itself
uniform float uBells;                // how much there is still of what lies past the waists of the funnels: as much as of the bells that the copies have there
uniform int uBall;                   // on a round surface: 1, the ends are places of the globe, each as deep as it lies there; 2, and only its near half has edges
out vec4 vInk; out vec4 vLine;
${POLE_GLSL}
${GLOBE_DEPTH_GLSL}
${SHADE_GLSL}
vec2 project(vec2 p, mat3 M) {
  if (uFrame.z == 0.) return (vec3(p, 1.)*M).xy;
  float r = uFrame.z*dot(p, p);
  vec3 q = vec3(2.*p, 1. + r)*M;
  return seenFrom(q, aRow2.w > 0. ? sqrt(max(0., q.z*q.z - uFrame.z*dot(q.xy, q.xy))) : 1. - r, uPole);
}
// how high above the middle of the picture a place of a copy lies, as the hyperbolic plane is reckoned; and by how much of the radius it may be off (the card has seven digits, and a place that is a
// thousand high in a tile whose middle is a million high needs nine: open-landed.js, TORN)
vec2 highOf(vec2 p, mat3 M) {
  float r = uFrame.z*dot(p, p);
  vec3 q = vec3(2.*p, 1. + r)*M;
  float own = aRow2.w > 0. ? sqrt(max(1e-12, q.z*q.z - uFrame.z*dot(q.xy, q.xy))) : 1. - r, high = max(1., abs(q.z)/own);
  return vec2(high, 1.2e-7*abs(M[2][2])*(1. + r)/(own*(high + uPole)));
}
vec3 stand(vec3 p, mat3 M) {
  if (uBall > 0) { vec3 b = p*M; return vec3(b.xy*uFrame.xy + uShift, b.z); }
  vec4 q = vec4(project(p.xy, M)*uFrame.xy + uShift, aRow0.w, 1.);
  if (uFrame.w < 1.) { vec3 at = uCentre + uAxes*p; q = mix(uVP*vec4(mix(at, uEye, uCopy.y), 1.), q, uFrame.w); }
  return q.xyz/q.w;
}
void main() {
  // (rows here are columns there: the copy's place first, and then the picture's eye)
  mat3 M = mat3(aRow0.xyz, aRow1.xyz, aRow2.xyz)*uPlace;
  vec3 a = stand(aFrom.xyz, M), b = stand(aTo.xyz, M);
  vec2 way = (b.xy - a.xy)/uPen.xy;
  float l = length(way);
  way = l > 1e-4 ? way/l : vec2(1., 0.);
  bool far = (gl_VertexID & 2) == 2;
  float side = (gl_VertexID & 1) == 1 ? 1. : -1., w = aInk.w*uPen.w, wide = .5*max(1., w) + 1.;
  vec3 at = far ? b : a;
  // (on the globe's own rim a line has its sheet rise beside it: it is as near the eye as that is by the half of its width further in. Not that of a copy that goes through the inside of a ball to its place: where it came as high as the rim
  // its tip stood before all there is, a small ^ with nothing to it. Until Mon 28 Dec 2026)
  float up = uBall > 0 ? at.z : 0.;
  if (uBall > 0) {
    float inner = max(0., sqrt(max(0., 1. - up*up)) - wide*uPen.x/uFrame.x);
    at.z = globeDepth(aRow0.w, mix(up, max(up, sqrt(1. - inner*inner)), aRow2.w > 0. ? 0. : smoothstep(-.06, -.01, up)));
  }
  gl_Position = vec4(at.xy + ((far ? wide : -wide)*way + side*wide*vec2(-way.y, way.x))*uPen.xy, at.z, 1.);
  vLine = vec4(far ? l + wide : -wide, side*wide, l, max(1., w));
  // (an edge pales with the size on the screen of a tile that stands where it is, and never goes: so much of a small tile is line, and no more. The net thins toward the rim, and there is no red ring round
  // a pattern of mirrors. In Klein's disc a copy is not as deep as it is wide, and its size is between the two. By the place it goes, and not by the copy's middle: a side is drawn by the two copies that
  // have it, and of a tile of many handles the one drew it dark and the other pale: a line of dashes was seen. The nearer of the two is seen by a third larger than one that stood on the line, and it is
  // drawn as strong as that one has it. Of a copy on its way that is so far out that a line of it would be off, that is not drawn)
  float pale = 1.;
  if (uCopy.x > 0.) {
    vec2 ha = highOf(aFrom.xy, M), hb = highOf(aTo.xy, M);
    float high = far ? hb.x : ha.x, size = 1.3*uCopy.x*(1. + uPole)*sqrt((uPole*high + 1.)/(high + uPole))/(high + uPole)*uFrame.x/uPen.x;
    pale = clamp(size/(26.*aInk.w), .3, 1.)*min(1., size/6.)*(1. - smoothstep(1e-3, 2e-3, max(ha.y, hb.y)));
  }
  if (uBall == 2) w *= smoothstep(-.12, -.02, up);
  float left = far ? aTo.w : aFrom.w;
  // (what is seen of a ball from within lies in the shade, its borders too: gl3-printed.js, globeLit. Until Mon 28 Dec 2026 they were as bright there as in front)
  vInk = vec4(aInk.rgb*(uBall == 1 ? shadeAt(up) : 1.), min(1., w)*(aRow1.w < 0. ? uCopy.z : aRow1.w)*(left < 0. ? uBells : left)*pale);
}`;
export const EDGE_FRAGMENT = `
in vec4 vInk; in vec4 vLine;
uniform vec4 uPen;
out vec4 o;
void main() {
  float d = length(vec2(vLine.x - clamp(vLine.x, 0., vLine.z), vLine.y)), a = vInk.a*clamp((.5*vLine.w - d)*uPen.z + .5, 0., 1.);
  if (a < .2*vInk.a || a < .002) discard;
  o = vec4(vInk.rgb*a, a);
}`;

const STILL = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** The outline of the globe, as the border of a sheet that no hand turns: the round of places that lie level with its middle, in so many stretches. */
const ROUND = 96, OUTLINE = {
  uv: Float32Array.from({ length: 2 * ROUND }, (_, i) => (i % 2 ? Math.sin : Math.cos)((2 * Math.PI * (i >> 1)) / ROUND)),
  edges: { opening: { ends: Uint32Array.from({ length: 2 * ROUND }, (_, i) => ((i + 1) >> 1) % ROUND), kind: new Int16Array(ROUND).fill(RIM) } },
};
/**
 * The globe's outline, `much` of it, that went over `wide` px in a share of the time that the shutter was open: how strong a line so wide shows as much light. (What is laid on the canvas is mixed in the screen's own numbers. So each of the soft sides of
 * a line, a px of the screen wide, has less light than half as much of its middle)
 */
function sweptOver(wide, share, much, ink, ground, px) {
  const [c, g] = [ink[1], ground[1]], line = WIDE.rim * much, bare = srgbChanToLin(g), lit = (a) => srgbChanToLin(g + a * Math.min(1, line) * (c - g)) - bare, side = (4 * lit(0.25) + 2 * lit(0.5) + 4 * lit(0.75) + lit(1)) / 12;
  return (linChanToSrgb(bare + Math.min(1, share / wide) * ((Math.max(1, line) - 1 / px) * lit(1) + (2 / px) * side)) - g) / (c - g);
}
/** A place of the flat picture as the lines have it: on a round surface, of the globe. */
const placeAt = (ball, x, y) => { if (!ball) return [x, y, 0]; const r = x * x + y * y; return [(2 * x) / (1 + r), (2 * y) / (1 + r), (1 - r) / (1 + r)]; };
/** How deep the sheet of copy i lies among the copies, for gl3-printed.js: each under the ones that came before it. */
export const layerOf = (i, count) => i / count;
/** And how deep its edges lie: before it, and behind the ones before that. over: all of them lie on the one sheet of the whole print, which is at 0. */
export const depthOf = (i, count, over) => (over ? -0.9 + (0.8 * i) / count : layerOf(i - 0.5, count));

export function createEdgePass(gl, { p, u }) {
  const FLOAT = gl.FLOAT, row = 48;
  // Two layouts: a mesh on its way has a stretch to an instance; the copies have a copy to an instance, and the tile's stretches four corners each.
  const corners = gl.createBuffer(), order = gl.createBuffer(), copies = gl.createBuffer();
  const attr = (i, size, stride, from, per) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, FLOAT, false, stride, from); gl.vertexAttribDivisor(i, per); };
  const onWay = () => {
    const on = { vao: gl.createVertexArray(), lines: gl.createBuffer(), inks: gl.createBuffer(), opening: null, look: null, ends: null, at: null };
    gl.bindVertexArray(on.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, on.lines); attr(0, 4, 32, 0, 1); attr(1, 4, 32, 16, 1);
    gl.bindBuffer(gl.ARRAY_BUFFER, on.inks); attr(2, 4, 16, 0, 1);
    return on;
  };
  // (the sheet's own border, and the globe's outline, which a ball that has drawn back has in the same picture. While they had the one pair of buffers each put the other out, and the card was handed both anew, 13 kB, with every picture
  // under a hand: Mon 28 Dec 2026)
  const border = onWay(), round = onWay();
  const flat = gl.createVertexArray();
  gl.bindVertexArray(flat);
  gl.bindBuffer(gl.ARRAY_BUFFER, corners); attr(0, 4, row, 0, 0); attr(1, 4, row, 16, 0); attr(2, 4, row, 32, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, copies); attr(3, 4, row, 0, 1); attr(4, 4, row, 16, 1); attr(5, 4, row, 32, 1);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, order);
  gl.bindVertexArray(null);
  // (and a third: the borders that lie in the disc as they are, of the copies whose places the card's numbers cannot tell: open-landed.js, lines. Laid out as the first)
  const lying = gl.createVertexArray(), lain = gl.createBuffer(), lainInks = gl.createBuffer();
  const lyingFrom = (i) => { gl.bindBuffer(gl.ARRAY_BUFFER, lain); attr(0, 4, 32, 32 * i, 1); attr(1, 4, 32, 32 * i + 16, 1); gl.bindBuffer(gl.ARRAY_BUFFER, lainInks); attr(2, 4, 16, 16 * i, 1); };
  const held = { flat: null, flatInks: null, plan: null, some: null, made: -1, over: false, count: 0, lines: null, lineInks: null };
  let ends = new Float32Array(0);

  const inkOf = (look, kind, copy) => (kind === RIM ? [...look.rim, WIDE.rim] : kind === MIRROR ? [...look.mirror, copy ? WIDE.copyMirror : WIDE.own] : copy ? [...look.copy, WIDE.copy] : [...look.seams[kind % look.seams.length], WIDE.own]);
  /** What does not change from the one draw to the other, and what is of the frame. left: how much of their width these lines have; place: the figure in the world; copies, reach: they are the copies'; full: and none of them lets through what is under it; late: so much there is of those that come with the end. */
  function begin({ f, w, h, px, bells = 1 }, camera, { left = 1, place = null, copies = false, reach = 0, full = false, over = false, late = 1, pale = false }) {
    gl.useProgram(p);
    gl.uniform4f(u.uFrame, f.x, f.y, f.kappa, f.face);
    gl.uniform1i(u.uBall, f.ball && !place ? (over ? 2 : 1) : 0);
    gl.uniform1f(u.uBells, bells);
    gl.uniform2f(u.uShift, ...f.shift);
    gl.uniform1f(u.uPole, place ? 1 : f.pole);
    gl.uniform4f(u.uPen, 2 / w, 2 / h, px, left);
    gl.uniform3f(u.uCopy, reach, 0.006, late);
    gl.uniformMatrix3fv(u.uPlace, false, camera);
    if (place) { gl.uniformMatrix4fv(u.uVP, false, place.VP); gl.uniform3fv(u.uEye, place.eye); gl.uniform3fv(u.uCentre, place.at); gl.uniformMatrix3fv(u.uAxes, false, place.axes); }
    // (the copies' lay their depth as well: an edge is drawn by the two that have it, and only the first is to be seen. Where the pieces of one line meet, that made beads
    //  of the tile's own. On a ball those lay it too: by the picture's depth the shutter is told which half of the ball a px shows (gl3.js, tellFar), and half of a border's width lies beside its sheet. Without it that half went through the
    //  shutter as what is seen within does, and stood as a second line beside the first)
    const own = !place && !copies && f.ball;
    gl.depthMask(own || (!place && copies));
    // (and so did it of theirs: a piece ends in a px that it covers by half, and the next one, no nearer to the eye, was not drawn over that. Every line had a pale px at each of its joints, and in motion a dark thread from each. Since
    // Mon 28 Dec 2026 it is drawn over it, but for lines that are pale themselves, of which no px may be drawn twice: those of the disc, of a strip that runs out, and what comes with the end of the way)
    if ((full || own) && !pale) gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  const end = () => { gl.disable(gl.BLEND); gl.depthMask(true); gl.depthFunc(gl.LESS); gl.bindVertexArray(null); };

  /**
   * Round the sheet: `mesh`, as it stands now, t shut, with place, the figure in the world, and left, how much of its width there is of the line yet; or (no mesh) as it lies in the picture of its places, so deep.   much, pale: how strong it is, of a pale
   * one, of which no px is drawn twice.
   * frame: { f, w, h, px, theme, bells }, the frame of the printed pass (printFrame), the picture's size, CSS px, the pixels of the screen to one, and how much there is still of the funnels' bells.
   */
  function onSheet(frame, { edges, uv: own }, camera, { mesh = null, t = 0, place = null, left = 1, much = 1, depth = 0, over = false, pale = false }) {
    // (as it lies flat it is cut where it goes over the waist of a funnel, and what lies past that may go: past)
    const opening = mesh ? edges.opening : edges.lying ?? edges.opening, uv = edges.uv ?? own, n = opening.kind.length, at = mesh ? t : `flat ${frame.f.ball}`;
    if (!n || !(left > 0)) return;
    const { pos, norm } = mesh || {}, look = inksOf(frame.theme);
    const on = edges === OUTLINE.edges ? round : border;
    gl.bindVertexArray(on.vao);
    // (where nothing has moved they are on the card already)
    if (on.ends !== opening || on.at !== at) {
      on.ends = opening; on.at = at;
      if (ends.length < 8 * n) ends = new Float32Array(8 * n);
      for (let i = 0, k = 0; i < 2 * n; i++, k += 4) {
        const v = opening.ends[i];
        if (pos) { ends[k] = pos[3 * v]; ends[k + 1] = pos[3 * v + 1]; ends[k + 2] = pos[3 * v + 2]; ends[k + 3] = Math.min(1, Math.hypot(norm[3 * v], norm[3 * v + 1], norm[3 * v + 2])); }
        else { ends.set(placeAt(frame.f.ball, uv[2 * v], uv[2 * v + 1]), k); ends[k + 3] = opening.past?.[i >> 1] ? -1 : 1; }
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, on.lines); gl.bufferData(gl.ARRAY_BUFFER, ends.subarray(0, 8 * n), gl.DYNAMIC_DRAW);
    }
    if (on.opening !== opening || on.look !== look) {
      on.opening = opening; on.look = look;
      gl.bindBuffer(gl.ARRAY_BUFFER, on.inks); gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from([...opening.kind].flatMap((k) => inkOf(look, k, false))), gl.STATIC_DRAW);
    }
    begin(frame, camera, { left, place, over, pale });
    for (let i = 0; i < 3; i++) gl.vertexAttrib4f(3 + i, STILL[3 * i], STILL[3 * i + 1], STILL[3 * i + 2], [depth, much, 0][i]);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    end();
  }

  /**
   * Round the copies, when the share `made` of them is made. over: they lie on the one sheet that has the whole print, and not each on its own; plan: which copies (all those that are on the way,
   * and with them those that are nearest the picture's middle; or the net of a small tile's, which stays on the card as it is and is moved as one, `by`); late: how much there is yet of those that the
   * opening had not planned; stand: from where the card is told of them, once a hand has gone far out (open-landed.js, createStand)
   */
  function onCopies(frame, shape, camera, made, over, plan = shape.copies, late = 1, stand = null) {
    const { edges: { flat: list, uv = shape.uv } } = shape, n = list.kind.length, look = inksOf(frame.theme);
    if (!n) return;
    gl.bindVertexArray(flat);
    if (held.flat !== list || held.flatInks !== look) {
      held.flat = list; held.flatInks = look;
      const out = new Float32Array(48 * n), tri = new Uint32Array(6 * n);
      for (let i = 0; i < n; i++) {
        const [a, b] = [2 * list.ends[2 * i], 2 * list.ends[2 * i + 1]], { ball } = frame.f, there = list.past?.[i] ? -1 : 1, one = [...placeAt(ball, uv[a], uv[a + 1]), there, ...placeAt(ball, uv[b], uv[b + 1]), there, ...inkOf(look, list.kind[i], true)];
        for (let k = 0; k < 4; k++) out.set(one, 48 * i + 12 * k);
        tri.set([0, 1, 2, 2, 1, 3].map((k) => 4 * i + k), 6 * i);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, corners); gl.bufferData(gl.ARRAY_BUFFER, out, gl.STATIC_DRAW);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, tri, gl.STATIC_DRAW);
    }
    const { by = null } = plan, from = by ? 0 : 1, mine = by ? plan.mine : (i) => i < shape.copies.count, off = by ? null : stand, lines = (!by && !off && !shape.runsOut && shape.landed?.lines) || null, rested = (m) => shape.copies.landed(Math.max(0, m));
    // (those whose border is all there from where it lies: none is asked of the card's own numbers. Until then what the card has right of it stands under it)
    const lie = lines ? rested(over && late >= 1 ? 1 : made - COMING * STEP) : 0;
    // (a net that is there already is there about every tile. While part of it comes it has to be said which)
    const set = plan.of ?? plan, some = late < 1 ? by ?? plan : null;
    if (held.plan !== set || held.made !== made || held.over !== over || held.off !== off || (some && held.some !== some)) {
      Object.assign(held, { plan: set, some, made, over, off, count: 0 });
      const out = new Float32Array(12 * plan.count);
      for (let i = from; i < plan.count; i++) {
        const at = plan.at(i, made), M = off && at ? mul(off.back, at) : at, left = shape.runsOut ? AWAY[plan.depth(i)] ?? 0 : some && !mine(i) ? -1 : 1;
        if (!M || !left || (i < lie && shape.landed.worn[i] === 2) || ((off || (lines && i >= shape.copies.count)) && shape.landed?.tears?.(M))) continue;
        // (one that is no part of the way lies at rest, and may be so far from the tile that opened that this cannot be reckoned from there)
        const size = i < shape.copies.count && !by ? Math.abs(det(at)) : 1;
        if (size < 0.01 && !frame.f.ball) continue;                            // (seen from the side)
        // (each before its own sheet and behind those that lie before that)
        out.set([M[0], M[1], M[2], depthOf(i, plan.count, over), M[3], M[4], M[5], left, M[6], M[7], M[8], +(!!frame.f.kappa && size < 1 - 1e-6)], 12 * held.count++);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, copies); gl.bufferData(gl.ARRAY_BUFFER, out.subarray(0, 12 * held.count), gl.DYNAMIC_DRAW);
    }
    if (held.count || lines) begin(frame, by || off ? mul(camera, by ?? off.by) : camera, { copies: true, reach: frame.f.kappa > 0 && !shape.runsOut ? shape.broad : 0, full: !(frame.f.kappa > 0) && !shape.runsOut && late >= 1, over, late });
    if (held.count) gl.drawElementsInstanced(gl.TRIANGLES, 6 * n, gl.UNSIGNED_INT, 0, held.count);
    if (lines) lay(lines, look, depthOf(shape.landed.worn.indexOf(2), plan.count, over), (k) => rested(made - k * STEP), over ? late : 0);
    end();
  }
  /** The borders that lie in the disc as they are, of the copies that have come to rest: before(k) of them so many steps ago. (At rest none lies on another: one depth will do for them all) */
  function lay({ ends: at, kind, from }, look, depth, before, late) {
    gl.bindVertexArray(lying);
    if (held.lines !== at || held.lineInks !== look) {
      held.lines = at; held.lineInks = look;
      gl.bindBuffer(gl.ARRAY_BUFFER, lain); gl.bufferData(gl.ARRAY_BUFFER, at, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, lainInks); gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from([...kind].flatMap((k) => inkOf(look, k, true))), gl.STATIC_DRAW);
    }
    for (let i = 0; i < 3; i++) gl.vertexAttrib4f(3 + i, STILL[3 * i], STILL[3 * i + 1], STILL[3 * i + 2], [depth, 1, 0][i]);
    for (let k = 0, till = before(0); k <= COMING; k++) {
      const since = k < COMING ? before(k + 1) : 0, much = (k + 1) / (COMING + 1);
      if (from[till] > from[since]) {
        gl.vertexAttrib4f(4, STILL[3], STILL[4], STILL[5], much + (1 - much) * late);
        lyingFrom(from[since]);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, from[till] - from[since]);
      }
      till = since;
    }
  }
  return {
    onSheet, onCopies,
    /** The globe's outline, `much` of it (0 to 1), behind what is open on its near half and before what is on the far one. */
    outline: (frame, much) => onSheet(frame, OUTLINE, STILL, { left: much, depth: 1, over: true }),
    /** And wherever it was while the shutter was open, on that ground: one that stood, or rings that lie side by side, each before the last (open-ball.js, roundsOf). */
    swept: (frame, rounds, ground) => rounds.forEach(({ f, share, wide }, i) => onSheet({ ...frame, f }, OUTLINE, STILL, { depth: 1 - 0.02 * i, over: true, ...(wide ? { left: wide / WIDE.rim, much: sweptOver(wide, share, f.outline, inksOf(frame.theme).rim, ground, frame.px), pale: true } : { left: f.outline }) })),
    /** How much of the cut's line there is, when the figure is t shut. */
    comes: (t) => Math.min(1, (1 - t) / COMES),
    /** The first draw of the one layout, and of the other (gl3.js, "what the stage is made of, and when"): nothing, in one place. */
    first(copied) {
      gl.useProgram(p); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(copied ? flat : border.vao);
      for (const b of copied ? [corners, copies] : [border.lines, border.inks]) { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, 4 * row, gl.STATIC_DRAW); }
      if (copied) { gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, 24, gl.STATIC_DRAW); gl.drawElementsInstanced(gl.TRIANGLES, 6, gl.UNSIGNED_INT, 0, 1); } else gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1);
      Object.assign(held, { flat: null, plan: null }); Object.assign(border, { opening: null, ends: null });
      end();
    },
  };
}
