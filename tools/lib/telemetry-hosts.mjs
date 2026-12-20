// telemetry-hosts.mjs — what tools/telemetry-hosts.mjs judges, apart from the browser: the page's two live
// addresses, the episodes in a posted body, and the verdict on what one address posted.

import { probeMode } from '../jerk-daily/lib/presentation.mjs';
import { reportedImage } from '../../collector/src/stats-ingest.js';
import { sanitizeLoadContext } from '../../collector/src/load-context.js';
import { sanitizePanDrift } from '../../collector/src/stats-ingest.js';
import { skipMeterReading } from '../jerk-daily/lib/skip-meter.mjs';

/** Orbiflow's two hosts, as a visitor opens them, and the name the page gives each to the collector. */
export const HOSTS = [
  { host: 'github-pages', url: 'https://yaroslavvb.github.io/orbiflow/', origin: 'https://yaroslavvb.github.io' },
  { host: 'spacesheep', url: 'https://spacesheep.dev/@yaroslavvb/orbiflow', origin: 'https://371a9822-e127-4920-b38b-4e5628a3b803.spacesheep.app' },
];

export const INGEST_PATH = '/api/ingest';
export const APP = 'orbiflow';

// A tab cannot change its own build. After a stale response the caller closes
// it without driving it, then we make a fresh visit. The HTML and update file
// share one wait budget. Never retry a failure on the build being checked.
export async function visitPublishedBuild(visit, build, { sleep, now = Date.now, waitMs = 330000 }) {
  const deadline = now() + waitMs;
  let delay = 5000;
  for (;;) {
    const seen = await visit(deadline);
    if (!build || !seen.state?.build || seen.state.build === build || seen.errors?.length) return seen;
    const left = deadline - now();
    if (left <= 0) return seen;
    await sleep(Math.min(delay, left)); // one final look when the budget expires
    delay = Math.min(45000, delay * 2);
  }
}

/** Every episode in a posted body: the page posts one episode, or `{ episodes: [...] }`. */
export function episodesIn(v, out = []) {
  if (Array.isArray(v)) { for (const x of v) episodesIn(x, out); return out; }
  if (v && typeof v === 'object') {
    if ('app' in v && 'host' in v) out.push(v);
    else for (const k of Object.keys(v)) episodesIn(v[k], out);
  }
  return out;
}

/** The episodes of a body given as text; an unreadable body has none. */
export function episodesOfBody(text) {
  try { return episodesIn(JSON.parse(text || 'null')); } catch { return []; }
}

/**
 * The verdict on one address. `seen` is what the browser found there:
 *   state    { build, endpoint, webdriver, origin, search, hash }   read in the page's own frame
 *   episodes [{ app, host, origin, buildId, reason, primaryAction }] every episode the page posted
 *   asked    true when the page had to be asked for its episode (nothing came by itself in time)
 *   beside   the build named by the small file that is published with the page ('' for none), which a tab left open
 *            asks for news (src/build-watch.js)
 * Returns the lines to print, each { ok, what }.
 */
