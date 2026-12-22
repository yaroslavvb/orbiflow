// pants-flat.test.js — the "Pants" layer on the flat surfaces that a cut parts in two (src/pants-flat.js).
//
// His note, typed Sat 19 Dec 2026 on the layer's first evening: "why don't I have this view showing up for *2222?
// Pairs of pants should apply here no?" What is held here, for 2222, ∗2222 and 2∗22 in every cut they have and at
// shapes across their sliders: the picture the flat painters lay (every feature's entry at every copy of it) fills
// the plane in the pieces' colours, a pair of pants being a band between two copies of the cut; nothing in it changes
// under the surface's own motions; the cuts and the mirrors are drawn where they are; the strands are ones the
// painters' smooth curve keeps straight; and no cut leaps or leaves under a slider.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeModel, setLen, setTw, rangeOf } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { modelOf, invMove } from '../src/flat.js';
import { AREA } from '../src/flat.js';
import { apply } from '../src/hyp.js';
import { printOf } from '../src/prints.js';
import { subdivideE2 } from '../src/smooth.js';
import { PANTS_CUTS, hasPants, pantsCutNames, pantsCutState } from '../src/pants-cuts.js';
import { pantsOf, pantsInfo, PANTS_PALETTE, PANTS_INK } from '../src/pants-print.js';
import { hasPantsFlat, pantsCutNamesFlat, flatCells } from '../src/pants-flat.js';
import { EUCLID_WALLPAPERS, EUCLID_FRIEZES } from '../src/euclid-rosette.js';
import { fullAddress, lookOf } from '../src/page-address.js';
import { uiSrc } from './support/page-src.js';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const FLAT = ['2222', '*2222', '2*22'];
/** A model at a length (and, the pillow, a twist) of its sliders. */
function shaped(sig, len, tw = 0) {
  const m = makeModel(sig);
  if (len !== undefined) setLen(m, 1, len);
  if (tw) setTw(m, 1, tw);
  return m;
}
/** The shapes each is tried at: its default, the two ends of its Length, and for the pillow some twists. */
const SHAPES = {
  2222: [[undefined, 0], [0.8, 0], [5, 0], [2, 0.3], [2, -0.5], [1.3, 0.17], [3.4, -0.41]],
  '*2222': [[undefined], [0.8], [5], [1.9]],
  '2*22': [[undefined], [0.8], [5], [2.6]],
};

const inside = (poly, x) => {
  let odd = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > x[1]) !== (b[1] > x[1]) && x[0] < ((b[0] - a[0]) * (x[1] - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd;
  }
  return odd;
};
const moved = (T, s) => s.map((p) => apply(T, p));

/**
 * The picture as the flat painters lay it (euclid-draw.js, paintCollarsEuclid): the features from the last to the
 * first, each one's entry at every copy of it, a strand after the one before it. Gives the colour of the fill
 * painted last over the point x of the picture, or null where no fill lies.
 */
function painted(m, out, sc, x) {
  let col = null;
  for (let f = out.length - 1; f >= 0; f--) {
    for (const s of out[f]) {
      if (s.look !== 'fill') continue;
      for (const c of sc.cones) if (c.f === f && inside(moved(c.T, s), x)) col = s.color;
    }
  }
  return col;
}

/** The surface's own motions that make all the others (with the lattice): as maps of the model's plane. */
function motions(m) {
  if (!m.euclid) {
    const mo = modelOf(m.st);
    return [...mo.pts.map((c) => (x) => [2 * c[0] - x[0], 2 * c[1] - x[1]]), (x) => [x[0] + mo.v1[0], x[1] + mo.v1[1]], (x) => [x[0] + mo.v2[0], x[1] + mo.v2[1]]];
  }
  const a = m.st.len;
  if (m.st.key === '*2222') { const b = AREA / a; return [(x) => [-x[0], x[1]], (x) => [x[0], -x[1]], (x) => [2 * a - x[0], x[1]], (x) => [x[0], 2 * b - x[1]]]; }
  const b = (2 * AREA) / a;
  return [(x) => [-x[0], x[1]], (x) => [x[0], -x[1]], (x) => [a - x[0], b - x[1]], (x) => [x[0] + a, x[1] + b]];
}
const toModel = (m, x) => { const p = apply(invMove(m.st.view), [x[0], x[1], 1]); return [p[0], p[1]]; };
const toPicture = (m, x) => { const p = apply(m.st.view, [x[0], x[1], 1]); return [p[0], p[1]]; };

