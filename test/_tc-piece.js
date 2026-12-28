// What the fluid's piece under an assignment ("Time + Color") on the hyperbolic plane must be, and what the jets, the hand's law, the pencil and the picture must keep on it: for the surfaces with a
// cusp or a funnel (tc-cusp.test.js) and the closed ones (tc-inks.test.js).
import assert from 'node:assert/strict';
import { MAX_FLUID_WALLS, foldPoint, picToDomMatrix, picToPieceRaw, strokeSplats, strokeEchoes } from '../src/fluid-domain.js';
import { veilAt, veilMap, TIP_INK } from '../src/fluid-veil.js';
import { tcImages, tcGet } from '../src/tc-store.js';
import { buildJets } from '../src/jets.js';
import { tcLocate } from '../src/tc-kernel.js';
import { offsetsFit } from '../src/tc-group.js';
import { copiesOn, timesOf, noTimesOf, sheetsOf } from '../src/tc-inks.js';
import { crossInk, inkOfCode, turnInkBack, wheelCode } from '../src/color-sym.js';
import { mul, apply, horo, toDisc } from '../src/hyp.js';

const origin = (M) => [M[2], M[5], M[8]];
const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/**
 * A copied piece may have a middle of its own (fluid-domain-kernel.js, openDomainH), where the surface's own point is no good
 * one: `into` brings a symmetry, or a motion, from the frame of the surface's piece to that of the fluid's, and `kindOf`
 * says what a symmetry told in the fluid's frame costs.
 */
export const framesOf = (d) => {
  const S = d.mid || I, Si = d.midInv || I;
  return { S, Si, into: (M) => mul(S, M), kindOf: (M, tc = onItOf(d)) => tcLocate(tc, origin(mul(mul(Si, M), S))).vi };
};
/**
 * The plan by which the piece has its copies: where the grid does not hold those of a colouring, its walls carry the colours (src/tc-inks.js, since Sun 27 Dec 2026)
 * and there is a copy for each time; and one alone where each time has a sheet of its own (src/fluid-sheets.js, since Mon 28 Dec).
 */
export const onItOf = (d) => (sheetsOf(d) ? noTimesOf(d.tc) : d.times ? timesOf(d.tc) : d.tc);
/** The permutation of the colours of a copy [turned by, flipped] of a piece whose walls carry them. */
export const permOfPlace = (n, [k, flip]) => Array.from({ length: n }, (_, c) => (((flip ? k - c : c + k) % n) + n) % n);
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** A row of numbers that is the same every time. */
export const dice = (seed) => { let t = seed >>> 0; return () => { t = (t + 0x6D2B79F5) | 0; let r = Math.imul(t ^ (t >>> 15), 1 | t); r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r; return ((r ^ (r >>> 14)) >>> 0) / 4294967296; }; };

/**
 * The piece inside its walls, clipped here anew in Klein's disc: its corners, and the area that its angles give (a corner
 * on the rim has the angle nothing). A piece with a funnel is not shut by its walls: `open`, and the number is then what
 * the angles give all the same, which a copied piece has as many times over as it has copies.
 */
function pieceOf(walls) {
  let P = [[-2, -2, -1], [2, -2, -1], [2, 2, -1], [-2, 2, -1]];   // (x, y, the wall that the side from here on lies on)
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i].w, f = (p) => p[0] * w[0] + p[1] * w[1] - (w[2] - 1), out = [];
    for (let k = 0; k < P.length; k++) {
      const a = P[k], b = P[(k + 1) % P.length], fa = f(a), fb = f(b), t = fa / (fa - fb);
      if (fa <= 0) out.push(a);
      if (fa <= 0 && fb > 0) out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), i]);
      else if (fa > 0 && fb <= 0) out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2]]);
    }
    P = out;
  }
  const normal = (w) => { const k = 1 / Math.sqrt(2 * (w[2] - 1)); return [w[0] * k, w[1] * k, (w[2] - 1) * k]; };
  let turn = 0, sides = 0;
  const n = P.length;
  for (let k = 0; k < n; k++) {
    const a = P[(k + n - 1) % n][2], b = P[k][2];
    if (b >= 0) sides++;
    if (a < 0 || b < 0) continue;
    const u = normal(walls[a].w), v = normal(walls[b].w);
    turn += Math.acos(Math.max(-1, Math.min(1, -(u[0] * v[0] + u[1] * v[1] - u[2] * v[2]))));
  }
  return { P, open: sides < n, area: (sides - 2) * Math.PI - turn };
}

