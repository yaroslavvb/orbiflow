// marks-kept.test.js — the group's marks over a picture that another canvas has (src/marks-kept.js), as the page's scene builder
// gives them to the painter while a hand moves the Jets: each where a scene walked from nothing has it, none missing and none
// beside them, and no picture that walks the surface anew. His note of Sat 19 Dec 2026, 19:58, of 433 with its marks over the
// Jets on the iPad: "it was really slow".
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, decode, parseSignature, featuresOf, refresh, shift, settle, standAt, rootAt, cuspDepth, ROOT_NEAR } from '../src/model.js';
import { setLength, setTwist } from '../src/tree.js';
import { createSceneHelper } from '../src/page-scene.js';
import { createPagePick } from '../src/page-pick.js';
import { FUNNEL, LINE, endLine, getSceneMeta, playableNearH, protoStats, scene, setUhpViewport, tileFunnel, tileLine } from '../src/pattern.js';
import { cornerNo, featuresBy, ordersWith, mirrorCorners, sceneByFeature } from '../src/scene-by-feature.js';
import { framesOf } from '../src/commas.js';
import { CHARTS, chartGeom, cornerRadius, projectIdeal, projectInto, scaleAt, unproject, viewRadius } from '../src/chart.js';
import { RADIAL_CHARTS } from '../src/radial-chart.js';
import { namedPlaces } from '../src/gen-names.js';
import { MARK_SHAPE_MIN, MARK_UNIT, getHypLineAnchors, hypArrowSpec, hypBasePx, hypLineArrowPlacements, hypLinePhase, isBend, isPort, markRefScale, markTurn, markUnits, marked, plainMarkSize } from '../src/marks.js';
import { ORIGIN, apply, det, dist, footOf, horoDist, horoFoot, inv, mcross, mdot, mul, rot, tx, unitPt } from '../src/hyp.js';
import { locate } from '../src/tile-locate.js';
import { precoded } from '../tools/jets-list.mjs';
import { pick } from '../tools/lib/devices.mjs';
import { PLAY } from '../src/play-numbers.js';

const no = () => false, yes = () => true, noop = () => {};
const { width: W, height: H } = pick('ipad-chrome')[0].viewport;

/** That surface (or the one at that address) with its cuts all `len` long and twisted by `tw` (0: as they open). */
function shaped(sig, len, tw = 0) {
  const m = /=/.test(sig) ? decode(sig) : makeModel(parseSignature(sig));
  for (const id of Object.keys(m.st?.cuts || {}).map(Number)) { if (len) setLength(m.st, id, len); if (tw) setTwist(m.st, id, tw); }
  if (m.geo && (len || tw)) refresh(m);
  return m;
}
/** The page as far as the scene's builder asks it, with the Jets on this surface (shaped) and the group's marks over them. */
function jetsOver(sig, chart, { zoom = 1, print = 'jets', len = 0, tw = 0, deps = {} } = {}) {
  const m = shaped(sig, len, tw);
  const feats = featuresOf(m), G = chartGeom(chart, W, H, 0, zoom), fluid = print === 'jets';
  const disc = { Rpx: () => G.Rpx, radius: () => viewRadius(G), cornerAt: () => cornerRadius(G), chainGL: yes, hasChainGL: yes, rect: () => ({ width: W, height: H }), cellScale: 1 };
  const page = {
    view: { m, moves: 0, feats, featAt: new Map(feats.map((x) => [x.key, x])), chartKind: chart, uhpAngle: 0, patZoom: zoom },
    print: { kind: print, size: [], cornerSize: [], corner: [] }, pane: { collar: [] },
    choice: { sel: [], active: null, pv: null }, layout: { mainTab: 'pattern', decomposing: false }, hand: { probe: null },
  };
  let sc = null;
  const helper = createSceneHelper({
    page, ensureGeoFresh: noop, getDisc: () => disc, getFluid: () => ({ hasDomain: yes }), getLodGov: () => ({ jsEma: 0, lod: 0, hasDir: false }),
    getGovernor: () => null, isPaneOn: no, isInLodStill: no, strandy: no, both: no, fluidy: fluid ? yes : no, marksOn: yes, isFrieze: no, activeEuclidChart: () => null,
    fluidHasStructuralOverlay: no, getProtoStats: () => null, printHasMirrors: no, figureTheta: () => feats.map(() => 0), figured: no, ensureCommas: noop, layCorners: noop,
    styleOf: () => null, ...deps,
    setSceneState: (scene, scStale, scOnlyLines, scMoves, scKey) => { sc = scene; Object.assign(page.pane, { sc, scStale, scOnlyLines, scMoves, scKey }); },
  }), { buildSceneForCurrent } = helper;
  /** (disc.js tells the walk what part of the half-plane and of the band its picture shows) */
  const tellWindow = () => setUhpViewport(chart === 'uhp' ? { W, H, cx: G.cx, y0: G.y0, S: G.S, cosA: G.cosA, sinA: G.sinA }
    : chart === 'band' ? { band: true, upright: !!G.upright, W, H, cx: G.cx, cy: G.cy, S: G.S, cosA: 1, sinA: 0, xHalf: (G.upright ? H : W) / (2 * G.S), cMin: Math.cos(Math.min(Math.PI / 2, (G.upright ? W : H) / (2 * G.S))) } : null);
  const make = (moving, whole, sliding = false) => { tellWindow(); buildSceneForCurrent(null, sliding, moving, false, false, whole); return sc; };
  return {
    sig, chart, m, G, page, disc, helper, make, orders: ordersWith(feats, mirrorCorners(m)), frames: framesOf(m, feats.map(() => 0)),
    /** The picture after a step of the hand: what the painter is given. */
    step(d, dir) { shift(m, mul(rot(dir), mul(tx(d), rot(-dir)))); if (!(rootAt(m)[2] < ROOT_NEAR)) settle(m); page.view.moves++; return make(true, false); },
    /** All that stands in the same view, on a page that knows nothing yet. */
    fromNothing() {
      const other = jetsOver(sig, chart, { zoom, print, len, tw, deps });
      other.m.st.root = m.st.root; standAt(other.m, m.st.view.slice());
      return other.make(false, true);
    },
  };
}

