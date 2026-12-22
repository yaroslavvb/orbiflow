// page-collars.js — the features' collars: the rims that the strands are strung on, or the outlines round the figures.
// They are kept until the surface changes or a print wants others, and are walked in the frame that wants them. While a
// slider runs that walk is a shorter one, and the worker makes the full collars beside it.
//
//   collarsOf(f)   for the frame f (page-draw2.js), by the plan's answer (planCollar): were new ones made (`built`), and
//                  the ones in hand (`inHand`), whoever they were made for

import { request } from './loop.js';
import { perf } from './perf.js';
import { flag } from './flags.js';
import { encode } from './model.js';
import { geoWorker, serializeModel } from './geo-worker-client.js';
import { rimsMapToCollar } from './page-scene.js';
import { ask, planCollar } from './plan-pattern.js';

const NOOP_GPU = () => {};

export function createPageCollars({ page, fluid, fluidy, shown2, sceneCtrl, spans, answers, fstate }) {
  const { chainOf } = sceneCtrl;
  const { spanCollars } = spans;

  const workerCollarCache = { key: '', fast: false, collar: null };
  let geoWorkerSeq = 0;
  geoWorker.setOnResult((res) => {
    const m = page.view.m;
    if (!res || !res.ok || !res.rims || !m || m.kind !== 'H') return;
    const print = page.print;
    const curKey = (fluidy() && !fluid.hasDomain() ? 'chain' : print.kind) + '|' + encode(m);
    if (res.key !== curKey) return;
    const converted = rimsMapToCollar(res.rims, page.view.feats);
    workerCollarCache.key = res.key;
    workerCollarCache.fast = !!res.fast;
    workerCollarCache.collar = converted;
    if (page.pane.collarFor === curKey && page.pane.collarFast && !res.fast) {
      page.pane.collar = converted;
      page.pane.collarFor = curKey;
      page.pane.collarFast = false;
      fstate.fastCollar = false;
      if (shown2()) { page.pane.dirty2 = true; request(); }
    }
  });

  function collarsOf({ m, feats, print, base, key, t0, times }) {
    const { wantCollar, outlineStrands, fastCollar } = base;
    const { builtCollars, source, refine } = ask(planCollar(base, { key, worker: workerCollarCache, sliderWorker: flag('slider.worker') }), answers);
    if (builtCollars) {
      perf.startSpan(spanCollars);
      try {
        page.pane.collar = source === 'worker' ? workerCollarCache.collar
          : chainOf({ ...(fastCollar ? { fast: true, slider: true } : null), ...(outlineStrands ? { outlines: true } : null) });
        page.pane.collarFor = key;
        page.pane.collarFast = fastCollar;
        times.collars = performance.now() - t0;
        if (refine) {
          const starts = {};
          for (const x of feats) starts[x.key] = print.theta[x.i] || 0;
          geoWorker.warmUp();
          geoWorker.submit({ key, m: serializeModel(m), starts, wantRims: true, wantDomain: false, seq: ++geoWorkerSeq });
        }
      } finally {
        perf.endSpan(spanCollars, NOOP_GPU);
      }
    } else times.collars = 0;
    if (!wantCollar) { page.pane.collarFast = false; fstate.fastCollar = false; }
    return { built: builtCollars, inHand: page.pane.collar };
  }

  return { collarsOf };
}
