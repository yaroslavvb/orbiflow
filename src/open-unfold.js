// open-unfold.js — the page's own figure as Unfold opens it, for the pass that draws a surface in its print (gl3-printed.js). Pure: no DOM, no GL.
//
// open-shape.js has what a surface's opening is made of, whatever it is looked at from: that is made once, in steps, when the figure has come up, and kept for the
// last few surfaces. Here it is set before the Pattern's view: which copy of the tile it opens as, how it is turned in the picture, how the picture's eye goes back as
// the copies come, and to the Pattern's own view at the end.
//
//   makeOpen(model, pole, behind)      in steps (in-steps.js): all that takes long. pole: on a hyperbolic surface, which disc it opens into (disc-pole.js): 1 Poincaré's, 0 Klein's. behind: the eye looks at it from behind, and there
//                                      it is cut: what was its front is whole then, and the middle of the tile. (A plate and a hat are one leaf, and have the one opening)
//   makeSome(model, ms, pole, behind)  so many ms of it, for the surface as it is now -> is there more to make
//   openOf(model, pole, behind)        what was made; null where the surface has none; undefined while it is not made
//   openShape(model, w, same, pole, hand, behind)  the shape for the printed pass, of the closed one `w` (printed-unfold.js), or null. hand: what a hand has done with it since it lay flat (open-hand.js), or null. same: is the pattern the same in every copy of the
//        tile (torus-print.js, alike)? true, false, or asked of each motion that carries one to another. As those of printed-unfold.js, and
//        alike     the answer, for all the copies
//        pole      the disc it opens into
//        opens     it opens in its own figure's place: centre, out (gl3-printed.js, `sizeOf`)
//        near      from a place of the tile to where it lies in the pattern as that is looked at; seenIn(cell): to where it lies in the picture that the cell tells of
//        goes      the same as near but for what a hand has done: there the eye's own way over the copies ends
//        tall      how far the open tile goes down and up from its middle in the picture (printed-unfold.js, clearOf)
//        from, wide, reach   where a picture of the tile alone is seen from, and how far the tile reaches in it; broad: and in the disc it opens into
//        side      1 the front of its triangles is the figure's outside, 2 its inside; faces: on a surface with one side, which of them are outside as it is shut (open-faces.js);   turns: copies of it come over a mirror, or slid along one, and show the other
//        closed    the closed shape; leans: the whole figure turns in space to face the eye
//        rails     the mirrors' rails that go with it (open-rims.js), `thick` of the figure's own world, and the line where the sheet passes through itself: crossing (open-crossing.js),
//                  which is found when all else is made
//        edges, uv its border's stretches and where its points lie in the flat picture (open-edges.js); runsOut: the tile itself goes out to the rim
//        whole(mid)  on a hyperbolic surface, the copies that the picture shows at the end, whose middle is not the tile's (open-copies.js, about). mid: the place that the pane has in its middle, if not that
//        shut      { closed, unit }: where its points are when it is shut, in the mesh's own units times `unit` (gl3-printed.js, sheetOnScreen)
//        partsOf   a rule's parts of the mesh (skin-print.js, skinParts), kept; partsIn: the same in steps
//        landed    in the disc: the copies that have come to rest, as one mesh (open-landed.js)
//        beyond(mid)   what lies beyond the waists of its funnels, where no copy comes, as a mesh of the disc (open-beyond.js); null where it has none. mid: as for `whole`
//        aside(tile, camera, side)   on a ball, how far what is open lies from the pane's middle, an angle (open-wall.js, asideOf)

import { I3, PLANES, apply, det, mul, onto, partWay } from './three-planes.js';
import { openMesh, openParts, paperAxes, paperOf } from './open-shape.js';
import { createRails } from './open-rims.js';
import { MOMENTS, SOON, crossingOf } from './open-crossing.js';
import { landedOf } from './open-landed.js';
import { beyondOf, edgesPast, waistsOf } from './open-beyond.js';
import { exactOf } from './open-exact.js';
import { isPainted, placesOf, sheetKeyOf } from './skin-sheet.js';
import { LANDS, TURN_COST, discView, groundOf, nearestCopy, nearestFlat, printedUnfold, turnIn } from './printed-unfold.js';
import { figureOf, giveFigure, isDiscShape, printedShape } from './printed-shapes.js';
import { shapeKey } from './hyp-pieces.js';
import { partsInSteps, wornRule } from './skin-print.js';
import { axesOf, fromAxes, qconj, qmul, qpow, viewOf } from './turn.js';
import { HOME_EYE } from './round-plate.js';
import { createRest, keep, whole } from './in-steps.js';
import { nowMs } from './browser.js';
import { cloneState } from './tree.js';
import { refreshView } from './model.js';
import { wrapPi } from './gl-math.js';
import { ORIGIN, rot, tidyHigh, unitPt } from './hyp.js';
import { seenFar } from './disc-pole.js';
import { COPIES_S, SETS_OFF, flatCamera, flatCopies, secondsOf, setOff, slidAway } from './open-flat.js';
import { smooth as ease } from './vendor/zipper/geo/vec.js';
import { ALL_OUT } from './vendor/folding/journey.js';
import { asideOf } from './open-wall.js';

