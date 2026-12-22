// page-edge-band.js — the meter's look at the picture's leading edge (edge-color-band.js): on a flat surface in a fast
// slide, does the band along the edge that the motion goes to show another colour's strokes. It is asked at the end of a
// frame, reads a strip of the pane's own canvas a few frames later, and what it finds is an anomaly in the page's report.

import { createEdgeBandProbe, leadingEdgeOfMotion } from './edge-color-band.js';

export function createPageEdgeBand({ page, stage2, disc, shown2, pageFidelity, fstate }) {
  const edgeBandProbe = createEdgeBandProbe();

  function probeEdgeBand(t, activeDraw, blurNow) {
    const motNow = fstate.motion;
    if (!(shown2() && activeDraw && blurNow && motNow && motNow.kind === 'E' && motNow.X && motNow.lattice && motNow.lattice.mode > 0 && !(disc.euclidGeom?.()?.chartId > 0) && disc.renderPath?.() === '2d-blur' && pageFidelity.fidelity && edgeBandProbe.ready(t))) return;
    const scNow = disc.scaleE || 0;
    const vxCss = (motNow.X.br || 0) * scNow, vyCss = (motNow.X.bi || 0) * scNow;
    const travelCssPx = Math.max(Math.abs(vxCss), Math.abs(vyCss)) * (motNow.open || 0);
    if (!(travelCssPx >= 2.5)) return;
    const glCanvas = stage2 && stage2.querySelector ? stage2.querySelector('.chain-gl') : null;
    if (!(glCanvas && glCanvas.width >= 32 && glCanvas.height >= 32 && glCanvas.style.visibility !== 'hidden')) return;
    const boxW = disc.rect?.()?.width || glCanvas.clientWidth || glCanvas.width;
    const dprNow = boxW > 0 ? glCanvas.width / boxW : 1;
    const mSnap = page.view.m, printKindSnap = page.print.kind || '';
    const edge = leadingEdgeOfMotion(vxCss, vyCss);
    const bandCssPx = Math.max(4, Math.min(10, Math.round(travelCssPx)));
    edgeBandProbe.sample(t, glCanvas, {
      edge,
      dpr: dprNow,
      bandCssPx,
      valid: () => shown2() && page.view.m === mSnap && (page.print.kind || '') === printKindSnap,
      done: (hit) => {
        pageFidelity.fidelity.recordAnomaly('edge-color-band', {
          edge: hit.edge,
          flipCssPx: hit.flipCssPx,
          excessCssPx: hit.excessCssPx,
          flipShare: hit.flipShare,
          travelCssPx: +travelCssPx.toFixed(1),
          source: printKindSnap,
          cooldownMs: 2000,
        });
      },
    });
  }

  return { probeEdgeBand };
}
