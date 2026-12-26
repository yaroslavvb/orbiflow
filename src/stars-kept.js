// stars-kept.js — the surface's copies in sight for a print that is laid tile by tile (the Quotient, the Pants), told by the
// star and kept from picture to picture. pattern.js, scene(), lists them tile by tile for whoever asks for more than the print.
//
// His note of Wed 23 Dec 2026, 17:42, of 642's Quotient on the band, on the iPad: "I'm scrolling down in the band view for 642,
// and it's not meeting the 60 fps. It's jumpy." Every picture walked 11,900 tiles there, and sorted and sent as many places to
// the card: 7 and 2 ms of the 11 that its script took. Fewer tiles would have been quicker too, but it is the finest ones, along
// the picture's edge, that are many, and a picture that leaves them out as it begins to move is another picture. So there is one list, at
// rest and in motion. On the band and the half-plane it ends where a piece is a pixel and a half wide (page-scene-reach.js, PIECE_DOTS),
// and beyond that lies the print's own colour (chain-gl-sheets.js, ground). In Poincaré's disc and in Klein's it serves 237, 642 and the
// others whose tiles are many; the radial views end where a tile is 4 px wide, and have the tiler's list as before.
//
// Two things make it short and leave none out:
//
//   THE STAR. Tiles are small, and so many, only where the ends of a pair of pants are points of small orders. The tiles round
//   one such point, the front and the back of the pants by turns, twice its order in all, are one figure: a star. So the stars
//   lay the plane as the tiles do, and there are 12 times fewer of them on 642, 14 on 237. What a star looks like is one sheet
//   (tile-sheet.js, starSheetsOf), as what a tile looks like is. One sheet is as fine all over as its nearest place has to be: that
//   costs the card little while the star is small, and on 888, whose stars go 3.2 from their middle, or up a cusp's arm, three to
//   five times the corners. So a star is round the point of the highest order from which it goes no farther than STAR_REACH, and a
//   tile that has no such point, or a cusp, is a star by itself.
//   KEPT. As marks-kept.js has the group's marks: the copies stand where one view had them (the anchor), a picture takes in those
//   that come and lets go of those that leave, and far from the anchor another set is begun, a part at each picture. Here a copy
//   is told by its whole outline, a cusp's horn with it, and not by its middle, so none that shows is missing. Whatever stands
//   beside the list is asked at every picture, for a quick hand brings any of it in with one; and so that it costs little, a star
//   has the outlines of those beside it in its own numbers, and what is asked of one is a yes or a no.
//
//   starsOf(geo)        the surface's kinds of stars: what tiles each has, which stars lie next to it, and how many tiles the least of them has
//   createKeptStars()   one for the page: a function that gives the copies in sight (Stars) for a surface as it stands now, or
//                       null where they cannot be told so: a surface with an open end, whose copies the funnels part

import { I3, mul, mulInto, inv, invInto, apply, dist, fromOrigin, unitPt } from './hyp.js';
import { KEEP, JUMP, SOONER, PART, MOST, farthest, loose, grown, wayOf, oneFrame } from './marks-kept.js';
import { TileSet, knownWithin } from './tile-set.js';
import { tileHere } from './tile-locate.js';
import { rootTile, geoMaxHexR } from './tile-walk.js';
import { wholeOf } from './hyp-pieces.js';
import { hullOf } from './tile-sheet.js';
import { uhpViewport, protoStats } from './pattern.js';

/** Round a point of a higher order than this the tiles are no star, and none goes farther from its middle than so: there would be as many as in the picture, and as fine as the nearest (above). */
const MOST_ORDER = 12, STAR_REACH = 1.35;
/**
 * The arm of a tile, beyond where its outline is cut off at a cusp (tile-walk.js, cuspArms), is looked for where a unit has so many px and more, and is
 * in the picture where some of it is so many px wide there. (Without the second, 23∞ on the band had 18,000 tiles with the view as far down a cusp as it
 * may go, and ∞∞∞ 75 million corners; now 10,000 and 45, where the tiler had 13,000 and 34 and left a bare half-disc. Narrower arms are nothing but
 * their lines, one over another, and where they are not listed the print's own colour stands: at 0.2 px a pale spot 14 px high at the cusp's foot, and at
 * this one of 4 px.)
 */
