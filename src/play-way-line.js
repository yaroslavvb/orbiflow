// play-way-line.js — the line Play goes along when its path names a way or an angle: resolvePlayDir. lineNow() is the line
// of the path as it stands, the page's own (play-own-line.js) where the path names none.

import { isHalfPlane } from './plan-pattern.js';
import { PEIRCE_PERIOD, PEIRCE_TILE } from './sphere-chart.js';
import { euclidChartGeom } from './euclid-chart.js';
import { apply3 } from './gl-math.js';
import { frameOfLine, findLocalPatternLine, UPRIGHT } from './play-line.js';
import { pickDir, isOwnPath, applyPath } from './play-path.js';
import { reversed, inSenseOf, lineAt, flowAt } from './play-keep.js';
import { inv, mul, apply, tx, matDiff, frameAt, ORIGIN, unitPt, unitLn, mcross } from './hyp.js';
import { tilesWithin, cusped } from './tree.js';
import { scene } from './pattern.js';
import { bandPlayLine } from './band-line.js';
import { cuspReach, linesOf } from './weave.js';
import { rosetteOfKey } from './euclidean.js';
import { picToDomMatrix } from './fluid-domain.js';
import { describeIso } from './tc-group.js';
import { verticalPeriodAtOrigin } from './play-own-line.js';
import { toPicIso } from './play-iso.js';
import { refineFrameToPatternLine } from './play-way-near.js';

function normVec3(v) {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-9 && Number.isFinite(l) ? [v[0] / l, v[1] / l, v[2] / l] : [0, 0, 1];
}

function horoPeriod(m, X) {
  if (!m || m.kind !== 'H' || !m.geo || m.st.elementary || !X || !(X[2] > 1e-9)) return 1;
  const Mi = inv(m.st.view);
  let best = Infinity;
  for (const t of tilesWithin(m.geo, 4.5)) {
    if (t.y !== m.st.root || t.par !== 0) continue;
    const G = mul(t.M, Mi);
    if (Math.abs(G[0] + G[4] + G[8] - 3) > 1e-4) continue;
    const gx = apply(G, X);
    const k = gx[2] / X[2];
    if (!(k > 0.5 && k < 2)) continue;
    if (Math.hypot(gx[0] - k * X[0], gx[1] - k * X[1]) > 1e-3 * (1 + Math.abs(gx[2]))) continue;
    const s = Math.sqrt(Math.max(0, 2 * (G[8] - 1))) / X[2];
    if (s > 0.05 && s < best) best = s;
  }
  return Number.isFinite(best) ? best : 1;
}

