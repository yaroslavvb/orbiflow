// turn-stops.test.js — where a turn of the picture about its middle comes to rest: as the pattern stands upright there (turn-stops.js, and page-pick.js, turnStops, which asks it). What stands upright is read off the picture: the page's own
// camera turns it to each stop, and the places of the thing that the stop names are looked up on the screen (_pattern-hand.js, hold). The lists of surfaces and charts are the page's own.
import test from 'node:test';
import assert from 'node:assert/strict';

import { patternUnder, undoing } from './_pattern-hand.js';
import { openSheet } from './_open-hand-helpers.js';
import { createPageAsk } from '../src/page-ask.js';
import { createPagePick } from '../src/page-pick.js';
import { STOPS_APART } from '../src/turn-stops.js';
import { CHARTS, CHARTS_MORE, CHARTS_OFFERED } from '../src/chart.js';
import { SPHERE_CHARTS } from '../src/sphere-chart.js';
import { precoded } from '../tools/jets-list.mjs';
import { mul3, rodrigues, transpose3, wrapTurn } from '../src/gl-math.js';
import { apply, dist, footOn, frameToward, mcross, mdot, pointOn, ORIGIN } from '../src/hyp.js';
import { cross3, dot3, unit3 } from '../src/tc-group.js';
import { pan } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { sceneNear } from '../src/place-target.js';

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
/** The wheel over [x, y] until the picture is so near. */
function nearer(S, [x, y], to) { for (let i = 0; i < 200 && S.page.view.patZoom < to; i++) { S.say('wheel', 0, [x, y], { deltaX: 0, deltaY: -4.000244, deltaMode: 0, wheelDeltaY: 120 }); S.frames(6); } S.frames(40); }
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
/** The line or the row that a stop names: its place that is s of the model's units along it from the one nearest to c. (On Riemann's sphere a line of the plane is a circle, whose plane passes n[3] beside the ball's middle) */
function lineOf(kind, of, c) {
  const two = of.ends?.map((one) => one.p || one.X || one.n), m = of.n || (kind === 'H' ? mcross : cross3)(...two), l = kind === 'H' ? Math.sqrt(mdot(m, m)) : kind === 'E' ? Math.hypot(m[0], m[1]) : 1, n = kind === 'S' && !of.n ? unit3(m) : m.map((v) => v / l);
  if (kind === 'E') { const h = n[0] * c[0] + n[1] * c[1] + n[2]; return (s) => [c[0] - h * n[0] - s * n[1], c[1] - h * n[1] + s * n[0], 1]; }
  if (kind === 'S') { const h = n[3] || 0, k = dot3(c, n), u = unit3(c.map((v, i) => v - k * n[i])), w = cross3(n, u), r = Math.sqrt(1 - h * h); return (s) => u.map((v, i) => h * n[i] + r * (Math.cos(s / r) * v + Math.sin(s / r) * w[i])); }
  const f = footOn(c, n), t = mcross(f, n), k = Math.sqrt(mdot(t, t)); return (s) => f.map((v, i) => Math.cosh(s) * v + (Math.sinh(s) * t[i]) / k);
}
/** Where a place of the model is on the screen after a turn: asked for before that. */
const follows = (S) => { const back = undoing[S.m.kind](S.gone()); return (p) => S.disc.toScreen(apply(S.gone(), apply(back, p))); };
/** By how many degrees a line of the screen is askew as it goes by the middle [x, y]: off from upright where it passes the level of that, or off from level where it passes straight above it or below. on(s): its place about s px along it, or null. */
function leans(on, mid) {
  const off = (s, k) => (on(s)?.[k] ?? NaN) - mid[k], at = (k) => { for (let s = 0; s < 900; s += 6) for (let [a, b] of [[s, s + 6], [-s, -s - 6]]) if (off(a, k) * off(b, k) <= 0) { for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (off(a, k) * off(m, k) <= 0) b = m; else a = m; } return a; } return null; };
  return Math.min(...[1, 0].map((k) => { const s = at(k), [p, q] = s === null ? [] : [on(s - 0.5), on(s + 0.5)]; return p && q ? Math.atan2(Math.abs(p[1 - k] - q[1 - k]), Math.abs(p[k] - q[k])) / DEG : Infinity; }));
}