const within = (walls, p) => walls.every(({ w }) => p[2] * w[2] - p[0] * w[0] - p[1] * w[1] >= p[2] * (1 - 1e-7));

/** Everything that the piece `d` of the surface `base` must be. */
export function checkPiece(base, d, label, rnd) {
  const tc = onItOf(d), N = tc.N, { P, area, open } = pieceOf(d.walls), one = base.hasFunnel ? pieceOf(base.walls).area : base.area;
  assert.ok(Math.abs(area - N * one) < 2e-3 * (1 + N * one), `${label}: the area is ${N} times the surface's (${area.toFixed(4)}, ${(N * one).toFixed(4)})`);
  if (!base.hasFunnel) { assert.ok(!open, `${label}: every side of the piece is a wall`); for (const p of P) assert.ok(Math.hypot(p[0], p[1]) < 1 + 1e-6, `${label}: the walls close`); }
  const { into, kindOf } = framesOf(d);
  // the copies of a point of the surface are brought into the piece by symmetries that cost nothing, each to a place of its own
  for (let k = 0; k < 3; k++) {
    const r = 1.6 * rnd(), a = 2 * Math.PI * rnd(), p0 = foldPoint(base, [Math.sinh(r) * Math.cos(a), Math.sinh(r) * Math.sin(a), Math.cosh(r)]).q;
    const at = tc.reps.map((R) => foldPoint(d, apply(into(R), p0), 400));
    for (let v = 0; v < N; v++) {
      assert.ok(within(d.walls, at[v].q), `${label}: a copy comes to lie in the piece`);
      assert.equal(kindOf(at[v].M), 0, `${label}: what brings it there costs nothing`);
      for (let u = 0; u < v; u++) assert.ok(Math.hypot(at[u].q[0] - at[v].q[0], at[u].q[1] - at[v].q[1]) > 1e-5, `${label}: no place is had twice`);
    }
  }
  // the cusps (of each it is told how far it is round until the times and the colours have come round)
  const ends = d.ends, all = d.tc, value = (M) => tcLocate(all, origin(M)).vi;
  for (const c of base.allCusps || []) {
    const own = ends.filter((e) => e.key.startsWith(c.key + '/'));
    // (the symmetries that keep a cusp's tip: as many copies as they have values lie round one cusp of the piece)
    const round = new Set([0]), steps = [mul(mul(c.F, horo(1)), c.Finv), ...(c.ideal ? [mul(mul(c.F, [-1, 0, 0, 0, 1, 0, 0, 0, 1]), c.Finv)] : [])].map(value);
    for (const x of round) for (const s of steps) round.add(all.mul[x * all.N + s]);
    assert.equal(own.length * round.size, all.N, `${label}: the cusp ${c.key} has ${all.N / round.size} over it (${own.length})`);
    for (const e of own) {
      const slide = (x) => kindOf(mul(mul(e.F, horo(x)), e.Finv), all);
      assert.equal(slide(1), 0, `${label}: once round the cusp ${e.key} costs nothing`);
      for (let j = 1; j < e.width; j++) assert.notEqual(slide(j / e.width), 0, `${label}: and no shorter way round it does`);
      assert.equal(e.width * (e.ideal || !c.ideal ? 1 : 2), round.size, `${label}: the cusp ${e.key} is as wide as it has copies round it`);
    }
  }
  // every corner on the rim is a tip that the veil knows
  for (const p of P) if (Math.abs(Math.hypot(p[0], p[1]) - 1) < 1e-7) assert.ok(d.tips.some((l) => Math.abs(l[0] * p[0] + l[1] * p[1] + l[2]) < 1e-3 * (1 + l[2])), `${label}: the veil knows the corner at ${p[0].toFixed(3)}, ${p[1].toFixed(3)}`);
  // the veil goes by the height in the surface's own cusp, the same on every copy; and the grid's box holds what is shown
  const [cx, cy] = d.domCenter, [hx, hy] = d.domHalf, map = N <= 4 && d.tips ? veilMap(d, 256) : null;
  for (const c of base.allCusps || []) {
    for (let k = 0; k < 8; k++) {
      const s = k < 6 ? 0.3 + 0.9 * rnd() : TIP_INK[k - 6];
      const y = Math.exp(s), x = k < 6 ? rnd() : 0.5, p = apply(c.F, [x / y, (1 - x * x - y * y) / (2 * y), (1 + x * x + y * y) / (2 * y)]);
      const want = 1 - smooth(TIP_INK[0], TIP_INK[1], s);
      for (const R of tc.reps) {
        const q = foldPoint(d, apply(into(R), p), 400).q, z = toDisc(q), u = (z[0] - cx) / hx, v = (z[1] - cy) / hy;
        assert.ok(Math.abs(veilAt(d, q) - want) < 3e-4, `${label}: the ink at the height ${s.toFixed(2)} of the cusp ${c.key} (${veilAt(d, q)}, ${want})`);
        assert.ok(Math.abs(u) < 1 && Math.abs(v) < 1, `${label}: the grid's box holds the height ${s.toFixed(2)} of the cusp ${c.key}`);
        if (map) {
          const i = Math.min(255, Math.floor((u * 0.5 + 0.5) * 256)), j = Math.min(255, Math.floor((v * 0.5 + 0.5) * 256));
          const zx = cx + ((2 * (i + 0.5)) / 256 - 1) * hx, zy = cy + ((2 * (j + 0.5)) / 256 - 1) * hy, r2 = zx * zx + zy * zy;
          if (r2 < 0.95) assert.ok(Math.abs(map[j * 256 + i] / 255 - veilAt(d, [(2 * zx) / (1 - r2), (2 * zy) / (1 - r2), (1 + r2) / (1 - r2)])) < 0.005, `${label}: the veil's map says the same`);
        }
      }
    }
  }
  // in a funnel the ink ends at one distance from the cuff: the same of it is shown on every copy of a place, however far out
  if (base.hasFunnel) {
    assert.ok(d.cuffs.length > 0 && d.flare >= 1 && d.flare <= 3, `${label}: the ink goes ${d.flare} beyond the cuff`);
    const count = { none: 0, all: 0 };
    for (let k = 0; k < 24; k++) {
      const r = 5 * rnd(), a = 2 * Math.PI * rnd(), p = foldPoint(base, [Math.sinh(r) * Math.cos(a), Math.sinh(r) * Math.sin(a), Math.cosh(r)]).q;
      let least = 1, most = 0;
      for (const R of tc.reps) {
        const q = foldPoint(d, apply(into(R), p), 400).q, z = toDisc(q), v = veilAt(d, q);
        least = Math.min(least, v); most = Math.max(most, v);
        if (v > 0) assert.ok(Math.abs(z[0] - cx) < hx && Math.abs(z[1] - cy) < hy, `${label}: the grid's box holds all that is shown`);
      }
      assert.ok(most - least < 2e-3, `${label}: the copies of a place ${p[2].toFixed(2)} from the middle show the same of the ink (${least}, ${most})`);
      if (most === 0) count.none++; else if (least === 1) count.all++;
    }
    assert.ok(count.all > 0, `${label}: there is a body to see`);
  }
  assert.ok(d.walls.length <= MAX_FLUID_WALLS && d.cusps.length === 0 && d.hasFunnel === !!base.hasFunnel, `${label}: a piece the fluid can keep`);
}

