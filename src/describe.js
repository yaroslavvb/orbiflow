// describe.js — Short plain-language topological & geometric descriptions derived purely from an orbifold signature.

import { classifySignature, orderText, rosetteOf } from './signature.js';

const WORDS = [
  'no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty',
  'twenty-one', 'twenty-two', 'twenty-three', 'twenty-four',
];
const word = (n) => (Number.isInteger(n) && n >= 0 && n < WORDS.length ? WORDS[n] : String(n));
const ord = (p) => (p === Infinity ? '∞' : String(p));
/** a, b and c */
const list = (xs) => (xs.length <= 1 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]);
/** a mirror, two mirrors; an open funnel */
const some = (n, one) => (n === 1 ? (/^[aeiou]/.test(one) ? 'an ' : 'a ') + one : word(n) + ' ' + one + 's');
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const TURNS = { 2: 'a half turn', 3: 'a third of a turn', 4: 'a quarter turn', 5: 'a fifth of a turn', 6: 'a sixth of a turn', 7: 'a seventh of a turn', 8: 'an eighth of a turn', 9: 'a ninth of a turn' };
/** a fifth of a turn; 1/12 of a turn */
const turnText = (n) => TURNS[n] || `1/${n} of a turn`;

/** What a signature holds, counted. */
function partsOf(sig) {
  const orders = sig.orders || [];
  const H = sig.handles || 0;
  const X = sig.cross || 0;
  const mirrors = sig.mirrors || [];
  const F = sig.funnels || 0;
  const hf = sig.halfFunnels || 0;
  const cones = orders.filter((p) => p !== Infinity);
  const cusps = orders.length - cones.length;
  const crowns = mirrors.filter((c) => c.length);
  const plain = mirrors.length - crowns.length;
  return { orders, cones, cusps, H, X, mirrors, crowns, plain, F, hf, feats: orders.length + 2 * H + X + mirrors.length + F };
}

/** One part in n of the sphere, in words where there is a common word. */
const partOfSphere = (n) => ({ 2: 'half', 4: 'a quarter', 6: 'a sixth', 8: 'an eighth', 10: 'a tenth', 12: 'a twelfth' }[n] || `one part in ${n}`);
function conesText(cones) {
  if (!cones.length) return '';
  if (cones.every((p) => p === cones[0])) return cones.length === 1 ? `a cone point of order ${cones[0]}` : `${word(cones.length)} cone points of order ${cones[0]}`;
  return `cone points of orders ${list(cones.map(String))}`;
}
function cornersText(cs) {
  if (cs.length === 1) return cs[0] === Infinity ? 'one corner, at infinity' : `a corner of order ${cs[0]}`;
  if (cs.every((p) => p === cs[0])) return cs[0] === Infinity ? `${word(cs.length)} corners at infinity` : `${word(cs.length)} corners of order ${cs[0]}`;
  return `corners of orders ${list(cs.map(ord))}`;
}

/** Frieze descriptions (infinite open ends, not hyperbolic cusps). */
const FRIEZE_NAME = {
  ii: 'A cylinder that runs out for ever both ways. There is nothing on it: no cone point and no mirror.',
  ix: 'A Möbius band that runs out for ever. There is nothing on it: no cone point and no mirror.',
  'i*': 'A cylinder that runs out for ever one way. At its other end its edge is a mirror.',
  '*ii': 'A strip that runs out for ever both ways. Its two edges are mirrors.',
  '22i': 'A cylinder that runs out for ever one way. Its other end is closed, with two cone points of order 2 on it.',
  '2*i': 'A strip that runs out for ever one way. Its near end is folded shut about a cone point of order 2, and its edge is one mirror.',
  '*22i': 'A strip that runs out for ever one way. Its three edges are mirrors, which meet at two corners of order 2.',
};

/**
 * The surface in a sentence or two: the surface underneath (a sphere, a disc, a torus with a hole, a real projective
 * plane, a Klein bottle, a Möbius band, ...), what lies on it, and what its edges are.
 */
