// The sheet of a turning Riemann sphere (src/riemann-sheet.js): the turn that carries a point of the screen's sphere to
// where the same spot of the picture stands in the sheet, the sheet's map (the screen's own, a texel to a pixel), which
// moments it holds, the count of its moments, and the two passes of a long exposure.
// His note of Mon 14 Dec 2026, 09:36, at the iPad on the Jets of ∗× in Riemann's sphere: "the scrolling is quite slow".
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  planeStood, sheetMargin, sheetZMin, sheetSpanUp, sheetReach, sheetSeen, sheetLayout, sheetUv, sheetHolds, sheetNodes, sheetNodeWeight, sheetSpanWeights,
  sheetShutterTaps, sheetSoftEndOff,
  SHEET_MAX_TURN, SHEET_MARGIN_PX, SHEET_MIN_RADIUS_PX, SHEET_TWO_PASSES_FROM, SHEET_STRIDE_MAX, SHEET_NODES_MAX, SHEET_READS_MAX,
} from '../src/riemann-sheet.js';
import { turnFrom, turnWay } from '../src/ball-near.js';
// (the one pass's moments for a frame, by device and level: what the sheet's count is set beside)
import { chartShutterTaps } from '../src/plan-fluid-render.js';
import { exposureShare } from '../src/exposure.js';
import { DEVICES } from '../tools/lib/devices.mjs';

const mulv = (M, p) => [M[0] * p[0] + M[3] * p[1] + M[6] * p[2], M[1] * p[0] + M[4] * p[1] + M[7] * p[2], M[2] * p[0] + M[5] * p[1] + M[8] * p[2]];
const mul = (A, B) => { const o = new Array(9); for (let c = 0; c < 3; c++) { const v = mulv(A, [B[c * 3], B[c * 3 + 1], B[c * 3 + 2]]); o[c * 3] = v[0]; o[c * 3 + 1] = v[1]; o[c * 3 + 2] = v[2]; } return o; };
const tr = (M) => [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]];
const unit = (v) => { const n = Math.hypot(...v); return v.map((x) => x / n); };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** A turn by the angle about a unit vector, column by column. */
const turnAbout = ([x, y, z], a) => { const c = Math.cos(a), s = Math.sin(a), t = 1 - c; return [c + t * x * x, t * x * y + s * z, t * x * z - s * y, t * x * y - s * z, c + t * y * y, t * y * z + s * x, t * x * z + s * y, t * y * z - s * x, c + t * z * z]; };
/** The layout with its places told from the ball's middle, in its radii: a point of the unit sphere is one of them. */
const byUnit = (wPx, hPx, cx, cy, rx, ry, reach, grow, tw, th, L) => sheetLayout(wPx, hPx, cx, cy, rx, ry, reach, grow, tw, th, [cx, cy, rx, ry], L);
const AXES = [[1, 0, 0], [0, 1, 0], [0, 0, 1], unit([1, 2, 3]), unit([-2, 1, 0.5]), unit([0.3, -0.4, -1])];
const ANGLES = [1e-5, 0.003, 0.05, 0.4, 1.0, 2.5];
// (the screen's sphere, front and rim, and the points a moment can have come from behind the rim)
const POINTS = [[0, 0, 1], unit([0.3, 0.2, 0.9]), unit([-0.7, 0.1, 0.4]), unit([0.6, -0.79, 0.05]), unit([0.99, 0, 0.01]), unit([0.2, -0.9, -0.3])];

test('the step\'s turn as the reader goes by it: the spot that stood at p a frame ago stands in the sheet at D p, and part of the way by the same part of the turn', () => {
  for (const kView of AXES) for (const k of AXES) for (const a of ANGLES) {
    // the view now, any turn; the view a frame ago: the same after a turn of the screen's sphere about k by a
    const now = turnAbout(kView, 0.7), was = mul(now, turnAbout(k, a)), turn = turnFrom(was, now);
    assert.ok(Math.abs(Math.hypot(...turn) - a) < 1e-9 && dist(turn, k.map((x) => a * x)) < 1e-9, `the turn ${a} about ${k}: ${turn}`);
    for (const p of POINTS) for (const t of [0.25, 0.5, 1, 1.5]) {
      const way = turnWay(turn, t, 500), went = mulv(way, p), inSheet = mulv(tr(now), mulv(mul(now, turnAbout(k, a * t)), p));
      assert.ok(dist(p.map((x, i) => x + went[i] / 500), inSheet) < 1e-9);
    }
  }
  const same = turnAbout(AXES[3], 0.7);
  assert.deepEqual(turnFrom(same, same), [0, 0, 0], 'no turn');
});

// (his screens, as the fluid draws on them: the picture's size in its pixels, and the sphere at the chart's own radius)
const SCREENS = DEVICES.map((d) => {
  const dpr = d.dpr || d.deviceScaleFactor || 1, w = d.width || d.viewport?.width, h = d.height || d.viewport?.height;
  return { id: d.id, wPx: Math.round(w * dpr), hPx: Math.round(h * dpr), dpr, w, h };
});
const newL = () => ({ ox: 0, oy: 0, x0: 0, y0: 0, w: 0, h: 0, ax0: 0, ay0: 0, aw: 0, ah: 0, cu: 0, cv: 0, ku: 0, kv: 0, ulo: 0, vlo: 0, uhi: 0, vhi: 0, aulo: 0, avlo: 0, auhi: 0, avhi: 0 });

test('the sheet\'s margin at his screens (half its texture\'s room each way): an eighth of the longer side in sixteens, 256 at the most, and the sheet fits a card\'s texture', () => {
  for (const d of SCREENS) {
    assert.ok(d.wPx > 0 && d.hPx > 0, `the device ${d.id} has a size`);
    for (const scale of [1, 0.75, 0.5]) {
      const w = Math.round(d.wPx * scale), h = Math.round(d.hPx * scale), m = sheetMargin(w, h, 4096);
      assert.ok(m % 16 === 0 && m >= 16 && m <= SHEET_MARGIN_PX, `${d.id} at ${scale}: ${m}`);
      assert.ok(m >= Math.min(SHEET_MARGIN_PX, Math.max(w, h) / 8) || Math.max(w, h) + 2 * m > 4096 - 32, `${d.id}: an eighth of the longer side`);
      assert.ok(w + 2 * m <= 4096 && h + 2 * m <= 4096, `${d.id} at ${scale}: ${w + 2 * m} by ${h + 2 * m}`);
    }
  }
  assert.equal(sheetMargin(2064, 2752), 256);
  assert.equal(sheetMargin(800, 600), 112);
  assert.equal(sheetMargin(3900, 2000, 4096), 96, 'no more than the card\'s largest texture leaves room for');
  assert.equal(sheetMargin(4090, 2000, 4096), 0, 'and none where there is no room: such a picture has no sheet');
});