/** Which pair of pants holds the model's point x, by the cut's own formula, and how far x is from the cut. */
function pieceAt(m, cut, x) {
  if (!m.euclid) {
    const mo = modelOf(m.st), [p, q] = { own: [1, 0], linked: [0, 1], cross: [1, 1] }[cut];
    const w = [p * mo.v1[0] + q * mo.v2[0], p * mo.v1[1] + q * mo.v2[1]], len = Math.hypot(w[0], w[1]), n = [-w[1] / len, w[0] / len];
    const o = mo.pts[m.st.pair[0]], v = ((x[0] - o[0]) * n[0] + (x[1] - o[1]) * n[1]) / (AREA / len), r = Math.round(v);
    return { piece: ((r % 2) + 2) % 2, off: (0.5 - Math.abs(v - r)) * (AREA / len) };
  }
  const a = m.st.len, plate = m.st.key === '*2222', b = ((plate ? 1 : 2) * AREA) / a;
  // (folded into the rectangle of mirrors a by b)
  const fold = (t, s) => { const u = ((t % (2 * s)) + 2 * s) % (2 * s); return u > s ? 2 * s - u : u; };
  const X = fold(x[0], a), Y = fold(x[1], b), across = cut === 'across';
  if (plate) return across ? { piece: X < a / 2 ? 0 : 1, off: Math.abs(X - a / 2) } : { piece: Y < b / 2 ? 0 : 1, off: Math.abs(Y - b / 2) };
  const t = across ? X / a : Y / b, d = Math.abs(t - 0.5);
  return { piece: d < 0.25 ? 1 : 0, off: Math.abs(d - 0.25) * (across ? a : b) };
}

/** Points of the picture, the same every run. */
function* samples(n, R, seed = 7) {
  let s = seed;
  const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  for (let i = 0; i < n; i++) yield [(2 * rnd() - 1) * R, (2 * rnd() - 1) * R];
}

test('where the layer is listed among the flat surfaces, and what each one\'s slider steps through', () => {
  assert.deepEqual([...PANTS_CUTS], ['own', 'linked', 'paired', 'chain', 'chain2', 'cross', 'across']);
  for (const sig of FLAT) {
    const m = makeModel(sig);
    assert.ok(hasPantsFlat(m) && hasPants(m), `${sig}: a cut parts it in two pairs of pants`);
    assert.deepEqual([...pantsCutNames(m)], [...pantsCutNamesFlat(m)]);
    for (const name of pantsCutNames(m)) assert.ok(PANTS_CUTS.includes(name), `${sig}: ${name} is one of the slider's names`);
    assert.equal(pantsCutState(m, 'linked'), null, `${sig}: no tree of pairs of pants is asked for (the cut is a formula)`);
  }
  assert.deepEqual([...pantsCutNames(makeModel('2222'))], ['own', 'linked', 'cross'], 'the pillow: round its waist, and round a cone point of either fold with one of the other, both ways');
  assert.deepEqual([...pantsCutNames(makeModel('*2222'))], ['own', 'across'], 'the rectangle of mirrors: an arc along the slider\'s side, and the arc across it');
  assert.deepEqual([...pantsCutNames(makeModel('2*22'))], ['own', 'across']);
  // (every other flat surface is one pair of pants, a mirror's polygon that nothing cuts, a tube or a strip)
  const others = [...EUCLID_WALLPAPERS, ...EUCLID_FRIEZES, '7•', '*7•'].filter((k) => !FLAT.includes(k));
  assert.equal(others.length, 14 + 7 + 2, 'the other fourteen wallpapers, the seven friezes and two rosettes');
  for (const sig of others) {
    const m = makeModel(sig);
    assert.equal(m.kind, 'E', sig);
    assert.equal(hasPants(m), false, `${sig}: nothing for a cut to part in two`);
    assert.deepEqual(pantsOf(m), [], `${sig}: and the layer is nothing there`);
    assert.equal(pantsInfo(m), null);
    assert.deepEqual([...pantsCutNames(m)], []);
  }
});

