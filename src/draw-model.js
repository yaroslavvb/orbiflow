// draw-model.js — what he has drawn on a surface: the strokes and the moving things, and how they are folded into the
// surface's own piece.
//
// His words (Sat 12 Dec 2026, 19:51): "I want another layer in the patterns view called Draw … It should be like a
// drawing app. I should be able to select a color and a couple of drawing tools, and just draw on the [Orbiflow]
// directly." And typed that night: "in addition to drawing, implement an animation functionality … spinning wheels,
// or also maybe cannons which shoot balls in some directions."
//
// A drawing is a list of things in the order they were made, each kept where it was drawn, in the frame of the
// surface's own piece and NOT folded into it:
//   a stroke   { type: 'stroke', ink, w (its width, a length of the surface), a (how opaque), raw: [x, y, z, …],
//                beads (0, or how many beads run along it), speed (runs a period), r (a bead's size, 0: by the width) }
//   a wheel    { type: 'wheel', ink, w, a, at, aim, r, n (spokes), speed (turns a period), phase }
//   a cannon   { type: 'cannon', ink, w, a, at, aim, r (a ball's size), n (balls a period), speed (a ball's way in a
//                period), life (periods a ball lasts), phase }
//   a pulse    { type: 'pulse', ink, w, a, at, aim, n (rings a period), speed (a ring's growth in a period), life }
// Each has a name besides, its `id`, and keeps it whatever is done to it: at another visit, and in another tab of the browser (joinDrawing).
// And one that was drawn far round a tube's ring has `on`: so many of the surface's repeats farther on it was drawn than its numbers say, which have no digits there (ring-copies.js, handRound). In that copy it has the colour he chose.
// So a drawing knows nothing of the surface's symmetries, and stays what it is when a slider gives the surface another
// shape or "Time + Color" another assignment: it is the same line in the plane, wrapped onto the surface anew.
//
// To be shown, a thing is FOLDED for the piece as it is now (foldItem): a stroke is cut where it crosses a wall, and
// each part is kept as points of the piece with the symmetry h that carries it back to where it was drawn (hv: that
// symmetry's value under "Time + Color"); a moving thing is stood in the piece with the symmetry of the copy it was
// stood in. Every copy of the piece then shows every part, so the picture has the surface's symmetry whatever was
// drawn, and wherever; and the copy he drew in shows the thing in the colour he chose and at the time he sees.
//
// An ink is 'c0' … 'c7', a colour of the assignment, which a copy of another value shows as the colour the
// assignment carries it to; or '#rrggbb', which every copy shows alike.
// Pure: no DOM, no WebGL.

import { I3, apply3, mul3, invIso } from './tc-group.js';
import { fixPoint, fixDir, someDir, dist, step, turned, toward, foldLine, runLength, distToStretch, carried } from './draw-geom.js';
import { roomAt } from './clocks.js';
import { leastOn, valueOn } from './ring-copies.js';
import { closedOf, CANNON, cannonLifeMost, PULSE, pulseLifeMost } from './draw-motion.js';

const DRAW_VERSION = 1;
const DRAW_UNDO_MOST = 200;

let serial = 0;
/** A name for a new thing, that no other tab gives and no later visit: it goes into the store with the thing. */
const nextId = () => 'd' + (++serial).toString(36) + Math.floor(Math.random() * 36 ** 6).toString(36).padStart(6, '0');

/** An empty drawing: { items, rev (counts every change), past, future (for undo and redo) }. */
export function createDrawing() {
  return { items: [], rev: 0, past: [], future: [] };
}

function commit(dr, items) {
  dr.past.push(dr.items);
  if (dr.past.length > DRAW_UNDO_MOST) dr.past.shift();
  dr.future = [];
  dr.items = items;
  dr.rev++;
}
/** One step back, or forward again: true if something changed. */
export function undo(dr) { if (!dr.past.length) return false; dr.future.push(dr.items); dr.items = dr.past.pop(); dr.rev++; return true; }
export function redo(dr) { if (!dr.future.length) return false; dr.past.push(dr.items); dr.items = dr.future.pop(); dr.rev++; return true; }
export const canUndo = (dr) => dr.past.length > 0;
export const canRedo = (dr) => dr.future.length > 0;
/** Everything away (one step of undo brings it back). */
export function clearDrawing(dr) { if (!dr.items.length) return false; commit(dr, []); return true; }

/**
 * A line of points thinned: the points a stroke keeps, such that no point left out stood farther than `tol` from
 * the stroke that is kept (the way Ramer, Douglas and Peucker thin a line). pts: [x, y, z, …].
 */
