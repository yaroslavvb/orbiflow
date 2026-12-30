// zip-unfold.js — Zip it up plays an unfolding's own motion where the two views show the same thing made.
//
// His notes. Sun 13 Dec 2026, 09:06, on ×: "the unfolding animation is actually nice ... It shows how the cross cap
// gets twisted ... And I think maybe in the zip proof, a similar kind of animation is needed." Mon 14 Dec, 10:15: "try
// to reuse unfoldings between unfolding and the zip proof as much as possible. So, for instance, for X, the projective
// plane, there's a very nice unfolding where it shows how the cross cup is created. And the zip proof uses a different
// motion, so I want to reuse the unfolding motion; it looks nicer."
//
// ×: the patch is a disc with two edges, the same edge twice and the same way round. Until Mon 14 Dec 2026 it was blown up
// into a ball with a small hole that faced the eye, and the hole's rim rose and shut (moves.js): one saw the cap end on.
// (Every other crosscap was made so until Tue 29 Dec. Those have this fold too since, on the ball round their own hole:
// vendor/zipper/geo/crosscap.js.)
// Unfold makes the same surface from a bowl, half a ball (unfold-projective.js): the bowl's rim closes while every
// point of it goes to the opposite one, so that it comes to lie twice round an oval that stands on the ball, and the
// oval is drawn into the seam of the cross-cap the Surface draws. Here the zip is that motion, on the unfolding's
// own sheet, in three legs:
//
//   round   the flat disc bulges toward the eye into half a ball, the unfolding's tile (as Figure 8.1 blows a patch
//           up in moves.js, and stops half way), and the half ball tips back until one looks into it: a bowl
//   fold    the unfolding's own fold, every moment of it (fold.fill), tipping over as it does there
//   draw    each point goes straight to its place on the figure, a ball with the Surface's cross-cap (onFigure: the
//           map Unfold's sheet starts from)
//
// It ends on the Surface's own figure of ×, the cap up and its cleft to the eye, and the view then rests on that
// (tidy) in place of the ball whose cross-cap faced the eye. Every moment is a function of how far the step has come
// and of nothing else: the hand on the rail stops anywhere (zipview.js, rowOf).
//
// Where the sheet passes through itself it carries the red line Unfold draws on the same sheet (his note of Mon 14 Dec
// 2026, 10:14: "mark it with a red line so I can see a red line indicating where the self-intersection is
// happening"; self-cross.js finds it, unfold-cross.js is Unfold's): from the moment of the fold at which the rim's
// two halves first pass through each other, through the draw, paling as the seam settles into the gray the view
// draws a finished cross-cap's seam in. On the figure the sheets only touch, along that seam.

import { Scene } from './vendor/zipper/geo/scene.js';
import { rotate, smooth, ramp } from './vendor/zipper/geo/vec.js';
import { wordLines, arcPoints } from './vendor/zipper/zipper/draw.js';
import { isDisc } from './vendor/zipper/zipper/view.js';
import { THEME } from './vendor/zipper/theme.js';
import { projectiveSheet, onFigure, rowsOnCap } from './unfold-projective.js';
import { crossOf, rhoOf, bodyR } from './figure-sizes.js';
import { createSelfCross, warmSelfCross } from './self-cross.js';
import { PAGE_MIRROR, CROSS_LINE } from './unfold-look.js';
import { combine3 } from './gl-math.js';

const DEG = Math.PI / 180, HALF = Math.PI / 2;

/** The eye the view opens with (zipview.js: el 55), and how far up the screen from the eye's line the cap ends. */
export const EYE_EL = 55 * DEG, CAP_UP = 65 * DEG;
/** The figure's ball, as a share of the room a patch has (view.js, slots: R); and the flat disc of a patch with two edges (parts.js, regularCorners). */
export const BALL = 0.85, DISC = 0.8;
/** A lone cross-cap's waist on the Surface's ball (figure.js: its length 2.4 on a ball with nothing else), as a share of the ball. */
const WAIST = rhoOf(2.4) / bodyR(1);
/** The cap's half angle on the ball (the same on a ball of any size). */
const CAP_ANGLE = crossOf(WAIST, 1).thC;
/** The three legs, and the rest on the finished figure, seconds. */
export const LEGS = { round: 1.6, fold: 3.0, draw: 1.0, rest: 0.45 };
/**
 * The first leg: the disc is half a ball by ROUND_BY of it, and the half ball begins to tip back at TIP_FROM. It is
 * round before it is seen edge on (a flat disc that turns over is a line for a moment; half a ball is never less
 * than half a disc).
 */
