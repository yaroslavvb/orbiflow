// The picture of one piece, and the mesh that lays it into a copy (draw-tile.js).
//
// Why it exists: a frame of Draw cost what the copies times the parts of the strokes came to. On ∗237 six short
// strokes were 88 000 lines and 42 ms a frame while the pattern played, and a dozen stopped the page (Sun 13 Dec
// 2026). Swept over the surfaces of every kind, since what was measured on ∗237 is true of every piece that is
// small in its picture.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { lay, SURFACES, rnd } from './_draw-helpers.js';
import { pieceRim, reachOfPoints, tileChart, tileWalls, tileRoom, tileNeighbours, ringMesh, tileTemplates, ringsFor, createTileList, layTile, tileCell, TILE_PAD, TILE_RINGS, TILE_FIT_PX, TILE_RIM_FIT_PX, TILE_FAR_H, TILE_MARGIN, TILE_WALLS_MOST } from '../src/draw-tile.js';
import { tileCellFor, TILE_TEXELS } from '../src/draw-tiles.js';
import { roomAt, clockCopies } from '../src/clocks.js';
import { dist, step, turned, someDir, fixPoint, inPiece } from '../src/draw-geom.js';
import { apply3, mul3, invIso } from '../src/tc-group.js';

const LARGE = ['1', '*', '22', '1.', '4.', '*5.'];
const at3 = (a, i) => [a[3 * i], a[3 * i + 1], a[3 * i + 2]];

test('the rim goes round the piece: every point of it is on a wall or as far out as was asked, and the piece\'s own point is inside', () => {
  let walled = 0, open = 0;
  for (const sig of [...SURFACES, ...LARGE]) {
    const L = lay(sig), set = L.set, kind = set.kind, far = kind === 'S' ? 2.5 : 3;
    const rim = pieceRim(set, far), n = rim.length / 3;
    assert.ok(n >= 240, `${sig}: ${n} points`);
    for (let i = 0; i < n; i++) {
      const x = at3(rim, i), room = roomAt(kind, set.p0, set.walls, x), out = dist(kind, set.p0, x);
      assert.ok(inPiece(set, x, 1e-7), `${sig}: point ${i} of the rim is of the piece`);
      if (Math.abs(out - far) < 1e-9 || (kind === 'S' && Math.abs(out - Math.min(far, Math.PI - 1e-3)) < 1e-9)) { open++; continue; }
      assert.ok(Math.abs(room) < 1e-7, `${sig}: point ${i} of the rim, ${out.toFixed(4)} out, is ${room} from the nearest wall`);
      walled++;
    }
    // (round once: the directions from the piece's point to the rim's points turn one way, by one whole turn)
    let turn = 0;
    const d0 = someDir(kind, set.p0), ang = (x) => { const s = dist(kind, set.p0, x); let best = 0, bd = Infinity; for (let k = 0; k < 720; k++) { const a = (2 * Math.PI * k) / 720, y = step(kind, set.p0, turned(kind, set.p0, d0, a), s), d = dist(kind, x, y); if (d < bd) { bd = d; best = a; } } return best; };
    let prev = ang(at3(rim, 0));
    for (let i = 1; i < n; i += 7) { let a = ang(at3(rim, i)) - prev; while (a < -Math.PI) a += 2 * Math.PI; while (a > Math.PI) a -= 2 * Math.PI; assert.ok(a > -0.02, `${sig}: the rim turns back at point ${i} (${a})`); turn += a; prev = ang(at3(rim, i)); }
    assert.ok(turn > 2 * Math.PI - 0.3 && turn <= 2 * Math.PI + 0.02, `${sig}: the rim turns ${turn.toFixed(3)} in all`);
  }
  assert.ok(walled > 3000 && open > 200, `${walled} points on walls, ${open} where the piece goes on`);
});

test('a corner of the piece is in the rim from both sides: two points a hair apart, each on a wall of its own', () => {
  for (const sig of ['*632', '*442', '*237', '*532', '2222']) {
    const L = lay(sig), set = L.set, kind = set.kind, rim = pieceRim(set, 5), n = rim.length / 3;
    let corners = 0;
    for (let i = 0; i < n; i++) {
      const a = at3(rim, i), b = at3(rim, (i + 1) % n);
      if (dist(kind, a, b) < 1e-9) corners++;
    }
    assert.ok(corners >= 3, `${sig}: ${corners} corners found`);
  }
});

