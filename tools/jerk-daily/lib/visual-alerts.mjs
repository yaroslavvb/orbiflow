// Visual evidence has its own denominator. A skipped frame, a pop or a
// spoken note is not required. Only replay-safe fields enter the page.
import { clipDetails } from './viewport-clips.mjs';
import { dayBounds } from './day.mjs';
import { pageOfEpisode, primaryPage, splitOf } from './pages.mjs';
import { countedSkips } from './telemetry.mjs';
import { bandReading, fringeReading, handleAlert, matchingPops, tabReading, visibleReading, VISUAL_FAMILIES } from './notes.mjs';
import { skipMeterReading } from './skip-meter.mjs';
import { loadGroup } from './load-context.mjs';
import { readCutBands, describeCutBands } from './cut-bands.mjs';
import { describeDyeRegions, describeImageAlert, poleReading, ringWrapReading, unfoldReading, uhpFoldReading } from './image-alerts.mjs';
import { readTcTabs, describeTcTabs } from './tc-tabs.mjs';
import { panFields, panReading } from './pan-drift.mjs';
import { releaseReading } from './release-turn.mjs';
import { groundReading } from './jets-background.mjs';
import { FRINGE_PATCH_LIMIT, readFringe } from './fringe.mjs';
import { BAND_SPAN_LIMIT, readBands } from './bands.mjs';
import { GROUND_LIMIT, readGround } from './jet-ground.mjs';
import { pulseReading, repeatReading } from './jet-motion.mjs';
import { describeRim, rimHit } from './disc-rim.mjs';
import { surfaceAliasCounts, describeAliasCrops } from './surface-alias.mjs';
import { allowsPane, allowsSignal, paneUncertainty, surfaceOnly } from './surface-view.mjs';
import { sustainedLatency, slimPresentation, timingEvidence } from './presentation.mjs';
import { describeClock, frameClockOf, lateStarts, onsetTiming } from './frame-clock.mjs';
import { wheelEvidence, wheelLabel, wheelWait, describeWheel } from './wheel.mjs';
import { dragEvidence, dragSubmission } from './drag.mjs';
import { readCameraResponse, describeCameraResponse, playEvidence } from './camera-response.mjs';
import { inputStages, inputWait, inputDetail, INPUT_REVIEW_MS } from './input-latency.mjs';
import { slimGeneratorMarks } from './generator-marks.mjs';

// Only retained detector names. A timer gap by itself says nothing about
// what the viewer saw. Never carry arbitrary anomaly text into this list.
const alerts = new Map(Object.entries({
  'drag-cadence-jerk': 'Uneven drag movement', 'wheel-cadence-jerk': 'Uneven wheel movement',
  'zoom-cadence-jerk': 'Uneven zoom movement', 'motion-cadence-jerk': 'Uneven movement',
  'blank-screen': 'Blank picture', 'content-vanished': 'Loss of contrast',
  'partial-blank': 'Partly blank picture', 'white-swath': 'White strip',
  'sampled-scene-fringe': 'Repeated bright detail before bloom',
  'sampled-scene-raised-ground': 'Brighter ground in dark Glow Jets',
  'sampled-scene-pulse': 'Brightness pulse in sampled images',
  'sampled-scene-repeat': 'Repeated image samples', 'visual-stall': 'Picture held still',
  'center-seam': 'Seam in the picture', 'border-stray-ink': 'Stray ink at the edge',
  'edge-color-band': 'Band of colour at the edge', 'disc-rim-gap': 'Gap at the rim',
  'tc-tab-jump': 'Time + Color tab shift',
  'viewport-clip': 'Clipped view', 'comma-screen-fill': 'Screen filled by a comma',
  'pan-drift': 'Drift during a pan', 'play-dir-flip': 'Play reversed direction',
  'unfold-seams': 'Missing or faint Unfold seam',
  'ring-wrap': 'Repeated color step at the ring join',
  'riemann-pole': 'Possible gap at infinity on the Riemann sphere',
  'release-turn': 'Camera direction changed at release or wheel tail',
  'feature-label-jump': 'Label jump', 'local-figure-pop': 'Figure appeared or disappeared',
  'cut-band-jagged': 'Jagged cut', 'surface-faceting': 'Faceted handle',
  'surface-alias-risk': 'Surface aliasing risk', 'drs-flicker': 'Flicker',
  'drs-thrash': 'Repeated quality changes', 'zoom-quality-pop': 'Quality change during zoom',
  'severe-ghosting': 'Severe ghosting', 'moderate-ghosting': 'Moderate ghosting',
  'generator-ghosting': 'Ghosting on generator marks',
  'center-pixelated': 'Pixelated centre', 'uhp-top-blur': 'Blur at the top of the half-plane',
  'quality-step': 'Quality or resolution changes', 'pattern-step': 'Changes in colour, thickness or detail',
}));

