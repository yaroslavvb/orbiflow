// The pieces of a scroll by a fold of a map of a ball (src/clocks-rows.js), for the Swirls and the Scrolls on the three maps that repeat. Until Wed 30 Dec 2026 their cells were cut each by itself, and where a large one met two small ones a thin
// dark slit was open between them; and by a fold in the scroll some thirty small ones lay on one another, which on a scroll that is no mirror image went round the other way than the rest, and so were no ink.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel } from '../src/model.js';
import { standSphere } from '../src/sphere.js';
import { baseFluidDomain } from '../src/fluid-domain.js';
import { tcGroup } from '../src/tc-kernel.js';
import { apply3, mul3 } from '../src/tc-group.js';
import { buildClocks, SCROLLS } from '../src/clocks.js';
import { liftInSquare } from '../src/clocks-square.js';
import { rowsOf, cellsInto } from '../src/clocks-rows.js';
import { createClockMesh } from '../src/clocks-mesh-gl.js';
import { sheetHand } from '../src/peirce-table.js';
import { SPHERE_CHARTS, SPHERE_CHART_IDS, isSheetChart, sheetOf } from '../src/sphere-chart.js';
import { FAMOUS } from '../src/famous-data.js';

let seed = 20261230;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const SHEETS = SPHERE_CHARTS.filter(isSheetChart), BALLS = FAMOUS.entries.map((e) => e.ascii).filter((sig) => { try { return makeModel(sig).kind === 'S'; } catch { return false; } });
const unit = (q) => { const l = Math.hypot(...q); return q.map((x) => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** A turn of the ball, any. */
const anyTurn = () => { const x = unit([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]), y = unit(cross(x, unit([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]))), z = cross(x, y); return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]]; };
const carried = (chart) => ({ peirce: { chartId: SPHERE_CHART_IDS[chart] }, rigid: false, space: (P, x, o) => { const q = unit(apply3(P, x)); o[0] = q[0]; o[1] = q[1]; o[2] = q[2]; } });
const setOf = new Map(), scrollsOf = (sig) => { if (!setOf.has(sig)) { const base = baseFluidDomain(makeModel(sig)); setOf.set(sig, { set: buildClocks(tcGroup(base), null, null, false), group: base.group.map((g) => g.M || g) }); } return setOf.get(sig); };
/** The view of a ball as such a map opens. */
const viewOf = (sig, chart) => { const m = makeModel(sig); standSphere(m.st, chart); return m.st.view; };
/** One scroll there: its cells, the places of its outline on the ball, and a place in it by the ladder (s) and across (t), on the curves that the rest of it is drawn by (clocks-outline.js, smoothRun). */
function scrollAt(sig, chart, P, lod) {
  const { set } = scrollsOf(sig), M = SCROLLS[lod], n = M.n, src = set.bodies[lod], X = src.map((x) => unit(apply3(P, x))), at = (i) => ((i % n) + n) % n;
  const side = (i, d, g) => { const [h, p, q, e] = [-d, 0, d, 2 * d].map((j) => X[at(i + j)]), r = 1 - g; return p.map((x, c) => r * r * r * x + 3 * r * r * g * (x + (q[c] - h[c]) / 6) + 3 * r * g * g * (q[c] - (e[c] - x) / 6) + g * g * g * q[c]); };
  const place = (s, t) => { const k = Math.min(Math.floor(s), M.rl.length - 2), a = side(M.tip + k, 1, s - k), b = side(M.tip - k, -1, s - k); return unit(a.map((x, c) => (1 - t) * x + t * b[c])); };
  return { M, n, at, place, hand: sheetHand(SPHERE_CHART_IDS[chart]), ...liftInSquare(carried(chart), P, M, src) };
}
/** The first scroll of a ball with that place of it on a fold: the ball is turned so, and round the fold by any angle. */
function onFold(sig, chart, s, t, lod = 1) {
  const P0 = scrollsOf(sig).group[0], from = scrollAt(sig, chart, P0, lod).place(s, t), K = sheetOf(chart).knots[Math.floor(rnd() * sheetOf(chart).knots.length)], frame = (z) => { const x = unit(cross(z, unit([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]))), y = cross(z, x); return [x, y, z]; }, [A, B] = [frame(from), frame(K)];
  return scrollAt(sig, chart, mul3([0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => [0, 1, 2].reduce((sum, i) => sum + B[i][r] * A[i][c], 0))), P0), lod);
}
/** How often the shape with these corners (x, y after one another) goes round the place z: 1, -1, or 0 where z is outside. */
const round = (c, z) => { let w = 0; for (let i = 0, j = c.length - 2; i < c.length; j = i, i += 2) { const up = c[j + 1] <= z[1], next = c[i + 1] <= z[1]; if (up !== next) { const side = (c[i] - c[j]) * (z[1] - c[j + 1]) - (c[i + 1] - c[j + 1]) * (z[0] - c[j]); if (up && side > 0) w++; else if (!up && side < 0) w--; } } return w; };
/** How often all that is laid of a scroll goes round a place of the ball that lies on its piece from the rung k: its cells there, and the pieces of the rest of its band beside them, which end straight across. Nought: no ink. (Twice: where two rows meet, a hair over each other) */
function timesRound({ M, at, cells, near, L, hand }, byRung, p, k) {
  let sum = 0; const Z = [0, 0], seen = (c) => { let u = 0, v = 0; for (let i = 0; i < c.length; i += 2) { u += c[i]; v += c[i + 1]; } hand.near(p, (2 * u) / c.length, (2 * v) / c.length, Z); sum += round(c, Z); };
  for (let j = k - 1; j <= k + 1; j++) for (const q of byRung.get(j) ?? []) seen(cells.subarray(q, q + 8));
  for (let j = k - 3; j <= k + 3; j++) if (j >= 0 && j + 1 < M.rl.length && !near[j]) { const c = [M.tip + j, M.tip + j + 1, M.tip - j - 1, M.tip - j].map(at); seen(c.flatMap((i) => [L[2 * i], L[2 * i + 1]])); }
  return sum;
}
/** How far such a place is from the outline of its scroll, px of the map as it opens on his laptop, as far as three rungs on. */
const px = { peirce: (0.47 * 908) / 1.854, lee: (0.952 * 908) / 5.949, mercator: 908 / 5 };
const toRim = ({ M, place }, chart, p, s) => {
  let least = 9;
  for (const t of [0, 1]) for (let x = -1, a = null; x <= 1; x += 0.02) {
    const b = place(Math.min(M.rl.length - 1, Math.max(0, s + 3 * x ** 3)), t);
    if (a) { const e = b.map((y, c) => y - a[c]), l = e.reduce((sum, y) => sum + y * y, 0), f = l ? Math.min(1, Math.max(0, e.reduce((sum, y, c) => sum + y * (p[c] - a[c]), 0) / l)) : 0; least = Math.min(least, Math.hypot(...p.map((y, c) => y - a[c] - f * e[c]))); }
    a = b;
  }
  return least * px[chart] * sheetOf(chart).scaleAt(p, 1e-12);
};
const byRungOf = (cells) => { const by = new Map(); for (let q = 0; q < cells.length; q += 12) { const k = Math.floor(cells[q + 8] + 1e-6); if (!by.has(k)) by.set(k, []); by.get(k).push(q); } return by; };

