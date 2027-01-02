import test from 'node:test';
import assert from 'node:assert/strict';
import { playState } from './support/play-state.js';
import { lit } from './support/lit-view.js';
import { createPlayRig } from './support/play-rig.js';
import { makeModel, parseSignature, featuresOf, shift, pan, settle, refreshView, cuspDepth, CUSP_DEPTH_MAX, CUSP_DEPTH_MAX_UHP, funnelDepth, FUNNEL_DEPTH_MAX, placed, encode, cutsOf, setLen } from '../src/model.js';
import { I3, ORIGIN, apply, dist, mul, inv, pointOn, slide, tidy, turnAbout } from '../src/hyp.js';
import { chartGeom } from '../src/chart.js';
import { sphereChartGeom } from '../src/sphere-chart.js';
import { stepSphere, panPeirce } from '../src/sphere.js';
import { euclidSubtype, euclidChartGeom, defaultRiemannView, stepRiemannView, spinRiemannView, RING_KAPPA } from '../src/euclid-chart.js';
import { createPlayController } from '../src/play-controller.js';
import { installPathPop } from '../src/page-pops.js';
import { fullAddress, lookOf } from '../src/page-address.js';
import { PATH } from '../src/play-path.js';
import { baseFluidDomain, picToDomMatrix, scrollLayoutDomain } from '../src/fluid-domain.js';
import { toPicIso } from '../src/play-iso.js';
import { walkOf } from '../src/tc-copies.js';
import { tcGroup, tcGenSets, tcLocate } from '../src/tc-kernel.js';
import { describeIso } from '../src/tc-group.js';
import { createGenNamer, namedPlaces, namesOf, placeIcon, KIND_WORDS, capital } from '../src/gen-names.js';
import { findSpecialTarget } from '../src/centre-pop.js';
import { mirrorUnder } from '../src/place-target.js';
import { scene } from '../src/pattern.js';
import { FAMOUS } from '../src/famous-data.js';

const WEAVE = { W0: 0.055, CUT: 2.2, FADE0: 2.1, simple: true };

function makeRig(sig, { chartKind = 'disc', sphereChart = 'globe', euclidChart = 'plane', W = 1280, H = 860 } = {}) {
  const m = makeModel(parseSignature(sig));
  const sub = euclidSubtype(m) || 'wallpaper';
  let ck = chartKind;
  let sc = sphereChart;
  let ec = euclidChart;
  let gone = I3.slice();
  let riemannView = defaultRiemannView(sub);
  let ringX = 0;

  const feats = featuresOf(m);
  const orderAt = (f) => {
    const x = feats[f];
    if (x && (x.kind === 'cone' || x.kind === 'corner') && Number.isFinite(x.order)) return x.order;
    const q = m.kind === 'H' && !m.st.mirrorDouble ? (m.st.corners || [])[f - feats.length] : NaN;
    return Number.isFinite(q) ? q : 0;
  };

  const paintView = () => {
    if (m.kind === 'H') {
      const G = chartGeom(ck, W, H, 0, 1);
      return { kind: 'H', chart: ck, W, H, zoom: 1, originScale: G.originScale, geom: G, sphereGeom: null, euclidGeom: null };
    }
    if (m.kind === 'S') {
      const Gs = sphereChartGeom(sc, W, H, m.st.peircePan, 1);
      return { kind: 'S', chart: sc, W, H, zoom: 1, originScale: Gs.originScale, geom: null, sphereGeom: Gs, euclidGeom: null };
    }
    const Ge = euclidChartGeom(ec, W, H, { subtype: sub, zoom: 1, riemannView });
    return { kind: 'E', chart: ec, W, H, zoom: 1, originScale: Ge.originScale, scaleE: Ge.scaleE, Rpx: Ge.Rpx, geom: null, sphereGeom: null, euclidGeom: Ge };
  };

  const settleAll = () => {
    if (m.kind !== 'H' || m.st.elementary) return;
    const c = apply(m.geo.M[m.st.root], m.geo.hex[m.st.root].centre);
    if (!(c[2] < Math.cosh(2.2))) settle(m);
  };

  const moveStep = (step) => {
    const S = step && step.S;
    if (!S || !S.every(Number.isFinite)) return false;
    const wasView = m.st.view.slice(), wasRoot = m.st.root, wasGone = gone.slice(), wasDepth = cuspDepth(m), wasFDepth = funnelDepth(m);
    const wasCam = m.geo?.cam?.slice() || null, wasCamPrev = m.geo?.camPrev?.slice() || null, wasCamEpoch = m.geo?.camEpoch || 0;
    const back = () => {
      m.st.view = wasView; m.st.root = wasRoot; gone = wasGone; refreshView(m);
      if (m.geo) { m.geo.cam = wasCam; m.geo.camPrev = wasCamPrev; m.geo.camEpoch = wasCamEpoch; m.geo._expectedView = wasView.slice(); m.geo._expectedRoot = wasRoot; }
    };
    shift(m, S);
    gone = tidy(mul(S, gone));
    if (m.kind === 'H' && !m.st.elementary) {
      const c = apply(m.geo.M[m.st.root], m.geo.hex[m.st.root].centre);
      if (!(c[2] < Math.cosh(2.2))) settle(m);
    }
    if (!m.st.view.every(Number.isFinite) || !placed(m)) { back(); return false; }
    const cap = step.allowExcursion || ck === 'uhp' ? CUSP_DEPTH_MAX_UHP : CUSP_DEPTH_MAX;
    const fcap = step.allowExcursion ? CUSP_DEPTH_MAX_UHP : FUNNEL_DEPTH_MAX;
    if (cuspDepth(m) > Math.max(cap, wasDepth) + 1e-9 || funnelDepth(m) > Math.max(fcap, wasFDepth) + 1e-9) { back(); return false; }
    ctrl.ride(S);
    return true;
  };

  const ctrl = createPlayController({
    ...playState(() => m, { getChartKind: () => ck, getGone: () => gone }),
    getSphereChart: () => sc,
    activeEuclidChart: () => ec,
    getWeave: () => null,
    getWeaveOpts: () => WEAVE,
    isFluidy: () => false,
    isRosette: (mod) => !!(mod && mod.st && mod.st.rosette),
    isFrieze: (mod) => !!(mod && mod.st && mod.st.frieze),
    isShown2: () => true,
    isStill: () => false,
    getDisc: () => ({
      stop() {},
      hasHand: () => false,
      moving: () => false,
      swipeInfo: () => null,
      euclidGeom: () => (m.kind === 'E' ? paintView().euclidGeom : null),
      paintView,
    }),
    getPaneState: () => ({ paneOn: false, paneB: null, setPaneB() {} }),
    resetGone: () => { gone = I3.slice(); },
    resetHome: () => {},
    getSkipLog: () => null,
    getGoBtn: () => null,
    orderAt,
    playable: () => null,
    moveStep,
    movePattern: (from, to) => {
      if (m.kind === 'S') {
        if (sc === 'peirce') panPeirce(m.st, to[0] - from[0], to[1] - from[1]);
        else pan(m, from, to);
      } else if (m.kind === 'E') {
        if (ec === 'riemann') riemannView = stepRiemannView(riemannView, from, to);
        else if (ec === 'ring') {
          const dTh = Math.atan2(Math.sin(to[0] - from[0]), Math.cos(to[0] - from[0]));
          const dWx = RING_KAPPA * dTh;
          ringX += dWx;
          pan(m, [0, 0], [dWx, 0]);
        } else {
          const frieze = !!(m.st && m.st.frieze);
          pan(m, from, frieze ? [to[0], from[1]] : to);
          if (frieze) m.st.view[5] = 0;
        }
      }
    },
    turnPattern: (p, a, free = false, own = false, rotation = null) => {
      if (m.kind === 'S') stepSphere(m.st, p[0] * a, p[1] * a, p[2] * a, rotation);
      else if (m.kind === 'E') {
        if (ec === 'riemann' && !free) riemannView = spinRiemannView(riemannView, a);
        else if (ec === 'ring' && !free) ringX -= RING_KAPPA * a;
        else {
          const c = rotation ? rotation[0] : Math.cos(a), s = rotation ? rotation[1] : Math.sin(a);
          const px = p[0], py = p[1], tx0 = px - c * px + s * py, ty0 = py - s * px - c * py;
          const R = [c, -s, tx0, s, c, ty0, 0, 0, 1];
          const V = m.st.view;
          m.st.view = [
            R[0] * V[0] + R[1] * V[3] + R[2] * V[6], R[0] * V[1] + R[1] * V[4] + R[2] * V[7], R[0] * V[2] + R[1] * V[5] + R[2] * V[8],
            R[3] * V[0] + R[4] * V[3] + R[5] * V[6], R[3] * V[1] + R[4] * V[4] + R[5] * V[7], R[3] * V[2] + R[4] * V[5] + R[5] * V[8],
            0, 0, 1,
          ];
        }
      }
    },
    fenceFlat: () => false,
    settleAll,
    panePush: () => {},
    refreshPreview: () => {},
    fluidMarkDirty: () => {},
    markDirty2: () => {},
    request: () => {},
    address: () => {},
    clearGlide: () => {},
    unslide: () => {},
    finishMoves: () => {},
    looseWeave: () => ({ classes: [], lmin: 0 }),
  });

  return {
    m,
    ctrl,
    getGone: () => gone.slice(),
    getRiemann: () => riemannView.slice(),
    getRingX: () => ringX,
    setChart: (c) => { ck = c; sc = c; ec = c; },
  };
}

