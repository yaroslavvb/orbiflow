// cusps.test.js — a cone point of order infinity (his ask, Tue 1 Dec 2026: "implement the "infinity" symbol").
import test from 'node:test';
import assert from 'node:assert/strict';
import { mul, mulAll, apply, inv, I3, matDiff, dist, mdot, fromDisc, horo, horoDist, tx, ORIGIN, TAU } from '../src/hyp.js';
import { hexagon, seamLength, thirdFrom, exists, inside } from '../src/pants.js';
import { defaultState, geometry, checkState, areaOf, isHyperbolic, conePoint, reroot } from '../src/tree.js';
import { locate } from '../src/tile-locate.js';
import { tilesNear, coshGap } from '../src/tile-walk.js';
import { TileSet } from '../src/tile-set.js';
import { rng, randomState } from './support.js';

const INF = Infinity;
export const CUSP_SIGS = [[INF, 3, 3], [2, 3, INF], [INF, INF, INF], [INF, 3, 3, 3], [2, INF, 2, INF], [INF, INF, INF, INF], [3, INF, 4, INF, 2], [INF, 2, 2, 2, 2, 3]];
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;
const off = (u, v) => Math.max(Math.abs(u[0] - v[0]), Math.abs(u[1] - v[1]), Math.abs(u[2] - v[2]));

test('a hexagon with cusps: its seams are asymptotic there, and it holds half of the horocycle of length 1', () => {
  const R = rng(5), spec = () => { const k = Math.floor(R() * 3); return k === 0 ? { cone: INF } : k === 1 ? { cone: 2 + Math.floor(R() * 6) } : { cuff: 0.3 + 5 * R() }; };
  let seen = 0;
  for (let trial = 0; trial < 400; trial++) {
    const ends = [spec(), spec(), spec()];
    if (!ends.some((e) => e.cone === INF) || !exists(ends)) continue;
    seen++;
    const H = hexagon(ends), c = ends.map((e) => (e.cone === INF ? 1 : e.cone ? Math.cos(Math.PI / e.cone) : Math.cosh(e.cuff / 2)));
    for (let i = 0; i < 3; i++) assert.ok(near(mdot(H.w[(i + 1) % 3], H.w[(i + 2) % 3]), -c[i], 1e-9 * (1 + c[i])), 'the seams meet as they should');
    assert.ok(matDiff(mulAll(H.gen[0], H.gen[1], H.gen[2]), I3) < 1e-7, 'the three motions multiply to nothing');
    H.end.forEach((e, i) => {
      if (ends[i].cone !== INF) return;
      assert.equal(e.kind, 'cusp');
      assert.ok(Math.abs(mdot(e.X, e.X)) < 1e-9 * e.X[2] * e.X[2] && e.X[2] > 0, 'an ideal point');
      assert.ok(off(apply(H.gen[i], e.X), e.X) < 1e-7 * (1 + e.X[2]), 'which its own motion keeps: a parabolic one');
      for (const [p, seam] of [[e.a, (i + 1) % 3], [e.b, (i + 2) % 3]]) { assert.ok(Math.abs(horoDist(p, e.X)) < 1e-9); assert.ok(Math.abs(mdot(p, H.w[seam])) < 1e-9 * p[2]); }
      // the arc from a to b is half a unit long, and the hexagon's own motion slides the horocycle by one unit
      assert.ok(dist(apply(mul(e.K, horo(0.5)), ORIGIN), e.b) < 1e-9 * e.b[2]);
      const turn = mul(inv(e.K), mul(H.gen[i], e.K));
      assert.ok(Math.min(matDiff(turn, horo(1)), matDiff(turn, horo(-1))) < 1e-7, 'one turn about the cusp is one unit along its horocycle');
      // the horoball lies inside the hexagon's own three lines: the seam opposite keeps ln(2 (c_j + c_k)) away
      assert.ok(near(Math.log(Math.abs(mdot(H.w[i], e.X))), Math.log(2 * (c[(i + 1) % 3] + c[(i + 2) % 3])), 1e-8));
    });
    // the polygon it is measured by: finite, convex, and inside the hexagon
    for (const v of H.verts) { assert.ok(Number.isFinite(v[2]) && near(mdot(v, v), -1, 1e-7 * v[2] * v[2])); assert.ok(inside(H, v, 1e-7 * v[2])); }
    for (const sd of H.sides) for (const v of H.verts) assert.ok(mdot(v, sd.n) < 1e-7 * v[2]);
    // the seam between ends 0 and 1 and the third end determine each other
    assert.ok(near(thirdFrom(ends[0], ends[1], seamLength(ends[0], ends[1], ends[2])), c[2], 1e-9 * (1 + c[2])));
  }
  assert.ok(seen > 100);
  // a cusp is the limit of sharper and sharper cone points: the pair of pants (p, 3, 4) comes to (infinity, 3, 4)
  const lim = hexagon([{ cone: INF }, { cone: 3 }, { cone: 4 }]), big = hexagon([{ cone: 1e6 }, { cone: 3 }, { cone: 4 }]);
  // (the horocycle of length 1 is where the circle of length 1 round the sharp cone point comes to lie: sinh r = p / 2 pi)
  const r1 = Math.asinh(1e6 / TAU), T = tx(lim.d / 2 - big.d / 2);
  assert.ok(Math.abs(big.d - r1 - lim.d) < 1e-6, 'the seam, up to that circle, is the seam up to the horocycle');
  assert.ok(dist(apply(T, big.end[2].P), lim.end[2].P) < 1e-6, 'and the third corner stands where it stands in the limit');
});

test('the surfaces with cusps are hyperbolic or refused, and their default shapes are sound', () => {
  assert.ok(!isHyperbolic([2, 2, INF]), '22∞ is flat');
  assert.ok(isHyperbolic([2, 3, INF]));
  assert.ok(near(areaOf([2, 3, INF]), Math.PI / 3), 'the modular surface: a sixth of a full turn');
  assert.ok(near(areaOf([INF, INF, INF]), TAU));
  for (const orders of CUSP_SIGS) {
    const st = defaultState(orders);
    assert.equal(checkState(st), null, orders.join(' '));
    const geo = geometry(st);
    for (let f = 0; f < orders.length; f++) assert.ok(conePoint(geo, f).every(Number.isFinite));
    assert.ok(st.view.every(Number.isFinite));
  }
});