export function thinLine(kind, pts, tol) {
  const n = Math.floor(pts.length / 3);
  if (n <= 2 || !(tol > 0)) return Array.from(pts);
  const at = (i) => [pts[3 * i], pts[3 * i + 1], pts[3 * i + 2]];
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    if (b - a < 2) continue;
    const A = at(a), B = at(b);
    let far = 0, fi = -1;
    for (let i = a + 1; i < b; i++) { const d = distToStretch(kind, at(i), A, B); if (d > far) { far = d; fi = i; } }
    if (far > tol && fi > 0) { keep[fi] = 1; stack.push([a, fi], [fi, b]); }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[3 * i], pts[3 * i + 1], pts[3 * i + 2]);
  return out;
}

/** Whether a thing of this type stands in a place and moves by itself: every one but a stroke. */
export const movesByItself = (type) => type === 'wheel' || type === 'cannon' || type === 'pulse';
const cleanInk = (ink) => (typeof ink === 'string' && (/^c[0-7]$/.test(ink) || /^#[0-9a-f]{6}$/i.test(ink)) ? ink.toLowerCase() : 'c0');
const num = (x, d, lo, hi) => { const v = Number(x); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
/** How many repeats farther on a thing was drawn, where that is told of it. */
const farOn = ({ on }) => { const n = Math.round(num(on, 0, -99, 99)); return n ? { on: n } : null; };
const strokeOf = (o, raw) => ({
  id: nextId(), type: 'stroke', ink: cleanInk(o.ink), w: num(o.w, 0.02, 1e-5, 10), a: num(o.a, 1, 0.02, 1),
  beads: Math.round(num(o.beads, 0, 0, 12)), speed: num(o.speed, 1, -16, 16), r: num(o.r, 0, 0, 10), raw, ...farOn(o),
});
/** The counts of a moving thing as the drawing keeps them (the cannon's and the pulse's limits: draw-motion.js). */
function countsOf(type, o) {
  if (type === 'wheel') return { r: num(o.r, 0.2, 1e-4, 20), n: Math.round(num(o.n, 6, 1, 24)), speed: num(o.speed, 1, -32, 32) };
  if (type === 'cannon') {
    const n = Math.round(num(o.n, 2, 1, CANNON.nMost));
    return { r: num(o.r, 0.04, 1e-4, 5), n, speed: num(o.speed, 2, CANNON.speedLeast, CANNON.speedMost), life: num(o.life, 1, CANNON.lifeLeast, cannonLifeMost(n)) };
  }
  const n = Math.round(num(o.n, 1, 1, PULSE.nMost));
  return { n, speed: num(o.speed, 1, PULSE.speedLeast, PULSE.speedMost), life: num(o.life, 1, PULSE.lifeLeast, pulseLifeMost(n)) };
}
function elementOf(type, o, at, aim) {
  return { id: nextId(), type, ink: cleanInk(o.ink), w: num(o.w, 0.02, 1e-5, 10), a: num(o.a, 1, 0.02, 1), at, aim, phase: num(o.phase, 0, -64, 64), ...countsOf(type, o), ...farOn(o) };
}
/**
 * A thing as the drawing keeps it: a moving thing with its counts within what the model reads, so that what is put
 * in a thing's place (a count the bar changed, what Solve found) is what the store gives back. The thing itself
 * where nothing had to change.
 */
export function kept(it) {
  if (!it || !movesByItself(it.type)) return it;
  const c = countsOf(it.type, it);
  for (const k in c) if (c[k] !== it[k]) return { ...it, ...c };
  return it;
}

/**
 * A stroke through the points `pts` ([x, y, z, …], anywhere on a surface of this kind, in the piece's frame). One
 * point is a dot. style: { ink, w, a, beads, speed, r }. Gives the stroke, or null where there is nothing to keep.
 */
export function makeStroke(kind, pts, style = {}) {
  if (!pts || pts.length < 3) return null;
  const raw = [];
  for (let i = 0; i + 2 < pts.length; i += 3) {
    if (!Number.isFinite(pts[i]) || !Number.isFinite(pts[i + 1]) || !Number.isFinite(pts[i + 2])) continue;
    const p = fixPoint(kind, [pts[i], pts[i + 1], pts[i + 2]]);
    if (!carried(kind, p)) continue;
    raw.push(p[0], p[1], p[2]);
  }
  return raw.length >= 3 ? strokeOf(style, raw) : null;
}

/**
 * A moving thing stood at the point P of the surface (the piece's frame) with the heading D there (null: some
 * heading). `type`: 'wheel', 'cannon' or 'pulse'; `opts`: what the thing is made with.
 */
export function makeElement(kind, type, P, D, opts = {}) {
  if (!movesByItself(type)) return null;
  if (!P || !P.every(Number.isFinite)) return null;
  const at = fixPoint(kind, P);
  if (!carried(kind, at)) return null;
  const aim = (D && D.every(Number.isFinite) && fixDir(kind, at, D)) || someDir(kind, at);
  return elementOf(type, opts, at, aim);
}

/** The thing added to the drawing (one step of undo takes it away); and several at once. */
export function addItem(dr, item) { if (!item) return null; addItems(dr, [item]); return item; }
export const addItems = (dr, items) => commit(dr, dr.items.concat(items));

/** The thing of this id put in another's place (a change of its speed, what Solve found): one step of undo. */
export const replaceItem = (dr, id, next) => replaceItems(dr, [[id, next]]);
/** Several changes as one step of undo: `changes` is [[id, next], …]. */
export function replaceItems(dr, changes) {
  const items = dr.items.slice();
  let any = false;
  for (const [id, next] of changes) { const i = items.findIndex((x) => x.id === id); if (i >= 0 && next) { items[i] = { ...kept(next), id }; any = true; } }
  if (any) commit(dr, items);
  return any;
}
export function removeItems(dr, ids) {
  const gone = new Set(ids), items = dr.items.filter((x) => !gone.has(x.id));
  if (items.length === dr.items.length) return 0;
  const n = dr.items.length - items.length;
  commit(dr, items);
  return n;
}

// ---- folded for the piece as it is -------------------------------------------------------------------------------
const folds = new WeakMap();             // a thing → { set, folded }: a thing is never changed, only replaced
/** `locate` for what was drawn `on` repeats of a tube farther on than its numbers say: the copy that they say, with the value of the one there. */
export function locateOn(set, locate, on) {
  const v = valueOn(set, on);
  return v ? (x) => { const { g, f, vi } = locate(x); return { g, f, vi: set.mul[v * set.N + vi] }; } : locate;
}
/**
 * The thing as the piece `set` has it: a stroke with its `parts` ([{ h, hv, pts }], draw-geom.js, foldLine); a
 * moving thing with `q` and `dir` (its place and heading in the piece), `h` and `hv` (the symmetry of the copy it
 * was stood in, and its value), and for a cannon `closed` (null, or what its way closes on: draw-motion.js,
 * closedOf). Kept for as long as the piece is the same one. `locate`: tc-kernel.js, tcLocate on the set's tc.
 */
export function foldItem(it, set, locate) {
  const had = folds.get(it);
  if (had && had.set === set) return had.folded;
  const kind = set.kind, there = locateOn(set, locate, it.on);
  let folded;
  if (it.type === 'stroke') folded = { ...it, parts: foldLine(set, there, it.raw) };
  else {
    const loc = there(it.at), q = fixPoint(kind, apply3(loc.f, it.at));
    folded = { ...it, q, dir: fixDir(kind, q, apply3(loc.f, it.aim)) || someDir(kind, q), h: Array.from(loc.g), hv: loc.vi };
    if (it.type === 'cannon') folded.closed = closedOf(set, locate, folded);
  }
  folded.of = it;
  folds.set(it, { set, folded });
  return folded;
}
/** Every thing of the drawing, folded for the piece `set`, in the order they were made. */
export function foldedItems(dr, set, locate) {
  const had = dr.folded;
  if (had && had.set === set && had.rev === dr.rev) return had.items;
  const items = dr.items.map((it) => foldItem(it, set, locate));
  dr.folded = { set, rev: dr.rev, items };
  return items;
}
/**
 * A folded moving thing as the drawing keeps it: where it stands, unfolded. For what Solve has moved (a cannon's
 * q, dir, h, life and speed): the thing to put in the old one's place.
 */
export function unfolded(kind, f) {
  const { q, dir, h, hv, closed, of, parts, ...rest } = f;
  void hv; void closed; void of; void parts;
  const at = fixPoint(kind, apply3(h, q));
  return { ...rest, at, aim: fixDir(kind, at, apply3(h, dir)) || someDir(kind, at) };
}

/** How far a folded thing reaches from its own place (a wheel's rim, a ring at its widest; a cannon's balls are folded and reach nowhere). */
export function reachOf(item) {
  if (item.type === 'wheel') return item.r + item.w;
  if (item.type === 'pulse') return item.speed * item.life + item.w;
  if (item.type === 'cannon') return 3.4 * item.r + item.w;
  return 0;
}

/**
 * The ball a part of a folded stroke lies in, stretches and all: { c (its middle point), r }. Worked out once for a
 * part. On a sphere a ball wider than a half is not asked (the short way between two of its points may leave it):
 * its r is without end, and the part is searched point by point as before.
 */
function ballOf(kind, part) {
  if (part.ball) return part.ball;
  const p = part.pts, m = 3 * (Math.floor(p.length / 3) >> 1), c = [p[m], p[m + 1], p[m + 2]];
  let r = 0;
  for (let i = 0; i + 2 < p.length; i += 3) { const d = dist(kind, c, [p[i], p[i + 1], p[i + 2]]); if (d > r) r = d; }
  if (!(r >= 0) || (kind === 'S' && r >= 1.5)) r = Infinity;
  part.ball = { c, r };
  return part.ball;
}

/** How far a moving thing's body reaches from its middle, for a press that reaches `rad`: a wheel anywhere within its rim; a cannon at its barrel; a pulse at its middle. */
const bodyFar = (it, rad) => (it.type === 'wheel' ? it.r : it.type === 'cannon' ? 3.4 * it.r : 0.5 * rad);

/**
 * The folded things that stand within `rad` of the point P (anywhere on the surface): their ids, the last made first.
 * A stroke's part is asked where it lies before each of its points is (ballOf): the eraser asks at every move of the
 * hand, and until Mon 14 Dec 2026 each move went through every point of every stroke, as often as the piece has
 * walls.
 */
export function hitItems(items, set, locate, P, rad) {
  const kind = set.kind, loc = locate(fixPoint(kind, P)), q = fixPoint(kind, apply3(loc.f, P));
  // (the point as the piece has it, and as each piece next door would: a thing that lies along a wall is found from either side)
  const looks = [q];
  for (const wl of set.walls) looks.push(fixPoint(kind, apply3(wl.g, q)));
  const out = [];
  for (let k = items.length - 1; k >= 0; k--) {
    const it = items[k];
    let hit = false;
    if (it.type === 'stroke') {
      const lim = rad + it.w / 2;
      for (const part of it.parts) {
        const p = part.pts, ball = ballOf(kind, part);
        for (const x of looks) {
          if (dist(kind, x, ball.c) > ball.r + lim + 1e-9) continue;
          if (p.length === 3) { if (dist(kind, x, p) <= lim) hit = true; }
          for (let i = 3; i + 2 < p.length && !hit; i += 3) if (distToStretch(kind, x, [p[i - 3], p[i - 2], p[i - 1]], [p[i], p[i + 1], p[i + 2]]) <= lim) hit = true;
          if (hit) break;
        }
        if (hit) break;
      }
    } else {
      const lim = rad + bodyFar(it, rad);
      for (const x of looks) if (dist(kind, x, it.q) <= lim) { hit = true; break; }
    }
    if (hit) out.push(it.id);
  }
  return out;
}

// ---- a thing that stands, taken in the hand ----------------------------------------------------------------------
// His note, Mon 14 Dec 2026, 16:26: "in the draw panel … I need to have editing for the wheels, like selecting a
// wheel. I should be able to … move it around." A thing that stands (a wheel, a cannon, a pulse) was made by one
// stroke of the hand, from its middle to where the hand let go, and those two places are what a hand takes it by
// afterwards: the middle carries it, the end gives it its size and its heading again.

/**
 * How far from its middle a thing's END stands, along its heading: where the hand let go when it was made. A
 * wheel's rim; a quarter of a cannon ball's way in a period (the making stroke is a quarter of it); a pulse's
 * widest ring.
 */
export function endFar(it) {
  if (it.type === 'wheel') return it.r;
  if (it.type === 'cannon') return it.speed / 4;
  if (it.type === 'pulse') return it.speed * it.life;
  return 0;
}
/** That end as a point: of a thing as the drawing keeps it (from `at`, along `aim`), or of a folded one (`q`, `dir`). */
export function endOf(kind, it) {
  const p = it.q || it.at, d = it.q ? it.dir : it.aim;
  return fixPoint(kind, step(kind, p, d, endFar(it)));
}

/**
 * The symmetry M of the pattern that puts the point X (anywhere on the surface) nearest the point P, where a copy
 * of X stands within `lim` of P: { M, at (that copy, M·X), far }, or null. The copies asked are the one in the
 * piece P lies in and the ones in the pieces next door, as hitItems asks them.
 */
export function copyNear(set, locate, X, P, lim) {
  const kind = set.kind, x = fixPoint(kind, X), p = fixPoint(kind, P), lx = locate(x), lp = locate(p);
  const xq = fixPoint(kind, apply3(lx.f, x)), pq = fixPoint(kind, apply3(lp.f, p));
  let best = null;
  const ask = (back) => {
    const c = back ? fixPoint(kind, apply3(back, xq)) : xq, far = dist(kind, c, pq);
    if (far <= lim && (!best || far < best.far)) best = { far, back };
  };
  ask(null);
  // (a wall's symmetry w takes the piece to the one next door: the copy of X that P's piece sees there is w⁻¹·xq)
  for (const wl of set.walls) ask(invIso(kind, Array.from(wl.g)));
  if (!best) return null;
  const f = Array.from(lx.f), M = mul3(Array.from(lp.g), best.back ? mul3(best.back, f) : f);
  return { M, at: fixPoint(kind, apply3(M, x)), far: best.far };
}

/**
 * What a press at the point P takes a thing by, on the ONE copy of it that the pattern's symmetry M shows (null: the
 * copy he made, where the drawing keeps it): its end, where that stands within reach of P and nearer than its middle
 * ('size'); its middle, where that is within reach ('move'). { what, M, mid (that copy's middle, M·at) }; null where
 * the press is on neither, or the thing is none that stands.
 *
 * `reach`: a length of the surface; or how far the press is from a point, in parts of the reach (Infinity where the
 * picture does not show the point). The page asks the screen: a reach of so many pixels is no one length of the
 * surface, and at the rim of a disc or a plane's horizon a pixel is a long way. Measured at the press alone, a press at
 * the rim took the chosen thing from 560 px away (Mon 14 Dec 2026).
 *
 * One copy and no more. For some hours of Mon 14 Dec 2026 every copy was asked: on a pattern of many copies the
 * places that took the chosen thing then lay all over the picture, and a stroke meant to stand a second thing carried
 * the first instead (the pencil's check stood one wheel where three were asked); on a phone, where the copies crowd,
 * no copy had the room to show the two and the thing could not be taken at all.
 */
export function gripOn(kind, it, M, P, reach) {
  if (!it || !movesByItself(it.type)) return null;
  const by = M || I3, p = fixPoint(kind, P);
  const mid = fixPoint(kind, apply3(by, it.at)), end = fixPoint(kind, apply3(by, endOf(kind, it)));
  // (how far the press is from each, in parts of the reach: the nearer takes it)
  const apart = typeof reach === 'function' ? reach : (X) => (reach > 0 ? dist(kind, X, p) / reach : Infinity);
  const fm = apart(mid), fe = apart(end);
  if (fe <= 1 && fe < fm) return { what: 'size', M: by, mid };
  return fm <= 1 ? { what: 'move', M: by, mid } : null;
}
/**
 * Whether the pattern's symmetries A and B (null: the copy he made) show the same copy of the thing: its middle in the
 * same place, to within `tol`. A tap on a thing goes to the copy whose middle is nearest the tap (copyNear): where
 * that is the copy that shows the two places, the tap lets the thing go; where it is another, the two go to that one.
 */
export function sameCopy(kind, it, A, B, tol) {
  if (!it || !it.at) return false;
  return dist(kind, fixPoint(kind, apply3(A || I3, it.at)), fixPoint(kind, apply3(B || I3, it.at))) <= tol;
}

/**
 * The thing carried by the hand: the copy of it that the symmetry M shows goes where the surface's symmetry T takes
 * it (draw-geom.js, slide: from where the hand took hold to where the hand is), and every other copy goes with it
 * as the pattern has it. So the thing as the drawing keeps it moves by M⁻¹·T·M, and no copy changes its colour or
 * its time: the copy in the hand is the one it was. Null where the numbers do not carry the place.
 * (By one of the three after another, for their product has none of the digits: a wheel that a hand carried twelve units round a tube's ring by a copy three repeats on was let go 450 px from there.)
 */
export function movedItem(kind, it, M, T) {
  const back = invIso(kind, M), goes = (x) => apply3(back, apply3(T, apply3(M, x)));
  const at = fixPoint(kind, goes(it.at));
  if (!at.every(Number.isFinite) || !carried(kind, at)) return null;
  const aim = fixDir(kind, at, goes(it.aim)) || someDir(kind, at);
  return { ...it, at, aim };
}

/**
 * The same thing told some repeats of a tube nearer (ring-copies.js, handRound): the copy of it that the symmetry M shows (null: the one that he made) by the motion `by` of the plane, which is a symmetry of the surface; and `on` repeats farther on by what
 * it keeps of that. So all its copies stand where they stood, and M shows the same one. (What is told nearer is the copy in the hand: one that a half-turn of 22f shows has the thing itself go the other way.)
 */
export function toldNearer(kind, it, M, by, on, set) {
  const next = movedItem(kind, it, M || I3, by);
  return next && { ...next, on: leastOn(set, (it.on || 0) + on) };
}

/**
 * The thing with its end where the hand has put it: P is the hand's place, by the copy the symmetry M shows. The
 * middle stays; the length from it to P is the thing's size again (a wheel's radius, a quarter of a ball's way, a
 * pulse's widest ring) and the way there its heading. `least`: the shortest such length (a hand on the middle
 * itself gives that, and the heading it had).
 */
export function sizedItem(kind, it, M, P, least = 0) {
  const c = fixPoint(kind, apply3(M, it.at)), way = toward(kind, c, fixPoint(kind, P));
  const far = Math.max(way.s, least);
  if (!(far > 0) || !Number.isFinite(far)) return null;
  const back = invIso(kind, M);
  const aim = way.d && way.s > 0.25 * least ? fixDir(kind, it.at, apply3(back, way.d)) || it.aim : it.aim;
  const next = { ...it, aim };
  if (it.type === 'wheel') { next.r = far; next.w = Math.min(it.w, 0.4 * far); }
  else if (it.type === 'cannon') next.speed = 4 * far;
  else if (it.type === 'pulse') next.speed = far / (it.life > 0 ? it.life : 1);
  else return null;
  return kept(next);
}

/** How far the folded things reach from the point c of the piece, at most (so that the walk over the copies knows how large a copy is). */
export function reachFrom(items, kind, c) {
  let far = 0;
  for (const it of items) {
    if (it.type === 'stroke') {
      const pad = it.w / 2 + (it.beads > 0 ? (it.r > 0 ? it.r : 1.6 * it.w) : 0);
      for (const part of it.parts) for (let i = 0; i + 2 < part.pts.length; i += 3) far = Math.max(far, dist(kind, c, [part.pts[i], part.pts[i + 1], part.pts[i + 2]]) + pad);
    } else far = Math.max(far, dist(kind, c, it.q) + reachOf(it));
  }
  return far;
}

/** Where they lie, as discs in the piece, [{ c, r }]: each thing, and each point of a stroke, which counts as wide as a glance takes it for, in shares of the room that a drawing has there (ink-side.js). */
export const discsOf = (items, room) => items.flatMap((it) => (it.type !== 'stroke' ? [{ c: it.q, r: reachOf(it) }]
  : it.parts.flatMap(({ pts }) => Array.from({ length: Math.floor(pts.length / 3) }, (_, i) => ({ c: [pts[3 * i], pts[3 * i + 1], pts[3 * i + 2]], r: Math.max(it.w, STROKE_SEEN * room) })))));
const STROKE_SEEN = 0.12;

/** How long a folded stroke is, over all its parts. */
export const strokeLength = (kind, st) => st.parts.reduce((s, p) => s + runLength(kind, p.pts), 0);

// ---- a drawing as text, to keep ------------------------------------------------------------------------------
const r6 = (x) => Math.round(x * 1e6) / 1e6;
const r9 = (x) => Math.round(x * 1e9) / 1e9;
const packPts = (kind, pts, r) => {
  const out = [];
  for (let i = 0; i + 2 < pts.length; i += 3) { out.push(r(pts[i]), r(pts[i + 1])); if (kind === 'S') out.push(r(pts[i + 2])); }
  return out;
};
const unpackPts = (kind, a) => {
  const out = [], k = kind === 'S' ? 3 : 2;
  // (a point the numbers cannot carry is left out: draw-geom.js, carried)
  for (let i = 0; i + k - 1 < a.length; i += k) { const p = fixPoint(kind, [a[i], a[i + 1], kind === 'S' ? a[i + 2] : 0]); if (carried(kind, p)) out.push(p[0], p[1], p[2]); }
  return out;
};
const nums = (a) => Array.isArray(a) && a.every(Number.isFinite);

/** The drawing as a plain object (JSON), for the browser's store: { v, kind, no, items }. `no`: which drawing this is a state of (draw-keep.js, meet): 1, or the number of its own that one has which an older page had kept. */
export const packDrawing = (dr, kind) => ({ v: DRAW_VERSION, kind, no: dr.no || 1, items: dr.items.map((it) => packItem(kind, it)) });
/** That number, of a text in the store; 0: an older page has kept it. (What cannot be read has the usual one) */
export function drawingNo(text) { try { return JSON.parse(text).no || 0; } catch { return 1; } }
/** A thing stands in the store as it was read there, or as it was first written. (Read and written anew the ninth place of a heading was another one, and two tabs know by its text whether a thing was changed: joinDrawing) */
const asKept = new WeakMap();
function packItem(kind, it) {
  if (!asKept.has(it)) asKept.set(it, packed(kind, it));
  return asKept.get(it);
}
function packed(kind, it) {
  if (it.type === 'stroke') return { t: 's', id: it.id, ink: it.ink, w: r9(it.w), a: r6(it.a), b: it.beads || 0, sp: it.speed, r: r9(it.r || 0), p: packPts(kind, it.raw, r6), ...farOn(it) };
  // (a moving thing's place to nine places: a cannon that Solve has closed is still closed when it is read again)
  const o = { t: it.type[0], id: it.id, ink: it.ink, w: r9(it.w), a: r6(it.a), q: packPts(kind, it.at, r9), d: [r9(it.aim[0]), r9(it.aim[1]), r9(it.aim[2])], n: it.n, sp: it.speed, ph: it.phase };
  if (it.type === 'wheel') o.r = it.r;
  if (it.type === 'cannon') { o.r = it.r; o.life = it.life; }
  if (it.type === 'pulse') o.life = it.life;
  return Object.assign(o, farOn(it));
}

/** What a thing is called that has no name in the store (until the evening of Fri 25 Dec 2026 none was kept), and one that a surface comes with: by its place, which is the same in every tab. */
const nameByPlace = (o) => `${o.t}${(o.p ?? o.q).slice(0, 2)}`;
/** A drawing from what packDrawing made, or null where it is not one for a surface of this kind. */
export function unpackDrawing(o, kind) {
  if (!o || o.v !== DRAW_VERSION || o.kind !== kind || !Array.isArray(o.items)) return null;
  const dr = createDrawing(), names = new Set(), read = (it, thing) => {
    let id = typeof it.id === 'string' && /^[\w.,-]{1,80}$/.test(it.id) ? it.id : nameByPlace(it);
    while (names.has(id)) id += '-';
    names.add(id); thing.id = id; asKept.set(thing, it); dr.items.push(thing);
  };
  for (const it of o.items) {
    if (!it || typeof it !== 'object') continue;
    if (it.t === 's') {
      if (!nums(it.p)) continue;
      const raw = unpackPts(kind, it.p);
      if (raw.length >= 3) read(it, strokeOf({ ink: it.ink, w: it.w, a: it.a, beads: it.b, speed: it.sp, r: it.r, on: it.on }, raw));
      continue;
    }
    const type = it.t === 'w' ? 'wheel' : it.t === 'c' ? 'cannon' : it.t === 'p' ? 'pulse' : '';
    if (!type || !nums(it.q) || !nums(it.d) || it.d.length < 3) continue;
    const at = unpackPts(kind, it.q);
    if (at.length < 3) continue;
    const el = makeElement(kind, type, at.slice(0, 3), it.d.slice(0, 3), { ink: it.ink, w: it.w, a: it.a, phase: it.ph, r: it.r, n: it.n, speed: it.sp, life: it.life, on: it.on });
    if (el) read(it, el);
  }
  return dr;
}

/** The things of a drawing in the store; null where that is no drawing for a surface of this kind. */
function itemsOf(text, kind) {
  try { return unpackDrawing(JSON.parse(text), kind).items; } catch { return null; }
}
/**
 * One drawing in two tabs of a browser (draw-keep.js). `was`: its text as this page last read or kept it, null where there was none; `now`: as another tab has kept it since. What was drawn there comes in, at every step of the
 * history too, so that no step back takes it away; what was moved or changed there is so at every step, and one thing as before; what was taken away there goes, and one step back brings it; what this page has made, changed or
 * taken away since stays so. The drawing that a surface comes with, nobody's, gives way. True where there is more here then than in `now`.
 */
export function joinDrawing(dr, kind, was, now) {
  const there = itemsOf(now, kind), byName = (list) => new Map(list.map((it) => [it.id, it])), before = byName(itemsOf(was, kind) ?? []);
  if (!there) return false;
  if (dr.starter) { dr.items = []; dr.starter = false; }
  const texts = new Map(), textOf = (it) => { if (!texts.has(it)) texts.set(it, JSON.stringify(packItem(kind, it))); return texts.get(it); }, had = dr.items, mine = byName(had), theirs = byName(there);
  const asItWas = (it) => before.has(it.id) && textOf(it) === textOf(before.get(it.id));   // (as the two last had it)
  // (a thing that this page has, or had, in the very form is that one again: it may be the one that is in the hand, and a step that changes nothing is known by it)
  const forms = new Map([...new Set([had, dr.past, dr.future].flat(2))].map((it) => [it.id + textOf(it), it])), own = (it) => forms.get(it.id + textOf(it)) ?? it;
  const items = there.filter((it) => mine.has(it.id) || !asItWas(it)).map((it) => { const here = mine.get(it.id); return here && !asItWas(here) ? here : own(it); });
  items.push(...had.filter((it) => !theirs.has(it.id) && !asItWas(it)));
  const is = byName(items), came = items.filter((it) => !mine.has(it.id));
  const all = (list) => { const names = byName(list); return [...list.map((it) => (mine.get(it.id) === it && is.get(it.id)) || it), ...came.filter((it) => !names.has(it.id))]; };
  // (what was here until now is a step: with what was taken away there. And one that would change nothing, but for the order, is none)
  const alike = (a, b) => { const its = new Set(b); return a.length === b.length && a.every((it) => its.has(it)); }, steps = (lists) => lists.map(all).filter((list, i, those) => !alike(list, those[i + 1] ?? items));
  dr.past = steps([...dr.past, had]);
  dr.future = steps(dr.future);
  dr.items = items;
  dr.rev++;
  return items.length !== there.length || items.some((it) => !theirs.has(it.id) || textOf(it) !== textOf(theirs.get(it.id)));
}

/** The room a first drawing is made for, at most: on a plane and in the disc; on a sphere. */
export const START_MOST = 1.2, START_MOST_SPHERE = 0.6;
/** And no more than this part of the picture's smaller side (the drawing reaches three quarters of its room). */
export const START_PART = 0.3;
/** How many places are tried on the way from the middle of the picture to the piece's roomiest place. */
export const START_STEPS = 48;

/**
 * Where a first drawing stands, and the room it is made for: { c (a point of the piece), r }.
 *   set:    the piece as the Clocks have it (clocks.js, buildClocks: kind, p0, walls, q its roomiest place, room)
 *   home:   the point of the piece whose copy is at the middle of the picture, or null where the picture is not known
 *   unitPx: how many px a unit of the surface is there; side: the picture's smaller side, px
 *   edge:   a frieze's strip, as roomAt takes it
 *
 * The piece's roomiest place is where the Clocks' scroll stands, and in most pictures a copy of it is near the
 * middle. Where the piece is as large as the picture it may be at the rim of what is seen, or beyond it: on the
 * sphere 22 it lies on the limb, edge on, and on 1•, the pattern with one centre and no turn, above the picture's
 * top (Sun 13 Dec 2026: a wheel 500 px wide, half of it off the screen). So the place is looked for from the middle
 * of the picture: the first one, on the straight way from there to the roomiest place, that has the room the
 * drawing asks for. And the drawing asks for no more than a part of the picture.
 */
export function startPlace(set, home = null, unitPx = 0, side = 0, edge = null) {
  const kind = set.kind, q = set.q || set.p0;
  let r = Math.min(set.room > 0 ? set.room : 1, kind === 'S' ? START_MOST_SPHERE : START_MOST);
  if (unitPx > 0 && side > 0) r = Math.min(r, (START_PART * side) / unitPx);
  if (!home) return { c: q, r };
  const way = toward(kind, home, q);
  if (!way.d) return { c: q, r };
  for (let i = 0; i < START_STEPS; i++) {
    const x = fixPoint(kind, step(kind, home, way.d, (way.s * i) / START_STEPS));
    if (roomAt(kind, set.p0, set.walls, x, edge) >= r) return { c: x, r };
  }
  return { c: q, r };
}

/**
 * A first drawing for a surface nobody has drawn on: a wheel, a cannon and a short stroke round the point c of the
 * piece, sized by the room it has there (`room`: startPlace's), so that the print shows what it is before the first
 * stroke. Not a step of undo.
 */
export function starterDrawing(kind, c, room) {
  const dr = createDrawing();
  const r = Math.max(1e-3, Math.min(room, kind === 'S' ? START_MOST_SPHERE : START_MOST));
  const d0 = someDir(kind, c);
  const wheel = makeElement(kind, 'wheel', c, d0, { ink: 'c0', r: 0.42 * r, n: 5, speed: 1, w: 0.05 * r });
  const from = step(kind, c, turned(kind, c, d0, 2.2), 0.62 * r);
  const cannon = makeElement(kind, 'cannon', from, turned(kind, from, someDir(kind, from), 0.9), { ink: 'c1', r: 0.07 * r, n: 2, speed: 5 * r, life: 1, w: 0.05 * r });
  const pts = [];
  for (let i = 0; i <= 24; i++) {
    const a = -0.5 + (1.9 * i) / 24, p = step(kind, c, turned(kind, c, d0, a), r * (0.62 + 0.1 * Math.sin(5 * a)));
    pts.push(p[0], p[1], p[2]);
  }
  const stroke = makeStroke(kind, pts, { ink: '#f2b134', w: 0.045 * r, a: 1 });
  dr.items = [stroke, wheel, cannon].filter(Boolean);
  for (const it of dr.items) it.id = nameByPlace(packed(kind, it));
  dr.starter = true;
  return dr;
}
