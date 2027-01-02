// signature.js — strict-superset Conway 2-orbifold parser, exact rational classifier,
// and canonical display / Spacesheep-safe URL formatters. Pure ES module with ZERO external imports.

export const MAX_ORDER = 99;
export const MAX_CONES = 24;
/** A feature is a cone point (or cusp), one end of a handle, a crosscap, a mirror, or an open funnel. */
export const MAX_FEATURES = 24;
/** Maximum corners (or half-funnels) on a single mirror boundary. */
export const MAX_CORNERS = 16;
/** Maximum corners across all mirrors combined, and max raw signature input length. */
export const MAX_TOTAL_CORNERS = 24;
export const MAX_INPUT_LEN = 96;

/** Feature letters for cone points & cusps (first 8 identical to original 'PQRSTUVW'). */
export const LETTERS = 'PQRSTUVWXYZABCDEFGHIJKLMNO';

/**
 * 16-entry colorblind-friendly palette (first 8 byte-for-byte identical to the original Okabe-Ito palette).
 */
export const COLORS = [
  '#0072B2', '#D55E00', '#009E73', '#882E72', '#E69F00', '#56B4E9', '#CC79A7', '#8C6D1F',
  '#332288', '#117733', '#44AA99', '#BB5566', '#999933', '#6699CC', '#994F00', '#5D3A9B',
];

/** The seven Euclidean frieze groups by their canonical ASCII key. */
export const FRIEZES = {
  ii: '∞∞',
  ix: '∞×',
  'i*': '∞∗',
  '*ii': '∗∞∞',
  '22i': '22∞',
  '2*i': '2∗∞',
  '*22i': '∗22∞',
};

/** Metadata for all 7 Euclidean frieze groups. */
export const FRIEZE_INFO = {
  ii: { key: 'ii', sig: '∞∞', iuc: 'p1', step: 'hop', dimT: 0 },
  ix: { key: 'ix', sig: '∞×', iuc: 'p11g', step: 'step', dimT: 0 },
  'i*': { key: 'i*', sig: '∞∗', iuc: 'p1m1', step: 'jump', dimT: 0 },
  '*ii': { key: '*ii', sig: '∗∞∞', iuc: 'pm11', step: 'sidle', dimT: 0 },
  '22i': { key: '22i', sig: '22∞', iuc: 'p112', step: 'spinning hop', dimT: 0 },
  '2*i': { key: '2*i', sig: '2∗∞', iuc: 'p2mg', step: 'spinning sidle', dimT: 0 },
  '*22i': { key: '*22i', sig: '∗22∞', iuc: 'p2mm', step: 'spinning jump', dimT: 0 },
};

/** Metadata for all 17 Euclidean wallpaper groups (at fixed area). */
export const WALLPAPER_INFO = {
  o: { key: 'o', iuc: 'p1', dimT: 2 },
  '2222': { key: '2222', iuc: 'p2', dimT: 2 },
  '**': { key: '**', iuc: 'pm', dimT: 1 },
  '*x': { key: '*x', iuc: 'cm', dimT: 1 },
  xx: { key: 'xx', iuc: 'pg', dimT: 1 },
  '22*': { key: '22*', iuc: 'pmg', dimT: 1 },
  '22x': { key: '22x', iuc: 'pgg', dimT: 1 },
  '*2222': { key: '*2222', iuc: 'pmm', dimT: 1 },
  '2*22': { key: '2*22', iuc: 'cmm', dimT: 1 },
  '*632': { key: '*632', iuc: 'p6m', dimT: 0 },
  '632': { key: '632', iuc: 'p6', dimT: 0 },
  '*442': { key: '*442', iuc: 'p4m', dimT: 0 },
  '442': { key: '442', iuc: 'p4', dimT: 0 },
  '4*2': { key: '4*2', iuc: 'p4g', dimT: 0 },
  '*333': { key: '*333', iuc: 'p3m1', dimT: 0 },
  '333': { key: '333', iuc: 'p3', dimT: 0 },
  '3*3': { key: '3*3', iuc: 'p31m', dimT: 0 },
};

export const WALLPAPERS = Object.keys(WALLPAPER_INFO);

// Rosette signatures ending in `.` or `•` represent point groups n• / *n•; stored in orders[0] or mirrors[0][0] with rosette: true.

/** What a parsed signature says of a rosette: { n, mirror, key } (key: '5.', '*5.', '.', '*.'), or null. */
export function rosetteOf(sig) {
  if (!sig || typeof sig !== 'object' || !sig.rosette) return null;
  const orders = sig.orders || [], mirrors = sig.mirrors || [];
  const mirror = mirrors.length > 0;
  const n = mirror ? ((mirrors[0] || [])[0] || 1) : (orders[0] || 1);
  if (!Number.isInteger(n) || n < 1 || n > MAX_ORDER) return null;
  return { n, mirror, key: (mirror ? '*' : '') + (n > 1 ? String(n) : '') + '.' };
}

/** The parsed signature of the rosette n• (mirror false) or ∗n• (mirror true); n = 1 is • or ∗•. */
export function rosetteSig(n, mirror) {
  return { orders: mirror || n < 2 ? [] : [n], handles: 0, mirrors: mirror ? [n < 2 ? [] : [n]] : [], kind: 'E', rosette: true };
}