export function nameOf(sig) {
  if (sig && sig.frieze && FRIEZE_NAME[sig.frieze]) return FRIEZE_NAME[sig.frieze];
  const ro = rosetteOf(sig);
  if (ro) {
    // (two sentences each: the card's head is the first, and the line under the pictures has room for both)
    if (ro.mirror) return ro.n >= 2
      ? `A wedge that runs out for ever. Its two edges are mirrors, which meet at a corner of order ${ro.n}.`
      : 'A half-plane. Its edge is a mirror.';
    return ro.n >= 2
      ? `A cone that runs out for ever. It is the plane rolled up about a cone point of order ${ro.n}.`
      : 'The whole plane. There is nothing on it: no cone point and no mirror.';
  }
  const p = partsOf(sig);
  const b = p.mirrors.length + p.F;
  if (sig.trivial || (!p.H && !p.X && !p.orders.length && !b && !p.hf)) {
    return 'A bare sphere with no cone points or mirrors.';
  }

  // Half-funnel reflection polygons (*|*|*, *2|*|*, ...)
  if (p.hf > 0) {
    const on = [conesText(p.cones), p.cusps ? some(p.cusps, 'cusp') : ''].filter(Boolean);
    const cs = (p.mirrors[0] || []);
    const cornerClause = cs.length ? ` (with ${cornersText(cs)})` : '';
    const wallPhrase = `${word(p.hf)} mirror walls${cornerClause} and ${word(p.hf)} open half-funnels`;
    if (p.H === 0 && p.X === 0 && p.mirrors.length === 1 && p.F === 0) {
      if (!on.length) return `A disc whose boundary alternates ${wallPhrase}.`;
      return `A disc with ${list(on)}. Its boundary alternates ${wallPhrase}.`;
    }
    const base = p.X > 0
      ? `non-orientable surface of genus ${2 * p.H + p.X}`
      : p.H === 0 ? 'sphere' : p.H === 1 ? 'torus' : `surface of genus ${p.H}`;
    return `A ${base}${on.length ? ' with ' + list(on) : ''}. Its boundary includes ${wallPhrase}.`;
  }

  // Non-orientable surfaces (crosscaps ×, optionally combined with handles o)
  if (p.X > 0) {
    const k = 2 * p.H + p.X;
    let base, withHoles = false;
    if (k === 1) {
      if (b === 0) base = 'real projective plane';
      else if (b === 1) base = 'Möbius band';
      else { base = 'real projective plane'; withHoles = true; }
    } else if (k === 2 && b === 0) {
      base = 'Klein bottle';
    } else {
      base = `non-orientable surface of genus ${k}`;
      withHoles = b > 0;
    }
    const holes = b === 1 ? 'a hole' : word(b) + ' holes';
    const on = [withHoles ? holes : '', conesText(p.cones), p.cusps ? some(p.cusps, 'cusp') : ''].filter(Boolean);
    const closed = !on.length && b === 0 && k >= 3 ? 'closed ' : '';
    const mixNote = p.H > 0 ? ` (${some(p.H, 'handle')} and ${some(p.X, 'crosscap')})` : '';
    let text = `A ${closed}${base}${on.length ? ' with ' + list(on) : ''}${mixNote}.`;
    if (b) {
      const edges = [p.F ? some(p.F, 'open funnel') : '', p.plain ? some(p.plain, 'mirror') : '', ...p.crowns.map((cs) => 'a mirror with ' + cornersText(cs))].filter(Boolean);
      text += ` ${b === 1 ? 'Its edge is' : 'Its edges are'} ${list(edges)}.`;
      if (p.F) text += ` ${p.F === 1 ? 'The funnel is an end that flares' : 'A funnel is an end that flares'} out to infinity.`;
      if (p.crowns.length) text += ' A mirror with corners is a crown.';
    }
    return text;
  }

  // Orientable surfaces (exact original phrasing preserved for all existing surfaces)
  const holes = b === 1 ? 'a hole' : word(b) + ' holes';
  let base, withHoles;
  if (p.H === 0) { base = b === 0 ? 'sphere' : b === 1 ? 'disc' : b === 2 ? 'annulus' : 'sphere'; withHoles = b > 2; }
  else { base = p.H === 1 ? 'torus' : `surface of genus ${p.H}`; withHoles = b > 0; }
  const on = [withHoles ? holes : '', conesText(p.cones), p.cusps ? some(p.cusps, 'cusp') : ''].filter(Boolean);
  // Spherical kaleidoscope fundamental domain (disc that is 1/groupOrder of the sphere).
  if (base === 'disc' && !on.length && p.mirrors.length === 1 && !p.F) {
    const cl = classifySignature(sig);
    if (cl.kind === 'S' && cl.groupOrder >= 2) base = `disc: ${partOfSphere(cl.groupOrder)} of the sphere`;
  }
  let text = `${/^[aeiou]/.test(base) ? 'An' : 'A'} ${!on.length && p.H > 1 ? 'closed ' : ''}${base}${on.length ? ' with ' + list(on) : ''}.`;
  if (b) {
    const edges = [p.F ? some(p.F, 'open funnel') : '', p.plain ? some(p.plain, 'mirror') : '', ...p.crowns.map((cs) => 'a mirror with ' + cornersText(cs))].filter(Boolean);
    text += ` ${b === 1 ? 'Its edge is' : 'Its edges are'} ${list(edges)}.`;
    if (p.F) text += ` ${p.F === 1 ? 'The funnel is an end that flares' : 'A funnel is an end that flares'} out to infinity.`;
    if (p.crowns.length && p.feats >= 3) text += ' A mirror with corners is a crown.';
  }
  return text;
}

