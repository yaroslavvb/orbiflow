// The chart key's icons for the flat charts: each is what tools/chart-icons.mjs computes, and what it computes is the
// chart's own picture of a triangle, of three lines, of a frieze's cells (src/euclid-chart.js draws the same).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ICON, chartIcons, bandTriangle, openLines, planeTriangle, strip, projTriangle, ball, wheel } from '../tools/chart-icons.mjs';
import { CHARTS, bandCurve, chartGeom, radialCurve } from '../src/chart.js';
import {
  EUCLID_CHARTS, EUCLID_CHART_IDS, EUCLID_RING_COPIES, RING_KAPPA, projectEuclidInto, defaultRiemannView,
} from '../src/euclid-chart.js';
import { SPHERE_CHARTS } from '../src/sphere-chart.js';

const here = (p) => new URL(p, import.meta.url);
const template = fs.readFileSync(here('../src/page.template.html'), 'utf8');
const css = fs.readFileSync(here('../src/page.css'), 'utf8');
const R = ICON.rim, C = ICON.mid;
const HEAD = (name) => `<svg class="ic-chart ic-${name}" viewBox="0 0 20 20" width="24" height="24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">`;
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);
/** How far the point (x, y) is off the ellipse about the middle with the half-axes a (turned by rot degrees, svg's way) and b. */
const offEllipse = (x, y, a, b, rot) => {
  const t = (rot * Math.PI) / 180, u = (x - C) * Math.cos(t) + (y - C) * Math.sin(t), v = -(x - C) * Math.sin(t) + (y - C) * Math.cos(t);
  return Math.abs(Math.hypot(u / a, v / b) - 1);
};

test('the page holds each flat chart\'s icon as the tool computes it, in the frame of the hyperbolic ones', () => {
  const icons = chartIcons();
  assert.deepEqual(Object.keys(icons).sort(), ['band', 'geodesic', 'lee', 'mercator', 'plane', 'proj', 'riemann', 'ring', 'strip']);
  for (const [name, body] of Object.entries(icons)) {
    assert.ok(template.includes(HEAD(name) + body + '</svg>'), `ic-${name} is not the computed icon`);
    assert.equal(template.split(`ic-${name}"`).length, 2, `ic-${name} stands once`);
  }
  // (every chart a flat surface can be shown in has an icon, and so have the hyperbolic and the round ones: the frame is one)
  for (const name of [...EUCLID_CHARTS, ...CHARTS, 'geodesic', ...SPHERE_CHARTS]) {
    assert.ok(template.includes(HEAD(name)), `no icon for ${name}`);
    assert.equal(template.split(`ic-${name}"`).length, 2, `ic-${name} stands once`);
    assert.ok(css.includes(`.chart-cycle[data-chart="${name}"] .ic-${name}`), `no rule shows ic-${name}`);
  }
});

