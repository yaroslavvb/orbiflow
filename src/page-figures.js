// page-figures.js — the figures of the prints that stand one at each feature: the commas and the motifs (commas.js,
// motifs.js), built for the surface that is up and kept in the print's record (page-state.js).
//
//   sizeFigures(look)     another surface or another figure: how large each may be, and where it stands
//   ensureCommas()        the outlines, built when a picture first needs them
//   layCorners(corners)   the outlines at the corners of a mirror
//   figureTheta()         each figure's angle: the hand's, and the turn that its place asks for

import { makeModel, sigOf, sigText } from './model.js';
import { sizesFor, cornerSizes, placesFor, polysFor, figuresFor, cornerFigure, kaleidoPolys, CORNER_SIZE } from './commas.js';
import { isMotif } from './motifs.js';
import { figured } from './print-kinds.js';

export function createPageFigures({ page, ask }) {
  const print = page.print;
  const { styleOf } = ask;

  const commaSizeCache = new Map();
  let commasBuiltFor = null, commasBuiltStyle = '';
  function ensureCommas() {
    if (!page.view.m || page.view.m.kind === 'S' || page.view.m.kind === 'B') return;
    const style = styleOf();
    if (commasBuiltFor === page.view.m && commasBuiltStyle === style && print.polys && print.polys.length === page.view.feats.length) return;
    if (isMotif(style)) { const got = figuresFor(page.view.m, print.size, style); print.polys = got.polys; print.under = got.under; }
    else { print.polys = polysFor(page.view.m, print.size); print.under = null; }
    commasBuiltFor = page.view.m; commasBuiltStyle = style;
  }
  function layCorners(corners) {
    const style = styleOf();
    if (!isMotif(style)) { print.corner = corners.map((p, k) => kaleidoPolys(p, print.cornerSize[k] ?? CORNER_SIZE)); print.cornerUnder = null; return; }
    const got = corners.map((p, k) => cornerFigure(style, p, print.cornerSize[k] ?? CORNER_SIZE));
    print.corner = got.map((g) => g.polys); print.cornerUnder = got.map((g) => g.under);
  }
  function sizeFigures(look) {
    commasBuiltFor = null;
    print.polys = []; print.under = null; print.corner = []; print.cornerUnder = null;
    if (page.view.m.kind === 'S' || page.view.m.kind === 'B') { print.size = []; print.shift = []; print.cornerSize = []; return; }
    const style = styleOf(), sk = sigText(page.view.m) + '|' + style;
    let cachedSz = commaSizeCache.get(sk);
    if (!cachedSz) {
      const freshM = !look ? page.view.m : makeModel(sigOf(page.view.m));
      cachedSz = { size: sizesFor(freshM, style), cornerSize: cornerSizes(freshM, style), shift: [] };
      if (isMotif(style) && freshM.kind === 'H') { const at = placesFor(freshM, cachedSz.size, style, cachedSz.cornerSize); cachedSz.size = at.size; cachedSz.shift = at.shift; if (at.cornerSize) cachedSz.cornerSize = at.cornerSize; }
      if (commaSizeCache.size >= 64) commaSizeCache.clear();
      commaSizeCache.set(sk, cachedSz);
    }
    print.size = cachedSz.size; print.shift = cachedSz.shift || []; print.cornerSize = cachedSz.cornerSize;
  }
  function figureTheta() {
    if (!isMotif(print.kind) || !figured(print.kind) || !print.shift.some((s) => s)) return print.theta;
    return print.theta.map((t, i) => (t || 0) + (print.shift[i] || 0));
  }

  return { ensureCommas, layCorners, sizeFigures, figureTheta };
}