test('the sheet\'s map: a pixel\'s own spot is its own texel; the texture\'s room goes to the sides the frame reaches to; the reader is handed what the frame painted', () => {
  const L = newL(), o2 = [0, 0];
  for (const d of SCREENS) for (const zoom of [0.6, 1, 1.506, 3]) for (const off of [[0, 0], [0.21, -0.13]]) {
    const { wPx, hPx } = d, r = 0.44 * Math.min(wPx, hPx) * zoom, ry = r * 1.0004, cx = wPx * (0.5 + off[0]), cy = hPx * (0.5 + off[1]);
    const m = sheetMargin(wPx, hPx), tw = wPx + 2 * m + 64, th = hPx + 2 * m, roomX = tw - wPx, roomY = th - hPx;
    for (const reach of [[0, 0, 0, 0], [3.2, 0, 40, 0.5], [0, 255, 0, 256], [0, 2 * m - 30, 0, 0], [900, 20, 900, 0], [NaN, 0, 0, 0]]) for (const grow of [0, 7.3, 40, 9000]) {
      assert.equal(byUnit(wPx, hPx, cx, cy, r, ry, reach, grow, tw, th, L), L);
      const g = Math.ceil(grow), want = reach.map((v) => (Number.isFinite(v) ? Math.ceil(v) + 2 : Infinity));
      for (const k of ['ox', 'oy', 'x0', 'y0', 'w', 'h', 'ax0', 'ay0', 'aw', 'ah']) assert.ok(Number.isInteger(L[k]), `${k} is a whole texel`);
      // where the picture's corner lies in the texture: the room, by what the sides want (the frame's reach there, two
      // texels for the reader's two-by-two, and what a short exposure reaches): both have it where there is enough,
      // and where there is not they share the room as they want it
      assert.ok(L.ox >= 0 && L.oy >= 0 && L.ox <= roomX && L.oy <= roomY);
      for (const [o, room, a, b] of [[L.ox, roomX, want[0], want[1]], [L.oy, roomY, want[2], want[3]]]) {
        const wa = Math.min(room, a + g), wb = Math.min(room, b + g);
        if (wa + wb <= room) assert.ok(o >= wa && room - o >= wb, `${d.id}: both sides have what they want (${o} of ${room} for ${wa} and ${wb})`);
        else assert.ok(Math.abs(o - (room * wa) / (wa + wb)) <= 0.5, `${d.id}: the room is shared as the sides want it (${o} of ${room} for ${wa} and ${wb})`);
      }
      // the second sheet's box (the short exposures of two passes): the picture and as far past each side as the
      // frame reaches there (two texels to spare), no further than the room there less what the first sheet is read
      // past it, and no further than a pixel past the sphere
      const has = [L.ox, roomX - L.ox, L.oy, roomY - L.oy], past = want.map((v, i) => Math.max(0, Math.min(has[i] - g, v)));
      const xLo = Math.floor(cx - r) - 1, xHi = Math.ceil(cx + r) + 1, yLo = Math.floor(cy - ry) - 1, yHi = Math.ceil(cy + ry) + 1;
      assert.ok(L.aw >= 2 && L.ah >= 2 && L.w >= L.aw && L.h >= L.ah);
      assert.equal(L.ax0 - L.ox, Math.max(-past[0], xLo) + 0);
      assert.equal(L.ax0 + L.aw - L.ox, Math.min(wPx + past[1], xHi));
      assert.equal(L.ay0 - L.oy, Math.max(-past[2], yLo) + 0);
      assert.equal(L.ay0 + L.ah - L.oy, Math.min(hPx + past[3], yHi));
      // the first sheet's box: the second's and what a short exposure reaches past it, on every side the sphere goes
      // on, and in the texture
      assert.equal(L.x0, Math.max(L.ax0 - g, L.ox + xLo, 0));
      assert.equal(L.x0 + L.w, Math.min(L.ax0 + L.aw + g, L.ox + xHi, tw));
      assert.equal(L.y0, Math.max(L.ay0 - g, L.oy + yLo, 0));
      assert.equal(L.y0 + L.h, Math.min(L.ay0 + L.ah + g, L.oy + yHi, th));
      assert.ok(L.x0 >= 0 && L.y0 >= 0 && L.x0 + L.w <= tw && L.y0 + L.h <= th && L.ax0 >= L.x0 && L.ay0 >= L.y0, `${d.id}: the boxes are in the texture`);
      if (grow === 0) assert.deepEqual([L.x0, L.y0, L.w, L.h, L.ulo, L.vlo, L.uhi, L.vhi], [L.ax0, L.ay0, L.aw, L.ah, L.aulo, L.avlo, L.auhi, L.avhi], 'one pass: one box');
      // a pixel of the picture that shows the sphere: its spot stands at its own texel's middle
      for (const [i, j] of [[0, 0], [wPx - 1, hPx - 1], [Math.floor(cx), Math.floor(cy)], [Math.floor(cx + 0.6 * r), Math.floor(cy - 0.3 * r)], [3, hPx - 5]]) {
        if (i < 0 || j < 0 || i >= wPx || j >= hPx) continue;
        const px = (i + 0.5 - cx) / r, py = (j + 0.5 - cy) / ry, z2 = 1 - px * px - py * py;
        if (!(z2 > 0)) continue;
        const [u, v] = sheetUv([px, py, Math.sqrt(z2)], L, o2);
        assert.ok(Math.abs(u * tw - (i + 0.5 + L.ox)) < 1e-6 && Math.abs(v * th - (j + 0.5 + L.oy)) < 1e-6, `${d.id}: pixel ${i}, ${j} at texel ${u * tw - L.ox}, ${v * th - L.oy}`);
        // and the reader takes it from the sheet where it is high enough over the rim
        assert.equal(sheetHolds([px, py, Math.sqrt(z2)], L, sheetZMin(r)), Math.sqrt(z2) >= sheetZMin(r));
      }
      // what a read may come from: half a texel inside the box, so that the reader's two-by-two stays in it
      assert.ok(Math.abs(L.ulo * tw - (L.x0 + 0.5)) < 1e-9 && Math.abs(L.uhi * tw - (L.x0 + L.w - 0.5)) < 1e-9);
      assert.ok(Math.abs(L.vlo * th - (L.y0 + 0.5)) < 1e-9 && Math.abs(L.vhi * th - (L.y0 + L.h - 0.5)) < 1e-9);
      assert.ok(Math.abs(L.aulo * tw - (L.ax0 + 0.5)) < 1e-9 && Math.abs(L.auhi * tw - (L.ax0 + L.aw - 0.5)) < 1e-9);
      assert.ok(Math.abs(L.avlo * th - (L.ay0 + 0.5)) < 1e-9 && Math.abs(L.avhi * th - (L.ay0 + L.ah - 0.5)) < 1e-9);
    }
  }
  // his iPad's picture and a drag from the right that reaches 400 px: the whole reach is in the sheet, where a margin
  // of 256 on each side would have held 256 of it
  assert.ok(byUnit(2237, 1453, 1118, 726, 3000, 3000, [0, 400, 0, 0], 0, 2237 + 512, 1453 + 512, L));
  assert.ok(L.ox === 56 && L.oy === 256 && L.x0 === 54 && L.x0 + L.w === 56 + 2237 + 402, `${L.ox} ${L.oy} ${L.x0} ${L.w}`);
  const ten = [10, 10, 10, 10];
  assert.equal(byUnit(1000, 800, 500, 400, 300, 300, ten, 0, 999, 1056, L), null, 'a texture smaller than the picture');
  assert.equal(byUnit(1000, 800, -900, 400, 300, 300, ten, 0, 1256, 1056, L), null, 'a sphere off the picture has nothing to paint');
  assert.equal(byUnit(1000, 800, 500, 400, 0, 300, ten, 0, 1256, 1056, L), null);
});