const frac =([n, d]) => (d === 1 ? String(n) : `${n}/${d}`);

/** Spherical, flat, hyperbolic or non-geometric, and the exact Euler characteristic. (No area.) */
export function geometryOf(sig) {
  const p = partsOf(sig);
  const cl = classifySignature(sig);
  if (cl.kind === 'E') {
    if (cl.subtype === 'rosette') {
      const n = cl.n, open = 'Flat, and open: it runs out to infinity, and nothing in it repeats.';
      if (!cl.mirror) return n >= 2
        ? `${open} Its pattern is a rosette: a figure that ${turnText(n)} about one point brings back (the cyclic group of order ${n}).`
        : 'Flat, and open: the whole Euclidean plane. Its pattern is a picture with no symmetry at all.';
      return n >= 2
        ? `${open} Its pattern is a rosette: a figure with ${word(n)} mirrors through one point (the dihedral group of order ${2 * n}).`
        : `${open} Its pattern has one mirror line and no other symmetry.`;
    }
    if (cl.subtype === 'flat2222') return 'Flat: Euler characteristic 0. Its pattern fills the plane.';
    if (cl.subtype === 'frieze') return `Flat: Euler characteristic 0. Its pattern is a frieze (${cl.iuc}), a repeating strip along one direction.`;
    return `Flat: Euler characteristic 0. Its pattern fills the plane as the wallpaper group ${cl.iuc}.`;
  }
  if (cl.kind === 'S') {
    return `Spherical: Euler characteristic ${frac(cl.chi)} (symmetry group of order ${cl.groupOrder}).`;
  }
  if (cl.kind === 'B') {
    return `Non-geometric (Thurston bad orbifold): Euler characteristic ${frac(cl.chi)}, cost under $2. No constant-curvature tiling exists on the sphere, plane or hyperbolic plane.`;
  }
  // Hyperbolic ('H')
  if (p.hf > 0) {
    return `Hyperbolic: Euler characteristic −${frac(cl.deficit)}; its mirrors run out into ${some(p.hf, 'open half-funnel')}.`;
  }
  if (p.F > 0) {
    if (cl.subtype === 'cylinder') {
      return p.F === 2
        ? 'Hyperbolic: Euler characteristic 0; beyond their cuffs two funnels widen for ever.'
        : 'Hyperbolic: Euler characteristic 0; beyond its cuff the funnel widens for ever.';
    }
    return `Hyperbolic: beyond ${p.F === 1 ? 'its cuff the funnel' : 'their cuffs the funnels'} widen${p.F === 1 ? 's' : ''} for ever.`;
  }
  return `Hyperbolic: Euler characteristic −${frac(cl.deficit)}.`;
}