test('with cusps too the hexagons tile: every point of the plane lies in exactly one, far into a cusp as well', () => {
  const R = rng(23);
  for (const orders of CUSP_SIGS) {
    for (let trial = 0; trial < 4; trial++) {
      const st = trial === 0 ? defaultState(orders) : randomState(orders, R);
      assert.equal(checkState(st), null);
      const geo = geometry(st);
      for (let q = 0; q < 40; q++) {
        const r = 0.9 * Math.sqrt(R()), a = TAU * R(), x = fromDisc(r * Math.cos(a), r * Math.sin(a));
        // every tile that could hold x: those whose polygon comes within a little of it, and x's own
        const here = locate(geo, x);
        assert.ok(here, `${orders.join(' ')} trial ${trial}: a point lies in no tile`);
        let count = 0, edge = false;
        const seen = new TileSet(), todo = [here];
        seen.add(here.y, here.par, apply(here.M, geo.hex[here.y].centre));
        while (todo.length && seen.n < 400) {
          const t = todo.pop(), H = geo.hex[t.y], loc = apply(inv(t.M), x);
          let m = -Infinity;
          for (const s of H.sides) if (s.chord === undefined) m = Math.max(m, mdot(loc, s.n));
          if (!H.flat) { if (m < -1e-7 * x[2]) count++; else if (m < 1e-7 * x[2]) edge = true; }
          if (m > 1.5) continue;                                          // (far from x: nothing beyond it holds x)
          for (const nb of geo.nb[t.y][t.par]) { const u = { y: nb.y, par: nb.par, M: mul(t.M, nb.M) }; if (seen.add(u.y, u.par, apply(u.M, geo.hex[u.y].centre))) todo.push(u); }
        }
        if (!edge) assert.equal(count, 1, `${orders.join(' ')} trial ${trial}: a point lies in ${count} tiles`);
      }
      // a point deep inside a cusp's horoball has its tile too
      const h = geo.home[orders.indexOf(INF)], e = geo.hex[h.y].end[h.i], deep = apply(geo.M[h.y], apply(mulAll(e.K, horo(0.2), [1, 0, 0, 0, Math.cosh(-6), Math.sinh(-6), 0, Math.sinh(-6), Math.cosh(-6)]), ORIGIN));
      const t = locate(geo, deep, { y: h.y, par: 0, M: geo.M[h.y] });
      assert.ok(t && t.y === h.y, 'six deep in the cusp: still in the cusp\'s own pair of pants');
    }
  }
});

test('the quick distance from the middle to a tile holds for the polygons of hexagons with cusps', () => {
  const R = rng(31);
  for (const orders of CUSP_SIGS.slice(3)) {
    const st = randomState(orders, R), geo = geometry(st);
    reroot(st, geo);
    const tiles = tilesNear(geometry(st), 3.2), g2 = geometry(st);
    assert.ok(tiles.length > 8 && tiles.length < 3000, `${orders.join(' ')}: ${tiles.length} tiles`);
    for (const t of tiles.slice(0, 200)) {
      const H = g2.hex[t.y], z = coshGap(H, t.M);
      // by hand: the nearest of the polygon's points to the middle, along its sides
      let best = Infinity, inside = true;
      const V = H.verts.map((v) => apply(t.M, v)), m = V.length;
      for (let k = 0; k < m; k++) {
        const a = V[k], b = V[(k + 1) % m], d = dist(a, b);
        for (let i = 0; i <= 200; i++) { const u = (i / 200) * d, sh = Math.sinh(d) || 1, ka = Math.sinh(d - u) / sh, kb = Math.sinh(u) / sh; best = Math.min(best, a[2] * ka + b[2] * kb); }
        if (mdot(ORIGIN, apply(t.M, H.sides[k].n)) > 1e-12) inside = false;
      }
      if (inside && !H.flat) best = 1;
      assert.ok(Math.abs(z - best) < 2e-3 * best, `${orders.join(' ')}: ${z} against ${best}`);
      assert.ok(z <= Math.cosh(3.2) * (1 + 1e-9));
    }
  }
});

// ---------------------------------------------------------------------------------------------------------------
// the chainmail
import { rims, scene, cornerFrame, RMAX, OWN, CUSP_DEEP } from '../src/pattern.js';
import { makeModel, featuresOf, cutsOf, setTw, setLen, decode, encode } from '../src/model.js';
import { rot, ty } from '../src/hyp.js';

const DEEP = Math.exp(CUSP_DEEP);
/** A feature's own frame in the standard position of its pair of pants: at a cone point, or on the horocycle a cusp's rim is measured from. */
const frameOfF = (m, x) => { const h = m.geo.home[x.end.f], e = m.geo.hex[h.y].end[h.i]; return x.kind === 'cusp' ? mul(e.K, ty(-CUSP_DEEP)) : cornerFrame(m.geo, x.end.f); };
/** The same surface with that feature at the middle of the picture. */
function seenFromF(m, x) { const h = m.geo.home[x.end.f], st = { ...m.st, root: h.y, view: inv(frameOfF(m, x)) }; return { kind: 'H', st, geo: geometry(st) }; }
/** Every feature within R of the middle, from the picture's own list: points, and cusps as the horocycles rims are measured from. */
function sitesOfF(m2, R) {
  const sc = scene(m2, R), P = [], Hc = [];
  for (const c of sc.cones) if (c.p[2] > 1 + 1e-9) P.push({ p: c.p, key: 'f' + c.f });
  for (const c of sc.ideal) { const X = c.X.map((v) => v * DEEP); if (Math.abs(X[0]) + Math.abs(X[1] + 1) + Math.abs(X[2] - 1) > 1e-6) Hc.push({ X, key: 'f' + c.f }); }
  return { P, Hc };
}
function reachByF(sites, key, own, a, v) {
  const hit = (r) => {
    const c = Math.cosh(r), s = Math.sinh(r), y = [a[0] * c + v[0] * s, a[1] * c + v[1] * s, a[2] * c + v[2] * s];
    for (const q of sites.P) if ((q.key === key) === own && dist(y, q.p) <= r) return true;
    for (const q of sites.Hc) if ((q.key === key) === own && horoDist(y, q.X) <= r) return true;
    return false;
  };
  if (!hit(RMAX)) return RMAX;
  let lo = 0, hi = RMAX;
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (hit(mid)) hi = mid; else lo = mid; }
  return hi;
}
/** A cusp's rim, as it is handed out (in the frame K), read back: where each point stands along the horocycle its rim is measured from, and how far off it. */
const readCusp = (q) => { const p = apply(ty(CUSP_DEEP), q), lam = p[1] + p[2]; return { u: p[0] / lam, r: Math.log(lam) }; };