// A single visible event can reach the collector as an anomaly, a pop,
// or both. Compact responses have counts instead of individual pop events.
// Keep the same detector families as the note reader and never publish
// arbitrary keys from the stored map.
const popSignals = new Map([
  ...VISUAL_FAMILIES.switch.pops.map(k => [k, 'quality-step']),
  ...VISUAL_FAMILIES.stop.pops.map(k => [k, 'pattern-step']),
  ...VISUAL_FAMILIES.figure.pops.map(k => [k, 'local-figure-pop']),
  ['viewport-clip', 'viewport-clip'], ['feature-label-jump', 'feature-label-jump'],
  ['zoom-quality-pop', 'zoom-quality-pop'], ['flicker-pop', 'drs-flicker'],
  ['blank-pop', 'blank-screen'], ['partial-blank-pop', 'partial-blank'],
  ['wheel-jerk-pop', 'wheel-cadence-jerk'], ['cadence-jerk-pop', 'motion-cadence-jerk'],
]);

function popEvidence(e, kinds, details) {
  if (!e.pops || !e.popKinds) return;
  const { popKinds } = matchingPops(e);
  for (const [name, key] of popSignals) {
    const n = popKinds[name];
    if (!count(n) || !n || n > e.pops) continue;
    kinds.add(key);
    details.set(key, [details.get(key), name + ' ×' + n].filter(Boolean).join(' · '));
  }
}

