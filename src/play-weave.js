// play-weave.js — the surface's closed lines as Play looks for them (weave.js makes them), and which of them pass near
// the middle of the picture.
//
//   weaveNow(m)            the weave the picture shows, or one made for Play; null where the surface has no closed line
//   widerWeave(cut, kept)  every closed line up to a length, simple or not
//   lineAlong(F, len)      the one that a frame lies along
//   pathDirs(), hypLineDirs(m)   those near the middle by their direction, both ways along each: the flat ones, the hyperbolic ones

import { isHalfPlane } from './plan-pattern.js';
import { frameOfLine, UPRIGHT, frameOn } from './play-line.js';
import { snapTo, flowAt, reversed, lineAt } from './play-keep.js';
import { inv } from './hyp.js';
import { encode } from './model.js';
import { scene } from './pattern.js';
import { weave, linesOf, cuspReach } from './weave.js';

export function createPlayWeave({ deps }) {
  let cachedWeave = null;

  /** The closed lines of the surface as its numbers stand (the picture's weave, or one made for Play): null if it knows none. */
  function weaveNow(m) {
    const wv = deps.getWeave();
    const WEAVE = deps.getWeaveOpts();
    const atKey = encode(m);
    let W = wv && wv.W && wv.at === atKey && wv.W.classes
      ? wv.W
      : cachedWeave && cachedWeave.at === atKey && cachedWeave.W && cachedWeave.W.classes
        ? cachedWeave.W
        : weave(m, null, WEAVE);
    if (!(W.lmin > 0)) W = deps.looseWeave();
    if (W && W.classes && W.classes.length) cachedWeave = { at: atKey, W };
    if (!W.classes || !W.classes.length) return null;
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
    const m = deps.page.view.m;
    const W = weaveNow(m);
    if (!W) return null;
    const tiles = scene(m, 3.6, { cache: false }).tiles || [];
    return snapTo(F, linesOf(m, W, tiles, 3.2).filter((l) => { const c = W.classes[l.k]; return Math.abs((c.glide ? 2 * c.len : c.len) - len) < 1e-6; }));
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
      const len = c.glide ? 2 * c.len : c.len;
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
      const fr = frameOfLine(fn.n), fl = flowAt(fr.F, fr.Fi), sp = Math.hypot(fl[0], fl[1]);
      if (!(sp > 1e-9)) return [];
      const rev = reversed(fr.F, fr.Fi);
      return [
        { t: [fl[0] / sp, fl[1] / sp], F: fr.F, Fi: fr.Fi, len: 0, d: Math.asinh(Math.abs(fn.n[2])) },
        { t: [-fl[0] / sp + 0, -fl[1] / sp + 0], F: rev.F, Fi: rev.Fi, len: 0, d: Math.asinh(Math.abs(fn.n[2])) },
      ];
    }
    const W = weaveNow(m);
    if (!W) return [];
    const tiles = scene(m, 3.6, { cache: false }).tiles || [];
    const reach = cuspReach(m, W);
    const out = [], seenDeg = new Set();
    for (const l of linesOf(m, W, tiles, 3.2)) {
      const c = W.classes[l.k];
      if (!c || !l.n || reach[l.k] > UPRIGHT.DEEP || c.len > UPRIGHT.LEN_MAX) continue;
      const len = c.glide ? 2 * c.len : c.len;
      const F = frameOn(l.n), Fi = inv(F), d = lineAt(F, Fi).d;
      if (d > 0.85) continue;
      const fl = flowAt(F, Fi), sp = Math.hypot(fl[0], fl[1]);
      if (!(sp > 1e-9)) continue;
      const ux = fl[0] / sp, uy = fl[1] / sp;
      const deg = ((Math.round((Math.atan2(uy, ux) * 180) / Math.PI) % 360) + 360) % 360;
      const key = `${l.k}:${deg}`;
      if (seenDeg.has(key)) continue;
      seenDeg.add(key);
      const rev = reversed(F, Fi);
      out.push({ t: [ux, uy], F, Fi, len, d }, { t: [-ux + 0, -uy + 0], F: rev.F, Fi: rev.Fi, len, d });
    }
    return out;
  }

  return { weaveNow, widerWeave, lineAlong, pathDirs, hypLineDirs };
}
