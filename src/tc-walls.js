// tc-walls.js — the walls of a hyperbolic surface's piece as "Time + Color" reads the generators off them (tc-kernel.js): each told by the steps of the way to its copy, and none of them missing.
//
// The fluid's own piece (fluid-domain-hyp.js) has its far walls as products of two others, and the walk for it ends once the area is right to a thousandth, or 8.2 units out where there is a cusp or a funnel. That is plenty for a
// picture: such a wall stands a hundred-thousandth beside its place, and what is short is a corner a tenth of a unit wide. But the generators were told apart by the last digits of those walls, and every engine has last digits of
// its own: until Tue 29 Dec 2026 `oooo` had 12 or 13 generators in Chrome, by its version, and 10 in the iPad's WebKit, and a link with Time + Color that the one had made was refused by the other. So was one of `ooo` after a Cut, on nearly every
// second shape (QUEUE.md, item 60). Now the generators go by the walls told here, which are the surface's own. The fluid's piece stays what it was, to the last bit.
//
// A motion of the group is known here by the place `w` to which it carries the piece's own point, and by whether it turns the plane over (`over`). It is found again by the place `c` to which it carries the middle of the tile that the
// piece is laid from: the Scrolls, the Swirls and Draw keep their own point through a Cut (scroll-frame.js), and that tile may be eight units off then.
// Pure: no DOM, no WebGL.

import { FLIP_X, I3, ORIGIN, apply, inv, isBesideH, mul, tidyDistantInto } from './hyp.js';
import { cusped } from './tree.js';
import { knownWithin } from './tile-set.js';
import { acquireTileSet, releaseTileSet } from './fluid-domain-seen.js';
import { fixOf, flipsIso } from './tc-group.js';

/** So many tiles are looked at for one copy. */
const MOST = 200;
/** A side shorter than this is none, whatever the last digits say. */
const LEAST = 1e-4;
/**
 * What leads farther than this, on a surface with a cusp or a funnel and on one without, comes last among the generators. They were named by the fluid's own piece, which has hardly a wall out there: so a link from before says what it
 * said. (The nearest one that it lacked for being so far: 8.16 on 800 typed names, 14.36 on 2,100)
 */
const NEAR_ENDS = 8.15, NEAR = 14;

const placeOf = (g) => [g[2], g[5], g[8]], isOver = (g) => flipsIso('H', g);
/** Where the inverse of the motion g carries the piece's own point. */
const backTo = (g) => [-g[6], -g[7], g[8]];
/** A product of motions that leads far, put right: with its inverse it makes nothing again, to the last digits. (Of one 13 units off, told from a tile 5 units off, that was a motion to 0.65 beside it) */
const neat = (g) => (g[8] < 50 ? g : tidyDistantInto(g, g, isOver(g)));
const isOneOf = (p, q, near) => isBesideH(p[0], p[1], q[0] - p[0], q[1] - p[1], near * near);
const onH = fixOf('H');
/** How far apart the places p and q are, as cosh less 1, to some digits where they are 20 units off and near to one another. (Their product has none left there) */
function apart([a, b, c], [x, y, z]) {
  const r = Math.hypot(a, b), s = Math.hypot(x, y), k = (r + c) / (s + z), dot = a * x + b * y, cross = a * y - b * x;
  return (k - 1) ** 2 / (2 * k) + (dot > 0 ? (cross * cross) / (r * s + dot) : r * s - dot);
}
/**
 * Where the motions of a list, one after another, carry the place p, the last of them first. Step by step: of the product of two that lead 18 units off and nearly home again no digit is left, but the way from step to step is as long
 * at each of them as the place is far off by then.
 */
const carried = (way, p) => way.reduceRight((at, g) => onH(apply(g, at)), p), home = (way) => way.map(inv).reverse();

/**
 * The pattern of the piece `base` by the steps from tile to tile, from middle to middle (tree.js, geo.nb): { mid, tell, trips }
 *   mid                 the middle of the piece's own tile
 *   tell({ w, c, over })   that motion to its last digits, however far it leads and however rough w and c are: { g, way }, the steps from the piece's own tile to where it leads and their product. null where no copy stands there, to within
 *                       `near`
 *   trips()             trips round the surface, each as its steps, of which all motions of the group are made: with a way known to every tile of it, out to one, a step on to the next, and home by the way of that one
 */