/** The copies come so far out: in the disc, all but the last pixels of it, which the pattern itself fills (groundOf); in the plane, open-flat.js. (In Klein's disc the tiles by the rim are thin slivers along it: out to 0.998 of it there are a quarter as many as to 0.985 of Poincaré's) */
const farIn = (pole) => (pole ? 2 * Math.atanh(0.985) : Math.atanh(0.998));
/** A copy lies on the plane while its middle's three numbers agree to such a part of them; the places asked (sideBySide), how far out on the disc's radius, and how many of them may lie on no copy or on two. */
const ASTRAY = 1e-3, ASKED = 120, SEEN = 0.94, ODD = 0.06;
/** So far may the pane's middle go before what lies beyond the waists is told anew: it is round as it is seen from there. */
const STILL = 0.25;
/** Of the motions onto the tile's neighbours, so many are tried for the copy that has least to go (printed-unfold.js, nearestCopy). */
const MOST = 40;

/**
 * Do the copies of an open tile lie side by side, as those of a pattern do? A cut of his whose Length and Twist have been pulled far draws the sheet that the closed shape is made of out in the pattern,
 * ten and more from its middle, where a number has no digit left: three and four copies lay on one another there, and some on no plane at all (ooo cut about a and b, half a turn round). Such a tile does
 * not open here: the sheet of paper does (unfoldview.js). Where no middle of a copy lies nearer to another's than the tile's own middle lies to its border, they do; else the places of the disc that one
 * sees are asked, some of them by lot, on how many copies each lies: by the disc's rim two may lie on one another and nobody sees it.
 */
function* sideBySide({ plane, ring, reach }, copies, rest) {
  const N = copies.count, mid = new Float64Array(3 * N), back = [], least = Math.min(...ring.map((p, i) => lowestOn(p, ring[(i + 1) % ring.length])));
  let sure = true;
  for (let i = 0; i < N; i++) {
    const g = copies.at(i, 1), x = g[2], y = g[5], z = g[8];
    if (!(z > 0.999 && Math.abs(z * z - x * x - y * y - 1) < ASTRAY * z * z)) return false;
    let twice = false;
    for (let j = 0; j < 3 * i; j += 3) { const c = z * mid[j + 2] - x * mid[j] - y * mid[j + 1]; if (!(c > least)) { sure = false; twice ||= c < 1 + Math.max(1e-6, 1e-11 * z * z); } }
    mid[3 * i] = x; mid[3 * i + 1] = y; mid[3 * i + 2] = z;
    if (!twice) back.push([x, y, z, plane.inv(g)]);
    if (!(i & 63)) yield* rest();
  }
  if (sure) return true;
  let odd = 0;
  for (let k = 1; k <= ASKED; k++) {
    // (evenly over the disc as it is seen, by the golden angle)
    const r = 2 * Math.atanh(SEEN * Math.sqrt((k - 0.5) / ASKED)), a = 2.399963 * k, p = [Math.sinh(r) * Math.cos(a), Math.sinh(r) * Math.sin(a), Math.cosh(r)], far = Math.cosh(reach + 1e-6);
    let on = 0;
    for (const [x, y, z, h] of back) if (z * p[2] - x * p[0] - y * p[1] < far && within(ring, apply(h, p))) on++;
    if (on !== 1) odd++;
    yield* rest();
  }
  return odd <= ODD * ASKED;
}
/** The cosine (cosh) of how near the way from p to q comes to the middle: a mirror may run on for nine units between two points of a border. */
function lowestOn(p, q) {
  const c = p[2] * q[2] - p[0] * q[0] - p[1] * q[1];
  return c > 1 + 1e-9 && q[2] < c * p[2] && p[2] < c * q[2] ? Math.sqrt((2 * c * p[2] * q[2] - p[2] ** 2 - q[2] ** 2) / (c * c - 1)) : Math.min(p[2], q[2]);
}
/** Is the place p inside the border, a ring of places? */
function within(ring, [x, y, z]) {
  let is = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j], ay = a[1] / a[2] - y / z, by = b[1] / b[2] - y / z;
    if ((ay > 0) !== (by > 0) && x / z < a[0] / a[2] + ((b[0] / b[2] - a[0] / a[2]) * ay) / (ay - by)) is = !is;
  }
  return is;
}

