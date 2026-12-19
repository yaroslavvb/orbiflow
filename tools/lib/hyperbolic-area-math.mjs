// hyperbolic-area-math.mjs — Exact BigInt hyperbolic area (K = -1), canonical equivalence keys,
// deterministic tile-area sorting, and orbifold kind grouping for Orbiflow's hyperbolic catalogs.
// Pure ES module importing only from ../../src/signature.js.

import {
  classifySignature,
  formatConwayCost,
  orderText,
  parseSignature,
} from '../../src/signature.js';

function gcdBig(a, b) {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b !== 0n) {
    const t = a % b;
    a = b;
    b = t;
  }
  return a || 1n;
}

function fracBig(num, den = 1n) {
  if (den < 0n) {
    num = -num;
    den = -den;
  }
  if (num === 0n) return [0n, 1n];
  const g = gcdBig(num, den);
  return [num / g, den / g];
}

function addBig([n1, d1], [n2, d2]) {
  return fracBig(n1 * d2 + n2 * d1, d1 * d2);
}

/** Exact Conway cost as BigInt pair [num, den] in lowest terms. */
function costBig(sig) {
  const orders = sig.orders || [];
  const H = sig.handles || 0;
  const X = sig.cross || 0;
  const mirrors = sig.mirrors || [];
  const F = sig.funnels || 0;
  const hf = sig.halfFunnels || 0;
  let c = [BigInt(2 * H + X + mirrors.length + F), 1n];
  if (hf > 0) c = addBig(c, [BigInt(hf), 2n]);
  for (const p of orders) {
    c = addBig(c, p === Infinity ? [1n, 1n] : [BigInt(p - 1), BigInt(p)]);
  }
  for (const cs of mirrors) {
    for (const q of cs) {
      c = addBig(c, q === Infinity ? [1n, 2n] : [BigInt(q - 1), BigInt(2 * q)]);
    }
  }
  return c;
}

/** Accept either a parsed signature object or a raw signature string. */
function toParsed(sigOrText) {
  if (typeof sigOrText === 'string') return parseSignature(sigOrText);
  return sigOrText;
}

/** Compare two cone/corner orders ascending, with Infinity last. */
function cmpOrderAsc(a, b) {
  if (a === b) return 0;
  if (a === Infinity) return 1;
  if (b === Infinity) return -1;
  return a - b;
}

/** Compare two equal-length order arrays lexicographically (Infinity last). */
function cmpOrderArray(a, b) {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const d = cmpOrderAsc(a[i], b[i]);
    if (d !== 0) return d;
  }
  return a.length - b.length;
}

/** Lexicographically smallest representative of a cyclic mirror corner tuple under all rotations and reversals. */
function dihedralMin(cs) {
  if (cs.length <= 1) return cs.slice();
  let best = cs.slice();
  const rev = cs.slice().reverse();
  for (const seq of [cs, rev]) {
    for (let r = 0; r < seq.length; r++) {
      const rot = seq.slice(r).concat(seq.slice(0, r));
      if (cmpOrderArray(rot, best) < 0) best = rot;
    }
  }
  return best;
}

/** Serialize an order using canonical ASCII (using '(N)' for >=10 and '∞' for Infinity). */
function canonOrder(p) {
  if (p === Infinity) return '∞';
  return p >= 10 ? `(${p})` : String(p);
}

/**
 * True mathematical canonical equivalence key for deduplicating orbifolds across different spellings
 * (e.g. *246 == *642, *255 == *552, *334 == *433, *452 == *245).
 * Canonicalizes:
 *   - sorted cone orders (Infinity last)
 *   - dihedral-equivalence class of each mirror cycle (rotations + reversals), then sorted mirror cycles
 *   - half-funnel boundary (mirrors[0] sorted with halfFunnels count; mirrors.slice(1) dihedral-canonicalized & sorted)
 *   - handles count, crosscaps count, funnels count, halfFunnels count, and colorSym.
 */
