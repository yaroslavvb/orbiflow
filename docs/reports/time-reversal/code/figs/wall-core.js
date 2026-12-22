// wall-core.js — the figure "wall" without the page: walls in 1+1 D. One line of space, x across, measured in home
// cells (home is the cell [0, 1], wall a stands at x = 0, the second wall b at x = 1); one period of time, t, of
// T = 6 s, cut into m = 4 parts. Each wall carries a value as law.js writes it, { p, t, r }: r where it turns time
// round, t its offset in m-th parts of the period. The figure, code/check.mjs and anyone with Node import this file;
// it touches no page.
//
// The law (src/tc-kernel.js:10-11) in one line of space:  ink(g x, ε_g t + τ_g T/m) = ink(x, t).  Seen in the (x, t)
// plane, a wall at x = 0 with the value (ε, τ) is the motion (x, t) ↦ (−x, ε t + τT/m): a mirror when it keeps time with
// τ = 0, a glide (the mirror image half a period later) when it keeps time with τ = ½, and, when it turns time round,
// a half-turn of the plane about (0, τT/2m), which is also a half-turn about (0, τT/2m + T/2) since t runs round a
// circle. With two walls the copies make the 1-D kaleidoscope D∞ = ⟨a, b | a², b²⟩, and the pattern in the (x, t)
// plane is one of the 13 space-time groups of Xu and Wu (arXiv:1703.03388): this file names it by building the group
// (classifyTiming) and checks that name three ways (checkWall).
import { valMul, valInv, valTime, twistSums, offsetsNear, mod, gcd } from '../law.js';

/** The period in seconds: TC_PERIOD (src/tc-store.js:161). */
export const T = 6;
/** The parts of the period the figure offers: quarters (0, ¼, ½, ¾). */
export const M = 4;

/** A wall's value, as law.js writes values: turns, whether it turns time round; t, its offset in m-th parts. */
export const value = (turns, t) => (turns ? { p: [0], t, r: 1 } : { p: [0], t });
/** The value of home: nothing moved, nothing turned. */
export const ID = { p: [0], t: 0 };
/** A value as the address writes it: r1 for a value that turns time round with offset 1, 2 for one that keeps it. */
export const valName = (v) => (v.r ? 'r' : '') + v.t;

/**
 * The home loop: where the dot stands in the home cell (0 at wall a, 1 at wall b) at home time t, in seconds. Two
 * harmonics whose phases differ by 2.44 rad, which is no multiple of π/2: the loop alone has no symmetry (no moment
 * about which it runs the same both ways, no half-turn, no glide, no shorter period), so every symmetry the picture
 * shows is the walls' own (pictureGroup checks it). It stays inside the cell: 0.12 to 0.85.
 */
export function homeX(t) {
  const th = (2 * Math.PI * t) / T;
  return 0.535 + 0.3 * (Math.sin(th) + 0.45 * Math.sin(2 * th + 2.44));
}

/**
 * The values of the cells k0 … k1 (cell k is [k, k + 1]), found by walking from home across the walls with the rule
 * of the copies, v(Cw) = v(C)·φ(w) (law.js valMul). Walls at even x are copies of a, at odd x of b: going right from
 * home one crosses b, a, b, …; going left, a, b, a, ….
 */
export function cellValues(a, b, m, k0, k1) {
  const v = new Map([[0, ID]]);
  let cur = ID;
  for (let k = 1; k <= k1; k++) { cur = valMul(cur, k % 2 ? b : a, m); v.set(k, cur); }
  cur = ID;
  for (let k = -1; k >= k0; k--) { cur = valMul(cur, k % 2 ? a : b, m); v.set(k, cur); }
  return v;
}

/** Where cell k puts the point x of the home cell: k + x for even k (a slide), k + 1 − x for odd k (a mirror image). */
export const cellX = (k, x) => (mod(k, 2) ? k + 1 - x : k + x);

/** The home's time, in seconds in [0, T), that a copy of value v shows at its time s: law.js valTime. */
export const homeTime = (v, s, m = M) => mod(valTime(v, m, s / T) * T, T);

/** Where the dot of cell k (value v) stands at time s. */
export const dotAt = (k, v, s, m = M) => cellX(k, homeX(homeTime(v, s, m)));