/** All of a surface that its opening depends on, in a word: not where the page stands on it, nor where it is looked at from. (One that he has cut has a figure that says it: body-figure.js) */
const formOf = (m, pole = 1, behind = false) => (figureOf(m)?.formOf(m) ?? `${m.kind}|${sheetKeyOf(m)}|${m.kind === 'H' ? shapeKey(m.st) : m.kind === 'E' ? `${m.st.len}|${m.st.tw || 0}` : ''}`) + (m.kind === 'H' && pole !== 1 ? '|klein' : '') + (behind ? '|behind' : '');
const opened = new Map();

/** Three places of the figure to know its frame by again: one near the middle, and two about it. */
function spotsOf(plane, places) {
  const at = (i) => [places[3 * i], places[3 * i + 1], places[3 * i + 2]], O = [0, 0, 1], n = places.length / 3, step = Math.max(1, Math.floor(n / 600));
  let a = 0, b = 0, c = 0, low = Infinity, far = -1, wide = -1;
  for (let i = 0; i < n; i += step) { const d = plane.dist(O, at(i)); if (d < low) { low = d; a = i; } }
  for (let i = 0; i < n; i += step) { const d = plane.dist(at(a), at(i)); if (d < 2.5 && d > far) { far = d; b = i; } }
  const line = plane.line(at(a), at(b));
  for (let i = 0; i < n; i += step) { const d = Math.abs(plane.off(at(i), line)); if (plane.dist(at(a), at(i)) < 2.5 && d > wide) { wide = d; c = i; } }
  return { a, b, c, at: [at(a), at(b), at(c)] };
}
/** The motion from the frame that the figure's places were told in when the opening was made to the one they are told in now: another where the page stands on another pair of pants. */
function movedTo(o, places) {
  if (o.moved?.places === places) return o.moved.M;
  const { a, b, c, at } = o.spots, now = [a, b, c].map((i) => [places[3 * i], places[3 * i + 1], places[3 * i + 2]]);
  let M = null, least = 1e-4;
  for (const side of [1, -1]) {
    const g = onto(o.plane, now[0], now[1], at[0], at[1], side), off = o.plane.dist(o.plane.unit(apply(g, at[2])), now[2]);
    if (off < least) { least = off; M = g; }
  }
  o.moved = { places, M };
  return M;
}

/** The copies of the open tile, and how much larger than at the end it is drawn while they come. */
function* copiesOf(o) {
  const { plane, size, pole } = o;
  if (!plane.kappa) return yield* flatCopies(o);
  // (on the sphere they are all that there are, and the globe comes to its own size with them)
  const round = plane.kappa < 0, c = yield* o.copiesTo(round ? 2 * Math.PI : farIn(pole)), seen = (far) => (round ? Math.sin(Math.min(far, Math.PI / 2)) : seenFar(far, pole));
  return { count: c.count, capped: c.capped, steps: c.steps, depth: c.depth, at: c.at, landed: c.landed, came: c.came, cover: c.cover, far: c.far, begun: c.begun, ring: c.ring, about: c.about, net: c.net, grown: drawnBack(Math.log(size), c.steps.map(({ t0, t1, far }, k) => [k ? t0 + 0.8 * (t1 - t0) : t1, Math.log(0.93 / seen(far))])), seconds: secondsOf(c.takes, LANDS[plane.kappa], size) };
}
/**
 * So many seconds longer that way is than the copies' share leaves it, where the tile's middle has `far` to go in the hyperbolic plane: no faster than the eye can follow, a second for each
 * unit of it. seconds: those of the copies (journey.js, journeyLayout: `more`)
 */