export function canonicalKey(sigOrText) {
  const sig = toParsed(sigOrText);
  if (!sig || sig.error !== undefined) {
    throw new Error(`Invalid signature for canonicalKey: ${(sig && sig.error) || sigOrText}`);
  }
  if (sig.rosette) {
    const mirrors = sig.mirrors || [];
    const orders = sig.orders || [];
    const hasMirror = mirrors.length > 0;
    const n = hasMirror ? ((mirrors[0] || [])[0] || 1) : (orders[0] || 1);
    return (hasMirror ? '*' : '') + (n > 1 ? orderText(n) : '') + '•';
  }
  const orders = (sig.orders || []).slice().sort(cmpOrderAsc);
  const mirrors = sig.mirrors || [];
  const H = sig.handles || 0;
  const X = sig.cross || 0;
  const F = sig.funnels || 0;
  const hf = sig.halfFunnels || 0;

  if (!H && !X && !F && !hf && !orders.length && !mirrors.length) {
    return '1';
  }

  let mirrorPart = '';
  if (hf > 0) {
    const hfCorners = (mirrors[0] || []).slice().sort(cmpOrderAsc).map(canonOrder).join('');
    const rest = mirrors
      .slice(1)
      .map((cs) => '*' + dihedralMin(cs).map(canonOrder).join(''))
      .sort();
    mirrorPart = `*${hfCorners}` + '|*'.repeat(hf - 1) + rest.join('');
  } else {
    mirrorPart = mirrors
      .map((cs) => '*' + dihedralMin(cs).map(canonOrder).join(''))
      .sort()
      .join('');
  }

  const colorPart = sig.colorSym ? `:${sig.colorSym}` : '';
  return (
    'o'.repeat(H)
    + orders.map(canonOrder).join('')
    + 'f'.repeat(F)
    + mirrorPart
    + '×'.repeat(X)
    + colorPart
  );
}

/**
 * Format an exact rational multiple of π cleanly:
 *   0 -> "0", 1/1 -> "π", 2/1 -> "2π", 1/42 -> "π/42", 3/28 -> "3π/28".
 */
export function formatPiFraction(numBig, denBig = 1n) {
  let n = BigInt(numBig);
  let d = BigInt(denBig);
  if (d === 0n) return '∞';
  [n, d] = fracBig(n, d);
  if (n === 0n) return '0';
  const sign = n < 0n ? '−' : '';
  const absN = n < 0n ? -n : n;
  if (d === 1n) return absN === 1n ? `${sign}π` : `${sign}${absN}π`;
  return absN === 1n ? `${sign}π/${d}` : `${sign}${absN}π/${d}`;
}

function formatChiBig(numBig, denBig) {
  const [n, d] = fracBig(numBig, denBig);
  if (n === 0n) return '0';
  const sign = n < 0n ? '−' : '';
  const absN = n < 0n ? -n : n;
  return d === 1n ? `${sign}${absN}` : `${sign}${absN}/${d}`;
}

/** Convert a BigInt rational to a JS Number with full precision. */
function ratioToNumber(numBig, denBig) {
  if (denBig === 0n) return Infinity;
  if (numBig === 0n) return 0;
  const maxSafe = BigInt(Number.MAX_SAFE_INTEGER);
  const absN = numBig < 0n ? -numBig : numBig;
  const absD = denBig < 0n ? -denBig : denBig;
  if (absN <= maxSafe && absD <= maxSafe) {
    return Number(numBig) / Number(denBig);
  }
  const scale = 1_000_000_000_000_000n;
  const scaled = (numBig * scale) / denBig;
  return Number(scaled) / 1e15;
}

/**
 * Exact BigInt rational hyperbolic area (Gaussian curvature K = −1):
 *   A = −2πχ = 2π(cost − 2).
 * Infinite-area orbifolds (funnels > 0 || halfFunnels > 0) report piText: '∞', decimal: null,
 * and carry their finite convex-core area in coreNum/coreDen/corePiText/coreDecimal (0 when χ = 0).
 */
export function exactAreaOf(sigOrText) {
  const sig = toParsed(sigOrText);
  if (!sig || sig.error !== undefined) {
    throw new Error(`Invalid signature for exactAreaOf: ${(sig && sig.error) || sigOrText}`);
  }
  const cl = classifySignature(sig);
  if (cl.error) throw new Error(`Cannot classify signature: ${cl.error}`);

  const [cn, cd] = costBig(sig);
  const [chiN, chiD] = fracBig(2n * cd - cn, cd);
  const [defN, defD] = fracBig(cn - 2n * cd, cd);
  const [coreN, coreD] = fracBig(2n * defN, defD);
  const costInfo = formatConwayCost(sig);
  const isInfinite = (sig.funnels || 0) > 0 || (sig.halfFunnels || 0) > 0;
  const chiText = formatChiBig(chiN, chiD);
  const costText = costInfo ? costInfo.text : '';
  const corePiText = formatPiFraction(coreN, coreD);
  const coreDecimal = ratioToNumber(coreN, coreD) * Math.PI;

  const out = {
    num: isInfinite ? null : coreN,
    den: isInfinite ? null : coreD,
    piText: isInfinite ? '∞' : corePiText,
    decimal: isInfinite ? null : coreDecimal,
    isInfinite,
    coreNum: coreN,
    coreDen: coreD,
    corePiText,
    coreDecimal,
    chiText,
    costText,
    dimT: cl.dimT,
  };

  if (sig.colorSym === 'star238c') {
    out.note = 'Geometric tile is ∗238 (area π/24); the index-3 color-preserving subgroup ∗248 has area π/8.';
  }

  return out;
}

