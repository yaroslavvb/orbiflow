// play-dial.js — the dial of the path's dialog: the angles it stops at, which of them lie along a closed line, and where
// its hands stand (pathDial).

import { isHalfPlane } from './plan-pattern.js';
import { computePlayDirDeg } from './play-meters.js';
import { angOf } from './play-path.js';
import { goingSlide } from './play-state.js';

// The angles that are always there: eight of them, and four in the half-plane.
const CANONICAL_8 = [0, 45, 90, 135, 180, 225, 270, 315];
const CANONICAL_4 = [0, 90, 180, 270];

// What the dial stops at, { lineTicks, ticks, tickPoints }, in whole degrees: `ticks`, all of them; `lineTicks`, those along
// a closed line; `tickPoints`, { deg, angle, line }, each with the angle it means and whether a line lies there.

/** No line: the angles alone. */
const plainStops = (ticks) => ({ lineTicks: [], ticks, tickPoints: ticks.map((deg) => ({ deg, angle: deg, line: false })) });

/** A strip has its two ways. */
const stripStops = () => ({ lineTicks: [0, 180], ticks: [0, 180], tickPoints: [{ deg: 0, angle: 0, line: true }, { deg: 180, angle: 180, line: true }] });

/** The directions of closed lines ([{ t }], play-weave.js), and beside them the angles that are always there. */
function lineStops(dirs, always) {
  const byDeg = new Map();
  for (const d of dirs) {
    const angle = angOf(d.t), deg = Math.round(angle) % 360;
    if (!byDeg.has(deg)) byDeg.set(deg, angle);
  }
  const lineTicks = [...byDeg.keys()].sort((a, b) => a - b);
  const ticks = [...new Set([...always, ...lineTicks])].sort((a, b) => a - b);
  return { lineTicks, ticks, tickPoints: ticks.map((deg) => ({ deg, angle: byDeg.has(deg) ? byDeg.get(deg) : deg, line: byDeg.has(deg) })) };
}

export function createPlayDial({ deps, state, view, weaves, goLine, lineNow }) {
  const { playViewKey, playPoseSig } = view, { pathDirs, hypLineDirs } = weaves;
  let dialCache = { key: '', stops: null };

  function stopsOf(m) {
    const chartKind = deps.page.view.chartKind;
    if (m.kind === 'S') return plainStops(CANONICAL_8.slice());
    if (m.kind === 'H') {
      if (chartKind === 'band') return stripStops();
      return isHalfPlane(chartKind) ? plainStops(CANONICAL_4.slice()) : lineStops(hypLineDirs(m), CANONICAL_8);
    }
    if (deps.isRosette(m)) return plainStops(view.euclidChart() === 'riemann' ? CANONICAL_8.slice() : []);
    return deps.isFrieze(m) ? stripStops() : lineStops(pathDirs(), []);
  }

  /** The dial's stops for the picture as it stands: worked out once, until it stands otherwise. */
  function stopsNow() {
    const m = deps.page.view.m;
    if (!m || m.kind === 'B') return plainStops([]);
    const key = `${playViewKey(m)}|${playPoseSig(m)}`;
    if (dialCache.key !== key) dialCache = { key, stops: stopsOf(m) };
    return dialCache.stops;
  }

  const pathLineTicks = () => stopsNow().lineTicks.slice();

  const pathTicks = () => stopsNow().ticks.slice();

  /** Which way the page's own line goes, in degrees; and which way the slide does, or would. */
  const ownDir = () => computePlayDirDeg({ kind: 'go', ...goLine() }, deps.page.view.m?.kind);
  const activeDir = () => {
    const q = goingSlide(state);
    return computePlayDirDeg({ kind: 'go', ...(q && !q.resync ? q : lineNow()) }, deps.page.view.m?.kind);
  };

  function pathDial() {
    const { ticks, lineTicks, tickPoints } = stopsNow(), active = activeDir(), q = goingSlide(state);
    return { ticks, lineTicks, tickPoints, ownDir: ownDir(), activeDir: active, orbitDeg: q ? -(((q.orbitAng || 0) * 180) / Math.PI) : 0 };
  }

  return { pathLineTicks, pathTicks, ownDir, activeDir, pathDial };
}