test('the sheet\'s map from the ball\'s own anchor, in CSS px: the same texel for the same place, and one for one beside a ball of a million million px', () => {
  const L = newL(), M = newL(), o1 = [0, 0], o2 = [0, 0], wPx = 2237, hPx = 1453, k = 2, tw = wPx + 512, th = hPx + 512, ten = [10, 10, 10, 10];
  for (const [cx, cy, r] of [[1118, 726, 3000], [-4000, 900, 6000]]) {
    byUnit(wPx, hPx, cx, cy, r, r, ten, 0, tw, th, L); sheetLayout(wPx, hPx, cx, cy, r, r, ten, 0, tw, th, [1100, 700, k, k], M);
    for (const [x, y] of [[3.5, 7.5], [2000.5, 1000.5]]) { sheetUv([(x - cx) / r, (y - cy) / r], L, o1); sheetUv([(x - 1100) / k, (y - 700) / k], M, o2); assert.ok(Math.abs(o1[0] - o2[0]) * tw < 1e-6 && Math.abs(o1[1] - o2[1]) * th < 1e-6, `${o1} and ${o2}`); }
  }
  const r = 1e12, cx = 1118 - 0.6 * r, cy = 726 + 0.3 * r;
  assert.ok(sheetLayout(wPx, hPx, cx, cy, r, r, ten, 0, tw, th, [1100, 700, k, k], M));
  sheetUv([(2000.5 - 1100) / k, (1000.5 - 700) / k], M, o2);
  assert.ok(Math.abs(o2[0] * tw - (2000.5 + M.ox)) < 1e-6 && Math.abs(o2[1] * th - (1000.5 + M.oy)) < 1e-6 && M.w === wPx + 24 && M.h === hPx + 24, `${o2} ${M.w} ${M.h}`);
});

test('every moment of a pixel of the picture is in the sheet or is painted by the reader: in it where it is over the rim and the frame\'s reach is within the room', () => {
  const L = newL();
  let read = 0, painted = 0;
  for (const d of SCREENS) for (const zoom of [0.6, 1.506]) for (const k of AXES) for (const turn of [0.004, 0.05, 0.2, SHEET_MAX_TURN]) for (const whole of [true, false]) {
    const { wPx, hPx } = d, r = 0.44 * Math.min(wPx, hPx) * zoom, cx = wPx / 2, cy = hPx / 2, m = sheetMargin(wPx, hPx), zMin = sheetZMin(r);
    // (by the whole of the half that shows, and by the part of it that the picture has)
    const reach = whole ? sheetReach(k, turn, r, r, [0, 0, 0, 0]) : sheetReach(k, turn, r, r, [0, 0, 0, 0], sheetSeen(cx, cy, r, wPx, hPx, new Array(6)));
    assert.ok(reach.every((v) => v >= 0 && v <= 2 * turn * r), 'a reach is a length, and under twice the way the sphere\'s middle goes');
    assert.ok(byUnit(wPx, hPx, cx, cy, r, r, reach, 0, wPx + 2 * m, hPx + 2 * m, L));
    const fits = Math.ceil(reach[0]) + Math.ceil(reach[1]) + 4 <= 2 * m && Math.ceil(reach[2]) + Math.ceil(reach[3]) + 4 <= 2 * m;
    for (let a = 0; a < 7; a++) for (let b = 0; b < 7; b++) {
      const i = Math.min(wPx - 1, Math.floor((a / 6) * wPx)), j = Math.min(hPx - 1, Math.floor((b / 6) * hPx));
      const px = (i + 0.5 - cx) / r, py = (j + 0.5 - cy) / r, z2 = 1 - px * px - py * py;
      if (!(z2 > 0)) continue;
      const p = [px, py, Math.sqrt(z2)];
      for (const t of [0, 0.13, 0.5, 0.87, 1]) {
        const q = mulv(turnAbout(k, turn * t), p);
        // no moment stands further from its pixel, towards any side, than the frame's reach there
        const dx = (q[0] - p[0]) * r, dy = (q[1] - p[1]) * r;
        assert.ok(-dx <= reach[0] + 1e-6 && dx <= reach[1] + 1e-6 && -dy <= reach[2] + 1e-6 && dy <= reach[3] + 1e-6, `a moment ${dx.toFixed(2)}, ${dy.toFixed(2)} px off, a reach of ${reach.map((v) => v.toFixed(2))}`);
        const holds = sheetHolds(q, L, zMin);
        if (holds) read++; else painted++;
        if (q[2] >= zMin && fits) assert.ok(holds, `${d.id} zoom ${zoom}, a turn of ${turn}: a moment over the rim, of a reach within the room, is in the sheet`);
        if (q[2] < zMin) assert.ok(!holds, 'one behind the rim or near it is not');
        if (holds) {
          // the two-by-two of a read lies inside the painted box and inside the rim
          const u = (L.cu + q[0] * L.ku) * (wPx + 2 * m), v = (L.cv + q[1] * L.kv) * (hPx + 2 * m);
          assert.ok(u - 0.5 >= L.x0 && u + 0.5 <= L.x0 + L.w && v - 0.5 >= L.y0 && v + 0.5 <= L.y0 + L.h);
          assert.ok(Math.hypot(q[0], q[1]) * r + 1.5 < r, 'and inside the rim');
        }
      }
    }
  }
  assert.ok(read > 20 * painted && painted > 0, `${read} read from the sheet, ${painted} painted`);
});

