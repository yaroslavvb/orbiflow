// One frame, one timing account. The bar and shutter read the same object
// that feeds the episode. Browser timing is an estimate of presentation.
import { createSkipAccount, wholeRate } from '../src/skip-account.js';
import { createTelemetryTransport } from '../src/telemetry-transport.js';
import {
  classifyHost, collectDeviceInfo, deviceViewport, episodeProducer, formatSkipAccount,
  normalizeViewSnapshot, parseSkipLogParam, randomToken, resolvePrimaryAction,
  safeStorageGet, safeStorageSet, DEFAULT_TELEMETRY_ENDPOINT, METRIC_VERSION,
  INTERACTION_ACTIONS, MAX_ACTIONS_PER_EPISODE, SKIP_LOG_DEVICE_ID_KEY, SKIP_LOG_DISABLED_KEY, SKIP_LOG_MAX_ENTRIES,
} from '../src/skip-log-format.js';

const app = 'orbiflow-minimal-slow';
const space = 'https://7af71966-39c9-4879-b3ff-f2dc1d227d9d.spacesheep.app';

function destination(env, enabled, transport) {
  const { location: loc = {}, navigator: nav } = env;
  const producer = () => episodeProducer(loc.search, loc.hash, nav?.webdriver);
  const allowed = () => producer() === 'human' && parseSkipLogParam(loc.search, loc.hash) === null;
  const live = loc.origin === space || (loc.origin === 'https://yaroslavvb.github.io' &&
    loc.pathname.startsWith('/orbiflow/' + app + '/'));
  const page = { app, host: classifyHost(loc.hostname, loc.protocol), producer: producer() };
  if (!enabled || !live || !allowed()) return { page };
  let storage;
  try { storage = env.localStorage; } catch { /* private tab */ }
  if (safeStorageGet(storage, SKIP_LOG_DISABLED_KEY) === '1') return { page };
  page.deviceId = safeStorageGet(storage, SKIP_LOG_DEVICE_ID_KEY) || 'dev_' + randomToken();
  safeStorageSet(storage, SKIP_LOG_DEVICE_ID_KEY, page.deviceId);
  page.origin = loc.origin;
  // Share the visitor's existing device key. Never consume the full
  // viewer's saved outbox, overrides or pending retries.
  // Reproduction links are local for their entire visit, even after the
  // viewer replaces the incoming fragment with its canonical camera link.
  const check = () => { if (!allowed()) enabled = false; };
  env.addEventListener?.('hashchange', check);
  const out = transport({
    hostname: loc.hostname, defaultEndpoint: DEFAULT_TELEMETRY_ENDPOINT, isPaused: () => !enabled,
  });
  return {
    page,
    send: entry => { if (enabled && allowed()) out.sendToCollector(entry, entry.reason); },
    flush: () => out.flushSendQueue({ preferBeacon: true }),
    close() { env.removeEventListener?.('hashchange', check); out.close(); },
  };
}

export function telemetry(buildId, { enabled = true, env = globalThis, transport = createTelemetryTransport } = {}) {
  const dest = destination(env, enabled, transport);
  const device = collectDeviceInfo({ navigator: env.navigator });
  const sessionId = randomToken(), history = [], account = createSkipAccount();
  let last, moving = false, batch, before, closed = false;

  function seal(reason) {
    if (!batch) return;
    const { first, frames, actions, skipEvents, min, max, cpu, interval, taps } = batch;
    const { beat, view, now } = last;
    const durationMs = Math.round(now - first.now);
    const accountDelta = formatSkipAccount({ stood: account.stood(), lostPictures: account.places() }, before, frames);
    before = accountDelta.counts;
    const skips = last.skips - batch.baseline;
    const episodeId = sessionId + '_' + first.id;
    const motion = actions.filter(a => INTERACTION_ACTIONS.has(a) || a === 'turn');
    const entry = {
      ...dest.page, buildId, sessionId, episodeId, sealId: episodeId, metricVersion: METRIC_VERSION,
      ts: batch.start + durationMs, episodeStartTs: batch.start, durationMs, reason,
      device: { ...device, ...deviceViewport(env) },
      ...normalizeViewSnapshot({ ...view, url: view.hash }),
      startUrlHash: first.view.hash, frames, skips, totalSkips: last.skips, ...accountDelta.fields,
      fps: last.fps, hz: beat.hz, pacerDiv: beat.div, drawHz: beat.drawHz,
      actions, primaryAction: resolvePrimaryAction({ actions: motion, view, frames, reason }),
      skipEvents, causes: { clock: skips }, frameWorkMaxMs: cpu, intervalWorstMs: interval,
      gpuMetrics: { ...last.gpu, shutTaps: taps }, diagnostics: { zoomRange: { start: first.view.zoom, min, max, end: view.zoom } },
    };
    batch = null;
    history.push(entry);
    if (history.length > SKIP_LOG_MAX_ENTRIES) history.shift();
    dest.send?.(entry);
  }

  function record(frame) {
    if (closed || env.document?.hidden) return frame;
    const { beat, view, active, action, id, now } = frame;
    const prev = last?.view;
    if (prev && (prev.sig !== view.sig || prev.chart !== view.chart || prev.print !== view.print ||
        last.gpu.simRes !== frame.gpu.simRes || last.gpu.dyeRes !== frame.gpu.dyeRes)) {
      seal('scene');
      moving = false;
    }
    batch ??= {
      first: frame, start: Date.now(), baseline: account.skips(), frames: 0, actions: [], skipEvents: [],
      min: view.zoom, max: view.zoom, cpu: 0, interval: 0, taps: 0,
    };
    account.pace(beat.nominalMs, beat.div, 1000 / 60);
    frame.lost = 0;
    if (active && moving) {
      const clockMs = now - last.now;
      frame.lost = account.take(id, account.frame(id, now));
      account.stand(account.stoodMs(id));
      batch.interval = Math.max(batch.interval, clockMs);
      if (frame.lost && batch.skipEvents.length < 12) batch.skipEvents.push({
        tRelMs: now - batch.first.now, cause: 'clock', clockMs, refreshes: frame.lost,
      });
    } else account.start(id, now);
    frame.skips = account.skips();
    frame.fps = active ? wholeRate(account.fps()) : null;
    moving = active;
    last = frame;
    batch.frames++;
    batch.min = Math.min(batch.min, view.zoom);
    batch.max = Math.max(batch.max, view.zoom);
    batch.cpu = Math.max(batch.cpu, frame.cpuMs);
    batch.taps = Math.max(batch.taps, frame.exposure.samples);
    const { actions } = batch;
    if (action && action !== 'ambient' && actions.length < MAX_ACTIONS_PER_EPISODE && !actions.includes(action)) {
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