function stepsOf({ geo, domPants, C0 }, near) {
  const { C, Ci, nb, st } = geo, A = neat(mul(C0, C[domPants])), Ai = inv(A), mid = placeOf(A);
  // (which tiles of that pair of pants are copies: fluid-domain-hyp.js, createHomeTile)
  const hasTwin = st.mirrorDouble === 'cone-crown' || st.mirrorDouble === 'two-border', both = st.mirrorDouble === 'poly' || st.mirrorDouble === 'half-funnel' || (hasTwin && !st.pants[domPants][1].twin);
  // (a collar's top pair of pants is turned over in its own mirror, which is no step to another tile: tile-locate.js, wayTo)
  const turned = st.pants[domPants].some((e) => e.twin) ? mul(mul(Ci[domPants], FLIP_X), C[domPants]) : null;
  /** Whether the piece's own tile stands at F as that motion carries it. */
  function copyAt(F, { w, over }, way) {
    for (const end of turned ? [[Ai], [turned, Ai]] : [[Ai]]) { const g = neat(end.reduce(mul, F)); if (isOneOf(w, placeOf(g), near) && isOver(g) === over) return { g, way: [A, ...way, ...end] }; }
    return null;
  }
  /** From tile to tile, each time to the one whose middle is the nearest to c: a dozen steps to the farthest there is. Where that ends: { at, par, F, way }. */
  function straightTo([x, y, z]) {
    const way = [];
    let at = domPants, par = 0, F = A, least = z * A[8] - x * A[2] - y * A[5];
    for (let n = 0; n < 40; n++) {
      const list = nb[at][par];
      let best = null;
      for (let k = 0; k < list.length; k++) {
        const b = list[k].Mc, p = b[2], q = b[5], r = b[8], off = z * (F[6] * p + F[7] * q + F[8] * r) - x * (F[0] * p + F[1] * q + F[2] * r) - y * (F[3] * p + F[4] * q + F[5] * r);
        if (off < least) { least = off; best = list[k]; }
      }
      if (!best) break;
      at = best.y; par = best.par; F = mul(F, best.Mc); way.push(best.Mc);
    }
    return { at, par, F, way };
  }
  /** From the tile `from` on over those beside it, always from the one that is the nearest to c, `most` of them. (Along a thin pair of pants some twenty are looked at: the motion to one is made when it is its turn) */
  function searchFor(to, from, most) {
    const seen = acquireTileSet(256, knownWithin(geo)), open = [];
    const put = (at, par, c, F, way, step) => { if (seen.add(at, par, c)) open.push({ at, par, F, way, step, off: apart(to.c, c) }); };
    try {
      put(from.at, from.par, placeOf(from.F), from.F, from.way, null);
      for (let n = 0; open.length && n < most; n++) {
        let k = 0;
        for (let i = 1; i < open.length; i++) if (open[i].off < open[k].off) k = i;
        const { at, par, step, ...e } = open[k], last = open.pop(), F = step ? mul(e.F, step) : e.F, way = step ? [...e.way, step] : e.way, got = at === domPants ? copyAt(F, to, way) : null;
        if (got) return got;
        if (k < open.length) open[k] = last;
        for (const { y, par: to, Mc } of nb[at][par]) put(y, to, apply(F, placeOf(Mc)), F, way, Mc);
      }
      return null;
    } finally { releaseTileSet(seen); }
  }
  // (nearly all are where the straight way ends, or close by. The others are looked for from the beginning on: a way to one 18 units off may turn aside far before that end)
  const tell = (to) => searchFor(to, straightTo(to.c), 40) || searchFor(to, { at: domPants, par: 0, F: A, way: [] }, MOST);
  function trips() {
    const at = ({ y, par }) => 2 * y + par, tiles = [{ y: domPants, par: 0 }], way = [], list = [];
    way[at(tiles[0])] = [];
    for (const t of tiles) for (const r of nb[t.y][t.par]) if (!way[at(r)]) { way[at(r)] = [...way[at(t)], r.Mc]; tiles.push(r); }
    for (const t of tiles) for (const r of nb[t.y][t.par]) list.push([...way[at(t)], r.Mc, ...home(way[at(r)])]);
    if (both && way[2 * domPants + 1]) list.push(way[2 * domPants + 1]);
    if (turned) list.push([turned]);
    return list.map((trip) => [A, ...trip, Ai]);
  }
  return { mid, tell, trips };
}

