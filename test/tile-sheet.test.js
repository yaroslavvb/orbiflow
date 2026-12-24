// tile-sheet.test.js — a tile's whole picture as one mesh, as fine as its copy is large (src/tile-sheet.js).
//
// His notes: "I'm looking at Klein Quartic in the quotient view, and it's kind of slow" (Tue 22 Dec 2026, 14:07); "the
// quotient view looks nice, but it's extremely slow; it's like 29 frames per second on my iPad" (Sat 19 Dec, 15:15). The
// sheets are asked here of the geometry alone: that they hold every piece and every line, that they are the same picture at
// every fineness, and that a copy of a few pixels is a few corners. test/chain-gl-sheets.test.js asks what a frame sends to the card.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, decode } from '../src/model.js';
import { subtilingOf } from '../src/subtiling.js';
import { pantsOf } from '../src/pants-print.js';
import { areaOf, normalsOf } from '../src/hyp-pieces.js';
import { apply, mul, triArea } from '../src/hyp.js';
import { radialR, radialDr, radialAcross, radialEnds } from '../src/radial-chart.js';
import { sheetOf, sheetLevelFor, stepAt, indexAt, leastOn, levelMesh, cutPiece, SHEET_STRIDE, SHEET_INKS, SHEET_LOOKS } from '../src/tile-sheet.js';

/** Klein's quartic as the famous list opens it, the view of his note (its widths and its choices are in the address). */
const KLEIN = 'k=ooo&p=adC.beA.cfB.def&c=3.93594624883_0.375_1_o0/3.93594624883_0.375_2_o1/3.93594624883_0.375_3_o2/3.93594624883_0.375_0/3.93594624883_0.375_0/3.93594624883_0.375_0';
/** One of every kind of surface these layers are laid on: triangles, mirrors, handles, crosscaps, cusps, open ends, a mirror with corners, the famous shapes. */
const QUOTIENTS = ['*842', '*237', '444', '3333', 'oo', 'oooo', 'ooooooo', '*2223', '4*3', 'xxx', '22f', 'fff', '23i', 'iii', 'oiii'];
const PANTS = ['237', 'ooo', '3333', 'fff', '23i', '*2223'];
/** Cuts that bring mirror images of tiles, whose pieces come clockwise. */
const CROSS = ['ooo', '3333', '22ii', 'off'];

const layers = [...QUOTIENTS.map((sig) => [`the Quotient of ${sig}`, () => subtilingOf(makeModel(sig))]), ['the Quotient at Klein\'s shape', () => subtilingOf(decode(KLEIN))],
  ...PANTS.map((sig) => [`the Pants of ${sig}`, () => pantsOf(makeModel(sig), 'own')]),
  ...CROSS.map((sig) => [`the Pants of ${sig}, cut across`, () => pantsOf(makeModel(sig), 'cross')])];
const sheets = new Map(layers.map(([name, make]) => { const entries = make(); return [name, { entries, sheets: Array.from(entries, (e) => (e && e.length ? sheetOf(e) : null)) }]; }));
const each = (f) => { for (const [name, { sheets: list }] of sheets) list.forEach((s, k) => { if (s) f(s, `${name}, entry ${k}`); }); };

const turn = (a) => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1];
const slide = (d) => [Math.cosh(d), 0, Math.sinh(d), 0, 1, 0, Math.sinh(d), 0, Math.cosh(d)];
const places = [[1.2, 0.7, 0], [2, -1.3, 2.1], [2.6, 2.9, -0.4], [0.3, 1.9, 1.1]].map(([d, a, b]) => mul(turn(b), mul(slide(d), turn(a))));
/**
 * The three charts that bend lines and keep angles, one px to their unit: where a point stands; `near`, how large a copy is drawn at its nearest
 * place, as the bend of its sides goes by it (chain-gl-sheets.js, nearPx); `some`, a place of the chart by two numbers from 0 to 1; the point that
 * stands there; and the scale there.
 */
