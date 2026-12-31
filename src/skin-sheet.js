// skin-sheet.js — the page's own figure of a surface as one sheet that wears the print. Pure: no DOM, no WebGL.
//
// His notes of Tue 22 Dec 2026: 12:23, at o*333, "in the 3D view, the pattern selector is not there. So maybe add the pattern
// selector when feasible"; 12:55, at o2223, "when I'm switching to shape view it doesn't carry over my fan pattern. When visualizing
// surfaces, I want to be able to switch between surfaces and keep the pattern."
//
// Unfold opens a surface from a sheet that lies on the page's figure point for point (unfold-figure.js, mapLead at 0). That sheet,
// closed, is the figure: here it is taken as it lies there, once for each surface and in the shape the surface has at home, and every
// point of it is told its place in the pattern (skin-map.js). A slider of Length or Twist moves the places and not the figure.
// The sheet's triangles are cut along the lines where the map has a crease, the cuts between the pairs of pants, and finer where it
// draws them out (skin-cut.js).
//
// On a flat or a round surface the tile is a piece of the pattern itself, moved and at most stretched (skin-rigid.js); on a strip and a rosette, which run on
// without end, and on what is all funnel, it is told by skin-open.js. And a hyperbolic surface with a cross-cap among other ends has a sheet of its own (skin-cross.js).
//
// Where a hyperbolic surface has no unfolding, or none whose sheet lies on its figure, a sheet is made for the figure itself (skin-twin.js).
//
// A sheet tells its places by the pairs of pants that the surface has as it opens. Cut another way, by hand or by an address, a surface is shown on the shape that is
// cut (body-figure.js), where every point keeps the place it had, and has no sheet here. Until Thu 24 Dec 2026 one was laid anew by the new cuts: another print than
// before the cut, drawn out as long as those are, and on a pillow of seventeen points five seconds of work in the middle of a press.
//
//   unfoldKeyOf(model)      the key of its unfolding (unfold.js), or null
//   sheetKeyOf(model)       the key of the sheet that its painted figure is made of, or null: no two surfaces with figures unlike each other have the same
//   opensKeyOf(model)       the key that it unfolds by, or null: that of its unfolding, or of its painted figure, which opens as it stands (open-unfold.js)
//   wearsPrint(model)       is there such a sheet for it: the drawing's id, one for each geometry (PAINTED), or '' (asked often, and answered without the sheet)
//   wornShape(model, cell)  what the printed pass draws (gl3-printed.js), or null

import { openEndsOf } from './rim.js';
import { buildUnfold, canUnfold } from './unfold.js';
import { crossKeyOf, crossPlaces, crossSheet } from './skin-cross.js';
import { isOpenScene, isTubeKey, openKeyOf, openMap, openScene, tubePlaces, tubeSheet } from './skin-open.js';
import { hypUnfoldKey } from './unfold-hyp.js';
import { sphUnfoldKey } from './unfold-sph.js';
import { openUnfoldKey } from './unfold-open.js';
import { placeOnFigure } from './unfold-figure.js';
import { mapLead } from './unfold-first-leg.js';
import { closedSeams, computeSeamNormals } from './double-mesh.js';
import { oneSided, sidesOf } from './seam-light.js';
import { sigOf, makeModel, piecesOf, cutsOf, madeCut, featuresOf } from './model.js';
import { build } from './figure-layout.js';
import { pose } from './figure.js';
import { named, placesAt, skinMap } from './skin-map.js';
import { hasSheet, twinSheet } from './skin-twin.js';
import { createSheet } from './skin-cut.js';
import { evened, onLines, withRimsSewn } from './skin-even.js';
import { lightOf, smoothed } from './skin-smooth.js';
import { rimLines } from './skin-ball.js';
import { flatMap, roundMap } from './skin-rigid.js';
import { asItOpens } from './skin-hand.js';
import { geometry, isArc, isCross, isGeoStale, isMirror, LEN_MAX, LEN_MIN } from './tree.js';
import { I3, dist, inv, mul, toOrigin, unitPt } from './hyp.js';
import { det3, transpose3 } from './gl-math.js';
import { createRest, keep, whole } from './in-steps.js';

const keys = new WeakMap();
/** The key of a surface's unfolding, by its geometry; null where it has none. */
export function unfoldKeyOf(m) {
  if (!m || !m.st) return null;
  if (keys.has(m.st)) return keys.get(m.st);
  const key = m.kind === 'H' ? hypUnfoldKey(sigOf(m)) : m.kind === 'S' ? sphUnfoldKey(sigOf(m)) : m.kind !== 'E' ? null
    : !m.euclid ? '2222' : m.st.frieze || m.st.rosette ? openUnfoldKey(sigOf(m)) : m.st.key;
  keys.set(m.st, key && canUnfold(key) ? key : null);
  return keys.get(m.st);
}

