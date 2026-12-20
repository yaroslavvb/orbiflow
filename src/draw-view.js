// draw-view.js — the Draw print on its canvas: what he drew, in every copy of the surface's piece (draw-model.js has
// what a drawing is, draw-motion.js where its moving things stand).
//
// A canvas of its own under the pattern's marks, as the Clocks have (clocks-view.js), and drawn the Clocks' way: the
// copies of the piece that the picture shows are walked from the copy under the middle (clocks.js, clockCopies), and
// each copy's part of the drawing is carried to the screen point by point through the pane's own chart (the Clocks'
// carrier), so that a stroke far out in the disc is the disc's picture of that stroke, and one on the globe the
// globe's. Thirteen charts, and nothing here knows which one is up.
//
// THE LAW, which is the Clocks' own: a copy of the value v under "Time + Color" shows a thing in the colour the
// assignment carries its colour to, as the home copy had it the part τ(v) of the period earlier. A part of a stroke,
// or a leg of a ball's way, that was folded in from another copy by a symmetry of the value w, counts as that copy's:
// the copy that draws it reads the value v·w⁻¹.
//
// What is drawn, by size: a copy whose reach on the screen is under a pixel and a half is not drawn; a stroke
// thinner than half a pixel is drawn half a pixel wide and fainter (of ink that lets the ground through: as thin
// as it is, draw-outline.js); a long stretch is laid as more than one, so that it bends as the chart bends it; a
// stretch the chart tears (a limb, a seam of Peirce's square) is left out.
//
// A drawing of many strokes in many copies is not laid stroke by stroke: the strokes round one piece are painted
// once, as a tile for each value, and the graphics chip lays the tile into every copy (draw-tile.js has the reasons
// and the geometry, draw-tile-gl.js the chip's part). The few copies a tile cannot serve, because the picture shows
// them larger than the tile is fine, or cuts them at a limb, are painted here as before, and the two are joined
// along those copies' rims.
//
// While the picture moves the pane takes this canvas's picture through its own shutter (disc.js, underPaint), as it
// takes the Clocks'; on a sphere the Clocks' shutter is used (clocks-shutter-gl.js). A thing that moves by itself
// is drawn as the frame saw it: a ball as the stretch it flew in the frame, a fast wheel's spoke as the wedge it
// swept, each as much fainter as it is longer.

import { apply3, mul3, invIso } from './tc-group.js';
import { tcGroup, tcLocate, tcViewInto } from './tc-kernel.js';
import { buildClocks, clockCopies, walkPlaces, roomAt } from './clocks.js';
import { carrier, clockInk, peirceOf } from './clocks-view.js';
import { createClocksShutter } from './clocks-shutter-gl.js';
import { peirceVisibleTiles, peirceConformalScale, PEIRCE_TILE } from './sphere-chart.js';
import { exposureSpan } from './chain-gl-geom.js';
import { softEnd } from './exposure.js';
import { fixPoint, dist, step, turned, midPoint, alongFlight } from './draw-geom.js';
import { DRAW_PERIOD, copyTime, wheelTurn, cannonWay, ballsAt, ringsAt, strokeWay, beadsAt, alongStroke } from './draw-motion.js';
import { planDrawWalk, planDrawSphereShutter } from './plan-draw.js';
import { reachFrom, reachOf, startPlace, endOf, endFar } from './draw-model.js';
import { pieceRim, reachOfPoints, tileChart, tileWalls, tileNeighbours, tileTemplates, createTileList, layTile, poleCell, poleCopies } from './draw-tile.js';
import { createTileGl } from './draw-tile-gl.js';
import { createOutline } from './draw-outline.js';
import { createPrimFrame, primsFor } from './draw-prims-gl.js';

export const DRAW_MOST = 1400;          // copies drawn at most
const LEAST_PX = 1.5;                   // a copy whose reach is smaller than this is not drawn
const THIN_PX = 0.5;                    // a stroke thinner than this is drawn this wide, and fainter
const SUB_PX = 14;                      // a stretch longer than this on the screen is laid as two, where the chart bends
const FLAT_PX = 0.2;                    // …unless its middle stands no farther than this from its chord's (see refine)
const WALK_PAD = 90;
const TAU = 2 * Math.PI;
const WAY_PX = 1.25;                    // how wide a cannon's way is drawn, and the ring round the thing that is chosen
const WAY_DASH = 3, WAY_GAP = 5;        // its dashes, px: so long drawn, so long left out
// The two places a hand takes the chosen thing by (draw-model.js, gripOn), px: its middle is a dot, its end a small
// ring, each on a rim of the ground's own shade so that it shows on any ink. One copy of the thing shows them: the
// one the hand last touched (draw-ui.js, pickedCopy).
export const GRIP_DOT_PX = 5.5, GRIP_END_PX = 7, GRIP_LINE_PX = 1.8, GRIP_RIM_PX = 1.4;
/**
 * What of a moving thing is drawn, by how large the thing itself is in a copy (px): a wheel under WHEEL_LEAST_PX in
 * radius is not drawn, under WHEEL_SPOT_PX it is a spot, under WHEEL_SPOKES_PX its rim and the bob that goes round;
 * a ball or a bead under BALL_LEAST_PX is not drawn, and one under the least a dot is drawn at (DOT_LEAST_PX) is as
 * much fainter as it is smaller; a cannon's barrel shorter than BARREL_LEAST_PX is left out.
 */
export const WHEEL_LEAST_PX = 0.75, WHEEL_SPOT_PX = 2.5, WHEEL_SPOKES_PX = 6, BALL_LEAST_PX = 0.2, DOT_LEAST_PX = 0.6, BARREL_LEAST_PX = 4;
/**
 * When the strokes are laid from tiles: where the copies that are drawn times the parts the strokes are kept in come
 * to more than TILES_FROM, and from then on down to TILES_UNTIL (so that a picture at the mark does not change its
 * way from frame to frame). Below it the painter lays them stroke by stroke, which is exact and, for so few, quick.
 */
export const TILES_FROM = 4000, TILES_UNTIL = 2800;
/** A copy is laid from a tile that is at least this much finer than the screen shows the copy. */
export const TILE_OVER = 1.25;
/** How many pixels the tiles' pictures have together, at most. */
export const TILE_TEXELS = 4.2e6;
/** How wide a tile's picture is, px, for `n` values: as wide as TILE_TEXELS allows, in steps of 64, from 128 to 2048. */
export const tileCellFor = (n) => Math.max(128, Math.min(2048, 64 * Math.floor(Math.sqrt(TILE_TEXELS / Math.max(1, n)) / 64)));
const onH = (q) => [q[0], q[1], Math.sqrt(1 + q[0] * q[0] + q[1] * q[1])];
const css = (c) => `rgb(${Math.round(255 * c[0])},${Math.round(255 * c[1])},${Math.round(255 * c[2])})`;

/** The colour an ink is drawn in by a copy that reads the value `src`: css text. `tc`: { n, vals } or null. */
export function inkCss(ink, tc, src, dark = true) {
  if (ink[0] === '#') return ink;
  const c = ink.charCodeAt(1) - 48, n = tc && tc.n > 1 ? tc.n : 0;
  const k = n ? tc.vals[src].p[c % n] : c;
  const rgb = clockInk(Math.max(n, 8), k);
  // (by day the inks are taken a little darker, to stand on a light ground)
  return css(dark ? rgb : rgb.map((x) => 0.82 * x));
}