test('at each stop what it names stands straight above the picture\'s middle, below it or beside it, on every chart that a hand turns, as a surface opens and slid aside', () => {
  const CASES = [...HYP.flatMap((c) => ['*642', '3333', '237', '4*3', '22f'].map((s) => [s, c])), ...SPHERE_CHARTS.flatMap((c) => ['*532', '332', '*33', '2x'].map((s) => [s, c])), ...['plane', 'proj'].flatMap((c) => ['2222', '442', '*632', '22x', 'o'].map((s) => [s, c]))];
  // (away from their own middle these charts of the ball bend a straight way: there it is the way that it sets out in)
  const bent = ['peirce', 'lee', 'mercator'];
  let seen = 0, said = 0;
  for (const [sig, chart] of CASES) for (const aside of [false, true]) {
    const S = laid(sig, chart, aside); if (!S) continue;
    seen++;
    // (a ball of one axis goes by that, unless it comes out at the middle, and also where the chart has no place for its end, as Mercator's strip)
    if (sig === '2x') { const V = S.m.st.view, c = S.disc.toPoint(...middleOf(S)).p; if (Math.abs(dot3(c, [V[2], V[5], V[8]])) < 0.9) assert.ok(stopsOf(S).some(({ of }) => of.p && Math.abs(Math.abs(dot3(of.p, [V[2], V[5], V[8]])) - 1) < 1e-9), `${sig} on ${chart}${aside ? ', aside' : ''}: its axis is a stop`); }
    for (const { by, of } of stopsOf(S)) {
      if (of.X) continue;
      const mid = middleOf(S), { kind } = S.m, c = S.disc.toPoint(...mid).p, says = `${sig} on ${chart}${aside ? ', aside' : ''}, the stop at ${(by / DEG).toFixed(1)}`, now = follows(S), line = of.p || bent.includes(chart) ? null : lineOf(kind, of, c), unit = S.disc.unitAt(c);
      const place = !line && S.hold(S.disc.toScreen(TOWARD[kind](c, tells(kind, of, c), 0.02))), whole = of.p && !bent.includes(chart) ? S.hold(S.disc.toScreen(of.p)) : null;
      turn(S, by); S.frames();
      if (line) { const lean = leans((s) => now(line(s * unit)), mid); assert.ok(lean < 0.01, `${says}: ${JSON.stringify(Object.keys(of))} leans by ${lean.toFixed(3)} degrees`); }
      else assert.ok(askew(place(), mid) < (bent.includes(chart) ? 0.6 : 1e-3), `${says}: ${JSON.stringify(Object.keys(of))} sets out ${askew(place(), mid).toFixed(4)} degrees askew`);
      if (whole) assert.ok(askew(whole(), mid) < 1e-4, `${says}: the point is ${askew(whole(), mid).toFixed(3)} degrees askew`);
      turn(S, -by); S.frames(); said++;
    }
  }
  assert.ok(seen > 90 && said > 900, `${seen} pictures, ${said} stops`);
});

test('in the half-plane a turn comes to rest with the cusp at the top, as it opens and as every slide leaves it, and with each mirror that it names a straight one from the top to the bottom', () => {
  // (told by its normal at the middle a mirror leaned there, by up to 45 degrees, and in 20 of the 30 pictures that had been slid the way that they stood was no stop: Sun 27 Dec 2026)
  let upright = 0;
  for (const sig of ['*23i', '23i', '*24i', 'iii', '*iii', '2ii', 'oi', '*2i3', 'i33', '*22i2']) for (const way of [null, [60, 0], [110, 40], [-90, -70]]) {
    const S = patternUnder(sig, { chart: 'uhp', picks: true }), mid = middleOf(S), quick = { pointerType: 'mouse' }, says = `${sig}, slid by ${way}`;
    if (way) { S.say('pointerdown', 1, [600, 400], quick); S.frames(); for (let i = 1; i <= 10; i++) { S.say('pointermove', 1, [600 + (way[0] * i) / 10, 400 + (way[1] * i) / 10], quick); S.frames(); } S.frames(30); S.say('pointercancel', 1, [600 + way[0], 400 + way[1]], quick); S.frames(30); }
    const stops = stopsOf(S), least = (all) => Math.min(...all.map(({ by }) => Math.abs(wrapTurn(by)))) / DEG;
    assert.ok(stops.length >= 4 && least(stops) < 0.01, `${says}: ${stops.length} stops, and as it stands it is ${least(stops).toFixed(2)} degrees from the nearest`);
    for (const { by, of } of stops) if (!of.p && !of.X) {
      const c = S.disc.toPoint(...mid).p, line = lineOf('H', of, c), now = follows(S), unit = S.disc.unitAt(c); turn(S, by);
      const row = [-90, -45, 0, 45, 90].map((s) => now(line(s * unit))), xs = row.map((p) => p[0]), isUp = Math.max(...row.map((p) => p[1])) - Math.min(...row.map((p) => p[1])) > 2 * (Math.max(...xs) - Math.min(...xs));
      if (isUp) { upright++; assert.ok(Math.max(...xs) - Math.min(...xs) < 0.01, `${says}, the stop at ${(by / DEG).toFixed(1)}: the line leans over by ${(Math.max(...xs) - Math.min(...xs)).toFixed(1)} px`); }
      turn(S, -by);
    }
    // (turned away by a hand's 40 degrees, and the next one finds it again)
    turn(S, 40 * DEG); const back = stopsOf(S).map(({ by }) => Math.abs(wrapTurn(by + 40 * DEG)) / DEG); assert.ok(sig === '2ii' || sig === 'oi' || Math.min(...back) < 0.01, `${says}: turned by 40 degrees, the way back is ${Math.min(...back).toFixed(2)} degrees from a stop`);
  }
  assert.ok(upright > 40, `${upright} lines upright`);
});