const twins = new WeakMap(), TWIN = 'twin:', twinKeys = new Map();
/**
 * The key of the sheet that a surface's painted figure is made of, which its places and its cuts are remembered by; no two surfaces with figures unlike each other have the same.
 * With a cross-cap among other ends the sheet is one of its own (skin-cross.js), and on what is all funnel and on the plane with no symmetry (skin-open.js). Else the key is the
 * unfolding's, or, where there is none, one of the signature's own (skin-twin.js). null for a surface with none of them.
 */
export function sheetKeyOf(m) {
  const key = crossKeyOf(m) || openKeyOf(m) || unfoldKeyOf(m);
  if (key || !m || m.kind !== 'H' || m.st.X || m.st.elementary) return key;
  if (!twins.has(m.st)) {
    const sig = sigOf(m), word = TWIN + JSON.stringify(sig, (_, x) => (x === Infinity ? 'i' : x));
    if (!twinKeys.has(word)) twinKeys.set(word, hasSheet(makeModel(sig)) ? word : null);
    twins.set(m.st, twinKeys.get(word));
  }
  return twins.get(m.st);
}

/**
 * The key that a surface unfolds by. Where no sheet of paper is made for it (o∗642, his note of Wed 23 Dec 2026; 783 of the 6,008 with up to five features) it is that of the painted figure,
 * which opens as it stands. null where there is no tile to lay flat: what is all funnel, and the plane with no symmetry.
 */
export const opensKeyOf = (m) => unfoldKeyOf(m) ?? (openKeyOf(m) || !wearsPrint(m) ? null : sheetKeyOf(m));

/** The page's own figure, painted: its id among the Surface's drawings, by the surface's geometry. */
export const PAINTED = Object.freeze({ H: 'painted', E: 'painted-flat', S: 'painted-round' });
export const isPainted = (id) => id === PAINTED.H || id === PAINTED.E || id === PAINTED.S;

/**
 * Which sheet a hyperbolic surface wears that could have either: the one made for its figure (true), or its own unfolding's, as it was until Thu 24 Dec 2026. The first has a
 * third of the points, lies more evenly, and is whole where a mirror stands beside a handle or a cusp runs up its horn. An Unfold that starts from its own sheet
 * begins on the second: then the print would move a little as it is taken up.
 */
const MADE_FIRST = true;

const sheets = new Map();                                                    // by the unfolding's key: the sheet as it lies on the figure, or null

/** Lines end to end, as few as they make: [{ points, closed }]. */
function joined(lines) {
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-3, left = lines.slice(), out = [];
  while (left.length) {
    let run = left.pop();
    for (let more = true; more;) {
      more = false;
      const a = run[0], b = run[run.length - 1];
      for (let k = 0; k < left.length && !more; k++) {
        const l = left[k], p = l[0], q = l[l.length - 1], on = near(b, p) ? [...run, ...l.slice(1)] : near(b, q) ? [...run, ...l.slice(0, -1).reverse()] : near(a, q) ? [...l, ...run.slice(1)] : near(a, p) ? [...l.slice(1).reverse(), ...run] : null;
        if (on) { run = on; left.splice(k, 1); more = true; }
      }
    }
    out.push({ points: run, closed: run.length > 3 && near(run[0], run[run.length - 1]) });
  }
  return out;
}

/**
 * The sheet of a surface on the page's figure of it at home: { scene, home, pose, pos (in the figure's own world), centre, radius, rails, seams, featOf }; null where
 * it does not lie on it. rails: its mirrors' rims; seams: the lines it passes through itself along (a cross-cap's). featOf(cls): the end of the
 * surface ({ f } or { k }) that the class cls of the sheet's marked points stands on; numberOf(cls): the same feature by its number (model.js, featuresOf), of a flat or a round surface's.
 */