export const ROUND_BY = 0.55, TIP_FROM = 0.3;

/**
 * Is this step (zipview.js, stepsOf) the one Unfold shows on ×: one flat disc and nothing else, its rim two edges, the
 * same edge twice and the same way round?
 */
export function isCrossDisc(s) {
  const comps = s && s.before ? s.before.comps : null, look = s && s.looks0 ? s.looks0[0] : null;
  if (!comps || comps.length !== 1 || !look || look.kind !== 'poly' || !isDisc(comps[0])) return false;
  const rim = comps[0].rims[0];
  return rim.length === 2 && rim[0].id === s.id && rim[1].id === s.id && rim[0].s !== 0 && rim[0].s === rim[1].s;
}

/**
 * Where the figure stands for the eye the view opens with: the ball, its cap, and the frame the unfolding's fold
 * stands in. The cap points CAP_UP up the screen from the eye's line and its cleft faces the eye; the figure, cap and
 * all, is centred on `center`.
 *   -> { ball: { c, R }, cap, ax, ay, az, roll, x0, z0 }
 *   ax, ay, az   the fold's own axes (as fold.fill writes them, less its drop of 1 along z) on the stage
 *   roll         how far the bowl has rolled back when the fold begins; x0, z0: the fold's x and z axes before any roll
 */
export function stagingOf(R = 1, center = [0, 0, 0], tilt = sheet().tilt) {
  const eye = [0, -Math.cos(EYE_EL), Math.sin(EYE_EL)], up = [0, Math.sin(EYE_EL), Math.cos(EYE_EL)];
  const dir = combine3(Math.cos(CAP_UP), eye, Math.sin(CAP_UP), up), front = combine3(Math.sin(CAP_UP), eye, -Math.cos(CAP_UP), up);
  const Rb = BALL * R, cr = crossOf(WAIST * Rb, Rb);
  const cap = { kind: 'cross', dir, front, thB: cr.thC, H: cr.H, k: cr.k, rc: cr.rc };
  const ball = { R: Rb, c: center.map((x, i) => x - 0.5 * (cr.H + cr.k) * dir[i]) };
  // (the frame of the fold on the figure: unfold-projective.js, placeProjective)
  const fig = onFigure(1, ball, cap), c = Math.cos(tilt), s = Math.sin(tilt);
  const ax = combine3(c, fig.front, s, fig.axis), ay = fig.across, az = combine3(c, fig.axis, -s, fig.front);
  const roll = Math.acos(Math.max(-1, Math.min(1, az[2])));
  return { ball, cap, fig, ax, ay, az, roll, x0: rotate(ax, ay, -roll), z0: rotate(az, ay, -roll) };
}

let SHEET = null;
/**
 * The unfolding's sheet of ×: its mesh and its fold (made once). Its rows lie evenly on the figure's cap, where the
 * sheet comes to rest: with even rows of the tile the lobes of the cap had seven long sides each.
 */
function sheet() { return SHEET || (SHEET = projectiveSheet(1, rowsOnCap(CAP_ANGLE), 96)); }
/** For the tests: the sheet the film is played on. */
export const filmSheet = () => sheet();

/**
 * The sheet's shape at any moment: (st: { leg: 0 | 1 | 2, u: 0 .. 1 }, P, base) writes every vertex into P from `base`.
 * end, fig: where the fold leaves each vertex and where it stands on the figure.
 */