const ARM_PX = 3, ARM_WIDE = 0.03;
/** How much wider than the picture its window is taken, px: a hand's next step may show it. */
const PAD_PX = 24;
/** So many copies are taken into the next set at each picture, however few the first has (marks-kept.js says why there are two). */
const SOME = 60;

/** An outline as the motion M has it: its corners and its sides' normals go alike. */
function carried(hull, M) {
  if (!hull) return null;
  const { n, long } = hull, go = (x, y, z) => [0, 3, 6].map((r) => x.map((_, k) => M[r] * x[k] + M[r + 1] * y[k] + M[r + 2] * z[k])), [x, y, z] = go(hull.x, hull.y, hull.z), [nx, ny, nz] = go(hull.nx, hull.ny, hull.nz);
  return { n, x, y, z, nx, ny, nz, long };
}

const kindsOf = new WeakMap();
/**
 * The kinds of stars of a surface: { stars, at, least }. A star is { tiles: [{ y, par, at }], mid, hull, most, wide, arms, cusps, nb: [{ kind, Mc, … }] }: its tiles, each
 * by its frame in the star's own; its middle; its outline, and the cosh and sinh of how far that goes from there; by a cusp, the outline with the arms that
 * run to it, or null, and of each arm the middle of where it leaves the tile, P, and its cusp, X; and the stars that share a side with it, each by its
 * frame in this one's, and with its middle, its outlines and its arms as this one has them.
 * A pair of pants with no such point has its front and its back for stars of one tile. at[2 y + par]: { kind, to }, of which star that
 * tile is, and how the star's frame comes from the tile's; least: of how many tiles the smallest star is.
 */
export function starsOf(geo) {
  let got = kindsOf.get(geo);
  if (got) return got;
  const { hex, nb, Ci } = geo, stars = [], at = [];
  const across = (y, par, k) => nb[y][par].find((r) => r.via.seam === k).Mc;
  hex.forEach((H, y) => {
    let i = -1;
    const small = (e) => e.kind === 'cone' && e.order <= MOST_ORDER && H.verts.every((v) => dist(v, e.P) <= STAR_REACH);
    if (!H.end.some((e) => e.kind === 'cusp')) H.end.forEach((e, k) => { if (small(e) && (i < 0 || e.order > H.end[i].order)) i = k; });
    if (i < 0) { for (const par of [0, 1]) { at[2 * y + par] = { kind: stars.length, to: I3 }; stars.push({ tiles: [{ y, par, at: I3 }], seams: [] }); } return; }
    // (the two seams that run to the point are crossed by turns, all the way round it. The star's frame is that of a front tile,
    // carried to the point: of its turns all are the same star)
    const seams = [(i + 1) % 3, (i + 2) % 3], to = fromOrigin(apply(Ci[y], H.end[i].P)), tiles = [];
    at[2 * y] = { kind: stars.length, to }; at[2 * y + 1] = { kind: stars.length, to: mul(across(y, 1, seams[0]), to) };
    for (let n = 0, Q = inv(to); n < 2 * H.end[i].order; n++) { const par = n % 2; tiles.push({ y, par, at: Q }); Q = mul(Q, across(y, par, seams[par])); }
    stars.push({ tiles, seams });
  });
  stars.forEach((s, kind) => {
    s.nb = [];
    for (const t of s.tiles) for (const r of nb[t.y][t.par]) {
      if (s.seams.includes(r.via.seam)) continue;
      const to = at[2 * r.y + r.par], Mc = mul(mul(t.at, r.Mc), to.to), same = (k, q) => k === to.kind && Math.abs(Mc[2] - q[2]) + Math.abs(Mc[5] - q[5]) < 1e-6 * (1 + Mc[8]);
      if (!same(kind, I3) && !s.nb.some((q) => same(q.kind, q.Mc))) s.nb.push({ kind: to.kind, Mc });
    }
    const round = (of) => s.tiles.flatMap((t) => { const M = mul(t.at, Ci[t.y]); return of(hex[t.y]).map((v) => apply(M, v)); }), body = round((H) => H.verts);
    // (a pair of pants squeezed onto its waist has no outline: it is told by how far it goes)
    s.hull = hullOf(body); s.most = body.reduce((z, p) => Math.max(z, p[2]), 1); s.wide = Math.sqrt(s.most * s.most - 1);
    s.cusps = s.tiles.flatMap((t) => hex[t.y].end.filter((e) => e.kind === 'cusp').map((e) => {
      const M = mul(t.at, Ci[t.y]), P = apply(M, unitPt([0, 1, 2].map((c) => e.ta[c] + e.tb[c]))), X = apply(M, e.X);
      return { P, X, h: P[2] * X[2] - P[0] * X[0] - P[1] * X[1] };
    }));
    s.arms = s.cusps.length ? hullOf(round(wholeOf)) : null; s.mid = [0, 0, 1];
  });
  for (const s of stars) for (const r of s.nb) {
    const { hull, most, wide, arms, cusps } = stars[r.kind], M = r.Mc;
    Object.assign(r, { mid: [M[2], M[5], M[8]], hull: carried(hull, M), most, wide, arms: carried(arms, M), cusps: cusps.map(({ P, X, h }) => ({ P: apply(M, P), X: apply(M, X), h })) });
  }
  got = { stars, at, least: Math.min(...stars.map((s) => s.tiles.length)), nbs: Math.max(...stars.map((s) => s.nb.length)) };
  kindsOf.set(geo, got);
  return got;
}