test('by a fold a scroll is whole: whatever place of it one asks for, on every ball and every map that repeats, it is laid there once', () => {
  for (const chart of SHEETS) {
    let asked = 0, scrolls = 0; const bare = [];
    for (const sig of BALLS) for (const [V, lod] of [[viewOf(sig, chart), 1], [anyTurn(), 0], [anyTurn(), 2]]) for (const g of scrollsOf(sig).group) {
      const s = scrollAt(sig, chart, mul3(V, g), lod);
      if (!s.cells.length) continue;
      const by = byRungOf(s.cells); scrolls++;
      for (let k = 0; k < s.M.rl.length - 1; k++) if (s.near[k]) for (let i = 0; i < 6; i++) {
        const [a, t] = [k + rnd(), 0.03 + 0.94 * rnd()], p = s.place(a, t);
        // (the strip as far up as a picture goes)
        if (s.hand.end && s.hand.toKnot(...p) < 1e-3) continue;
        asked++; if (![1, 2].includes(Math.abs(timesRound(s, by, p, k))) && toRim(s, chart, p, a) > 0.3) bare.push(`${sig}, ${lod}: ${timesRound(s, by, p, k)} times at ${a.toFixed(3)}, ${t.toFixed(2)}`);
      }
    }
    assert.ok(asked > 10000 && scrolls > 100, `${chart}: ${asked} places of ${scrolls} scrolls`);
    assert.equal(bare.length, 0, `${chart}: ${bare.length} of ${asked} places: ${bare.slice(0, 4).join('; ')}`);
  }
});

