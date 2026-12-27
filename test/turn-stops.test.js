// turn-stops.test.js — where a turn of the picture about its middle comes to rest: as the pattern stands upright there (turn-stops.js, and page-pick.js, turnStops, which asks it). What stands upright is read off the picture: the page's own
// camera turns it to each stop, and the places of the thing that the stop names are looked up on the screen (_pattern-hand.js, hold). The lists of surfaces and charts are the page's own.
import test from 'node:test';
import assert from 'node:assert/strict';

import { patternUnder } from './_pattern-hand.js';
import { openSheet } from './_open-hand-helpers.js';
import { createPageAsk } from '../src/page-ask.js';
import { createPagePick } from '../src/page-pick.js';
import { STOPS_APART } from '../src/turn-stops.js';
import { CHARTS, CHARTS_MORE, CHARTS_OFFERED } from '../src/chart.js';
import { SPHERE_CHARTS } from '../src/sphere-chart.js';
import { precoded } from '../tools/jets-list.mjs';
import { mul3, rodrigues, wrapTurn } from '../src/gl-math.js';
import { apply, dist, footOn, frameToward, mcross, mdot, pointOn, ORIGIN } from '../src/hyp.js';
import { cross3, dot3, unit3 } from '../src/tc-group.js';
import { scene } from '../src/pattern.js';

const TAU = 2 * Math.PI, DEG = Math.PI / 180, SURFACES = precoded();
const HYP = [...new Set([...CHARTS, ...CHARTS_OFFERED, ...CHARTS_MORE])].filter((c) => c !== 'band');
const middleOf = ({ disc }) => [disc.cx(), disc.cy()], stopsOf = (S) => S.parts.pick.turnStops(...middleOf(S)) ?? [];
/** The surface in that chart, slid aside by a hand where `aside` says so. null: it has no such chart, or no pattern. */
function laid(sig, chart, aside) {
  const S = patternUnder(sig, { chart, picks: true });
  if (S.m.kind === 'B' || S.disc.lockY || (chart && S.disc[{ H: 'chart', S: 'sphereChart', E: 'euclidChart' }[S.m.kind]] !== chart)) return null;
  if (aside) {
    const [x, y] = [600, 400], way = [97, -61];
    S.say('pointerdown', 1, [x, y]); S.frames();
    for (let i = 1; i <= 12; i++) { S.say('pointermove', 1, [x + (way[0] * i) / 12, y + (way[1] * i) / 12]); S.frames(); }
    S.frames(30); S.say('pointercancel', 1, [x + way[0], y + way[1]]); S.frames(40);
  }
  return S;
}
/** The picture is turned by that much about its middle, as the hand turns it. */
const turn = (S, by, [x, y] = middleOf(S)) => { const at = S.disc.toPoint(x, y); S.parts.camera.turnPattern(at?.s2 || at?.p || ORIGIN, by, false, false, null); S.disc.setRiemannView?.(S.page.view.riemannView); };

test('a turn has as many stops as a hand can tell apart, 24 at the most and 15 degrees from one to the next, on every surface of the catalog, as it opens and slid aside', () => {
  let all = 0;
  const without = [];
  for (const sig of SURFACES) for (const aside of [false, true]) {
    const S = laid(sig, null, aside); if (!S) continue;
    const by = stopsOf(S).map((s) => s.by).sort((a, b) => a - b);
    all++;
    if (!by.length) { without.push(sig); continue; }
    const least = Math.min(...by.map((v, i) => (i ? v - by[i - 1] : v - by.at(-1) + 2 * Math.PI)));
    assert.ok(by.length <= 24 && (by.length === 1 || least > STOPS_APART - 0.005), `${sig}, ${aside ? 'slid aside' : 'as it opens'}: ${by.length} stops, the nearest ${(least / DEG).toFixed(1)} degrees apart`);
  }
  assert.ok(all > 250, `${all} pictures`);
  assert.deepEqual([...new Set(without)], [], 'and there is something to go by on each');
});

// ---- what stands upright at a stop, read off the picture