/** The first `most` lists of offsets, one for each of the k generators, that fit the surface's relations. */
export function fitting(rows, k, q, most) {
  const out = [];
  for (let x = 1; x < q ** k && out.length < most; x++) { const off = Array.from({ length: k }, (_, i) => Math.floor(x / q ** i) % q); if (offsetsFit(rows, off, q)) out.push(off); }
  return out;
}

const onH = (p) => [p[0], p[1], Math.hypot(1, p[0], p[1])];
const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) / (1 + a[2]), part = (x) => Math.abs(x - Math.round(x));
// (two places in the piece are one place of the surface also where they lie on its edge, one across a wall or a corner from the other)
const same = (d, a, b, deep = 2) => apart(a, b) < 1e-5 || (deep > 0 && d.walls.some((w) => { const z = a[2] * w.w[2] - a[0] * w.w[0] - a[1] * w.w[1]; return z < a[2] * (1 + 1e-6) && same(d, apply(w.gInv, a), b, deep - 1); }));
// (and what the copy has that a place lies in, on a piece whose walls carry the colours, by each way to where the jet stands: over an edge too)
const waysTo = (d, a, b, perm, near = 1e-5, deep = 2) => (apart(a, b) < near ? [perm] : deep > 0 ? d.walls.filter(({ w }) => a[2] * w[2] - a[0] * w[0] - a[1] * w[1] < a[2] * (1 + 0.1 * near)).flatMap((w) => waysTo(d, apply(w.gInv, a), b, crossInk(d.colorSym, perm, w.colorSwap), near, deep - 1)) : []);
/** (the walls of a surface of many handles are long products, and a place that comes home by one way and by another is a thousandth off) */
const NEAR = 2e-3;

