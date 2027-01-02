// fluid-display-child.js — the life of a zoom window (fluid-zoom-gl.js, fluid-hyp-zoom-gl.js, fluid-sphere-zoom-gl.js) in the
// frames that show it: made and warmed beside them, put where the picture looks, faded out, held while the print is paused.

import * as plan from './plan-fluid-render.js';

function fadeOutChildWindow(ctx, child, domain, syncOpts) {
  const active = child.syncWindow(domain, syncOpts);
  const tr = typeof child.didTransition === 'function' ? child.didTransition() : null;
  if (tr) ctx.pendingTransitions.push(tr);
  ctx.setVp(0, 0);
  return active;
}

/**
 * A step of the window's making, beside the frames of a running picture: one program begun or linked, or a picture or two made
 * (warmStep, fluid-zoom-runtime.js). `asked`: the picture wants the window now. (Without asyncCompile it is made at once.)
 * Under a film that is all there is to be seen, or is to be in a moment (fluid-gl-film.js, filmComes), it wants what shows that alone. What the window's own ink is laid and carried by comes behind it as for one that nobody asks for yet, and at once where a hand is about to
 * change the piece, by which the film goes: the scissors are on, or the assignment's card is open. Until Thu 31 Dec 2026 the window waited for all of it: five programs for one, which on a phone held his view of ∗442 for half a second after each release that had changed them.
 * Where the card has kept all of it from an earlier visit it takes next to nothing, and the window is made whole at once: so it is there a third of a second before the film is, with its own ink, as ever.
 */
function makeOn(ctx, z, asked) {
  if (z && !z.isWhole()) {
    if (!ctx.asyncCompile) z.pollReady();
    else if (!asked || !ctx.filmComes() || !z.takesFilm() || z.isMet()) z.warmStep(1, asked);
    else if (!z.warmForFilm()) z.warmStep(1, ctx.handNear('piece') || (ctx.handNear('sliders') && !ctx.slidesAwaited()));     // (what a slider is shown with goes first: fluid-gl-compile.js, bringSlides)
    // (a picture that it made was emptied through a viewport of its own size: the piece's next pass sets the viewport again)
    ctx.setVp(0, 0);
  }
  return z;
}

const childColdDeferS = { ready: false, zooming: false, activeMovingTouch: false, activePlayOrPaint: false, shut: false, renderCount: 0 };
function shouldDeferColdChild(ctx, existing, activePlayOrPaint, shut, zooming, activeMovingTouch) {
  const ready = !!(existing && (existing.isReady() || (!ctx.asyncCompile && existing.pollReady())));
  const s = childColdDeferS;
  s.ready = ready; s.zooming = zooming; s.activeMovingTouch = activeMovingTouch; s.activePlayOrPaint = activePlayOrPaint; s.shut = shut; s.renderCount = ctx.renderCount;
  return plan.childColdDefer(ctx.dev, s);
}

const childBackgroundCompileS = { existing: false, hasParallelCompile: false };
function startParallelBgChild(ctx, existing, ensureFn) {
  // (`existing`: whether the window is made; the plan asks no more of it)
  const s = childBackgroundCompileS;
  s.existing = !!existing; s.hasParallelCompile = ctx.hasParallelCompile;
  if (plan.childBackgroundCompile(ctx.dev, s)) makeOn(ctx, ensureFn(), true);
  else if (ctx.hasParallelCompile) makeOn(ctx, existing, true);
}

function syncReadyChildWindow(ctx, z, domain, opts) {
  if (!z || !z.isReady()) return false;
  const on = z.syncWindow(domain, opts);
  const tr = typeof z.didTransition === 'function' ? z.didTransition() : null;
  if (tr) ctx.pendingTransitions.push(tr);
  ctx.setVp(0, 0);
  return on;
}

function dropDisabledChild(ctx, existing, lowTier, tierR) {
  const prevBlend = typeof existing.blendWeight === 'function' ? existing.blendWeight() : 0;
  if (prevBlend > 0.15) {
    ctx.pendingTransitions.push({
      kind: 'child-drop',
      prevBlend: +prevBlend.toFixed(3),
      tier: tierR,
      abrupt: prevBlend >= 0.45 && lowTier,
      score: Math.min(0.95, 0.35 + prevBlend * 0.4),
    });
  }
  existing.invalidate();
}

const childIdleWarmCadenceS = { renderCount: 0, hasParallelCompile: false, zooming: false, allowShut: false, activeMovingTouch: false };
function warmIdleChild(ctx, existing, ensureFn, canWarm, allowShut, zooming, activeMovingTouch) {
  if (!canWarm) return;
  const s = childIdleWarmCadenceS;
  s.renderCount = ctx.renderCount; s.hasParallelCompile = ctx.hasParallelCompile; s.zooming = zooming; s.allowShut = allowShut; s.activeMovingTouch = activeMovingTouch;
  if (plan.childIdleWarmCadence(ctx.dev, s)) makeOn(ctx, existing || ensureFn(), false);
}