test('n-1206-184125 / n-1214-153525: *2233 in disc, klein, and uhp plays straight down (dir=270) continuously without stalling', () => {
  for (const ch of ['disc', 'klein', 'uhp']) {
    const rig = makeRig('*2233', { chartKind: ch });
    const ticks = rig.ctrl.pathTicks();
    assert.ok(ticks.includes(270) && ticks.includes(90) && ticks.includes(0) && ticks.includes(180), `${ch} offers cardinal directions (${ticks})`);
    assert.equal(rig.ctrl.setPath({ rate: 2, dir: 270 }, true), true);
    assert.equal(rig.ctrl.goOn(true), true);
    const s0 = rig.ctrl.playSummary();
    assert.equal(((s0.dirDeg % 360) + 360) % 360, 270, `${ch}: starts pointing straight down (270)`);
    assert.equal(s0.lead, false, `${ch}: explicit dir=270 skips UHP upright lead`);
    let t = 0;
    for (let i = 0; i < 180; i++) {
      t += 16.67;
      assert.equal(rig.ctrl.stepPlay(t, 16.67), true, `${ch} frame ${i} steps cleanly`);
    }
    const s1 = rig.ctrl.playSummary();
    assert.ok(s1 && s1.kind === 'go' && s1.done > 1 && s1.blocked === 0 && (((s1.dirDeg % 360) + 360) % 360 === 270), `${ch}: continuous downward Play (${JSON.stringify({ done: s1.done, blocked: s1.blocked, dirDeg: s1.dirDeg })})`);
    rig.ctrl.stopPlay();
  }
});

test('the mirror that runs under a point of the picture is known by its way in Play\'s list, on every kind of surface with mirrors', () => {
  // (for a right click on a mirror of a kaleidoscope, which has no name of its own among the places: page-places.js, installRightClick)
  let tried = 0;
  for (const sig of ['*642', '2*32', '3*22', '3*42', '*2223', '*23i', '2f*', '3**', '*3232', '*632', '4*2', '*442', '22*', '**', '*x', '3*3', '2*22', '*2222', '*532', '*432', '3*2', '*22', '*22i']) {
    const rig = makeRig(sig), { m, ctrl } = rig;
    if (m.kind === 'H') pan(m, [0, 0], [0.05, 0.03]);
    const ways = ctrl.pathWays().filter((w) => w.name.kind === 'mirror'), sc = scene(m, m.kind === 'S' ? 2 : 4);
    assert.ok(ways.length > 0, `${sig} has mirrors to follow`);
    for (const w of ways) {
      const at = ctrl.wayTarget(w.id);
      assert.ok(at, `${sig}: ${w.id} stands somewhere`);
      const R = mirrorUnder(m, sc, at.p, 0.05), got = R && ctrl.mirrorWay(R);
      assert.ok(got, `${sig}: a mirror runs where ${w.label} (${w.id}) is`);
      // (at a corner of odd order a mirror runs on as the next one: to the group the two are one. And two that cross where the point is are both under it)
      const other = ways.find((q) => q.id === got), odd = (w.label.match(/\d+/g) || []).some((n) => Number(n) % 2);
      if (got !== w.id && !odd) {
        const n = (v) => (m.kind === 'H' ? Math.abs(Math.asinh(v)) : Math.abs(v)), M = ctrl.wayTarget(got);
        assert.ok(M && (m.kind === 'E' ? Math.hypot(M.p[0] - at.p[0], M.p[1] - at.p[1]) : m.kind === 'H' ? Math.acosh(Math.max(1, M.p[2] * at.p[2] - M.p[0] * at.p[0] - M.p[1] * at.p[1])) : n(Math.acos(Math.min(1, Math.abs(M.p[0] * at.p[0] + M.p[1] * at.p[1] + M.p[2] * at.p[2]))))) < 0.05, `${sig}: under ${w.label} (${w.id}) runs ${other ? other.label : got}`);
      }
      tried++;
    }
  }
  assert.ok(tried > 40, `${tried} mirrors`);
});

test('a glide of a flat surface is followed where it runs now, however the picture was turned since the list of ways was made', () => {
  // (until Tue 22 Dec 2026 the list kept the heading of the day it was made: turned by more than 26 degrees, Play along the
  // glide of 22* or of 4*2 went along the page's own line, 40 degrees on: at −140 where the glide ran at 130, and lit nothing)
  const between = (a, b) => { const d = Math.abs(a - b) % 180; return Math.min(d, 180 - d); };
  for (const [sig, dirs] of [['22*', ['glide']], ['4*2', ['glide.0', 'glide.1']], ['22x', ['glide']], ['*x', ['glide']]]) for (const deg of [0, 20, 40, 75, 90, 137, 180, -60]) for (const dir of dirs) {
    const rig = makeRig(sig, { euclidChart: 'plane' }), name = `${sig}, ${dir}, turned by ${deg} degrees`;
    assert.ok(rig.ctrl.pathWays().some((w) => w.id === dir), `${sig} offers ${dir}`);
    const was = rig.ctrl.wayMatrix(dir);
    const heading = () => { rig.ctrl.setPath({ rate: 1, dir }, true); assert.equal(rig.ctrl.goOn(true), true, name); const d = rig.ctrl.playSummary().dirDeg; rig.ctrl.stopPlay(); return d; };
    const before = heading();
    const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), V = rig.m.st.view;                 // (as a hand turns the plane: page-camera.js, turnFlat)
    rig.m.st.view = [c * V[0] - s * V[3], c * V[1] - s * V[4], c * V[2] - s * V[5], s * V[0] + c * V[3], s * V[1] + c * V[4], s * V[2] + c * V[5], 0, 0, 1];
    const after = heading();
    assert.ok(between(after, before + deg) < 0.01, `${name}: Play heads ${after.toFixed(1)}, the glide runs at ${(before + deg).toFixed(1)}`);
    const now = rig.ctrl.wayMatrix(dir);
    assert.ok(was && now, `${name}: its generator is known, to be lit`);
    assert.ok(now[0] * now[4] - now[1] * now[3] < 0, `${name}: and it is a glide`);
  }
});

test('a glide that is lit takes the pattern onto itself, and is the shortest along its axis: of every wallpaper and frieze that has one, at every Length, from Play\'s list and from a crosscap of Reload\'s', () => {
  // (`QUEUE.md`, item 65. Until Tue 29 Dec 2026 a glide that the group does not name went as far as the next axis lies beside it: on 4∗2 twice too far, on 22∗ anywhere at any Length but its own; and × of 22×, drawn out by half, lit nothing)
  const seen = {};
  for (const sig of ['o', '2222', '333', '442', '632', '*2222', '*333', '*442', '*632', '2*22', '3*3', '4*2', '22*', '22x', '**', 'xx', '*x', 'ii', 'ix', 'i*', '*ii', '22i', '2*i', '*22i']) for (const by of [1, 0.5, 0.7, 1.2, 1.6, 2]) {
    const { m, ctrl } = makeRig(sig), cut = cutsOf(m).find((c) => c.len);
    if (by !== 1 && !cut) continue;
    if (cut) setLen(m, cut.id, cut.len * by);
    const its = tcGroup(baseFluidDomain(m)).els.map((M) => ({ M, what: describeIso('E', M) })).filter(({ what }) => what.type === 'glide');
    const rows = [...ctrl.pathWays().filter((w) => w.name.kind === 'glide').map((w) => [w.id, ctrl.wayMatrix(w.id)]), ...namedPlaces(m).filter((pl) => pl.kind === 'cross').map((pl) => [pl.label, ctrl.placeMatrix(pl.id)])];
    for (const [id, M] of rows) {
      const at = `${sig}, ${id}, its Length times ${by}`;
      assert.ok(M, `${at}: something is lit`);
      assert.ok(its.some((el) => el.M.every((v, i) => Math.abs(v - M[i]) < 1e-6)), `${at}: what is lit is one of the group's glides`);
      const { axis: { at: [x, y], dir: [ux, uy] }, length } = describeIso('E', M), onAxis = ({ what: { axis: { at: q, dir } } }) => Math.hypot(dir[0] * uy - dir[1] * ux, (q[0] - x) * uy - (q[1] - y) * ux) < 1e-6;
      assert.ok(length < Math.min(...its.filter(onAxis).map(({ what }) => what.length)) + 1e-6, `${at}: none is shorter there`);
      (seen[sig] ??= new Set()).add(id);
    }
  }
  assert.deepEqual(Object.fromEntries(Object.entries(seen).map(([sig, ids]) => [sig, [...ids].join(' ')])), { '4*2': 'glide.0 glide.1', '22*': 'glide', '22x': 'glide ×', xx: 'glide.0 glide.1 ×₁ ×₂', '*x': 'glide ×', ix: 'glide ×', '2*i': 'glide' });
});

