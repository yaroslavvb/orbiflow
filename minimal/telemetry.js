// Report the moving pictures of a visit, once the account has judged them. The
// bar and the shutter read the same pictures. Whatever nobody measured is left
// out, for a zero would read as a good result.
import { destination, token } from './delivery.js';
import { total } from './math.js';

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
    gpuClass = ipad ? 'tablet' : phone ? 'phone' : touch ? 'tablet' : 'desktop',
    autoName = [model || os, browser].filter(Boolean).join(' · ');
  return { ua, touch, os, browser, model, gpuClass, autoName };
}

// An episode keeps to one symbol, projection, pattern and grid of the flow.
// The sheet of ink follows the zoom, so it does not end one.
const subject = ({ view, gpu }) => [view.sig, view.chart, view.print, gpu.simRes].join();

export function telemetry(buildId, { enabled = true, env = globalThis, transport } = {}) {
  const dest = destination(env, enabled, transport);
  const device = deviceInfo(env);
  const sessionId = token(),
    history = [];
  let episode;

  // An episode is a list of pictures. Everything that goes on the wire is
  // worked out from it once the episode is over.
  function seal(reason) {
    if (!episode) return;
    const { start, frames } = episode,
      [first, last] = [frames[0], frames.at(-1)];
    const { view, beat } = last;
    const durationMs = Math.round(last.now - first.now);
    const count = (test) => frames.filter(test).length;
    const lost = frames.filter((f) => f.lost),
      ms = total(frames.map((f) => Math.min(f.ms, 1000))), // as a stop counts
      lostPictures = total(lost.map((f) => f.lost)),
      picture = 1000 / beat.drawHz,
      far = frames.filter((f) => f.step >= 3),
      zooms = frames.map((f) => f.view.zoom);
    // Each key gets the value that its part of all measurements does not exceed.
    function spread(read, parts) {
      const list = frames.map(read).filter((x) => x > 0 && x < Infinity);
      list.sort((a, b) => a - b);
      return Object.fromEntries(
        Object.entries(parts).map(([key, part]) => [key, list[Math.ceil(part * list.length) - 1]]),
      );
    }
    const causes = { clock: 0 };
    for (const f of lost) causes[f.cause] = (causes[f.cause] ?? 0) + f.begun;
    const actions = [...new Set(frames.map((f) => f.action))].filter((a) => a !== 'ambient').slice(0, 16);
    const entry = {
      ...dest.page,
      buildId,
      sessionId,
      sealId: sessionId + '_' + first.id,
      metricVersion: 2,
      ts: start + durationMs,
      durationMs,
      reason,
      device: { ...device, vp: env.innerWidth + 'x' + env.innerHeight, dpr: env.devicePixelRatio ?? 1 },
      ...view,
      urlHash: view.hash,
      startUrlHash: first.view.hash,
      frames: frames.length,
      skips: total(frames.map((f) => f.begun)),
      totalSkips: last.skips,
      lostPictures,
      skipRule: 2,
      skipRuns: count((f, i) => f.lost && !frames[i - 1]?.lost),
      stood: {
        hz: beat.hz,
        by: [0, 1, 2, 3, 4].map((n) => count((f) => Math.min(4, Math.round(f.ticks)) === n)),
        ms,
      },
      fps: beat.drawHz - (1000 * lostPictures) / (ms || 1),
      fpsMotion: ms ? (1000 * count((f) => f.ticks > 0)) / ms : null,
      hz: beat.hz,
      pacerDiv: beat.div,
      drawHz: beat.drawHz,
      actions,
      primaryAction: actions.find((a) => motions.includes(a)) ?? actions[0] ?? 'ambient',
      // The page knows its own times. What the display did with a picture that
      // was in time it cannot see.
      by: 'handover',
      causes,
      skipEvents: lost.slice(0, 12).map((f) => ({
        tRelMs: f.now - first.now,
        cause: f.cause,
        n: f.begun,
        lost: f.lost,
        clockMs: f.ms,
        handedMs: f.taken.ms,
        gpuMs: f.work.ms,
      })),
      slowFrames: count((f) => f.ms > 1.5 * picture),
      verySlowFrames: count((f) => f.ms > 2 * picture),
      ...spread((f) => f.ms, {
        intervalP50Ms: 0.5,
        intervalP95Ms: 0.95,
        intervalP99Ms: 0.99,
        intervalWorstMs: 1,
      }),
      ...spread((f) => f.taken.ms, { handoverUsualMs: 0.5, handoverMaxMs: 1 }),
      ...spread((f) => f.cpuMs, { frameWorkUsualMs: 0.5, frameWorkMaxMs: 1 }),
      // How far the picture goes from one to the next, and how long its blur is.
      ...spread((f) => f.step, { ghostStepPx: 1 }),
      ...spread((f) => f.exposure.pixels, { mprtBlurPx: 1 }),
      ...spread((f) => (1000 * f.step) / f.ms, { scrollVelPx: 1 }),
      ghostSamples: frames.length,
      ghostMovingFrames: far.length,
      ghostShutterFrames: far.filter((f) => f.exposure.pixels).length,
      gpuMetrics: {
        ...last.gpu,
        source: 'minimal',
        timerSupported: frames.some((f) => f.work.ms > 0),
        gpuTimerSamples: count((f) => f.work.ms > 0),
        ...spread((f) => f.work.ms, { gpuMsP50: 0.5, gpuMsP95: 0.95, gpuMsMax: 1 }),
        ...spread((f) => f.exposure.samples, { shutTaps: 1 }),
      },
      diagnostics: {
        skipBreakdown: { gpuBackpressure: causes.gpu ?? 0, displayExternal: causes.screen ?? 0 },
        ui: { pageTimingOnly: !last.watched, screenHz: beat.hz },
        zoomRange: { start: zooms[0], min: Math.min(...zooms), max: Math.max(...zooms), end: view.zoom },
      },
    };
    episode = null;
    if (history.push(entry) > 40) history.shift();
    dest.send?.(entry);
  }

  // Take a picture that the account has judged. At rest there is nothing to
  // report, and a long rest ends an episode.
  function record({ views, uniforms, ...note }) {
    const last = episode?.frames.at(-1);
    if (!note.active) {
      if (note.now - last?.now > 5000) seal('idle');
      return;
    }
    if (last && subject(last) !== subject(note)) seal('scene');
    episode ??= { start: Date.now(), frames: [] };
    episode.frames.push(note);
    if (note.now - episode.frames[0].now >= 60000) seal('periodic');
  }

  function close(reason) {
    seal(reason);
    dest.flush?.();
  }
  return { record, close, episodes: () => history.slice() };
}