export const longerBy = (far, seconds = COPIES_S) => Math.max(0, Math.min(1.4, far - (1 - SETS_OFF) * seconds));
/**
 * How many times nearer than at the end the picture is, from `begin` (its logarithm) at the tile alone: by the time that the copies of each step come it is to hold them ([the share of the
 * way, the logarithm that does]). In one even pull: each moment has the mean of what those about it ask.
 */
function drawnBack(begin, steps) {
  const N = 128, ask = new Float64Array(N + 1), by = new Float64Array(N + 1), wide = 14, asked = [[0, begin]];
  steps.forEach(([t, l], k) => asked.push([t, k === steps.length - 1 ? 0 : Math.min(asked[k][1], Math.max(0, l))]));
  asked.push([1 + 1e-6, 0]);
  for (let i = 0, k = 0; i <= N; i++) {
    while (i / N > asked[k + 1][0]) k++;
    const [[t0, l0], [t1, l1]] = asked.slice(k, k + 2);
    ask[i] = l0 + ((l1 - l0) * (i / N - t0)) / (t1 - t0);
  }
  // (past its ends the way goes on as it came, turned about them)
  const at = (i) => (i < 0 ? 2 * ask[0] - ask[-i] : i > N ? 2 * ask[N] - ask[2 * N - i] : ask[i]);
  for (let i = 0; i <= N; i++) { let s = 0, w = 0; for (let j = -wide; j <= wide; j++) { const h = 1 + wide - Math.abs(j); s += h * at(i + j); w += h; } by[i] = s / w; }
  return (t) => { const x = Math.max(0, Math.min(1, t)) * N, i = Math.min(N - 1, Math.floor(x)); return Math.exp(by[i] + (x - i) * (by[i + 1] - by[i])); };
}

/** So much of the picture's half height, as the pass has it (gl3-printed.js, sizeOf), the open tile may take on its way; the share of a unit by which what stands one before the figure's middle is nearer the eye. */
const ROOM = 0.96, NEARER = 0.94 * Math.tan(0.25);
/**
 * A petal that turns up comes nearer the eye and is the larger for it: drawn as the tile's size asks, it would go over the picture's edge on its way. How much smaller each moment of
 * the opening is to be drawn, so that it does not. (Reckoned from the home eye, for a picture that is as high as the figure is wide; and so for the back as well. Seen from behind, no opening of the catalog goes farther out with it than 0.95 of the picture)
 * at(t, pos, every): its points on the way, n of them, or every so many; unit: of what one is told in, in the mesh's own; shut: how large that is in the picture while the figure is closed
 */
export function* trimOf({ n, at, unit, shut: begins }, start, rest) {
  const N = 16, by = new Float64Array(N + 1).fill(1), home = viewOf(HOME_EYE.az, HOME_EYE.el), E = axesOf(home), from = start ?? home, much = Math.log(begins);
  // (some three thousand of its points tell it)
  const pos = new Float32Array(3 * n), every = Math.max(1, Math.floor(n / 3000));
  let shut = 0;
  for (let i = N; i > 0; i--) {
    at(i / N, pos, every);
    const t = i / N, align = ease(start ? (1 - t) / 0.6 : 1 - t / 0.85), A = axesOf(qmul(qpow(qmul(home, qconj(from)), align), from)), s = Math.exp(much * (1 - ease(1 - t))), flat = ease(1 - t / 0.24);
    const M = [E.r, E.u, E.e].flatMap((v) => [A.r, A.u, A.e].map((a) => (v[0] * a[0] + v[1] * a[1] + v[2] * a[2]) / unit));
    let far = 0;
    for (let k = 0; k < pos.length; k += 3 * every) {
      const p = pos[k], q = pos[k + 1], r = pos[k + 2], x = M[0] * p + M[1] * q + M[2] * r, y = M[3] * p + M[4] * q + M[5] * r, z = M[6] * p + M[7] * q + M[8] * r, w = (1 - flat) * (1 - NEARER * s * z) + flat, l = (1 - flat) * s + flat;
      far = Math.max(far, (l * Math.hypot(x, y)) / w);
    }
    if (i === N) shut = far;
    by[i] = Math.min(1, (ROOM + Math.max(0, shut - ROOM) * ease(t)) / far);
    yield* rest();
  }
  const low = by.map((v, i) => Math.min(v, by[Math.max(0, i - 1)], by[Math.min(N, i + 1)])), mild = low.map((v, i) => (i && i < N ? (low[i - 1] + 2 * v + low[i + 1]) / 4 : 1));
  if (mild.every((v) => v > 0.995)) return null;
  return (t) => { const x = Math.max(0, Math.min(1, t)) * N, i = Math.min(N - 1, Math.floor(x)); return mild[i] + ease(x - i) * (mild[i + 1] - mild[i]); };
}

