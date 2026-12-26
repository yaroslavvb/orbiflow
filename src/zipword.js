// zipword.js — Fundamental polygon word (`fromWords` grammar) built from a surface's features (`featuresOf`).
// Trailing `-` flips edge orientation; trailing `!` marks an open/mirror boundary edge.

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
/** A number in words, as far as twelve. */
export const word = (n) => (n >= 0 && n < WORDS.length ? WORDS[n] : String(n));
const orderSym = (o) => (o === Infinity ? '∞' : Number.isFinite(o) ? (o >= 10 ? '(' + o + ')' : String(o)) : '');
const PARTS = ['', 'a whole turn', 'half a turn', 'a third of a turn', 'a quarter of a turn', 'a fifth of a turn', 'a sixth of a turn', 'a seventh of a turn', 'an eighth of a turn', 'a ninth of a turn', 'a tenth of a turn', 'an eleventh of a turn', 'a twelfth of a turn'];
const turnPart = (n) => PARTS[n] || `1/${n} of a turn`;
const GREY = '#6b6b75';

/**
 * patchOf(feats) -> { words, tokens, zips, order, edges, free }
 *   feats    the features of the surface, as model.js lists them (featuresOf): { kind, name, color, o, orders }
 *   words    [one string]: the polygon, for fromWords
 *   tokens   the same, token by token
 *   zips     Map(id -> { id, kind, label, color, feat, mate, ends, order, index, of })
 *              kind   'cone' | 'cusp' | 'seam' (out to a mirror, a funnel or a crown) | 'cross' (crosscap) | 'tube' (a handle's a) | 'waist' (its b) | 'sphere'
 *              label, feat   the name of the feature it makes (the picture shows no names: a pair is told by its colour)
 *              order         a cone point's order;   index, of   a point's number among the points, and how many there are
 *              tips, first   of a seam to a mirror with corners: [{ at, order, color }], at: the stretch of the mirror that ends there; and the id of its first stretch
 *   order    the ids in the order they are zipped: the points, then the seams, then crosscaps, then each handle's a and b
 *   edges    how many edges the polygon has; free: how many of them are zipped to nothing
 *   parts    the stretch of the polygon each feature has, in order round it (zippieces.js cuts the patch there):
 *              { type: 'point' | 'handle' | 'cross' | 'rim' | 'sphere', kind, t0, e, sym, color }: its e edges begin at token t0; sym is
 *              how the signature writes it (3, ∞, (13), o, ×, ∗, f, ∗23)
 */
// The corners, mirror by mirror (model.js marks a corner with the mirror it lies on; unmarked ones are of one mirror)
function cornerGroups(corners) {
  const by = new Map();
  for (const c of corners) { const j = Number.isInteger(c.mirrorOf) ? c.mirrorOf : 0; if (!by.has(j)) by.set(j, []); by.get(j).push(c); }
  return [...by.keys()].sort((a, b) => a - b).map((j) => by.get(j));
}