/**
 * What of the plane the picture shows, as the rows by which a place is told, each with the most that it may be there: `row` in the
 * picture's own coordinates; `sq`, its square: 1, how high a place stands, 0, the same of a point at infinity, -1, how far it is from a line; `lim`; and
 * `keep`, the same for a copy that is let go. In a round chart (no `vp`) that is a distance from the middle, R. The half-plane's window and
 * the band's are the pane's, drawn a little wider, down to where a unit has `leastPx`; and what stands over the half-plane's picture, narrower
 * and narrower, is followed no farther than its corners are. reach: how far from the middle its farthest corner is.
 */
function pictureOf(vp, R, leastPx) {
  const all = (reach, ...rows) => ({
    vp, reach, n: rows.length, row: Float64Array.from(rows.flatMap(([row]) => row)),
    sq: Float64Array.from(rows, (r) => r[1]), lim: Float64Array.from(rows, (r) => r[2]), keep: Float64Array.from(rows, (r) => r[3]),
  });
  const ball = (r, keep = KEEP) => [[0, 0, 1], 1, Math.cosh(r), Math.cosh(r + keep)], beside = (row, lim = 0) => [row, -1, lim, Math.sinh(Math.asinh(lim) + KEEP)];
  // (none is kept longer in a round picture: where its list ends the lines still show a little, and the rim that a hand leaves would be another)
  if (!vp) return all(R, ball(R, 0));
  const { S, W, H, cx, cy } = vp;
  if (vp.band) {
    // (along the strip from one end of the picture to the other, and across it to its edges, or to the picture's where they lie outside)
    const [a0, a1, c0, c1] = vp.upright ? [cy - H, cy, cx - W, cx] : [-cx, W - cx, cy - H, cy], x0 = (a0 - PAD_PX) / S, x1 = (a1 + PAD_PX) / S;
    const far = Math.sqrt(Math.max(1, (S / leastPx) ** 2 - 1)), up = (c) => { const y = (c + PAD_PX) / S; return y < 1.55 ? Math.min(far, Math.tan(Math.max(0, y))) : far; };
    const high = up(c1), deep = up(-c0);
    return all(
      Math.acosh(Math.cosh(Math.max(x1, -x0)) * Math.hypot(1, Math.max(high, deep))),
      beside([0, 1, 0], high), beside([0, -1, 0], deep), beside([Math.cosh(x1), 0, -Math.sinh(x1)]), beside([-Math.cosh(x0), 0, Math.sinh(x0)]),
    );
  }
  const { cosA, sinA, y0 } = vp, x0 = -(cx + PAD_PX) / S, x1 = (W - cx + PAD_PX) / S, low = Math.max(leastPx, y0 - H - PAD_PX) / S, top = Math.max(1, y0 / S);
  const reach = Math.acosh(Math.max(...[x0, x1].flatMap((u) => [low, top].map((v) => (1 + u * u + v * v) / (2 * v)))));
  return all(
    reach, [[-sinA, -cosA, 1], 0, 1 / low, Math.exp(KEEP) / low], ball(reach),
    beside([cosA + x1 * sinA, x1 * cosA - sinA, -x1]), beside([-cosA - x0 * sinA, sinA - x0 * cosA, x0]),
  );
}