test('a drag across reaches to one side, a spin to all four: the sheet is painted past the sides the picture comes from', () => {
  const o = [0, 0, 0, 0], r = 1000;
  // about the screen's upright: the spots that show go to the right (the eye's side of the sphere goes with the turn)
  sheetReach([0, 1, 0], 0.1, r, r, o);
  assert.ok(Math.abs(o[1] - r * (Math.sin(0.1) + 1 - Math.cos(0.1))) < 1e-9 && o[0] < 6 && o[2] < 6 && o[3] < 6, String(o));
  sheetReach([0, -1, 0], 0.1, r, r, o);
  assert.ok(o[0] > 99 && o[1] < 6 && o[2] < 6 && o[3] < 6, String(o));
  sheetReach([1, 0, 0], 0.1, r, r, o);
  assert.ok(o[2] > 99 && o[0] < 6 && o[1] < 6 && o[3] < 6, 'about the level, by the right hand: down');
  sheetReach([0, 0, 1], 0.1, r, 900, o);
  assert.ok(o[0] > 99 && o[1] > 99 && o[2] > 89 && o[3] > 89 && o[2] < o[0], 'a spin about the eye\'s line: every side, by each radius');
  assert.deepEqual(sheetReach([0, 1, 0], 0, r, r, o), [0, 0, 0, 0]);
  assert.deepEqual(sheetReach([0, 1, 0], NaN, r, r, o), [0, 0, 0, 0]);
  assert.deepEqual(sheetReach([0, 1, 0], 9, r, r, o), sheetReach([0, 1, 0], Math.PI / 2, r, r, [0, 0, 0, 0]), 'held at a quarter turn');
});

test('of a sphere far larger than the picture the reach is what the picture\'s own part of it goes: a turn about a finger by its way from that, and a drag to its one side wherever on the ball', () => {
  const w = 1400, h = 900, seen = new Array(6), o = [0, 0, 0, 0];
  for (const r of [4000, 1e6, 1e12]) for (const at of [unit([0.1, 0.2, 1]), unit([-0.8, 0.3, 0.4])]) {
    const cx = w / 2 - at[0] * r, cy = h / 2 + at[1] * r;                        // (the place `at` of the sphere stands in the picture's middle)
    sheetSeen(cx, cy, r, w, h, seen);
    assert.ok(seen[0] <= at[0] && at[0] <= seen[1] && seen[2] <= at[1] && at[1] <= seen[3] && seen[4] <= at[2] + 1e-9 && at[2] <= seen[5] + 1e-9, `${seen}`);
    // about that place by 0.05: at a corner 832 px off that is 42 px, whatever the ball's size (a ball seen slantwise goes farther along its one side)
    sheetReach(at, 0.05, r, r, o, seen);
    assert.ok(o.every((v) => v > 5 && v < 200), `about the middle, a radius of ${r}: ${o}`);
    // up the screen by 60 px
    const by = [-at[2], 0, at[0]], l = Math.hypot(...by), axis = by.map((v) => v / l);
    sheetReach(axis, 60 / r / l, r, r, o, seen);
    const bent = 1 + 60 * (1700 / r);                                             // (what of it is the ball's bend over the picture)
    assert.ok(o[3] > 59.5 && o[3] < 60 + bent && o[0] < 20 + bent && o[1] < 20 + bent && o[2] < bent, `a drag up, a radius of ${r}: ${o}`);
    for (let k = 0; k < 40; k++) {
      // (and no spot of the picture goes farther)
      const p2 = [((k * 0.37) % 1) * w, ((k * 0.61) % 1) * h], p = [(p2[0] - cx) / r, (cy - p2[1]) / r]; p.push(Math.sqrt(1 - p[0] ** 2 - p[1] ** 2)); if (!(p[2] >= 0)) continue;
      const goes = mulv(turnWay(at.map((v) => 0.05 * v), 1, r), p), far = sheetReach(at, 0.05, r, r, [0, 0, 0, 0], seen), slack = 1e-3;
      assert.ok(-goes[0] <= far[0] + slack && goes[0] <= far[1] + slack && -goes[1] <= far[2] + slack && goes[1] <= far[3] + slack, `${goes} in ${far}`);
    }
  }
});

test('how near the rim a moment is read from the sheet: where the way across the rim hides the wide texel, and never at the rim', () => {
  for (const r of [SHEET_MIN_RADIUS_PX, 120, 180, 400, 908, 1367, 2700, 6000]) {
    const z = sheetZMin(r);
    assert.ok(z >= 0.08 && z <= 0.3);
    const inside = r * (1 - Math.sqrt(1 - z * z));
    assert.ok(inside >= (r >= 180 ? 7.9 : 2.5), `a radius of ${r}: ${inside.toFixed(1)} px inside the rim`);
    if (r >= 180 && r <= 2500) {
      assert.ok(Math.abs(z - 4 / Math.sqrt(r)) < 1e-12);
      // a pixel at height Z that reads a moment at height z: the texel is Z/z pixels wide, the way across the rim this long
      for (const [wide, times] of [[1.25, 3.5], [2, 12], [4, 30]]) {
        const Z = wide * z;
        if (Z >= 1) continue;
        const way = r * (Math.sqrt(1 - z * z) - Math.sqrt(1 - Z * Z));
        assert.ok(way >= times * wide * 0.98, `a radius of ${r}, a texel ${wide} px wide: a way of ${way.toFixed(1)} px`);
      }
    }
  }
  assert.ok(sheetZMin(8000) === 0.08 && sheetZMin(1) === 0.3 && sheetZMin(NaN) === 0.3);
  // (by the rim of a sphere so large that nothing of the picture stands 0.08 high: 26 px inside of it, and the short exposures are laid 2 px farther out)
  for (const r of [2e4, 1e6, 1e9]) assert.ok(Math.abs(r * sheetZMin(r) ** 2 / (1 + Math.sqrt(1 - sheetZMin(r) ** 2)) - 25.95) < 0.1 && Math.abs(r * (sheetZMin(r) ** 2 - sheetSpanUp(r) ** 2) / 2 - 2) < 0.01, `${r}: ${sheetZMin(r)} ${sheetSpanUp(r)}`);
});