/**
 * How it comes apart: how many cuts, how many pairs of pants, and how many numbers its shape is (the Lengths and
 * Twists on the cards). { cuts, pants, numbers, held, text }.
 */
export function partingOf(sig) {
  const p = partsOf(sig);
  const cl = classifySignature(sig);

  if (cl.kind === 'S') {
    return { cuts: 0, pants: 0, numbers: 0, held: 0, text: 'Spherical orbifolds are rigid: no number changes its shape.' };
  }
  if (cl.kind === 'B') {
    return { cuts: 0, pants: 0, numbers: 0, held: 0, text: 'No geometric metric exists on this orbifold, so there are no Fenchel–Nielsen coordinates.' };
  }
  if (cl.kind === 'E') {
    if (cl.subtype === 'rosette') {
      return { cuts: 0, pants: 0, numbers: 0, held: 0, text: 'It is rigid: no number changes its shape or its size.' };
    }
    if (cl.subtype === 'frieze') {
      return { cuts: 0, pants: 0, numbers: 0, held: 0, text: 'A frieze has one repeating period (its scale) and no shape parameter to vary.' };
    }
    if (cl.subtype === 'wallpaper') {
      if (cl.dimT === 2) {
        return { cuts: 0, pants: 0, numbers: 2, held: 0, text: 'Up to scale, its shape is two numbers: a Length and a Twist for the waist of the handle.' };
      }
      if (cl.dimT === 1) {
        return { cuts: 0, pants: 0, numbers: 1, held: 0, text: 'Up to scale, its shape is one number: a single aspect-ratio Length.' };
      }
      return { cuts: 0, pants: 0, numbers: 0, held: 0, text: 'It is rigid up to scale: no number changes its shape.' };
    }
    // flat2222 falls through to standard 4-cone parting below (exact existing behavior)
  }

  // Hyperbolic special subtypes
  if (cl.kind === 'H') {
    if (cl.subtype === 'cylinder') {
      return { cuts: 0, pants: 0, numbers: 1, held: 0, text: 'There is nothing to cut: its shape is one number, the Length of its closed waist geodesic.' };
    }
    if (cl.subtype === 'half-funnel') {
      const totalCorners = p.mirrors.reduce((s, c) => s + c.length, 0);
      const arcs = Math.max(0, p.hf + totalCorners - 3);
      const numbers = cl.dimT;
      if (p.hf === 3 && totalCorners === 0 && p.orders.length === 0 && p.H === 0 && p.X === 0 && p.mirrors.length === 1 && p.F === 0) {
        return {
          cuts: 0, pants: 1, numbers: 3, held: 0,
          text: 'Its three mirror walls and three half-funnels make a single right-angled hexagon. Its shape is three numbers: a Length for each open half-funnel.',
        };
      }
      const parts = [
        `a Length for each of the ${word(p.hf)} open half-funnels`,
        arcs ? `a Length for ${arcs === 1 ? 'the internal mirror arc' : `each of the ${word(arcs)} internal mirror arcs`}` : '',
      ].filter(Boolean);
      return {
        cuts: arcs, pants: Math.max(1, p.hf + totalCorners - 2), numbers, held: 0,
        text: `Its shape is ${word(numbers)} number${numbers === 1 ? '' : 's'}: ${list(parts)}.`,
      };
    }
    if (cl.subtype === 'poly') {
      const m = p.mirrors[0].length, arcs = Math.max(0, m - 3);
      if (arcs === 0) {
        return { cuts: 0, pants: 1, numbers: 0, held: 0, text: 'A reflective triangle has no internal arcs to cut. It is rigid: no number changes its shape.' };
      }
      return {
        cuts: arcs, pants: m - 2, numbers: arcs, held: 0,
        text: `${cap(word(arcs))} mirror-to-mirror arc${arcs === 1 ? ' parts' : 's part'} it into ${word(m - 2)} right-angled pieces. Its shape is ${word(arcs)} number${arcs === 1 ? '' : 's'}: a Length for ${arcs === 1 ? 'the arc' : 'each arc'}.`,
      };
    }
    if (cl.subtype === 'cone-crown') {
      const m = p.mirrors[0].length, arcs = Math.max(0, m - 1);
      if (arcs === 0) {
        return { cuts: 0, pants: 1, numbers: 0, held: 0, text: 'A single cone point and a one-corner mirror leave nothing to cut. It is rigid: no number changes its shape.' };
      }
      return {
        cuts: arcs, pants: m, numbers: arcs, held: 0,
        text: `${cap(word(arcs))} mirror-to-mirror arc${arcs === 1 ? ' parts' : 's part'} its collar. Its shape is ${word(arcs)} number${arcs === 1 ? '' : 's'}: a Length for ${arcs === 1 ? 'the arc' : 'each arc'}.`,
      };
    }
    if (cl.subtype === 'two-border') {
      const numbers = cl.dimT;
      if (p.crowns.length === 2) {
        const arcs = p.crowns.reduce((s, cs) => s + cs.length - 1, 0);
        const desc = arcs
          ? `a Length and a Twist for the neck, and a Length for ${arcs === 1 ? 'the collar arc' : `each of the ${word(arcs)} collar arcs`}`
          : 'a Length and a Twist for the neck between the two crowns';
        return { cuts: arcs, pants: 2 + arcs, numbers, held: 0, text: `Its shape is ${word(numbers)} number${numbers === 1 ? '' : 's'}: ${desc}.` };
      }
      const arcs = p.crowns.reduce((s, cs) => s + cs.length - 1, 0);
      const borderKind = p.F ? 'the cuff of the funnel' : p.X ? 'the crosscap' : 'the mirror';
      const desc = arcs
        ? `a Length for ${borderKind}, and a Length for ${arcs === 1 ? 'the collar arc' : `each of the ${word(arcs)} collar arcs`}`
        : `a Length for ${borderKind}`;
      return { cuts: arcs, pants: 1 + arcs, numbers, held: 0, text: `Its shape is ${word(numbers)} number${numbers === 1 ? '' : 's'}: ${desc}.` };
    }
  }

  // Standard >= 3 features (hyperbolic orientable, hyperbolic with crosscaps, and flat 2222)
  const cuts = Math.max(0, p.feats - 3), pants = Math.max(1, p.feats - 2), K = p.crowns.length;
  const numbers = 2 * cuts + 2 * p.H + 2 * K + p.plain + p.F + p.X;
  const held = p.crowns.reduce((s, cs) => s + cs.length - 1, 0);
  const both = [
    cuts ? (cuts === 1 ? 'the cut' : 'each cut') : '',
    p.H ? (p.H === 1 ? 'the waist of the handle' : 'the waist of each handle') : '',
    K ? (K === 1 ? 'the neck of the crown' : 'the neck of each crown') : '',
  ].filter(Boolean);
  const one = [
    p.plain ? (p.plain === 1 ? 'the mirror' : 'each mirror') : '',
    p.F ? (p.F === 1 ? 'the cuff of the funnel' : 'the cuff of each funnel') : '',
    p.X ? (p.X === 1 ? 'the crosscap' : 'each crosscap') : '',
  ].filter(Boolean);
  const what = [both.length ? 'a Length and a Twist for ' + list(both) : '', one.length ? 'a Length for ' + list(one) : ''].filter(Boolean).join(', and ');
  let text = cuts
    ? `${cap(word(cuts))} cut${cuts === 1 ? ' parts' : 's part'} it into ${word(pants)} pairs of pants.`
    : 'Its three features make a single pair of pants: there is nothing to cut.';
  text += numbers
    ? ` Its shape is ${word(numbers)} number${numbers === 1 ? '' : 's'}: ${what}.`
    : ' It is rigid: no number changes its shape.';
  if (held) text += ` (The arc${held === 1 ? '' : 's'} between a crown's corners ${held === 1 ? 'is one more, which' : `are ${word(held)} more, which`} this page holds still.)`;
  return { cuts, pants, numbers, held, text };
}

