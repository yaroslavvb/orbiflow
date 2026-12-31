// The pieces of a scroll by a fold of a map of a ball (src/clocks-rows.js), for the Swirls and the Scrolls on the three maps that repeat. Until Wed 30 Dec 2026 their cells were cut each by itself, and where a large one met two small ones a thin
// dark slit was open between them; and by a fold in the scroll some thirty small ones lay on one another, which on a scroll that is no mirror image went round the other way than the rest, and so were no ink.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel } from '../src/model.js';
import { standSphere } from '../src/sphere.js';
import { baseFluidDomain } from '../src/fluid-domain.js';
import { tcGroup } from '../src/tc-kernel.js';
import { apply3, mul3 } from '../src/tc-group.js';
import { buildClocks, clockCopies, inScroll, seenFrom, SCROLLS } from '../src/clocks.js';
import { createClocksLayout } from '../src/clocks-layout.js';
import { carrier } from '../src/chart-carrier.js';
import { liftInSquare } from '../src/clocks-square.js';
import { rowsOf, piecesInto, sidesInto } from '../src/clocks-rows.js';
import { createClockMesh } from '../src/clocks-mesh-gl.js';
import { sheetHand } from '../src/peirce-table.js';
import { SPHERE_CHARTS, SPHERE_CHART_IDS, isSheetChart, sheetCopies, sheetOf, sphereChartGeom } from '../src/sphere-chart.js';
import { FAMOUS } from '../src/famous-data.js';
import { Path, windsAbout } from './support/path.js';
import { swapGlobals } from './_dom.js';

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
  // (the runs: the stretches of its ladder that are no cells, as pairs of rungs)
  const one = liftInSquare(carried(chart), P, M, src), runs = []; for (let k = 0, last = M.rl.length - 1; k < last; k++) if (!one.near[k]) { if (runs.at(-1) === k) runs[runs.length - 1]++; else runs.push(k, k + 1); }
  return { M, n, at, place, P, hand: sheetHand(SPHERE_CHART_IDS[chart]), ...one, runs };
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
test('the row before a line and the row after it end on the same corners, to the last bit; where the line passes a fold as far as to that, and past it the row after lies on the other copy of the ball, a hair over it', () => {
  let same = 0, folds = 0;
  for (const chart of SHEETS) for (const sig of ['332', '432', 'x', '2*2', '*532', '225', '1']) for (const V of [viewOf(sig, chart), anyTurn()]) for (const g of scrollsOf(sig).group) {
    const { cells, near, hand } = scrollAt(sig, chart, mul3(V, g), 1), rows = rowsOf(cells), T = sheetOf(chart);
    for (let i = 0; i + 1 < rows.length; i++) {
      const [a, b] = [rows[i], rows[i + 1]], who = `${sig} on ${chart} at ${a.s1}`;
      if (a.s1 !== b.s0) { assert.ok(!near[Math.floor(a.s1 + 1e-6)] || !near[Math.ceil(b.s0 - 1e-6) - 1], `${who}: the next row begins at ${b.s0}`); continue; }
      const before = linesOf(cells, a)[1], [after, beyond] = linesOf(cells, b), alike = before.findIndex(([u, v], j) => u !== after[j]?.[0] || v !== after[j][1]); assert.equal(before.length, after.length, who);
      if (alike < 0) { same++; continue; }
      // (the fold is the last corner that is the same: an end of the strip two, one above the other place where the line goes up and where it comes down)
      const far = before.map(([u, v]) => (hand.end ? Math.abs(v) : T.scaleAt(T.toBall(u, v), 1e-12))), at = far.indexOf(Math.max(...far)); folds++;
      assert.ok(at > 0 && at < before.length - 1 && far[at] > (hand.end ? 14 : 400) && alike === at + 1, `${who}: parted where no fold is`);
      const [x, y] = before[at], mirrored = ([u, v]) => (hand.end ? [u - 2 * Math.PI * Math.round((u - after.at(-1)[0]) / (2 * Math.PI)), v] : [2 * x - u, 2 * y - v]), q = mirrored(before.at(-1)), r = after.at(-1), next = beyond.at(-1);
      for (let j = alike; j < before.length; j++) { const z = mirrored(before[j]), d = Math.hypot(after[j][0] - z[0], after[j][1] - z[1]); assert.ok(d > 3e-5 && d < 8e-5, `${who}: corner ${j}, ${d}`); }
      // (over the row before it, and not away from it: that is where its own far line is not)
      assert.ok((r[0] - q[0]) * (r[0] - next[0]) + (r[1] - q[1]) * (r[1] - next[1]) > 0, `${who}: a gap`);
    }
  }
  assert.ok(same > 2500 && folds > 20, `${same} lines shared, ${folds} with a fold`);
});