export function stepChildLifecycle(ctx, frame, viewKey, existing, ensureFn, wantActive, flagOn, lowTier, tierR, activePlayOrPaint, shut, zooming, activeMovingTouch, needChild = true, allowShutIdle = !shut || activePlayOrPaint) {
  // A frozen field has no solver steps to replenish the detail lost on
  // each grid shift. Read the original window, or the parent on a cold load.
  if (frame.args?.paused) {
    if (flagOn && existing?.isActive() && existing.matchesDomain(ctx.currentDomain)) return 'held';
    ctx[viewKey] = null;
    return null;
  }
  if (wantActive) {
    if (shouldDeferColdChild(ctx, existing, activePlayOrPaint, shut, zooming, activeMovingTouch)) {
      if (needChild) startParallelBgChild(ctx, existing, ensureFn);
      ctx[viewKey] = null;
      return 'deferred';
    }
    return needChild ? makeOn(ctx, existing || ensureFn(), true) : null;
  }
  let fadeChild = null;
  if (existing && existing.isActive()) {
    if (!flagOn) { ctx[viewKey] = null; dropDisabledChild(ctx, existing, lowTier, tierR); }
    else fadeChild = existing;
  } else {
    ctx[viewKey] = null;
  }
  warmIdleChild(ctx, existing, ensureFn, !lowTier && flagOn && needChild, allowShutIdle, zooming, activeMovingTouch);
  return fadeChild ? 'fade' : null;
}

/**
 * How fine the piece's ink `grid` (computeViewportPptGrid) would be on a picture that the page has not made softer for a card that
 * is late (plan-late.js, SOFTER): in more pixels, and on a finer grid of ink. By that a window comes and goes, for a softer picture
 * is to be the same one. By its own pixels the window over 3333 went as the picture had .9 of its width, and the middle was twice as
 * soft.
 */
export function gridOfWhole({ softer, inkPart }, grid) {
  const k = inkPart / softer.size;
  return k === 1 ? grid : { ...grid, worstPpt: k * grid.worstPpt, centerPpt: k * grid.centerPpt };
}

/**
 * "Time + Color" with a time reversal (fluid-turn-gl.js): before a frame of the piece is drawn, the picture of the
 * piece where its two inks meet, and the zoom window's own ink where it meets the same film's (its shownTex()).
 * Gives the first, or null: what draws a flat or a hyperbolic piece has it from ctx.displayDye() from here on, and the
 * ball is handed it, a cube. Where no film is shown both are the fluid's own, and nothing is drawn here. `need`: how many texels the screen asks
 * for along the piece and up (plan-film.js), or null: as many as the fluid's ink has, laid as the piece lies; `near`: the plane is so near that a window would be there without the film; `fine`: on the ball, how many of its cube's texels to a radian the screen can show (0: all of them); `bends`: the chart bends the plane (fluid-zoom-gl.js, showFilm). The ball's and the window's are drawn on the scratch picture that their ink's step keeps (the ball's dyeTmpCube, the window's dyeTmpFbo),
 * so neither of those takes memory of its own. The window's is a pass over its ink at the ink's own size: 2.0 ms of a frame at
 * the laptop's size on an M4, 0.4 to 0.6 at the iPad's, 0.1 to 0.2 at a phone's (tools/perf/frame-passes.mjs, Sun 20
 * Dec 2026).
 */
export function showTurnFilm(ctx, child, childOn, need = null, { near = false, fine = 0, bends = false } = {}) {
  if (typeof ctx.turnShow !== 'function') return null;
  const window = child && typeof child.showFilm === 'function' ? child : null;
  // (no time reversal on this piece: nothing is asked of the graphics)
  if (!ctx.turnWanted()) { if (window) window.showFilm(null, ctx.simTime, false); return null; }
  ctx.setPassState();
  const isWindowed = !!window && !!childOn && window.isActive(), shown = ctx.turnShow(need, { near, fine, isWindowed });
  const film = shown ? ctx.turnLayers() : null;
  if (window) {
    const isShown = window.showFilm(film && isWindowed ? film : null, ctx.simTime, ctx.currentDomain?.kind !== 'S' || ctx.turnMade(), bends);
    // (there was no room for its picture of the film: its own ink is seen, and is made new)
    if (ctx.unseen && isWindowed && !isShown) ctx.renewInks();
    ctx.setVp(0, 0);
  }
  ctx.setPassState();
  return shown;
}

export function applyChildStep(ctx, viewKey, existing, step, domain, viewState, syncOpts) {
  if (step === 'fade') {
    ctx[viewKey] = { ...viewState, forceFadeOut: true, synced: true };
    return fadeOutChildWindow(ctx, existing, domain, { ...syncOpts, forceFadeOut: true });
  }
  ctx[viewKey] = { ...viewState, synced: false };
  if (step === 'held') {
    // Keep the latest view for the first step after Play. The plane and
    // sphere already address the retained rect and basis in world space.
    existing.trackPausedCamera?.(viewState);
    return true;
  }
  if (step.isReady()) {
    ctx[viewKey].synced = true;
    // (what the page has told of this frame says its zoom, its pane and its hand: by that a window knows when a zoom has come to rest, fluid-zoom-core.js, createSide)
    return syncReadyChildWindow(ctx, step, domain, { ...syncOpts, view: ctx.lastRenderArgs });
  }
  return false;
}

export function isChildActiveNow(prevActive, raw) {
  return prevActive ? raw > 0.02 : raw > 0.15;
}