function* sheetOf(model, rest, plain = false) {
  const key = sheetKeyOf(model);
  if (!key) return null;
  if (sheets.has(key) && !plain) return sheets.get(key);
  let sheet = null;
  yield;
  try {
    if (crossKeyOf(model)) sheet = yield* crossSheet(model, { joined });
    else {
      const m = makeModel(sigOf(model)), view = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) }, feats = featuresOf(m), P = pose(build(view), view);
      yield;
      let scene = null, on = null;
      const made = m.kind === 'H' && !m.st.X && !isTubeKey(key), twin = made && MADE_FIRST ? yield* twinSheet(m, P, rest, plain) : null;
      yield;
      if (isTubeKey(key)) on = yield* tubeSheet(key, P, { laid, feats });
      else if (!twin && !key.startsWith(TWIN)) {
        scene = m.kind === 'E' ? openScene(key) : buildUnfold(key, { bare: true });
        yield;
        on = scene && (scene.edges.length || !isOpenScene(scene) ? yield* laid(scene, P, feats) : { pos: scene.pos, featOf: () => null, rails: [], seams: [] });
      }
      const own = on ? null : twin || (made && !MADE_FIRST ? yield* twinSheet(m, P, rest, plain) : null);
      if (own) { scene = own.scene; on = { pos: own.pos, featOf: own.featOf, rails: joined(own.rails), seams: [], stand: own.stand, folds: own.folds, spikes: own.spikes }; }
      if (on) sheet = { scene, home: m, pose: P, ...on, centre: P.centre, radius: P.radius, ends: openEndsOf(P) };
    }
  } catch { sheet = null; }
  return keep(sheets, key, sheet);
}
/** Unfold's closed sheet, laid on a figure: { pos, featOf, rails, seams }, or null. */
function* laid(scene, P, feats) {
  const place = placeOnFigure(scene, { pose: P, feats });
  if (!place || !(place.sets || place.exact)) return null;
  yield;
  mapLead(scene, place, 0);
  const at = place.match || new Map(), p = [0, 0, 0], q = [0, 0, 0];
  const stand = (arr) => { const out = new Float32Array(arr.length); for (let i = 0; i < arr.length; i += 3) { p[0] = arr[i]; p[1] = arr[i + 1]; p[2] = arr[i + 2]; place.toWorld(p, q); for (let k = 0; k < 3; k++) out[i + k] = q[k]; } return out; };
  const lineOf = (arr) => { const a = stand(arr); return Array.from({ length: a.length / 3 }, (_, i) => [a[3 * i], a[3 * i + 1], a[3 * i + 2]]); };
  return {
    pos: stand(scene.pos.subarray(0, 3 * scene.n)), featOf: (cls) => (feats[at.get(cls)] || {}).end, numberOf: (cls) => at.get(cls),
    rails: joined(scene.edges.filter((e) => e.mirror).map((e) => lineOf(e.out))), seams: (place.pinch || []).map((l) => ({ points: lineOf(l), closed: false })),
  };
}

/** The middle of the smallest disc of the hyperbolic plane that holds the points P (three numbers to each), near enough: of some thousands of them, where there are more. */
function middleOf(all) {
  const by = Math.ceil(all.length / 3 / 4000), P = by > 1 ? new Float64Array(3 * Math.ceil(all.length / 3 / by)) : all;
  for (let i = 0; by > 1 && i < P.length; i++) P[i] = all[i % 3 + 3 * by * Math.floor(i / 3)];
  let c = [0, 0, 1];
  // (Badoiu and Clarkson: a step toward the farthest point, shorter each time)
  for (let k = 1; k <= 60; k++) {
    const [x, y, z] = c;
    let at = 0, most = -Infinity;
    for (let i = 0; i < P.length; i += 3) { const d = -(x * P[i] + y * P[i + 1] - z * P[i + 2]); if (d > most) { most = d; at = i; } }
    const far = P.subarray(at, at + 3), d = dist(c, far), t = d / (k + 1), a = Math.sinh(d - t), b = Math.sinh(t);
    if (!(d > 1e-9)) break;
    c = unitPt([a * x + b * far[0], a * y + b * far[1], a * z + b * far[2]]);
  }
  return c;
}

/** A closed sheet's triangles run round as its geometry has them: outward from the figure on a flat surface, inward on the others (gl3-shaders.js, `front`). */
function runRound({ pos, tri }, c, flat) {
  // (which way they run: by the volume they enclose about the figure's middle c)
  let v = 0;
  for (let t = 0; t < tri.length; t += 3) {
    const a = 3 * tri[t], b = 3 * tri[t + 1], d = 3 * tri[t + 2], x = pos[a] - c[0], y = pos[a + 1] - c[1], z = pos[a + 2] - c[2], p = pos[b] - c[0], q = pos[b + 1] - c[1], r = pos[b + 2] - c[2], k = pos[d] - c[0], l = pos[d + 1] - c[1], m = pos[d + 2] - c[2];
    v += x * (q * m - r * l) - y * (p * m - r * k) + z * (p * l - q * k);
  }
  const T = tri.slice();
  if (v > 0 !== flat) for (let t = 0; t < T.length; t += 3) { const x = T[t + 1]; T[t + 1] = T[t + 2]; T[t + 2] = x; }
  return T;
}
/** The same with the normals, by the triangles' areas. one: it has one side alone */
function lit({ pos, tri }, c, flat, one) {
  const T = runRound({ pos, tri }, c, flat), norm = new Float32Array(pos.length), { seams, signs } = one ? sidesOf(pos, T) : { seams: closedSeams(pos), signs: null };
  computeSeamNormals({ pos, tri: T, norm }, seams, signs);
  return { pos, norm, tri: T };
}