/** A rosette read from typed text (already normalized: star glyphs are *), or null where the text is no rosette. */
function parseRosette(norm) {
  const mTooBig = /^(\*)?\s*(?:(\d{3,})|\((\d{3,})\)|\.(\d{3,}))\s*[.•∙●·]$/.exec(norm);
  if (mTooBig) {
    const big = mTooBig[2] || mTooBig[3] || mTooBig[4];
    return { error: `rosette orders up to ${MAX_ORDER} at most on this page (got ${big})` };
  }
  const m = /^(\*)?\s*(?:([1-9])|\((\d{1,2})\)|\.(\d{1,2}))?\s*[.•∙●·]$/.exec(norm);
  if (!m) return null;
  const n = m[2] ? Number(m[2]) : m[3] ? Number(m[3]) : m[4] ? Number(m[4]) : 1;
  if (!(n >= 1 && n <= MAX_ORDER)) return { error: `a rosette's order is 1 to ${MAX_ORDER} (got ${n})` };
  return rosetteSig(n, !!m[1]);
}

// ---- Exact BigInt rational arithmetic (zero overflow even on 24 large prime orders)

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
  if (den < 0n) { num = -num; den = -den; }
  if (num === 0n) return [0n, 1n];
  const g = gcdBig(num, den);
  return [num / g, den / g];
}

function addBig([n1, d1], [n2, d2]) {
  return fracBig(n1 * d2 + n2 * d1, d1 * d2);
}

const toPair = ([n, d]) => [Number(n), Number(d)];

/**
 * What each feature of a signature costs (The Symmetries of Things, Table 3.1), in the order the page writes them, like ones told once: [{ kind, sign, n, cost, under }].
 * n: how many there are of it; cost: of one, [num, den] in lowest terms; kind: as featuresOf (model.js) has it, 'port' for a whole handle; under: it stands on the mirror told before it, where a
 * point costs half of what it costs before the ∗. The open end of a rosette and a bare sphere cost nothing.
 */
export function costParts(sig) {
  const out = [], { orders = [], mirrors = [] } = sig, isStrip = !!friezeOfParsed(sig), texts = mirrors.map(String);
  const add = (kind, sign, n, num, den = 1, under = false) => { if (n > 0) out.push({ kind, sign, n, cost: toPair(fracBig(BigInt(num), BigInt(den))), under }); };
  const points = (list, times, under) => {
    for (const p of new Set(list)) {
      const n = times * list.filter((q) => q === p).length, half = under ? 2 : 1;
      if (p === Infinity) add(isStrip ? 'end' : under ? 'ideal-corner' : 'cusp', '∞', n, 1, half, under);
      else add(under ? 'corner' : 'cone', orderText(p), n, p - 1, half * p, under);
    }
  };
  add('port', 'o', sig.handles, 2);
  points(orders, 1, false);
  add('funnel', 'f', sig.funnels, 1);
  mirrors.forEach((corners, i) => {
    const n = texts.filter((t) => t === texts[i]).length;
    if (texts.indexOf(texts[i]) === i) { add('mirror', '∗', n, 1); points(corners, n, true); }
  });
  add('halfFunnel', '|', sig.halfFunnels, 1, 2, true);
  add('cross', '×', sig.cross, 1);
  if (sig.rosette) add('end', '•', 1, 0);
  else if (!out.length) add('sphere', '1', 1, 0);
  return out;
}

/** Exact Conway cost as BigInt pair [num, den] in lowest terms. */
const costBig = (sig) => costParts(sig).reduce((sum, { n, cost: [num, den] }) => addBig(sum, [BigInt(n * num), BigInt(den)]), [0n, 1n]);

/** Exact Conway cost in lowest terms: [num, den]. */
export function costOf(sig) {
  return toPair(costBig(sig));
}

/** A cost, [num, den], in dollars, rounded half-up to the nearest cent: '$2.67'. */
export function dollarsOf([num, den]) {
  const cents = String((BigInt(num) * 200n + BigInt(den)) / (2n * BigInt(den))).padStart(3, '0');
  return `$${cents.slice(0, -2)}.${cents.slice(-2)}`;
}

/** Format Conway's cost in dollars rounded half-up to the nearest cent, plus exact fraction text. */
export function formatConwayCost(sig) {
  if (!sig || typeof sig !== 'object' || sig.error !== undefined) return null;
  const [cn, cd] = costBig(sig);
  if (cd <= 0n) return null;
  return { text: dollarsOf([cn, cd]), exact: cd === 1n ? `$${cn}` : `${cn}/${cd}`, num: Number(cn), den: Number(cd) };
}

/** Exact orbifold Euler characteristic χ = 2 − cost in lowest terms: [num, den]. */
export function chiOf(sig) {
  const [cn, cd] = costBig(sig);
  return toPair(fracBig(2n * cd - cn, cd));
}

/** Minus the Euler characteristic (−χ = cost − 2) in lowest terms: [num, den]. */
export function deficitOf(sig) {
  const [cn, cd] = costBig(sig);
  return toPair(fracBig(cn - 2n * cd, cd));
}

// ---- Formatting & canonical URL tokens

/** Format a single cone or corner order for display: 2..9 as digit, >=10 as (N), Infinity as ∞. */
export const orderText = (p) => (p === Infinity ? '∞' : p >= 10 ? `(${p})` : String(p));

/** Canonical display signature text (ASCII '*', Unicode '∞' and '×', '|' for half-funnels, '(N)' for orders >= 10). */
export const sigTextOf = (sig) => formatSig(sig, false);

