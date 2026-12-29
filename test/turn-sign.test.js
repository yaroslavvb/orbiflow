// turn-sign.test.js — what stands upright where a turn of the picture comes to rest is shown for as long as the hand is down (turn-sign.js; the hand: turn-hand.js; where the stops are: turn-stops.js). The Pattern is the page's own disc, hand and camera
// (_pattern-hand.js), and the canvas one that writes down what is stroked on it.
import test from 'node:test';
import assert from 'node:assert/strict';

import { patternUnder } from './_pattern-hand.js';
import { createTurnSign } from '../src/turn-sign.js';
import { createPageMotion } from '../src/page-motion.js';
import { createCameraAccumulator } from '../src/camera-accumulator.js';
import { sceneNear } from '../src/place-target.js';
import { LENS_LONG, badgeOf, cornerRadius, markMost, markRim, mirrorPen } from '../src/marks.js';
import { DEVICES } from '../tools/lib/devices.mjs';

const DEG = Math.PI / 180, SHIFT = { pointerType: 'mouse', shiftKey: true }, [W, H] = [1200, 800];
/** A canvas that keeps the strokes of its last picture, { ink, width, rows }, how many smears were filled on it, and how often it was cleared. */
function tablet([w, h] = [W, H]) {
  const is = { strokes: [], smears: 0, cleared: 0, row: null, rows: [] }, noop = () => {};
  const ctx = new Proxy({
    clearRect() { is.strokes = []; is.smears = 0; is.cleared++; }, beginPath() { is.rows = []; }, moveTo(x, y) { is.rows.push((is.row = [[x, y]])); }, lineTo(x, y) { is.row.push([x, y]); }, fill() { is.smears++; },
    stroke() { is.strokes.push({ ink: ctx.strokeStyle, width: ctx.lineWidth, rows: is.rows }); },
  }, { get: (own, k) => (k in own ? own[k] : noop) });
  return Object.assign(is, { canvas: { hidden: true, width: 0, height: 0, clientWidth: w, clientHeight: h, getContext: () => ctx } });
}
/** The surface in that chart with the page's sign over it, and a hand that has turned it by `by` with Shift and rests: a picture of the sign after each frame, as the page's loop has it. */
function signed(sig, chart, size = [W, H]) {
  const S = patternUnder(sig, { chart, picks: true, size }), T = tablet(size), lit = { on: false };
  S.parts.timeColor = { tcOverlay: { isOn: () => lit.on } }; S.parts.theme = { isDark: () => false };
  const sign = createTurnSign({ page: S.page, parts: S.parts, dom: { $: () => T.canvas } }), mid = [S.disc.cx(), S.disc.cy()], spot = (a) => [mid[0] + 220 * Math.cos(a), mid[1] - 220 * Math.sin(a)];
  // (the motion of a frame, as the loop hands it to what lies over the pattern: page-loop.js, stepInput)
  const camAcc = S.parts.loop.camAcc = createCameraAccumulator(), { snapshotCamera, buildFrameMotion } = createPageMotion({
    page: S.page, activeEuclidChart: () => S.disc.euclidChart, getSphereChart: () => S.disc.sphereChart, motionPacer: { getConfig: () => ({ shutter: 2, gate: 0 }) }, disc: S.disc, camAcc,
  });
  let at = 0.3; const frames = (n = 1, each = () => {}) => {
    for (let i = 0; i < n; i++) {
      const { moves } = S.page.view; camAcc.beginFrame(snapshotCamera()); S.frames();
      const motion = S.page.view.moves !== moves ? buildFrameMotion({ openSec: 2 / 60, stepSec: 1 / 60, frameT: 1 / 60, taps: 12 }) : null; each(sign.frame(performance.now(), motion), motion);
    }
  };
  return { S, T, lit, sign, mid, frames, spot, turn(by, n = 30) { S.say('pointerdown', 1, spot(at), SHIFT); frames(); for (let i = 1, from = at; i <= n; i++) { at = from + (by * i) / n; S.say('pointermove', 1, spot(at), SHIFT); frames(); } frames(40); }, lift: () => S.say('pointerup', 1, spot(at), SHIFT) };
}
/** The stops of that surface as it opens there, the nearest first. */
const signedStops = (sig, chart, size) => { const S = patternUnder(sig, { chart, picks: true, size }); return S.parts.pick.turnStops(S.disc.cx(), S.disc.cy()).filter(({ by }) => by > 0.2).sort((a, b) => a.by - b.by); };
const askew = ([x, y], mid) => { const a = Math.atan2(mid[1] - y, x - mid[0]) / DEG; return Math.abs(a - 90 * Math.round(a / 90)); };
/** What the yellow of the last picture is: the rings by their middles, and the lines. */
function shows({ strokes }) {
  const yellow = strokes.filter(({ ink }) => /^rgba\(255,214,64/.test(ink)).flatMap(({ rows }) => rows), closed = (r) => r.length > 40 && Math.hypot(r[0][0] - r.at(-1)[0], r[0][1] - r.at(-1)[1]) < 1e-6 && Math.max(...r.map((p) => Math.hypot(p[0] - r[0][0], p[1] - r[0][1]))) < 80;   // (a ring is 24 px from its middle on most screens, and 33 in a large picture)
  return { rings: yellow.filter(closed).map((r) => [0, 1].map((k) => r.slice(1).reduce((s, p) => s + p[k], 0) / (r.length - 1))), lines: yellow.filter((r) => !closed(r)) };
}

test('at rest at a stop what stands upright is shown there: a ring round a point straight above the middle, below it or beside it, one round each of a row, and a mirror from end to end', () => {
  const seen = { p: 0, n: 0, ends: 0, X: 0, across: 0 };
  for (const [sig, chart] of [['*642', 'disc'], ['3333', 'disc'], ['23i', 'disc'], ['*642', 'uhp'], ['237', 'klein'], ['442', 'plane'], ['*632', 'proj'], ['2222', 'riemann'], ['*442', 'riemann'], ['*532', 'globe'], ['332', 'globe'], ['*532', 'stereo'], ['*532', 'mercator'], ['*22i', 'ring'], ['33', 'globe'], ['2345', 'disc'], ['o2222', 'klein'], ['22i', 'ring'], ['oi', 'disc'], ['332', 'projdisc']]) {
    const stops = patternUnder(sig, { chart, picks: true, size: [W, H] }), all = stops.parts.pick.turnStops(stops.disc.cx(), stops.disc.cy()).filter(({ by }) => by > 0.2).sort((a, b) => a.by - b.by);
    for (const kind of Object.keys(seen)) {
      const stop = all.find(({ of }) => of[kind]); if (!stop) continue;
      const R = signed(sig, chart); R.turn(stop.by + 1.2 * DEG);
      const { rings, lines } = shows(R.T), says = `${sig} on ${chart}, ${kind} at ${(stop.by / DEG).toFixed(1)}: ${rings.length} rings and ${lines.length} lines`; seen[kind]++;
      assert.ok(!R.T.canvas.hidden && R.sign.state().glow === 1, says);
      // (each ring is round a point of the pattern, where the page draws that, or a cusp at the rim)
      const { m, disc } = R.S, sc = sceneNear(m, disc.toPoint(...(chart === 'ring' ? [W / 2, H / 2 - disc.euclidGeom().ringMid] : R.mid)).p, m.kind === 'H' ? 3.6 : 8), points = [...sc.cones, ...(sc.corners || [])].map((c) => disc.toScreen(c.p)).filter(Boolean);
      for (const [x, y] of stop.of.p || stop.of.ends?.[0].p ? rings : []) assert.ok(points.some((q) => Math.hypot(q[0] - x, q[1] - y) < 0.05), `${says}: at ${x.toFixed(1)}, ${y.toFixed(1)} is no point of the pattern`);
      if (kind === 'p' || kind === 'X') assert.ok(rings.length === 1 && !lines.length && askew(rings[0], R.mid) < (chart === 'uhp' ? 8 : 1e-3), `${says}, ${askew(rings[0] ?? [0, 0], R.mid).toFixed(3)} degrees askew`);
      if (kind === 'ends') assert.ok(rings.length === 2 && !lines.length, says);
      if (kind === 'n') { const [row] = lines; assert.ok(lines.length === 1 && !rings.length && row.length > 10, says); }
      // (a mirror through the middle of the picture, or across a ring, is straight on it)
      if (kind === 'across') { const [[a, b]] = lines; assert.ok(lines.length === 1 && askew(a, R.mid) < 1e-3 && askew(b, R.mid) < 1e-3, says); }
    }
  }
  assert.ok(seen.p >= 3 && seen.n >= 7 && seen.ends >= 8 && seen.X >= 1 && seen.across >= 1, JSON.stringify(seen));
});

test('a ring goes round the mark that stands there, clear of it, a number in its own ring too, and a lit line is wider than the mirror under it, at each of his screens and in the picture of his note of Mon 28 Dec 2026, 12:18', () => {
  for (const size of [...DEVICES.map(({ viewport: v }) => [v.width, v.height]), [2020, 1387]]) {
    const most = markMost(...size), said = `${size.join(' by ')}, where the largest mark is ${most} px`;
    for (const [sig, chart, kind] of [['23i', 'disc', 'ends'], ['442', 'plane', 'n'], ['*532', 'globe', 'ends'], ['*642', 'disc', 'across']]) {
      const stop = signedStops(sig, chart, size).find(({ of }) => of[kind]); if (!stop) continue;
      const R = signed(sig, chart, size); R.turn(stop.by + 1.2 * DEG); const yellow = R.T.strokes.filter(({ ink }) => /^rgba\(255,214,64/.test(ink)), dark = R.T.strokes.filter(({ ink }) => /^rgba\(0,0,0/.test(ink));
      assert.ok(yellow.length === 1 && dark.length === 1 && yellow[0].width > mirrorPen(false, most) && dark[0].width > yellow[0].width + 1.5, `${sig}, ${said}: a line ${yellow[0]?.width} px wide, dark round it ${dark[0]?.width}`);
      for (const [x, y] of shows(R.T).rings) {
        const row = yellow[0].rows.find((r) => r.length > 40 && Math.hypot(r[0][0] - x, r[0][1] - y) < 80), far = Math.hypot(row[0][0] - x, row[0][1] - y) - dark[0].width / 2, badge = badgeOf(12, most), reach = Math.max(cornerRadius(3, most) + markRim(most, most) / 2, LENS_LONG * most + markRim(most, most) / 2, badge.r + badge.pen / 2);
        assert.ok(far > reach && far < 1.6 * reach, `${sig}, ${said}: the ring leaves ${far.toFixed(1)} px free, and a mark reaches ${reach.toFixed(1)}`);
      }
    }
  }
});

test('beside the stops nothing is shown, nor under a fast hand; and with the hand gone the sign goes in a fifth of a second and gives the canvas back', () => {
  const R = signed('*642', 'disc'); R.turn(15 * DEG); assert.ok(R.T.canvas.hidden && !R.T.strokes.length, 'half-way between two stops');
  R.lift(); R.frames(3); R.turn(16.2 * DEG); assert.ok(shows(R.T).lines.length === 1, 'and at the next one it is');
  R.lift(); let n = 0; while (!R.T.canvas.hidden && n < 60) { R.frames(); n++; }
  assert.ok(n > 3 && n <= 14 && !R.T.strokes.length && !R.S.disc.moving(), `it has gone after ${n} pictures`);
  const F = signed('*642', 'disc'); let most = 0; const own = F.sign.frame; F.sign.frame = (t) => { own(t); most = Math.max(most, F.sign.state().glow); };
  F.S.say('pointerdown', 1, [F.mid[0] + 220, F.mid[1]], SHIFT); for (let i = 1; i <= 60; i++) { const a = 4 * i * DEG; F.S.say('pointermove', 1, [F.mid[0] + 220 * Math.cos(a), F.mid[1] - 220 * Math.sin(a)], SHIFT); F.S.frames(); F.sign.frame(performance.now()); }
  assert.ok(most < 0.02, `at 240 degrees a second: ${most.toFixed(3)}`);
});

test('where a generator is lit the canvas is its own', () => {
  const R = signed('*642', 'disc'); R.lit.on = true; R.T.canvas.hidden = false; const { cleared } = R.T; R.turn(31 * DEG);
  assert.ok(R.T.cleared === cleared && !R.T.strokes.length && !R.T.canvas.hidden);
});

test('in motion it goes through the picture\'s shutter, on every kind of chart, and once the picture stands it is drawn sharp', () => {
  for (const [sig, chart] of [['*642', 'disc'], ['3333', 'klein'], ['23i', 'disc'], ['*442', 'plane'], ['2222', 'riemann'], ['*532', 'globe'], ['*532', 'stereo'], ['*22i', 'ring']]) {
    const R = signed(sig, chart), { by } = R.S.parts.pick.turnStops(...R.mid).filter((s) => s.by > 0.35).sort((a, b) => a.by - b.by)[0], says = `${sig} on ${chart}`;
    let turned = 0, went = 0, smeared = 0, after = true; const own = R.S.parts.camera.turnPattern; R.S.parts.camera.turnPattern = (p, a, ...rest) => { turned += Math.abs(a); return own(p, a, ...rest); };
    /** How far what is shown lies from the middle, px. */
    const reach = () => { const s = R.S.disc.turnSign(), at = s && R.S.parts.pick.turnSign(s.of, s.by, ...s.middle); return at ? Math.max(0, ...[...at.rings, ...at.rows.flat()].map(([x, y]) => Math.hypot(x - R.mid[0], y - R.mid[1]))) : 0; };
    // (a degree a picture, 60 a second, on past the stop. What goes less than some px in a picture is drawn as it stands: lit-exposure.js)
    R.S.say('pointerdown', 1, R.spot(0.3), SHIFT); R.frames();
    for (let i = 1; i <= Math.round(by / DEG) + 8; i++) {
      R.S.say('pointermove', 1, R.spot(0.3 + i * DEG), SHIFT); turned = 0;
      R.frames(1, (more) => { if (R.sign.state().glow > 0.1 && turned * reach() > 3) { went++; if (more && R.T.smears) smeared++; } });
    }
    assert.ok(went >= 1 && smeared === went, `${says}: of ${went} pictures in which it is seen and moves ${smeared} are smeared`);
    R.S.say('pointermove', 1, R.spot(0.3 + by), SHIFT); R.frames(40, (more) => { after = more; });
    assert.ok(!after && R.sign.state().glow === 1 && !R.T.smears && R.T.strokes.length === 2, `${says}: at the stop it is stroked, and not smeared`);
  }
});
