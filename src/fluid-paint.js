// fluid-paint.js — the pencil on the Fluid, the Jets and the Clocks: the strokes of each pointer as disc.js tells of them,
// their ink (a wheel of hues, the picture's own colour where a stroke of the Jets begins, the colour of a clock), the sparks
// they throw and the shine they leave, a hand that rests while the picture moves under it, and a tap's splash.

import { picToDomMatrix, picToDomBefore, strokeSplats, strokeEchoes } from './fluid-domain.js';
import { SPARK_EMITTERS } from './fluid-gl.js';
import { strokePeriod, BRUSH_SLOTS } from './stroke-round.js';
import { tcRecolour } from './jets.js';
import { untwistRgb } from './color-sym.js';
import { fromDisc, inv, apply, unitPt, dist } from './hyp.js';
import { readRealNow } from './perf.js';
import { flag } from './flags.js';
import { speedAfter, swipeGain } from './swipe-force.js';
import { PICK, canPick, pickBegin, pickRead, pickDrop, inkFor, isDim, sparkTint } from './paint-pick.js';
import { brushSparksOff } from './plan-fluid-loop.js';

/**
 * The pencil in the Jets paints narrower than in the Fluid print: 0.7 of that brush (his note of Sun 6 Dec 2026,
 * 07:08, on 4∗2: "when I edit the jets, the splotches I give are too large. Make them smaller, like maybe, maybe
 * make them, uh, thirty percent smaller").
 */
export const JETS_PEN = 0.7;
/**
 * The Jets' pencil, beside its width (JETS_PEN): `ink`, how wide its ink is laid, as a part of the reach of its
 * push (a jet's ink is narrower than its nozzle, which is what gives it an edge); `reach`, the reach of the push,
 * as a part of what it is; `push`, how hard, likewise. All 1: the pencil as he has it. Its size is his, three
 * times over: "make them, uh, thirty percent smaller" (6 Dec), "way too thick" on a phone (7 Dec), "a tiny, tiny
 * thing" zoomed out (8 Dec), and the checks of those notes hold it.
 *
 * His note of Fri 11 Dec 2026, 23:05: "the drawing turbulence are kind of diffuse. I want to have it behave more
 * like the jets ... sharper edges ... instead of having a flow go from the thing, so maybe it should follow the
 * tip a little bit." That asks for an edge, not for another size. An edge at this size needs another profile of
 * ink in the engine's shaders (five of them lay ink: a splat with a push is laid soft, one without is laid hard
 * and slowly), which is not written. What can be had with what there is: the ink laid narrower than the push.
 * Stills of one stroke on ×× (ink 1, 0.5 and 0.4; reach 1, 0.75 and 0.6) show the ink half as wide with an
 * edge, a ribbon a second later where the pencil as it is leaves a wash; and it is half the size he approved.
 * So it is not the pencil: it is an option of the address, `opt=pen.ink:0.5`, for him to try and say.
 */
export const JETS_PEN_LOOK = Object.freeze({ ink: 1, reach: 1, push: 1 });
/**
 * The least the pencil's ink is wide on the screen (its radius, CSS px) where it is laid narrower than the push,
 * and never wider than the push: zoomed out on the iPad, or on a phone's wallpaper, the tile bounds the pencil
 * at under 5 px, and half of that is what his note of Tue 8 Dec 2026 called tiny.
 */
export const JETS_PEN_LEAST_PX = 3;

const DARK_FLUID_INK = [0.04, 0.05, 0.09];

function hsvToRgb(h, s, v) {
  const x = (((h % 1) + 1) % 1) * 6, i = Math.floor(x), f = x - i;
  const p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
  return i === 0 ? [v, t, p] : i === 1 ? [q, v, p] : i === 2 ? [p, v, t] : i === 3 ? [p, q, v] : i === 4 ? [t, p, v] : [v, p, q];
}

/** Whether `xy` is a place of the picture, in CSS px. */
const isPlace = (xy) => Array.isArray(xy) && Number.isFinite(xy[0]) && Number.isFinite(xy[1]);