/** Encode one order zone using only Spacesheep-safe characters [0-9i.]. */
function zoneToken(arr) {
  if (!arr.length) return '';
  const hasBig = arr.some((p) => Number.isFinite(p) && p >= 10);
  const fmt = (p) => (p === Infinity ? 'i' : String(p));
  if (!hasBig) return arr.map(fmt).join('');
  return (arr.length === 1 ? '.' : '') + arr.map(fmt).join('.');
}

/**
 * Spacesheep-safe URL token for #k= (uses only [A-Za-z0-9_.*], round-tripable by parseSignature):
 *   ∞ -> i, × -> x, | -> _ (before *), multi-digit zones -> dot-separated (2.3.13) or .N (o.12).
 */
export const sigTokenOf = (sig) => formatSig(sig, true);

function formatSig(sig, token) {
  if (!sig) return '';
  const orders = sig.orders || [], mirrors = sig.mirrors || [];
  const H = sig.handles || 0, F = sig.funnels || 0, X = sig.cross || 0, hf = sig.halfFunnels || 0;
  const ro = rosetteOf(sig);
  if (ro) {
    const ord = ro.n > 1 ? (token ? (ro.n >= 10 ? '.' + ro.n : String(ro.n)) : orderText(ro.n)) : '';
    return (ro.mirror ? '*' : '') + ord + (token ? '.' : '•');
  }
  if (sig.trivial || (!H && !orders.length && !F && !mirrors.length && !X && !hf)) return '1';
  const zFn = token ? zoneToken : (arr) => arr.map(orderText).join('');
  const mirrorPart = hf > 0
    ? '*' + zFn(mirrors[0] || []) + (token ? '_*' : '|*').repeat(hf - 1) + mirrors.slice(1).map((c) => '*' + zFn(c)).join('')
    : mirrors.map((c) => '*' + zFn(c)).join('');
  return 'o'.repeat(H) + zFn(orders) + 'f'.repeat(F) + mirrorPart + (token ? 'x' : '×').repeat(X) + (sig.colorSym === 'star238c' ? 'c' : '');
}

// ---- Exact Euclidean (frieze & wallpaper), Spherical, and Bad classification

const descOrd = (a, b) => (a === b ? 0 : a === Infinity ? -1 : b === Infinity ? 1 : b - a);

/** Frieze key ('ii', 'ix', 'i*', '*ii', '22i', '2*i', '*22i') of a parsed signature object, or null. */
function friezeOfParsed(sig) {
  const orders = sig.orders || [];
  const H = sig.handles || 0;
  const X = sig.cross || 0;
  const mirrors = sig.mirrors || [];
  const F = sig.funnels || 0;
  const hf = sig.halfFunnels || 0;
  if (H || F || hf || mirrors.length > 1) return null;
  if (X > 1) return null;
  const c = orders.slice().sort(descOrd);
  if (X === 1) {
    return mirrors.length === 0 && c.length === 1 && c[0] === Infinity ? 'ix' : null;
  }
  if (mirrors.length === 0) {
    if (c.length === 2 && c[0] === Infinity && c[1] === Infinity) return 'ii';
    if (c.length === 3 && c[0] === Infinity && c[1] === 2 && c[2] === 2) return '22i';
    return null;
  }
  const m = mirrors[0].slice().sort(descOrd);
  if (c.length === 1 && c[0] === Infinity && m.length === 0) return 'i*';
  if (c.length === 0 && m.length === 2 && m[0] === Infinity && m[1] === Infinity) return '*ii';
  if (c.length === 1 && c[0] === 2 && m.length === 1 && m[0] === Infinity) return '2*i';
  if (c.length === 0 && m.length === 3 && m[0] === Infinity && m[1] === 2 && m[2] === 2) return '*22i';
  return null;
}

const WP_CONES = { '2,2,2,2': '2222', '6,3,2': '632', '4,4,2': '442', '3,3,3': '333' };
const WP_MIRROR = { '2,2|': '22*', '|2,2,2,2': '*2222', '2|2,2': '2*22', '|6,3,2': '*632', '|4,4,2': '*442', '4|2': '4*2', '|3,3,3': '*333', '3|3': '3*3' };

/** Wallpaper key ('2222', 'o', '*632', ...) of a parsed signature object, or null. */
export function wallpaperOf(sig) {
  const orders = sig.orders || [], H = sig.handles || 0, X = sig.cross || 0, mirrors = sig.mirrors || [];
  if (sig.funnels || sig.halfFunnels || orders.includes(Infinity) || mirrors.some((m) => m.includes(Infinity))) return null;
  const [cn, cd] = costBig(sig);
  if (cn !== 2n * cd) return null;
  if (H === 1 && !X && !orders.length && !mirrors.length) return 'o';
  if (X === 2 && !H && !orders.length && !mirrors.length) return 'xx';
  if (mirrors.length === 2 && !H && !X && !orders.length && !mirrors[0].length && !mirrors[1].length) return '**';
  if (mirrors.length === 1 && X === 1 && !H && !orders.length && !mirrors[0].length) return '*x';
  const c = orders.slice().sort(descOrd).join(',');
  if (mirrors.length === 0 && !H) {
    if (X === 1 && c === '2,2') return '22x';
    return !X ? (WP_CONES[c] || null) : null;
  }
  if (mirrors.length === 1 && !H && !X) return WP_MIRROR[`${c}|${mirrors[0].slice().sort(descOrd).join(',')}`] || null;
  return null;
}

