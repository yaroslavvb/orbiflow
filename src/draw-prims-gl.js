// draw-prims-gl.js — a frame of the Draw print laid by the graphics chip, with no canvas between.
//
// While the picture moves, the pane takes the print through its shutter (disc.js, underMesh; on a sphere the
// Clocks' own, clocks-shutter-gl.js). Painted on a 2D canvas first, a frame's paths had to be drawn to their end
// and the whole canvas handed over before the shutter could begin, and the page stood still meanwhile: on his
// Pixel 9, Play on ∗237 with the drawing that surface opens with showed 39 pictures a second, 251 of 322 late by
// Android's own record, where the Clocks on that view showed 60 with 14 late (Sun 13 Dec 2026). The Clocks had
// left the canvas for the same reason (clocks-mesh-gl.js). Here the places draw-ink.js lays for every copy cross
// over as numbers, into a framebuffer of the shutter's own context.
//
// What is laid:
//   a stretch   two places, half the line's width at each, and a strength. The chip draws a small rectangle round
//               it, and each pixel of that works out how much of it the stretch covers: a four-sided piece, as
//               wide at each end as the line is there, and a round at each end. So a line of many stretches has
//               round joins, and where its width changes along it (a cannon's barrel in a chart that shows one
//               end of it larger) it tapers, as the canvas's outline of it does (draw-outline.js). A dot is a
//               stretch of no length.
//   a corner    three of them are a wedge (what a fast spoke swept in the frame). No soft edge.
//
// One ink is laid once. The canvas strokes all that one thing draws in one ink as one path, and where that path
// lies on itself (at every joint of a line, and all over a copy a few pixels wide, whose sixty stretches share
// three pixels) the ink is no stronger for it. Stretch after stretch laid over one another, each a little
// see-through, added up instead: the first frames by the chip showed a bright band round the rim of the disc where
// the canvas shows a faint one. So the ink goes on in two steps, for each ink of each thing in turn:
//   gathered    every stretch writes how much of the pixel it covers, times its strength, into the target's own
//               alpha, which keeps the largest that came (the blend MAX). The colours are not touched.
//   laid        the same rectangles again: each pixel takes the ink as strong as its alpha says, and its alpha
//               goes back to nothing, so that a second rectangle over the same pixel finds nothing left to lay.
// The target's alpha is the only thing borrowed: it is cleared before the first ink and whole again after the
// last, no other picture is made, and nothing is drawn over the whole target but those two clears.
//
// "One ink" is an ink at one strength. The canvas has a path for each strength (draw-ink.js, bucket), and where a
// faint part of a thing lies over a strong part of it (the wedge a spoke swept, over the rim) the two add up. So
// they do here: the stretches of each strength are gathered and laid by themselves, one strength after the other
// (group(col, a)). Gathered together, the stronger alone would show, and a wheel's hub was a shade darker while the
// picture moved than when it stood (seen Sun 13 Dec 2026 in the stereographic chart, where one copy is very large).
// The canvas also fills one path and strokes others: a line of ink that lets the ground through, a wedge, a dot
// and the stretch a moving dot covered are filled, all of one ink and strength as one path; a line of ink that
// hides is stroked, a path for each step of its width. Where a stroked line that fades (a small copy's) lies over
// something filled of its strength, the canvas shows the two over each other. So what is filled and what is
// stroked are two lists here too (group(col, a, fill)), and within each the ink is laid once.
//
// Kept to a region. Where most copies are laid from tiles (draw-tile-gl.js) and a few are too large for one, those
// few are laid here, stroke by stroke, and their ink must end at their own rims: past a rim lies the tile's picture
// of the neighbour, with every line of the drawing in its own order, and a line of this copy laid over it there
// would lie over lines that are over it (seen Sun 13 Dec 2026 on ∗237 in the half-plane: another colour on top in
// a band of copies). So a frame can name regions, each a closed line, and the inks it flushes while `clip` is on are
// gathered inside them only. The regions are a picture of their own, 1 inside and 0 outside, made like this:
//   one region   its corners as a fan of triangles, which need not lie inside it: each triangle turns the pixel's
//                alpha over (1 to 0, 0 to 1), so a pixel inside, covered an odd number of times, ends at 1
//   kept         the same fan again adds that alpha to the colour and puts the alpha back to 0, for the next
//   its rim      a band a pixel wide each way along the closed line, so that two regions side by side, whose
//                common side each has by its own points, leave no pixel between them to neither
// The tiles' picture is cut out by the same regions where the ink lets the ground through (draw-tile-gl.js,
// layOnto: cut), so that there too every pixel has the ink once.
//
// A dashed line (a cannon's way, the ring round the chosen thing) comes here as its dashes, cut in draw-ink.js.

