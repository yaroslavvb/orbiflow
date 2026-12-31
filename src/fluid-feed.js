// fluid-feed.js — what streams into the fluid before each of its steps: the specks afloat in the Jets, the jets' packets and
// the strokes that come again; the Ripples' clock, which is all they have; and the first burst of a print that begins.

import { buildFluidDomain, foldPoint, picToDomMatrix, starterSplats } from './fluid-domain.js';
import { SPECK_N } from './fluid-gl.js';
import { easeJets, jetPackets, jetRadius, TUNE as JET_TUNE } from './jets.js';
import { stepWaves } from './waves.js';
import { fromDisc, inv, apply, dist } from './hyp.js';
import { specksOn, sparkOff } from './plan-fluid-loop.js';
import { copiesOn, sheetsOf, wayToSheet } from './tc-inks.js';
import { offSheet } from './fluid-sheets.js';
import { byTiles, isSlid } from './fluid-domain-slide.js';
import { goesOver } from './fluid-loop-domain.js';

const NOOP_GPU = () => {};
const JET_HOT = JET_TUNE.hot;      // (how white the ink of a jet's flash is on a dark ground: jet-look.js, TUNE.hot)
// The specks afloat in the Jets (his note of Sat 5 Dec 2026, 17:22; fluid-gl.js, setSpecks). On a dark ground a speck
// is a warm white that glints; on a light one white would not show, and it is a dark grain, with no ring to its glint.
const SPECK_NIGHT = { tint: [1, 0.97, 0.86], rest: 0.7, halo: 0.3 };
const SPECK_DAY = { tint: [0.13, 0.11, 0.08], rest: 0.7, halo: 0 };
/** A speck's radius is held between these, in the surface's units (a pixel or so at the middle of the picture, and two): a rosette's nozzle is wide, a small triangle's is fine. */
const SPECK_LEAST = 0.006, SPECK_MOST = 0.0125;

/**
 * How many specks a surface has (a part counts: fluid-gl.js): TUNE.specks to a unit of the area of the piece the ink
 * is kept on, which is the whole of a hyperbolic surface and one of a flat pattern's equal pieces. Every copy of
 * that piece in the picture shows them, so the picture has as many to a unit of area on any surface.
 */
export function speckCount(domain, perArea = JET_TUNE.specks) {
  if (!domain || domain.kind === 'S' || !(perArea > 0)) return 0;
  // (a colouring or a timing is on, tc-kernel.js: the ink is kept on several copies of the surface's own piece, and
  // the specks are as many to a unit of area as without it)
  if (domain.tc && domain.tc.base) return Math.min(SPECK_N, speckCount(domain.tc.base, perArea) * (domain.kind === 'E' ? domain.tcCells || 1 : copiesOn(domain)));
  let area = Number.isFinite(domain.area) && domain.area > 0 ? domain.area : 2.5;
  if (domain.kind === 'E') {
    // (a rosette's fluid is the round middle of its square)
    if (domain.rosette) area = Math.PI * 0.25 * domain.rosette.fade * domain.rosette.fade * area;
    area /= Math.max(1, Array.isArray(domain.syms) ? domain.syms.length : 1);
  }
  return Math.max(0.35, Math.min(SPECK_N, perArea * area));
}

// ---- where the specks stand, for the checks

/** The piece that a state of the specks was told of, and where on it they stood: for the next time that they are asked for. */
const stood = new WeakMap();

