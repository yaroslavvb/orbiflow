// One frame, one timing account. The bar and shutter read the same object
// that feeds the episode. Browser timing is an estimate of presentation.
import { destination, token } from './delivery.js';
import { timing } from './timing.js';

function deviceInfo({ navigator: nav = {}, screen, matchMedia }) {
  const ua = (nav.userAgent ?? '').slice(0, 220);
  const touch = !!(nav.maxTouchPoints || matchMedia?.call(globalThis, '(pointer:coarse)').matches);
  const ipad = /iPad/.test(ua) || (touch && /Macintosh/.test(ua));
  const os = ipad
    ? 'iPadOS'
    : /iPhone/.test(ua)
      ? 'iOS'
      : /Android/.test(ua)
        ? 'Android'
        : /Mac/.test(ua)
          ? 'macOS'
          : /Windows/.test(ua)
            ? 'Windows'
            : /Linux/.test(ua)
              ? 'Linux'
              : '';
  const browser = /Edg/.test(ua)
    ? 'Edge'
    : /Firefox|FxiOS/.test(ua)
      ? 'Firefox'
      : /Chrome|CriOS/.test(ua)
        ? 'Chrome'
        : /Safari/.test(ua)
          ? 'Safari'
          : '';
  const model = ipad ? 'iPad' : (ua.match(/Pixel [^;)]+?(?= Build|[;)])/)?.[0] ?? '');
  const formFactor = ipad
    ? 'tablet'
    : /iPhone|Mobile/.test(ua)
      ? 'phone'
      : touch && screen
        ? Math.min(screen.width, screen.height) < 600
          ? 'phone'
          : 'tablet'
        : 'desktop';
  return {
    ua,
    touch,
    os,
    browser,
    model,
    formFactor,
    deviceClass: formFactor,
    gpuClass: formFactor,
    autoName: [model || os, browser].filter(Boolean).join(' · '),
    hardwareConcurrency: nav.hardwareConcurrency,
    deviceMemory: nav.deviceMemory,
  };
}

export function telemetry(buildId, { enabled = true, env = globalThis, transport } = {}) {
  const dest = destination(env, enabled, transport);
  const device = deviceInfo(env);
  const sessionId = token(),
    history = [],
    account = timing();
  let last,
    moving = false,
    batch,
    closed = false;

  function seal(reason) {
    if (!batch) return;
    const { first, frames, actions, skipEvents, min, max, cpu, interval, taps } = batch;
    const { beat, view, now } = last;
    const durationMs = Math.round(now - first.now);
    const skips = last.skips - batch.baseline;
    const episodeId = sessionId + '_' + first.id;
    const motion = actions.filter((a) =>
      ['pan', 'turn', 'wheel', 'zoom', 'pinch', 'play', 'drag', 'fling'].includes(a),
    );
    const entry = {
      ...dest.page,
      buildId,
      sessionId,
      episodeId,
      sealId: episodeId,
      metricVersion: 2,
      ts: batch.start + durationMs,
      episodeStartTs: batch.start,
      durationMs,
      reason,
      device: { ...device, vp: env.innerWidth + 'x' + env.innerHeight, dpr: env.devicePixelRatio ?? 1 },
      ...view,
      urlHash: view.hash,
      startUrlHash: first.view.hash,
      frames,
      skips,
      totalSkips: last.skips,
      lostPictures: skips,
      skipRule: 2,
      skipRuns: batch.runs,
      stood: batch.stood,
      fpsMotion: batch.stood.ms
        ? (1000 * batch.stood.by.slice(1).reduce((a, b) => a + b)) / batch.stood.ms
        : null,
      fps: last.fps,
      hz: beat.hz,
      pacerDiv: beat.div,
      drawHz: beat.drawHz,
      actions,
      primaryAction: motion[0] ?? actions[0] ?? 'ambient',
      skipEvents,
      causes: { clock: skips },
      frameWorkMaxMs: cpu,
      intervalWorstMs: interval,
      gpuMetrics: { ...last.gpu, shutTaps: taps },
      diagnostics: { zoomRange: { start: first.view.zoom, min, max, end: view.zoom } },
    };
    batch = null;
    history.push(entry);
    if (history.length > 40) history.shift();
    dest.send?.(entry);
  }

  function record(frame) {
    if (closed || env.document?.hidden) return frame;
    const { beat, view, active, action, now } = frame;
    const prev = last?.view;
    if (
      prev &&
      (prev.sig !== view.sig ||
        prev.chart !== view.chart ||
        prev.print !== view.print ||
        last.gpu.simRes !== frame.gpu.simRes ||
        last.gpu.dyeRes !== frame.gpu.dyeRes)
    ) {
      seal('scene');
      moving = false;
    }
    batch ??= {
      stood: { hz: beat.hz, by: [0, 0, 0, 0, 0], ms: 0 },
      runs: 0,
      first: frame,
      start: Date.now(),
      baseline: account.skips(),
      frames: 0,
      actions: [],
      skipEvents: [],
      min: view.zoom,
      max: view.zoom,
      cpu: 0,
      interval: 0,
      taps: 0,
    };
    account.stamp(frame, active && moving ? last : null, batch);
    moving = active;
    last = frame;
    batch.frames++;
    batch.min = Math.min(batch.min, view.zoom);
    batch.max = Math.max(batch.max, view.zoom);
    batch.cpu = Math.max(batch.cpu, frame.cpuMs);
    batch.taps = Math.max(batch.taps, frame.exposure.samples);
    const { actions } = batch;
    if (action && action !== 'ambient' && actions.length < 16 && !actions.includes(action)) {
      actions.push(action);
    }
    if (now - batch.first.now >= 60000) seal('periodic');
    return frame;
  }

  function hide(event) {
    if (event.type !== 'pagehide' && !env.document.hidden) return;
    moving = false;
    seal(event.type === 'pagehide' ? 'pagehide' : 'hidden');
    dest.flush?.();
  }
  env.document?.addEventListener('visibilitychange', hide);
  env.addEventListener?.('pagehide', hide);
  function close() {
    if (closed) return;
    closed = true;
    env.document?.removeEventListener('visibilitychange', hide);
    env.removeEventListener?.('pagehide', hide);
    seal('close');
    dest.close?.();
  }
  return { record, close, latest: () => last, episodes: () => history.slice() };
}