test('band: the icon\'s three sides are the band\'s own lines between three points of its edges', () => {
  const { scale, w, arch, d } = bandTriangle(), { bandTop: t, bandFoot: b } = ICON;
  const G = { ...chartGeom('band', 20, 20, 0, 1), S: scale, SBase: scale, cx: C, cy: (t + b) / 2, y0: b, yTop: t };
  near(b - t, Math.PI * scale, 1e-9, 'the strip is pi across');
  // (the line between the ends of the strip's points (x, y) on the rim: its normal is across both of them)
  const rim = (x, up) => [Math.sinh(x), up, Math.cosh(x)];
  const line = (p, q) => { const n = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], -(p[0] * q[1] - p[1] * q[0])], k = 1 / Math.sqrt(n[0] ** 2 + n[1] ** 2 - n[2] ** 2); return n.map((v) => v * k); };
  const u = w / scale, sides = [line(rim(-u, -1), rim(u, -1)), line(rim(-u, -1), rim(0, 1)), line(rim(u, -1), rim(0, 1))];
  const cubics = [...d.matchAll(/M([-\d.]+) ([-\d.]+)C([-\d. ]+)/g)].map((m) => [[+m[1], +m[2]], ...m[3].trim().split(/\s+/).map(Number).reduce((a, v, i, l) => (i % 2 ? a : [...a, [v, l[i + 1]]]), [])]);
  assert.equal(cubics.length, 3);
  cubics.forEach((c, i) => {
    const on = bandCurve(G, sides[i]);
    for (let k = 1; k < 20; k++) {
      const s = k / 20, v = 1 - s, at = [0, 1].map((j) => v ** 3 * c[0][j] + 3 * v * v * s * c[1][j] + 3 * v * s * s * c[2][j] + s ** 3 * c[3][j]);
      const off = Math.min(...on.slice(1).map((q, j) => { const p = on[j], dx = q[0] - p[0], dy = q[1] - p[1], f = Math.max(0, Math.min(1, ((at[0] - p[0]) * dx + (at[1] - p[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] + f * dx - at[0], p[1] + f * dy - at[1]); }));
      assert.ok(off < 0.35, `side ${i} at ${s}: ${off.toFixed(2)} off the band's line`);
    }
  });
  near(arch, scale * Math.atan(Math.sinh(u)), 1e-9, 'the arch is as high as the band draws it');
});

test('geodesic: the two lines of the icon are lines of the plane as the geodesic strip draws them, as near its own as it says', () => {
  const { a, D, d } = openLines(), { openUnit: S, openNear: near_ } = ICON;
  const G = { ...chartGeom('geodesic', 20, 20, 0, 1), S, SBase: S, cx: C, cy: C, Rpx: 100 * S }, up = [0, Math.cosh(near_), Math.sinh(near_)];
  const cubics = [...d.matchAll(/M([-\d.]+) ([-\d.]+)C([-\d. ]+)/g)].map((m) => [[+m[1], +m[2]], ...m[3].trim().split(/\s+/).map(Number).reduce((all, v, i, l) => (i % 2 ? all : [...all, [v, l[i + 1]]]), [])]);
  assert.equal(cubics.length, 2);
  cubics.forEach((c, i) => {
    const on = radialCurve(G, i ? up.map((v, k) => (k === 1 ? -v : v)) : up, 0, 0.01);
    assert.ok(on.length > 8, 'the chart draws that line');
    near(c[0][1], C + (i ? 1 : -1) * R, 0.01, 'it runs to the edge of the box');
    for (let k = 0; k <= 20; k++) {
      const s = k / 20, v = 1 - s, at = [0, 1].map((j) => v ** 3 * c[0][j] + 3 * v * v * s * c[1][j] + 3 * v * s * s * c[2][j] + s ** 3 * c[3][j]);
      const off = Math.min(...on.slice(1).map((q, j) => { const p = on[j], dx = q[0] - p[0], dy = q[1] - p[1], g = Math.max(0, Math.min(1, ((at[0] - p[0]) * dx + (at[1] - p[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] + g * dx - at[0], p[1] + g * dy - at[1]); }));
      assert.ok(off < 0.35, `line ${i} at ${s}: ${off.toFixed(2)} off the strip's line`);
    }
  });
  near(S * D, R, 1e-9, 'the box ends so far off the line');
  assert.ok(a * S < R, 'both ends stand in the box');
});

test('a frieze\'s flat strip has the strip\'s icon, and no other chart has it', () => {
  assert.ok(css.includes('.chart-cycle[data-chart="plane"][data-sub="frieze"] .ic-plane { display: none; }'));
  assert.ok(css.includes('.chart-cycle[data-chart="plane"][data-sub="frieze"] .ic-strip { display: block; }'));
  assert.equal(css.split('.ic-strip').length, 2, 'the strip\'s icon is shown by that one rule alone');
});

test('nothing of an icon leaves its box, and every one fills it as the hyperbolic icons do', () => {
  for (const [name, body] of Object.entries(chartIcons())) {
    const circles = [...body.matchAll(/<circle cx="10" cy="10" r="([\d.]+)"\/>/g)].map((x) => +x[1]);
    for (const r of circles) assert.ok(r <= R + 1e-9, `${name}: a circle wider than the rim`);
    for (const d of [...body.matchAll(/ d="([^"]+)"/g)].map((x) => x[1])) {
      assert.ok(!/NaN|Infinity/.test(d), `${name}: ${d}`);
      // (every absolute pair of a path that has no relative part but h, v and z)
      for (const seg of d.split(/(?=[MLCA])/)) {
        const nums = seg.replace(/[hvz][-\d.]*/g, ' ').slice(1).trim().split(/[\s,]+/).filter(Boolean).map(Number);
        const pairs = seg[0] === 'A' ? [[nums[5], nums[6]]] : nums.reduce((a, v, i) => (i % 2 ? a : [...a, [v, nums[i + 1]]]), []);
        for (const [x, y] of pairs) assert.ok(x >= C - R - 0.01 && x <= C + R + 0.01 && y >= C - R - 0.01 && y <= C + R + 0.01, `${name}: (${x}, ${y}) is outside`);
      }
    }
  }
});

test('plane and strip: the triangle is equilateral and upright, and a frieze\'s strip is a row of square cells about the middle', () => {
  const tri = planeTriangle().match(/-?\d+(\.\d+)?/g).map(Number);          // M x y  x y  h w  z
  const [ax, ay, bx, by, w] = tri, cx = bx + w;
  near(ax, C, 1e-9, 'the top stands over the middle');
  near((bx + cx) / 2, C, 0.006, 'the base lies evenly about the middle');
  near(Math.hypot(ax - bx, ay - by), w, 0.01, 'the left side is as long as the base'); near(Math.hypot(ax - cx, ay - by), w, 0.01, 'and so is the right one');
  assert.ok(by > ay, 'it stands on its base');
  assert.ok(w >= 13 && w <= 2 * R, `it is as large as the rimmed icons: ${w} across`);
  // (the strip: two rails as long as the rim is wide, and rungs that cut square cells, evenly about the middle)
  const d = strip(), rails = [...d.matchAll(/M([\d.]+) ([\d.]+)h([\d.]+)/g)].map((x) => x.slice(1).map(Number)), rungs = [...d.matchAll(/M([\d.]+) ([\d.]+)v([\d.]+)/g)].map((x) => x.slice(1).map(Number));
  assert.equal(rails.length, 2); assert.equal(rungs.length, 3);
  for (const [x, , len] of rails) { near(x, C - R, 1e-9, 'a rail sets out at the rim\'s left'); near(len, 2 * R, 1e-9, 'and is as long as the rim is wide'); }
  const tall = rails[1][1] - rails[0][1];
  near((rails[0][1] + rails[1][1]) / 2, C, 1e-9, 'the rails lie evenly about the middle');
  for (const [, y, len] of rungs) { near(y, rails[0][1], 1e-9, 'a rung sets out on the upper rail'); near(len, tall, 1e-9, 'and ends on the lower one'); }
  near(rungs[1][0], C, 1e-9, 'the middle rung stands in the middle');
  near(rungs[1][0] - rungs[0][0], tall, 1e-9, 'a cell is as wide as it is tall'); near(rungs[2][0] - rungs[1][0], tall, 1e-9, 'each of them');
});

test('proj: the triangle\'s sides are the projective disc\'s own picture of straight lines, and they bulge outward', () => {
  const G = { chartId: EUCLID_CHART_IDS.proj, cx: C, cy: C, Rpx: R, projR: 1 }, rho = ICON.projRho, T = projTriangle();
  const corner = [90, 330, 210].map((a) => [rho * Math.cos((a * Math.PI) / 180), rho * Math.sin((a * Math.PI) / 180)]);
  const out = [0, 0, 0];
  const nums = T.d.match(/-?\d+(\.\d+)?/g).map(Number);            // M x y, then three arcs: rx ry rot 0 1 x y
  near(nums[0], T.corners[0][0], 0.006, 'the path sets out from the first corner');
  for (let k = 0; k < 3; k++) {
    const a = corner[k], b = corner[(k + 1) % 3], [rx, ry, rot, large, sweep, ex, ey] = nums.slice(2 + 7 * k, 9 + 7 * k);
    assert.equal(rx, R); assert.equal(large, 0); assert.equal(sweep, 1);
    projectEuclidInto(G, b, out);
    near(ex, out[0], 0.006, `side ${k} ends on the chart's corner, across`); near(ey, out[1], 0.006, `side ${k} ends on the chart's corner, up`);
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      projectEuclidInto(G, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])], out);
      assert.ok(offEllipse(out[0], out[1], rx, ry, rot) < 2e-3, `side ${k}, point ${i}: ${offEllipse(out[0], out[1], rx, ry, rot)} off its arc`);
    }
    // (outward: the middle of the side stands farther from the middle of the disc than the chord's middle)
    projectEuclidInto(G, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], out);
    const mid = Math.hypot(out[0] - C, out[1] - C), pa = projectEuclidInto(G, a, [0, 0, 0]), pb = projectEuclidInto(G, b, [0, 0, 0]);
    assert.ok(mid > Math.hypot((pa[0] + pb[0]) / 2 - C, (pa[1] + pb[1]) / 2 - C) + 1, `side ${k} bulges by more than a unit of the box`);
  }
  // (the corners keep clear of the rim: a triangle that is all there, not an ideal one)
  for (const [x, y] of T.corners) assert.ok(Math.hypot(x - C, y - C) < R - 1, 'a corner stands a unit and more inside the rim');
});

