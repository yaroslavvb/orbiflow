// page-draw3.js — a frame of the Surface: the figure is posed as the page has it now, and the stage draws it; or the
// stage takes a step of its own, for what moves there by itself. A figure on its way from one layout to another (a cut,
// a join) goes on by stepPhase, before the frame is drawn.

import { perf } from './perf.js';
import { pose } from './figure.js';
import { capOf } from './figure-cut.js';
import { mix, retarget } from './figure-layout.js';
import { keyOf } from './tree.js';
import { cross3, dot3, norm3 } from './gl-math.js';
import { eyeTo } from './ink-side.js';
import { firstEye } from './printed-shapes.js';
import { HOME_EYE } from './round-plate.js';

const NOOP_GPU = () => {};

export function createPageDraw3({
  page, stage, still, RGB, spans, ensureLayoutFresh, viewOf, cutNo, getDrawing, isDrawingComing = () => false, isModel = () => false, shown3, touch, landed = () => {}, pageFidelity,
  inkPlaces = () => null, closedShape = () => null,
}) {
  const { spanGl3Pose } = spans;
  const spanGl3Draw = perf.registerStage('gl3.draw');
  let draw3First = true;

  function setDraw3First(v) { draw3First = !!v; }

  function stepPhase(t, phases) {
    const ph = phases[0];
    let phaseAt = page.figure.phaseAt;
    if (!phaseAt) { phaseAt = t; page.figure.phaseAt = t; }
    const u = still || ph.seconds <= 0 ? 1 : Math.min(1, (t - phaseAt) / (1000 * ph.seconds)), e = u * u * (3 - 2 * u);
    page.figure.now3 = mix(ph.from, ph.to, e);
    if (u >= 1) {
      phases.shift();
      page.figure.phaseAt = 0;
      if (!phases.length) {
        page.figure.layoutStale = false;
        const nextL = retarget(ph.to, viewOf());
        page.figure.L = nextL;
        page.figure.now3 = nextL;
        touch();
        landed();
      }
    }
    page.pane.dirty3 = true;
  }

  // The loop about two chosen features: the plane it goes round in, how far, and the cap where that one is still.
  function loopCapOf(sel, now3, view, P) {
    const eyeAt = stage.eye ? stage.eye() : null;
    page.figure.eyeAt = eyeAt;
    const ka = keyOf(sel[0]), kb = keyOf(sel[1]), cap = capOf(now3, view, ka, kb, eyeAt), p = cap && P.byId[cap.piece];
    if (!p) return null;
    const a = p.ends.find((e) => e.key === ka).dir, b = p.ends.find((e) => e.key === kb).dir;
    let n = cross3(a, b);
    if (Math.hypot(n[0], n[1], n[2]) < 0.06) n = cross3(a, cap.u);
    return { piece: p.id, a, b, n: norm3(n), total: Math.acos(Math.max(-1, Math.min(1, dot3(a, b)))), cap: cap.still ? [cap.u[0], cap.u[1], cap.u[2], cap.alpha] : null };
  }

  function draw3(now, pace = null) {
    ensureLayoutFresh();
    perf.startSpan(spanGl3Pose);
    try {
      // (guest: the figure as Unfold has it come together, where it was cut: unfold-gather.js)
      const guest = page.figure.guestFigure, view = guest ? guest.view : viewOf(), now3 = guest ? guest.layout : page.figure.now3, P = pose(now3, view), sel = guest ? [] : page.choice.sel, selected = new Set(sel.map(keyOf));
      const active = page.choice.active;
      if (active !== null) selected.add('c' + active);
      const loopCap = sel.length === 2 ? loopCapOf(sel, now3, view, P) : null;
      const F = page.view.feats, FA = page.view.featAt, decomposing = page.layout.decomposing;
      stage.setCuff(decomposing, still || !page.figure.cuffSet); page.figure.cuffSet = true;
      stage.setPose(P, { color: (f) => RGB[f % RGB.length], name: (f) => (decomposing && F[f] ? F[f].name : ''), order: (f) => (F[f] ? F[f].order : 0), port: (key) => { const x = FA.get(key); return x ? { name: decomposing ? x.name : '', color: RGB[x.i % RGB.length], order: x.order } : null; }, twisting: page.hand.twisting, selected, loop: loopCap, cutNo: (id) => (decomposing ? cutNo(id) : ''), cutSide: (c) => (now3.cuts[c] ? now3.cuts[c].a : -1), guest: !!page.figure.guestFrame }, { defer: true });
      // (other: another drawing of the whole surface is in front, in place of the figure: page-surface-views.js)
      const guestFrame = page.figure.guestFrame, other = getDrawing ? getDrawing() : null;
      if (other && other.pose) stage.setPose(other.pose, null, { defer: true });
      if (other && other.pose && !guestFrame) stage.frame(other.pose.centre, other.pose.radius, draw3First || other.anew, { defer: true });
      else if (guestFrame) stage.frame(guestFrame.c, guestFrame.r, true, { defer: true, cut: true });
      else stage.frame(P.centre, P.radius, draw3First || !!(other && other.anew), { defer: true });
      draw3First = false;
    } finally {
      perf.endSpan(spanGl3Pose, NOOP_GPU);
    }
    perf.startSpan(spanGl3Draw);
    try {
      stage.render(now, pace);
    } finally {
      perf.endSpan(spanGl3Draw, NOOP_GPU);
    }
  }

  // stoodFor, stoodIn: the surface and the print that the eye's home was last asked for (MODEL: another drawing of it was in front);  seen: the surface whose figure was in sight in the turn before
  const MODEL = 'another drawing';
  let stoodFor = null, stoodIn = null, seen = null;
  /**
   * A figure opens to its own first eye (printed-shapes.js), but on the side that its ink is on, and stands round to it where another print of it is put on, if no hand has turned it. It is asked as the figure comes into sight and in another print, and no more: neither a slider nor a stroke of
   * the pencil is to turn it. Where it shows its ink as it stands, it stays (eyeTo). So it does where the scissors have it bare, beside the Pattern in its two colours or by itself as 22 and 3×: he has not taken its print off, and it is there again
   * after them. (The shape that they cut shows its ink from wherever the whole one does: of all of them, Wed 30 Dec 2026, a tenth of what one sees at the least.) Another drawing of the surface is another thing in its place, and has the usual home.
   */
  function standToInk() {
    const m = page.view.m, mode = page.print.torusMode, model = !mode && isModel(), kind = mode === 'paint' ? page.print.kind : model ? MODEL : '';
    if (stoodFor === m && (stoodIn === kind || mode === 'beside' || (!mode && !model))) return;
    const known = inkPlaces(), ink = mode === 'paint' && known, shape = closedShape();
    // (not known yet, or the figure has the print of before on it still, or Unfold or Zip it up is open, which begins and ends where the figure stands, in a print of its own)
    if (known === undefined || shape === undefined || (ink && !shape)) return;
    const now = stoodFor === m ? stage.home : null, soft = seen === m && !model && stoodIn !== MODEL, first = model ? null : firstEye(m);
    stoodFor = m; stoodIn = kind;
    stage.homeAt?.((ink && eyeTo(shape, ink, first ?? HOME_EYE, now, HOME_EYE)) || first, soft);
  }

  function renderSurface(ctx) {
    if (!page.view.m || !shown3()) { seen = stoodIn = null; return; }
    // (under Unfold's opaque sheet the figure is not worked out anew, and waits, stale, until it is seen again; the
    // stage has its turn all the same, for the eye: a hand on the sheet turns the stage's camera. So too while the next
    // surface's figure is being made, or another drawing of this one: the stage has the one before; where that was never drawn, the canvas keeps its picture)
    const coming = page.print.torusMode === 'coming' || isDrawingComing(), veiled3 = !!page.figure.guestOpaque3 || coming;
    if (!coming) standToInk();
    // (whether this turn made a picture is the stage's to say, and it says so of each one that it draws: page-stage.js, onChange.
    // Until Wed 23 Dec 2026 every turn was told as one here. Under a hand that holds the figure still nothing is drawn, and the look
    // that the meter then took found the canvas empty, for its last picture had gone to the screen, where it still stood)
    if (page.pane.dirty3 && !veiled3) { page.pane.dirty3 = page.pane.undrawn3 = false; draw3(ctx.t, ctx.pace); seen = page.view.m; }
    else if (!(coming && page.pane.undrawn3) && stage.loopState(ctx.t).wantTick) {
      perf.startSpan(spanGl3Draw);
      try {
        stage.tick(ctx.t, ctx.pace);
      } finally {
        perf.endSpan(spanGl3Draw, NOOP_GPU);
      }
    }
    if (!pageFidelity.getLastGlRendererSeen()) pageFidelity.syncLateGlDevice();
  }

  return { setDraw3First, stepPhase, renderSurface };
}