/** By the geometry: a place `far` from c on the straight way to p; and the place of the line through a and b that is nearest to c, or, where the line goes through c, one that is on it. */
const TOWARD = {
  H: (c, p, far) => pointOn(frameToward(c, p), far),
  E: (c, p, far) => { const d = Math.hypot(p[0] - c[0], p[1] - c[1]); return [c[0] + (far * (p[0] - c[0])) / d, c[1] + (far * (p[1] - c[1])) / d, 1]; },
  S: (c, p, far) => { const k = dot3(c, p), u = unit3(p.map((v, i) => v - k * c[i])); return c.map((v, i) => Math.cos(far) * v + Math.sin(far) * u[i]); },
};
const FAR_OUT = { H: (p) => p[2], E: (p) => Math.hypot(p[0], p[1]), S: (p) => -p[2] };
const FAR = { H: dist, E: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), S: (a, b) => Math.acos(Math.max(-1, Math.min(1, dot3(a, b)))) };
function footOf(kind, c, a, b) {
  if (kind === 'E') { const u = [b[0] - a[0], b[1] - a[1]], s = ((c[0] - a[0]) * u[0] + (c[1] - a[1]) * u[1]) / (u[0] ** 2 + u[1] ** 2); return [a[0] + s * u[0], a[1] + s * u[1], 1]; }
  if (kind === 'S') { const n = unit3(cross3(a, b)), k = dot3(c, n); return unit3(c.map((v, i) => v - k * n[i])); }
  const n = mcross(a, b), l = Math.sqrt(n[0] ** 2 + n[1] ** 2 - n[2] ** 2); return footOn(c, n.map((v) => v / l));
}
/** Two places of the line with the normal n, on either side of where it comes nearest to c. */
function onLine(kind, c, n) {
  if (kind === 'H') { const f = footOn(c, n), t = mcross(f, n), l = Math.sqrt(t[0] ** 2 + t[1] ** 2 - t[2] ** 2); return [-0.2, 0.2].map((s) => f.map((v, i) => Math.cosh(s) * v + (Math.sinh(s) * t[i]) / l)); }
  if (kind === 'S') { const k = dot3(c, n), f = unit3(c.map((v, i) => v - k * n[i])), t = cross3(f, n); return [-0.2, 0.2].map((s) => f.map((v, i) => Math.cos(s) * v + Math.sin(s) * t[i])); }
  const k = n[0] * c[0] + n[1] * c[1] + n[2]; return [-0.2, 0.2].map((s) => [c[0] - k * n[0] - s * n[1], c[1] - k * n[1] + s * n[0], 1]);
}
/** By how many degrees it is off from straight above, below or beside the middle [x, y] that the place s of the screen lies. */
const askew = (s, [x, y]) => { const a = Math.atan2(y - s[1], s[0] - x) / DEG; return Math.abs(a - 90 * Math.round(a / 90)); };
/** The places of the model that say how the thing `of` stands, seen from the middle c: a point, or the one of a line that is nearest. */
function tells(kind, of, c) {
  if (of.p) return of.p;
  // (a row goes through two places, or two cusps or funnels, that are none)
  const two = of.ends?.map((one) => one.p || one.X || one.n), n = of.n || mcross(...two);
  const [a, b] = of.ends?.[0].p ? two : onLine(kind, c, kind === 'H' ? n.map((v) => v / Math.sqrt(mdot(n, n))) : n), foot = footOf(kind, c, a, b);
  return FAR[kind](foot, c) > 1e-6 ? foot : FAR[kind](a, c) > 1e-6 ? a : b;
}

test('at each stop what it names stands straight above the picture\'s middle, below it or beside it, on every chart that a hand turns, as a surface opens and slid aside', () => {
  const CASES = [...HYP.flatMap((c) => ['*642', '3333', '237', '4*3', '22f'].map((s) => [s, c])), ...SPHERE_CHARTS.flatMap((c) => ['*532', '332', '*33', '2x'].map((s) => [s, c])), ...['plane', 'proj'].flatMap((c) => ['2222', '442', '*632', '22x', 'o'].map((s) => [s, c]))];
  // (away from their own middle these charts bend a straight way: there it is the way that it sets out in)
  const bent = ['uhp', 'peirce', 'lee', 'mercator'];
  let seen = 0, said = 0;
  for (const [sig, chart] of CASES) for (const aside of [false, true]) {
    const S = laid(sig, chart, aside); if (!S) continue;
    seen++;
    for (const { by, of } of stopsOf(S)) {
      if (of.X) continue;
      const mid = middleOf(S), { kind } = S.m, c = S.disc.toPoint(...mid).p, near = TOWARD[kind](c, tells(kind, of, c), 0.02), says = `${sig} on ${chart}${aside ? ', aside' : ''}, the stop at ${(by / DEG).toFixed(1)}`;
      const place = S.hold(S.disc.toScreen(near)), whole = of.p && !bent.includes(chart) ? S.hold(S.disc.toScreen(of.p)) : null;
      turn(S, by); S.frames();
      assert.ok(askew(place(), mid) < (bent.includes(chart) ? 0.6 : 1e-4), `${says}: ${JSON.stringify(Object.keys(of))} sets out ${askew(place(), mid).toFixed(3)} degrees askew`);
      if (whole) assert.ok(askew(whole(), mid) < 1e-4, `${says}: the point is ${askew(whole(), mid).toFixed(3)} degrees askew`);
      turn(S, -by); S.frames(); said++;
    }
  }
  assert.ok(seen > 90 && said > 900, `${seen} pictures, ${said} stops`);
});

