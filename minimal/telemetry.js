// One frame, one timing account. The bar and shutter read the same object
// that feeds the episode. Browser timing is an estimate of presentation.
import { destination, token } from './delivery.js';
import { interval } from './timing.js';

const systems = { iOS: /iPhone/, Android: /Android/, macOS: /Mac/, Windows: /Windows/, Linux: /Linux/ };
const browsers = { Edge: /Edg/, Firefox: /Firefox|FxiOS/, Chrome: /Chrome|CriOS/, Safari: /Safari/ };
const motions = ['drag', 'wheel', 'zoom', 'turn', 'play'];

function deviceInfo(env) {
  const { navigator: nav = {}, screen } = env;
  const ua = (nav.userAgent ?? '').slice(0, 220);
  const named = (list) => Object.keys(list).find((name) => list[name].test(ua)) ?? '';
  const touch = !!(nav.maxTouchPoints || env.matchMedia?.('(pointer:coarse)').matches);
  // An iPad calls itself a Macintosh, but no Mac has a touch screen.
  const ipad = /iPad/.test(ua) || (touch && /Macintosh/.test(ua));
  const phone = /iPhone|Mobile/.test(ua) || (touch && Math.min(screen.width, screen.height) < 600);
  const os = ipad ? 'iPadOS' : named(systems),
    browser = named(browsers),
    model = ipad ? 'iPad' : (ua.match(/Pixel [^;)]+?(?= Build|[;)])/)?.[0] ?? ''),
    formFactor = ipad ? 'tablet' : phone ? 'phone' : touch ? 'tablet' : 'desktop';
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

// An episode keeps to one symbol, projection, pattern and grid of the flow.
// The sheet of ink follows the zoom, so it does not end one.
const subject = ({ view, gpu }) => [view.sig, view.chart, view.print, gpu.simRes].join();

export function telemetry(buildId, { enabled = true, env = globalThis, transport } = {}) {
  const dest = destination(env, enabled, transport);
  const device = deviceInfo(env);
  const sessionId = token(),
    history = [];
  let skips = 0,
    gaps = [],
    last,
    previous,
    episode;

  // An episode is a list with a few numbers from each frame. Everything
  // that goes on the wire is worked out from it once the episode is over.
  function seal(reason) {
    previous = null; // The next picture has nothing to be late for.
    if (!episode) return;
    const { first, start, frames } = episode;
    const { view, beat } = last;
    const durationMs = Math.round(last.now - first.now);
    const episodeId = sessionId + '_' + first.id;
    const count = (test) => frames.filter(test).length;
    const all = (key) => frames.map((f) => f[key]);
    const sum = (key) => all(key).reduce((a, b) => a + b);
    const most = (key) => Math.max(...all(key));
    const lost = sum('lost'),
      ms = sum('ms');
    const actions = [...new Set(all('action'))].filter((a) => a !== 'ambient').slice(0, 16);
    const entry = {
      ...dest.page,
      buildId,
      sessionId,
      episodeId,
      sealId: episodeId,
      metricVersion: 2,
      ts: start + durationMs,
      episodeStartTs: start,
      durationMs,
      reason,
      device: { ...device, vp: env.innerWidth + 'x' + env.innerHeight, dpr: env.devicePixelRatio ?? 1 },
      ...view,
      urlHash: view.hash,
      startUrlHash: first.view.hash,
      frames: frames.length,
      skips: lost,
      totalSkips: last.skips,
      lostPictures: lost,
      skipRule: 2,
      skipRuns: count((f) => f.lost && !f.again),
      stood: {
        hz: first.beat.hz,
        by: [0, 1, 2, 3, 4].map((n) => count((f) => Math.min(4, f.ticks) === n)),
        ms,
      },
      fpsMotion: ms ? (1000 * count((f) => f.ticks > 0)) / ms : null,
      fps: last.fps,
      hz: beat.hz,
      pacerDiv: beat.div,
      drawHz: beat.drawHz,
      actions,
      primaryAction: actions.find((a) => motions.includes(a)) ?? actions[0] ?? 'ambient',
      skipEvents: frames
        .filter((f) => f.lost)
        .slice(0, 12)
        .map((f) => ({ tRelMs: f.now - first.now, cause: 'clock', clockMs: f.ms, refreshes: f.lost })),
      causes: { clock: lost },
      frameWorkMaxMs: most('cpuMs'),
      intervalWorstMs: most('ms'),
      gpuMetrics: { ...last.gpu, shutTaps: most('samples') },
      diagnostics: {
        zoomRange: {
          start: first.view.zoom,
          min: Math.min(...all('zoom')),
          max: most('zoom'),
          end: view.zoom,
        },
      },
    };
    episode = null;
    if (history.push(entry) > 40) history.shift();
    dest.send?.(entry);
  }

  function record(frame) {
    const { now, active, action, beat, cpuMs, view, exposure } = frame;
    if (last && subject(last) !== subject(frame)) seal('scene');
    if (!active) previous = null;
    const wait = previous ? interval(previous, frame) : { ms: 0, ticks: -1, lost: 0 };
    const again = previous?.lost > 0;
    const note = { ...wait, again, now, action, cpuMs, zoom: view.zoom, samples: exposure.samples };
    episode ??= { first: frame, start: Date.now(), frames: [] };
    episode.frames.push(note);

    const { lost } = note;
    skips += lost;
    gaps = previous ? [...gaps, note].filter((f) => f.lost && now - f.now < 1000) : [];
    const missing = gaps.reduce((n, f) => n + f.lost, 0);
    const fps = active ? Math.max(0, Math.round(beat.drawHz) - missing) : null;
    last = Object.assign(frame, { lost, skips, fps });
    if (now - episode.first.now >= 60000) seal('periodic');
    previous = active ? frame : null;
    return frame;
  }

  function leave(reason) {
    seal(reason);
    dest.flush?.();
  }
  env.document?.addEventListener('visibilitychange', () => env.document.hidden && leave('hidden'));
  env.addEventListener?.('pagehide', () => leave('pagehide'));
  return { record, close: () => leave('close'), latest: () => last, episodes: () => history.slice() };
}
