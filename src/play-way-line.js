// play-way-line.js — the line Play goes along when its path names a way or an angle: lineOfPath. lineNow() is the line of
// the path as it stands, the page's own (play-own-line.js) where the path names none.

import { isHalfPlane } from './plan-pattern.js';
import { euclidChartGeom } from './euclid-chart.js';
import { apply3 } from './gl-math.js';
import { frameOfLine, findLocalPatternLine } from './play-line.js';
import { pickDir, isOwnPath, applyPath } from './play-path.js';
import { reversed } from './play-keep.js';
import { inv, mul, apply, tx, matDiff, unitPt } from './hyp.js';
import { tilesWithin, cusped } from './tree.js';
import { scene } from './pattern.js';
import { picToDomMatrix } from './fluid-domain.js';
import { describeIso } from './tc-group.js';
import { rosetteLap } from './play-own-line.js';
import { seenIso, toPicIso } from './play-iso.js';
import { cuspNear, horoFeature, itemOf, mirrorNear, refineFrameToPatternLine } from './play-way-near.js';
import { createWayAngle, horoUp } from './play-way-angle.js';

const TURN = 2 * Math.PI;

function normVec3(v) {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-9 && Number.isFinite(l) ? [v[0] / l, v[1] / l, v[2] / l] : [0, 0, 1];
}