test('the chainmail of a surface with cusps: a rim for every feature, each point of it where it should be', () => {
  const R = rng(41);
  let rays = 0;
  for (const orders of CUSP_SIGS) {
    for (let trial = 0; trial < 2; trial++) {
      const m = makeModel(orders);
      if (trial) for (const c of Object.keys(m.st.cuts)) { setLen(m, c, Math.max(0.9, m.st.cuts[c].len * (0.7 + 0.7 * R()))); setTw(m, c, 0.9 * (R() - 0.5)); }
      const starts = Object.fromEntries(featuresOf(m).map((x) => [x.key, trial ? R() : 0])), got = rims(m, starts, undefined, { raw: true }), name = orders.join(' ') + (trial ? ' (moved)' : '');
      for (const x of featuresOf(m)) {
        const rim = got[x.key];
        assert.ok(rim && rim.open === (x.kind === 'cusp'), `${name}: ${x.name} has its rim, open only round a cusp`);
        const far = x.kind === 'cusp' ? Math.max(...rim.off) : rim.reach, m2 = seenFromF(m, x), sites = sitesOfF(m2, Math.min(2 * RMAX, (2 * far) / OWN + 0.4)), n = rim.open ? rim.pts.length - 1 : rim.pts.length;
        assert.ok(far < 0.84 * RMAX - 1e-6, `${name}: ${x.name}: its rim stands ${far.toFixed(2)} off at most`);
        for (let k = 0; k < n; k += 3) {
          let a, v, r;
          if (x.kind === 'cusp') { const g = readCusp(rim.pts[k]), q = (g.u * g.u) / 2; a = [g.u, -q, 1 + q]; v = [g.u, 1 - q, q]; r = g.r; }
          else {
            const y = apply(inv(mul(cornerFrame(m.geo, x.end.f), rot(starts[x.key]))), rim.pts[k]), phi = (TAU * k) / n;
            r = Math.acosh(Math.max(1, y[2]));
            // (the walk's frame is turned by the start; the sites are listed in the corner's own frame)
            a = ORIGIN; v = [Math.cos(phi + starts[x.key]), Math.sin(phi + starts[x.key]), 0];
            assert.ok(Math.hypot(y[0] - Math.sinh(r) * Math.cos(phi), y[1] - Math.sinh(r) * Math.sin(phi)) < 1e-8 * Math.cosh(r), `${name}: ${x.name}: its point ${k} lies on its ray`);
          }
          const want = Math.min(OWN * reachByF(sites, x.key, true, a, v), 1.08 * reachByF(sites, x.key, false, a, v));
          assert.ok(Math.abs(r - want) < 2e-6, `${name}: ${x.name}: ray ${k}: the rim is ${r.toFixed(6)} off, and should be ${want.toFixed(6)}`);
          rays++;
        }
        if (x.kind === 'cusp') {
          // one turn: the points run a whole unit along the horocycle of length 1, evenly, and the rim closes on its next turn
          const g0 = readCusp(rim.pts[0]), g1 = readCusp(rim.pts[n]);
          assert.ok(near((g1.u - g0.u) * DEEP, 1, 1e-9) && near(g0.r, g1.r, 1e-9), `${name}: ${x.name}: a rim one turn long`);
          assert.ok(rim.off.every((d) => d > 1e-3), `${name}: ${x.name}: nowhere pinched onto the horocycle it is measured from`);
        }
      }
      // with no tile dropped from the walk the rims are the same
      const all = rims(m, starts, undefined, { raw: true, everything: true });
      for (const x of featuresOf(m)) for (let k = 0; k < got[x.key].pts.length; k += 5) assert.ok(dist(got[x.key].pts[k], all[x.key].pts[k]) < 1e-9, `${name}: ${x.name}: measured, not searched for`);
    }
  }
  assert.ok(rays > 1200, rays + ' rays tried');
});

/** Every rim as numbers that do not depend on how it is laid. */
function profilesF(m) {
  const got = rims(m, {}), out = {};
  for (const x of featuresOf(m)) {
    const rim = got[x.key];
    if (x.kind === 'cusp') out[x.key] = rim.off.slice();
    else { const F = inv(cornerFrame(m.geo, x.end.f)); out[x.key] = rim.pts.map((q) => Math.acosh(Math.max(1, apply(F, q)[2]))); }
  }
  return out;
}
function apartF(M, A, B = null) {
  let worst = 0, where = '';
  for (const key of Object.keys(M)) { let d = 0; for (let k = 0; k < M[key].length; k++) d = Math.max(d, Math.abs(M[key][k] - (B ? (A[key][k] + B[key][k]) / 2 : A[key][k]))); if (d > worst) { worst = d; where = key; } }
  return { d: worst, where };
}
function jumpsAlongF(addr, set, lo, hi, steps, tol = 0.02) {
  const shape = (v) => { const m = decode(addr); set(m, v); return profilesF(m); }, found = [];
  const check = (va, A, vb, B, depth) => {
    const vm = (va + vb) / 2, M = shape(vm), off = apartF(M, A, B);
    if (off.d <= tol / 2) return;
    if (vb - va < 1e-6 || depth > 24) { found.push(`at ${vm.toFixed(5)} the rim of ${off.where} jumps by ${apartF(A, B).d.toFixed(3)}`); return; }
    check(va, A, vm, M, depth + 1); check(vm, M, vb, B, depth + 1);
  };
  let va = lo, A = shape(lo);
  for (let i = 1; i <= steps; i++) { const vb = lo + ((hi - lo) * i) / steps, B = shape(vb); check(va, A, vb, B, 0); va = vb; A = B; }
  return found;
}

test('no rim jumps on a surface with cusps: over the whole run of every Twist and every Length', () => {
  for (const orders of [[INF, 3, 3, 3], [2, INF, 2, INF], [INF, INF, INF, INF], [3, INF, 4, INF, 2]]) {
    const m = makeModel(orders), addr = encode(m);
    assert.ok(decode(addr), 'the address brings the surface back: ' + addr);
    for (const c of Object.keys(m.st.cuts)) {
      const len = m.st.cuts[c].len;
      assert.deepEqual(jumpsAlongF(addr, (mm, v) => setTw(mm, c, v), -0.5, 0.5, 12), [], `${orders.join(' ')}: Twist of the cut ${c}`);
      assert.deepEqual(jumpsAlongF(addr, (mm, v) => setLen(mm, c, v), Math.min(0.6, len), Math.max(7, len), 16), [], `${orders.join(' ')}: Length of the cut ${c}`);
    }
  }
});