/** The lines along which the closed figure passes through itself, where its mesh has them now. */
function seamsOf({ pinch, turn3: Q, unit }) {
  return (pinch || []).map((line) => ({ closed: false, points: line.map((p) => (Q ? [0, 1, 2].map((i) => Q[3 * i] * p[0] + Q[3 * i + 1] * p[1] + Q[3 * i + 2] * p[2]) : p).map((v) => v / unit)) }));
}

/** The globe's own: seen with the tile's middle on top, turned as V turns it, and the share s of the way from there to V. */
function globeView(V, s) {
  if (s >= 1) return V;
  const plane = PLANES[-1], turn = rot(turnOn(V));
  return s <= 0 ? turn : mul(partWay(plane, plane.inv(plane.toOrigin([V[2], V[5], V[8]])))(s), turn);
}
/** How V turns the globe about its top, when what it tilts it is taken off. */
const turnOn = (V) => { const R = mul(PLANES[-1].toOrigin([V[2], V[5], V[8]]), V); return Math.atan2(R[3], R[0]); };
/** The copy of the tile that has least to go on the globe (printed-unfold.js, nearestCopy): of all that turn nothing over. */
function nearestOn(V, turns, stand) {
  let best = V, least = Infinity;
  for (const g of turns) { const M = mul(V, g), c = Math.acos(Math.max(-1, Math.min(1, M[8]))) + TURN_COST * Math.abs(wrapPi(turnOn(M) - stand)); if (c < least - 1e-6) { least = c; best = M; } }
  return best;
}

/** Does the stage open this surface's drawing? The page's own figure in its print, and the bodies of the printed drawings that are a front and a back. */
export const opensOnStage = (id) => isPainted(id) || isDiscShape(id);

