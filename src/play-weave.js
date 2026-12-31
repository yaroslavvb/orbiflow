// play-weave.js — the surface's closed lines as Play looks for them (weave.js makes them), and which of them pass near
// the middle of the picture.
//
//   weaveNow(m)            the weave the picture shows, or one made for Play; null where the surface has no closed line
//   widerWeave(cut, kept)  every closed line up to a length, simple or not
//   linesAbout(m, W)       those of a weave that pass near the middle of a hyperbolic picture, as the disc's Play looks for them
//   lineAlong(F, len)      the one that a frame lies along
//   lineThere(F, W)        the same of a weave, whatever its length: { F, Fi, len, genLen }, in the frame's sense; null where it has none there
//   pathDirs(), hypLineDirs(m)   those near the middle by their direction, both ways along each: the flat ones, the hyperbolic ones

import { isHalfPlane } from './plan-pattern.js';
import { frameOfLine, repeatOf, UPRIGHT } from './play-line.js';
import { leftOf } from './hyp.js';
import { snapTo, headingAt, reversed, lineAt } from './play-keep.js';
import { encode } from './model.js';
import { scene } from './pattern.js';
import { weave, linesOf, cuspReach, isLone, plainOf } from './weave.js';

export const linesAbout = (m, W) => linesOf(m, W, scene(m, 3.6, { cache: false }).tiles || [], 3.2);

/** One line, gone along both ways: { t, F, Fi, len, genLen, d }, t the heading, genLen how far its glide goes (0: it is none), d how far it is from the middle. */
function bothWays(t, F, Fi, len, d, genLen = 0) {
  const rev = reversed(F, Fi);
  return [{ t, F, Fi, len, genLen, d }, { t: [-t[0] + 0, -t[1] + 0], F: rev.F, Fi: rev.Fi, len, genLen, d }];
}

export function createPlayWeave({ deps }) {
  let kept = { at: null, of: null, W: null };

  /** The closed lines of the surface as its numbers stand (the picture's weave, or one made for Play): null if it knows none. */
  function weaveNow(m) {
    const wv = deps.getWeave(), at = encode(m), of = wv?.W?.classes && wv.at === at ? wv.W : null;
    if (kept.at === at && (!of || kept.of === of)) return kept.W;
    // (the picture's own has lines besides so that its bands cross, and those are not Play's)
    let W = of ? plainOf(of) : weave(m, null, deps.getWeaveOpts());
    if (!(W.lmin > 0) || (of && isLone(W))) W = deps.looseWeave();
    if (!W?.classes?.length) return null;
    kept = { at, of, W };
    return W;
  }

  /**
   * Every closed line of the surface up to `cut` times its shortest, simple or not: for the half-plane's Play, which
   * looks among them for a line that is nearly upright already (play-line.js). Kept, each by its cut, while the
   * surface's numbers stand: a search takes some tens of milliseconds, and a slide that goes on asks again each time
   * a hand lets go. kept: only one made before is asked for (null if there is none).
   */
  let wideW = { at: '', by: new Map() };

  function widerWeave(cut, kept = false) {
    const m = deps.page.view.m, at = encode(m);
    if (wideW.at !== at) wideW = { at, by: new Map() };
    let W = wideW.by.get(cut) || null;
    if (!W && !kept) { W = weave(m, null, { ...deps.getWeaveOpts(), simple: false, CUT: cut, FADE0: cut - 0.1 }); wideW.by.set(cut, W); }
    return W;
  }

  /**
   * The pattern's own closed line that the frame F lies along, to the last digit and in F's sense (play-keep.js,
   * snapTo): of the lines `len` long in sight of the middle, as the disc's Play looks for them. Null if none is there.
   */
  function lineAlong(F, len) {
    const m = deps.page.view.m, W = weaveNow(m);
    return W && snapTo(F, linesAbout(m, W).filter((l) => Math.abs(repeatOf(W.classes[l.k]) - len) < 1e-6));
  }

  function lineThere(F, W = weaveNow(deps.page.view.m)) {
    const m = deps.page.view.m, n = leftOf(F), off = ({ n: a }) => Math.min(...[1, -1].map((s) => Math.hypot(a[0] - s * n[0], a[1] - s * n[1], a[2] - s * n[2])));
    const near = W && linesAbout(m, W).reduce((best, l) => (off(l) < Math.min(1e-4, best ? off(best) : 1) ? l : best), null), on = near && snapTo(F, [near]), c = near && W.classes[near.k];
    return on && { F: on.F, Fi: on.Fi, len: repeatOf(c), genLen: c.glide ? c.len : 0 };
  }

  /** A wallpaper's closed lines by direction, both ways along each: [{ t: [x, y] of length 1, len }], as the picture stands. */
  function pathDirs() {
    const m = deps.page.view.m;
    if (!m || m.kind !== 'E' || deps.isRosette(m) || deps.isFrieze(m)) return [];
    const W = weaveNow(m);
    if (!W) return [];
    const out = [], seen = new Set();
    for (const l of linesOf(m, W, null, 4)) {
      if (seen.has(l.k)) continue;
      seen.add(l.k);
      const c = W.classes[l.k], h = Math.hypot(l.t[0], l.t[1]);
      if (!c || !(h > 0)) continue;
      const len = repeatOf(c);
      out.push({ t: [l.t[0] / h, l.t[1] / h], len }, { t: [-l.t[0] / h + 0, -l.t[1] / h + 0], len });
    }
    return out;
  }

  /** Closed geodesics near ORIGIN on a hyperbolic surface in disc/Klein, oriented both ways. */
  function hypLineDirs(m) {
    if (!m || m.kind !== 'H' || isHalfPlane(deps.page.view.chartKind)) return [];
    if (m.st.elementary) {
      const sc0 = scene(m, 3.2, { cache: false });
      const fn = sc0?.funnels?.[0] || sc0?.lines?.[0];
      if (!fn?.n) return [];
      const { F, Fi } = frameOfLine(fn.n), t = headingAt(F, Fi);
      return t ? bothWays(t, F, Fi, 0, Math.asinh(Math.abs(fn.n[2]))) : [];
    }
    const W = weaveNow(m);
    if (!W) return [];
    const reach = cuspReach(m, W), out = [], seen = new Set();
    for (const l of linesAbout(m, W)) {
      const c = W.classes[l.k];
      if (!c || !l.n || reach[l.k] > UPRIGHT.DEEP || c.len > UPRIGHT.LEN_MAX) continue;
      const { F, Fi } = frameOfLine(l.n), d = lineAt(F, Fi).d;
      if (d > 0.85) continue;
      const t = headingAt(F, Fi);
      if (!t) continue;
      const deg = ((Math.round((Math.atan2(t[1], t[0]) * 180) / Math.PI) % 360) + 360) % 360, key = `${l.k}:${deg}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(...bothWays(t, F, Fi, repeatOf(c), d, c.glide ? c.len : 0));
    }
    return out;
  }

  return { weaveNow, widerWeave, lineAlong, lineThere, pathDirs, hypLineDirs };
}
