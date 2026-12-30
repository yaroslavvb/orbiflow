// page-tiler.js — the surface's list of tiles is kept in step with the camera where no scene is built that would do so
// (the folding painter draws without one): it is then made again in a task of its own, before the next scene wants it.

import { later } from './loop.js';
import { straightRim } from './chart-kinds.js';
import { isRingChart } from './ring-chart.js';

const TILER_SYNC_COSH = Math.cosh(0.12);

export function createPageTiler({ page, activeChart, sceneCtrl }) {
  const tilerSync = { model: null, epoch: 0, r: 4.2, cam: null };
  function noteTilerSceneBuilt(rVal) {
    const m = page.view.m;
    tilerSync.model = m || null;
    tilerSync.epoch = m && m.geo ? (m.geo.camEpoch || 0) : 0;
    tilerSync.cam = m && m.geo && m.geo.cam ? m.geo.cam.slice() : null;
    if (Number.isFinite(rVal) && rVal > 0) tilerSync.r = rVal;
  }
  function tilerNeedsSync() {
    const m = page.view.m;
    if (!m || m !== tilerSync.model || m.kind !== 'H' || m.st.elementary || !m.geo || !m._tiler) return false;
    if ((m.geo.camEpoch || 0) !== tilerSync.epoch) return true;                   // (Centre too, which lets the camera go: the list is made again at rest, before the next motion wants it)
    if (!m.geo.cam) return false;
    const p = tilerSync.cam, c = m.geo.cam;
    if (!p) return true;
    return (p[8] * c[8] - p[6] * c[6] - p[7] * c[7]) > TILER_SYNC_COSH;
  }
  /** (round a tube's ring nothing is kept: its few tiles are listed anew each time, and by no walk that goes as far as they stand: tile-walk.js, tilesRound) */
  const keepsNone = (chart) => straightRim(chart) || isRingChart(chart);
  function scheduleTilerEpochSyncIfNeeded(chartNow) {
    if (keepsNone(chartNow) || !tilerNeedsSync()) return;
    later('tiler.epochSync', () => {
      const m = page.view.m;
      if (keepsNone(activeChart()) || !tilerNeedsSync()) return;
      m._tiler.update(m.geo, tilerSync.r || Math.min(4.2, sceneCtrl.sceneRadius()), null, null, {
        needM: true,
        defer: (fn) => later('scene.ahead', fn, 1.4),
      });
      tilerSync.epoch = m.geo.camEpoch || 0;
      tilerSync.cam = m.geo.cam ? m.geo.cam.slice() : null;
    }, 2.0);
  }
  /** As the plan has it (planTiler, planRedraw): the list wants making again, or the scene just built is the list's own. */
  function tendTiler(tiler, chartNow, rVal) {
    if (tiler === 'sync') scheduleTilerEpochSyncIfNeeded(chartNow);
    else if (tiler === 'note') noteTilerSceneBuilt(rVal);
  }

  return { tendTiler };
}