test('… and with a fold in any place of it: on a rung, on its very side, by its tip, at its tip', () => {
  const M = SCROLLS[1], last = M.rl.length - 1; let asked = 0;
  for (const chart of SHEETS) for (const sig of ['x', '332', '*532']) for (const [s, t] of [[20, 0.5], [20.00003, 0.4], [20.5, 0], [20.5, 1e-7], [20.3, 1e-3], [47.6, 1], [47.6, 0.999999], [60, 1], [0.3, 0.5], [0.002, 0.6], [last - 0.4, 0.3], [last - 1, 0.7], [1, 0.02], [5.5, -0.02], [33.3, 1.01], [0, 0]]) {
    const one = onFold(sig, chart, s, t), by = byRungOf(one.cells), who = `${sig} on ${chart} with a fold at ${s}, ${t}`;
    assert.ok(one.cells.length > 0 && one.cells.every(Number.isFinite), who);
    assert.ok(one.cells.length < 12 * 12000, `${who}: ${one.cells.length / 12} cells`);
    for (let k = 0; k < last; k++) if (one.near[k]) for (let i = 0; i < 6; i++) {
      const [a, b] = [k + rnd(), 0.03 + 0.94 * rnd()], p = one.place(a, b);
      if (one.hand.end && one.hand.toKnot(...p) < 1e-3) continue;
      asked++; const times = Math.abs(timesRound(one, by, p, k)); assert.ok(times === 1 || times === 2 || toRim(one, chart, p, a) < 0.3, `${who}: ${times} times at ${a.toFixed(3)}, ${b.toFixed(2)}`);
    }
  }
  assert.ok(asked > 10000, String(asked));
});