/** Order-canonical key for KNOWN lookup. */
function keyOf(p) {
  if (!p.H && !p.X && !p.orders.length && !p.mirrors.length && !p.F && !p.hf) return '1';
  const up = (a, b) => (a === b ? 0 : a === Infinity ? 1 : b === Infinity ? -1 : a - b);
  const dihedralMin = (cs) => {
    if (cs.length <= 1) return cs;
    let best = cs;
    const cmp = (a, b) => {
      for (let i = 0; i < a.length; i++) { const d = up(a[i], b[i]); if (d !== 0) return d; }
      return 0;
    };
    for (const seq of [cs, cs.slice().reverse()]) {
      for (let r = 0; r < seq.length; r++) {
        const rot = seq.slice(r).concat(seq.slice(0, r));
        if (cmp(rot, best) < 0) best = rot;
      }
    }
    return best;
  };
  const ms = p.hf > 0
    ? '*' + (p.mirrors[0] || []).slice().sort(up).map(orderText).join('') + '|*'.repeat(p.hf - 1)
    : p.mirrors.map((cs) => '*' + dihedralMin(cs).map(orderText).join('')).join('');
  return 'o'.repeat(p.H) + p.orders.slice().sort(up).map(orderText).join('') + 'f'.repeat(p.F) + ms + '×'.repeat(p.X);
}
/**
 * The same key for a signature as parseSignature and sigOf give it: one surface, however it is written (cards.js).
 * A rosette's ends in its dot (5•, ∗5•, •), so that it is never taken for the sphere's 55 or the bad orbifold 5.
 */