// ---------------------------------------------------------------------------------------------------------------
// Cut
import { cut, join, canCut, findArc } from '../src/carve.js';
import { pieces, partOf, setTwist, setLength, cloneState } from '../src/tree.js';
import { parseSignature, doCut, doJoin, piecesOf, sigText, sigToken } from '../src/model.js';

/** Every copy of every cone point within R of the middle, and every copy of every cusp whose horocycle of length 1 comes within R: [[points or null vectors of feature 0], ...]. */
function copiesC(st, R) {
  const geo = geometry(st), tiles = tilesNear(geo, R + 1.5, { max: 200000 }), out = st.orders.map(() => []);
  for (const t of tiles) for (let i = 0; i < 3; i++) {
    const e = st.pants[t.y][i];
    if (e.f === undefined) continue;
    const E = geo.hex[t.y].end[i], p = apply(t.M, E.kind === 'cusp' ? E.X : E.P);
    if (p[2] > (E.kind === 'cusp' ? Math.exp(R) : Math.cosh(R))) continue;
    if (!out[e.f].some((q) => off(p, q) < 1e-6 * (1 + p[2]))) out[e.f].push(p);
  }
  return out;
}
function samePatternC(st, A, B, tol = 1e-6, Rin = Infinity) {
  for (const [X, Y, name] of [[A, B, 'before'], [B, A, 'after']]) for (let f = 0; f < X.length; f++) for (const p of X[f]) {
    const cusp = st.orders[f] === INF;
    if (p[2] > (cusp ? Math.exp(Rin) : Math.cosh(Rin))) continue;
    let best = Infinity;
    for (const q of Y[f]) best = Math.min(best, cusp ? off(p, q) / (1 + p[2]) : dist(p, q));
    if (best > tol) return `feature ${f}: a copy ${name} has none within ${tol} (nearest ${best.toExponential(2)})`;
  }
  return null;
}
const pickOf = (R, list) => list[Math.floor(R() * list.length)];
const stateOf = (text) => makeModel(parseSignature(text)).st;

test('the four-times punctured sphere opens as the double of the ideal square: the cut round two neighbours is 2 acosh 3', () => {
  const st = defaultState([INF, INF, INF, INF]);
  assert.ok(near(st.cuts[1].len, 2 * Math.acosh(3), 1e-9));
  const r = cut(st, { f: 0 }, { f: 1 });
  assert.equal(r.fresh, false, 'the cut round the first two is the hidden one, shown');
  // the other pair of neighbours: the same length, by the square's own symmetry; and the pair across is cut too
  const r2 = cut(st, { f: 1 }, { f: 2 });
  assert.equal(r2.fresh, true);
  assert.ok(near(r2.st.cuts[r2.id].len, 2 * Math.acosh(3), 1e-7), 'the cut round the next two: ' + r2.st.cuts[r2.id].len);
  const r3 = cut(st, { f: 0 }, { f: 2 });
  assert.ok(r3.st.cuts[r3.id].len > 2 * Math.acosh(3) + 0.5, 'the cut round two opposite ones is longer');
  for (const q of [r, r2, r3]) assert.equal(samePatternC(st, copiesC(st, 3), copiesC(q.st, 3), 1e-6, 2.8), null);
  // the arc between two cusps is measured between their horocycles of length 1: for two neighbours, ln 4 at the least (ideal triangle) and here ln 4 + something
  const A = findArc(st, { f: 0 }, { f: 1 });
  assert.ok(near(A.d, Math.log(2 * (Math.cosh(st.cuts[1].len / 2) + 1)), 1e-9), 'e^d = 2 (cosh(L / 2) + 1)');
});

test('a cut round a cusp and anything else re-cuts the piece and does not move the pattern', () => {
  const R = rng(53);
  let made = 0;
  for (const text of ['∞333', '2∞2∞', '∞∞∞∞', '3∞4∞2', '∞22223', 'o∞∞', 'o∞3', '∞∞**', '∞3*', '∞∞*3']) {
    for (let trial = 0; trial < 3; trial++) {
      const st = stateOf(text);
      if (trial) for (const c of Object.keys(st.cuts)) { if (st.cuts[c].arc !== undefined) continue; setLength(st, c, Math.max(1.0, st.cuts[c].len * (0.75 + 0.5 * R()))); if (st.cuts[c].mir === undefined) setTwist(st, c, 0.7 * (R() - 0.5)); }
      assert.equal(checkState(st), null, text);
      const before = copiesC(st, 3), P = pieces(st), big = P.list.filter((p) => !p.collar && p.ends.length >= 4);
      for (const piece of big) for (let i = 0; i < piece.ends.length; i++) for (let j = i + 1; j < piece.ends.length; j++) {
        const x = piece.ends[i], y = piece.ends[j];
        if (!canCut(st, x, y).ok) continue;
        let r;
        try { r = cut(st, x, y); } catch (e) { assert.ok(/too far apart|too stretched|not parted/.test(e.message), `${text} trial ${trial}: ${e.message}`); continue; }
        made++;
        assert.equal(checkState(r.st), null);
        assert.equal(samePatternC(st, before, copiesC(r.st, 3), 2e-6, 2.8), null, `${text} trial ${trial}: ${JSON.stringify(x)} ${JSON.stringify(y)}`);
        assert.equal(pieces(r.st).list.filter((p) => !p.collar).length, P.list.filter((p) => !p.collar).length + 1);
      }
    }
  }
  assert.ok(made > 80, made + ' cuts made');
});