const CHARTS = {
  disc: {
    at: (p) => [p[0] / (1 + p[2]), p[1] / (1 + p[2])], near: (hull, T) => { const z = leastOn(hull, T[6], T[7], T[8], 1); return z < 2 ? 0.1925 : Math.sqrt((z - 1) / (z + 1)) / (1 + z); },
    some: (u, v) => [0.98 * Math.sqrt(u) * Math.cos(6.2832 * v), 0.98 * Math.sqrt(u) * Math.sin(6.2832 * v)], point: ([x, y]) => { const r = x * x + y * y; return [2 * x / (1 - r), 2 * y / (1 - r), (1 + r) / (1 - r)]; }, scale: ([x, y]) => (1 - x * x - y * y) / 2,
  },
  uhp: {
    at: (p) => [p[0] / (p[2] - p[1]), 1 / (p[2] - p[1])], near: (hull, T) => 1 / leastOn(hull, T[6] - T[3], T[7] - T[4], T[8] - T[5], 0),
    some: (u, v) => [2 * u - 1, 1.2 * v + 0.02], point: ([x, y]) => { const r = x * x + y * y; return [x / y, (r - 1) / (2 * y), (r + 1) / (2 * y)]; }, scale: ([, y]) => y,
  },
  band: {
    at: (p) => [Math.asinh(p[0] / Math.hypot(1, p[1])), Math.atan(p[1])], near: (hull, T) => { const y = leastOn(hull, T[3], T[4], T[5], -1); return y < 1 ? 0.5 : y / (1 + y * y); },
    some: (u, v) => [4 * u - 2, 3 * v - 1.5], point: ([x, y]) => [Math.sinh(x) / Math.cos(y), Math.tan(y), Math.cosh(x) / Math.cos(y)], scale: ([, y]) => Math.cos(y),
  },
};
const rnd = (seed) => { let v = seed; return () => (v = (v * 1103515245 + 12345) % 2147483648) / 2147483648; };
/** Is x in the triangle a b c, whichever way that runs? */
const holds = (a, b, c, x) => { const u = turned([a, b, x]), v = turned([b, c, x]), w = turned([c, a, x]); return (u >= 0 && v >= 0 && w >= 0) || (u <= 0 && v <= 0 && w <= 0); };
/** A piece of a sheet as a level cuts it: its corners as points, its triangles, and the steps of its rim: { side, u: how far along it the middle of the step is, size }. */
const cutAt = (s, p, level) => {
  const { P, T, first } = cutPiece(p, stepAt(s, level)), steps = [];
  p.rim.forEach((e, i) => { const n = first[i + 1] - first[i]; for (let j = 0; j < n; j++) steps.push({ side: e.side, u: e.t0 + ((e.t1 - e.t0) * (j + 0.5)) / n, size: e.size / n }); });
  return { P: Array.from({ length: P.length / 3 }, (_, k) => Array.from(P.subarray(3 * k, 3 * k + 3))), T, steps };
};
const turned = ([a, b, c]) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

test('every piece and every line of a layer that is laid tile by tile goes into its tile\'s sheet, with its ink and its look', () => {
  for (const [name, { entries, sheets: list }] of sheets) {
    assert.ok(entries.byTile, `${name} is laid tile by tile`);
    entries.forEach((e, k) => {
      if (!e || !e.length) return;
      const s = list[k];
      assert.ok(s, `${name}, entry ${k}: ${e.length} strands and no sheet`);
      assert.ok(s.inks.length <= SHEET_INKS && s.looks.length <= SHEET_LOOKS, `${name}, entry ${k}: ${s.inks.length} inks, ${s.looks.length} looks`);
      const fills = e.filter((q) => q.look === 'fill'), lines = e.filter((q) => q.look !== 'fill');
      assert.equal(s.pieces.length, fills.length, `${name}, entry ${k}`);
      assert.equal(s.lines.length, lines.length, `${name}, entry ${k}`);
      const inkOf = (i) => s.inks[i].hex, sorted = (l) => l.sort().join();
      assert.equal(sorted(s.pieces.map((p) => inkOf(p.ink) + inkOf(p.flip))), sorted(fills.map((q) => q.color + (q.flipColor || q.color))));
      assert.equal(sorted(s.lines.map((l) => inkOf(l.ink) + inkOf(l.flip) + s.looks[l.look].rib + s.looks[l.look].wmax)), sorted(lines.map((q) => q.color + (q.flipColor || q.color) + q.rib + q.wmax)));
      assert.deepEqual(s.lines.map((l) => l.bold), s.lines.map((l) => l.bold).sort((a, b) => a - b), 'the thin lines stand before the bold ones');
      assert.equal(sheetOf(e), s, 'a sheet is made once');
    });
  }
  assert.equal(sheetOf(null), null);
  // (a strand of another print's is no part of a sheet, and the whole entry is then left to the painter there was)
  assert.equal(sheetOf(Object.assign([Object.assign([[0, 0, 1], [0.1, 0, Math.hypot(1, 0.1)]], { look: 'fill', color: '#123456' })], { strands: true })), null);
});