export function* makeOpen(model, pole = 1, behind = false) {
  if (!model || !model.st) return;
  const id = printedShape(model), figure = figureOf(model);
  if (!opensOnStage(id) || (!figure && isPainted(id) && !(yield* placesOf(model)))) return;
  const form = formOf(model, pole, behind);
  if (opened.has(form)) return;
  if (!behind) { keep(opened, form, yield* openFrom(model, figure, pole, false)); return; }
  // (a plate and a hat are one leaf, and keep the cut that their sheet has, from wherever one looks at them. So its front is asked for first; and by that it is known how upright the picture ends: torus-print.js, toMiddle)
  yield* makeOpen(model, pole);
  const plain = formOf(model, pole), front = openOf(model, pole) ?? null, back = front?.petals ? yield* openFrom(model, figure, pole, true) : null;
  // (so the front is kept for as long as this one is, though the oldest of the few goes first. One surface seen from both sides has four of the six, and of ooo the front was gone once three others had been opened: from behind it ended upside down then)
  opened.delete(plain);
  keep(opened, form, back ?? front); keep(opened, plain, front);
}
/** -> what is made of it; null where it does not open so */
function* openFrom(model, figure, pole, behind) {
  const rest = createRest(), w = figure ? yield* figure.whole(model) : printedUnfold(model);
  yield* rest();
  // (the sheet is cut once for both discs, where the places it was cut by are still the figure's. One that he has slid far may have more points when it is opened than it is known by: body-open.js)
  const told = w && (figure?.record(model) ?? w).mesh.at(1).places, other = opened.get(formOf(model, 1 - pole, behind)), sheet = told && other?.told === told ? other.sheet : null;
  const o = w ? yield* openParts(paperOf(w, behind), { pole: model.kind === 'H' ? pole : 1, sheet, rest, exact: model.kind === 'H' ? exactOf(model, w.home) : null }) : null;
  if (!o || (behind && !o.petals)) return null;
  const { plane } = o, O = [0, 0, 1], near = (g) => plane.dist(O, plane.unit(apply(g, O)));
  // (the motions that turn nothing over: the ways across its sides, and two that do one after the other)
  const over = o.ways.filter((q) => det(q.g) < 0).sort((a, b) => near(a.g) - near(b.g)), steps = o.ways.filter((q) => det(q.g) > 0).map((q) => q.g);
  for (const a of over) for (const b of over) steps.push(mul(a.g, b.g));
  const far = steps.map((g) => [near(g), g]).filter(([d, g]) => d > 1e-6 || Math.abs(g[1] - g[3]) > 1e-6).sort((a, b) => a[0] - b[0]).slice(0, MOST).map(([, g]) => g);
  const { turn3: Q } = o, A = paperAxes(behind), axes = [0, 1, 2].map((r) => [0, 1, 2].map((d) => (Q ? Q[3 * r] * A.r[d] + Q[3 * r + 1] * A.u[d] + Q[3 * r + 2] * A.e[d] : [A.r, A.u, A.e][r][d])));
  yield* rest();
  // (a drawing's body says itself how it stands: printed-unfold.js, `stand`)
  const made = { ...o, behind, told, shut: { closed: o.closed, unit: o.unit }, get flat() { return o.flat; }, fine: () => o.fine(), copiesTo: o.copiesTo, steps: far, turnOver: over.length ? over[0].g : null, start: w.radius ? fromAxes(...axes) : null, spots: spotsOf(plane, told), mesh: openMesh(o), pinched: seamsOf(o), worn: null };
  made.rails = createRails(o.rims, made.pinched);
  // (the waists of its funnels: beyond them the edges go when the bells do)
  made.waists = waistsOf(model, mul(w.home, o.into));
  made.edges = edgesPast(made.waists, o.edges, o.places);
  yield* rest();
  made.trim = yield* trimOf({ n: o.n, at: (t, pos, every) => o.unbend.at(ease(1 - t), pos, every), unit: o.unit, shut: o.unit / 1.048 }, made.start, rest);
  made.copies = yield* copiesOf(o);
  if (plane.kappa > 0 && !(yield* sideBySide(o, made.copies, rest))) return null;
  // (on the globe and in the plane all the copies that are planned are tried for the one that has least to go. By single steps across a side and back the tile of 22× came to lie below the picture's edge:
  // onto a nearer copy that is not turned round there are four half turns to do)
  const all = Array.from({ length: made.copies.count }, (_, i) => made.copies.at(i, 1)).filter((g) => det(g) > 0);
  if (plane.kappa <= 0) made.steps = all;
  made.nearBy = all;
  yield* rest();
  o.flat;
  yield* rest();
  o.fine();
  yield* rest();
  if (plane.kappa > 0) made.landed = yield* landedOf(o.flat, made.copies, rest, { uv: made.edges.uv ?? o.uv, sides: made.edges.flat });
  // (the figure as it stands, and its first picture on the way: the normals are reckoned the first time here, and not in a frame)
  made.mesh.at(1);
  return made;
}

export const openOf = (model, pole = 1, behind = false) => (model && model.st ? opened.get(formOf(model, pole, behind)) : null);

/** The frame that the opening's places are told in, from the pattern's home; null where the figure is not to be known again. */
function homeOf(o, { st }, w) {
  const moved = movedTo(o, w.mesh.at(1).places), home = moved && mul(mul(w.home, moved), o.into);
  // Where the page looks at the pattern from behind it is told as another tile, which has a mirror between the two: the sheet itself cannot be drawn as its mirror image.
  return !home || det(st.view) * det(home) >= 0 ? home : o.turnOver && mul(home, o.turnOver);
}

/** The parts of the mesh for a rule (skin-print.js), of the last one asked for: up to 20 ms of work on a large surface, so they are made ahead, with the opening. */
function* wear(o, rule, home, rest) {
  if (o.worn?.rule !== rule || o.worn.home.some((v, i) => Math.abs(v - home[i]) > 1e-9)) o.worn = { rule, home, made: yield* partsInSteps(rule, o, home, rest) };
  return o.worn.made;
}
const partsOf = (o, rule, home) => whole(wear(o, rule, home, function* () {}));

/** All that the first picture of an opening needs. */
function* makeReady(model, rule, pole, behind) {
  yield* makeOpen(model, pole, behind);
  const o = rule && openOf(model, pole, behind), w = o && (figureOf(model)?.record(model) ?? printedUnfold(model)), home = w && homeOf(o, model, w);
  if (home) yield* wear(o, rule, home, createRest());
  // (what lies beyond its waists, as the page stands on the surface now: a slide tells it anew)
  const open = openOf(model, pole, behind);
  if (open?.waists.length) { openShape(model, figureOf(model)?.record(model) ?? printedUnfold(model), true, pole, null, behind)?.beyond(null); yield; }
  // (the red line where the sheet passes through itself, last: the surface can open without)
  const made = openOf(model, pole, behind);
  if (made && made.crossing === undefined) {
    const crossing = yield* crossingOf(made.mesh, made.pinched, createRest(), made.unbend.arms ? SOON : MOMENTS);
    made.crossing = crossing;
    if (crossing) made.rails = createRails(made.rims, crossing.lines);
  }
}