// On a hyperbolic piece `d`, seen as `m` stands: in the picture, and how far each is, on the surface, from the place it had a moment ago (`prev`). On the same piece that is where it stood on it. On one that a slider has made of that piece it is where the map has
// that place now, tile by tile, as the ink has it (fluid-domain-slide.js): the fluid goes over to it once in many pictures, and stays on its piece meanwhile, whatever shape the surface has by then. On any other the place that it had in the picture is brought onto
// the piece. Its copies across each wall are tried too, since the same place may be another copy's now. (Until Wed 30 Dec 2026 the ink went by one motion, which leaves all as it lies in the picture, and so did this: under a slider the specks were
// said to stand up to .28 from their places.)
function placesOnH(m, d, at, prev) {
  const P = picToDomMatrix(m, d);
  if (!(P && P.M)) return null;
  const Pi = inv(P.M), c = d.domCenter || [0, 0], r = d.rBox || 0.96, h = d.domHalf || [r, r], sheets = sheetsOf(d), was = prev && stood.get(prev);
  const on = at.map((a) => (sheets ? offSheet(sheets, a[0], a[1]) : a));                // (and the sheet that it is on)
  const qs = on.map((a) => fromDisc(c[0] + (2 * a[0] - 1) * h[0], c[1] + (2 * a[1] - 1) * h[1])), told = { d, qs, on };
  // (in the picture: while a slider is pulled the fluid stays on its piece, and what is seen of it lies on that of the shape by now)
  const next = buildFluidDomain(m), ahead = isSlid(d, next) ? goesOver(m, d, next) : null, seen = ahead && ahead.slide.back, Ni = ahead && inv(ahead.to);
  const pic = qs.map((q0, i) => { const s = seen && byTiles(seen, seen.tiles.length > 1 ? on[i][2] : 0)(q0), q = s ? apply(Ni, s) : apply(Pi, sheets ? apply(wayToSheet(d, P, on[i][2]).g, q0) : q0), k = 1 / (1 + q[2]); return [q[0] * k, q[1] * k]; });
  if (!(prev && Array.isArray(prev.pic))) return { pic, seat: null, off: null, told };
  const back = was && was.d !== d && isSlid(was.d, d) ? goesOver(m, was.d, d).slide.back : null;
  const before = (k) => {
    if (was?.d === d) return was.qs[k];
    if (back) return byTiles(back, back.tiles.length > 1 ? was.on[k][2] : 0)(was.qs[k]);
    const p = prev.pic[k];
    return p && p[0] * p[0] + p[1] * p[1] < 1 ? apply(P.M, fromDisc(p[0], p[1])) : null;
  };
  const across = (g, q) => { const n0 = g[0] * q[0] + g[1] * q[1] + g[2] * q[2], n1 = g[3] * q[0] + g[4] * q[1] + g[5] * q[2]; return [n0, n1, Math.hypot(1, n0, n1)]; };
  const off = qs.map((q0, k) => {
    const p = before(k);
    if (!p) return null;
    const f = foldPoint(d, p).q;
    let best = dist(q0, f);
    // (two walls deep: at a corner of the piece the same place may be the copy after next)
    for (const wall of d.walls || []) {
      const f1 = across(wall.gInv, f), d1 = dist(q0, f1);
      if (d1 < best) best = d1;
      for (const wall2 of d.walls) { const d2 = dist(q0, across(wall2.gInv, f1)); if (d2 < best) best = d2; }
    }
    return best;
  });
  return { pic, seat: null, off, told };
}