/**
 * The jets, the law that the hand holds the fluid to, the copies of a pencil's stroke and the picture on the piece `d` of the surface `m`, whose own is `base`, under n colours (where that is more
 * than 1) and q parts of the period, `gens` its generators. How many copies of splats were looked at.
 */
export function checkLaw({ m, base, d, gens, n, q, label, rnd }) {
  const k = gens.length;
  const { S, Si, into } = framesOf(d), tc = d.tc, laidIn = copiesOn(d), images = tcImages(tcGet(), k), js = buildJets(m, d);
  assert.ok(js.jets.length >= laidIn && js.jets.length % laidIn === 0, `${label}: whole sets of copies (${js.jets.length} jets, ${laidIn} copies)`);
  // the jets: a generator carries each into a copy of the same nozzle, in the colour and at the time that it gives
  const homes = js.jets.map((j) => foldPoint(d, j.q, 400).q);
  // (`now`: its colour there, which on a piece whose walls carry the colours is its own as the copy of that place shows it)
  const onto = (j, M) => {
    const f = foldPoint(d, apply(M, j.q), 400), hit = js.jets.filter((o, i) => o.src === j.src && same(d, f.q, homes[i]));
    assert.equal(hit.length, 1, `${label}: the jet ${j.name} comes onto one copy of its nozzle (${hit.length})`);
    return { ...hit[0], now: d.times && n > 1 ? waysTo(d, f.q, hit[0].q, f.colorPerm).map((perm) => permOfPlace(n, perm)[hit[0].tccNow]) : [hit[0].tccNow] };
  };
  for (let g = 0; g < k; g++) {
    const M = mul(into(gens[g].M), Si);
    for (const j of js.jets) {
      const o = onto(j, M);
      if (n > 1) assert.ok(o.now.includes(images[g].p[j.tccNow]), `${label}: ${gens[g].name} gives the jet ${j.name} its colour`);
      assert.ok(part((o.tph || 0) - (j.tph || 0) - images[g].t / q) < 1e-9, `${label}: ${gens[g].name} sets the jet ${j.name} back by its part of the period`);
    }
  }
  // the hand: where the inverse of a generator takes a place, its law finds the picture so many parts earlier
  // (one copy of the surface, whose walls carry the colours, is its own law)
  if (laidIn > 1) assert.ok(tc.hold && tc.hold.list.length >= 1, `${label}: the hand has a law to hold the fluid to`); else assert.equal(tc.hold, null);
  for (const h of tc.hold?.list || []) for (const j of js.jets) assert.ok(part((j.tph || 0) - (onto(j, h.G).tph || 0) - h.parts / q) < 1e-9, `${label}: the hand's law is the jets' own`);
  // the pencil: a stroke across the middle of the picture is laid again in every other kind of copy, at the same place of the surface, after the wait that the copies' values say
  const sp = strokeSplats(m, d, { p: onH([0.05, 0.02]) }, { p: onH([0.17, 0.09]) }, [0.9, 0.5, 0.1], { targetPx: 0, zoom: 1 }), plan = strokeEchoes(d, sp);
  assert.ok(sp.length >= 1 && plan.length === (laidIn - 1) * sp.length, `${label}: a copy of each splat in every other kind (${plan.length} of ${sp.length})`);
  const placeOf = (s) => { const at = tcLocate(tc, apply(Si, s.src.q)); return { vi: at.vi, q: apply(at.f, apply(Si, s.src.q)) }; }, ways = sp.map(placeOf);
  // (`own`: the ink of a splat as the copy of the least value has it; an echo is the same ink)
  const own = (s, { vi }) => turnInkBack(d.colorSym, s.color, inkOfCode(d.colorSym, wheelCode(tc.vals[vi].p)));
  for (const e of plan) {
    const to = placeOf(e.s);
    // (a wall that carries the colours is crossed on the way home: the copy is then the one at that time)
    assert.ok((to.vi === e.kind || (d.times && tc.vals[to.vi].t === tc.vals[e.kind].t)) && within(d.walls, e.s.src.q), `${label}: laid in the copy it is said to be in`);
    const from = ways.findIndex((w) => same(base, to.q, w.q) && w.vi !== to.vi && part(e.wait / tc.period - (tc.vals[to.vi].t - tc.vals[w.vi].t) / q) < 1e-9);
    assert.ok(from >= 0, `${label}: at the stroke's own place of the surface, after the wait between the two copies`);
    if (d.times) { const a = own(e.s, to), b = own(sp[from], ways[from]); assert.ok(a.every((x, i) => Math.abs(x - b[i]) < 1e-9), `${label}: in the stroke's ink as that copy has it (${a} and ${b})`); }
  }
  // the picture: a place of it shows the same place of the surface, whatever the assignment
  const P = picToDomMatrix(m, d), P0 = picToPieceRaw(m, base);
  for (let i = 0; i < 4; i++) {
    const x = onH([1.6 * (rnd() - 0.5), 1.6 * (rnd() - 0.5)]), a = foldPoint(base, apply(mul(Si, P.M), x), 400).q, b = foldPoint(base, apply(P0, x), 400).q;
    assert.ok(same(base, a, b), `${label}: the picture shows the surface where it was`);
  }
  assert.ok(S === I || Math.abs(d.C0[8] - mul(S, base.C0)[8]) < 1e-9, `${label}: the piece's own frame`);
  return plan.length;
}

