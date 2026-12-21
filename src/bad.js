// bad.js — Thurston's bad (non-geometric) 2-orbifolds: the 4 compact families (p, pq with p != q, *p, *pq with p != q)
// and the sub-$2 cusped non-geometric signatures (∞, p∞, *∞, *p∞), for orders 2..99.
//
// Pure math & diagram module (no DOM, no circular imports).
//
// Contract D exports:
//   badSpec, defaultBad, featuresBad, piecesBad, badDiagram

const COLORS = [
  '#0072B2', '#D55E00', '#009E73', '#882E72', '#E69F00', '#56B4E9', '#CC79A7', '#8C6D1F',
];
const LETTERS = 'PQRSTUVW';

const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) { [a, b] = [b, a % b]; } return a || 1; };
const frac = (n, d = 1) => {
  const g = gcd(n, d), s = d < 0 ? -1 : 1;
  return { n: (s * n) / g, d: (s * d) / g };
};
const fadd = (a, b) => frac(a.n * b.d + b.n * a.d, a.d * b.d);
const fsub = (a, b) => frac(a.n * b.d - b.n * a.d, a.d * b.d);
const fText = (f) => (f.d === 1 ? String(f.n) : `${f.n}/${f.d}`);

const ordText = (p) => (p === Infinity ? '∞' : p >= 10 ? `(${p})` : String(p));

function normalizeSig(sig) {
  if (!sig) return null;
  if (typeof sig === 'string') {
    const s = sig.trim()
      .replace(/[\s,.·;]/g, '')
      .replace(/[∗＊⋆✱⁎]/g, '*')
      .replace(/[×✕✖X]/g, 'x')
      .replace(/[○◦∘◯O]/g, 'o')
      .replace(/infinity|inf/gi, '∞')
      .replace(/[iI]/g, '∞');
    if (!s || s === '1' || /[fF|ox]/.test(s)) return null;
    const parts = s.split('*');
    if (parts.length > 2) return null;
    const readOrds = (str) => {
      const out = [];
      let i = 0;
      while (i < str.length) {
        if (str[i] === '∞') { out.push(Infinity); i++; }
        else if (str[i] === '(') {
          const j = str.indexOf(')', i + 1);
          if (j < 0) return null;
          const inner = str.slice(i + 1, j);
          if (inner === '∞') { out.push(Infinity); i = j + 1; continue; }
          const v = Number(inner);
          if (!Number.isInteger(v) || v < 2 || v > 99) return null;
          out.push(v);
          i = j + 1;
        } else if (/[2-9]/.test(str[i])) {
          out.push(Number(str[i]));
          i++;
        } else {
          return null;
        }
      }
      return out;
    };
    const orders = readOrds(parts[0]);
    if (!orders) return null;
    const mirrors = parts.length === 2 ? [readOrds(parts[1])] : [];
    if (mirrors.some((m) => !m)) return null;
    return { orders, handles: 0, mirrors, cross: 0, funnels: 0, halfFunnels: 0, trivial: false };
  }
  return {
    orders: (sig.orders || sig.cones || []).slice(),
    handles: sig.handles || sig.o || 0,
    mirrors: (sig.mirrors || sig.stars || []).map((m) => m.slice()),
    cross: sig.cross || sig.x || 0,
    funnels: sig.funnels || 0,
    halfFunnels: sig.halfFunnels || 0,
    trivial: !!sig.trivial,
  };
}

function validOrder(p) {
  return p === Infinity || (Number.isInteger(p) && p >= 2 && p <= 99);
}

/** Pick the smallest integer r >= 2 making 1/p + 1/q + 1/r < 1 (hyperbolic triangle!). */
function hypThird(p, q) {
  // Need 1/r < 1 - 1/p - 1/q = (pq - p - q) / (pq)
  const num = p * q - p - q;
  if (num <= 0) return 7;
  return Math.max(2, Math.floor((p * q) / num) + 1);
}

function uniq(list) {
  const out = [], seen = new Set();
  for (const x of list) { if (x && !seen.has(x)) { seen.add(x); out.push(x); } }
  return out;
}

