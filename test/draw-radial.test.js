// draw-radial.test.js — Draw in the four radial views of the hyperbolic plane (src/radial-chart.js): the last print that had none of them. Taking it in the log-radial disc threw him back into Poincaré's, on Sat 19 Dec 2026.
// What draw-ink.js lays there is held to the plane's own measure of it; the copies that are walked and what stands of them while the picture moves its middle are in picture-middle.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { carrier } from '../src/chart-carrier.js';
import { chartGeom, projectInto, scalesAt, unproject } from '../src/chart.js';
import { createDrawInk } from '../src/draw-ink.js';
import { pastRim } from '../src/draw-chip.js';
import { createPrimFrame, CAP_STRIDE, TRI_STRIDE } from '../src/draw-prims-gl.js';
import { RADIAL_CHARTS } from '../src/radial-chart.js';

const [W, H] = [1427, 963], I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const rnd = (seed) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };
/** The place `along` a line from its point p, the way d, and `aside` from there. */
function by(p, d, along, aside = 0) {
  const n = [p[1] * d[2] - p[2] * d[1], p[2] * d[0] - p[0] * d[2], -(p[0] * d[1] - p[1] * d[0])];
  return [0, 1, 2].map((i) => (p[i] * Math.cosh(along) + d[i] * Math.sinh(along)) * Math.cosh(aside) + n[i] * Math.sinh(aside));
}
/** A line of the plane: a point of it `rho` from the middle, and the way that it goes there. */
function lineFrom(R, rho) { const a = 2 * Math.PI * R(), b = 2 * Math.PI * R(), [c, s, ch, sh] = [Math.cos(a), Math.sin(a), Math.cosh(rho), Math.sinh(rho)], [x, y] = [Math.cos(b), Math.sin(b)]; return { p: [sh * c, sh * s, ch], d: [x * ch * c - y * s, x * ch * s + y * c, x * sh] }; }
/** What the ink lays of a run of points as a line `w` wide: its stretches, { x0, y0, x1, y1, r }. */
function laid(G, pts, w) {
  const out = [], ink = createDrawInk(), G1 = { cap: (x0, y0, x1, y1, r) => out.push({ x0, y0, x1, y1, r }) };
  ink.begin({ C: carrier({ hypGeom: () => G }, 'H'), kind: 'H', W, H, arcs: true, peirce: null }, w, 1, { group: () => G1, flush() {} });
  ink.line(I, 1e3, pts, w, '#ff0000', 1, 1, false, 1);
  return out;
}

test('in a radial view a stroke is as wide as the view has it straight across it, whichever way it runs, and lies on its line, short stretches and long', () => {
  const R = rnd(12); let n = 0, wide = 0;
  for (const chart of RADIAL_CHARTS) for (const zoom of [1, 7]) for (let k = 0; k < 40; k++) {
    // (a short stretch as a hand draws it; or a long one of two points, as a cannon's way is, a good part of it out of the picture)
    const G = chartGeom(chart, W, H, 0, zoom), long = k % 2 ? 0 : 3 * R(), { p, d } = lineFrom(R, (chart === 'soft' ? 4 : 0.9 * G.ra) * R()), w = 0.02 + 0.06 * R(), ends = long ? [-long, 0.4 * long] : [-0.05, 0, 0.05], caps = laid(G, ends.flatMap((t) => by(p, d, t)), w);
    for (const { x0, y0, x1, y1, r } of caps) {
      const at = (t, s) => projectInto(G, by(p, d, t, s), [0, 0, 0]), of = (x, y) => (x > 0 && x < W && y > 0 && y < H && Math.hypot(x - G.cx, y - G.cy) < G.Rpx - 1 ? unproject(G, x, y)?.p : null), along = (q) => Math.asinh(q[0] * d[0] + q[1] * d[1] - q[2] * d[2]);
      const [x, y] = [(x0 + x1) / 2, (y0 + y1) / 2], q = of(x, y), e = of(x1, y1); if (!q || !e) continue;
      // (where the one scale is many times the other, far out, a line turns round within 3 px, and has no one width there)
      const [low, high] = scalesAt(G, e).sort((s, t) => s - t); if (high > 4 * low) continue;
      // how far the stretch's middle lies from the line, on the screen
      let off = Infinity, [ax, ay] = at(along(q) - 0.15, 0);
      for (let i = 1; i <= 60; i++) { const [bx, by] = at(along(q) + (i - 30) / 200, 0), t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / Math.max(1e-12, (bx - ax) ** 2 + (by - ay) ** 2))); off = Math.min(off, Math.hypot(ax + t * (bx - ax) - x, ay + t * (by - ay) - y)); [ax, ay] = [bx, by]; }
      assert.ok(off < 0.45, `${chart} at ${zoom} times: a stretch ${Math.hypot(x1 - x0, y1 - y0).toFixed(0)} px long lies ${off.toFixed(2)} px beside its line`);
      // and its width beside that of a band at its end, straight across there
      const u = along(e), [a, b, c, o] = [at(u - 1e-3, 0), at(u + 1e-3, 0), at(u, 1e-3), at(u, 0)], [dx, dy] = [b[0] - a[0], b[1] - a[1]], across = (Math.abs((c[0] - o[0]) * dy - (c[1] - o[1]) * dx) / Math.hypot(dx, dy)) * 1e3, want = Math.max(0.25, 0.5 * w * across);
      n++; if (high > 1.5 * low && want > 0.25) wide++;
      assert.ok(Math.abs(r - want) < 0.05 + 0.1 * want, `${chart} at ${zoom} times, ${x1.toFixed(0)}, ${y1.toFixed(0)}: ${(2 * r).toFixed(2)} px wide, and the view has it ${(2 * want).toFixed(2)}`);
    }
  }
  assert.ok(n > 1500 && wide > 200, `${n} stretches, ${wide} of them where the two scales are far apart`);
});

