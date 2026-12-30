// Report the moving pictures of a visit, once the account has judged them. The status
// line reads the same pictures. Whatever nobody measured is left out, for a zero would
// read as a good result.
import { destination, randomId } from './delivery.js';
import { total } from '../math.js';

const motions = ['drag', 'pinch', 'wheel', 'zoom', 'turn', 'play'];

// The collector finds the system and the browser in the name that the browser gives itself. It
// does not know our app by it, nor a phone from a tablet.
function deviceInfo({ navigator: nav, screen, innerWidth, innerHeight, devicePixelRatio: dpr }) {
  const ua = nav.userAgent?.replace('Android 10; K', 'Android'); // Chrome says so on every phone
  const touch = nav.maxTouchPoints > 0;
  const gpuClass = !touch ? 'desktop' : Math.min(screen.width, screen.height) < 600 ? 'phone' : 'tablet';
  const browser = /OrbiflowMini/.test(ua) ? 'App' : undefined;
  return { ua, touch, gpuClass, browser, vp: innerWidth + 'x' + innerHeight, dpr };
}

// Each key gets the value that its part of all measurements does not exceed. A minute has
// some thousands of each, and an array of doubles sorts them within the time of a picture.
function spread(values, parts) {
  const list = Float64Array.from(values.filter((x) => x > 0 && x < Infinity)).sort();
  return Object.fromEntries(
    Object.entries(parts).map(([key, part]) => [key, list[Math.ceil(part * list.length) - 1]]),
  );
}
// What some pictures in a row amount to, under the names that the collector knows. It
// drops any other without a word. They stand in collector/src/stats-ingest.js.
function summary(pictures) {
  const [first, last] = [pictures[0], pictures.at(-1)];
  const { beat } = last;
  const { hash, ...view } = last.view;
  const count = (test) => pictures.filter(test).length;
  const of = (read, parts) => spread(pictures.map(read), parts);
  const lost = pictures.filter((p) => p.lost);
  const lostPictures = total(lost.map((p) => p.lost));
  const ms = total(pictures.map((p) => Math.min(p.ms, 1000))); // as a stop counts
  const due = 1000 / beat.drawHz;
  const zooms = pictures.map((p) => p.view.zoom);
  const actions = [...new Set(pictures.map((p) => p.action))].filter((a) => a !== 'ambient').slice(0, 16);
  const causes = { clock: 0 };
  for (const p of lost) causes[p.cause] = (causes[p.cause] ?? 0) + p.begun;
  return {
    ...view,
    urlHash: hash,
    startUrlHash: first.view.hash,
    frames: pictures.length,
    skips: total(pictures.map((p) => p.begun)),
    totalSkips: last.skips,
    lostPictures,
    skipRule: 2, // a skip is one picture. skipRuns has the older count, of late runs
    skipRuns: count((p, i) => p.lost && !pictures[i - 1]?.lost),
    stood: {
      hz: beat.hz,
      by: [0, 1, 2, 3, 4].map((n) => count((p) => Math.min(4, Math.round(p.ticks)) === n)),
      ms,
    },
    fps: beat.drawHz - (1000 * lostPictures) / (ms || 1),
    fpsMotion: ms ? (1000 * count((p) => p.ticks > 0)) / ms : null,
    hz: beat.hz,
    pacerDiv: beat.div,
    drawHz: beat.drawHz,
    actions,
    primaryAction: actions.find((a) => motions.includes(a)) ?? actions[0] ?? 'ambient',
    // The page found these by its own times. What only a program at the screen could tell
    // has the cause 'screen'.
    by: 'handover',
    causes,
    skipEvents: lost.slice(0, 12).map((p) => ({
      tRelMs: p.now - first.now,
      cause: p.cause,
      n: p.begun,
      lost: p.lost,
      clockMs: p.ms,
      handedMs: p.taken.ms,
      gpuMs: p.work.ms,
    })),
    slowFrames: count((p) => p.ms > 1.5 * due),
    verySlowFrames: count((p) => p.ms > 2 * due),
    ...of((p) => p.ms, {
      intervalP50Ms: 0.5,
      intervalP95Ms: 0.95,
      intervalP99Ms: 0.99,
      intervalWorstMs: 1,
    }),
    ...of((p) => p.taken.ms, { handoverUsualMs: 0.5, handoverMaxMs: 1 }),
    ...of((p) => p.cpuMs, { frameWorkUsualMs: 0.5, frameWorkMaxMs: 1 }),
    // How far the picture goes from one to the next, and how long its blur is.
    ...of((p) => p.step, { ghostStepPx: 1 }),
    ...of((p) => p.blur, { mprtBlurPx: 1 }),
    ...of((p) => (1000 * p.step) / p.ms, { scrollVelPx: 1 }),
    gpuMetrics: {
      ...last.gpu,
      source: 'mini',
      gpuTimerSamples: count((p) => p.work.ms > 0),
      ...of((p) => p.work.ms, { gpuMsP50: 0.5, gpuMsP95: 0.95, gpuMsMax: 1 }),
      shutTaps: 1, // instants in a picture. The collector takes a number that is missing for a zero
    },
    diagnostics: {
      // A phone can refuse the shaders of a view, and the page then shows another one.
      jsErrors: last.refused.length,
      jsErrorMsgs: last.refused.map((text) => text.slice(0, 140)), // as much as the collector keeps
      skipBreakdown: { gpuBackpressure: causes.gpu ?? 0, displayExternal: causes.screen ?? 0 },
      ui: { pageTimingOnly: !last.watched },
      zoomRange: { start: zooms[0], min: Math.min(...zooms), max: Math.max(...zooms), end: view.zoom },
    },
  };
}

// An episode keeps to one symbol, chart, print and grid of the flow.
// The sheet of ink follows the zoom, so it does not end one.
const subject = ({ view, gpu }) => [view.sig, view.chart, view.print, gpu.simRes].join();

export function telemetry(buildId, env) {
  const { page, send } = destination(env);
  const sessionId = randomId();
  const history = [];
  let episode; // a list of pictures, and when it began

  function seal(reason) {
    if (!episode) return;
    const { start, pictures } = episode;
    const durationMs = Math.round(pictures.at(-1).now - pictures[0].now);
    const entry = {
      ...page,
      buildId,
      sessionId,
      sealId: sessionId + '_' + pictures[0].id,
      metricVersion: 2,
      ts: start + durationMs,
      durationMs,
      reason,
      device: deviceInfo(env),
      ...summary(pictures),
    };
    episode = null;
    if (history.push(entry) > 40) history.shift();
    send?.(entry);
  }

  // Take a picture that the account has judged. At rest there is nothing to
  // report, and a long rest ends an episode.
  function record({ pose, uniforms, smear, ...picture }) {
    const last = episode?.pictures.at(-1);
    if (!picture.active) {
      if (picture.now - last?.now > 5000) seal('idle');
      return;
    }
    if (last && subject(last) !== subject(picture)) seal('scene');
    episode ??= { start: Date.now(), pictures: [] };
    episode.pictures.push(picture);
    if (picture.now - episode.pictures[0].now >= 60000) seal('periodic');
  }

  return { record, seal, episodes: () => history.slice() };
}
