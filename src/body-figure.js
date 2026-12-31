// body-figure.js — the closed shape of a surface as the page shows it and cuts it: whole, or with its cuts open and the pieces a little apart.
//
// His ask of Wed 23 Dec 2026, 23:06: "Right now, if I'm looking at O's, the translation ones, it just jumps to a completely different shape. … the Fenchel–Nielsen
// cut thing looks good, but it uses a different shape than default. Ideally, use the same shape, and the cut functionality works with it."
//
// Until then the scissors put the page's bare figure in place of oo's and ooo's smooth shapes as soon as two ends were chosen, and any other cut than those a surface
// opens with had no smooth shape at all. Now the shape he looks at is the one that is cut. Its mesh is opened along the cuts (body-cut.js), a slider moves the pattern
// on it (body-map.js), and a cut of his own opens on it where the loop lay.
//
// The figure goes with the page's surface through all he does to it. The printed pass (gl3-printed.js) asks it for `record`, as it asks printed-unfold.js for a shape
// that is not cut; the stage tells it how far the cuffs are out (stand), and asks it for the colours of the cuffs, for the marks, and for what a tap meets.
// Pure: no DOM, no WebGL.
//
//   printedNow(model, cell, hand)    the shape that wears its print now: the figure's, or the one a surface has with no cut (printed-unfold.js); hand: open-hand.js's
//   recordWith(record, other)  such a shape with another view: it goes on standing where the figure stands
//   createBodyFigure(model)    -> figure, or null where the surface has no closed shape in a hyperbolic pattern (body-map.js, bodyFor); figureAhead(model) the same in steps (in-steps.js), for
//                              the page to make it before it is asked for, from a copy of the model as it stands: that one may be slid or dragged meanwhile
//     record(model)            the shape for the printed pass, with the places the model has now
//     cutAs(model)             its cuts are those the model shows: at once while it is closed, and else on their way
//     after(before, model)     the model has been cut another way: the body goes on from where it is
//     foresee(model, ends, over)  in steps: what `after` will ask for when the model as it stands is cut about these two ends. wordOf(model): what it is known by
//     stand(apart, at)         how far the cuffs are out, 0 to 1, at that time: puts the points where they stand. true while a cut is on its way
//     loopAbout(model, ends, over)  the loop that Cut would cut along, about two ends; none for fewer. choose(c): the cut whose card is chosen
//     wayInSight(model, ends, eye)  over: of the ways round two ends (carve.js, Two ways) the one that is in sight, by its number, for an eye that way; 0, the first, where that one is, or none is
//     wound                    of a figure just made: how its print is wound about the model's cuts (body-chain.js, windBy), for the page to know it by from then on
//     twists(c)                the beads of its open cuts, that stand off from each other by the Twist, and the line across the cut c while its Twist is under the hand (body-twist.js)
//     copyWord(), lieOn(word)  under "Time + Color": which copy of the pattern it lies on, for an address
//     whole(model)             in steps: its closed shape as Unfold opens it (open-unfold.js), and formOf(model): what that opening is known by

import { apply, I3, inv, mul } from './hyp.js';
import { asItStands, bodyAfter, bodyNext, bodyOf, fits, foundOn, isJoint, nearAlike, placeOn, placesOf, standOn, tieFor, tieTo, worthBy } from './body-map.js';
import { arcsOn, cutBody, cutting, endAt, facing, hitOn, loopOn, namesOn, numbersOn, shownCuts, spreading, spreadOf } from './body-cut.js';
import { windAnew } from './body-chain.js';
import { dressed } from './body-print.js';
import { openedAs } from './body-open.js';
import { coarse, dashed } from './body-draw.js';
import { sideOf } from './open-shape.js';
import { createTwists, sharesOf, twistsAt } from './body-twist.js';
import { isPillow, makingPillow, pillowWord } from './body-pillow.js';
import { isTorus, makeTorus } from './body-torus.js';
import { createRest, whole as atOnce } from './in-steps.js';
import { doCut, leansAbout, makeModel, sigOf } from './model.js';
import { cloneState, geometry } from './tree.js';
import { wornShape, PAINTED } from './skin-sheet.js';
import { tcEachNow, tcStandAgain, tcStanding } from './tc-kernel.js';
import { tcLive, tcUid } from './tc-store.js';
import { valKey } from './tc-group.js';
import { figureOf, homeShape, ownShape } from './printed-shapes.js';
import { makeUnfold, printedUnfold, turnIn } from './printed-unfold.js';