/** Structural tie-break rank: mirror/poly first, then cones/cusps, then handles/crosscaps. */
function structuralRank(item) {
  const sig = typeof item.ascii === 'string'
    ? parseSignature(item.ascii)
    : (typeof item.sig === 'string' ? parseSignature(item.sig) : item.sig);
  if (!sig || sig.error !== undefined) return 3;
  const H = sig.handles || 0;
  const X = sig.cross || 0;
  const mirrors = sig.mirrors || [];
  const orders = sig.orders || [];
  if (mirrors.length > 0 && H === 0 && X === 0 && orders.length === 0) return 0; // mirror/poly first
  if (mirrors.length > 0 && H === 0 && X === 0) return 1; // mixed mirror + cones
  if (H === 0 && X === 0) return 2; // pure cones / cusps
  return 3; // handles / crosscaps
}

function sigLabelOf(item) {
  if (typeof item.sig === 'string') return item.sig;
  if (typeof item.ascii === 'string') return item.ascii;
  return '';
}

function getArea(item) {
  return item.area || exactAreaOf(item.ascii || item.sig);
}

/**
 * Exact BigInt ascending comparison for tile areas:
 *   1. Finite orbifolds before infinite-area orbifolds.
 *   2. Finite orbifolds sorted by exact area (num/den via BigInt cross-multiplication).
 *   3. Ties broken by: mirror/poly first, then cones/cusps, then handles/crosscaps, then signature lexicographically.
 *   4. Infinite-area orbifolds sorted ascending by convex-core area (coreNum/coreDen via BigInt cross-multiplication),
 *      then structural rank, then signature lexicographically.
 */
export function compareByTileArea(a, b) {
  const aa = getArea(a);
  const ab = getArea(b);
  const infA = !!aa.isInfinite;
  const infB = !!ab.isInfinite;
  if (infA !== infB) return infA ? 1 : -1;

  let cmp = 0;
  if (!infA) {
    const lhs = BigInt(aa.num) * BigInt(ab.den);
    const rhs = BigInt(ab.num) * BigInt(aa.den);
    cmp = lhs < rhs ? -1 : lhs > rhs ? 1 : 0;
  } else {
    const lhs = BigInt(aa.coreNum) * BigInt(ab.coreDen);
    const rhs = BigInt(ab.coreNum) * BigInt(aa.coreDen);
    cmp = lhs < rhs ? -1 : lhs > rhs ? 1 : 0;
  }
  if (cmp !== 0) return cmp;

  const ra = structuralRank(a);
  const rb = structuralRank(b);
  if (ra !== rb) return ra - rb;

  const sa = sigLabelOf(a);
  const sb = sigLabelOf(b);
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}

/**
 * Classify a hyperbolic orbifold into one of the page's five filter-pill groups:
 *   'triangles' | 'cusped' | 'pillows' | 'closed' | 'funnels'
 * Returns { kindGroup, kindLabel, kindNote }.
 */
