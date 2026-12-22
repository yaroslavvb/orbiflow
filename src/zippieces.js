// zippieces.js — Decompose a fundamental polygon patch into grouped feature pieces around a central polygon.
import { word } from './zipword.js';

const TAU = 2 * Math.PI;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const and = (list) => (list.length <= 1 ? list.join('') : list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1]);

const TYPES = ['point', 'handle', 'cross', 'rim'];
const PIECE = { point: ['wedge', 'wedges'], handle: ['five-sided piece', 'five-sided pieces'], cross: ['crosscap wedge', 'crosscap wedges'], rim: ['band', 'bands'] };
const KIND = {
  cone: ['cone point', 'cone points'], cusp: ['cusp', 'cusps'], handle: ['handle', 'handles'], cross: ['crosscap', 'crosscaps'],
  mirror: ['mirror', 'mirrors'], funnel: ['open funnel', 'open funnels'], end: ['open end', 'open ends'], crown: ['crown', 'crowns'], plate: ['mirror disc', 'mirror discs'],
  corner: ['mirror corner', 'mirror corners'], halfFunnel: ['half-funnel', 'half-funnels'], sphere: ['sphere', 'spheres'],
};

/**
 * piecesOf(patch) -> null | { E, N, middle, parts, groups, steps, attach, words }
 *   patch    zipword.js patchOf: its parts say which stretch of the polygon each feature has
 *   null     a patch with one feature only: there is nothing to cut it into
 *   parts    one for each feature, in order round the patch:
 *              { i, type, kind, t0, e, sym, color, edges: [{ id, s }], tokens, group, step, attach, attachS }
 *              (edges: its own sides, as engine.js reads them; attach: the id of the edge it is zipped by, and the
 *              sense that edge has in the piece's own listing)
 *   middle   is there one (three pieces or more round it)
 *   groups   like pieces: { type, parts: [i], kinds: [kind] }, the points first, then the handles, then the rims
 *   steps    what one press of Zip brings together: a group and the middle; or, with no middle, the two pieces
 *   words    every piece as a polygon for engine.js (fromWords), the middle last
 */
export function piecesOf(patch) {
  const src = patch && patch.parts ? patch.parts : [];
  if (src.length < 2) return null;
  const E = patch.edges, N = src.length, middle = N >= 3;
  const parts = src.map((p, i) => {
    const tokens = patch.tokens.slice(p.t0, p.t0 + p.e);
    const edges = tokens.map((tok) => (tok.endsWith('!') ? { id: tok.slice(0, -1), s: 0 } : tok.endsWith('-') ? { id: tok.slice(0, -1), s: -1 } : { id: tok, s: 1 }));
    return { i, type: p.type, kind: p.kind, t0: p.t0, e: p.e, sym: p.sym, color: p.color, edges, tokens };
  });
  const groups = [];
  for (const t of TYPES) { const mine = parts.filter((p) => p.type === t); if (mine.length) groups.push({ type: t, parts: mine.map((p) => p.i), kinds: [...new Set(mine.map((p) => p.kind))] }); }
  groups.forEach((g, k) => g.parts.forEach((i) => { parts[i].group = k; }));
  const steps = middle ? groups.map((g, k) => ({ groups: [k], parts: g.parts.slice() })) : [{ groups: groups.map((_, k) => k), parts: [0, 1] }];
  steps.forEach((s, k) => s.parts.forEach((i) => { parts[i].step = k; }));
  // A piece lists its own sides and then the edge it is zipped by, which runs back along its chord. The middle lists
  // the same chords the other way round, so its arrows are turned ("-"): the two of a pair then point the same way.
  const attach = middle ? parts.map((p) => 'c' + (p.i + 1)) : ['c1'];
  parts.forEach((p) => { p.attach = middle ? attach[p.i] : 'c1'; p.attachS = middle || p.i === 0 ? 1 : -1; });
  const words = middle
    ? [...parts.map((p) => p.tokens.join(' ') + ' ' + p.attach), attach.map((c) => c + '-').join(' ')]
    : [parts[0].tokens.join(' ') + ' c1', parts[1].tokens.join(' ') + ' c1-'];
  return { E, N, middle, parts, groups, steps, attach, words };
}