test('Riemann\'s sphere stands upright with the plane\'s infinity straight above its middle, and by the points and mirrors near it; far in, where the ball\'s own middle is out of sight, by what stands about the middle of the picture', () => {
  for (const sig of ['2222', '442', '*442', '*632', 'o', '5.', '*5.']) for (const how of ['as it opens', 'rolled', 'far in']) {
    if (how === 'far in' && /\./.test(sig)) continue;
    const S = laid(sig, 'riemann', how === 'rolled'), { disc } = S, far = () => { const R = disc.riemannView; return [disc.cx() + disc.Rpx() * R[2], disc.cy() - disc.Rpx() * R[5]]; };
    if (how === 'far in') { const [x, y] = far(); for (let i = 0; i < 80 && S.page.view.patZoom < 7.9; i++) { S.say('wheel', 0, [x + 40, y - 25], { deltaX: 0, deltaY: -4.000244, deltaMode: 0, wheelDeltaY: 120 }); S.frames(8); } S.frames(40); const own = [disc.cx(), disc.cy()]; assert.ok(own[0] < 0 || own[0] > 1200 || own[1] < 0 || own[1] > 800, `${sig}: at ${S.page.view.patZoom.toFixed(1)} times the ball's middle is at ${own.map(Math.round)}`); }
    const says = `${sig}, ${how}`, own = [disc.cx(), disc.cy()], mid = how === 'far in' ? [600, 400] : own, stops = S.parts.pick.turnStops(...mid); assert.ok(stops.length >= 4, `${says}: ${stops.length} stops`);
    const bearing = askew(far(), mid), up = stops.filter(({ by }) => { turn(S, by, mid); const is = askew(far(), mid) < 1e-4; turn(S, -by, mid); return is; });
    if (how === 'as it opens') assert.ok(bearing < 1e-6 && up.length === 4, `${says}: infinity is straight above, and ${up.length} stops have it so`);
    if (how === 'rolled') assert.equal(up.length, 4, `${says}: ${up.length} stops with infinity straight above, below or beside`);
    // (a place of the plane that a stop names, seen on the ball)
    for (const { by, of } of stops) if (of.p) {
      const [x, y] = [disc.cx() + disc.Rpx() * of.p[0], disc.cy() - disc.Rpx() * of.p[1]], place = disc.toPoint(x, y)?.p; if (!place || how === 'far in') continue;
      turn(S, by, mid); const now = disc.toScreen(place); assert.ok(askew(now, mid) < 1e-3, `${says}: a point is ${askew(now, mid).toFixed(3)} degrees askew at ${(by / DEG).toFixed(1)}`); turn(S, -by, mid);
    }
  }
  // (infinity behind the ball is nothing to go by)
  const S = laid('*442', 'riemann'), { view } = S.page; view.riemannView = mul3(rodrigues(3, 0, 0), view.riemannView);
  S.disc.setRiemannView(view.riemannView); const R = S.disc.riemannView, stops = stopsOf(S);
  assert.ok(R[8] < -0.2 && stops.length >= 4 && stops.every(({ of }) => !of.p || Math.hypot(of.p[0] - R[2], of.p[1] - R[5], of.p[2] - R[8]) > 1e-6), `infinity at ${[R[2], R[5], R[8]].map((v) => v.toFixed(2))}, ${stops.length} stops`);
});