test('Left and Right of every strip, and the two turns of every rosette, light the motion that the picture has made of itself once Play has gone a leg that way: the least of the group, also where that is no generator of its own', () => {
  // (QUEUE.md, item 72: until Wed 30 Dec 2026 ∗∞∞, 22∞, 2∗∞ and ∗22∞, whose generators are mirrors and half turns, lit nothing there, and no ∗n• did either. And until Thu 31 Dec a rosette of more than twelve turns and mirrors, ∗7•, 13• and up, lit nothing but under the Scrolls and Draw: the
  //  fluid has no piece of it, and what is lit is told on the one that those two prints have)
  const seen = {};
  for (const sig of ['ii', 'ix', 'i*', '*ii', '22i', '2*i', '*22i', '2.', '3.', '5.', '7.', '*2.', '*3.', '*4.', '*5.', '*6.', '*7.', '*8.', '(13).', '(24).', '*(12).', '*(30).']) for (const euclidChart of sig.endsWith('.') ? ['plane', 'riemann'] : ['plane', 'ring']) {
    const { m, ctrl } = makeRig(sig, { euclidChart }), base = baseFluidDomain(m) ?? scrollLayoutDomain(m), els = tcGroup(base).els, [right, left] = ['cw', 'ccw'].map((id) => ctrl.wayMatrix(id)), what = `${sig} on the ${euclidChart}`, P = picToDomMatrix(m, base), isRosette = sig.endsWith('.');
    assert.ok(right && left, `${what}: something is lit`);
    assert.ok([right, left].every((M) => els.some((el) => el.every((v, i) => Math.abs(v - M[i]) < 1e-9))), `${what}: what is lit is one of the group's`);
    assert.ok(mul(right, left).every((v, i) => Math.abs(v - I3[i]) < 1e-9), `${what}: the one undoes the other`);
    const [r, l] = [right, left].map((M) => toPicIso(m, P, M)), its = describeIso('E', right);
    // (as Play goes: to the right and clockwise by the one, to the left and against the clock by the other)
    if (isRosette) { const n = Number(/\d+/.exec(sig)[0]), angle = (M) => Math.atan2(M[3], M[0]); assert.ok(Math.abs(Math.abs(angle(l)) - (2 * Math.PI) / n) < 1e-9 && (n === 2 || (angle(l) > 0 && angle(r) < 0)), `${what}: ${angle(l)} and ${angle(r)}`); }
    else {
      const slides = els.map((M) => [M, describeIso('E', M)]).filter(([, w]) => ['slide', 'glide'].includes(w.type)); assert.ok(r[2] > 0 && l[2] < 0 && Math.abs(its.length - Math.min(...slides.map(([, w]) => w.length))) < 1e-9, `${what}: ${r[2]} and ${l[2]}`);
    }
    (seen[its.type] ??= new Set()).add(sig);
  }
  assert.deepEqual(Object.fromEntries(Object.entries(seen).map(([type, sigs]) => [type, [...sigs].join(' ')])), { slide: 'ii i* *ii 22i *22i', glide: 'ix 2*i', turn: '2. 3. 5. 7. *2. *3. *4. *5. *6. *7. *8. (13). (24). *(12). *(30).' });
  // (and its mirrors, which Play goes along on Riemann's sphere: the one of them that Play takes there)
  for (const [sig, id] of [['*6.', 'mirror.0'], ['*7.', 'mirror'], ['*8.', 'mirror'], ['*(12).', 'mirror'], ['*(30).', 'mirror']]) {
    const { m, ctrl } = makeRig(sig, { euclidChart: 'riemann' }), M = ctrl.wayMatrix(id), base = baseFluidDomain(m) ?? scrollLayoutDomain(m), its = M && describeIso('E', toPicIso(m, picToDomMatrix(m, base), M)); ctrl.setPath({ rate: 1, dir: id }, true); assert.equal(ctrl.goOn(true), true);
    const { t } = ctrl.getPlay(); assert.ok(its?.type === 'mirror' && Math.abs(its.axis.dir[0] * t[1] - its.axis.dir[1] * t[0]) < 1e-9 && tcGroup(base).els.some((el) => el.every((v, i) => Math.abs(v - M[i]) < 1e-9)), `${sig}, ${id}: ${JSON.stringify(its)}, and Play goes ${t}`);
    assert.ok(ctrl.wayTarget(id) && ctrl.wayTarget('cw'), `${sig}: as on ∗6•, both have a place`);
  }
  // (a point that has no turn, and the bare plane, have nothing to light)
  for (const sig of ['.', '1.', '*1.']) for (const id of ['cw', 'ccw']) assert.equal(makeRig(sig).ctrl.wayMatrix(id), null, sig);
});

test('CW and CCW of a tube\'s ring light the way once through its waist that Play goes, and a press on either leaves the ring where it stands', () => {
  // (until Thu 31 Dec 2026 they lit nothing: they are no generator of the list, and the strip's rule was for flat strips alone)
  for (const sig of ['ff', '22f', 'fx', 'f*']) {
    const { m, ctrl } = makeRig(sig, { chartKind: 'ring' }), base = baseFluidDomain(m), P = picToDomMatrix(m, base), grp = tcGroup(base);
    for (const [id, left] of [['cw', 1], ['ccw', -1]]) {
      const M = ctrl.wayMatrix(id); assert.ok(M, `${sig}, ${id}: something is lit`); const its = describeIso('H', M), to = apply(M, grp.p0), home = apply(inv(tcLocate(walkOf(grp), to).g), to);
      assert.ok(its.type === 'slide' && dist(home, grp.p0) < 1e-6, `${sig}, ${id}: it takes the pattern onto itself: ${its.type}`);
      ctrl.setPath({ rate: 1, dir: id }, true); assert.equal(ctrl.goOn(true), true); const { F, len } = ctrl.getPlay(), x = toPicIso(m, P, M)[2];
      assert.ok(Math.abs(its.length - len) < 1e-6 && left * F[0] > 0 && left * x > 0, `${sig}, ${id}: ${its.length} long, and Play goes ${len}, to ${F[0]}; the middle goes to ${x}`);
      assert.equal(ctrl.wayTarget(id), null, `${sig}, ${id}: it has no place to be brought to the middle`); ctrl.stopPlay();
    }
  }
});

test('what Left and Right of a strip light lies within its band, on the strip and on its ring', () => {
  // (a slide has no line of its own and is shown from the piece's own point, which on most strips lies seven hundredths beyond the edge: there it stood beside the picture)
  for (const sig of ['ii', 'i*', '*ii', '22i', '*22i']) for (const chart of ['plane', 'ring']) {
    const seen = lit(sig, chart, 'slide'); for (let i = 0; i < 7; i++) seen.sharp();           // (it is made in the seventh picture at the latest)
    const half = seen.m.st.L / 2, high = seen.sharp().flatMap(({ rows }) => rows.flat()).map(([x, y]) => Math.abs(seen.pane.toPoint(x, y)?.p?.[1] ?? Infinity));
    assert.ok(high.length > 20 && Math.max(...high) < 0.95 * half, `${sig} on its ${chart}: up to ${Math.max(...high).toFixed(2)} from the middle line, and the band ends at ${half}`);
  }
});

test('and it is the same glide in the picture however far a hand has pulled that by whole steps of the pattern', () => {
  // (the glides are looked for in a list of the group's elements that ends two pieces out. Until Tue 29 Dec 2026 none was found three steps away, and one of the length 1 was lit that is none of the group's)
  let glides = 0;
  for (const sig of ['4*2', '22*', '22x', 'xx', '*x', 'ix', '2*i']) for (const by of [1, 1.6]) {
    const told = (steps) => {
      const { m, ctrl } = makeRig(sig), cut = cutsOf(m).find((c) => c.len), V = m.st.view;
      if (cut) setLen(m, cut.id, cut.len * by);
      const d = baseFluidDomain(m), [x, y] = [0, 1].map((i) => steps * (d.e1[i] + (d.frieze ? 0 : d.e2[i])));
      pan(m, [0, 0], [V[0] * x + V[1] * y, V[3] * x + V[4] * y]);
      const P = picToDomMatrix(m, d);
      return [...ctrl.pathWays().filter((w) => w.name.kind === 'glide').map((w) => [w.id, ctrl.wayMatrix(w.id)]), ...namedPlaces(m).filter((pl) => pl.kind === 'cross').map((pl) => [pl.label, ctrl.placeMatrix(pl.id)])].map(([id, M]) => [id, describeIso('E', toPicIso(m, P, M)).length]);
    };
    const here = told(0);
    for (const steps of [1, 3, 8, -5]) told(steps).forEach(([id, length], i) => { assert.ok(Math.abs(length - here[i][1]) < 1e-6, `${sig}, ${id}, its Length times ${by}, ${steps} steps away: ${length} and as it opens ${here[i][1]}`); glides++; });
  }
  assert.ok(glides > 60, `${glides} glides`);
});

