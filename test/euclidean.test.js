import test from 'node:test';
import assert from 'node:assert/strict';
import { AREA, defaultEuclid, featuresEuclid, cutsEuclid, piecesEuclid, setLengthEuclid, setTwistEuclid, rangeEuclid, panEuclid, fenceEuclid, recentreEuclid, pickEuclid, encodeEuclid, decodeEuclid, viewTokenEuclid, applyViewEuclid } from '../src/euclidean.js';
import { EUCLID_WALLPAPERS, EUCLID_FRIEZES, AXIS_KEEP, BAND } from '../src/euclid-rosette.js';
import { euclidKey, modelOfEuclid } from '../src/euclid-model.js';
import { sceneEuclid } from '../src/euclid-scene.js';
import { collarsEuclid, rippleStepEuclid } from '../src/euclid-collars.js';
import { commasEuclid, weaveEuclid, linesWeaveEuclid } from '../src/euclid-prints.js';
import { makeModel, parseSignature, rangeOf, setLen, setTw } from '../src/model.js';
import { PARTS } from '../src/sphere.js';
import { WEAVE, linesBetween } from '../src/flat-weave.js';
import { bandOf, linesOf, rateOf, weave } from '../src/weave.js';
import { kagomeOf } from '../src/weaving.js';
import { scene } from '../src/pattern.js';

const ALL_EUCLID = [...EUCLID_WALLPAPERS, ...EUCLID_FRIEZES];
const ONE_D = ['**', '*x', 'xx', '22*', '22x', '*2222', '2*22'];
const RIGID = ['*632', '632', '*442', '442', '4*2', '*333', '333', '3*3'];

test('euclidKey identifies all 16 wallpapers and 7 friezes and rejects 2222 / non-Euclidean', () => {
  assert.equal(EUCLID_WALLPAPERS.length, 16);
  assert.equal(EUCLID_FRIEZES.length, 7);

  for (const k of ALL_EUCLID) {
    assert.equal(euclidKey(k), k, `string key ${k}`);
  }
  // Structured signature objects & Unicode / permutation variants
  assert.equal(euclidKey({ orders: [], handles: 1, mirrors: [] }), 'o');
  assert.equal(euclidKey('○'), 'o');
  assert.equal(euclidKey('∗∗'), '**');
  assert.equal(euclidKey('∗×'), '*x');
  assert.equal(euclidKey('××'), 'xx');
  assert.equal(euclidKey('22∗'), '22*');
  assert.equal(euclidKey('22×'), '22x');
  assert.equal(euclidKey('*236'), '*632');
  assert.equal(euclidKey('236'), '632');
  assert.equal(euclidKey({ orders: [2, Infinity, 2], handles: 0, mirrors: [] }), '22i');
  assert.equal(euclidKey('∞∞'), 'ii');
  assert.equal(euclidKey('×∞'), 'ix');
  assert.equal(euclidKey('∞∗'), 'i*');
  assert.equal(euclidKey('∗∞∞'), '*ii');
  assert.equal(euclidKey('2∗∞'), '2*i');
  assert.equal(euclidKey('∗22∞'), '*22i');

  // 2222 MUST return null (handled by flat.js)
  assert.equal(euclidKey('2222'), null);
  assert.equal(euclidKey({ orders: [2, 2, 2, 2], handles: 0, mirrors: [] }), null);
  // Spherical, hyperbolic, bad, funnelled MUST return null
  for (const nonE of ['1', '*', 'x', '*532', '222', '237', '*237', '3333', '23x', '3', '23', '22f', 'ff', '*|*|*']) {
    assert.equal(euclidKey(nonE), null, `should reject ${nonE}`);
  }
});

test('all 16 wallpapers have exact fixed orbifold area AREA = 2 across full slider ranges', () => {
  for (const key of EUCLID_WALLPAPERS) {
    const st = defaultEuclid(key);
    const m0 = modelOfEuclid(st);
    assert.ok(Math.abs(m0.area - AREA) < 1e-12, `${key} default area = ${m0.area}, expected ${AREA}`);

    if (key === 'o') {
      const cuts = cutsEuclid(st);
      assert.equal(cuts.length, 1);
      assert.equal(cuts[0].hasTwist, true);
      assert.equal(cuts[0].fixed, true);
      for (const len of [0.8, 1.1, Math.SQRT2, 2.3, 3.8, 5.0]) {
        for (const tw of [-0.5, -0.25, 0, 0.25, 0.5]) {
          setLengthEuclid(st, len);
          setTwistEuclid(st, tw);
          const m = modelOfEuclid(st);
          assert.ok(Math.abs(m.area - AREA) < 1e-12, `o(${len}, ${tw}) area = ${m.area}`);
          assert.ok(Math.abs(m.v1[0] - len) < 1e-12);
          assert.ok(Math.abs(m.v2[1] - AREA / len) < 1e-12);
        }
      }
    } else if (ONE_D.includes(key)) {
      const cuts = cutsEuclid(st);
      assert.equal(cuts.length, 1, `${key} should have 1 slider card`);
      assert.equal(cuts[0].hasTwist, false, `${key} has no twist`);
      assert.equal(cuts[0].fixed, true, `${key} card is fixed`);
      setTwistEuclid(st, 0.3);
      assert.equal(st.tw, 0, `${key} ignores twist`);
      for (const len of [0.8, 1.2, 2.0, 3.5, 5.0]) {
        setLengthEuclid(st, len);
        const m = modelOfEuclid(st);
        assert.ok(Math.abs(m.area - AREA) < 1e-12, `${key}(${len}) area = ${m.area}`);
      }
    } else if (RIGID.includes(key)) {
      assert.equal(cutsEuclid(st).length, 0, `${key} is 0D rigid`);
    }
  }
});