import { fitTarget } from './gl-utils.js';
import { onSmallPicture, painterAhead } from './programs-ahead.js';

/** How many numbers a stretch is: x0 y0 x1 y1, half its width at each of the two places, its strength. */
export const CAP_STRIDE = 7;
/** How many numbers a corner is: x, y, its strength. */
export const TRI_STRIDE = 3;

const CAP_VS = `#version 300 es
layout(location=0) in vec4 aSeg;
layout(location=1) in vec3 aRadA;
uniform vec2 uScale;
uniform float uPx;
out vec2 vAt;
flat out vec4 vLenRadA;
void main() {
  vec2 c = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  vec2 d = aSeg.zw - aSeg.xy;
  float len = length(d);
  vec2 u = len > 1.0e-5 ? d / len : vec2(1.0, 0.0), n = vec2(-u.y, u.x);
  // (a pixel of room round the stretch, for the soft edge)
  float e = max(aRadA.x, aRadA.y) + 1.0 / uPx;
  float s = c.x > 0.0 ? len + e : -e;
  vec2 p = aSeg.xy + u * s + n * (c.y * e);
  vAt = vec2(s, c.y * e);
  vLenRadA = vec4(len, aRadA);
  gl_Position = vec4(p * uScale - sign(uScale), 0.0, 1.0);
}`;

const CAP_FS = `#version 300 es
precision highp float;
uniform float uPx;
uniform vec4 uInk;
uniform sampler2D uMask;
uniform float uClip;
in vec2 vAt;
flat in vec4 vLenRadA;
out vec4 o;
// (how much of a pixel a band covers that reaches r each way from its middle, the pixel's own middle d from that:
// all in pixels of the target. A band thinner than the pixel covers as much of it as it is wide.)
float cover(float d, float r) { return max(0.0, min(r, d + 0.5) - max(-r, d - 0.5)); }
void main() {
  // (laid: the ink, as strong as the blend finds it gathered in this pixel)
  if (uInk.a > 0.5) { o = vec4(uInk.rgb, 0.0); return; }
  // (kept to the frame's regions: nothing is gathered outside them)
  if (uClip > 0.5 && texelFetch(uMask, ivec2(gl_FragCoord.xy), 0).r < 0.5) discard;
  float len = vLenRadA.x, r0 = vLenRadA.y * uPx, r1 = vLenRadA.z * uPx, s = vAt.x, y = abs(vAt.y);
  // (gathered: the round at each of the two places, and between them the four-sided piece, as wide at each point
  // as the line is there. The piece's flat ends lie inside the rounds.)
  float cov = max(cover(length(vec2(s, y)) * uPx, r0), cover(length(vec2(s - len, y)) * uPx, r1));
  if (s >= 0.0 && s <= len) cov = max(cov, cover(y * uPx, mix(r0, r1, s / max(len, 1.0e-5))));
  if (cov <= 0.0) discard;
  o = vec4(0.0, 0.0, 0.0, vLenRadA.w * cov);
}`;

const TRI_VS = `#version 300 es
layout(location=0) in vec2 aPos;
layout(location=1) in float aA;
uniform vec2 uScale;
out float vA;
void main() {
  vA = aA;
  gl_Position = vec4(aPos * uScale - sign(uScale), 0.0, 1.0);
}`;

