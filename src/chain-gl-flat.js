// chain-gl-flat.js — the prints of the flat plane whose pieces have inks of their own, as the chain renderer draws them: the Quotient, the Pants, and the Pebbles of a surface with bands. The pieces and the lines of all its features are
// one mesh, each part of it drawn once, at all the copies that are in the picture.
//
// His note: "I'm scrolling at the Star 333 on my phone, and it's a little, uh, jittery right now" (Tue 29 Dec 2026, 16:44: ∗333 in the Quotient, on his Pixel 10).
// Until then each piece and each line was drawn by itself (chain-gl-ribbons.js), and before each its places were sent once more and a dozen uniforms told: 100 draws,
// 37 lots of places and 1,700 calls for a picture of ∗333, 124 draws for 22×, whatever its size. The phone's card was up to 230 ms behind the hand and lost a picture in five. The
// hyperbolic plane has had its tiles as sheets since Tue 22 Dec 2026 (chain-gl-sheets.js, tile-sheet.js). This is the same for a plane with one scale everywhere, so one mesh serves every zoom, but for curves that come near.
//
// THE PICTURE IS THE STRANDS', and that goes by two things.
//   The points. A strand has a dozen to a side, for the curve that the other painters lay through it (pants-flat.js, flatFill). Here a point is left out that stands on a straight side with no
//   corner next to it: it says nothing, neither of the piece nor of the soft edge round it, which turns within the first of those points beside a corner. A line that bends has the points that the strands have, finer as a zoom brings it near.
//   The order. Of two pieces that share a side the later one has the pixels between them. The strands lay one ink after another, in each the copies as they stand and then those that are mirror
//   images, whose ink it is not; two pieces of one ink share no side. So the parts of a mesh are its inks, and the places are in that order too: first the copies as they stand. Then the thin lines, and then the
//   cuts. Stones have their line right after them: at the end of a Length, looked at from afar, the lines of two neighbours lie over each other, and there too the later ink has the pixels. (With all that a feature has in one part 5,600
//   of a phone's 709,000 pixels were another ink's in 22∗ at Length .8, up to 46 of 255: a second reader, Tue 29 Dec 2026.) Where no two copies of a feature touch (`apart`: the Pants, pants-flat.js) all that it has is one part.
//
//   isLaidFlat(collar)      is this print laid so? One whose entries stand for no feature (ofNone), or that has a strand with an ink of its own, all of it pieces and lines
//   flatSheetOf(collar, px)   -> { bytes, index, inks: [{ kind, hex, f }], looks: [{ look, rib, wmax }], parts: [for each entry { reach, laid: [{ from, many }] }, or null] }, or null. px: how many of the picture's the plane's unit has, once that
//                              is nearer than it opens; 0: the curves are as they come
//   createFlatSheets()      -> { draw(ctx, frame), withCorners(gl, draw), forget() }: draw, false where it is not laid so, or what is chosen has a light about it; the other two as those of chain-gl-sheets.js

import { GLSL_HEAD, createGlBuffer, createLruPool, safeDel } from './gl-utils.js';
import { NDC_GLSL, RIBBON_WIDTH_GLSL } from './chain-gl-shaders.js';
import { cutFill, rimRgb } from './chain-gl-geom.js';
import { colorAt, parseHexRgb } from './gl-math.js';
import { bindChartProgram, toColor3 } from './chain-gl-insts.js';
import { LEAST_ASKED } from './chain-gl-ribbons.js';
import { FINE_PX, subdivideE2 } from './smooth.js';

/** The most inks and kinds of line a print may have: the lengths of the shader's lists. */
const INKS = 16, LOOKS = 4;
/** Bytes to a corner: its place, its way out, and four small numbers; and numbers to a place: the two columns of its turn, and where it is. */
const CORNER = 20, PLACE = 6;

