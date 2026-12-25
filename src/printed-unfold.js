// The printed figure, one flat domain and its neighbours share one set of
// coordinates. At the end the native Pattern canvas takes over. Never start
// a second simulation or step it just to draw another copy.
import { isDiscShape, printedShape } from './printed-shapes.js';
import { DOUBLE, doubleDomain } from './double-domain.js';
import { doubleSteps } from './double-steps.js';
import { bodyOf, createDoubleMesh } from './double-mesh.js';
import { TRIPLE, tripleDomain, createTripleMesh, tripleSteps } from './triple-domain.js';
import { hypPillowDomain, createHypPillowMesh, hypPillowSteps } from './hyp-pillow-domain.js';
import { createCylinder } from './mirror-cylinder.js';
import { isPainted, placesOf, wornShape } from './skin-sheet.js';
import { keep } from './in-steps.js';
import { makeModel, sigOf } from './model.js';
import { flatFit } from './euclid-rosette.js';
import { shapeKey } from './hyp-pieces.js';
import { centreView, cloneState, geometry, homeRoot } from './tree.js';
import { tcEffective, tcGet } from './tc-store.js';
import { transpose3, wrapPi } from './gl-math.js';
import { I3, inv, mul, rot, tidy, tx, toOrigin } from './hyp.js';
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

/** Is it a motion still? (Two that carry the middle 9 and 12 off have a product with few digits left, and one whose place is on no plane any more was the nearest of all: the opened shape was gone from the stage) */
const isMotion = (M) => M[8] > 0.999 && Math.abs(M[8] * M[8] - M[2] * M[2] - M[5] * M[5] - 1) < 0.01 * M[8];
/** A radian of turn is worth so much slide. */
export const TURN_COST = 0.45;
/**
 * The pattern looks the same from V and from V·g for every motion g of the surface's group: the tile lies in it once for every
 * copy. The one is taken that the open tile has least to go to: near the middle of the picture (where a print that is a texture
 * is sharpest too), and turned little from how the figure stands (stand). steps: the motions onto the tile's neighbours; far: those that it is brought near by, if there are more. (A tile that a cut of
 * his and a slider have drawn out has its own neighbours far off, and none of them nearer than it is: that of ooo cut about a and c, with its Length at 3, stood 8.6 from the picture's middle)
 */