const meshes = new Map(), folds = new Map();
/** The mesh of a flat or a round surface's sheet, kept. */
function meshOf(sheet, at) {
  if (meshes.has(at)) return meshes.get(at);
  // (an open plate has no inside: its front is the side toward the eye, the way out from a point far behind it)
  const { M, hyp } = sheet.scene, c = sheet.centre, open = isOpenScene(sheet.scene), plate = open && (hyp.W.fold === 'disc' || hyp.W.fold === 'fan');
  const mesh = { tile: M.xy, ...lit({ pos: sheet.pos, tri: sheet.pos.length > 3 * 65535 ? Uint32Array.from(M.tri) : Uint16Array.from(M.tri) }, plate ? [c[0], c[1] - 9 * sheet.radius, c[2]] : c, sheet.home.kind === 'E', oneSided(sheet.home)) };
  return keep(meshes, at, mesh);
}
/** The piece of the tile that each point of a flat or a round sheet is on, where its scene tells it. */
const pieceOf = ({ scene: { M, n } }) => (M.cell && M.cell.length === n ? M.cell : null);
/** An edge of the sheet is no longer than this in the pattern, where halving it twice can see to that (in the plane's own unit): a line of a print bends with the map, and is drawn by straight pieces as long as the edges. */
const LONGEST = 0.2;
/** A waist has so many edges at the least. (Where an end fades at a horocycle every edge along that has a line of its own.) */
const WAIST = 4;
/**
 * The waists of the funnels of a sheet that is cut, each a line of the cell as the map's creases are: along its edges the surface is on the one side and what lies beyond it, and fades, on the other. They stay in the
 * mesh as the creases do. Until Thu 24 Dec 2026 a dozen of the edges along the waist of 24f were given up for the other diagonal as the sheet was evened, and the ring that a print has there stood up to six thousandths
 * of the body off it at those: it was ragged.
 */
function waistsOf({ U, tri, fade }) {
  const out = [];
  if (!fade) return out;
  // (the edges beside a triangle that fades first, and then those of them with a triangle that does not: they are few, and all edges of the sheet in one list were up to 20 ms of work at once)
  const beside = new Set(), on = new Uint8Array(fade.length), key = (a, b) => (a < b ? a * 4194304 + b : b * 4194304 + a);
  for (let j = 0; j < tri.length; j += 3) for (let q = 0; q < 3; q++) { const a = tri[j + q], b = tri[j + ((q + 1) % 3)]; if (!fade[tri[j + ((q + 2) % 3)]] || fade[a] || fade[b]) continue; beside.add(key(a, b)); on[a] = on[b] = 1; }
  for (let j = 0; j < tri.length; j += 3) for (let q = 0; q < 3; q++) {
    const a = tri[j + q], b = tri[j + ((q + 1) % 3)];
    if (!on[a] || !on[b] || fade[tri[j + ((q + 2) % 3)]] || !beside.has(key(a, b))) continue;
    const [x, y, z, u, v, w] = [U[3 * a], U[3 * a + 1], U[3 * a + 2], U[3 * b], U[3 * b + 1], U[3 * b + 2]], l = [y * w - z * v, z * u - x * w, y * u - x * v], long = Math.sqrt(Math.max(1e-300, l[0] ** 2 + l[1] ** 2 - l[2] ** 2));
    const had = out.find(({ line: o }) => Math.abs(Math.abs(o[0] * l[0] + o[1] * l[1] - o[2] * l[2]) / long - 1) < 1e-6);
    if (had) had.many++; else out.push({ line: l.map((q) => q / long), many: 1 });
  }
  return out.filter(({ many }) => many >= WAIST).map(({ line }) => line);
}
/**
 * The mesh of a hyperbolic surface's sheet, cut by its map as the surface is first met (`map`), and the same at every Length and Twist after. `sliding`: the collars whose pattern
 * a twist may slide, which are cut in rows; `shapes`: the map's place at other shapes of the surface, which its triangles are proofed at (skin-even.js).
 */