/** The line half way from the middle to the place w, in Klein's disc: the way there, how far out the line's foot lies, and half of its chord; and how far out w is (`r`) and how high (`c`). */
const lineTo = ([a, b, c]) => { const r = Math.hypot(a, b); return { x: a / r, y: b / r, out: Math.sqrt((c - 1) / (c + 1)), half: Math.sqrt(2 / (c + 1)), r, c }; };
/**
 * Where the line l is cut by the line m, as the way along it from its foot, to the left of the way out: all that lies farther along is nearer to the place that m is half way to (`up`), or all before it.
 *
 * Far out two lines are all but one, and cross where the last digits of the two places say, unless these are set beside one another first: how much higher the one is than the other, and how far the one lies across the way to the other, are
 * known to their last digits though both are 20 units off. (Told by m's place alone the cut was a twentieth of a unit beside itself at 22 units, and three lines through one corner left the third a side: a name with a mirror of
 * seven corners had 7 generators in one browser and 19 in the next.) At the rim, and beyond, to within what is left of that: ten units along and more there still are corners, and the two walls of a cusp meet at the rim itself.
 */
function cutOf(l, m) {
  const cos = l.x * m.x + l.y * m.y, sin = l.x * m.y - l.y * m.x, k = l.half * m.r * sin;
  const n = (2 * (m.c - l.c)) / ((l.c + 1) * (1 + l.out / m.out)) + l.out * m.r * (cos > 0 ? (sin * sin) / (1 + cos) : 1 - cos);
  return { at: Math.abs(n) < Math.abs(k) - Math.min(1e-11 * m.c, 1e-6 * Math.abs(k)) ? Math.atanh(n / k) : (n < 0) === (k < 0) ? Infinity : -Infinity, up: k >= 0 };
}

/** The sides of the piece that those motions leave round the middle: what of each one's line is nearer to none of the others, `from` and `to` along it, and the one that it ends at there (`next`). */
function sidesOf(els) {
  const sides = leftBy(els);
  // (one with no side may go through a corner all the same, and would be the next one there)
  return sides.length < els.length ? leftBy(sides.map(({ e }) => e)) : sides;
}
function leftBy(els) {
  const out = [];
  for (const e of els) {
    let from = -Infinity, to = Infinity, next = null;
    for (const f of els) {
      if (f === e) continue;
      const { at, up } = cutOf(e.line, f.line);
      if (up) { if (at < to) { to = at; next = f; } } else if (at > from) from = at;
    }
    if (to - from > LEAST) out.push({ e, from, to, next });
  }
  return out;
}

/**
 * The motions whose walls are missing among the `sides` (Poincaré's theorem of the polygon). The inverse of a wall's motion carries its side onto its partner's: what of it a wall f cuts off there is nearer to the copy beyond f,
 * and so the copy that the two make together has a wall here. (`mid`: stepsOf)
 */
function missingOf(sides, near, mid) {
  const out = [];
  for (const { e, from, to } of sides) {
    const back = backTo(e.g), l = lineTo(back), [a, b] = e.over ? [from, to] : [-to, -from];
    for (const { e: f } of sides) {
      if (isOneOf(back, f.w, near)) continue;
      const { at, up } = cutOf(l, f.line);
      if ((up ? b - Math.max(at, a) : Math.min(at, b) - a) > LEAST) out.push({ w: carried(e.way, f.w), c: carried([...e.way, ...f.way], mid), over: e.over !== f.over });
    }
  }
  return out;
}

/**
 * What the motions across the `sides` do not make of the group: each of the trips round the surface is made step by step, and brought as near home as they can. (Where the walls alone say nothing of what is missing, for the piece is
 * open to the rim)
 */
