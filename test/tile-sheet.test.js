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
import { sheetOf, sheetLevelFor, leastOn, levelMesh, SHEET_STRIDE, SHEET_INKS, SHEET_LOOKS } from '../src/tile-sheet.js';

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
/** The two charts that bend lines and keep angles, one unit wide: the disc, and the half-plane. */
const CHARTS = { disc: { at: (p) => [p[0] / (1 + p[2]), p[1] / (1 + p[2])] }, uhp: { at: (p) => [p[0] / (p[2] - p[1]), 1 / (p[2] - p[1])] } };
const rnd = (seed) => { let v = seed; return () => (v = (v * 1103515245 + 12345) % 2147483648) / 2147483648; };
/** Is x in the triangle a b c, whichever way that runs? */
const holds = (a, b, c, x) => { const u = turned([a, b, x]), v = turned([b, c, x]), w = turned([c, a, x]); return (u >= 0 && v >= 0 && w >= 0) || (u <= 0 && v <= 0 && w <= 0); };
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
    for (let l = 0; l <= Math.min(4, s.most); l++) {
      levelMesh(s, l);
      for (const p of s.pieces) {
        let sum = 0;
        for (let k = 0; k < p.T.length; k += 3) sum += triArea(p.P[p.T[k]], p.P[p.T[k + 1]], p.P[p.T[k + 2]]);
        assert.equal(p.T.length / 3, p.rim.length - 2, `${name}: no corner stands inside a piece`);
        if (p.rim.every((e) => e.side.straight)) assert.ok(Math.abs(sum - areaOf(p.rim.map((e) => p.P[e.a]))) < 1e-5, `${name}, level ${l}: ${sum} of ${areaOf(p.rim.map((e) => p.P[e.a]))}`);
        for (const e of p.rim) assert.ok(l === 0 || e.len * (e.t1 - e.t0) <= (s.longest / 2 ** l) * (1 + 1e-6), `${name}, level ${l}: a chord of ${e.len * (e.t1 - e.t0)}`);
      }
    }
  });
});

test('a piece that comes clockwise is laid as any other: its triangles all run one way, and cover it once', () => {
  const at = (p) => [p[0] / p[2], p[1] / p[2]];                     // (Klein's disc: a side is straight there)
  let come = 0;
  for (const { entries } of sheets.values()) for (const e of entries) for (const q of e || []) if (q.look === 'fill' && q.reduce((sum, p, i) => sum + turned([[0, 0], at(p), at(q[(i + 1) % q.length])]), 0) < 0) come++;
  assert.ok(come > 20, `${come} pieces come clockwise: the rule is asked where it bites`);
  each((s, name) => {
    levelMesh(s, 0);
    for (const p of s.pieces) if (s.straight) for (let k = 0; k < p.T.length; k += 3) assert.ok(turned([at(p.P[p.T[k]]), at(p.P[p.T[k + 1]]), at(p.P[p.T[k + 2]])]) > -1e-12, `${name}: a triangle lies turned`);
  });
});

/** How large a copy is drawn at its nearest place, as the bend of its sides goes by it, one px to the chart's unit (chain-gl-sheets.js, nearPx). */
const nearest = (s, chart, T) => {
  if (chart === 'uhp') return 1 / leastOn(s.hull, T[6] - T[3], T[7] - T[4], T[8] - T[5], 0);
  const z = leastOn(s.hull, T[6], T[7], T[8], 1);
  return z < 2 ? 0.1925 : Math.sqrt((z - 1) / (z + 1)) / (1 + z);
};
/** The sheets as a frame wants them: each at some places of both charts, at the fineness that the painter would give it there. */
const asDrawn = (list, f, sizes = [40, 900]) => each((s, name) => {
  if (!list(name, s) || !s.hull) return;
  for (const [chart, { at }] of Object.entries(CHARTS)) for (const T of places) for (const size of sizes) {
    const level = sheetLevelFor(s, nearest(s, chart, T) * size);
    levelMesh(s, level);
    if (s.cut === level) f(s, { at: (p) => at(apply(T, p)), T, chart, size, level, name: `${name}, ${chart}, level ${level}` });      // (where a finer one was made before, the chords are shorter)
  }
});

test('no chord stands off the side it stands for by more than a fifth of a pixel, in the disc and in the half-plane, however large the copy', () => {
  let worst = 0, many = 0;
  const off = ([x, y], [ax, ay], [bx, by]) => Math.abs((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / (Math.hypot(bx - ax, by - ay) || 1);
  asDrawn((name, s) => s.pieces.length < 40, (s, { at, size, name }) => {
    for (const p of s.pieces) {
      const P = p.rim.map((e) => at(p.P[e.a]));
      p.rim.forEach((e, i) => {
        const d = off(at(e.side.at((e.t0 + e.t1) / 2)), P[i], P[(i + 1) % P.length]) * size;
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
  asDrawn((name, s) => s.pieces.length < 14 && s.straight, (s, { at, T, chart, size, name }) => {
    const Ti = inv(T), pieces = s.pieces.map((p) => ({ P: p.P.map(at), T: p.T, N: normalsOf(p.rim.map((e) => p.P[e.a])) }));
    if (s.bounds.maxR <= 4) for (const { P, T: tri } of pieces) for (let k = 0; k < tri.length; k += 3) assert.ok(turned([P[tri[k]], P[tri[k + 1]], P[tri[k + 2]]]) > -1e-12, `${name}: a triangle lies turned`);
    for (let i = 0; i < 60; i++) {
      const x = [2 * roll() - 1, chart === 'uhp' ? 1.2 * roll() + 0.02 : 2 * roll() - 1], r = x[0] ** 2 + x[1] ** 2;
      if (chart === 'disc' && r > 0.96) continue;
      const q = apply(Ti, chart === 'uhp' ? [x[0] / x[1], (r - 1) / (2 * x[1]), (r + 1) / (2 * x[1])] : [2 * x[0] / (1 - r), 2 * x[1] / (1 - r), (1 + r) / (1 - r)]);
      asked++;
      for (const { P, T: tri, N } of pieces) {
        // (how far within the piece it lies, in the plane: the least over its sides; a normal's sign is out of the piece)
        const deep = N.reduce((m, n) => Math.min(m, -(n[0] * q[0] + n[1] * q[1] - n[2] * q[2])), Infinity), px = Math.abs(Math.asinh(deep)) * size * (chart === 'uhp' ? x[1] : (1 - r) / 2);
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
