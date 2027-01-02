// play-dial.js — the dial of the path's dialog: the angles it stops at, which of them lie along a closed line, and where
// its hands stand (pathDial).

import { isHalfPlane } from './plan-pattern.js';
import { computePlayDirDeg } from './play-meters.js';
import { angOf } from './play-path.js';
import { isLedOff } from './play-state.js';
import { sheetOf } from './sphere-chart.js';
import { liesLevel } from './chart-kinds.js';
import { turnOf, turnedWay } from './play-view.js';
import { dot3, scale3 } from './gl-math.js';
import { apart, headingOf, kinOf, waysHere } from './play-ball.js';
import { asCentered } from './play-onto.js';
import { inv } from './hyp.js';

// The angles that are always there: eight of them, and four in the half-plane. (On a ball only those that no larger dot is so near to, in degrees: there is no room for both. As in Orbiflow Mini, mini/ui/dial.js.)
const CANONICAL_8 = [0, 45, 90, 135, 180, 225, 270, 315];
const CANONICAL_4 = [0, 90, 180, 270];
const ROOM = 9;

// What the dial stops at, { lineTicks, ticks, tickPoints }, in whole degrees: `ticks`, all of them; `lineTicks`, those along
// a closed line; `tickPoints`, { deg, angle, line }, each with the angle it means and whether a line lies there; and `lit`, which of
// them the path's own number means, where that is not the nearest.

/** No line: the angles alone. */
const plainStops = (ticks) => ({ lineTicks: [], ticks, tickPoints: ticks.map((deg) => ({ deg, angle: deg, line: false })) });

/** These angles and no others, each along a closed line. */
const ownStops = (degs) => ({ lineTicks: degs.slice(), ticks: degs.slice(), tickPoints: degs.map((deg) => ({ deg, angle: deg, line: true })) });
/** A strip has its two ways. */
const stripStops = () => ownStops([0, 180]);
/** Of the points of a dial, each { deg, angle, line }, in the order round it. lit: the one that the path's number means, where that is not the nearest. */
function stopsOfPoints(points, lit = null) {
  const tickPoints = points.map(({ deg, angle, line }) => ({ deg, angle, line })).sort((a, b) => a.deg - b.deg);
  return { lineTicks: tickPoints.filter(({ line }) => line).map(({ deg }) => deg), ticks: tickPoints.map(({ deg }) => deg), tickPoints, lit };
}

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

