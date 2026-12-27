// jet-places.test.js — where a check finds the nozzles of the Jets on a page's picture (tools/lib/jet-places.mjs): each of those that
// the surface has there, and no other. The page is a stand-in here with the chart's own functions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chartGeom, project, scaleAt, unproject } from '../src/chart.js';
import { buildFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { ORIGIN, apply, inv, mul } from '../src/hyp.js';
import { buildJets } from '../src/jets.js';
import { decode } from '../src/model.js';
import { jetPlaces } from '../tools/lib/jet-places.mjs';

const [W, H, DPR] = [1427, 963, 2];
/** What the helper asks of a page: the chart's place under a pixel, the pixel of a place, and the canvas. */
async function seenOn(disc, hash) {
  const were = [globalThis.window, globalThis.document];
  globalThis.window = { orbiflow: { disc } };
  globalThis.document = { querySelectorAll: () => [{ width: W * DPR, getBoundingClientRect: () => ({ width: W, height: H }) }] };
  try { const p = await jetPlaces({ evaluate: async (ask, arg) => ask(arg) }, hash); return { ...p, tiles: await p.tilesAt([[1000, 900], [1001, 900], [1400, 900]]) }; } finally { [globalThis.window, globalThis.document] = were; }
}
const same = (got, want, name) => {
  assert.equal(got.length, want.length, `${name}: ${got.length} found, ${want.length} are there`);
  for (const w of want) assert.ok(got.some((g) => Math.hypot(g.x - w.x, g.y - w.y) < 2 && Math.abs(g.r - w.r) < 0.5), `${name}: none found at ${w.x.toFixed(0)}, ${w.y.toFixed(0)}`);
};

test('on the hyperbolic plane under a zoom: every nozzle of a dozen pixels and more, over as many walls as lie between', async () => {
  const hash = 'k=3333&p=01a.a23&c=2.63392_0_0&print=jets&v=1_-1.0450454249_0.4451259573_-1.1456373479&z=2.238', G = chartGeom('disc', W, H, 0, 2.238);
  const seen = await seenOn({ toPoint: (x, y) => unproject(G, x, y), toScreen: (p) => project(G, p), unitAt: (p) => 1 / scaleAt(G, p) }, hash);
  // the copies of the piece, one after another over its walls, and the jets of each
  const m = decode(hash), d = buildFluidDomain(m), { jets } = buildJets(m, d), out = inv(picToDomMatrix(m, d).M), there = new Map(), walked = new Set(), queue = [[1, 0, 0, 0, 1, 0, 0, 0, 1]];
  while (queue.length) {
    const g = queue.shift(), mid = apply(mul(out, g), ORIGIN), key = mid.map((v) => v.toFixed(3)).join();
    if (walked.has(key) || mid[2] > 60) continue;
    walked.add(key);
    for (const j of jets) { const p = apply(mul(out, g), j.q), s = project(G, p), r = j.radius * scaleAt(G, p) * DPR; if (r > 12 && s[0] >= 0 && s[0] < W && s[1] >= 0 && s[1] < H) there.set(`${s[0].toFixed(0)},${s[1].toFixed(0)}`, { x: DPR * s[0], y: DPR * s[1], r }); }
    for (const w of d.walls) queue.push(mul(g, inv(w.gInv)));
  }
  assert.ok(there.size >= 10, String(there.size));
  same(seen.nozzles.filter((n) => n.r > 12), [...there.values()], '3333');
  const [a, b, c] = seen.tiles;
  assert.ok(a.name === b.name && a.name !== c.name && a.r > 20 && a.r < 80, JSON.stringify(seen.tiles));
});

test('on the plane: every image of a jet by the cell\'s symmetries and its two steps', async () => {
  const s = 200, disc = { toPoint: (x, y) => ({ p: [(x - W / 2) / s, (H / 2 - y) / s, 1] }), toScreen: (p) => [W / 2 + s * p[0], H / 2 - s * p[1]], unitAt: () => 1 / s };
  for (const sig of ['632', '442', '2222']) {
    const hash = `k=${sig}&print=jets&z=3`, seen = await seenOn(disc, hash), m = decode(hash), d = buildFluidDomain(m), { jets } = buildJets(m, d), out = inv3(picToDomMatrix(m, d).Vi), there = [];
    for (const j of jets) for (const { M, t } of d.syms) for (let a = -12; a <= 12; a++) for (let b = -12; b <= 12; b++) {
      const u = M[0] * j.uv[0] + M[1] * j.uv[1] + t[0] + a, v = M[2] * j.uv[0] + M[3] * j.uv[1] + t[1] + b, p = apply(out, [u * d.e1[0] + v * d.e2[0], u * d.e1[1] + v * d.e2[1], 1]), [x, y] = disc.toScreen(p);
      if (x >= 0 && x < W && y >= 0 && y < H && !there.some((w) => Math.hypot(w.x - DPR * x, w.y - DPR * y) < 1)) there.push({ x: DPR * x, y: DPR * y, r: j.radius * s * DPR });
    }
    assert.ok(there.length > 20, `${sig}: ${there.length}`);
    same(seen.nozzles, there, sig);
    assert.deepEqual(seen.tiles, [null, null, null]);
  }
});
/** The way back of a motion of the plane [a b x; c d y; 0 0 1]. */
const inv3 = ([a, b, x, c, d, y]) => { const n = a * d - b * c; return [d / n, -b / n, (b * y - d * x) / n, -c / n, a / n, (c * x - a * y) / n, 0, 0, 1]; };