function signals(e) {
  const kinds = new Set((e.anom ?? []).filter(k => alerts.has(k)));
  const readings = [], details = new Map();
  // Require a validated camera sample. A name alone cannot establish
  // the source, pane, location or threshold crossing.
  const turn = releaseReading(e);
  if (turn?.signal) {
    kinds.add('release-turn');
    details.set('release-turn', turn.detail);
  } else kinds.delete('release-turn');
  const seams = unfoldReading(e);
  if (seams?.signal) {
    kinds.add('unfold-seams');
    details.set('unfold-seams', seams.detail);
  } else kinds.delete('unfold-seams');
  const pole = poleReading(e);
  if (pole?.signal) {
    kinds.add('riemann-pole');
    details.set('riemann-pole', pole.detail);
  } else kinds.delete('riemann-pole');
  const wrap = ringWrapReading(e);
  if (wrap?.signal) {
    kinds.add('ring-wrap');
    details.set('ring-wrap', wrap.detail);
  } else kinds.delete('ring-wrap');
  popEvidence(e, kinds, details);
  // The count of emitted alerts can outlive the event list. Read just
  // the meter here, then apply pane visibility to both paths together.
  if (e.panDrift || e.panDriftEvents?.length) {
    const pan = panReading(panFields(e), 'pan');
    if (pan?.signal) {
      kinds.add('pan-drift');
      details.set('pan-drift', pan.detail);
    }
  }
  // Mixed visits can contain genuine warnings. Keep the episode for
  // inspection without crediting the warning to the pane at flush.
  const uncertain = new Set();
  for (const key of kinds) if (!allowsSignal(e, key)) {
    kinds.delete(key);
    uncertain.add(alerts.get(key));
  }
  const detailOf = (key, text) => {
    if (kinds.has(key) && text) details.set(key, [details.get(key), text].filter(Boolean).join(' · '));
  };
  // A matching pop alone has no spatial probe event to inspect.
  for (const kind of kinds) {
    if (e.anom?.includes(kind)) detailOf(kind, describeImageAlert(kind, e.imageAlertSamples));
  }
  if (kinds.has('viewport-clip')) detailOf('viewport-clip', clipDetails(e.viewportClips?.filter(c => allowsPane(e, c.pane))));
  if (rimHit(e)) detailOf('disc-rim-gap', describeRim(e));
  else kinds.delete('disc-rim-gap');
  if (kinds.has('surface-faceting')) detailOf('surface-faceting', handleAlert(e));
  if (kinds.has('visual-stall') && Number.isFinite(e.playHold?.durationMs) && e.playHold.durationMs > 0)
    detailOf('visual-stall', 'Play held for ' + e.playHold.durationMs + ' ms');
  const motion = e.motionModes?.['motion-cadence-jerk'];
  if (kinds.has('motion-cadence-jerk') && Array.isArray(motion)) {
    const modes = motion.filter(m => ['play', 'coast', 'turn', 'slide', 'drag', 'zoom', 'wheel'].includes(m));
    if (modes.length) detailOf('motion-cadence-jerk', [...new Set(modes)].join(', '));
  }
  const add = (label, detail, ...related) => {
    const key = related.find(k => kinds.has(k));
    if (key) detailOf(key, detail);
    else readings.push({ label, detail });
  };
  // A layout check can survive sampling of the anomaly list and
  // need not draw a picture. Count both paths as one warning.
  const tabs = tabReading(e);
  if (tabs?.signal) {
    kinds.add('tc-tab-jump');
    detailOf('tc-tab-jump', tabs.detail);
  }
  const fringe = fringeReading(e);
  if (fringe?.signal) {
    kinds.add('sampled-scene-fringe');
    detailOf('sampled-scene-fringe', fringe.detail);
  } else kinds.delete('sampled-scene-fringe');
  // Wider contours are independent measurements even when a narrow
  // ridge warning fired in the same episode.
  const wide = bandReading(e);
  const wideLabel = 'Repeated bands in Jets before bloom';
  if (wide?.review) add(wideLabel, wide.detail);
  // A weak pixel probe alone cannot distinguish occlusion from a
  // missing stroke. Show it for review without incrementing the alert.
  if (seams?.review && !seams.signal) add('Low contrast at Unfold seams', seams.detail);
  if (pole?.review && !pole.signal) add('One flat sample at infinity on the Riemann sphere', pole.detail);
  if (wrap && !wrap.signal) {
    if (wrap.review) add('Time + Color does not close around the ring', wrap.detail);
    else if (!wrap.sampled) add('No usable color samples at the ring join', wrap.detail);
  }
  const fold = uhpFoldReading(e);
  if (fold?.review) add('Half-plane edge samples beyond the fold limit', fold.detail);
  else if (fold?.incomplete) add('Unresolved half-plane edge samples', fold.detail);
  const ground = groundReading(e);
  if (ground?.signal) {
    kinds.add('sampled-scene-raised-ground');
    detailOf('sampled-scene-raised-ground', ground.detail);
  } else kinds.delete('sampled-scene-raised-ground');
  // A settled outline can be measured even on a zero-frame flush.
  const bands = readCutBands(e.cutBands);
  const crops = surfaceAliasCounts(e);
  if (allowsPane(e, 'surface')) {
    if (bands?.jagged) add('Jagged cut', describeCutBands(bands), 'cut-band-jagged');
    if (crops.surfaceAliasRisks) add('Surface aliasing risk', describeAliasCrops(crops), 'surface-alias-risk');
  } else {
    if (bands?.jagged) uncertain.add(alerts.get('cut-band-jagged'));
    if (crops.surfaceAliasRisks) uncertain.add(alerts.get('surface-alias-risk'));
  }
  // A sampled threshold crossing can outlive the bounded anomaly list.
  // Keep it visible as an unassigned reading, never as a confirmed hit.
  const ambiguity = paneUncertainty(e);
  if (['jets', 'fluid'].includes(e.print) && e.frames > 0 && !e.surfaceMixed && !surfaceOnly(e)) {
    const scene = (key, label, detail, signal) => {
      if (kinds.has(key)) detailOf(key, detail);
      else if (signal && allowsPane(e, 'pattern')) add(label, detail);
      else if (signal && ambiguity && !uncertain.has(alerts.get(key))) uncertain.add(label);
    };
    const pulse = pulseReading(e.jetMotion), repeat = repeatReading(e.jetMotion);
    scene('sampled-scene-pulse', 'Large change in a sampled scene', pulse?.detail, pulse?.signal);
    scene('sampled-scene-repeat', 'Repeated samples in a changing scene', repeat, !!repeat);
  }
  if (ambiguity && e.print === 'jets' && e.frames > 0) {
    if (readBands(e.jetMotion?.bands)?.longestSpanPx >= BAND_SPAN_LIMIT) uncertain.add(wideLabel);
    if (readFringe(e.jetMotion?.fringe)?.ridges >= FRINGE_PATCH_LIMIT)
      uncertain.add(alerts.get('sampled-scene-fringe'));
    if (e.chart === 'disc' && e.jetsLook === 'glow' && e.jetsBackground?.theme !== 'light' &&
        readGround(e.jetMotion?.ground)?.raised >= GROUND_LIMIT)
      uncertain.add(alerts.get('sampled-scene-raised-ground'));
  }
  if (uncertain.size && ambiguity) readings.push({
    label: 'Pane visibility unconfirmed',
    detail: ambiguity + '. For inspection only · ' + [...uncertain].join(' · '),
  });
  if (e.blankFramesMode === 'window-delta' && Number.isSafeInteger(e.blankFrames) && e.blankFrames > 0 &&
      Number.isSafeInteger(e.blankProbes) && e.blankProbes >= e.blankFrames)
    add('Blank image probes', e.blankFrames + ' of ' + e.blankProbes + ' probes', 'blank-screen', 'content-vanished', 'partial-blank', 'white-swath');
  if (e.frames > 0) {
    const marks = slimGeneratorMarks(e.generatorMarks, e);
    if (marks?.empty) add('Empty generator marks', marks.empty + ' of ' + marks.samples + ' motion samples');
    // computePerceptualGhosting can reach 2 on high-contrast motion.
    if (Number.isFinite(e.ghost) && e.ghost >= 0.4 && e.ghost <= 2)
      add('Ghosting risk', 'peak score ' + e.ghost, 'severe-ghosting', 'moderate-ghosting');
    const grade = ['blurry', 'soft'].find(g => e.fid === g || e.fidGrade === g);
    const blurKinds = ['center-pixelated', 'uhp-top-blur'];
    const hasProbe = blurKinds.some(k => kinds.has(k));
    if (grade || hasProbe) {
      const regions = describeDyeRegions(e);
      if (hasProbe) for (const k of blurKinds) detailOf(k, regions);
      if (grade) {
        const label = e.fidGrade === grade ? 'final grade ' + grade : 'worst grade ' + grade;
        add('Reduced sharpness', !hasProbe && regions ? label + ' · ' + regions : label, ...blurKinds);
      }
    }
  }
  return { kinds, readings, details };
}

