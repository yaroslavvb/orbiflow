// play-way-line.js — the line Play goes along when its path names a way or an angle: lineOfPath. lineNow() is the line of
// the path as it stands, the page's own (play-own-line.js) where the path names none. isOnChosen(q): does a ride go along
// the way that he chose by its name?

import { isHalfPlane } from './plan-pattern.js';
import { euclidChartGeom } from './euclid-chart.js';
import { apply3 } from './gl-math.js';
import { frameOfLine, findLocalPatternLine } from './play-line.js';
import { angOf, pickDir, isOwnPath, applyPath, parseWayDir } from './play-path.js';
import { reversed } from './play-keep.js';
import { tiltOf } from './play-view.js';
import { slideOn, matDiff, unitPt } from './hyp.js';
import { cusped } from './tree.js';
import { bandPlayLine } from './band-line.js';
import { picToDomMatrix } from './fluid-domain.js';
import { describeIso } from './tc-group.js';
import { rosetteLap } from './play-own-line.js';
import { seenIso, toPicIso } from './play-iso.js';
import { cuspNear, horoFeature, horoStep, itemOf, mirrorNear, refineFrameToPatternLine } from './play-way-near.js';
import { createWayAngle, horoUp } from './play-way-angle.js';
import { inTime } from './play-onto.js';
import { isAlong, isMiddles } from './play-told.js';
import { goingSlide, pathMeant } from './play-state.js';

const TURN = 2 * Math.PI;

function normVec3(v) {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-9 && Number.isFinite(l) ? [v[0] / l, v[1] / l, v[2] / l] : [0, 0, 1];
}