test('planeStood: the same view, or one set again to what it was; never one that moved', () => {
  const V = [1.25, -0.5, 3.75, 0.5, 1.25, -2.0];
  assert.ok(planeStood(V, V.slice()));
  assert.ok(planeStood(V, V.map((x) => x * (1 + 1e-13))));
  for (let i = 0; i < 6; i++) { const W = V.slice(); W[i] += 1e-5; assert.ok(!planeStood(V, W), `the ${i}th number moved`); }
  assert.ok(!planeStood(V, null) && !planeStood(null, V) && !planeStood(V, [NaN, 0, 0, 0, 0, 0]));
});

test('two passes: a short exposure the second sheet holds was laid whole, and every moment of it over the rim is in the first sheet', () => {
  const L = newL(), out = {};
  let held = 0, laidHere = 0, fromSheet = 0, painted = 0;
  for (const d of SCREENS) for (const zoom of [0.6, 1.506]) for (const k of AXES) for (const stepPx of [14, 40, 110]) {
    const { wPx, hPx } = d, r = 0.44 * Math.min(wPx, hPx) * zoom, cx = wPx / 2, cy = hPx / 2, m = sheetMargin(wPx, hPx), zMin = sheetZMin(r), tw = wPx + 2 * m, th = hPx + 2 * m;
    const plan = sheetShutterTaps(2 * stepPx, stepPx, 8, 72, out);
    assert.ok(plan.nodes > 0, `a step of ${stepPx} px with a whole soft end is laid in two passes`);
    const { n1, n, nodes } = plan, da = (stepPx / r) / (n * n1), whole = da * n1 * (nodes + 1);
    const reach = sheetReach(k, whole, r, r, [0, 0, 0, 0]);
    const grow = Math.max(...sheetReach(k, (n1 - 1) * da, r, r, [0, 0, 0, 0])) + 1;
    assert.ok(byUnit(wPx, hPx, cx, cy, r, r, reach, grow, tw, th, L));
    const rim = Math.sqrt(1 - sheetSpanUp(r) ** 2);
    assert.ok(rim < 1 && rim > Math.sqrt(1 - zMin * zMin), 'the short exposures are laid past where one is read, and inside the rim');
    for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) {
      const i = Math.min(wPx - 1, Math.floor((a / 5) * wPx)), j = Math.min(hPx - 1, Math.floor((b / 5) * hPx));
      const px = (i + 0.5 - cx) / r, py = (j + 0.5 - cy) / r, z2 = 1 - px * px - py * py;
      if (!(z2 > 0)) continue;
      const p = [px, py, Math.sqrt(z2)];
      for (const node of [1, Math.ceil(nodes / 2), nodes]) {
        const q = mulv(turnAbout(k, node * n1 * da), p);
        if (!sheetHolds(q, L, zMin, true)) { laidHere++; continue; }
        held++;
        // the four texels its read takes: in the second sheet's box, and laid (inside the rim the first pass lays to)
        const u = (L.cu + q[0] * L.ku) * tw, v = (L.cv + q[1] * L.kv) * th;
        assert.ok(u - 0.5 >= L.ax0 && u + 0.5 <= L.ax0 + L.aw && v - 0.5 >= L.ay0 && v + 0.5 <= L.ay0 + L.ah);
        for (const [tu, tv] of [[Math.floor(u - 0.5), Math.floor(v - 0.5)], [Math.floor(u - 0.5) + 1, Math.floor(v - 0.5) + 1]]) {
          const c = [(tu + 0.5 - L.ox - cx) / r, (tv + 0.5 - L.oy - cy) / r];
          assert.ok(Math.hypot(c[0], c[1]) < rim, `${d.id}: a texel a held short exposure is read from is laid`);
          // that texel's own short exposure: each moment over the rim is in the first sheet, never past its side
          const mid = [c[0], c[1], Math.sqrt(Math.max(0, 1 - c[0] * c[0] - c[1] * c[1]))];
          for (const at of [-(n1 - 1), -1, 0, 1, n1 - 1]) {
            const s = mulv(turnAbout(k, at * da), mid);
            if (s[2] >= zMin) { assert.ok(sheetHolds(s, L, zMin), `${d.id} zoom ${zoom}, a step of ${stepPx} px: a moment of a short exposure, over the rim, is in the first sheet`); fromSheet++; } else painted++;
          }
        }
      }
    }
  }
  assert.ok(held > 5 * laidHere && laidHere > 0 && fromSheet > 20 * painted, `${held} held, ${laidHere} laid by the second pass; ${fromSheet} moments from the sheet, ${painted} painted`);
});

