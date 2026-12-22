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

const childColdDeferS = { ready: false, zooming: false, activeMovingTouch: false, activePlayOrPaint: false, shut: false, renderCount: 0 };
function shouldDeferColdChild(ctx, existing, activePlayOrPaint, shut, zooming, activeMovingTouch) {
  const ready = !!(existing && (existing.isReady() || (ctx.hasParallelCompile && existing.pollReady())));
  const s = childColdDeferS;
  s.ready = ready; s.zooming = zooming; s.activeMovingTouch = activeMovingTouch; s.activePlayOrPaint = activePlayOrPaint; s.shut = shut; s.renderCount = ctx.renderCount;
  return plan.childColdDefer(ctx.dev, s);
}

const childBackgroundCompileS = { existing: false, hasParallelCompile: false };
function startParallelBgChild(ctx, existing, ensureFn) {
  // (`existing`: whether the window is made; the plan asks no more of it)
  const s = childBackgroundCompileS;
  s.existing = !!existing; s.hasParallelCompile = ctx.hasParallelCompile;
  if (plan.childBackgroundCompile(ctx.dev, s)) {
    const bg = ensureFn({ staggered: true });
    if (bg) bg.pollReady();
  }
}

// The larger batch shortens the wait for the first globe or projected
// Euclidean zoom on tablets. It cost a six-program burst on the first
// frame of a hyperbolic surface switched into during Play.
function childWarmBudget(ctx) {
  return ctx.hasParallelCompile && !ctx.dev.isPhone && ctx.currentDomain.kind !== 'H' ? 6 : 1;
}

const childStaggeredBuildS = { hasParallelCompile: false };
const childWarmPollS = { hasParallelCompile: false };
function ensureAndWarmChild(ctx, existing, ensureFn) {
  childStaggeredBuildS.hasParallelCompile = ctx.hasParallelCompile;
  const z = existing || ensureFn({ staggered: plan.childStaggeredBuild(ctx.dev, childStaggeredBuildS) });
  if (z && !z.isReady()) {
    childWarmPollS.hasParallelCompile = ctx.hasParallelCompile;
    if (plan.childWarmPoll(ctx.dev, childWarmPollS)) z.pollReady();
    else z.warmStep(childWarmBudget(ctx));
  }
  return z;
}

function syncReadyChildWindow(ctx, z, domain, opts, shut, activePlayOrPaint, activeMovingTouch) {
  if (!z || !z.isReady()) return false;
  if (ctx.renderCount >= 6 && (!shut || activePlayOrPaint) && (!activeMovingTouch || activePlayOrPaint) && typeof z.isSplatReady === 'function' && !z.isSplatReady()) {
    z.warmStep(1);
  }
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
const idleWarmPollS = { hasParallelCompile: false };
function warmIdleChild(ctx, existing, ensureFn, canWarm, allowShut, zooming, activeMovingTouch, stagger) {
  if (!canWarm) return;
  const { hasParallelCompile, renderCount } = ctx;
  const s = childIdleWarmCadenceS;
  s.renderCount = renderCount; s.hasParallelCompile = hasParallelCompile; s.zooming = zooming; s.allowShut = allowShut; s.activeMovingTouch = activeMovingTouch;
  if (plan.childIdleWarmCadence(ctx.dev, s)) {
    const z = existing || ensureFn({ staggered: stagger });
    if (z && (!z.isReady() || (typeof z.isSplatReady === 'function' && !z.isSplatReady()))) {
      idleWarmPollS.hasParallelCompile = hasParallelCompile;
      if (plan.idleWarmPoll(ctx.dev, idleWarmPollS)) z.pollReady();
      else z.warmStep(childWarmBudget(ctx));
    }
  }
}

const idleStaggeredBuildS = { hasParallelCompile: false };
/** stepChildLifecycle's idleStagger where a caller gives none (its default, asked then and only then). */
function idleStaggerOf(ctx) {
  idleStaggeredBuildS.hasParallelCompile = ctx.hasParallelCompile;
  return plan.idleStaggeredBuild(ctx.dev, idleStaggeredBuildS);
}

export function stepChildLifecycle(ctx, frame, viewKey, existing, ensureFn, wantActive, flagOn, lowTier, tierR, activePlayOrPaint, shut, zooming, activeMovingTouch, needChild = true, allowShutIdle = !shut || activePlayOrPaint, idleStagger = idleStaggerOf(ctx)) {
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
    return needChild ? ensureAndWarmChild(ctx, existing, ensureFn) : null;
  }
  let fadeChild = null;
  if (existing && existing.isActive()) {
    if (!flagOn) { ctx[viewKey] = null; dropDisabledChild(ctx, existing, lowTier, tierR); }
    else fadeChild = existing;
  } else {
    ctx[viewKey] = null;
  }
  warmIdleChild(ctx, existing, ensureFn, !lowTier && flagOn && needChild, allowShutIdle, zooming, activeMovingTouch, idleStagger);
  return fadeChild ? 'fade' : null;
}

/**
 * "Time + Color" with a time reversal (fluid-turn-gl.js): before a frame of the piece is drawn, the picture of the
 * piece with the film in it (ctx.displayDye() gives it from here on), and the zoom window's own ink with the same
 * film laid over and under it (its shownTex()). Where no film is shown both are the fluid's own, and nothing is drawn
 * here. Each picture is drawn on the scratch picture its ink's step keeps (ctx.dyeTmpFbo, the window's dyeTmpFbo),
 * so neither takes memory of its own. The window's is a pass over its ink at the ink's own size: 2.0 ms of a frame at
 * the laptop's size on an M4, 0.4 to 0.6 at the iPad's, 0.1 to 0.2 at a phone's (tools/perf/frame-passes.mjs, Sun 20
 * Dec 2026).
 */
export function showTurnFilm(ctx, child, childOn) {
  if (typeof ctx.turnShow !== 'function') return;
  const window = child && typeof child.showFilm === 'function' ? child : null;
  // (no time reversal on this piece: nothing is asked of the graphics)
  if (!ctx.turnWanted()) { if (window) window.showFilm(null, ctx.simTime, false); return; }
  ctx.setPassState();
  const shown = ctx.turnShow();
  const film = shown ? ctx.turnLayer() : null;
  if (window) {
    window.showFilm(film && childOn && window.isActive() ? film : null, ctx.simTime, true);
    ctx.setVp(0, 0);
  }
  ctx.setPassState();
}

export function applyChildStep(ctx, viewKey, existing, step, domain, viewState, syncOpts, shut, activePlayOrPaint, activeMovingTouch) {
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
    return syncReadyChildWindow(ctx, step, domain, syncOpts, shut, activePlayOrPaint, activeMovingTouch);
  }
  return false;
}

export function isChildActiveNow(prevActive, raw) {
  return prevActive ? raw > 0.02 : raw > 0.15;
}