const TRI_FS = `#version 300 es
precision highp float;
uniform vec4 uInk;
uniform sampler2D uMask;
uniform float uClip;
in float vA;
out vec4 o;
void main() {
  if (uInk.a > 0.5) { o = vec4(uInk.rgb, 0.0); return; }
  if (uClip > 0.5 && texelFetch(uMask, ivec2(gl_FragCoord.xy), 0).r < 0.5) discard;
  o = vec4(0.0, 0.0, 0.0, vA);
}`;

/** Half the width of the band along a region's rim, css px, before the pixel of room every stretch has round it. */
const RIM_R = 0.02;

/** `a` with room for `need` numbers: itself, or its first `used` numbers in an array twice as long, or as long as that. */
function roomFor(a, used, need) {
  if (need <= a.length) return a;
  const k = new Float32Array(Math.max(need, 2 * a.length));
  k.set(a.subarray(0, used));
  return k;
}

/** An ink of css text as [r, g, b] of 255. */
const inks = new Map();
export function inkRgb(col) {
  let c = inks.get(col);
  if (c) return c;
  let m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(col);
  if (m) c = [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
  else if ((m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(col))) c = [17 * parseInt(m[1], 16), 17 * parseInt(m[2], 16), 17 * parseInt(m[3], 16)];
  else if ((m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(col))) c = [Math.min(255, Math.round(+m[1])), Math.min(255, Math.round(+m[2])), Math.min(255, Math.round(+m[3]))];
  else c = [128, 128, 128];
  if (inks.size > 4096) inks.clear();
  inks.set(col, c);
  return c;
}

/**
 * The groups of what is laid (each with its colour `col`), in the order they are laid in. Where a thing's copies in two
 * colours lie over each other, which colour is on top goes by the colours themselves and not by which copy the walk came
 * to first: that changes as the picture is moved, and a tile's walk is another one again.
 */
export function byColour(groups) {
  const list = Array.from(groups.values());
  return list.length > 1 ? list.sort((a, b) => (a.col < b.col ? -1 : a.col > b.col ? 1 : 0)) : list;
}

/**
 * A frame's stretches and corners, gathered before the chip is asked. What one flush holds (a stroke's copies, a
 * wheel's) is kept apart by ink and laid in the order of the inks' names, as the canvas lays it (draw-ink.js,
 * flush: which colour is on top goes by the colours, not by the copy the walk came to first). Each ink of each
 * flush is laid once, whatever of it lies on itself; with a strength's step given, each strength of it once.
 *
 * { reset(), group(col, a, fill) (the ink's own list for this flush; with `a`, a whole number that names a
 *   strength, the list of that strength of it; with `fill`, the list of what the canvas fills at that strength, apart
 *   from what it strokes: { cap(x0, y0, x1, y1, r, alpha), taper(x0, y0, x1, y1, r0, r1, alpha),
 *   line(X, Y, W, n, alpha) (a line through n places, W wide at each), tri(x0, y0, x1, y1, x2, y2, alpha) }),
 *   since(lay) (what lay() adds to this flush, as it stands in the lists: { col, a, fill, c, t } each), put(those) (the
 *   same once more, in another flush), flush(), poly(xy) (a region: a closed line [x, y, …]), clip(on) (what is flushed from here on is kept to the
 *   regions, or not), box(W, H) (the picture: what lies off it is left out), counts(), data() }
 */
export function createPrimFrame() {
  let caps = new Float32Array(CAP_STRIDE * 8192), nCap = 0;
  let tris = new Float32Array(TRI_STRIDE * 3 * 512), nTri = 0;
  let inksOut = [];
  // (the regions: every corner as a corner of TRI_STRIDE numbers, each region's first corner and how many, and
  // each side as a stretch)
  let polys = new Float32Array(TRI_STRIDE * 1024), nPoly = 0, spans = [];
  let rims = new Float32Array(CAP_STRIDE * 1024), nRim = 0, clipNow = false;
  // (the picture, where it is known: a stretch or a triangle that lies off it is not kept. In the half-plane a copy
  // can be many times as large as the picture, and most of its stretches were handed to the chip for nothing.
  // And a place that is no number is no place: it is left out and counted with those, whatever the picture. Every
  // test for "off the picture" is false of it, so until Mon 14 Dec 2026 it went to the chip. `x * 0 === 0` holds of
  // every number and of nothing else.)
  let boxW = 0, boxH = 0, nOff = 0;
  // (`groups`: those of this flush, in the order they were first asked for; `rows`: an ink's own among them, each at its strength's place)
  let groups = [];
  const rows = new Map(), pool = [];
  let lastG = null, lastCol = '', lastA = -1, lastFill = false;

  function makeGroup() {
    const G = { col: '', a: 0, fill: false, c: new Float32Array(CAP_STRIDE * 1024), n: 0, t: new Float32Array(TRI_STRIDE * 3 * 64), m: 0 };
    /** A stretch from (x0, y0) to (x1, y1), r half its width, `alpha` strong. */
    G.cap = (x0, y0, x1, y1, r, alpha) => {
      if (!(r > 0) || !(alpha > 0)) return;
      if (!((x0 + y0 + x1 + y1) * 0 === 0)) { nOff++; return; }
      if (boxW > 0) { const e = r + 1; if ((x0 < -e && x1 < -e) || (x0 > boxW + e && x1 > boxW + e) || (y0 < -e && y1 < -e) || (y0 > boxH + e && y1 > boxH + e)) { nOff++; return; } }
      if (CAP_STRIDE * (G.n + 1) > G.c.length) G.c = roomFor(G.c, G.c.length, 2 * G.c.length);
      const j = CAP_STRIDE * G.n++, c = G.c;
      c[j] = x0; c[j + 1] = y0; c[j + 2] = x1; c[j + 3] = y1; c[j + 4] = r; c[j + 5] = r; c[j + 6] = alpha > 1 ? 1 : alpha;
    };
    /** The same, half as wide as r0 at the first place and as r1 at the second (one of the two may be nothing). */
    G.taper = (x0, y0, x1, y1, r0, r1, alpha) => {
      if (!(r0 >= 0) || !(r1 >= 0) || !(r0 + r1 > 0) || !(alpha > 0)) return;
      if (!((x0 + y0 + x1 + y1) * 0 === 0)) { nOff++; return; }
      if (boxW > 0) { const e = (r0 > r1 ? r0 : r1) + 1; if ((x0 < -e && x1 < -e) || (x0 > boxW + e && x1 > boxW + e) || (y0 < -e && y1 < -e) || (y0 > boxH + e && y1 > boxH + e)) { nOff++; return; } }
      if (CAP_STRIDE * (G.n + 1) > G.c.length) G.c = roomFor(G.c, G.c.length, 2 * G.c.length);
      const j = CAP_STRIDE * G.n++, c = G.c;
      c[j] = x0; c[j + 1] = y0; c[j + 2] = x1; c[j + 3] = y1; c[j + 4] = r0; c[j + 5] = r1; c[j + 6] = alpha > 1 ? 1 : alpha;
    };
    /** A line through n places (X, Y), W wide at each: a stretch between each two, as wide at each end as the line is there. */
    G.line = (X, Y, W, n, alpha) => {
      if (n < 1) return;
      if (n === 1) { G.cap(X[0], Y[0], X[0], Y[0], 0.5 * W[0], alpha); return; }
      for (let i = 1; i < n; i++) G.taper(X[i - 1], Y[i - 1], X[i], Y[i], 0.5 * W[i - 1], 0.5 * W[i], alpha);
    };
    G.tri = (x0, y0, x1, y1, x2, y2, alpha) => {
      if (!(alpha > 0)) return;
      if (!((x0 + y0 + x1 + y1 + x2 + y2) * 0 === 0)) { nOff++; return; }
      if (boxW > 0 && ((x0 < -1 && x1 < -1 && x2 < -1) || (x0 > boxW + 1 && x1 > boxW + 1 && x2 > boxW + 1) || (y0 < -1 && y1 < -1 && y2 < -1) || (y0 > boxH + 1 && y1 > boxH + 1 && y2 > boxH + 1))) { nOff++; return; }
      if (TRI_STRIDE * (G.m + 3) > G.t.length) G.t = roomFor(G.t, G.t.length, 2 * G.t.length);
      const t = G.t, a = alpha > 1 ? 1 : alpha;
      let j = TRI_STRIDE * G.m;
      t[j] = x0; t[j + 1] = y0; t[j + 2] = a; j += 3;
      t[j] = x1; t[j + 1] = y1; t[j + 2] = a; j += 3;
      t[j] = x2; t[j + 1] = y2; t[j + 2] = a;
      G.m += 3;
    };
    return G;
  }
  function group(col, a = 0, fill = false) {
    // (the one asked for last is asked for again nine times in ten)
    if (lastG && col === lastCol && a === lastA && fill === lastFill) return lastG;
    let row = rows.get(col);
    if (!row) rows.set(col, row = []);
    const at = 2 * a + (fill ? 1 : 0);
    let G = row[at];
    if (!G) { G = row[at] = pool.pop() || makeGroup(); G.col = col; G.a = a; G.fill = fill; G.n = 0; G.m = 0; groups.push(G); }
    lastG = G; lastCol = col; lastA = a; lastFill = fill;
    return G;
  }
  function since(lay) {
    const were = groups.map((G) => [G.n, G.m]);
    lay();
    return groups.map(({ col, a, fill, c, n, t, m }, i) => { const [n0, m0] = were[i] || [0, 0]; return { col, a, fill, c: c.slice(CAP_STRIDE * n0, CAP_STRIDE * n), t: t.slice(TRI_STRIDE * m0, TRI_STRIDE * m) }; }).filter((k) => k.c.length || k.t.length);
  }
  function put(lists) {
    for (const k of lists) {
      const G = group(k.col, k.a, k.fill), n = CAP_STRIDE * G.n, m = TRI_STRIDE * G.m;
      G.c = roomFor(G.c, n, n + k.c.length); G.c.set(k.c, n); G.n += k.c.length / CAP_STRIDE;
      G.t = roomFor(G.t, m, m + k.t.length); G.t.set(k.t, m); G.m += k.t.length / TRI_STRIDE;
    }
  }
  function empty() { groups = []; rows.clear(); lastG = null; lastCol = ''; lastA = -1; }
  function flush() {
    if (!groups.length) return;
    for (const G of byColour(groups)) {
      if (G.n || G.m) {
        caps = roomFor(caps, CAP_STRIDE * nCap, CAP_STRIDE * (nCap + G.n));
        tris = roomFor(tris, TRI_STRIDE * nTri, TRI_STRIDE * (nTri + G.m));
        if (G.n) caps.set(G.c.subarray(0, CAP_STRIDE * G.n), CAP_STRIDE * nCap);
        if (G.m) tris.set(G.t.subarray(0, TRI_STRIDE * G.m), TRI_STRIDE * nTri);
        const rgb = inkRgb(G.col);
        inksOut.push({ r: rgb[0] / 255, g: rgb[1] / 255, b: rgb[2] / 255, c0: nCap, cn: G.n, t0: nTri, tn: G.m, clip: clipNow });
        nCap += G.n; nTri += G.m;
      }
      pool.push(G);
    }
    empty();
  }
  /** A region: the closed line [x, y, …] round it (three places at least; the last joins the first). */
  function poly(xy) {
    const n = xy.length >> 1;
    if (n < 3) return;
    polys = roomFor(polys, TRI_STRIDE * nPoly, TRI_STRIDE * (nPoly + n));
    rims = roomFor(rims, CAP_STRIDE * nRim, CAP_STRIDE * (nRim + n));
    spans.push(nPoly, n);
    for (let i = 0; i < n; i++) {
      const x = xy[2 * i], y = xy[2 * i + 1], j = (i + 1) % n, a = TRI_STRIDE * (nPoly + i), b = CAP_STRIDE * (nRim + i);
      polys[a] = x; polys[a + 1] = y; polys[a + 2] = 1;
      rims[b] = x; rims[b + 1] = y; rims[b + 2] = xy[2 * j]; rims[b + 3] = xy[2 * j + 1]; rims[b + 4] = RIM_R; rims[b + 5] = RIM_R; rims[b + 6] = 1;
    }
    nPoly += n; nRim += n;
  }
  return {
    reset: () => { pool.push(...groups); empty(); nCap = 0; nTri = 0; inksOut = []; nPoly = 0; nRim = 0; spans = []; clipNow = false; boxW = 0; boxH = 0; nOff = 0; },
    group, since, put, flush, poly,
    /** The picture is W by H, in the lengths the places are given in: what lies off it, its width and a pixel counted, is left out from here on. Until the next reset. */
    box: (W, H) => { boxW = W > 0 && H > 0 ? W : 0; boxH = boxW > 0 ? H : 0; },
    /** From here on, what is flushed is kept to the regions (true) or laid wherever it falls (false). What is gathered and not flushed yet goes with the next flush. */
    clip: (on) => { clipNow = !!on; },
    counts: () => ({ caps: nCap, tris: nTri / 3, inks: inksOut.length, regions: spans.length / 2, off: nOff }),
    /**
     * For the chip: the stretches, the corners, and the inks in the order they are laid, each with its stretches
     * (c0, cn), its corners (t0, tn) and whether it is kept to the regions (clip); the regions' corners, each
     * region's first and count (spans), and their sides as stretches.
     */
    data: () => ({ caps: caps.subarray(0, CAP_STRIDE * nCap), nCap, tris: tris.subarray(0, TRI_STRIDE * nTri), nTri, inks: inksOut, polys: polys.subarray(0, TRI_STRIDE * nPoly), spans, rims: rims.subarray(0, CAP_STRIDE * nRim), nRim }),
  };
}

function makeRenderer(gl, [cap, tri]) {
  const capP = cap.prog, triP = tri.prog;
  const capU = { scale: cap.u.uScale, px: cap.u.uPx, ink: cap.u.uInk, mask: cap.u.uMask, clip: cap.u.uClip };
  const triU = { scale: tri.u.uScale, ink: tri.u.uInk, mask: tri.u.uMask, clip: tri.u.uClip };
  // (the regions' picture is read from the first texture unit. A picture stands there at every draw of these two
  // programs, whether it is read or not: left to the host's, it could be the very picture that is drawn into,
  // which WebGL refuses. `noTex`: one pixel, for a frame with no regions)
  for (const [P, U] of [[capP, capU], [triP, triU]]) { gl.useProgram(P); gl.uniform1i(U.mask, 0); gl.uniform1f(U.clip, 0); }
  gl.useProgram(null);
  const noTex = gl.createTexture();
  {
    const unit = gl.getParameter(gl.ACTIVE_TEXTURE);
    gl.activeTexture(gl.TEXTURE0);
    const was = gl.getParameter(gl.TEXTURE_BINDING_2D);
    gl.bindTexture(gl.TEXTURE_2D, noTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.bindTexture(gl.TEXTURE_2D, was);
    gl.activeTexture(unit);
  }
  const maskT = { tex: null, fbo: null, w: 0, h: 0 };
  let masks = 0;
  const capVao = gl.createVertexArray(), capBuf = gl.createBuffer(), triVao = gl.createVertexArray(), triBuf = gl.createBuffer();
  const BYTES = 4 * CAP_STRIDE;
  gl.bindVertexArray(capVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, capBuf);
  for (let k = 0; k < 2; k++) { gl.enableVertexAttribArray(k); gl.vertexAttribDivisor(k, 1); }
  // (the stretches from `first` on: WebGL 2 cannot begin a run of instances anywhere but at the buffer's start)
  const capsFrom = (first) => {
    const at = BYTES * first;
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, BYTES, at);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, BYTES, at + 16);
  };
  capsFrom(0);
  gl.bindVertexArray(triVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, triBuf);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 4 * TRI_STRIDE, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 4 * TRI_STRIDE, 8);
  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);
  let draws = 0;

  /** The target cleared to the ground `bg` ([r, g, b] of 255), for a picture W by H css px in w by h of its own. */
  function begin(dst, w, h, bg) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst);
    gl.viewport(0, 0, w, h);
    // (the context is the shutter's: nothing of its state is left changed here but what the Clocks' mesh changes
    // too, clocks-mesh-gl.js: the scissor off, the blend off again after the laying)
    gl.disable(gl.SCISSOR_TEST);
    gl.colorMask(true, true, true, true);
    gl.clearColor(bg[0] / 255, bg[1] / 255, bg[2] / 255, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }
  /**
   * The frame's regions as a picture of this context, w by h: 1 inside one of them, 0 outside (see the head of this
   * file). null where the frame names none. It stands until the next call.
   */
  function mask(frame, w, h, W, H, flip) {
    const d = frame.data();
    if (!d.spans.length) return null;
    const unit = gl.getParameter(gl.ACTIVE_TEXTURE);
    gl.activeTexture(gl.TEXTURE0);
    const was = gl.getParameter(gl.TEXTURE_BINDING_2D);
    const done = (out) => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, was); gl.activeTexture(unit); return out; };
    fitTarget(gl, maskT, w, h);
    // (the one-pixel picture where these programs read: the regions' own is the one drawn into)
    gl.bindTexture(gl.TEXTURE_2D, noTex);
    gl.bindFramebuffer(gl.FRAMEBUFFER, maskT.fbo);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.SCISSOR_TEST);
    gl.colorMask(true, true, true, true);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    const sx = 2 / W, sy = (flip ? 2 : -2) / H;
    gl.bindVertexArray(triVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, triBuf);
    gl.bufferData(gl.ARRAY_BUFFER, d.polys, gl.STREAM_DRAW);
    gl.useProgram(triP);
    gl.uniform2f(triU.scale, sx, sy);
    gl.uniform1f(triU.clip, 0);
    for (let i = 0; i < d.spans.length; i += 2) {
      // (turned over in the alpha, by every triangle of the fan)
      gl.colorMask(false, false, false, true);
      gl.blendFuncSeparate(gl.ZERO, gl.ONE, gl.ONE_MINUS_DST_ALPHA, gl.ZERO);
      gl.uniform4f(triU.ink, 0, 0, 0, 0);
      gl.drawArrays(gl.TRIANGLE_FAN, d.spans[i], d.spans[i + 1]);
      // (kept: the alpha into the colour, and back to nothing)
      gl.colorMask(true, true, true, true);
      gl.blendFuncSeparate(gl.DST_ALPHA, gl.ONE, gl.ZERO, gl.ZERO);
      gl.uniform4f(triU.ink, 1, 1, 1, 1);
      gl.drawArrays(gl.TRIANGLE_FAN, d.spans[i], d.spans[i + 1]);
      draws += 2;
    }
    if (d.nRim) {
      // (the rims: a band along every side, into the colour)
      gl.colorMask(true, true, true, false);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.bindVertexArray(capVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, capBuf);
      gl.bufferData(gl.ARRAY_BUFFER, d.rims, gl.STREAM_DRAW);
      capsFrom(0);
      gl.useProgram(capP);
      gl.uniform2f(capU.scale, sx, sy);
      gl.uniform1f(capU.px, w / W);
      gl.uniform1f(capU.clip, 0);
      gl.uniform4f(capU.ink, 1, 1, 1, 1);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, d.nRim);
      draws++;
    }
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.disable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.colorMask(true, true, true, true);
    masks++;
    return done(maskT.tex);
  }
  /**
   * The frame's stretches and corners over what the target holds (which is whole: its alpha 1, before and after).
   * `regions`: mask's answer for this frame, where it has inks that are kept to regions; without it they are laid
   * wherever they fall.
   */
  function lay(frame, dst, w, h, W, H, flip, regions = null) {
    const d = frame.data();
    if (!d.inks.length) return true;
    const unit = gl.getParameter(gl.ACTIVE_TEXTURE);
    gl.activeTexture(gl.TEXTURE0);
    const was = gl.getParameter(gl.TEXTURE_BINDING_2D);
    gl.bindTexture(gl.TEXTURE_2D, regions || noTex);
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.SCISSOR_TEST);
    // (the alpha to nothing: it is what the inks are gathered in)
    gl.colorMask(false, false, false, true);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    const sx = 2 / W, sy = (flip ? 2 : -2) / H;
    if (d.nCap) {
      gl.bindVertexArray(capVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, capBuf);
      gl.bufferData(gl.ARRAY_BUFFER, d.caps, gl.STREAM_DRAW);
      gl.useProgram(capP);
      gl.uniform2f(capU.scale, sx, sy);
      gl.uniform1f(capU.px, w / W);
    }
    if (d.nTri) {
      gl.bindVertexArray(triVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, triBuf);
      gl.bufferData(gl.ARRAY_BUFFER, d.tris, gl.STREAM_DRAW);
      gl.useProgram(triP);
      gl.uniform2f(triU.scale, sx, sy);
    }
    // (what stands from one ink to the next is not said again: a drawing of many cannons has three hundred inks a frame, and each was twenty-two calls to the card)
    let up = null, first = -1;
    const clips = new Map();
    const take = (P, U, vao, k, laid) => {
      if (up !== P) { up = P; first = -1; gl.useProgram(P); gl.bindVertexArray(vao); if (P === capP) gl.bindBuffer(gl.ARRAY_BUFFER, capBuf); }
      const kept = k.clip && regions && !laid ? 1 : 0;
      if (clips.get(P) !== kept) { clips.set(P, kept); gl.uniform1f(U.clip, kept); }
      gl.uniform4f(U.ink, k.r, k.g, k.b, laid);
      draws++;
    };
    const pass = (k, laid) => {
      if (k.cn) {
        take(capP, capU, capVao, k, laid);
        if (first !== k.c0) { first = k.c0; capsFrom(k.c0); }
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, k.cn);
      }
      if (k.tn) {
        take(triP, triU, triVao, k, laid);
        gl.drawArrays(gl.TRIANGLES, k.t0, k.tn);
      }
    };
    for (const k of d.inks) {
      // (gathered: the largest of what the stretches cover, in the alpha alone)
      gl.colorMask(false, false, false, true);
      gl.blendEquationSeparate(gl.FUNC_ADD, gl.MAX);
      gl.blendFunc(gl.ONE, gl.ONE);
      pass(k, 0);
      // (laid: the ink as strong as that, and the alpha back to nothing)
      gl.colorMask(true, true, true, true);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFuncSeparate(gl.DST_ALPHA, gl.ONE_MINUS_DST_ALPHA, gl.ZERO, gl.ZERO);
      pass(k, 1);
    }
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.disable(gl.BLEND);
    // (the blend's own rule as the Clocks' mesh leaves it: whoever turns the blend on next sets its own)
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // (and the alpha whole again)
    gl.colorMask(false, false, false, true);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.colorMask(true, true, true, true);
    gl.bindTexture(gl.TEXTURE_2D, was);
    gl.activeTexture(unit);
    return true;
  }
  const end = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.useProgram(null); return !gl.isContextLost(); };
  return { begin, mask, lay, end, counts: () => ({ draws, masks }) };
}

/**
 * The chip's part for the context `gl` (WebGL 2), made once for each: { begin(dst, w, h, bg), mask(frame, w, h, W, H, flip), lay(frame, dst, w, h,
 * W, H, flip, regions), end() }; null while its programs are made, which the first to ask begins (programs-ahead.js); false where it cannot be.
 */
export const primsFor = painterAhead({
  specs: [[CAP_VS, CAP_FS, { label: 'draw-prims-gl' }], [TRI_VS, TRI_FS, { label: 'draw-prims-gl' }]], make: makeRenderer,
  // (a stretch, and then a corner: each is gathered and laid)
  rehearse: [(ink) => ink.cap(0, 0, 2, 2, 1, 1), (ink) => ink.tri(0, 0, 2, 0, 0, 2, 1)].map((put) => (R, gl) => onSmallPicture(gl, (dst) => {
    const F = createPrimFrame();
    put(F.group('#000000')); F.flush();
    R.begin(dst, 2, 2, [0, 0, 0]); R.lay(F, dst, 2, 2, 2, 2, false); R.end();
  })),
});