export function createWayLine({ deps, state, view, weaves, picks, goLine, getTcBase, buildOrbifoldWays }) {
  const { riemannViewOf } = view, { weaveNow, pathDirs, hypLineDirs } = weaves;
  const { cachedGeodesicPeriod, pickMirrorLine, pickOrbitTarget, pickCutTarget } = picks;

  function resolveSlideLine(m, item) {
    const { base } = getTcBase(m);
    if (!base || !item?.M) return null;
    const P = picToDomMatrix(m, base);
    const Mpic = P ? toPicIso(m, P, item.M) : null;
    const what = Mpic ? describeIso(m.kind, Mpic) : null;
    if (!what || what.type !== 'slide') return null;
    if (m.kind === 'H') {
      let fr = frameOfLine(what.axis);
      const len = what.length || 0;
      if (len > 0) {
        const fwd = mul(fr.F, mul(tx(len), fr.Fi));
        const rev = mul(fr.F, mul(tx(-len), fr.Fi));
        if (matDiff(rev, Mpic) < matDiff(fwd, Mpic)) fr = reversed(fr.F, fr.Fi);
      }
      const mirHit = !m.st.elementary ? findLocalPatternLine(m, fr.F, fr.Fi, 'mirror', 1e-3) : null;
      return mirHit ? { ...fr, len, lockKind: 'mirror' } : { ...fr, len };
    }
    if (m.kind === 'E') return { t: what.axis.dir.slice(), len: what.length || 0 };
    return null;
  }

  function resolvePlayDir(parsed, baseLine) {
    const m = deps.page.view.m;
    if (!m || m.kind === 'B' || !parsed) return null;
    const chartKind = deps.page.view.chartKind;
    const uhp = m.kind === 'H' && isHalfPlane(chartKind);
    const uhpAngle = deps.page.view.uhpAngle || 0;
    const sphereChart = typeof deps.getSphereChart === 'function' ? deps.getSphereChart() : 'globe';
    const ec = typeof deps.activeEuclidChart === 'function' ? deps.activeEuclidChart() : 'plane';
    const { meta } = buildOrbifoldWays(m);

    if (parsed.kind === 'deg') {
      const rad = (parsed.deg * Math.PI) / 180;
      const ux = Math.cos(rad), uy = Math.sin(rad);
      if (m.kind === 'H') {
        if (uhp) {
          if (Math.abs(uy) < 0.15) {
            return { horo: true, X: [Math.sin(uhpAngle), Math.cos(uhpAngle), 1], sense: ux >= 0 ? 1 : -1, len: 0 };
          }
          const cosA = Math.cos(uhpAngle), sinA = Math.sin(uhpAngle);
          const tx0 = cosA * ux + sinA * uy, ty0 = -sinA * ux + cosA * uy;
          const F = frameAt(ORIGIN, [tx0, ty0, 0]);
          const vLen = Math.abs(ux) < 1e-3 ? verticalPeriodAtOrigin(m, uhpAngle) : 0;
          return { F, Fi: inv(F), len: vLen };
        }
        if (chartKind === 'band') {
          const bLine = bandPlayLine(m);
          if (!bLine || !bLine.F) return null;
          return ux >= 0 ? bLine : { ...reversed(bLine.F, bLine.Fi || inv(bLine.F)), len: bLine.len };
        }
        const hDirs = hypLineDirs(m);
        let best = null;
        for (const d of hDirs) {
          if (d.d > 0.15) continue;
          const dot = d.t[0] * ux + d.t[1] * uy;
          if (dot >= Math.cos((1.5 * Math.PI) / 180) && (!best || d.d < best.d - 1e-6 || (Math.abs(d.d - best.d) <= 1e-6 && d.len < best.len))) {
            best = d;
          }
        }
        if (best) return { F: best.F.slice(), Fi: best.Fi.slice(), len: best.len };
        const F = frameAt(ORIGIN, [ux, uy, 0]);
        const Fi = inv(F);
        const mirHit = findLocalPatternLine(m, F, Fi, 'mirror', 0.03);
        const patHit = mirHit || findLocalPatternLine(m, F, Fi, 'cut', 0.03);
        if (patHit) {
          const lockKind = mirHit ? 'mirror' : 'cut';
          const exact = inSenseOf(frameOfLine(patHit.n), F);
          const d = lineAt(exact.F, exact.Fi).d;
          const fl = flowAt(exact.F, exact.Fi);
          const sp = Math.hypot(fl[0], fl[1]);
          const dot = sp > 1e-9 ? (fl[0] * ux + fl[1] * uy) / sp : 0;
          if (d <= 0.15 && dot >= Math.cos((1.5 * Math.PI) / 180)) {
            const len = cachedGeodesicPeriod(m, exact.F, lockKind);
            return { F: exact.F, Fi: exact.Fi, len, lockKind };
          }
        }
        return { F, Fi, len: 0 };
      }
      if (m.kind === 'S') {
        if (sphereChart === 'peirce') {
          const len = parsed.deg % 90 === 0 ? PEIRCE_PERIOD : parsed.deg % 45 === 0 ? PEIRCE_TILE * Math.SQRT2 : 0;
          return { t: [ux, uy], len, pan: true };
        }
        return { axis: [-uy, ux, 0], len: 2 * Math.PI };
      }
      if (m.kind === 'E') {
        if (deps.isFrieze(m)) {
          return { t: [ux >= 0 ? 1 : -1, 0], len: baseLine?.len || 0 };
        }
        if (deps.isRosette(m)) {
          if (ec === 'riemann') return { t: [ux, uy], len: 2 * Math.PI };
          const ro = rosetteOfKey(m.st.rosette);
          return { spin: true, sense: ux >= 0 ? -1 : 1, len: (2 * Math.PI) / (ro ? ro.n : 1) };
        }
        const pick = pickDir(pathDirs(), parsed.deg);
        if (pick) return { t: [pick.t[0], pick.t[1]], len: pick.len };
        return { t: [ux, uy], len: 0 };
      }
    }

    if (parsed.kind === 'horo' && m.kind === 'H') {
      const wantF = parsed.param !== null && meta.horos[parsed.param] ? meta.horos[parsed.param].f : null;
      if (uhp && ((parsed.param === null && !cusped(m.st)) || !cusped(m.st))) {
        return { horo: true, X: [Math.sin(uhpAngle), Math.cos(uhpAngle), 1], sense: 1, len: 0 };
      }
      const sc = scene(m, 6, { cache: false });
      const ideal = (sc.ideal || []).filter((c) => !c.tip && (wantF === null || c.f === wantF)).sort((a, b) => a.X[2] - b.X[2]);
      const pick = ideal[0] || (sc.ideal || []).filter((c) => !c.tip).sort((a, b) => a.X[2] - b.X[2])[0];
      if (pick && pick.X) return { horo: true, X: pick.X.slice(), sense: 1, len: horoPeriod(m, pick.X) };
      if (uhp) return { horo: true, X: [Math.sin(uhpAngle), Math.cos(uhpAngle), 1], sense: 1, len: 0 };
      return null;
    }

    if (parsed.kind === 'orbit') {
      const target = pickOrbitTarget(m, meta, parsed.param, parsed.index);
      if (!target) return null;
      const n = target.order || 1;
      if (m.kind === 'H') return { orbit: true, p: unitPt(target.p), sense: 1, len: (2 * Math.PI) / n };
      if (m.kind === 'S') return { axis: [target.p[0], target.p[1], target.p[2]], len: (2 * Math.PI) / n, pan: false };
      if (m.kind === 'E') {
        if (ec === 'riemann') {
          const R = riemannViewOf();
          const disc = deps.getDisc();
          const pv = disc?.paintView?.();
          const ge = pv?.euclidGeom || euclidChartGeom('riemann', pv?.W || 800, pv?.H || 600, { subtype: deps.isRosette(m) ? 'rosette' : 'wallpaper' });
          const stR = ge?.stereoR || 2.1;
          const ax = target.p[0] / stR, ay = target.p[1] / stR, a2 = ax * ax + ay * ay, iv = 1 / (1 + a2);
          const q = [2 * ax * iv, 2 * ay * iv, (1 - a2) * iv];
          const axis = R ? normVec3(apply3(R, q)) : q;
          return { axis, len: (2 * Math.PI) / n, orbit: true };
        }
        return { orbit: true, orbitAt: [target.p[0], target.p[1], 1], sense: 1, len: (2 * Math.PI) / n };
      }
    }

    if (parsed.kind === 'mirror') {
      const hit = pickMirrorLine(m, meta, parsed.param);
      if (hit) {
        if (m.kind === 'H') {
          const fr = refineFrameToPatternLine(m, frameOfLine(hit.what.axis), 'mirror', 1e-3);
          const len = cachedGeodesicPeriod(m, fr.F, 'mirror');
          return { ...fr, len, lockKind: 'mirror' };
        }
        if (m.kind === 'E') {
          const t = hit.what.axis.dir;
          const match = !deps.isRosette(m) && !deps.isFrieze(m) ? pickDir(pathDirs(), ((Math.atan2(t[1], t[0]) * 180) / Math.PI + 360) % 360) : null;
          return { t: [t[0], t[1]], len: match && match.off < 2 ? match.len : (baseLine?.len || 0) };
        }
        if (m.kind === 'S') return { axis: hit.what.axis.slice(), len: 2 * Math.PI, pan: false };
      }
      const sc = scene(m, 4, { cache: false });
      if (m.kind === 'H') {
        let bestN = null, bestD = Infinity;
        for (const l of sc.lines || []) {
          if (!l.mirror || !l.n) continue;
          const d = Math.abs(l.n[2]);
          if (d < bestD) { bestD = d; bestN = l.n; }
        }
        if (!bestN) {
          for (const sg of sc.segs || []) {
            if (!Array.isArray(sg) || sg.length < 2) continue;
            const n = unitLn(mcross(sg[0], sg[1]));
            const d = Math.abs(n[2]);
            if (Number.isFinite(d) && d < bestD) { bestD = d; bestN = n; }
          }
        }
        if (bestN) {
          const fr = refineFrameToPatternLine(m, frameOfLine(bestN), 'mirror', 1e-3);
          const len = cachedGeodesicPeriod(m, fr.F, 'mirror');
          return { ...fr, len, lockKind: 'mirror' };
        }
      } else if (m.kind === 'E') {
        let best = null, bestD = Infinity;
        for (const l of sc.lines || []) {
          if (!l.mirror || !l.t) continue;
          const d = l.p ? Math.hypot(l.p[0], l.p[1]) : 0;
          if (d < bestD) { bestD = d; best = l; }
        }
        if (best) {
          const h = Math.hypot(best.t[0], best.t[1]) || 1;
          const t = [best.t[0] / h, best.t[1] / h];
          const match = !deps.isRosette(m) && !deps.isFrieze(m) ? pickDir(pathDirs(), ((Math.atan2(t[1], t[0]) * 180) / Math.PI + 360) % 360) : null;
          return { t, len: match && match.off < 2 ? match.len : (baseLine?.len || 0) };
        }
      } else if (m.kind === 'S') {
        let best = null, bestD = Infinity;
        for (const mr of sc.mirrors || []) {
          const d = Math.abs(mr.n[2]);
          if (d < bestD) { bestD = d; best = mr; }
        }
        if (best) return { axis: [best.n[0], best.n[1], best.n[2]], len: 2 * Math.PI, pan: false };
      }
    }

    if (parsed.kind === 'handle') {
      const item = parsed.param !== null ? meta.handles[parsed.param] : meta.handles[0];
      const sl = resolveSlideLine(m, item);
      if (sl) return sl;
    }

    if (parsed.kind === 'slide' || parsed.kind === 'trans') {
      const item = parsed.param !== null ? meta.slides[parsed.param] : meta.slides[0];
      const sl = resolveSlideLine(m, item);
      if (sl) return sl;
    }

    if (parsed.kind === 'glide') {
      const { base } = getTcBase(m);
      const item = parsed.param !== null ? meta.glides[parsed.param] : meta.glides[0];
      if (base && item?.M) {
        const P = picToDomMatrix(m, base);
        const Mpic = P ? toPicIso(m, P, item.M) : null;
        const what = Mpic ? describeIso(m.kind, Mpic) : null;
        if (what && what.type === 'glide') {
          const stepLen = what.length || 0;
          if (m.kind === 'H') return { ...frameOfLine(what.axis), len: 2 * stepLen, genLen: stepLen };
          if (m.kind === 'E') {
            const t = what.axis.dir;
            const match = !deps.isRosette(m) && !deps.isFrieze(m) ? pickDir(pathDirs(), ((Math.atan2(t[1], t[0]) * 180) / Math.PI + 360) % 360) : null;
            return { t: [t[0], t[1]], len: match && match.off < 2 ? match.len : 2 * stepLen, genLen: stepLen };
          }
        }
      }
      if (m.kind === 'H' && !m.st.elementary) {
        const W = weaveNow(m);
        const tiles = scene(m, 3.6, { cache: false }).tiles || [];
        if (W) {
          const reach = cuspReach(m, W);
          let best = null;
          for (const l of linesOf(m, W, tiles, 3.2)) {
            const c = W.classes[l.k];
            if (!c || !c.glide || !l.n || reach[l.k] > UPRIGHT.DEEP) continue;
            const d = Math.abs(l.n[2]), len = 2 * c.len;
            if (!best || d < best.d - 1e-6 || (d < best.d + 1e-6 && len < best.len)) best = { d, len, genLen: c.len, n: l.n };
          }
          if (best) return { ...frameOfLine(best.n), len: best.len, genLen: best.genLen };
        }
      } else if (m.kind === 'E') {
        const sc = scene(m, 4, { cache: false });
        let best = null, bestD = Infinity;
        for (const g of sc.glides || []) {
          if (!g.t) continue;
          if (item?.t && Math.abs(g.t[0] * item.t[0] + g.t[1] * item.t[1]) < 0.9) continue;
          const d = g.p ? Math.hypot(g.p[0], g.p[1]) : 0;
          if (d < bestD) { bestD = d; best = g; }
        }
        if (best) {
          const h = Math.hypot(best.t[0], best.t[1]) || 1;
          const len = baseLine?.len || 0;
          return { t: [best.t[0] / h, best.t[1] / h], len, genLen: best.step || (len > 0 ? len / 2 : 0) };
        }
      }
    }

    if (parsed.kind === 'cut') {
      const target = pickCutTarget(m, meta, parsed.param);
      if (target) return target;
    }

    if (parsed.kind === 'spin' || parsed.kind === 'cw' || parsed.kind === 'ccw') {
      const sense = parsed.kind === 'cw' ? -1 : 1;
      if (m.kind === 'S') return { axis: [0, 0, sense], len: 2 * Math.PI, pan: false };
      if (m.kind === 'E') {
        if (deps.isFrieze(m)) return { t: [parsed.kind === 'ccw' ? -1 : 1, 0], len: baseLine?.len || 0 };
        if (deps.isRosette(m)) {
          const ro = rosetteOfKey(m.st.rosette);
          return { spin: true, sense, len: ec === 'riemann' ? 2 * Math.PI : (2 * Math.PI) / (ro ? ro.n : 1) };
        }
        if (ec === 'riemann') return { spin: true, sense, len: 2 * Math.PI };
      }
    }

    return null;
  }

  const pathCtx = (withDirs = true) => {
    const m = deps.page.view.m;
    if (!m || m.kind === 'B') return { kind: 'B' };
    const ctx = {
      kind: m.kind,
      uhp: m.kind === 'H' && isHalfPlane(deps.page.view.chartKind),
      rosette: !!deps.isRosette(m),
      frieze: m.kind === 'E' && !!deps.isFrieze(m),
    };
    if (withDirs) {
      if (m.kind === 'E' && !ctx.rosette && !ctx.frieze) ctx.dirs = pathDirs();
      ctx.resolveDir = (parsed, baseLine) => resolvePlayDir(parsed, baseLine);
    }
    return ctx;
  };

  /** Convert a flat Play line into a sphere-fixed 3D rotation axis in view space on Riemann's sphere (n-1214-213820). */
  function riemannizeLine(line, m) {
    if (!line || !m || m.kind !== 'E') return line;
    const R = riemannViewOf();
    if (!R) return line;
    if (line.spin) {
      return { ...line, axis: normVec3(apply3(R, [0, 0, line.sense || 1])), len: line.len || 2 * Math.PI };
    }
    if (line.axis) return line;
    if (line.t) {
      return { ...line, axis: normVec3(apply3(R, [-line.t[1], line.t[0], 0])), len: 2 * Math.PI };
    }
    return line;
  }

  const lineNow = (opts = null) => {
    const line = goLine(opts);
    const applied = isOwnPath(state.path) ? line : applyPath(line, state.path, pathCtx());
    return riemannizeLine(applied, deps.page.view.m);
  };

  return { pathCtx, riemannizeLine, lineNow };
}
