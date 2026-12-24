// The printed figure, one flat domain and its neighbours share one set of
// coordinates. At the end the native Pattern canvas takes over. Never start
// a second simulation or step it just to draw another copy.
import { isDiscShape, printedShape } from './printed-shapes.js';
import { DOUBLE, doubleDomain } from './double-domain.js';
import { createDoubleCopies, doublePairs } from './double-copies.js';
import { createDoubleMesh, foldOf, handleTile } from './double-mesh.js';
import { TRIPLE, tripleDomain, createTripleCopies, createTripleMesh, triplePairs } from './triple-domain.js';
import { hypPillowDomain, createHypPillowCopies, createHypPillowMesh, hypPillowFlat, hypPillowSteps } from './hyp-pillow-domain.js';
import { createCylinder } from './mirror-cylinder.js';
import { createPillow, pillowBody } from './unfold-pillow.js';
import { isPainted, placesOf, wornShape } from './skin-sheet.js';
import { keep } from './in-steps.js';
import { makeModel, sigOf } from './model.js';
import { flatFit } from './euclid-rosette.js';
import { shapeKey } from './hyp-pieces.js';
import { centreView, cloneState, geometry, homeRoot } from './tree.js';
import { tcEffective, tcGet } from './tc-store.js';
import { transpose3, wrapPi } from './gl-math.js';
import { inv, mul, rot, tx, toOrigin } from './hyp.js';
import { smooth as ease } from './vendor/zipper/geo/vec.js';
import { ALL_OUT } from './vendor/folding/journey.js';

// ---- where the picture ends --------------------------------------------------------------------------------------------
// The tile lies in the pattern as some motion V of the disc has it: turned about the middle, and slid from there. His note of
// Tue 22 Dec 2026, 12:02, on oo: "maybe change the orientation so that you need to do less rotation in the end". The open tile
// and all its copies used to make the turn on their last way (oo a quarter turn from the page's own view, others up to a half).
// Now the figure makes it as it opens and comes to face the eye (gl3-printed.js, printAxes): the tile opens as it will lie in the
// pattern, the copies come out round it so, and the last way is a slide.

/** The turn of a motion of the disc: what is left of it when its slide is taken off. */
export const turnIn = (V) => { const R = mul(toOrigin([V[2], V[5], V[8]]), V); return Math.atan2(R[3], R[0]); };

/** The camera of the open tile: turned as V turns it, and the share s of the way to V, along one line. */
export function discView(V, s) {
  if (s >= 1) return V;
  const turn = rot(turnIn(V));
  if (s <= 0) return turn;
  const p = [V[2], V[5], V[8]], angle = Math.atan2(p[1], p[0]);
  return mul(rot(angle), mul(tx(Math.asinh(Math.hypot(p[0], p[1])) * s), mul(rot(-angle), turn)));
}

/** A radian of turn is worth so much slide. */
export const TURN_COST = 0.45;
/**
 * The pattern looks the same from V and from V·g for every motion g of the surface's group: the tile lies in it once for every
 * copy. The one is taken that the open tile has least to go to: near the middle of the picture (where a print that is a texture
 * is sharpest too), and turned little from how the figure stands (stand). steps: the motions onto the tile's neighbours.
 */
export function nearestCopy(V, steps, stand = 0) {
  // down to the copy whose middle is nearest: each step takes the neighbour that comes nearest, while one does
  let near = V;
  for (let i = 0; i < 400; i++) {
    let next = near;
    for (const s of steps) { const M = mul(near, s); if (M[8] < next[8] - 1e-9 * next[8]) next = M; }
    if (next === near) break;
    near = next;
  }
  const cost = (M) => Math.acosh(Math.max(1, M[8])) + TURN_COST * Math.abs(wrapPi(turnIn(M) - stand));
  const most = Math.cosh(Math.acosh(Math.max(1, near[8])) + Math.PI * TURN_COST);
  // and of the copies about that one, out to where no turn could pay for the slide, the cheapest
  let ring = [near], best = near, least = cost(near);
  for (let depth = 0; depth < 3; depth++) {
    const next = [];
    for (const M of ring) for (const s of steps) {
      const N = mul(M, s);
      if (N[8] > most) continue;
      next.push(N);
      const c = cost(N);
      if (c < least - 1e-6) { least = c; best = N; }
    }
    ring = next.slice(0, 160);
  }
  return best;
}

/** The same in the plane, for a tile whose middle is c. steps: motions of the group that turn nothing over, near ones and far ones. */
export function nearestFlat(V, steps, [x, y], stand) {
  const cost = (M) => 0.7 * Math.hypot(M[0] * x + M[1] * y + M[2], M[3] * x + M[4] * y + M[5]) + TURN_COST * Math.abs(wrapPi(Math.atan2(M[3], M[0]) - stand));
  let near = V, least = cost(V);
  for (let i = 0; i < 400; i++) {
    let next = near;
    for (const s of steps) { const M = mul(near, s), c = cost(M); if (c < least - 1e-6) { least = c; next = M; } }
    if (next === near) break;
    near = next;
  }
  return near;
}

