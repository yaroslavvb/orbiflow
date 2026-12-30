// scene-by-feature.js — what a walk of the surface's copies found (pattern.js, scene), told by the features it belongs to
// (model.js, featuresOf): the strands, the figures, the colours and the marks are all laid by a feature's number.

import { I3 } from './hyp.js';

/** The corners of a mirror's boundary. They are no features: in every list of a frame they stand behind the features'. */
export const mirrorCorners = (m) => (m.kind === 'H' && !m.st.mirrorDouble ? m.st.corners || [] : []);

/** The order that a mark can have written in its ring: a cone point's, or a corner's. 0: it has none. */
export const ringOrderOf = (x) => ((x.kind === 'cone' || x.kind === 'corner') && Number.isFinite(x.order) ? x.order : 0);
export const ordersOf = (feats) => feats.map(ringOrderOf);
/** The features' orders, and behind them those of the corners that are no features (mirrorCorners). */
export const ordersWith = (feats, corners) => ordersOf(feats).concat(corners.map((p) => (Number.isFinite(p) ? p : 0)));

/** The feature of a cut's copy: its side's own, where the cut's two sides are told apart, or the cut's. */
export const cutFeat = (featAt, e) => (e.s !== undefined ? featAt.get('c' + e.c + (e.s ? '+' : '-')) : null) || featAt.get('c' + e.c);

/** Nobody: whose entries are lit of a print none of whose entries is a feature's. */
const NO_ENTRY = new Set();
/**
 * Of the features `sel` that are chosen those whose entry of the print `collar` is lit: all of them, but nobody where an entry is no feature's. The Quotient and the Pants have one for each kind of tile (byTile), or all of their pieces in one (ofNone).
 * Until Mon 28 Dec 2026 a painter took such an entry for that of the feature with its number: with P4 of 442 chosen every side of every tile was yellow, and the first picture of 237 with its P2 chosen had a yellow rim.
 */
export const litEntries = (collar, sel) => (collar && (collar.byTile || collar.ofNone) ? NO_ENTRY : sel);
/**
 * The lines of the group that the chosen mirrors and cross-caps are, by the numbers that a scene's lines have (l.c); and on a strip, whose lines and stretches have none, by what they are, 'mirror' or 'cross': it has one of either at the most.
 * (Until a reader looked, Tue 29 Dec 2026, a strip's were by their numbers as well: with the ∗ of ∞∗, ∗∞∞ or 2∗∞ chosen, or the × of ∞×, nothing in the Quotient showed it.)
 */
export const linesOfChosen = (feats, sel) => { const strip = feats.some((x) => x.kind === 'end'); return feats.filter((x) => (x.kind === 'mirror' || x.kind === 'cross') && sel.has(x.i)).flatMap((x) => (strip ? [x.end.c, x.kind] : [x.end.c])); };
/** Is the line, the glide or the stretch `l` of a scene one of those (`sel`)? kind: what it is, 'mirror' or 'cross'. */
export const isChosenLine = (sel, l, kind = l?.mirror ? 'mirror' : l?.cross ? 'cross' : '') => !!l && !!sel && sel.size > 0 && (sel.has(l.c) || (l.c === undefined && sel.has(kind)));

/** What cornerNo goes by: the features of the surface m, `feats`, and by name in `featAt`. */
export const featuresBy = (m, feats, featAt) => ({ featAt, nF: feats.length, isMD: m.kind === 'H' && !!m.st.mirrorDouble });
/** A corner's number: its feature's, on a surface whose corners are features, or its place behind them (mirrorCorners). */
export function cornerNo({ featAt, nF, isMD }, k) {
  const x = isMD ? featAt.get('k' + k) : null;
  return x ? x.i : nF + k;
}

/** Where T takes the middle of the frame C. */
const projPt = (T, C) => [T[0] * C[2] + T[1] * C[5] + T[2] * C[8], T[3] * C[2] + T[4] * C[5] + T[5] * C[8], T[6] * C[2] + T[7] * C[5] + T[8] * C[8]];

/**
 * The scene `raw` of the surface m by its features (`feats`, and by name in `featAt`): the open ends (funnels), the edges that
 * a band is laid along (rims), every place where a mark or a figure stands (cones), and the ideal points. frames: how each
 * feature's figure lies at its place (commas.js, framesOf).
 */
export function sceneByFeature(raw, m, feats, featAt, frames) {
  const by = featuresBy(m, feats, featAt);
  const rawFunnels = raw.funnels, rawEdges = raw.edges, funnels = [], rims = [];
  if (rawFunnels) {
    for (let i = 0; i < rawFunnels.length; i++) {
      const l = rawFunnels[i], x = cutFeat(featAt, l);
      // (dashOrigin: where its arrows are counted from, marks.js, getHypLineAnchors. Left out here until Sat 26 Dec 2026, they stood by the window, and drifted over the surface as it moved)
      if (x) funnels.push({ c: l.c, orient: l.orient || 1, n: l.n, f: x.i, dashOrigin: l.dashOrigin });
    }
  }
  if (rawEdges) {
    for (let i = 0; i < rawEdges.length; i++) {
      const e = rawEdges[i], x = cutFeat(featAt, e);
      if (x) rims.push({ f: x.i, T: e.F, p: e.p });
    }
  }
  return { ...raw, funnels, rims, cones: conesBy(by, raw, frames), ideal: idealBy(by, raw) };
}

/** The cones, and behind them the middles of the waists, the cusps and the corners. */
function conesBy(by, { cones, rows, cusps, corners }, frames) {
  if (!(rows && rows.length) && !(cusps && cusps.length) && !(corners && corners.length)) return cones;
  const out = cones.slice();
  if (rows) {
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i], x = cutFeat(by.featAt, r);
      if (x) out.push({ f: x.i, T: r.F, p: projPt(r.F, frames[x.i] || I3), port: true });
    }
  }
  if (cusps) {
    for (let i = 0; i < cusps.length; i++) {
      const r = cusps[i];
      out.push({ f: r.f, T: r.F, p: projPt(r.F, frames[r.f] || I3), port: true, cusp: true });
    }
  }
  if (corners) {
    for (let i = 0; i < corners.length; i++) {
      const c = corners[i];
      out.push({ f: cornerNo(by, c.k), T: c.T, p: c.p, port: true, corner: !c.ideal });
    }
  }
  return out;
}

/** The ideal points, and behind them those that a corner runs out to (tips). */
export function idealBy(by, { ideal, tips }) {
  if (!(tips && tips.length)) return ideal || [];
  const out = (ideal || []).slice();
  for (let i = 0; i < tips.length; i++) {
    const c = tips[i];
    out.push({ f: cornerNo(by, c.k), X: c.X, tip: true });
  }
  return out;
}