test('a side of a scroll by a fold stands within a quarter of a px of its curve as the map opens on his laptop, and begins and ends on the very places where the rest of the outline does', () => {
  for (const chart of SHEETS) { let sides = 0, most = 0;
    for (const sig of BALLS) for (const V of [viewOf(sig, chart), anyTurn()]) for (const g of scrollsOf(sig).group) {
      const s = scrollAt(sig, chart, mul3(V, g), 1), { cells: c, near, L, M, at, hand } = s, Z = [0, 0];
      for (let q = 0; q < c.length; q += 12) for (const [flag, i, j, t] of [[10, 0, 2, 0], [11, 6, 4, 1]]) if (c[q + flag]) {
        const [x, y, u, v] = [c[q + i], c[q + i + 1], c[q + j], c[q + j + 1]], l = Math.hypot(u - x, v - y); if (l < 1e-6 || Math.abs(y) > 7) continue;
        for (const f of [0.25, 0.5, 0.75]) { hand.near(s.place(c[q + 8] + f * (c[q + 9] - c[q + 8]), t), x + f * (u - x), y + f * (v - y), Z); most = Math.max(most, (px[chart] * Math.abs((u - x) * (Z[1] - y) - (v - y) * (Z[0] - x))) / l); }
        sides++;
        for (const [k, a, b] of [[c[q + 8], x, y], [c[q + 9], u, v]]) if (Number.isInteger(k) && !(near[k - 1] && near[k])) { const n = at(M.tip + (t ? -k : k)); assert.ok(a === L[2 * n] && b === L[2 * n + 1], `${sig} on ${chart}: it ends beside the rest at ${k}, by ${Math.hypot(a - L[2 * n], b - L[2 * n + 1])}`); }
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
/** What a canvas is told of a scroll between two places of its ladder: its shapes, each as places x, y after one another. `S`: css px to a unit (with a great many of them the two copies of the ball by a fold are not laid over each other). */
const laidOf = ({ M, cells, L, runs }, lo, hi, S = 1e9) => { const path = new Path(); piecesInto(path, { pts: L, runs, cells, S }, M, lo, hi); return path.rows; };
test('a front cuts all cells of a row at one share of it: what lies before it and what lies behind it are the whole row, for the canvas as for the mesh', () => {
  const one = scrollAt('332', 'peirce', mul3(viewOf('332', 'peirce'), scrollsOf('332').group[1]), 1), { cells } = one, rows = rowsOf(cells), last = one.M.rl.length - 1, bare = { ...one, runs: [] };
  assert.equal(rows.reduce((sum, { from, to }) => sum + to - from, 0), cells.length, 'every cell is in one row');
  const cut = (lo, hi) => { const c = laidOf(bare, lo, hi); assert.equal(c.length, 1, `one shape from ${lo} to ${hi}`); return c[0].flat(); };
  for (const { from, to, s0, s1 } of rows) {
    const f = s0 + rnd() * (s1 - s0), whole = areaOf(cut(s0, s1)), [a, b] = [cut(s0, f), cut(f, s1)]; let sum = 0;
    for (let q = from; q < to; q += 12) sum += areaOf(cells.subarray(q, q + 8));
    assert.ok(Math.abs(whole - sum) < 1e-9 && Math.abs(areaOf(a) + areaOf(b) - whole) < 1e-9, `at ${f}: ${areaOf(a)} and ${areaOf(b)} of ${whole}`);
  }
  const all0 = rows.reduce((n, { s0, s1 }) => n + areaOf(cut(s0, s1)), 0);
  assert.ok(Math.abs(laidOf(bare, 0, last).reduce((n, c) => n + areaOf(c.flat()), 0) - all0) < 1e-9);
  // (the mesh: a strip for each row, two corners a cell; its triangles, by which way each goes round, have the same area)
  const layout = { items: [[{ lod: 1, px: 200, cells: cells.map((x, q) => (q % 12 < 8 ? 100 * x : x)) }]], flats: [[]], slid: [[]], dotList: [[]] }, paint = (span) => [{ ink: [0.2, 0.6, 1], part: 1, span: SCROLLS.map(() => span) }], fills = (span) => {
    const v = createClockMesh().build(layout, paint(span), true, -1, { pass: 'rest' }), xy = new Float32Array(v.buffer, v.byteOffset, v.length), ink = v.length > 2 ? v[2] : 0; let area = 0, corners = 0;
    for (let i = 0; i + 3 <= v.length; i += 3) { if (v[i + 2] !== ink) break; corners++; if (i < 6) continue; const [a, b, c] = [i - 6, i - 3, i].map((j) => [xy[j], xy[j + 1]]); area += ((i / 3) % 2 ? -0.5 : 0.5) * ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])); } return { area, corners }; };
  const all = fills([0, last]), on = 0.5 * (cells[8] + cells[cells.length - 4]), [a, b] = [fills([0, on]), fills([on, last])], sum = 1e4 * all0;
  assert.ok(Math.abs(Math.abs(all.area) - Math.abs(sum)) < 1e-2 * Math.abs(sum) && Math.abs(a.area + b.area - all.area) < 1e-2 * Math.abs(sum), `the mesh has ${all.area}, in two parts ${a.area} and ${b.area}, of ${sum}`);
  assert.equal(all.corners, cells.length / 6 + 4 * rows.length - 1, 'two corners a cell, and four where a strip begins');
});

// (Thu 31 Dec 2026: laid as shapes of their own, a quarter of a px over the rest of the scroll, the rows had a line a px high and a fifth darker where they began, in one still of twenty on his laptop's size and one of five on a phone's; Chrome smooths the edges of a path so)
test('on a canvas a scroll by a fold is one shape, its rows and the rest of its band together, as far as a front has come too; every place of it is in that, and no place beside it', () => {
  for (const chart of SHEETS) {
    let scrolls = 0, slits = 0, inside = 0, outside = 0; const wrong = [], cx = 12, tiles = sheetCopies({ chartId: SPHERE_CHART_IDS[chart], cx, cy: cx, S: 1, Rpx: cx, W: 2 * cx, H: 2 * cx, ox: 0, oy: 0 }, sheetOf(chart).span);
    // (the last: by the end of the strip the curve of its side goes by on the one hand and the straight way from place to place on the other, which is another copy of the ball)
    for (const [sig, V, lod] of [...['332', 'x', '2*2', '225', '*532', '1', '33'].flatMap((k) => [[k, viewOf(k, chart), 1], [k, anyTurn(), 1], [k, anyTurn(), 2]]), ['*432', [-0.181071, 0.449099, -0.874942, 0.916908, -0.244639, -0.315327, -0.355658, -0.859338, -0.367485], 3]]) for (const g of scrollsOf(sig).group) {
      const { set } = scrollsOf(sig), one = scrollAt(sig, chart, mul3(V, g), lod), { M, L, cells, hand, place, P } = one, last = M.rl.length - 1, S = px[chart]; if (!cells.length) continue; scrolls++;
      const whole = laidOf(one, 0, last, S), f = rnd() * last; assert.equal(whole.length, 1, `${sig} on ${chart}: ${whole.length} shapes`); slits += rowsOf(cells).some((r, i, all) => i && linesOf(cells, r)[0].at(-1)[0] !== linesOf(cells, all[i - 1])[1].at(-1)[0] && r.s0 === all[i - 1].s1) ? 1 : 0;
      for (const [a, b] of [[0, f], [f, last]]) assert.equal(laidOf(one, a, b, S).length, 1, `${sig} on ${chart} from ${a} to ${b}`);
      for (let i = 0; i < 50; i++) {
        // (a place of its band, or one beside that by a tenth to four tenths of its width; and there no other part of the scroll is near)
        const isIn = rnd() < 0.65, a = rnd() * last, b = 0.1 + 0.3 * rnd(), p = place(a, isIn ? 0.03 + 0.94 * rnd() : rnd() < 0.5 ? -b : 1 + b), h = [0, 1, 2].map((c) => P[c] * p[0] + P[3 + c] * p[1] + P[6 + c] * p[2]), [u, v] = seenFrom('S', set.q, set.fr, h).map((x) => x / set.r), d = 0.02;
        if ((hand.end && hand.toKnot(...p) < 1e-3) || (!isIn && [[0, 0], [d, 0], [-d, 0], [0, d], [0, -d]].some(([x, y]) => inScroll(u + x, -v + y)))) continue;
        const z = sheetOf(chart).fromBall(p, [0, 0]), times = tiles.reduce((n, t) => n + windsAbout(whole, t.s * (z[0] - t.u), t.s * (z[1] - t.v)), 0); if (isIn) inside++; else outside++;
        if ((isIn ? ![1, 2].includes(Math.abs(times)) : times !== 0) && toRim(one, chart, p, a) > 0.3) wrong.push(`${sig}, ${lod}: ${times} times, ${isIn ? 'in' : 'beside'} it, at ${z.map((x) => x.toFixed(3))}`);
      }
    }
    assert.ok(scrolls > 25 && slits > 8 && inside > 600 && outside > 300, `${chart}: ${scrolls} scrolls, ${slits} with a fold in them, ${inside} places in, ${outside} beside`);
    assert.equal(wrong.length, 0, `${chart}: ${wrong.length} places are wrong: ${wrong.slice(0, 4).join('; ')}`);
  }
});

/** How far the place (x, y) is from such lines. */
const fromLines = (lines, x, y) => { let least = Infinity; for (const l of lines) for (let i = 1; i < l.length; i++) { const [a, b] = l[i - 1], u = l[i][0] - a, v = l[i][1] - b, f = Math.min(1, Math.max(0, ((x - a) * u + (y - b) * v) / (u * u + v * v || 1))); least = Math.min(least, Math.hypot(a + f * u - x, b + f * v - y)); } return least; };
// (The last arc of the band before the rows left along its own chord until Thu 31 Dec 2026, and the outline had a corner there: 3 degrees in the middle case and up to 25, the arc up to 2 px off as the maps open)
test('the outline of a scroll has no corner where its rows begin: the last arc of the band before them goes on along the curve; and the mesh has it where the canvas has it', (t) => {
  for (const chart of SHEETS) {
    let sum = 0, asked = 0, most = 0;
    for (const sig of ['332', 'x', '2*2', '225', '*532', '1']) for (const V of [viewOf(sig, chart), anyTurn()]) for (const g of scrollsOf(sig).group) {
      const one = scrollAt(sig, chart, mul3(V, g), 1), { M, L, runs, cells, near, place, hand } = one, last = M.rl.length - 1, path = new Path(), Z = [0, 0]; if (!cells.length) continue;
      sidesInto(path, { pts: L, runs, cells, S: 1 }, M);
      // (a run's side is one line of the path, eight parts to an arc: up the left side, and up the outline, which is down the ladder, on the right)
      const sides = path.rows.filter((r) => r.bent); assert.equal(sides.length, runs.length);
      for (let r = 0; r < runs.length; r += 2) for (const [k, end] of [[runs[r], 0], [runs[r + 1] - 1, 1]]) if (end ? near[k + 1] : near[k - 1]) for (const right of [0, 1]) for (let i = 1; i < 8; i++) {
        const line = sides[r + right], [x, y] = line[right ? 8 * (runs[r + 1] - k) - i : 8 * (k - runs[r]) + i]; hand.near(place(k + i / 8, right), x, y, Z); const off = px[chart] * Math.hypot(Z[0] - x, Z[1] - y); sum += off; asked++; most = Math.max(most, off);
      }
    }
    // (some of it along the line: a place of the arc is not the one of the ball's curve at the same share of the way)
    assert.ok(asked > 500 && sum / asked < 0.12 && most < 1.5, `${chart}: ${asked} places, ${(sum / asked).toFixed(3)} px off, the most ${most.toFixed(2)}`);
  }
  const page = swapGlobals({ Path2D: Path }); t.after(() => page.restore());
  // (close by, with a fold in the middle, or the upper end of the strip as near as it can be slid)
  const [W, H] = [1600, 900], turned = (a, b) => { const [c, s, d, e] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)]; return [d, 0, e, s * e, c, -s * d, -c * e, s, c * d]; }; let corners = 0; const off = [];
  for (const chart of SHEETS) for (const sig of ['332', 'x', '*222']) for (const V of [viewOf(sig, chart), turned(0.41, 0.23), turned(1.3, -0.7)]) {
    const { set } = scrollsOf(sig), T = sheetOf(chart), pan = T.half ? T.fromBall(T.knots[0], [0, 0]).map((x) => -x) : [0, -2.2], G = sphereChartGeom(chart, W, H, pan, 8), disc = { sphereChart: chart, sphereGeom: () => G }, lay = (copy, mesh) => { const layout = createClocksLayout(); layout.lay({ set, disc, C: carrier(disc, 'S'), T: V, W, H, kind: 'S', chart, mesh, still: false, rests: true, closed: false, chartKey: chart, zoom: 8 }, [copy], 0.5, null); return layout.laid; };
    for (const copy of clockCopies(set, () => 1, null, 3000)) {
      const canvas = lay(copy, false), mesh = lay(copy, true); if (!mesh.items.flat().some((it) => it.runs?.length > 2)) continue;
      const lines = canvas.paths.flatMap((p) => p.edge.rows), kind = { ink: [0.2, 0.6, 1], part: 1, span: SCROLLS.map(() => null) }, v = createClockMesh().build(mesh, mesh.items.map(() => kind), true, -1, { pass: 'rest' }), xy = new Float32Array(v.buffer, v.byteOffset, v.length);
      // (only its outline is asked for, half a px to either side of the line: every third corner of that)
      for (let i = 0; i < v.length; i += 9) { const [x, y] = [xy[i], xy[i + 1]], d = Math.abs(fromLines(lines, x, y) - 0.5); corners++; if (d > 0.6) off.push(`${sig} on ${chart} at ${x.toFixed(1)}, ${y.toFixed(1)}: ${d.toFixed(2)}`); }
    }
  }
  assert.ok(corners > 5000, String(corners)); assert.equal(off.length, 0, `${off.length} of ${corners} corners of the mesh's outline are beside the canvas's: ${off.slice(0, 4).join('; ')}`);
});