/**
 * The value of the wall at x = j, between the cells j − 1 and j: the motion that takes one side's copy onto the
 * other's, v(j)·v(j − 1)⁻¹ (law.js valMul, valInv). At x = 0 it is a's value; at x = 1, b's.
 */
export const wallValue = (cells, j, m = M) => valMul(cells.get(j), valInv(cells.get(j - 1), m), m);

/**
 * The two moments a wall that turns time round mirrors time at: the fixed points of t ↦ −t + τT/m on the circle of
 * the period, τT/2m and τT/2m + T/2. They are the centres of its half-turn in the (x, t) plane, and the only moments
 * its two sides show the same moment. Null for a wall that keeps time.
 */
export function mirrorMoments(w, m = M) {
  if (!w.r) return null;
  const c = (w.t * T) / (2 * m);
  return [c, c + T / 2];
}

/** What a wall is in the (x, t) plane: 'half-turn' (it turns time round), 'mirror' (keeps it, τ = 0) or 'glide'. */
export const wallKind = (w) => (w.r ? 'half-turn' : w.t === 0 ? 'mirror' : 'glide');

/** The wall's motion of time, t ↦ ε t + c, with c in seconds in [0, T). */
export const timeMotion = (w, m = M) => ({ eps: w.r ? -1 : 1, c: mod((w.t * T) / m, T) });

/**
 * The rows the offsets must meet (law.js twistSums of a², and of b² with the second wall), under the walls' turnings:
 * a wall that keeps time gets 2τ ≡ 0, one that turns it round gets nothing.
 */
export function wallRows(turnA, turnB, two) {
  const k = two ? 2 : 1, signs = [turnA ? -1 : 1, turnB ? -1 : 1].slice(0, k);
  const words = [[[0, 1], [0, 1]]];
  if (two) words.push([[1, 1], [1, 1]]);
  return words.map((w) => twistSums(w, signs, k).c);
}

/** The offsets nearest to `want` that meet those rows: law.js offsetsNear, as the card does after a switch is pressed. */
export const nearestOffsets = (turnA, turnB, two, want, m = M) => offsetsNear(wallRows(turnA, turnB, two), want.slice(0, two ? 2 : 1), m) || want.map(() => 0);

// ---- the space-time group of two walls ---------------------------------------------------------------------------
// classify, closure and symmetries are ported from a separate brute force written for the page: a motion of
// the (x, t) torus Z_NX × Z_NT is [s, a, e, b], (x, t) ↦ (s x + a, e t + b); the name follows Xu and Wu's Fig. 2.

/** The Xu–Wu name of a finite group of motions of the torus, with its wallpaper type and what it holds. */
export function classify(els, NX, NT) {
  const has = (f) => els.some(f);
  const pts = new Set(els.map(([s, , e]) => `${s},${e}`));
  const lat = els.filter(([s, , e]) => s === 1 && e === 1).map(([, a, , b]) => [a, b]);
  const inLat = (a, b) => lat.some(([x, y]) => x === mod(a, NX) && y === mod(b, NT));
  let A = NX; for (let a = 1; a < NX; a++) if (inLat(a, 0)) { A = a; break; }
  let B = NT; for (let b = 1; b < NT; b++) if (inLat(0, b)) { B = b; break; }
  const centred = A % 2 === 0 && B % 2 === 0 && inLat(A / 2, B / 2);
  const mirrorX = has(([s, , e, b]) => s === -1 && e === 1 && b === 0); // (x, t) ↦ (a − x, t): a mirror line in time
  const mirrorT = has(([s, a, e]) => s === 1 && e === -1 && a === 0);  // (x, t) ↦ (x, b − t): a pure time mirror
  const xRef = pts.has('-1,1'), tRef = pts.has('1,-1'), half = pts.has('-1,-1');
  const glideX = has(([s, , e, b]) => s === -1 && e === 1 && b !== 0);
  let name;
  if (!xRef && !tRef) name = half ? 'P2' : 'P1';
  else if (xRef && !tRef) name = centred ? 'Cm_x' : mirrorX ? 'Pm_x' : 'Pg_x';
  else if (!xRef && tRef) name = centred ? 'Cm_t' : mirrorT ? 'Pm_t' : 'Pg_t';
  else name = centred ? 'C2m_xm_t' : `P2${mirrorX ? 'm_x' : 'g_x'}${mirrorT ? 'm_t' : 'g_t'}`;
  const iuc = { P1: 'p1', P2: 'p2', Pm_x: 'pm', Pm_t: 'pm', Pg_x: 'pg', Pg_t: 'pg', Cm_x: 'cm', Cm_t: 'cm', P2m_xm_t: 'pmm', P2m_xg_t: 'pmg', P2g_xm_t: 'pmg', P2g_xg_t: 'pgg', C2m_xm_t: 'cmm' }[name];
  return { name, iuc, order: els.length, centred, mirrorX, glideX, mirrorT, tRef, half };
}