function shaper(R, center) {
  const { mesh, fold } = sheet(), { rows, cols, n: count, X, r: rowR } = mesh, S = stagingOf(R, center);
  const { ball, ax, ay, az, roll, x0, z0 } = S, Rb = ball.R, cb = ball.c, L0 = DISC * R;
  const F = new Float64Array(3 * count), end = new Float32Array(3 * count), fig = new Float32Array(3 * count);
  const cosA = new Float64Array(cols + 1), sinA = new Float64Array(cols + 1);
  for (let j = 0; j <= cols; j++) { const a = Math.PI * ((2 * j) / cols - 1); cosA[j] = Math.cos(a); sinA[j] = Math.sin(a); }
  /** The fold at t, on the stage. */
  function folded(t, P, base) {
    fold.fill(t, F);
    for (let v = 0, k = 0, q = 3 * base; v < count; v++, k += 3, q += 3) {
      const x = F[k], y = F[k + 1], z = F[k + 2] + 1;
      P[q] = cb[0] + Rb * (x * ax[0] + y * ay[0] + z * az[0]);
      P[q + 1] = cb[1] + Rb * (x * ax[1] + y * ay[1] + z * az[1]);
      P[q + 2] = cb[2] + Rb * (x * ax[2] + y * ay[2] + z * az[2]);
    }
  }
  folded(1, end, 0);
  { const D = [0, 0, 0]; for (let k = 0; k < 3 * count; k += 3) { S.fig.at(X[k], X[k + 1], X[k + 2], D); fig[k] = D[0]; fig[k + 1] = D[1]; fig[k + 2] = D[2]; } }
  /**
   * The disc on its way to the bowl: a cap of a sphere, flat at first and half a ball at last (parts.js, addInflate),
   * its pole rising toward the eye; then the half ball tips back about the line across the screen, round the middle
   * of the ball it will close into.
   */
  function rounded(u, P, base) {
    const s = smooth(u / ROUND_BY), al = Math.max(1e-4, HALF * s), rs = (L0 + (Rb * HALF - L0) * s) / al;
    const psi = roll * smooth((u - TIP_FROM) / (1 - TIP_FROM)), p = rotate(z0, ay, psi), t1 = rotate(x0, ay, psi);
    const Q = [0, 0, 0];
    for (let i = 0; i < 3; i++) Q[i] = center[i] + s * (cb[i] - center[i] + Rb * p[i]);
    let q = 3 * base;
    P[q] = Q[0]; P[q + 1] = Q[1]; P[q + 2] = Q[2];
    q += 3;
    for (let i = 1; i <= rows; i++) {
      const phi = rowR[i - 1] * al, lat = rs * Math.sin(phi), drop = rs * (1 - Math.cos(phi));
      for (let j = 0; j <= cols; j++, q += 3) {
        const cx = lat * cosA[j], cy = lat * sinA[j];
        P[q] = Q[0] + cx * t1[0] + cy * ay[0] - drop * p[0];
        P[q + 1] = Q[1] + cx * t1[1] + cy * ay[1] - drop * p[1];
        P[q + 2] = Q[2] + cx * t1[2] + cy * ay[2] - drop * p[2];
      }
    }
  }
  function shape(st, P, base) {
    const u = Math.max(0, Math.min(1, st.u));
    if (st.leg === 0) rounded(u, P, base);
    else if (st.leg === 1) folded(u, P, base);
    else { const e = smooth(u); for (let k = 0, q = 3 * base; k < 3 * count; k++, q++) P[q] = end[k] + e * (fig[k] - end[k]); }
  }
  return { shape, mesh, staging: S };
}

/** How far the seam has settled into the finished figure's: only at the end of the last leg. */
const settledAt = (st) => (st.leg === 2 ? ramp(smooth(st.u), 0.7, 1) : 0);
/**
 * The finder is run this many times while the disc rounds, where nothing crosses, one a frame and by turns on the
 * sheet and on a small one that does cross (self-cross.js, warmSelfCross): it is quick by the time the fold needs it.
 */
const CROSS_WARM = 8;

/**
 * The sheet as a scene of the zipper's stage, at the moment `st` says (read at every draw).
 * The rim is the patch's word: two edges in the pair's colour, bold while they are the pair to zip; then the seam, which
 * pales to the gray of a finished cross-cap (view.js, drawBallStatic). Their arrows stay until the two run the same way
 * round, side by side, and go as the oval shuts (moves.js, crosscap, has the same for every other crosscap: his note of
 * Tue 29 Dec 2026, 11:35, on f×: "It needs to switch orientation").
 */