/** How far a slide goes round the ideal point X until the pattern stands as it stood: the least step of the cusp there; 1 where none is found. */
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
  const { riemannViewOf, euclidChart } = view;
  const { cachedGeodesicPeriod, pickMirrorLine, pickOrbitTarget, pickCutTarget, glideNear } = picks;
  const { lineAtAngle } = createWayAngle({ deps, view, weaves, picks });
  const onHalfPlane = (m) => m.kind === 'H' && isHalfPlane(deps.page.view.chartKind);

  /** The line of a path's way or angle (play-path.js, parseWayDir). baseLine: the page's own. Null where the way is none of this surface's. */
  function lineOfPath(way, baseLine) {
    const m = deps.page.view.m;
    if (!m || m.kind === 'B' || !way) return null;
    const { meta } = buildOrbifoldWays(m), { kind, param } = way;
    switch (kind) {
      case 'deg': return lineAtAngle(m, way.deg, baseLine);
      case 'horo': return lineOfHoro(m, horoFeature(meta, param));
      case 'orbit': return lineOfOrbit(m, pickOrbitTarget(m, meta, param, way.index));
      case 'mirror': return lineOfMirror(m, pickMirrorLine(m, meta, param), baseLine);
      case 'handle': return lineOfSlide(m, itemOf(meta.handles, param));
      case 'slide': case 'trans': return lineOfSlide(m, itemOf(meta.slides, param));
      case 'glide': return lineOfGlide(m, itemOf(meta.glides, param), baseLine);
      case 'cut': return pickCutTarget(m, meta, param);
      default: return lineOfSpin(m, kind, baseLine);
    }
  }

  /** How long a flat slide the way t is until the pattern stands as it stood, if a closed line runs that way; else `otherwise`. */
  function lenAlong(m, t, otherwise) {
    const closed = !deps.isRosette(m) && !deps.isFrieze(m) ? pickDir(weaves.pathDirs(), ((Math.atan2(t[1], t[0]) * 180) / Math.PI + 360) % 360) : null;
    return closed && closed.off < 2 ? closed.len : otherwise;
  }

  /** Round the cusp nearest the middle, the feature f's if one is in sight. In the half-plane of a surface that has none: level. */
  function lineOfHoro(m, f) {
    if (m.kind !== 'H') return null;
    const level = onHalfPlane(m) ? horoUp(deps.page.view.uhpAngle || 0) : null;
    if (level && !cusped(m.st)) return level;
    const sc = scene(m, 6, { cache: false }), cusp = cuspNear(sc, f) || cuspNear(sc, null);
    return cusp && cusp.X ? { horo: true, X: cusp.X.slice(), sense: 1, len: horoPeriod(m, cusp.X) } : level;
  }

  function lineOfOrbit(m, target) {
    if (!target) return null;
    const { p } = target, len = TURN / (target.order || 1);
    if (m.kind === 'H') return { orbit: true, p: unitPt(p), sense: 1, len };
    if (m.kind === 'S') return { axis: [p[0], p[1], p[2]], len, pan: false };
    if (euclidChart() === 'riemann') return { axis: onRiemann(m, p), len, orbit: true };
    return { orbit: true, orbitAt: [p[0], p[1], 1], sense: 1, len };
  }

  /** Where a point of the flat picture is on Riemann's sphere, as the sphere is turned. */
  function onRiemann(m, p) {
    const R = riemannViewOf(), pv = deps.getDisc()?.paintView?.();
    const ge = pv?.euclidGeom || euclidChartGeom('riemann', pv?.W || 800, pv?.H || 600, { subtype: deps.isRosette(m) ? 'rosette' : 'wallpaper' });
    const stR = ge?.stereoR || 2.1, ax = p[0] / stR, ay = p[1] / stR, a2 = ax * ax + ay * ay, iv = 1 / (1 + a2);
    const q = [2 * ax * iv, 2 * ay * iv, (1 - a2) * iv];
    return R ? normVec3(apply3(R, q)) : q;
  }

  function lineOfMirror(m, hit, baseLine) {
    const axis = hit ? hit.what.axis : mirrorNear(m);
    if (!axis) return null;
    if (m.kind === 'S') return { axis: axis.slice(), len: TURN, pan: false };
    if (m.kind === 'E') return { t: [axis.dir[0], axis.dir[1]], len: lenAlong(m, axis.dir, baseLine?.len || 0) };
    const fr = refineFrameToPatternLine(m, frameOfLine(axis), 'mirror', 1e-3);
    return { ...fr, len: cachedGeodesicPeriod(m, fr.F, 'mirror'), lockKind: 'mirror' };
  }

  /** Along the axis of one of the group's slides, the way it slides. */
  function lineOfSlide(m, item) {
    const { base } = getTcBase(m), Mpic = base && item?.M ? toPicIso(m, picToDomMatrix(m, base), item.M) : null;
    const what = Mpic ? describeIso(m.kind, Mpic) : null;
    if (!what || what.type !== 'slide') return null;
    const len = what.length || 0;
    if (m.kind === 'E') return { t: what.axis.dir.slice(), len };
    if (m.kind !== 'H') return null;
    let fr = frameOfLine(what.axis);
    const by = (s) => mul(fr.F, mul(tx(s), fr.Fi));
    if (len > 0 && matDiff(by(-len), Mpic) < matDiff(by(len), Mpic)) fr = reversed(fr.F, fr.Fi);
    const onMirror = !m.st.elementary && findLocalPatternLine(m, fr.F, fr.Fi, 'mirror', 1e-3);
    return onMirror ? { ...fr, len, lockKind: 'mirror' } : { ...fr, len };
  }

  /** Along a glide's axis, the group's own or the picture's. The pattern stands as it stood after two of them, and the pace is made from one. */
  function lineOfGlide(m, item, baseLine) {
    const { base } = getTcBase(m), what = base && item?.M ? seenIso(m, picToDomMatrix(m, base), item.M) : null;
    if (what && what.type === 'glide') {
      const step = what.length || 0;
      if (m.kind === 'H') return { ...frameOfLine(what.axis), len: 2 * step, genLen: step };
      if (m.kind === 'E') { const t = what.axis.dir; return { t: [t[0], t[1]], len: lenAlong(m, t, 2 * step), genLen: step }; }
    }
    const near = glideNear(m, item);
    if (!near) return null;
    if (m.kind === 'H') return { ...frameOfLine(near.n), len: 2 * near.len, genLen: near.len };
    const len = baseLine?.len || 0;
    return { t: near.t, len, genLen: near.step || (len > 0 ? len / 2 : 0) };
  }

  /** Turned about the middle, or a frieze along its strip: 'spin', 'cw' and 'ccw'. */
  function lineOfSpin(m, kind, baseLine) {
    const sense = kind === 'cw' ? -1 : 1;
    if (m.kind === 'S') return { axis: [0, 0, sense], len: TURN, pan: false };
    if (m.kind !== 'E') return null;
    if (deps.isFrieze(m)) return { t: [kind === 'ccw' ? -1 : 1, 0], len: baseLine?.len || 0 };
    const onBall = euclidChart() === 'riemann';
    if (deps.isRosette(m)) return { spin: true, sense, len: onBall ? TURN : rosetteLap(m) };
    return onBall ? { spin: true, sense, len: TURN } : null;
  }

  /** What the surface and its chart let a path do (play-path.js, pathCan and applyPath). */
  const pathCtx = (withDirs = true) => {
    const m = deps.page.view.m;
    if (!m || m.kind === 'B') return { kind: 'B' };
    const ctx = { kind: m.kind, uhp: onHalfPlane(m), rosette: !!deps.isRosette(m), frieze: m.kind === 'E' && !!deps.isFrieze(m) };
    if (withDirs) {
      if (m.kind === 'E' && !ctx.rosette && !ctx.frieze) ctx.dirs = weaves.pathDirs();
      ctx.resolveDir = lineOfPath;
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