test('the tile\'s chart: the piece\'s place is the middle, a point is found again from its place in the picture, and things are as large as it says', () => {
  const r = rnd(11);
  for (const sig of [...SURFACES, '1', '22']) {
    const L = lay(sig), set = L.set, kind = set.kind, q = set.q || set.p0, far = kind === 'S' ? 1.2 : 1.5, cell = 512;
    const ch = tileChart(kind, q, far, cell), o = [0, 0, 0, 0];
    assert.ok(ch.ok, `${sig}: a chart for a piece that reaches ${far}`);
    assert.equal(ch.put(ch.into, q, o), 1);
    assert.ok(Math.abs(o[0] - 256) < 1e-9 && Math.abs(o[1] - 256) < 1e-9, `${sig}: the place is at the middle (${o[0]}, ${o[1]})`);
    // (the reach's end is at the picture's half-width over the pad, whichever way)
    for (let k = 0; k < 8; k++) {
      const x = step(kind, q, turned(kind, q, someDir(kind, q), 2 * Math.PI * r()), far);
      ch.put(ch.into, x, o);
      assert.ok(Math.abs(Math.hypot(o[0] - 256, o[1] - 256) - 256 / TILE_PAD) < 1e-6, `${sig}: the reach ends ${Math.hypot(o[0] - 256, o[1] - 256)} px out`);
    }
    for (let k = 0; k < 40; k++) {
      const u = 2 * r() - 1, v = 2 * r() - 1;
      if (u * u + v * v > 1) continue;
      const x = ch.at(u, v);
      assert.equal(ch.put(ch.into, x, o), 1);
      assert.ok(Math.abs(o[0] - (256 + 256 * u)) < 1e-6 && Math.abs(o[1] - (256 + 256 * v)) < 1e-6, `${sig}: (${u}, ${v}) comes back as (${(o[0] - 256) / 256}, ${(o[1] - 256) / 256})`);
      // (how large: a step of a thousandth each way, measured in the picture)
      const size = o[2], d = someDir(kind, x), o2 = [0, 0, 0, 0], o3 = [0, 0, 0, 0];
      ch.put(ch.into, step(kind, x, d, 1e-4), o2); ch.put(ch.into, step(kind, x, turned(kind, x, d, Math.PI / 2), 1e-4), o3);
      const sa = Math.hypot(o2[0] - o[0], o2[1] - o[1]) / 1e-4, sb = Math.hypot(o3[0] - o[0], o3[1] - o[1]) / 1e-4;
      assert.ok(Math.abs(sa / size - 1) < 2e-3 && Math.abs(sb / size - 1) < 2e-3, `${sig}: ${size} px to a length, measured ${sa} and ${sb}`);
    }
  }
});

test('a chart is refused where the piece reaches too far for one to hold it', () => {
  assert.equal(tileChart('H', [0, 0, 1], TILE_FAR_H + 0.1, 256).ok, false);
  assert.equal(tileChart('S', [0, 0, 1], 2.2, 256).ok, false);
  assert.equal(tileChart('E', [0, 0, 1], 500, 256).ok, true);
  assert.equal(tileChart('E', [0, 0, 1], 0, 256).ok, false);
});

test('the meshes: 6 n² triangles over the chart\'s round reach, each the right way round, none lying on another', () => {
  for (const n of TILE_RINGS) {
    const m = ringMesh(n), nv = m.uv.length / 2;
    assert.equal(nv, 1 + 3 * n * (n + 1));
    assert.equal(m.idx.length, 18 * n * n);
    let area = 0;
    for (let i = 0; i < m.idx.length; i += 3) {
      const [a, b, c] = [m.idx[i], m.idx[i + 1], m.idx[i + 2]];
      const t = 0.5 * ((m.uv[2 * b] - m.uv[2 * a]) * (m.uv[2 * c + 1] - m.uv[2 * a + 1]) - (m.uv[2 * c] - m.uv[2 * a]) * (m.uv[2 * b + 1] - m.uv[2 * a + 1]));
      assert.ok(t > 1e-6, `n ${n}: triangle ${i / 3} has the area ${t}`);
      area += t;
    }
    // (the many-sided figure of the outer ring)
    const want = 0.5 * 6 * n * Math.sin((2 * Math.PI) / (6 * n));
    assert.ok(Math.abs(area - want) < 1e-5, `n ${n}: the triangles cover ${area}, the figure is ${want}`);
    // (the piece's reach is inside it)
    assert.ok(Math.cos(Math.PI / (6 * n)) > 1 / TILE_PAD, `n ${n}`);
  }
});