test('n-1214-161411 / n-1214-221857: 23∞ horocycle glides along infinity endlessly at constant cusp depth across disc, klein, uhp', () => {
  for (const ch of ['disc', 'klein', 'uhp']) {
    const rig = makeRig('23i', { chartKind: ch });
    const ways = rig.ctrl.pathWays();
    assert.ok(ways.some((w) => w.id === 'horo'), `${ch}: 23∞ offers Horocycle`);
    assert.equal(rig.ctrl.setPath({ rate: 4, dir: 'horo' }, true), true);
    assert.equal(rig.ctrl.goOn(true), true);
    const s0 = rig.ctrl.playSummary();
    assert.equal(s0.horo, true, `${ch}: horocycle mode active`);
    const d0 = cuspDepth(rig.m);
    let t = 0;
    for (let i = 0; i < 200; i++) {
      t += 16.67;
      assert.equal(rig.ctrl.stepPlay(t, 16.67), true, `${ch} horo frame ${i}`);
    }
    const d1 = cuspDepth(rig.m);
    const s1 = rig.ctrl.playSummary();
    assert.ok(s1 && s1.blocked === 0 && s1.done > 2, `${ch}: ran continuously without blocking`);
    assert.ok(Math.abs(d1 - d0) < 1e-3, `${ch}: cusp depth stays invariant along horocycle (${d0.toFixed(4)} -> ${d1.toFixed(4)})`);
    // Negative rate reverses horocycle sense smoothly without resyncing
    const dirBefore = s1.dirDeg;
    rig.ctrl.setPath({ rate: -4, dir: 'horo' }, true);
    const s2 = rig.ctrl.playSummary();
    assert.equal(s2.sense, -1);
    assert.equal(s2.resync, false);
    assert.equal(Math.round(Math.abs(((s2.dirDeg - dirBefore + 540) % 360) - 180)), 180, `${ch}: negative rate reverses horocycle direction`);
    rig.ctrl.stopPlay();
  }
});

test('Principle 0 & 1 sweep: every surface category and chart offers valid non-dead paths and runs continuously', () => {
  const cases = [
    ['*2233', { chartKind: 'disc' }, ['mirror.0', 'mirror.1', 'mirror.2', 'mirror.3', 'orbit.3.0', 'orbit.3.1', 'orbit.2.0', 'orbit.2.1']],
    ['*2233', { chartKind: 'uhp' }, ['horo', 'mirror.0', 'orbit.3.0']],
    ['*2223', { chartKind: 'disc' }, ['mirror.0', 'mirror.1', 'mirror.2', 'mirror.3', 'orbit.3', 'orbit.2.0', 'orbit.2.1', 'orbit.2.2']],
    ['*642', { chartKind: 'disc' }, ['mirror.0', 'mirror.1', 'mirror.2', 'orbit.6', 'orbit.4', 'orbit.2']],
    ['23*', { chartKind: 'disc' }, ['mirror', 'glide', 'orbit.3', 'orbit.2']],
    ['23i', { chartKind: 'disc' }, ['horo', 'orbit.3', 'orbit.2']],
    ['3333', { chartKind: 'klein' }, ['orbit.3.0', 'orbit.3.1', 'orbit.3.2', 'orbit.3.3']],
    ['2223', { chartKind: 'disc' }, ['orbit.3', 'orbit.2.0', 'orbit.2.1', 'orbit.2.2']],
    ['oo', { chartKind: 'disc' }, ['handle.0', 'handle.1', 'handle.2', 'handle.3']],
    ['22f', { chartKind: 'disc' }, ['cut', 'orbit.2.0', 'orbit.2.1']],
    ['442', { euclidChart: 'plane' }, ['orbit.4.0', 'orbit.4.1', 'orbit.2']],
    ['442', { euclidChart: 'riemann' }, ['spin', 'orbit.4.0', 'orbit.4.1', 'orbit.2']],
    ['632', { euclidChart: 'plane' }, ['orbit.6', 'orbit.3', 'orbit.2']],
    ['*632', { euclidChart: 'plane' }, ['mirror.0', 'mirror.1', 'mirror.2', 'orbit.6', 'orbit.3', 'orbit.2']],
    ['4*2', { euclidChart: 'plane' }, ['mirror', 'glide.0', 'glide.1', 'orbit.4', 'orbit.2']],
    ['*532', { sphereChart: 'globe' }, ['orbit.5', 'orbit.3', 'orbit.2', 'mirror.0', 'mirror.1', 'mirror.2', 'spin']],
    ['*532', { sphereChart: 'peirce' }, ['orbit.5', 'orbit.3', 'orbit.2', 'mirror.0', 'mirror.1', 'mirror.2']],
    ['223', { sphereChart: 'lambert' }, ['orbit.3', 'orbit.2.0', 'orbit.2.1', 'spin']],
    ['*', { sphereChart: 'projdisc' }, ['mirror', 'spin']],
    ['6.', { euclidChart: 'plane' }, ['ccw', 'cw']],
    ['6.', { euclidChart: 'riemann' }, ['ccw', 'cw']],
    ['ix', { euclidChart: 'plane' }, ['glide', 'ccw', 'cw']],
    ['2*i', { euclidChart: 'ring' }, ['cw', 'ccw']],
  ];

  for (const [sig, opts, expectedIds] of cases) {
    const rig = makeRig(sig, opts);
    const ways = rig.ctrl.pathWays();
    const ids = ways.map((w) => w.id);
    for (const reqId of expectedIds) {
      assert.ok(ids.includes(reqId), `${sig} (${JSON.stringify(opts)}): has way ${reqId} in [${ids.join(', ')}]`);
    }
    // n-1217-115320: no key "Auto" (a way with no id): every way of the list is a path of its own, with a name
    assert.ok(ways.every((w) => typeof w.id === 'string' && w.id), `${sig} (${JSON.stringify(opts)}): every way has an id (no "Auto")`);
    assert.ok(ways.every((w) => w.label !== 'Auto' && w.label && w.name && w.name.label === w.label && w.name.parts.map((q) => q.text).join('') === w.label && w.name.icon && w.name.icon.shape),
      `${sig} (${JSON.stringify(opts)}): every way has its generator's name and mark`);
    assert.equal(new Set(ways.map((w) => w.label)).size, ways.length, `${sig} (${JSON.stringify(opts)}): no two ways of one name [${ways.map((w) => w.label).join(', ')}]`);
    // Exercise every offered named way + a couple of dial ticks
    for (const w of ways) {
      if (w.id === null) continue;
      rig.ctrl.setPath({ rate: 2, dir: w.id }, true);
      assert.equal(rig.ctrl.goOn(true), true, `${sig} way=${w.id}: goOn`);
      let t = 0;
      for (let i = 0; i < 40; i++) {
        t += 16.67;
        assert.equal(rig.ctrl.stepPlay(t, 16.67), true, `${sig} way=${w.id} frame ${i}`);
      }
      const sum = rig.ctrl.playSummary();
      assert.ok(sum && sum.done > 0 && sum.blocked === 0, `${sig} way=${w.id}: progressed cleanly`);
      rig.ctrl.stopPlay();
    }
    const ticks = rig.ctrl.pathTicks();
    for (const deg of ticks.slice(0, 2)) {
      rig.ctrl.setPath({ rate: 2, dir: deg }, true);
      assert.equal(rig.ctrl.goOn(true), true, `${sig} dir=${deg}: goOn`);
      let t = 0;
      for (let i = 0; i < 30; i++) {
        t += 16.67;
        assert.equal(rig.ctrl.stepPlay(t, 16.67), true, `${sig} dir=${deg} frame ${i}`);
      }
      rig.ctrl.stopPlay();
    }
  }
});

// His note of Wed 16 Dec 2026, 13:43, of ∗2223's list ("Mirror B" and "Cut" side by side): "they look like the same
// thing, so why do I have cut there? Simplify this". A cut that runs along a mirror, and one that is a handle's waist
// the list already names, is no longer a key of its own. An address written before still asks for it by its id, and
// the id still means the same cut.
test('n-1216-134357: a cut that is another way of the list is not listed beside it, and dir=cut of an address is still followed', () => {
  for (const [sig, dir] of [['*2233', 'cut'], ['*2223', 'cut'], ['oo', 'cut.0'], ['oo', 'cut.1']]) {
    const rig = makeRig(sig, { chartKind: 'disc' });
    const ways = rig.ctrl.pathWays();
    assert.ok(!ways.some((w) => w.id === dir), `${sig}: ${dir} is not a key of the list [${ways.map((w) => w.id).join(', ')}]`);
    assert.ok(!ways.some((w) => /^Cut\b/.test(w.label)), `${sig}: no key "Cut" [${ways.map((w) => w.label).join(', ')}]`);
    assert.equal(rig.ctrl.setPath({ rate: 2, dir }, true), true, `${sig}: dir=${dir} is taken`);
    assert.equal(rig.ctrl.goOn(true), true, `${sig} dir=${dir}: goOn`);
    let t = 0;
    for (let i = 0; i < 40; i++) {
      t += 16.67;
      assert.equal(rig.ctrl.stepPlay(t, 16.67), true, `${sig} dir=${dir} frame ${i}`);
    }
    const sum = rig.ctrl.playSummary();
    assert.ok(sum && sum.done > 0 && sum.blocked === 0 && !sum.orbit && sum.F, `${sig} dir=${dir}: runs along the cut's geodesic`);
    rig.ctrl.stopPlay();
  }
  // (a cut that is a feature's own and no other way's keeps its key, by the feature's name: a funnel's waist)
  for (const sig of ['22f', '23f']) {
    const ways = makeRig(sig, { chartKind: 'disc' }).ctrl.pathWays();
    assert.deepEqual(ways.filter((w) => w.id === 'cut').map((w) => w.label), ['f'], `${sig}: the funnel's waist is the way "f"`);
  }
});