/** So long a cut takes to open, or to close, ms. */
const OPENS = 900;
/** A tap means an end that lies so near, in the pattern; farther from all of them it means none. */
const NEAR_END = 1.15;
/** A loop is in sight where so much of it faces the eye (body-cut.js, facing). One round a tube that is looked at from the side has twice as much. */
const SEEN = 0.15;
/** And it is over the other side of the shape, and does not wind about it, where it is no longer there than so many times the first. (Two such are as long on the shape, whatever has been slid. The next way about P and S of 2223, which stand beside each other, is 2.7 times as long, and comes round between the two.) */
const WINDS = 1.4;
/** So many of the longer ways are asked, on a shape that has been slid: of 188 that could be seen where the first could not the last was the fifth. (Each is a walk over the hexagons and a loop laid on the shape, five to ten ms) */
const WAYS = 5;

export const printedNow = (model, cell, hand = null) => figureOf(model)?.record(model, cell) ?? printedUnfold(model, cell, hand);
/**
 * The same record with another view, or whatever else of it is said to be another. It goes on living: the rims of its mirrors, its cross-caps' lines and its far ends are asked for as they stand at the time.
 * `{ ...record }` has them as they stood once: made while the pieces were apart, it left the red rim of a crown hanging in front of its neck when they had come together (found Thu 24 Dec 2026).
 */
export const recordWith = (record, other) => Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(record), ...Object.getOwnPropertyDescriptors(other) });

let count = 0;
const smooth = (x) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
/** Everything of a model that the places of its points go by; a slide of the pattern is none of it. */
export const wordOf = ({ st }) => (st.pair ? pillowWord({ st }) : !st.pants ? st.key : `${st.root}|${st.pants.map((p) => p.map((e) => [e.f, e.c, e.s].join('.')).join()).join(';')}|${Object.entries(st.cuts).map(([c, x]) => [c, x.len, x.tw].join(':')).join()}`);

/** For each of the points `at` the number of the mesh's point nearest to it. */
function nearestOf({ X, n }, at) {
  return at.map(([x, y, z]) => {
    let best = 0, least = Infinity;
    for (let i = 0; i < n; i++) { const d = (X[3 * i] - x) ** 2 + (X[3 * i + 1] - y) ** 2 + (X[3 * i + 2] - z) ** 2; if (d < least) { least = d; best = i; } }
    return best;
  });
}
/** The model as it stands now, whatever becomes of it. */
const still = (m) => { const st = cloneState(m.st); return { ...m, st, geo: geometry(st) }; };
/** How the one stands to the other in the home frame: a cut may tell the pattern by another of its hexagons. */
const turnOf = (before, now) => mul(inv(now.st.view), before.st.view);

/** What the Twists of a mesh that is cut are shown by, made with it: worked out in the first picture of the scissors, it was a picture late. */
function* withTwists(cut, pause) { cut.twists = createTwists(cut); yield* cut.twists.ready(pause); return cut; }