test('a picture that was brought nearer about another place, whose own middle is out of the pane, stands upright by the screen too: a mirror does not lean where it goes by the middle of the pane', () => {
  // (in Klein's disc they leaned by 11 to 28 degrees, in the plane's disc by up to 42, in Poincare's by up to 10)
  for (const [chart, most] of [['klein', 0.01], ['disc', 0.01], ['equi', 3.5], ['proj', 1]]) for (const [at, to] of [[[880, 250], 4], [[880, 250], 10], [[760, 180], 10]]) {
    const S = patternUnder(chart === 'proj' ? '*442' : '*642', { chart, picks: true }), mid = [600, 400]; nearer(S, at, to);
    const own = middleOf(S), says = `${chart} at ${S.page.view.patZoom.toFixed(1)} times about ${at}`; assert.ok(own[0] < 0 || own[0] > 1200 || own[1] < 0 || own[1] > 800, `${says}: its middle is at ${own.map(Math.round)}`);
    const c = S.disc.toPoint(...mid).p, stops = S.parts.pick.turnStops(...mid).filter(({ of }) => !of.p && !of.X); assert.ok(stops.length >= 6, `${says}: ${stops.length} lines`);
    for (const { by, of } of stops) {
      const line = lineOf(S.m.kind, of, c), now = follows(S), unit = S.disc.unitAt(c), foot = S.disc.toScreen(line(0)); if (Math.hypot(foot[0] - 600, foot[1] - 400) > 300) continue;
      turn(S, by, mid); const lean = leans((s) => now(line(s * unit)), mid); assert.ok(lean < most, `${says}, the stop at ${(by / DEG).toFixed(1)}: ${Object.keys(of)} leans by ${lean.toFixed(2)} degrees`); turn(S, -by, mid);
    }
  }
});