test('cut after cut on surfaces with cusps, down to pairs of pants; a cut joined and made again is the same cut', () => {
  const R = rng(59);
  let fresh = 0, shown = 0;
  for (const text of ['∞333', '∞∞∞∞', '3∞4∞2', '∞∞∞∞∞', '∞22223', '2∞3∞4∞', 'o∞∞', 'oo∞', '∞∞∞*']) {
    for (let trial = 0; trial < 3; trial++) {
      let st = stateOf(text);
      if (trial) for (const c of Object.keys(st.cuts)) { setLength(st, c, Math.max(1.0, st.cuts[c].len * (0.8 + 0.4 * R()))); if (st.cuts[c].mir === undefined) setTwist(st, c, 0.6 * (R() - 0.5)); }
      const before = copiesC(st, 2.6);
      for (let step = 0; step < 12; step++) {
        const P = pieces(st), big = P.list.filter((p) => p.ends.length >= 4);
        if (!big.length) break;
        const piece = pickOf(R, big), x = pickOf(R, piece.ends);
        let y = pickOf(R, piece.ends);
        while (y === x) y = pickOf(R, piece.ends);
        let r;
        try { r = cut(st, x, y); } catch (e) { assert.ok(/too far apart|too stretched/.test(e.message), `${text} trial ${trial} step ${step}: ${e.message}`); continue; }
        if (r.fresh) fresh++; else shown++;
        assert.equal(checkState(r.st), null);
        assert.equal(samePatternC(st, before, copiesC(r.st, 2.6), 2e-5, 2.4), null, `${text} trial ${trial} step ${step}`);
        // joined and made again: the same cut
        const back = join(r.st, r.id), again = cut(back, x, y);
        assert.ok(near(again.st.cuts[again.id].len, r.st.cuts[r.id].len, 1e-7) && again.fresh === false, `${text}: joined and cut again`);
        st = r.st;
      }
    }
  }
  assert.ok(fresh > 15 && shown > 5, `fresh ${fresh}, shown ${shown}`);
});

test('signatures with ∞: read as ∞, i or inf; written with ∞, and with i in an address, which brings the shape back', () => {
  for (const [text, want] of [['23∞', '23∞'], ['23i', '23∞'], ['I32', '∞32'], ['2 3 inf', '23∞'], ['∞∞∞', '∞∞∞'], ['oi', 'o∞'], ['o∞∞', 'o∞∞'], ['i3*', '∞3*'], ['iii*23', '∞∞∞*23']]) {
    const r = parseSignature(text);
    assert.ok(r.orders, text + ': ' + r.error);
    assert.equal(sigText(makeModel(r)), want);
  }
  // Extended support: friezes (22∞, ∞∞), hyperbolic mirror doubles (3*∞), and bad cusped (2∞) all parse & build cleanly
  assert.equal(makeModel(parseSignature('22∞')).kind, 'E');
  assert.equal(makeModel(parseSignature('∞∞')).kind, 'E');
  assert.equal(makeModel(parseSignature('3*∞')).kind, 'H');
  assert.equal(makeModel(parseSignature('2∞')).kind, 'B');
  const m = makeModel(parseSignature('3∞4∞2'));
  assert.equal(sigToken(m), '3i4i2');
  assert.deepEqual(featuresOf(m).map((x) => x.name + ':' + x.kind), ['P3:cone', 'Q∞:cusp', 'R4:cone', 'S∞:cusp', 'T2:cone']);
  doCut(m, { f: 1 }, { f: 3 });
  setTw(m, cutsOf(m)[0].id, 0.21); setLen(m, cutsOf(m)[0].id, 3.3);
  const addr = encode(m);
  assert.match(addr, /^k=3i4i2&/);
  assert.ok(!/∞/.test(addr), 'no ∞ in an address');
  const back = decode(addr);
  assert.equal(encode(back), addr);
  assert.deepEqual(cutsOf(back).map((c) => c.sides), cutsOf(m).map((c) => c.sides));
  // (and an address with ∞ itself, as a person may type it into the bar, is read as well)
  assert.equal(encode(decode(addr.replace(/i/g, '∞'))), addr);
});

// ---------------------------------------------------------------------------------------------------------------
// the prints across a Cut, and the picture's own guard
import { retie, framesOf, sizesFor, polysFor, cuspOff } from '../src/commas.js';
import { fence, cuspDepth, CUSP_DEPTH_MAX, shift, settle, preview } from '../src/model.js';
import { tileHere } from '../src/tile-locate.js';
import { pick } from '../src/pattern.js';

test('a Cut moves neither the commas nor the chainmail of a cusp: both are counted along its horocycle from where they stood', () => {
  const R = rng(67);
  for (const text of ['∞333', '∞∞∞∞', '3∞4∞2', 'o∞∞', '∞∞3*']) {
    const m = makeModel(parseSignature(text)), F = featuresOf(m), theta0 = F.map(() => R() - 0.5);
    const before = { kind: 'H', st: cloneState(m.st), geo: geometry(cloneState(m.st)) };
    const startsOf = (th) => Object.fromEntries(F.map((x) => [x.key, th[x.i]]));
    const rims0 = rims(before, startsOf(theta0)), C0 = framesOf(before, theta0);
    const open = piecesOf(m).find((p) => p.ends.length >= 4);
    // (a cut that the surface does not open with: its piece is cut afresh, and the cusps stand on other pairs of pants after it)
    let done = false;
    for (let i = 0; i < open.ends.length && !done; i++) for (let j = i + 1; j < open.ends.length && !done; j++) { try { const r = doCut(m, open.ends[i], open.ends[j]); if (r.fresh) done = true; else doJoin(m, r.id); } catch { /* another pair */ } }
    assert.ok(done, text + ': a fresh cut was made');
    const theta1 = retie(before, m, theta0), rims1 = rims(m, startsOf(theta1)), C1 = framesOf(m, theta1);
    for (const x of F) {
      if (x.kind !== 'cusp') continue;
      const h1 = m.geo.home[x.end.f], K1 = mul(m.geo.M[h1.y], m.geo.hex[h1.y].end[h1.i].K);
      // (the cusp's new pair of pants may stand at another copy of the cusp than its old one did: the old picture's
      // own frame on THAT copy's horocycle is looked up, one of those it lists a turn apart)
      let K0 = null;
      for (const r of scene(before, Math.acosh(Math.max(1, K1[8])) + 1).cusps) { if (r.f !== x.end.f) continue; const g = mul(inv(r.F), K1); if (matDiff(g, horo(g[2])) < 1e-6 * (1 + g[2] * g[2])) { K0 = r.F; break; } }
      assert.ok(K0, `${text}: ${x.name}: the old picture lists the copy the new pair of pants stands at`);
      // the comma: where it stood, or a whole number of turns on (the same comma of the pinwheel, or another)
      const rel = mul(inv(mul(K0, C0[x.i])), mul(K1, C1[x.i]));
      assert.ok(matDiff(rel, horo(Math.round(rel[2]))) < 1e-6 * (1 + rel[2] * rel[2]), `${text}: ${x.name}: its comma stands where it stood (off by ${matDiff(rel, horo(Math.round(rel[2]))).toExponential(1)})`);
      // the rim: every point of the new one is a point of the old one, a whole number of turns on
      const old = rims0[x.key].pts.map((q) => { const lam = q[1] + q[2]; return { u: q[0] / lam, r: Math.log(lam) }; });
      for (const q of rims1[x.key].pts) {
        const p = apply(mul(inv(K0), K1), q), lam = p[1] + p[2], u = p[0] / lam, r = Math.log(lam);
        let best = Infinity;
        for (const o of old) { const du = u - o.u, k = du - Math.round(du); best = Math.min(best, Math.abs(k) + Math.abs(r - o.r)); }
        assert.ok(best < 2e-6, `${text}: ${x.name}: a point of its rim moved by ${best.toExponential(1)}`);
      }
    }
  }
});