test('how many rings: none for a flat copy, more as the chart bends it, and none will do beyond the finest', () => {
  assert.equal(ringsFor(0), 0);
  assert.equal(ringsFor(TILE_FIT_PX), 0);
  assert.equal(ringsFor(1.1), 1);
  assert.equal(ringsFor(4), 2);
  assert.equal(ringsFor(18), 4);
  assert.equal(ringsFor(70), 8);
  assert.equal(ringsFor(200), 16);
  assert.equal(ringsFor(400), -1);
  let last = 0;
  for (let b = 0; b < 300; b += 0.25) { const n = ringsFor(b); assert.ok(n >= last, `at a bend of ${b}`); last = n; }
});

// The pane's charts as the Clocks' carrier has them, for a disc of R px round (cx, cy): Poincaré's and Klein's.
const poincare = (R, cx, cy) => (P, x, o) => {
  const a = P[0] * x[0] + P[1] * x[1] + P[2] * x[2], b = P[3] * x[0] + P[4] * x[1] + P[5] * x[2], z = Math.sqrt(1 + a * a + b * b);
  o[0] = cx + (R * a) / (1 + z); o[1] = cy - (R * b) / (1 + z); o[2] = R / (1 + z); o[3] = 1; return 1;
};
const klein = (R, cx, cy) => (P, x, o) => {
  const a = P[0] * x[0] + P[1] * x[1] + P[2] * x[2], b = P[3] * x[0] + P[4] * x[1] + P[5] * x[2], z = Math.sqrt(1 + a * a + b * b);
  o[0] = cx + (R * a) / z; o[1] = cy - (R * b) / z; o[2] = R / z; o[3] = 1; return 1;
};
const globe = (R, cx, cy) => (P, x, o) => {
  const a = P[0] * x[0] + P[1] * x[1] + P[2] * x[2], b = P[3] * x[0] + P[4] * x[1] + P[5] * x[2], z = P[6] * x[0] + P[7] * x[1] + P[8] * x[2];
  o[2] = R; o[3] = z;
  if (z < 0) { const r = Math.hypot(a, b) || 1; o[0] = cx + (R * a) / r; o[1] = cy - (R * b) / r; return 2; }
  o[0] = cx + R * a; o[1] = cy - R * b; return 1;
};
/** How far the laid mesh is from where the chart has the tile's points, at most, over places all over it (px). */
function worstFit(list, from, put, PM, ch, seed) {
  const r = rnd(seed), v = list.verts, ix = list.idx, o = [0, 0, 0, 0];
  let worst = 0;
  for (let t = from.ni; t < list.ni; t += 3) {
    const A = ix[t], B = ix[t + 1], C = ix[t + 2];
    for (let k = 0; k < 6; k++) {
      let a = r(), b = r(); if (a + b > 1) { a = 1 - a; b = 1 - b; }
      const c = 1 - a - b, mix = (j) => a * v[6 * A + j] + b * v[6 * B + j] + c * v[6 * C + j];
      const u = 2 * mix(2) - 1, w = 2 * mix(3) - 1;
      if (u * u + w * w > 1 / (TILE_PAD * TILE_PAD)) continue;       // (beyond the piece's reach nothing is painted)
      if (put(PM, ch.at(u, w), o) !== 1) continue;
      worst = Math.max(worst, Math.hypot(mix(0) - o[0], mix(1) - o[1]));
    }
  }
  return worst;
}

const stereo = (R, cx, cy) => (P, x, o) => {
  const a = P[0] * x[0] + P[1] * x[1] + P[2] * x[2], b = P[3] * x[0] + P[4] * x[1] + P[5] * x[2], z = P[6] * x[0] + P[7] * x[1] + P[8] * x[2];
  if (z < -0.9995) return 0;
  o[0] = cx + (R * a) / (1 + z); o[1] = cy - (R * b) / (1 + z); o[2] = R / (1 + z); o[3] = 1; return 1;
};