const POLY_INFO = {
  '3,3,2': { family: '332', groupOrder: 12, schoenflies: 'T', mirOrder: 24, mirSch: 'T_d' },
  '4,3,2': { family: '432', groupOrder: 24, schoenflies: 'O', mirOrder: 48, mirSch: 'O_h' },
  '5,3,2': { family: '532', groupOrder: 60, schoenflies: 'I', mirOrder: 120, mirSch: 'I_h' },
};

/** Identify spherical family (when cost < 2, no funnels/half-funnels, no ∞), or null if bad. */
function sphereInfoOf(sig) {
  const orders = sig.orders || [], mirrors = sig.mirrors || [];
  const H = sig.handles || 0, X = sig.cross || 0;
  if (H || sig.funnels || sig.halfFunnels || X + mirrors.length > 1) return null;
  if (orders.includes(Infinity) || mirrors.some((m) => m.includes(Infinity))) return null;

  if (X === 1) {
    if (orders.length === 0) return { subtype: 'axial', family: 'x', groupOrder: 2, schoenflies: 'C_i' };
    if (orders.length === 1) return { subtype: 'axial', family: 'nx', n: orders[0], groupOrder: 2 * orders[0], schoenflies: `S_${2 * orders[0]}` };
    return null;
  }
  if (mirrors.length === 1) {
    const cs = mirrors[0].slice().sort(descOrd);
    if (orders.length === 0) {
      if (cs.length === 0) return { subtype: 'axial', family: '*', groupOrder: 2, schoenflies: 'C_s' };
      if (cs.length === 2 && cs[0] === cs[1]) return { subtype: 'axial', family: '*nn', n: cs[0], groupOrder: 2 * cs[0], schoenflies: `C_${cs[0]}v` };
      if (cs.length === 3) {
        if (cs[1] === 2 && cs[2] === 2) return { subtype: 'axial', family: '*22n', n: cs[0], groupOrder: 4 * cs[0], schoenflies: `D_${cs[0]}h` };
        const p = POLY_INFO[cs.join(',')];
        if (p) return { subtype: 'polyhedral', family: '*' + p.family, groupOrder: p.mirOrder, schoenflies: p.mirSch };
      }
      return null;
    }
    if (orders.length === 1) {
      const p = orders[0];
      if (cs.length === 0) return { subtype: 'axial', family: 'n*', n: p, groupOrder: 2 * p, schoenflies: `C_${p}h` };
      if (cs.length === 1) {
        if (p === 2) return { subtype: 'axial', family: '2*n', n: cs[0], groupOrder: 4 * cs[0], schoenflies: `D_${cs[0]}d` };
        if (p === 3 && cs[0] === 2) return { subtype: 'polyhedral', family: '3*2', groupOrder: 24, schoenflies: 'T_h' };
      }
      return null;
    }
    return null;
  }
  if (orders.length === 0) return { subtype: 'trivial', family: '1', groupOrder: 1, schoenflies: 'C_1' };
  const cs = orders.slice().sort(descOrd);
  if (cs.length === 2 && cs[0] === cs[1]) return { subtype: 'axial', family: 'nn', n: cs[0], groupOrder: cs[0], schoenflies: `C_${cs[0]}` };
  if (cs.length === 3) {
    if (cs[1] === 2 && cs[2] === 2) return { subtype: 'axial', family: '22n', n: cs[0], groupOrder: 2 * cs[0], schoenflies: `D_${cs[0]}` };
    const p = POLY_INFO[cs.join(',')];
    if (p) return { subtype: 'polyhedral', family: p.family, groupOrder: p.groupOrder, schoenflies: p.schoenflies };
  }
  return null;
}

/** Identify a Thurston bad (or sub-$2 cusped) orbifold and compute nearest valid signatures. */
function badInfoOf(sig) {
  const orders = sig.orders || [];
  const mirrors = sig.mirrors || [];
  const hasStar = mirrors.length === 1;
  const list = hasStar ? mirrors[0] : orders;
  const hasInf = list.includes(Infinity);
  const f = (p) => orderText(p);

  if (hasInf) {
    if (!hasStar && list.length === 1) {
      return { badType: 'cusp', contractType: 'cusp', badOrders: [Infinity], tries: ['∞∞', '∞*', '∞×', '23∞'] };
    }
    if (!hasStar && list.length === 2) {
      const p = list.find((v) => v !== Infinity);
      const tries = p === 2 ? ['22∞', '23∞', '2∞∞', '22*∞'] : [`2${f(p)}∞`, `${f(p)}∞∞`, `${f(p)}*∞`];
      return { badType: 'cusp-cone', contractType: 'cusp', badOrders: list.slice(), tries };
    }
    if (hasStar && list.length === 1) {
      return { badType: 'cusp-corner', contractType: 'cusp', badOrders: [Infinity], tries: ['*∞∞', '2*∞', '22*∞', '*23∞'] };
    }
    const p = list.find((v) => v !== Infinity);
    const tries = p === 2 ? ['*22∞', '2*∞', '*23∞', '22*∞'] : [`*2${f(p)}∞`, `*${f(p)}∞∞`, `2*${f(p)}∞`];
    return { badType: 'cusp-corners', contractType: 'cusp', badOrders: list.slice(), tries };
  }
  if (!hasStar && list.length === 1) {
    const p = list[0];
    // (the first of them is its rosette: the same cone point on a cone that runs out for ever, where it is sound)
    return { badType: 'cone', contractType: 'cone', badOrders: [p], tries: [`${f(p)}•`, `${f(p)}${f(p)}`, `${f(p)}*`, `${f(p)}×`, `22${f(p)}`] };
  }
  if (!hasStar && list.length === 2) {
    const [p, q] = list;
    const hyp = Math.min(p, q) === 2 && Math.max(p, q) <= 6 ? `${f(p)}${f(q)}7` : `2${f(p)}${f(q)}`;
    const tries = [`${f(p)}${f(p)}`, `${f(q)}${f(q)}`, `2${f(p)}${f(q)}`, hyp].filter((v, i, a) => a.indexOf(v) === i);
    return { badType: 'cones', contractType: 'cones', badOrders: [p, q], tries };
  }
  if (hasStar && list.length === 1) {
    const p = list[0];
    return { badType: 'corner', contractType: 'corner', badOrders: [p], tries: [`*${f(p)}•`, `*${f(p)}${f(p)}`, `${f(p)}*`, `*22${f(p)}`] };
  }
  const [p, q] = list;
  const hyp = Math.min(p, q) === 2 && Math.max(p, q) <= 6 ? `*${f(p)}${f(q)}7` : `*2${f(p)}${f(q)}`;
  const tries = [`*${f(p)}${f(p)}`, `*${f(q)}${f(q)}`, `${f(p)}*${f(q)}`, `*2${f(p)}${f(q)}`, hyp].filter((v, i, a) => a.indexOf(v) === i);
  return { badType: 'corners', contractType: 'corners', badOrders: [p, q], tries };
}