/**
 * Identify whether `sig` is a Thurston bad orbifold (compact or sub-$2 cusped).
 * Returns null for all good spherical, Euclidean, and hyperbolic orbifolds.
 *
 * Returns:
 *   { type, key, orders, mirrors, chi, chiFrac, chiText, costFrac, costText, title, explanation, tries }
 */
export function badSpec(sig) {
  const s = normalizeSig(sig);
  if (!s) return null;
  if (s.trivial || s.handles > 0 || s.cross > 0 || s.funnels > 0 || s.halfFunnels > 0) return null;
  if (s.mirrors.length > 1) return null;
  if (!s.orders.every(validOrder) || !s.mirrors.every((m) => m.every(validOrder))) return null;

  const hasMirror = s.mirrors.length === 1;
  const cones = s.orders.slice();
  const corners = hasMirror ? s.mirrors[0].slice() : [];

  // Any bad orbifold has either (no mirror, 1..2 cones) or (1 mirror, 0 cones, 1..2 corners).
  // (With cones + mirror: e.g. p* is spherical C_nh, p*q is either spherical/Euclidean/hyperbolic except...
  // wait: cost of p*q is 1 + (1-1/p) + (1-1/q)/2 = 2.5 - 1/p - 1/(2q). For p>=2, q>=2:
  // if p=2: 2 - 1/(2q) < 2 -> spherical D_qd (2*q) is ALWAYS good!
  // if p=3, q=2: 2.5 - 1/3 - 1/4 = 23/12 < 2 -> spherical 3*2 (T_h) is good!
  // if p=3, q=3: 2.5 - 1/3 - 1/6 = 2 -> Euclidean 3*3!
  // if p=4, q=2: 2.5 - 1/4 - 1/4 = 2 -> Euclidean 4*2!
  // All larger p,q have cost > 2 -> hyperbolic!
  // What about 2*∞? Cost = 1 + 1/2 + 1/2 = 2 -> Euclidean frieze 2*i!
  // What about p*∞ (p >= 3)? Cost = 1 + (1-1/p) + 1/2 = 2.5 - 1/p > 2 -> hyperbolic!
  // What about ∞*? Cost = 2 -> Euclidean frieze i*!
  // So NO mixed cone+mirror signature is ever bad!)
  if (hasMirror && cones.length > 0) return null;

  const list = hasMirror ? corners : cones;
  if (list.length !== 1 && list.length !== 2) return null;

  const hasInf = list.includes(Infinity);
  const sorted = list.slice().sort((a, b) => {
    if (a === b) return 0;
    if (a === Infinity) return 1;
    if (b === Infinity) return -1;
    return a - b;
  });

  // Compute exact rational Conway cost and Euler characteristic chi = 2 - cost
  let costFrac = hasMirror ? frac(1) : frac(0);
  for (const p of sorted) {
    const c = p === Infinity ? (hasMirror ? frac(1, 2) : frac(1))
      : (hasMirror ? frac(p - 1, 2 * p) : frac(p - 1, p));
    costFrac = fadd(costFrac, c);
  }
  const chiFrac = fsub(frac(2), costFrac);
  const chi = chiFrac.n / chiFrac.d;

  // Must strictly have cost < 2 (chi > 0)
  if (!(chiFrac.n > 0)) return null;

  // Exclude good spherical equal-order pairs: pp (nn) and *pp (*nn)
  if (!hasInf && sorted.length === 2 && sorted[0] === sorted[1]) return null;

  const baseSpec = { chi, chiFrac, chiText: fText(chiFrac), costFrac, costText: fText(costFrac) };
  if (!hasMirror) {
    if (!hasInf && sorted.length === 1) {
      const p = sorted[0], ps = ordText(p);
      return {
        ...baseSpec, type: 'cone', key: ps, orders: [p], mirrors: [], title: `Teardrop ${ps}`,
        explanation: `Closing the ${p}-sheeted cover around the order-${p} cone point forces ${p} sheets to collide (${p} × 360° ≠ 360°) at the smooth opposite pole, so no constant-curvature tiling exists.`,
        tries: uniq([ps + '•', ps + ps, ps + '*', ps + '×', '22' + ps]),
      };
    }
    if (!hasInf && sorted.length === 2) {
      const [p, q] = sorted, ps = ordText(p), qs = ordText(q), triHyp = `${ps}${qs}${ordText(hypThird(p, q))}`;
      return {
        ...baseSpec, type: 'cones', key: ps + qs, orders: [p, q], mirrors: [], title: `Spindle ${ps}${qs}`,
        explanation: `The order-${p} pole requires ${p} lifted sheets while the order-${q} pole requires ${q} sheets (${p} ≠ ${q}), so the developing map cannot close simultaneously at both poles.`,
        tries: uniq([ps + ps, qs + qs, p === 2 ? '22' + qs : triHyp, triHyp]),
      };
    }
    if (sorted.length === 1) {
      return {
        ...baseSpec, type: 'cusp', key: '∞', orders: [Infinity], mirrors: [], title: 'Once-punctured sphere ∞',
        explanation: 'A sphere with a single puncture (χ = 1 > 0) admits no complete constant-curvature metric or discrete universal-cover tiling.',
        tries: ['∞∞', '∞*', '∞×', '22∞'],
      };
    }
    const p = sorted[0], ps = ordText(p);
    return {
      ...baseSpec, type: 'cusp', key: ps + '∞', orders: [p, Infinity], mirrors: [], title: `Coned puncture ${ps}∞`,
      explanation: `An order-${p} cone point paired with a single cusp (χ = ${fText(chiFrac)} > 0) has no universal-cover tiling on S², E², or H².`,
      tries: uniq(['∞∞', ps + ps, p === 2 ? '22∞' : `2${ps}∞`, '23∞']),
    };
  }

  // Mirrored bad orbifolds: *p, *pq (p != q), *∞, *p∞
  if (!hasInf && sorted.length === 1) {
    const p = sorted[0], ps = ordText(p);
    return {
      ...baseSpec, type: 'corner', key: '*' + ps, orders: [], mirrors: [[p]], title: `Mirror teardrop ∗${ps}`,
      explanation: `Reflecting across the mirror around the π/${p} corner requires ${2 * p} sheets to close, which collides along the smooth opposite mirror arc.`,
      tries: uniq(['*' + ps + '•', '*' + ps + ps, ps + '*', '*22' + ps]),
    };
  }
  if (!hasInf && sorted.length === 2) {
    const [p, q] = sorted, ps = ordText(p), qs = ordText(q), rHyp = hypThird(p, q);
    const swap = p === 2 ? `2*${qs}` : (p === 3 && q === 2 ? '3*2' : null);
    return {
      ...baseSpec, type: 'corners', key: '*' + ps + qs, orders: [], mirrors: [[p, q]], title: `Mirror spindle ∗${ps}${qs}`,
      explanation: `Corner ∗${p} requires ${2 * p} reflected sheets while corner ∗${q} requires ${2 * q} sheets (${p} ≠ ${q}), preventing any constant-curvature kaleidoscope tiling.`,
      tries: uniq([swap, '*' + ps + ps, '*' + qs + qs, p === 2 ? '*22' + qs : null, `*${ps}${qs}${ordText(rHyp)}`]),
    };
  }
  if (sorted.length === 1) {
    return {
      ...baseSpec, type: 'cusp-mirror', key: '*∞', orders: [], mirrors: [[Infinity]], title: 'Ideal mirror teardrop ∗∞',
      explanation: 'A mirror disc with a single ideal corner at infinity (χ = 1/2 > 0) has no complete constant-curvature tiling.',
      tries: ['*∞∞', '∞*', '2*∞', '*22∞'],
    };
  }
  const p = sorted[0], ps = ordText(p);
  return {
    ...baseSpec, type: 'cusp-mirror', key: '*' + ps + '∞', orders: [], mirrors: [[p, Infinity]], title: `Mirror corner + ideal ∗${ps}∞`,
    explanation: `A mirror disc with one order-${p} corner and one ideal corner (χ = ${fText(chiFrac)} > 0) admits no constant-curvature tiling.`,
    tries: uniq(['*∞∞', p === 2 ? '2*∞' : `${ps}*∞`, p === 2 ? '*22∞' : `*2${ps}∞`, '*23∞']),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// State, features, 3D pieces

export function defaultBad(sig) {
  const spec = badSpec(sig);
  if (!spec) throw new Error('defaultBad: not a Thurston bad orbifold');
  return {
    kind: 'B',
    key: spec.key,
    spec,
    orders: spec.orders.slice(),
    mirrors: spec.mirrors.map((m) => m.slice()),
  };
}

export function featuresBad(st) {
  const spec = st.spec;
  const out = [];
  spec.orders.forEach((p, idx) => {
    out.push({
      i: out.length,
      key: 'f' + idx,
      end: { f: idx },
      kind: p === Infinity ? 'cusp' : 'cone',
      order: p,
      name: LETTERS[idx] + ordText(p),
      color: COLORS[out.length % COLORS.length],
    });
  });
  if (spec.mirrors.length) {
    spec.mirrors[0].forEach((p, idx) => {
      out.push({
        i: out.length,
        key: 'k' + idx,
        end: { k: idx },
        kind: p === Infinity ? 'ideal-corner' : 'corner',
        order: p,
        name: '∗' + ordText(p),
        color: COLORS[out.length % COLORS.length],
      });
    });
  }
  return out;
}

/**
 * Contract E 3D surface descriptors:
 *   p, ∞        -> 1-spike teardrop / 1-horn ball
 *   pq, p∞      -> 2-spike spindle / spike+horn ball
 *   *p, *∞      -> 1-corner / 1-tongue mirror plate
 *   *pq, *p∞    -> 2-corner / corner+tongue mirror lens plate
 */
export function piecesBad(st) {
  const { spec } = st;
  if (spec.mirrors.length) {
    return [{
      ends: [],
      shape: 'plate',
      plate: { corners: spec.mirrors[0].slice() },
    }];
  }
  return [{
    ends: spec.orders.map((_, f) => ({ f })),
    shape: 'ball',
  }];
}

// ---------------------------------------------------------------------------------------------------------------
// Geometric Holonomy-Obstruction Diagram spec for disc.js (theme-agnostic normalized [-1, 1]^2 coords)

function makeLuneWedge(topY, botY, angStart, angEnd, bulgeScale = 0.65) {
  // Smooth crescent/lune sector connecting topPole (0, topY) to botPole (0, botY)
  const N = 16;
  const pts = [];
  const halfH = 0.5 * (topY - botY);
  const arcPt = (ang, t) => {
    // t in [0, 1] from topPole to botPole; sin(pi*t) widens smoothly across the middle
    const y = topY - 2 * halfH * t;
    const w = Math.sin(Math.PI * t) * bulgeScale;
    return [w * Math.sin(ang), y + 0.08 * w * (1 - Math.cos(ang))];
  };
  for (let i = 0; i <= N; i++) pts.push(arcPt(angStart, i / N));
  for (let i = N; i >= 0; i--) pts.push(arcPt(angEnd, i / N));
  return pts;
}

/**
 * Geometric holonomy-obstruction diagram spec for disc.js to render cleanly on #c2 in light or dark theme.
 * All coordinates are normalized in [-1, 1] x [-1, 1] (y up, center (0, 0)).
 */
export function badDiagram(st) {
  const spec = st.spec;
  const isMirror = spec.mirrors.length > 0;
  const vals = isMirror ? spec.mirrors[0] : spec.orders;
  const p = vals[0];
  const q = vals.length > 1 ? vals[1] : 1; // 1 = smooth pole/mirror arc

  const topY = 0.56, botY = -0.56;
  const finiteP = Number.isFinite(p) ? p : 5;

  // Visual sheet count capped at 10 so even (99) draws a legible fan while labels show exact order!
  const sheetsTop = isMirror ? 2 * Math.min(finiteP, 5) : Math.min(finiteP, 8);
  const exactSheetsTop = Number.isFinite(p) ? (isMirror ? 2 * p : p) : Infinity;
  const exactSheetsBot = Number.isFinite(q) ? (isMirror ? 2 * q : q) : Infinity;

  const wedges = [];
  const spread = Math.min(1.15, Math.PI * 0.42);
  for (let i = 0; i < sheetsTop; i++) {
    const t0 = -spread + (2 * spread * i) / sheetsTop;
    const t1 = -spread + (2 * spread * (i + 1)) / sheetsTop;
    const pts = makeLuneWedge(topY, botY, t0, t1, 0.72);
    wedges.push({
      i,
      colorIdx: i % 2,
      pts,
      mirror: isMirror && (i & 1) === 1,
      collides: i === sheetsTop - 1,
    });
  }

  // Mirror walls along left and right boundary rays when mirrored
  const mirrorWalls = [];
  if (isMirror) {
    const leftPts = makeLuneWedge(topY, botY, -spread, -spread, 0.72).slice(0, 17);
    const rightPts = makeLuneWedge(topY, botY, spread, spread, 0.72).slice(0, 17);
    mirrorWalls.push({ pts: leftPts, a: leftPts[0], b: leftPts[leftPts.length - 1] });
    mirrorWalls.push({ pts: rightPts, a: rightPts[0], b: rightPts[rightPts.length - 1] });
  }

  // Collision / angle-mismatch arc around the bottom pole (or cusp)
  let topAngleLabel, botAngleLabel, collisionRatio;
  if (!Number.isFinite(p)) {
    topAngleLabel = isMirror ? 'ideal mirror ∗∞ (angle 0)' : 'single cusp ∞ (angle 0)';
    botAngleLabel = 'no second feature to balance holonomy';
    collisionRatio = 0;
  } else if (!Number.isFinite(q)) {
    topAngleLabel = isMirror ? `${2 * p} × (π/${p}) = 2π (closes)` : `${p} × (2π/${p}) = 2π (closes)`;
    botAngleLabel = isMirror ? 'ideal corner ∗∞ (cannot close finitely)' : 'cusp ∞ (cannot close finitely)';
    collisionRatio = 0;
  } else {
    topAngleLabel = isMirror
      ? `${2 * p} × (π/${p}) = 360° (closes)`
      : `${p} × (${Math.round(360 / p)}°) = 360° (closes)`;
    const degBot = Math.round((360 * p) / q);
    botAngleLabel = q === 1
      ? (isMirror ? `${2 * p} sheets vs 2-sheet mirror (${degBot}° ≠ 360°)` : `${p} sheets at smooth pole (${degBot}° ≠ 360°)`)
      : (isMirror
        ? `${2 * p} × (π/${q}) = ${degBot}° ≠ 360° (needs ${2 * q} sheets)`
        : `${p} × (2π/${q}) = ${degBot}° ≠ 360° (needs ${q} sheets)`);
    collisionRatio = p / q;
  }

  const collisionArc = {
    cx: 0,
    cy: botY,
    r: 0.22,
    startAngle: -Math.PI * 0.15,
    endAngle: Math.PI * (0.15 + Math.min(1.6, Math.max(0.5, collisionRatio || 1.2))),
    ratio: collisionRatio,
    label: botAngleLabel,
  };

  return {
    kind: 'B',
    type: spec.type,
    key: spec.key,
    title: `${spec.title} — Bad Orbifold`,
    subtitle: `χ = ${spec.chiText} · Thurston non-geometric`,
    caption: 'Bad orbifold (Thurston): no universal-cover tiling exists on S², E², or H². Open Surface to inspect the 3D orbifold.',
    explanation: spec.explanation,
    mirror: isMirror,
    topPole: {
      x: 0, y: topY, order: p,
      sheets: exactSheetsTop, closed: Number.isFinite(p),
      label: topAngleLabel,
      shortLabel: (isMirror ? '∗' : '') + ordText(p),
    },
    botPole: {
      x: 0, y: botY, order: q,
      sheets: exactSheetsBot, closed: false,
      label: botAngleLabel,
      shortLabel: q === 1 ? (isMirror ? 'smooth mirror' : 'smooth pole') : (isMirror ? '∗' : '') + ordText(q),
    },
    wedges,
    mirrorWalls,
    collisionArc,
    tries: spec.tries.slice(),
  };
}