// A corner of a piece (0), of its soft edge (1), or of one side of a line (2 and 4); and the inks. A copy that is a mirror image wears the second of a corner's two.
export const FLAT_SHEET_VS = `${GLSL_HEAD}layout(location=0) in vec2 aPos;
layout(location=1) in vec2 aWay;
layout(location=2) in vec4 aTag;
layout(location=3) in vec4 aTurn;
layout(location=4) in vec2 aAt;
uniform vec2 uSize, uCenter;
uniform float uRpx, uDpr;
uniform vec3 uInk[${INKS}];
uniform vec4 uLook[${LOOKS}];
flat out vec3 vInk;
out float vAcrossPx, vHalfW, vVis;
const int uChart = 3;
const vec2 uPass = vec2(0.0), uFadeZ = vec2(0.0);
float uRib2, uWmax, uThin;
${NDC_GLSL}${RIBBON_WIDTH_GLSL}
void main() {
  mat2 turn = mat2(aTurn.xy, aTurn.zw);
  vec2 p = turn * aPos + aAt, way = turn * aWay, pos = vec2(uCenter.x + uRpx * p.x, uCenter.y - uRpx * p.y);
  float far = aTag.x * 0.65 / uDpr;
  vAcrossPx = 0.0; vHalfW = 4.0; vVis = 1.0 - aTag.x;
  bool isImage = aTurn.x * aTurn.w < aTurn.z * aTurn.y;
  if (aTag.x > 1.5) {
    vec4 look = uLook[int(aTag.w + 0.5)];
    float aaPad;
    uRib2 = look.x; uWmax = look.y; uThin = look.z;
    ribbonWidthAndVis(uRpx, 1.0, vHalfW, aaPad, vVis);
    // (the two corners change places in a mirror image, so that a stretch of the line is halved from its left to its right in every copy, as the strands' strips are: at the tip of a long stone one sees which way)
    far = (isImage ? 3.0 - aTag.x : aTag.x - 3.0) * aaPad;
    vAcrossPx = far;
  }
  pos += far * vec2(way.x, -way.y);
  vInk = uInk[int((isImage ? aTag.z : aTag.y) + 0.5)];
  gl_Position = toNdc(pos, uSize);
}`;
export const FLAT_SHEET_FS = `${GLSL_HEAD}flat in vec3 vInk;
in float vAcrossPx, vHalfW, vVis;
uniform float uDpr;
out vec4 o;
void main() {
  float a = clamp(0.5 - (abs(vAcrossPx) - vHalfW) * uDpr, 0.0, 1.0) * vVis;
  if (a <= 0.002) discard;
  o = vec4(vInk * a, a);
}`;

// ---- the mesh