/** How far a piece is drawn from the middle (in the patch's radius): a group, a piece inside its group, two pieces alone. */
export const PIECE_GAP = 0.34, PIECE_NEAR = 0.12, PIECE_PAIR = 0.17;

/**
 * layoutOf(pieces, R) -> { Rm, corner, outline, middle, normal, offset, placed, extent }
 *
 * The joined patch is the regular polygon that Classification of Surfaces draws for the word (corner k at the angle
 * pi/2 + pi/E - 2 pi k / E, edge 0 on top, listed clockwise), radius R. In pieces, the corners where two pieces
 * and the middle meet are drawn in to the radius Rm: the middle is the polygon of those corners, and a wedge is a
 * triangle about as tall as it is wide where the plain cut would leave a sliver. Every corner keeps its angle, so
 * settling into the regular patch (v from 0 to 1) moves those corners straight out and nothing else.
 *   corner(k, v)     corner k of the patch, [x, y]
 *   outline(i, v)    piece i: its e + 1 corners in order (the last side, back to the first, is the edge it is zipped by)
 *   middle(v)        the middle's corners, or null
 *   normal[i]        the unit vector from the middle out through piece i, across its chord
 *   offset[i]        how far and which way piece i lies from its place while apart
 *   placed(i, v, j)  outline(i, v) moved by its offset, j = 0 apart .. 1 in place
 *   extent           the radius everything lies within while apart
 */
export function layoutOf(pieces, R = 1) {
  const { E, parts, middle } = pieces;
  const phi = (k) => Math.PI / 2 + Math.PI / E - (TAU * k) / E;
  const Rm = R * Math.max(0.5, Math.min(0.72, 1 / (2 * Math.sin(TAU / E + Math.PI / 6))));
  const drawnIn = new Set(parts.map((p) => p.t0 % E));
  const corner = (k, v = 0) => { const kk = ((k % E) + E) % E, r = drawnIn.has(kk) ? Rm + (R - Rm) * v : R, a = phi(k); return [r * Math.cos(a), r * Math.sin(a)]; };
  const outline = (i, v = 0) => { const p = parts[i], out = []; for (let k = 0; k <= p.e; k++) out.push(corner(p.t0 + k, v)); return out; };
  const mid = (v = 0) => (middle ? parts.map((p) => corner(p.t0, v)) : null);
  const normal = parts.map((p, i) => {
    const o = outline(i, 0), a = o[0], b = o[o.length - 1];
    let nx = -(b[1] - a[1]), ny = b[0] - a[0];
    const l = Math.hypot(nx, ny) || 1;
    nx /= l; ny /= l;
    // (toward the piece's own corners, whichever way round the chord runs)
    let cx = 0, cy = 0;
    const midN = Math.max(1, o.length - 2);
    for (let k = 1; k < o.length - 1; k++) { cx += o[k][0]; cy += o[k][1]; }
    cx = cx / midN - (a[0] + b[0]) / 2; cy = cy / midN - (a[1] + b[1]) / 2;
    return nx * cx + ny * cy >= 0 ? [nx, ny] : [-nx, -ny];
  });
  const offset = parts.map(() => [0, 0]);
  if (!middle) parts.forEach((p, i) => { offset[i] = [PIECE_PAIR * R * normal[i][0], PIECE_PAIR * R * normal[i][1]]; });
  else for (const g of pieces.groups) {
    // Like pieces go together: a group that lies on one side of the middle is drawn away as one, its pieces a
    // little apart; a group that lies all round it (237: three wedges and nothing else) goes each its own way.
    let mx = 0, my = 0;
    for (const i of g.parts) { mx += normal[i][0]; my += normal[i][1]; }
    const l = Math.hypot(mx, my), d = l > 1e-9 ? [mx / l, my / l] : [0, 0];
    const together = l > 1e-9 && g.parts.every((i) => normal[i][0] * d[0] + normal[i][1] * d[1] >= 0.5);
    for (const i of g.parts) {
      offset[i] = together
        ? [R * ((PIECE_GAP - PIECE_NEAR) * d[0] + PIECE_NEAR * normal[i][0]), R * ((PIECE_GAP - PIECE_NEAR) * d[1] + PIECE_NEAR * normal[i][1])]
        : [R * PIECE_GAP * normal[i][0], R * PIECE_GAP * normal[i][1]];
    }
  }
  const placed = (i, v = 0, j = 0) => { const k = 1 - j, o = offset[i], pts = outline(i, v); return k ? pts.map((p) => [p[0] + k * o[0], p[1] + k * o[1]]) : pts; };
  let extent = R;
  parts.forEach((p, i) => { for (const q of placed(i, 0, 0)) extent = Math.max(extent, Math.hypot(q[0], q[1])); });
  return { R, Rm, corner, outline, middle: mid, normal, offset, placed, extent };
}