test('torus o Voronoi cell has exact area 2 and shears smoothly square <-> hexagon', () => {
  const st = defaultEuclid('o');
  // Default: square lattice (sqrt(2), 0), (0, sqrt(2))
  const sqCol = collarsEuclid(st, 1, null, { own: 1, raw: true })[0];
  assert.ok(sqCol && sqCol.length >= 72);
  // Shoelace area of Voronoi cell must match AREA = 2
  const polyArea = (pts) => {
    let s = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      s += a[0] * b[1] - b[0] * a[1];
    }
    return Math.abs(s) * 0.5;
  };
  assert.ok(Math.abs(polyArea(sqCol) - AREA) < 0.02, `square torus Voronoi area = ${polyArea(sqCol)}`);
  // Check square inradius = sqrt(2)/2 and circumradius = 1
  const rsSq = sqCol.map((p) => Math.hypot(p[0], p[1]));
  assert.ok(Math.abs(Math.min(...rsSq) - Math.SQRT2 / 2) < 1e-2);
  assert.ok(Math.abs(Math.max(...rsSq) - 1) < 1e-2);

  // Shear to regular hexagonal torus: L = sqrt(4 / sqrt(3)), tw = 0.5
  const Lhex = Math.sqrt(4 / Math.sqrt(3));
  setLengthEuclid(st, Lhex);
  setTwistEuclid(st, 0.5);
  const hexCol = collarsEuclid(st, 1, null, { own: 1, raw: true })[0];
  assert.ok(Math.abs(polyArea(hexCol) - AREA) < 0.02, `hex torus Voronoi area = ${polyArea(hexCol)}`);
  const rsHex = hexCol.map((p) => Math.hypot(p[0], p[1]));
  // Regular hexagon of side s = Lhex / sqrt(3): inradius = Lhex/2, circumradius = Lhex / sqrt(3)
  assert.ok(Math.abs(Math.min(...rsHex) - Lhex / 2) < 2e-2);
  assert.ok(Math.abs(Math.max(...rsHex) - Lhex / Math.sqrt(3)) < 2e-2);

  // Check waist cut lines and 1-handle 3D piece descriptor
  const sc = sceneEuclid(st, 4);
  assert.ok(sc.lines.some((l) => l.waist && l.c === 1), 'torus emits waist cut lines');
  const pcs = piecesEuclid(st);
  assert.equal(pcs.length, 1);
  assert.equal(pcs[0].ends.length, 2);
  assert.equal(pcs[0].ends[0].s, 0);
  assert.equal(pcs[0].ends[1].s, 1);
});