function restOf(trips, sides, near, mid) {
  const broughtHome = (way) => {
    let w = carried(way, ORIGIN), all = way;
    for (let n = 0; n < 100; n++) {
      let best = null, least = w[2] * (1 - 1e-9);
      for (const { e } of sides) { const off = w[2] * e.w[2] - w[0] * e.w[0] - w[1] * e.w[1]; if (off < least) { least = off; best = e; } }
      if (!best) break;
      const back = home(best.way);
      w = carried(back, w); all = [...back, ...all];
    }
    return all;
  };
  return trips.map((trip) => trip.reduce((way, step) => broughtHome([...way, step]), []))
    .map((way) => ({ w: carried(way, ORIGIN), c: carried(way, mid), over: way.reduce((over, g) => over !== isOver(g), false) })).filter(({ w }) => !isOneOf(ORIGIN, w, near));
}

/** The angle of the piece where the side of the wall to v follows that of the wall to w. (By how far apart the two are: far out, where it is all but straight, their product has no digits left for it) */
function angleAt(w, v) {
  const p = Math.sqrt(w[2] - 1), q = Math.sqrt(v[2] - 1);
  return 2 * Math.acos(Math.sqrt(Math.max(0, Math.min(1, (apart(w, v) - (p - q) ** 2) / (4 * p * q)))));
}

/** Where a side of a piece that is open there comes to the rim, as an angle: at its end (1) or where it begins (-1). */
const rimAt = ({ e: { line: l } }, s) => Math.atan2(l.out * l.y + s * l.half * l.x, l.out * l.x - s * l.half * l.y);
/** The number of the side that comes next after the side s, round the piece: where s runs to the rim the one that begins there, or across a funnel. */
function sideAfter(s, sides) {
  if (s.next) return sides.findIndex(({ e }) => e === s.next);
  const gap = (t) => (t.from === -Infinity ? (rimAt(t, -1) - rimAt(s, 1) + 4 * Math.PI + 1e-6) % (2 * Math.PI) : Infinity);
  return sides.reduce((best, t, j) => (gap(t) < gap(sides[best]) ? j : best), 0);
}

/**
 * What the sides round the piece say of the group (Poincaré): { mate, rounds, bend, ends }
 *   mate     for each side the number of the one that its motion's inverse has: its own for a mirror and for half a turn
 *   rounds   the relations: at each corner the copies that meet there are walked through, and once round the walls that were crossed make nothing together. Words of the sides' numbers. A corner of which only an n-th part is
 *            in the piece, a cone point's or two mirrors', is walked round n times. (By the angles alone. The product of the motions was asked until Tue 29 Dec 2026, and round a corner seven units off it has no digits)
 *   bend, ends   of the surface that the sides close up to -2π times its Euler characteristic, which is (sides - 2) π less the angles, and how many cusps and funnels it has: the places at the rim that are one, walked through like a corner
 * null where the sides are no such piece.
 */
function groupOf(sides, near) {
  const n = sides.length, after = sides.map((s) => sideAfter(s, sides)), before = new Array(n).fill(-1);
  after.forEach((j, i) => { if (j >= 0) before[j] = i; });
  const angle = sides.map(({ e, next }) => (next ? angleAt(e.w, next.w) : 0)), mate = sides.map(({ e }) => { const w = backTo(e.g); return sides.findIndex(({ e: f }) => f.over === e.over && isOneOf(w, f.w, near)); });
  if ([after, before, mate].some((list) => list.includes(-1))) return null;
  // (a corner is known by the side that ends there, `after` which the next one begins. Across a side the walk is in the next copy: there it stands at the other end of the partner, and goes the other way round behind one that turns the plane over)
  const walked = new Array(n).fill(false), rounds = [];
  let ends = 0;
  for (let i = 0; i < n; i++) {
    if (walked[i]) continue;
    const word = [];
    let side = after[i], left = true, sum = 0;
    do {
      word.push(side);
      if (!sides[side].e.over) left = !left;
      side = mate[side];
      const corner = left ? before[side] : side;
      if (word.length > 2 * n) return null;
      walked[corner] = true; sum += angle[corner];
      side = left ? corner : after[side];
      left = !left;
    } while (side !== after[i] || !left);
    // (at the rim: the least that there is of a corner is a 99th of a round. Whether two far lines meet there or a hair before is a matter of the last digit)
    if (sum < 0.03) { ends++; continue; }
    const times = Math.round((2 * Math.PI) / sum);
    if (!(Math.abs(times * sum - 2 * Math.PI) < 0.01)) return null;
    rounds.push(Array.from({ length: times }, () => word).flat());
  }
  return { mate, rounds, bend: angle.reduce((sum, a) => sum - a, (n - 2) * Math.PI), ends };
}