test('Riemann\'s sphere stands upright with the plane\'s infinity straight above its middle, and by the points and mirrors near it; far in, where the ball\'s own middle is out of sight, by what stands about the middle of the picture', () => {
  // (it opens with infinity behind it, 148 degrees from the middle)
  for (const sig of ['2222', '442', '*442', '*632', 'o', '5.', '*5.']) for (const how of ['as it opens', 'rolled', 'infinity in front', 'far in, beside it']) {
    if (how === 'far in, beside it' && /\./.test(sig)) continue;
    const S = laid(sig, 'riemann', how === 'rolled'), { disc, page } = S, axis = () => [2, 5, 8].map((i) => -disc.riemannView[i]), far = () => { const [x, y] = axis(); return [disc.cx() + disc.Rpx() * x, disc.cy() - disc.Rpx() * y]; };
    const front = how.startsWith('infinity') || how.startsWith('far'); if (front) { page.view.riemannView = mul3(rodrigues(3.2, 0, 0), page.view.riemannView); disc.setRiemannView(page.view.riemannView); } assert.equal(axis()[2] > 0.2, front, `${sig}, ${how}: infinity at ${axis()}`);
    if (how === 'far in, beside it') { const [x, y] = far(); nearer(S, [x + 40, y - 25], 7.9); const own = [disc.cx(), disc.cy()]; assert.ok(own[0] < 0 || own[0] > 1200 || own[1] < 0 || own[1] > 800, `${sig}: at ${page.view.patZoom.toFixed(1)} times the ball's middle is at ${own.map(Math.round)}`); }
    const mid = how === 'far in, beside it' ? [600, 400] : middleOf(S), says = `${sig}, ${how}`, stops = S.parts.pick.turnStops(...mid); assert.ok(stops.length >= 4, `${says}: ${stops.length} stops`);
    // (what a stop names is one of the pattern's own points where the page draws it, or infinity; or a line of it, all along)
    const sc = sceneNear(S.m, disc.toPoint(...mid).p, 6), points = sc.cones.map((c) => disc.toScreen(c.p)).filter(Boolean), lines = [...sc.lines.map(({ p, t }) => [p, t]), ...(sc.glides || []).map(({ p, t }) => [p, t]), ...(sc.segs || []).map(([a, b]) => [a, [b[0] - a[0], b[1] - a[1]]])];
    // (beside the ball's own middle a straight way is bent on the screen: there it is the way that it sets out in)
    const bent = how === 'far in, beside it' ? 0.3 : 1e-3; let up = 0;
    for (const { by, of } of stops) {
      const { rings, rows } = S.parts.pick.turnSign(of, 0, ...mid), infinity = of.p && Math.hypot(...of.p.map((v, i) => v - axis()[i])) < 1e-9;
      if (infinity) up++;
      for (const [x, y] of infinity ? [] : rings) assert.ok(points.some((q) => Math.hypot(q[0] - x, q[1] - y) < 0.01), `${says}: no point of the pattern is at ${x.toFixed(1)}, ${y.toFixed(1)}`);
      for (const [x, y] of rows.flat()) { const q = disc.toPoint(x, y).p, off = Math.min(...lines.map(([p, t]) => Math.abs((q[0] - p[0]) * t[1] - (q[1] - p[1]) * t[0]) / Math.hypot(...t))); assert.ok(off * (1 / disc.unitAt(q)) < 0.05, `${says}: ${x.toFixed(1)}, ${y.toFixed(1)} is ${off} beside its line`); }
      // (a row is one of the plane's: on the ball a circle through infinity)
      const c = disc.toPoint(...mid).s2, less = (p, q) => p.map((v, i) => v - q[i]), row = of.ends?.map((one) => one.p), was = disc.riemannView.slice(), names = `${says}: ${Object.keys(of)} at ${(by / DEG).toFixed(1)}`;
      if (of.p) {
        const own = TOWARD.S(c, of.p, 0.02), place = disc.toPoint(disc.cx() + disc.Rpx() * own[0], disc.cy() - disc.Rpx() * own[1]).p;
        turn(S, by, mid); const now = disc.toScreen(place); assert.ok(askew(now, mid) < bent, `${names} is ${askew(now, mid).toFixed(4)} degrees askew`);
      } else {
        // (beside the ball's own middle one that is near the middle of the picture is upright there to four degrees; it leaned by up to 21)
        const n = row && unit3(cross3(less(row[1], row[0]), less(axis(), row[0]))), circle = lineOf('S', { n: row ? [...n, dot3(n, row[0])] : of.n }, c);
        turn(S, by, mid); const M = mul3(disc.riemannView, transpose3(was)), on = (s) => { const q = apply(M, circle(s / disc.Rpx())); return q[2] > 0 ? [disc.cx() + disc.Rpx() * q[0], disc.cy() - disc.Rpx() * q[1]] : null; }, foot = on(0);
        if (how !== 'far in, beside it') assert.ok(leans(on, mid) < 0.01, `${names} leans by ${leans(on, mid).toFixed(3)} degrees`);
        else if (foot && Math.hypot(foot[0] - mid[0], foot[1] - mid[1]) < 250) assert.ok(leans(on, mid) < 4, `${names} leans by ${leans(on, mid).toFixed(2)} degrees`);
      }
      turn(S, -by, mid);
    }
    // (where a mirror stands upright as infinity stands above, as those of a rosette do, that is what is named)
    const [fx, fy] = far(), above = [0, 1, 2, 3].map((k) => (k * Math.PI) / 2 - Math.atan2(mid[1] - fy, fx - mid[0]));
    if (how === 'infinity in front') assert.ok(above.every((by) => stops.some((s) => Math.abs(wrapTurn(s.by - by)) < 0.005)), `${says}: infinity straight above, below or beside is a stop`);
    if (!front) assert.equal(up, 0, `${says}: infinity is behind the ball, and nothing to go by`);
  }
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

test('a pattern that has lost its mirrors, as 642 has those of ∗642, stands upright where the one with them does: its rows go through points of every two orders', () => {
  for (const [sig, pairs] of [['642', ['2 4', '2 6', '4 6']], ['237', ['2 3', '2 7', '3 7']], ['532', ['2 3', '2 5', '3 5']], ['442', ['2 4', '4 4']]]) {
    const S = laid(sig, null, false), { m } = S, seen = new Set();
    for (let i = 0; i < 40; i++) {
      pan(m, [0, 0], [0.31 * Math.cos(2.4 * i), 0.31 * Math.sin(2.4 * i)]); S.frames(1);
      const { cones } = sceneNear(m, S.disc.toPoint(...middleOf(S)).p, 3), orderOf = ({ p }) => { const c = cones.find((c) => FAR[m.kind](c.p, p) < 1e-6); return c.order ?? m.st.orders[c.f]; };
      for (const { of } of stopsOf(S)) if (of.ends) seen.add(of.ends.map(orderOf).sort().join(' '));
    }
    assert.ok(pairs.every((two) => seen.has(two)), `${sig}: ${[...seen].join(', ')}`);
  }
  // (these open alike, the one with the mirrors and the one without)
  for (const sig of ['632', '442', '333', '532']) for (const to of [[0, 0], [0.13, -0.08], [0.31, 0.22], [-0.2, 0.4]]) {
    const [own, whole] = [sig, `*${sig}`].map((name) => { const S = laid(name, null, false); if (to[0]) pan(S.m, [0, 0], to); return stopsOf(S).map((s) => s.by); }), both = whole.filter((by) => own.some((v) => Math.abs(wrapTurn(v - by)) < 0.005)).length;
    assert.ok(own.length === whole.length && both >= (sig === '532' ? 0.75 : 1) * whole.length, `${sig}, slid by ${to}: ${both} of the ${whole.length} stops of *${sig} are among its ${own.length}`);
  }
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
  // (this one has a pair of mirrors 13 degrees off from upright on either side: there the one or the other is what the picture comes to rest by)
  assert.ok(even.length > 60, `${even.length} open even`); assert.deepEqual(lost.sort(), ['23*'], 'and which of them have no stop there');
});

test('far in, on every chart of the hyperbolic plane and on the flat one, the stops are those of what is in sight, and with nothing in sight there are none', () => {
  let some = 0, none = 0;
  for (const chart of ['disc', 'uhp', 'klein', 'plane']) for (const [from, to] of [[[600, 400], 30], [[600, 400], 3000], [[830, 330], 40], [[930, 250], 500]]) {
    const S = laid(chart === 'plane' ? '*442' : '*642', chart, true); nearer(S, from, to);
    const mid = [600, 400], c = S.disc.toPoint(...mid), stops = S.parts.pick.turnStops(...mid) ?? [], says = `${chart} at ${S.page.view.patZoom.toFixed(0)} times about ${from}`;
    if (stops.length) some++; else none++;
    for (const { by, of } of stops) {
      const line = of.p ? null : lineOf(S.m.kind, of, c.p), now = follows(S), unit = S.disc.unitAt(c.p), it = tells(S.m.kind, of, c.p), near = TOWARD[S.m.kind](c.p, it, 4 * S.disc.unitAt(c.p)), place = S.hold(S.disc.toScreen(near)), whole = S.hold(S.disc.toScreen(it)); turn(S, by, mid); S.frames();
      const [u, v] = whole(); assert.ok(FAR[S.m.kind](it, c.p) < 1e-3 || (u > 0 && u < 1200 && v > 0 && v < 800), `${says}: what stands upright is in sight, at ${u.toFixed()}, ${v.toFixed()}`);
      const lean = line ? leans((s) => now(line(s * unit)), mid) : askew(place(), mid); assert.ok(lean < 0.6, `${says}: ${Object.keys(of)} at ${(by / DEG).toFixed(1)} is ${lean.toFixed(3)} degrees askew`); turn(S, -by, mid); S.frames();
    }
  }
  assert.ok(some >= 6 && none >= 6, `${some} pictures with something to go by, and ${none} without`);
  // (a corner of six mirrors in sight, a million times in)
  const S = laid('*642', 'disc', true), { corners } = scene(S.m, 3, { cache: false }), [, at] = corners.filter((c) => S.m.st.corners[c.k] === 6).map((c) => { const s = S.disc.toScreen(c.p); return [Math.hypot(s[0] - 600, s[1] - 400), s]; }).sort((a, b) => a[0] - b[0])[0];
  nearer(S, at, 1e6); const by = S.parts.pick.turnStops(600, 400).map((s) => s.by / DEG).sort((a, b) => a - b);
  assert.ok(by.length >= 4 && by.every((v, i) => !i || Math.abs((v - by[0]) / 30 - Math.round((v - by[0]) / 30)) < 0.01), `at ${S.page.view.patZoom.toExponential(1)} times: ${by.map((v) => v.toFixed(2))}`);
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
