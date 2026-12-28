// page-pane.js — Companion Poincaré pane ("Two features, two handles") bridge extracted from page.js.

import { holdStill as holdStillAt, nameView, settle, sigText } from './model.js';
import { scene } from './pattern.js';
import { framesOf, kaleidoPolys, CORNER_SIZE } from './commas.js';
import { I3, apply, mul, inv, dist } from './hyp.js';
import { keyOf, cusped, funnelled } from './tree.js';
import { sameMat9 } from './gl-math.js';
import { tileOf, spinorOf } from './pane.js';
import { createPattern } from './vendor/motion/pattern-ext.js';
import { PRINT_FRONT } from './vendor/folding/palette.js';

/** Beyond this hyperbolic distance from center, rebuild the pane tile to prevent extreme spinor coordinates. */
const PANE_FAR = Math.cosh(5);

export function createPaneBridge(deps) {
  const { canvas, stage2, perf, spanPanePush, finishGlSync, page } = deps;
  let realPane = null, paneTried = false, pendingZoom = null;
  let paneGl = null, paneReach = 0, paneSig = '', paneBuilds = 0, paneMark = null;
  let away = '';                                         // the surface that would have its pane, but for the deep camera
  const isDeep = () => !!deps.getDisc()?.deep?.();

  const ensurePaneGl = () => {
    if (!paneGl && stage2) {
      paneGl = stage2.querySelector('canvas.pat-gl')?.getContext('webgl2') || null;
      if (paneGl) perf.registerGl('pane', paneGl);
    }
    return paneGl;
  };
  /** Where the page's disc stands, CSS px: the pane's is the same one. (Until Thu 24 Dec 2026 the pane's stood in the middle of the window, and a zoom about the hand parted the two.) */
  const stands = () => { const d = deps.getDisc(); return d && !d.deep() ? { cx: d.cx(), cy: d.cy(), R: d.Rpx() } : null; };
  let stood = null;                                      // (and where it stood when the page last had the pane draw)
  /** Does it stand elsewhere since, with nothing of the view moved: the picture has gone to the middle of the whole screen, or back beside the controls. */
  const isAside = () => { const at = stood && stands(); return !!at && (at.cx !== stood.cx || at.cy !== stood.cy || at.R !== stood.R); };
  const clampPaneZoom = (z) => (Number.isFinite(z) && z > 0 ? Math.max(0.25, Math.min(16, z)) : 1);
  const ensurePane = () => {
    if (realPane || paneTried) return realPane;
    paneTried = true;
    try { realPane = createPattern(canvas, { canWheel: () => true, externalPacer: true, stands }); } catch { realPane = null; }
    if (realPane) {
      ensurePaneGl();
      if (pendingZoom !== null && realPane.setZoom) realPane.setZoom(pendingZoom, { sync: false });
    }
    return realPane;
  };
  const pane = {
    set(model, opts) {
      const p = model != null ? ensurePane() : realPane;
      return p ? p.set(model, opts) : undefined;
    },
    getView: () => (realPane ? realPane.getView() : null),
    setView(v, opts) { if (realPane) return realPane.setView(v, opts); },
    getZoom: () => realPane?.getZoom?.() ?? pendingZoom ?? 1,
    setZoom(z, opts) {
      pendingZoom = clampPaneZoom(z);
      // (the pane knows no deep camera: it goes as the picture enters one, and is back as it leaves it. Until Fri 25 Dec 2026 it stood on at its 16 times, one flat tint, where an address opened the pattern)
      if (isDeep() ? api.on : away && away === sigText(page.view.m)) paneBuild(false, true);
      if (realPane && realPane.setZoom) return realPane.setZoom(pendingZoom, opts);
      return pendingZoom;
    },
    draw() { stood = stands(); if (realPane) return realPane.draw(); },
    resetView() { if (realPane && realPane.resetView) return realPane.resetView(); },
    state: () => (realPane ? realPane.state() : { glInfo: null }),
  };
  const finishPaneGl = () => finishGlSync(paneGl || (realPane ? ensurePaneGl() : null));

  function paneOff() {
    if (deps.isAwaited?.()) return;                                               // (it stands until the fluid that was put on has a picture: fluid-loop.js, arrive)
    if (api.on) {
      api.on = false;
      try { if (realPane) realPane.set(null); } catch { /* it draws nothing either way */ }
    }
    api.stale = false;
    const times = deps.getTimes();
    if (times) times.build = 0;
    stage2.dataset.pane = '0';
  }

  /** The print as the pane takes it: ONE outline for every kind of comma (it lays the copies), in the picture's coordinates. */
  function designOf(raw) {
    deps.ensureCommas();
    const m = page.view.m;
    const feats = page.view.feats;
    const print = page.print;
    const frames = framesOf(m, print.theta), out = [];
    for (const x of feats) {
      const polys = print.polys[x.i];
      if (!polys || !polys.length) continue;
      let best = null;
      if (x.kind === 'cone') {
        for (const c of raw.cones) if (c.f === x.end.f && (!best || c.p[2] < best.p[2])) best = c;
        if (best) { const T = mul(best.T, frames[x.i]); out.push({ pts: polys[0].map((q) => apply(T, q)) }); }
      } else if (x.kind === 'port') {
        for (const r of raw.rows || []) if (keyOf(r) === x.key && (!best || r.p[2] < best.p[2])) best = r;
        if (best) { const T = mul(best.F, frames[x.i]); out.push({ pts: polys[0].map((q) => apply(T, q)) }); }
      } else if (x.kind === 'mirror' || x.kind === 'cross' || x.kind === 'funnel') {
        let bestZ = Infinity;
        for (const e of raw.edges || []) {
          if (e.c !== x.end.c) continue;
          const T = mul(e.F, frames[x.i]);
          if (T[8] < bestZ) { bestZ = T[8]; best = T; }
        }
        if (best) out.push({ pts: polys[0].map((q) => apply(best, q)) });
      }
    }
    const corners = m.st.corners || [];
    if (print.corner.length !== corners.length) print.corner = corners.map((p, k) => kaleidoPolys(p, print.cornerSize[k] ?? CORNER_SIZE));
    corners.forEach((_, k) => {
      let best = null;
      for (const c of raw.corners || []) if (c.k === k && (!best || c.p[2] < best.p[2])) best = c;
      if (best) out.push({ pts: print.corner[k][0].map((q) => apply(best.T, q)) });
    });
    return out;
  }

  /**
   * Which way the pane's own marks point (a triangle at a cone point of order 3, ...): along the feature's own print,
   * so that a mark looks the same whichever tile the pane was handed (a Cut changes the tile, not the pattern).
   */
  function markRefsOf(T, raw) {
    const m = page.view.m;
    const print = page.print;
    const refs = {}, frames = framesOf(m, print.theta);
    for (const c of T.A.classes) {
      if (!(c.n > 1) || !c.verts || !c.verts.length) continue;
      const P = apply(T.Ci, T.D.verts[c.verts[0]]);                         // (the corner, in the picture)
      let dir = null;
      if (c.kind === 'cone') { for (const q of raw.cones) if (dist(q.p, P) < 1e-6) { dir = apply(mul(q.T, frames[q.f]), [1, 0, 0]); break; } }
      else { for (const q of raw.corners || []) if (dist(q.p, P) < 1e-6) { dir = apply(q.T, [1, 0, 0]); break; } }
      if (dir) refs[c.id] = { v: c.verts[0], dir: apply(T.C, dir) };         // (and back in the tile's frame)
    }
    return refs;
  }

  /** After the pane was handed a pattern: B anew (st.view = V B). */
  function paneSync() {
    const m = page.view.m;
    const v = api.on ? pane.getView() : null;
    if (v) { api.B = mul(inv(v.V), m.st.view); api.V = v.V.slice(); }
  }

  let askedOf = '', has = false;
  /** Is there a tile of this surface for the pane? (It has had one, or pane.js is asked, once. One with five handles has none, and its commas are the page's own at every zoom.) */
  function hasTile(m) {
    const sig = sigText(m); if (sig === paneSig) return true;
    // (asked of the surface in a plain view, for the tile is the same in all of them: an address past 16 times has the view in some seven digits, by which no edge of the tile finds its partner)
    if (sig !== askedOf) { askedOf = sig; try { has = !!tileOf({ kind: m.kind, st: { ...m.st, view: I3.slice() } }); } catch { has = false; } }
    return has;
  }
  /**
   * The pane's two tones, its ground's and its commas', while it is away for the deep camera: the page lays the print then, and in these, so that a zoom that passes 16 changes no color. null: the page has its own.
   * (Until Sat 26 Dec 2026 the picture went from teal to black there at one stroke.) So it is for what the figure wears, too: while that is painted the deep camera is put aside (disc.js, placed).
   */
  const tones = () => (away && deps.getDisc()?.placed?.().deep && takesPane() && away === sigText(page.view.m) ? PRINT_FRONT : null);

  /** The pane draws the commas, on the disc, of a surface with no cusp and no funnel. */
  function takesPane() {
    const m = page.view.m;
    return !!m && m.kind === 'H' && !m.st.elementary && page.view.chartKind === 'disc' && page.print.kind === 'commas' && !cusped(m.st) && !funnelled(m.st);
  }

  /**
   * Hand the pane the pattern as it is now. moving: a slider is still held (the pane then draws coarser and fills in
   * when it rests). fresh: a new surface or a jump of the picture: the pane starts from this page's view. If no tile
   * can be had (pane.js says why), or the print is not the commas, or the surface is flat, the page draws the pattern
   * itself as before.
   */
  function paneBuild(moving = false, fresh = false) {
    deps.ensureGeoFresh();
    const m = page.view.m;
    away = api.want && takesPane() && isDeep() ? sigText(m) : '';
    if (away) { if (!hasTile(m)) away = ''; paneOff(); return null; }
    if (!api.want || !takesPane() || !ensurePane()) { paneOff(); return null; }
    const disc = deps.getDisc();
    const nowMs = performance.now();
    if (moving && !fresh && api.on && nowMs - api.buildAt < 32) return null;
    api.buildAt = nowMs;
    const t0 = nowMs;
    let T = null;
    try { T = tileOf(m, null, paneSig === sigText(m) ? paneReach : 0); } catch { T = null; }
    if (!T) { paneOff(); return null; }
    paneSig = sigText(m); paneReach = T.reach;
    // (everything is handed over in the tile's own frame: picture = Ci frame)
    // (the print of this one tile is laid out whole: the scene goes to its farthest corner at the least, however small a part of the plane the window shows)
    const tileR = Math.acosh(Math.max(1, ...T.D.verts.map((v) => apply(T.Ci, v)[2]))) + 0.01;
    const paneR = Math.max(tileR, moving ? Math.min(disc.radius(), 4.2) : disc.radius());
    const raw = scene(m, paneR), shapes = designOf(raw).map((sh) => ({ pts: sh.pts.map((q) => apply(T.C, q)) })), refs = markRefsOf(T, raw);
    // (bare: with the marks' key off the pane leaves its mirrors' lines and its points' marks out)
    const model = { D: T.D, A: T.A, design: () => shapes, markRefs: refs, bare: !deps.marksOn(), center: [0, 0, 1] };
    const p = ensurePane();
    if (!p) { paneOff(); return null; }
    try {
      const v = api.on && !fresh ? p.getView() : null;
      if (!v) p.set({ ...model, firstV: T.Ci.slice() }, {});
      // (the pane keeps its view, and is told by what motion this frame differs from the last one's: then nothing moves on the screen)
      else p.set(model, { keepView: true, moving, carry: spinorOf(mul(inv(mul(v.V, v.base)), T.Ci)) });
    } catch { paneOff(); return null; }
    if (p && p.setZoom) p.setZoom(page.view.patZoom, { sync: false });
    api.on = true; stage2.dataset.pane = '1'; paneBuilds++; stood = stands();
    ensurePaneGl();
    paneSync();
    // (for the checks: one cone point of the pattern, in the frame of the tile the pane now has)
    paneMark = null;
    for (const c of raw.cones) if (!paneMark || c.p[2] < paneMark.z) paneMark = { f: c.f, p: apply(T.C, c.p), z: c.p[2] };
    const times = deps.getTimes();
    if (times) { times.build = performance.now() - t0; times.builds = paneBuilds; }
    return raw;
  }

  /**
   * For the checks: how far apart (a length of the pattern) the pane and this page have the pattern. The pane lays the
   * print, this page draws the names and lines over it: the two must be one picture. One cone point of the tile the
   * pane was handed, where the pane now has it, against this page's copies of that cone point. null with no pane.
   */
  function paneGap() {
    const m = page.view.m;
    const v = api.on && paneMark ? pane.getView() : null;
    if (!v) return null;
    const q = apply(mul(v.V, v.base), paneMark.p), far = Math.acosh(Math.max(1, q[2]));
    let gap = Infinity;
    for (const c of scene(m, Math.min(7.4, far + 1), { cache: false }).cones) if (c.f === paneMark.f) gap = Math.min(gap, dist(c.p, q));
    return { gap, far, builds: paneBuilds };
  }

  /** The page moved the picture (a drag, a swipe, the target's slide): the pane follows. Gives whether it has drawn, and not only asked for the browser's next frame. */
  function panePush(moving = false, motion = null, frameTs = NaN) {
    const v = api.on ? pane.getView() : null;
    if (!v || !api.B) return false;
    const m = page.view.m;
    const V = mul(m.st.view, inv(api.B));
    if (!(V[8] < PANE_FAR)) { paneBuild(moving); return true; }
    const sync = moving || !!motion || deps.getLastFrameBlurred();
    // (while the page moves the picture the pane draws at once, in this very frame: a frame late, the names and marks
    // this page draws over it would run ahead of it)
    perf.startSpan(spanPanePush);
    try {
      pane.setView({ V, base: v.base, turned: v.turned }, { moving, sync, motion, frameTs });
      api.V = pane.getView().V.slice(); stood = stands();
    } finally {
      perf.endSpan(spanPanePush, finishPaneGl);
    }
    return sync;
  }

  /** The surface is told from another tile by what `act` does, and stands where it stood; so does the companion's view B, by the change of m.st.view alone, so that it never absorbs an unpushed move of the frame. */
  function renamed(act) {
    const m = page.view.m, before = m.st.view.slice();
    act(m);
    if (api.on && api.B && !sameMat9(m.st.view, before)) api.B = mul(api.B, mul(inv(before), m.st.view));
  }
  const settleAll = () => { if (page.view.m?.st?.view) renamed(settle); };
  /** The name that it had before a hand (model.js, nameView). */
  const nameAgain = (name) => renamed((m) => nameView(m, name));
  /** The tile that a slider leaves where it is, at the place `at` of the picture (model.js, holdStill). */
  const holdStill = (at) => renamed((m) => holdStillAt(m, at));

  const api = {
    pane,
    on: false,
    stale: false,
    B: null,
    V: null,
    want: true,
    buildAt: 0,
    getGl: () => paneGl,
    finishPaneGl,
    isAside,
    paneOff,
    designOf,
    markRefsOf,
    paneBuild,
    paneGap,
    tones,
    paneSync,
    panePush,
    settleAll,
    nameAgain,
    holdStill,
  };
  return api;
}