/** What the piece `d` of the surface `base` must be besides (checkPiece) that has a sheet for each time (src/fluid-sheets.js): its walls lead from sheet to sheet, by as many as the way over them costs, and from colour to colour. */
export function checkSheets(base, d, label, rnd, places = 12) {
  const { tc } = d, N = sheetsOf(d), step = tc.m / N, { Si } = framesOf(d);
  assert.ok(N > 1 && copiesOn(d) === N && N === new Set(tc.vals.map((v) => v.t)).size, `${label}: a sheet for each of its times (${N})`);
  const at = (q) => tcLocate(tc, apply(Si, q)).vi;
  for (let k = 0; k < places; k++) {
    const r = 3 * rnd(), a = 2 * Math.PI * rnd(), s = Math.floor(N * rnd()), x = [Math.sinh(r) * Math.cos(a), Math.sinh(r) * Math.sin(a), Math.cosh(r)], f = foldPoint(d, x, 400, [0, 0, s]);
    // (what brings the place home, by the group itself)
    const way = tc.vals[tc.mul[at(x) * tc.N + tc.inv[at(f.q)]]];
    assert.equal(f.colorPerm[2], (s + way.t / step) % N, `${label}: the sheet that a place is on, by what it costs to bring it home`);
    assert.deepEqual(permOfPlace(tc.n, f.colorPerm), way.p, `${label}: and its colours`);
  }
}

/**
 * The jets, the hand's law and the pencil on such a piece `d` of the surface `m`, whose own is `base` and whose generators are `gens`. A generator takes a jet that is on a sheet onto one of the same nozzle, so many sheets on as it costs steps, and there it
 * is shown in the colour that the generator gives. How many copies of splats were looked at.
 */