test('riemann: three lines through one point are the sphere\'s own great circles through its pole, as the page first shows it', () => {
  const view = defaultRiemannView('wallpaper'), G = { chartId: EUCLID_CHART_IDS.riemann, cx: C, cy: C, Rpx: R, stereoR: 1, riemannView: view, W: 2 * C, H: 2 * C };   // (the ball is told from a place of its picture, so it knows how large that is: ball-near.js)
  const B = ball(), out = [0, 0, 0];
  projectEuclidInto(G, [0, 0], out);
  near(out[0], B.pole[0], 1e-9, 'the pole, across'); near(out[1], B.pole[1], 1e-9, 'the pole, up');
  assert.ok(out[2] > 0, 'the pole faces the eye');
  assert.ok(B.d.startsWith(`M10 ${+(C - R).toFixed(2)}v${+(2 * R).toFixed(2)}`), 'the first line is the upright diameter');
  assert.equal(ICON.ballTurn, 60, 'three lines evenly about the point: a sixth of a turn apart');
  // (the line through the point along the plane's own upright axis is that diameter)
  for (const t of [-0.6, -0.2, 0.3, 0.9]) { projectEuclidInto(G, [0, t], out); near(out[0], C, 1e-9, 'the upright line stays upright'); }
  const nums = B.d.slice(B.d.indexOf('M', 1)).match(/-?\d+(\.\d+)?/g).map(Number);      // twice: M x y A rx ry rot 0 sweep x y
  for (let k = 0; k < 2; k++) {
    const [x0, y0, rx, ry, rot, , sweep, x1, y1] = nums.slice(9 * k, 9 * k + 9), turn = ((k === 0 ? -1 : 1) * ICON.ballTurn * Math.PI) / 180;
    const dir = [Math.sin(turn), Math.cos(turn)];
    assert.equal(rx, R);
    near(ry, B.across, 0.006, 'the half-axis across');
    // (the two ends stand on the rim, where the great circle goes behind)
    near(Math.hypot(x0 - C, y0 - C), R, 0.01, 'an end on the rim'); near(Math.hypot(x1 - C, y1 - C), R, 0.01, 'the other end on the rim');
    let seen = 0, onArc = 0;
    for (let i = -40; i <= 40; i++) {
      const t = Math.tan((i / 41) * (Math.PI / 2));                 // the whole line, far out both ways
      projectEuclidInto(G, [dir[0] * t, dir[1] * t], out);
      if (!(out[2] > 0)) continue;                                  // (behind the sphere: not drawn)
      seen++;
      if (offEllipse(out[0], out[1], rx, ry, rot) < 3e-3) onArc++;
      // (and on the drawn half: the same side of the chord through the two ends as the pole)
      const side = (x1 - x0) * (out[1] - y0) - (y1 - y0) * (out[0] - x0), poleSide = (x1 - x0) * (B.pole[1] - y0) - (y1 - y0) * (B.pole[0] - x0);
      assert.ok(side * poleSide > -1e-6, `line ${k}: a point in sight is on the half that is not drawn`);
    }
    assert.ok(seen >= 20 && onArc === seen, `line ${k}: ${onArc} of ${seen} points in sight are on its arc`);
    // (which way round the arc is drawn: over the pole)
    const cross = (x1 - x0) * (B.pole[1] - y0) - (y1 - y0) * (B.pole[0] - x0);
    assert.equal(sweep, cross < 0 ? 1 : 0, `line ${k} is drawn over the pole`);
  }
});