test('a copy\'s mesh follows the chart: wherever the copy stands, and whichever chart, the tile\'s points are within a pixel or so of where the chart has them', () => {
  const r = rnd(5), counts = {};
  let worstAll = 0, laid = 0, sum = 0;
  for (const [name, mk, kind] of [['Poincaré', poincare, 'H'], ['Klein', klein, 'H'], ['globe', globe, 'S'], ['stereographic', stereo, 'S']]) {
    for (const far of kind === 'H' ? [0.08, 0.15, 0.4, 0.9, 1.6] : [0.1, 0.2, 0.5, 1]) {
      const q = kind === 'H' ? fixPoint('H', [0.3, -0.2, 0]) : fixPoint('S', [0.2, 0.1, 1]);
      const ch = tileChart(kind, q, far, 512), tpl = tileTemplates(ch), put = mk(400, 700, 450), list = createTileList();
      for (let k = 0; k < 120; k++) {
        // (a copy: the piece carried some way off and turned; every tenth one stands at the chart's own middle)
        const p = k % 10 === 0 ? fixPoint(kind, [0, 0, 1]) : kind === 'H' ? fixPoint('H', [4 * (r() - 0.5), 4 * (r() - 0.5), 0]) : fixPoint('S', [r() - 0.5, r() - 0.5, 0.05 + r()]);
        const e1 = turned(kind, p, someDir(kind, p), 2 * Math.PI * r()), e2 = turned(kind, p, e1, Math.PI / 2);
        const PM = mul3([e1[0], e2[0], p[0], e1[1], e2[1], p[1], e1[2], e2[2], p[2]], ch.into);
        const from = { ni: list.ni }, info = {}, said = layTile(list, put, PM, tpl, 0, 1, Infinity, info);
        counts[said] = (counts[said] || 0) + 1;
        if (said !== 'laid') continue;
        laid++;
        const w = worstFit(list, from, put, PM, ch, 100 + k);
        worstAll = Math.max(worstAll, w); sum += w;
        assert.ok(w < 1.3, `${name}, a piece reaching ${far}, copy ${k}: ${info.n} rings for a reach of ${info.r.toFixed(0)} px, and the mesh is ${w.toFixed(2)} px off`);
      }
    }
  }
  assert.ok(laid > 1500, `${laid} copies laid (${JSON.stringify(counts)}), the worst ${worstAll.toFixed(2)} px off`);
  assert.ok(sum / laid < 0.4, `${(sum / laid).toFixed(3)} px off on average`);
  void TILE_RIM_FIT_PX; void TILE_FIT_PX;
});

test('a copy at the middle of a chart that bends it the same to either side is not taken for flat', () => {
  // (the globe's middle: the two ends of a line through the copy say nothing of the bend. Until this was tried
  // half-way out, a piece reaching half a radian was laid as a flat square, 5 px off between its middle and its rim)
  for (const [name, mk, kind, far] of [['globe', globe, 'S', 0.5], ['Klein', klein, 'H', 0.9]]) {
    const q = [0, 0, 1], ch = tileChart(kind, q, far, 512), tpl = tileTemplates(ch), put = mk(400, 700, 450), list = createTileList(), info = {};
    assert.equal(layTile(list, put, ch.into, tpl, 0, 1, Infinity, info), 'laid');
    assert.ok(info.n >= 2, `${name}: ${info.n} rings`);
    const w = worstFit(list, { ni: 0 }, put, ch.into, ch, 3);
    assert.ok(w < 1, `${name}: ${w.toFixed(2)} px off`);
  }
});

test('a copy the chart shows nothing of is hidden, one a limb runs through is odd, one too large is large: and none of them is in the list', () => {
  const kind = 'S', q = [0, 0, 1], ch = tileChart(kind, q, 0.3, 256), tpl = tileTemplates(ch), put = globe(300, 400, 400), list = createTileList();
  const turnY = (a) => [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)];
  assert.equal(layTile(list, put, mul3(turnY(Math.PI), ch.into), tpl, 0, 1), 'hidden');
  assert.equal(layTile(list, put, mul3(turnY(Math.PI / 2), ch.into), tpl, 0, 1), 'odd');
  assert.equal(layTile(list, put, ch.into, tpl, 0, 1, 20), 'large');
  assert.equal(list.nv, 0); assert.equal(list.ni, 0); assert.equal(list.copies, 0);
  assert.equal(layTile(list, put, ch.into, tpl, 3, 0.5), 'laid');
  assert.equal(list.copies, 1);
  assert.ok(list.nv >= 4 && list.ni >= 6);
  for (let i = 0; i < list.nv; i++) { assert.equal(list.verts[6 * i + 4], 3); assert.equal(list.verts[6 * i + 5], 0.5); }
  // (a copy no mesh follows: a disc 100 000 px wide, the copy at its middle and as wide as it)
  const chH = tileChart('H', [0, 0, 1], 2, 256), tplH = tileTemplates(chH), before = [list.nv, list.ni, list.copies];
  assert.equal(layTile(list, klein(1e5, 0, 0), chH.into, tplH, 0, 1), 'bent');
  assert.deepEqual([list.nv, list.ni, list.copies], before);
});