export function patchOf(feats) {
  const list = Array.isArray(feats) ? feats : [];
  const tokens = [], zips = new Map(), points = [], seams = [], crossIds = [], handles = [], parts = [];
  let free = 0;
  const cones = list.filter((x) => x && (x.kind === 'cone' || x.kind === 'cusp'));
  const ports = list.filter((x) => x && x.kind === 'port');
  const crosses = list.filter((x) => x && x.kind === 'cross');
  // (an open end that a mirror runs out to is a stretch of that mirror's rim: euclidean.js marks it)
  const farEnds = list.filter((x) => x && x.kind === 'end' && x.onMirror);
  const rims = list.filter((x) => x && (x.kind === 'mirror' || x.kind === 'funnel' || x.kind === 'crown' || x.kind === 'open' || (x.kind === 'end' && !x.onMirror))).slice();
  // (a corner at infinity is a corner: ∗∞∞∞ is a mirror disc as ∗237 is, and 2∗∞∞ has its crown)
  const corners = list.filter((x) => x && (x.kind === 'corner' || x.kind === 'ideal-corner' || x.kind === 'halfFunnel'));
  // (and a corner is of the mirror it lies on: ∗2∗3 is two mirrors with a corner each, a band and no disc)
  const crownsOf = cornerGroups(corners);
  // (∗f and ×f: the surface flares out from its one curve. That funnel has no curve of its own, and is a rim)
  if (list.some((x) => x && x.funnelToo)) rims.push({ kind: 'funnel', name: 'f', color: GREY });
  const bare = !cones.length && !ports.length && !crosses.length;
  // Round a rim that open ends lie on: between any two of its corners and ends a stretch of mirror (m!), and at
  // each end a stretch that is open (e!). One corner and one end (∗5•): m1! e1! m2!. No corner, two ends (∗∞∞):
  // e1! m1! e2! m2!.
  const roundRim = (nCorners, nEnds, tag = '') => {
    const out = [];
    for (let k = 0; k < nCorners + nEnds; k++) {
      if (k >= nCorners) out.push('e' + tag + (nEnds > 1 ? String(k - nCorners + 1) : '') + '!');
      out.push('m' + tag + (nCorners + nEnds > 1 ? (tag ? 'x' : '') + (k + 1) : '') + '!');
    }
    return out;
  };
  // Pure mirror plate (only corners/half-funnels, no cones/handles/crosscaps/other rims): already one open flat disc
  if (corners.length && crownsOf.length === 1 && !rims.length && bare) {
    const stretches = corners.length;   // (from each corner to the next round the rim: two on ∗22, which was a triangle until Fri 25 Dec 2026)
    if (farEnds.length) for (const t of roundRim(corners.length, farEnds.length)) { tokens.push(t); free++; }
    else for (let s = 0; s < stretches; s++) { tokens.push('m' + (s + 1) + '!'); free++; }
    parts.push({ type: 'rim', kind: 'plate', t0: 0, e: tokens.length, sym: '∗' + corners.map((c) => (c.kind === 'halfFunnel' ? '|' : orderSym(c.order))).join('') + farEnds.map((x) => x.name || '∞').join(''), color: corners[0].color || GREY });
    return { words: [tokens.join(' ')], tokens, zips, order: [], edges: tokens.length, free, parts };
  }
  // One mirror with open ends on it and nothing else (∗∞∞: the strip between two mirrors; ∗•: the half-plane beside
  // one): one disc too, its rim a mirror where it is not open
  if (bare && !corners.length && farEnds.length && rims.length === 1 && rims[0].kind === 'mirror') {
    for (const t of roundRim(0, farEnds.length)) { tokens.push(t); free++; }
    parts.push({ type: 'rim', kind: 'plate', t0: 0, e: tokens.length, sym: '∗' + farEnds.map((x) => x.name || '∞').join(''), color: rims[0].color || GREY });
    return { words: [tokens.join(' ')], tokens, zips, order: [], edges: tokens.length, free, parts };
  }
  // A rosette with no mirror: the plane rolled up about its point. n•: one wedge of the plane, a turn / n wide;
  // its two sides are zipped and its far side stays open (no seam is cut out to that side: it is the wedge's own).
  // • alone: the plane itself, one open disc.
  if (!ports.length && !crosses.length && !corners.length && !farEnds.length && cones.length <= 1 && rims.length === 1 && rims[0].kind === 'end' && rims[0].rosette) {
    const end = rims[0], x = cones[0];
    if (!x) {
      tokens.push('e!'); free++;
      parts.push({ type: 'rim', kind: 'end', t0: 0, e: 1, sym: end.name || '•', color: end.color || GREY });
      return { words: [tokens.join(' ')], tokens, zips, order: [], edges: 1, free, parts, rosette: { n: 1 } };
    }
    tokens.push('P', 'P-', 'e!'); free++;
    zips.set('P', { id: 'P', kind: x.kind, label: x.name || 'P', color: x.color || GREY, feat: x.name || 'P', order: x.order, index: 0, of: 1 });
    parts.push({ type: 'point', kind: x.kind, t0: 0, e: 3, sym: orderSym(x.order) + (end.name || '•'), color: x.color || GREY });
    return { words: [tokens.join(' ')], tokens, zips, order: ['P'], edges: 3, free, parts, rosette: { n: x.order } };
  }
  // Plate with interior cone(s) / other features and individual corner entries (without an explicit crown feature)
  if (corners.length && !rims.some((r) => r.kind === 'crown')) {
    for (const g of crownsOf) {
      rims.push({
        kind: 'crown',
        orders: g.map((c) => (c.kind === 'halfFunnel' ? Infinity : (c.order ?? 2))),
        name: '∗' + g.map((c) => (c.kind === 'halfFunnel' ? '|' : orderSym(c.order))).join(''),
        color: g[0].color || GREY,
        tips: g.map((c, at) => ({ at, order: c.order ?? 2, color: c.color || GREY })).filter(({ at }) => g[at].kind !== 'halfFunnel'),      // (a half funnel is no corner)
      });
    }
  }
  // (ids are plain letters and digits, so that the same word opens in Classification of Surfaces from an address)
  cones.forEach((x, i) => {
    const id = i < 26 ? 'PQRSTUVWXYZABCDEFGHIJKLMNO'[i] : 'p' + i;
    parts.push({ type: 'point', kind: x.kind, t0: tokens.length, e: 2, sym: x.kind === 'cusp' ? '∞' : orderSym(x.order), color: x.color || GREY });
    tokens.push(id, id + '-');
    zips.set(id, { id, kind: x.kind, label: x.name || id, color: x.color || GREY, feat: x.name || id, order: x.order, index: i, of: cones.length });
    points.push(id);
  });
  const H = new Set(ports.map((x) => x.o)).size;
  [...new Set(ports.map((x) => x.o))].sort((a, b) => a - b).forEach((o, j) => {
    const two = ports.filter((x) => x.o === o), n = H > 1 ? String(j + 1) : '', a = 'a' + n, b = 'b' + n;
    parts.push({ type: 'handle', kind: 'handle', t0: tokens.length, e: 4, sym: two[0] && two[0].name ? String(two[0].name).replace(/[⁺⁻]$/, '') : 'o', color: two[0] ? two[0].color : GREY });
    tokens.push(a, b, a + '-', b + '-');
    zips.set(a, { id: a, kind: 'tube', label: a, color: two[0] ? two[0].color : GREY, feat: 'o', mate: b, ends: two.map((x) => x.name) });
    zips.set(b, { id: b, kind: 'waist', label: b, color: two[1] ? two[1].color : GREY, feat: 'o', mate: a, ends: two.map((x) => x.name) });
    handles.push(a, b);
  });
  crosses.forEach((x, j) => {
    const n = crosses.length > 1 ? String(j + 1) : '', id = 'x' + n;
    parts.push({ type: 'cross', kind: 'cross', t0: tokens.length, e: 2, sym: x.name || '×', color: x.color || GREY });
    tokens.push(id, id);
    zips.set(id, { id, kind: 'cross', label: x.name || '×', color: x.color || GREY, feat: x.name || '×' });
    crossIds.push(id);
  });
  // (the open ends that lie on a mirror go to the first rim that is one: 2∗∞ has one mirror and one such end)
  const host = farEnds.length ? rims.findIndex((x) => x.kind === 'mirror' || x.kind === 'crown') : -1;
  rims.forEach((x, k) => {
    const n = rims.length > 1 ? String(k + 1) : '', h = 'h' + n, nCorners = x.kind === 'crown' ? (x.orders || []).length : 0;
    const open = k === host ? farEnds.length : 0, stretches = open ? nCorners + 2 * open : x.kind === 'crown' ? Math.max(1, nCorners) : 1;
    // (the far end of a flat surface is an open end: it is no funnel, which is an end of the hyperbolic plane)
    const rimKind = x.kind === 'open' ? 'funnel' : x.kind;
    const sym = (x.name || (rimKind === 'funnel' ? 'f' : rimKind === 'end' ? '∞' : '∗')) + (open ? farEnds.map((e) => e.name || '∞').join('') : '');
    parts.push({ type: 'rim', kind: rimKind, t0: tokens.length, e: 2 + stretches, sym, color: x.color || GREY });
    tokens.push(h);
    if (open) for (const t of roundRim(nCorners, open, n)) { tokens.push(t); free++; }
    else for (let s = 0; s < stretches; s++) { tokens.push('m' + n + (stretches > 1 ? 'x' + (s + 1) : '') + '!'); free++; }
    tokens.push(h + '-');
    const tips = open ? [] : x.tips || (x.orders || []).map((order, at) => ({ at, order, color: x.color || GREY })), first = tokens[tokens.indexOf(h) + 1].slice(0, -1);
    zips.set(h, { id: h, kind: 'seam', label: h, color: x.color || GREY, feat: sym, rim: rimKind, stretches, corners: nCorners, open, tips, first });
    seams.push(h);
  });
  // Bare sphere '1' (no features at all): a two-edge digon zipped into a closed sphere
  if (!tokens.length) {
    parts.push({ type: 'sphere', kind: 'sphere', t0: 0, e: 2, sym: '1', color: GREY });
    tokens.push('s', 's-');
    zips.set('s', { id: 's', kind: 'sphere', label: '1', color: GREY, feat: '1' });
    points.push('s');
  }
  return { words: [tokens.join(' ')], tokens, zips, order: [...points, ...seams, ...crossIds, ...handles], edges: tokens.length, free, parts };
}