export function inversePlane([a,b,x,c,d,y]) {
  const r = 1/(a*d-b*c);
  return [d*r, -b*r, (b*y-d*x)*r, -c*r, a*r, (c*x-a*y)*r, 0, 0, 1];
}

// ---- the surfaces of the disc --------------------------------------------------------------------------------------------
/**
 * stand: how the closed figure is turned in the picture, where it has a way of its own to stand. oo stands with its two holes side
 * by side; ooo with one hole below two, as its tile lies in the pattern from the page's own view. A pillow has none: it stands as
 * its tile lies there, whatever that is.
 */
const across = (pairs) => pairs.map((p) => p.step);
const DISC = {
  double: { stand: 0, fold: DOUBLE, domainOf: doubleDomain, make: (m, d, pairs = doublePairs(m, d)) => ({ mesh: createDoubleMesh(d), steps: across(pairs), flat: () => handleTile(DOUBLE, d), copies: () => createDoubleCopies(m, d, pairs) }) },
  triple: { stand: -Math.PI / 2, fold: TRIPLE, domainOf: tripleDomain, make: (m, d, pairs = triplePairs(m, d)) => ({ mesh: createTripleMesh(d), steps: across(pairs), flat: () => handleTile(TRIPLE, d), copies: () => createTripleCopies(m, d, pairs) }) },
  'hyp-pillow': { stand: null, domainOf: hypPillowDomain, make: (m, d) => ({ mesh: createHypPillowMesh(d), steps: hypPillowSteps(d), flat: () => hypPillowFlat(d), copies: () => createHypPillowCopies(d) }) },
};
/** The tile's own disc in the Pattern's world with the view taken off: what the pattern's view V is set before. */
const homeOf = (domain) => inv(domain.view);

/** What a surface's shape makes of itself, its mesh and its copies, is kept, of the last few of them: a slide of the pattern moves only the eye. */
const kept = new Map();
// (shapeKey says how it is cut, and not of what orders its cone points are: 237 and 334 are cut alike)
const keptAt = (id, { st }) => [id, st.orders, shapeKey(st)].join('|');
function discOf(id, model, domain) {
  const key = keptAt(id, model);
  if (kept.has(key)) return kept.get(key);
  const { mesh, steps, flat, copies } = DISC[id].make(model, domain);
  let tile = null, tiles = null, { stand } = DISC[id];
  if (stand === null) {
    // (as the page opens on the surface: model.js, home)
    const st = cloneState(model.st);
    st.root = homeRoot(st);
    centreView(st);
    stand = turnIn(nearestCopy(mul(st.view, homeOf(DISC[id].domainOf({ kind: 'H', st, geo: geometry(st) }))), steps));
  }
  return keep(kept, key, { mesh, steps, stand, get flat() { return tile ??= flat(); }, get copies() { return tiles ??= copies(); } });
}

/** Is the picture the same at every copy of the tile: no colours and no timing go with the motions (tc-store.js)? */
export function alike() {
  const a = tcEffective(tcGet());
  return a.n <= 1 && a.m <= 1;
}

/** From here on in the copies' share of the way the pattern itself fills what they leave of the disc. */
const GROUND = 0.8, RING = 128, RINGS = 6;
/**
 * The pattern itself, laid behind the copies: a ring of the disc from where those at rest cover it out to a rim that runs on to the
 * disc's own as the last of them land. The copies stop short of the rim (there is no end to them), and until Tue 22 Dec 2026 the rest
 * stood there at a stroke once they had all landed. made: the share of the copies that is made. -> { uv, tri }, or null before that.
 */
export function groundOf(copies, made) {
  const s = (made - GROUND) / (1 - GROUND);
  if (!(s > 0) || !copies.cover) return null;
  const from = Math.max(0, copies.cover(made) - 0.4), to = copies.cover(made) + 9 * s ** 3, uv = new Float32Array(2 * (RING + 1) * (RINGS + 1)), tri = [];
  for (let j = 0, k = 0; j <= RINGS; j++) for (let i = 0; i <= RING; i++) {
    const r = Math.tanh((from + ((to - from) * j) / RINGS) / 2), a = (2 * Math.PI * i) / RING, v = j * (RING + 1) + i;
    uv[k++] = r * Math.cos(a); uv[k++] = r * Math.sin(a);
    if (i < RING && j < RINGS) tri.push(v, v + RING + 1, v + 1, v + 1, v + RING + 1, v + RING + 2);
  }
  return { uv, tri: Uint16Array.from(tri) };
}

function discUnfold(id, model) {
  const domain = DISC[id].domainOf(model);
  if (!domain) return null;
  const made = discOf(id, model, domain), { st } = model, { stand } = made;
  // (where a coloring tells the copies apart the figure wears the tile it is made of, wherever that one lies)
  const V = mul(st.view, homeOf(domain)), view = alike() ? nearestCopy(V, made.steps, stand) : V;
  return {
    id, kappa: 1, mesh: made.mesh, view, stand, turn: turnIn(view),
    // (home: from this disc to the Pattern's world with the view taken off, at the copy that was taken)
    home: mul(inv(st.view), view),
    camera: (tile) => discView(view, ease((tile - ALL_OUT) / (1 - ALL_OUT))),
    alike,
    get copies() { return made.copies; },
    get flat() { return made.flat; },
    ground: (share) => groundOf(made.copies, share),
  };
}