const apartFrom = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
/** Does the way turn between the one and the other, both of length one? */
const turns = (u, v) => Math.abs(u[0] * v[1] - u[1] * v[0]) > 1e-6 || u[0] * v[0] + u[1] * v[1] < 0;
const wayFrom = (p, q) => { const l = apartFrom(p, q); return [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; };

/**
 * The points that say something of an outline, or of a line that is open: { p, out: the way straight out there, to its right, far: how much farther than beside a straight stretch the edge of a line stands out in a bend }.
 */
function pointsOf(strand, isOpen) {
  const pts = [];
  for (const p of strand) if (!pts.length || apartFrom(p, pts[pts.length - 1]) >= 1e-7) pts.push(p);
  while (!isOpen && pts.length > 2 && apartFrom(pts[0], pts[pts.length - 1]) < 1e-7) pts.pop();
  const n = pts.length, ways = pts.map((p, i) => (isOpen && i === n - 1 ? null : wayFrom(p, pts[(i + 1) % n])));
  const on = (i) => ways[i] || ways[n - 2], back = (i) => (isOpen && i === 0 ? ways[0] : ways[(i + n - 1) % n]), bends = pts.map((_, i) => (isOpen && (i === 0 || i === n - 1)) || turns(back(i), on(i)));
  return pts.flatMap((p, i) => {
    if (!bends[i] && !bends[(i + n - 1) % n] && !bends[(i + 1) % n]) return [];
    const u = back(i), v = on(i), x = u[1] + v[1], y = -u[0] - v[0], l = Math.hypot(x, y), out = l > 1e-5 ? [x / l, y / l] : [v[1], -v[0]];
    return [{ p, out, far: Math.min(1.8, 1 / Math.max(0.35, out[0] * u[1] - out[1] * u[0])) }];
  });
}
/** Does the outline run clockwise? */
const isClockwise = (strand) => strand.reduce((sum, p, i) => { const q = strand[(i + 1) % strand.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0) < 0;
/** Does a line bend? A straight one is its two ends, whatever the zoom. */
const isCurve = (strand) => !strand.open || strand.some((p, i) => i > 1 && turns(wayFrom(strand[i - 2], strand[i - 1]), wayFrom(strand[i - 1], p)));

/** The number that `one` has in the list, where it is put if it was not there. */
const numberIn = (list, one, isSame) => { const i = list.findIndex((q) => isSame(q, one)); return i < 0 ? list.push(one) - 1 : i; };

/** withinOf(strand): how far the pieces of a curve may stand off it; 0: they are as they come. */
function makeSheet(collar, withinOf) {
  const num = [], small = [], index = [], inks = [], looks = [];
  let isWhole = true;
  // (an ink of its feature's, where a strand has none, is not known before the picture: hex null)
  const inkOf = (kind, hex, f) => numberIn(inks, { kind, hex, f: hex ? 0 : f }, (a, b) => a.kind === b.kind && a.hex === b.hex && a.f === b.f);
  const put = (p, way, tag) => { num.push(p[0], p[1], way[0], way[1]); small.push(tag); return small.length - 1; };
  function layPiece(strand, ink, flip) {
    const rim = pointsOf(isClockwise(strand) ? strand.slice().reverse() : strand, false), n = rim.length, first = small.length;
    if (n < 3) return;
    for (const { p, out } of rim) { put(p, out, [0, ink, flip, 0]); put(p, out, [1, ink, flip, 0]); }
    for (const t of cutFill(rim.map(({ p }) => p[0]), rim.map(({ p }) => p[1]))) index.push(first + 2 * t);
    for (let i = 0; i < n; i++) { const a = first + 2 * i, b = first + 2 * ((i + 1) % n); index.push(a, b, b + 1, a, b + 1, a + 1); }
  }
  function layLine(strand, ink, flip, look) {
    const within = withinOf(strand), way = pointsOf(isCurve(strand) ? subdivideE2(strand, within ? { within } : {}).pts : strand, strand.open), n = way.length, first = small.length;
    for (const { p, out, far } of way) for (const side of [2, 4]) put(p, [far * out[0], far * out[1]], [side, ink, flip, look]);
    for (let i = 0; i < (strand.open ? n - 1 : n); i++) { const a = first + 2 * i, b = first + 2 * ((i + 1) % n); index.push(a, a + 1, b, b, a + 1, b + 1); }
  }
  /** One entry's strands by the way that they lie over one another: the pieces, the thin lines, the bold ones, and of each those of one ink and one in a mirror image; and stones by their inks alone, each with its line. */
  function layEntry(entry, f) {
    const parts = new Map();
    let reach = 0;
    for (const s of entry) {
      const kind = ['fill', 'edge', 'plain'].indexOf(s?.look), hex = s?.color || null, flip = s?.flipColor || entry.flipColor || hex;
      if (kind < 0 || s.level !== undefined || s.prev || s.next || entry.cosetColors) { isWhole = false; return null; }
      const name = `${collar.ofNone ? kind : ''} ${hex} ${flip}`, ink = inkOf(s.look, hex, f), other = inkOf(s.look, flip, f);
      const lay = kind ? () => layLine(s, ink, other, numberIn(looks, { look: s.look, rib: s.rib, wmax: s.wmax }, (a, b) => a.look === b.look && a.rib === b.rib && a.wmax === b.wmax)) : () => layPiece(s, ink, other);
      parts.set(name, [...(parts.get(name) || []), lay]);
      for (const p of s) reach = Math.max(reach, Math.hypot(p[0], p[1]));
    }
    const laid = [...parts].sort(([a], [b]) => a[0] - b[0]).map(([, lays]) => { const from = index.length; for (const lay of lays) lay(); return { from, many: index.length - from }; });
    return { reach, laid: entry.apart ? [{ from: laid[0].from, many: index.length - laid[0].from }] : laid };
  }
  const parts = Array.from(collar, (entry, f) => (entry?.length ? layEntry(entry, f) : null));
  if (!isWhole || inks.length > INKS || looks.length > LOOKS || !parts.some(Boolean)) return null;
  const bytes = new ArrayBuffer(small.length * CORNER), floats = new Float32Array(bytes), tags = new Uint8Array(bytes);
  small.forEach((tag, i) => { for (let k = 0; k < 4; k++) floats[5 * i + k] = num[4 * i + k]; tags.set(tag, CORNER * i + 16); });
  return { bytes, index: new (small.length > 65535 ? Uint32Array : Uint16Array)(index), inks, looks, parts };
}

const kept = new WeakMap();
export function flatSheetOf(collar, px = 0) {
  if (!collar?.length || collar.byTile) return null;
  if (!kept.has(collar)) {
    const all = Array.from(collar, (entry) => Array.from(entry || [])).flat(), isIt = !!collar.ofNone || all.some((s) => s?.color);
    kept.set(collar, { isIt, curves: isIt ? all.filter((s) => s && s.look !== 'fill' && isCurve(s)) : [], offs: null, by: new Map() });
  }
  const had = kept.get(collar), step = Math.ceil(Math.log2(px));
  // (a picture that has been brought nearer than it opens: of which curves would one see the pieces that they come in? Those are cut finer, by steps of a doubling, as the strands are: smooth.js, finerKept)
  if (px >= LEAST_ASKED) had.offs ??= had.curves.map((s) => subdivideE2(s, { within: 0 }).off);
  const finer = new Set(px >= LEAST_ASKED ? had.curves.filter((_, i) => had.offs[i] * px > FINE_PX) : []), name = finer.size ? `${step} ${had.curves.map((s) => (finer.has(s) ? 1 : 0)).join('')}` : '';
  if (!had.by.has(name)) had.by.set(name, had.isIt ? makeSheet(collar, (s) => (finer.has(s) ? FINE_PX / 2 ** step : 0)) : null);
  return had.by.get(name);
}
export const isLaidFlat = (collar) => !!flatSheetOf(collar);

// ---- the card

/** The buffer that is bound holds the mesh's corners; or the copies' places, from the one numbered `from` on. */
function layCorners(gl) {
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, CORNER, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, CORNER, 8);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, false, CORNER, 16);
}
function pointPlaces(gl, from) {
  gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 4 * PLACE, 4 * PLACE * from);
  gl.vertexAttribPointer(4, 2, gl.FLOAT, false, 4 * PLACE, 4 * PLACE * from + 16);
}
function layPlaces(gl) {
  pointPlaces(gl, 0);
  for (const at of [3, 4]) { gl.enableVertexAttribArray(at); gl.vertexAttribDivisor(at, 1); }
}