// Use the overdue repaint boundary in src/page-meter.js. The audit times
// changes through canvas submission in performance.now() milliseconds.
// Timing alone cannot establish a visual defect or its cause.
const METER_MAX_AGE_MS = 250;
const count = n => Number.isSafeInteger(n) && n >= 0;
function browserTiming(e) {
  const rows = [], p = e.presentation;
  // page-meter checks a switch at the next draw. The draw can be
  // recorded outside this episode's animation frame counter. The
  // maximum survives even when the bounded anomaly list rolls over.
  if (Number.isFinite(e.switchMs) && e.switchMs >= 150 && e.switchMs <= 600000) {
    rows.push(['Slow view switches', e.switchMs + ' ms to the next draw check · longest in episode · display time unknown']);
  }
  // skip-log merges the clock, draw work and presentation maxima.
  // Several sources can time the same delay. Never add them together
  // or attribute the maximum to a particular input or displayed frame.
  if (count(e.stallCount) && e.stallCount > 0 && e.stallCount <= 1000000 &&
      Number.isFinite(e.maxStallMs) && e.maxStallMs >= 250 && e.maxStallMs <= 600000) {
    rows.push(['Stall timings of at least 250 ms',
      e.maxStallMs + ' ms peak · whole episode · clock, work or presentation timing']);
  }
  const starts = lateStarts(e), clock = frameClockOf(e);
  const onset = onsetTiming(e);
  if (onset) rows.push(['Late motion onset', onset]);
  if (starts) rows.push(['Late WebKit starts', starts]);
  // Historical clock-only skips are already in the counter list. Show
  // new paired draw evidence here and keep all runs with named reports.
  if (clock?.timed) rows.push(['Frame clock with draw timing', describeClock(clock)]);
  // Three nominal 60 Hz frame periods warrant a look. A gap between
  // events alone says nothing about a delayed response to either one.
  for (const wheel of wheelEvidence(e).wheelTiming ?? []) {
    if (wheelWait(wheel) >= INPUT_REVIEW_MS)
      rows.push([wheelLabel(wheel) + ' waits of at least ' + INPUT_REVIEW_MS + ' ms', describeWheel(wheel)]);
  }
  const response = readCameraResponse(e);
  if (response?.actualMs >= INPUT_REVIEW_MS)
    rows.push(['Camera waits of at least ' + INPUT_REVIEW_MS + ' ms across episodes', describeCameraResponse(response, e)]);
  const { playSubmitMs } = playEvidence(e);
  if (playSubmitMs >= INPUT_REVIEW_MS) rows.push(['Play waits of at least ' + INPUT_REVIEW_MS + ' ms',
    playSubmitMs + ' ms from Play to the first changed camera submission' +
    (allowsPane(e, 'pattern') ? '' : '. Pattern visibility unconfirmed') + '. Display time unknown']);
  const stages = inputStages.filter(([key]) => inputWait(e, key) >= INPUT_REVIEW_MS)
    .map(([key, label]) => inputDetail(e, key, label));
  if (stages.length) rows.push(['Input waits of at least ' + INPUT_REVIEW_MS + ' ms',
    stages.join('. ') + '. Whole recording. Stage peaks can come from different inputs. Display time unknown']);
  // A released finger can get a response after the report is sealed.
  // Never credit it to a new drag in the receiving window.
  const drag = dragEvidence(e);
  for (const moving of [true, false]) {
    const times = moving ? drag.dragSubmitMs : drag.dragResponseOnlyMs;
    const delays = moving ? drag.dragDispatchMs : drag.dragResponseOnlyDispatchMs;
    const parts = [];
    for (const [input, ms] of Object.entries(times ?? {})) {
      if (ms >= INPUT_REVIEW_MS) parts.push(input + ' · ' + dragSubmission(ms, delays?.[input]));
    }
    if (!parts.length) continue;
    const scope = moving ? 'Pattern drag' : 'Pattern response without a new move';
    rows.push([scope + ' waits of at least ' + INPUT_REVIEW_MS + ' ms',
      parts.join('. ') + (moving ? '' : '. Input may have started earlier') +
      (allowsPane(e, 'pattern') ? '' : '. Pattern visibility unconfirmed') + '. Display time unknown']);
  }
  const meter = skipMeterReading(e.skipMeter);
  // Only writes started and completed in this episode contribute to
  // maxWaitMs. The canvas may have caught up or the bar closed by flush.
  if (meter?.writes > 0 && meter.maxWaitMs >= METER_MAX_AGE_MS) rows.push([
    `Completed skip counter waits of at least ${METER_MAX_AGE_MS} ms`,
    `Longest wait in this episode · ${meter.maxWaitMs} ms to canvas submission · display time unknown`,
  ]);
  if (meter?.pendingMs > 0) rows.push(['Pending skip counter update',
    'At least ' + meter.pendingMs + ' ms' + (meter.pendingFromEarlier ? ' since an earlier episode' : '')]);
  if (meter?.carriedWaitMs > 0) rows.push(['Skip counter submitted in a later episode',
    meter.carriedWaitMs + ' ms total · started earlier · CPU pressure applies only to this episode']);
  if (p && count(p.pairs) && count(p.held) && count(p.lost) && p.held + p.lost > 0 && p.held + p.lost <= p.pairs) {
    rows.push(['Held or co-presented pairs', timingEvidence(slimPresentation(e))]);
  }
  // A delay can persist alongside holds or losses in the same recording.
  // Group membership overlaps, while summarize counts the episode once.
  if (sustainedLatency(p) >= 50) {
    rows.push(['Delayed browser presentation', timingEvidence(slimPresentation(e))]);
  } else if (!p?.pairs && e.by === 'shown' && e.drawHz === 60 && Array.isArray(p?.bins) &&
      p.bins.length === 5 && p.bins.every(count) && (p.bins[0] || p.bins[3] || p.bins[4])) {
    rows.push(['Rounded intervals of 0 ms or at least 25 ms', timingEvidence({ bins: p.bins }).replace(/\.$/, '')]);
  }
  if (e.anom?.includes('shown-freeze')) {
    const context = e.anom.includes('tab-return') ? 'tab return in the same episode'
      : e.anom.includes('cold-start-hitch') ? 'startup in the same episode' : 'cause unknown';
    rows.push(['Long gap between presentation timestamps', context]);
  }
  return rows;
}