test('all 7 friezes have vertical fence and exact parabolic-arch Voronoi cells', () => {
  for (const key of EUCLID_FRIEZES) {
    const st = defaultEuclid(key);
    assert.equal(st.frieze, key);
    assert.equal(st.L, 2);
    assert.equal(cutsEuclid(st).length, 0);

    // Infinite horizontal pan is allowed; vertical pan is fenced
    panEuclid(st, [0, 0], [500, 0]);
    assert.equal(fenceEuclid(st, 2.35, 2.35), null, `${key} horizontal pan is not fenced`);
    assert.ok(Math.abs(st.view[2] - (500 - modelOfEuclid(st).center[0])) < 1e-9);

    panEuclid(st, [0, 0], [0, 10]);
    const clamped = fenceEuclid(st, 2.35, 2.35);
    assert.ok(clamped !== null, `${key} extreme vertical pan is fenced`);
    const expectedLim = Math.max(AXIS_KEEP * 2.35, 2.35 - BAND * 1);
    assert.ok(Math.abs(st.view[5] - expectedLim) < 1e-9);
    assert.ok(Math.abs(st.view[2] - (500 - modelOfEuclid(st).center[0])) < 1e-9, 'x preserved by fence');
  }

  // Verify exact parabolic arch of height L/4 = 0.5 on 22i and *22i!
  for (const key of ['22i', '*22i']) {
    const st = defaultEuclid(key);
    const cols = collarsEuclid(st, 1, null, { own: 1, raw: true });
    const p0Col = cols[0]; // site at (0, 0), competing with Q2 at (+-1, 0) and open ends y = +-1
    // At angle pi/2 (straight up toward open end y = 1): distance = L/4 = 0.5
    const up = p0Col.reduce((best, p) => (p[1] > best[1] ? p : best), [0, -1, 1]);
    assert.ok(Math.abs(up[1] - 0.5) < 1e-3, `${key} arch apex = ${up[1]}, expected 0.5`);
    // At angle 0 (horizontal toward Q2 at (1, 0)): distance = L/4 = 0.5
    const right = p0Col.reduce((best, p) => (p[0] > best[0] ? p : best), [-1, 0, 1]);
    assert.ok(Math.abs(right[0] - 0.5) < 1e-3, `${key} horizontal wall = ${right[0]}, expected 0.5`);
    // Along parabola y = L/4 - x^2/L = 0.5 - x^2/2: at angle atan2(0.375, 0.5) corner is (0.5, 0.375), r = 0.625!
    const corner = p0Col.filter((p) => p[0] > 0.35 && p[1] > 0.25);
    assert.ok(corner.length > 0);
    for (const q of corner) {
      const yPar = 0.5 - (q[0] * q[0]) / 2;
      assert.ok(q[1] <= yPar + 2e-2 && q[0] <= 0.5 + 1e-2, `${key} point (${q[0]}, ${q[1]}) stays inside parabolic arch`);
    }
  }
});

test('scene, collars, prints (make), commas, weave, pick, pieces, encode/decode work for all 23 Euclidean orbifolds', () => {
  const mockMake = (info) => {
    const pts = [];
    for (let k = 0; k < info.n; k++) pts.push(info.pt(k, info.rs[k]));
    return Object.assign([Object.assign(pts, { open: info.open })], { strands: true, reach: info.reach(Math.max(...info.rs)) });
  };

  for (const key of ALL_EUCLID) {
    const st = defaultEuclid(key);
    const feats = featuresEuclid(st);
    assert.ok(feats.length >= 1, `${key} has features`);

    const sc = sceneEuclid(st, 3.5);
    assert.equal(sc.kind, 'E');
    assert.ok(sc.cones.length + sc.rims.length > 0, `${key} scene has renderable items`);
    for (const c of sc.cones) assert.ok(c.T.every(Number.isFinite) && c.p.every(Number.isFinite));
    for (const r of sc.rims) assert.ok(r.T.every(Number.isFinite) && r.p.every(Number.isFinite));

    // Chainmail collars
    const cols = collarsEuclid(st);
    assert.equal(cols.length, feats.length);
    let activeCols = 0;
    for (const c of cols) {
      if (!c) continue;
      activeCols++;
      assert.ok(c.length >= 16);
      assert.ok(Number.isFinite(c.reach) && c.reach > 0);
      assert.ok(Number.isFinite(c.rib) && c.rib > 0);
      for (const p of c) assert.ok(p.every(Number.isFinite));
    }
    assert.ok(activeCols >= 1, `${key} has active collars`);

    // Prints.js make callback compatibility
    const made = collarsEuclid(st, 0.9, null, { own: 0.9, make: mockMake });
    assert.equal(made.length, feats.length);
    assert.ok(made.some((x) => x && x.strands === true));

    // Ripple step
    const rs = rippleStepEuclid(st);
    assert.ok(Number.isFinite(rs) && rs > 0);

    // Commas
    const cm = commasEuclid(st);
    assert.equal(cm.polys.length, feats.length);
    assert.ok(cm.polys.some((p) => p && p.length > 0), `${key} has commas`);

    // Weave
    const W = weaveEuclid(st);
    assert.equal(W.kind, 'E');
    assert.ok(W.classes.length >= 1, `${key} has weave classes`);
    const wLines = linesWeaveEuclid(st, W, 3.5);
    assert.ok(wLines.length >= 1, `${key} has visible weave lines`);

    // 3D pieces (Contract E)
    const pcs = piecesEuclid(st);
    assert.ok(pcs.length >= 1);
    assert.ok(['ball', 'plate', 'tube'].includes(pcs[0].shape));

    // Pick
    if (sc.cones.length) {
      const hit = pickEuclid(st, sc, sc.cones[0].p, 0.4, 0.15);
      assert.ok(hit && hit.f !== undefined);
    }

    // URL encode/decode + viewToken round-trip
    if (st.dim > 0) setLengthEuclid(st, 2.75);
    if (key === 'o') setTwistEuclid(st, 0.3125);
    // (a strip lies level, its line in the middle, and an address has it so: strip-level.test.js)
    panEuclid(st, [0, 0], [0.6, st.frieze ? 0 : -0.4]);
    const enc = encodeEuclid(st);
    const vTok = viewTokenEuclid(st);
    const st2 = defaultEuclid(key);
    const qs = new URLSearchParams((enc + '&v=' + vTok).replace(/^&/, ''));
    decodeEuclid(st2, qs);
    assert.ok(Math.abs(st2.len - st.len) < 1e-4, `${key} len round-trip`);
    assert.ok(Math.abs(st2.tw - st.tw) < 1e-4, `${key} tw round-trip`);
    for (let i = 0; i < 9; i++) {
      assert.ok(Math.abs(st2.view[i] - st.view[i]) < 1e-5, `${key} view[${i}] round-trip`);
    }

    // Recentre
    recentreEuclid(st2);
    assert.ok(st2.view.every(Number.isFinite));
    assert.ok(rangeEuclid(st2).lo <= rangeEuclid(st2).hi);
  }
});