test('n-1214-221932: pathWays() and pathTicks() adapt to the current chart/view', () => {
  const h = makeRig('*2233', { chartKind: 'disc' });
  const discWays = h.ctrl.pathWays().map((w) => w.id);
  const discTicks = h.ctrl.pathTicks();
  h.setChart('uhp');
  const uhpWays = h.ctrl.pathWays().map((w) => w.id);
  const uhpTicks = h.ctrl.pathTicks();
  assert.ok(!discWays.includes('horo') && uhpWays.includes('horo'), 'UHP adds Horocycle for closed hyperbolic surface');
  assert.deepEqual(uhpTicks, [0, 90, 180, 270]);
  assert.ok(discTicks.length >= 8);

  const r = makeRig('6.', { euclidChart: 'plane' });
  assert.deepEqual(r.ctrl.pathTicks(), []);
  r.setChart('riemann');
  assert.deepEqual(r.ctrl.pathTicks(), [0, 45, 90, 135, 180, 225, 270, 315]);

  const s = makeRig('*532', { sphereChart: 'globe' });
  assert.ok(s.ctrl.pathWays().some((w) => w.id === 'spin'));
  s.setChart('peirce');
  assert.ok(!s.ctrl.pathWays().some((w) => w.id === 'spin'), 'Peirce omits in-plane Spin in favor of pan directions');
  // (the ball's two other sheets, Tue 22 Dec 2026: a strip has its two ways, as a frieze has, and no way up it that would go
  // sideways; Lee's triangles have twelve that come round)
  assert.deepEqual(s.ctrl.pathTicks(), [0, 45, 90, 135, 180, 225, 270, 315]);
  s.setChart('mercator');
  assert.deepEqual(s.ctrl.pathTicks(), [0, 180]);
  assert.ok(!s.ctrl.pathWays().some((w) => w.id === 'spin'));
  s.setChart('lee');
  assert.deepEqual(s.ctrl.pathTicks(), [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330]);
  for (const chart of ['peirce', 'lee', 'mercator']) {
    s.setChart(chart);
    for (const deg of s.ctrl.pathTicks()) {
      s.ctrl.setPath({ dir: deg });
      const { activeDir } = s.ctrl.pathDial();
      assert.ok(Math.abs(((activeDir - deg + 540) % 360) - 180) < 1e-6, `${chart}: at ${deg} degrees Play goes to ${activeDir}`);
    }
    s.ctrl.setPath({ dir: null });
  }
});

test('page-address round-trip preserves named dir= trajectories across URL serialization', () => {
  const m = makeModel(parseSignature('23i'));
  for (const dir of [270, 'horo', 'orbit.3', 'mirror']) {
    const hash = fullAddress({
      m,
      viewOf: () => m.st.view,
      fresh: { key: '', v: '', g: '' },
      L: null,
      chartKind: 'disc',
      sphereChart: 'globe',
      activeEuclidChart: 'plane',
      opensIn: () => 'plane',
      print: { kind: 'chain', theta: [] },
      marksOn: true,
      marksDefault: true,
      jetsLook: 'glow',
      jetsViscosity: 0.001,
      tc: '',
      waveInks: 'kind',
      patZoom: 1,
      riemannView: I3,
      stageView: { az: 0, el: 0, zoom: 1, roll: 0 },
      eye0: { az: 0, el: 0, zoom: 1, roll: 0 },
      sv: '',
      unpainted: false,
      sel: [],
      mainTab: 'pattern',
      defaultTabOf: () => 'pattern',
      decomposing: false,
      aboutToken: '',
      toyAsked: false,
      toy: false,
      guestKind: null,
      zipPos: null,
      unfPos: null,
      playPath: { rate: 4, dir },
      isPlayingGo: true,
      printPaused: false,
      printTime: null,
    });
    assert.ok(hash.includes(`dir=${dir}`), `hash carries dir=${dir}: ${hash}`);
    const look = lookOf('#' + hash, m, {
      prints: ['chain', 'jets'],
      eye0: { az: 0, el: 0, zoom: 1, roll: 0 },
      flatChartOf: () => 'plane',
      defaultTabOf: () => 'pattern',
    });
    assert.deepEqual(look.path, { rate: 4, dir });
    assert.equal(look.go, true);
  }
});

test('Principle 2: mouse, touch, and pen long-press on #go2 open #path-pop identically without misfiring Play', async () => {
  function makeButton() {
    const listeners = new Map();
    const attrs = new Map();
    return {
      hidden: false,
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      focus() {},
      dispatch(type, props = {}) {
        let defPrev = false;
        const ev = {
          type,
          button: 0,
          isPrimary: true,
          pointerId: 1,
          pointerType: 'mouse',
          preventDefault() { defPrev = true; },
          get defaultPrevented() { return defPrev; },
          ...props,
        };
        for (const fn of listeners.get(type) || []) fn(ev);
        return ev;
      },
    };
  }

  for (const pointerType of ['mouse', 'touch', 'pen']) {
    const btn = makeButton();
    let playing = false, toggles = 0;
    const { pathPop } = installPathPop({
      $: (id) => (id === 'go2' ? btn : null),
      still: false,
      playCtrl: {
        getPath: () => ({ rate: 1, dir: null }),
        setPath: () => {},
        pathCan: () => ({ rate: true, reverse: true, dir: true }),
        pathTicks: () => [0, 90, 180, 270],
        goLine: () => ({ t: [1, 0], len: 1 }),
        isOn: () => playing,
        getPlay: () => (playing ? { kind: 'go' } : null),
        toggleByHand: () => { toggles++; playing = !playing; },
      },
      fullAddress: () => 'k=*2233',
      framed: false,
      FULL: '',
    });
    // Stub open/isOpen on pathPop since pop DOM element is null in this unit test
    let opened = false;
    pathPop.open = () => { opened = true; };
    pathPop.isOpen = () => opened;

    // Long press: pointerdown -> wait past PATH.hold -> pointerup -> click
    btn.dispatch('pointerdown', { pointerType, pointerId: 7 });
    await new Promise((r) => setTimeout(r, PATH.hold + 40));
    assert.equal(opened, true, `${pointerType}: hold opens popover`);
    btn.dispatch('pointerup', { pointerType, pointerId: 7 });
    const clickEv = btn.dispatch('click', { pointerType });
    assert.equal(clickEv.defaultPrevented, true, `${pointerType}: click after hold is suppressed`);
    assert.equal(toggles, 0, `${pointerType}: long hold does not toggle Play`);

    // Touch contextmenu followed by NO click still leaves next tap working
    if (pointerType === 'touch') {
      opened = false;
      btn.dispatch('pointerdown', { pointerType: 'touch', pointerId: 8 });
      btn.dispatch('contextmenu', { pointerType: 'touch', button: 0 });
      assert.equal(opened, true, 'touch contextmenu opens popover');
      btn.dispatch('pointerup', { pointerType: 'touch', pointerId: 8 });
      await new Promise((r) => setTimeout(r, 70));
      const nextClick = btn.dispatch('click', { pointerType: 'touch' });
      assert.equal(nextClick.defaultPrevented, false, 'next tap after contextmenu without click is NOT dead');
      assert.equal(toggles, 1, 'next tap starts Play cleanly');
    }
  }
});