/** The two lines of a row: the corners of its cells on the line that it begins on, and on the one that it ends on, each corner once. */
const linesOf = (cs, { from, to }) => [[0, 6], [2, 4]].map(([a, d]) => { const out = [[cs[from + a], cs[from + a + 1]]]; for (let q = from; q < to; q += 12) if (cs[q + d] !== out.at(-1)[0] || cs[q + d + 1] !== out.at(-1)[1]) out.push([cs[q + d], cs[q + d + 1]]); return out; });
test('the row before a line and the row after it end on the same corners, to the last bit; at a fold the row after it lies a hair over that, and past it on the other copy of the ball', () => {
  let same = 0, folds = 0; const isHair = (d) => d > 5e-4 && d < 1.5e-3;
  for (const chart of SHEETS) for (const sig of ['332', '432', 'x', '2*2', '*532', '225', '1']) for (const V of [viewOf(sig, chart), anyTurn()]) for (const g of scrollsOf(sig).group) {
    const { cells, near, hand } = scrollAt(sig, chart, mul3(V, g), 1), rows = rowsOf(cells), T = sheetOf(chart);
    for (let i = 0; i + 1 < rows.length; i++) {
      const [a, b] = [rows[i], rows[i + 1]], who = `${sig} on ${chart} at ${a.s1}`;
      if (a.s1 !== b.s0) { assert.ok(!near[Math.floor(a.s1 + 1e-6)] || !near[Math.ceil(b.s0 - 1e-6) - 1], `${who}: the next row begins at ${b.s0}`); continue; }
      const before = linesOf(cells, a)[1], [after, beyond] = linesOf(cells, b); assert.equal(before.length, after.length, who);
      if (before.every(([u, v], j) => u === after[j][0] && v === after[j][1])) { same++; continue; }
      // (the fold is a corner of both; an end of the strip two, one above the other place where it goes up and where it comes down)
      const far = before.map(([u, v]) => (hand.end ? Math.abs(v) : T.scaleAt(T.toBall(u, v), 1e-12))), at = far.indexOf(Math.max(...far)); folds++;
      assert.ok(at > 0 && at < before.length - 1 && far[at] > (hand.end ? 14 : 400), `${who}: parted where no fold is`);
      const [x, y] = before[at], mirrored = ([u, v]) => (hand.end ? [u - 2 * Math.PI * Math.round((u - after.at(-1)[0]) / (2 * Math.PI)), v] : [2 * x - u, 2 * y - v]);
      for (const [q, r, next] of [[before[0], after[0], beyond[0]], [mirrored(before.at(-1)), after.at(-1), beyond.at(-1)]]) {
        assert.ok(isHair(Math.hypot(r[0] - q[0], r[1] - q[1])), `${who}: ${Math.hypot(r[0] - q[0], r[1] - q[1])}`);
        // (over the row before it, and not away from it: that is where its own far line is not)
        assert.ok((r[0] - q[0]) * (r[0] - next[0]) + (r[1] - q[1]) * (r[1] - next[1]) > 0, `${who}: a gap`);
      }
      for (let j = 0; j < before.length; j++) { const q = j <= at ? before[j] : mirrored(before[j]), d = Math.hypot(after[j][0] - q[0], after[j][1] - q[1]); assert.ok(j === at ? d < 3e-3 : isHair(d), `${who}: corner ${j}, ${d}`); }
    }
  }
  assert.ok(same > 2500 && folds > 20, `${same} lines shared, ${folds} with a fold`);
});

test('a side of a scroll by a fold stands within a quarter of a px of its curve as the map opens on his laptop, and begins where the rest of the outline ends', () => {
  for (const chart of SHEETS) { let sides = 0, most = 0;
    for (const sig of BALLS) for (const V of [viewOf(sig, chart), anyTurn()]) for (const g of scrollsOf(sig).group) {
      const s = scrollAt(sig, chart, mul3(V, g), 1), { cells: c, near, L, M, at, hand } = s, Z = [0, 0];
      for (let q = 0; q < c.length; q += 12) for (const [flag, i, j, t] of [[10, 0, 2, 0], [11, 6, 4, 1]]) if (c[q + flag]) {
        const [x, y, u, v] = [c[q + i], c[q + i + 1], c[q + j], c[q + j + 1]], l = Math.hypot(u - x, v - y); if (l < 1e-6 || Math.abs(y) > 7) continue;
        for (const f of [0.25, 0.5, 0.75]) { hand.near(s.place(c[q + 8] + f * (c[q + 9] - c[q + 8]), t), x + f * (u - x), y + f * (v - y), Z); most = Math.max(most, (px[chart] * Math.abs((u - x) * (Z[1] - y) - (v - y) * (Z[0] - x))) / l); }
        sides++;
        for (const [k, a, b] of [[c[q + 8], x, y], [c[q + 9], u, v]]) if (Number.isInteger(k) && k > 0 && k < M.rl.length - 1 && !(near[k - 1] && near[k])) { const n = at(M.tip + (t ? -k : k)); hand.near(s.place(k, t), L[2 * n], L[2 * n + 1], Z); hand.near(s.place(k, t), a, b, Z); const hair = Math.hypot(a - Z[0], b - Z[1]); const [e, f] = a === x && b === y ? [u, v] : [x, y]; assert.ok(hair > 5e-4 && hair < 1.5e-3 && (a - Z[0]) * (a - e) + (b - Z[1]) * (b - f) > 0, `${sig} on ${chart}: it ends beside the rest at ${k}, ${hair}`); }
      }
      // (and straight across, as the rest does: bent as the map has it, that line left a gap to the rest or lay over it)
      for (const row of rowsOf(c)) linesOf(c, row).forEach((line, i) => { const k = [row.s0, row.s1][i]; if (Number.isInteger(k) && (k ? !near[k - 1] : true) !== (k < M.rl.length - 1 ? !near[k] : true)) assert.equal(line.length, k && k < M.rl.length - 1 ? 2 : 1, `${sig} on ${chart}: the line at ${k}`); });
    }
    assert.ok(sides > 3000 && most < 0.25, `${chart}: ${sides} sides, the farthest ${most.toFixed(3)} px`);
  }
});

