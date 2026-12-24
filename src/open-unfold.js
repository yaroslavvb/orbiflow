// open-unfold.js — the page's own figure as Unfold opens it, for the pass that draws a surface in its print (gl3-printed.js). Pure: no DOM, no GL.
//
// open-shape.js has what a surface's opening is made of, whatever it is looked at from: that is made once, in steps, when the figure has come up, and kept for the
// last few surfaces. Here it is set before the Pattern's view: which copy of the tile it opens as, how it is turned in the picture, how the picture's eye goes back as
// the copies come, and to the Pattern's own view at the end.
//
//   makeOpen(model, pole)              in steps (in-steps.js): all that takes long. pole: on a hyperbolic surface, which disc it opens into (disc-pole.js): 1 Poincaré's, 0 Klein's
//   makeSome(model, ms, pole)          so many ms of it, for the surface as it is now -> is there more to make
//   openOf(model, pole)                what was made; null where the surface has none; undefined while it is not made
//   openShape(model, w, same, pole)    the shape for the printed pass, of the closed one `w` (printed-unfold.js), or null. same: is the pattern the same in every copy of the
//        tile (torus-print.js, alike)? As those of printed-unfold.js, and
//        pole      the disc it opens into
//        opens     it opens in its own figure's place: centre, out (gl3-printed.js, `sizeOf`)
//        near      from a place of the tile to where it lies in the pattern as that is looked at; seenIn(cell): to where it lies in the picture that the cell tells of
//        from, wide, reach   where a picture of the tile alone is seen from, and how far the tile reaches in it; broad: and in the disc it opens into
//        side      1 the front of its triangles is the figure's outside, 2 its inside;   turns: copies of it come over a mirror, or slid along one, and show the other
//        closed    the closed shape; leans: the whole figure turns in space to face the eye
//        rails     the mirrors' rails that go with it (open-rims.js), `thick` of the figure's own world
//        edges, uv its border's stretches and where its points lie in the flat picture (open-edges.js); runsOut: the tile itself goes out to the rim
//        whole()   on a hyperbolic surface, the copies that the picture shows at the end, whose middle is not the tile's (open-copies.js, about)
//        shut      { closed, unit }: where its points are when it is shut, in the mesh's own units times `unit` (gl3-printed.js, sheetOnScreen)
//        partsOf   a rule's parts of the mesh (skin-print.js, skinParts), kept

import { I3, PLANES, apply, det, mul, onto, partWay } from './three-planes.js';
import { PAPER, openMesh, openParts, paperOf } from './open-shape.js';
import { createRails } from './open-rims.js';
import { isPainted, placesOf, unfoldKeyOf } from './skin-sheet.js';
import { LANDS, TURN_COST, discView, groundOf, nearestCopy, nearestFlat, printedUnfold, turnIn } from './printed-unfold.js';
import { isDiscShape, printedShape } from './printed-shapes.js';
import { shapeKey } from './hyp-pieces.js';
import { skinParts } from './skin-print.js';
import { axesOf, fromAxes, qconj, qmul, qpow, viewOf } from './turn.js';
import { HOME_EYE } from './round-plate.js';
import { keep } from './in-steps.js';
import { nowMs } from './browser.js';
import { cloneState } from './tree.js';
import { wrapPi } from './gl-math.js';
import { rot } from './hyp.js';
import { seenFar } from './disc-pole.js';
import { smooth as ease, smoother } from './vendor/zipper/geo/vec.js';
import { ALL_OUT } from './vendor/folding/journey.js';

/** The copies come so far out: in the disc, all but the last pixels of it, which the pattern itself fills (groundOf); in the plane, so many half heights of the picture when the tile has come to its smallest. (In Klein's disc the tiles by the rim are thin slivers along it: out to 0.998 of it there are a quarter as many as to 0.985 of Poincaré's) */
const farIn = (pole) => (pole ? 2 * Math.atanh(0.985) : Math.atanh(0.998)), FAR_FLAT = 3.6;
/** On the plane the tile is drawn SPREAD as large at the least while its copies come, all of which have landed when so much of the way is made. */
const SPREAD = 0.38, LANDED = ALL_OUT;
/** Of the motions onto the tile's neighbours, so many are tried for the copy that has least to go (printed-unfold.js, nearestCopy). */
const MOST = 40;