/** Every motion the generators make on the torus (a breadth-first closure). */
export function closure(gens, NX, NT) {
  const key = (g) => g.join(',');
  const compose = ([s1, a1, e1, b1], [s2, a2, e2, b2]) => [s1 * s2, mod(s1 * a2 + a1, NX), e1 * e2, mod(e1 * b2 + b1, NT)];
  const els = [[1, 0, 1, 0]], seen = new Set([key(els[0])]);
  for (let i = 0; i < els.length; i++) for (const g of gens) {
    const h = compose(els[i], g), kk = key(h);
    if (!seen.has(kk)) { seen.add(kk); els.push(h); }
  }
  return els;
}

/** Every motion (x, t) ↦ (±x + a, ±t + b) of the torus that leaves the sampled field u[x][t] as it is. */
export function symmetries(u, NX, NT, tol = 1e-9) {
  const els = [];
  for (const s of [1, -1]) for (const e of [1, -1]) for (let a = 0; a < NX; a++) for (let b = 0; b < NT; b++) {
    let ok = true;
    for (let i = 0; i < NX && ok; i++) for (let j = 0; j < NT; j++) {
      if (Math.abs(u[mod(s * i + a, NX)][mod(e * j + b, NT)] - u[i][j]) > tol) { ok = false; break; }
    }
    if (ok) els.push([s, a, e, b]);
  }
  return els;
}

/** How often ab repeats before it moves nothing in time: 2 if it turns time round, else m / gcd(m, τ(ab)). */
const repeatOf = (a, b, m) => { const ab = valMul(a, b, m); return ab.r ? 2 : m / gcd(m, ab.t); };

/**
 * The space-time group the two walls make, built from them: a and b as motions of an (x, t) torus wide enough for the
 * pattern to repeat twice (spacetime1d.mjs, part 2: a at x = 0, b at x = 4 steps, the slide ab 8 steps; time in steps of
 * T/3m), closed under composition and classified. What the figure names, live.
 */
export function classifyTiming(a, b, m = M) {
  const q = 3, NT = m * q, Lg = 8, NX = 2 * repeatOf(a, b, m) * Lg;
  const gA = [-1, 0, a.r ? -1 : 1, a.t * q], gB = [-1, Lg, b.r ? -1 : 1, b.t * q];
  return classify(closure([gA, gB], NX, NT), NX, NT);
}

/**
 * The group of the figure's own picture: the dots of every cell, as the figure places them (cellValues, dotAt),
 * sampled as a field of bumps on a torus of 4 steps a cell and T/6m a step, and every motion of the torus that leaves
 * that field as it is, found by trying them all (spacetime1d.mjs, part 1). It is the walls' group only if the loop
 * has no symmetry of its own.
 */
export function pictureGroup(a, b, m = M) {
  const c = 4, q = 6, NT = m * q, K = 4 * repeatOf(a, b, m), NX = K * c, sig = 0.18;
  const vals = cellValues(a, b, m, 0, K - 1);
  const u = Array.from({ length: NX }, () => new Float64Array(NT));
  for (let j = 0; j < NT; j++) {
    const s = (j * T) / NT;
    for (let k = 0; k < K; k++) {
      const X = dotAt(k, vals.get(k), s, m);
      for (let i = 0; i < NX; i++) {
        let d = i / c - X;
        d -= K * Math.round(d / K);
        u[i][j] += Math.exp(-((d / sig) ** 2));
      }
    }
  }
  return classify(symmetries(u, NX, NT), NX, NT);
}

/**
 * The name by the rule (as a separate working tabled it): both walls keep time: Pm_x at (0, 0), Cm_x when one offset is ½,
 * Pg_x when both are; one turns time round: P2m_xg_t if the other has offset 0, P2g_xg_t if ½ (the turning one's offset
 * changes nothing); both turn it round: P2.
 */