/** The mean of some points. */
export const centreOf = (pts) => { if (!pts || !pts.length) return [0, 0]; let x = 0, y = 0; for (const p of pts) { x += p[0]; y += p[1]; } return [x / pts.length, y / pts.length]; };

// ---- what the page says

/** A group in words: "three wedges for the cone points and the cusp", "a band for the mirror". */
function groupWords(g, parts) {
  const n = g.parts.length, piece = PIECE[g.type] || ['piece', 'pieces'];
  const what = g.kinds.map((k) => { const c = g.parts.filter((i) => parts[i].kind === k).length, kn = KIND[k] || ['feature', 'features']; return 'the ' + kn[c === 1 ? 0 : 1]; });
  return (n === 1 ? 'a ' + piece[0] : word(n) + ' ' + piece[1]) + ' for ' + and(what);
}

/** What lies there before anything is zipped. */
export function sayPieces(pieces) {
  if (!pieces || !pieces.groups || !pieces.groups.length) return '';
  const lists = pieces.groups.map((g) => groupWords(g, pieces.parts));
  if (!pieces.middle) return `Two pieces: ${and(lists)}. First the two are zipped together, gray edge to gray edge.`;
  return `${cap(word(pieces.N + 1))} pieces: the middle, and round it ${and(lists)}. First each is zipped to the middle, gray edge to gray edge.`;
}

/** What step k of the putting together does. */
export function sayJoin(pieces, k) {
  if (!pieces || !pieces.steps) return '';
  const step = pieces.steps[k];
  if (!step) return '';
  if (!pieces.middle) return 'The two pieces are zipped together: one seam, and it is gone.';
  const g = pieces.groups[step.groups[0]], n = g.parts.length, one = n === 1, kind = g.kinds.length === 1 ? g.kinds[0] : null;
  if (g.type === 'point') {
    const what = kind === 'cone' ? 'cone point' : kind === 'cusp' ? 'cusp' : 'point';
    return one ? `The wedge is zipped to the middle. Its two coloured sides are a pair still to zip: the ${what}.` : `The wedges are zipped to the middle. The two coloured sides of each are a pair still to zip: a ${what}.`;
  }
  if (g.type === 'handle') return one ? 'The five-sided piece is zipped to the middle. Its coloured sides are two pairs still to zip: the handle.' : 'The five-sided pieces are zipped to the middle. The coloured sides of each are two pairs still to zip: a handle.';
  if (g.type === 'cross') return one ? 'The crosscap wedge is zipped to the middle. Its two coloured sides point the same way: a crosscap.' : 'The crosscap wedges are zipped to the middle. The two coloured sides of each point the same way: a crosscap.';
  const rim = kind && KIND[kind] ? KIND[kind][0] : 'rim';
  return one ? `The band is zipped to the middle. Its two ends are a pair still to zip; what lies between stays open: the ${rim}.` : `The bands are zipped to the middle. The two ends of each are a pair still to zip; what lies between stays open: a ${rim}.`;
}

/** What a step brings to the middle, in a few words (what its button says to a screen reader). */
export function whatJoin(pieces, k) {
  if (!pieces || !pieces.steps) return '';
  const step = pieces.steps[k];
  if (!step) return '';
  if (!pieces.middle) return 'the two pieces together';
  const g = pieces.groups[step.groups[0]], piece = PIECE[g.type] || ['piece', 'pieces'];
  return `the ${piece[g.parts.length === 1 ? 0 : 1]} to the middle`;
}