/**
 * The view as a true motion. An address past 16 times tells it in a few digits, and by one that is a hundred-thousandth off no side of the tile was found on the pattern again: of 40 such links of 3333 five opened the sheet of paper in its place, of 14
 * of ooo ten. (Until Sun 27 Dec 2026. The page's own view stays as it was told until something moves it: so the address is told in the same words again.)
 */
function standTrue(model) {
  const { st } = model, V = tidyHigh(st.view);
  if (V.every((v, i) => Math.abs(v - st.view[i]) <= 1e-9 * Math.max(1, Math.abs(v)))) return;
  st.view = V;
  refreshView(model);
}

let under = null;
/**
 * So much of a surface's opening as can be made in so many ms: is there more of it to make? It is made for the surface as it is now (a hand or Play may move the
 * page's own between two steps), and begun anew where that has become another one, or wears another rule.
 */
export function makeSome(model, ms, pole = 1, behind = false) {
  if (!model || !model.st) return false;
  const form = formOf(model, pole, behind), rule = wornRule(model), till = nowMs() + ms, had = opened.get(form);
  // (What is made stays made. The page asks for the disc in use and then for the other one, in one breath, and until Thu 24 Dec 2026 each of the two questions threw away what the other had begun:
  // with Unfold standing open on a hyperbolic surface the page was at work without end, and the other disc never came to be made)
  if (under?.form !== form && had !== undefined && (!had || (had.crossing !== undefined && (!rule || had.worn?.rule === rule)))) return false;
  if (under?.form !== form || under.rule !== rule) {
    const own = { ...model, st: model.kind === 'H' ? cloneState(model.st) : { ...model.st } }, figure = figureOf(model);
    if (figure) giveFigure(own, figure);
    if (model.kind === 'H' && !model.st.elementary) standTrue(own);
    under = { form, rule, steps: makeReady(own, rule, pole, behind) };
  }
  try { do if (under.steps.next().done) return false; while (nowMs() < till); } catch (e) {
    // (at the ends of a Length's slider the numbers give out. Then the surface has no opening of its own, and the sheet of paper opens)
    under = null;
    keep(opened, form, null);
    if (typeof console !== 'undefined') console.error('Unfold: the opening of ' + form, e);
    return false;
  }
  return true;
}

/** From the plane that a picture is of to the picture itself, as its cell (torus-print.js) tells it: the disc is its own, and the ball for a figure that opens (gl3-printed.js, sampleAt). A closed one reads the ball's picture as it stands. */
export function pictureOf(cell, shut = false) {
  if (shut && cell?.ball) return pictureOf({ ...cell, ball: false, k: 0.47 * cell.lens });
  if (cell?.k) { const { k, sides: [across, down] = [1, 1], aside: [x, y] = [0, 0] } = cell; return [k / across, 0, 0.5 + x, 0, -k / down, 0.5 + y, 0, 0, 1]; }
  if (!cell?.inverse) return I3;
  const [a, b, c, d] = cell.inverse;
  return [a, -c, 0.5, b, -d, 0.5, 0, 0, 1];
}

/** How far the open tile goes down from its middle in the picture, turned as it lies there, and how far up: of half the picture. For the strip of keys to hide none of it (printed-unfold.js, clearOf). */
function tallOf(o, turn) {
  if (!o.rimAt) { const { pos } = o.mesh.at(0), ends = o.edges.opening.ends; o.rimAt = Float32Array.from({ length: 2 * ends.length }, (_, k) => pos[3 * ends[k >> 1] + (k & 1)]); }
  if (o.tall?.turn === turn) return o.tall.of;
  const c = Math.cos(turn), s = Math.sin(turn), at = o.rimAt;
  let low = 0, high = 0;
  for (let i = 0; i < at.length; i += 2) { const y = s * at[i] + c * at[i + 1]; if (y < low) low = y; if (y > high) high = y; }
  o.tall = { turn, of: [-low, high] };
  return o.tall.of;
}

