// Feature positions shared by the tiling and jet anchors. Ordinary hyperbolic
// surfaces have a separate walk in each caller, over visible tiles or anchors.
import { apply, mul, neg, posOf, ROT_PI } from './hyp.js';
import { elementaryTiles } from './tile-walk.js';
import { sceneFlat } from './flat.js';
import { sceneEuclid } from './euclid-scene.js';
import { sceneSphere } from './sphere.js';

/** Spheres, Euclidean groups and elementary hyperbolic tubes. */
export function featureScene(model, R, opts = null) {
  const onlyLines = !!opts?.onlyLines;
  if (model.kind === 'S') {
    const r = sceneSphere(model.st);
    return onlyLines ? { ...r, cones: [], rows: [], corners: [], segs: [], edges: [], cusps: [], ideal: [], tips: [] } : r;
  }
  if (model.kind === 'E') {
    const r = model.euclid ? sceneEuclid(model.st, R, opts) : { ...sceneFlat(model.st, R, opts), rows: [], corners: [], segs: [], cusps: [], ideal: [], tips: [] };
    return onlyLines ? { kind: 'E', cones: [], rows: [], lines: r.lines || [], corners: [], segs: [], edges: [], cusps: [], ideal: [], tips: [], funnels: [] } : r;
  }

  // A tube has a single waist and one or two ends.
  const st = model.st, geo = model.geo, elem = st.elementary, L = st.cuts[1].len, V = st.view;
  const nWaist = apply(V, [0, 1, 0]), nOpp = neg(nWaist);
  const tiles = elementaryTiles(geo, R);
  const lines = [elem === 'f*' ? { c: 1, n: nWaist, mirror: true } : elem === 'fx' ? { c: 1, n: nWaist, cross: true, orient: 1 } : { c: 1, n: nWaist, trans: true, orient: 1 }];
  const funnels = elem === 'ff'
    ? [{ c: 1, s: 0, orient: 1, n: nOpp }, { c: 1, s: 1, orient: 1, n: nWaist }]
    : [{ c: 1, orient: 1, n: nOpp }, { c: 1, orient: 1, n: nWaist }];
  if (onlyLines) {
    return { kind: 'H', cones: [], rows: [], lines, corners: [], segs: [], edges: [], cusps: [], ideal: [], tips: [], tiles, funnels, rungs: [] };
  }
  const rows = [], edges = [], rungs = [];
  const rungH = Math.min(0.45, Math.max(0.18, 0.18 * L)), chH = Math.cosh(rungH), shH = Math.sinh(rungH);
  const seenK = new Set();
  for (const t of tiles) {
    const F = t.M, p = posOf(F);
    if (elem === 'ff') {
      const Fdn = mul(F, ROT_PI);
      edges.push({ c: 1, s: 0, F, p }, { c: 1, s: 1, F: Fdn, p });
      rows.push({ c: 1, s: 0, F, p }, { c: 1, s: 1, F: Fdn, p });
    } else {
      edges.push({ c: 1, F, p });
      rows.push({ c: 1, s: 0, F, p });
    }
    if (!seenK.has(t.k)) {
      seenK.add(t.k);
      rungs.push({ k: t.k, a: apply(F, [0, -shH, chH]), b: apply(F, [0, shH, chH]) });
    }
  }
  return { kind: 'H', cones: [], rows, lines, corners: [], segs: [], edges, cusps: [], ideal: [], tips: [], tiles, funnels, rungs };
}