export function createFlatSheets() {
  // (a slider makes another print at every step: the last few are kept)
  const cards = createLruPool(3, free), ink = new Float32Array(3 * INKS), looks = new Float32Array(4 * LOOKS);
  // (three buffers for the places, picture by picture in turn: what the card still draws the one before from is not written over)
  let places = new Float32Array(PLACE * 256), sent = null, room = 0, turn = 0;

  function free({ gl, vao, vbo, ibo }) { safeDel(gl, 'deleteVertexArray', vao); safeDel(gl, 'deleteBuffer', vbo); safeDel(gl, 'deleteBuffer', ibo); }

  function cardOf(gl, sheet) {
    const got = cards.get(sheet);
    if (got) return got;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = createGlBuffer(gl, gl.ARRAY_BUFFER, sheet.bytes, gl.STATIC_DRAW);
    layCorners(gl);
    const ibo = createGlBuffer(gl, gl.ELEMENT_ARRAY_BUFFER, sheet.index, gl.STATIC_DRAW);
    layPlaces(gl);                                         // (from which buffer, each picture says: sendPlaces)
    const card = { gl, vao, vbo, ibo, type: sheet.index.BYTES_PER_ELEMENT === 4 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
    cards.set(sheet, card);
    cards.trim(sheet);
    return card;
  }

  /** The places of the copies in the picture, an entry's side by side, the last entry's first as the strands have them, and in each those of its copies that are mirror images behind the others: how many each entry has, and from which on. */
  function listPlaces({ byF, rimByF, G, W, H, scaleE, zWmax }, { parts, looks }) {
    const runs = [], widest = Math.max(0, ...looks.map((q) => q.wmax || 11));
    let n = 0;
    for (let f = parts.length - 1; f >= 0; f--) {
      if (!parts[f]) continue;
      // (as far out as its strands go, with the widest line and the soft edges: the rule that the strands go by, packStrandInstances)
      const from = n, pad = scaleE * parts[f].reach + widest * zWmax + 4, lists = [byF?.[f], rimByF?.[f]];
      for (const isImage of [false, true]) for (const list of lists) for (const { T } of list || []) {
        if (T[0] * T[4] - T[1] * T[3] < 0 !== isImage) continue;
        const x = G.cx + scaleE * T[2], y = G.cy - scaleE * T[5];
        if (x + pad < 0 || x - pad > W || y + pad < 0 || y - pad > H) continue;
        if (places.length < PLACE * (n + 1)) { const more = new Float32Array(2 * places.length); more.set(places); places = more; }
        places.set([T[0], T[3], T[1], T[4], T[2], T[5]], PLACE * n++);
      }
      if (n > from) runs.push({ laid: parts[f].laid, from, many: n - from });
    }
    return { n, runs };
  }

  /** The first n of the places, sent to the card in one go. The buffer that has them stays bound. */
  function sendPlaces(gl, n) {
    sent ||= [0, 1, 2].map(() => gl.createBuffer());
    if (room < n) { room = places.length / PLACE; for (const vbo of sent) { gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, 4 * PLACE * room, gl.DYNAMIC_DRAW); } }
    gl.bindBuffer(gl.ARRAY_BUFFER, sent[(turn = (turn + 1) % 3)]);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, places.subarray(0, PLACE * n));
  }

  function draw(ctx, frame) {
    const { isEuclid, noLines, collar, colors, litBands, sharpLinear, edgeRgb, ribbon, zWmax, nearer, fboDpr, scaleE } = frame, sheet = isEuclid && !noLines && !litBands?.size && ctx.flatSheetP ? flatSheetOf(collar, nearer * fboDpr * scaleE) : null;
    if (!sheet) return false;
    const { gl, flatSheetP } = ctx, card = cardOf(gl, sheet), { n, runs } = listPlaces(frame, sheet);
    if (!n) return true;
    bindChartProgram(ctx, frame, flatSheetP, card.vao);
    sheet.inks.forEach(({ kind, hex, f }, i) => { const rgb = parseHexRgb(hex || colorAt(colors, f)); ink.set(toColor3(kind === 'edge' ? rimRgb(rgb, edgeRgb) : rgb, sharpLinear), 3 * i); });
    gl.uniform3fv(flatSheetP.u.uInk, ink);
    // (a thin line is 0.8 px wide at the least and pales below that, a cut half a px: RIBBON_WIDTH_GLSL, uThin)
    sheet.looks.forEach((q, i) => looks.set([2 * (q.rib || ribbon), ctx.ribbonWmax(q, zWmax), q.look === 'edge' ? 3 : 0, 0], 4 * i));
    gl.uniform4fv(flatSheetP.u.uLook, looks);
    sendPlaces(gl, n);
    for (const { laid, from, many } of runs) {
      pointPlaces(gl, from);
      for (const part of laid) gl.drawElementsInstanced(gl.TRIANGLES, part.many, card.type, part.from * sheet.index.BYTES_PER_ELEMENT, many);
    }
    return true;
  }

  /** The corners that the program reads, three of nothing and one place, for its first draw (first-draw.js): draw(vao). They are gone after it. */
  function withCorners(gl, draw) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = createGlBuffer(gl, gl.ARRAY_BUFFER, new ArrayBuffer(3 * CORNER), gl.STATIC_DRAW);
    layCorners(gl);
    const at = createGlBuffer(gl, gl.ARRAY_BUFFER, new Float32Array([1, 0, 0, 1, 0, 0]), gl.STATIC_DRAW);
    layPlaces(gl);
    gl.bindVertexArray(null);
    draw(vao);
    free({ gl, vao, vbo, ibo: at });
  }

  return { draw, withCorners, forget() { cards.clear(); sent = null; room = 0; } };
}