/**
 * Exact rational classification of a parsed signature (or raw signature string).
 * Returns { kind, subtype, cost, chi, deficit, dimT, feats, ... } or { error }.
 */
export function classifySignature(sigOrText) {
  const sig = typeof sigOrText === 'string' ? parseSignature(sigOrText) : sigOrText;
  if (!sig || sig.error !== undefined) return { error: (sig && sig.error) || 'invalid signature' };

  const orders = sig.orders || [];
  const H = sig.handles || 0;
  const X = sig.cross || 0;
  const mirrors = sig.mirrors || [];
  const F = sig.funnels || 0;
  const hf = sig.halfFunnels || 0;
  const B = mirrors.length;
  const totalCorners = mirrors.reduce((s, c) => s + c.length, 0);
  const feats = orders.length + 2 * H + X + B + F;
  const [cn, cd] = costBig(sig);
  const cost = toPair([cn, cd]);
  const chi = toPair(fracBig(2n * cd - cn, cd));
  const deficit = toPair(fracBig(cn - 2n * cd, cd));
  const cmp2 = cn > 2n * cd ? 1 : cn < 2n * cd ? -1 : 0;

  // A rosette (n•, ∗n•): flat, and open: the plane runs off from its one point for ever. It is no closed surface, so
  // the cost that sorts the closed ones says nothing of it; what is given is the cost of what stands at the point.
  const ro = rosetteOf(sig);
  if (ro) {
    return {
      kind: 'E', subtype: 'rosette', key: ro.key, n: ro.n, mirror: ro.mirror,
      groupOrder: ro.mirror ? 2 * ro.n : ro.n, schoenflies: (ro.mirror ? 'D_' : 'C_') + ro.n,
      cost, chi, deficit, dimT: 0, feats: (ro.n > 1 || ro.mirror ? 1 : 0) + 1,
    };
  }

  // Half-funnels (*|*|*, *2|*|*, ...)
  if (hf > 0) {
    const chiTop = 2 - 2 * H - X - B - F;
    const dimT = Math.max(0, -3 * chiTop + 2 * orders.length + totalCorners + 2 * hf);
    return { kind: 'H', subtype: 'half-funnel', cost, chi, deficit, dimT, feats };
  }

  // Open funnels (F > 0)
  if (F > 0) {
    if (feats === 2 && !totalCorners && (F === 2 || B === 1 || X === 1)) {
      const elementary = F === 2 ? 'ff' : B === 1 ? 'f*' : 'fx';
      return { kind: 'H', subtype: 'cylinder', elementary, cost, chi, deficit, dimT: 1, feats };
    }
    const chiTop = 2 - 2 * H - X - B - F;
    const dimT = Math.max(0, -3 * chiTop + 2 * orders.length + totalCorners);
    const subtype = feats < 3 ? 'two-border' : X > 0 ? 'cross' : 'standard';
    return { kind: 'H', subtype, cost, chi, deficit, dimT, feats };
  }

  // Hyperbolic (exact cost > 2, χ < 0)
  if (cmp2 > 0) {
    const chiTop = 2 - 2 * H - X - B;
    const dimT = Math.max(0, -3 * chiTop + 2 * orders.length + totalCorners);
    let subtype;
    if (feats >= 3) {
      subtype = X > 0 ? 'cross' : 'standard';
    } else if (B === 1 && orders.length === 0 && X === 0) {
      subtype = 'poly';
    } else if (B === 1 && orders.length === 1 && X === 0) {
      subtype = 'cone-crown';
    } else {
      subtype = 'two-border';
    }
    return { kind: 'H', subtype, cost, chi, deficit, dimT, feats };
  }

  // Euclidean (exact cost === 2, χ === 0)
  if (cmp2 === 0) {
    const fz = friezeOfParsed(sig);
    if (fz) {
      return { kind: 'E', subtype: 'frieze', key: fz, iuc: FRIEZE_INFO[fz].iuc, step: FRIEZE_INFO[fz].step, cost, chi, deficit, dimT: 0, feats };
    }
    const wp = wallpaperOf(sig);
    if (wp) {
      const info = WALLPAPER_INFO[wp];
      return { kind: 'E', subtype: wp === '2222' ? 'flat2222' : 'wallpaper', key: wp, iuc: info.iuc, cost, chi, deficit, dimT: info.dimT, feats };
    }
  }

  // Spherical (cost < 2, good) or Bad (cost < 2, non-geometric)
  const sp = sphereInfoOf(sig);
  if (sp) {
    return { kind: 'S', ...sp, cost, chi, deficit, dimT: 0, feats };
  }
  const bd = badInfoOf(sig);
  return { kind: 'B', subtype: 'bad', badType: bd.badType, tries: bd.tries, cost, chi, deficit, dimT: 0, feats };
}