// On a flat piece: in the plane, and in the basis the surface itself gives (`seat`), [e1, e2] = [v1, v2] G, since the grid
// may be on another basis of the same lattice from one moment to the next; and how far from the seats of a moment ago.
function placesOnE(d, at, prev) {
  const pic = at.map((a) => [a[0] * d.e1[0] + a[1] * d.e2[0], a[0] * d.e1[1] + a[1] * d.e2[1]]);
  const G = Array.isArray(d.gaussU) ? d.gaussU : [1, 0, 0, 1];
  const seat = at.map((a) => [G[0] * a[0] + G[1] * a[1], G[2] * a[0] + G[3] * a[1]]);
  if (!(prev && Array.isArray(prev.seat))) return { pic, seat, off: null };
  const det = G[0] * G[3] - G[1] * G[2] || 1;
  const syms = Array.isArray(d.syms) && d.syms.length ? d.syms : [{ M: [1, 0, 0, 1], t: [0, 0] }];
  const off = at.map((a, k) => {
    const was = prev.seat[k];
    if (!was) return null;
    const u = (G[3] * was[0] - G[1] * was[1]) / det, v = (-G[2] * was[0] + G[0] * was[1]) / det;
    let best = Infinity;
    for (const sy of syms) {
      let du = sy.M[0] * u + sy.M[1] * v + sy.t[0] - a[0], dv = sy.M[2] * u + sy.M[3] * v + sy.t[1] - a[1];
      du -= Math.round(du);
      if (!d.frieze) dv -= Math.round(dv);
      const len = Math.hypot(du * d.e1[0] + dv * d.e2[0], du * d.e1[1] + dv * d.e2[1]);
      if (len < best) best = len;
    }
    return best;
  });
  return { pic, seat, off };
}

/**
 * The feed of one loop. `loop` is the loop's record (fluid-loop-state.js), `ask` its questions, `strokeRound` the strokes that
 * come again (stroke-round.js), `span` the meter's span of the jets, and `devLoop` the device as the plan's levers are handed it.
 */