test('a cusp\'s comma is as large as the cusp has room for, and keeps to its own side', () => {
  for (const [text, lo, hi] of [['23∞', 0.33, 0.331], ['∞∞∞∞', 0.6, 0.7], ['∞333', 0.4, 0.7]]) {
    const m = makeModel(parseSignature(text)), sizes = sizesFor(m), polys = polysFor(m, sizes);
    for (const x of featuresOf(m)) {
      if (x.kind !== 'cusp') continue;
      assert.ok(sizes[x.i] >= lo && sizes[x.i] <= hi, `${text}: the comma of ${x.name} is ${sizes[x.i].toFixed(3)} large`);
      assert.equal(polys[x.i].length, 1);
      // in the frame on the horocycle of length 1: every point of the outline within 0.83 of its size of the comma's middle, which stands cuspOff outside
      const mid = apply(ty(cuspOff(sizes[x.i])), ORIGIN);
      for (const q of polys[x.i][0]) assert.ok(dist(q, mid) < 0.84 * sizes[x.i]);
      // and a turn on, the next comma does not touch it: the turns are e^off apart there
      assert.ok(Math.exp(cuspOff(sizes[x.i])) > 2 * 0.83 * sizes[x.i] * 0.8, `${text}: commas a turn apart keep clear`);
    }
  }
});

test('the middle of the picture goes no deeper into a cusp than it may: the rest of a slide runs along the horocycle', () => {
  const m = makeModel(parseSignature('∞∞∞∞'));
  const depthOf = () => { const t = tileHere(m.geo); let d = -Infinity; for (const e of m.geo.hex[t.y].end) if (e.kind === 'cusp') d = Math.max(d, -Math.log(apply(t.M, e.X)[2])); return d; };
  const sc = scene(m, 3), c = sc.ideal.find((q) => q.f === 0), phi = Math.atan2(c.X[1], c.X[0]);
  assert.ok(depthOf() < 0 && fence(m) === null, 'as it opens, the middle is in no cusp, and nothing is moved');
  // slid towards the cusp in steps of 0.7 (the pattern goes the other way): the depth stops at the most it may be
  let last = -Infinity;
  for (let k = 0; k < 40; k++) {
    shift(m, mul(mul(rot(phi), tx(-0.7)), rot(-phi)));
    const C = fence(m), d = depthOf();
    assert.ok(m.st.view.every(Number.isFinite) && d <= CUSP_DEPTH_MAX + 1e-9, `step ${k}: ${d}`);
    if (d > CUSP_DEPTH_MAX - 1e-9) assert.ok(k < 3 || C, 'held at the fence');
    last = d;
  }
  assert.ok(near(last, CUSP_DEPTH_MAX, 1e-9));
  // a slide aslant into the cusp, at the fence, moves the pattern along the horocycle: the depth stays, the picture moves on
  const before = m.st.view.slice();
  for (let k = 0; k < 10; k++) {
    const X0 = scene(m, 3).ideal.find((q) => q.f === 0 && -Math.log(q.X[2]) > 0).X, a = Math.atan2(X0[1], X0[0]) + 1;
    shift(m, mul(mul(rot(a), tx(-0.5)), rot(-a)));
    assert.ok(fence(m), 'held again');
    assert.ok(near(depthOf(), CUSP_DEPTH_MAX, 1e-6), 'at the fence: ' + depthOf());
  }
  assert.ok(matDiff(before, m.st.view) > 0.5, 'slid along');
  // and an address that would stand the picture deep in a cusp stands it at the fence
  const deep = decode('k=iiii&v=0_' + (phi - Math.PI).toFixed(6) + '_9_0');
  assert.ok(deep && deep.st.view.every(Number.isFinite));
  const t = tileHere(deep.geo);
  assert.ok(t, 'the picture still stands on a tile');
  for (const e of deep.geo.hex[t.y].end) if (e.kind === 'cusp') assert.ok(-Math.log(apply(t.M, e.X)[2]) <= CUSP_DEPTH_MAX + 1e-6);
});

test('a tap inside a cusp\'s horoball chooses the cusp; what Cut would do is drawn out to the rim', () => {
  const m = makeModel(parseSignature('3∞4∞2')), sc = scene(m, 4);
  for (const f of [1, 3]) {
    const c = sc.ideal.filter((q) => q.f === f).sort((a, b) => a.X[2] - b.X[2])[0];
    // a point two units inside its horocycle of length 1, and one a little outside it
    const foot = [c.X[0] / (2 * c.X[2]) * 0 + 0, 0, 1], at = (depth) => { const Q = c.X[2], k = 1 / Q, b = (1 - k * k) / 2, a = [k * 0 + b * c.X[0], b * c.X[1], k + b * c.X[2]], e = Math.exp(-depth), sh = Math.sinh(depth); return [e * a[0] + sh * c.X[0], e * a[1] + sh * c.X[1], e * a[2] + sh * c.X[2]]; };
    assert.ok(foot);
    assert.deepEqual(pick(m, sc, at(2), 0.42, 0.1), { f });
    assert.deepEqual(pick(m, sc, at(-0.2), 0.42, 0.1), { f });
    assert.equal(pick(m, { ...sc, cones: [] }, at(-0.6), 0.42, 0.1), null, 'well outside it: not the cusp');
  }
  const pv = preview(m, { f: 1 }, { f: 3 });
  assert.ok(pv.ok && pv.a[2] > 1000 && pv.b[2] > 1000 && pv.len > 1, 'the arc between two cusps runs from rim to rim');
  const pv2 = preview(m, { f: 0 }, { f: 1 });
  assert.ok(pv2.ok && pv2.a[2] < 20 && pv2.b[2] > 1000, 'from a cone point to a cusp: on to the rim at the cusp\'s end only');
});