export function checkSheetLaw({ m, base, d, gens, label }) {
  const { tc } = d, { n } = tc, N = sheetsOf(d), step = tc.m / N, { into, Si } = framesOf(d), images = tcImages(tcGet(), gens.length), { jets } = buildJets(m, d), plain = buildJets(m, base).jets;
  assert.ok(jets.length >= N && jets.length % N === 0, `${label}: as many on every sheet (${jets.length} jets, ${N} sheets)`);
  gens.forEach((g, i) => {
    const M = mul(into(g.M), Si), { p, t } = images[i];
    // (one of oooo's generators is no longer exact: it brings the surface's own nozzles home a hundredth off)
    if (plain.some((j) => { const q = foldPoint(base, apply(g.M, j.q), 400).q; return !plain.some((o) => o.src === j.src && same(base, q, o.q)); })) return;
    for (const j of jets) {
      const f = foldPoint(d, apply(M, j.q), 400, [0, 0, j.inkAt[2]]);
      // (each jet of the same nozzle that the place is one with, by the ways over an edge that it may lie on)
      const hits = jets.filter((o) => o.src === j.src).flatMap((o) => waysTo(d, f.q, o.q, f.colorPerm, NEAR).filter((perm) => perm[2] === o.inkAt[2]).map((perm) => ({ o, perm })));
      assert.ok(hits.length > 0, `${label}: ${g.name} takes the jet ${j.name} onto one of its nozzle`);
      for (const { o, perm } of hits) {
        assert.ok(part((o.tph || 0) - (j.tph || 0) - t / tc.m) < 1e-9, `${label}: ${g.name} sets the jet ${j.name} back by its part of the period`);
        if (n > 1) assert.equal(permOfPlace(n, perm)[o.tccNow], p[j.tccNow], `${label}: and gives it its colour`);
      }
    }
  });
  // the hand: it draws a place towards the same place on the sheet before, one step of the times ago
  assert.deepEqual(tc.hold.list.map(({ G, parts, on }) => [G, parts, on]), [[I, step, N - 1]], `${label}: the hand's one law`);
  for (const j of jets) assert.ok(jets.some((o) => o.src === j.src && part((j.tph || 0) - (o.tph || 0) - 1 / N) < 1e-9 && waysTo(d, j.q, o.q, [0, 0, (j.inkAt[2] + N - 1) % N], NEAR).some((perm) => perm[2] === o.inkAt[2])), `${label}: which is the jets' own`);
  // the pencil: a stroke is laid at its own place on every other sheet, so many steps later, in the ink it has at home
  const sp = strokeSplats(m, d, { p: onH([0.05, 0.02]) }, { p: onH([0.17, 0.09]) }, [0.9, 0.5, 0.1], { targetPx: 0, zoom: 1 }), plan = strokeEchoes(d, sp);
  assert.ok(sp.length >= 1 && plan.length === (N - 1) * sp.length, `${label}: a copy of each splat on every other sheet (${plan.length} of ${sp.length})`);
  for (const e of plan) {
    const k = Math.round((e.wait / tc.period) * N), of = sp.find((x) => x.src === e.s.src);
    assert.ok(of && Math.abs(e.wait - (k / N) * tc.period) < 1e-9 && tc.vals[e.kind].t === step * e.s.symPerm[2], `${label}: after a whole number of steps`);
    assert.deepEqual(e.s.copies.map((c) => [c.q, c.s]), of.copies.map((c) => [c.q, (c.s + k) % N]), `${label}: at the stroke's own place, ${k} sheets on`);
    assert.deepEqual([e.s.color, e.s.symPerm], [of.color, [of.symPerm[0], of.symPerm[1], (of.symPerm[2] + k) % N]], `${label}: in the stroke's ink`);
  }
  // (and wherever a splat's copies lie, each is on the sheet from which the splat is seen there)
  for (const c of [...jets, ...sp.map((x) => ({ q: x.src.q, inkAt: x.symPerm, copies: x.copies }))].flatMap((j) => j.copies.map((k) => ({ ...k, of: j })))) {
    assert.ok(waysTo(d, foldPoint(d, c.q, 400).q, c.of.q, foldPoint(d, c.q, 400, [0, 0, c.s]).colorPerm, NEAR).some((perm) => perm[2] === c.of.inkAt[2]), `${label}: a copy of a splat on the sheet ${c.s}`);
  }
  return plan.length;
}