function* cutMesh(sheet, map, sliding, shapes, slid, rest) {
  // (a kaleidoscope's tile has its half funnels' collars beside it, and not sewn to it)
  const { hyp } = sheet.scene, all = hyp.handle || !hyp.mesh.fade ? sheet.scene : { ...sheet.scene, hyp: { ...hyp, mesh: { ...hyp.mesh, tri: withRimsSewn(hyp.mesh) } } }, lines = [...map.lines, ...(sheet.folds || [])], on = yield* onLines(all, sheet.pos, lines, rest), cutting = createSheet(on.scene, on.pos);
  for (const line of lines) { yield* rest(); cutting.cut([line]); }
  yield* rest();
  cutting.refine(map.place, LONGEST);
  yield* rest();
  const deepIn = (u, leaf, id) => { const d = map.deepIn(u, leaf, id); return id !== undefined || !d || sliding.includes(d.id) ? d : null; };
  const whole = cutting.done(), stay = [...lines, ...waistsOf(whole)], even = yield* evened(whole, map.place, stay, deepIn, shapes, rest), { stand, spikes, centre, radius } = sheet;
  yield* rest();
  if (!stand) { const { sides, seen, ...cut } = even; return { ...cut, ...lit(cut, centre, false, oneSided(sheet.home)) }; }
  // (where the figure is known between the sheet's points too, they go onto it: Unfold's own scenes have only their points)
  // (a crown laid out once more is proofed all along the sliders at the end, and before that at none of the shapes near by: an edge that could not be halved for one of those stayed as long as it was, and a flat splinter on it stood up out of the figure)
  const again = !!sheet.scene.slips, near = again ? [] : shapes;
  const { together, up, ...cut } = yield* smoothed({ ...even, seen: even.seen.slice(0, 1 + near.length) }, { stand, spikes, W: hyp.handle.W, places: [map.place, ...near], again, slid, lines: stay, deepIn, size: radius }, rest);
  yield* rest();
  const tri = runRound(cut, centre, false), norm = yield* lightOf(cut.pos, tri, together, up, rest);
  yield* rest();
  return { ...cut, tri, norm, rails: joined(rimLines(hyp.handle.W, { ...cut, n: cut.piece.length }, cut.pos)) };
}

/** The surface with something changed in its cuts: change(c) is what of the cut c. (No Twist slides a mirror, a cross-cap or a crown's arc: tree.js, setTwist. An arc has a number there that says how it lies.) */
function recut(m, change) {
  const { cuts } = m.st, st = { ...m.st, cuts: Object.fromEntries(Object.entries(cuts).map(([c, x]) => { const now = { ...x, ...change(x) }; return [c, isArc(m.st, c) || isMirror(m.st, c) || isCross(m.st, c) ? { ...now, tw: x.tw } : now]; })) };
  return { ...m, st, geo: geometry(st) };
}
/** With no twist in any cut: where the sheet's triangles are cut to, for a twist shears them. */
const untwisted = (m) => recut(m, () => ({ tw: 0 }));
/**
 * Four other shapes of the surface, by the same sliders, where the sheet's triangles are to keep their way round too: every other Length 1.4 times as long with a Twist of 0.3, and the rest
 * 0.75 times with one the other way; those about; and all of them as long as they are, with a Twist of 0.3 either way.
 */
const others = (m) => {
  const ids = Object.keys(m.st.cuts).filter((c) => m.st.cuts[c].vis), turned = (c, by) => (c.tw || 0) + by;
  if (!ids.length) return [];
  const stretched = [0, 1].map((k) => { let i = k; return recut(m, (c) => (!c.vis ? {} : i++ % 2 ? { len: 0.75 * c.len, tw: turned(c, -0.3) } : { len: 1.4 * c.len, tw: turned(c, 0.3) })); });
  return [...stretched, ...[0.3, -0.3].map((by) => recut(m, (c) => (c.vis ? { tw: turned(c, by) } : {})))];
};

/** So long, every Length alike, and with half a turn either way, is a surface proofed at whose print slides by no rows of its sheet (skin-map.js, slipsBy). A triangle that is upright at both Twists is so between them; and the longer the cut the nearer together the Lengths, for the collar beside it is as much the narrower. */
const LENGTHS = [LEN_MAX, 6.3, 5.5, 4.5, 3.2, 2.2, 1.5, 0.95, 0.72, LEN_MIN];
/** Those shapes; and where there are several sliders each of them moved alone, as a hand does it: to both ends of its way and a little way from home. */
const slidden = (m) => {
  const own = Object.values(m.st.cuts).filter((c) => c.vis), row = (len, by, one = null) => [by, -by].map((tw) => recut(m, (c) => (c.vis && (!one || c === one) ? { len, tw } : {})));
  return [...(own.length ? LENGTHS : []).map((len) => row(len, 0.5)), ...(own.length > 1 ? own : []).flatMap((o) => [row(LEN_MAX, 0.5, o), row(1.3 * o.len, 0.2, o), row(LEN_MIN, 0.5, o)])];
};