test('n-1216-095316 / n-1216-102009 / n-1216-110550: *2223, *642, 23*, 3333, 442, 632, *532 switch ways distinctly both stopped and running, and return valid tcOverlay matrices', async () => {
  const { describeIso } = await import('../src/tc-group.js');
  const sigs = [
    ['*2223', { chartKind: 'disc' }, 'H'],
    ['*642', { chartKind: 'disc' }, 'H'],
    ['23*', { chartKind: 'disc' }, 'H'],
    ['3333', { chartKind: 'disc' }, 'H'],
    ['442', { euclidChart: 'plane' }, 'E'],
    ['632', { euclidChart: 'plane' }, 'E'],
    ['*532', { sphereChart: 'globe' }, 'S'],
  ];

  for (const [sig, opts, kind] of sigs) {
    const rig = makeRig(sig, opts);
    const ways = rig.ctrl.pathWays().filter((w) => w.id !== null);
    assert.ok(ways.length >= 3, `${sig} lists multiple generators (${ways.map((w) => w.id).join(', ')})`);

    // Every listed way has a valid generator matrix (except Spin which is view-centered)
    for (const w of ways) {
      if (w.id === 'spin') continue;
      const M = rig.ctrl.wayMatrix(w.id);
      assert.ok(Array.isArray(M) && M.length === 9, `${sig} ${w.id} yields 3x3 matrix for tcOverlay`);
      const desc = describeIso(kind, M);
      assert.notEqual(desc.type, 'identity', `${sig} ${w.id} matrix is non-identity (${desc.type})`);
    }

    // Switching across EVERY generator while Play is running updates the active trajectory immediately without sticking
    assert.equal(rig.ctrl.setPath({ rate: 2, dir: ways[0].id }, true), true);
    assert.equal(rig.ctrl.goOn(true), true);
    let t = 0;
    const seenMotion = [];
    for (const w of ways) {
      rig.ctrl.setPath({ rate: 2, dir: w.id }, true);
      t += 16.67;
      assert.equal(rig.ctrl.stepPlay(t, 16.67), true, `${sig} switched running Play to ${w.id}`);
      t += 16.67;
      assert.equal(rig.ctrl.stepPlay(t, 16.67), true, `${sig} second frame in ${w.id}`);
      const s = rig.ctrl.playSummary();
      assert.equal(s.resync, false, `${sig} ${w.id} applied immediately`);
      seenMotion.push({
        id: w.id,
        orbit: s.orbit,
        spin: s.spin,
        p: s.p,
        orbitAt: s.orbitAt,
        axis: s.axis,
        dirDeg: s.dirDeg,
        F: s.F,
      });
    }
    rig.ctrl.stopPlay();

    // *2223's list: the four corners by their names, then the four sides, then its translation
    // (until Thu 17 Dec 2026: Mirror A..D, Cut, Orbit 3, Orbit 2 #1..3)
    if (sig === '*2223') {
      assert.deepEqual(ways.map((w) => w.id + ' ' + w.label), [
        'orbit.2.0 ∗2₁', 'orbit.2.1 ∗2₂', 'orbit.2.2 ∗2₃', 'orbit.3 ∗3',
        'mirror.0 ∗2₁–∗3', 'mirror.1 ∗2₁–∗2₂', 'mirror.2 ∗2₃–∗3', 'mirror.3 ∗2₂–∗2₃',
        'slide Translation',
      ]);
      const o3 = seenMotion.find((x) => x.id === 'orbit.3');
      const o20 = seenMotion.find((x) => x.id === 'orbit.2.0');
      const o21 = seenMotion.find((x) => x.id === 'orbit.2.1');
      assert.ok(o3.orbit && o20.orbit && o21.orbit, '*2223 ∗3, ∗2₁ and ∗2₂ all run in orbit mode');
      const distP = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      assert.ok(distP(o3.p, o20.p) > 0.05, '∗3 and ∗2₁ orbit distinct centers');
      assert.ok(distP(o20.p, o21.p) > 0.05, '∗2₁ and ∗2₂ orbit distinct 2-fold centers');
      const mA = seenMotion.find((x) => x.id === 'mirror.0');
      const mB = seenMotion.find((x) => x.id === 'mirror.1');
      const sl = seenMotion.find((x) => x.id === 'slide');
      assert.ok(!mA.orbit && !mB.orbit && mA.F && mB.F, 'the sides ∗2₁–∗3 and ∗2₁–∗2₂ run along geodesics');
      assert.ok(sl && !sl.orbit && sl.F, '*2223: its translation runs along its geodesic');
      assert.ok(Math.abs(mA.dirDeg - mB.dirDeg) > 5, `∗2₁–∗3 (${mA.dirDeg}) and ∗2₁–∗2₂ (${mB.dirDeg}) have distinct directions`);
    }
  }

  // 442 pathDial() produces continuous floating-point tickPoints and continuous orbitDeg while Play is orbiting
  const r442 = makeRig('442', { euclidChart: 'plane' });
  r442.ctrl.setPath({ rate: 2, dir: 'orbit.2' }, true);
  r442.ctrl.goOn(true);
  const d0 = r442.ctrl.pathDial();
  let tt = 0;
  for (let i = 0; i < 30; i++) { tt += 16.67; r442.ctrl.stepPlay(tt, 16.67); }
  const d1 = r442.ctrl.pathDial();
  assert.ok(d1.orbitDeg < d0.orbitDeg - 1, `442 orbitDeg advances smoothly (${d0.orbitDeg.toFixed(2)} -> ${d1.orbitDeg.toFixed(2)})`);
  const a0 = d0.tickPoints.map((p) => p.angle);
  const a1 = d1.tickPoints.map((p) => p.angle);
  assert.ok(a0.length > 0 && a0.some((v, i) => Math.abs(v - a1[i]) > 1), '442 tickPoints angles update continuously');
  r442.ctrl.stopPlay();
});

// ---------------------------------------------------------------------------------------------------------------
// One name for a generator, wherever it is chosen (p-1921d119-1217-1148). His words, typed Thu 17 Dec 2026: "I kind of
// like the generators chosen in the Fenchel–Nielsen. When I'm selecting where to center or what to orbit around, I
// should use the same names everywhere, similar names and similar styles when showing."
//
// The class: every surface the page shows, in the three geometries, with every kind of feature. A frieze and a rosette
// are in it too: Play follows no generator of theirs but along the strip and round the middle, and their places still
// light their generators in Reload's list.
const NAMED = [
  // the hyperbolic plane
  '*642', '*2223', '23*', '3333', '237', '2223', '23i', '*238', '*23i', '*33i', 'o22', 'o33', 'oo', 'of', 'off', '222f', 'ff', '23x', 'o*',
  '2*23', '2*34', '*2*3', '2f*', 'ii*', '**x', 'o*23',
  // the plane: the wallpapers, the friezes, the rosettes
  '2222', '442', '632', '333', '*632', '*442', '*333', '*2222', '2*22', '4*2', '22*', '**', '*x', '22x', 'xx', 'o',
  'ii', '22i', '2*i', '*22i', '*ii', 'ix', '5.', '*3.',
  // the sphere
  '532', '432', '332', '33', '222', '*532', '*432', '*332', '*22', '*33', '3*2', '2*3', '3*', '*', 'x', '3x',
];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const strip = (m) => !!(m.st && (m.st.frieze || m.st.rosette));

test('p-1921d119-1217-1148: Play\'s list, Reload\'s places and Time + Color\'s generators give a generator one name and one mark', () => {
  for (const sig of NAMED) {
    const rig = makeRig(sig, {});
    const m = rig.m, ways = rig.ctrl.pathWays(), places = namedPlaces(m);
    const d = baseFluidDomain(m), grp = tcGroup(d), sets = tcGenSets(d);
    const namer = createGenNamer(m, d, grp.p0);
    // a generator of Time + Color that has a feature's name is a way of Play's list by that name, drawn the same
    // (a frieze's and a rosette's are not Play's to follow, nor is a round surface's crosscap)
    (sets && sets.length ? sets : [grp.std]).forEach((set, si) => {
      for (const n of namesOf(namer, set)) {
        if (!n.ends.length) continue;
        const w = ways.find((x) => x.label === n.label);
        if (!w) { assert.ok(strip(m) || (m.kind === 'S' && n.kind === 'glide'), `${sig} set ${si}: "${n.label}" of Time + Color is a way of Play's list [${ways.map((x) => x.label).join(', ')}]`); continue; }
        assert.ok(same(w.name.icon, n.icon), `${sig}: "${n.label}" has one mark in Play's list and in Time + Color`);
        assert.ok(same(w.name.parts, n.parts), `${sig}: "${n.label}" is written the same in Play's list and in Time + Color`);
        assert.equal(w.name.kind, n.kind, `${sig}: "${n.label}" is one kind of generator in both`);
      }
    });
    // a way that is one place's own has the place's name and the place's mark, as Reload's list draws it
    for (const w of ways) {
      const id = rig.ctrl.wayPlace(w.id);
      if (id === null) continue;
      const pl = places.find((x) => x.id === id);
      assert.ok(pl, `${sig} ${w.id}: the place is one of Reload's list`);
      assert.equal(w.label, pl.label, `${sig} ${w.id}: the way has its place's name`);
      assert.ok(same(w.name.icon, placeIcon(pl)), `${sig} ${w.id}: and its mark`);
      assert.deepEqual(w.name.parts, [{ text: pl.label, color: pl.color }], `${sig} ${w.id}: in its colour`);
    }
    // every point Reload can bring to the middle is a point Play can orbit, by one name (where Play follows generators)
    if (!strip(m)) {
      for (const pl of places) {
        if (pl.kind !== 'cone' && pl.kind !== 'corner') continue;
        const own = ways.filter((w) => rig.ctrl.wayPlace(w.id) === pl.id);
        assert.equal(own.length, 1, `${sig}: the point ${pl.label} is one way of Play's list`);
        assert.equal(own[0].kind, 'orbit');
      }
    }
  }
});