/** What lies beyond the waists of its funnels, of the tile and of all its copies about the pane's middle: round as it is seen from the tile's own middle, from the pane's, and on the way from the one to the other. */
function beyondAt(o, mid) {
  if (o.waists.length && !(o.bare && o.plane.dist(o.bare.mid, mid) < STILL)) o.bare = { mid, mesh: beyondOf(o.waists, o.left ? o.copies : o.copies.about(mid), [ORIGIN, unitPt([mid[0], mid[1], mid[2] + 1]), mid]) };
  return o.bare?.mesh ?? null;
}

export function openShape(model, w, same = true, pole = 1, hand = null, behind = false) {
  const o = openOf(model, pole, behind);
  if (!o || !w) return null;
  const { st } = model, H = o.plane.kappa > 0, S = o.plane.kappa < 0, own = homeOf(o, model, w);
  if (!own) return null;
  // (the tile is carried onto the copy that has least to go. Where every copy has a print of its own it stays the one that it is. And a weave whose bands have other colours in some, which is asked of the motion between two, it has as the copy
  // has it that it comes to lie on: `home`. While it had to look for one with its own colours, the tile of 532 went a quarter round the globe)
  const back = o.plane.inv(own), asks = typeof same === 'function', one = o.ways.every(({ g }) => (asks ? same(mul(mul(own, g), back)) : same)), steps = one || asks ? o.steps : [];
  // (goes: how the tile lies in the pattern where the eye's own way ends. Where a hand has moved the picture on that way, that is the pattern as it stood before the hand: open-hand.js)
  const V = mul(st.view, own), { centre = [0, 0, 0], radius = 1, ends } = w, stand = (o.behind ? -1 : 1) * (w.stand ?? 0), goes = hand ? hand.goes : H ? nearestCopy(V, steps, stand, one ? o.nearBy : steps) : S ? nearestOn(V, steps, stand) : nearestFlat(V, steps, [0, 0], 0), turn = H ? turnIn(goes) : S ? turnOn(goes) : Math.atan2(goes[3], goes[0]);
  const near = hand ? mul(hand.by, goes) : goes;
  // (home: the tile's own place in the pattern with the view taken off. Where another picture lies on every copy, that is the copy which is open: after a hand the page may stand on another one)
  const home = (hand || asks) && !one ? mul(o.plane.inv(st.view), near) : own, from = home === own ? back : o.plane.inv(home);
  const shape = {
    id: w.id, kappa: w.kappa, pole: o.pole, opens: true, side: o.outward ? 1 : 2, faces: o.faces, closed: w, mesh: o.mesh, start: o.start, stand, behind: o.behind, petals: o.petals, centre, out: radius * o.unit, trim: o.trim, leans: !!o.turn3, turn, home, near, goes, alike: () => one,
    flat: o.flat, fine: o.fine(), copies: o.copies, ends, fades: !!o.left, runsOut: !!o.left, rails: o.rails, crossing: o.crossing, edges: o.edges, comma: o.comma, turns: !!o.turnOver, uv: o.uv, tri: o.tri, shut: o.shut, partsOf: (rule) => partsOf(o, rule, home), partsIn: (rule) => wear(o, rule, home, createRest()),
    from, wide: o.wide, broad: o.broad, reach: o.reach, tall: tallOf(o, turn), seenIn: (cell) => mul(pictureOf(cell), cell?.own ? I3 : cell?.seen ?? near),
  };
  /** The place of the plane that lies in the pane's middle: where he has the picture, `mid` of the disc; else the disc's own middle. */
  const paneMiddle = (mid) => (mid ? apply(o.plane.inv(near), mid) : [-near[6], -near[7], near[8]]);
  if (H) return { ...shape, view: near, whole: (mid) => (o.left ? o.copies : o.copies.about(paneMiddle(mid))), net: (mid) => (o.left ? null : o.copies.net(paneMiddle(mid))), camera: (tile) => discView(goes, setOff(tile, o.copies.seconds, longerBy(Math.acosh(Math.max(1, goes[8])), o.copies.seconds))), ground: (made) => groundOf(o.copies, made), landed: o.landed, beyond: (mid) => beyondAt(o, paneMiddle(mid)) };
  if (S) return { ...shape, view: near, camera: (tile) => globeView(goes, ease(tile / LANDS[-1])), aside: (tile, camera, side) => asideOf(shape, tile, camera, side) };
  return { ...shape, view: near, camera: flatCamera(o.size, goes, turn, !!o.left), ...(hand && { whole: (_, border) => slidAway(o.copies, near, border) }) };
}