/** More of a print than this turned over at home, as a share of it, could be seen. */
const WRONG = 1e-7;
/** Where the points of a hyperbolic surface's sheet lie in the pattern: { mesh, P (three numbers a point), frame (carries them to the home frame), sheet }, or null. */
function* sheetPlaces(model, sheet, key, rest) {
  if (!sheet.scene.hyp || !sheet.scene.hyp.mesh) return null;
  const m = isGeoStale(model) ? { ...model, geo: geometry(model.st) } : model;
  const prefer = named(sheet.featOf);
  // (which end goes on which is settled once, by the shape that the surface has at home)
  const first = () => skinMap(sheet.home, sheet.scene, prefer, folds.get(key) || null);
  if (!folds.has(key)) { const f = first(); folds.set(key, f && f.fit); }
  const as = folds.get(key), map = as && skinMap(m, sheet.scene, prefer, as);
  if (!map) return null;
  // (a cut that no slider moves at home may have been twisted while the scissors had it: joined again it slides too, and the sheet is cut once more, for the Lengths it has now)
  const left = Object.entries(m.st.cuts).filter(([, c]) => !c.vis && Math.abs(c.tw || 0) > 1e-9).map(([id, c]) => id + ':' + c.len.toFixed(3)), at = [key, map.sliding.join(), left.join(), sheet.scene.slips ? 'slips' : ''].join('|');
  let mesh = meshes.get(at);
  if (!mesh) {
    yield;
    const f = first(), alike = f && f.sliding.join() === map.sliding.join(), on = alike ? sheet.home : untwisted(m);
    const by = alike ? f : skinMap(on, sheet.scene, prefer, as) || map, shapes = [], { slips } = sheet.scene;
    const maps = function* (list) { const out = []; for (const x of list) { yield* rest(); const other = skinMap(x, sheet.scene, prefer, as); if (other) out.push(other); } return out; };
    // (where the whole way of the sliders is proofed at the end, two of the four near by do to thin the sheet out)
    const near = yield* maps(others(on));
    for (const x of slips ? near.slice(0, 2) : near) shapes.push(x.place);
    const far = [];
    for (const row of slips ? slidden(on) : []) { const got = yield* maps(row); if (got.length) far.push(got); }
    // (and at the four near by, whose Lengths are not alike, and at home itself)
    if (slips) far.push(...near.map((x) => [x]), [by]);
    yield* rest();
    mesh = keep(meshes, at, yield* cutMesh(sheet, by, map.sliding, shapes, far.length ? { many: far.flat().length, at: placesAt(far) } : null, rest));
    // (a crown laid out once more (skin-mouth.js) whose print is turned over anywhere at home, as where the map itself runs back on itself between corners of large orders, is not: the surface has the sheet that it had without)
    if (slips && mesh.wrong > WRONG) { meshes.delete(at); return yield* sheetPlaces(model, yield* sheetOf(model, rest, true), key, rest); }
  }
  const n = mesh.piece.length, P = new Float64Array(3 * n), u = [0, 0, 0], p = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    if (!(i & 127)) yield* rest();
    for (let k = 0; k < 3; k++) u[k] = mesh.U[3 * i + k];
    map.place(u, mesh.piece[i], p, mesh.deep[i]);
    for (let k = 0; k < 3; k++) P[3 * i + k] = p[k];
  }
  return { mesh, P, frame: map.frame, sheet };
}

/**
 * The places of the sheet's points in the pattern: { mesh: { pos, norm, uv, places, tri, tile, fade, piece, cellAt }, home, sheet }; `home` carries a place of the
 * mesh's flat picture (uv), as a vector, into the pattern's home frame; `places`: those vectors in full, three numbers a point; `tile`: where each point is on
 * Unfold's own flat tile; `piece`: the piece of the tile it is on, 0 the cell, which stands behind on a figure with a front and a back, and the others its mirror images; `cellAt`: its place in the cell, three numbers a point. Null where there is no such map.
 */