test('the triangles of a piece are the piece, at every fineness', () => {
  each((s, name) => {
    for (let l = 0; l <= Math.min(8, s.most); l++) {
      const h = stepAt(s, l);
      for (const p of s.pieces) {
        const { P, T, steps } = cutAt(s, p, l);
        let sum = 0;
        for (let k = 0; k < T.length; k += 3) sum += triArea(P[T[k]], P[T[k + 1]], P[T[k + 2]]);
        assert.equal(T.length / 3, P.length - 2, `${name}: no corner stands inside a piece`);
        assert.equal(steps.length, P.length, name);
        if (s.straight) assert.ok(Math.abs(sum - areaOf(P)) < 1e-5, `${name}, level ${l}: ${sum} of ${areaOf(P)}`);
        for (const { size } of steps) assert.ok(size <= h * (1 + 1e-6), `${name}, level ${l}: a chord of ${size}, and ${h} at most`);
      }
      const m = levelMesh(s, l), n = indexAt(s, l);
      assert.deepEqual([m.fills, m.thin + m.bold], [n.fills, n.lines], `${name}, level ${l}: the painter knows what a mesh holds before it is made`);
    }
  });
});

test('a side takes no more steps than its copy asks for: until 24 Dec 2026 twice as many, for it was halved and so was the chord', () => {
  let laid = 0, asked = 0;
  each((s, name) => {
    if (s.pieces.length > 40) return;
    for (const px of [9, 35, 140, 600]) {
      // (a chord that stands a fifth of a pixel off where the picture has px to the unit)
      const h = Math.sqrt((8 * 0.2) / px), level = sheetLevelFor(s, px);
      if (level === s.most) continue;
      for (const p of s.pieces) {
        const { first } = cutPiece(p, stepAt(s, level));
        p.rim.forEach((e, i) => { const n = first[i + 1] - first[i]; laid += n; asked += Math.max(1, e.size / h); assert.ok(n <= Math.SQRT2 * (e.size / h) + 1, `${name} at ${px} px: ${n} steps for ${(e.size / h).toFixed(2)}`); });
      }
    }
  });
  assert.ok(asked > 1000 && laid < 1.45 * asked, `${laid} steps, and ${asked.toFixed(0)} would do`);
});

test('a piece has a soft edge along every side but those that a later piece of its tile is laid over', () => {
  let covered = 0, all = 0;
  each((s, name) => {
    const N = s.pieces.map((p) => normalsOf(p.rim.map((e) => e.from)));
    s.pieces.forEach((p, i) => p.rim.forEach((e) => {
      all++;
      if (!e.covered) return;
      covered++;
      // (a place a little beyond the middle of the side, away from the piece's own middle)
      const m = e.side.at(0.5), c = p.rim.reduce((q, x) => q.map((v, k) => v + x.from[k]), [0, 0, 0]), k = -1e-4, q = m.map((v, a) => v + k * (c[a] / c[2] - m[a] / m[2]) * m[2]), z = Math.sqrt(q[2] ** 2 - q[0] ** 2 - q[1] ** 2), x = q.map((v) => v / z);
      const inside = (n) => n.every((l) => l[0] * x[0] + l[1] * x[1] - l[2] * x[2] <= 1e-9 * x[2]);
      assert.ok(!inside(N[i]), `${name}: the place lies beyond the side`);
      assert.ok(N.some((n, j) => j > i && inside(n)), `${name}, piece ${i}: nothing is laid over the edge it leaves out`);
    }));
  });
  assert.ok(covered > 0.25 * all, `${covered} of ${all} sides`);
});