/**
 * The copies in sight as the painter takes them (chain-gl-sheets.js): `n` of them, of what kind each is, and where it stands in the
 * picture, nine numbers each; and where the list ends: how many px a unit has there, on the half-plane and the band (leastPx), or how far
 * out of a round chart that is, and how much farther its lines go out (end, past); and how far from the middle its farthest copy may
 * show (reach). Whoever goes over them is given their tiles, as scene() lists those.
 */
export class Stars {
  constructor() { this.stars = []; this.leastPx = this.end = this.past = this.reach = 0; this.n = 0; this.kind = new Int32Array(0); this.place = new Float64Array(0); }
  get length() { let sum = 0; for (let i = 0; i < this.n; i++) sum += this.stars[this.kind[i]].tiles.length; return sum; }
  * [Symbol.iterator]() {
    for (let i = 0; i < this.n; i++) for (const { y, par, at } of this.stars[this.kind[i]].tiles) yield { y, par, Mc: mul(this.place.subarray(9 * i, 9 * i + 9), at) };
  }
}

/** A set of copies: those in the picture, as the view that it was begun in has them. */
function createSet() {
  let told = null;                                                                     // the surface's kinds of stars
  let camWas = null, epoch = 0, rootWas = -1;                                          // the last picture's view, as the surface counts them (geo.cam), and the tile that the page stood on
  const root = new Float64Array(9), rootNow = new Float64Array(9), step = new Float64Array(9), nine = new Float64Array(9), here = new Float64Array(9);
  const rv = new Float64Array(9);                                                      // how the picture stands to the anchor
  const rows = new Float64Array(12), mine = new Float64Array(12);                      // the picture's rows (pictureOf) as the anchor has them, and as the copy that is asked has them
  let last = null;                                                                     // the picture that the rows are of: the last one that was asked for its copies
  let inHand = 0, had = 0;                                                             // that copy, and which of the rows it has so far

  // The copies: `frames` where each stands; `out` which of its neighbours are not in the list, as far as is known, and `open` whether any is not.
  const at = new TileSet(1024), free = [], queue = [];
  let top = 0, live = 0, added = 0, gone = 0, room = 256;
  let frames = new Float64Array(9 * room), is = new Uint8Array(room), kind = new Int32Array(room), out = null, open = new Uint8Array(room);

  /** The set is begun anew where the view stands, from the copy under its middle: that is in the picture, whatever tend finds round it. */
  function begin(g, kinds) {
    if (told !== kinds) { told = kinds; out = new Uint8Array(room * told.nbs); }
    at.clear(knownWithin(g)); is.fill(0, 0, top); free.length = 0; top = live = 0;
    if (!g.cam) { g.cam = I3.slice(); g._expectedView = g.st.view.slice(); g._expectedRoot = g.st.root; }
    camWas = g.cam; epoch = g.camEpoch || 0; rootWas = g.st.root;
    rv.set(I3); mulInto(root, g.M[g.st.root], g.C[g.st.root]);
    const start = tileHere(g) || rootTile(g), to = told.at[2 * start.y + start.par];
    mulInto(nine, mul(start.M, g.C[start.y]), to.to);
    copyAt(to.kind);
  }

  /**
   * How the picture stands to the anchor now, into rv; or why it cannot be told from where it stood. It is not where its middle lay outside of the last picture. Otherwise
   * the copy there is in the list, stays in it, and all that show are found from it, each beside one that shows. (Zoomed in 15 times, no more than JUMP is ten
   * pictures: when the Quotient came back after such a way under another print, the star that had filled the picture was still the only one, now beside it,
   * and none next to it showed. One flat colour, and so it stayed under the hand, until the evening of 24 Dec 2026)
   */
  function follow(g) {
    const why = wayOf(g, camWas, epoch, step);
    if (why) return why;
    camWas = g.cam; epoch = g.camEpoch || 0;
    if (!(step[8] <= JUMP)) return 'the view jumped';
    mulInto(rv, step, rv);
    // (by the very tile that the page stands on, which its other lists are laid from: the hand's steps, added up, part from it by
    // what each rounds. Where the page has gone over to another tile, that one is noted as the steps have it)
    mulInto(rootNow, g.M[g.st.root], g.C[g.st.root]);
    mulInto(nine, invInto(nine, rv), rootNow);
    if (g.st.root !== rootWas || !oneFrame(nine, root, 0)) { rootWas = g.st.root; root.set(nine); }
    mulInto(rv, rootNow, invInto(nine, root));
    for (let c = 0; c < last.n; c++) if (!(rows[3 * c + 2] * rv[8] - rows[3 * c] * rv[6] - rows[3 * c + 1] * rv[7] <= last.lim[c])) return 'the view jumped';
    return '';
  }
  /** The number of the copy of that kind whose frame is `nine`, or -1. */
  const known = (k) => at.findIdxXYZ(k, 0, nine[2], nine[5], nine[8], loose(nine[8]));
  /** That copy is in the picture from now on, and is to be asked for its neighbours. */
  function copyAt(k) {
    const i = free.length ? free.pop() : top++;
    if (i >= room) { room *= 2; frames = grown(frames, room, 9); is = grown(is, room, 1); kind = grown(kind, room, 1); out = grown(out, room, told.nbs); open = grown(open, room, 1); }
    at.addIdxXYZ(k, 0, nine[2], nine[5], nine[8], loose(nine[8]), i);
    for (let c = 0, o = 9 * i; c < 9; c++) frames[o + c] = nine[c];
    is[i] = open[i] = 1; kind[i] = k;
    out.fill(1, i * told.nbs, i * told.nbs + told.stars[k].nb.length);
    live++; added++;
    return i;
  }
  /** Copy i has gone: of the neighbours of copy j it is the one that stood there (no two of a kind stand so near), and may come in again beside it. */
  function miss(j, i) {
    const { nb } = told.stars[kind[j]], o = 9 * i, p = 9 * j, z = frames[o + 8];
    open[j] = 1;
    for (let r = 0; r < nb.length; r++) {
      if (nb[r].kind !== kind[i] || out[j * told.nbs + r] !== 0) continue;
      const [a, b, c] = nb[r].mid;
      if (Math.abs(frames[p] * a + frames[p + 1] * b + frames[p + 2] * c - frames[o + 2]) + Math.abs(frames[p + 3] * a + frames[p + 4] * b + frames[p + 5] * c - frames[o + 5]) < 1e-3 * z) out[j * told.nbs + r] = 1;
    }
  }
  /** Copy i is not in the picture any more. */
  function letGo(i) {
    const { nb } = told.stars[kind[i]], o = 9 * i;
    at.deleteAt(kind[i], 0, frames[o + 2], frames[o + 5], frames[o + 8], i);
    is[i] = 0; free.push(i);
    live--; gone++;
    for (let c = 0; c < 9; c++) here[c] = frames[o + c];
    for (let r = 0; r < nb.length; r++) {
      mulInto(nine, here, nb[r].Mc);
      const j = known(nb[r].kind);
      if (j >= 0) miss(j, i);
    }
  }
  /** Row c of the picture as the copy in hand has it, into `mine`: worked out as it is asked for, for the first or the second mostly says no. */
  function rowOf(c) {
    had |= 1 << c;
    const o = 9 * inHand, a = rows[3 * c], b = rows[3 * c + 1], d = rows[3 * c + 2];
    mine[3 * c] = a * frames[o] + b * frames[o + 3] + d * frames[o + 6];
    mine[3 * c + 1] = a * frames[o + 1] + b * frames[o + 4] + d * frames[o + 7];
    mine[3 * c + 2] = a * frames[o + 2] + b * frames[o + 5] + d * frames[o + 8];
  }
  /** Which of the neighbours of copy i come into the picture: they are added to the queue. */
  function lookRound(i, picture, forArms) {
    const { nb } = told.stars[kind[i]], first = i * told.nbs;
    inHand = i; had = 0;
    let left = 0;
    for (let r = 0; r < nb.length; r++) {
      if (out[first + r] === 0) continue;
      if (!shows(nb[r], picture, forArms, false) || live >= MOST) { left = 1; continue; }
      for (let c = 0, o = 9 * i; c < 9; c++) here[c] = frames[o + c];
      mulInto(nine, here, nb[r].Mc);
      if (known(nb[r].kind) < 0) queue.push(copyAt(nb[r].kind));
      out[first + r] = 0;
    }
    open[i] = left;
  }
  /** Is copy i still in the picture, or no farther out of it than KEEP? Its middle says so of most. */
  function stays(i, picture, forArms) {
    const { n, keep } = picture, o = 9 * i, x = frames[o + 2], y = frames[o + 5], z = frames[o + 8];
    let c = 0;
    while (c < n && rows[3 * c] * x + rows[3 * c + 1] * y + rows[3 * c + 2] * z <= keep[c]) c++;
    if (c === n) return true;
    inHand = i; had = 0;
    return shows(told.stars[kind[i]], picture, forArms, true);
  }

  /**
   * Does some of that star lie in the picture: of its tiles' bodies, or, by a cusp, of an arm that is wide enough there to be seen? It is one that is in the
   * list (`kept`), or one beside a copy, by the numbers of that copy (starsOf); and `mine` has the picture's rows in the same.
   */
  function shows(star, picture, forArms, kept) {
    // (the outline with the arms holds the one without them, and an arm is looked for no nearer the edge than a body: most that stand beside the list are out by this alone)
    if (star.arms && !kept && !within(star, star.arms, picture, kept)) return false;
    if (within(star, star.hull, picture, kept)) return true;
    return !!star.arms && within(star, star.arms, forArms, kept) && armPx(star.cusps, forArms) >= (kept ? 0.8 : 1) * ARM_WIDE;
  }
  function within({ mid, most, wide }, hull, { n, sq, lim, keep }, kept) {
    const to = kept ? keep : lim;
    for (let c = 0; c < n; c++) {
      if (!(had & (1 << c))) rowOf(c);
      const a = mine[3 * c], b = mine[3 * c + 1], d = mine[3 * c + 2], v = a * mid[0] + b * mid[1] + d * mid[2];
      if (v <= to[c]) continue;
      // (a pair of pants squeezed onto its waist has no outline: how near a disc about it comes)
      if (hull ? !reaches(hull, a, b, d, sq[c], to[c]) : (sq[c] > 0 && v < most ? 1 : most * v - wide * Math.sqrt(v * v - sq[c])) > to[c]) return false;
    }
    return true;
  }
  /**
   * How wide an arm of a copy is, px, where the picture shows the widest of it. Its middle line is e^-t P + sinh(t) X / h at the way t from
   * the tile, and the arm as wide there as that place tells of X, h e^-t. By a row that place says a / u + b u, u = e^t; and the nearest that all rows
   * let in is the widest: farther down the picture's scale grows no faster than the arm closes.
   */
  function armPx(cusps, { n, lim, vp }) {
    let most = 0;
    for (const { P, X, h } of cusps) {
      let from = 1, to = Infinity, a0 = 0, b0 = 0;
      for (let c = 0; c < n; c++) {
        const x = mine[3 * c], y = mine[3 * c + 1], z = mine[3 * c + 2], b = (x * X[0] + y * X[1] + z * X[2]) / (2 * h), a = x * P[0] + y * P[1] + z * P[2] - b, L = lim[c], root = Math.sqrt(Math.max(0, L * L - 4 * a * b));
        if (c === 0) { a0 = a; b0 = b; }
        if (b > 0) { if (L * L < 4 * a * b) to = 0; from = Math.max(from, (2 * a) / (L + root)); to = Math.min(to, (L + root) / (2 * b)); } else from = Math.max(from, (2 * a) / (L + root));
      }
      const v = a0 / from + b0 * from, px = (vp.S * h) / (from * (vp.band ? Math.hypot(1, v) : Math.max(1e-9, v)));
      if (from <= to) most = Math.max(most, px);
      // (the line passes the picture by, and a side of so wide an arm may not)
      else if (px > 2 * PAD_PX) return Infinity;
    }
    return most;
  }

  /**
   * Those that the view has left are let go, and those that it has come to taken in. forArms: the picture for an arm, whose rows are the same. most: so
   * many are taken in at the most. True when none is left to be asked for its neighbours.
   */
  function tend(picture, forArms, most = Infinity) {
    const { n, row } = last = picture;
    added = gone = 0;
    for (let c = 0; c < 3 * n; c += 3) for (let k = 0; k < 3; k++) rows[c + k] = row[c] * rv[k] + row[c + 1] * rv[k + 3] + row[c + 2] * rv[k + 6];
    for (let i = 0; i < top; i++) if (is[i] !== 0 && !stays(i, picture, forArms)) letGo(i);
    queue.length = 0;
    for (let i = 0; i < top; i++) if (is[i] !== 0 && open[i] !== 0) queue.push(i);
    let q = 0;
    for (; q < queue.length && added < most; q++) lookRound(queue[q], picture, forArms);
    return q === queue.length;
  }

  /** Those in the picture, where they stand in it now, into the list `out`. */
  function lay(out) {
    if (out.kind.length < live) { out.kind = new Int32Array(2 * live); out.place = new Float64Array(18 * live); }
    const { kind: ofKind, place } = out;
    const r0 = rv[0], r1 = rv[1], r2 = rv[2], r3 = rv[3], r4 = rv[4], r5 = rv[5], r6 = rv[6], r7 = rv[7], r8 = rv[8];
    let n = 0;
    for (let i = 0; i < top; i++) {
      if (is[i] === 0) continue;
      const o = 9 * i, w = 9 * n;
      for (let c = 0; c < 3; c++) {
        const a = frames[o + c], b = frames[o + c + 3], d = frames[o + c + 6];
        place[w + c] = r0 * a + r1 * b + r2 * d; place[w + c + 3] = r3 * a + r4 * b + r5 * d; place[w + c + 6] = r6 * a + r7 * b + r8 * d;
      }
      ofKind[n++] = kind[i];
    }
    out.stars = told.stars; out.n = n;
    return out;
  }

  return { rv, begin, follow, tend, lay, get live() { return live; }, get added() { return added; }, get gone() { return gone; } };
}