const placed = {
  * H(model, sheet, key, rest) {
    // (a sheet of skin-cross.js tells its places in a frame of their own, `from`)
    const got = sheet.cross ? yield* crossPlaces(model, sheet, { middleOf, pause: rest }) : sheet.tube ? { mesh: sheet, P: yield* tubePlaces(model, sheet) } : yield* sheetPlaces(model, sheet, key, rest);
    if (!got || !got.P.every(Number.isFinite)) return null;
    yield* rest();
    const { mesh, P, from, frame = I3, sheet: own = sheet } = got, n = P.length / 3, W = from ? I3 : toOrigin(middleOf(P)), uv = new Float32Array(2 * n), places = new Float64Array(3 * n);
    let far = 1;
    for (let i = 0; i < n; i++) {
      if (!(i & 2047)) yield* rest();
      // (put on the hyperboloid anew: from a patch far from the middle the sums come to it only by so many digits, and how far apart two places are is told by the difference of far larger numbers)
      const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2], a = W[0] * x + W[1] * y + W[2] * z, b = W[3] * x + W[4] * y + W[5] * z, out = Math.sqrt(1 + a * a + b * b), k = 1 / (1 + out);
      uv[2 * i] = a * k; uv[2 * i + 1] = b * k;
      places[3 * i] = a; places[3 * i + 1] = b; places[3 * i + 2] = out;
      far = Math.max(far, out);
    }
    return { mesh: { pos: mesh.pos, norm: mesh.norm, uv, places, tri: mesh.tri, tile: mesh.tile, fade: mesh.fade, piece: mesh.piece, cellAt: mesh.U }, home: mul(frame, inv(from || W)), from: mul(from || W, inv(frame)), reach: Math.acosh(far), wide: Math.sqrt((far - 1) / (far + 1)), rails: mesh.rails, sheet: own };
  },
  * E(model, sheet, key) {
    // (a slider of Length stretches the print on the figure: the way it lies is the one the surface opens with)
    // (and which corner is which goes by the features' numbers. A mirror's corner is an end { k } and was asked for its f until Wed 30 Dec 2026: ∗2222's print had each of them at the next one's name)
    const open = isOpenScene(sheet.scene) ? openMap(model, sheet.scene.hyp.W) : null;
    if (!open && !folds.has(key)) folds.set(key, flatMap(sheet.home, sheet.scene, sheet.numberOf));
    const as = folds.get(key), map = open ? { M: null } : as && flatMap(model, sheet.scene, sheet.numberOf, as);
    if (!map) return null;
    const { xy } = sheet.scene.M, n = xy.length >> 1, uv = new Float32Array(2 * n), places = new Float64Array(3 * n), { pos, norm, tri, tile } = meshOf(sheet, key);
    const [a, b, x, c, d, y] = map.M || [], at = open || ((p, q, out, o) => { out[o] = a * p + b * q + x; out[o + 1] = c * p + d * q + y; });
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, wide = 0;
    for (let i = 0; i < n; i++) { at(xy[2 * i], xy[2 * i + 1], places, 3 * i); const p = places[3 * i], q = places[3 * i + 1]; x0 = Math.min(x0, p); x1 = Math.max(x1, p); y0 = Math.min(y0, q); y1 = Math.max(y1, q); }
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    for (let i = 0; i < n; i++) { uv[2 * i] = places[3 * i] -= mx; uv[2 * i + 1] = places[3 * i + 1] -= my; places[3 * i + 2] = 1; wide = Math.max(wide, Math.hypot(uv[2 * i], uv[2 * i + 1])); }
    return { mesh: { pos, norm, uv, places, tri, tile, piece: pieceOf(sheet) }, home: [1, 0, mx, 0, 1, my, 0, 0, 1], from: [1, 0, -mx, 0, 1, -my, 0, 0, 1], wide, sheet };
  },
  * S(model, sheet, key) {
    const R = roundMap(model, sheet.scene, sheet.numberOf), X = sheet.scene.hyp.W && sheet.scene.hyp.W.mesh.X;
    if (!R || !X) return null;
    // (the tile's middle stands at the pole of its own frame, and of the flat picture)
    const uv = new Float32Array(2 * sheet.scene.n), { pos, norm, tri, tile } = meshOf(sheet, key);
    let wide = 0;
    for (let i = 0; i < sheet.scene.n; i++) { const k = 1 / (1 + X[3 * i + 2]); uv[2 * i] = X[3 * i] * k; uv[2 * i + 1] = X[3 * i + 1] * k; wide = Math.max(wide, Math.hypot(uv[2 * i], uv[2 * i + 1])); }
    return { mesh: { pos, norm, uv, places: Float64Array.from({ length: 3 * sheet.scene.n }, (_, i) => X[i]), tri, tile, piece: pieceOf(sheet) }, home: R, from: transpose3(R), wide, sheet };
  },
};

const cutsKeyOf = (st) => st.pants.map((p) => p.map((e) => { const c = e.c === undefined ? null : st.cuts[e.c]; return [e.f, e.k, !c ? '' : c.o !== undefined ? 'o' + e.c : c.mir !== undefined || c.cross !== undefined || c.crown !== undefined ? 'c' + e.c : 'c'].join('.'); }).join()).join(';');
const said = new WeakMap();
/** Everything of the model that its places in the pattern depend on, in a word; kept with the state, which is asked for it many times a frame. */
function shapeKeyOf(m, key) {
  const { st } = m, had = said.get(st);
  if (m.kind === 'S') return key;
  if (m.kind === 'E') return `${key}|${st.len}|${st.tw || 0}`;
  if (had && had.key === key && had.ver === st._cutsVer && had.root === st.root) return had.at;
  const at = `${key}|${st.root}|${st.pants.map((p) => p.map((e) => [e.f, e.k, e.c, e.s].join('.')).join()).join(';')}|${Object.entries(st.cuts).map(([c, x]) => [c, x.len, x.tw].join(':')).join()}`;
  said.set(st, { key, ver: st._cutsVer, root: st.root, at });
  return at;
}
const worn = new Map(), homes = new Map(), found = new Map();
/** Is a surface cut as it opens, into the same pairs of pants? */
function cutAsItOpens(m, key) {
  if (m.kind !== 'H') return true;
  if (!homes.has(key)) homes.set(key, cutsKeyOf(makeModel(sigOf(m)).st));
  return homes.get(key) === cutsKeyOf(m.st);
}