/** The marks of a scene that the painters draw in the picture, by the feature: { f, x, y, r, turn }. */
function marksSeen({ G, orders, frames }, sc) {
  const kRef = markRefScale('H', G), units = markUnits(sc.cones, orders.length, true), p = [0, 0, 0], out = [];
  for (const c of sc.cones) {
    if (isPort(c) || isBend(c, orders)) continue;
    projectInto(G, c.p, p);
    if (!(p[0] >= 0 && p[0] <= W && p[1] >= 0 && p[1] <= H)) continue;
    const { r, alpha } = plainMarkSize(p[2], kRef, units[c.f] || MARK_UNIT, null), n = orders[c.f];
    if (alpha > 0) out.push({ f: c.f, x: p[0], y: p[1], r, n, turn: marked(n) && r >= MARK_SHAPE_MIN ? markTurn(c, frames, true, 'disc', 0, G) : null });
  }
  return out;
}
/** The stretches of mirror, the lines and the cusps of a scene that show in the picture. */
function linesSeen({ G, chart }, sc) {
  const a = [0, 0, 0], b = [0, 0, 0], inside = (x, y) => x >= 0 && x <= W && y >= 0 && y <= H, segs = [];
  for (const [p, q] of sc.segs) {
    projectInto(G, p, a); projectInto(G, q, b);
    if (inside(a[0], a[1]) && inside(b[0], b[1]) && Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.5) segs.push({ x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, r: Math.hypot(a[0] - b[0], a[1] - b[1]) });
  }
  const lines = [];
  for (const [list, kind] of [[sc.lines, 'line'], [sc.funnels, 'funnel']]) for (const l of list) {
    const s = l.n[Math.abs(l.n[2]) > 1e-6 ? 2 : Math.abs(l.n[0]) > 1e-6 ? 0 : 1] < 0 ? -1 : 1, q = Math.sqrt(1 + l.n[2] * l.n[2]);      // (which way a line points is its owner's to say)
    lines.push({ f: `${kind} ${l.c} ${l.f ?? ''} ${!!l.mirror} ${!!l.cross} ${!!l.arc} ${!!l.trans} ${!!l.loop}`, x: 500 * s * l.n[0] / q, y: 500 * s * l.n[1] / q, r: 500 * s * l.n[2] / q });
  }
  const ideal = sc.ideal.map((c) => ({ c, at: projectIdeal(G, c.X) })).filter(({ at }) => !at.atInf && at.rad >= 2.5 && inside(at.x, at.y)).map(({ c, at }) => ({ f: `${c.f} ${!!c.tip}`, x: at.x, y: at.y, r: Math.min(at.rad, 1e4) }));
  return { segs, lines: chart === 'uhp' || chart === 'band' ? lines.filter((l) => Math.abs(l.r) < 499) : lines, ideal };
}
/** Of the things in `a`, those of which `b` has none at the same place, of the same size and the same turn. */
function lacking(a, b) {
  const at = new Map(), cell = (x, y) => `${Math.round(x)} ${Math.round(y)}`, out = [];
  for (const q of b) { const k = cell(q.x, q.y); if (at.has(k)) at.get(k).push(q); else at.set(k, [q]); }
  for (const p of a) {
    let found = false;
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const q of at.get(cell(p.x + i, p.y + j)) || []) {
      if (q.f !== p.f || Math.hypot(q.x - p.x, q.y - p.y) > 0.01 || Math.abs(q.r - p.r) > 0.01) continue;
      const w = 2 * Math.PI / (p.n || 1);
      found ||= p.turn === null || p.turn === undefined || Math.abs(((q.turn - p.turn) % w + 1.5 * w) % w - 0.5 * w) < 1e-3;
    }
    if (!found) out.push(`${p.f} at ${p.x.toFixed(2)}, ${p.y.toFixed(2)} (${p.r.toFixed(2)})`);
  }
  return out;
}
/**
 * The picture as the painter would have it from the kept marks, set beside the one it would have of all that stands there. (By the
 * window of the half-plane and of the band a walk from nothing leaves out mirrors that run to a cusp, and what is on their
 * copies: what the kept marks have more must stand in a walk with no window.)
 */
function beside(v, sc, when) {
  const of = (s) => ({ marks: marksSeen(v, s), ...linesSeen(v, s) }), now = of(sc), all = of(v.fromNothing());
  const every = v.chart === 'uhp' || v.chart === 'band' ? of(sceneByFeature(scene(v.m, viewRadius(v.G), { cache: false }), v.m, v.page.view.feats, v.page.view.featAt, v.frames)) : all;
  for (const kind of Object.keys(all)) {
    const name = `${v.sig} on the ${v.chart}, ${when}, ${kind}`, gone = lacking(all[kind], now[kind]), over = lacking(now[kind], every[kind]);
    assert.equal(gone.length, 0, `${name}: ${gone.length} of ${all[kind].length} are not there: ${gone.slice(0, 3).join('; ')}`);
    assert.equal(over.length, 0, `${name}: ${over.length} of ${now[kind].length} should not be there: ${over.slice(0, 3).join('; ')}`);
  }
  return all;
}