test('the picture the painters lay fills the plane in the pieces\' colours: a pair of pants is a band between two copies of the cut', () => {
  for (const sig of FLAT) for (const [len, tw] of SHAPES[sig]) {
    const m = shaped(sig, len, tw), sc = scene(m, 5.5, { cache: false });
    for (const cut of pantsCutNames(m)) {
      const out = printOf(m, null, 'pants', { cut }), label = `${sig} len ${m.st.len} tw ${m.st.tw || 0}, ${cut}`;
      assert.equal(out.cut, cut, label);
      assert.equal(out.length, sig === '2*22' ? 3 : 4, `${label}: an entry for each feature`);
      let seen = [0, 0], tones = new Set();
      for (const x of samples(260, 2.6)) {
        const want = pieceAt(m, cut, toModel(m, x));
        if (want.off < 0.012) continue;                                      // (on the cut's line: the ink is there)
        const got = painted(m, out, sc, x);
        assert.ok(got, `${label}: the ground shows at ${x.map((v) => v.toFixed(3))}`);
        const at = PANTS_PALETTE[want.piece].findIndex((c) => c === got);
        assert.ok(at >= 0, `${label}: at ${x.map((v) => v.toFixed(3))} the colour ${got} is not of the pair of pants ${want.piece}`);
        seen[want.piece]++; tones.add(want.piece + ':' + at);
      }
      assert.ok(seen[0] > 40 && seen[1] > 40, `${label}: both pairs of pants are in the picture (${seen})`);
      // (the tones: two for a pair of pants whose front and back no mirror of the surface swaps, one where one does)
      const two = (piece) => tones.has(piece + ':0') && tones.has(piece + ':1');
      if (sig === '2222') assert.ok(two(0) && two(1), `${label}: front and back of both`);
      if (sig === '*2222') assert.ok(!tones.has('0:1') && !tones.has('1:1'), `${label}: one tone, a mirror carries each half onto its other half`);
      if (sig === '2*22') assert.ok(!tones.has('0:1') && two(1), `${label}: the corners' piece in one tone, the cone point's in two`);
    }
  }
});

test('nothing in the picture changes under the surface\'s own motions (his rule of 17 Nov: a pattern has its signature\'s symmetry)', () => {
  for (const sig of FLAT) for (const [len, tw] of SHAPES[sig].slice(0, 5)) {
    const m = shaped(sig, len, tw), sc = scene(m, 7.5, { cache: false }), gs = motions(m);
    for (const cut of pantsCutNames(m)) {
      const out = pantsOf(m, cut), label = `${sig} len ${m.st.len} tw ${m.st.tw || 0}, ${cut}`;
      let tried = 0;
      for (const x of samples(70, 1.5, 11)) {
        const xm = toModel(m, x), near = (y) => pieceAt(m, cut, y).off < 0.02 || nearTone(m, cut, y);
        if (near(xm)) continue;
        const here = painted(m, out, sc, x);
        for (const g of gs) {
          const ym = g(xm);
          assert.equal(painted(m, out, sc, toPicture(m, ym)), here, `${label}: the colour at ${xm.map((v) => v.toFixed(3))} and at its image ${ym.map((v) => v.toFixed(3))}`);
          tried++;
        }
      }
      assert.ok(tried > 100, `${label}: ${tried} images compared`);
    }
  }
});
/** Is the model's point within a hair of a line where two tones meet (the lines through a feature along the cut and across it)? */
function nearTone(m, cut, x) {
  const cells = flatCells(m, cut), sc = scene(m, 9, { cache: false }), xp = toPicture(m, x);
  for (const c of sc.cones) {
    const cell = cells[c.f];
    if (!cell.front) continue;
    const o = apply(c.T, [cell.c[0], cell.c[1], 1]), e = apply(c.T, [cell.c[0] + cell.e[0], cell.c[1] + cell.e[1], 1]);
    const ex = e[0] - o[0], ey = e[1] - o[1], dx = xp[0] - o[0], dy = xp[1] - o[1], u = dx * ex + dy * ey, v = -dx * ey + dy * ex;
    if (Math.abs(u) <= cell.he + 0.02 && Math.abs(v) <= cell.hn + 0.02 && (Math.abs(u) < 0.02 || Math.abs(v) < 0.02 || Math.abs(Math.abs(u) - cell.he) < 0.02)) return true;
  }
  return false;
}