export function groupNameByRule(a, b) {
  if (!a.r && !b.r) {
    const ha = a.t !== 0, hb = b.t !== 0;
    return ha && hb ? 'Pg_x' : ha || hb ? 'Cm_x' : 'Pm_x';
  }
  if (a.r && b.r) return 'P2';
  return (a.r ? b : a).t === 0 ? 'P2m_xg_t' : 'P2g_xg_t';
}

/** Every setting of two walls the figure offers: each wall keeps time (offset 0 or ½) or turns it round (any offset). */
export function settings(m = M) {
  const out = [];
  for (const ra of [0, 1]) for (const rb of [0, 1]) for (let ta = 0; ta < m; ta++) for (let tb = 0; tb < m; tb++) {
    if (!ra && mod(2 * ta, m)) continue;
    if (!rb && mod(2 * tb, m)) continue;
    out.push([value(ra, ta), value(rb, tb)]);
  }
  return out;
}

/**
 * The checks code/check.mjs runs. (1) For every setting of two walls the figure offers, the rule, the group the
 * generators make, and the group of the figure's own picture give one name. (2) With one wall that turns time round,
 * the copy's world-line is the home's turned half round about (0, τT/2m) and about (0, τT/2m + T/2), and the copy
 * shows the home's own moment exactly there. (3) With one wall that keeps time, the copy is the home's mirror image τT/m
 * later. Returns { ok, settings, names (name → settings), lines }.
 */
export function checkWall(m = M) {
  const lines = [], names = {};
  let bad = 0;
  const list = settings(m);
  for (const [a, b] of list) {
    const rule = groupNameByRule(a, b), gens = classifyTiming(a, b, m).name, pic = pictureGroup(a, b, m).name;
    const label = `a ${valName(a)}, b ${valName(b)}`;
    (names[gens] = names[gens] || []).push(label);
    if (rule !== gens || gens !== pic) { bad++; lines.push(`MISMATCH at ${label}: rule ${rule}, generators ${gens}, picture ${pic}`); }
  }
  lines.push(`${list.length} settings of two walls: the rule, the generators' group and the picture's own group agree in ${list.length - bad}`);
  for (const [n, l] of Object.entries(names)) lines.push(`  ${n}: ${l.length} settings (${l.join('; ')})`);

  // one wall: the world-lines, sampled at 600 moments
  let worst = 0;
  const S = 600;
  for (let t = 0; t < m; t++) {
    const w = value(1, t), cells = cellValues(w, null, m, -1, 0), v = cells.get(-1);
    if (wallValue(cells, 0, m).t !== t || !wallValue(cells, 0, m).r) { bad++; lines.push(`MISMATCH: the wall at 0 is not a's value at r${t}`); }
    const [c1, c2] = mirrorMoments(w, m);
    for (let i = 0; i < S; i++) {
      const s = (i * T) / S;
      const copy = dotAt(-1, v, s, m);
      // a half-turn about (0, c) takes the home's point (x, t') to (−x, 2c − t'): at time s it shows the home's 2c − s
      for (const c of [c1, c2]) worst = Math.max(worst, Math.abs(copy - -homeX(2 * c - s)));
    }
    for (const c of [c1, c2]) worst = Math.max(worst, Math.abs(mod(homeTime(v, c, m) - c + T / 2, T) - T / 2));
  }
  for (const t of [0, m / 2]) {
    const v = cellValues(value(0, t), null, m, -1, 0).get(-1);
    for (let i = 0; i < S; i++) {
      const s = (i * T) / S;
      worst = Math.max(worst, Math.abs(dotAt(-1, v, s, m) - -homeX(s - (t * T) / m)));
    }
  }
  if (worst > 1e-12) { bad++; lines.push(`MISMATCH: a world-line is off by ${worst}`); }
  lines.push(`one wall: the copy's world-line is the home's turned half round about (0, τT/2m) and (0, τT/2m + T/2) for every τ in quarters, and mirrored or glided by τT/m when the wall keeps time (largest difference ${worst.toExponential(1)} of a cell)`);
  const moments = [];
  for (let t = 0; t < m; t++) moments.push(`r${t}: ${mirrorMoments(value(1, t), m).join(' s and ')} s`);
  lines.push(`mirror moments: ${moments.join('; ')}`);
  return { ok: bad === 0, settings: list.length, names, lines };
}