// The page's own list of surfaces: the catalogue (principle 1: a gate takes its cases from the page's lists). The
// table above says what each name is on 64 surfaces; this asks of all of them what must hold of any name.
test('p-1921d119-1217-1148: on every surface of the catalogue, every choice of Play\'s list and of Reload\'s and every generator of Time + Color has a name of its own: a feature\'s, two features\', a ∗ or the word for its kind', () => {
  // (a way of Play's that is no generator: a move of the view, and a cut's line by its card's number)
  const WORD = new RegExp(`^(${Object.values(KIND_WORDS).map(capital).join('|')}|Horocycle)( \\d+)?$`), VIEW = /^(Spin|Left|Right|CW|CCW)$/, CUT = /^Cut( \d+)?$/;
  const bare = (s) => s.replace(/[′″‴]+$/, ''), handle = (s) => s.replace(/[⁻⁺]$/, '');
  let surfaces = 0, ways = 0, places = 0, gens = 0;
  const noGroup = [];
  for (const e of FAMOUS.entries) {
    const sig = e.ascii, rig = makeRig(sig, {}), m = rig.m;
    if (m.kind === 'B') continue;
    surfaces++;
    const pl = namedPlaces(m), plNames = pl.map((p) => p.label);
    assert.equal(new Set(plNames).size, plNames.length, `${sig}: no two places of Reload's list have one name [${plNames.join(' ')}]`);
    assert.ok(!plNames.some((l) => !l || /origin/i.test(l)), `${sig}: every place has a name, and none is "Origin"`);
    const known = new Set([...plNames, ...plNames.map(handle)]);
    const named = (l) => { const b = bare(l); return WORD.test(b) || /^∗[₀-₉]*$/.test(b) || b.split('–').every((p) => known.has(p)); };
    const d = baseFluidDomain(m), grp = d ? tcGroup(d) : null;
    if (!grp) noGroup.push(sig);
    for (const p of pl) {
      const M = rig.ctrl.placeMatrix(p.id);
      assert.ok(Array.isArray(M) && M.length === 9 && M.every(Number.isFinite), `${sig}: the place ${p.label} has a generator to light`);
      places++;
    }
    const list = rig.ctrl.pathWays(), wl = list.map((w) => w.label);
    assert.equal(new Set(wl).size, wl.length, `${sig}: no two ways of Play's list have one name [${wl.join(' | ')}]`);
    // (and none is told as another is: a reader of the screen hears what is told, and not the name. ooooooo had sixteen alike)
    const told = list.map((w) => w.title);
    assert.equal(new Set(told).size, told.length, `${sig}: no two ways of Play's list are told alike [${told.join(' | ')}]`);
    for (const w of list) {
      assert.ok(w.label && !/auto/i.test(w.label), `${sig} ${w.id}: a way has a name, and none is "Auto"`);
      assert.ok(VIEW.test(w.label) || CUT.test(w.label) || named(w.label), `${sig} ${w.id}: "${w.label}" is a feature's name, two of them, a ∗ or the word for its kind [${plNames.join(' ')}]`);
      const id = rig.ctrl.wayPlace(w.id);
      if (id !== null) assert.equal(w.label, (pl.find((x) => x.id === id) || {}).label, `${sig} ${w.id}: a way that is a place's own has the place's name`);
      // (a name that no feature gives is the word for its kind, and what is said of the way says that word of it too: his note
      //  of Wed 23 Dec 2026, 11:01, n-1223-110112. "Slide" is what the picture does, along a mirror, a cut or a strip)
      const word = KIND_WORDS[w.name.kind], says = `${sig} ${w.id}: "${w.label}", told as "${w.title}"`;
      if (word && !w.name.ends.length) assert.equal(bare(w.label).replace(/ \d+$/, ''), capital(word), says);
      if (['turn', 'slide', 'glide', 'limit'].includes(w.name.kind)) assert.ok(w.title.startsWith(/^(turn|limit)$/.test(w.name.kind) ? 'Rotation about ' : capital(word)), says);
      assert.ok(!/\bglide (?!reflection)|\bglide$|translation slide|horocycle/i.test(w.title + ' ' + w.label), says);
      if (/\bslide\b/i.test(w.title)) assert.match(w.title, /^Slide (along (the mirror ∗|mirror \d|the cut$)|(left|right) along strip$)/, says);
      ways++;
    }
    if (!grp) continue;
    const sets = tcGenSets(d), namer = createGenNamer(m, d, grp.p0);
    (sets && sets.length ? sets : [grp.std]).forEach((set, si) => {
      const labs = namesOf(namer, set).map((n) => n.label);
      assert.equal(new Set(labs).size, labs.length, `${sig} set ${si}: no two generators of Time + Color have one name [${labs.join(' | ')}]`);
      for (const l of labs) { assert.ok(l && named(l), `${sig} set ${si}: "${l}" is a feature's name, two of them, a ∗ or the word for its kind [${plNames.join(' ')}]`); gens++; }
    });
  }
  // (two rosettes have more mirrors than the fluid's piece holds, and Time + Color lists no generator of them. What is lit of them is told on the piece that the Scrolls have: play-iso.js, getLitBase. A surface added to them fails here.)
  assert.deepEqual(noGroup, ['*7.', '*8.'], 'the surfaces with no group for Time + Color');
  assert.ok(surfaces >= 140 && ways > 500 && places > 400 && gens > 400, `the sweep: ${surfaces} surfaces, ${ways} ways, ${places} places, ${gens} generators`);
});

test('n-1216-160750: every place of Reload\'s list has a generator to light, of the place\'s own kind', () => {
  const WANT = { cone: ['turn'], corner: ['turn'], cusp: ['limit'], 'ideal-corner': ['limit'], mirror: ['mirror'], crown: ['mirror'], cross: ['glide', 'slide', 'roto'], port: ['slide'], funnel: ['slide'], halfFunnel: ['slide'] };
  let n = 0;
  for (const sig of NAMED) {
    const rig = makeRig(sig, {});
    const m = rig.m;
    for (const pl of namedPlaces(m)) {
      const M = rig.ctrl.placeMatrix(pl.id);
      assert.ok(Array.isArray(M) && M.length === 9 && M.every(Number.isFinite), `${sig}: the place ${pl.label} has a generator to light`);
      const what = describeIso(m.kind, M);
      assert.ok(WANT[pl.kind].includes(what.type), `${sig}: the generator of ${pl.label} (a ${pl.kind}) is a ${WANT[pl.kind].join(' or ')}, got ${what.type}`);
      if (what.type === 'turn' && Number.isFinite(pl.order)) assert.equal(what.order, pl.order, `${sig}: the turn about ${pl.label} is of its order`);
      n++;
    }
    assert.equal(rig.ctrl.placeMatrix('no-such-place'), null);
    assert.equal(rig.ctrl.placeMatrix(null), null);
  }
  assert.ok(n > 150, `the sweep went over ${n} places`);
});

test('n-1216-130334: the generator Play follows has a place to be centred on: its own place of Reload\'s list, or the foot of the middle on its line', () => {
  let byPlace = 0, byLine = 0, none = 0;
  for (const sig of NAMED) {
    const rig = makeRig(sig, {});
    const m = rig.m, places = namedPlaces(m);
    for (const w of rig.ctrl.pathWays()) {
      const id = rig.ctrl.wayPlace(w.id);
      if (id !== null) {
        // (the page centres it as it centres the place: place-target.js's findSpecialTarget)
        const pl = places.find((x) => x.id === id);
        const target = findSpecialTarget(m, pl, scene(m, 8, { cache: false }));
        assert.ok(target && target.kind === m.kind, `${sig} ${w.id}: the place ${pl.label} is found in the picture`);
        byPlace++;
        continue;
      }
      const t = rig.ctrl.wayTarget(w.id);
      if (!t) {
        // a slide of the plane and a spin have no place of their own; a strip's two ways and a rosette's are the view's
        assert.ok(['handle', 'handle.0', 'handle.1', 'slide', 'slide.0', 'slide.1', 'spin', 'cw', 'ccw', 'horo'].includes(w.id), `${sig} ${w.id} ("${w.label}"): a generator with a line or a point has a place to be centred on`);
        none++;
        continue;
      }
      assert.equal(t.kind, m.kind);
      assert.ok(t.p.every(Number.isFinite), `${sig} ${w.id}: a finite point`);
      if (m.kind === 'H') {
        assert.ok(Math.abs(t.p[2] * t.p[2] - t.p[0] * t.p[0] - t.p[1] * t.p[1] - 1) < 1e-9, `${sig} ${w.id}: a point of the plane`);
        assert.ok(t.S && t.S.length === 9 && t.S.every(Number.isFinite), `${sig} ${w.id}: with the slide that brings it to the middle`);
        // moved there, the generator is under the middle: its place is now the middle itself
        shift(m, t.S);
        const again = rig.ctrl.wayTarget(w.id);
        assert.ok(again && Math.acosh(Math.max(1, again.p[2])) < 1e-5, `${sig} ${w.id}: after the move the generator is at the middle (${again && again.p})`);
        shift(m, inv(t.S));
      } else if (m.kind === 'S') {
        assert.ok(Math.abs(Math.hypot(t.p[0], t.p[1], t.p[2]) - 1) < 1e-9 && t.p[2] >= -1e-9, `${sig} ${w.id}: a point of the near side of the sphere`);
      }
      byLine++;
    }
    // a path that is no generator of the list has no place: a direction of the dial, the page's own path
    assert.equal(rig.ctrl.wayPlace(90), null);
    assert.equal(rig.ctrl.wayPlace(null), null);
    assert.equal(rig.ctrl.wayTarget(null), null);
  }
  assert.ok(byPlace > 100 && byLine > 40, `ways centred by their place: ${byPlace}; by their line: ${byLine}; with none: ${none}`);
  // *238's 8-fold corner is at the middle of the home view: the turn's centre came out a hair under the sheet, and was refused
  const r = makeRig('*238', {});
  assert.equal(r.ctrl.wayPlace('orbit.8'), 'k2');
  // an address's "orbit.3" on a surface with four 3-fold points is the first of them, as Play takes it
  assert.equal(makeRig('3333', {}).ctrl.wayPlace('orbit.3'), makeRig('3333', {}).ctrl.wayPlace('orbit.3.0'));
});