function sheetScene(st, { id, sense, color, R, center, sh = shaper(R, center) }) {
  const scene = new Scene(), { mesh, shape } = sh, { rows, cols } = mesh;
  const base = scene.alloc(mesh.n);
  for (let k = 0; k < mesh.tri.length; k += 3) scene.tri(base + mesh.tri[k], base + mesh.tri[k + 1], base + mesh.tri[k + 2]);
  // (the mesh is cut along one meridian, which × does not open: its two banks are one line of the disc)
  const bank = [];
  for (let i = 1; i <= rows; i++) { const v = base + 1 + (i - 1) * (cols + 1); bank.push(v, v + cols); }
  scene.weld(bank);
  scene.onUpdate((P) => shape(st, P, base));
  // Rim sample c of `cols`, clockwise from the left as the flat patch lies (parts.js, regularCorners): edge k of the
  // word on the fractions k / 2 .. (k + 1) / 2 of it.
  const rim0 = base + 1 + (rows - 1) * (cols + 1), ring = (c) => rim0 + ((((3 * cols) / 4 - c) % cols) + cols) % cols;
  const size = 0.11 * R, edges = () => [0, 1].map((k) => ({ id, s: sense, f0: k / 2, f1: (k + 1) / 2, color: color() }));
  scene.addLines((sc) => {
    const k = settledAt(st);
    if (k === 0) return wordLines(sc, ring, cols, edges(), { size, hot: () => id, turning: true, arrows: () => (st.leg === 2 ? 1 - ramp(smooth(st.u), 0, 0.5) : 1) });
    const c0 = color(), c1 = THEME.soft, col = [c0[0] + (c1[0] - c0[0]) * k, c0[1] + (c1[1] - c0[1]) * k, c0[2] + (c1[2] - c0[2]) * k];
    return [0, 1].map((e) => ({ points: arcPoints(sc, ring, cols, e / 2, (e + 1) / 2), color: col, width: 2.6 + 2.2 * (1 - k), alpha: 1 - 0.55 * k, xray: 0.4 }));
  });
  // Where the sheet passes through itself: the red line, found on the sheet as it stands (the header). One moment is
  // looked through once, however often it is drawn.
  const cross = { X: null, warm: 0, leg: -1, u: NaN, at: NaN, lines: [] };
  scene.addLines((sc) => {
    const a = 1 - settledAt(st);
    if (!(a > 0.004) || !sc.positions) return null;
    const X = cross.X || (cross.X = createSelfCross(mesh.tri, mesh.n)), pos = sc.positions.subarray(3 * base, 3 * (base + mesh.n));
    if (st.leg === 0) { if (cross.warm < CROSS_WARM) { if (cross.warm & 1) warmSelfCross(); else X.at(pos); cross.warm++; } return null; }
    const at = pos[3 * (rim0 - base)] + 3 * pos[3 * (rim0 - base) + 1] + 7 * pos[3 * (rim0 - base) + 2];
    if (!(cross.leg === st.leg && cross.u === st.u && cross.at === at)) { cross.lines = X.at(pos); cross.leg = st.leg; cross.u = st.u; cross.at = at; }
    return cross.lines.map((points) => ({ points, color: PAGE_MIRROR, width: CROSS_LINE.width, alpha: a, xray: CROSS_LINE.xray, cross: true }));
  });
  // (the patch's two corners, which are one point of the surface: they meet at the top of the seam)
  scene.addMarkers((sc) => {
    const a = st.leg === 0 ? ramp(st.u, 0.1, 0.5) : 1 - settledAt(st);
    return a > 0.01 ? [0, cols / 2].map((c) => ({ p: sc.point(ring(c)), color: color(), size: 7, shape: 'dot', alpha: a })) : null;
  });
  return scene;
}

/**
 * The zip of × as the unfolding's motion. id: the pair; sense: its edges' sense (both the same); color(): its colour
 * now; flat, ball: the radius of the camera's frame on a flat patch and on a ball (zipview.js).
 *   -> { row, tidy() }
 *   row      the step's phases for zipview.js: [{ scene, marks, seconds, radius(u), set(u) }, ..., a rest]
 *   tidy()   the picture the view rests on once it is zipped: { scene, frame }
 */
export function crossFilm({ id, sense = 1, color, R = 1, center = [0, 0, 0], flat, ball }) {
  let row = null, sh = null;
  const shOf = () => sh || (sh = shaper(R, center));
  return {
    kind: 'unfold',
    get row() {
      if (row) return row;
      const st = { leg: 0, u: 0 }, scene = sheetScene(st, { id, sense, color, R, center, sh: shOf() });
      const leg = (k, seconds, radius) => ({ scene, marks: null, seconds, radius, set: (u) => { st.leg = k; st.u = u; } });
      row = [
        leg(0, LEGS.round, (u) => flat + (ball - flat) * smooth(u)),
        leg(1, LEGS.fold, () => ball),
        leg(2, LEGS.draw, () => ball),
        { scene: null, rest: true, seconds: LEGS.rest, set() {} },
      ];
      return row;
    },
    tidy() { return { scene: sheetScene({ leg: 2, u: 1 }, { id, sense, color, R, center, sh: shOf() }), frame: { center: center.slice(), radius: ball } }; },
  };
}