test('point-Voronoi wallpapers partition primitive cell area exactly and preserve reflection chirality', () => {
  const polyArea = (pts) => {
    let s = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      s += a[0] * b[1] - b[0] * a[1];
    }
    return Math.abs(s) * 0.5;
  };
  const pointOnly = ['o', '*2222', '2*22', '*632', '632', '*442', '442', '4*2', '*333', '333', '3*3'];
  for (const key of pointOnly) {
    const st = defaultEuclid(key);
    const m = modelOfEuclid(st);
    const cols = collarsEuclid(st, 1, null, { own: 1, raw: true });
    let sumArea = 0;
    for (const s of m.pointSites) sumArea += polyArea(cols[s.f]);
    assert.ok(
      Math.abs(sumArea - m.det) / m.det < 0.02,
      `${key}: Voronoi sum ${sumArea.toFixed(4)} vs lattice det ${m.det.toFixed(4)}`,
    );
  }

  // Verify orientation-reversing copies (det = -1) appear on every non-chiral group with bands or mirrored cones
  const det2 = (T) => T[0] * T[4] - T[1] * T[3];
  for (const key of ['**', '*x', 'xx', '22*', '22x', '2*22', '4*2', '3*3', 'ix', 'i*', '*ii', '2*i']) {
    const sc = sceneEuclid(defaultEuclid(key), 4);
    const allFrames = [...sc.cones, ...sc.rims];
    assert.ok(allFrames.some((e) => det2(e.T) > 0.5), `${key} has det +1 frames`);
    assert.ok(allFrames.some((e) => det2(e.T) < -0.5), `${key} has det -1 reflected/glided frames`);
  }
});

// ---- the rounded cells under Length and Twist (until Sun 13 Dec 2026 euclidean-slider.test.js)
// Fixed directions let the vertex count and the first vertex change freely.
// Inspect the same rounded radii the prints use, separately from the raw cell.
function samples(key, len, tw) {
  const st = defaultEuclid(key);
  setLengthEuclid(st, len);
  setTwistEuclid(st, tw);
  const cells = collarsEuclid(st, undefined, null, {
    make: (cell) => cell.kind === 'cone' ? cell.round(cell.rs) : [],
  });
  return cells.flat().filter(r => r != null);
}

function compare(key, len, tw, dl, dt) {
  const base = samples(key, len, tw);
  for (const sign of [-1, 1]) {
    const other = samples(key, len + sign * dl, tw + sign * dt);
    assert.equal(other.length, base.length);
    const shift = Math.max(0, ...base.map((r, i) => Math.abs(r - other[i])));
    assert.ok(shift < 1e-4, key + ' length ' + len + ' twist ' + tw + ' moved ' + shift);
  }
}

test('rounded wallpaper cells remain continuous when a side appears or vanishes', () => {
  for (const key of EUCLID_WALLPAPERS) {
    if (!defaultEuclid(key).dim) continue;
    for (const len of [0.9, 1, Math.SQRT2, 2, Math.sqrt(8), 4, 4.9]) {
      compare(key, len, 0, 1e-7, 0);
      if (defaultEuclid(key).dim === 2) compare(key, len, 0, 0, 1e-7);
    }
  }
});