export const createBodyFigure = (model) => atOnce(making(model, createRest()));
export function* figureAhead(model) {
  if (isTorus(model)) return makeTorus();
  if (!isPillow(model)) return yield* making(still(model), createRest());
  const st = { ...model.st };
  tcStandAgain(st, tcStanding(model.st));
  return yield* making({ ...model, st }, createRest());
}
function* making(model, pause) {
  // (the one flat surface that a hand can cut, and the one that has a waist from the first)
  if (isPillow(model)) return yield* makingPillow(model, pause);
  if (isTorus(model)) return makeTorus();
  // (a pair of pants with nothing to cut on it, as 237 is: the page's own figure stays, and it is that shape. A plate, as ∗642 is, has corners to be named and tapped, and wears its print meanwhile)
  if (!Object.keys(model.st?.cuts ?? {}).length && !model.st?.mirrorDouble) return null;
  // (the page's own sheet first, in the steps it has: begun with the body, it was all made in the second of them, .1 to .8 s where nothing was made yet)
  yield* makeUnfold(makeModel(sigOf(model)));
  let body = yield* bodyOf(model, pause);
  if (!body) return null;
  // (the cuts it shows are in the mesh from the first, closed: the scissors open them)
  const first = yield* withTwists(yield* cutting(body, model, { cuts: shownCuts(model.st) }, pause), pause);
  const { base } = body, { home, size, id = PAINTED.H } = base, round = !!base.id, worn = round ? null : wornShape(home), lined = !!(worn?.rails?.length || worn?.seams?.length);
  /** How it stands in the stage's world (gl3-printed.js, standing). */
  const stance = round ? { id, stand: base.stand } : { id, start: worn.start };
  // The mesh that is shown: opened along the cuts `open`. `pos` is where its points stand, and `step` says that they have moved; `token` is another when they have come to rest elsewhere.
  let cut = null, open = [], pos = null, norm = null, step = 0, token = {}, stood = '', apart = 0;
  /** The pieces on their way to where `open` has them: { from: where they stood, [[the cuts they were apart along, how much of the way that was], …], had: how much of each cut's cuffs was there, at: when it began (−1: with the next picture), done: 0 to 1 }. */
  let way = null, shade = null, lines = null, loop = null, loopFor = '';
  let said = '', m = null, toHome = null, parts = null, latest = model, active = null;
  /**
   * Under "Time + Color" one copy of the pattern is not as good as another. The shape lies on the copy that one point of it lies on, `point`, by its number: of those of the shape that the surface opens with the one nearest the middle. That is the same point whatever he
   * cuts, and in the page of a link. lies: what the copy has (tc-group.js, valKey; '' while nobody has asked). due: what it is to have, once there is a plan to go by: where `bare` holds for the surface what it has on the shape that the page shows without the scissors,
   * else `value`; or `asEver`, what a link shows that says nothing of it.
   *
   * inPatches: that is no one copy's. Until Sun 27 Dec 2026 each hexagon was told by its nearest copy, whatever colours that had, and on 22 surfaces of the catalogue a link of then has patches of another copy's. It has them still, for he may have sent it for what it shows:
   * until he cuts the shape, sets another assignment, or puts the scissors away where it goes with them. A link of now always says on which copy the shape lies.
   *
   * law: the assignment that it was laid by, by its number. By another one it is laid anew: with the scissors on, 222∞ and ∗22∗ stood in other colours under a second one than without them.
   *
   * by: what tells the copies apart as it lies now (worthBy), or null: for the places of its points, and for the scrolls that it works out for itself (body-print.js, own).
   */
  const sheet = printedUnfold(home)?.mesh.at(1).places ?? base.P, point = nearestOf({ X: sheet, n: sheet.length / 3 }, [[0.01, 0.02, 1]])[0], has = (now, worth, h) => worth(apply(h, placeOn(body, now, point)));
  const hasBare = (now, worth) => { const { view, mesh } = printedUnfold(now), { places } = mesh.at(1); return worth(apply(mul(inv(now.st.view), view), places.slice(3 * point, 3 * point + 3))); };
  const isBare = (now) => !!printedUnfold(now) && ownShape(now) === homeShape(now);
  let lies = '', due = { bare: isBare }, inPatches = false, law = 0, by = null;
  /** Which figure this is, and the how manieth body of it: an opening is made for one of them. */
  const name = ++count;
  let bodies = 0, lift = null;

  /** The mesh is this one now, of the body as it is. spreads: how its points stand apart with some of its cuts open, as far as that is known (spread). */
  function use(made, spreads = new Map()) {
    cut = Object.assign(made, { of: body, spreads, named: null, held: null, arcs: arcsOn(made) });
    pos = Float32Array.from(cut.X); norm = Float32Array.from(cut.N);
    step++; token = {}; stood = said = ''; shade = lines = parts = null; loopFor = ''; loop = null;
  }
  /** The mesh is opened along these cuts, and maybe along others that stay closed. */
  function lay(cuts) { if (!(cut && cut.of === body && cuts.every((c) => cut.cuts.includes(c)))) use(cutBody(body, latest, { cuts })); }
  use(first);

  /** The model's places on the mesh, where they are not those of the last call. */
  function tell(now) {
    latest = now;
    const plan = tcLive() ? tcEachNow().on : null, word = plan ? `${wordOf(now)}|${plan.uid}|${plan.base.key}` : wordOf(now);
    if (word === said && m) return;
    said = word;
    const worth = worthBy(plan, asItStands(now));
    if (worth && law !== plan.uid) { if (law) { due ??= { bare: isBare }; inPatches = false; } law = plan.uid; }
    if (worth && due) lieAsDue(now, plan, worth);
    by = inPatches ? null : worth;
    const { uv, home: h } = placesOf(cut, now, { uv: new Float32Array(2 * cut.n), worth: by });
    if (worth) lies = valKey(plan.vals[has(now, worth, h)]);
    toHome = h; parts = null; loopFor = '';
    let told = null;
    m = { pos, norm, uv, tri: cut.tri, body: token, step, get places() { return (told ??= lifted(now, word)); } };
  }
  /** The sheet is laid on a copy that has what is due. */
  function lieAsDue(now, plan, worth) {
    const { asEver, bare, value } = due, vi = asEver ? worth(apply(standOn(body, now).home, placeOn(body, now, point, true))) : bare?.(now) ? hasBare(now, worth) : value === undefined ? -1 : plan.index.get(value) ?? 0;
    due = null;
    if (vi < 0) return;
    const { root } = body, tie = (t) => { tieTo(body, t); cut.root = t; lift = null; };
    tie(tieFor(body, now, worth, placeOn(body, now, point), vi));
    inPatches = !!asEver && !nearAlike(cut, now, worth);
    if (inPatches) tie(root);
  }
  /** Which copy it lies on, for an address, by what that has of the colours and the times: '' where it has shown none yet, and where it is in patches. */
  const copyWord = () => (!inPatches && lies && worthBy(tcEachNow().on, asItStands(latest)) ? lies.replace('|', '_') : '');
  /** Where the points of the shape that he found lie in the pattern, all in one lift: Unfold lays them out so, and knows by them how the model's own frame has moved since. */
  function lifted(now, word = wordOf(now)) {
    if (lift?.word !== word || lift.body !== body) { const found = atOnce(foundOn(body)); lift = { word, body, places: placesOf(found, now, { places: new Float64Array(3 * found.n), whole: true }).places }; }
    return lift.places;
  }
  const formOf = ({ st }) => `${name}.${bodies}|${Object.entries(st.cuts).map(([c, x]) => [c, x.len, x.tw].join(':')).join()}`;
  function* whole(now) {
    const shape = record(now);
    // (its lines as they lie on the closed shape, wherever its pieces stand now)
    return yield* openedAs(body, now, worn ? { ...shape, rails: worn.rails, seams: worn.seams, ends: worn.ends } : shape, home);
  }
  function record(now) {
    tell(now);
    const view = mul(now.st.view, toHome), mesh = m;
    const shape = {
      id, kappa: 1, side: (cut.side ??= sideOf(round ? {} : worn, cut.X, cut.tri)), mesh: { at: () => mesh }, view, home: toHome, turn: turnIn(view), camera: () => view, figure,
      partsOf(rule) {
        if (parts?.rule !== rule) { const d = dressed(cut, now, rule, null, by); parts = { rule, made: { tri: d.tri, places: d.places, parts: [...d.parts, ...d.cuffs].map((x) => ({ ...x, from: 0 })) } }; }
        return parts.made;
      },
    };
    if (round) return { ...shape, ...stance };
    // (how far from the middle of its flat picture the farthest place lies: each piece of the pattern is told at the copy of it that is nearest there)
    if (!m.wide) { let r = 0; for (let i = 0; i < m.uv.length; i += 2) r = Math.max(r, m.uv[i] ** 2 + m.uv[i + 1] ** 2); m.wide = Math.sqrt(r); }
    return { ...shape, ...stance, front: 'up', camera: () => I3, sheet: worn.sheet, centre: worn.centre, radius: worn.radius, wide: m.wide, reach: 2 * Math.atanh(Math.min(1 - 1e-12, m.wide)), from: inv(toHome),
      get rails() { return drawnLines().rails; }, get seams() { return drawnLines().seams; }, get ends() { return drawnLines().ends; } };
  }

  // ---- where it stands

  /** How the points stand apart with these of its cuts open. */
  function spread(cuts) { const word = cuts.join(); if (!cut.spreads.has(word)) cut.spreads.set(word, cuts.length === cut.cuts.length ? cut.open : spreadOf(cut, { cuts })); return cut.spreads.get(word); }
  const union = (a, b) => [...new Set([...a, ...b])].sort((x, y) => x - y);
  function cutAs(now) {
    const cuts = shownCuts(now.st);
    latest = now;
    if (open.join() === cuts.join()) return;
    // (from where they stand: apart along these cuts, or, on their way from one such state to another, between the two. A second Join within the second leapt by what was still to go of the first)
    const from = new Map();
    for (const [list, w] of way ? [...way.from.map(([list, w]) => [list, w * (1 - way.done)]), [open, way.done]] : [[open, 1]]) {
      const left = list.filter((c) => now.st.cuts[c]), word = left.join();
      if (w > 1e-3) from.set(word, [left, w + (from.get(word)?.[1] ?? 0)]);
    }
    const had = new Map([...(way ? way.had.keys() : []), ...open, ...cuts].map((c) => [c, bared(c)])), all = [...from.values()];
    way = apart && !(all.length === 1 && all[0][0].join() === cuts.join()) ? { from: all, had, at: -1, done: 0 } : null;
    open = cuts; stood = '';
    layAll();
  }
  /** The mesh has every cut that is open and every one that was: what is open in only one of them opens or closes, where they stand open at all. */
  const layAll = () => lay(way ? way.from.reduce((s, [list]) => union(s, list), open) : open);
  /** How much of a cut's cuffs is there, on its way or at rest. */
  function bared(c) {
    const now = +open.includes(c), before = way ? way.had.get(c) ?? 0 : now;
    return now >= before ? before + (now - before) * smooth(1.6 * (way ? way.done : 1)) : before * (1 - smooth(1.6 * way.done - 0.6));
  }
  function stand(share, at) {
    if (way) {
      if (way.at < 0) way.at = at;
      way.done = smooth((at - way.at) / OPENS);
      if (at - way.at >= OPENS) way = null;
    }
    const word = `${share}|${way ? way.done : ''}`;
    if (word === stood) return !!way;
    const rest = !way && (share === 0 || share === 1), { X } = cut, B = share ? spread(open).D : null, b = way ? share * way.done : share;
    if (B) for (let i = 0; i < pos.length; i++) pos[i] = X[i] + b * B[i]; else pos.set(X);
    if (way && share) for (const [list, w] of way.from) { const A = spread(list).D, a = w * (share - b); for (let i = 0; i < pos.length; i++) pos[i] += a * A[i]; }
    stood = word; apart = share; step++; lines = null;
    // (what the stage has laid of it, the lines on it among them, is good till this is another)
    if (rest || lined || loop) token = {};
    if (m) { m.step = step; m.body = token; }
    return !!way;
  }
  /** A mirror's rim, a line where a cross-cap passes through itself, and an end that fades: each stands with its piece. */
  function drawnLines() {
    if (lines) return lines;
    const { rails = [], seams = [], ends = [] } = worn, off = (p, i) => p.map((v, k) => v + pos[3 * i + k] - cut.X[3 * i + k]);
    cut.held ??= { rails: rails.map((l) => nearestOf(cut, l.points)), seams: seams.map((l) => nearestOf(cut, l.points)), ends: nearestOf(cut, ends.map((e) => e.at)) };
    const with_ = (all, held) => all.map((l, j) => ({ ...l, points: l.points.map((p, k) => off(p, held[j][k])) }));
    return (lines = { rails: with_(rails, cut.held.rails), seams: with_(seams, cut.held.seams), ends: ends.map((e, j) => ({ ...e, at: off(e.at, cut.held.ends[j]) })) });
  }

  // ---- what is seen on it

  /** The cuffs: which triangles, in what colour, and how much of each is there. */
  function cuffs(theme, chosen) {
    if (!apart || !cut.sides.length) return [];
    return cut.sides.map((x) => {
      return { first: 3 * x.from, count: 3 * x.count, share: bared(x.c) * smooth(1.4 * apart), rgb: chosen(x.key) ? theme.hi || theme.ink : theme.ink };
    }).filter((x) => x.share > 0.002);
  }
  /**
   * The names of the ends and the numbers of the cuts, for the eye `eye` (a way, in the body's own frame): [{ key, c, s, f, k, order, number, whole, x, at }], x the point it marks, at
   * where it stands. (order: it is no name, but the sign of a crown's corner.) A name keeps its place on the body as the eye goes round; a number goes round its cut and stands where the cut is nearest the eye.
   */
  function marks(eye) {
    const at3 = (i) => [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]], off = (x, out, d) => x.map((v, k) => v + d * size * out[k]);
    // (a side of a cut between two pairs of pants has no name, but its number. A mirror and a cross-cap are no such side)
    cut.named ??= namesOn(cut).filter((q) => q.key !== 'c' + q.c || q.s === undefined);
    const names = cut.named.map((q) => ({ key: q.key, c: q.c, s: q.s, f: q.f, k: q.k, order: q.order, x: at3(q.by), at: off(at3(q.point), q.out, 0.085) }));
    const numbers = (apart ? numbersOn(cut, { eye }) : []).filter((q) => open.includes(q.c)).map((q) => {
      const [a, b] = q.points.map(at3), x = a.map((v, k) => (v + b[k]) / 2);
      // (a cut between two pairs of pants is an end of each, and is chosen by its number: `whole`. One round a handle has two ends with names of their own; and the neck of a crown has the crown's
      // name besides its number, two marks of one end: the stage tells its marks apart by their keys)
      const whole = cut.sides.some((y) => y.key === 'c' + q.c), alone = whole && !names.some((y) => y.key === 'c' + q.c);
      return { key: alone ? 'c' + q.c : 'w' + q.c, c: q.c, number: true, whole, x, at: off(x, q.out, 0.02) };
    });
    // (an arc has its number half way along it, and there it stays: on a plate every place of it is as near to the eye as another)
    const arcs = (apart ? cut.arcs : []).map(({ c, line }) => { const i = line[line.length >> 1], x = at3(i); return { key: 'w' + c, c, number: true, whole: false, x, at: off(x, [0, 1, 2].map((k) => norm[3 * i + k]), 0.02) }; });
    return [...names, ...numbers, ...arcs];
  }
  /** The body with few points, for hiding what stands behind it. */
  function hides() {
    if (!shade) {
      const piece = new Uint8Array(cut.n);
      cut.tri.forEach((i, j) => { piece[i] = cut.open.piece[(j - (j % 3)) / 3]; });
      shade = { ...coarse({ X: cut.X, n: cut.n, tri: cut.tri, piece }, 0.055 * size), step: -1 };
      shade.pos = new Float32Array(3 * shade.of.length);
    }
    if (shade.step !== step) { shade.of.forEach((i, k) => { for (let q = 0; q < 3; q++) shade.pos[3 * k + q] = pos[3 * i + q]; }); shade.step = step; }
    return { pos: shade.pos, n: shade.of.length, tri: shade.tri, m: shade.tri.length / 3 };
  }
  /** What the ray `way` from the point `from` meets: the end it means, { c, s }, { f } or { k }, how far off (0: on the cuff or by it), or null where it meets nothing or nothing of an end. */
  function hit(from, ray) {
    const h = hitOn(cut, pos, from, ray);
    if (!h) return null;
    const e = endAt(cut, h.tri, h.at), band = cut.band[h.tri], side = band >= 0 ? cut.sides[band] : null;
    if (side) return { key: side.key, c: side.c, s: side.key.endsWith('-') ? 0 : side.key.endsWith('+') ? 1 : undefined, t: h.t };
    // (nor does a cut that is not shown: it is no end he could choose)
    if (!(e.off < NEAR_END) || (e.c !== undefined && isJoint(latest.st.cuts[e.c]) && !latest.st.cuts[e.c].vis)) return { t: h.t, none: true };
    return { key: e.key, c: e.c, f: e.f, k: e.k, s: e.key.endsWith('-') ? 0 : e.key.endsWith('+') ? 1 : undefined, t: h.t };
  }
  /** The rims of its open cuts where they stand, some 48 points of each: [{ key, c, s, points }]. */
  function rims() {
    if (!apart) return [];
    return cut.sides.filter((x) => open.includes(x.c)).map((x) => { const every = Math.max(1, Math.floor(x.rim.length / 48)); return { key: x.key, c: x.c, s: x.key.endsWith('-') ? 0 : x.key.endsWith('+') ? 1 : undefined, points: x.rim.filter((_, k) => k % every === 0).map((i) => [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]]) }; });
  }
  /** The loop that Cut would cut along, in dashes, each [[x, y, z], …]; [] where the page has no such cut. */
  function loopAbout(now, ends, over = 0) {
    tell(now);
    const word = ends.length === 2 ? `${said}|${ends.map((e) => JSON.stringify(e)).join()}|${over}` : '';
    if (word !== loopFor) { loopFor = word; loop = ends.length === 2 ? loopOn(cut, now, ends, over) : null; token = {}; if (m) m.body = token; }
    return loop;
  }
  /**
   * Two ends that lie across from each other can be ringed over the front of the shape or over its back. Until Wed 30 Dec 2026 the page took the first of the two by its hexagons, whatever stood in front: on 2223 the loop about Q and S, both ways as
   * long, was the one about P and R on the back, and with Cut nothing opened that he could see.
   */
  function wayInSight(now, ends, eye) {
    const first = loopAbout(now, ends), one = first && facing(first, eye);
    if (!first || one.seen >= SEEN) return 0;
    for (let n = 1, many = leansAbout(now, ...ends) ? WAYS : 1; n <= many; n++) {
      const other = loopAbout(now, ends, n), two = other && facing(other, eye);
      if (two && two.seen > Math.max(SEEN, 2 * one.seen) && two.long < WINDS * one.long) return n;
    }
    return 0;
  }
  /** Those dashes where the pieces stand now. */
  function dashes() {
    if (!loop) return [];
    const { tri } = cut, n = loop.tri.length;
    return dashed(Array.from({ length: n + 1 }, (_, k) => { const j = loop.tri[k % n], w = 3 * (k % n); return [0, 1, 2].map((q) => { let x = 0; for (let c = 0; c < 3; c++) x += loop.at[w + c] * pos[3 * tri[3 * j + c] + q]; return x; }); }), size);
  }
  /** The arcs that the scissors show (body-cut.js, arcsOn), in dashes: [{ c, lines, along }]; along: it lies in a mirror's rail. */
  const arcs = () => (apart ? cut.arcs.map(({ c, line, along }) => ({ c, along, lines: dashed(line.map((i) => [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]]), size) })) : []);
  /** The cut whose card is chosen, or null: an arc is drawn in another colour then. */
  function choose(c) {
    if (c !== active && cut.arcs.some((x) => x.c === Number(c ?? NaN) || x.c === Number(active ?? NaN))) { token = {}; if (m) m.body = token; }
    active = c;
  }

  /** What is seen of the Twists of its open cuts (body-twist.js), where the pieces stand now; c: the cut whose Twist is under the hand, or null. The same object for as long as nothing of it has changed. */
  let twisted = null;
  function twists(c) {
    const cuts = cut.cuts.filter((x) => open.includes(x) || String(x) === String(c)), word = `${step}|${c}|${cuts.map((x) => [x, latest.st.cuts[x]?.tw, latest.st.cuts[x]?.len].join(':')).join()}`;
    if (twisted?.word === word && twisted.of === cut) return twisted;
    // (while a slider is dragged the page puts the geometry off: body-map.js, asItStands)
    const { geo } = asItStands(latest);
    return (twisted = { word, of: cut, ...twistsAt((cut.twists ??= createTwists(cut)), cut, pos, cuts.map((x) => ({ c: x, tw: latest.st.cuts[x].tw, shares: sharesOf(geo, x), out: apart * bared(x), line: String(x) === String(c) }))) });
  }

  /**
   * A cut that is about to be made, made ready: the body after it, its mesh, and how that stands with the cuts open that are open now. Every point of a new body is told by the pattern, and the
   * mesh is cut along each of its lines: a tenth to half a second, that a press of Cut had to wait for.
   */
  let ahead = null;
  function* foresee(model, [a, b], over = 0) {
    const before = still(model), now = { ...before }, from = wordOf(before), pause = createRest(), of = body;
    try { doCut(now, a, b, over); } catch { return null; }
    // (a cut that was there and not shown is one line more in the mesh, of the body as it is)
    const to = wordOf(now), stay = open.filter((c) => now.st.cuts[c]), cuts = union(stay, shownCuts(now.st)), same = fits(of, now);
    if (foreseen(before, now) || (same && cuts.every((c) => cut.cuts.includes(c)))) return null;
    yield;
    const next = same ? of : yield* bodyNext(of, before, now, pause);
    if (!next) return null;
    const made = yield* withTwists(yield* cutting(next, now, { cuts }, pause), pause), spreads = new Map();
    if (stay.length && stay.length < made.cuts.length) spreads.set(stay.join(), yield* spreading(made, { cuts: stay }, pause));
    ahead = { of, from, to, turn: turnOf(before, now), law: tcUid(), body: next, made, spreads };
    return made;
  }
  /** Is it this cut that was made ready? */
  const foreseen = (before, now) => { if (!(ahead?.of === body && ahead.from === wordOf(before) && ahead.to === wordOf(now) && ahead.law === tcUid())) return false; const turn = turnOf(before, now); return ahead.turn.every((v, i) => Math.abs(v - turn[i]) < 1e-6 * (1 + Math.abs(v))); };

  /** The model has been cut another way, or one of its cuts was joined: every point of the body keeps its place in the pattern. before: the model as it was, { ...model }. false: there is no body for it. */
  function after(before, now) {
    latest = now;
    // (it stands open where it stood open, and what is new of it opens: cutAs)
    const had = foreseen(before, now) ? ahead : null, plan = tcEachNow().on, worth = worthBy(plan, asItStands(before));
    // (each place of the pattern keeps what it has through a cut, and so does the one that the point lies on: whichever print is up, the plan is of the surface as it was, page-cuts.js, cutNow)
    if (worth) { due = { value: valKey(plan.vals[has(before, worth, standOn(cut, before).home)]) }; inPatches = false; }
    if (had || !fits(body, now)) {
      const next = had ? had.body : bodyAfter(body, before, now);
      if (!next) return false;
      if (next !== body) { body = next; bodies++; if (body.afresh) windAnew(now.st, body.wound); }
      cut = ahead = null;
      if (had) use(had.made, had.spreads);
    }
    cutAs(now);
    layAll();
    return true;
  }

  const figure = {
    id, home, size, stance, wound: body.wound, record, cutAs, stand, cuffs, marks, hides, hit, rims, loopAbout, wayInSight, dashes, arcs, twists, choose, after, foresee, whole, formOf,
    /** lieOn(word): it lies on the copy that an address says, or as it lay for one that says none (''); or anew (null: the scissors are put away, and the shape is kept for their next press). */
    copyWord, lieOn(word) { due = word === null ? { bare: isBare } : word ? { value: word.replace('_', '|') } : { asEver: true }; inPatches = false; said = ''; },
    /** Does it go with this model as it stands? (One that was cut or joined with no word to the figure has another body.) */
    fits: (now) => fits(body, now),
    get step() { return step; }, get apart() { return apart; }, get moving() { return !!way; }, get cuts() { return open; },
    get cut() { return cut; },
  };
  return figure;
}