function replay(e, config) {
  const view = [e.sig, e.print, e.chart].filter(s => typeof s === 'string' && /^[a-z0-9.FO×∗∞*•|_-]{1,48}$/i.test(s)).join(' · ');
  const device = config.devices.find(d => d.key === e.devKey)?.key ?? 'other';
  return { id: e.id, ts: e.ts, build: typeof e.build === 'string' && /^[0-9a-f]{7,40}$/i.test(e.build) ? e.build : null,
    device, view, pressure: loadGroup(e.loadContext) === 'unknown' ? null : e.loadContext.cpuPeak };
}

function summarize(episodes, config, atExit = false) {
  const groups = new Map();
  let checked = 0, omitted = 0, flagged = 0, measuredOnly = 0, timingOnly = 0;
  for (const e of episodes) {
    checked++;
    if (e.anomaliesOmitted > 0 || e.popsOmitted > 0) omitted++;
    const { kinds, readings, details } = signals(e);
    const timing = browserTiming(e);
    if (!kinds.size && !readings.length && !timing.length) continue;
    const row = replay(e, config);
    if (atExit || e.skips || e.pops) Object.assign(row, { skips: e.skips, pops: e.pops, ...(e.popRule && { popRule: e.popRule }) });
    if (atExit) row.excludedAtExit = countedSkips(e, config).apart.hiding ?? 0;
    const put = (key, label, detail, isTiming = false) => {
      if (!groups.has(key)) groups.set(key, { label, alert: alerts.has(key), ...(isTiming && { timing: true }), rows: [] });
      groups.get(key).rows.push(detail ? { ...row, detail } : row);
    };
    if (kinds.size) flagged++;
    else if (readings.length) measuredOnly++;
    else timingOnly++;
    for (const [label, detail] of timing) put(label, label, detail, true);
    for (const k of kinds) put(k, alerts.get(k), details.get(k));
    for (const r of readings) put(r.label, r.label, r.detail);
  }
  const list = [...groups.values()].sort((a, b) => Number(b.alert) - Number(a.alert) ||
    a.rows.length - b.rows.length || a.label.localeCompare(b.label));
  for (const group of list) group.rows.sort((a, b) => b.ts - a.ts || b.id - a.id);
  return { checked, flagged, measuredOnly, timingOnly, omitted, groups: list };
}