test('the cut is drawn on the line between the two pairs of pants, all of it, and a plate\'s mirrors on its mirrors', () => {
  for (const sig of FLAT) for (const [len, tw] of SHAPES[sig]) {
    const m = shaped(sig, len, tw), sc = scene(m, 6, { cache: false });
    for (const cut of pantsCutNames(m)) {
      const out = pantsOf(m, cut), label = `${sig} len ${m.st.len} tw ${m.st.tw || 0}, ${cut}`;
      const bold = [], thin = [];
      for (let f = 0; f < out.length; f++) for (const s of out[f]) {
        if (s.look === 'fill') continue;
        assert.ok(s.open && s.color === PANTS_INK && s.flipColor === PANTS_INK, `${label}: a line in the cuts' ink`);
        for (const c of sc.cones) if (c.f === f) (s.look === 'plain' ? bold : thin).push(moved(c.T, s));
      }
      assert.ok(bold.length > 8, `${label}: the cut is drawn`);
      for (const ln of bold) for (const p of ln) assert.ok(pieceAt(m, cut, toModel(m, p)).off < 1e-9, `${label}: a point of the cut's line lies on the cut`);
      // (and all of the cut: a point on the line between the pieces has a stretch of the drawn line through it)
      let onCut = 0;
      for (const x of samples(12000, 2.2, 3)) {
        const xm = toModel(m, x), w = pieceAt(m, cut, xm);
        if (w.off > 0.004) continue;
        onCut++;
        const hit = bold.some((ln) => ln.some((p, i) => i > 0 && distToSeg(x, ln[i - 1], p) < 0.006));
        assert.ok(hit, `${label}: the cut near ${x.map((v) => v.toFixed(3))} has no line`);
      }
      assert.ok(onCut > 10, `${label}: ${onCut} points of the cut looked at`);
      if (!m.euclid) { assert.equal(thin.length, 0, `${label}: the pillow has no mirror`); continue; }
      const a = m.st.len, b = ((sig === '*2222' ? 1 : 2) * AREA) / a, onMirror = (p) => { const q = toModel(m, p), fx = Math.abs(q[0] / a - Math.round(q[0] / a)) * a, fy = Math.abs(q[1] / b - Math.round(q[1] / b)) * b; return Math.min(fx, fy); };
      assert.ok(thin.length > 8, `${label}: the mirrors are drawn`);
      for (const ln of thin) { const d0 = onMirror(ln[0]), d1 = onMirror(ln[ln.length - 1]); assert.ok(d0 < 1e-9 && d1 < 1e-9, `${label}: a thin line runs along a mirror`); }
      let onLine = 0;
      for (const x of samples(12000, 2.2, 5)) {
        if (onMirror(x) > 0.004) continue;
        onLine++;
        assert.ok(thin.some((ln) => ln.some((p, i) => i > 0 && distToSeg(x, ln[i - 1], p) < 0.006)), `${label}: the mirror near ${x.map((v) => v.toFixed(3))} has no line`);
      }
      assert.ok(onLine > 10, `${label}: ${onLine} points of the mirrors looked at`);
    }
  }
});
function distToSeg(x, a, b) {
  const ex = b[0] - a[0], ey = b[1] - a[1], L2 = ex * ex + ey * ey, t = L2 > 0 ? Math.max(0, Math.min(1, ((x[0] - a[0]) * ex + (x[1] - a[1]) * ey) / L2)) : 0;
  return Math.hypot(x[0] - a[0] - t * ex, x[1] - a[1] - t * ey);
}