/**
 * Is a x + b y + c z no more than `to` at some place of that outline? of: what the row tells, as in leastOn (tile-sheet.js), which says how much it is at the
 * least: at a corner; where the perpendicular meets a side, between its ends; or at the row's own middle, if that lies inside.
 */
function reaches({ n, x, y, z, nx, ny, nz, long }, a, b, c, of, to) {
  let was = a * x[0] + b * y[0] + c * z[0], inside = of > 0;
  if (was <= to) return true;
  const most = to * to - of;
  for (let k = 0; k < n; k++) {
    const q = a * x[k + 1] + b * y[k + 1] + c * z[k + 1], s = -(a * nx[k] + b * ny[k] + c * nz[k]);
    if (q <= to) return true;
    if (s > 1e-12) inside = false;
    if (s * s <= most && of + s * s > 0) { const far = long[k] * Math.sqrt(of + s * s) * (1 + 1e-12); if (was <= far && q <= far) return true; }
    was = q;
  }
  return inside;
}

export function createKeptStars() {
  let geo = null, told = null, now = createSet(), next = createSet(), begun = false;   // the set that serves, and the one after it, where that is begun
  let asked = [], picture = null, forArms = null;                                      // what the picture was made of, and it
  const list = new Stars();

  /**
   * The copies in sight for the surface m as it stands. cull: what the walk of the half-plane or the band goes by (page-scene-reach.js,
   * uhpCullOf), and leastPx, how small a unit is where they are drawn no more; null in a round chart, for a surface that is laid by stars
   * alone, and R: how far out the tiles went there that were asked one by one, and farther: how much farther the stars are asked, of a tile's depth.
   */
  return function starsNow(m, { cull, R, leastPx, farther }) {
    const g = m.geo, vp = cull ? uhpViewport() : null;
    // (the pane tells its window as it draws: one of another chart is no word of this)
    if (g.open || m.st.elementary || (cull && !(vp && !!vp.band === !!cull.band && Math.abs(vp.cosA - cull.cosA) + Math.abs(vp.sinA - cull.sinA) < 1e-4))) return null;
    // (asked one by one, the last tiles of a round picture reached out of it with their lines, fewer and fewer of them out to the depth of a
    // tile, and a star brings a dozen at once: by day the rim was a string of dark dots. So the lines go out over that way, chain-gl-sheets.js,
    // draw, and this list goes a part of it farther)
    const past = vp ? 0 : geoMaxHexR(g), far = R + (farther || 0) * past, is = [far, leastPx, ...(vp ? [vp.S, vp.W, vp.H, vp.cx, vp.cy, vp.y0, vp.cosA, vp.sinA, vp.band, vp.upright] : [])];
    if (is.length !== asked.length || is.some((v, k) => v !== asked[k])) { asked = is; picture = pictureOf(vp, far, leastPx); forArms = vp ? pictureOf(vp, 0, Math.max(leastPx, ARM_PX)) : picture; }
    const lim = farthest(picture.reach);
    let why = '', taken = 0;                                                           // (how many are taken in for this picture)
    if (geo !== g) { why = geo ? 'the shape changed' : 'the first walk'; geo = g; told = starsOf(g); } else why = now.follow(g);
    if (!why) { now.tend(picture, forArms); taken = now.added; if (!now.live) why = 'nothing was left'; }
    if (why) {
      now.begin(g, told); now.tend(picture, forArms); taken = now.added; begun = false;
    } else {
      const off = Math.acosh(Math.max(1, now.rv[8]));
      if (begun && next.follow(g)) begun = false;
      else if (!begun && off > lim - SOONER) { next.begin(g, told); begun = true; }
      if (begun) {
        const filled = next.tend(picture, forArms, off > lim ? Infinity : Math.max(SOME, PART * now.live));
        taken += next.added;
        if (filled) { [now, next] = [next, now]; begun = false; }
      }
    }
    protoStats.frames++;
    if (why) { protoStats.fullRebuilds++; protoStats.lastRebuildWhy = why; }
    protoStats.addedTiles += taken; protoStats.evictedTiles += now.gone; protoStats.reusedTiles += Math.max(0, now.live - taken);
    list.leastPx = leastPx; list.end = R; list.past = past; list.reach = picture.reach;
    return now.lay(list);
  };
}