test('a stone about a centre of order n is the same again after an n-th of a turn', () => {
  // Until Thu 24 Dec 2026 a square stone of 442 had one round corner or three, by the last digits of where its walls meet, and one of 632 two corners of six: so the copies of a tile did
  // not have the same stones, and as Unfold sent them out off the one tile their corners sprang at both ends of the way.
  for (const key of EUCLID_WALLPAPERS) for (const len of defaultEuclid(key).dim ? [1.3, 2, 3.1] : [2]) {
    const st = defaultEuclid(key);
    setLengthEuclid(st, len);
    collarsEuclid(st, undefined, null, {
      make: (cell) => {
        if (cell.kind !== 'cone' || cell.open || cell.n % cell.order) return;
        const rs = cell.round(cell.rs), by = cell.n / cell.order, off = Math.max(...rs.map((r, i) => Math.abs(r - rs[(i + by) % cell.n])));
        assert.ok(off < 1e-6, `${key} at length ${len}: the stone ${cell.key}, of order ${cell.order}, is off by ${off} after its turn`);
      },
    });
  }
});

test('the sheared torus passes through another rectangular basis without losing a corner', () => {
  // For basis a=(L,0), b=(L*twist,2/L), b and a+b are perpendicular here.
  for (const len of [2.1, 2.5, 3, 4, 4.9, 5]) {
    const twist = (Math.sqrt(1 - 16 / len ** 4) - 1) / 2;
    for (const t of [twist, -twist]) {
      compare('o', len, t, 0, 1e-7);
      compare('o', len, t, 1e-7, 0);
    }
  }
});

test('a rectangular torus keeps its full straight sides and quadratic round corners', () => {
  for (const len of [0.8, 1, Math.SQRT2, 2, 4, 5]) {
    const rs = samples('o', len, 0);
    assert.equal(rs.length, 144);
    const a = 0.84 * len / 2, b = 0.84 / len;
    assert.ok(Math.abs(rs[0] - a) < 1e-8);
    assert.ok(Math.abs(rs[36] - b) < 1e-8);
    if (len === Math.SQRT2) assert.ok(Math.abs(rs[18] - 0.735) < 1e-8);
  }
});

// ---- a wallpaper's weave under Length and Twist (until Sun 13 Dec 2026 euclidean-weave-slider.test.js)
test('a wallpaper band keeps its colour and crossing order through Length and Twist', () => {
  for (const sig of EUCLID_WALLPAPERS) {
    const st = defaultEuclid(sig);
    if (!st.dim) continue;
    const colours = new Map(), above = new Set();
    // The starting colours are the familiar order from shortest upwards.
    weaveEuclid(st).classes.forEach((c, i) => colours.set(c.key, PARTS[i]));
    const check = () => {
      const w = weaveEuclid(st);
      const order = [...new Set(linesWeaveEuclid(st, w).map(l => l.k))].map(k => w.classes[k]);
      const where = sig + ' at ' + st.len + ', ' + st.tw;
      assert.equal(order.length, w.classes.filter(c => c.least > 0 || c.len < w.cut * w.lmin).length, where);
      assert.equal(new Set(order.map(c => c.color)).size, order.length, where);
      assert.equal(w.classes[0].len, w.lmin, where);
      for (let i = 0; i < order.length; i++) {
        const { key, color } = order[i];
        if (!colours.has(key)) colours.set(key, color);
        assert.equal(color, colours.get(key), where + ' changed colour of ' + key);
        for (let j = 0; j < i; j++) {
          assert.ok(!above.has(key + '/' + order[j].key), where + ' changed the crossing order');
          above.add(order[j].key + '/' + key);
        }
      }
    };
    const { lo, hi } = rangeEuclid(st);
    for (let i = Math.round(lo * 100); i <= Math.round(hi * 100); i++) {
      setLengthEuclid(st, i / 100);
      check();
    }
    if (st.dim === 2) for (const l of [lo, Math.SQRT2, 2, 3.5, hi]) {
      setLengthEuclid(st, l);
      for (let i = -500; i <= 500; i++) {
        setTwistEuclid(st, i / 1000);
        check();
      }
    }
  }
});