test('a frieze\'s ring stands upright with a point or a mirror of it at its head, and a rosette as it opened, by its mirrors or, with none, once for each turn of its own', () => {
  for (const [sig, many] of [['22i', 16], ['2*i', 16], ['*22i', 16], ['*ii', 16], ['ii', 0], ['ix', 0], ['i*', 0]]) for (const aside of [false, true]) {
    const S = laid(sig, 'ring', aside), stops = stopsOf(S); assert.equal(stops.length, many, `${sig}${aside ? ', slid round' : ''}`);
    for (const { by, of } of stops) {
      const G = S.disc.euclidGeom(), at = () => (of.p || of.across[0]), place = S.hold(S.disc.toScreen(at())); turn(S, by); S.frames();
      assert.ok(askew(place(), middleOf(S)) < 1e-4, `${sig}: ${askew(place(), middleOf(S)).toFixed(3)} degrees askew on a ring of ${G.ringCopies}`); turn(S, -by); S.frames();
    }
  }
  for (const [sig, by] of [['5.', 72], ['2.', 180], ['.', 360], ['7.', 360 / 7], ['*5.', 18], ['*6.', 30], ['*7.', 180 / 7], ['*.', 90]]) {
    const S = laid(sig, 'plane', false); turn(S, 0.4 * by * DEG); S.frames();
    const stops = stopsOf(S).map((s) => s.by / DEG).sort((a, b) => a - b);
    assert.equal(stops.length, Math.round(360 / by), `${sig}: ${stops.length} stops`);
    assert.ok(stops.every((v) => Math.abs((v / by + 0.4) - Math.round(v / by + 0.4)) < 1e-6), `${sig}, turned by ${(0.4 * by).toFixed(1)}: ${stops.map((v) => v.toFixed(1))}`);
  }
});

test('two that are as far from the middle, one of which stands above it soon after the other stands beside it, are both heard above it', () => {
  for (const [sig, many] of [['222i', 8], ['ffff', 8], ['335', 16], ['552', 16], ['3333', 8], ['2222', 8]]) { const by = stopsOf(laid(sig, null, false)).map((s) => s.by / DEG); assert.equal(by.length, many, `${sig}: ${by.map((v) => v.toFixed(0)).sort((a, b) => a - b)}`); }
});

test('round a point of an order in the middle the stops come round with it, and none of a set of equals is left out; round one of a high order they are every so many of its mirrors', () => {
  for (const [sig, apart] of [['*642', 30], ['*237', 180 / 7], ['*245', 18], ['*238', 22.5], ['3*4', 30], ['*3333', 30], ['*433', 22.5], ['*2,3,13', 360 / 13], ['*2,3,30', 18], ['*(13).', 360 / 13], ['(30).', 24], ['*(30).', 18]]) {
    const S = laid(sig, null, false), stops = stopsOf(S).map((s) => s.by / DEG);
    assert.ok(stops.length === Math.round(360 / apart) && stops.every((v) => Math.abs(v / apart - Math.round(v / apart)) < 1e-4), `${sig}: ${stops.map((v) => v.toFixed(2)).sort((a, b) => a - b)}`);
  }
});

test('a surface that opens even, its left half like its right or its upper like its lower, can be turned back to that', () => {
  const even = SURFACES.filter((sig) => {
    const S = laid(sig, null, false); if (!S) return false;
    const { m } = S, sc = scene(m, m.kind === 'H' ? 3 : 4, { cache: false }), corners = sc.corners || [];
    const all = [...sc.cones.filter((c) => !c.port).map((c) => [c.p, c.order ?? m.st.orders?.[c.f] ?? 0]), ...corners.filter((c) => !c.ideal).map((c) => [c.p, m.st.corners?.[c.k] ?? 0]), ...[...(sc.ideal || []), ...(sc.tips || [])].map(({ X }) => [X, 'cusp'])];
    const near = all.sort(([p], [q]) => FAR_OUT[m.kind](p) - FAR_OUT[m.kind](q)).slice(0, 5), has = (x, y, o) => all.some(([p, order]) => order === o && Math.hypot(p[0] - x, p[1] - y) < 1e-4 * (1 + Math.hypot(x, y)));
    return near.length > 1 && (near.every(([p, o]) => has(-p[0], p[1], o)) || near.every(([p, o]) => has(p[0], -p[1], o)));
  });
  const lost = even.filter((sig) => !stopsOf(laid(sig, null, false)).some(({ by }) => Math.abs(by) < 1e-4));
  // (these three have a pair of cusps, or of mirrors, 8 to 13 degrees off from level or upright on either side: there the one or the other is what the picture comes to rest by)
  assert.ok(even.length > 60, `${even.length} open even`); assert.deepEqual(lost.sort(), ['23*', 'fii', 'oii'], 'and which of them have no stop there');
});

