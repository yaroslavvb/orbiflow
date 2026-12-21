// play-dial.js — the dial of the path's dialog: the angles it stops at, which of them lie along a closed line, and where
// its hands stand (pathDial).

import { isHalfPlane } from './plan-pattern.js';
import { computePlayDirDeg } from './play-meters.js';

const CANONICAL_8 = [0, 45, 90, 135, 180, 225, 270, 315];

const CANONICAL_4 = [0, 90, 180, 270];

const dirAngle = (d) => ((Math.atan2(d.t[1], d.t[0]) * 180) / Math.PI + 360) % 360;

export function createPlayDial({ deps, state, view, weaves, goLine, lineNow }) {
  const { playViewKey, playPoseSig } = view, { pathDirs, hypLineDirs } = weaves;
  let dialCache = { key: '', dirs: null, lineTicks: [], ticks: [], tickPoints: [] };

  function computeDialData(m) {
    if (!m || m.kind === 'B') return { lineTicks: [], ticks: [], tickPoints: [] };
    const key = `${playViewKey(m)}|${playPoseSig(m)}`;
    if (dialCache.key === key) return dialCache;
    let lineTicks = [], ticks = [], tickPoints = [];
    if (m.kind === 'H') {
      if (deps.page.view.chartKind === 'band') {
        ticks = [0, 180]; lineTicks = [0, 180];
        tickPoints = [{ deg: 0, angle: 0, line: true }, { deg: 180, angle: 180, line: true }];
      } else if (isHalfPlane(deps.page.view.chartKind)) {
        ticks = CANONICAL_4.slice();
        tickPoints = ticks.map((deg) => ({ deg, angle: deg, line: false }));
      } else {
        const dirs = hypLineDirs(m);
        const byDeg = new Map();
        for (const d of dirs) {
          const ang = dirAngle(d), deg = Math.round(ang) % 360;
          if (!byDeg.has(deg)) byDeg.set(deg, ang);
        }
        lineTicks = [...byDeg.keys()].sort((a, b) => a - b);
        ticks = [...new Set([...CANONICAL_8, ...lineTicks])].sort((a, b) => a - b);
        tickPoints = ticks.map((deg) => ({ deg, angle: byDeg.has(deg) ? byDeg.get(deg) : deg, line: byDeg.has(deg) }));
      }
    } else if (m.kind === 'E') {
      if (deps.isRosette(m)) {
        const ec = typeof deps.activeEuclidChart === 'function' ? deps.activeEuclidChart() : 'plane';
        ticks = ec === 'riemann' ? CANONICAL_8.slice() : [];
        tickPoints = ticks.map((deg) => ({ deg, angle: deg, line: false }));
      } else if (deps.isFrieze(m)) {
        ticks = [0, 180]; lineTicks = [0, 180];
        tickPoints = [{ deg: 0, angle: 0, line: true }, { deg: 180, angle: 180, line: true }];
      } else {
        const dirs = pathDirs();
        const byDeg = new Map();
        for (const d of dirs) {
          const ang = dirAngle(d), deg = Math.round(ang) % 360;
          if (!byDeg.has(deg)) byDeg.set(deg, ang);
        }
        lineTicks = [...byDeg.keys()].sort((a, b) => a - b);
        ticks = lineTicks.slice();
        tickPoints = ticks.map((deg) => ({ deg, angle: byDeg.get(deg), line: true }));
      }
    } else if (m.kind === 'S') {
      ticks = CANONICAL_8.slice();
      tickPoints = ticks.map((deg) => ({ deg, angle: deg, line: false }));
    }
    dialCache = { key, lineTicks, ticks, tickPoints };
    return dialCache;
  }

  const pathLineTicks = () => computeDialData(deps.page.view.m).lineTicks.slice();

  const pathTicks = () => computeDialData(deps.page.view.m).ticks.slice();

  /** Which way the page's own line goes, in degrees; and which way the slide does, or would. */
  const ownDir = () => computePlayDirDeg({ kind: 'go', ...goLine() }, deps.page.view.m?.kind);
  const activeDir = () => {
    const q = state.play && state.play.kind === 'go' && !state.play.resync ? state.play : lineNow();
    return computePlayDirDeg({ kind: 'go', ...q }, deps.page.view.m?.kind);
  };

  function pathDial() {
    const d = computeDialData(deps.page.view.m), active = activeDir(), q = state.play;
    return {
      ticks: d.ticks,
      lineTicks: d.lineTicks,
      tickPoints: d.tickPoints,
      ownDir: ownDir(),
      activeDir: active,
      orbitDeg: q && q.kind === 'go' ? -(((q.orbitAng || 0) * 180) / Math.PI) : 0,
    };
  }

  return { pathLineTicks, pathTicks, ownDir, activeDir, pathDial };
}