// (every kind of mark: cone points and corners, mirrors whole and in stretches, crosscaps, handles' axes, with a Twist too, cusps on the rim and
// between mirrors, open funnels and halves of them)
const VIEWS = ['433', '*642', '4*3', '23×', '222∞', '*23∞', 'of', '22f', 'oo'].map((s) => [s, 'disc']).concat([['433', 'band'], ['*238', 'band'], ['222∞', 'band'], ['*642', 'uhp'], ['23×', 'uhp'], ['*23∞', 'uhp'], ['433', 'klein'], ['*642', 'klein'], ['2223', 'log'], ['o2', 'disc', 0.25], ['oo', 'band', 0.3], ['o3', 'uhp', -0.4]]);

test('the marks over the moving Jets stand where a scene walked from nothing has them, none missing and none beside them', () => {
  let marks = 0, segs = 0, lines = 0, ideal = 0;
  for (const [sig, chart, tw] of VIEWS) {
    const v = jetsOver(sig, chart, { tw });
    beside(v, v.make(false, false), 'at rest');
    for (let k = 1; k <= 45; k++) {
      const sc = v.step(0.12, 0.4 + 2.4 * Math.floor(k / 14));
      if (k % 15) continue;
      const all = beside(v, sc, `picture ${k}`);
      marks += all.marks.length; segs += all.segs.length; lines += all.lines.length; ideal += all.ideal.length;
    }
  }
  assert.ok(marks > 4000 && segs > 5000 && lines > 800 && ideal > 150, `${marks} marks, ${segs} stretches, ${lines} lines, ${ideal} cusps looked at`);
  setUhpViewport(null);
});

test('and after a long way in one direction, over which the view they are kept in is changed many times, and never by a picture that has them all to find', () => {
  for (const [sig, chart] of [['433', 'disc'], ['*642', 'band'], ['222∞', 'disc']]) {
    const v = jetsOver(sig, chart), was = protoStats.fullRebuilds;
    let found = protoStats.addedTiles, sc = v.make(false, false), most = 0;
    const first = protoStats.addedTiles - found;
    for (let k = 0; k < 500; k++) { found = protoStats.addedTiles; sc = v.step(0.17, 0.4); most = Math.max(most, protoStats.addedTiles - found); }
    assert.equal(protoStats.fullRebuilds - was, 1, `${sig} on the ${chart}: walked from nothing again on the way`);
    assert.ok(most < 0.5 * first, `${sig} on the ${chart}: ${most} copies were found for one picture, and ${first} for the first of all`);
    beside(v, sc, 'after 500 pictures');
  }
  setUhpViewport(null);
});

test('the arrows and the dashes of a line go on as they went from picture to picture, whichever copy it is told from', () => {
  for (const [sig, chart] of [['o2', 'disc'], ['23×', 'disc'], ['2××', 'band'], ['oo', 'klein']]) {
    const v = jetsOver(sig, chart), told = (sc) => sc.lines.filter((l) => l.dashOrigin).map((l) => ({ c: l.c, orient: l.orient, n: l.n.slice(), q: l.dashOrigin.slice(), step: (l.loopLen || v.m.st.cuts[l.c].len) * (l.arc ? 0.25 : 0.5) }));
    let was = told(v.make(false, false)), looked = 0;
    for (let k = 0; k < 200; k++) {
      const S = mul(rot(0.4), mul(tx(0.17), rot(-0.4))), now = told(v.step(0.17, 0.4));
      for (const l of was) {
        const n = apply(S, l.n), q = apply(S, l.q);
        const same = now.find((x) => x.c === l.c && Math.abs(Math.abs(mdot(x.n, n)) - 1) < 1e-6 && Math.abs(mdot(q, x.n)) < 1e-6);
        if (!same) continue;
        const way = Math.sign(mdot(same.n, n)), at = (p) => hypLinePhase(same.n, p, 0).s0, steps = (at(q) - at(same.q)) / same.step;
        assert.equal(same.orient * way, l.orient, `${sig} on the ${chart}, picture ${k}: the arrows of a line turned round`);
        // (four steps on it is the same line: marks.js, keptDashOrigin)
        assert.ok(Math.abs(steps - 4 * Math.round(steps / 4)) < 1e-3, `${sig} on the ${chart}, picture ${k}: the dashes of a line went ${steps.toFixed(3)} steps along it`);
        looked++;
      }
      was = now;
    }
    assert.ok(looked > 2000, `${sig} on the ${chart}: ${looked} lines followed`);
  }
  setUhpViewport(null);
});