/** The wheel over [x, y] until the picture is so near. */
function nearer(S, [x, y], to) { for (let i = 0; i < 200 && S.page.view.patZoom < to; i++) { S.say('wheel', 0, [x, y], { deltaX: 0, deltaY: -4.000244, deltaMode: 0, wheelDeltaY: 120 }); S.frames(6); } S.frames(40); }
test('far in, on every chart of the hyperbolic plane and on the flat one, the stops are those of what is in sight, and with nothing in sight there are none', () => {
  let some = 0, none = 0;
  for (const chart of ['disc', 'uhp', 'klein', 'plane']) for (const [from, to] of [[[600, 400], 30], [[600, 400], 3000], [[830, 330], 40], [[930, 250], 500]]) {
    const S = laid(chart === 'plane' ? '*442' : '*642', chart, true); nearer(S, from, to);
    const mid = [600, 400], c = S.disc.toPoint(...mid), stops = S.parts.pick.turnStops(...mid) ?? [], says = `${chart} at ${S.page.view.patZoom.toFixed(0)} times about ${from}`;
    if (stops.length) some++; else none++;
    for (const { by, of } of stops) {
      const it = tells(S.m.kind, of, c.p), [u, v] = S.disc.toScreen(it); assert.ok(u > 0 && u < 1200 && v > 0 && v < 800, `${says}: what stands upright is in sight, at ${u.toFixed()}, ${v.toFixed()}`);
      const near = TOWARD[S.m.kind](c.p, it, 4 * S.disc.unitAt(c.p)), place = S.hold(S.disc.toScreen(near)); turn(S, by, mid); S.frames();
      assert.ok(askew(place(), mid) < 0.6, `${says}: ${askew(place(), mid).toFixed(3)} degrees askew`); turn(S, -by, mid); S.frames();
    }
  }
  assert.ok(some >= 6 && none >= 6, `${some} pictures with something to go by, and ${none} without`);
});

test('on the open tile of Unfold, which lies a little beside the Pattern as yet, a turn comes to rest as what is seen there stands upright', () => {
  for (const [sig, tile] of [['*642', 0.4], ['442', 0.3], ['532', 0.5]]) {
    const S = openSheet(sig, { tile }), pick = createPagePick({ page: S.page, ask: createPageAsk(S.page, { fluidHasPiece: () => false }), parts: S.parts, dom: { still: false } }), says = `${sig} at ${tile}`;
    let stops = null, at = 0.3; S.parts.pick = { ...pick, turnStops: (...where) => (stops = pick.turnStops(...where)) };
    const mid = S.picture().mid, spot = (a) => [mid[0] + 150 * Math.cos(a), mid[1] - 150 * Math.sin(a)], key = { pointerType: 'mouse', shiftKey: true }, press = () => { S.say('pointerdown', 1, spot(at), key); S.frames(); };
    press(); const by = stops.map((s) => (s.by + 2 * TAU) % TAU).sort((a, b) => a - b).find((v) => v > 0.3);
    for (let i = 1, from = at; i <= 24; i++) { at = from + ((by + 1.3 * DEG) * i) / 24; S.say('pointermove', 1, spot(at), key); S.frames(); }
    S.frames(40); S.say('pointerup', 1, spot(at), key); S.frames(3);
    press(); assert.ok(stops.some((s) => Math.abs(s.by) < 1e-5), `${says}: turned to the stop at ${(by / DEG).toFixed(2)}, the picture stands at none: ${stops.map((s) => (s.by / DEG).toFixed(2))}`); S.say('pointerup', 1, spot(at), key);
  }
});

test('the marks hidden, or the pattern another print, change nothing: it is the surface that stands upright', () => {
  for (const sig of ['*642', '3333', '*532', '*442']) {
    const S = laid(sig, null, true), was = stopsOf(S).map((s) => s.by); S.page.choice.marksHis = false; S.page.print.kind = 'jets';
    assert.deepEqual(stopsOf(S).map((s) => s.by), was, sig);
  }
});