// A layout check can finish without a single animation frame. At that
// boundary require its own positive measurement. A detector name alone
// cannot establish what changed before the page closed.
function layoutWarnings(e) {
  const warnings = new Map();
  const tabs = readTcTabs(e.tcTabs);
  if (tabs?.jumps) warnings.set('tc-tab-jump', describeTcTabs(tabs));
  const bands = readCutBands(e.cutBands);
  if (bands?.jagged && allowsPane(e, 'surface')) warnings.set('cut-band-jagged', describeCutBands(bands));
  // An asynchronous crop can finish after the last frame. Keep the
  // measured risk in inspection only, never a queued or unread crop.
  const crops = surfaceAliasCounts(e);
  if (crops.surfaceAliasRisks && allowsPane(e, 'surface'))
    warnings.set('surface-alias-risk', describeAliasCrops(crops));
  const clips = e.viewportClips?.filter(c => ['surface', 'pattern'].includes(c?.pane) &&
    allowsPane(e, c.pane) && Number.isFinite(c.offsetPx) && c.offsetPx > 0);
  if (clips?.length) warnings.set('viewport-clip', 'Clipped view · ' + clipDetails(clips));
  return warnings;
}

// Keep these links outside every attended tally. One row per episode
// preserves overlapping warnings without counting a timing gap as one.
function inspectionList(candidates, seen, config) {
  const groups = new Map();
  let listed = 0;
  for (const e of candidates) {
    if (seen.has(e.id)) continue;
    const exit = e.reason === 'hidden' || e.reason === 'pagehide';
    const reason = exit ? 'Layout at exit without drawn frames' : 'Input without window focus';
    const { kinds, readings, details } = signals(e);
    let warnings, alert;
    if (e.frames === 0) {
      const measured = layoutWarnings(e);
      alert = [...measured.keys()].some(k => kinds.has(k));
      warnings = [...measured.values()];
    } else {
      alert = kinds.size > 0;
      warnings = [...kinds].map(k => [alerts.get(k), details.get(k)].filter(Boolean).join(' · '));
      for (const r of readings) warnings.push([r.label, r.detail].filter(Boolean).join(' · '));
    }
    if (!warnings.length) continue;
    seen.add(e.id);
    listed++;
    const label = reason + (alert ? ' · Detector alerts' : ' · Measurements');
    if (!groups.has(label)) groups.set(label, { label, alert, rows: [] });
    groups.get(label).rows.push({ ...replay(e, config), detail: warnings.join(' · ') });
  }
  for (const group of groups.values()) group.rows.sort((a, b) => b.ts - a.ts || b.id - a.id);
  return listed ? { listed, groups: [...groups.values()] } : null;
}