// ---- Strict-superset parser

const SEP_RE = /[\s,;·.]/;

/**
 * Parse one contiguous order zone (digits, ∞, parenthesized orders, separators, and \0 markers from extracted o/x/f).
 * Returns { orders: number[] } or { error: string }.
 */
function parseOrderZone(zone) {
  // 1. Validate & extract parenthesized orders (N) or (∞) into a placeholder queue.
  const parenVals = [];
  let flat = '';
  let i = 0;
  while (i < zone.length) {
    const ch = zone[i];
    if (ch === ')') return { error: 'unmatched closing parenthesis )' };
    if (ch === '(') {
      const close = zone.indexOf(')', i + 1);
      if (close < 0) return { error: 'unclosed parenthesis: write e.g. (12)' };
      const inner = zone.slice(i + 1, close).replace(/\0/g, '').trim();
      if (inner.includes('(')) return { error: 'nested parentheses are not allowed' };
      if (!inner) return { error: 'empty parentheses (): write an order 2 to ' + MAX_ORDER + ' inside' };
      if (inner === '∞') {
        parenVals.push(Infinity);
      } else if (/^\d+$/.test(inner)) {
        const n = Number(inner);
        if (n < 2) return { error: `orders must be 2 to ${MAX_ORDER}, or ∞ (got ${inner})` };
        if (n > MAX_ORDER) return { error: `orders up to ${MAX_ORDER} at most on this page (got ${inner})` };
        parenVals.push(n);
      } else {
        return { error: `inside parentheses write an order 2 to ${MAX_ORDER} or ∞ (got (${inner}))` };
      }
      flat += 'P';
      i = close + 1;
    } else {
      flat += ch;
      i++;
    }
  }

  // 2. Per-zone intra-digit separator detection:
  //    Separated mode triggers ONLY if this zone contains:
  //      - two digit runs separated by whitespace/punctuation (e.g. "2,3,13", "2 3 30", "12 3 2 2"), OR
  //      - explicit punctuation (, ; · .) between a digit and ∞ or (...) (e.g. "13,∞", "13.i"), OR
  //      - a single URL-token multi-digit order ".12" (e.g. "o.12", "3*.12", ".12").
  const trimmed = flat.replace(/^[\s\0]+|[\s\0]+$/g, '');
  const isSep = /\d[\s,;·.]+\d/.test(flat)
    || /\d[,;·.]+(?:∞|P)|(?:∞|P)[,;·.]+\d/.test(flat)
    || /^\.\d+$/.test(trimmed);

  const orders = [];
  let pIdx = 0;
  i = 0;
  while (i < flat.length) {
    const ch = flat[i];
    if (ch === '\0' || SEP_RE.test(ch)) { i++; continue; }
    if (ch === 'P') { orders.push(parenVals[pIdx++]); i++; continue; }
    if (ch === '∞') { orders.push(Infinity); i++; continue; }
    if (ch >= '0' && ch <= '9') {
      if (isSep) {
        let j = i;
        while (j < flat.length && flat[j] >= '0' && flat[j] <= '9') j++;
        const run = flat.slice(i, j);
        const n = Number(run);
        if (n < 2) return { error: `orders must be 2 to ${MAX_ORDER}, or ∞ (got ${run})` };
        if (n > MAX_ORDER) return { error: `orders up to ${MAX_ORDER} at most on this page (got ${run})` };
        orders.push(n);
        i = j;
      } else {
        if (ch === '0' || ch === '1') {
          let j = i;
          while (j < flat.length && flat[j] >= '0' && flat[j] <= '9') j++;
          const run = flat.slice(i, j);
          if (ch === '1' && run.length >= 2) {
            return { error: `for orders 10 or more, use parentheses or commas: e.g. (${run.slice(0, 2)}) or separate orders with commas` };
          }
          return { error: `orders must be 2 to ${MAX_ORDER}, or ∞ (use o for a handle, and parentheses or commas for orders 10 or more)` };
        }
        orders.push(Number(ch));
        i++;
      }
      continue;
    }
    return { error: `unexpected character "${ch}"` };
  }
  return { orders };
}

/**
 * Normalize raw orbifold text without stripping separators or corrupting multi-digit integers.
 * Order of replacements matters: infinity/inf BEFORE f; standalone 0 -> o NEVER touching 10/20/30/(0).
 */