// His ask of Thu 24 Dec 2026, 20:11, for a pass over the page: 22∗ and 22× opened with bands side by side and nothing across them. Their second way is twice as long as the first, and the bands ended at 1.9. Mended there, and on Sun 27 Dec for
// every flat surface that has a Length: under the slider each of the others came to the same, 2222 at more than half of its Lengths, and the Kagome that its Weave opens in said that no two of its bands cross.
/** The ways of a flat surface's Weave that are there, the widest first, each by its share of a full band, as every picture asks for it (weave.js, bandOf). */
const waysOf = (m) => { const W = weave(m, null, WEAVE); return W.classes.map((c, k) => ({ key: c.key, t: c.v.map((x) => x / c.len), full: bandOf(W, k).half / W.W0 })).filter((w) => w.full > 0).sort((a, b) => b.full - a.full); };
const SHAPED = ['2222', 'o', ...ONE_D], TWISTED = ['2222', 'o'], LENGTHS = Array.from({ length: 421 }, (_, i) => (80 + i) / 100);
/** How much of a band the widest way has that crosses the widest of all, at 20 degrees and more. */
const acrossOf = (ways) => ways.find(({ t: [x, y] }) => Math.abs(x * ways[0].t[1] - y * ways[0].t[0]) > 0.34)?.full ?? 0;
/** The most that a band's share changes from the one list of ways to the other. */
const leapOf = (was, now) => { const a = new Map(was.map((w) => [w.key, w.full])), b = new Map(now.map((w) => [w.key, w.full])); return Math.max(...[...new Set([...a.keys(), ...b.keys()])].map((k) => Math.abs((a.get(k) ?? 0) - (b.get(k) ?? 0)))); };
test('the Weave of every flat surface has two ways that cross, as it opens and at every Length and Twist, and no band leaps in its width as a slider goes', () => {
  for (const sig of ['2222', ...EUCLID_WALLPAPERS]) {
    const m = makeModel(parseSignature(sig)), ways = waysOf(m), lines = linesOf(m, weave(m, null, WEAVE), null, 6), drawn = new Set(lines.map((l) => l.k));
    assert.ok(ways[0].full === 1 && acrossOf(ways) > 0.99 && drawn.size === ways.length, `${sig} opens with ${ways.map((w) => `${w.key} ${w.full.toFixed(2)}`)}`);
    if (sig !== '2222') assert.equal(new Set(lines.map((l) => l.color)).size, drawn.size, `${sig}: each way has its color`);
  }
  for (const sig of SHAPED) for (const tw of TWISTED.includes(sig) ? [0, 0.1, 0.25, 0.4, 0.5] : [null]) {
    const m = makeModel(parseSignature(sig)), { lo, hi } = rangeOf(m); let was = null;
    assert.deepEqual([lo, hi], [LENGTHS[0], LENGTHS.at(-1)], sig);
    for (const len of LENGTHS) {
      setLen(m, 1, len); if (tw !== null) setTw(m, 1, tw);
      const now = waysOf(m), said = `${sig} at Length ${len}, Twist ${tw}: ${now.map((w) => `${w.key} ${w.full.toFixed(2)}`).join(', ')}`;
      // (with no Twist they are as wide as each other. With one the cut's own way comes by degrees as another one goes, and there is two thirds of a band at the least. By the lengths alone a step changed a band by up to 0.081)
      assert.ok(now[0].full > 0.999 && acrossOf(now) > (tw ? 0.66 : 0.999), said);
      if (was) assert.ok(leapOf(was, now) < 0.065, `${said}, and 0.01 before: ${was.map((w) => `${w.key} ${w.full.toFixed(2)}`).join(', ')}`);
      was = now;
    }
  }
  // (a long cell leans over at each step of the Twist: the cut's own way lies still)
  for (const sig of TWISTED) for (const len of [0.8, 1.2, 2, 3, 4, 5]) {
    const m = makeModel(parseSignature(sig)); let was = null; setLen(m, 1, len);
    for (let i = -500; i <= 500; i++) {
      setTw(m, 1, i / 1000);
      const now = waysOf(m), said = `${sig} at Length ${len}, Twist ${i / 1000}: ${now.map((w) => `${w.key} ${w.full.toFixed(2)}`).join(', ')}`;
      assert.ok(now[0].full > 0.999 && acrossOf(now) > 0.66, said);
      if (was) assert.ok(leapOf(was, now) < 0.115, `${said}, and 0.001 before: ${was.map((w) => `${w.key} ${w.full.toFixed(2)}`).join(', ')}`);
      was = now;
    }
  }
});

test('the Kagome of 2222, which its Weave opens in, has bands that cross at every Length and Twist', () => {
  for (const tw of [0, 0.1, 0.25, 0.4, 0.5]) {
    const m = makeModel(parseSignature('2222'));
    for (const len of LENGTHS) {
      setLen(m, 1, len); setTw(m, 1, tw);
      const W = weave(m, null, WEAVE), lines = linesOf(m, W, null, 5), pts = scene(m, 5, { cache: false }).cones.map(({ f, p }) => ({ f, p })), { status } = kagomeOf(W, lines, pts, 4, new Map(), { draw: linesBetween(m, W, 5), rate: rateOf(m, W) });
      assert.ok(status.ok && status.bands >= 2 && status.crossings >= 1, `Length ${len}, Twist ${tw}: ${JSON.stringify(status)}`);
    }
  }
});