export function visualAlerts(date, episodes, config) {
  const { fromMs, toMs } = dayBounds(date, config);
  const page = splitOf(config) === 'page' ? primaryPage(config).key : null;
  const seen = new Set(), zero = [], withCounters = [], atExit = [], candidates = [];
  for (const e of episodes) {
    if (!Number.isSafeInteger(e?.id) || e.id < 1 || seen.has(e.id) || !Number.isSafeInteger(e.ts) ||
        e.ts < fromMs || e.ts >= toMs || countedSkips(e, config).whole ||
        !count(e.skips) || !count(e.pops) || (page && (e.pageKey || pageOfEpisode(e, config)) !== page)) continue;
    // A navigation can flush before document.hidden changes. Keep only
    // direct input with frames on these exits, never inferred attendance
    // alone. This does not make a hidden episode a visible measurement.
    const exit = e.reason === 'hidden' || e.reason === 'pagehide';
    if (exit) {
      if (!e.attended || e.hand !== true || !count(e.frames)) continue;
      if (!e.frames) { candidates.push(e); continue; }
    } else if (!visibleReading(e)) {
      if (e.attended === false && e.focused === false && !e.framed && e.hidden === false && e.sleep === false &&
          e.hand === true && count(e.frames)) candidates.push(e);
      continue;
    }
    seen.add(e.id);
    // Compare the raw counters before any tail exclusions. The original
    // zero-counter series stays comparable with earlier days, up to the
    // new count of pops (popRule 2), which leaves more episodes at zero.
    if (exit) atExit.push(e);
    else (e.skips || e.pops ? withCounters : zero).push(e);
  }
  // An attended copy of a repeated id always takes precedence.
  const inspection = inspectionList(candidates, seen, config);
  return { date, ...summarize(zero, config),
    ...(withCounters.length && { withCounters: summarize(withCounters, config) }),
    ...(atExit.length && { atExit: summarize(atExit, config, true) }),
    ...(inspection && { inspection }) };
}