/**
 * The walls of the surface's own piece `base`, told: { all, own, mate, rounds, whole, within, tell }
 *   all     a motion for each wall of `base`, in their order, and after them those of the walls that it lacks
 *   own     the numbers of those that the piece has a side for, each motion once. (base may have a far mirror twice, or a wall whose side another one took)
 *   mate, rounds   what groupOf says of them, by their places in `own`; mate null where it says nothing
 *   whole   they make all of the surface's group
 *   within  what leads farther than this comes last among the generators
 *   tell    tells any motion of the group again (stepsOf)
 */
export function wallsTold(base) {
  // (no two copies of the piece's own point are nearer to one another than it is to the nearest)
  const near = Math.min(0.2, Math.acosh(Math.min(...base.walls.map(({ g }) => g[8]))) / 2), { mid, tell, trips } = stepsOf(base, near), told = (g) => tell({ w: placeOf(g), c: onH(apply(g, mid)), over: isOver(g) });
  const here = base.walls.map(({ g }) => told(g) || { g: Array.from(g), way: [Array.from(g)] }), els = [];
  const isKnown = ({ w, over }) => els.some((e) => e.over === over && isOneOf(e.w, w, near));
  const know = ({ g, way }, at = -1) => { const w = placeOf(g), e = { g, way, w, over: isOver(g), line: lineTo(w), at }; els.push(e); return e; };
  const backOf = ({ g, way, over }) => ({ w: backTo(g), c: carried(home(way), mid), over });
  // (33 units off a place has two digits left between it and the next copy, and at 36 none: one and the same was found again and again)
  const add = (to) => { const e = to.w[2] > 1e14 || isKnown(to) ? null : tell(to); return e && know(e); };
  /** Those of a list that are not known yet, and what undoes them. Whether there were any. */
  const addAll = (list) => { const had = els.length; for (const to of list) { const e = add(to); if (e) add(backOf(e)); } return els.length > had; };
  here.forEach((e, at) => { if (!isKnown({ w: placeOf(e.g), over: isOver(e.g) })) know(e, at); });
  addAll(els.map(backOf));
  const first = els.slice();
  // (without one of its walls the piece has another bend, by half a unit and more, or one more way out)
  const { st } = base.geo, ends = [...st.orders, ...(st.corners || [])].filter((n) => n === Infinity).length + (st.F || 0) + (st.halfFunnels || 0), isWhole = (said) => !!said && said.ends === ends && Math.abs(said.bend - base.bend) < 0.01;
  let sides, said;
  for (let n = 0, more = true; more && n < 40; n++) {   // (one round is what most take, and six the most of 3,800 names and 700 shapes. The scrolls' piece after a cut, of which the fluid's walls may lack two in three, took up to fourteen)
    sides = sidesOf(els); said = null;
    more = addAll(missingOf(sides, near, mid)) || (!isWhole(said = groupOf(sides, near)) && addAll(restOf(trips(), sides, near, mid)));
  }
  // (what cannot be made whole keeps to the fluid's own walls: which more were found hangs on the last digits there)
  const whole = isWhole(said);
  if (!whole) { sides = sidesOf(first); said = groupOf(sides, near); }
  const all = here.map(({ g }) => g), own = sides.map(({ e }) => (e.at < 0 ? all.push(e.g) - 1 : e.at));
  return { all, own, mate: said ? said.mate : null, rounds: said ? said.rounds : [], whole, within: base.hasFunnel || cusped(base.geo.st) ? NEAR_ENDS : NEAR, tell: (g) => told(g)?.g };
}