export const keyOfSig = (sig) => { const ro = rosetteOf(sig); return ro ? (ro.mirror ? '*' : '') + (ro.n >= 2 ? orderText(ro.n) : '') + '•' : keyOf(partsOf(sig)); };
// Where a surface has come up, for the ones with a story. Each is a fact that can be looked up; the counts of
// symmetries are of those that keep the surface's handedness, and each agrees with the Riemann-Hurwitz count
// (2g - 2 = N (1 - 1/p - 1/q - 1/r): 4 = 168/42 for 237, 2 = 48/24 for 238, 6 = 120/20 for 245; test/describe.test.js).
const KNOWN = {
  1: 'The trivial symmetry group C₁ on the sphere.',
  '*': 'Reflection in an equator (group C_s, order 2).',
  '×': 'The antipodal quotient of the sphere (group C_i, order 2).',
  '*235': 'Full icosahedral symmetry (I_h, order 120).',
  235: 'Chiral icosahedral symmetry (I, order 60).',
  '*234': 'Full octahedral symmetry (O_h, order 48).',
  234: 'Chiral octahedral symmetry (O, order 24).',
  '*233': 'Full tetrahedral symmetry (T_d, order 24).',
  '3*2': 'Pyritohedral symmetry (T_h, order 24).',
  233: 'Chiral tetrahedral symmetry (T, order 12).',
  o: 'The flat torus: pure translations in a 2D lattice (wallpaper group p1).',
  '××': 'The flat Klein bottle (wallpaper group pg).',
  2222: 'Known as the pillowcase: in its plainest shape, two copies of a rectangle sewn together along their edges. Its pattern is the wallpaper p2, whose only turns are half-turns.',
  2223: 'In its plainest shape, two copies of a quadrilateral with three right angles and one of 60° (a Lambert quadrilateral), sewn together along their edges.',
  22222: 'In its plainest shape, two right-angled pentagons sewn together along their edges.',
  '*237': 'Siegel’s minimal hyperbolic orbifold (index 2 inside the Hurwitz orbifold 237).',
  '23∞': 'The modular surface: the hyperbolic plane folded up by PSL(2, ℤ). Each of its points is the shape of a flat torus (a lattice in the plane, told up to turning and scale). It came up in Gauss\'s reduction of quadratic forms, and with elliptic functions.',
  '*23∞': 'The extended modular group PGL(2, ℤ): the smallest cusped hyperbolic orbifold.',
  '2∞∞': 'The hyperbolic plane folded up by Γ₀(2): the matrices of PSL(2, ℤ) whose lower left entry is even. It covers the modular surface 23∞ three to one.',
  '3∞∞': 'The hyperbolic plane folded up by Γ₀(3): the matrices of PSL(2, ℤ) whose lower left entry is a multiple of 3. It covers the modular surface 23∞ four to one.',
  '33∞': 'It covers the modular surface 23∞ two to one: the cone point of order 2 is unfolded.',
  237: 'No hyperbolic surface without mirrors is smaller (Hurwitz). A closed surface of genus g has at most 84(g − 1) symmetries that keep its handedness, and one that has them all folds onto this one. The first is Klein\'s quartic, of genus 3, with 168.',
  238: 'Bolza\'s surface, the surface of genus 2 with the most symmetries (48 that keep its handedness), folds onto this one.',
  245: 'Bring\'s curve, a surface of genus 4 with 120 symmetries that keep its handedness, folds onto this one.',
  334: 'The symmetry of Escher\'s Circle Limit III, its colours aside: the fish swim round points of orders 4, 3 and 3.',
  '23(13)': 'First non-arithmetic (2, 3, n) hyperbolic triangle group (Takeuchi).',
  '23(30)': 'Largest arithmetic (2, 3, n) hyperbolic triangle group (Takeuchi).',
  '*246': 'Regular {6, 4} Coxeter reflection triangle.',
  '∞∞∞': 'The sphere with three punctures: the plane with two points taken out. It is rigid, and it covers the modular surface 23∞ six to one. Picard unrolled it onto the hyperbolic plane to show that an analytic function defined on the whole plane, unless it is constant, misses at most one value.',
  '∞∞∞∞': 'The sphere with four punctures.',
  'o∞': 'The torus with one puncture. In its most symmetric shape it covers the modular surface 23∞ six to one, and its closed curves that do not cross themselves have the lengths 2 arcosh(3m/2), m a Markov number: 1, 2, 5, 13, 29, … (Cohn).',
  222222: 'Every closed surface of genus 2 folds onto one of these, two to one, by a half-turn about six points.',
  oo: 'A half-turn about six of its points folds it, two to one, onto a sphere with six cone points of order 2: 222222. Its most symmetric shape is Bolza\'s surface, with 48 symmetries that keep its handedness.',
  ooo: 'One of its shapes is Klein\'s quartic, with 168 symmetries that keep its handedness: the most a surface of genus 3 can have.',
  ooooooo: 'Genus-7 host of Macbeath’s Hurwitz surface (automorphism group PSL(2, 8), order 504).',
  fff: 'A pair of pants whose three legs flare out.',
  ff: 'The elementary hyperbolic cylinder: one closed waist geodesic flaring into two funnels.',
  '*|*|*': 'Three-disk reflection Schottky orbifold: index-2 reflection quotient of fff.',
  '×××': 'Dyck’s non-orientable surface N₃ (the connected sum of three projective planes).',
};