/** All of a surface that its opening depends on, in a word: not where the page stands on it, nor where it is looked at from. */
const formOf = (m, pole) => `${m.kind}|${unfoldKeyOf(m)}|${m.kind === 'H' ? shapeKey(m.st) + (pole === 1 ? '' : '|klein') : m.kind === 'E' ? `${m.st.len}|${m.st.tw || 0}` : ''}`;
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
function copiesOf(o) {
  const { plane, size, pole } = o;
  if (!plane.kappa) {
    const c = o.copiesTo(FAR_FLAT / (SPREAD * size));
    return { count: c.count, depth: c.depth, at: (i, tile) => c.at(i, tile / LANDED) };
  }
  // (on the sphere they are all that there are, and the globe comes to its own size with them)
  const round = plane.kappa < 0, c = o.copiesTo(round ? 2 * Math.PI : farIn(pole)), seen = (far) => (round ? Math.sin(Math.min(far, Math.PI / 2)) : seenFar(far, pole));
  return { count: c.count, depth: c.depth, at: c.at, cover: c.cover, about: c.about, grown: drawnBack(Math.log(size), c.steps.map(({ t0, t1, far }, k) => [k ? t0 + 0.8 * (t1 - t0) : t1, Math.log(0.93 / seen(far))])), seconds: COPIES_S + Math.min(1.6, Math.max(0, Math.log(size))) };
}
/** So many seconds the copies take, and one more for every time that the picture is drawn back by a factor of e while they come. */
const COPIES_S = 3;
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
 * the opening is to be drawn, so that it does not. (Reckoned from the home eye, for a picture that is as high as the figure is wide)
 */