test('a piece that comes clockwise is laid as any other: its triangles all run one way, and cover it once', () => {
  const at = (p) => [p[0] / p[2], p[1] / p[2]];                     // (Klein's disc: a side is straight there)
  let come = 0;
  for (const { entries } of sheets.values()) for (const e of entries) for (const q of e || []) if (q.look === 'fill' && q.reduce((sum, p, i) => sum + turned([[0, 0], at(p), at(q[(i + 1) % q.length])]), 0) < 0) come++;
  assert.ok(come > 20, `${come} pieces come clockwise: the rule is asked where it bites`);
  each((s, name) => {
    for (const p of s.pieces) if (s.straight) { const { P, T } = cutAt(s, p, 0); for (let k = 0; k < T.length; k += 3) assert.ok(turned([at(P[T[k]]), at(P[T[k + 1]]), at(P[T[k + 2]])]) > -1e-12, `${name}: a triangle lies turned`); }
  });
});

/** The sheets as a frame wants them: each at some places of the three charts, at the fineness that the painter would give it there. */
const asDrawn = (list, f, sizes = [40, 900]) => each((s, name) => {
  if (!list(name, s) || !s.hull) return;
  for (const [chart, { at, near }] of Object.entries(CHARTS)) for (const T of places) for (const size of sizes) {
    const level = sheetLevelFor(s, near(s.hull, T) * size);
    f(s, { at: (p) => at(apply(T, p)), T, chart, size, level, name: `${name}, ${chart}, level ${level}` });
  }
});