/** Something more that can be said of this one, or ''. */
export function noteOf(sig) {
  const ro = rosetteOf(sig);
  if (ro) {
    // (the finite groups of motions of the plane are these and no others: a motion of finite order keeps a point,
    // and a finite group keeps the centre of any of its orbits)
    const all = 'The rosettes are all the finite groups of motions of the plane: turns about one point, with mirrors through it or with none.';
    if (!ro.mirror && ro.n < 2) return 'The symmetry of a picture that has none: the letter F, a hand.';
    if (ro.mirror && ro.n < 2) return 'Bilateral symmetry: a face, a butterfly, the letter A.';
    if (ro.mirror) {
      const deg = 180 / ro.n, angle = Number.isInteger(deg) ? `${deg}°` : `about ${deg.toFixed(1)}°`;
      const gon = { 2: 'a rectangle', 3: 'an equilateral triangle', 4: 'a square', 5: 'a regular pentagon', 6: 'a regular hexagon' }[ro.n] || `a regular polygon of ${word(ro.n)} sides`;
      return `The symmetry of ${gon}: what two mirrors show that meet at ${angle}, as in a kaleidoscope. ${all}`;
    }
    return `The symmetry of a pinwheel of ${word(ro.n)} blades${ro.n === 2 ? ', and of the letters N, S and Z' : ''}. ${all}`;
  }
  const p = partsOf(sig);
  const cl = classifySignature(sig);
  if (cl.kind === 'B') {
    return `Try a nearby valid orbifold such as ${list(cl.tries.slice(0, 3))}.`;
  }
  let known = KNOWN[keyOf(p)] || '';
  // (2q∞ with q above 3: a Hecke group. Its q = 3 is the modular group, which has its own words.)
  if (!known && !p.H && !p.X && !p.mirrors.length && !p.F && p.orders.length === 3 && p.cusps === 1 && p.cones.includes(2) && p.cones.some((q) => q > 3)) {
    known = 'The hyperbolic plane folded up by a Hecke group, a cousin of the modular group PSL(2, ℤ), whose surface is 23∞.';
  }
  // (a sphere with three cone points or cusps: two copies of one triangle)
  if (!p.H && !p.X && !p.mirrors.length && !p.F && p.orders.length === 3) {
    const angle = (q) => (q === Infinity ? '0' : 'π/' + q), ideal = p.cusps === 3 ? 'ideal ' : '';
    const tri = `Two copies of the ${ideal}triangle with angles ${list(p.orders.map(angle))}, sewn together along their edges.`;
    return known ? tri + ' ' + known : tri;
  }
  return known;
}