function* trimOf(o, start) {
  const N = 16, by = new Float64Array(N + 1).fill(1), home = viewOf(HOME_EYE.az, HOME_EYE.el), E = axesOf(home), from = start ?? home, much = Math.log(o.unit / 1.048);
  let shut = 0;
  for (let i = N; i > 0; i--) {
    const t = i / N, { pos } = o.mesh.at(t), align = ease(start ? (1 - t) / 0.6 : 1 - t / 0.85), A = axesOf(qmul(qpow(qmul(home, qconj(from)), align), from)), s = Math.exp(much * (1 - ease(1 - t))), flat = ease(1 - t / 0.24);
    const M = [E.r, E.u, E.e].map((v) => [A.r, A.u, A.e].map((a) => v[0] * a[0] + v[1] * a[1] + v[2] * a[2])), step = 3 * Math.max(1, Math.floor(pos.length / 9000));
    let far = 0;
    for (let k = 0; k < pos.length; k += step) {
      const [x, y, z] = M.map((m) => m[0] * pos[k] + m[1] * pos[k + 1] + m[2] * pos[k + 2]), w = (1 - flat) * (1 - NEARER * s * z) + flat, l = (1 - flat) * s + flat;
      far = Math.max(far, (l * Math.hypot(x, y)) / w);
    }
    if (i === N) shut = far;
    by[i] = Math.min(1, (ROOM + Math.max(0, shut - ROOM) * ease(t)) / far);
    yield;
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

export function* makeOpen(model, pole = 1) {
  if (!model || !model.st) return;
  const id = printedShape(model);
  if (!opensOnStage(id) || (isPainted(id) && !(yield* placesOf(model)))) return;
  const form = formOf(model, pole);
  if (opened.has(form)) return;
  // (the sheet is cut once for both discs, where the places it was cut by are still the figure's)
  const w = printedUnfold(model), told = w?.mesh.at(1).places, other = opened.get(formOf(model, 1 - pole)), sheet = other?.told === told ? other?.sheet : null;
  const o = w ? yield* openParts(paperOf(w), { pole: model.kind === 'H' ? pole : 1, sheet }) : null;
  if (!o) { keep(opened, form, null); return; }
  const { plane } = o, O = [0, 0, 1], near = (g) => plane.dist(O, plane.unit(apply(g, O)));
  // (the motions that turn nothing over: the ways across its sides, and two that do one after the other)
  const over = o.ways.filter((q) => det(q.g) < 0).sort((a, b) => near(a.g) - near(b.g)), steps = o.ways.filter((q) => det(q.g) > 0).map((q) => q.g);
  for (const a of over) for (const b of over) steps.push(mul(a.g, b.g));
  yield;
  const far = steps.map((g) => [near(g), g]).filter(([d, g]) => d > 1e-6 || Math.abs(g[1] - g[3]) > 1e-6).sort((a, b) => a[0] - b[0]).slice(0, MOST).map(([, g]) => g);
  const { turn3: Q } = o, axes = [0, 1, 2].map((r) => [0, 1, 2].map((d) => (Q ? Q[3 * r] * PAPER.r[d] + Q[3 * r + 1] * PAPER.u[d] + Q[3 * r + 2] * PAPER.e[d] : [PAPER.r, PAPER.u, PAPER.e][r][d])));
  yield;
  // (a drawing's body says itself how it stands: printed-unfold.js, `stand`)
  const made = { ...o, told, shut: { closed: o.closed, unit: o.unit }, get flat() { return o.flat; }, copiesTo: o.copiesTo, steps: far, turnOver: over.length ? over[0].g : null, start: w.radius ? fromAxes(...axes) : null, spots: spotsOf(plane, w.mesh.at(1).places), mesh: openMesh(o), rails: createRails(o.rims, seamsOf(o)), worn: null };
  yield;
  made.trim = yield* trimOf(made, made.start);
  made.copies = copiesOf(o);
  // (on the globe and in the plane all the copies that are planned are tried for the one that has least to go. By single steps across a side and back the tile of 22× came to lie below the picture's edge:
  // onto a nearer copy that is not turned round there are four half turns to do)
  if (plane.kappa <= 0) made.steps = Array.from({ length: made.copies.count }, (_, i) => made.copies.at(i, 1)).filter((g) => det(g) > 0);
  yield;
  o.flat;
  keep(opened, form, made);
}

export const openOf = (model, pole = 1) => (model && model.st ? opened.get(formOf(model, pole)) : null);

let under = null;
/**
 * So much of a surface's opening as can be made in so many ms: is there more of it to make? It is made for the surface as it is now (a hand or Play may move the
 * page's own between two steps), and begun anew where that has become another one.
 */
export function makeSome(model, ms, pole = 1) {
  if (!model || !model.st) return false;
  const form = formOf(model, pole), till = nowMs() + ms;
  if (opened.has(form)) { under = null; return false; }
  if (under?.form !== form) under = { form, steps: makeOpen({ ...model, st: model.kind === 'H' ? cloneState(model.st) : { ...model.st } }, pole) };
  try { do if (under.steps.next().done) { under = null; return false; } while (nowMs() < till); } catch (e) {
    // (at the ends of a Length's slider the numbers give out. Then the surface has no opening of its own, and the sheet of paper opens)
    under = null;
    keep(opened, form, null);
    if (typeof console !== 'undefined') console.error('Unfold: the opening of ' + form, e);
    return false;
  }
  return true;
}

/** The parts of the mesh for a rule (skin-print.js), of the last one asked for: some 20 ms of work on a large surface, which is done ahead (torus-print.js). */
function partsOf(o, rule, home) {
  if (o.worn?.rule !== rule || o.worn.home.some((v, i) => Math.abs(v - home[i]) > 1e-9)) o.worn = { rule, home, made: skinParts(rule, o, home) };
  return o.worn.made;
}

/** From the plane that a picture is of to the picture itself, as its cell (torus-print.js) tells it: the disc is its own, and the ball for a figure that opens (gl3-printed.js, sampleAt). A closed one reads the ball's picture as it stands. */
export function pictureOf(cell, shut = false) {
  if (shut && cell?.ball) return pictureOf({ k: 0.47 * cell.lens });
  if (cell?.k) return [cell.k, 0, 0.5, 0, -cell.k, 0.5, 0, 0, 1];
  if (!cell?.inverse) return I3;
  const [a, b, c, d] = cell.inverse;
  return [a, -c, 0.5, b, -d, 0.5, 0, 0, 1];
}

export function openShape(model, w, same = true, pole = 1) {
  const o = openOf(model, pole);
  if (!o || !w) return null;
  const { st } = model, H = o.plane.kappa > 0, S = o.plane.kappa < 0, moved = movedTo(o, w.mesh.at(1).places);
  if (!moved) return null;
  // Where the page looks at the pattern from behind it is told as another tile, which has a mirror between the two: the sheet itself cannot be drawn as its mirror image.
  let home = mul(mul(w.home, moved), o.into);
  if (det(st.view) * det(home) < 0) { if (!o.turnOver) return null; home = mul(home, o.turnOver); }
  const V = mul(st.view, home), { stand = 0, centre = [0, 0, 0], radius = 1, ends } = w, near = !same ? V : H ? nearestCopy(V, o.steps, stand) : S ? nearestOn(V, o.steps, stand) : nearestFlat(V, o.steps, [0, 0], 0), turn = H ? turnIn(near) : S ? turnOn(near) : Math.atan2(near[3], near[0]);
  const shape = {
    id: w.id, kappa: w.kappa, pole: o.pole, opens: true, side: o.outward ? 1 : 2, closed: w, mesh: o.mesh, start: o.start, stand, centre, out: radius * o.unit, trim: o.trim, leans: !!o.turn3, turn, home, near, alike: () => same,
    flat: o.flat, copies: o.copies, ends, fades: !!o.left, runsOut: !!o.left, rails: o.rails, edges: o.edges, comma: o.comma, turns: !!o.turnOver, uv: o.uv, shut: o.shut, partsOf: (rule) => partsOf(o, rule, home),
    from: o.plane.inv(home), wide: o.wide, broad: o.broad, reach: o.reach, seenIn: (cell) => mul(pictureOf(cell), cell?.own ? I3 : near),
  };
  if (H) return { ...shape, view: near, whole: () => (o.left ? o.copies : o.copies.about([-near[6], -near[7], near[8]])), camera: (tile) => discView(near, ease((tile - ALL_OUT) / (1 - ALL_OUT))), ground: (made) => groundOf(o.copies, made) };
  if (S) return { ...shape, view: near, camera: (tile) => globeView(near, ease(tile / LANDS[-1])) };
  const { size } = o;
  return {
    ...shape, view: near,
    // (end: how large the picture is drawn at the end. It draws back for the copies, or comes nearer after them, and never the one and then the other)
    camera(tile, end = 1) {
      if (tile >= 1) return near;
      const rest = end < size ? Math.max(end, size * SPREAD) : size, u = smoother(tile / LANDED), v = smoother((tile - LANDED) / (1 - LANDED)), s = size * (rest / size) ** u * rest ** -v, co = s * Math.cos(turn), si = s * Math.sin(turn);
      return [co, -si, v * near[2], si, co, v * near[5], 0, 0, 1];
    },
  };
}