test('two passes: the weights of the moments are a step\'s even box laid over the soft end\'s, so one frame\'s exposure and the next\'s tile', () => {
  for (const n1 of [2, 3, 7, 16]) for (const n of [1, 2, 3, 7, 10, 16]) for (const soft of [1, 0.6, 0.5, 1 / 3, 0.25, 0.1, 0.07]) {
    if (soft * n < 1 - 1e-9) continue;
    const nodes = sheetNodes(n, soft), w = sheetSpanWeights(n1, n, soft), per = n * n1, N = (nodes + 1) * n1;
    assert.equal(w.length, N + 1);
    assert.ok(w[0] === 0 && w[N] === 0, 'no moment at the pose itself or at the far end, and none outside the exposure');
    assert.ok(w.every((v) => v >= 0) && Math.abs(w.reduce((a, b) => a + b, 0) - 1) < 1e-12);
    assert.ok(nodes >= n && nodes <= 2 * n - 1 && sheetNodeWeight(nodes, n, soft) > 0 && Math.abs(sheetNodeWeight(nodes + 1, n, soft)) < 1e-12, 'the last stride that carries light');
    // the exposure is as long as the rule's, to within a stride
    assert.ok(N / per >= 1 + soft - 1e-9 && N / per < 1 + soft + 1 / n + 1e-9, `${N / per} steps for 1 + ${soft}`);
    // one frame's exposure and the next's, a step on: every moment between them gets the same light
    for (let m0 = 0; m0 < per; m0++) {
      let t = 0;
      for (let m = m0; m <= N; m += per) t += w[m];
      assert.ok(Math.abs(t * per - 1) < 1e-9, `n1 ${n1}, n ${n}, soft ${soft}: the moments a step apart from ${m0} sum to ${t * per} of an even share`);
    }
    // the light between the pose and x steps back, against the rule's (exposure.js): the rule's where the soft end is
    // a whole number of strides, and off by no more than the plan reckons where it is not (sheetSoftEndOff)
    let acc = 0, worst = 0;
    for (let m = 0; m <= N; m++) { acc += w[m]; worst = Math.max(worst, Math.abs(acc - 0.5 * w[m] - exposureShare(m / per, soft))); }
    assert.ok(worst <= sheetSoftEndOff(n, soft) + 0.5 / per + 1e-3, `n1 ${n1}, n ${n}, soft ${soft}: the share is off by ${worst}, reckoned ${sheetSoftEndOff(n, soft)}`);
  }
  assert.equal(sheetSoftEndOff(7, 1), 0);
  assert.equal(sheetSoftEndOff(10, 0.1), 0);
  assert.ok(Math.abs(sheetSoftEndOff(2, 0.6) - 1 / 30) < 1e-12 && sheetSoftEndOff(5, 0.37) < 0.01 && sheetSoftEndOff(4, 0.37) > 0.02);
  // a whole soft end is a tent: it climbs evenly to the step's end and falls as it climbed
  const tent = sheetSpanWeights(2, 3, 1);
  assert.equal(tent.length, 13);
  for (let m = 0; m <= 6; m++) assert.ok(Math.abs(tent[m] - m / 36) < 1e-12 && Math.abs(tent[12 - m] - tent[m]) < 1e-12);
  // the strides' weights by themselves: a step's worth of ones over the soft end
  assert.deepEqual(Array.from({ length: 9 }, (_, i) => +sheetNodeWeight(i + 1, 6, 0.6).toFixed(9)), [1, 2, 3, 3.6, 3.6, 3.6, 2.6, 1.6, 0.6]);
  for (const [n, soft] of [[6, 0.6], [7, 1], [10, 0.1], [5, 0.33]]) for (let j = 1; j <= n; j++) {
    let t = 0;
    for (let k = j; k <= sheetNodes(n, soft); k += n) t += sheetNodeWeight(k, n, soft);
    assert.ok(Math.abs(t - soft * n) < 1e-9, `the strides ${j}, ${j + n}, … weigh ${t}, not ${soft * n}`);
  }
  // a short exposure laid by a few of its moments (the second pass's sheetSpanFew): an even few, evenly over its two
  // strides from wherever the pixel begins, weigh the same in all (so no pixel's is brighter), stand as far to either
  // side of the middle, and the odd strides' stand midway between the even ones'
  for (const n1 of [2, 5, 7, 16]) for (const k of [2, 4, 6, 8]) for (const ph of [0, 0.123, 0.5, 0.999]) {
    const apart = (2 * n1) / k, at = (p) => Array.from({ length: k }, (_, i) => (i + p) * apart - n1), tent = (x) => 1 - Math.abs(x) / n1;
    const xs = at(ph), odd = at((ph + 0.5) % 1);
    assert.ok(xs.every((x) => x >= -n1 && x < n1) && Math.abs(xs.reduce((a, x) => a + tent(x), 0) - k / 2) < 1e-12, `n1 ${n1}, ${k} moments from ${ph}`);
    const all = [...xs, ...odd.map((x) => x + n1)].sort((a, b) => a - b), gaps = all.slice(1).map((x, i) => x - all[i]);
    assert.ok(gaps.every((gap) => Math.abs(gap - apart / 2) < 1e-9 || Math.abs(gap) < 1e-9 || Math.abs(gap - apart) < 1e-9), `the odd stride's moments stand between the even one's: ${gaps.map((x) => x.toFixed(2))}`);
    assert.ok(gaps.filter((gap) => Math.abs(gap - apart / 2) < 1e-9).length >= k - 1);
  }
});