test('p-1921d119-1217-1148: Play\'s frames do not pay for the names: the list is named when the dialog asks for it', () => {
  const rig = makeRig('*642', {});
  // a frame of Play reads the ways' matrices and never the names
  rig.ctrl.setPath({ rate: 2, dir: 'orbit.4' }, true);
  assert.equal(rig.ctrl.goOn(true), true);
  let t = 0;
  for (let i = 0; i < 20; i++) { t += 16.67; assert.equal(rig.ctrl.stepPlay(t, 16.67), true); }
  assert.ok(Array.isArray(rig.ctrl.wayMatrix('mirror.0')), 'a way is found without the list being asked for');
  // then the dialog opens: the same ways, by the same ids, now with names
  const ways = rig.ctrl.pathWays();
  assert.deepEqual(ways.map((w) => w.id), ['orbit.6', 'orbit.4', 'orbit.2', 'mirror.0', 'mirror.1', 'mirror.2']);
  assert.deepEqual(ways.map((w) => w.label), ['∗6', '∗4', '∗2', '∗6–∗4', '∗6–∗2', '∗4–∗2']);
  assert.deepEqual(ways[3].name.ends, ['k0', 'k1']);
  assert.equal(ways[3].name.icon.shape, 'mirror');
  assert.equal(ways[3].name.icon.colors.length, 2, 'a side between two corners is drawn in both their colours');
  rig.ctrl.stopPlay();
  // the list is the caller's own copy: changing it changes no later answer
  ways.length = 0;
  assert.equal(rig.ctrl.pathWays().length, 6);
});

// (until Wed 23 Dec 2026 a longer cut had all the ways of ∗2223 looked for again at every frame, 10,800 tiles, while Play went round one point)
test('a frame of Play while a slider moves looks for the way that is on, and for none of the others', () => {
  for (const [sig, dir] of [['*2223', 'orbit.2.0'], ['oo∞', 'horo']]) {
    const { ctrl, m } = makeRig(sig), cut = cutsOf(m).find((c) => c.len);
    ctrl.setPath({ dir }, true);
    assert.equal(ctrl.goOn(true), true);
    for (let i = 1; i <= 12; i++) {
      setLen(m, cut.id, cut.len + 0.01 * i);
      let tiles = 0;
      const seen = (l) => { tiles++; return l; };
      m.geo.nb = m.geo.nb.map(([a, b]) => Object.defineProperties([0, 0], { 0: { get: () => seen(a) }, 1: { get: () => seen(b) } }));
      assert.equal(ctrl.stepPlay(16.67 * i, 16.67), true);
      assert.ok(tiles > 0 && tiles < 1500, `${sig} ${dir}: ${tiles} tiles in frame ${i}`);
    }
  }
});

// (Wed 23 Dec 2026: a press on Reload asked after the one way that is on, and waited until all of them were found and named.)
test('what is asked of one way, or of one place, is answered the same with the list of all of them and without', () => {
  let asked = 0;
  for (const sig of NAMED) for (const chart of [{}, { chartKind: 'uhp', euclidChart: 'riemann', sphereChart: 'peirce' }]) {
    const { ctrl: listed, m } = makeRig(sig, chart), { ctrl: alone } = makeRig(sig, chart), at = `${sig}${chart.chartKind ? ', its other chart' : ''}`;
    const ids = listed.pathWays().map((w) => w.id);
    // (a cut's place needs the whole list, for a cut is listed only where no other line has its name: they are asked last)
    for (const id of [...ids.filter((x) => !/^cut/.test(x)), 'orbit.3', 'mirror.9', 'trans.0', ...ids.filter((x) => /^cut/.test(x))]) {
      assert.equal(alone.wayPlace(id), listed.wayPlace(id), `${at} ${id}: its place`);
      assert.deepEqual(alone.wayMatrix(id), listed.wayMatrix(id), `${at} ${id}: its generator`);
      asked++;
    }
    const { ctrl: again } = makeRig(sig, chart);
    for (const pl of namedPlaces(m)) { assert.deepEqual(again.placeMatrix(pl.id), listed.placeMatrix(pl.id), `${at}: the generator of the place ${pl.label}`); asked++; }
  }
  assert.ok(asked > 1000, `${asked} asked`);
});

test('a way keeps its number and its name, whatever was asked first and wherever the picture stood then: dragged aside, or deep in a cusp', () => {
  // (Which lines are near the middle hangs on the side on a surface as wide as 33*234567, and deep in a cusp none of them is. About
  //  ten deep, which the half-plane alone allows, the numbers run out: until Wed 23 Dec 2026 Play's list of o∞ did not open there.)
  const cuspOf = (m) => { const { ideal, tips } = scene(m, 5, { cache: false }); return [...ideal, ...tips].map((x) => x.X).sort((a, b) => a[2] - b[2])[0]; };
  for (const [sig, ...away] of [['33*234567', 0.7, 3], ['ffff', 0.7, 3], ['ff∞', 3, 9], ['*642', 3], ['o∞', 6, 10, 12], ['o∞∞', 6, 11], ['o*2∞', 4, 8], ['*23∞', 6, 9, 12]]) {
    const home = makeRig(sig, { chartKind: 'uhp' }).ctrl.pathWays();
    for (const first of ['', home[0].id, home.at(-1).id]) for (const far of away) {
      const { ctrl, m } = makeRig(sig, { chartKind: 'uhp' }), X = cuspOf(m), a = X ? Math.atan2(X[1], X[0]) : 0.4, d = far / 24;
      for (let k = 0; k < 24; k++) { shift(m, slide([Math.sinh(d) * Math.cos(a), Math.sinh(d) * Math.sin(a), Math.cosh(d)], ORIGIN)); settle(m); }
      const { view, root } = m.st;
      if (first) ctrl.wayMatrix(first);
      assert.deepEqual(ctrl.pathWays(), home, `${sig}, ${first || 'the list'} asked first, and the picture ${far} away`);
      assert.deepEqual([m.st.view, m.st.root], [view, root], `${sig}: the picture stands where it stood`);
    }
  }
});

test('a mirror that is chosen by its name is the one that Play goes along, however far off its line is', () => {
  // (until Wed 30 Dec 2026 a far one was a glide as the picture had it, by the rounding: Play then took the line of another mirror, or one that was no line)
  for (const sig of ['5*9448*2', '446*3498*38', 'o63**3838xx', '8(13)7*866*7']) {
    const { m, ctrl } = createPlayRig(sig), P = picToDomMatrix(m, baseFluidDomain(m)).M, ways = ctrl.pathWays().filter((w) => /^mirror\.\d+$/.test(w.id));
    assert.ok(ways.length > 2, sig);
    for (const { id, label } of ways) {
      const M = ctrl.wayMatrix(id);
      ctrl.setPath({ rate: 4, dir: id }, true); ctrl.goOn(true);
      const { F } = ctrl.playSummary();
      ctrl.stopPlay();
      for (const s of [-1, 0, 1]) { const p = apply(P, pointOn(F, s)); assert.ok(dist(p, apply(M, p)) < 1e-3, `${sig}, ${id} ${label}, ${Math.acosh(M[8]).toFixed(1)} off: Play's line is not kept by it`); }
    }
  }
});

test('n-1216-123314: orbifolds with translation generators expose them as ways without duplicating handles or cuts, and run cleanly', () => {
  for (const [sig, expectedIds] of [
    ['*2223', ['slide']],
    ['2223', ['slide.0', 'slide.1']],
    ['*2233', ['slide']],
    ['*2225', ['slide']],
    ['2225', ['slide.0', 'slide.1']],
    ['***', ['slide.0', 'slide.1']],
    ['*22*', ['slide']],
    ['**', ['slide']],
  ]) {
    const rig = makeRig(sig, {});
    const ways = rig.ctrl.pathWays();
    const slideWays = ways.filter((w) => w.id === 'slide' || w.id.startsWith('slide.'));
    assert.deepEqual(slideWays.map((w) => w.id), expectedIds, `${sig}: slide ids`);
    assert.ok(slideWays.every((w) => /^Translation\b/.test(w.label) && w.name.icon.shape === 'slide'), `${sig}: their names and mark`);
    for (const w of slideWays) {
      assert.ok(Array.isArray(rig.ctrl.wayMatrix(w.id)), `${sig} ${w.id}: wayMatrix`);
      const transAlias = w.id.replace(/^slide/, 'trans');
      assert.deepEqual(rig.ctrl.wayMatrix(transAlias), rig.ctrl.wayMatrix(w.id), `${sig} ${transAlias}: trans alias matches`);
      rig.ctrl.setPath({ rate: 1, dir: w.id }, true);
      assert.equal(rig.ctrl.goOn(true), true, `${sig} ${w.id}: goOn`);
      let t = 0;
      for (let i = 0; i < 60; i++) {
        t += 16.67;
        assert.equal(rig.ctrl.stepPlay(t, 16.67), true, `${sig} ${w.id} frame ${i}`);
      }
      const sum = rig.ctrl.playSummary();
      assert.ok(sum && sum.done > 0 && sum.blocked === 0 && sum.len > 0, `${sig} ${w.id}: ran cleanly`);
      rig.ctrl.stopPlay();
    }
  }
  // Handle surfaces and funnel surfaces do not list a translation twice
  for (const sig of ['o', 'oo', 'oiii', 'fff', 'ff', '22f', 'off']) {
    const ways = makeRig(sig, {}).ctrl.pathWays();
    assert.ok(!ways.some((w) => w.id === 'slide' || w.id.startsWith('slide.')), `${sig}: no duplicate slide way [${ways.map((w) => w.id).join(', ')}]`);
  }
});