function normalizeText(text) {
  let s = String(text ?? '').trim();
  // Mirror star glyphs -> * (and letter s/S as a phone-friendly mirror shortcut: 33s -> 33*, 22si -> 22*∞)
  s = s.replace(/[∗＊⋆✱⁎sS]/g, '*');
  // Crosscap glyphs -> x
  s = s.replace(/[×✕✖X]/g, 'x');
  // Handle glyphs -> o
  s = s.replace(/[○◦∘◯O]/g, 'o');
  // Standalone 0 -> o (never adjacent to another digit, parentheses, or numeric list punctuation like 2,3,0)
  s = s.replace(/(?<![\d(,;·.])0(?![\d),;·.])/g, 'o');
  // Infinity words MUST precede funnel f
  s = s.replace(/infinity|inf/gi, '∞');
  s = s.replace(/[iI]/g, '∞');
  // Open funnel F -> f
  s = s.replace(/F/g, 'f');
  // Spacesheep-safe URL half-funnel separator '_' immediately before '*' (inside mirror section)
  const firstStar = s.indexOf('*');
  if (firstStar >= 0) {
    s = s.slice(0, firstStar) + s.slice(firstStar).replace(/_(?=\*)/g, '|');
  }
  return s;
}

/**
 * Read a Conway 2-orbifold signature (strict superset across all 103 famous orbifolds and all sibling tools).
 * Returns Contract A object:
 *   - Existing orientable hyperbolic & 2222: { orders, handles, mirrors } (+ funnels only when > 0)
 *   - Extended fields omitted when 0/absent: cross, halfFunnels, kind ('S'|'E'|'B'), frieze, trivial, bad
 * Or { error } for invalid syntax / impossible 1-funnel / over-limit signatures.
 */