test('a front by a fold stands within a px and a half of its true line as the map opens on his laptop, in the middle of a row too, where it is farthest from it', () => {
  for (const chart of SHEETS) { let places = 0, most = 0;
    for (const sig of ['332', 'x', '2*2', '225', '1', '*532']) for (const [V, lod] of [[viewOf(sig, chart), 0], [anyTurn(), 1]]) for (const g of scrollsOf(sig).group) {
      const s = scrollAt(sig, chart, mul3(V, g), lod), { cells: c, near, M } = s, last = M.rl.length - 1, far = (a) => { const k = Math.min(Math.floor(a), last - 1); return M.rl[k] + (a - k) * (M.rl[k + 1] - M.rl[k]); };
      for (const { from, to, s0, s1 } of rowsOf(c)) {
        const mid = 0.5 * (s0 + s1); let a = Math.floor(mid), b = a + 1; while (near[a - 1]) a--; while (near[b]) b++;
        // (towards the two ends of such a stretch the front goes over into the straight one of the rest)
        if (Math.min(far(mid) - far(a), far(b) - far(mid)) < 0.15) continue;
        const n = unit(cross(s.place(mid, 0), s.place(mid, 1))), on = (q, i, j, f) => [0, 1].map((d) => c[q + i + d] + f * (c[q + j + d] - c[q + i + d]));
        for (let q = from; q < to; q += 12) { const A = on(q, 0, 2, 0.5), B = on(q, 6, 4, 0.5); for (const [u, v] of [A, [0.5 * (A[0] + B[0]), 0.5 * (A[1] + B[1])], B]) { if (chart === 'mercator' && Math.abs(v) > 4.7) continue; const p = sheetOf(chart).toBall(u, v), off = Math.abs(p[0] * n[0] + p[1] * n[1] + p[2] * n[2]) * sheetOf(chart).scaleAt(p, 1e-12) * px[chart]; places++; most = Math.max(most, off); } }
      }
    }
    assert.ok(places > 10000 && most < 1.5, `${chart}: ${places} places of a front, the farthest ${most.toFixed(2)} px`);
  }
});