test('a flat copy is the tile\'s square, laid by the chart\'s own slope: turned, mirrored, of any size', () => {
  const ch = tileChart('E', [2, -1, 1], 0.5, 256), tpl = tileTemplates(ch), list = createTileList();
  const flat = (P, x, o) => { const a = P[0] * x[0] + P[1] * x[1] + P[2] * x[2], b = P[3] * x[0] + P[4] * x[1] + P[5] * x[2]; o[0] = 300 + 40 * a; o[1] = 200 - 40 * b; o[2] = 40; o[3] = 1; return 1; };
  // (the copy: a mirror and a turn and a slide)
  const c = Math.cos(0.7), s = Math.sin(0.7), M = [c, s, 3, s, -c, 1, 0, 0, 1];
  assert.equal(layTile(list, flat, mul3(M, ch.into), tpl, 0, 1), 'laid');
  assert.equal(list.nv, 4);
  const o = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) {
    const u = 2 * list.verts[6 * i + 2] - 1, v = 2 * list.verts[6 * i + 3] - 1;
    flat(mul3(M, ch.into), ch.at(u, v), o);
    assert.ok(Math.abs(list.verts[6 * i] - o[0]) < 1e-3 && Math.abs(list.verts[6 * i + 1] - o[1]) < 1e-3, `corner ${i}`);
  }
  void invIso; void apply3;
});

test('how wide a tile\'s picture is made: a little finer than the largest copy needs, in steps, and never wider than the most', () => {
  let last = 0;
  for (let r = 4; r < 900; r *= 1.07) {
    const c = tileCell(r, 2, 2048);
    assert.ok(c >= last, `at a reach of ${r}`);
    assert.ok(c <= 2048);
    if (2 * r * 2 * 1.25 <= 2048 && 2 * r * 2 * 1.25 >= 48) assert.ok(c >= 2 * r * 2 * 1.25 - 1 && c <= 2 * r * 2 * 1.25 * 1.26 + 1, `a reach of ${r.toFixed(1)} px gets ${c} px`);
    last = c;
  }
  assert.equal(tileCell(1000, 2, 1024), 1024);
  // (stepped: a zoom of a tenth does not always make another size)
  const sizes = new Set();
  for (let r = 100; r < 200; r += 1) sizes.add(tileCell(r, 2, 4096));
  assert.ok(sizes.size <= 5, `${sizes.size} sizes between 100 and 200 px`);
});

// ---- where a copy is cut, and whose ink a tile holds ---------------------------------------------------------------
// The surfaces whose piece one tile holds, with the tile's own geometry.
function tiled(sig) {
  const L = lay(sig), set = L.set, kind = set.kind;
  const rim = pieceRim(set, 3, 240), far = reachOfPoints(kind, set.q, rim), chart = tileChart(kind, set.q, far, 512);
  return { sig, set, kind, rim, far, chart, walls: chart.ok ? tileWalls(set, chart) : null };
}

