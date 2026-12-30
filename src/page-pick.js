// page-pick.js — what stands in the pattern under a point: the mark a tap is on, and what Play would go round there.
//
//   hitAt(p, unit)       the end that a tap at p chooses (a feature or a cut), or null; `unit`: a pixel's size there
//   playable(p, unit)    the centre of a turn, or the cusp, that Play takes up from a press at p, or null
//   placeAt(p, unit)     the named place of the surface that stands at p, as near as a press that plays has to be, or null: what Play would go round there, and else what stands there
//   mirrorAt(p, unit)    the mirror whose line runs there, as the reflection in it, or null
//   orderAt(f)           the order of the feature numbered f, or of the corner past them; 0 where it has none
//   turnStops(x, y)      the turns about the picture's middle that have the pattern stand upright there, for the hand that turns it; and turnSign(of, a, x, y), where in the picture that is which stands upright then

import { playableNearH, pick, scene } from './pattern.js';
import { dist, unitPt, horoDist, ORIGIN } from './hyp.js';
import { markMost, marked } from './marks.js';
import { featuresBy, cornerNo, idealBy, mirrorCorners, ringOrderOf } from './scene-by-feature.js';
import { PLAY } from './play-numbers.js';
import { mirrorUnder, placeUnder, sceneNear } from './place-target.js';
import { specialPointsOf } from './centre-pop.js';
import { areaOfState } from './tree.js';
import { RIEMANN_ID, RING_ID } from './chart-ids.js';
import { isHalfPlane } from './plan-pattern.js';
import { onTheBall, ringTurns, signOf, tubeTurns, uprightTurns } from './turn-stops.js';
import { isRingChart, nearTop } from './ring-chart.js';

/** So much of the hyperbolic plane is looked at round the middle, in pieces of the surface, and no farther than so many units; and of the flat one, whose pieces are all about as large, as far as that. */
const PIECES = 30, FAR = 3.6, FLAT_FAR = 4;
/** The Pattern in its own pane: a place that is seen there is the one that it is. */
const AS_IT_IS = { inPattern: (p) => p, fromPattern: (p) => p };