// The page (since the rule that leaves the picture turned by nothing, Tue 1 Dec 2026) does not slide a picture on
// along the horocycle: it reads how deep the middle stands and does not make a step that would take it deeper.
test('how deep the middle of the picture stands in a cusp is read without moving anything', async () => {
  const { straightStep, partStep, homeSlide, ORIGIN, fromDisc, mul } = await import('../src/hyp.js');
  assert.equal(cuspDepth(makeModel(parseSignature('3333'))), -Infinity, 'no cusp: no depth');
  const m = makeModel(parseSignature('∞∞∞∞'));
  const depthOf = () => { const t = tileHere(m.geo); let d = -Infinity; for (const e of m.geo.hex[t.y].end) if (e.kind === 'cusp') d = Math.max(d, -Math.log(apply(t.M, e.X)[2])); return d; };
  const view0 = m.st.view.join();
  assert.ok(near(cuspDepth(m), depthOf(), 1e-12) && cuspDepth(m) < 0 && m.st.view.join() === view0, 'as it opens: outside every cusp, and nothing moved');
  // the page's way with a step: made by the rule; one that ends too deep is halved, three times at most, or not made
  const c = scene(m, 3).ideal.find((q) => q.f === 0), phi = Math.atan2(c.X[1], c.X[0]);
  let home = ORIGIN.slice();
  const before = scene(m, 2.5).cones.concat(scene(m, 2.5).ideal.map((q) => ({ f: q.f, X: q.X })));
  const step = (to) => {
    let st = straightStep(home, ORIGIN, to);
    for (let h = 0; h <= 3; h++) {
      const was = { view: m.st.view.slice(), root: m.st.root, home, depth: cuspDepth(m) };
      shift(m, st.S); home = st.mid; settle(m);                            // (the page stands anew after every step)
      if (cuspDepth(m) <= Math.max(CUSP_DEPTH_MAX, was.depth) + 1e-9) return true;
      m.st.view = was.view; m.st.root = was.root; home = was.home; shift(m, [1, 0, 0, 0, 1, 0, 0, 0, 1]);
      st = partStep(st, st.d / 2);
    }
    return false;
  };
  // towards the cusp, a little aslant, in steps of 0.6: the depth comes up to what it may be and stays there
  const r = Math.tanh(0.3);
  let deepest = -Infinity, stopped = 0;
  const aslant = (n) => { for (let k = 0; k < n; k++) { if (!step(fromDisc(-r * Math.cos(phi + 0.1), -r * Math.sin(phi + 0.1)))) stopped++; deepest = Math.max(deepest, cuspDepth(m)); assert.ok(cuspDepth(m) <= CUSP_DEPTH_MAX + 1e-9 && m.st.view.every(Number.isFinite)); } };
  aslant(8);
  assert.ok(Math.acosh(home[2]) < 3.5, 'home is still within its leash');
  // so far the picture is a picture of the rule: every cusp is where the slide through the
  // middle that `home` stands for puts it (a cusp, as its horocycle's null vector)
  const B = homeSlide(home), now = scene(m, 4).ideal;
  let seen = 0;
  for (const q of before) { if (!q.X) continue; const X = apply(B, q.X); if (!(X[2] < 40)) continue; seen++; assert.ok(now.some((u) => u.f === q.f && Math.hypot(u.X[0] - X[0], u.X[1] - X[1], u.X[2] - X[2]) < 1e-6 * (1 + X[2])), 'a cusp is where the rule puts it'); }
  assert.ok(seen >= 1);
  aslant(22);
  assert.ok(deepest > CUSP_DEPTH_MAX - 0.08, `it comes up to the wall (deepest ${deepest.toFixed(3)})`);
  void stopped;
  // straight at the cusp, aimed anew each time (far from home a step that keeps one way on the screen does not keep
  // it in the pattern): at the wall the picture stands still
  const aim = () => { const t = tileHere(m.geo); let best = null; for (const e of m.geo.hex[t.y].end) if (e.kind === 'cusp') { const X = apply(t.M, e.X); if (!best || X[2] < best[2]) best = X; } return Math.atan2(best[1], best[0]); };
  for (let k = 0; k < 12; k++) { const a = aim(); step(fromDisc(-r * Math.cos(a), -r * Math.sin(a))); }
  assert.ok(cuspDepth(m) > CUSP_DEPTH_MAX - 0.05 && cuspDepth(m) <= CUSP_DEPTH_MAX + 1e-9, `straight in: at the wall (${cuspDepth(m).toFixed(4)})`);
  const at = m.st.root + '|' + m.st.view.map((x) => x.toFixed(9)).join(), a2 = aim();
  let refused = 0;
  for (let k = 0; k < 6; k++) if (!step(fromDisc(-r * Math.cos(a2), -r * Math.sin(a2)))) refused++;
  assert.ok(refused === 6 && m.st.root + '|' + m.st.view.map((x) => x.toFixed(9)).join() === at, `held against the cusp, no step is made and nothing moves (${refused} of 6 refused)`);
  void mul;
});