// (until Fri 25 Dec 2026 the glide of the Klein bottle laid three of its four ways of bands where there was none: they were a torus's)
test('every motion of a wallpaper lays the bands of its weave on bands: its turns, its mirrors and its glides, at every length', () => {
  /** The motions that the model names, in its own plane. */
  const motionsOf = ({ v1, v2, mirrorLines, glideLines, pointSites }) => {
    const out = [], about = (x, y, a, b, c, d, dx = 0, dy = 0) => { out.push(([X, Y]) => [x + a * (X - x) + b * (Y - y) + dx, y + c * (X - x) + d * (Y - y) + dy]); };
    for (const [lines, part] of [[mirrorLines, 0], [glideLines, 0.5]]) for (const { x, y, tx, ty } of lines) {
      const n = Math.hypot(tx, ty), u = tx / n, v = ty / n;
      let repeat = Infinity;                                 // (a glide goes half the shortest repeat along its axis)
      for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { const X = i * v1[0] + j * v2[0], Y = i * v1[1] + j * v2[1]; if (Math.abs(X * v - Y * u) < 1e-9 && X * u + Y * v > 1e-9) repeat = Math.min(repeat, X * u + Y * v); }
      about(x, y, u * u - v * v, 2 * u * v, 2 * u * v, v * v - u * u, part && part * repeat * u, part && part * repeat * v);
    }
    for (const { x, y, order } of pointSites) if (order > 1) { const a = (2 * Math.PI) / order, c = Math.cos(a), s = Math.sin(a); about(x, y, c, -s, s, c); }
    return out;
  };
  for (const sig of EUCLID_WALLPAPERS) for (const len of ONE_D.includes(sig) ? [0.8, 1.2, 1.6, 2, 2.4, 3, 4, 5] : [null]) {
    const st = defaultEuclid(sig), where = `${sig} at ${len}`;
    if (len) setLengthEuclid(st, len);
    const m = modelOfEuclid(st), motions = motionsOf(m), W = weaveEuclid(st), [a, b, tx, c, d, ty] = (st.view = [0.8, -0.6, 0.31, 0.6, 0.8, -0.17, 0, 0, 1]);
    assert.ok(sig === 'o' || motions.length, `${sig} has a motion besides its repeats`);
    // (a line of the picture in the model's plane: a point of it, and one farther on)
    const back = ([x, y]) => [a * (x - tx) + c * (y - ty), b * (x - tx) + d * (y - ty)], linesIn = (R) => linesWeaveEuclid(st, W, R).map(({ p, t, k, half }) => ({ k, half, p: back(p), q: back([p[0] + t[0], p[1] + t[1]]) }));
    const all = linesIn(60), on = (p, q, l) => { const n = Math.hypot(l.q[0] - l.p[0], l.q[1] - l.p[1]), off = ([x, y]) => Math.abs((x - l.p[0]) * (l.q[1] - l.p[1]) - (y - l.p[1]) * (l.q[0] - l.p[0])) / n; return off(p) < 1e-6 && off(q) < 1e-6; };
    const near = linesIn(3);
    assert.ok(near.length, where);
    motions.forEach((g, i) => { for (const l of near) assert.ok(all.some((x) => Math.abs(x.half - l.half) < 1e-9 && on(g(l.p), g(l.q), x)), `${where}: motion ${i} lays a band of the way ${W.classes[l.k].key} where there is none, or none as wide`); });
  }
});

test('both endpoints of the Twist slider reopen with their own winding frame', () => {
  for (const end of [-0.5, 0.5]) {
    const st = defaultEuclid('o');
    setLengthEuclid(st, 2);
    setTwistEuclid(st, end);
    assert.equal(st.tw, end);
    const reopened = decodeEuclid(defaultEuclid('o'), new URLSearchParams(encodeEuclid(st)));
    assert.equal(reopened.tw, end);
    const at = linesWeaveEuclid(st, weaveEuclid(st));
    assert.deepEqual(linesWeaveEuclid(reopened, weaveEuclid(reopened)), at);
    setTwistEuclid(st, end * 0.998);
    const next = weaveEuclid(st);
    for (const cls of weaveEuclid(reopened).classes) {
      const neighbour = next.classes.find(c => c.key === cls.key);
      if (neighbour) assert.ok(Math.abs(neighbour.v[0] - cls.v[0]) < 0.02);
    }
  }
});