/** Map a point from a prior frame's picture coordinates (`prevPt` under `prevPic`) into the current picture (`curPic`). */
function mapHeldPrevPt(m, domain, prevPt, prevPic, curPic) {
  if (!m || !domain || !prevPt || !prevPic || !curPic || prevPic.kind !== curPic.kind) return null;
  const before = picToDomBefore(curPic, prevPic, domain);
  if (!before) return null;
  if (curPic.kind === 'H') {
    const pPrev = prevPt.p || (prevPt.z ? fromDisc(prevPt.z[0], prevPt.z[1]) : null);
    if (!pPrev) return null;
    const q = apply(before.M, pPrev);
    const pNow = unitPt(apply(inv(curPic.M), q));
    if (!pNow || !pNow.every(Number.isFinite) || !(pNow[2] >= 1) || pNow[2] > 1e4) return null;
    const k = 1 / (1 + pNow[2]);
    return { p: pNow, z: [pNow[0] * k, pNow[1] * k] };
  }
  if (curPic.kind === 'E') {
    const pPrev = prevPt.p || (prevPt.z ? [prevPt.z[0], prevPt.z[1], 1] : null);
    if (!pPrev) return null;
    const w = apply(before.Vi, pPrev);
    const pNow = apply(m.st.view, w);
    if (!pNow || !Number.isFinite(pNow[0]) || !Number.isFinite(pNow[1])) return null;
    return { p: [pNow[0], pNow[1], 1], z: [pNow[0], pNow[1]] };
  }
  if (curPic.kind === 'S') {
    const pPrev = prevPt.p;
    if (!pPrev || pPrev.length < 3) return null;
    const A = curPic.view, B = before.view;
    if (!A || !B) return null;
    const q0 = B[0] * pPrev[0] + B[3] * pPrev[1] + B[6] * pPrev[2];
    const q1 = B[1] * pPrev[0] + B[4] * pPrev[1] + B[7] * pPrev[2];
    const q2 = B[2] * pPrev[0] + B[5] * pPrev[1] + B[8] * pPrev[2];
    const r0 = A[0] * q0 + A[1] * q1 + A[2] * q2;
    const r1 = A[3] * q0 + A[4] * q1 + A[5] * q2;
    const r2 = A[6] * q0 + A[7] * q1 + A[8] * q2;
    const len = Math.hypot(r0, r1, r2);
    if (!(len > 1e-9)) return null;
    const pNow = [r0 / len, r1 / len, r2 / len];
    return { p: pNow, z: [pNow[0], pNow[1]] };
  }
  return null;
}

function paintPtDist(kind, a, b) {
  if (!a || !b || !a.p || !b.p) return 0;
  if (kind === 'H') return dist(a.p, b.p);
  if (kind === 'S') return Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]);
  return Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1]);
}

/** Where a tap's splash at `pt` is thrown to: some pixels inwards on the screen, or where that is no place, a little way on the surface. */
function splashEnd(kind, disc, pv, pt, screenXY) {
  if (isPlace(screenXY)) {
    const dxPx = screenXY[0] >= pv.W / 2 ? -10 : 10;
    const dyPx = screenXY[1] >= pv.H / 2 ? -10 : 10;
    const at = disc.toPoint(screenXY[0] + dxPx, screenXY[1] + dyPx) || disc.toPoint(screenXY[0] - dxPx, screenXY[1] - dyPx);
    if (at) return at;
  }
  if (kind === 'H') {
    const r2 = pt.z[0] * pt.z[0] + pt.z[1] * pt.z[1];
    const step = 0.045 * Math.max(0.15, 1 - r2);
    const dx = pt.z[0] >= 0 ? -step : step, dy = pt.z[1] >= 0 ? -step : step;
    const z2 = [pt.z[0] + dx, pt.z[1] + dy];
    return { z: z2, p: fromDisc(z2[0], z2[1]) };
  }
  if (kind === 'S') {
    const u = pt.z[0], v = pt.z[1], step = 0.06;
    const u2 = u + (u >= 0 ? -step : step), v2 = v + (v >= 0 ? -step : step);
    const r2 = u2 * u2 + v2 * v2, k = r2 > 1 ? 1 / Math.sqrt(r2) : 1;
    const nu = u2 * k, nv = v2 * k;
    return { z: [nu, nv], p: [nu, nv, Math.sqrt(Math.max(0, 1 - nu * nu - nv * nv))] };
  }
  return { z: [pt.z[0] + 0.08, pt.z[1] + 0.06], p: [pt.p[0] + 0.08, pt.p[1] + 0.06, 1] };
}