test('the arrows of a cut and of a cuff point the same way along it whichever copy on it says so, and so they stand when the copies are told anew', () => {
  for (const sig of ['oo', 'ooo', '23×', '×××', '34*oox', 'o*×', 'oof', 'fff']) {
    const m = makeModel(parseSignature(sig)), meta = getSceneMeta(m.geo, m.st), ways = new Map();
    let again = 0;
    for (const t of scene(m, 3.2, { cache: false }).tiles) for (const em of meta[t.y].lineEnds || []) {
      const n = apply(t.M, endLine(em, t.par)), l = (em.kind === FUNNEL ? tileFunnel : tileLine)(em, t.M, t.par, det(t.M) < 0 ? -1 : 1, n);
      if (em.kind === LINE && !l.cross && !l.trans) continue;                                                    // (the others have no arrows)
      const side = Math.sign(n.find((x) => Math.abs(x) > 1e-6)), at = `${l.loop ? 'handle ' : ''}${l.c} ${n.map((x) => Math.round(x * side * 1e4) || 0)}`, way = side * l.orient;
      if (ways.has(at)) { again++; assert.equal(way, ways.get(at), `${sig}: two copies on the line ${at} point its arrows opposite ways`); }
      ways.set(at, way);
    }
    assert.ok(again > 5, `${sig}: ${again} lines told by more than one copy`);
  }
  // (and under a hand, over a print whose marks are the scene's own: pattern.js, scene)
  for (const [sig, chart] of [['ooo', 'disc'], ['×××', 'disc'], ['oo', 'equi']]) {
    const v = jetsOver(sig, chart, { print: 'quotient' }), S = mul(rot(0.4), mul(tx(0.17), rot(-0.4))), told = (sc) => sc.lines.filter((l) => l.cross || l.trans).map((l) => ({ c: l.c, orient: l.orient, n: l.n.slice() }));
    let was = told(v.make(false, false)), looked = 0;
    for (let k = 0; k < 120; k++) {
      const now = told(v.step(0.17, 0.4));
      for (const l of was) {
        const n = apply(S, l.n), same = now.find((x) => x.c === l.c && Math.abs(Math.abs(mdot(x.n, n)) - 1) < 1e-6);
        if (same) { looked++; assert.equal(same.orient * Math.sign(mdot(same.n, n)), l.orient, `${sig} on the ${chart}, picture ${k}: the arrows of a line turned round`); }
      }
      was = now;
    }
    assert.ok(looked > 1500, `${sig} on the ${chart}: ${looked} lines followed`);
  }
});

// (Until 24 Dec 2026 the back of a pair of pants had this line where its front has it. Under a Twist that is no line of the surface, and another for every back: on o2 at a
// quarter of a turn the band had 119 lines in a picture where 27 belong, and they went out and came in with the copies that told them. And where the two ends of a handle are on
// two pairs of pants, as in the last of these, neither had one of the surface's.)
test('the closed line of a handle is one of the surface, whatever its Twist: a motion of the surface takes it along itself, and every copy that it crosses tells it so, front or back, its arrows one way and its dashes in step', () => {
  let asked = 0, lines = 0;
  for (const sig of precoded().filter((s) => /o/.test(s)).concat('o×', '3o×', 'k=oo&p=abC.cAB&c=2_0_1_o0/2.3_0_2_o1/1.8_0_0')) for (const [len, tw] of [[0, 0], [0, 0.25], [1.2, -0.5], [3.4, 0.4]]) {
    const m = shaped(sig, len, tw), said = `${sig}, its cuts ${len || 'as they open'}, twisted by ${tw}`;
    if (m.kind !== 'H' || m.st.elementary) continue;
    const { geo } = m, meta = getSceneMeta(geo, m.st), { tiles } = scene(m, 4.8, { cache: false }), told = ({ y, par, M }) => (meta[y].lineEnds || []).filter((em) => em.isLoop).map((em) => tileLine(em, M, par, det(M) < 0 ? -1 : 1, apply(M, endLine(em, par))));
    const seen = new Map();
    for (const t of tiles) for (const l of told(t)) {
      if (Math.abs(l.n[2]) > Math.sinh(2)) continue;
      const side = Math.sign(l.n.find((x) => Math.abs(x) > 1e-6)), key = l.n.map((x) => Math.round(1e4 * side * x) || 0).join(' '), was = seen.get(key), foot = footOf(l.n);
      if (was) {
        const steps = (hypLinePhase(was.n, l.dashOrigin, 0).s0 - hypLinePhase(was.n, was.dashOrigin, 0).s0) / l.loopLen;
        assert.ok(l.orient * side === was.orient * was.side && Math.abs(steps - Math.round(steps)) < 1e-4, `${said}: two copies on a line tell other arrows, or dashes ${steps.toFixed(3)} lengths apart`);
        continue;
      }
      seen.set(key, { ...l, side });
      // (what takes the copy to another of its kind is a motion of the surface)
      assert.ok(tiles.some((q) => { if (q === t || q.y !== t.y || q.par !== t.par) return false; const S = mul(q.M, inv(t.M)), n = apply(S, l.n), s = Math.sign(mdot(n, l.n)); return Math.hypot(n[0] - s * l.n[0], n[1] - s * l.n[1]) < 1e-4 && Math.abs(dist(foot, apply(S, foot)) - l.loopLen) < 1e-4; }), `${said}: no motion of the surface goes along the line that a ${t.par ? 'back' : 'front'} tells`);
      // (the places of it that are near the middle, each on the tile that it lies on)
      const h = Math.hypot(l.n[0], l.n[1]);
      for (let k = -12; k <= 12; k++) {
        const s = k / 6.1, p = unitPt([foot[0] * Math.cosh(s) - (l.n[1] / h) * Math.sinh(s), foot[1] * Math.cosh(s) + (l.n[0] / h) * Math.sinh(s), foot[2] * Math.cosh(s)]), on = locate(geo, p);
        if (!on) continue;
        asked++;
        assert.ok(told(on).some((q) => Math.abs(Math.abs(mdot(q.n, l.n)) - 1) < 1e-6), `${said}: the ${on.par ? 'back' : 'front'} of the pants ${on.y} does not tell a line that crosses it`);
      }
    }
    lines += seen.size;
  }
  assert.ok(asked > 2500 && lines > 100, `${asked} places on ${lines} lines`);
});