/** The address of the same patch in Classification of Surfaces, Zip it up (its viewer takes letters, digits and _ . = % & / - only). */
export function linkOf(patch, base = 'https://spacesheep.dev/@yaroslavvb/classification-of-surfaces') {
  return base + '#prove&k=tile&w=' + (patch && patch.words ? patch.words : []).map((w) => encodeURIComponent(w).replace(/!/g, '%21')).join('%7C');
}

/**
 * What the patch is, before any of its own pairs is zipped. joined: it has just been put together from its pieces
 * (zippieces.js), and what was said of them stands before this: then it is short.
 */
export function sayStart(patch, joined = false) {
  if (!patch) return 'Nothing to zip here.';
  const n = patch.edges || 0, pairs = patch.order ? patch.order.length : 0;
  // (a disc whose rim is a mirror in places and open in the others: the strip between two mirrors, a rosette's wedge)
  const openToo = (patch.tokens || []).some((t) => /^e/.test(t));
  if (!pairs) return patch.rosette ? 'The plane itself, one open disc: nothing to zip here.' : openToo ? 'One flat disc: a mirror along its rim, and open where the mirror runs out. Nothing to zip here.' : patch.free ? 'One flat disc, its mirror edges open all round: nothing to zip here.' : 'Nothing to zip here.';
  // (a rosette's turn: the patch is the wedge of the plane that one turn of the pattern carries onto the next)
  if (patch.rosette) return `One patch: a wedge of the plane, ${turnPart(patch.rosette.n)} wide, drawn as a triangle. Its far side, the edge without an arrow, stays open: the plane runs out there for ever. The two sides that meet at the point are the pair to zip, tail to tail and head to head.`;
  if (joined) return `Now it is one patch, a polygon with ${word(n)} edges, to zip pair by pair. The bold pair is next.`;
  const rest = patch.free ? (patch.free === 1 ? 'The edge without an arrow stays open. The others' : `The ${word(patch.free)} edges without an arrow stay open. The others`) : 'They';
  return `One patch: a polygon with ${word(n)} edges. ${rest} go in ${pairs === 1 ? 'one pair' : word(pairs) + ' pairs'}, two of a colour, and each pair is zipped together, tail to tail and head to head. The bold pair is next.`;
}