test('a tile\'s walls are the piece\'s: a place of the tile is inside them where its point is in the piece, and as far from them as the point is from the walls', () => {
  let tried = 0, near = 0, sides = 0;
  for (const sig of SURFACES) {
    const T = tiled(sig);
    if (!T.chart.ok) continue;
    assert.ok(T.walls && T.walls.length === 4 * T.set.walls.length, `${sig}: a wall of the tile for each of the piece's ${T.set.walls.length}`);
    const r = rnd(17), o = [0, 0, 0, 0];
    for (let i = 0; i < 4000; i++) {
      const u = 2 * r() - 1, v = 2 * r() - 1;
      if (u * u + v * v > 0.98) continue;
      const x = T.chart.at(u, v), room = roomAt(T.kind, T.set.p0, T.set.walls, x), got = tileRoom(T.walls, u, v);
      tried++;
      if (Math.abs(room) < 1e-6) continue;
      assert.equal(got > 0, room > 0, `${sig}: at ${u.toFixed(3)}, ${v.toFixed(3)} the point is ${room.toFixed(5)} inside the piece and the tile says ${got.toFixed(5)}`);
      sides++;
      // (close to a wall the two are one length, the tile's in its own measure: the chart shows a length there o[2] px long, and half the tile's side is 1)
      if (Math.abs(room) < 0.03 && T.chart.put(T.chart.into, x, o)) {
        const asLength = (got * T.chart.half) / o[2];
        assert.ok(Math.abs(asLength - room) < 0.12 * Math.abs(room) + 2e-4, `${sig}: ${room.toFixed(5)} from the wall, and the tile says ${asLength.toFixed(5)}`);
        near++;
      }
    }
  }
  assert.ok(tried > 20000 && sides > 20000 && near > 1500, `${tried} places, ${near} of them close to a wall`);
});

test('a piece of more walls than the chip is handed has no tile', () => {
  const T = tiled('*532'), many = { ...T.set, walls: Array.from({ length: TILE_WALLS_MOST + 1 }, (_, i) => T.set.walls[i % T.set.walls.length]) };
  assert.equal(tileWalls(many, T.chart), null);
});

test('a tile holds the ink of every copy that comes within its margin of the piece: the piece\'s own first, each copy across a wall, and none that a finer look finds was left out', () => {
  let checked = 0, held = 0;
  for (const sig of SURFACES) {
    const T = tiled(sig);
    if (!T.chart.ok) continue;
    const { set, kind, chart } = T, coarse = pieceRim(set, 3, 72), o = [0, 0, 0, 0];
    for (const spill of [0, 0.02, 0.08]) {
      const nb = tileNeighbours(set, chart, coarse, spill);
      assert.ok(!nb.cut, `${sig}: the walk was not cut short`);
      assert.ok(dist(kind, nb[0].p, set.q) < 1e-9 && nb[0].vi === 0, `${sig}: the piece's own copy is first`);
      const has = (p) => nb.some((c) => dist(kind, c.p, p) < 1e-6);
      for (const wl of set.walls) assert.ok(has(fixPoint(kind, apply3(wl.g, set.q))), `${sig}: the copy across a wall is held`);
      // (every copy near enough to matter, by a walk of its own, asked against the fine rim)
      const reach = 2 * T.far + 1;
      const all = clockCopies(set, (M, p) => (dist(kind, set.q, p) < 1e-9 ? 2 : dist(kind, set.q, p) < reach ? 1 / (1 + dist(kind, set.q, p)) : 0), null, 4000);
      for (const c of all) {
        const G = invIso(kind, c.M);
        let wanted = false;
        for (let j = 0; j < T.rim.length / 3 && !wanted; j++) {
          const x = at3(T.rim, j), s = chart.put(chart.into, x, o) ? o[2] : chart.k;
          wanted = roomAt(kind, set.p0, set.walls, fixPoint(kind, apply3(G, x))) > -((TILE_MARGIN * chart.cell) / s + spill);
        }
        if (wanted) { assert.ok(has(c.p), `${sig}, ink ${spill} beyond its piece: a copy ${dist(kind, set.q, c.p).toFixed(3)} off reaches into the tile and is not held`); held++; }
        checked++;
      }
      assert.ok(nb.length <= all.length && nb.length < 200, `${sig}: ${nb.length} copies held of ${all.length} near`);
    }
  }
  assert.ok(checked > 1500 && held > 400, `${checked} copies asked, ${held} of them wanted`);
});

test('the tiles\' pictures together stay within what they may hold, however many values there are', () => {
  assert.equal(tileCellFor(1), 2048);
  assert.equal(tileCellFor(2), 1408);
  let before = Infinity;
  for (const n of [1, 2, 3, 4, 6, 8, 12, 24, 48, 120, 240, 2000]) {
    const cell = tileCellFor(n);
    assert.ok(cell % 64 === 0 && cell >= 128 && cell <= 2048, `${n} values: ${cell}`);
    assert.ok(cell <= before, `${n} values: no finer than for fewer`);
    if (cell > 128) assert.ok(n * cell * cell <= TILE_TEXELS, `${n} values of ${cell}: ${n * cell * cell} pixels`);
    before = cell;
  }
});