test('the sheet\'s moments: one read each, twice the one pass\'s at the most, until two passes read a quarter less than their moments; then a stride and a step in strides, never coarser than the one pass', () => {
  const out = {}, one = { cTaps: 0, cNoJit: false };
  const DEVS = [{ isPhone: true, isTouch: true }, { isPhone: false, isTouch: true }, { isPhone: false, isTouch: false }];
  let twos = 0, ones = 0;
  for (const dev of DEVS) for (const nTaps of [1, 8, 16]) for (let step = 0; step <= 420; step += (step < 60 ? 0.5 : 7)) for (const soft of [0, 0.03, 0.1, 0.37, 0.5, 1]) {
    const s = { tapCap: 16, tierR: 0, displayFilterKnob: undefined, lowTierE: false, warm: false, nTaps, chartTravelPx: step * (1 + soft), stepPx: step };
    // (the one pass's moments for this frame are the plan's by device, 28 on a phone at the most and 72 elsewhere; the
    //  sheet's count asks nothing of the device, and is handed those)
    const folds = chartShutterTaps(dev, s, one).cTaps, cap = Math.min(SHEET_READS_MAX, 2 * folds), label = `${dev.isPhone ? 'a phone' : dev.isTouch ? 'a tablet' : 'a desktop'}, a step of ${step} px, soft ${soft}`;
    const r = sheetShutterTaps(s.chartTravelPx, step, nTaps, folds, out), want = Math.max(1, nTaps, Math.ceil(s.chartTravelPx / 1.35));
    const onePitch = s.chartTravelPx / folds;
    if (!r.nodes) {
      ones++;
      // one read a moment, counted by the whole exposure at 1.35 px: never fewer than the one pass folds, and twice
      // as many at the most (a read costs a card half a fold), 96 at the very most
      assert.ok(r.n1 === 0 && r.n === 0 && r.few === 0 && r.cTaps === Math.min(cap, want) && r.reads === r.cTaps, label);
      assert.ok(r.cTaps >= folds && r.cTaps <= 2 * folds && r.cTaps <= SHEET_READS_MAX, `${label}: ${r.cTaps} reads, the one pass ${folds} folds`);
      assert.equal(r.cNoJit, s.chartTravelPx / r.cTaps <= 1.8);
      continue;
    }
    twos++;
    const { n1, n, nodes, cTaps, reads } = r, pitch = step / (n * n1);
    assert.ok(soft > 0 && want >= SHEET_TWO_PASSES_FROM, 'two passes need a soft end and an exposure long enough');
    assert.ok(n1 >= 2 && n1 <= SHEET_STRIDE_MAX && n >= 1 && nodes === sheetNodes(n, soft) && nodes <= SHEET_NODES_MAX);
    assert.ok(soft * n >= 1 - 1e-9, 'the soft end is a stride long or longer');
    assert.ok(sheetSoftEndOff(n, soft) <= 0.01, `${label}, ${n} strides: the soft end's shape is off by ${sheetSoftEndOff(n, soft)}`);
    assert.equal(cTaps, (nodes + 1) * n1 - 1);
    assert.equal(reads, 2 * n1 - 1 + nodes);
    // a short exposure the second sheet does not hold: laid whole where all of them are no more than the one read's
    // most (or the few would be as many); else by an even few of its moments: in all as many as the one pass has for
    // the frame or more, and 124 a pixel at the most
    if (r.few === 0) assert.ok(nodes * (2 * n1 - 1) <= SHEET_READS_MAX || 2 * Math.ceil(36 / nodes) >= 2 * n1 - 1, `${nodes} short exposures of ${2 * n1 - 1} moments, laid whole`);
    else assert.ok(r.few % 2 === 0 && r.few >= 2 && r.few <= 8 && r.few < 2 * n1 - 1 && r.few * nodes >= folds && r.few * nodes <= 124, `few ${r.few} for ${nodes} of ${n1}, the one pass ${folds}`);
    // two passes read three quarters of what their moments would, or less, whatever the one read's most on the device
    assert.ok(reads <= 0.75 * want && reads <= 2 * SHEET_STRIDE_MAX - 1 + SHEET_NODES_MAX, `${label}: ${reads} reads for ${want} moments wanted`);
    // (its moments that weigh something: the exposure's two ends weigh nothing, so one fewer than the one pass at the same pitch)
    assert.ok(cTaps + 1 >= folds, `${label}: ${cTaps} moments, the one pass ${folds}`);
    // the moments stand 1.35 px apart or closer until the stride and the strides are both at their most; and never
    // further apart than the one pass's
    const atMost = n1 === SHEET_STRIDE_MAX && sheetNodes(n + 1, soft) > SHEET_NODES_MAX;
    if (!atMost) assert.ok(pitch <= 1.35 + 1e-9, `${label}: ${pitch} px apart`);
    assert.ok(pitch <= onePitch + 1e-9, `${label}: ${pitch} px apart, the one pass ${onePitch}`);
    assert.equal(r.cNoJit, pitch <= 1.8);
  }
  assert.ok(twos > 500 && ones > 500, `${twos} in two passes, ${ones} in one`);
  // his iPad's fast strokes: a step of 65 px with a whole soft end is 97 moments for 26 reads, where the one pass folds 49
  const fast = { nTaps: 8, chartTravelPx: 130, stepPx: 65 };
  assert.equal(chartShutterTaps(DEVS[1], { ...fast, tapCap: 16, tierR: 0, lowTierE: false, warm: false }, one).cTaps, 49);
  assert.deepEqual({ ...sheetShutterTaps(130, 65, 8, 49, out) }, { n1: 7, n: 7, nodes: 13, few: 6, soft: 1, cTaps: 97, reads: 26, cNoJit: true });
  // a phone, whose one pass stops at 28 folds, gets the same two passes, and a step of 160 px 239 moments for 42 reads
  assert.equal(sheetShutterTaps(130, 65, 8, 28, out).reads, 26);
  assert.deepEqual([sheetShutterTaps(320, 160, 8, 28, out).reads, out.cTaps, out.n1, out.n], [42, 239, 10, 12]);
  // with no soft end a frame is read in one pass: twice the one pass's moments at the most, and 96
  assert.deepEqual([sheetShutterTaps(200, 200, 8, 28, out).cTaps, sheetShutterTaps(200, 200, 8, 72, out).cTaps, sheetShutterTaps(40, 40, 8, 28, out).cTaps], [56, 96, 30]);
  assert.equal(sheetShutterTaps(0, 0, 0, 2, out).cTaps, 1, 'one moment at least');
  assert.equal(sheetShutterTaps(61.8, 60, 8, 46, out).nodes, 0, 'a soft end too short for a stride: one read a moment');
});