export function nearestCopy(V, steps, stand = 0, far = steps) {
  // down to the copy whose middle is nearest: each step takes the one that comes nearest, while one does
  let near = V;
  for (let i = 0; i < 400; i++) {
    let next = near;
    for (const s of far) if (near[6] * s[2] + near[7] * s[5] + near[8] * s[8] < next[8] - 1e-9 * next[8]) { const M = mul(near, s); if (isMotion(M)) next = M; }
    if (next === near) break;
    near = tidy(next);
  }
  const cost = (M) => Math.acosh(Math.max(1, M[8])) + TURN_COST * Math.abs(wrapPi(turnIn(M) - stand));
  const most = Math.cosh(Math.acosh(Math.max(1, near[8])) + Math.PI * TURN_COST);
  // and of the copies about that one, out to where no turn could pay for the slide, the cheapest
  let ring = [near], best = near, least = cost(near);
  for (let depth = 0; depth < 3; depth++) {
    const next = [];
    for (const M of ring) for (const s of steps) {
      const N = mul(M, s);
      if (N[8] > most || !isMotion(N)) continue;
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
const DISC = {
  double: { stand: 0, family: DOUBLE, domainOf: doubleDomain, make: (m, d) => ({ mesh: createDoubleMesh(d), steps: doubleSteps(m, d) }) },
  triple: { stand: -Math.PI / 2, family: TRIPLE, domainOf: tripleDomain, make: (m, d) => ({ mesh: createTripleMesh(d), steps: tripleSteps(m, d) }) },
  'hyp-pillow': { stand: null, domainOf: hypPillowDomain, make: (m, d) => ({ mesh: createHypPillowMesh(d), steps: hypPillowSteps(d) }) },
};
/** The tile's own disc in the Pattern's world with the view taken off: what the pattern's view V is set before. */
const homeOf = (domain) => inv(domain.view);

/** What a surface's shape makes of itself is kept, of the last few of them: a slide of the pattern moves only the eye. */
const kept = new Map();
// (shapeKey says how it is cut, and not of what orders its cone points are: 237 and 334 are cut alike)
const keptAt = (id, { st }) => [id, st.orders, shapeKey(st)].join('|');
function discOf(id, model, domain) {
  const key = keptAt(id, model);
  if (kept.has(key)) return kept.get(key);
  const { mesh, steps } = DISC[id].make(model, domain);
  let { stand } = DISC[id];
  if (stand === null) {
    // (as the page opens on the surface: model.js, home)
    const st = cloneState(model.st);
    st.root = homeRoot(st);
    centreView(st);
    stand = turnIn(nearestCopy(mul(st.view, homeOf(DISC[id].domainOf({ kind: 'H', st, geo: geometry(st) }))), steps));
  }
  return keep(kept, key, { mesh, steps, stand });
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

/** The closed figure of one of them, worn as the pattern stands now. (How it opens is open-unfold.js's, by this shape) */
function discUnfold(id, model) {
  const domain = DISC[id].domainOf(model);
  if (!domain) return null;
  const { mesh, steps, stand } = discOf(id, model, domain), { st } = model;
  // (where a coloring tells the copies apart the figure wears the tile it is made of, wherever that one lies)
  const V = mul(st.view, homeOf(domain)), view = alike() ? nearestCopy(V, steps, stand) : V;
  // (home: from this disc to the Pattern's world with the view taken off, at the copy that was taken)
  return { id, kappa: 1, mesh, view, camera: () => I3, stand, turn: turnIn(view), home: mul(inv(st.view), view) };
}

/**
 * All that takes long of what printedUnfold draws, made ahead of it in steps (in-steps.js) and kept. It is made for the surface as it opens: a hand or Play
 * may move the page's own between two steps.
 */
export function* makeUnfold(model) {
  const id = printedShape(model), m = makeModel(sigOf(model));
  if (isPainted(id)) yield* placesOf(m);
  else if (DISC[id] && !kept.has(keptAt(id, m))) {
    if (DISC[id].family) yield* bodyOf(DISC[id].family);
    yield;
    discOf(id, m, DISC[id].domainOf(m));
  }
}

export function printedUnfold(model, cell, hand = null) {
  const id = printedShape(model);
  if (isPainted(id)) return wornShape(model, cell);
  if (DISC[id]) return discUnfold(id, model);
  if (id !== 'cylinder') return null;
  const [a,b,c,d] = cell?.inverse ?? [1,0,0,1];
  // World -> Pattern's saved camera -> CSS (y down) -> UV in the exact
  // colour/time repeat. Adjacent mirror images can carry different inks.
  // (home: from the tile's own plane to the Pattern's with the view taken off, at the copy that was taken, for a print that is
  // a rule: skin-print.js)
  const strip = createCylinder(model, alike() ? nearestFlat : undefined, hand), home = mul(inversePlane(model.st.view), strip.view), view = mul([a,-c,0.5, b,-d,0.5, 0,0,1], cell?.seen ?? strip.view);
  return { id, ...strip, home, near: strip.view, from: inversePlane(home), view };
}

/**
 * The places that a flat picture is asked at: five rows of five over the pane, or over as much of it as the disc or the globe takes up, as the Pattern's own is (chain-gl-geom.js, discMaxTravelPx). size, middle: the picture's unit and
 * its middle, of half the pane. f(x, y, s): of each place, in that unit, and s = x² + y². True where f was for one of them.
 */
const RIM = 0.96;
function atPlaces(kappa, size, middle, f) {
  const box = [0, 1].map((k) => (kappa ? [Math.max(-1, middle[k] - RIM * size[k]), Math.min(1, middle[k] + RIM * size[k])] : [-1, 1]));
  for (let i = 0; i < 25; i++) {
    const [x, y] = [i % 5, Math.floor(i / 5)].map((j, k) => (box[k][0] + (j / 4) * (box[k][1] - box[k][0]) - middle[k]) / size[k]), s = x * x + y * y;
    if (!(kappa && s > RIM * RIM + 1e-6) && f(x, y, s)) return true;
  }
  return false;
}
/**
 * Of the places of a picture that the pane shows, the longest way that one has gone since an earlier one (backTo's), of half the pane's width. (Until the last hour of Thu 24 Dec 2026 it was told by places of the
 * disc, wherever those lay: of a tile brought twenty times nearer they went 500 px, far outside the pane)
 */
export function farthest({ back, now, then, kappa, pole }) {
  let far = 0;
  atPlaces(kappa, now, now.slice(2), (x, y, s) => {
    const q = kappa > 0 ? mulAt(back, ...(pole ? [2 * x, 2 * y, 1 + s] : [x, y, 1])) : mulAt(back, x, y, kappa ? Math.sqrt(1 - s) : 1), k = kappa > 0 ? (pole ? q[2] + 1 - s : q[2]) : 1;
    // (no place of a disc has come from beyond its rim: one that seems to has come so far that its numbers have run out)
    const out = kappa ? Math.max(1, Math.hypot(q[0] / k, q[1] / k)) : 1, dx = x * now[0] + now[2] - (q[0] / k / out) * then[0] - then[2], dy = y * now[1] + now[3] - (q[1] / k / out) * then[1] - then[3], d = Math.hypot(dx, dy * now[0] / now[1]);
    if (d > far) far = d;
  });
  return far;
}
const reaches = new WeakMap();
/** How far from its middle the tile goes, or the copies that are out by now. (Those of the plane are taken to go on for ever, as the pattern does that comes up between them) */
function reachOf({ kappa = 0, reach, uv, copies }, tile) {
  if (tile > 1e-6) return tile < LANDS[kappa] && copies.far ? copies.far(tile / LANDS[kappa]) : Infinity;
  if (reach === undefined && !reaches.has(uv)) { let far = 0; for (let i = 0; i < uv.length; i += 2) far = Math.max(far, Math.hypot(uv[i], uv[i + 1])); reaches.set(uv, far); }
  return reach ?? reaches.get(uv);
}
/** Does the pane show anything of the tile, or of the copies that are out, where they lie so? (A place of the pane, of those above, lies within their reach) lies: their frame (printFrame) */
export function isInPane({ kappa, pole, camera, x, y, shift }, shape, tile) {
  const reach = reachOf(shape, tile);
  if (reach === Infinity) return true;
  const back = kappa < 0 ? transpose3(camera) : kappa ? inv(camera) : inversePlane(camera);
  return atPlaces(kappa, [x, y], shift, (u, v, s) => {
    const q = kappa > 0 ? mulAt(back, ...(pole ? [2 * u, 2 * v, 1 + s] : [u, v, 1])) : mulAt(back, u, v, kappa ? Math.sqrt(1 - s) : 1);
    return kappa > 0 ? q[2] <= Math.cosh(reach) * (pole ? 1 - s : Math.sqrt(1 - s)) : kappa ? q[2] >= Math.cos(Math.min(Math.PI, reach)) : Math.hypot(q[0], q[1]) <= reach;
  });
}
/** And does the tile's own middle stand in the pane, no nearer to the rim than where the tile is a third as large as in the middle? */
export function hasMiddle({ kappa, pole, camera: M, x, y, shift }) {
  const k = kappa > 0 ? M[8] + pole : 1, u = M[2] / k, v = M[5] / k;
  return Math.abs(u * x + shift[0]) < 1 && Math.abs(v * y + shift[1]) < 1 && (!kappa || (u * u + v * v < 0.66 && !(kappa < 0 && M[8] < 0)));
}
const mulAt = (M, x, y, z) => [M[0] * x + M[1] * y + M[2] * z, M[3] * x + M[4] * y + M[5] * z, M[6] * x + M[7] * y + M[8] * z];
const NOWHERE = [0, 0, 0], MIDDLE = Object.freeze([0, 0]);
/** Which place of the disc of that pole, as a vector, the middle of the pane shows then; null: its own middle. Where the pane shows the rim, and what is beyond it, a place some way inside. */
function middleOf([x, y], zoom, pole = 1) {
  if (!x && !y) return null;
  const r = Math.hypot(x, y) / zoom, k = Math.min(1, (1 - 0.5 / Math.max(1, zoom)) / r) / zoom, p = [-x * k, y * k], q = p[0] ** 2 + p[1] ** 2;
  return pole ? [2 * p[0] / (1 - q), 2 * p[1] / (1 - q), (1 + q) / (1 - q)] : [...p, 1].map((v) => v / Math.sqrt(1 - q));
}
/** By geometry, the share of the way that the copies have to come in: from there on the picture is one sheet of the whole print, which comes to stand as the Pattern has it. (On the globe they are the whole of it, and the last lands as the Pattern stands there) */
export const LANDS = Object.freeze({ 1: ALL_OUT, 0: ALL_OUT, '-1': 1 });

/**
 * The strip of keys stands at the pane's foot, over the picture, and hid the lowest corner of an open tile. So a tile that goes down so far is drawn higher, as it opens, that all of it stands above the strip, and
 * smaller where there is no room for that; and as the copies come it goes to where the Pattern has it. foot: what the strip takes, of the pane's height. The shape's `tall`: how far the tile goes down from its middle, and
 * how far up, of half the picture (all of it where that is not known). -> { size, up: of half the pane's height }
 */
const AT_ITS_PLACE = 0.6, FREE = Object.freeze({ size: 1, up: 0 }), ALL = Object.freeze([1, 1]);
export function clearOf({ t, tile, foot = 0, shape = null }, width, height, openW = width) {
  // (all of the pane's height)
  const half = 0.47*Math.min(openW > 2 ? openW : width, height)/height, [low, high] = (shape?.tall || ALL).map((v) => half*Math.min(1, v));
  if (!(foot > 0) || low <= 0.5 - foot) return FREE;
  const size = Math.min(1, (0.5 + half - foot)/(low + high)), much = tile > 0 ? 1 - ease(tile/AT_ITS_PLACE) : ease((1 - t)/0.7);
  return { size: 1 + much*(size - 1), up: 2*much*Math.max(0, foot - 0.5 + size*low) };
}

/** What is left of the eye's own way in the hyperbolic plane, as the motion that it still has to make from the Pattern as that stood before a hand. own: the camera of that place of the way */
export const eyeLeft = ({ goes }, own) => mul(own, inv(goes));

// Read each copy where it will land, including its colour and time phase.
// As the last ring settles, fill the infinite remainder from the same
// texture, then carry the eye to the saved Pattern camera.
// (cell: a picture of the one tile alone is never the whole print's. On the globe the last copies lie as they came, to the end: until Thu 24 Dec 2026 the sheet over them was read off that picture,
// and for the third of a second in which it goes the Pebbles of 22, x or 55 crowded to a point. whole, cover: a rosette is as large as the page has it, and stands where that does, in the middle of
// the room beside the panel: euclid-rosette.js, open-space.js. off: where the Pattern has its middle, from that of its pane, as disc.js tells it, in 0.47 of the shorter side, y down. He zooms it about
// the place under his hand, and until Thu 24 Dec 2026 the sheet ended about the middle all the same: the picture jumped, and the edges of the tiles stood beside the tiles)
// hand: what a hand has done with the open tile and its copies on their way (open-hand.js). The way is the one to where the Pattern stood before it, and the picture there is moved, and brought nearer about the
// same place, as the Pattern was. In the hyperbolic plane the eye's own way comes last: what is seen is the Pattern as it stands now, through what is `left` of that way. Told the other way round, a half unit
// that was left of it was as long as what the hand had gone: after a flick of three units on oo the picture whirled six by itself as it went to its end (found in the night of Thu 24 Dec 2026).
export function printFrame({ shape, t, tile, zoom: zoomNow, cellScale, whole = 0, cover = 0, off: offNow = MIDDLE, cell = null, foot = 0, hand = null }, width, height, openW = width) {
  const { zoom, off } = hand ?? { zoom: zoomNow, off: offNow }, nearer = zoomNow / zoom;
  const ball = shape.kappa < 0 && !!shape.opens, disc = ball || isDiscShape(shape.id), full = tile >= (ball ? LANDS[-1] : ALL_OUT) && !(ball && cell?.own);
  const fw = openW > 2 ? openW : width, held = !disc && (whole > 0 || cover > 0);
  const target = zoom * (disc ? 1 : flatFit(held ? fw : width, height, { whole, cover, cellScale })/(0.47*Math.min(fw, height)));
  const box = 0.94*Math.min(fw, height), e = ease((tile - ALL_OUT) / (1 - ALL_OUT)), grows = Math.pow(target, e), scale = box*grows;
  // (a small tile is drawn large, and the disc round it comes to its own size as the copies fill it)
  const clear = clearOf({ t, tile, foot, shape }, width, height, openW), grown = clear.size * (tile > 0 && !full && shape.copies?.grown ? shape.copies.grown(tile / LANDS[ball ? -1 : 1]) : 1);
  // (on the plane the picture's unit is not the Pattern's until the end, and a tile that stands above the strip of keys is drawn smaller: a px of the hand is a px of both)
  const q = disc ? 1 : target ** (1 - e) / grown, own = shape.camera(tile, target), left = hand && disc && !ball ? eyeLeft(shape, own) : null;
  const camera = left ? mul(left, mul(hand.by, shape.goes)) : hand ? mul(hand.by.map((v, i) => (i === 2 || i === 5 ? v * q : v)), own) : own;
  const shift = fw / width - 1;
  // (it goes there as it did under his hand: one place of the pane stands still)
  const gone = Math.abs(target - 1) < 1e-6 ? e : (grows - 1)/(target - 1), at = [(disc || held ? shift : shift * (1 - e)) + off[0]*box*gone/width, clear.up - off[1]*box*gone/height];
  if (hand) { const as = disc ? box * grown * grows / target : box; at[0] += (offNow[0] - off[0])*as/width; at[1] -= (offNow[1] - off[1])*as/height; }
  // (pole: which disc it lies in at the end, 1 Poincaré's, 0 Klein's: disc-pole.js)
  return { disc, ball, kappa: ball ? -1 : +disc, pole: disc && !ball ? shape.pole ?? 1 : 1, full, x: nearer*grown*scale/width, y: nearer*grown*scale/height, step: q, left, shift: at, mid: disc && !ball && gone > 0 ? middleOf(offNow, zoomNow, shape.pole) : null, camera, start: shape.start, stand: shape.stand, turn: shape.turn || 0,
    read: full ? mul(shape.view, ball ? transpose3(camera) : disc ? inv(camera) : inversePlane(camera)) : shape.view,
    face: ease(1 - t/0.24), align: ease(shape.leans ? (1 - t)/0.6 : 1 - t/0.85),
    // (a figure that opens where it stands: about its own middle, `out` as large in the stage's world as its mesh says, and as large as its tile lies in the picture at the end:
    // gl3-printed.js, sizeOf)
    centre: (shape.out && shape.centre) || NOWHERE, out: shape.out || 0, trim: shape.trim ? shape.trim(t) : 1, rise: ease(1 - t), half: 0.94*clear.size*Math.min(fw, height)/height };
}
/**
 * Where a place of a picture stood in an earlier one, for the two to lie on each other while the one goes over into the other (gl3.js, layLast). was, now: the frames of the two, both of the open tile
 * and its copies, which lie in one plane, disc or globe the whole way. null: they are of two of those.
 * -> { back, now, then, kappa, pole }: the motion that takes a place of this picture to where that has it, and each one's size and middle
 */
export function backTo(was, now) {
  if (!was || !now || was.kappa !== now.kappa || was.pole !== now.pole) return null;
  const { kappa, pole, camera } = now;
  return { back: mul(was.camera, kappa < 0 ? transpose3(camera) : kappa ? inv(camera) : inversePlane(camera)), now: [now.x, now.y, ...now.shift], then: [was.x, was.y, ...was.shift], kappa, pole };
}