test('no chord stands off the side it stands for by more than a fifth of a pixel, in the disc, the half-plane and the band, however large the copy', () => {
  let worst = 0, many = 0;
  const off = ([x, y], [ax, ay], [bx, by]) => Math.abs((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / (Math.hypot(bx - ax, by - ay) || 1);
  asDrawn((name, s) => s.pieces.length < 40, (s, { at, size, level, name }) => {
    for (const p of s.pieces) {
      const cut = cutAt(s, p, level), P = cut.P.map(at);
      cut.steps.forEach(({ side, u }, i) => {
        const d = off(at(side.at(u)), P[i], P[(i + 1) % P.length]) * size;
        worst = Math.max(worst, d); many++;
        assert.ok(d < 0.21, `${name}: ${d.toFixed(3)} px`);
      });
    }
  });
  assert.ok(many > 2000 && worst > 0.05, `${many} chords, the worst ${worst} px: the rule is asked where it bites`);
});

test('every pixel is laid by the piece it lies in: no triangle is turned over by a chart or a motion, and none leaves its piece, on tiles with cusps too', () => {
  const inv = (T) => [T[0], T[3], -T[6], T[1], T[4], -T[7], -T[2], -T[5], T[8]], roll = rnd(7);
  let asked = 0, inside = 0;
  asDrawn((name, s) => s.pieces.length < 14 && s.straight, (s, { at, T, chart, size, level, name }) => {
    const Ti = inv(T), pieces = s.pieces.map((p) => { const cut = cutAt(s, p, level); return { P: cut.P.map(at), T: cut.T, N: normalsOf(p.rim.map((e) => e.from)) }; });
    if (s.bounds.maxR <= 4) for (const { P, T: tri } of pieces) for (let k = 0; k < tri.length; k += 3) assert.ok(turned([P[tri[k]], P[tri[k + 1]], P[tri[k + 2]]]) > -1e-12, `${name}: a triangle lies turned`);
    for (let i = 0; i < 60; i++) {
      const { some, point, scale } = CHARTS[chart], x = some(roll(), roll()), q = apply(Ti, point(x));
      asked++;
      for (const { P, T: tri, N } of pieces) {
        // (how far within the piece it lies, in the plane: the least over its sides; a normal's sign is out of the piece)
        const deep = N.reduce((m, n) => Math.min(m, -(n[0] * q[0] + n[1] * q[1] - n[2] * q[2])), Infinity), px = Math.abs(Math.asinh(deep)) * size * scale(x);
        let over = 0;
        for (let k = 0; k < tri.length; k += 3) if (holds(P[tri[k]], P[tri[k + 1]], P[tri[k + 2]], x)) over++;
        if (deep > 0) inside++;
        if (px > 0.3) assert.equal(over, deep > 0 ? 1 : 0, `${name}: a place ${px.toFixed(1)} px ${deep > 0 ? 'within' : 'outside'} a piece is laid ${over} times`);
      }
    }
  }, [900]);
  assert.ok(asked > 3000 && inside > 300, `${asked} places, ${inside} of them in a piece of the copy`);
});

test('a line of the plane bends in a radial view by no more than the view\'s scale there, so the rule of the chords holds in it too', () => {
  for (const [kind, reaches] of [[0, [2, 5, 9]], [1, [2, 6, 12]], [2, [2, 5, 8]], [3, [1, 2.5, 4]]]) for (const a of reaches) {
    // (the point s along the line whose foot lies d from the middle, one px to the rim's radius)
    const at = (d, s) => { const x = Math.sinh(s), y = Math.sinh(d) * Math.cosh(s), sh = Math.hypot(x, y), rho = Math.asinh(sh), r = radialR(kind, a, rho); return [(r * x) / sh, (r * y) / sh, rho]; };
    for (let d = 0.01; d < 5; d *= 1.3) for (let s = 0; s < 5; s += 0.1) {
      const h = 1e-3, p = at(d, s), q = at(d, s - h), r = at(d, s + h);
      if (p[2] > (radialEnds(kind) ? a : 7)) continue;
      const tx = r[0] - q[0], ty = r[1] - q[1], bend = Math.abs((q[0] + r[0] - 2 * p[0]) * ty - (q[1] + r[1] - 2 * p[1]) * tx) / (h * h * Math.hypot(tx, ty));
      assert.ok(bend <= 1.01 * Math.max(radialDr(kind, a, p[2]), radialAcross(kind, a, p[2])), `view ${kind}, reach ${a}: a bend of ${bend} at ${p[2]}`);
    }
  }
});

test('a copy of a few pixels is the corners of its pieces and no more, and a larger one is never coarser', () => {
  each((s, name) => {
    assert.equal(sheetLevelFor(s, 0.01), 0, name);
    let was = 0;
    for (let k = 1; k < 1e7; k *= 1.7) { const l = sheetLevelFor(s, k); assert.ok(l >= was && l <= s.most, `${name}: level ${l} at ${k}`); was = l; }
    assert.equal(sheetLevelFor(s, Infinity), s.most, name);
    const least = levelMesh(s, 0);
    assert.equal(least.bytes.byteLength, least.corners * SHEET_STRIDE);
    assert.equal(least.index.length, least.fills + least.thin + least.bold);
    assert.ok(Math.max(...least.index) < least.corners, name);
    // (the pieces' triangles, the soft edge round each, and a strip a line: until 22 Dec 2026 three to five hundred corners a strand)
    assert.ok(least.corners <= 13 * s.pieces.length + 4 * s.lines.length + 8 * s.pieces.reduce((n, p) => n + p.rim.filter((e) => !e.side.straight).length, 0), `${name}: ${least.corners} corners for ${s.pieces.length} pieces and ${s.lines.length} lines`);
  });
  const klein = sheets.get('the Quotient at Klein\'s shape').sheets.filter(Boolean), corners = klein.map((s) => levelMesh(s, 0).corners);
  assert.ok(Math.max(...corners) < 1200, `Klein's shape: ${corners}`);
});

test('how near a tile comes to a place, to a point at infinity and to a line is what trying its points says', () => {
  each((s, name) => {
    if (!s.hull || s.bounds.maxR > 4) return;
    const tried = s.pieces.flatMap((p) => [...new Set(p.rim.map((e) => e.side))].flatMap((side) => Array.from({ length: 24 }, (_, i) => side.at(i / 24)))), least = (l) => l.reduce((a, b) => Math.min(a, b), Infinity);
    for (const T of places) for (const [row, of] of [[[T[6], T[7], T[8]], 1], [[T[6] - T[3], T[7] - T[4], T[8] - T[5]], 0], [[T[3], T[4], T[5]], -1]]) {
      const got = leastOn(s.hull, ...row, of), h = tried.map((p) => row[0] * p[0] + row[1] * p[1] + row[2] * p[2]);
      const by = of < 0 ? (h.some((v) => v < 0) && h.some((v) => v > 0) ? 0 : least(h.map(Math.abs))) : least(h);
      // (never farther than any point that was tried: the copy would be drawn too coarse. And not much nearer than the best of them)
      assert.ok(got <= by + 1e-9, `${name}, ${of}: ${got}, and a point at ${by}`);
      assert.ok(of > 0 && got === 1 ? true : got >= by - 0.12 * Math.max(1, by), `${name}, ${of}: ${got} for ${by}`);
    }
  });
});