/** What a zip makes, in a few words (what its button says to a screen reader). */
export function whatOf(z) {
  if (!z) return '';
  if (z.kind === 'cone') return `a cone point of order ${z.order}`;
  if (z.kind === 'cusp') return 'a cusp';
  if (z.kind === 'cross') return 'a crosscap';
  if (z.kind === 'sphere') return 'the seam that closes the sphere';
  if (z.kind === 'seam') return z.rim === 'funnel' ? 'the seam to an open funnel' : z.rim === 'end' ? 'the seam to an open end' : z.rim === 'crown' ? 'the seam to a crown' : 'the seam to a mirror';
  return z.kind === 'tube' ? 'the first pair of a handle' : 'the second pair of a handle';
}

/**
 * What a zip does, in a sentence or two. z: the zip (patchOf); first: the patch is flat before it (it is blown up
 * into a ball first); how: 'fold' where the view plays the unfolding's own motion (zip-unfold.js: the crosscap of ×).
 */
export function sayZip(z, first = false, how = '') {
  if (!z) return '';
  if (how === 'fold' && z.kind === 'cross') return 'First the patch is rounded into a bowl, its edges round the rim. Two edges with matching arrows are zipped crosswise, each point to the opposite one: the rim closes twice round an oval, and the oval shuts into the seam of a crosscap.';
  const up = first ? 'First the patch is blown up into a ball with a hole, its edges round the rim. ' : '';
  if (z.kind === 'cone') return `${up}Two edges that meet at a corner are zipped. The seam ends at that corner: a cone point of order ${z.order}.`;
  if (z.kind === 'cusp') return `${up}Two edges that meet at a corner are zipped. The seam ends at that corner: a cusp, a point infinitely far off.`;
  if (z.kind === 'cross') return `${up}Two edges with matching arrows are zipped crosswise, each point to the opposite one: a crosscap.`;
  if (z.kind === 'sphere') return `${up}The two edges are zipped together, closing the ball into a sphere.`;
  if (z.kind === 'seam') {
    const nc = z.corners || z.stretches;
    const far = z.open ? `, and where the mirror runs out the rim is open (${z.open === 1 ? 'the open end' : 'the ' + word(z.open) + ' open ends'})` : '';
    const what = z.rim === 'funnel' ? 'it is the open funnel, where the surface flares out' : z.rim === 'end' ? 'it is the open end, where the surface runs on for ever'
      : z.rim === 'crown' ? `its rim is the crown, a mirror with ${nc === 1 ? 'a corner' : word(nc) + ' corners'}${far}` : `its rim is the mirror${far}`;
    return `${up}Two edges are zipped into a seam. The hole at its end stays open: ${what}.`;
  }
  if (z.kind === 'tube') return `${up}Two edges are zipped. Two holes are left, each with one edge of the next pair on its rim: the two ends of a handle.`;
  return `${up}The two holes grow tubes that meet: the handle. Where they meet is its waist.`;
}