test('the cells of a scroll go round one way, as the rest of its band does: in one path two that lie over each other and go opposite ways are no ink, and in the mesh one that is folded over lies beside the scroll', () => {
  let scrolls = 0;
  // (on the strip as far up as an end of it is closed: farther than any picture goes)
  const waysOf = ({ cells: c }) => { const sum = [0, 0]; for (let q = 0; q < c.length; q += 12) { if (Math.min(...[1, 3, 5, 7].map((i) => Math.abs(c[q + i]))) > 11) continue; const a = 0.5 * ((c[q + 4] - c[q]) * (c[q + 7] - c[q + 3]) - (c[q + 5] - c[q + 1]) * (c[q + 6] - c[q + 2])); sum[a > 0 ? 0 : 1] += Math.abs(a); } return sum; };
  const oneWay = (sum, who) => assert.ok(Math.min(...sum) < 1e-4, `${who}: ${Math.min(...sum).toExponential(1)} of ${Math.max(...sum).toFixed(2)} the other way`);
  for (const chart of SHEETS) for (const sig of BALLS) for (const V of [viewOf(sig, chart), anyTurn()]) for (const g of scrollsOf(sig).group) {
    const one = scrollAt(sig, chart, mul3(V, g), 1), { L, near, M, at } = one, sum = waysOf(one); if (!one.cells.length) continue;
    oneWay(sum, `${sig} on ${chart}`); scrolls++;
    const k = near.findIndex((x, i) => !x && i + 1 < M.rl.length); if (k < 0) continue;
    const [a, b, d, e] = [M.tip + k, M.tip + k + 1, M.tip - k - 1, M.tip - k].map((i) => 2 * at(i)), way = (L[d] - L[a]) * (L[e + 1] - L[b + 1]) - (L[d + 1] - L[a + 1]) * (L[e] - L[b]);
    if (Math.abs(way) > 1e-4) assert.equal(way > 0, sum[0] > sum[1], `${sig} on ${chart}: the cells go round the other way than the band`);
  }
  assert.ok(scrolls > 250, String(scrolls));
  // (and with a fold close by a side or a tip of it. There the next lines pass an end of the strip nearer than the step from it was long, and a row lay folded over by as much as the scroll is large)
  for (const chart of SHEETS) for (const sig of ['222', 'x', '*33']) for (const s of [0.15, 1.64, 5.3, 40.7, 78.04]) for (const t of [0.002, 0.01, 0.05, 0.5, 0.97, 0.995]) oneWay(waysOf(onFold(sig, chart, s, t)), `${sig} on ${chart} with a fold at ${s}, ${t}`);
});

test('a piece of the band is laid in cells wherever a fold is nearer to it than 1.7 times as far as it is wide, one at a round tip too; and the others stay as they were', () => {
  const far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); let cut = 0, tips = 0;
  for (const chart of SHEETS) for (const sig of BALLS) for (const V of [anyTurn(), anyTurn()]) for (const g of scrollsOf(sig).group) {
    const { near, M, place, hand } = scrollAt(sig, chart, mul3(V, g), 1), last = M.rl.length - 1;
    for (let k = 0; k < last; k++) {
      const c = [[k, 0], [k + 1, 0], [k + 1, 1], [k, 1]].map(([s, t]) => place(s, t)), wide = Math.max(far(c[0], c[2]), far(c[1], c[3]), k ? 0 : far(c[1], c[2]), k < last - 1 ? 0 : far(c[0], c[3])), way = hand.toKnot(...unit([0, 1, 2].map((i) => c[0][i] + c[1][i] + c[2][i] + c[3][i]))) / wide;
      if (Math.abs(way - 1.7) < 1e-4) continue;
      assert.equal(!!near[k], way < 1.7, `${sig} on ${chart}, the piece ${k} of ${last}: ${way.toFixed(2)} times its width from a fold`); if (near[k]) { cut++; if (!k || k === last - 1) tips++; }
    }
  }
  assert.ok(cut > 3000 && tips > 5, `${cut} cut, ${tips} at a tip`);
});