/**
 * Whose names stand in the pictures: the features (model.js, featuresOf) by kind, each group with what it is.
 * [{ names: [{ name, color }], what }]
 */
export function legendOf(feats) {
  const out = [], of = (kind) => feats.filter((x) => x.kind === kind).map((x) => ({ name: x.name, color: x.color }));
  const add = (kind, one, many) => { const names = of(kind); if (names.length) out.push({ names, what: names.length === 1 ? one : many }); };
  add('cone', 'the cone point', 'the cone points');
  add('cusp', 'the cusp', 'the cusps');
  { const names = of('port'); if (names.length) out.push({ names, what: names.length === 2 ? 'the two ends of the handle, which is open at its waist' : 'the two ends of each handle, which is open at its waist' }); }
  add('cross', 'the crosscap', 'the crosscaps');
  add('funnel', 'the open funnel', 'the open funnels');
  add('half-funnel', 'the open half-funnel', 'the open half-funnels');
  add('mirror', 'the mirror', 'the mirrors');
  add('crown', 'the crown', 'the crowns');
  add('corner', 'the mirror corner', 'the mirror corners');
  return out;
}

/** All of it: { name, geometry, parting, note }, each a sentence or two ('' where there is nothing to say). */
export function describe(sig) {
  return { name: nameOf(sig), geometry: geometryOf(sig), parting: partingOf(sig).text, note: noteOf(sig) };
}