/**
 * The pencil of one loop. `loop` is the loop's record (fluid-loop-state.js), `ask` its questions, `settings` what the print
 * is set to (fluid-settings.js), `strokeRound` the strokes that come again (stroke-round.js), `ensureFluidDomain` the piece
 * of surface made for the picture as it stands (fluid-loop-domain.js), and `devLoop` the device as the plan's levers are handed it.
 */
export function createFluidPaint({ deps, loop, ask, settings, strokeRound, fluidGL, devLoop, reqFrame, ensureFluidDomain }) {
  const { inkMode, styledJets, isJetsOn, isClocksOverlay, usesFluidLayer } = ask;

  // For each pointer that is down: the ink of its stroke, how far it has moved since the last frame, and where it holds.
  const paintHue = new Map(), pendingPaintMoves = new Map(), heldPaint = new Map();
  let nextPaintHue = 0.08, strokeNo = 0;
  // (what the page is told of the strokes laid, of the colours taken from the picture and of the sparks: paintedState)
  let paintStrokeCount = 0, paintSplatCount = 0, paintRadius = 0, paintInkRadius = 0, paintForce = 1, paintSpeed = null, paintLast = null;
  let pickCount = 0, pickSeen = null, pickInk = null, pickLate = 0;
  let paintSpark = null, paintSparked = 0;

  /** Whether ink can be laid on the model `m` now. */
  const takesInk = (m) => !!m && usesFluidLayer() && inkMode() === 'draw' && fluidGL.isActive();
  // (the Jets' pencil is the Clocks' too)
  const jetsPen = () => deps.getPrintKind() === 'jets' || deps.getPrintKind() === 'clocks';
  const penOf = (push = 1) => {
    if (!jetsPen()) return { radiusScale: 1, forceScale: push };
    const { PEN } = settings;
    return { radiusScale: JETS_PEN * PEN.reach, forceScale: push * PEN.push * settings.brushKick(), inkScale: PEN.ink < 1 ? PEN.ink : flag('pen.ink'), inkLeastPx: JETS_PEN_LEAST_PX };
  };

  // ---- the shine a stroke leaves on the picture for a moment

  const paintShines = new Map();
  let shineListDirty = false;
  const discSize = () => {
    const r = deps.getDisc && deps.getDisc()?.rect();
    return { W: r && r.width > 0 ? r.width : 1, H: r && r.height > 0 ? r.height : 1 };
  };
  const syncPaintShine = (now) => {
    if (typeof fluidGL.setPaintShine !== 'function' || (paintShines.size === 0 && !shineListDirty)) return;
    const out = [], { W, H } = discSize();
    for (const [pid, s] of paintShines) {
      const age = (now - s.t) * 0.001, strength = s.strength * Math.exp(-age / 0.16);
      if (!(age >= 0 && age <= 0.45) || !(s.lx >= 0 && s.lx <= W && s.ly >= 0 && s.ly <= H) || strength < 0.04) {
        paintShines.delete(pid);
      } else {
        out.push({ u: s.lx / W, v: 1 - s.ly / H, radUv: s.radUv, strength, r: s.rgb[0], g: s.rgb[1], b: s.rgb[2] });
      }
    }
    shineListDirty = out.length > 0;
    fluidGL.setPaintShine(out);
  };
  const notePaintShine = (pid, lx, ly, rgb, isTap = false) => {
    if (!Array.isArray(rgb) || !Number.isFinite(lx) || !Number.isFinite(ly)) return;
    const { W, H } = discSize();
    paintShines.set(pid, { lx, ly, rgb, radUv: Math.max(0.025, Math.min(0.085, 22 / Math.max(120, Math.min(W, H)))), strength: isTap ? 1.25 : 1.05, t: readRealNow() });
    shineListDirty = true;
  };
  // (dark ink has no shine, but where it is a colour of the picture's in the Fluid)
  const shines = (entry) => !(entry && entry.dark && (styledJets() || !entry.ink));

  // ---- the ink of a stroke

  function fluidStrokeRgb(entry, advance = false) {
    if (entry && entry.ink) return entry.ink;
    if (entry && entry.dark) return styledJets() && deps.isDark?.() ? [0, 0, 0] : DARK_FLUID_INK;
    let hue = entry ? entry.hue : nextPaintHue;
    if (advance) {
      hue = (hue + 0.008) % 1;
      if (entry) entry.hue = hue;
    }
    return hsvToRgb(hue, 0.88, 0.95);
  }

  /** The next hue of the wheel for the stroke that begins under this pointer. */
  function inkFromWheel(pointerId) {
    nextPaintHue = (nextPaintHue + 0.19) % 1;
    paintHue.set(pointerId, { dark: false, hue: nextPaintHue });
  }

  /** Over the Clocks, the colour of the scroll that the stroke begins on. */
  function inkFromClocks(pointerId, localXY) {
    if (deps.getModel()) {
      const dom = ensureFluidDomain(true);
      if (dom && !fluidGL.isActive()) settings.activateClocksGL(dom, false, null);
    }
    const near = isPlace(localXY) && typeof deps.getClocksView === 'function' ? deps.getClocksView()?.nearestAt?.(localXY[0], localXY[1]) : null;
    if (near && Array.isArray(near.rgb)) {
      paintHue.set(pointerId, { dark: false, hue: nextPaintHue, ink: near.rgb });
      paintLast = near.rgb;
      pickSeen = near.rgb;
      pickInk = near.rgb;
      pickCount++;
      notePaintShine(pointerId, localXY[0], localXY[1], near.rgb, false);
    } else inkFromWheel(pointerId);
  }

  function clearPickEntry(entry) {
    const p = entry && entry.pick;
    if (!p) return null;
    entry.pick = null;
    if (p.timer) clearTimeout(p.timer);
    if (p.ticket) { pickDrop(fluidGL.gl, p.ticket); p.ticket = null; }
    return p;
  }

  // Sample initial Jets stroke color under pointer without blocking render frames (paint-pick.js).
  function pickAsk(pointerId, entry, localXY) {
    if (deps.getPrintKind() !== 'jets' || !entry || !canPick(fluidGL.gl)) return;
    if (!isPlace(localXY)) return;
    const pick = { x: localXY[0], y: localXY[1], t: readRealNow(), ticket: null, held: null, end: null, timer: 0 };
    entry.pick = pick;
    if (typeof setTimeout === 'function') pick.timer = setTimeout(() => { if (entry.pick === pick) pickDone(pointerId, entry, null); }, PICK.wait + 40);
    reqFrame('fluid-pick');
  }

  function pickDone(pointerId, entry, rgb) {
    const p = clearPickEntry(entry);
    if (!p) return;
    if (rgb) {
      entry.ink = inkFor(rgb, deps.isDark());
      entry.dark = isDim(entry.ink);
      pickCount++; pickSeen = rgb; pickInk = entry.ink;
    } else pickLate++;
    if (p.held) applyPaintSegment(p.held.fromPt, p.held.toPt, pointerId, p.held.push);
    if (p.end) {
      if (paintHue.get(pointerId) === entry) paintHue.delete(pointerId);
      if (p.end.pt) splashAt(entry, pointerId, p.end.pt, p.end.screenXY);
    }
    reqFrame('fluid-paint');
  }

  /**
   * Once a frame before its strokes are laid (after = false): the answers that have come. Once after it is drawn
   * (after = true; W, H the picture's size): the squares not asked for yet are asked out of that frame.
   */
  function pickStep(after, W = 0, H = 0) {
    if (paintHue.size === 0) return;
    const gl = fluidGL.gl, now = readRealNow();
    let waiting = false;
    for (const [pid, entry] of paintHue) {
      const p = entry.pick;
      if (!p) continue;
      let rgb;                                  // (undefined: not known yet)
      if (!gl) rgb = null;
      else if (p.ticket) { rgb = pickRead(gl, p.ticket); if (rgb !== undefined) p.ticket = null; }
      else if (after) { p.ticket = pickBegin(gl, p.x, p.y, W, H, PICK, typeof fluidGL.getSceneTex === 'function' ? fluidGL.getSceneTex() : null); if (!p.ticket) rgb = null; }
      if (rgb === undefined && now - p.t > PICK.wait) rgb = null;
      if (rgb === undefined) waiting = true; else pickDone(pid, entry, rgb);
    }
    if (waiting) reqFrame('fluid-pick');
  }

  // ---- what is laid in the fluid

  // Attach directional/radial sparkles to interactive user brush strokes in both Fluid and Jets Draw modes
  // (Hi-Q 2026-12-05 15:35). Respects Tier-2 sparkOff and uses the last 4 emitter slots reserved from Jets.
  const brushIn = { hasTier: false, tier: undefined };
  function attachBrushSparks(splats, rgb, entry, pointerId, isTap) {
    paintSpark = null;
    if (!splats || !splats.length || (entry && entry.dark)) return;
    brushIn.hasTier = !!deps.getTier; brushIn.tier = deps.getTier ? deps.getTier() : undefined;
    if (brushSparksOff(devLoop, brushIn)) return;
    const onLight = !!(deps.isDark && !deps.isDark());
    const w = 0.72;
    // (a stroke whose ink was taken from the picture throws sparks as bright as that ink: paint-pick.js, sparkTint)
    const tint = entry && entry.ink ? sparkTint(entry.ink, !onLight) : onLight
      ? [rgb[0] * 0.75, rgb[1] * 0.75, rgb[2] * 0.75]
      : [rgb[0] + (1 - rgb[0]) * w, rgb[1] + (1 - rgb[1]) * w, rgb[2] + (1 - rgb[2]) * w];
    const slot0 = Math.max(0, SPARK_EMITTERS - BRUSH_SLOTS);
    const slot = Math.max(0, SPARK_EMITTERS - BRUSH_SLOTS + (Math.abs(pointerId | 0) & (BRUSH_SLOTS - 1)));
    const pk = splats[splats.length - 1];
    if (!pk || pk.kind === 'S') return;
    const colorSym = loop.fluidDomain && loop.fluidDomain.colorSym;
    // (a colour symmetry: the sparks are kept as the fluid's home triangle shows them, as the stroke's ink is)
    const laid = pk.symPerm && colorSym && colorSym.basis ? untwistRgb(tint, pk.symPerm, colorSym.basis) : tint;
    let spd = 0;
    if (pk.kind === 'E' && pk.v) spd = Math.hypot(pk.v[0], pk.v[1]);
    else if (pk.kind === 'H' && pk.copies && pk.copies[0] && pk.copies[0].v) {
      spd = Math.hypot(pk.copies[0].v[0], pk.copies[0].v[1]);
    }
    const r = pk.radius || (loop.fluidDomain && loop.fluidDomain.splatRadius) || 0.12;
    const count = isTap ? 5 : Math.max(2, Math.min(6, Math.round(1.1 + splats.length * 0.65 + spd * 0.3)));
    pk.sparks = count;
    paintSparked += count;
    pk.sparkFrom = slot;
    pk.sparkTint = laid;
    // (a copy in another colour throws its sparks from another of the pencil's emitters: stroke-round.js)
    strokeRound.hand(slot - slot0, laid, loop.jetClock);
    paintSpark = tint;
    pk.sparkSize = Math.max(0.006, Math.min(0.024, 0.20 * r));
    if (isTap) {
      pk.sparkRadial = 1;
      pk.sparkRho = 0.38 * r;
      pk.sparkKick = Math.min(1.1, 4.5 * r);
      pk.sparkSpread = Math.PI;
    } else {
      pk.sparkRho = 0.55 * r;
      pk.sparkKick = Math.min(3.4, 0.38 * spd + 3.0 * r);
      pk.sparkSpread = 0.65;
    }
  }

  // "Time + Color", the pencil. His note of Fri 11 Dec 2026, 18:31: "When I have a time offset ... if there's a half
  // delay in the mirror, when I draw in one place, the stroke appears with a half cycle delay on another place."
  // The fluid's piece holds one copy of the surface for each kind of copy the assignment tells apart, and the law
  // of the film is that a symmetry carries the picture into the picture a part of the period later. A stroke is
  // laid where the pencil is. So that the film goes on having the law, the stroke is laid again in the copies of
  // every other kind, each time as the symmetry carries it, as many parts of the period later as that symmetry
  // costs. No solver: the copies are the assignment's own (tcMoves), and the wait is its own offset.
  // Where the assignment has colours, a copy is in the colour its symmetry gives: the stroke's ink with its hue
  // turned as far as the colour it is nearest to is moved on (tcRecolour); at once where the symmetry costs no time.
  // (He spoke at 4∗2 with six colours and half a period on the mirror: both.)
  //
  // Where the assignment has offsets in time the stroke comes round: it and its copies are laid again every period
  // (his note of that evening, 23:07: "the thing repeats exactly once. Is it possible to have ... periodic
  // animation? Like, how it continues repeating"), and a copy throws its sparks as the stroke did, in its own
  // colour (23:15: "when the time delayed copy appears, it's without sparkles"). What waits, what goes round, how
  // many at most and which emitter a copy's sparks fly from: stroke-round.js. A change of the fluid's piece (the
  // surface, a slider, the assignment) or a new start of its clock lets them all go.
  // The time a stroke is laid at, for its copies that run backwards. A symmetry that turns time round carries what is
  // laid at t into its offset less t, by the clock of the picture the copies stand in: the Jets' own under the Jets,
  // and over the Clocks the scrolls', which began with the page where the Jets' clock begins with the first stroke.
  // Told by the Jets' clock there, a copy came at a time its scroll did not show: off by twice what lies between the
  // two clocks. (A copy that runs on waits its own part of the period by either, and what waits is counted from now.)
  const echoNow = () => {
    if (!isClocksOverlay()) return loop.jetClock;
    const view = typeof deps.getClocksView === 'function' ? deps.getClocksView() : null;
    const t = view && typeof view.time === 'function' ? view.time() : NaN;
    return Number.isFinite(t) ? t : loop.jetClock;
  };
  function echoBrushSplats(splats, stroke) {
    if (!(isJetsOn() || isClocksOverlay()) || !loop.fluidDomain || !loop.fluidDomain.tc) return;
    const tc = loop.fluidDomain.tc;
    let plan;
    try { plan = strokeEchoes(loop.fluidDomain, splats, echoNow()); } catch { plan = null; }
    if (!plan) return;
    const was = strokeRound.cycle;
    strokeRound.add(splats, plan, loop.jetClock, strokePeriod(tc), stroke, (rgb, perm) => tcRecolour(tc.n, rgb, perm));
    if (strokeRound.cycle !== was) settings.tuneForRound();
  }

  function emitBrushSplats(splats, rgb, entry, pointerId, isTap) {
    attachBrushSparks(splats, rgb, entry, pointerId, isTap);
    for (const s of splats) fluidGL.queueSplat(s);
    if (splats.length) {
      loop.brushPending = true;
      if (isClocksOverlay()) { loop.hasOverlayInk = true; reqFrame('fluid-paint'); }
    }
    paintSplatCount += splats.length;
    // (the pieces of one stroke of the hand have one number: a stroke is let go whole, stroke-round.js)
    const stroke = entry ? entry.stroke || (entry.stroke = ++strokeNo) : ++strokeNo;
    echoBrushSplats(splats, stroke);
  }

  function applyPaintSegment(fromPt, toPt, pointerId, push = 1) {
    const m = deps.getModel();
    if (!takesInk(m)) return;
    ensureFluidDomain(true);
    if (!loop.fluidDomain) return;
    let entry = paintHue.get(pointerId);
    if (!entry) { entry = { dark: false, hue: nextPaintHue }; paintHue.set(pointerId, entry); }
    if (entry.pick) {                           // (its colour is on its way: what it draws meanwhile is kept, as one piece)
      const h = entry.pick.held;
      if (h) { h.toPt = toPt; h.push = push; } else entry.pick.held = { fromPt, toPt, push };
      return;
    }
    const rgb = fluidStrokeRgb(entry, true);
    paintLast = rgb;
    const brush = { ...deps.getDisc().paintView(), ...penOf(push) };
    const splats = strokeSplats(m, loop.fluidDomain, fromPt, toPt, rgb, brush);
    if (splats.length) { const last = splats[splats.length - 1]; paintRadius = last.radius; paintInkRadius = last.dyeRadius || last.radius; paintForce = brush.forceScale; }
    emitBrushSplats(splats, rgb, entry, pointerId, false);
  }

  /** A tap's splash: a burst of the stroke's ink where the pencil came down. */
  function splashAt(entry, pointerId, pt, screenXY) {
    const m = deps.getModel();
    if (!takesInk(m)) return;
    ensureFluidDomain(true);
    if (!loop.fluidDomain) return;
    const rgb = fluidStrokeRgb(entry, false);
    paintLast = rgb;
    if (isPlace(screenXY) && shines(entry)) notePaintShine(pointerId, screenXY[0], screenXY[1], rgb, true);
    const disc = deps.getDisc();
    const pv = disc.paintView();
    const toPt = splashEnd(m.kind, disc, pv, pt, screenXY);
    const splats = strokeSplats(m, loop.fluidDomain, pt, toPt, rgb, { ...pv, radiusScale: 1.15 * (jetsPen() ? JETS_PEN : 1), forceScale: 1.25 * settings.brushKick(), maxSteps: 1 });
    if (splats.length) paintRadius = splats[splats.length - 1].radius;
    emitBrushSplats(splats, rgb, entry, pointerId, true);
    reqFrame('fluid-tap');
  }

  // ---- a frame's part of the strokes

  function pushOf(pointerId) {
    const h = heldPaint.get(pointerId);
    if (!h) return 1;
    const pv = deps.getDisc().paintView();
    paintSpeed = h.v;
    return swipeGain(h.v, Math.min(pv.W, pv.H));
  }

  function flushPaintMoves(onlyPointerId = undefined) {
    if (pendingPaintMoves.size === 0) return;
    if (onlyPointerId !== undefined) {
      const seg = pendingPaintMoves.get(onlyPointerId);
      if (!seg) return;
      pendingPaintMoves.delete(onlyPointerId);
      applyPaintSegment(seg.fromPt, seg.toPt, onlyPointerId, pushOf(onlyPointerId));
      return;
    }
    for (const [pid, seg] of pendingPaintMoves) {
      applyPaintSegment(seg.fromPt, seg.toPt, pid, pushOf(pid));
    }
    pendingPaintMoves.clear();
  }

  function stepHeldPaint(curPic) {
    if (heldPaint.size === 0 || !loop.fluidDomain) return;
    const m = deps.getModel();
    const disc = deps.getDisc ? deps.getDisc() : null;
    if (!takesInk(m) || !disc) return;
    const chart = deps.getChartKind();
    for (const [pid, h] of heldPaint) {
      const toPt = disc.toPoint(h.lx, h.ly);
      const resetHold = (tr = h.trailed) => { h.picPt = toPt; h.pic = curPic; h.domKey = loop.fluidDomainKey; h.chart = chart; h.trailed = tr; };
      if (!toPt || !h.picPt || !h.pic || h.domKey !== loop.fluidDomainKey || h.chart !== chart) { resetHold(h.trailed); continue; }
      const pend = pendingPaintMoves.get(pid);
      const fromPt = mapHeldPrevPt(m, loop.fluidDomain, h.picPt, h.pic, curPic);
      if (pend) {
        if (fromPt) pend.fromPt = fromPt;
        pend.toPt = toPt;
        resetHold(true);
      } else if (!fromPt) {
        resetHold(h.trailed);
      } else if (paintPtDist(m.kind, fromPt, toPt) > 1e-4) {
        applyPaintSegment(fromPt, toPt, pid);
        resetHold(true);
      }
    }
  }

  // ---- the strokes as disc.js tells of them

  function onPaintStart(at, pointerId, localXY, t) {
    // (a stroke of this pointer whose colour has not come yet will not wait for it behind a new one)
    const before = paintHue.get(pointerId);
    if (before && before.pick) pickDone(pointerId, before, null);
    pendingPaintMoves.delete(pointerId);
    paintStrokeCount++;
    if (isClocksOverlay() && inkMode() === 'draw') inkFromClocks(pointerId, localXY);
    else {
      const fresh = styledJets() && loop.styleOverrides.fresh;
      if (!fresh && paintStrokeCount % 5 === 0) paintHue.set(pointerId, { dark: true, hue: nextPaintHue });
      else inkFromWheel(pointerId);
      // (in the Jets the stroke's colour is the picture's, where it begins; the wheel's is kept for where none can be taken)
      if (!fresh) pickAsk(pointerId, paintHue.get(pointerId), localXY);
    }
    if (isPlace(localXY)) {
      const m = deps.getModel();
      if (usesFluidLayer() && m) ensureFluidDomain(true);
      const pic = loop.fluidDomain && m ? picToDomMatrix(m, loop.fluidDomain) : null;
      heldPaint.set(pointerId, {
        lx: localXY[0],
        ly: localXY[1],
        picPt: at || null,
        pic,
        domKey: loop.fluidDomainKey,
        chart: deps.getChartKind(),
        trailed: false,
        // (when the finger was last heard of, and its speed since: none is known until it moves)
        t: Number.isFinite(t) ? t : readRealNow(),
        v: null,
      });
    } else {
      heldPaint.delete(pointerId);
    }
  }

  function onPaintMove(fromPt, toPt, pointerId, localXY, t) {
    const m = deps.getModel();
    if (!takesInk(m)) return;
    const h = heldPaint.get(pointerId);
    if (h && isPlace(localXY)) {
      const tNow = Number.isFinite(t) ? t : readRealNow();
      h.v = speedAfter(h.v, Math.hypot(localXY[0] - h.lx, localXY[1] - h.ly), tNow - h.t);
      h.t = tNow;
      h.lx = localXY[0];
      h.ly = localXY[1];
      const entryNow = paintHue.get(pointerId);
      if (entryNow && shines(entryNow)) notePaintShine(pointerId, h.lx, h.ly, fluidStrokeRgb(entryNow, false), false);
    }
    if (flag('fluid.coalescePaint')) {
      const prev = pendingPaintMoves.get(pointerId);
      if (prev) prev.toPt = toPt;
      else pendingPaintMoves.set(pointerId, { fromPt, toPt });
      reqFrame('fluid-paint');
      return;
    }
    applyPaintSegment(fromPt, toPt, pointerId, pushOf(pointerId));
    if (h) {
      h.picPt = toPt;
      h.pic = loop.fluidDomain ? picToDomMatrix(m, loop.fluidDomain) : null;
      h.trailed = true;
    }
    reqFrame('fluid-paint');
  }

  function onPaintEnd(pointerId, wasTap, pt, unit, screenXY) {
    flushPaintMoves(pointerId);
    const held = heldPaint.get(pointerId);
    heldPaint.delete(pointerId);
    const entry = paintHue.get(pointerId);
    const m = deps.getModel();
    const tap = !!(wasTap && !(held && held.trailed) && pt && usesFluidLayer() && inkMode() === 'draw' && m);
    if (tap && deps.isDecomposing()) {
      const hit = deps.hitAt(pt.p, unit);
      if (hit) { clearPickEntry(entry); paintHue.delete(pointerId); deps.choose(deps.promote(hit)); return; }
    }
    // (a stroke whose colour is still on its way ends when it comes: what it kept is laid then, and a tap splashes then)
    if (entry && entry.pick) { entry.pick.end = tap ? { pt, screenXY } : {}; return; }
    paintHue.delete(pointerId);
    if (tap) splashAt(entry, pointerId, pt, screenXY);
  }

  return {
    onPaintStart, onPaintMove, onPaintEnd,
    pickStep, stepHeldPaint, flushPaintMoves, syncPaintShine,
    /** A pointer is down, or what it drew is still to be laid. */
    isDown: () => paintHue.size > 0 || pendingPaintMoves.size > 0 || heldPaint.size > 0,
    /** The same, but for a stroke that has only begun: a pointer that holds a place, or has moved. */
    isMoving: () => heldPaint.size > 0 || pendingPaintMoves.size > 0,
    /** Every stroke is let go as it is, and the colours on their way with it. */
    drop() {
      for (const e of paintHue.values()) clearPickEntry(e);
      paintHue.clear(); pendingPaintMoves.clear(); heldPaint.clear();
    },
    /** The time a stroke laid now is laid at, for its copies that run backwards. */
    echoNow,
    state: () => ({
      strokes: paintStrokeCount, splats: paintSplatCount, radius: paintRadius, inkRadius: paintInkRadius, force: paintForce, speed: paintSpeed,
      took: pickCount, seen: pickSeen ? pickSeen.slice() : null, ink: pickInk ? pickInk.slice() : null, late: pickLate,
      waiting: [...paintHue.values()].filter((e) => e.pick).length, last: paintLast ? Array.from(paintLast) : null,
      spark: paintSpark ? Array.from(paintSpark) : null,
      // (the sparks the hand's strokes have asked the engine for; their copies': orbiflow.fluid().echoes.sparked)
      sparked: paintSparked,
    }),
  };
}
