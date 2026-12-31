// The colours of the ends of a shape that is cut, under Plain (src/body-tints.js), beside the bare figure's own (src/gl3-figure.js), which stood there before the scissors.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, featuresOf } from '../src/model.js';
import { wornShape } from '../src/skin-sheet.js';
import { createFigureMesh } from '../src/gl3-figure.js';
import { createBodyFigure } from '../src/body-figure.js';
import { TINT, TINTS, layBare, tintsOf, tintTable } from '../src/body-tints.js';

const INK = [1, 1, 1], theme = { front: [0, 0, 0], back: [0, 0, 0], ink: INK, hi: [1, 1, 0], mirror: [0.8, 0.2, 0.2], glass: [0.8, 0.86, 0.92] };
const rgbOf = (hex) => hex.slice(1).match(/../g).map((h) => parseInt(h, 16) / 255), clamp = (x) => Math.max(0, Math.min(1, x)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const poseOf = (sig) => { const m = makeModel(sig), by = new Map(featuresOf(m).map((x) => [x.key, x.color])); return { m, by, pose: wornShape(m).sheet.pose }; };

/** What the card makes of the ends at the place p, seen from outside (src/gl3-printed.js, tinted), on a black ground. */
function tinted(tints, p) {
  let c = [0, 0, 0];
  for (const { kind, at, way, by, ink } of tints) {
    const v = sub(p, at), h = dot(v, way), far = Math.hypot(...v), r = Math.hypot(...v.map((x, i) => x - h * way[i])), rgb = ink < 0 ? INK : [ink >> 16, (ink >> 8) & 255, ink & 255].map((x) => x / 255);
    if (kind === TINT.neck && r <= by[2]) { if (by[3] && h > by[1]) c = rgb; if (h > by[0] && h < by[1]) c = INK; }
    if (kind === TINT.tip && h > 0 && far <= by[1]) c = mix(c, rgb, 1 - smooth(0.24, 0.36, Math.atan2(r, h) * by[0]));
    if (kind === TINT.cross && h > by[1] && r < by[0]) c = mix(c, theme.mirror, by[2]);
    if (kind === TINT.thorn && Math.abs(h) <= by[1]) c = mix(c, rgb, 1 - smooth(0.24, 0.36, r * by[0]));
    if (kind === TINT.horn && h >= by[2] * far) c = mix(c, rgb, smooth(0.16, 0.44, Math.max(0, (far - by[0]) * by[1]) ** (2 / 3)));
    if (kind === TINT.spire && r <= by[2] && h >= -0.1) c = mix(c, rgb, smooth(0.16, 0.44, Math.max(0, (h + 0.035) * by[1]) ** (1 / 1.35)));
  }
  return c;
}

/** The points of the bare figure whose colour goes by how far along an end they are, with the colour the figure's own program gives them there (src/gl3-shaders.js, patchFragment). */
function* bareOf(pose, by) {
  const fig = createFigureMesh(), at = new Map([...by].map(([k, c], i) => [k, { name: k, color: rgbOf(c), i }]));
  fig.clear();
  fig.lay(pose, { color: (f) => rgbOf(by.get('f' + f)), port: (k) => at.get(k) || null, openCusps: true }, theme, { cuff: 0, coarse: false, printed: null, tubeLines: [] });
  for (let i = 0; i < fig.pn; i++) {
    const [x, y, z, , , , r, g, b, a, t, kind] = fig.pverts.subarray(12 * i, 12 * i + 12), much = kind < 0.5 ? smooth(0.36, 0.24, t) * a : kind === 7 ? t : kind === 1 ? (t < 0.17 ? Math.min(1, a) : 0) : null;
    // (kind 1, where the band ends, is an edge: a point on it may be on either side)
    if (much !== null && !(kind === 1 && Math.abs(t - 0.17) < 0.02)) yield { p: [x, y, z], c: [r, g, b].map((v) => v * much), t, kind, much };
  }
}

test('each end of the shape that is cut has the colour under Plain that the bare figure has there: cone points, cusps, funnels, half funnels, cross-caps and the bands of the necks, on a ball, a plate and a tube', () => {
  let ends = 0;
  for (const sig of ['333*', 'o33', '3333', '23456', '22222', 'fff', 'of', 'ooi', 'iiii', 'o2i', '2*33', '4*23', 'i*33', 'i*3', 'f*23', '*23*23', '*|*|*', '*|*|*|*', 'o*', 'o**', '22**', 'xx3', 'x3f', 'f33', '3f*', 'ofx', 'of*', 'f2*3', 'fi2']) {
    const { by, pose } = poseOf(sig), tints = tintsOf(pose, (k) => by.get(k));
    ends += tints.length;
    let worst = 0, where = '', told = 0;
    for (const { p, c, t, kind, much } of bareOf(pose, by)) {
      // (the ring round the waist of a tube, and of a half funnel's mouth, is a rail of its own on the bare figure, which stands over the points of the wall behind it)
      if (pose.pieces[0].shape && tints.some((x) => x.kind === TINT.neck && Math.abs(dot(sub(p, x.at), x.way) - (x.by[0] + x.by[1]) / 2) < 0.6 * (x.by[1] - x.by[0]))) continue;
      // (the rim itself belongs to the neck below it, and to the bell or the tube that begins there, a hair inside the neck)
      if (kind === 1 && tints.some((x) => x.kind === TINT.neck && x.by.slice(0, 2).some((h) => Math.abs(dot(sub(p, x.at), x.way) - h) < 0.015))) continue;
      // (a crown's cup is edged in glass there, and here in the mirror's own red: a rail)
      if (kind === 1 && theme.glass.every((v, i) => Math.abs(v * much - c[i]) < 1e-3) && much > 0) continue;
      // (and the red about a cross-cap's line ends in a ring here, where the bare figure's goes in and out a little)
      if (kind === 1 && tints.some((x) => { const v = sub(p, x.at), h = dot(v, x.way); return x.kind === TINT.cross && h > x.by[1] && Math.abs(Math.hypot(...v.map((q, i) => q - h * x.way[i])) / x.by[0] - 1) < 0.3; })) continue;
      told++;
      const got = tinted(tints, p), off = Math.max(...got.map((v, i) => Math.abs(v - c[i])));
      if (off > worst) { worst = off; where = `${p.map((v) => v.toFixed(3))}, kind ${kind}, t ${t.toFixed(3)}: ${got.map((v) => v.toFixed(2))} for ${c.map((v) => v.toFixed(2))}`; }
    }
    assert.ok(told > 100, `${sig}: ${told} points of the bare figure read`);
    assert.ok(worst < 0.12, `${sig}: a point of the bare figure is in another colour, by ${worst.toFixed(2)}, at ${where}`);
  }
  assert.ok(ends > 60, `${ends} ends`);
});

test('the card is told four numbers a row of each end, no more of them than it has room for, and which are chosen', () => {
  const { by, pose } = poseOf('333*'), tints = tintsOf(pose, (k) => by.get(k)), { n, at, way, by: law } = tintTable(tints, (k) => k === 'f1');
  assert.equal(n, 4);
  for (const row of [at, way, law]) assert.ok(row.length === 16 && row.every(Number.isFinite));
  assert.deepEqual(tints.map((x) => x.key), ['f0', 'f1', 'f2', 'c1']);
  assert.deepEqual([0, 1, 2, 3].map((i) => law[4 * i + 3] >= 2), [false, true, false, false]);
  assert.equal(way[3], parseInt(by.get('f0').slice(1), 16), 'a colour goes to the card as one number, whole');
  assert.ok(tintsOf({ pieces: [{ ...pose.pieces[0], ends: Array.from({ length: 80 }, () => pose.pieces[0].ends[0]) }] }, (k) => by.get(k)).length === TINTS);
});

test('what stands for a cut on the bare figure goes as that cut opens on the shape: the bands on either side of a crown\'s neck, and the ring round a tube with corners on both its mirrors', () => {
  // (that ring is at the middle of the tube, and the cut where the pattern has the waist: of ∗2∞∗3 a fifth of the tube's height lower, and a white ring stood beside its two white edges until Wed 30 Dec 2026)
  for (const [sig, rims] of [['*ii*2', 1], ['*2i*3', 1], ['*i*i', 1], ['*23*23', 1], ['*22*3', 1], ['*33*44', 1], ['22*22', 2], ['o*22', 2]]) {
    const { m, by, pose } = poseOf(sig), tints = tintsOf(pose, (k) => by.get(k)), of = tints.filter((x) => x.rimOf !== undefined), cuts = new Set(createBodyFigure(m).record(m).figure.cut.sides.map((x) => x.c));
    const gone = (open) => { const { by: law } = tintTable(tints, () => false, open); return tints.map((x, i) => (x.rimOf === undefined ? null : law[4 * i + 3] % 1)).filter((x) => x !== null); };
    assert.equal(of.length, rims, `${sig}: ${of.map((x) => x.rimOf)}`);
    assert.ok(of.every((x) => cuts.has(x.rimOf)), `${sig}: the shape has the cut ${of.map((x) => x.rimOf)}, of ${[...cuts]}`);
    // (the card takes two and a half times that fraction off the band)
    assert.ok(gone(() => 0).every((x) => x === 0) && gone(() => 1).every((x) => Math.abs(x - 0.4) < 1e-6), `${sig}: whole while the cut is shut, and gone where it stands open: ${gone(() => 1)}`);
  }
});

test('the shape that is cut has the bare figure\'s panes, beads and rails: a mirror\'s mouth on a ball is glass and has no red rail, each corner has a bead in its colour, and each skirt two rails', () => {
  const laid = (sig) => {
    const { m, by } = poseOf(sig), printed = createBodyFigure(m).record(m), at = new Map([...by].map(([k, c]) => [k, { name: k, color: rgbOf(c) }])), points = [];
    layBare({ room() {}, pn: () => points.length, tri() {}, put(p, n, col) { points.push({ p, col: col.slice(0, 3) }); return points.length - 1; } }, printed, { port: (k) => at.get(k) || null }, theme);
    const of = (rgb) => points.filter((q) => q.col.every((v, i) => Math.abs(v - rgb[i]) < 1e-9)).length;
    return { of, by, red: of(theme.mirror), glass: of(theme.glass) };
  };
  const mouth = laid('333*');
  assert.ok(mouth.red === 0 && mouth.glass > 20, `333*: ${mouth.red} points in red and ${mouth.glass} of glass`);
  const plate = laid('*642');
  assert.ok(plate.red > 0 && plate.glass === 0, '*642 keeps its rails');
  for (const k of ['k0', 'k1', 'k2']) assert.ok(plate.of(rgbOf(plate.by.get(k))) > 100, `*642: the corner ${k} has a bead in its colour`);
  assert.ok(laid('*|*|*').red > 6 * 13 * 8, '*|*|*: its three skirts have a rail on either side');
});