export function createPagePick({ page, ask, parts, dom: { still } }) {
  const { activeSphereChart, marksOn } = ask;

  /** Is it a tube on its ring? A place of that is told at its top, where the same stands: ring-chart.js, nearTop. */
  const onTubeRing = () => page.view.m?.kind === 'H' && isRingChart(page.view.chartKind), near = (p) => (p && onTubeRing() ? nearTop(p) : p);
  /**
   * What stands at the place p of a hyperbolic picture, or so near it, by the copies of the surface round p (pattern.js, playableNearH); null where the scene has to say: on a flat surface and a round one, and where those copies are too many.
   * Whoever asks after a cusp asks this. A cusp holds all that lies within its horocycle, and the scene of the half-plane and of the band has no cusp whose own point is past the picture's sides, however wide it comes in: a right click
   * found nothing at a quarter of the places at which a click plays there, and a click none either where the whole scene was at hand (QUEUE.md, item 58; until Tue 29 Dec 2026).
   */
  const standsRound = (p, reach) => { const m = page.view.m; return m.kind === 'H' && !m.st.elementary ? playableNearH(m, p, reach) : null; };
  /** The scene sc with the cusps, and the corners at infinity, that stand there. (Those stand behind the cusps too, as in the page's own scene: a tap with the scissors on looks for its crown there. In the first hours of 30 Dec 2026 they did not, and it chose nothing) */
  const withCusps = (sc, p, reach) => { const own = sc && standsRound(p, reach); return own ? { ...sc, ideal: idealBy(featuresBy(page.view.m, page.view.feats, page.view.featAt), own), tips: own.tips } : sc; };

  /** How near a point a tap has to be to choose it, px: on its mark it is, whose tip lies 18 px from it in a large picture (marks.js, markMost). */
  const nearPx = () => { const box = parts.disc?.rect?.(); return Math.max(15, 1.3 * markMost(box?.width, box?.height)); };
  const hitAt = (at, unit) => { const p = near(at); parts.scene.ensureScene(); const scNow = activeSphereChart(), reach = Math.min(1.3, Math.max(0.42, nearPx() * unit)); const h = page.pane.sc ? pick(page.view.m, { ...withCusps(page.pane.sc, p, reach), lines: page.pane.sc.lines.filter((l) => l.mirror) }, p, reach, Math.max(0.1, 7 * unit), page.view.m.kind === 'S' && scNow !== 'globe' && scNow !== 'projdisc') : null; return h && h.f !== undefined ? (h.f < page.view.feats.length ? page.view.feats[h.f].end : (page.view.feats.find((x) => x.kind === 'crown' && x.corners.includes(h.f - page.view.feats.length)) || {}).end || null) : h; };

  /** How near a mark a press has to be, in the plane's own measure. */
  const reachOf = (unit) => Math.min(PLAY.REACH_MAX, Math.max(PLAY.REACH_MIN, PLAY.REACH_PX * unit));
  /** How near a line. */
  const lineReachOf = (unit) => Math.max(0.1, 7 * unit);
  function placeAt(at, unit) {
    const m = page.view.m, p = near(at);
    if (!p || !m || m.kind === 'B') return null;
    const all = specialPointsOf(m), plays = playable(at, unit), by = featuresBy(m, page.view.feats, page.view.featAt), own = plays && all.find((pt) => (pt.f ?? cornerNo(by, pt.k)) === plays.f);
    if (own) return own;
    const reach = reachOf(unit), line = lineReachOf(unit);
    return placeUnder(m, all, withCusps(parts.scene.sceneRound(p, Math.max(reach, line)), p, reach), p, reach, line);
  }
  /** (within 10 px, for mirrors stand close; and where the marks are shown, for their lines are) */
  function mirrorAt(at, unit) {
    const p = near(at);
    if (!p || !marksOn()) return null;
    return mirrorUnder(page.view.m, parts.scene.sceneRound(p, 10 * unit), p, 10 * unit);
  }
  const orderAt = (f) => {
    const nF = page.view.feats.length;
    if (f < nF) { const x = page.view.feats[f]; return x ? ringOrderOf(x) : 0; }
    const q = mirrorCorners(page.view.m)[f - nF];
    return Number.isFinite(q) ? q : 0;
  };
  function playable(at, unit) {
    const p = near(at), round = onTubeRing();
    if (still || !p || !page.view.m || page.layout.decomposing || page.view.m.kind === 'B' || !marksOn()) return null;
    const hyp = page.view.m.kind === 'H', sph = page.view.m.kind === 'S', reach = reachOf(unit);
    let conesList = null, idealList = null;
    const own = standsRound(p, reach);
    if (own) {
      const by = featuresBy(page.view.m, page.view.feats, page.view.featAt);
      conesList = own.cones.concat(own.corners.map((c) => ({ f: cornerNo(by, c.k), p: c.p, port: true, corner: true })));
      idealList = own.ideal;
    } else { parts.scene.ensureScene(); if (!page.pane.sc || page.pane.sc.kind === 'B') return null; conesList = page.pane.sc.cones; idealList = page.pane.sc.ideal || []; }
    let best = null;
    for (const c of conesList) {
      if (c.port && !c.corner) continue;
      const n = orderAt(c.f);
      if (!marked(n)) continue;
      if (sph && (activeSphereChart() === 'globe' || activeSphereChart() === 'projdisc') && !(c.p[2] > -0.05)) continue;
      const d = hyp ? dist(c.p, p) : sph ? Math.acos(Math.max(-1, Math.min(1, c.p[0] * p[0] + c.p[1] * p[1] + c.p[2] * p[2]))) : Math.hypot(c.p[0] - p[0], c.p[1] - p[1]);
      if (!(d < reach) || (best && d >= best.d)) continue;
      // (there the whole ring turns by as much, whichever mark it is, and none swings it farther: play-step.js, stepHyperbolic)
      const far = round ? 0 : hyp ? Math.sinh(dist(ORIGIN, c.p)) : sph ? 0 : Math.hypot(c.p[0], c.p[1]), total = (2 * Math.PI) / n;
      if (total * far > PLAY.SWING_MAX) continue;
      best = { d, f: c.f, kind: 'turn', p: round ? ORIGIN.slice() : hyp ? unitPt(c.p) : sph ? [c.p[0], c.p[1], c.p[2]] : [c.p[0], c.p[1]], total, swing: total * far };
    }
    if (!hyp) return best;
    const coneHold = Math.min(0.25, 0.45 * reach);
    if (best && best.d <= coneHold) return best;
    let bestRound = null;
    for (const c of idealList) {
      if (c.tip) continue;
      const d = Math.max(0, horoDist(p, c.X)), deep = horoDist(p, c.X);
      if (!(d < reach) || c.X[2] > PLAY.SWING_MAX) continue;
      if (best && !(d < best.d)) continue;
      if (bestRound && (d > bestRound.d || (d === bestRound.d && deep >= bestRound.deep))) continue;
      bestRound = { d, f: c.f, deep, kind: 'round', X: c.X.slice(), total: 1, swing: c.X[2] };
    }
    return bestRound || best;
  }

  /** How the pattern lies round the middle c of the picture, on the hyperbolic plane, the flat one or the ball: turn-stops.js reads it. */
  function layRound(m, c) {
    if (m.kind === 'H') return Object.assign(sceneNear(m, c, Math.min(FAR, Math.acosh(1 + (PIECES * Math.max(0.05, areaOfState(m.st))) / (2 * Math.PI)))), { isHalfPlane: isHalfPlane(parts.disc.chart) });
    const sc = sceneNear(m, c, FLAT_FAR), V = m.st.view;
    // (a ball of one axis stands by that: its nearer pole. The seven kinds of them have no piece with sides to it: sphere.js)
    if (m.kind === 'S' && !m.st.domain) { const s = V[2] * c[0] + V[5] * c[1] + V[8] * c[2] < 0 ? -1 : 1; sc.pole = [s * V[2], s * V[5], s * V[8]]; }
    // (and a rosette that has no mirror by nothing but how it opened)
    if (sc.rosette && !sc.rosette.mirror) sc.turned = Math.atan2(V[3], V[0]);
    return sc;
  }
  /**
   * The picture as a hand turns it about (x, y) of the pane (turn-stops.js, signOf): { kind, c, at(u, v), on(p, near), unit }, `at` the place of it at a place of the pane; and `sees`, whether a place of the model is in the pane. null: there is nothing to turn.
   */
  function turnable(m, x, y) {
    // (Riemann's sphere is turned as a ball, and shows the plane's places on it. What Unfold has laid open lies as yet a little beside the Pattern: torus-print.js, inPattern)
    const { disc } = parts, G = m.kind === 'E' ? disc.euclidGeom() : null, { inPattern, fromPattern } = m.kind !== 'E' && disc.isElsewhere() ? parts.loop.torusPrint : AS_IT_IS, on = (p, near) => disc.toScreen(fromPattern(p), near);
    if (G?.chartId === RING_ID) return { kind: 'ring', c: G.ringKappa, on, unit: 1 };
    if (onTubeRing()) { const { rn, S } = disc.hypGeom(); return { kind: 'tube', c: rn, on, unit: 1 / S }; }
    const ball = G?.chartId === RIEMANN_ID, at = ball ? (u, v) => disc.toPoint(u, v)?.s2 : (u, v) => { const q = disc.toPoint(u, v); return q && inPattern(q.p); }, c = at(x, y);
    return c ? { kind: ball ? 'S' : m.kind, c, at, on: ball ? ([u, v, w]) => (w > 0 ? [G.cx + G.Rpx * u, G.cy - G.Rpx * v] : null) : on, unit: ball ? 1 / G.Rpx : disc.unitAt(c) } : null;
  }
  /** Is a place of the pane in it, or no more than so many px beside it? */
  const inPane = (s, by = 0) => { const { width, height } = parts.disc.rect(); return !!s && s[0] > -by && s[0] < width + by && s[1] > -by && s[1] < height + by; };
  /** The turns about (x, y) of the pane, the picture's middle, from how it stands now, that have the pattern stand upright there: [{ by, of }] (turn-stops.js). null: Play has it slide, and nothing stands. */
  function turnStops(x, y) {
    const { disc } = parts, m = page.view.m;
    if (!m || m.kind === 'B' || parts.play.getPlay()) return null;
    parts.cuts.ensureGeoFresh();
    const pic = turnable(m, x, y), G = m.kind === 'E' ? disc.euclidGeom() : null;
    if (!pic) return null;
    if (pic.kind === 'ring') return ringTurns(sceneNear(m, [0, 0], G.ringHalf + 1), G.ringKappa);
    if (pic.kind === 'tube') { const G = disc.hypGeom(); return tubeTurns(scene(m, G.half + 1, { cache: false, round: G }), pic.c); }
    // (on the plane the open tile is larger as yet than its pattern will be, and where a place of that is seen is not told)
    const sees = G && disc.isElsewhere() ? undefined : (p) => inPane(pic.on(p));
    if (pic.kind === m.kind) return uprightTurns(m.kind, layRound(m, pic.c), pic.at, x, y, sees);
    const mid = disc.toPoint(x, y).p, ball = onTheBall(layRound(m, mid), mid, G.stereoR, G.riemannView);
    // (the plane's infinity is nothing to go by where it is out of sight)
    return uprightTurns('S', sees(ball.pole) ? ball : { ...ball, pole: null }, pic.at, x, y, sees);
  }
  /** Where what stands upright at a stop is in the picture, once that has turned by `a` about (x, y) since the stops were asked for: { rings, rows }, px (turn-stops.js, signOf). */
  function turnSign(of, a, x, y) {
    const { disc } = parts, m = page.view.m, pic = turnable(m, x, y);
    if (pic && disc.isElsewhere()) {
      // (what Unfold has laid open is not yet as large as its pattern on the plane, nor where that is: each place is shown where the tile has it there)
      const seen = parts.stage.lyingAt(), { onTile } = parts.loop.torusPrint; pic.on = (p) => { const at = onTile(p); return at && seen(at); };
      // (and on a ball the rest of the eye's own way comes before the hand (torus-print.js, leftOver), and so before the turn: what is seen in the middle is what that goes about)
      if (m.kind === 'S') pic.c = disc.toPoint(x, y).p;
    }
    return pic && signOf({ ...pic, sees: (s) => inPane(s, 40) }, of, a);
  }

  return { hitAt, orderAt, playable, placeAt, mirrorAt, turnStops, turnSign };
}