test('a mark goes on turned as it was from picture to picture: in Klein\'s disc its polygon lies otherwise by which of the copies round it tells its frame', () => {
  for (const [sig, chart] of [['*642', 'klein'], ['433', 'log']]) {
    const v = jetsOver(sig, chart), S = mul(rot(0.4), mul(tx(0.17), rot(-0.4))), told = (sc) => sc.cones.map((c) => ({ f: c.f, corner: c.corner, p: c.p.slice(), T: c.T.slice() }));
    let was = told(v.make(false, false)), looked = 0;
    for (let k = 0; k < 200; k++) {
      const now = told(v.step(0.17, 0.4)), turn = (c) => markTurn(c, v.frames, true, chart, 0, v.G);
      for (const { p, T, ...c } of was) {
        const there = apply(S, p), same = now.find((x) => x.f === c.f && dist(x.p, there) < 1e-4);
        if (!same) continue;
        const w = 2 * Math.PI / v.orders[c.f], off = Math.abs(((turn(same) - turn({ ...c, p: there, T: mul(S, T) })) % w + 1.5 * w) % w - 0.5 * w);
        assert.ok(off < 1e-3, `${sig} on the ${chart}, picture ${k}: a mark of order ${v.orders[c.f]} turned by ${(off * 180 / Math.PI).toFixed(1)} degrees`);
        looked++;
      }
      was = now;
    }
    assert.ok(looked > 2000, `${sig} on the ${chart}: ${looked} marks followed`);
  }
});

test('the first list of a surface says how large each mark is as the whole scene does, where its Lengths are long and the nearest point stands farther out than marks are seen', () => {
  for (const [sig, chart, len] of [['433', 'disc', 0], ['22222', 'klein', 7], ['22222', 'disc', 10], ['23*', 'klein', 7]]) {
    const v = jetsOver(sig, chart, { len }), units = (sc) => markUnits(sc.cones, v.orders.length, true).map((u) => u.toFixed(6));
    assert.deepEqual(units(v.make(false, false)), units(v.fromNothing()), `${sig} on the ${chart}, its Lengths ${len || 'as they open'}`);
  }
});