export function verdict(target, seen, { build = '', requireLoad = false, requirePan = false, requireCounter = false, requireImage = false, requireProbe = false } = {}) {
  const lines = [];
  const say = (ok, what) => lines.push({ ok: !!ok, what });
  const st = seen.state;
  if (!st) { say(false, `the page never came up at ${target.url}`); return lines; }
  if (build) say(st.build === build, `the page shows build ${build}` + (st.build === build ? '' : ` (it shows ${st.build || 'none'})`));
  if (seen.skippedBuild && build && st.build !== build) return lines;
  const unasked = !/skiplog|endpoint/i.test(`${st.search || ''}${st.hash || ''}`);
  say(!!st.endpoint && unasked && st.webdriver === false,
    'the page started its telemetry by itself, with nothing asked in the address'
    + (st.endpoint ? '' : ' (it has no endpoint)') + (st.webdriver === false ? '' : ' (the browser still says it is driven: nothing is proved)'));
  // (a publish that leaves that file behind leaves every old tab untold, and nothing else shows it)
  if (seen.beside !== undefined) say(!!st.build && seen.beside === st.build, 'a tab left open on an older build is told of this one' + (seen.beside === st.build ? '' : ` (the file beside the page, orbiflow-coi-sw.js, names ${seen.beside ? `build ${seen.beside}` : 'no build'})`));
  const eps = seen.episodes || [];
  say(eps.length > 0 && !seen.asked,
    eps.length ? `it posted ${eps.length} episode${eps.length === 1 ? '' : 's'}${seen.asked ? ', but only when asked' : ' unasked'}: ${eps.map((e) => `${e.reason || '?'} (${e.primaryAction || '?'})`).join(', ')}`
      : 'it posted nothing');
  if (eps.length) {
    if (requireImage) {
      const images = eps.map(e => reportedImage(e));
      say(images.every(({ imageSamples, imageSource }) => imageSamples === 0 || (imageSamples > 0 && imageSource)),
        'completed image reads (' + images.map(x => x.imageSamples == null ? 'missing' :
          x.imageSamples + (x.imageSource ? ' ' + x.imageSource : '')).join(', ') + ')');
    }
    if (requireProbe) {
      const modes = eps.map(e => probeMode({ stood: e.stood }) ?? 'missing');
      say(!modes.includes('missing'), 'each episode reports browser timestamp mode (' + modes.join(', ') + ')');
    }
    if (requireCounter) {
      const meters = eps.map(e => skipMeterReading(e.diagnostics?.skipMeter));
      say(meters.every((m, i) => m && m.account === eps[i].totalSkips && (m.mode !== 'on' || m.canvas != null)),
        'each episode reports the cumulative skip counter and bar state (' + meters.map(m => m?.mode ?? 'missing').join(', ') + ')');
      // Pre-hitch builds painted raw skips. New builds may have many
      // missed pictures per hitch or only a late start on a given frame.
      const matches = (line, hitches, skips) => {
        const m = /^(?:—|[\d.]+) fps\*? · (\d+) (skips?|hitch(?:es)?) · \d+ pops?\b/.exec(line);
        return !!m && (hitches == null ? m[2].startsWith('skip') && +m[1] === skips
          : m[2].startsWith('hitch') && +m[1] === hitches);
      };
      say(eps.every((e, i) => {
        const ui = e.diagnostics?.ui, meter = meters[i];
        return matches(e.markFace, ui?.hitches, meter?.account) && ui?.screenHz > 0 &&
          typeof ui.pageTimingOnly === 'boolean' && !!ui.sharpnessGrade &&
          (meter.mode !== 'on' || matches(ui.paintedLine, ui.paintedHitches, meter.canvas));
      }), 'each episode carries the short reading, timing details and the last paint when visible');
    }
    if (requireLoad) {
      // Check the wire payload with the collector's allowlist. An explicit
      // lack of measurements is valid on a restricted browser or frame.
      const readings = eps.map(e => sanitizeLoadContext(e.diagnostics?.loadContext));
      const states = readings.map(r => r?.cpuPeak || r?.cpuStatus || 'missing');
      say(readings.every(r => r?.lagSamples != null && r.lagLate != null && typeof r.longTaskSupported === 'boolean'),
        'each episode reports load context (CPU pressure ' + states.join(', ') + ')');
    }
    say(eps.every((e) => e.app === APP), `each says app ${APP}` + (eps.every((e) => e.app === APP) ? '' : ` (found ${[...new Set(eps.map((e) => e.app))].join(', ')})`));
    say(eps.every((e) => e.host === target.host), `each says host ${target.host}` + (eps.every((e) => e.host === target.host) ? '' : ` (found ${[...new Set(eps.map((e) => e.host))].join(', ')})`));
    say(eps.every((e) => e.origin === target.origin), `each says origin ${target.origin}` + (eps.every((e) => e.origin === target.origin) ? '' : ` (found ${[...new Set(eps.map((e) => e.origin))].join(', ')})`));
    if (build) say(eps.every((e) => e.buildId === build), `each says build ${build}` + (eps.every((e) => e.buildId === build) ? '' : ` (found ${[...new Set(eps.map((e) => e.buildId))].join(', ')})`));
    say(eps.some((e) => e.primaryAction === 'drag'), 'a stroke over the picture is among them');
    if (requirePan) {
      const pans = eps.filter(e => e.primaryAction === 'drag').map(e => sanitizePanDrift(e.diagnostics?.panDrift));
      const measured = pans.find(p => p && p.samples > p.wheelSamples && p.maxErrorPx != null);
      say(!!measured, 'the stroke includes measured camera motion (' + (measured?.samples || 0) + ' samples)');
    }
  }
  return lines;
}