test('the sheet follows a turn, a zoom and the two at once over a plane that stood, and leaves a plane that goes to the one pass', () => {
  const src = ['fluid-shaders-chart-shut.js', 'fluid-riemann-sheet-gl.js', 'fluid-display-chart-shut.js', 'fluid-display-flat.js'].map((f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8')).join('');
  assert.ok(src.includes('const E_CHART_SHUT_FS = E_CHART_SHUT_HEAD + `void main() {'), 'the one pass: its head, then its main');
  assert.ok(src.includes('const E_RIEM_SHEET_HEAD = E_CHART_SHUT_HEAD + `'), 'the sheet\'s four on the same head');
  for (const fs of ['E_RIEM_SHEET_FS = E_RIEM_SHEET_HEAD + `', 'E_RIEM_READ_FS = E_RIEM_SHEET_HEAD + `', 'E_RIEM_SPAN_FS = E_RIEM_SHEET_HEAD + E_RIEM_SPAN_GLSL + `', 'E_RIEM_SUM_FS = E_RIEM_SHEET_HEAD + E_RIEM_SPAN_GLSL + `']) assert.ok(src.includes('const ' + fs), fs);
  // (Wed 23 Dec 2026: from the engine's one list of programs, where each is drawn with before a picture needs it, and no more by
  //  a list of its own; and the sheets are made one in a frame, the card asked for them in the next)
  assert.ok(src.includes('bake && read && span && sum ? { bake, read, span, sum, fbo: null, fbo2: null, whole: false,'), 'and handed over together');
  assert.ok(src.includes('planeStood(Vi, before.Vi)'), 'the plane stood');
  assert.ok(src.includes("const sheetOn = euclidChartId === RIEMANN_ID && !frame.overlay && flag('fluid.riemannSheet');") && src.includes("const sheetP = sheetOn && now('chart.bake') ? ensureRiemannSheetP(ctx) : null;"), 'Riemann\'s sphere alone, and only with its flag on');
  assert.ok(src.includes('sheetShutterTaps(cReachPx, chartTravelPx, nTaps, cTaps, sheetShutterTapsOut)'), 'its count is set beside the one pass\'s for the frame');
  assert.ok(src.includes('releaseRiemannSheetFbos(gl, item); item.noW = needW; item.noH = needH; }') && src.includes('if (item.noW === needW && item.noH === needH) return null;'), 'a picture no sheet can be made for is not asked again at every frame');
  assert.ok(src.includes('const part = two ? fbOpenE / (sN * sN1) : openAll / sTaps;') && src.includes('const open = two ? part * sN1 * (sNodes + 1) : openAll;') && src.includes('T.grown = radial * open; T.turned = turns ? th * open : 0;'), 'a moment\'s turn, and what it grew: by the step in two passes, by the whole exposure in one');
  assert.ok(src.includes('T.canSheet = Math.max(Math.abs(T.grown), T.turned) <= SHEET_MAX_TURN && rCss * kx >= SHEET_MIN_RADIUS_PX;') && src.includes('canSheet ? ensureRiemannSheetFbo(ctx, sheetP, wPx, hPx, S.shutOutFbo, false) : null'), 'a turn and a zoom that the sheet is used for, of a sphere that is not a speck');
  assert.ok(src.includes('const fits = have && have.w >= needW && have.h >= needH && !(atRest && have.w * have.h > 1.5 * needW * needH);') && src.includes('if (fits && item.whole) return have;'), 'sheets large enough are kept, and only a frame at rest makes smaller ones');
  assert.ok(src.includes('sheetReach(axis, turned, rCss * kx, rCss * ky, sheetGrowOut, seen)') && src.includes('sheetReach(axis, halfSpan(th), rCss * kx, rCss * ky, sheetGrowOut, seen)')
    && src.includes('sheetLayout(wPx, hPx, Ge.cx * kx, (H - Ge.cy) * ky, rCss * kx, rCss * ky, reach, grow, sheet.w, sheet.h, [ax * kx, (H - ay) * ky, kx, ky], sheetLayoutOut)'), 'the frame paints what it reaches, by side');
  assert.ok(src.includes('drawBox(L.x0, L.y0, L.w, L.h)') && src.includes('drawBox(L.ax0, L.ay0, L.aw, L.ah)') && src.includes('gl.uniform2f(u.uSheetOff, L.ox, L.oy)'), 'those boxes, where the frame laid the picture');
  assert.ok(src.includes('gl.uniform4f(u.uSheetMap, L.cu, L.cv, L.ku, L.kv)') && src.includes('gl.uniform4f(u.uSheetBox, L.ulo, L.vlo, L.uhi, L.vhi)') && src.includes('gl.uniform4f(mu.uSpanBox, L.aulo, L.avlo, L.auhi, L.avhi)')
    && src.includes('zMin = sheetZMin(rMin)') && src.includes('gl.uniform1f(su.uSheetRim, sheetSpanUp(rMin))'), 'and the readers are handed the same map, boxes and heights');
  assert.ok(src.includes('if (ballUp(s) >= uSheetZMin && uv.x >= uSheetBox.x && uv.y >= uSheetBox.y && uv.x <= uSheetBox.z && uv.y <= uSheetBox.w) {') && src.includes('return sheetLight(s, zPix);'), 'a moment the sheet does not hold is painted where it is asked for');
  assert.ok(src.includes('float stood = uSheetMid > 0.0 ? max(0.5 * up, ballUp(spun(pSheet, -uSheetMid))) : up;') && src.includes('if (uSheetMid > 0.0 && uZoomLogDelta != 0.0) stood = lowerBy(stood, uSheetMid);') && src.includes('o = sheetStored(sheetLight(pSheet, stood));'), 'by the function the sheet is painted with');
  assert.ok(src.includes('if (ballUp(spot) >= uSheetZMin && uv.x >= uSpanBox.x && uv.y >= uSpanBox.y && uv.x <= uSpanBox.z && uv.y <= uSpanBox.w) {') && src.includes('d = sheetSpan(pj, gone, high);')
    && src.includes('d = sheetSpanFew(pj, gone, high, fract(tapPhase() + 0.5 * float(j & 1)));') && src.includes('gl.uniform1i(mu.uSpanFew, sFew)')
    && src.includes('float x = (float(i) + ph) * apart - n1;') && src.includes('float wI = 1.0 - abs(x) / n1;') && src.includes('apart = 2.0 * n1 / float(k);'), 'and a short exposure the second sheet does not hold is laid by the second pass, whole or by a few of its moments');
  // the two shaders' weights are the module's: a tent over two strides, and a step's worth of ones over the soft end
  assert.ok(src.includes('float wI = float(n1 - abs(i - (n1 - 1)));') && src.includes('vec3 q = turnBy(mid, -float(n1 - 1));') && src.includes('if (i >= 2 * n1 - 1) break;'));
  assert.ok(src.includes('float wJ = min(fj, uSpanSteps.y) - min(max(0.0, fj - uSpanSteps.x), uSpanSteps.y);') && src.includes('gl.uniform2f(mu.uSpanSteps, Math.max(1, sN), sSoft * Math.max(1, sN))'));
  assert.ok(src.includes('vec3 pj = turnBy(eScreen, n1 + ph);') && src.includes('gl.uniformMatrix3fv(mu.uSpanStride, false, wayOf(Math.max(1, sN1)))'), 'the strides begin one stride from the pose');
  assert.ok(src.includes('for (int j = 1; j < 32; j++) {') && src.includes('int nodes = clamp(uTaps, 1, 31);') && src.includes('for (int i = 0; i < 31; i++) {') && src.includes('int n1 = clamp(uSpanN, 1, 16);'), 'the loops take the plan\'s most');
  assert.equal(SHEET_STRIDE_MAX, 16);
  assert.equal(SHEET_NODES_MAX, 31);
  assert.ok(src.includes('if (!sheetOn) releaseRiemannSheet(ctx);'), 'another chart gives the sheets back');
  assert.ok(src.includes('for (int j = 0; j < 96; j++)') && src.includes('int taps = clamp(uTaps, 1, 96);'), 'the reader of one pass takes the plan\'s 96');
  assert.ok(src.includes('effective: sN * sN1, passes: 2') && src.includes('steps: 1 + sSoft') && src.includes('reads: 2 * sN1 - 1 + sNodes'), 'the meter is told the moments of one step and the rule\'s length; the frame says what a pixel of it reads');
  assert.ok(/if \(!sheetDrew\) \{\s+bindShut\(shutChartP, cTaps, openAll, cSoft, cNoJit\);/.test(src), 'the one pass has every other frame');
});