test('ring: the spokes are the borders of a frieze\'s eight cells, and the two circles its strip\'s two edges', () => {
  const W = wheel(), r0 = ICON.ringInner, mid = Math.sqrt(r0 * R), h = RING_KAPPA * 0.5 * Math.log(R / r0);
  const G = { chartId: EUCLID_CHART_IDS.ring, cx: C, cy: C, ringKappa: RING_KAPPA, ringMid: mid }, out = [0, 0, 0];
  assert.equal(ICON.ringCells, EUCLID_RING_COPIES);
  assert.equal(W.spokes.length, EUCLID_RING_COPIES);
  for (let k = 0; k < EUCLID_RING_COPIES; k++) {
    // (a frieze repeats every 2 of the strip's units: its cells' borders stand at 0, 2, 4, ...)
    projectEuclidInto(G, [2 * k, -h], out);
    near(out[0], W.spokes[k][0][0], 1e-9, `spoke ${k}, inner end, across`); near(out[1], W.spokes[k][0][1], 1e-9, `spoke ${k}, inner end, up`);
    projectEuclidInto(G, [2 * k, h], out);
    near(out[0], W.spokes[k][1][0], 1e-9, `spoke ${k}, outer end, across`); near(out[1], W.spokes[k][1][1], 1e-9, `spoke ${k}, outer end, up`);
  }
  for (const x of [0.3, 1.7, 9.1]) {
    projectEuclidInto(G, [x, h], out); near(Math.hypot(out[0] - C, out[1] - C), R, 1e-9, 'the upper edge is the rim');
    projectEuclidInto(G, [x, -h], out); near(Math.hypot(out[0] - C, out[1] - C), r0, 1e-9, 'the lower edge is the inner circle');
  }
});