// ---- the one formula ---------------------------------------------------------------------------------------------
const halfPlane = (R, cx, cy) => (P, x, o) => {
  // (the upper half-plane from Poincaré's disc, by the map that takes the disc's top to the point at infinity)
  const a = P[0] * x[0] + P[1] * x[1] + P[2] * x[2], b = P[3] * x[0] + P[4] * x[1] + P[5] * x[2], z = Math.sqrt(1 + a * a + b * b), u = a / (1 + z), v = b / (1 + z);
  const den = u * u + (1 - v) * (1 - v);
  if (!(den > 1e-9)) return 0;
  const X = (2 * u) / den, Y = (1 - u * u - v * v) / den;
  o[0] = cx + R * X; o[1] = cy - R * Y; o[2] = (R * 2) / (den * (1 + z)); o[3] = 1;
  return 1;
};

test('where the chart keeps angles a copy is laid by one formula, and the mesh is the one the chart\'s own answers give; where it does not, the chart is asked', () => {
  const r = rnd(31);
  let by = 0, asked = 0;
  for (const [name, mk, kind, wants] of [['Poincaré', poincare, 'H', true], ['the half-plane', halfPlane, 'H', true], ['stereographic', stereo, 'S', true], ['Klein', klein, 'H', false], ['the globe', globe, 'S', false]]) {
    for (const far of kind === 'H' ? [0.15, 0.5, 1.2] : [0.2, 0.6]) {
      const q = kind === 'H' ? fixPoint('H', [0.3, -0.2, 0]) : fixPoint('S', [0.2, 0.1, 1]);
      const ch = tileChart(kind, q, far, 512), tpl = tileTemplates(ch), put = mk(400, 700, 450), one = createTileList(), all = createTileList();
      for (let k = 0; k < 150; k++) {
        const p = kind === 'H' ? fixPoint('H', [5 * (r() - 0.5), 5 * (r() - 0.5), 0]) : fixPoint('S', [r() - 0.5, r() - 0.5, 0.05 + r()]);
        const e1 = turned(kind, p, someDir(kind, p), 2 * Math.PI * r()), e2 = turned(kind, p, e1, (k % 2 ? -1 : 1) * Math.PI / 2);
        const PM = mul3([e1[0], e2[0], p[0], e1[1], e2[1], p[1], e1[2], e2[2], p[2]], ch.into);
        const i1 = {}, i2 = {}, f1 = one.nv, f2 = all.nv;
        const s1 = layTile(one, put, PM, tpl, 0, 1, Infinity, i1), s2 = layTile(all, put, PM, tpl, 0, 1, Infinity, i2, true);
        assert.ok(i2.formula !== true, 'asked plainly, the chart is asked');
        if (s2 !== 'laid' || i2.n === 0) continue;
        if (!wants) { assert.equal(i1.formula, false, `${name}: no formula carries a copy`); asked++; continue; }
        // (a copy that holds the place the chart sends infinitely far off is asked point by point, and may be laid or not)
        if (!i1.formula) { asked++; continue; }
        assert.equal(s1, 'laid', `${name}: a copy the chart's answers lay is laid`);
        assert.equal(i1.n, i2.n, `${name}: the same mesh, ${i1.n} rings and ${i2.n}`);
        for (let j = 0; j < one.nv - f1; j++) {
          const d = Math.hypot(one.verts[6 * (f1 + j)] - all.verts[6 * (f2 + j)], one.verts[6 * (f1 + j) + 1] - all.verts[6 * (f2 + j) + 1]);
          assert.ok(d < 0.02, `${name}, a copy reaching ${i1.r.toFixed(0)} px: point ${j} of its mesh is ${d.toFixed(4)} px from where the chart has it`);
          assert.equal(one.verts[6 * (f1 + j) + 2], all.verts[6 * (f2 + j) + 2]);
          assert.equal(one.verts[6 * (f1 + j) + 3], all.verts[6 * (f2 + j) + 3]);
        }
        by++;
      }
    }
  }
  assert.ok(by > 800 && asked > 300, `${by} copies laid by the formula, ${asked} by asking`);
});