// A window that lies past the place where the tiles' outlines are cut off had nothing in its list, for the walk ended with the window: 23∞'s Quotient was a black pane in the radial views from 3 times on, and 22∗∞ had no
// mirror in Poincaré's disc or in Klein's from 3 times to 16, nor in the half-plane and the band. In the radial views a fifth of what runs up a cusp was gone at every zoom. And in the band, under a slider, half of the
// picture lay on no tile. (The pass over the page of 24 and 25 Dec 2026, Hub #570.)
test('however near a cusp is looked at, every place of the picture lies in a tile, and every mirror that runs up the cusp through it is listed', async () => {
  const { chartGeom, cornerRadius, project, unproject, radialSeen, scaleAt, viewRadius } = await import('../src/chart.js'), { createPageSceneReach } = await import('../src/page-scene-reach.js');
  const { areaOfState } = await import('../src/tree.js'), { isRadialChart, resetRadialParams, startRadialParams } = await import('../src/radial-chart.js'), { createKeptMarks } = await import('../src/marks-kept.js');
  const { depthIn, featuresOf, makeModel, parseSignature, settle, shift } = await import('../src/model.js'), { scene } = await import('../src/pattern.js'), { mcross, slide } = await import('../src/hyp.js');
  const [W, H] = [1376, 894], no = () => false, up = (p, X) => -mdot(p, X);
  let places = 0, mirrors = 0, bareBefore = 0, lostBefore = { round: 0, straight: 0 };
  for (const [sig, deep] of [['23∞', 1.98], ['23∞', 3.4], ['∞∞∞', 1.98], ['*23∞', 1.98], ['*∞∞∞', 0.5], ['*∞∞∞', 1.98], ['22*∞', 1.98], ['333*∞', 1.98]]) {
    const m = makeModel(parseSignature(sig)), home = scene(m, 4, { cache: false }), X0 = (home.tips.length ? home.tips : home.ideal).map((c) => c.X).sort((a, b) => a[2] - b[2])[0];
    const d = deep - depthIn(X0), th = Math.atan2(X0[1], X0[0]); shift(m, slide([Math.sinh(d) * Math.cos(th), Math.sinh(d) * Math.sin(th), Math.cosh(d)], ORIGIN)); settle(m);
    // (each mirror that runs up a cusp, or from one to another: its line's unit normal, the cusps, and how high over the cusp it begins)
    const runs = ([a, b, , tips]) => { if (!tips || !tips.length) return null; const x = mcross(a, b), l = Math.sqrt(mdot(x, x)); return { n: x.map((v) => v / l), tips, from: tips.length > 1 ? Infinity : Math.max(up(a, tips[0]), up(b, tips[0])) }; };
    const all = scene(m, 6.6, { cache: false }).segs.map(runs).filter(Boolean), same = (h, s) => [1, -1].some((k) => off(h.n, s.n.map((v) => k * v)) < 1e-4 * (1 + Math.abs(s.n[2]))) && s.tips.every((X) => h.tips.some((Y) => off(X, Y) < 1e-4 * (1 + X[2])));
    resetRadialParams(); startRadialParams(areaOfState(m.st));
    for (const chart of ['disc', 'klein', 'uhp', 'band', 'log', 'equi', 'area', 'soft']) for (const z of [1, 3, 8]) {
      const G = chartGeom(chart, W, H, 0, z), at = `${sig}, ${deep} deep, ${chart} at ${z} times`, whole = z === 1 && (!isRadialChart(chart) || chart === 'soft'), straight = chart === 'uhp' || chart === 'band';
      const disc = { Rpx: () => G.Rpx, cornerAt: () => cornerRadius(G), radius: () => viewRadius(G), chainGL: () => true, hasChainGL: () => true, rect: () => ({ width: W, height: H }) };
      const walked = (print) => {
        const page = { view: { m, chartKind: chart, patZoom: z }, print: { kind: print, size: [], cornerSize: [] }, pane: { collar: print === 'quotient' ? Object.assign([], { byTile: true }) : null }, choice: { sel: [], active: null, pv: null }, layout: { mainTab: 'pattern' }, hand: { probe: null } };
        return createPageSceneReach({ page, getDisc: () => disc, both: no, fluidy: () => print === 'jets', strandy: no, figured: no, marksOn: () => true, isFrieze: no, activeEuclidChart: () => null, fluidHasStructuralOverlay: no, getProtoStats: () => null, printHasMirrors: no })
          .walkOf({ m, disc, preRaw: null, sliding: false, moving: false, allowOnlyLines: false, marksAlone: false, paneOn: false, inLodStill: false, byTiles: true, fluid: { hasDomain: () => true }, governor: { tier: 0 }, lodGov: { jsEma: 1, lod: 0, hasDir: false } });
      };
      // the Quotient: a tile at each place of the window
      const walk = walked('quotient'), got = scene(m, walk.rBase, walk), rim = isRadialChart(chart) && chart !== 'soft' ? radialSeen(G) : 3.4;
      const bare = (tiles) => { const back = tiles.map((t) => [t.y, inv(t.Mc)]); let n = 0; for (let i = 0.5; i < 12; i++) for (let j = 0.5; j < 8; j++) { const u = unproject(G, (W * i) / 12, (H * j) / 8); if (!u || u.p[2] > Math.cosh(rim)) continue; places++; if (!back.some(([y, M]) => inside(m.geo.hex[y], apply(m.geo.C[y], apply(M, u.p)), 1e-6))) n++; } return n; };
      assert.equal(bare(got.tiles), 0, `${at}: the places on no tile, walked ${walk.rBase.toFixed(2)} out`);
      if (z > 1 && isRadialChart(chart) && bare(scene(m, cornerRadius(G) + 0.15, { cache: true, arms: 3.6 }).tiles)) bareBefore++;
      if (z > 1 && chart === 'band' && bare(scene(m, viewRadius(G), { ...walk, arms: 0, cache: false }).tiles)) bareBefore++;
      // the mirrors that run up a cusp, over it and over the Jets: those that show in the window where the next one of that cusp is 3 px off and more
      const shows = ({ n, tips, from }) => { const h = Math.hypot(n[0], n[1]); for (let t = -7; t <= 7; t += 0.07) { const c = Math.cosh(t) / h, w = Math.sinh(t) / h, p = [n[2] * n[0] * c + n[1] * w, n[2] * n[1] * c - n[0] * w, h * h * c]; if (p[2] >= Math.cosh(rim) || up(p, tips[0]) > from) continue; const q = project(G, p); if (q && q[0] > 0 && q[0] < W && q[1] > 0 && q[1] < H && 0.5 * Math.min(...tips.map((X) => up(p, X))) * scaleAt(G, p) > 3) return true; } return false; };
      if (whole) continue;                                                             // (a whole disc is let go toward its rim, where a tile is too small to be told apart)
      const reach = Math.sinh(Math.min(rim, cornerRadius(G))), seen = all.filter((s) => Math.abs(s.n[2]) <= reach && shows(s)), feats = featuresOf(m), jets = walked('jets'), listed = [['over the Quotient', got], ['over the Jets', createKeptMarks()(m, jets, feats, new Map(feats.map((x) => [x.key, x])))], ['', scene(m, viewRadius(G), straight ? { ...jets, cache: false } : { cache: false })]];
      assert.ok(jets.marksAlone, `${at}: over the Jets the marks have a list of their own`); mirrors += seen.length;
      const lost = listed.map(([, sc]) => { const have = [...sc.segs].map(runs).filter(Boolean); return seen.filter((s) => !have.some((h) => same(h, s))).length; });
      for (const k of [0, 1]) assert.equal(lost[k], 0, `${at}, ${listed[k][0]}: ${lost[k]} of the ${seen.length} mirrors that run up a cusp through the picture are not in the list`);
      if (lost[2]) lostBefore[straight ? 'straight' : 'round']++;
    }
  }
  resetRadialParams();
  assert.ok(places > 10000 && mirrors > 1000, `${places} places and ${mirrors} mirrors looked for`);
  assert.ok(bareBefore > 14 && lostBefore.round > 20 && lostBefore.straight > 8, `a walk that ends with the window left places on no tile in ${bareBefore} pictures, and mirrors out in ${lostBefore.round} of the round charts and ${lostBefore.straight} of the straight ones`);
});