export function parseSignature(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return { error: '' };
  if (raw.length > MAX_INPUT_LEN) {
    return { error: `signature too long (${raw.length} chars; ${MAX_INPUT_LEN} at most)` };
  }
  if (raw === '1') return { orders: [], handles: 0, mirrors: [], kind: 'S', trivial: true };

  const norm = normalizeText(raw);

  // A rosette: what stands at its point, and then a dot or a bullet at the very end (5. *5. . *. (12). and .12.)
  const rosette = parseRosette(norm);
  if (rosette) return rosette;

  if (/^\*\s*2\s*3\s*8\s*c$/i.test(norm)) {
    return { orders: [], handles: 0, mirrors: [[2, 3, 8]], colorSym: 'star238c' };
  }

  // Reject any unexpected characters early (including '-', '!', letters other than o/x/f, stray '_', etc.)
  const badChar = norm.match(/[^0-9oxf*|∞()\s,;·.]/);
  // (the dot is a sign, where it ends a rosette: the field makes one of a full stop as it is typed, also on the way to 2.3.13)
  if (badChar && /[•∙●]/.test(badChar[0])) {
    const big = /^(\*?)\s*([1-9]\d)\s*[•∙●]$/.exec(norm);
    return { error: big ? `for orders 10 or more, use parentheses: ${big[1] ? '∗' : ''}(${big[2]})•` : 'a dot ends a rosette (5•, ∗5•) or parts two orders (2.3.13)' };
  }
  if (badChar) {
    return {
      error: `unexpected character "${badChar[0]}": type handles (o), cone orders (2 to ${MAX_ORDER}, or ∞ / i), funnels (f), mirrors (* or s), half-funnels (|), crosscaps (x), and a dot at the end for a rosette (5.)`,
    };
  }

  // Validate parentheses are balanced and never contain structural tokens o, x, f, *, |
  let depth = 0;
  for (let i = 0; i < norm.length; i++) {
    const ch = norm[i];
    if (ch === '(') {
      if (depth > 0) return { error: 'nested parentheses are not allowed' };
      depth = 1;
    } else if (ch === ')') {
      if (depth === 0) return { error: 'unmatched closing parenthesis )' };
      depth = 0;
    } else if (depth > 0 && /[oxf*|]/.test(ch)) {
      return { error: `inside parentheses write only an order 2 to ${MAX_ORDER} or ∞` };
    }
  }
  if (depth > 0) return { error: 'unclosed parenthesis: write e.g. (12)' };

  const starIdx = norm.indexOf('*');
  const headRaw = starIdx < 0 ? norm : norm.slice(0, starIdx);
  const mirrorRaw = starIdx < 0 ? '' : norm.slice(starIdx);

  // Funnels must appear before the first * (preserving funnels.test.js '23*f' check)
  if (mirrorRaw.includes('f')) {
    return { error: 'write a funnel (f) before the first *: 23f*, not 23*f (after a * stand the corners of that mirror)' };
  }
  // Half-funnels (|) only appear inside the mirror section
  if (headRaw.includes('|')) {
    return { error: 'write a half-funnel (|) between mirrors (*): *|*|*' };
  }

  // Allow o and x anywhere; count them and replace with \0 markers so adjacent digits never fuse
  let handles = 0;
  let cross = 0;
  let funnels = 0;
  const stripOXF = (str, allowF) => str.replace(allowF ? /[oxf]/g : /[ox]/g, (ch) => {
    if (ch === 'o') handles++;
    else if (ch === 'x') cross++;
    else funnels++;
    return '\0';
  });

  const headClean = stripOXF(headRaw, true);
  const mirrorClean = stripOXF(mirrorRaw, false);

  const headParsed = parseOrderZone(headClean);
  if (headParsed.error) return headParsed;
  const orders = headParsed.orders;

  // Parse mirrors and optional half-funnels (|)
  const mirrors = [];
  let halfFunnels = 0;
  let halfChain = null;
  if (mirrorClean) {
    // mirrorClean starts with '*'; split into segments starting after each '*'
    const segs = mirrorClean.slice(1).split('*');
    let chain = null; // { corners: number[], count: number }
    for (let s = 0; s < segs.length; s++) {
      const seg = segs[s];
      const barCount = (seg.match(/\|/g) || []).length;
      if (barCount > 1) return { error: 'empty segment between half-funnels (|): write *|*|*' };
      const hasBar = barCount === 1;
      let zonePart = seg;
      if (hasBar) {
        const barIdx = seg.indexOf('|');
        const afterBar = seg.slice(barIdx + 1).replace(/[\s\0]/g, '');
        if (afterBar.length > 0) {
          return { error: 'write a mirror (*) after each half-funnel (|): e.g. *|*|* or *2|*3' };
        }
        if (s === segs.length - 1) {
          return { error: 'incomplete half-funnel (|): write a mirror (*) after it, e.g. *|*|*' };
        }
        zonePart = seg.slice(0, barIdx);
      }
      const zp = parseOrderZone(zonePart);
      if (zp.error) return zp;
      if (chain) {
        chain.corners.push(...zp.orders);
        chain.count++;
        if (!hasBar) {
          if (chain.corners.length > MAX_CORNERS) return { error: `${MAX_CORNERS} corners at most on a mirror on this page` };
          halfChain = chain.corners;
          halfFunnels = chain.count;
          chain = null;
        }
      } else if (hasBar) {
        if (halfChain) return { error: 'one half-funnel boundary at most on this page' };
        chain = { corners: zp.orders.slice(), count: 1 };
      } else {
        if (zp.orders.length > MAX_CORNERS) return { error: `${MAX_CORNERS} corners at most on a mirror on this page` };
        mirrors.push(zp.orders);
      }
    }
    if (halfChain) mirrors.unshift(halfChain);
    if (halfFunnels > MAX_CORNERS) return { error: `${MAX_CORNERS} half-funnels at most on this page` };
  }

  // Empty after stripping separators (e.g. just "," or ".")
  if (!handles && !cross && !funnels && !orders.length && !mirrors.length && !halfFunnels) {
    return { error: 'enter an orbifold signature such as 2345, o33, *532, 2,3,13 or *|*|*' };
  }

  const feats = orders.length + 2 * handles + cross + mirrors.length + funnels;
  if (orders.length > MAX_CONES || feats > MAX_FEATURES) {
    return { error: `${MAX_FEATURES} features at most on this page (a cone point is one, a mirror one, a crosscap one, a funnel one, a handle two)` };
  }

  const draft = { orders, handles, mirrors };
  if (funnels) draft.funnels = funnels;
  if (cross) draft.cross = cross;
  if (halfFunnels) draft.halfFunnels = halfFunnels;

  const [cn, cd] = costBig(draft);
  const totalCorners = mirrors.reduce((sum, cs) => sum + cs.length, 0);
  if (totalCorners > MAX_TOTAL_CORNERS) {
    return { error: `${MAX_TOTAL_CORNERS} corners at most across all mirrors on this page` };
  }

  // Validate half-funnels: must have exact cost > 2 and >= 3 boundary pieces/cones
  if (halfFunnels > 0) {
    // (the page's surface with half-funnels is a polygon of mirrors and half waists, tree.js: with a cone point beside it nothing
    //  could be built, and a handle, a crosscap, a funnel or a second mirror was left out without a word)
    if (orders.length || handles || cross || funnels || mirrors.length > 1) return { error: 'a mirror with half-funnels (|) stands alone on this page: try *|*|* or *3|*' };
    if (cn <= 2n * cd || halfFunnels + totalCorners < 3) {
      return { error: `${sigTextOf(draft)} has too few half-funnels or corners (cost must exceed $2): try *|*|* or *3|*` };
    }
  }

  // Validate open funnels: reject impossible 1-funnel surfaces with no closed geodesic (f, 2f, 3f, ∞f)
  if (funnels > 0) {
    const hasSecondBoundary = funnels >= 2 || mirrors.length >= 1 || cross >= 1 || handles >= 1;
    if (feats < 3 && !hasSecondBoundary) {
      return {
        error: `Three features at least for a single funnel without another boundary (no closed geodesic exists on ${sigTextOf(draft)}): try 22f, 2ff, ff, f* or of`,
      };
    }
  }

  const cl = classifySignature(draft);

  // Contract A return shape:
  // - Existing orientable hyperbolic & 2222: { orders, handles, mirrors } (+ funnels if > 0)
  // - Extended fields ONLY when present / non-default
  const out = { orders, handles, mirrors };
  if (funnels) out.funnels = funnels;
  if (cross) out.cross = cross;
  if (halfFunnels) out.halfFunnels = halfFunnels;

  if (cl.kind === 'E') {
    if (cl.subtype === 'frieze') {
      out.kind = 'E';
      out.frieze = cl.key;
    } else if (cl.subtype !== 'flat2222') {
      out.kind = 'E';
    }
  } else if (cl.kind === 'S') {
    out.kind = 'S';
    if (cl.subtype === 'trivial') out.trivial = true;
  } else if (cl.kind === 'B') {
    const bd = badInfoOf(draft);
    out.kind = 'B';
    out.bad = { type: bd.contractType, orders: bd.badOrders };
  }

  return out;
}

/**
 * Identify one of the seven Euclidean friezes from raw text OR a parsed signature object.
 * Returns one of 'ii' | 'ix' | 'i*' | '*ii' | '22i' | '2*i' | '*22i', or null.
 */
export function friezeOf(input) {
  if (!input) return null;
  if (typeof input === 'object') return friezeOfParsed(input);
  const r = parseSignature(input);
  if (r.error !== undefined) return null;
  return r.frieze || null;
}