export function orbifoldKindOf(sigOrText, cat = '', sub = '') {
  const sig = toParsed(sigOrText);
  if (!sig || sig.error !== undefined) {
    return { kindGroup: 'closed', kindLabel: 'Hyperbolic orbifold', kindNote: '' };
  }
  const cl = classifySignature(sig);
  const orders = sig.orders || [];
  const mirrors = sig.mirrors || [];
  const H = sig.handles || 0;
  const X = sig.cross || 0;
  const F = sig.funnels || 0;
  const hf = sig.halfFunnels || 0;
  const hasConeInf = orders.includes(Infinity);
  const hasMirrorInf = mirrors.some((m) => m.includes(Infinity));

  // Infinite area: funnels or half-funnels
  if (F > 0 || hf > 0) {
    if (cl.subtype === 'cylinder') {
      return {
        kindGroup: 'funnels',
        kindLabel: 'Hyperbolic cylinder',
        kindNote: 'Infinite area; convex core is a single closed waist geodesic (area 0).',
      };
    }
    if (hf > 0) {
      return {
        kindGroup: 'funnels',
        kindLabel: 'Reflection half-funnel',
        kindNote: 'Infinite area; mirror walls alternate with open half-funnels.',
      };
    }
    if (F === 3 && !orders.length && !mirrors.length && !H && !X) {
      return {
        kindGroup: 'funnels',
        kindLabel: 'Hyperbolic pair of pants',
        kindNote: 'Infinite area; three flaring funnels around a convex core of area 2π.',
      };
    }
    if (F >= 4 && !orders.length && !mirrors.length && !H && !X) {
      return {
        kindGroup: 'funnels',
        kindLabel: 'Schottky sphere',
        kindNote: `Infinite area; sphere with ${F} flaring funnels.`,
      };
    }
    if (hasConeInf) {
      return {
        kindGroup: 'funnels',
        kindLabel: 'Mixed funnel & cusp',
        kindNote: 'Infinite area; combines flaring funnel ends with zero-angle cusps.',
      };
    }
    if (H > 0) {
      return {
        kindGroup: 'funnels',
        kindLabel: 'Holed surface',
        kindNote: `Infinite area; genus-${H} surface with ${F} open funnel${F === 1 ? '' : 's'}.`,
      };
    }
    if (mirrors.length > 0) {
      return {
        kindGroup: 'funnels',
        kindLabel: 'Funnel & mirror',
        kindNote: 'Infinite area; open funnel boundary combined with a mirror edge.',
      };
    }
    return {
      kindGroup: 'funnels',
      kindLabel: 'Funnelled orbifold',
      kindNote: 'Infinite area; flares out past one or more closed geodesic cuffs.',
    };
  }

  // Cusped (finite area, at least one ∞ cusp or ideal corner)
  if (hasConeInf || hasMirrorInf) {
    if (cl.subtype === 'poly' && mirrors[0].length === 3) {
      const allInf = mirrors[0].every((q) => q === Infinity);
      return {
        kindGroup: 'cusped',
        kindLabel: allInf ? 'Ideal reflection triangle' : 'Cusped reflection triangle',
        kindNote: allInf
          ? 'All three vertices lie at infinity (zero angles).'
          : 'Finite-area reflection triangle with at least one ideal vertex.',
      };
    }
    if (cl.subtype === 'poly') {
      return {
        kindGroup: 'cusped',
        kindLabel: 'Cusped reflection polygon',
        kindNote: 'Finite-area reflection polygon with one or more ideal vertices.',
      };
    }
    if (!mirrors.length && !H && !X && orders.length === 3) {
      return {
        kindGroup: 'cusped',
        kindLabel: orders.every((p) => p === Infinity) ? 'Punctured sphere' : 'Cusped triangle group',
        kindNote: 'Rigid finite-area orbifold with one or more cusps at infinity.',
      };
    }
    if (hasMirrorInf) {
      return {
        kindGroup: 'cusped',
        kindLabel: 'Ideal crown',
        kindNote: 'Mirror boundary meets itself at an ideal (zero-angle) vertex.',
      };
    }
    if (H > 0) {
      return {
        kindGroup: 'cusped',
        kindLabel: 'Punctured surface',
        kindNote: `Finite-area genus-${H} surface with ${orders.filter((p) => p === Infinity).length} cusp${orders.filter((p) => p === Infinity).length === 1 ? '' : 's'}.`,
      };
    }
    if (!mirrors.length && !X && orders.every((p) => p === Infinity)) {
      return {
        kindGroup: 'cusped',
        kindLabel: 'Punctured sphere',
        kindNote: `Finite-area sphere with ${orders.length} punctures.`,
      };
    }
    return {
      kindGroup: 'cusped',
      kindLabel: 'Cusped orbifold',
      kindNote: 'Finite-area hyperbolic orbifold with cusps at infinity.',
    };
  }

  // Compact triangles & Escher / Coxeter polygons
  if (cl.subtype === 'poly' && mirrors[0].length === 3) {
    return {
      kindGroup: 'triangles',
      kindLabel: 'Compact reflection triangle',
      kindNote: sig.colorSym === 'star238c'
        ? 'Geometric tile is ∗238 (π/24); index-3 color-preserving subgroup ∗248 has area π/8.'
        : 'Rigid hyperbolic triangle bounded by three mirrors.',
    };
  }
  if (!mirrors.length && !H && !X && orders.length === 3) {
    return {
      kindGroup: 'triangles',
      kindLabel: 'Chiral triangle group',
      kindNote: 'Orientation-preserving index-2 double of the matching reflection triangle.',
    };
  }
  if (cl.subtype === 'cone-crown' && mirrors[0].length <= 2) {
    return {
      kindGroup: 'triangles',
      kindLabel: 'Escher triangle / mirror',
      kindNote: 'Combines an interior rotation center with a mirrored boundary.',
    };
  }
  if (cat === 'hyperbolic-triangles') {
    return {
      kindGroup: 'triangles',
      kindLabel: 'Escher kaleidoscope polygon',
      kindNote: 'Compact reflection polygon from the Escher / Coxeter family.',
    };
  }

  // Pillows & right-angled / Lambert / Saccheri polygons
  if (!H && !X && !mirrors.length && orders.length >= 4) {
    return {
      kindGroup: 'pillows',
      kindLabel: 'Hyperbolic pillow',
      kindNote: `Deformable sphere with ${orders.length} cone points.`,
    };
  }
  if (cl.subtype === 'poly' && mirrors[0].length >= 4) {
    const n = mirrors[0].length;
    const isRight = mirrors[0].every((q) => q === 2);
    return {
      kindGroup: 'pillows',
      kindLabel: isRight ? `Right-angled ${n}-gon` : 'Reflection polygon',
      kindNote: isRight
        ? `Compact hyperbolic ${n}-gon with all angles 90°.`
        : `Compact hyperbolic ${n}-gon bounded by mirrors.`,
    };
  }

  // Closed surfaces, coned tori, non-orientable & mixed compact orbifolds
  if (!mirrors.length && !orders.length && !X && H >= 2) {
    return {
      kindGroup: 'closed',
      kindLabel: 'Closed orientable surface',
      kindNote: `Smooth genus-${H} surface; area 4π(g − 1) by Gauss–Bonnet.`,
    };
  }
  if (!mirrors.length && !orders.length && !H && X >= 3) {
    return {
      kindGroup: 'closed',
      kindLabel: 'Closed non-orientable surface',
      kindNote: `Smooth connected sum of ${X} projective planes (N${X}).`,
    };
  }
  if (!mirrors.length && !X && H === 1 && orders.length >= 1) {
    return {
      kindGroup: 'closed',
      kindLabel: 'Coned torus',
      kindNote: `Torus carrying ${orders.length} cone point${orders.length === 1 ? '' : 's'}.`,
    };
  }
  if (mirrors.length === 3 && !orders.length && !H && !X) {
    return {
      kindGroup: 'closed',
      kindLabel: 'Compact pair of pants',
      kindNote: 'Compact three-mirror building block (finite area 2π).',
    };
  }
  if (mirrors.length === 2 && !orders.length && !H && !X) {
    return {
      kindGroup: 'closed',
      kindLabel: 'Mirror annulus',
      kindNote: 'Compact annulus bounded by two mirror circles.',
    };
  }
  if (mirrors.length === 2 && !H && !X) {
    return {
      kindGroup: 'closed',
      kindLabel: 'Mirror ring',
      kindNote: 'Compact annulus with two mirror boundaries and corner points.',
    };
  }
  if (mirrors.length === 1 && !H && !X && orders.length >= 1) {
    return {
      kindGroup: 'closed',
      kindLabel: 'Coned mirror disc',
      kindNote: 'Disc with interior cone points and a mirror boundary.',
    };
  }
  if (mirrors.length >= 2 && H >= 1) {
    return {
      kindGroup: 'closed',
      kindLabel: 'Punched surface',
      kindNote: `Genus-${H} surface with ${mirrors.length} mirror boundaries.`,
    };
  }
  if (X > 0 && orders.length > 0) {
    return {
      kindGroup: 'closed',
      kindLabel: 'Crosscap with cones',
      kindNote: 'Non-orientable compact orbifold combining crosscaps and cone points.',
    };
  }
  if (sub === 'closed-surfaces') {
    return { kindGroup: 'closed', kindLabel: 'Closed surface', kindNote: '' };
  }
  return { kindGroup: 'closed', kindLabel: 'Compact orbifold', kindNote: '' };
}