test('what lies past the rim of a view that ends there is the ground again, by the chip too: all of it, and nothing of the round', () => {
  const R = rnd(4);
  for (const [w, h] of [[1427, 963], [443, 771]]) for (const chart of ['equi', 'log', 'area']) for (const [zoom, pan] of [[1, 0], [3, 500]]) {
    const G = chartGeom(chart, w, h, 0, zoom, w, pan, 0), prim = createPrimFrame(); prim.reset(); prim.box(w, h); pastRim(prim, G, w, h, 'rgb(20,20,24)');
    const { caps, tris, nCap, nTri } = (({ caps, tris, ...o }) => ({ caps, tris, nCap: o.nCap ?? caps.length / CAP_STRIDE, nTri: o.nTri ?? tris.length / TRI_STRIDE }))(prim.data());
    const cover = (x, y) => {
      let c = 0;
      for (let i = 0; i < nCap; i++) { const [x0, y0, x1, y1, r] = caps.subarray(CAP_STRIDE * i, CAP_STRIDE * i + 5), l = Math.hypot(x1 - x0, y1 - y0), t = Math.max(0, Math.min(1, ((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / (l * l))), d = Math.hypot(x - x0 - t * (x1 - x0), y - y0 - t * (y1 - y0)); c = Math.max(c, Math.min(r, d + 0.5) - Math.max(-r, d - 0.5)); }
      for (let i = 0; i + 2 < nTri; i += 3) { const v = tris.subarray(TRI_STRIDE * i, TRI_STRIDE * (i + 3)), s = (a, b) => (v[b] - v[a]) * (y - v[a + 1]) - (v[b + 1] - v[a + 1]) * (x - v[a]), [A, B, C] = [s(0, 3), s(3, 6), s(6, 0)]; if ((A >= 0 && B >= 0 && C >= 0) || (A <= 0 && B <= 0 && C <= 0)) return 1; }
      return c;
    };
    for (let k = 0; k < 400; k++) {
      const a = 2 * Math.PI * R(), near = k % 2, r = near ? G.Rpx + 3 * (R() - 0.5) : 0, x = near ? G.cx + r * Math.cos(a) : w * R(), y = near ? G.cy + r * Math.sin(a) : h * R(), past = Math.hypot(x - G.cx, y - G.cy) - G.Rpx, got = cover(x, y);
      if (x < 0 || y < 0 || x > w || y > h) continue;
      assert.ok(Math.abs(got - Math.max(0, Math.min(1, 0.5 + past))) < 0.08, `${chart} at ${zoom} times, ${past.toFixed(2)} px past the rim: ${got.toFixed(2)} of the ground`);
    }
  }
});