/** The area that a path or a strip of triangles covers, with the way it goes round. */
const areaOf = (c) => { let a = 0; for (let i = 0, j = c.length - 2; i < c.length; j = i, i += 2) a += 0.5 * (c[j] * c[i + 1] - c[i] * c[j + 1]); return a; };
test('a front cuts all cells of a row at one share of it: what lies before it and what lies behind it are the whole row, for the canvas as for the mesh', () => {
  const { cells } = scrollAt('332', 'peirce', mul3(viewOf('332', 'peirce'), scrollsOf('332').group[1]), 1), rows = rowsOf(cells), laid = (lo, hi) => { const c = []; cellsInto({ moveTo: (x, y) => c.push([x, y]), lineTo: (x, y) => c.at(-1).push(x, y) }, cells, lo, hi); return c; };
  assert.equal(rows.reduce((sum, { from, to }) => sum + to - from, 0), cells.length, 'every cell is in one row');
  const cut = (lo, hi) => { const c = laid(lo, hi); assert.equal(c.length, 1, `one shape from ${lo} to ${hi}`); return c[0]; };
  for (const { from, to, s0, s1 } of rows) {
    const f = s0 + rnd() * (s1 - s0), whole = areaOf(cut(s0, s1)), [a, b] = [cut(s0, f), cut(f, s1)]; let sum = 0;
    for (let q = from; q < to; q += 12) sum += areaOf(cells.subarray(q, q + 8));
    assert.ok(Math.abs(whole - sum) < 1e-9 && Math.abs(areaOf(a) + areaOf(b) - whole) < 1e-9, `at ${f}: ${areaOf(a)} and ${areaOf(b)} of ${whole}`);
  }
  // (rows that go on from one another are one shape: only its own outline is in the path, and past the fold it begins anew)
  const all0 = laid(), shapes = rows.filter((row) => !row.goesOn).length, turns = rows.reduce((n, { from, to }, i) => n + (rows[i].goesOn ? 0 : (to - from) / 12) + (rows[i + 1]?.goesOn ? 0 : (to - from) / 12), 0);
  assert.ok(all0.length === shapes && shapes <= 4, `${all0.length} shapes`); assert.ok(all0.reduce((n, c) => n + c.length / 2, 0) <= 2 * rows.length + turns + 2 * shapes, 'no line between two rows is laid');
  assert.ok(Math.abs(all0.reduce((n, c) => n + areaOf(c), 0) - rows.reduce((n, { s0, s1 }) => n + areaOf(cut(s0, s1)), 0)) < 1e-9);
  // (the mesh: a strip for each row, two corners a cell; its triangles, by which way each goes round, have the same area)
  const layout = { items: [[{ lod: 1, px: 200, cells: cells.map((x, q) => (q % 12 < 8 ? 100 * x : x)) }]], flats: [[]], slid: [[]], dotList: [[]] }, paint = (span) => [{ ink: [0.2, 0.6, 1], part: 1, span: SCROLLS.map(() => span) }], fills = (span) => {
    const v = createClockMesh().build(layout, paint(span), true, -1, { pass: 'rest' }), xy = new Float32Array(v.buffer, v.byteOffset, v.length), ink = v.length > 2 ? v[2] : 0; let area = 0, corners = 0;
    for (let i = 0; i + 3 <= v.length; i += 3) { if (v[i + 2] !== ink) break; corners++; if (i < 6) continue; const [a, b, c] = [i - 6, i - 3, i].map((j) => [xy[j], xy[j + 1]]); area += ((i / 3) % 2 ? -0.5 : 0.5) * ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])); } return { area, corners }; };
  const last = SCROLLS[1].rl.length - 1, all = fills([0, last]), on = 0.5 * (cells[8] + cells[cells.length - 4]), [a, b] = [fills([0, on]), fills([on, last])], sum = 1e4 * rows.reduce((n, { s0, s1 }) => n + areaOf(cut(s0, s1)), 0);
  assert.ok(Math.abs(Math.abs(all.area) - Math.abs(sum)) < 1e-2 * Math.abs(sum) && Math.abs(a.area + b.area - all.area) < 1e-2 * Math.abs(sum), `the mesh has ${all.area}, in two parts ${a.area} and ${b.area}, of ${sum}`);
  assert.equal(all.corners, cells.length / 6 + 4 * rows.length - 1, 'two corners a cell, and four where a strip begins');
});