/** Once nothing is left to zip. name: the surface in words (describe.js, nameOf): its first sentence is said. */
export function sayDone(patch, name = '') {
  const head = String(name || '').split(/(?<=\.)\s+/)[0] || '';
  // (a rosette's cone: the one rim left is the wedge's far side)
  const rim = patch && patch.rosette && patch.order && patch.order.length ? 'The rim that is left is the far side of the wedge: the open end. ' : '';
  return `${rim}Nothing is left to zip. ${head}`.trim();
}

/** What the engine's counts of a finished surface must be for these features: { o, star, x } (handles, holes, crosscaps). */
export function countsFor(feats) {
  const list = Array.isArray(feats) ? feats : [];
  const rims = list.filter((x) => x && (x.kind === 'mirror' || x.kind === 'funnel' || x.kind === 'crown' || x.kind === 'open' || (x.kind === 'end' && !x.onMirror))).length;
  // (corners that no crown lists make a rim for each mirror they lie on; the funnel of ∗f and ×f is one more)
  const loose = list.some((x) => x && x.kind === 'crown') ? 0 : cornerGroups(list.filter((x) => x && (x.kind === 'corner' || x.kind === 'ideal-corner' || x.kind === 'halfFunnel'))).length;
  return {
    o: new Set(list.filter((x) => x && x.kind === 'port').map((x) => x.o)).size,
    star: rims + loose + (list.some((x) => x && x.funnelToo) ? 1 : 0),
    x: list.filter((x) => x && x.kind === 'cross').length,
  };
}