test('the strands are ones the painters keep straight: a filled piece stays its rectangle under their smooth curve', () => {
  for (const sig of FLAT) for (const [len, tw] of SHAPES[sig]) {
    const m = shaped(sig, len, tw);
    for (const cut of pantsCutNames(m)) {
      const out = pantsOf(m, cut), cells = flatCells(m, cut), label = `${sig} len ${m.st.len} tw ${m.st.tw || 0}, ${cut}`;
      assert.equal(out.length, cells.length);
      out.forEach((entry, f) => {
        assert.ok(entry.strands === true && Number.isFinite(entry.reach) && entry.reach > 0, `${label}: an entry of strands for the feature ${f}`);
        const cell = cells[f];
        for (const s of entry) {
          for (const p of s) assert.ok(p.length === 3 && p[2] === 1 && p.every(Number.isFinite), `${label}: points of the plane`);
          assert.equal(s.flipColor, s.color, `${label}: the same colour in a mirrored copy`);
          if (s.look !== 'fill') continue;
          assert.equal(s.open, false);
          // no step more than four times its neighbour (the curve never runs past a point and back)
          const steps = s.map((p, i) => Math.hypot(s[(i + 1) % s.length][0] - p[0], s[(i + 1) % s.length][1] - p[1]));
          for (let i = 0; i < steps.length; i++) { const a = steps[i], b = steps[(i + 1) % steps.length]; assert.ok(Math.max(a, b) <= 4.0001 * Math.min(a, b), `${label}: steps ${a} and ${b} side by side`); }
          // the curve the painters draw stays within a hair of the cell's rectangle (with its reach over the walls)
          const curve = subdivideE2(s).pts;
          for (const p of curve) {
            const dx = p[0] - cell.c[0], dy = p[1] - cell.c[1], u = dx * cell.e[0] + dy * cell.e[1], v = dx * cell.n[0] + dy * cell.n[1];
            assert.ok(Math.abs(u) <= cell.he + 0.004 + 1e-4 && Math.abs(v) <= cell.hn + 1e-4, `${label}: the curve leaves the cell at (${u.toFixed(4)}, ${v.toFixed(4)})`);
          }
          let area = 0;
          for (let i = 0; i < curve.length; i++) { const p = curve[i], q = curve[(i + 1) % curve.length]; area += p[0] * q[1] - q[0] * p[1]; }
          assert.ok(area > 0, `${label}: counter-clockwise`);
        }
        // the cell's fills are the cell: its area, once for one tone and for two (the back's tone lies under the front's)
        const top = entry.filter((s) => s.look === 'fill').slice(cell.front ? 3 : 0), under = cell.front ? entry.filter((s) => s.look === 'fill').slice(0, 1) : [];
        const areaOf = (s) => { let t = 0; for (let i = 0; i < s.length; i++) { const p = s[i], q = s[(i + 1) % s.length]; t += p[0] * q[1] - q[0] * p[1]; } return t / 2; };
        const whole = 4 * cell.he * cell.hn;
        if (!cell.front) assert.ok(Math.abs(areaOf(top[0]) - (whole + 2 * 0.004 * 2 * cell.hn)) < 1e-9, `${label}: one fill, the cell and its reach over the two walls`);
        else {
          assert.ok(Math.abs(areaOf(under[0]) - whole) < 1e-9, `${label}: the back's tone under the whole cell`);
          assert.ok(Math.abs(top.reduce((t, s) => t + areaOf(s), 0) - (whole / 2 + 2 * 0.004 * cell.hn)) < 1e-9, `${label}: the front is half the cell`);
        }
      });
      const info = pantsInfo(m, cut);
      assert.deepEqual({ cut: info.cut, cuts: info.cuts, pants: info.pants }, { cut, cuts: [...pantsCutNames(m)], pants: 2 }, `${label}: what the page says of it`);
    }
    assert.equal(pantsOf(m, 'chain').cut, 'own', `${sig}: a cut it has not got shows its own`);
    assert.equal(pantsOf(m, 'own'), pantsOf(m, 'own'), `${sig}: made once for a shape`);
  }
});