/**
 * All that takes long of what printedUnfold draws, made ahead of it in steps (in-steps.js) and kept. It is made for the surface as it opens: a hand or Play
 * may move the page's own between two steps.
 */
export function* makeUnfold(model) {
  const id = printedShape(model), m = makeModel(sigOf(model));
  if (isPainted(id)) yield* placesOf(m);
  else if (id === 'pillow') yield* pillowBody(m);
  else if (DISC[id] && !kept.has(keptAt(id, m))) {
    if (DISC[id].fold) yield* foldOf(DISC[id].fold);
    yield;
    discOf(id, m, DISC[id].domainOf(m));
  }
}

export function printedUnfold(model, cell) {
  const id = printedShape(model);
  if (isPainted(id)) return wornShape(model, cell);
  if (DISC[id]) return discUnfold(id, model);
  if (id !== 'cylinder' && id !== 'pillow') return null;
  const [a,b,c,d] = cell.inverse;
  // World -> Pattern's saved camera -> CSS (y down) -> UV in the exact
  // colour/time repeat. Adjacent mirror images can carry different inks.
  // (home: from the tile's own plane to the Pattern's with the view taken off, at the copy that was taken, for a print that is
  // a rule: skin-print.js)
  const seen = (shape) => ({ ...shape, home: mul(inversePlane(model.st.view), shape.view), view: mul([a,-c,0.5, b,-d,0.5, 0,0,1], shape.view) }), near = alike() ? nearestFlat : undefined;
  if (id === 'pillow') return { id, ...seen(createPillow(model, near)) };
  const cylinder = seen(createCylinder(model, near));
  // Once flat, every strip copy is affine. Four corners suffice even
  // during the projected half-turn about a mirror.
  const { uv } = cylinder.mesh.at(0), L = model.st.len, h = uv[uv.length-1];
  const flat = { uv: new Float32Array([0,0, L,0, 0,h, L,h]), tri: new Uint16Array([0,1,2, 2,1,3]) };
  return { id, ...cylinder, flat };
}

const NOWHERE = [0, 0, 0];
/** By geometry, the share of the way that the copies have to come in: from there on the picture is one sheet of the whole print, which comes to stand as the Pattern has it. (On the globe they are the whole of it, and the last lands as the Pattern stands there) */
export const LANDS = Object.freeze({ 1: ALL_OUT, 0: ALL_OUT, '-1': 1 });

// Read each copy where it will land, including its colour and time phase.
// As the last ring settles, fill the infinite remainder from the same
// texture, then carry the eye to the saved Pattern camera.
export function printFrame({ shape, t, tile, zoom, cellScale }, width, height, openW = width) {
  const ball = shape.kappa < 0 && !!shape.opens, disc = ball || isDiscShape(shape.id), full = tile >= (ball ? LANDS[-1] : ALL_OUT);
  const fw = openW > 2 ? openW : width;
  const target = zoom * (disc ? 1 : flatFit(width, height, {cellScale})/(0.47*Math.min(fw, height)));
  const scale = 0.94*Math.min(fw, height)*Math.pow(target, ease((tile - ALL_OUT) / (1 - ALL_OUT)));
  // (a small tile is drawn large, and the disc round it comes to its own size as the copies fill it)
  const grown = tile > 0 && !full && shape.copies?.grown ? shape.copies.grown(tile / LANDS[ball ? -1 : 1]) : 1;
  const camera = shape.camera(tile, target);
  const shift = fw / width - 1;
  const shiftX = disc ? shift : shift * (1 - ease((tile - ALL_OUT) / (1 - ALL_OUT)));
  // (pole: which disc it lies in at the end, 1 Poincaré's, 0 Klein's: disc-pole.js)
  return { disc, ball, kappa: ball ? -1 : +disc, pole: disc && !ball ? shape.pole ?? 1 : 1, full, x: grown*scale/width, y: grown*scale/height, shiftX, camera, start: shape.start, stand: shape.stand, turn: shape.turn || 0,
    read: full ? mul(shape.view, ball ? transpose3(camera) : disc ? inv(camera) : inversePlane(camera)) : shape.view,
    face: ease(1 - t/0.24), align: ease(shape.leans ? (1 - t)/0.6 : 1 - t/0.85),
    // (a figure that opens where it stands: about its own middle, `out` as large in the stage's world as its mesh says, and as large as its tile lies in the picture at the end:
    // gl3-printed.js, sizeOf)
    centre: (shape.opens && shape.centre) || NOWHERE, out: shape.opens ? shape.out : 0, trim: shape.trim ? shape.trim(t) : 1, rise: ease(1 - t), half: 0.94*Math.min(fw, height)/height };
}
