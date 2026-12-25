// pane-report.js — what the pane drew: the record the disc keeps of its last picture (src/disc.js, `drew`), which the
// pane's readers answer from (D.blurInfo, D.lodInfo, D.lodState, D.renderPath, D.marks, D.marksShown, D.commaStats,
// D.chainGL, D.canReprojectGL) and redrawGL draws again from; and two of those answers, made from it (blurInfoOf,
// lodStateOf). Its fields were thirteen lets of createDisc until the painters' lane P1, step 4
// (docs/reports/refactor/design/spec-painters.md, section 2, DREW): `lastRenderPath` is `drew.renderPath`, and so on,
// and `markStats`, `pendingMarkStats`, `shownRef` and `commaStats` keep their names. Each is written where its let was
// written and read where it was read: nothing more is kept, nothing is cleared that was not.

/**
 * The record's fields, in order:
 *   renderPath                   the painter of the last picture, the word the telemetry keeps: '2d', '2d-blur',
 *                                'chain-gl', 'domain-gl', 'sphere-gl' or 'reproj'
 *   patScale                     the scale of the 2D pool the picture went through, 1 where it went through none
 *   usedRimOnly                  #c2 holds the rim alone and the GL the rest: the picture may be moved (D.reprojectGL)
 *   unblurredMarks               the globe's marks drawn sharp over its shutter
 *   lod, drsTier, coarseCollar   the detail the last draw was asked for
 *   domainOpts, domainInfo       the folding pass's options and answer where it drew; null where it did not
 *   markStats, pendingMarkStats  what the last picture marked, or what to count it from when asked (D.marks)
 *   shownRef                     what of the group's marks the last picture was handed (D.marksShown)
 *   commaStats                   how the last picture drew its commas (D.commaStats)
 */
export const DREW = Object.freeze(['renderPath', 'patScale', 'usedRimOnly', 'unblurredMarks', 'lod', 'drsTier', 'coarseCollar', 'domainOpts', 'domainInfo', 'markStats', 'pendingMarkStats', 'shownRef', 'commaStats']);

/** A disc's record before its first draw: the thirteen lets' first values, its two counts made anew for each disc. */
export function createDrew() {
  return {
    renderPath: '2d',
    patScale: 1.0,
    usedRimOnly: false,
    unblurredMarks: false,
    lod: 0,
    drsTier: 0,
    coarseCollar: false,
    domainOpts: null,
    domainInfo: null,
    markStats: { n: {}, big: {}, dots: 0 },
    pendingMarkStats: null,
    shownRef: null,
    commaStats: { round: 0, plain: 0, sizes: [], maxSpanFrac: 0 },
  };
}

/**
 * What D.blurInfo answers (src/disc.js): the folding pass's answer where it drew the last picture, else chain-gl's
 * own (its blurInfo, while its canvas shows), else a shutter that is shut; marked where the globe's marks were drawn
 * sharp over its shutter. D.blurInfo's lines as they stood (P1 step 5), the record and chain-gl handed in.
 */
export function blurInfoOf(drew, chainGL) {
  const base = drew.domainInfo || (chainGL && chainGL.isActive && chainGL.isActive() && chainGL.blurInfo ? chainGL.blurInfo() : { blurActive: false, blurTaps: 0, blurPasses: 0, drewCones: false, drsScale: 1.0, pxPerCss: 0 });
  return drew.unblurredMarks ? { ...base, unblurredMarks: true } : base;
}

/**
 * The same while a view of copies laid round the pane (page-copies.js) has a shutter of its own on: the pane's answer `b` with that shutter's
 * numbers. The marks are exposed where the view took them through its shutter, or where the pane took them through one of its own (`path`, its
 * renderPath), as it does on a flat surface's ball: until Thu 24 Dec 2026 nobody said so, and every moving picture of the Clocks there counted
 * as a severe ghost. (The moments stand over the exposure's whole length, so over one step there are that many fewer.)
 */
export function blurInfoUnder(view, b, path) {
  const taps = view.shuttered();
  if (!taps) return b;
  const marked = view.exposedMarks() || path === '2d-blur', steps = view.shutterSteps() || 1;
  return { ...b, blurActive: true, blurTaps: taps, effectiveTaps: Math.max(1, Math.floor(taps / steps)), blurPasses: view.shutterPasses(), blurSteps: steps, marksInTex: marked, drewCones: marked };
}

/** Was the last picture exposed to its motion? By the pattern's pane (page-pane.js) where it is the one that draws, else by the disc. */
export const lastExposed = (paneOn, pane, disc) => (paneOn && pane && pane.state().glInfo
  ? !!pane.state().glInfo.blurActive
  : !!(disc.blurInfo && disc.blurInfo().blurActive));

/**
 * What D.lodState answers (src/disc.js): the last picture's scale, its ppt, and why it was drawn at less than full
 * detail, from what D.blurInfo answered (`bi`, asked through D so that the Clocks' answer, which page-copies.js puts in its
 * place, reaches it) and the record. D.lodState's lines as they stood but its first, which asked D.blurInfo (P1 step
 * 5).
 */
export function lodStateOf(bi, drew) {
  const path = drew.renderPath || '2d';
  const reprojected = path === 'reproj';
  let drsScale = Number.isFinite(bi.drsScale) && bi.drsScale > 0 ? bi.drsScale : 1.0;
  if (path === '2d-blur' || path === '2d') {
    drsScale = Math.min(drsScale, Number.isFinite(drew.patScale) && drew.patScale > 0 ? drew.patScale : 1.0);
  }
  let ppt = +(1 / Math.max(0.1, drsScale)).toFixed(3);
  if (path === 'sphere-gl' && Number.isFinite(bi.ppt) && bi.ppt > 0) {
    ppt = +bi.ppt.toFixed(3);
  } else if (path === 'domain-gl') {
    if (Number.isFinite(bi.ppt) && bi.ppt > 0) {
      ppt = +Math.max(bi.ppt, 1 / Math.max(0.1, drsScale)).toFixed(3);
    } else if (Number.isFinite(bi.atlasPpt) && bi.atlasPpt > 0) {
      ppt = +Math.max(1 / bi.atlasPpt, 1 / Math.max(0.1, drsScale)).toFixed(3);
    }
  }
  const scale = +Math.min(1, Math.max(0.05, Math.min(drsScale, ppt > 1 ? 1 / ppt : 1))).toFixed(3);
  const domainStretched = path === 'domain-gl' && ppt > 1.15;
  const sphereStretched = path === 'sphere-gl' && ppt > 1.15;
  // The domain painter bakes the original curves once. A speed hint
  // alone changes neither its sampling nor the resolution of its target.
  const drsActive = drsScale < 0.985 || (path !== 'domain-gl' && (drew.drsTier > 0 || drew.lod >= 0.25));
  const poolReduced = (path === '2d-blur' || path === '2d') && drew.patScale < 0.985;
  const causes = [];
  if (drsActive && !poolReduced) causes.push('drs');
  if (poolReduced) causes.push('2d-pool');
  const coarseCollar = drew.coarseCollar || (path !== 'domain-gl' && drew.lod >= 0.25);
  if (coarseCollar) causes.push('coarse-collar');
  if (domainStretched) causes.push('domain-stretch');
  if (sphereStretched) causes.push('sphere-tex');
  if (reprojected) causes.push('reproj');
  const reduced = causes.length > 0;
  return {
    reduced,
    scale,
    ppt,
    drsTier: drew.drsTier | 0,
    coarseCollar,
    domainStretched,
    reprojected,
    renderPath: path,
    source: reduced ? causes.join(',') : 'full',
  };
}