test('no cut leaps or leaves under a slider: the same stops at every Length and Twist, and every cell moves a little at a time', () => {
  for (const sig of FLAT) {
    const m = makeModel(sig), { lo, hi } = rangeOf(m), names = [...pantsCutNames(m)], N = 240;
    const sweep = (set, from, to, what) => {
      let before = null;
      for (let i = 0; i <= N; i++) {
        set(from + ((to - from) * i) / N);
        assert.deepEqual([...pantsCutNames(m)], names, `${sig}: the same cuts at ${what} ${from + ((to - from) * i) / N}`);
        const now = names.map((cut) => flatCells(m, cut).map((c) => [c.c[0], c.c[1], c.e[0] * c.he, c.e[1] * c.he, c.n[0] * c.hn, c.n[1] * c.hn, c.piece, c.front]));
        if (before) now.forEach((cells, k) => cells.forEach((c, f) => {
          const p = before[k][f], d = Math.max(...c.slice(0, 6).map((v, j) => Math.abs(v - p[j])));
          assert.ok(d < 0.09 && c[6] === p[6] && c[7] === p[7], `${sig}, ${names[k]}: the cell of the feature ${f} leaps by ${d.toFixed(3)} at ${what} step ${i}`);
        }));
        before = now;
      }
    };
    sweep((v) => setLen(m, 1, v), lo, hi, 'Length');
    if (sig === '2222') { setLen(m, 1, 2); sweep((v) => setTw(m, 1, v), -0.5, 0.5, 'Twist'); setLen(m, 1, 4.2); sweep((v) => setTw(m, 1, v), 0.5, -0.5, 'Twist, long'); }
  }
});

test('a mirror\'s polygon of the hyperbolic plane shows its sides too, thin under the cuts, and no other surface has such a line', () => {
  for (const sig of ['*2223', '*22222', '*3333', '*2224']) {
    const m = makeModel(sig), out = pantsOf(m, 'own');
    assert.equal(m.st.mirrorDouble, 'poly', sig);
    for (let k = 0; k < out.length; k++) {
      const thin = out[k].filter((s) => s.look === 'edge'), fills = out[k].filter((s) => s.look === 'fill');
      // (a tile with an area has three sides on the mirrors; a pair of pants squeezed onto a side of the polygon, as
      // the one round two corners of order 2, has that one side)
      assert.ok(thin.length >= (fills.length ? 3 : 1), `${sig}, tile ${k}: its sides are drawn (${thin.length})`);
      for (const s of thin) assert.ok(s.open && s.color === PANTS_INK && s.rib < 0.02, `${sig}: a thin line in the cuts' ink`);
      // (after the fills and before the cuts: the bold line lies over the thin one where a cut runs along a side)
      const order = out[k].map((s) => s.look);
      assert.ok(order.lastIndexOf('fill') < order.indexOf('edge') && (order.indexOf('plain') < 0 || order.lastIndexOf('edge') < order.indexOf('plain')), `${sig}, tile ${k}: fills, mirrors, cuts (${fills.length} fills)`);
    }
  }
  for (const sig of ['ooo', '3333', '237', '2*33', 'o*', '33x']) for (const entry of pantsOf(makeModel(sig), 'own')) assert.equal(entry.filter((s) => s.look === 'edge').length, 0, `${sig}: no mirror's line`);
});

test('the cut of a flat surface is in the address, and the page hands it to the flat painters', () => {
  const m = makeModel('*2222');
  const said = (a) => { const hit = /(?:^|[#&?])cut=([^&]*)/.exec(a); return hit ? hit[1] : null; };
  const opts = { prints: ['jets', 'chain', 'pants'], eye0: { az: 0, el: 0, zoom: 1, roll: 0 }, flatChartOf: () => 'plane', clampPatZoom: (z) => z, defaultTabOf: () => 'pattern' };
  assert.equal(lookOf('#k=*2222&print=pants&cut=across', m, opts).cut, 'across');
  assert.equal(said('k=*2222&print=pants&cut=across'), 'across');
  assert.equal(typeof fullAddress, 'function');
  assert.match(read('src/page-scene.js'), /if \(kind !== 'chain'\) return printOf\(m, print\.theta, kind, kind === 'pants' \? \{ cut: print\.cut \} : null\);/, 'a flat surface\'s print is asked for with the cut');
  assert.match(uiSrc(), /across: 'across the surface\\'s own'/, 'the stop has its words for a reader of the screen');
  assert.match(read('src/plan-pattern.js'), /\(\(v\.kind === 'H' \|\| v\.kind === 'E'\) && \(v\.print === 'quotient' \|\| v\.print === 'pants'\)\)/, 'one painter draws the layer at rest and in motion, on the flat surfaces too');
});