export function createDrawView(deps) {
  const canvas = deps.canvas;
  const none = {
    setOn() {}, sync() {}, seek() {}, pause() {}, pausedAt: () => null, paintInto: () => false, paintMesh: () => false, setMesh: () => 'off', beside: () => null, isOn: () => false, shuttered: () => 0, shutterPasses: () => 0,
    shutterSteps: () => 0, exposedMarks: () => false, ground: () => '', state: () => ({ on: false }), frame: () => null, setLive() {}, touch() {}, time: () => 0,
    setTiles: () => 'off',
  };
  if (!canvas || typeof canvas.getContext !== 'function') return none;
  const ctx = canvas.getContext('2d');
  let on = false, raf = 0, t0 = 0, held = null;
  let set = null, setFor = null, setTc = null, copies = [], copiesKey = '', poleCut = LEAST_PX, last = { copies: 0, drawn: 0, prims: 0, balls: 0, ms: 0 };
  const neighbourhood = {};
  let baked = 0, bakedNow = false, own = false, ownTaps = 0, ownSteps = 1, ownMarks = false, why = '';
  let shutTravelPx = 0, shutAt = -Infinity;
  // (what is under the hand, drawn over the rest: { parts, style } a stroke being drawn; { items } things being stood
  // or moved, folded; { ways } cannons whose way is shown; { hide } ids of the drawing's things not to draw meanwhile)
  let live = null;
  let stillCv = null, stillKey = '', shownKey = '';
  let reachKey = '', reach = 0;
  const shutter = createClocksShutter(canvas);
  // (the tiles: the chip's part; the copies' meshes of a frame; which way the strokes are laid, as asked for ('auto',
  // or 'on' and 'off' for a check) and as it stands; the piece's own geometry, kept; and the tiles' pictures' key)
  const tileGl = createTileGl(), tileList = createTileList();
  let tilesWant = 'auto', tilesOn = false, tg = null, tgSeq = 0, atlasKey = '', atlasOk = false, atlasFn = null, layerCv = null, exactCv = null, lastTiles = null, statsKey = '', stats = null;
  let poleStillCv = null, poleDynCv = null, poleStillKey = '', poleDynKey = '', poleStillMean = [0, 0, 0, 0], poleDynMean = [0, 0, 0, 0], poleTexKey = '', poleCellCopies = null;
  let srcCv = null, lastDrawAt = -Infinity, synced = false, prevT = null;
  // (a moving frame laid by the chip, draw-prims-gl.js: the frame's stretches; `sink` is that frame while the
  // painter lays into it and null while it paints a canvas; whether it is asked for; how the last frame went)
  const prim = createPrimFrame();
  let sink = null, meshWant = true, lastMesh = { on: false, why: '' };
  // (a dash of the sink's lines, px on and off: the chip has no dashes of its own, see emitLineGl)
  let dashOn = 0, dashOff = 0;
  // (for the checks: the moving frames the chip laid and the ones the canvas did, and how often the shutter's tiles were made)
  let chipFrames = 0, canvasFrames = 0, tileMakes = 0;
  let RX = new Float32Array(1024), RY = new Float32Array(1024), RW = new Float32Array(1024);
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const clock = () => (typeof document !== 'undefined' && document.timeline && typeof document.timeline.currentTime === 'number' ? document.timeline.currentTime : now());
  const time = () => (held !== null ? held : (clock() - t0) / 1000);
  function holdAt(t) {
    if (t != null) held = Number(t) || 0;
    else if (held !== null) { t0 = clock() - held * 1000; held = null; }
  }
  const grounds = {};
  function groundBehind(dark) {
    const k = dark ? 'd' : 'l';
    if (grounds[k] === undefined) {
      let c = '';
      if (typeof getComputedStyle === 'function') {
        for (let el = canvas.parentElement; el && !c; el = el.parentElement) {
          const b = getComputedStyle(el).backgroundColor;
          if (b && b !== 'transparent' && !/rgba\([^)]*,\s*0\)$/.test(b)) c = b;
        }
      }
      grounds[k] = c;
    }
    return grounds[k];
  }
  function paneSize() {
    const disc = deps.getDisc(), rect = disc && disc.rect();
    return rect ? { W: Math.round(rect.width), H: Math.round(rect.height) } : { W: 0, H: 0 };
  }

  /** The picture's frame against the piece's, as the Clocks have it: { toPicM, toPieceM }. */
  function frames(m, base, tc) {
    if (m.kind === 'H') {
      const T = tc ? tcViewInto(tc, deps.rawToPiece(m, base)) : deps.foldedToPiece(m, base);
      if (!T) return null;
      return { toPicM: invIso('H', T), toPieceM: T };
    }
    const V = m.st.view;
    return { toPicM: V, toPieceM: invIso(m.kind === 'S' ? 'S' : 'E', V) };
  }

  /** The piece, the assignment and the frames as they are now (no walk): null where the print has nothing to stand on. */
  function ground() {
    const m = deps.getModel(), disc = deps.getDisc();
    if (!m || !disc || m.kind === 'B') return null;
    const base = deps.getBase();
    if (!base || base.kind !== m.kind) return null;
    const grp = tcGroup(base);
    if (!grp) return null;
    const plan = deps.getPlan(m, base), tc = plan && plan.tc ? plan.tc : null;
    if (!set || setFor !== base || setTc !== tc) {
      const flat = base.kind === 'E' && !base.rosette ? { e1: base.e1, e2: base.e2, inv: base.inv, frieze: !!base.frieze, stripHalf: base.stripHalf || 0, scrollAngle: base.scrollAngle } : null;
      set = buildClocks(grp, tc, flat, !!(base.rosette || base.hasFunnel)); setFor = base; setTc = tc; copiesKey = '';
      stillKey = ''; shownKey = ''; tg = null; atlasKey = ''; statsKey = ''; poleStillKey = ''; poleDynKey = ''; poleTexKey = '';
      if (set && deps.onSet) deps.onSet();
    }
    if (!set) return null;
    const F = frames(m, base, tc);
    if (!F) return null;
    return { m, disc, base, tc, F };
  }

  /**
   * Where a first drawing stands on this piece in this picture (draw-model.js, startPlace): the middle of the
   * picture is asked of the pane's own chart, and the scale there is read from two points of it 8 px apart, so
   * that nothing here knows which chart is up.
   */
  function startHere(gr) {
    const kind = set.kind, disc = gr.disc, { W, H } = paneSize();
    const b = gr.base, edge = kind === 'E' && b.frieze && b.stripHalf > 0 ? (x) => b.stripHalf - Math.abs(x[1]) : null;
    if (!(W > 2) || !(H > 2) || typeof disc.toPoint !== 'function') return startPlace(set, null, 0, 0, edge);
    const pv = typeof disc.paintView === 'function' ? disc.paintView() : null;
    const midX = pv ? pv.cx : W / 2, midY = pv ? pv.cy : H / 2;
    const mid = disc.toPoint(midX, midY), near = disc.toPoint(midX + 8, midY);
    if (!mid || !mid.p) return startPlace(set, null, 0, 0, edge);
    const ref = fixPoint(kind, apply3(gr.F.toPieceM, mid.p)), home = fixPoint(kind, apply3(tcLocate(set.tc, ref).f, ref));
    const span = near && near.p ? dist(kind, ref, fixPoint(kind, apply3(gr.F.toPieceM, near.p))) : 0;
    return startPlace(set, home, span > 1e-12 ? 8 / span : 0, Math.min(W, H), edge);
  }

  /** What the hand and the drawing's keeper are told of the piece: { kind, set, locate, sig, base, tc, loop, start }. */
  const lite = (gr) => ({
    kind: set.kind, set, locate, sig: gr.base.tcSig || '', base: gr.base, tc: set.on ? set.tc : null, loop: !!(gr.tc && gr.tc.m > 1),
    start: () => startHere(gr),
  });
  const locate = (x) => tcLocate(set.tc, x);

  /**
   * Everything a frame is drawn from: { W, H, dark, kind, C (the carrier), T (the piece's frame to the picture),
   * copies: [{ PM, vi, px (how far the drawing reaches from the copy's place, on the screen), off (walked and not
   * drawn), k (pixels to a length of the surface at the copy's place; 0 on a sphere, where it is not asked) }], tc, N,
   * mul, inv, loop, peirce, tiles }, or null.
   */
  function prepare(size = paneSize()) {
    const t1 = now(), { W, H } = size;
    last = { copies: 0, drawn: 0, prims: 0, balls: 0, ms: 0, problem: '' };
    if (!on || !(W > 2) || !(H > 2)) return null;
    const gr = ground();
    if (!gr) { last.problem = 'no piece'; return null; }
    const { disc, tc, F } = gr, kind = set.kind, dark = deps.dark ? !!deps.dark() : true;
    const C = carrier(disc, kind);
    if (!C) { last.problem = 'no chart'; return null; }
    const got = deps.getItems ? deps.getItems(lite(gr)) : null, items = got ? got.items : [], rev = got ? got.rev : -1;
    // (how far the drawing reaches from the place a copy is known by: a copy is as large as that, on the screen)
    const pickedId = deps.getPicked ? deps.getPicked() : null;
    const rk = rev + '|' + (live ? live.rev || 0 : 0) + '|' + (pickedId || '');
    if (rk !== reachKey || reach === 0) {
      reachKey = rk;
      let far = Math.max(reachFrom(items, kind, set.q), set.room || 0, 1e-6);
      // (the chosen thing's end is drawn too, and a cannon's stands farther out than the cannon is large)
      const chosen = pickedId ? (live && live.items ? live.items.find((it) => it.id === pickedId) : null) || items.find((it) => it.id === pickedId) : null;
      if (chosen && chosen.type !== 'stroke' && chosen.q) far = Math.max(far, dist(kind, set.q, chosen.q) + endFar(chosen));
      if (live && live.parts) for (const p of live.parts) for (let i = 0; i + 2 < p.pts.length; i += 3) far = Math.max(far, dist(kind, set.q, [p.pts[i], p.pts[i + 1], p.pts[i + 2]]) + (live.style ? live.style.w : 0));
      if (live && live.items) far = Math.max(far, reachFrom(live.items, kind, set.q));
      // (a copy's size is asked for as the walk goes, and the walk is kept: it is made anew when the reach grows,
      // or falls to under three quarters of what the walk was made for)
      if (far > reach || far < 0.75 * reach) { reach = far; copiesKey = ''; }
    }
    // (what moves this chart's picture without moving the view, by the plan: src/plan-draw.js)
    const turnsOn = planDrawWalk({ kind, chart: disc.chart, euclidChart: disc.euclidChart }), projection = turnsOn ? disc[turnsOn] : '';
    const peirce = C.peirce;
    const deepNow = kind === 'H' && typeof disc.deep === 'function' ? disc.deep() : null;
    const deepKey = deepNow ? `d${deepNow.mode}_${deepNow.logZ.toFixed(4)}_${deepNow.h0Px.toFixed(1)}_${deepNow.nx.toFixed(4)}_${deepNow.ny.toFixed(4)}` : '';
    const key = [W, H, deepKey || (disc.zoom || 1), disc.chart || '', disc.sphereChart || '', disc.euclidChart || '', projection, F.toPicM.map((x) => x.toFixed(5)).join(','), peirce ? peirce.ox.toFixed(4) + ',' + peirce.oy.toFixed(4) : ''].join('|');
    const T = F.toPicM, w3 = [0, 0, 0, 0];
    if (key !== copiesKey) {
      copiesKey = key;
      const taken = new Set(), limb = C.limb;
      // (the size a copy has on the screen, hyperbolic: what lies `reach` from its place is at most sinh(reach) of
      // the chart's own scale there away)
      const span = kind === 'H' ? Math.sinh(Math.min(reach, 6)) : reach;
      const wanted = (M, centre) => {
        if (kind === 'S') return 1;
        const st = C.put(T, centre, w3);
        if (!st) return 0;
        const sx = w3[0], sy = w3[1], px = span * w3[2];
        if (!(px >= LEAST_PX)) return 0;
        if (st === 2 && limb && !(w3[3] > -(1.2 * px) / limb.R - 0.02)) return 0;
        const pad = px + WALK_PAD + Math.min(1.5 * Math.max(W, H), 2 * (set.span || 0) * w3[2]);
        if (!(sx > -pad && sx < W + pad && sy > -pad && sy < H + pad)) return 0;
        const spot = Math.round(sx * 2) * 65536 + Math.round(sy * 2);
        if (taken.has(spot)) return 0;
        taken.add(spot);
        return px;
      };
      // (from the copy in the middle of the picture; on Riemann's sphere from more places, as the Clocks' walk is:
      // the plane's far point may stand in the middle, where every copy is too small to draw, and a walk begun
      // there alone ends where it began. clocks.js, walkPlaces)
      const seeds = [];
      if (kind !== 'S') for (const [x, y] of walkPlaces(W, H, limb)) {
        const mid = disc.toPoint(x, y);
        if (!mid || !mid.p) continue;
        const ref = fixPoint(kind, apply3(F.toPieceM, mid.p)), loc = tcLocate(set.tc, ref);
        seeds.push({ M: loc.g, vi: loc.vi });
      }
      const list = clockCopies(set, wanted, seeds, DRAW_MOST, kind === 'H' ? neighbourhood : null);
      poleCut = list.cut ? Math.max(LEAST_PX, list.least) : LEAST_PX;
      copies = new Array(list.length);
      const once = !peirce && typeof C.reach === 'function';
      for (let i = 0; i < list.length; i++) {
        const c = list[i], PM = mul3(T, c.M);
        let px = 1e9, off = false, k = 0;
        if (kind !== 'S') {
          const st = C.put(T, c.p, w3);
          px = span * w3[2]; k = w3[2];
          // (a copy the walk went through to reach the picture, all of whose ink lies outside it: the chart's own
          // measure of how far a reach goes on the screen, and a little, says so; it is walked and not drawn)
          if (st === 1 && once) {
            const rad = C.reach(T, c.p, 1.05 * reach, w3[2]) + 12;
            off = w3[0] + rad < 0 || w3[0] - rad > W || w3[1] + rad < 0 || w3[1] - rad > H;
          }
        }
        copies[i] = { PM, vi: c.vi, px, off, k };
      }
    }
    let pole = null;
    if (kind === 'E' && !gr.base.rosette && !gr.base.frieze && disc.euclidChart === 'riemann' && set.tc && set.tc.lat && !set.tc.lat.frieze && typeof disc.euclidGeom === 'function' && (items.length > 0 || !!live)) {
      const eg = disc.euclidGeom();
      const pCell = set._poleCell || (set._poleCell = poleCell(set));
      if (pCell && eg && eg.chartId === 2) {
        const pxLo = poleCut, pxHi = Math.max(6, 1.5 * pxLo), R = eg.riemannView;
        const minQz = -R[8] >= 0 ? -1 : -Math.sqrt(Math.max(0, 1 - R[8] * R[8]));
        const minPx = reach * (eg.Rpx / Math.max(1e-6, eg.stereoR)) * (1 + minQz) * (minQz === -1 ? 1 : 0.82);
        if (minPx < pxHi + 0.5) pole = { cell: pCell, eg, span: reach, pxLo, pxHi };
      }
    }
    const N = set.N || 1, loop = !!(tc && tc.m > 1);
    const tiles = peirce ? peirceVisibleTiles(peirce, 3.2 * (PEIRCE_TILE / 2)) : null;
    last.copies = copies.length; last.ms = now() - t1;
    // (`arcs`: every chart of the hyperbolic plane here shows a stretch as an arc of half a circle at most, the disc
    // and the half-plane, or straight, Klein's: what refine() goes by for a stretch that is off the picture or flat)
    return { W, H, dark, kind, C, T, copies, tc: set.on ? set.tc : null, N, mul: set.mul, inv: set.tc.inv, loop, peirce, tiles, items, rev, toPieceM: F.toPieceM, arcs: kind === 'H', pole };
  }

  // ---- laying a run of points of the piece on the screen, through a copy -----------------------------------------
  // (one frame's scratch: the places of a run, how large things are there, and whether the chart shows them)
  let X = new Float32Array(4096), Y = new Float32Array(4096), S = new Float32Array(4096), OK = new Uint8Array(4096), nRun = 0;
  const grow = () => { const k = 2 * X.length, x = new Float32Array(k), y = new Float32Array(k), s = new Float32Array(k), o = new Uint8Array(k); x.set(X); y.set(Y); s.set(S); o.set(OK); X = x; Y = y; S = s; OK = o; };
  const o4 = [0, 0, 0, 0], q3 = [0, 0, 0], zb = [0, 0];
  let C = null, bend = true, peirceG = null;
  // (the picture's width and height where a run's places are the picture's own and a stretch is an arc of half a
  // circle at most, or straight: see refine. 0: not known to be so.)
  let offW = 0, offH = 0;
  let wideNow = 0;                         // (the widest line or ball of the frame being drawn, as a length of the surface)
  const push = (x, y, s, ok) => { if (nRun >= X.length) grow(); X[nRun] = x; Y[nRun] = y; S[nRun] = s; OK[nRun] = ok; nRun++; };
  /** The point x of the piece as the copy PM shows it, into the run. In Peirce's square: its place in the square's own plane. */
  function place(PM, x) {
    if (peirceG) {
      // (its place from the Clocks' table of the square, and how large things are there from the chart's own
      // formula: the map itself, an elliptic integral for every point, took a third of a frame's time)
      C.space(PM, x, q3);
      peirceOf(q3, zb);
      const k = peirceG.S * peirceConformalScale(q3), ok = zb[0] === zb[0] && zb[1] === zb[1] && k === k ? 1 : 0;
      push(zb[0], zb[1], ok ? k : 0, ok);
      return ok === 1;
    }
    const st = C.put(PM, x, o4);
    push(o4[0], o4[1], o4[2], st === 1 ? 1 : 0);
    return st === 1;
  }
  /** The stretch from the point a (already in the run, its last) to b: b, and where the chart bends the stretch, points between. */
  function stretch(PM, kind, a, b, depth) {
    place(PM, b);
    if (bend) refine(PM, kind, a, b, depth);
  }
  /**
   * The stretch from a to b, the run's last two places: where the chart bends it, places between them.
   *
   * A stretch longer than SUB_PX on the screen is laid as two, to four times over. In a chart of the hyperbolic
   * plane whose places are the picture's own (`arcs`, see prepare) two kinds of stretch are left as they are:
   *
   * - one that lies off the picture. An arc of half a circle at most stands no farther from its chord than half the
   *   chord, and d is the chord at least: with both ends farther beyond one side of the picture than d and the
   *   widest ink there, nothing of it is in the picture.
   * - one that is flat: its middle, as the chart shows it, within FLAT_PX of the middle of its chord (no place of an
   *   arc is nearer the chord's middle than the arc's own middle, so the arc stands no farther from the chord than
   *   that), and the line no wider or narrower there than half way between its ends by more than FLAT_PX.
   *
   * In the half-plane the copies at the top are many times as large as the picture, and their stretches, a seventh
   * of a pixel from their chords at most, were cut in sixteen each, off the picture as on it: 62,000 stretches a
   * frame for twenty copies, of which a quarter is left (Sun 13 Dec 2026).
   */
  function refine(PM, kind, a, b, depth) {
    if (depth >= 4) return;
    const i1 = nRun - 1, i0 = i1 - 1;
    if (!OK[i0] || !OK[i1]) return;
    const ax = X[i0], ay = Y[i0], as = S[i0], bx = X[i1], by = Y[i1], bs = S[i1];
    // (how long the stretch is on the screen; in Peirce's square the run holds places of the square's own plane.
    // A stretch the chart tears is long too, and is left as it is: emitLine leaves it out)
    const k = peirceG ? peirceG.S : 1, d = k * (Math.abs(bx - ax) + Math.abs(by - ay));
    if (!(d > SUB_PX && d < (peirceG ? 0.3 * peirceG.S * PEIRCE_TILE : 4000))) return;
    if (offW > 0) {
      const room = d + wideNow * Math.max(as, bs) + 2;
      if ((ax < -room && bx < -room) || (ax > offW + room && bx > offW + room) || (ay < -room && by < -room) || (ay > offH + room && by > offH + room)) return;
    }
    const mid = midPoint(kind, a, b);
    // (the middle goes where b stood, and b after what lies between a and the middle)
    nRun--;
    place(PM, mid);
    if (offW > 0 && OK[i1] === 1 && Math.abs(X[i1] - 0.5 * (ax + bx)) + Math.abs(Y[i1] - 0.5 * (ay + by)) < FLAT_PX && 0.25 * wideNow * Math.abs(S[i1] - 0.5 * (as + bs)) < FLAT_PX) {
      X[i1] = bx; Y[i1] = by; S[i1] = bs; OK[i1] = 1;
      return;
    }
    refine(PM, kind, a, mid, depth + 1);
    push(bx, by, bs, 1);
    refine(PM, kind, mid, b, depth + 1);
  }
  /** A run of points [x, y, z, …] of the piece through the copy PM, every `stride`-th (and the last). */
  function layRun(PM, kind, pts, stride, closed) {
    nRun = 0;
    const n = pts.length / 3;
    let a = [pts[0], pts[1], pts[2]];
    place(PM, a);
    for (let i = stride; i < n + stride - 1; i += stride) {
      const j = i < n ? i : n - 1, b = [pts[3 * j], pts[3 * j + 1], pts[3 * j + 2]];
      stretch(PM, kind, a, b, 0);
      a = b;
      if (j === n - 1) break;
    }
    if (closed && n > 2) stretch(PM, kind, a, [pts[0], pts[1], pts[2]], 0);
  }

  // ---- the paths of a frame, kept apart by ink and by width ------------------------------------------------------
  const buckets = new Map(), outline = createOutline();
  // (a line's width goes in steps: a twentieth at a time where every copy is laid by itself, and many widths would
  // be many paths; a fiftieth for a tile's picture and for the copies set beside the tiles, which are few)
  const W_STEP = Math.log(1.05), W_STEP_FINE = Math.log(1.02);
  let wLn = W_STEP;
  // (for the chip, which could lay every width as it is: from this width on, px, a stroked line is as wide as the
  // canvas strokes it, a step at a time. Narrower, the step is under a sixth of a pixel at each edge and the width
  // goes as it is, with no logarithm for each of a hundred thousand stretches. Without it the edge of a line a
  // hundred pixels wide, in the one very large copy of a stereographic chart, stood two pixels from where the
  // still picture has it, and moved there as the motion began.)
  const WIDE_PX = 12;
  let lastB = null, lastCol = '', lastW = 0, lastA = 0, lastFill = false;
  const bucket = (col, wStep, alpha, fill, exactW = 0) => {
    // (the one asked for last is asked for again nine times in ten: no key is made for it)
    if (lastB && col === lastCol && wStep === lastW && alpha === lastA && fill === lastFill) return lastB;
    const key = col + '|' + wStep + '|' + alpha + (fill ? 'f' : '');
    let b = buckets.get(key);
    // (`exactW`: the width itself, where the chart shows every copy at one size and a step's lines are all as wide)
    if (!b) { b = { path: new Path2D(), col, w: wStep < -900 ? 0 : exactW > 0 ? exactW : Math.exp(wLn * wStep), alpha: alpha / 16, fill, dash: false }; buckets.set(key, b); }
    lastB = b; lastCol = col; lastW = wStep; lastA = alpha; lastFill = fill;
    return b;
  };
  function flush(g) {
    if (sink) { sink.flush(); return; }
    // (where a thing's copies in two colours lie over each other, which colour is on top goes by the colours
    // themselves and not by which copy the walk came to first: that changes as the picture is moved, and a tile's
    // walk is another one again)
    const list = Array.from(buckets.values());
    if (list.length > 1) list.sort((a, b) => (a.col < b.col ? -1 : a.col > b.col ? 1 : 0));
    for (const b of list) {
      g.globalAlpha = b.alpha;
      if (b.fill) { g.fillStyle = b.col; g.fill(b.path); } else { g.strokeStyle = b.col; g.lineWidth = b.w; g.stroke(b.path); }
    }
    buckets.clear(); lastB = null;
    g.globalAlpha = 1;
  }
  /**
   * The run as it stands in X, Y, S, OK into the paths: a line of the width `w` (a length of the surface) in the
   * colour `col`, `alpha` strong (0 to 1). `ax`, `bx`, `ay`, `by`: where a place of the run goes on the screen (x to
   * ax x + bx for each tile of Peirce's square, unchanged for other charts). `far`: a
   * stretch longer than this is torn by the chart. `fade`: how much less of the line a small copy shows.
   *
   * The line is as wide at each point as the chart shows a length there. Ink that hides what is under it is
   * stroked, in widths a step apart: each step is a path of its own, which begins where the one before ended, and
   * where their round ends lie over each other nothing shows. A small copy's line is as much fainter as `fade`
   * says, and a line under half a pixel is laid half a pixel wide and fainter again.
   *
   * Ink that lets the ground through is laid as its outline instead (draw-outline.js has what it showed when it
   * was stroked): all that is of one colour and strength is one path, which the canvas fills once. A small copy's
   * line is as much thinner as `fade` says and keeps its strength, so that it stays in that path, and where faded
   * copies lie over each other the ink is still nowhere stronger than it was mixed.
   */
  function emitLine(col, w, alpha, fade, ax, bx, ay, by, far, sScale = 1, fixedPx = 0) {
    if (sink) { emitLineGl(col, w, alpha, fade, ax, bx, ay, by, far, sScale, fixedPx); return; }
    if (Math.round(16 * alpha) < 16 && !(fixedPx > 0)) {
      let have = false, px = 0, py = 0;
      outline.begin(bucket(col, -999, Math.max(1, Math.round(16 * alpha)), true).path);
      for (let i = 0; i < nRun; i++) {
        if (OK[i] !== 1) { outline.end(); have = false; continue; }
        const x = ax * X[i] + bx, y = ay * Y[i] + by;
        if (have && Math.abs(x - px) + Math.abs(y - py) > far) outline.end();
        outline.to(x, y, w * S[i] * sScale * fade);
        px = x; py = y; have = true;
      }
      outline.end();
      return;
    }
    // (the point before, if the line goes on from it: its place, its width in pixels, its strength's step; how many
    // stretches were laid since the line last broke; the stroked path that is being gone on with)
    let have = false, px = 0, py = 0, pw = 0, pa = 0, segs = 0;
    let sb = null, sStep = 0, sA = 0;
    const exact = bend ? 0 : 1, a0 = alpha * fade;
    for (let i = 0; i <= nRun; i++) {
      const ok = i < nRun && OK[i] === 1;
      let x = 0, y = 0, wp = 0, aStep = 0, joined = false;
      if (ok) {
        x = ax * X[i] + bx; y = ay * Y[i] + by;
        joined = have && Math.abs(x - px) + Math.abs(y - py) <= far;
        wp = fixedPx > 0 ? fixedPx : w * S[i] * sScale;
        let a = a0;
        if (wp < THIN_PX) { a *= Math.max(0.12, wp / THIN_PX); wp = THIN_PX; }
        aStep = Math.max(1, Math.round(16 * a));
      }
      if (!joined) {
        // (a point that stood alone: a dot)
        if (have && !segs) { const b = bucket(col, Math.round(Math.log(pw) / wLn), pa, false, exact * pw); b.path.moveTo(px, py); b.path.lineTo(px + 0.01, py); }
        sb = null; segs = 0;
      } else {
        const stepW = Math.round(Math.log(wp) / wLn);
        if (!sb || stepW !== sStep || aStep !== sA) { sb = bucket(col, stepW, aStep, false, exact * wp); sb.path.moveTo(px, py); sStep = stepW; sA = aStep; }
        sb.path.lineTo(x, y);
        segs++;
      }
      if (!ok) { have = false; continue; }
      px = x; py = y; pw = wp; pa = aStep; have = true;
    }
  }
  /**
   * emitLine for the chip (draw-prims-gl.js): the same places, widths and strengths, as stretches. Ink that hides
   * what is under it: a stretch for each step of the line, as wide and as strong as the canvas strokes it (WIDE_PX). Ink that
   * lets the ground through: the line's stretches, as thin as `fade` says and as strong as mixed, each as wide at
   * its two ends as the line is there. Each strength of an ink is a list of its own, as it is a path of its own on
   * the canvas, and what the canvas fills (this outline, a wedge, a dot and the stretch a moving one covered) a list
   * apart from what it strokes (a line of ink that hides).
   */
  function emitLineGl(col, w, alpha, fade, ax, bx, ay, by, far, sScale, fixedPx) {
    const per = dashOn + dashOff, steps = bend;
    if (Math.round(16 * alpha) < 16 && !(fixedPx > 0)) {
      const aStep = Math.max(1, Math.round(16 * alpha)), a = aStep / 16, G = sink.group(col, aStep, true);
      let n = 0;
      for (let i = 0; i < nRun; i++) {
        if (OK[i] !== 1) { G.line(RX, RY, RW, n, a); n = 0; continue; }
        const x = ax * X[i] + bx, y = ay * Y[i] + by;
        if (n && Math.abs(x - RX[n - 1]) + Math.abs(y - RY[n - 1]) > far) { G.line(RX, RY, RW, n, a); n = 0; }
        // (two places on each other are one)
        if (n && Math.abs(x - RX[n - 1]) + Math.abs(y - RY[n - 1]) < 1e-3) continue;
        if (n >= RX.length) { const k = 2 * RX.length, rx = new Float32Array(k), ry = new Float32Array(k), rw = new Float32Array(k); rx.set(RX); ry.set(RY); rw.set(RW); RX = rx; RY = ry; RW = rw; }
        RX[n] = x; RY[n] = y; RW[n] = w * S[i] * sScale * fade; n++;
      }
      G.line(RX, RY, RW, n, a);
      return;
    }
    // (`gone`: how far along the line this place is, for a dashed one: the canvas begins its dashes where a path begins)
    let have = false, px = 0, py = 0, pw = 0, pa = 0, segs = 0, gone = 0;
    const a0 = alpha * fade;
    for (let i = 0; i <= nRun; i++) {
      const ok = i < nRun && OK[i] === 1;
      let x = 0, y = 0, wp = 0, aStep = 0, joined = false;
      if (ok) {
        x = ax * X[i] + bx; y = ay * Y[i] + by;
        joined = have && Math.abs(x - px) + Math.abs(y - py) <= far;
        wp = fixedPx > 0 ? fixedPx : w * S[i] * sScale;
        let a = a0;
        if (wp < THIN_PX) { a *= Math.max(0.12, wp / THIN_PX); wp = THIN_PX; }
        else if (steps && wp > WIDE_PX) wp = Math.exp(wLn * Math.round(Math.log(wp) / wLn));
        aStep = Math.max(1, Math.round(16 * a));
      }
      if (!joined) {
        // (a point that stood alone: a dot)
        if (have && !segs) sink.group(col, pa).cap(px, py, px, py, 0.5 * pw, pa / 16);
        segs = 0; gone = 0;
      } else if (per > 0) {
        const G = sink.group(col, aStep);
        // (a dashed line: of each stretch the parts that fall in a dash, each with its round ends as the canvas lays it)
        const len = Math.hypot(x - px, y - py);
        if (len > 0) {
          const ux = (x - px) / len, uy = (y - py) / len;
          let s = 0;
          for (let guard = 0; s < len && guard < 4096; guard++) {
            const at = gone + s, ph = at - per * Math.floor(at / per), on = ph < dashOn;
            const e = Math.min(len, s + Math.max(1e-3, (on ? dashOn : per) - ph));
            if (on) G.cap(px + ux * s, py + uy * s, px + ux * e, py + uy * e, 0.5 * wp, aStep / 16);
            s = e;
          }
          gone += len;
        }
        segs++;
      } else { sink.group(col, aStep).cap(px, py, x, y, 0.5 * wp, aStep / 16); segs++; }
      if (!ok) { have = false; continue; }
      px = x; py = y; pw = wp; pa = aStep; have = true;
    }
  }
  /** The same run as a filled shape (a wedge a spoke swept). */
  function emitFill(col, alpha, ax, bx, ay, by) {
    let any = 0;
    for (let i = 0; i < nRun; i++) if (OK[i]) any++;
    if (any < 3 || any < nRun) return;
    if (sink) {
      const aStep = Math.max(1, Math.round(16 * alpha)), G = sink.group(col, aStep, true), a = aStep / 16, x0 = ax * X[0] + bx, y0 = ay * Y[0] + by;
      for (let i = 1; i + 1 < nRun; i++) G.tri(x0, y0, ax * X[i] + bx, ay * Y[i] + by, ax * X[i + 1] + bx, ay * Y[i + 1] + by, a);
      return;
    }
    const b = bucket(col, -999, Math.max(1, Math.round(16 * alpha)), true);
    // (round the way the canvas's own rounds go, as every piece of a line's outline does, draw-outline.js: under
    // the canvas's rule a figure that went round the other way would cut a hole in what it lies over in this path,
    // a dot or the smear of one, of the same ink and strength. A wedge goes round the way its wheel turns, and in
    // a copy across a mirror that is the other way.)
    const x0 = ax * X[0] + bx, y0 = ay * Y[0] + by;
    const back = (ax * X[1] + bx - x0) * (ay * Y[2] + by - y0) - (ax * X[2] + bx - x0) * (ay * Y[1] + by - y0) < 0;
    b.path.moveTo(x0, y0);
    if (back) for (let i = nRun - 1; i >= 1; i--) b.path.lineTo(ax * X[i] + bx, ay * Y[i] + by);
    else for (let i = 1; i < nRun; i++) b.path.lineTo(ax * X[i] + bx, ay * Y[i] + by);
    // (no closePath: a fill closes each figure by itself, and in Chrome closePath on a path that already holds
    // thousands of figures costs by the whole path's length: LESSONS.md, section 5)
  }
  /** A round dot at the run's first place, `r` (a length of the surface) in radius; with a second place in the run, the stretch between as the frame saw it. */
  function emitDot(col, r, alpha, ax, bx, ay, by, far, sScale = 1) {
    if (!OK[0]) return;
    const x = ax * X[0] + bx, y = ay * Y[0] + by, rp = Math.max(DOT_LEAST_PX, r * S[0] * sScale);
    if (nRun > 1 && OK[1]) {
      const px = ax * X[1] + bx, py = ay * Y[1] + by, d = Math.hypot(x - px, y - py);
      if (d > 0.75 && d < far) {
        // (a ball that flew d pixels in the frame: the stretch it covered, as much fainter as it is longer than the
        // ball. Filled, as a dot that stands is, and not stroked: all the dots of one ink and strength are then one
        // path, laid once where they lie on each other, whether they move or stand. Stroked, each width's step was
        // a path of its own: where the bobs of two large copies lay over each other the ink was stronger while the
        // picture moved than when it stood, and the chip, which gathers an ink's strength in one list, showed it
        // once. Seen Sun 13 Dec 2026 on ∗237 at the edge of the half-plane, the two pictures side by side.)
        const a = alpha * ((Math.PI * rp) / (Math.PI * rp + 2 * d)), aStep = Math.max(1, Math.round(16 * Math.max(a, 0.08)));
        if (sink) { sink.group(col, aStep, true).cap(px, py, x, y, rp, aStep / 16); return 1; }
        outline.begin(bucket(col, -999, aStep, true).path);
        outline.to(px, py, 2 * rp); outline.to(x, y, 2 * rp); outline.end();
        return 1;
      }
    }
    if (sink) { const aStep = Math.max(1, Math.round(16 * alpha)); sink.group(col, aStep, true).cap(x, y, x, y, rp, aStep / 16); return 1; }
    const b = bucket(col, -999, Math.max(1, Math.round(16 * alpha)), true);
    b.path.moveTo(x + rp, y); b.path.arc(x, y, rp, 0, TAU);
    return 1;
  }
  /** Draw the run once, or once per visible tile of Peirce's square. */
  function everywhere(pr, f) {
    if (pr.peirce) {
      // (the tiles of the square that show this run, and no others: the list of tiles is made with room to spare, three
      // dozen at a laptop's size, and a run stands in one or two of them. Laid in all of them, 120 copies of three
      // things took 36 ms a frame.)
      const G = pr.peirce, far = 0.3 * G.S * PEIRCE_TILE;
      let lox = Infinity, hix = -Infinity, loy = Infinity, hiy = -Infinity, big = 0;
      for (let i = 0; i < nRun; i++) if (OK[i]) {
        if (X[i] < lox) lox = X[i]; if (X[i] > hix) hix = X[i];
        if (Y[i] < loy) loy = Y[i]; if (Y[i] > hiy) hiy = Y[i];
        if (S[i] > big) big = S[i];
      }
      if (!(hix >= lox)) return;
      // (how far beyond its places a line's width or a ball reaches, in pixels)
      const room = 3 + 0.5 * wideNow * big, x0 = G.S * lox - room, x1 = G.S * hix + room, y0 = G.S * loy - room, y1 = G.S * hiy + room;
      for (const tl of pr.tiles) {
        const sg = tl.even ? 1 : -1, bx = G.cx + G.S * (tl.m * PEIRCE_TILE + G.ox), by = G.cy - G.S * (tl.n * PEIRCE_TILE + G.oy);
        // (x goes to sg x + bx, y to −sg y + by)
        if (sg > 0 ? (bx + x1 < 0 || bx + x0 > pr.W || by - y0 < 0 || by - y1 > pr.H) : (bx - x0 < 0 || bx - x1 > pr.W || by + y1 < 0 || by + y0 > pr.H)) continue;
        f(sg * G.S, bx, -sg * G.S, by, far, 1);
      }
      return;
    }
    const far = pr.C.rigid || pr.C.whole ? 1e9 : 0.45 * Math.max(pr.W, pr.H) + 60;
    f(1, 0, 1, 0, far, 1);
  }

  // ---- what a frame draws ----------------------------------------------------------------------------------------
  const ways = new WeakMap(), sways = new WeakMap(), rims = new WeakMap();
  const wayOf = (el) => { let w = ways.get(el); if (!w || w.set !== set) { w = { set, way: cannonWay(set, el, DRAW_PERIOD) }; ways.set(el, w); } return w.way; };
  const strokeWayOf = (st) => { let w = sways.get(st); if (!w) { w = strokeWay(set.kind, st); sways.set(st, w); } return w; };
  const circle = (kind, q, dir, r, K) => { const out = new Array(3 * K); for (let i = 0; i < K; i++) { const p = step(kind, q, turned(kind, q, dir, (TAU * i) / K), r); out[3 * i] = p[0]; out[3 * i + 1] = p[1]; out[3 * i + 2] = p[2]; } return out; };
  const rimOf = (el, kind) => { let r = rims.get(el); if (!r) { r = circle(kind, el.q, el.dir, el.r, 40); rims.set(el, r); } return r; };
  const strideFor = (pts, px, reachHere) => {
    // (a small copy is drawn with fewer of a run's points: about one every two pixels)
    const n = pts.length / 3;
    if (n <= 3 || px > 200) return 1;
    const per = (px / Math.max(1e-9, reachHere)) * 0.02;        // (pixels to a fiftieth of a length: a guess of a stretch's size)
    return Math.max(1, Math.min(Math.floor(n / 3), Math.floor(2 / Math.max(per, 1e-6))));
  };
  /** Whether a frame has anything that is not the same from one frame to the next while the picture stands. */
  const moves = (pr) => !!live || !!(deps.getPicked && deps.getPicked()) || pr.items.some((it) => it.type !== 'stroke' || it.beads > 0);
  const copyFade = (px, pr) => {
    if (pr.pole) {
      const { pxLo, pxHi } = pr.pole;
      return px <= pxLo ? 0 : px >= pxHi ? 1 : (px - pxLo) / (pxHi - pxLo);
    }
    return px < 6 ? px / 6 : 1;
  };

  /**
   * One frame into the canvas g (its transform set for css pixels): the strokes, then the moving things, in every
   * copy. `t`: the time (seconds); `dt`: how long the frame before lasted (what a moving thing's stretch is drawn
   * for). `what`: 'all'; 'still' (the strokes alone, which stand while the picture does); 'moving' (the rest).
   */
  function paint(g, pr, t, dt, what = 'all') {
    const t1 = now(), kind = pr.kind, N = pr.N, mulT = pr.mul, inv = pr.inv, tc = pr.tc, T = DRAW_PERIOD;
    C = pr.C; bend = !C.rigid; peirceG = pr.peirce || null; wLn = pr.fine ? W_STEP_FINE : W_STEP;
    offW = pr.arcs && !peirceG ? pr.W : 0; offH = pr.H;
    if (g) { g.lineCap = 'round'; g.lineJoin = 'round'; }
    wideNow = live && live.style ? live.style.w || 0 : 0;
    for (const it of pr.items) wideNow = Math.max(wideNow, 4 * (it.w || 0), it.type === 'wheel' ? 0 : 4 * (it.r || 0));
    if (live && live.items) for (const it of live.items) wideNow = Math.max(wideNow, 4 * (it.w || 0), it.type === 'wheel' ? 0 : 4 * (it.r || 0));
    const hide = live && live.hide ? live.hide : null;
    const items = hide ? pr.items.filter((it) => !hide.has(it.id)) : pr.items, cs = pr.copies;
    const srcOf = (vi, hv) => (N > 1 ? mulT[vi * N + inv[hv]] : 0);
    // (an ink's colour as css text for each value that reads it, made once: every copy of every part asks for it)
    const inkRows = new Map();
    const inkOf = (ink, src) => { let row = inkRows.get(ink); if (!row) { row = new Array(Math.max(1, N)).fill(''); inkRows.set(ink, row); } return row[src] || (row[src] = inkCss(ink, tc, src, pr.dark)); };
    // (how large a length of the surface is at a copy, px: where the copy does not say, as large as can be, and nothing is left out)
    const scaleOf = (c) => (c.k > 0 ? c.k : 1e9);
    let prims = 0, balls = 0;
    const line = (PM, px, pts, w, col, alpha, fade = 1, closed = false, stride = 0, fixedPx = 0) => {
      layRun(PM, kind, pts, stride || strideFor(pts, px, reach), closed);
      everywhere(pr, (ax, bx, ay, by, far, ss) => emitLine(col, w, alpha, fade, ax, bx, ay, by, far, ss, fixedPx));
      prims++;
    };
    const strokeOf = (st, parts) => {
      for (const c of cs) {
        if (c.px < LEAST_PX || c.off) continue;
        // (a copy that is drawn for what of its ink reaches into another has the parts that do: `only`)
        const ps = c.only ? c.only.get(st) : parts;
        if (!ps) continue;
        const fade = copyFade(c.px, pr);
        if (!(fade > 0)) continue;
        for (const part of ps) line(c.PM, c.px, part.pts, st.w, inkOf(st.ink, srcOf(c.vi, part.hv)), st.a, fade);
      }
      flush(g);
    };
    if (what !== 'moving') for (const it of items) if (it.type === 'stroke') strokeOf(it, it.parts);
    if (what === 'still') { last.prims += prims; last.ms += now() - t1; return true; }
    if (live && live.parts && live.style) strokeOf(live.style, live.parts);

    // -- the moving things
    // (the time each value's copies show, the time they showed a frame ago, and which way their time runs)
    const times = new Float64Array(N), prev = new Float64Array(N), runs = new Int8Array(N);
    for (let v = 0; v < N; v++) {
      const tau = tc && tc.m > 1 ? tc.vals[v].t / tc.m : 0, back = !!(tc && tc.m > 1 && tc.vals[v].r);
      runs[v] = back ? -1 : 1;
      times[v] = copyTime(t, tau, T, pr.loop, back); prev[v] = times[v] - runs[v] * dt;
    }
    const moving = items.filter((it) => it.type !== 'stroke' || it.beads > 0);
    if (live && live.items) for (const it of live.items) moving.push(it);
    const dot = (PM, x, xPrev, r, col, alpha) => {
      nRun = 0; place(PM, x); if (xPrev) place(PM, xPrev);
      everywhere(pr, (ax, bx, ay, by, far, ss) => { emitDot(col, r, alpha, ax, bx, ay, by, far, ss); });
      balls++;
    };
    for (const it of moving) {
      if (it.type === 'stroke') {
        // (beads along a stroke: each part's beads are drawn by the copies that read the part's value)
        const way = strokeWayOf(it), by = [];
        if (!(way.len > 0)) continue;
        for (let v = 0; v < N; v++) {
          const out = [];
          for (const b of beadsAt(it, way, times[v], T)) {
            const at = alongStroke(kind, way, b.s), was = alongStroke(kind, way, Math.min(way.len, Math.max(0, b.s - runs[v] * Math.abs(it.speed) * way.len * (dt / T))));
            out.push({ x: at.x, xp: dt > 0 && was.part === at.part ? was.x : null, hv: at.part.hv, k: b.k });
          }
          by.push(out);
        }
        const r = it.r > 0 ? it.r : 1.6 * it.w;
        for (const c of cs) {
          if (c.px < 3 || c.off) continue;
          const fade = pr.pole ? copyFade(c.px, pr) : 1;
          if (!(fade > 0)) continue;
          // (a bead under a fifth of a pixel is not drawn; one that the dot's least size makes larger than it is, as much fainter)
          const sz = r * scaleOf(c);
          if (sz < BALL_LEAST_PX) continue;
          const tiny = sz < DOT_LEAST_PX ? (sz / DOT_LEAST_PX) * (sz / DOT_LEAST_PX) : 1;
          for (let v = 0; v < N; v++) for (const b of by[v]) {
            if (srcOf(c.vi, b.hv) !== v) continue;
            const edge = Math.min(1, 8 * b.k, 8 * (1 - b.k));
            dot(c.PM, b.x, b.xp, r, inkOf(it.ink, v), it.a * edge * tiny * fade);
          }
        }
        flush(g);
        continue;
      }
      const lw = it.w;
      if (it.type === 'wheel') {
        const rim = rimOf(it, kind), spokes = new Array(N).fill(null);
        const spokesAt = (v) => {
          if (spokes[v]) return spokes[v];
          const th = wheelTurn(it, times[v], T), sweep = th - wheelTurn(it, prev[v], T), tips = [];
          for (let j = 0; j < it.n; j++) {
            const a = th + (TAU * j) / it.n;
            tips.push({ tip: step(kind, it.q, turned(kind, it.q, it.dir, a), it.r), was: step(kind, it.q, turned(kind, it.q, it.dir, a - sweep), it.r), half: step(kind, it.q, turned(kind, it.q, it.dir, a - sweep / 2), it.r) });
          }
          return (spokes[v] = { tips, sweep: Math.abs(sweep) });
        };
        for (const c of cs) {
          if (c.px < LEAST_PX || c.off) continue;
          // (a wheel by how large it is here: under a pixel and a half across it is not drawn, and it comes in from
          // there; of a few pixels it is a spot; then its rim, with the bob that goes round on it; from a dozen
          // pixels across, its spokes. On ∗237 most of the 1400 copies show it a few pixels wide, and all of it
          // drawn in each was most of a frame.)
          const rp = it.r * scaleOf(c);
          if (rp < WHEEL_LEAST_PX) continue;
          const cf = copyFade(c.px, pr);
          if (!(cf > 0)) continue;
          const src = srcOf(c.vi, it.hv), col = inkOf(it.ink, src), fade = cf * Math.min(1, (rp - WHEEL_LEAST_PX) / WHEEL_LEAST_PX + 0.15);
          if (rp < WHEEL_SPOT_PX) { dot(c.PM, it.q, null, it.r, col, 0.6 * it.a * fade); continue; }
          line(c.PM, c.px, rim, lw, col, it.a, fade, true, rp > 60 ? 1 : rp > 20 ? 2 : rp > 8 ? 4 : 5);
          const sp = spokesAt(src);
          if (rp < WHEEL_SPOKES_PX) { dot(c.PM, sp.tips[0].tip, null, 1.9 * lw, col, it.a * fade); continue; }
          // (how far a spoke's tip went in the frame, on the screen)
          C.put(c.PM, it.q, o4);
          const sweepPx = sp.sweep * it.r * o4[2], wPx = Math.max(THIN_PX, lw * o4[2]);
          for (let j = 0; j < sp.tips.length; j++) {
            const s = sp.tips[j];
            if (sweepPx > 2 * wPx) {
              // (a fast spoke: the wedge it swept, as much fainter as the wedge is wider than the spoke)
              nRun = 0; place(c.PM, it.q); place(c.PM, s.was); place(c.PM, s.half); place(c.PM, s.tip);
              everywhere(pr, (ax, bx, ay, by) => emitFill(col, it.a * fade * Math.min(1, (2 * wPx) / sweepPx), ax, bx, ay, by));
            } else line(c.PM, c.px, [it.q[0], it.q[1], it.q[2], s.tip[0], s.tip[1], s.tip[2]], lw, col, it.a, fade, false, 1);
            // (one spoke carries a bob at its tip, so that a turn can be told from a spoke's step)
            if (j === 0) dot(c.PM, s.tip, sweepPx > 1.5 ? s.was : null, 1.9 * lw, col, it.a * fade);
          }
          dot(c.PM, it.q, null, 1.5 * lw, col, it.a * fade);
        }
        flush(g);
      } else if (it.type === 'cannon') {
        const way = wayOf(it), legs = way.legs, closed = !!it.closed;
        // (each value's balls, each given to the value of the copies that draw the leg it is on)
        const by = [];
        for (let v = 0; v < N; v++) by.push([]);
        const tmp = [];
        for (let v = 0; v < N; v++) {
          for (const b of ballsAt(it, way, times[v], tmp)) {
            const at = alongFlight(kind, legs, b.s), leg = legs[at.leg];
            // (where it was a frame ago, on this leg: behind it, or ahead of it where the value's time runs backwards)
            const sWas = runs[v] > 0 ? Math.max(leg.s0, b.s - way.v * dt) : Math.min(leg.s1, b.s + way.v * dt), was = sWas !== b.s ? step(kind, leg.x, leg.d, sWas - leg.s0) : null;
            const vi = N > 1 ? mulT[mulT[v * N + it.hv] * N + leg.hv] : 0;
            // (a ball of a way that does not close comes out of the barrel and fades at its end; of one that closes, neither)
            const edge = closed ? 1 : Math.min(1, 12 * b.k + 0.25, 6 * (1 - b.k));
            by[vi].push({ x: at.x, was, src: v, edge });
          }
        }
        const tip = step(kind, it.q, it.dir, 3.2 * it.r);
        const barrel = [it.q[0], it.q[1], it.q[2], tip[0], tip[1], tip[2]], base = circle(kind, it.q, it.dir, 1.7 * it.r, 14);
        for (const c of cs) {
          if (c.px < LEAST_PX || c.off) continue;
          // (a ball under a fifth of a pixel is not drawn, and one that the dot's least size makes larger than it is,
          // as much fainter; a barrel of under four pixels is left out)
          const sz = it.r * scaleOf(c);
          if (sz < BALL_LEAST_PX) continue;
          const fade = copyFade(c.px, pr);
          if (!(fade > 0)) continue;
          const tiny = sz < DOT_LEAST_PX ? (sz / DOT_LEAST_PX) * (sz / DOT_LEAST_PX) : 1;
          for (const b of by[c.vi]) dot(c.PM, b.x, b.was, it.r, inkOf(it.ink, b.src), it.a * fade * b.edge * tiny);
          if (c.px < 5 || 3.2 * sz < BARREL_LEAST_PX) continue;
          const col = inkOf(it.ink, srcOf(c.vi, it.hv));
          line(c.PM, c.px, barrel, 1.5 * it.r, col, 0.9 * it.a, fade, false, 1);
          line(c.PM, c.px, base, lw, col, it.a, fade, true, 1);
        }
        flush(g);
      } else if (it.type === 'pulse') {
        const ringsBy = new Array(N).fill(null);
        const of = (v) => ringsBy[v] || (ringsBy[v] = ringsAt(it, times[v], T, []).map((r) => ({ pts: circle(kind, it.q, it.dir, Math.max(1e-4, r.rho), 48), k: r.k, rho: r.rho })));
        for (const c of cs) {
          if (c.px < LEAST_PX || c.off) continue;
          const fade = copyFade(c.px, pr);
          if (!(fade > 0)) continue;
          const src = srcOf(c.vi, it.hv), col = inkOf(it.ink, src), sc = scaleOf(c);
          for (const r of of(src)) {
            // (a ring by how wide it is here: under a pixel and a half across, or all but faded, it is not drawn)
            const rr = r.rho * sc, a = it.a * (1 - r.k) * (1 - r.k);
            if (rr < WHEEL_LEAST_PX || a * fade < 0.02) continue;
            line(c.PM, c.px, r.pts, lw, col, a, fade, true, rr > 60 ? 1 : rr > 20 ? 2 : rr > 6 ? 4 : 6);
          }
          if (c.px >= 5 && 1.6 * lw * sc >= BALL_LEAST_PX) dot(c.PM, it.q, null, 1.6 * lw, col, it.a * fade);
        }
        flush(g);
      }
    }
    // -- what is shown of a thing while a hand is on it: a cannon's way (every leg in every copy, dashed), and a
    //    ring round the thing the bar's counts belong to
    const shown = live && live.ways ? live.ways : null, pickedId = deps.getPicked ? deps.getPicked() : null;
    const picked = pickedId ? moving.find((it) => it.id === pickedId && it.type !== 'stroke') : null;
    // (both are dashed: by the canvas's own dashes, and for the chip cut into them, see emitLineGl)
    if (!pr.noSel && (g || sink) && ((shown && shown.length) || picked)) {
      if (g) { g.save(); g.setLineDash([WAY_DASH, WAY_GAP]); } else { dashOn = WAY_DASH; dashOff = WAY_GAP; }
      for (const el of shown || []) {
        const way = wayOf(el);
        for (const c of cs) {
          if (c.px < 12 || c.off) continue;
          for (const leg of way.legs) {
            if (!(leg.s1 > leg.s0)) continue;
            const e = step(kind, leg.x, leg.d, leg.s1 - leg.s0);
            // (the copy c draws this leg for the copy of the cannon whose ball is on it there)
            const src = N > 1 ? mulT[srcOf(c.vi, leg.hv) * N + inv[el.hv]] : 0;
            line(c.PM, c.px, [leg.x[0], leg.x[1], leg.x[2], e[0], e[1], e[2]], 0, inkOf(el.ink, src), 0.7, 1, false, 1, WAY_PX);
          }
        }
      }
      if (picked) {
        const ring = circle(kind, picked.q, picked.dir, (picked.type === 'pulse' ? 2.5 * picked.w : reachOf(picked)) + 0.35 * picked.w, 40);
        for (const c of cs) if (c.px >= 12 && !c.off) line(c.PM, c.px, ring, 0, pr.dark ? '#ffffff' : '#000000', 0.5, 1, true, 1, WAY_PX);
      }
      flush(g);
      if (g) g.restore();
      dashOn = 0; dashOff = 0;
    }
    // -- the two places a hand takes the chosen thing by: its middle, a dot, and its end, a small ring (where the hand
    //    let go when the thing was made). On ONE copy of it, the one the hand last touched: on every copy they lay
    //    all over a pattern of many copies and left no place to stand a second thing, and where the copies crowd
    //    there was no telling one copy's places from the next one's
    if (!pr.noSel && (g || sink) && picked && picked.h) {
      const mark = pr.dark ? '#ffffff' : '#000000', rim = pr.dark ? '#000000' : '#ffffff', end = endOf(kind, picked);
      const by = deps.getPickedCopy ? deps.getPickedCopy() : null, PM = mul3(pr.T, by ? mul3(by, picked.h) : picked.h);
      // (how large a length of the surface is at a place of that copy, px: the chart's own word, asked where the
      // mark goes. 0 where the chart does not show the place: the far side of a globe, past the rim of a disc)
      const sizeAt = (x) => { nRun = 0; return place(PM, x) && S[0] > 0 ? S[0] : 0; };
      const spot = (x, r, col, alpha) => { nRun = 0; place(PM, x); everywhere(pr, (ax, bx, ay, by2, far, ss) => { emitDot(col, r, alpha, ax, bx, ay, by2, far, ss); }); };
      const km = sizeAt(picked.q), ke = km > 0 ? sizeAt(end) : 0;
      if (km > 0) {
        const loop = ke > 0 ? circle(kind, end, picked.dir, GRIP_END_PX / ke, 14) : null;
        // (the rims first and the marks over them: where the two stand close, neither's rim darkens the other's mark)
        spot(picked.q, (GRIP_DOT_PX + GRIP_RIM_PX) / km, rim, 0.55);
        if (loop) line(PM, 1e9, loop, 0, rim, 0.55, 1, true, 1, GRIP_LINE_PX + 2 * GRIP_RIM_PX);
        flush(g);
        spot(picked.q, GRIP_DOT_PX / km, mark, 0.95);
        if (loop) line(PM, 1e9, loop, 0, mark, 0.95, 1, true, 1, GRIP_LINE_PX);
        flush(g);
      }
    }
    let drawn = 0;
    for (const c of cs) if (c.px >= LEAST_PX && !c.off) drawn++;
    last.drawn = drawn; last.prims += prims; last.balls = balls; last.ms += now() - t1; last.t = t; last.loop = pr.loop; last.N = N;
    return true;
  }

  // ---- the strokes from tiles ------------------------------------------------------------------------------------
  const hideKey = () => (live && live.hide && live.hide.size ? Array.from(live.hide).sort().join(',') : '');
  const sized = (cv, w, h) => { const c = cv || document.createElement('canvas'); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } return c; };
  /** The strokes of the drawing as they are drawn now: { items, parts (how many parts they are kept in), wide (half the widest, a length), sheer (whether any of their ink lets the ground through) }. */
  function strokeStats(pr) {
    const k = pr.rev + '|' + hideKey();
    if (k === statsKey && stats) return stats;
    const hide = live && live.hide ? live.hide : null, items = [];
    let parts = 0, wide = 0, sheer = false;
    for (const it of pr.items) {
      if (it.type !== 'stroke' || (hide && hide.has(it.id))) continue;
      items.push(it); parts += it.parts.length; wide = Math.max(wide, 0.5 * (it.w || 0));
      if (it.a < 0.97) sheer = true;
    }
    statsKey = k; stats = { items, parts, wide, sheer };
    return stats;
  }
  /** The piece's own geometry for the tiles (its rim, the tile's chart, its walls, the meshes), kept while the piece and the drawing's reach stay. */
  function tileGeom(kind, cap) {
    // (the reach in steps of a quarter, so that a drawing that grows does not ask for all of this at every stroke)
    const capQ = Math.pow(1.25, Math.ceil(Math.log(Math.max(cap, 1e-6)) / Math.log(1.25)));
    if (tg && tg.set === set && tg.cap === capQ) return tg;
    const rim = pieceRim(set, capQ, 240), far = reachOfPoints(kind, set.q, rim), geo = tileChart(kind, set.q, far, 512);
    tg = { id: ++tgSeq, set, cap: capQ, kind, rim, far, geo, ok: geo.ok, why: geo.ok ? '' : 'the piece reaches too far for a tile', tpl: null, walls: null, coarse: null, nb: null, nbSpill: -1, chart: null };
    if (tg.ok) {
      tg.walls = tileWalls(set, geo);
      if (!tg.walls) { tg.ok = false; tg.why = 'the piece has too many walls'; } else { tg.tpl = tileTemplates(geo); tg.coarse = pieceRim(set, capQ, 72); }
    }
    return tg;
  }
  /**
   * Whether this frame's strokes are laid from tiles, and what from: { cell, N, chart, items }, or null (the painter
   * lays them). The tiles' pictures are painted here when the drawing, the inks or the piece have changed.
   */
  function tilePlan(pr) {
    const no = (why) => { lastTiles = { on: false, why }; return null; };
    if (tilesWant === 'off') return no('off');
    if (pr.peirce || typeof document === 'undefined') return no('a chart that shows a copy more than once');
    // (a sphere's copies are few, and most of them large on the screen or cut by the limb: the tiles would serve a
    // handful, and the painter is as quick. The same for the plane on Riemann's sphere.)
    if (tilesWant !== 'on' && (pr.kind === 'S' || pr.C.limb)) return no('a sphere: few copies, and large');
    const ss = strokeStats(pr);
    if (!ss.parts) return no('no strokes');
    let drawn = 0;
    for (const c of pr.copies) if (c.px >= LEAST_PX && !c.off) drawn++;
    if (tilesWant !== 'on') {
      tilesOn = drawn * ss.parts > (tilesOn ? TILES_UNTIL : TILES_FROM);
      if (!tilesOn) return no('few');
    }
    const kind = pr.kind, G = tileGeom(kind, reach + dist(kind, set.p0, set.q) + ss.wide);
    if (!G.ok) return no(G.why);
    // (how far ink goes beyond its own piece, in steps of a half: the copies a tile holds are found again when it grows)
    const spill = ss.wide > 0 ? Math.pow(1.5, Math.ceil(Math.log(ss.wide) / Math.log(1.5))) : 0;
    if (G.nbSpill !== spill) { G.nb = tileNeighbours(set, G.geo, G.coarse, spill); G.nbSpill = spill; }
    if (G.nb.cut) return no('too many copies reach into the piece');
    if (!tileGl.ok()) return no('no WebGL 2');
    const N = pr.N > 1 ? pr.N : 1, cell = tileCellFor(N);
    if (!G.chart || G.chart.cell !== cell) G.chart = tileChart(kind, set.q, G.far, cell);
    // (and which context holds them: one that was lost and came back has no pictures. Until Mon 14 Dec 2026 the key
    // did not say so, the chip then would not draw, and the painter laid every stroke until the drawing next changed)
    const key = [G.id, spill, cell, N, pr.rev, pr.dark ? 1 : 0, pr.tc ? 1 : 0, hideKey(), tileGl.counts().made].join('|');
    if (key !== atlasKey) {
      const t1 = now(), keep = { ...last }, chart = G.chart, mulT = pr.mul;
      // (kept: the shutter's context has tiles of its own, made from this same painter, see meshFrame)
      atlasFn = (v, g) => {
        const copies = G.nb.map((c) => ({ PM: mul3(chart.into, c.M), vi: N > 1 ? mulT[v * N + c.vi] : 0, px: 1e9 }));
        paint(g, { ...pr, W: cell, H: cell, C: chart, copies, peirce: null, tiles: null, items: ss.items, fine: true, arcs: false }, 0, 0, 'still');
      };
      atlasOk = tileGl.setTiles(cell, N, atlasFn);
      last = keep;
      atlasKey = key;
      G.made = (G.made || 0) + 1; G.madeMs = now() - t1;
    }
    if (!atlasOk) return no('the tiles could not be made');
    return { cell, N, chart: G.chart, items: ss.items, G, ss };
  }
  /** Whether the point (x, y) is inside the closed line [x, y, …]. */
  function insideLine(poly, x, y) {
    let inside = false;
    for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
      const xi = poly[i], yi = poly[i + 1], xj = poly[j], yj = poly[j + 1];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  /**
   * The rim of the copy c on the screen, as a closed line [x, y, …] that goes round the way every such line here
   * does, or null where the chart gives none to rely on (a copy whose own place is hidden, or that holds the point
   * the chart sends infinitely far off: the line would then go round the outside).
   */
  function rimLine(pr, c, rim) {
    const put = pr.C.put, poly = [], x = [0, 0, 0];
    for (let i = 0; i + 2 < rim.length; i += 3) {
      x[0] = rim[i]; x[1] = rim[i + 1]; x[2] = rim[i + 2];
      if (!put(c.PM, x, o4)) return null;
      if (!(Math.abs(o4[0]) < 3e4 && Math.abs(o4[1]) < 3e4)) return null;
      poly.push(o4[0], o4[1]);
    }
    if (poly.length < 6 || put(c.PM, set.q, o4) !== 1 || !insideLine(poly, o4[0], o4[1])) return null;
    let area = 0;
    for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) area += poly[j] * poly[i + 1] - poly[i] * poly[j + 1];
    if (area < 0) for (let a = 0, b = poly.length - 2; a < b; a += 2, b -= 2) { const tx = poly[a], ty = poly[a + 1]; poly[a] = poly[b]; poly[a + 1] = poly[b + 1]; poly[b] = tx; poly[b + 1] = ty; }
    return poly;
  }
  // (a part of a stroke: a point of it, how far the others are from that one at most, and the longest step between two)
  const bounds = new WeakMap();
  function boundOf(part, kind) {
    let b = bounds.get(part);
    if (b) return b;
    const pts = part.pts, n = pts.length / 3, m = 3 * Math.floor(n / 2), c = [pts[m], pts[m + 1], pts[m + 2]], x = [0, 0, 0], was = [pts[0], pts[1], pts[2]];
    let r = 0, gap = 0;
    for (let i = 0; i < n; i++) {
      x[0] = pts[3 * i]; x[1] = pts[3 * i + 1]; x[2] = pts[3 * i + 2];
      r = Math.max(r, dist(kind, c, x));
      if (i) gap = Math.max(gap, dist(kind, was, x));
      was[0] = x[0]; was[1] = x[1]; was[2] = x[2];
    }
    b = { c, r, gap };
    bounds.set(part, b);
    return b;
  }
  /**
   * For each copy a tile holds beside the piece's own: of the strokes, as that copy has them, the runs whose ink
   * reaches into the piece (a Map from a stroke to those runs, each a part of its own), or null where none does.
   * A point that is farther beyond a wall than half the line's width is not in the piece, whichever wall. Kept with
   * the tile's geometry while the strokes stay as they are.
   *
   * A run is the stretches with an end within reach, and no more of the part: a part that comes over a wall goes on
   * across the whole of its own copy, and laid whole for every copy round each copy that is cut out it was about
   * a quarter of all that a frame laid in the half-plane (the frame's list, some 78,000 stretches, was 26 % shorter
   * without it; measured Sun 13 Dec 2026). A stretch
   * with both ends out of reach cannot touch the piece, the reach being half the line's width and half the longest
   * step; so a run ends at a point out of reach, and its round end lies past the rim, where the picture is cut.
   */
  function reachIn(G, ss) {
    const key = G.nbSpill + '|' + statsKey;
    if (G.inKey === key && G.into) return G.into;
    const kind = G.kind, p0 = set.p0, walls = set.walls, y = [0, 0, 0];
    const carried = (M, x0, x1, x2) => { y[0] = M[0] * x0 + M[1] * x1 + M[2] * x2; y[1] = M[3] * x0 + M[4] * x1 + M[5] * x2; y[2] = M[6] * x0 + M[7] * x1 + M[8] * x2; return y; };
    G.into = G.nb.map((c, j) => {
      if (j === 0) return null;
      const M = c.M, m = new Map();
      for (const st of ss.items) {
        const half = 0.5 * (st.w || 0);
        let list = null;
        for (const part of st.parts) {
          const b = boundOf(part, kind);
          if (roomAt(kind, p0, walls, carried(M, b.c[0], b.c[1], b.c[2])) < -(b.r + half + 1e-9)) continue;
          const pts = part.pts, n = pts.length / 3, pad = half + 0.5 * b.gap + 1e-9;
          // (`from`: the first point of the run that is open, the point before the first within reach)
          let from = -1, out = 2;
          for (let i = 0; i <= n; i++) {
            const within = i < n && roomAt(kind, p0, walls, carried(M, pts[3 * i], pts[3 * i + 1], pts[3 * i + 2])) > -pad;
            if (within) { if (from < 0) from = Math.max(0, i - 1); out = 0; continue; }
            // (one point out of reach ends a stretch that came from within; a second one ends the run)
            if (from < 0 || (++out < 2 && i < n)) continue;
            const to = Math.min(n - 1, i - 1);
            (list || (list = [])).push(from === 0 && to === n - 1 ? part : { ...part, pts: pts.slice(3 * from, 3 * (to + 1)) });
            from = -1;
          }
        }
        if (list) m.set(st, list);
      }
      return m.size ? m : null;
    });
    G.inKey = key;
    return G.into;
  }
  /**
   * What is painted for the copies `es` that no tile serves: each of them whole, and of the copies round each the
   * parts whose ink reaches into it.
   */
  function exactCopies(pr, es, G, ss) {
    const into = reachIn(G, ss), N = pr.N, mulT = pr.mul, out = [];
    for (const e of es) {
      out.push({ PM: e.PM, vi: e.vi, px: e.px, off: false, k: e.k });
      for (let j = 1; j < G.nb.length; j++) if (into[j]) out.push({ PM: mul3(e.PM, G.nb[j].M), vi: N > 1 ? mulT[e.vi * N + G.nb[j].vi] : 0, px: e.px, off: false, k: e.k, only: into[j] });
    }
    return out;
  }
  /**
   * The strokes of a frame into g from the tiles, if this frame's are laid that way (true), or nothing (false: the
   * painter lays them stroke by stroke). A copy the tile serves is the chip's; the others are painted here, cut at
   * their own rims, and put where the chip's picture has been cut out along the same rims, so that the two fit as
   * two cuts along one line do.
   */
  function tileStrokes(g, pr) {
    const t1 = now(), ms0 = last.ms, plan = tilePlan(pr);
    if (!plan) return false;
    const G = plan.G, m = typeof g.getTransform === 'function' ? g.getTransform() : null;
    const k = m ? Math.hypot(m.a, m.b) : canvas.width / Math.max(1, pr.W);
    const pxW = Math.max(1, Math.round(pr.W * k)), pxH = Math.max(1, Math.round(pr.H * k));
    const most = plan.cell / (2 * k * TILE_OVER), put = pr.C.put, layered = pr.N > 1, exact = [];
    tileList.reset();
    const not = { hidden: 0, odd: 0, large: 0, bent: 0 };
    for (const c of pr.copies) {
      if (c.px < LEAST_PX || c.off) continue;
      const fade = copyFade(c.px, pr);
      if (!(fade > 0)) continue;
      const st = layTile(tileList, put, c.PM, G.tpl, layered ? c.vi : 0, fade, most);
      if (st === 'laid') continue;
      not[st]++;
      if (st !== 'hidden') exact.push(c);
    }
    // (where the tiles serve fewer copies than are left to the painter, the painter lays them all: it is not slower)
    if (tilesWant !== 'on' && exact.length > tileList.copies) { lastTiles = { on: false, why: 'the tiles serve too few of the copies', ...not, laid: tileList.copies }; return false; }
    const glc = tileGl.draw(tileList, { W: pr.W, H: pr.H, pxW, pxH, walls: G.walls });
    if (!glc) { atlasKey = ''; lastTiles = { on: false, why: 'the chip would not draw' }; return false; }
    let cut = 0, plain = 0;
    if (!exact.length) g.drawImage(glc, 0, 0, pr.W, pr.H);
    else {
      const path = new Path2D(), cuts = [], rest = [];
      for (const c of exact) {
        const line = rimLine(pr, c, G.rim);
        if (!line) { rest.push(c); continue; }
        // (a copy whose rim lies off the picture altogether has nothing to show)
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (let i = 0; i < line.length; i += 2) { if (line[i] < x0) x0 = line[i]; if (line[i] > x1) x1 = line[i]; if (line[i + 1] < y0) y0 = line[i + 1]; if (line[i + 1] > y1) y1 = line[i + 1]; }
        if (x1 < -2 || x0 > pr.W + 2 || y1 < -2 || y0 > pr.H + 2) { not.away = (not.away || 0) + 1; continue; }
        path.moveTo(line[0], line[1]);
        for (let i = 2; i < line.length; i += 2) path.lineTo(line[i], line[i + 1]);
        path.closePath();
        cuts.push(c);
      }
      const own = cuts.length ? { ...pr, copies: exactCopies(pr, cuts, G, plan.ss), items: plan.items, fine: true } : null;
      if (!plan.ss.sheer) {
        // (ink that hides what is under it: the painter's picture of those copies goes over the chip's, cut at
        // their rims. Under it, a pixel and a half inside the rims, lies the same picture from the tiles round them.)
        g.drawImage(glc, 0, 0, pr.W, pr.H);
        if (own) { g.save(); g.clip(path); paint(g, own, 0, 0, 'still'); g.restore(); }
        if (rest.length) paint(g, { ...pr, copies: rest, items: plan.items, fine: true }, 0, 0, 'still');
      } else {
        // (ink that lets the ground through would be twice as strong where the two pictures lie on each other: the
        // chip's is cut out along those copies' rims, the painter's is cut at the same rims, and the two are added,
        // so that along a rim the one has what the other lacks of each pixel)
        layerCv = sized(layerCv, pxW, pxH);
        const lg = layerCv.getContext('2d');
        lg.setTransform(1, 0, 0, 1, 0, 0); lg.globalAlpha = 1; lg.globalCompositeOperation = 'source-over';
        lg.clearRect(0, 0, pxW, pxH);
        lg.drawImage(glc, 0, 0);
        lg.setTransform(k, 0, 0, k, 0, 0);
        if (own) {
          lg.globalCompositeOperation = 'destination-out'; lg.fillStyle = '#000'; lg.fill(path);
          exactCv = sized(exactCv, pxW, pxH);
          const xg = exactCv.getContext('2d');
          xg.setTransform(1, 0, 0, 1, 0, 0); xg.globalAlpha = 1; xg.globalCompositeOperation = 'source-over';
          xg.clearRect(0, 0, pxW, pxH);
          xg.setTransform(k, 0, 0, k, 0, 0);
          xg.save(); xg.clip(path);
          paint(xg, own, 0, 0, 'still');
          xg.restore();
          lg.setTransform(1, 0, 0, 1, 0, 0); lg.globalCompositeOperation = 'lighter';
          lg.drawImage(exactCv, 0, 0);
          lg.setTransform(k, 0, 0, k, 0, 0);
        }
        lg.globalCompositeOperation = 'source-over';
        // (a copy with no rim to cut along: its own strokes, over the rest)
        if (rest.length) paint(lg, { ...pr, copies: rest, items: plan.items, fine: true }, 0, 0, 'still');
        g.drawImage(layerCv, 0, 0, pr.W, pr.H);
      }
      cut = cuts.length; plain = rest.length;
    }
    lastTiles = { on: true, cell: plan.cell, layers: plan.N, laid: tileList.copies, formula: tileList.formula, rings: tileList.rings.slice(), verts: tileList.nv, cut, plain, ...not, holds: G.nb.length, made: G.made || 0, madeMs: G.madeMs || 0, ms: now() - t1 };
    // (the frame's time: all of this, the painting of the copies that are cut out counted once)
    last.ms = ms0 + lastTiles.ms;
    return true;
  }
  /** A frame into g (see paint): the strokes from the tiles where they are laid that way. */
  function paintFrame(g, pr, t, dt, what = 'all') {
    if (what !== 'moving' && tileStrokes(g, pr)) return what === 'still' ? true : paint(g, pr, t, dt, 'moving');
    return paint(g, pr, t, dt, what);
  }

  function computePremulMean(cv, step = 1) {
    const w = cv.width, h = cv.height, g = cv.getContext('2d', { willReadFrequently: true });
    const d = g.getImageData(0, 0, w, h).data;
    let sr = 0, sg = 0, sb = 0, sa = 0, n = 0;
    for (let y = 0; y < h; y += step) {
      let row = 4 * y * w;
      for (let x = 0; x < w; x += step, row += 4 * step) {
        const a = d[row + 3] / 255;
        if (a > 0) { sr += (d[row] / 255) * a; sg += (d[row + 1] / 255) * a; sb += (d[row + 2] / 255) * a; sa += a; }
        n++;
      }
    }
    return n > 0 ? [sr / n, sg / n, sb / n, sa / n] : [0, 0, 0, 0];
  }
  function preparePole(pr, t, dt) {
    const pole = pr.pole;
    if (!pole || typeof document === 'undefined') return null;
    const cell = pole.cell, side = cell.reps.length > 24 ? 512 : 256, scale = side / Math.max(cell.la, cell.lb);
    let wide = live && live.style ? live.style.w || 0 : 0;
    for (const it of pr.items) wide = Math.max(wide, 4 * (it.w || 0), it.type === 'wheel' ? 0 : 4 * (it.r || 0));
    if (live && live.items) for (const it of live.items) wide = Math.max(wide, 4 * (it.w || 0), it.type === 'wheel' ? 0 : 4 * (it.r || 0));
    const pad = reach + 0.5 * wide;
    const stillK = [set ? set.N : 1, cell.la.toFixed(4), cell.lb.toFixed(4), side, pr.rev, pr.dark ? 1 : 0, pr.tc ? 1 : 0, hideKey(), pad.toFixed(3)].join('|');
    const poleCarrier = {
      rigid: true, whole: true, peirce: null,
      put: (PM, x, o) => {
        o[0] = (PM[0] * x[0] + PM[1] * x[1] + PM[2] * x[2]) * scale;
        o[1] = (PM[3] * x[0] + PM[4] * x[1] + PM[5] * x[2]) * scale;
        o[2] = scale; o[3] = 1;
        return 1;
      },
    };
    const setCellTransform = (g) => {
      const sc = side / scale, L = cell.Li, ox = cell.o[0], oy = cell.o[1];
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      g.clearRect(0, 0, side, side);
      g.setTransform(sc * L[0], sc * L[2], sc * L[1], sc * L[3], -side * (L[0] * ox + L[1] * oy), -side * (L[2] * ox + L[3] * oy));
    };
    const hide = live && live.hide ? live.hide : null;
    const strokeItems = hide ? pr.items.filter((it) => it.type === 'stroke' && !hide.has(it.id)) : pr.items.filter((it) => it.type === 'stroke');
    const hasDyn = !!(live && (live.parts || (live.items && live.items.length))) || pr.items.some((it) => (it.type !== 'stroke' || it.beads > 0) && !(hide && hide.has(it.id)));
    if (stillK !== poleStillKey || !poleStillCv) {
      if (!poleStillCv) { poleStillCv = document.createElement('canvas'); poleStillCv.getContext('2d', { willReadFrequently: true }); }
      if (poleStillCv.width !== side || poleStillCv.height !== side) { poleStillCv.width = side; poleStillCv.height = side; }
      poleCellCopies = poleCopies(cell, pad, scale);
      const g = poleStillCv.getContext('2d', { willReadFrequently: true });
      setCellTransform(g);
      const keep = { ...last };
      paint(g, { ...pr, W: side, H: side, C: poleCarrier, copies: poleCellCopies, peirce: null, tiles: null, items: strokeItems, fine: true, arcs: false, pole: null, noSel: true }, 0, 0, 'still');
      last = keep;
      poleStillMean = hasDyn ? [0, 0, 0, 0] : computePremulMean(poleStillCv, side > 256 ? 2 : 1);
      poleStillKey = stillK;
      poleDynKey = '';
    }
    let src = poleStillCv, mean = poleStillMean, texKey = stillK;
    if (hasDyn) {
      const dynK = stillK + '|' + t.toFixed(4) + '|' + (live ? live.rev || 0 : 0);
      if (dynK !== poleDynKey || !poleDynCv) {
        if (!poleDynCv) { poleDynCv = document.createElement('canvas'); poleDynCv.getContext('2d', { willReadFrequently: true }); }
        if (poleDynCv.width !== side || poleDynCv.height !== side) { poleDynCv.width = side; poleDynCv.height = side; }
        const g = poleDynCv.getContext('2d', { willReadFrequently: true });
        setCellTransform(g);
        g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(poleStillCv, 0, 0); g.restore();
        const keep = { ...last };
        paint(g, { ...pr, W: side, H: side, C: poleCarrier, copies: poleCellCopies, peirce: null, tiles: null, fine: true, arcs: false, pole: null, noSel: true }, t, dt, 'moving');
        last = keep;
        poleDynMean = computePremulMean(poleDynCv, side > 256 ? 4 : 2);
        poleDynKey = dynK;
      }
      src = poleDynCv; mean = poleDynMean; texKey = dynK;
    }
    if (!(mean[3] > 1e-6)) return null;
    const M = pr.toPieceM, u2 = cell.Li[0] * (M[2] - cell.o[0]) + cell.Li[1] * (M[5] - cell.o[1]), v2 = cell.Li[2] * (M[2] - cell.o[0]) + cell.Li[3] * (M[5] - cell.o[1]);
    const mi = Math.floor(u2), mj = Math.floor(v2), fx = mi * cell.a[0] + mj * cell.b[0], fy = mi * cell.a[1] + mj * cell.b[1];
    const eg = pole.eg, R = eg.riemannView;
    return {
      src, texKey,
      opts: {
        W: pr.W, H: pr.H, geom: [eg.cx, eg.cy, eg.Rpx, eg.stereoR], span: pole.span, pxLo: pole.pxLo, pxHi: pole.pxHi,
        R,
        pieceA: [M[0], M[1], M[2] - fx], pieceB: [M[3], M[4], M[5] - fy],
        cellO: cell.o, cellLi: cell.Li, mean, maxLod: Math.log2(side),
      },
    };
  }
  function paintPoleInto(g, pr, t, dt) {
    const p = preparePole(pr, t, dt);
    if (!p) return;
    const m = typeof g.getTransform === 'function' ? g.getTransform() : null;
    const k = m ? Math.hypot(m.a, m.b) : canvas.width / Math.max(1, pr.W);
    const pxW = Math.max(1, Math.round(pr.W * k)), pxH = Math.max(1, Math.round(pr.H * k));
    if (tileGl.ok()) {
      const tk = p.texKey + '|' + tileGl.counts().made;
      if (tk !== poleTexKey) {
        if (tileGl.setPole(p.src)) poleTexKey = tk; else poleTexKey = '';
      }
      if (poleTexKey) {
        const glc = tileGl.drawPole({ ...p.opts, pxW, pxH });
        if (glc) { g.drawImage(glc, 0, 0, pr.W, pr.H); return; }
      }
    }
    const [cx, cy, Rpx, stereoR] = p.opts.geom, [mr, mg, mb, ma] = p.opts.mean;
    const R = pr.pole.eg.riemannView, px = cx - Rpx * R[2], py = cy + Rpx * R[5];
    const rHi = Rpx * Math.min(2, Math.sqrt(Math.max(0, (2 * p.opts.pxHi * stereoR) / (Math.max(1e-6, p.opts.span) * Rpx))));
    if (!(rHi > 1)) return;
    const col = (a) => `rgba(${Math.round(255 * Math.min(1, mr / ma))},${Math.round(255 * Math.min(1, mg / ma))},${Math.round(255 * Math.min(1, mb / ma))},${(ma * a).toFixed(4)})`;
    const grad = g.createRadialGradient(px, py, 0, px, py, rHi);
    grad.addColorStop(0, col(1)); grad.addColorStop(Math.min(0.95, p.opts.pxLo / p.opts.pxHi), col(1)); grad.addColorStop(1, col(0));
    g.save();
    g.beginPath(); g.arc(cx, cy, Rpx, 0, TAU); g.clip();
    g.fillStyle = grad; g.fillRect(cx - Rpx, cy - Rpx, 2 * Rpx, 2 * Rpx);
    g.restore();
  }

  // ---- a moving frame laid by the chip ---------------------------------------------------------------------------
  // (the tiles' pictures in a context that is not this module's own: the shutter's, where a moving frame is laid.
  // A texture belongs to one context, so each has its own, made from the same painter when it is first asked for.)
  const tilesIn = new WeakMap();
  const tilesOf = (gl) => { let E = tilesIn.get(gl); if (!E) { E = { T: createTileGl(document, gl), key: '', poleKey: '', ok: false, ms: 0 }; tilesIn.set(gl, E); } return E; };
  /**
   * One frame straight into `dst`, a framebuffer w by h of the shutter's own WebGL 2 context `gl`, with no canvas
   * between (draw-prims-gl.js has what that spares). `flip`: the sphere's shutter keeps its source upside down.
   *
   * The strokes come from the tiles where a frame on the canvas would take them from there (tilePlan), laid by the
   * shutter's own copy of them. The copies no tile serves are laid stroke by stroke over that, each kept to its own
   * rim as on the canvas (tileStrokes): past the rim lies the neighbour's picture from its tile, with every line in
   * its order, and for ink that lets the ground through the tiles' picture is cut out along the same rims, so that
   * every pixel has the ink once. The rims are the frame's regions (draw-prims-gl.js). All that moves is laid over
   * the whole.
   *
   * What is under the hand is in the frame as on the canvas: the stroke under the pen, a thing that is being moved,
   * a cannon's way and the ring round the chosen thing, whose dashes are cut for the chip (emitLineGl).
   *
   * false, and the canvas goes as before, where the chip cannot (no WebGL 2, a picture it would not make) or is
   * asked not to (setMesh).
   */
  function meshFrame(gl, dst, w, h, flip, pr, t, dt) {
    const no = (why) => { lastMesh = { on: false, why }; return false; };
    if (!meshWant) return no('off');
    if (typeof document === 'undefined') return no('no page');
    const R = primsFor(gl);
    if (!R) return no('no WebGL 2');
    const bg = /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(groundBehind(pr.dark) || '');
    if (!bg) return no('no ground');
    const t1 = now(), ss = strokeStats(pr), tilesWere = lastTiles;
    let plan = ss.parts ? tilePlan(pr) : null, E = null, exact = null, not = null;
    if (plan) {
      // (which copies the tiles serve and which are left, as tileStrokes finds them)
      const k = w / Math.max(1, pr.W), most = plan.cell / (2 * k * TILE_OVER), put = pr.C.put, layered = pr.N > 1;
      exact = []; not = { hidden: 0, odd: 0, large: 0, bent: 0 };
      tileList.reset();
      for (const c of pr.copies) {
        if (c.px < LEAST_PX || c.off) continue;
        const fade = copyFade(c.px, pr);
        if (!(fade > 0)) continue;
        const st = layTile(tileList, put, c.PM, plan.G.tpl, layered ? c.vi : 0, fade, most);
        if (st === 'laid') continue;
        not[st]++;
        if (st !== 'hidden') exact.push(c);
      }
      if (tilesWant !== 'on' && exact.length > tileList.copies) { lastTiles = { on: false, why: 'the tiles serve too few of the copies', ...not, laid: tileList.copies }; plan = null; }
      else {
        E = tilesOf(gl);
        if (E.key !== atlasKey) {
          const keep = { ...last }, t2 = now();
          E.ok = !!atlasFn && E.T.setTiles(plan.cell, plan.N, atlasFn);
          last = keep; E.key = atlasKey; E.ms = now() - t2; tileMakes++;
        }
        if (!E.ok) { lastTiles = tilesWere; return no('the tiles could not be made in the shutter'); }
      }
    }
    R.begin(dst, w, h, [Number(bg[1]), Number(bg[2]), Number(bg[3])]);
    prim.reset();
    prim.box(pr.W, pr.H);
    // (the copies no tile serves, as tileStrokes sorts them: `cuts`, each with its rim as a region; `rest`, the
    // ones with no rim to cut along, laid over the whole; and the ones whose rim is off the picture, not at all)
    const cuts = [], rest = [];
    let regions = null, exactCaps = 0;
    if (plan && exact.length) {
      for (const c of exact) {
        const line = rimLine(pr, c, plan.G.rim);
        if (!line) { rest.push(c); continue; }
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (let i = 0; i < line.length; i += 2) { if (line[i] < x0) x0 = line[i]; if (line[i] > x1) x1 = line[i]; if (line[i + 1] < y0) y0 = line[i + 1]; if (line[i + 1] > y1) y1 = line[i + 1]; }
        if (x1 < -2 || x0 > pr.W + 2 || y1 < -2 || y0 > pr.H + 2) { not.away = (not.away || 0) + 1; continue; }
        prim.poly(line);
        cuts.push(c);
      }
      if (cuts.length) {
        regions = R.mask(prim, w, h, pr.W, pr.H, flip);
        if (!regions) { lastTiles = tilesWere; return no('the chip would not cut the copies along their rims'); }
      }
    }
    const poleData = pr.pole ? preparePole(pr, t, dt) : null;
    if (poleData) {
      const PE = E || tilesOf(gl);
      const ptk = poleData.texKey + '|' + PE.T.counts().made;
      if (PE.poleKey !== ptk) { PE.poleKey = PE.T.setPole(poleData.src) ? ptk : ''; }
      if (PE.poleKey) PE.T.layPoleOnto({ ...poleData.opts, pxW: w, pxH: h, flip }, dst);
    }
    if (plan && !E.T.layOnto(tileList, { W: pr.W, H: pr.H, pxW: w, pxH: h, walls: plan.G.walls, flip, cut: plan.ss.sheer ? regions : null }, dst)) { E.key = ''; lastTiles = tilesWere; return no('the chip would not lay the tiles'); }
    sink = prim;
    try {
      if (plan) {
        if (cuts.length) {
          prim.clip(true);
          paint(null, { ...pr, copies: exactCopies(pr, cuts, plan.G, plan.ss), items: plan.items, fine: true }, 0, 0, 'still');
          prim.clip(false);
        }
        if (rest.length) paint(null, { ...pr, copies: rest, items: plan.items, fine: true }, 0, 0, 'still');
        exactCaps = prim.counts().caps;
        paint(null, pr, t, dt, 'moving');
      } else paint(null, pr, t, dt, 'all');
    } finally { sink = null; prim.clip(false); }
    if (!(R.lay(prim, dst, w, h, pr.W, pr.H, flip, regions) && R.end())) return no('the chip would not draw');
    const ms = now() - t1;
    if (plan) lastTiles = { on: true, chip: true, cell: plan.cell, layers: plan.N, laid: tileList.copies, formula: tileList.formula, rings: tileList.rings.slice(), verts: tileList.nv, cut: cuts.length, plain: rest.length, ...not, holds: plan.G.nb.length, made: plan.G.made || 0, madeMs: plan.G.madeMs || 0, ms };
    // (`exact`: of the stretches, those of the copies no tile serves; the others are of what moves, or, with no tiles, of all)
    lastMesh = { on: true, why: '', ...prim.counts(), exact: exactCaps, tiles: !!plan, tilesMs: E ? E.ms : 0, tilesIn: E ? E.T.counts().madeIn : null, ms };
    return true;
  }

  // (the chip's part made ready while the picture stands, as the Clocks' is, clocks-view.js, warmAtRest: its
  // programs, and the tiles' pictures in the shutter's context, are made 300 ms after the drawing last changed and
  // not in the first frame of a motion, which would be late for it)
  // (`wantKey`: what the picture at rest asks for now; `warmed`: what was last made ready)
  let warmTimer = 0, warmKey = '', warmed = '', wantKey = '', restKind = '';
  const cancelWarm = () => { if (warmTimer) { clearTimeout(warmTimer); warmTimer = 0; warmKey = ''; } };
  /** The frame as it stands, onto a picture nobody sees. */
  function rehearse(gl, dst, w, h) {
    // (the record of the frame on the screen is taken before a frame is prepared, which begins a new record: this
    // lays nothing anybody sees. Until Mon 14 Dec 2026 it was taken after, so 300 ms into every rest the page said of
    // the picture on the screen that nothing was drawn and that it had no time.)
    const keep = last, km = lastMesh, kt = lastTiles;
    try {
      const pr = prepare();
      return pr ? meshFrame(gl, dst, w, h, false, pr, time(), 0) : false;
    } finally { last = keep; lastMesh = km; lastTiles = kt; }
  }
  function warmAtRest() {
    if (!on || !meshWant || !restKind || live || baked > 0 || typeof document === 'undefined') return;
    const disc = deps.getDisc(), sphere = restKind === 'S', chain = !sphere && disc && disc.getChainGL ? disc.getChainGL() : null;
    const source = sphere ? canvas : disc && disc.canvas;
    if (!source || (!sphere && !(chain && chain.isReady()))) return;
    const key = [restKind, source.width, source.height, set ? set.kind : '', tilesOn ? atlasKey : ''].join('|');
    wantKey = key;
    if (key === warmed || (warmTimer && key === warmKey)) return;
    cancelWarm();
    warmKey = key;
    warmTimer = setTimeout(() => {
      warmTimer = 0; warmKey = '';
      const moving = disc.moving && disc.moving(), holding = disc.holding && disc.holding();
      if (!on || baked > 0 || live || moving || holding || (restKind === 'S') !== sphere) return;
      try {
        if (sphere) shutter.rehearse(source.width, source.height, rehearse, planDrawSphereShutter(disc.sphereChart).globe);
        else { chain.prepareMeshTarget(source.width, source.height, null); chain.prepareMeshTarget(source.width, source.height, rehearse); }
        warmed = key;
      } catch { /* (the first moving frame makes them then) */ }
    }, 300);
  }

  /**
   * For a check: this moment's frame laid by the canvas and by the chip, side by side, and how far apart the two
   * pictures are. { ok, why, w, h, mean (of the largest difference of a pixel's three colours, of 255), over (the
   * share of the pixels where that is more than 32), block (the same for the means of blocks of 8 by 8 pixels: the
   * largest, and their mean), mesh } and, with `pictures`, the two as PNG addresses.
   */
  function beside(o = {}) {
    if (!on || typeof document === 'undefined') return { ok: false, why: 'not on' };
    const shown = last;                 // (the record of the frame on the screen: it comes back whatever is laid here)
    const pr = prepare();
    if (!pr) { last = shown; return { ok: false, why: 'nothing to draw' }; }
    const k = canvas.width / Math.max(1, pr.W), w = Math.max(2, Math.round(pr.W * k)), h = Math.max(2, Math.round(pr.H * k));
    const keep = { ...last }, km = lastMesh, kt = lastTiles, t = time(), dt = o.dt >= 0 ? o.dt : 1 / 60;
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.setTransform(k, 0, 0, k, 0, 0);
    const bg = groundBehind(pr.dark);
    if (bg) { g.fillStyle = bg; g.fillRect(0, 0, pr.W, pr.H); }
    paintPoleInto(g, pr, t, dt);
    paintFrame(g, pr, t, dt);
    const byCanvas = { ms: last.ms - keep.ms, tiles: !!(lastTiles && lastTiles.on), madeMs: lastTiles && lastTiles.madeMs, madeIn: tileGl.counts().madeIn };
    last = { ...keep };
    const gc = document.createElement('canvas');
    gc.width = w; gc.height = h;
    const gl = gc.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: true });
    let out = null;
    try {
      const laid = !!gl && meshFrame(gl, null, w, h, true, pr, t, dt);
      const mesh = { ...lastMesh };
      if (!laid) out = { ok: false, why: gl ? lastMesh.why : 'no WebGL 2', w, h, mesh, byCanvas };
      else {
        const A = g.getImageData(0, 0, w, h).data, B = new Uint8Array(4 * w * h);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, B);
        const bw = Math.ceil(w / 8), bh = Math.ceil(h / 8), sa = new Float64Array(3 * bw * bh), sb = new Float64Array(3 * bw * bh), cnt = new Uint16Array(bw * bh);
        let sum = 0, over = 0, most = 0;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const i = 4 * (y * w + x), j = (y >> 3) * bw + (x >> 3);
          const d = Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2]));
          sum += d; if (d > 32) over++; if (d > most) most = d;
          sa[3 * j] += A[i]; sa[3 * j + 1] += A[i + 1]; sa[3 * j + 2] += A[i + 2];
          sb[3 * j] += B[i]; sb[3 * j + 1] += B[i + 1]; sb[3 * j + 2] += B[i + 2];
          cnt[j]++;
        }
        let bMost = 0, bSum = 0, at = 0;
        for (let j = 0; j < bw * bh; j++) {
          const n = cnt[j] || 1, d = Math.max(Math.abs(sa[3 * j] - sb[3 * j]), Math.abs(sa[3 * j + 1] - sb[3 * j + 1]), Math.abs(sa[3 * j + 2] - sb[3 * j + 2])) / n;
          bSum += d; if (d > bMost) { bMost = d; at = j; }
        }
        out = { ok: true, why: '', w, h, mean: sum / (w * h), most, over: over / (w * h), block: { most: bMost, mean: bSum / (bw * bh), at: [8 * (at % bw) / k, 8 * Math.floor(at / bw) / k] }, mesh, byCanvas };
        if (o.pictures) {
          const c2 = document.createElement('canvas');
          c2.width = w; c2.height = h;
          const im = new ImageData(new Uint8ClampedArray(B.buffer), w, h);
          c2.getContext('2d').putImageData(im, 0, 0);
          out.canvas = cv.toDataURL('image/png'); out.chip = c2.toDataURL('image/png');
        }
      }
    } finally {
      last = shown; lastMesh = km; lastTiles = kt;
      const lose = gl && gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
    }
    return out;
  }

  function clear({ W, H }, forShutter = false) {
    const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); shownKey = ''; }
    if (forShutter && baked > 0) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    shownKey = '';
  }
  /** How long the frame before this one lasted (seconds), for what moves by itself: a sixtieth where it is not known. */
  function frameSpan(t) {
    const d = prevT === null ? 1 / 60 : t - prevT;
    prevT = t;
    return held !== null ? 0 : d > 0 && d < 0.1 ? d : 1 / 60;
  }
  /** The strokes on a canvas of their own, made again only when they, the copies or the inks have changed. */
  function layStill(pr, key) {
    if (typeof document === 'undefined') return false;
    if (!stillCv) stillCv = document.createElement('canvas');
    if (stillCv.width !== canvas.width || stillCv.height !== canvas.height) { stillCv.width = canvas.width; stillCv.height = canvas.height; stillKey = ''; }
    if (stillKey !== key) {
      const g = stillCv.getContext('2d'), dpr = canvas.width / Math.max(1, pr.W);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, stillCv.width, stillCv.height);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintFrame(g, pr, 0, 0, 'still');
      stillKey = key;
    }
    return true;
  }
  /**
   * One frame on the canvas here. A drawing in which nothing moves is drawn once and left; where things move, the
   * strokes are kept on a canvas of their own and only what moves is drawn again each frame. True where the picture
   * it made has things that move by themselves: a frame of the print's own motion, which the loop below tells the
   * page's meters of.
   */
  function draw() {
    lastDrawAt = clock();
    const size = paneSize(), wasBaked = baked > 0;
    baked = 0; own = false;
    shutter.hide();
    const shown = last;
    const pr = prepare(size);
    if (!pr) { clear(size); return false; }
    const t = time(), dt = frameSpan(t), going = moves(pr);
    const key = [copiesKey, pr.rev, pr.dark ? 1 : 0, hideKey(), tilesWant, tileGl.counts().made].join('|');
    const sized = canvas.width > 0 && Math.abs(canvas.width / Math.max(1, size.W) - Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1)) < 0.01;
    // (the picture on the screen is this one already: its record stays, with one more frame that was not drawn)
    if (!going && !wasBaked && sized && key === shownKey) { last = { ...shown, copies: last.copies, skipped: (shown.skipped || 0) + 1 }; return false; }
    clear(size);
    if (going && layStill(pr, key)) {
      paintPoleInto(ctx, pr, t, dt);
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(stillCv, 0, 0); ctx.restore();
      paint(ctx, pr, t, dt, 'moving');
    } else {
      paintPoleInto(ctx, pr, t, dt);
      paintFrame(ctx, pr, t, dt, 'all');
    }
    shownKey = key;
    warmAtRest();
    return going;
  }

  /**
   * One frame through the Clocks' shutter for a turning sphere (clocks-view.js, sphereShutter: the same reading of the
   * motion, and the same exposure, which fades at both ends from a step an eye cannot follow: exposure.js). `overlay`:
   * the pane's canvas of marks, names and rim, exposed with the drawing where the pane hands it over.
   */
  function sphereShutter(motion, overlay) {
    // (the step before this one, if the shutter drew it and the frame is the next: after a rest an exposure has no soft end)
    const at = now(), stepBefore = at - shutAt <= 60 ? shutTravelPx : 0;
    shutTravelPx = 0; shutAt = at;
    why = !motion ? 'no motion' : motion.kind !== 'S' ? 'not a sphere\'s motion' : !(motion.open > 0) ? 'shutter shut' : '';
    if (why) return false;
    const disc = deps.getDisc(), G = disc && disc.sphereGeom ? disc.sphereGeom() : null;
    if (!G) { why = 'no chart'; return false; }
    const plan = planDrawSphereShutter(disc.sphereChart), om = motion.omega, w = om && om.radPerSec > 0 ? om.radPerSec : 0, open = exposureSpan(motion);
    let travel = 0, axis = null, angle = 0, slide = null;
    const mode = plan.mode;
    if (plan.slides) {
      if (w * open * G.S > 0.75 || !motion.peirceVel) { why = 'the sphere turns in the square'; return false; }
      slide = [G.S * motion.peirceVel[0] * open, -G.S * motion.peirceVel[1] * open];
      travel = Math.hypot(slide[0], slide[1]);
    } else {
      if (!(w > 1e-9)) { why = 'no turn'; return false; }
      angle = w * open;
      axis = [om.wx / w, om.wy / w, om.wz / w];
      travel = angle * (plan.span === 'R' ? G.Rpx : plan.span === 'halfR' ? G.Rpx * 0.5 : G.S);
    }
    if (!(travel >= 1.5)) { why = 'under a pixel and a half of travel'; return false; }
    shutTravelPx = travel;
    const ramp = Math.min(1, (travel - 1.5) / 1.5), size = paneSize();
    clear(size, true);
    const frames = motion.shutter >= 0 ? motion.shutter : motion.open / (motion.frameT > 0 ? motion.frameT : 1 / 60);
    const soft = softEnd(travel, frames, stepBefore, Math.min(size.W, size.H));
    const most = mode === 1 ? travel * 0.5 * (1 + (G.rVis || 1) ** 2) : (mode === 3 ? 2 * travel : travel);
    const taps = Math.max(6, Math.min(96, Math.ceil((most * ramp * (1 + soft)) / 0.75)));
    const scale = (mode === 0 || mode === 3 || mode === 4) ? G.Rpx : G.S;
    const pr = prepare(size);
    if (!pr || typeof document === 'undefined') return false;
    const t = time(), dt = frameSpan(t);
    const opts = { W: size.W, H: size.H, mode, geom: [G.cx, G.cy, scale], axis, angle: angle * ramp, slide: slide ? [slide[0] * ramp, slide[1] * ramp] : null, taps, soft };
    // (laid by the chip straight into the shutter's own source where it can be, the pane's marks over it there:
    // meshFrame. Else painted on a canvas first and handed over, as before.)
    let done = shutter.blur({ ...opts, src: canvas, paintMesh: (gl, dst, w, h, flip) => meshFrame(gl, dst, w, h, flip, pr, t, dt), overlay });
    if (done) chipFrames++;
    else {
      if (!srcCv) srcCv = document.createElement('canvas');
      if (srcCv.width !== canvas.width || srcCv.height !== canvas.height) { srcCv.width = canvas.width; srcCv.height = canvas.height; }
      const g = srcCv.getContext('2d'), dpr = canvas.width / Math.max(1, pr.W);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const bg = groundBehind(pr.dark);
      if (bg) { g.fillStyle = bg; g.fillRect(0, 0, pr.W, pr.H); } else g.clearRect(0, 0, pr.W, pr.H);
      paintFrame(g, pr, t, dt);
      if (overlay) g.drawImage(overlay, 0, 0, pr.W, pr.H);
      done = shutter.blur({ ...opts, src: srcCv });
      if (done) canvasFrames++;
    }
    if (!done) { why = 'the shutter\'s canvas would not draw'; return false; }
    baked = now(); own = true; ownMarks = !!overlay; why = ''; ownTaps = shutter.moments(); ownSteps = 1 + soft; shownKey = '';
    return true;
  }

  const BAKED_MOST = 220;
  // The loop asks for its frames as the page's own loop does (requestFrame of ahead.js, which tells the meters of every
  // beat), and says of each picture it makes of things that move by themselves that it is one, and when they stop:
  // the page counts those frames, their rate and their late ones, as it counts the pane's (onFrame, onIdle). The
  // Clocks' loop does the same since Mon 14 Dec 2026; before that neither print's own motion was in any count.
  const reqTick = (fn) => (typeof deps.requestFrame === 'function' ? deps.requestFrame(fn) : requestAnimationFrame(fn));
  const cancelTick = (id) => (typeof deps.cancelFrame === 'function' ? deps.cancelFrame(id) : cancelAnimationFrame(id));
  let ownMotion = false;
  const endOwnMotion = () => { if (ownMotion) { ownMotion = false; if (typeof deps.onIdle === 'function') deps.onIdle(); } };
  const tick = (t) => {
    raf = 0;
    if (!on) { endOwnMotion(); return; }
    if (synced) { synced = false; ownMotion = false; }      // (the pane drew this frame, and the page counted it)
    else if (baked > 0) {
      if (now() - baked > BAKED_MOST) { if (deps.redraw) deps.redraw(); if (now() - baked > 4 * BAKED_MOST) draw(); }
    } else if (held === null && deps.isShown?.() !== false && !deps.paneAnimating?.()) {
      // (the things move by themselves while the pattern stands: in the frames that are pictures by the page's own
      // pacer, as the Clocks do, and by no count of its own)
      if (!deps.pictureDue || deps.pictureDue(t)) {
        if (draw()) { ownMotion = true; if (typeof deps.onFrame === 'function') deps.onFrame(t); }
        else endOwnMotion();
      }
    } else endOwnMotion();
    raf = reqTick(tick);
  };
  function setOn(want) {
    want = !!want;
    if (want === on) return;
    if (raf) { cancelTick(raf); raf = 0; }
    endOwnMotion();
    on = want;
    canvas.hidden = !on;
    baked = 0; bakedNow = false; own = false; shownKey = ''; stillKey = '';
    shutter.hide();
    if (on) {
      lastDrawAt = -Infinity; copiesKey = ''; prevT = null;
      if (!t0) t0 = clock();
      raf = reqTick(tick);
    } else { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); stillCv = null; cancelWarm(); restKind = ''; }
  }

  return {
    setOn, isOn: () => on, time,
    /** The pane has drawn: this print for that same frame. */
    sync: (o) => {
      if (!on) return;
      synced = true;
      cancelWarm();
      // (what the pane last drew at rest: which shutter a motion from here would go through)
      restKind = o && o.rest && !o.motion ? o.kind || '' : '';
      if (baked > 0 && bakedNow) { bakedNow = false; return; }
      if (o && o.kind === 'S' && sphereShutter(o.motion, o.sphereOverlay)) {
        // (the marks went through the shutter with the drawing: the sharp ones are taken off the pane's canvas)
        if (o.sphereOverlay) {
          const cv = o.sphereOverlay, c2 = cv.getContext('2d');
          c2.save(); c2.resetTransform(); c2.clearRect(0, 0, cv.width, cv.height); c2.restore();
        }
        return;
      }
      draw();
    },
    shuttered: () => (on && own && baked > 0 ? ownTaps : 0),
    shutterPasses: shutter.passes,
    exposedMarks: () => on && own && baked > 0 && ownMarks,
    /** The length of that shutter's exposure, in steps of the picture: 1 the even step, up to 2 with its soft end. */
    shutterSteps: () => (on && own && baked > 0 ? ownSteps : 0),
    /** The print onto the pane's own canvas g, for the pane to take through its shutter with the rest of the moving picture. */
    paintInto: (g) => {
      if (!on) return false;
      const pr = prepare();
      if (!pr) return false;
      g.save();
      const bg = groundBehind(pr.dark);
      if (bg) { g.fillStyle = bg; g.fillRect(0, 0, pr.W, pr.H); }
      const t = time(), dt = frameSpan(t);
      paintPoleInto(g, pr, t, dt);
      paintFrame(g, pr, t, dt);
      g.restore();
      clear(pr, true);
      shutter.hide();
      baked = now(); bakedNow = true; own = false; canvasFrames++;
      return true;
    },
    /**
     * The print straight into the pane's shutter source, a framebuffer of the pane's own context (disc.js,
     * underMesh; see meshFrame). false: nothing was drawn, and the pane takes paintInto.
     */
    paintMesh: (gl, dst, w, h, flip = false) => {
      if (!on) return false;
      const pr = prepare();
      if (!pr) return false;
      // (where the chip is not asked, the canvas takes this same frame and reads the frame's span itself)
      const t = time(), before = prevT;
      if (!meshFrame(gl, dst, w, h, flip, pr, t, frameSpan(t))) { prevT = before; return false; }
      clear(pr, true);
      shutter.hide();
      baked = now(); bakedNow = true; own = false; chipFrames++;
      return true;
    },
    /** Whether a moving frame is laid by the chip where it can be: 'auto', or 'off' for a check. */
    setMesh: (want) => { meshWant = want !== 'off'; return meshWant ? 'auto' : 'off'; },
    beside,
    pause: (paused, at) => { if (at === undefined && on) at = Number.isFinite(last.t) ? last.t : time(); holdAt(paused ? at ?? 0 : null); },
    pausedAt: () => held,
    seek: (t) => { holdAt(t); shownKey = ''; if (on && !(baked > 0)) draw(); else if (on && deps.redraw) deps.redraw(); return time(); },
    ground: () => groundBehind(deps.dark ? !!deps.dark() : true),
    /** What is under the hand, to draw with the rest (see `live` above), or null. */
    setLive: (l) => { live = l; shownKey = ''; if (on && !(baked > 0) && held !== null) draw(); },
    /** Something changed that the loop would not see by itself (a paused picture, a new drawing, the theme). */
    touch: () => { copiesKey = ''; reachKey = ''; shownKey = ''; stillKey = ''; atlasKey = ''; statsKey = ''; poleStillKey = ''; poleDynKey = ''; poleTexKey = ''; for (const k of Object.keys(grounds)) delete grounds[k]; if (on && !(baked > 0)) draw(); },
    /**
     * For the hand: the piece and its frames as they are now, { kind, set, locate, sig (the surface's name, whatever
     * its shape), base, tc, loop, toPiece(p) (a point of the picture as a point of the piece's frame), scaleAt(p)
     * (pixels to a length of the surface at a point of the picture), screenAt(X) (where the picture shows the point X
     * of the piece's frame, [x, y] in its pixels, or null where the chart does not show it: a press takes the chosen
     * thing by a place that stands within GRIP_PX of it there) }, or null.
     */
    frame: () => {
      const gr = ground();
      if (!gr) return null;
      const kind = set.kind, Cc = carrier(gr.disc, kind), I = [1, 0, 0, 0, 1, 0, 0, 0, 1], o = [0, 0, 0, 0];
      return {
        ...lite(gr),
        toPiece: (p) => fixPoint(kind, apply3(gr.F.toPieceM, kind === 'H' ? onH(p) : p)),
        scaleAt: (p) => (Cc && Cc.put(I, kind === 'H' ? onH(p) : p, o) ? o[2] : 0),
        screenAt: (X) => (Cc && Cc.put(gr.F.toPicM, X, o) === 1 ? [o[0], o[1]] : null),
      };
    },
    /** Which way the strokes are laid: 'auto' (from tiles where the drawing is heavy), or 'on' and 'off' for a check. */
    setTiles: (want) => {
      // ('lose', for a check: the chip's pictures taken away as a browser takes them, and given back)
      if (want === 'lose') return tileGl.lose() ? 'lost' : 'kept';
      tilesWant = want === 'on' || want === 'off' ? want : 'auto'; tilesOn = false; atlasKey = ''; stillKey = ''; shownKey = ''; if (on && !(baked > 0)) draw(); return tilesWant;
    },
    state: () => ({ on, held: held !== null, ...last, baked: baked > 0, shutter: baked > 0 ? (own ? 'own' : 'pane') : '', why, reach, still: !!stillKey, tiles: lastTiles ? { want: tilesWant, ...lastTiles } : { want: tilesWant, on: false, why: '' }, mesh: { want: meshWant ? 'auto' : 'off', ...lastMesh, frames: chipFrames, byCanvas: canvasFrames, tileMakes, warmed: warmed !== '' && warmed === wantKey } }),
  };
}