/** Which way round the sheet's triangles run where they lie in the pattern: 'up', as the pattern is seen, so that their front shows the pattern and their back its mirror image; or 'down', the other way about. */
function wayRound({ mesh: { uv, tri }, home }) {
  let sum = 0;
  for (let t = 0; t < tri.length; t += 3) {
    const a = 2 * tri[t], b = 2 * tri[t + 1], c = 2 * tri[t + 2];
    sum += (uv[b] - uv[a]) * (uv[c + 1] - uv[a + 1]) - (uv[b + 1] - uv[a + 1]) * (uv[c] - uv[a]);
  }
  return sum * det3(home) > 0 ? 'up' : 'down';
}

export function* placesOf(model) {
  const key = sheetKeyOf(model);
  if (!key || !cutAsItOpens(model, key)) return null;
  const at = shapeKeyOf(model, key);
  if (worn.has(at)) return worn.get(at);
  const rest = createRest(), sheet = yield* sheetOf(model, rest);
  let out = null;
  try { out = sheet && (yield* placed[model.kind](model, sheet, key, rest)); } catch { out = null; }
  if (out) { out = asItOpens(out, model); out.front = wayRound(out); }
  found.set(key, !!out);
  return keep(worn, at, out);
}

/**
 * Does the page's figure of this surface wear the print? Asked of every surface as it is taken up, in whatever view, and so answered without the
 * sheet: as it opens it does. Cut another way it has none of its own.
 */
export function wearsPrint(model) {
  const key = model && model.st && PAINTED[model.kind] ? sheetKeyOf(model) : null;
  return key && found.get(key) !== false && cutAsItOpens(model, key) ? PAINTED[model.kind] : '';
}

/** A surface's pieces and cuts, by their ends alone and not by any Length or Twist. */
const cutsWord = (m) => JSON.stringify([piecesOf(m).map((p) => [p.shape || '', p.ends.map((e) => [e.f, e.k, e.c, e.s])]), cutsOf(m).map((c) => [c.id, c.sides])]);
const underScissors = new WeakMap(), homeWords = new Map();
/**
 * Does the painted figure itself keep its print under the scissors? Where the surface opens with them on, with the cuts it has at home: his yes of Wed 23 Dec 2026 to
 * "should surfaces that open with the scissors on also wear their print?". The figure is whole there, and stands as the sheet does, so its names and its points
 * to tap stand where they are. And where there is no cut at all: the scissors stay on from one surface to the next, and 532, 2222, × and 23∞, which nobody can cut, stood bare then
 * between two that wear theirs (Thu 24 Dec 2026). One that comes apart does so on a shape of its own (page-body.js).
 */
export function wornUnderScissors(model) {
  if (!wearsPrint(model)) return false;
  const { st } = model, rev = model._rev || 0, had = underScissors.get(st);
  if (had && had.rev === rev) return had.yes;
  const sig = sigOf(model), key = model.kind + JSON.stringify(sig);
  if (!homeWords.has(key)) { const home = makeModel(sig); homeWords.set(key, cutsOf(home).some(madeCut) ? cutsWord(home) : ''); }
  const word = homeWords.get(key), yes = word ? word === cutsWord(model) : !cutsOf(model).some(madeCut);
  underScissors.set(st, { rev, yes });
  return yes;
}

/**
 * The figure as the printed pass has its shapes (printed-unfold.js): one closed mesh, standing in the figure's own world.
 *   kappa    1, 0 or −1: the geometry its places are told in
 *   home     carries a place, as a vector, into the pattern's home frame (the page's world with the view taken off); `from` the other way
 *   front    'up' or 'down': does the front of its triangles show the pattern as it is seen, or its mirror image (wayRound)
 *   wide     how far the farthest place is from the middle of the mesh's flat picture; `reach` the same on the hyperbolic plane
 *   ends     what of it runs on for ever, and fades (rim.js, openEndsOf)
 *   view     carries it to where the print's texture has it: the page's picture; on a flat surface the texture is one repeat of it (cell)
 */
export function wornShape(model, cell = null) {
  const p = whole(placesOf(model));
  if (!p) return null;
  const V = model.st.view, kappa = model.kind === 'H' ? 1 : model.kind === 'E' ? 0 : -1;
  let view = mul(V, p.home);
  if (!kappa) { const [a, b, c, d] = cell?.inverse ?? [1, 0, 0, 1]; view = mul([a, -c, 0.5, b, -d, 0.5, 0, 0, 1], view); }
  // (the mesh is the same thing as long as the figure is: another one is sent to the card anew, and in each picture of a drag it was, 28 to 160 MB a second of them)
  return { id: PAINTED[model.kind], kappa, front: p.front, mesh: (p.at ??= { at: () => p.mesh }), view, camera: () => I3, home: p.home, from: p.from, reach: p.reach, wide: p.wide, start: [0, 0, 0, 1], sheet: p.sheet, centre: p.sheet.centre, radius: p.sheet.radius, rails: p.rails || p.sheet.rails, seams: p.sheet.seams, ends: p.sheet.ends };
}