export function createFluidFeed({ deps, loop, ask, strokeRound, fluidGL, devLoop, perf, span }) {
  const { isWaves, isFields, isJetsOn, isClocksOverlay, styledJets } = ask;

  // (what the levers read, filled before each call)
  const specksIn = { jetsOn: false, JET_TUNE, hasTier: false, tier: undefined }, sparkOffIn = { hasTier: false, tier: undefined };

  /** The specks of the surface that is up: asked of the engine before each of its steps. None off the Jets, none at the lowest level of quality. */
  function feedSpecks() {
    if (typeof fluidGL.setSpecks !== 'function') return;
    const { fluidDomain, jetSet } = loop;
    specksIn.jetsOn = isJetsOn(); specksIn.hasTier = !!deps.getTier; specksIn.tier = deps.getTier ? deps.getTier() : undefined;
    const on = specksOn(devLoop, specksIn);
    const n = on ? speckCount(fluidDomain) : 0;
    if (!(n > 0)) { fluidGL.setSpecks({ n: 0 }); return; }
    const look = deps.isDark && !deps.isDark() ? SPECK_DAY : SPECK_NIGHT;
    const nozzle = jetSet && jetSet.radius > 0 ? jetSet.radius : jetRadius(fluidDomain);
    const isKleinH = !!(fluidDomain && fluidDomain.kind === 'H' && deps.getChartKind && deps.getChartKind() === 'klein');
    // Klein disc magnifies the centre by 2x relative to Poincare disc: halve the hyperbolic speck radius
    // in Klein so specks on 222i, o2, 3333 match the crisp Poincare disc & *237 visual size.
    const size = isKleinH
      ? Math.max(0.0038, Math.min(0.00625, 0.5 * JET_TUNE.speckSize * nozzle))
      : Math.max(SPECK_LEAST, Math.min(SPECK_MOST, JET_TUNE.speckSize * nozzle));
    fluidGL.setSpecks({ n, life: JET_TUNE.speckLife, size, tint: look.tint, rest: look.rest, halo: look.halo });
  }

  /**
   * The copies and the returns of strokes that fall due by the Jets' clock are laid now (a few a step: stroke-round.js). Not those whose time
   * turns round, once the jets of such copies catch: what the hand has blown into the fluid is caught there too, by the same film.
   */
  const echoes = (dt) => strokeRound.feed(loop.jetClock, (s) => { if (!(s.back && loop.turnCatches)) fluidGL.queueSplat(s); }, dt);

  /** All that streams in over the next `dt` seconds, and the clock on by as much. */
  function run(dt) {
    // (the Ripples: the loop's clock goes on, and that is all. Nothing is laid in the fluid.)
    // (the Waves have the Jets' clock and no other: their field forms on the card, and its film goes round by this)
    if (isFields()) { if (isJetsOn() && !loop.wavesHeld) loop.jetClock += dt; return; }
    if (isWaves()) { if (isJetsOn()) { loop.jetClock += dt; if (!loop.wavesHeld) stepWaves(loop.jetSet, dt); } return; }
    if (isClocksOverlay()) {
      if (loop.fluidDomain && loop.fluidDomain.tc) { echoes(dt); loop.jetClock += dt; }
      return;
    }
    feedSpecks();
    if (!isJetsOn()) return;
    perf.startSpan(span);
    try {
      // As with the pencil itself, lay a copy at the start of the step.
      echoes(dt);
      loop.jetClock += dt;
      easeJets(loop.jetSet, dt);
      const onLight = !!(deps.isDark && !deps.isDark());
      JET_TUNE.hot = onLight ? 0 : JET_HOT;            // (white ink would be the colour of a light ground)
      JET_TUNE.sparkDay = onLight ? 1 : 0;             // (and so would a white spark: there it is its jet's colour, deep)
      sparkOffIn.hasTier = !!deps.getTier; sparkOffIn.tier = deps.getTier ? deps.getTier() : undefined;
      JET_TUNE.sparkOff = sparkOff(devLoop, sparkOffIn);
      // (a jet that catches lays nothing, and what it does to the fluid is on film: fluid-turn-gl.js. A site that copies reach
      // from both ways of time lays what the forward ones bring. The first packets are the jets', in their order: jets.js)
      const mute = loop.turnCatches ? loop.turnBack : null;
      const packets = jetPackets(loop.jetSet, loop.jetClock, dt, styledJets() ? loop.styleOverrides.speed : undefined, !!mute);
      for (let i = 0; i < packets.length; i++) if (!(mute && mute[i])) fluidGL.queueSplat(packets[i]);
    } finally {
      perf.endSpan(span, NOOP_GPU);
    }
  }

  function seedBurst(count) {
    const { fluidDomain } = loop;
    if (!fluidDomain) return;
    const disc = deps.getDisc();
    const pv = disc.paintView();
    const domR = fluidDomain.kind === 'H' && fluidDomain.rMaxP > 0.05 && fluidDomain.rMaxP < 0.45
      ? Math.max(0.036, Math.min(fluidDomain.splatRadius, 0.165 * fluidDomain.rMaxP))
      : fluidDomain.splatRadius;
    const splats = starterSplats(fluidDomain, count, {
      radius: Math.min(domR, (1.15 * pv.targetPx) / Math.max(1, pv.originScale)),
    });
    if (typeof fluidGL.burst === 'function') fluidGL.burst(splats);
    else for (const s of splats) fluidGL.queueSplat(s);
    loop.brushPending = true;
  }

  /** Specks telemetry: GL state, screen coords, lattice seats, and cross-slider drift. */
  function specksState(prev = null) {
    const look = typeof fluidGL.setSpecks === 'function' ? fluidGL.setSpecks() : null;
    const at = typeof fluidGL.readSpecks === 'function' ? fluidGL.readSpecks() : [];
    const d = loop.fluidDomain, m = deps.getModel();
    const placed = d && m && at.length ? (d.kind === 'H' ? placesOnH(m, d, at, prev) : d.kind === 'E' ? placesOnE(d, at, prev) : null) : null;
    const { pic = null, seat = null, off = null, told } = placed || {};
    const state = { look, at, pic, seat, off, kind: d ? d.kind : null, grid: d && d.kind === 'H' ? { walls: (d.walls || []).length, c: d.domCenter || [0, 0], h: d.domHalf || [d.rBox || 0.96, d.rBox || 0.96] } : null };
    if (told) stood.set(state, told);
    return state;
  }

  return { run, echoes, seedBurst, specksState };
}