export function createWayLine({ deps, state, view, weaves, picks, goLine, getTcBase, buildOrbifoldWays }) {
  const { riemannViewOf, onBall, onInverted } = view;
  const { cachedGeodesicPeriod, pickMirrorLine, pickOrbitTarget, pickCutTarget, glideNear } = picks;
  const { lineAtAngle, lineOfDot, lineBack, leadsPast, dialCenter } = createWayAngle({ deps, state, view, weaves, picks });
  const onHalfPlane = (m) => m.kind === 'H' && isHalfPlane(deps.page.view.chartKind);

  /** The line of a path's way or angle (play-path.js, parseWayDir). baseLine: the page's own. Null where the way is none of this surface's. */
  function lineOfPath(way, baseLine) {
    const m = deps.page.view.m;
    if (!m || m.kind === 'B' || !way) return null;
    const { kind, param } = way;
    if (view.onTubeRing() && !/^(deg|cut|mirror)$/.test(kind)) return roundTheRing(m, kind);
    const { meta } = buildOrbifoldWays(m, kind, false);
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

  /** The same as a ride has it: with the name of the way that it is. */
  const lineByName = (way, baseLine) => { const line = lineOfPath(way, baseLine); return line && way.kind !== 'deg' ? { ...line, named: way.token } : line; };

  /**
   * Does the ride q go along the way that he chose by its name, whichever copy of that it is on, and whichever way round? (Spin is about the middle of the view, and about no place of the ball. And a way that has no line in this view, the half-plane's horocycle on the disc say, or the one round a mirror's corner at
   * infinity, has its name while Play goes along the page's own line for it, until a swipe leads it off)
   */
  function isOnChosen(q) {
    const m = deps.page.view.m, way = parseWayDir(state.chosen.dir);
    if (m.kind === 'S' && way.kind === 'spin') return isMiddles(q.axis);
    const own = lineOfPath(way, null);
    return own ? isAlong(m, q, own, () => getTcBase(m)) : !q.isSwiped;
  }

  /** A tube's ring goes round, against the clock as the band goes to the left, which is Play's own way there: and so under a turn about a point of 22f, which would open it. (The flat strips' ring goes round under theirs too: page-camera.js, turnFlat) */
  function roundTheRing(m, kind) {
    const { F, Fi, len } = bandPlayLine(m);
    return (kind === 'cw') === (F[0] < 0) ? { ...reversed(F, Fi), len } : { F, Fi, len };
  }

  /** How long a flat slide the way t is until the pattern stands as it stood, if a closed line runs that way; else `otherwise`. */
  function lenAlong(m, t, otherwise) {
    const closed = !deps.isRosette(m) && !deps.isFrieze(m) ? pickDir(weaves.pathDirs(), angOf(t)) : null;
    return closed && closed.off < 2 ? closed.len : otherwise;
  }

  /** Round the cusp nearest the middle, the feature f's if one is in sight. In the half-plane of a surface that has none: level. */
  function lineOfHoro(m, f) {
    if (m.kind !== 'H') return null;
    const level = onHalfPlane(m) ? horoUp(tiltOf(deps)) : null;
    if (level && !cusped(m.st)) return level;
    const cusp = cuspNear(m, f) || (f !== null && cuspNear(m, null));
    return cusp ? { horo: true, X: cusp.X.slice(), sense: 1, len: horoStep(m, cusp.X) || 1 } : level;
  }

  function lineOfOrbit(m, target) {
    if (!target) return null;
    const { p } = target, len = TURN / (target.order || 1);
    if (m.kind === 'H') return { orbit: true, p: unitPt(p), sense: 1, len };
    if (m.kind === 'S') return { axis: [p[0], p[1], p[2]], len, pan: false };
    if (onBall()) return { axis: onRiemann(m, p), len, orbit: true };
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
    const by = (s) => slideOn(fr.F, fr.Fi, s);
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
      if (m.kind === 'E') { const { dir: t, at } = what.axis; return { t: [t[0], t[1]], p: at, len: lenAlong(m, t, 2 * step), genLen: step }; }
    }
    const near = glideNear(m, item);
    if (!near) return null;
    // (and how far the glides of the surface go, for the name stands for all of them: play-told.js, isGlidesOwn)
    if (m.kind === 'H') return { ...frameOfLine(near.n), len: 2 * near.len, genLen: near.len, glides: weaves.weaveNow(m).classes.filter((c) => c.glide).map((c) => c.len) };
    const len = baseLine?.len || 0;
    return { t: near.t, p: near.p, len, genLen: near.step || (len > 0 ? len / 2 : 0) };
  }

  /** Turned about the middle, or a frieze along its strip: 'spin', 'cw' and 'ccw'. */
  function lineOfSpin(m, kind, baseLine) {
    const sense = kind === 'cw' ? -1 : 1;
    if (m.kind === 'S') return { axis: [0, 0, sense], len: TURN, pan: false };
    if (m.kind !== 'E') return null;
    if (deps.isFrieze(m)) return { t: [kind === 'ccw' ? -1 : 1, 0], len: baseLine?.len || 0 };
    if (deps.isRosette(m)) return { spin: true, sense, len: onBall() ? TURN : rosetteLap(m) };
    return onBall() || onInverted() ? { spin: true, sense, len: TURN } : null;
  }

  /** What the surface and its chart let a path do (play-path.js, pathCan and applyPath). */
  const pathCtx = (withDirs = true) => {
    const m = deps.page.view.m;
    if (!m || m.kind === 'B') return { kind: 'B' };
    const ctx = { kind: m.kind, uhp: onHalfPlane(m), rosette: !!deps.isRosette(m), frieze: m.kind === 'E' && !!deps.isFrieze(m) };
    if (withDirs) {
      if (m.kind === 'E' && !ctx.rosette && !ctx.frieze) ctx.dirs = weaves.pathDirs();
      ctx.resolveDir = lineByName;
    }
    return ctx;
  };

  /**
   * Convert a flat Play line into a sphere-fixed 3D rotation axis in view space on Riemann's sphere (n-1214-213820). The inverted plane has it of the turn about infinity alone: along any other line the ball, which is 128 times larger than the
   * picture there, would take infinity out of the pane in seconds, and bring it back in an hour.
   */
  function riemannizeLine(line, m) {
    if (!line || !m || m.kind !== 'E' || (onInverted() && !line.spin)) return line;
    const R = riemannViewOf();
    if (!R) return line;
    if (line.spin) {
      return { ...line, axis: normVec3(apply3(R, [0, 0, line.sense || 1])), len: line.len || 2 * Math.PI };
    }
    if (line.axis) return line;
    if (line.t) {
      // (a glide too goes once round in a period, as a slide and a mirror do: until Tue 29 Dec 2026 its step on the plane was taken for an angle, and one round took 38 s for 6)
      return { ...line, axis: normVec3(apply3(R, [-line.t[1], line.t[0], 0])), len: 2 * Math.PI, genLen: undefined };
    }
    return line;
  }

  /** The way of a dot turned round: led over to the same line, and gone along the other way. */
  const backwards = ({ F, Fi, t, over, ...line }) => (F ? { ...line, ...reversed(F, Fi), over: { ...over, to: reversed(over.to).F, gone: -over.gone } } : { ...line, t: t.map((v) => -v), over: { ...over, gone: -over.gone } });

  /**
   * The way of the dot that has just been pressed, gone along as the pace says, there or back: null where the path's angle says enough, or nobody has pressed one (state.isPressed). A slide that goes on keeps its time. (What the line says of its legs is told of the picture as it lies, and is no more so once that is led over.)
   */
  function lineOfPress() {
    const { dir, rate } = state.path, m = deps.page.view.m;
    if (!(state.isPressed && typeof dir === 'number' && (m?.kind === 'H' || m?.kind === 'E'))) return null;
    deps.settleAll();                                                        // (told by the tile in its middle the picture has all its digits)
    const c = dialCenter(m), dot = c && lineOfDot(m, dir, c);
    if (!dot) return null;
    const line = rate < 0 ? backwards(dot) : dot, since = view.sincePlace(goingSlide(state), c.p), then = since && view.afterPlace(line, since.secs, line.over.gone);
    return { ...inTime(line, then && { ...then, isIt: since.isIt, pace: view.goSpeed(line) }, Math.abs(rate)), legs: null };
  }

  const lineNow = (opts = null) => {
    const line = goLine(opts), path = pathMeant(state);
    const applied = isOwnPath(path) ? line : applyPath(line, path, pathCtx());
    return riemannizeLine(applied, deps.page.view.m);
  };

  return { pathCtx, riemannizeLine, lineNow, lineOfPress, lineBack, leadsPast, dialCenter, isOnChosen };
}