export function createPlayDial({ deps, state, view, weaves, goLine, lineNow, lineOfPress, dialCenter, slideThere }) {
  const { playViewKey, playPoseSig } = view, { pathDirs, hypLineDirs } = weaves;
  let dialCache = { key: '', stops: null }, kept = { key: '', stops: null };
  /** What Play goes along, or would if it set out now (play-start.js); and while it waits for the pattern to be in sight, what it goes on along then. (A swipe that turns it off a way with a name goes the way that it goes: its line is still to be found, and by the path it would be the old one) */
  const lineHere = () => { const q = slideThere(); return q && (!q.resync || isLedOff(state)) ? q : view.lineStopped(deps.page.view.m) ?? lineOfPress() ?? lineNow(); };

  function stopsOf(m) {
    const chartKind = deps.page.view.chartKind;
    if (m.kind === 'S') return ballStops(m);
    if (m.kind === 'H') {
      return withOwn(liesLevel(chartKind) ? stripStops() : isHalfPlane(chartKind) ? plainStops(CANONICAL_4.slice()) : linesHere(m));
    }
    if (deps.isRosette(m)) return plainStops(view.onBall() ? CANONICAL_8.slice() : []);
    return withOwn(deps.isFrieze(m) ? stripStops() : lineStops(pathDirs(), []));
  }

  /** The picture as it lies with the center in the middle that the dial is about, or as it does where there is none: the dots are the ways from there, whatever moment they are looked at (play-onto.js). */
  function centered(m) { const c = dialCenter(m); return c && c.off > 1e-6 ? asCentered(m, c).m : m; }
  /** The dots of the disc. (As Play goes from center to center that picture is the same: so they are looked for once in a leg or two, and not in every picture) */
  function linesHere(m) {
    const own = centered(m), key = `${playViewKey(own)}|${playPoseSig(own)}|${turnOf(deps)}`;
    if (kept.key !== key) kept = { key, stops: lineStops(hypLineDirs(own).map((d) => ({ ...d, t: turnedWay(d.t, turnOf(deps)) })), CANONICAL_8) };
    return kept.stops;
  }

  /**
   * And the way that Play goes by the path's own angle, or would: one of these dots where that lies along the same line, and else a dot of its own, which is lit. After a swipe over a wallpaper it is no closed line's, and on the disc a hand may have carried its line so far aside, or
   * a dot lead to a next center by a line that the weave does not know. (Until Wed 30 Dec 2026 the nearest of the others was lit then, up to half a right angle beside it. And in the half-plane, whose dial has four, until Thu 31 Dec; on the band and on a strip, which have two, straight down had the one to the
   * right for the nearest, and Play goes to the left.)
   */
  function withOwn(stops) {
    const own = view.onBall() ? null : pathStop(), near = own && stops.tickPoints.filter(({ angle }) => apart(angle, own.angle) <= 0.5).sort((a, b) => apart(a.angle, own.angle) - apart(b.angle, own.angle))[0];
    return !own ? stops : near ? { ...stops, lit: near.deg } : stopsOfPoints([...stops.tickPoints.filter(({ deg }) => deg !== own.deg), own], own.deg);
  }

  /**
   * A ball's: a larger dot for each way to a next center, at its own angle (play-ball.js), the way that Play goes or would go by the path's own number, and the points of the compass where there is room beside them. On a sheet the ways are the sheet's own, along which it
   * comes round: eight on Peirce's square, twelve on Lee's triangle, two on Mercator's strip (sphere-chart.js), where every number means one of the two: 270 the one to the left, and that is not nearer than the other.
   */
  function ballStops(m) {
    const sheet = view.onMap() ? sheetOf(deps.getSphereChart()) : null, own = pathStop(), dot = (angle, line) => ({ deg: Math.round(angle) % 360, angle, line });
    if (sheet) {
      const ways = sheet.ways.map((deg) => dot(deg, true)), its = own && (ways.find(({ angle }) => apart(angle, own.angle) <= 0.5) ?? own);
      return stopsOfPoints(!its || ways.includes(its) ? ways : [...ways, its], its?.deg);
    }
    const others = waysHere(m, kinOf(m, slideThere())).filter(({ axis }) => !own || dot3(axis, own.axis) < 1 - 1e-6), all = [...others.map(({ angle }) => dot(angle, true)), ...(own ? [own] : [])];
    return stopsOfPoints([...all, ...CANONICAL_8.filter((at) => all.every(({ deg }) => apart(deg, at) > ROOM)).map((at) => dot(at, false))]);
  }

  /** The path's own number as Play goes by it now, or would: a larger dot where it leads from center to center on a ball, or along a closed line. Null: the path has none. */
  function pathStop() {
    const { dir, rate } = view.pathHere(), sense = Math.sign(rate), { kind } = deps.page.view.m;
    if (typeof dir !== 'number') return null;
    const line = lineHere(), angle = !line ? null : kind === 'S' ? headingOf(line) : onScreen(computePlayDirDeg({ kind: 'go', ...line, ...(line.over?.to && { F: line.over.to, Fi: inv(line.over.to) }) }, kind));
    return angle === null ? null : { deg: dir, angle: (angle + (sense < 0 ? 540 : 360)) % 360, line: kind !== 'S' ? line.len > 0 : line.legs ? !!line.legs.list : !!line.kin, axis: line.axis && scale3(line.axis, sense) };
  }

  /** An angle in the picture's frame, in degrees, as the screen has it. */
  function onScreen(deg) {
    const turn = deps.page.view.m?.kind === 'H' ? (turnOf(deps) * 180) / Math.PI : 0;
    if (deg === null || !turn) return deg;
    const at = Math.round((((((deg + turn) % 360) + 540) % 360) - 180) * 10) / 10;
    return at === -180 ? 180 : at;
  }

  /** The dial's stops for the picture as it stands: worked out once, until it stands otherwise. */
  function stopsNow() {
    const m = deps.page.view.m;
    if (!m || m.kind === 'B') return plainStops([]);
    const q = slideThere(), { dir, rate } = view.pathHere(), key = `${playViewKey(m)}|${playPoseSig(m)}|${turnOf(deps)}|${dir}|${rate < 0}|${!!q && !q.resync}|${state.isPressed}`;
    if (dialCache.key !== key) dialCache = { key, stops: stopsOf(m) };
    return dialCache.stops;
  }

  const pathLineTicks = () => stopsNow().lineTicks.slice();

  const pathTicks = () => stopsNow().ticks.slice();

  /** Which way the page's own line goes, in degrees; and which way the slide does, or would. */
  const ownDir = () => onScreen(computePlayDirDeg({ kind: 'go', ...goLine() }, deps.page.view.m?.kind));
  const dirOf = (line) => onScreen(computePlayDirDeg({ kind: 'go', ...line }, deps.page.view.m?.kind)), activeDir = () => dirOf(lineHere());

  /**
   * All that the dial shows. isClock: round a named point of a ball, or of the sphere under a plane, does the picture go as a clock does for who looks on? So it does once a hand has turned it so far that the point is behind, for the axis points away from him then. null: the path names no such point.
   * (Until Fri 1 Jan 2027 the bent arrow went against the clock there, and was turned that way)
   */
  function pathDial() {
    const { ticks, lineTicks, tickPoints, lit } = stopsNow(), line = lineHere(), q = slideThere(), isBall = deps.page.view.m?.kind === 'S';
    const isClock = /^orbit/.test(state.path.dir) && line?.axis ? line.axis[2] < 0 : null;
    // (how far it has turned, as the screen has it: Spin from infinity's side goes the other way, and so does a ball at a pace below nought, about the other end of its axis. A plane's turn has its sense in the angle)
    const turned = q ? ((q.orbitAng || 0) * 180) / Math.PI : 0, isOther = isClock === null ? (state.path.dir === 'spin' && view.isFromUnder()) || (isBall && state.path.rate < 0) : isClock === (isBall || (line.sense || 1) > 0);
    return { ticks, lineTicks, tickPoints, lit, ownDir: ownDir(), activeDir: dirOf(line), orbitDeg: isOther ? turned : -turned, isClock };
  }

  return { pathLineTicks, pathTicks, ownDir, activeDir, pathDial };
}