/** The lines of those of the stretches that are drawn and stand 40 px and more off the half-plane's foot, or off the band's two sides. */
function linesOffTheRim({ G, chart }, segs) {
  const p = [0, 0, 0], mid = (a, b) => unitPt([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
  const seen = (q) => { projectInto(G, q, p); return p[0] >= 0 && p[0] <= W && p[1] >= (chart === 'band' ? 40 : 0) && p[1] <= H - 40; };
  const shows = (a, b, n) => { const m = mid(a, b); return seen(m) || (n > 0 && (shows(a, m, n - 1) || shows(m, b, n - 1))); };
  return segs.filter(([a, b, spread]) => (spread === undefined || 4 * G.S * spread > 2) && shows(a, b, 4)).map(lineOf);
}
const lineOf = ([a, b]) => { const n = mcross(a, b), w = Math.hypot(n[0], n[1]) * (n[2] < 0 ? -1 : 1); return n.map((x) => x / w); };
/** Those of the lines that are not among the others. (One through the picture's middle may be told either way round.) */
const lineLacking = (some, others) => some.filter((l) => !others.some((q) => [1, -1].some((s) => Math.abs(q[0] - s * l[0]) + Math.abs(q[1] - s * l[1]) + Math.abs(q[2] - s * l[2]) < 1e-5)));

test('a mirror that runs to a cusp is there wherever it crosses the half-plane or the band, however far outside the middle of its copy lies', () => {
  for (const [sig, chart] of [['*23∞', 'band'], ['*23∞', 'uhp'], ['*∞∞∞', 'uhp'], ['3*∞', 'band']]) {
    const v = jetsOver(sig, chart);
    v.make(false, false);
    for (let k = 1; k <= 60; k++) {
      const sc = v.step(0.3, 0.4 + 2.4 * Math.floor(k / 10));
      if (k % 4) continue;
      // (all that stands so far out, walked with no window)
      const all = linesOffTheRim(v, scene(v.m, viewRadius(v.G), { cache: false }).segs), gone = lineLacking(all, [...sc.segs].map(lineOf));
      assert.equal(gone.length, 0, `${sig} on the ${chart}, picture ${k}: ${gone.length} of ${all.length} mirrors are not there`);
    }
  }
  setUhpViewport(null);
});

test('down a cusp of the half-plane, where a copy is a strip across the picture, and out of it: no mirror is missing on the way, none is left behind', () => {
  for (const [sig, aside] of [['*23∞', 0], ['*∞∞∞', 0], ['*∞∞∞', 0.31]]) {
    const v = jetsOver(sig, 'uhp'), kinds = (s) => ({ marks: marksSeen(v, s), ...linesSeen(v, s) });
    if (aside) shift(v.m, mul(rot(0.7), mul(tx(aside), rot(0.2))));
    let sc = v.make(false, false), deepest = 0, most = 0;
    const first = sc.segs.length, { X } = sc.ideal.reduce((a, c) => (c.X[2] < a.X[2] ? c : a)), towards = Math.atan2(X[1], X[0]);
    for (let k = 1; k <= 52; k++) {
      const by = k <= 26 ? -0.3 : 0.3, S = mul(rot(towards), mul(tx(by), rot(-towards))), were = linesOffTheRim(v, [...sc.segs].map(([a, b, spread]) => [apply(S, a), apply(S, b), spread]));
      sc = v.step(by, towards);
      const depth = cuspDepth(v.m), when = `${sig}, ${depth.toFixed(1)} deep, picture ${k}`, segs = [...sc.segs];
      deepest = Math.max(deepest, depth); most = Math.max(most, segs.length);
      assert.ok(segs.every(([a, b]) => Number.isFinite(a[0] + a[2] + b[0] + b[2])), `${when}: a stretch has no place`);
      if (depth < 4.7) {
        // (deeper down a copy's outline, which is cut off short of the cusp, no longer reaches the mirrors farthest out)
        const out = lineLacking(were, segs.map(lineOf));
        assert.equal(out.length, 0, `${when}: ${out.length} of ${were.length} mirrors went out in the picture`);
      }
      if (k % 2) continue;
      // (between two and five deep a walk from nothing itself leaves mirrors out at the picture's sides: there it says only what must be there)
      const all = kinds(v.fromNothing()), now = kinds(sc);
      for (const kind of Object.keys(all)) { const gone = lacking(all[kind], now[kind]); assert.equal(gone.length, 0, `${when}, ${kind}: ${gone.length} of ${all[kind].length} are not there: ${gone.slice(0, 3).join('; ')}`); }
    }
    assert.ok(deepest > 5.5 && most > 5000, `${sig}: ${deepest.toFixed(1)} deep, ${most} stretches at most`);
    beside(v, sc, 'out of the cusp again');
    assert.ok(sc.segs.length < 1.1 * first, `${sig}: ${sc.segs.length} stretches are still listed, and ${first} before`);
  }
  setUhpViewport(null);
});

test('no picture under a quick hand walks the surface anew, and what is listed is what is seen', () => {
  for (const [sig, chart] of [['433', 'disc'], ['*642', 'disc'], ['o2', 'disc'], ['433', 'band'], ['*642', 'uhp'], ['433', 'klein']]) {
    const v = jetsOver(sig, chart);
    v.make(false, false);
    const was = protoStats.fullRebuilds;
    let listed = 0, seen = 0;
    for (let k = 0; k < 140; k++) { const sc = v.step(0.17, 0.4 + 2.4 * Math.floor(k / 14)); if (k % 20 === 0) { listed += sc.cones.length; seen += marksSeen(v, sc).length; } }
    assert.equal(protoStats.fullRebuilds - was, 0, `${sig} on the ${chart}: so many of 140 pictures waited for a walk from nothing`);
    if (chart === 'disc' || chart === 'klein') assert.ok(listed <= 1.1 * seen + 10, `${sig} on the ${chart}: ${listed} cone points listed, ${seen} seen`);
  }
  setUhpViewport(null);
});

// Found while the telemetry's fixes were joined (24 Dec 2026): the first right click after a rest or a slide listed the whole scene for one place, 27 ms on
// ∗642 and 14 on 433, where it had taken 1 ms.
test('a right click over marks listed alone finds what the whole scene has there, and in the middle of the picture does not list it', () => {
  const same = (R) => R && R.map((v) => Math.round(1e4 * v) + 0);
  let places = 0, mirrors = 0;
  for (const chart of ['disc', 'klein', 'uhp', 'band', 'equi', 'soft']) for (const sig of ['433', '*642', '23∞', 'oo', '2*23', '2222×', 'f22']) {
    const a = jetsOver(sig, chart), b = jetsOver(sig, chart);
    for (const s of [a, b]) s.step(0.37, 0.7);
    const marks = a.make(false, false), kept = { ...a.page.pane };
    b.make(false, true);
    const [press, whole] = [a, b].map(({ page, helper }) => createPagePick({ page, ask: { marksOn: yes }, parts: { scene: helper }, dom: {} }));
    for (let i = 0; i < 16; i++) for (let j = 0; j < 12; j++) {
      const p = unproject(a.G, ((i + 0.5) * W) / 16, ((j + 0.5) * H) / 12)?.p;
      if (!p) continue;
      const unit = 1 / scaleAt(a.G, p), where = `${sig} on ${chart}, ${i} across and ${j} down`, place = press.placeAt(p, unit);
      assert.equal(place?.id, whole.placeAt(p, unit)?.id, where);
      const R = place ? null : press.mirrorAt(p, unit);
      if (!place) assert.deepEqual(same(R), same(whole.mirrorAt(p, unit)), where);
      if (place) places++;
      if (R) mirrors++;
      if (dist(ORIGIN, p) < 1.5 && sig !== 'f22') assert.ok(a.page.pane.sc === marks, `${where}: the whole scene was listed`);
      Object.assign(a.page.pane, kept);
    }
  }
  assert.ok(places > 1000 && mirrors > 100, `${places} presses on a place, ${mirrors} on a mirror`);
});

// QUEUE.md, item 58: a click far up in a wide cusp of the half-plane plays round it, and a right click there did nothing. The scene of the half-plane and of the band has no cusp whose own point is past the picture's sides. Until Tue 29 Dec 2026, over
// eight surfaces in six charts: of 55,560 places at which a click plays a right click found nothing at 6,367, and at 569 another thing than the one that plays (beside the point of order 2 of 23∞ the cusp); and with the whole scene at hand the click itself played
// nothing at 6,426.
test('what a click plays round a right click brings to the middle, and a tap with the scissors on chooses something where a cusp is, however wide it comes in: on every chart, with the whole scene at hand or none', () => {
  const said = { plays: 0, past: 0, corners: 0 }, isIn = (x, X) => horoDist(x, X) <= 0, near = (a, b) => a.every((q, i) => Math.abs(q - b[i]) < 1e-6 * Math.max(1, Math.abs(q)));
  for (const chart of [...CHARTS, ...RADIAL_CHARTS]) for (const sig of ['23∞', '∞∞∞', '222∞', 'o∞', '∗2∞3∞', '∞∞f']) for (const [d, dir] of [[0.4, 0.7], [2, 1.57], [3, 4.7]]) {
    const v = jetsOver(sig, chart), { m, page, helper, G } = v;
    v.step(d, dir); v.make(false, true);
    const whole = { ...page.pane }, there = createPagePick({ page, ask: { marksOn: yes, activeSphereChart: noop }, parts: { scene: helper }, dom: {} });
    /** The named place that a click turns about, or goes round, by where that stands. */
    const placeOf = ({ X, p }) => { const own = playableNearH(m, p ?? horoFoot(ORIGIN, X), 0.12); return namedPlaces(m).find((x) => (X ? own.ideal.some((c) => c.f === x.f && near(c.X, X)) : own.cones.some((c) => c.f === x.f && near(c.p, p)) || (x.k !== undefined && own.corners.some((c) => c.k === x.k && near(c.p, p))))); };
    for (let i = 0; i < 9; i++) for (let j = 0; j < 7; j++) {
      const p = unproject(G, ((i + 0.5) * W) / 9, ((j + 0.5) * H) / 7)?.p;
      if (!p) continue;
      const unit = 1 / scaleAt(G, p), where = `${sig} on ${chart}, ${d} toward ${dir}, ${i} across and ${j} down`;
      const [none, at] = [{ scStale: true }, {}].map((more) => { Object.assign(page.pane, whole, more); return { plays: there.playable(p, unit), place: there.placeAt(p, unit) }; });
      Object.assign(page.pane, whole);
      const own = playableNearH(m, p, 0.12), [cusp, corner] = [own?.ideal, own?.tips].map((l) => l?.find((c) => isIn(p, c.X)));
      // (a cusp so far off that all of the picture would swing is not gone round)
      if (cusp) assert.ok((at.plays || cusp.X[2] > PLAY.SWING_MAX) && at.place && there.hitAt(p, unit), `${where}: in a cusp a click plays, a right click finds it and a tap with the scissors on chooses`);
      if (corner) { said.corners++; assert.ok(at.place, `${where}: a corner at infinity is found`); }
      assert.deepEqual([at.plays && placeOf(at.plays).id, at.place?.id], [none.plays && placeOf(none.plays).id, none.place?.id], `${where}: a press does not go by whether the scene is at hand`);
      if (!at.plays) continue;
      assert.equal(at.place.label, placeOf(at.plays).label, `${where}: the one that is brought is the one that plays`);
      said.plays++;
      const x = at.plays.X ? projectIdeal(G, at.plays.X).x : 0; if (x < 0 || x > W) said.past++;
    }
  }
  setUhpViewport(null);
  assert.ok(said.plays > 2000 && said.past > 150 && said.corners > 150, JSON.stringify(said));
});

test('a tap with the scissors on, inside the horocycle of a mirror\'s corner at infinity, chooses the crown that the corner is of, on every chart', () => {
  // (his ask of Tue 1 Dec 2026, ∞ after a ∗. When the tap came to ask the copies round the hand, on 29 Dec, it was told of the cusps and not of these: found by the other session's run of the whole browser suite)
  let said = 0;
  for (const chart of [...CHARTS, ...RADIAL_CHARTS]) for (const sig of ['o∗∞', '22∗∞', '333∗∞', 'o∗∞∞', '23∗2∞']) {
    const v = jetsOver(sig, chart), { m, page, helper, G } = v, { feats, featAt } = page.view;
    v.make(false, true);
    const there = createPagePick({ page, ask: { marksOn: yes, activeSphereChart: noop }, parts: { scene: helper }, dom: {} });
    for (let i = 0; i < 24; i++) for (let j = 0; j < 18; j++) {
      const p = unproject(G, ((i + 0.5) * W) / 24, ((j + 0.5) * H) / 18)?.p, corner = p && playableNearH(m, p, 0.12)?.tips.find((c) => horoDist(p, c.X) < 0);
      if (!corner) continue;
      const crown = feats.find((x) => x.kind === 'crown' && x.corners.includes(cornerNo(featuresBy(m, feats, featAt), corner.k) - feats.length));
      assert.ok(crown?.end, `${sig}: the corner is one of a crown`);
      assert.equal(there.hitAt(p, 1 / scaleAt(G, p)), crown.end, `${sig} on ${chart}, ${i} across and ${j} down`);
      said++;
    }
  }
  setUhpViewport(null);
  assert.ok(said > 200, `${said} places`);
});

// Found by a second reader, Tue 29 Dec 2026: with the click asking the copies round the hand everywhere, half of a mark near the rim of 22f and of 23f was dead. A place out in a funnel lies in no tile, and the walk round it began at whichever tile of the cuff
// the search for it had met first. Before, a click missed them so where the scene was not at hand, as under the Jets.
test('a point that stands on the cuff of an open funnel, or near it, is found from every side, as far out as the picture has it', () => {
  let places = 0, out = 0;
  for (const sig of ['22f', '222f', '23f', '2ff', '22ff', '2f*', 'o2f']) for (const [d, dir] of [[0, 0], [1.5, 0.7], [2.5, 2]]) {
    const m = makeModel(parseSignature(sig));
    if (d) { shift(m, mul(rot(dir), mul(tx(d), rot(-dir)))); settle(m); }
    for (const c of scene(m, 3.4, { cache: false }).cones) for (let k = 0; !c.port && k < 8; k++) {
      const F = mul(rot(Math.atan2(c.p[1], c.p[0])), tx(dist(ORIGIN, c.p))), a = (k * Math.PI) / 4, p = apply(F, [Math.sinh(0.12) * Math.cos(a), Math.sinh(0.12) * Math.sin(a), Math.cosh(0.12)]);
      assert.ok(playableNearH(m, p, 0.2)?.cones.some((x) => x.f === c.f && dist(x.p, c.p) < 1e-4), `${sig}, ${d} toward ${dir}: the point ${c.f} at ${c.p.map((v) => v.toFixed(2))}, from ${k * 45} degrees`);
      places++; if (!locate(m.geo, p)) out++;
    }
  }
  assert.ok(places > 1000 && out > 90, `${places} places, ${out} of them in a funnel`);
});

test('whoever asks for more than the marks has the whole scene: a thing chosen, the scissors, a slider, a place asked for, a name that shows or fades', () => {
  const whole = (sc) => Array.isArray(sc.tiles) && sc.tiles.length > 0;
  const v = jetsOver('*642', 'disc'), { choice, layout, hand } = v.page, { disc } = v;
  assert.ok(!whole(v.make(false, false)), 'the marks alone');
  assert.ok(whole(v.make(false, true)), 'asked for whole');
  assert.ok(whole(v.make(true, false, true)), 'under a slider');
  choice.sel = [{ f: 0 }]; assert.ok(whole(v.make(true, false)), 'with a thing chosen'); choice.sel = [];
  layout.decomposing = true; assert.ok(whole(v.make(true, false)), 'under the scissors'); layout.decomposing = false;
  hand.probe = { f: 0 }; assert.ok(whole(v.make(true, false)), 'with a name to put up'); hand.probe = null;
  disc.fading = yes; assert.ok(whole(v.make(true, false)), 'while a name fades'); disc.fading = no;
  disc.deep = yes; assert.ok(whole(v.make(true, false)), 'past 16 times'); disc.deep = no;
  assert.ok(!whole(v.make(true, false)), 'and the marks alone again');
  assert.ok(!whole(jetsOver('*642', 'disc', { print: 'clocks' }).make(true, false)), 'over the Clocks');
});

// (The scene that the page makes for its painters had left out where a funnel's arrows are counted from. So they stood by the window: under a hand they went along the line by themselves, and leapt. The arrows of every other line had been
// put on the surface by then, for a note of Sat 19 Dec 2026, 15:11. Hub #570)
test('the arrows on a funnel\'s line stay where they are on the surface as a hand slides the picture, in the list that is kept and in one made from nothing', () => {
  let all = 0;
  for (const [sig, chart] of [['23f', 'disc'], ['33f', 'band'], ['23f', 'klein'], ['222f', 'uhp']]) {
    const page = jetsOver(sig, chart), { G, m } = page, flags = { W, H, cx: G.cx, cy: G.cy, Rpx: G.Rpx, isUhp: chart === 'uhp', isKlein: chart === 'klein', isBand: chart === 'band' }; let looked = 0, off = 0;
    const arrows = (sc) => { const anchors = getHypLineAnchors(sc, m); return sc.funnels.flatMap((l) => { const from = anchors?.get(l); assert.ok(from, `${sig}, ${chart}: nobody says where the arrows of a funnel's line are counted from`); const spec = hypArrowSpec(hypBasePx(G), from.stepL, 85); return hypLineArrowPlacements(G, flags, l.n, l.orient, spec, hypLinePhase(l.n, from.q, spec.periodH).s0, { size: 6.2 }); }); };
    arrows(page.fromNothing());
    for (let i = 0, was = arrows(page.step(0.01, 0.3)); i < 30; i++) {
      const dir = 0.3 + 0.17 * i, d = 0.012, by = mul(rot(dir), mul(tx(d), rot(-dir))), now = arrows(page.step(d, dir)), at = [0, 0, 0];
      for (const a of was) { const u = a.size > 4 && unproject(G, a.x, a.y); if (!u) continue; projectInto(G, apply(by, u.p), at); if (!(at[0] > 16 && at[1] > 16 && at[0] < W - 16 && at[1] < H - 16)) continue; looked++; if (!now.some((b) => Math.hypot(b.x - at[0], b.y - at[1]) < 0.7)) off++; }
      was = now;
    }
    all += looked; assert.ok(looked > 20 && off <= 0.01 * looked, `${sig}, ${chart}: ${off} of ${looked} arrows did not go with the surface`);
  }
  assert.ok(all > 400, `${all} arrows`);
});