// ---- the sites of a feature (until Sun 13 Dec 2026 euclid-sites.test.js)
// A flat surface's pattern is laid by sites: where each feature stands in one cell of the lattice, turned and
// mirrored as its copy there is (euclid-model.js, modelOfEuclid: pointSites). A print draws a feature's figure once and
// sets it down at every site of the feature. So two sites of one feature must be copies of each other: the motion
// that takes the one site's frame to the other's has to be a symmetry of the pattern.
//
// His note of Fri 11 Dec 2026, 22:15, from the iPad: "looking at the pebbles view at the star 632, Some of the
// pebbles are overlapping, so that looks like a bug". The second 3-fold corner of ∗632 was set down turned as the
// first is, where it is the first one's mirror image (a sixth of a turn round): its pebble lay over its
// neighbours, and so did every other print's figure there. The class: every feature with more than one site, on
// every wallpaper.
const WALLPAPERS = ['o', '2222', '333', '442', '632', '**', '*x', 'xx', '22*', '22x', '2*22', '*2222', '3*3', '*333', '4*2', '*442', '*632'];
/** A site's frame as a motion of the plane: [a, b, tx, c, d, ty] takes the feature's own figure to its copy there. */
const frame = (s) => { const c = Math.cos(s.ang || 0), n = Math.sin(s.ang || 0); return s.flip ? [c, n, s.x, n, -c, s.y] : [c, -n, s.x, n, c, s.y]; };
const inv = (M) => { const det = M[0] * M[4] - M[1] * M[3], a = M[4] / det, b = -M[1] / det, c = -M[3] / det, d = M[0] / det; return [a, b, -(a * M[2] + b * M[5]), c, d, -(c * M[2] + d * M[5])]; };
const mul = (A, B) => [A[0] * B[0] + A[1] * B[3], A[0] * B[1] + A[1] * B[4], A[0] * B[2] + A[1] * B[5] + A[2], A[3] * B[0] + A[4] * B[3], A[3] * B[1] + A[4] * B[4], A[3] * B[2] + A[4] * B[5] + A[5]];
const at = (M, p) => [M[0] * p[0] + M[1] * p[1] + M[2], M[3] * p[0] + M[4] * p[1] + M[5]];

test('on every wallpaper the sites of one feature are copies of each other: the motion from one site\'s frame to another\'s is a symmetry of the pattern', () => {
  const said = [], wrong = [];
  let pairs = 0;
  for (const sig of WALLPAPERS) {
    const m = makeModel(sig);
    assert.equal(m.kind, 'E', `${sig}: a flat surface`);
    // (the pillow 2222 and the torus are laid by the cuts' own engine, flat.js, and have no list of sites)
    if (!m.euclid) { said.push(`${sig}: laid by its cuts`); continue; }
    const E = modelOfEuclid(m.st), sites = E.pointSites || [];
    // (every site of the pattern near the cell: the cell's own, moved by the lattice)
    const all = [];
    for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) for (const s of sites) all.push({ f: s.f, x: s.x + i * E.v1[0] + j * E.v2[0], y: s.y + i * E.v1[1] + j * E.v2[1] });
    const size = Math.min(Math.hypot(E.v1[0], E.v1[1]), Math.hypot(E.v2[0], E.v2[1]));
    const isSite = (p, f) => all.some((q) => q.f === f && Math.hypot(q.x - p[0], q.y - p[1]) < 1e-6 * size);
    const byF = new Map();
    for (const s of sites) { if (!byF.has(s.f)) byF.set(s.f, []); byF.get(s.f).push(s); }
    let here = 0;
    for (const [f, list] of byF) {
      for (let k = 1; k < list.length; k++) {
        const T = mul(frame(list[k]), inv(frame(list[0])));
        for (const s of sites) {
          const p = at(T, [s.x, s.y]);
          if (!isSite(p, s.f)) { wrong.push(`${sig}: the motion that takes site 1 of feature ${f} to its site ${k + 1} (turned ${((list[k].ang || 0) * 180 / Math.PI).toFixed(0)}°${list[k].flip ? ', mirrored' : ''}; the first ${((list[0].ang || 0) * 180 / Math.PI).toFixed(0)}°${list[0].flip ? ', mirrored' : ''}) is no symmetry: it takes a site of feature ${s.f} at (${s.x.toFixed(3)}, ${s.y.toFixed(3)}) to (${p[0].toFixed(3)}, ${p[1].toFixed(3)}), where no such site stands`); break; }
        }
        here++; pairs++;
      }
    }
    said.push(`${sig} ${sites.length} sites, ${here} pairs`);
  }
  assert.deepEqual(wrong, [], `${wrong.length} pairs of sites that are no copies of each other`);
  assert.ok(pairs >= 12, `pairs of sites looked at: ${said.join('; ')}`);
  // (his case by name: the two 3-fold corners of ∗632 stand a sixth of a turn apart, as those of 632 do)
  for (const sig of ['*632', '632']) {
    const E = modelOfEuclid(makeModel(sig).st), three = E.pointSites.filter((s) => s.order === 3);
    assert.equal(three.length, 2, sig);
    const d = ((three[1].ang - three[0].ang) * 3) / Math.PI;
    assert.ok(Math.abs(d - Math.round(d)) < 1e-9 && Math.round(d) % 2 !== 0, `${sig}: the second 3-fold point is turned an odd number of sixths of a turn from the first (${d.toFixed(3)})`);
  }
});
