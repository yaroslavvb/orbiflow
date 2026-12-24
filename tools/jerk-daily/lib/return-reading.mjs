// A citation can point to a report change that preceded the browser meter.
// Look for actual readings on the eligible visits, independently of the
// first visit and the first matching gesture. Never revise the old verdict.
import {
  artifactAlert, classifyReport, figureComparisons, figureCompared, figureReading, firedText, handleAlert, jetReadingVisible, matchesAction, matchesNamedView, matchingClips, motionChecks, playEvidence,
  bandReading, barGrade, fringeReading, fringeScale, matchingPops, missingEvidence, otherCount, recordedTurn, sameBlurScale, sameDyeSettings, tabReading, visibleReading, VISUAL_FAMILIES,
} from './notes.mjs';
import { delayedInk, hasJetMeasurements, jetRates, dyeDetails } from './jet-motion.mjs';
import { panReading } from './pan-drift.mjs';
import { matchesRelease, releaseReading, releaseSample } from './release-turn.mjs';
import { backgroundReading, groundReading, sameBackground } from './jets-background.mjs';
import { loadGroup } from './load-context.mjs';
import { describeSkipMeter, skipMeterReading } from './skip-meter.mjs';
import { playEvidence as playStart, describePlayStart, readCameraResponse, describeCameraResponse } from './camera-response.mjs';
import { viewportReading } from './viewport-clips.mjs';
import { describeUnfoldSubmission } from '../../../src/unfold-seams.js';
import { describeRingGeometry, describeRingPixels } from '../../../src/ring-wrap.js';
import { describeDyeRegions, poleReading, poleView, ringWrapReading, ringWrapView, unfoldReading, unfoldView, uhpFoldReading, uhpFoldView } from './image-alerts.mjs';
import { dragSubmission } from './telemetry.mjs';
import { inputStages, inputWait, inputDetail } from './input-latency.mjs';
import { wheelEvidence, wheelLabel, wheelWait, describeWheel } from './wheel.mjs';
import { describeClock, frameClockOf, lateStarts, onsetTiming } from './frame-clock.mjs';
import { describeAliasCrops } from './surface-alias.mjs';
import { allowsPane, param, patternPane, surfaceOf, surfaceGroup } from './surface-view.mjs';
import { describeCutBands, matchesCutSelection } from './cut-bands.mjs';
import { generatorReading } from './generator-marks.mjs';
import { hasLongDrawGap } from './interaction.mjs';
import { LIFECYCLE_JERK_ANOMALIES } from './baselines.mjs';
import { describeProbe, slimPresentation, sustainedLatency, timingEvidence } from './presentation.mjs';
import { tcParse } from '../../../src/tc-store.js';
import { regionReadings } from '../../../src/region-ppt.js';
import { replaceRequestedView } from './typed-reports.mjs';

export const HANDLE_CHECK = 'handle outline measurement';

// Keep the distinctions made when the episode was joined to the note. A
// drag can suggest rotation only when the original has no recorded turn.
export function gestureOf(n, original) {
  const actHint = n.hints.act;
  if (actHint === 'unfold' && unfoldReport(n)) return { action: 'Unfold', settled: true, matches: unfoldView };
  if (actHint === 'tc-tab') return { action: 'Time + Color switch', settled: true, matches: e => matchesAction(e, { actHint }) };
  const { panSource, symptoms, release } = classifyReport(n);
  if (release) {
    const source = releaseSample(original)?.source;
    const first = source || (original?.act === 'wheel' ? 'wheel' : original?.act === 'drag' ? 'drag' : null);
    return {
      release,
      action: first === 'wheel' ? 'wheel pan' : 'pan release',
      matches(e) {
        if (!matchesRelease(e, release)) return false;
        if (source) return releaseSample(e)?.source === source;
        if (first === 'wheel') return matchesRelease(e, { sources: ['wheel'] });
        if (first === 'drag') return matchesRelease(e, { sources: original.dragInputs?.length
          ? original.dragInputs : ['touch', 'mouse', 'pair', 'pen'] });
        return true;
      },
    };
  }
  // A rim warning can be recorded during a short gesture even when
  // another action leads the window. Keep any pointer or route constraints.
  const rim = symptoms.includes('disc-rim-gap');
  if (rim && actHint === 'play') return { action: 'play', matches: e => matchesAction(e, { actHint, symptoms }) };
  // The speed control (play-rate) can change while the camera is still.
  if (actHint === 'play') return { action: 'play', matches: e => e.act === 'play' || (!e.act && e.playing === true) };
  if (original && ((actHint === 'rotate' && recordedTurn(original)) ||
      (actHint === 'pointer' && recordedTurn(original, true)))) {
    const primary = !rim && recordedTurn(original, true);
    return { action: 'turn', matches: e => recordedTurn(e, primary) };
  }
  // The first action is the most recent tag, not necessarily the movement
  // he reported. Jets' pan mode is a tool setting, never an input event.
  const hasDrag = e => e?.act === 'drag' || e?.acts?.includes('drag');
  const wheels = e => e && wheelEvidence(e).wheelTiming;
  const routes = !panSource && ['scroll', 'wheel', 'zoom'].includes(actHint) ? wheels(original) : null;
  const namedWheel = actHint === 'wheel' || (actHint === 'scroll' && /\bwheel\b/i.test(n.text));
  const namedDrag = actHint === 'scroll' && routes && !namedWheel && /\bdrag(?:ging|ged|s)?\b/i.test(n.text);
  const relevant = routes?.filter(w => namedWheel || w.route === (actHint === 'zoom' ? 'zoom' : 'pan'));
  const sameRoute = w => relevant?.some(p => p.target === w.target && p.route === w.route);
  if (actHint !== 'zoom' && relevant?.length && !namedDrag) {
    // Generic scrolling can cover both movements. A wheel measurement
    // identifies the route and pane even when another action came last.
    const mixed = hasDrag(original) && !namedWheel;
    return {
      action: mixed ? 'scroll' : 'wheel',
      matches(e) {
        if (mixed && hasDrag(e) && (!e.dragResponseOnlyMs || e.dragInputs?.length)) return true;
        const next = wheels(e);
        return next ? next.some(sameRoute) : matchesAction(e, { actHint: 'wheel' }, !rim && !mixed && original.act === 'wheel');
      },
    };
  }
  const specific = ['pointer', 'scroll'].includes(actHint) && ['drag', 'wheel'].includes(original?.act);
  const mouse = /\b(?:mouse|track ?pad)\b/i.test(n.text);
  const mouseMoved = actHint === 'pointer' && mouse && hasDrag(original) && original.dragInputs?.includes('mouse');
  const action = panSource || (namedDrag || mouseMoved ? 'drag'
    : specific ? original.act : actHint === 'pointer' && mouse ? 'drag' : actHint);
  const c = { actHint: action, panSource };
  const primary = !rim && !panSource && original && matchesAction(original, c, true);
  // A named mouse takes precedence even when the original predates pointer
  // traces. A drag with no recorded input cannot confirm a mouse gesture.
  const input = action === 'drag' && (mouse ? 'mouse'
    : original?.dragInputs?.length === 1 ? original.dragInputs[0] : null);
  return {
    input,
    action: input ? input + ' drag' : action,
    matches(e) {
      if (input && !panSource) return !!(hasDrag(e) && e.dragInputs?.includes(input));
      if (actHint === 'zoom' && (e.act === 'wheel' || e.acts?.includes('wheel'))) {
        const next = wheels(e);
        if (next) return next.some(w => w.route === 'zoom' && (!relevant?.length || sameRoute(w))) ||
          [e.act, ...(e.acts ?? [])].some(a => /zoom|pinch/.test(a));
      }
      if (actHint === 'scroll' && !panSource && !hasDrag(e) && wheels(e)?.every(w => w.route !== 'pan')) return false;
      return matchesAction(e, c, primary) && (!input || e.dragInputs?.includes(input)) &&
        !(action === 'drag' && e.dragResponseOnlyMs && !e.dragInputs?.length);
    },
  };
}

// The selected view is already matched by recheck. A sharpness comparison
// also needs the recorded scale. The worst grade can be from another instant.
function blurSample(e, original, hits) {
  if (!sameBlurScale(original, e)) return;
  const grade = barGrade(e);
  if (!grade && !hits && !(e.dyeFootprintCssPx > 0)) return;
  const parts = [hits, grade && `bar read ${grade} at flush`, `zoom ×${e.zoom}`].filter(Boolean);
  const spacing = n => Number(n.toPrecision(3));
  if (e.dyeFootprintCssPx > 0) parts.push(`projected dye ${spacing(e.dyeFootprintCssPx)} CSS px/texel`);
  if (e.peakDyeFootprintCssPx > 0) parts.push(`episode peak ${spacing(e.peakDyeFootprintCssPx)} CSS px/texel`);
  const regions = describeDyeRegions(e);
  if (regions) parts.push(regions);
  return { detail: parts.join(' · ') + missingEvidence([e], VISUAL_FAMILIES.blur, 'blur'),
    signal: !!hits || grade === 'soft' || grade === 'blurry' };
}

// An overall grade can survive even when the specific part of the
// picture the report names had no samples. Ask separately about it.
function regionalProbe(n, original) {
  const print = original?.print || n.viewParts?.print;
  if (!n.text || (print && !['jets', 'fluid'].includes(print)) ||
      (original?.chart ?? n.viewParts?.chart) === '3D' || (original && !patternPane(original))) return;
  const text = replaceRequestedView(n.text, () => ' ').toLowerCase()
    .replace(/\b(?:top|bottom|left|right|center|middle)[ -](?:bar|menu|button|panel|counter|meter|tab|click|mouse)\b/g, '')
    .replace(/\bright (?:now|away|after|before|when)\b|\bleft (?:it|the)\b/g, '')
    .replace(/\bmiddle of (?:a |the )?(?:drag|gesture|turn|zoom|swipe|scroll|rotation|animation)\b/g, '');
  const named = new Set();
  for (const part of text.split(/[.!?\n]/)) {
    if (!/\b(?:blur|fuzz|sharp|soft|crisp|pixelat)\w*/.test(part)) continue;
    for (const [area] of part.matchAll(/\b(?:top|bottom|cent(?:er|re)|middle|left|right)\b/g))
      named.add(area === 'middle' || area === 'centre' ? 'center' : area);
  }
  if (!named.size) return;
  const regions = [...named];
  return {
    label: 'dye spacing at ' + regions.join(' and ') + (print ? '' : ' (Jets or Fluid)'),
    read(e) {
      if (!sameBlurScale(original, e) || !patternPane(e) || !['jets', 'fluid'].includes(e.print) ||
          original.print !== e.print || original.chart !== e.chart) return;
      // Peaks may be from different frames. Even adjacent visits with
      // partial grids cannot supply the missing part of the same draw.
      const last = regionReadings(e)?.regionPpt;
      if (!last || !regions.every(k => last[k] > 0)) return;
      const values = regions.map(k => k + ' ' + Number(last[k].toPrecision(3)));
      return { detail: 'Last sample in this recording · ' + values.join(', ') +
        ' backing px/texel. Spacing alone cannot establish blur.' };
    },
  };
}

function visualProbe(key, original, gesture) {
  const family = VISUAL_FAMILIES[key];
  const action = gesture?.input ? 'drag' : gesture?.action === 'turn' ? 'rotate' : gesture?.action;
  return {
    label: family.noun, settled: key === 'blank',
    read(e) {
      // Keep retained alerts. Neither a cumulative counter nor missing
      // samples can supply a negative observation for the current visit.
      const source = key === 'pops' ? matchingPops(e, action) : key === 'ghost' ? { ...e, ghostFrames: null } : e;
      const hits = firedText([source], family);
      if (key === 'blur') return blurSample(e, original, hits);
      const parts = hits ? [hits] : [];
      let signal = !!hits;
      if (key === 'ghost' && e.ghostSamples > 0 && !e.ghostLostDetail &&
          Number.isSafeInteger(e.ghostFrames) && e.ghostFrames >= 0 && e.ghostFrames <= Math.min(e.frames, e.ghostSamples)) {
        parts.push(`${e.ghostFrames} ghost frames in ${e.frames} drawn · ${e.ghostSamples} samples`);
        signal ||= e.ghostFrames > 0;
      } else if (key === 'blank' && e.blankFramesMode === 'window-delta' &&
          (e.blankFrames > 0 || (e.frames > 0 && e.blankProbes > 0))) {
        parts.push(`${e.blankFrames} blank reading${e.blankFrames === 1 ? '' : 's'}` +
          (e.blankProbes == null ? ' · probe count unknown' : ` in ${e.blankProbes} probes`));
        signal ||= e.blankFrames > 0;
      }
      // A fall from the old count of pops to the new one is no sign of a fix.
      const count = original && otherCount(key, source, original);
      if (parts.length) return { detail: parts.join(' · ') + (count ? count + ', not to be compared with the first recording' : '') +
        missingEvidence([e], family, key), signal };
    },
  };
}

function sameTiming(a, b) {
  // tcText stores time offsets as tN.offset… . A final address cannot
  // identify one assignment if settings changed during the episode.
  const tc = param(a?.url, 'tc');
  if (!tc || tc !== param(b.url, 'tc')) return false;
  if (!tcParse(tc)?.time.some(t => t > 0)) return false;
  const lag = a.jetMotion?.tcInk?.maxLag;
  return [a, b].every(e => ['jets', 'fluid'].includes(e.print) &&
    ![e.act, ...(e.acts ?? [])].some(act => act === 'tc' || act === 'visc')) &&
    a.jetsLook === b.jetsLook && ['p', 'c', 'visc'].every(k => param(a.url, k) === param(b.url, k)) &&
    (lag == null || lag === b.jetMotion?.tcInk?.maxLag) &&
    (!a.jetMotion || a.jetMotion.solver === b.jetMotion?.solver);
}

export function sameFringeSettings(original, e) {
  const zoom = fringeScale(original);
  return !!zoom && fringeScale(e) === zoom && e.jetsLook === original.jetsLook &&
    param(e.url, 'tc') === param(original.url, 'tc');
}

// Zoom alone does not identify this part of the half-plane. The
// camera sets the apparent period and the window determines how many
// copies must fit. A changed Time + Color cover can change the period.
function sameFoldView(original, e) {
  const zoom = fringeScale(original);
  return uhpFoldView(original) && uhpFoldView(e) && original.print === e.print && original.sig === e.sig &&
    !original.jetsZoomChanged && !e.jetsZoomChanged && zoom && fringeScale(e) === zoom &&
    /^[1-9]\d*[x×][1-9]\d*$/.test(original.vp) && e.vp === original.vp &&
    param(original.url, 'k') && ['k', 'v', 'p', 'c', 'tc'].every(k => param(original.url, k) === param(e.url, k));
}

// Older joins asked about stray ink or selected the comparison print.
// Recover the question but do not reassign the historical observation.
export function poleReport(n) {
  return n.symptoms?.includes('riemann-pole') ||
    (/\b(?:riemann|ribbon)\b/i.test(n.text) && classifyReport(n).symptoms.includes('riemann-pole'));
}

export function samePoleView(original, e) {
  if (!poleView(original) || !poleView(e) || !original.sig || original.sig !== e.sig ||
      original.print !== e.print || original.jetsLook !== e.jetsLook ||
      !/^[1-9]\d*[x×][1-9]\d*$/.test(original.vp) || original.vp !== e.vp) return false;
  // The saved rotation determines whether infinity is even visible.
  // Compare the full address, including the basis, color and camera.
  const address = row => {
    const p = new URLSearchParams(String(row.url || '').split('#').pop());
    // An old zoom without any samples can still name the final camera
    // to revisit. A reading during zoom cannot establish that scale.
    if (row.jetsZoomChanged && (row !== original || poleReading(row))) return;
    if (!p.get('k') || !p.get('ball') || p.get('chart') !== 'riemann' || p.get('print') !== row.print ||
        new Set(p.keys()).size !== p.size) return;
    p.sort();
    return p.toString();
  };
  const a = address(original);
  return !!a && a === address(e);
}

// Older snapshots called any mention of a seam an unwanted artifact.
export function unfoldReport(n) {
  return n.symptoms?.includes('unfold-seams') ||
    (n.symptoms?.includes('artifacts') && n.text && classifyReport(n).symptoms.includes('unfold-seams'));
}

export function sameUnfoldView(original, e, finished = false) {
  if (!unfoldView(original) || !unfoldView(e) || !original.sig || original.sig !== e.sig ||
      !original.print || original.print !== e.print || original.chart !== e.chart ||
      !/^[1-9]\d*[x×][1-9]\d*$/.test(original.vp) || original.vp !== e.vp) return false;
  // Include the camera, cut selection, drawing, print and slider. A
  // later turn on the same surface can hide a different set of edges.
  const address = row => {
    const p = new URLSearchParams(String(row.url || '').split('#').pop());
    if (!p.get('k') || p.get('print') !== row.print || !/^(?:0|0?\.\d+|1(?:\.0+)?)$/.test(p.get('unf')) ||
        p.has('zip') || new Set(p.keys()).size !== p.size || (finished && Number(p.get('unf')) !== 1)) return;
    p.sort();
    return p.toString();
  };
  const a = address(original);
  return !!a && a === address(e);
}

// Earlier daily snapshots kept only the generic "visualization is
// broken" tag. Read the same words without revising their verdict.
export function ringReport(n) {
  return n.symptoms?.includes('ring-wrap') ||
    (n.symptoms?.includes('broken') && n.text && classifyReport(n).symptoms.includes('ring-wrap'));
}

export function sameRingView(original, e) {
  if (!ringWrapView(original) || !ringWrapView(e) || !original.sig || original.sig !== e.sig ||
      !/^[1-9]\d*[x×][1-9]\d*$/.test(original.vp) || original.vp !== e.vp ||
      !sameFringeSettings(original, e) || original.print !== e.print) return false;
  // The period depends on the cover. The visible area at six o'clock
  // also depends on the camera, viewport and zoom. Match the whole hash.
  const address = row => {
    if (row.jetsZoomChanged || [row.act, ...(row.acts ?? [])].some(a => a === 'tc' || a === 'visc')) return;
    const p = new URLSearchParams(String(row.url || '').split('#').pop());
    if (!p.get('k') || p.get('chart') !== 'ring' || p.get('print') !== row.print ||
        p.get('tab') === 'surface' || new Set(p.keys()).size !== p.size) return;
    p.sort();
    return p.toString();
  };
  const a = address(original);
  return !!a && a === address(e);
}

// A response in a later window can be the only measurement there.
// It describes the earlier input, never a gesture in the receiving window.
const carried = { carried: true, optional: true, settled: true, independent: true };

function cameraReceipt(kind, label) {
  return {
    ...carried, label: label + ' submission across recordings',
    wait: e => readCameraResponse(e).actualMs,
    read(e) {
      const response = readCameraResponse(e);
      if (response?.kind === kind && (kind === 'play' || allowsPane(e, 'pattern')))
        return { detail: describeCameraResponse(response, e) };
    },
  };
}

function* probesFor(n, original, gesture, receiver) {
  const has = s => n.symptoms?.includes(s);
  // An archived join may have kept only the motion blur in its symptom
  // list. Recover the separate direction question from the same words.
  const release = gesture?.release ?? (!gesture && n.text && classifyReport(n).release);
  if (release || has('release-turn')) {
    const where = release?.at === 'rim' ? ' near the rim' : release?.at === 'center' ? ' at the center' : '';
    yield {
      label: 'release direction' + where,
      read(e) {
        if (!release || !original || original.id !== n.episodeId) return;
        return releaseReading(e, release, original);
      },
    };
  }
  if (has('tc-tab-jump')) {
    yield { label: 'Time + Color tab position', settled: true, read: tabReading };
    return;
  }
  const pole = poleReport(n);
  if (pole) yield {
    label: 'Riemann pole coverage', settled: true,
    read(e) {
      if (!original || n.episodeId == null || n.episodeId !== original.id || !poleView(original) ||
          (n.text && !matchesNamedView(original, classifyReport(n).viewParts)) ||
          (e !== original && !samePoleView(original, e))) return;
      return poleReading(e);
    },
  };
  const unfold = unfoldReport(n);
  if (unfold) {
    const finished = n.text && classifyReport(n).unfoldedResult;
    const read = e => {
      if (!original || n.episodeId == null || n.episodeId !== original.id || !unfoldView(original) ||
          (finished && Number(param(original.url, 'unf')) !== 1)) return;
      const r = unfoldReading(e);
      if (!r || (finished && r.sample.at !== 1000)) return;
      if (e !== original) {
        if (!sameUnfoldView(original, e, finished)) return;
        // A recording can end at unf=1 after sampling a moving sheet.
        // Match the measured stage, falling back to the original slider
        // only when the old build had no Unfold probe.
        const prior = unfoldReading(original)?.sample;
        const at = prior?.at ?? Math.round(Number(param(original.url, 'unf')) * 1000);
        if (at !== r.sample.at || (prior && prior.phase !== r.sample.phase)) return;
      }
      return r;
    };
    yield {
      label: 'Unfold seam coverage', settled: true,
      read(e) {
        const r = read(e);
        if (r) return { detail: describeUnfoldSubmission(r.sample), signal: r.signal };
      },
    };
    yield {
      label: 'line contrast', settled: true,
      read(e) {
        const r = read(e);
        if (r?.sample.sampled) return {
          detail: r.sample.weak + ' of ' + r.sample.sampled + ' sites had weak contrast at ' +
            (r.sample.at / 10) + '% of Unfold. Occlusion can affect these samples.',
          review: r.review,
        };
      },
    };
  }
  const ring = ringReport(n);
  if (ring) {
    // A compatible period and a visible join are separate questions.
    // Keep both labels when the report has no verified recording yet.
    const read = e => {
      if (!original || n.episodeId !== original.id || !jetReadingVisible(e) ||
          (e !== original && !sameRingView(original, e))) return;
      return ringWrapReading(e);
    };
    yield {
      label: 'ring wrap compatibility',
      read(e) {
        const r = read(e);
        if (r) return { detail: describeRingGeometry(r.sample), review: r.review };
      },
    };
    yield {
      label: 'color across the ring join',
      read(e) {
        const r = read(e);
        if (r?.sampled) return { detail: describeRingPixels(r.sample), signal: r.signal };
      },
    };
  }
  if (has('uhp-repeat')) yield {
    label: 'half-plane edge fold measurement',
    read(e) {
      if (!original || n.episodeId !== original.id || !jetReadingVisible(e)) return;
      if (e !== original && !sameFoldView(original, e)) return;
      return uhpFoldReading(e);
    },
  };
  if (has('jets-fringe')) {
    // A zero in the narrow patches tells us nothing about wider contours.
    // Keep independent coverage and cite each reading's own recording.
    for (const [label, sample] of [
      ['Jets bright ridges before bloom', fringeReading],
      ['measurements of wide contours in Jets before bloom', bandReading],
    ]) yield {
      label,
      read(e) {
        if (!original || n.episodeId !== original.id || original.print !== 'jets' || !jetReadingVisible(e)) return;
        // The zoom can itself be the gesture. Match its end scale and
        // retain the warning that samples may span more than one scale.
        if (e !== original && !sameFringeSettings(original, e)) return;
        return sample(e);
      },
    };
  }
  if (has('jets-background')) yield {
    label: 'Jets background brightness',
    read(e) {
      if (n.episodeId == null || n.episodeId !== original?.id || !jetReadingVisible(e) ||
          (e !== original && !sameBackground(original, e))) return;
      const detail = backgroundReading(e);
      if (detail) return { detail, signal: !!groundReading(e)?.signal };
    },
  };
  if (has('drift')) {
    const source = classifyReport(n).panSource;
    if (source) yield {
      label: source + ' anchor drift',
      read: e => panReading(e, source),
    };
  }
  if (has('faceting')) yield {
    label: HANDLE_CHECK, settled: true,
    read(e) {
      const detail = handleAlert(e);
      if (detail && surfaceOf(e) === 'figure') return { detail, signal: true };
    },
  };
  if (has('tc-discrepancy')) yield {
    label: 'delayed Time + Color dye comparisons',
    read(e) {
      if (n.episodeId == null || original?.id !== n.episodeId || !jetReadingVisible(e) || !sameTiming(original, e)) return;
      const detail = delayedInk(e.jetMotion, !!gesture);
      if (detail) return { detail };
    },
  };
  if (has('simulation-speed')) yield {
    // The complaint can contrast fast scrolling with slow dye. A wheel
    // action is neither required nor sufficient for this comparison.
    label: 'fixed-camera Jets motion', independent: true,
    read(e) {
      const m = e.jetMotion;
      if (!jetReadingVisible(e) || !hasJetMeasurements(m) || !(m.fixedFrames > 0) ||
          !sameDyeSettings(original, e)) return;
      const { dye, parent, zoom } = jetRates(m);
      return { detail: `${m.solver} · ${parent} simulated s/s` + (zoom == null ? '' : ` · zoom solver ${zoom} simulated s/s`) +
        ` · dye ${dye} CSS px/s over ${m.observedMs} ms` + dyeDetails(m) + '. Compare settings and a reference speed' };
    },
  };
  if (has('cut-band')) {
    const handle = /\bhandles?\b/i.test(n.text || '');
    const cut = param(original?.url, 's');
    yield {
      label: handle ? 'highlighted handle ends' : 'highlighted inner joins',
      // This reading is taken after the mesh settles. It can arrive in
      // the next window with no new draws or input of its own.
      independent: true, settled: true,
      read(e) {
        const b = e.cutBands;
        if (!b?.checked || surfaceGroup(e) !== 'cut' || (handle && !b.handleEnds) ||
            !matchesCutSelection(e, cut, param(e.url, 's'))) return;
        return { detail: describeCutBands(b) + '. One settled mesh sample',
          signal: (handle ? b.jaggedEnds : b.jagged) > 0 };
      },
    };
  }
  if (has('surface-alias')) yield {
    label: 'upper outline during a turn',
    read: e => recordedTurn(e) && surfaceOf(e) === 'figure' && e.surfaceAliasChecks > 0 &&
      { detail: describeAliasCrops(e), signal: e.surfaceAliasRisks > 0 },
  };
  const hint = has('clipped') && classifyReport(n).clip;
  if (hint?.pane) for (const other of [false, true]) yield {
    label: hint.pane + (other ? ' viewport at a different or unconfirmed size' : ' viewport'),
    optional: other,
    // A clip can settle after the gesture. A fit requires a matching
    // gesture and viewport before it can answer the original question.
    settled: true, independent: true,
    read(e) {
      if (!allowsPane(e, hint.pane)) return;
      const matches = (c, row) => c.pane === hint.pane && (!hint.edges.length || c.edge ||
        hint.edges.some(edge => Number.isFinite(c[edge + 'Px']))) &&
        matchingClips({ ...row, viewportClips: [c] }, hint);
      const fits = e.frames > 0 && (!gesture || gesture.matches(e)) ? e[hint.pane + 'ViewportFits'] : 0;
      return viewportReading(original, e, matches, fits, other);
    },
  };
  if (has('figure-loss')) yield {
    label: 'figure comparisons',
    read(e) {
      if (!figureReading(e)) return;
      const alert = firedText([matchingPops(e)], VISUAL_FAMILIES.figure);
      if (alert || figureCompared(e))
        return { detail: [alert, figureComparisons(e)].filter(Boolean).join(' · ') +
          missingEvidence([e], VISUAL_FAMILIES.figure, 'figure'), signal: !!alert };
    },
  };
  // A slow simulation with a fast scroll is about dye, not frame rate.
  if (has('simulation-speed')) return;
  const other = { ...n, actHint: gesture?.action };
  if (pole && !has('riemann-pole')) other.symptoms = classifyReport(n).symptoms;
  if (unfold && !has('unfold-seams')) other.symptoms = [...n.symptoms.filter(k => k !== 'artifacts'), 'unfold-seams'];
  if (ring && !has('ring-wrap')) other.symptoms = [...n.symptoms.filter(k => k !== 'broken'), 'ring-wrap'];
  if (has('jets-fringe')) {
    // Fringing already names the artifact. Skip weak visual fallbacks
    // like "edges", but keep an explicit seam, blur or timing complaint.
    if (other.category === 'visual') delete other.category;
    if (has('artifacts') && (!n.text || classifyReport(n).genericArtifact))
      other.symptoms = n.symptoms.filter(s => s !== 'artifacts');
  }
  const { jerk, playJump, fams, artifact } = motionChecks(other);
  // A trace can contain wheel scrolling even when a drag led the episode.
  // Match that route and pane on their own. A drag, touch pinch or Play
  // cannot provide this observation on a return visit.
  const action = n.hints?.act;
  if (original && jerk && !(action === 'scroll' && (gesture?.action === 'drag' || gesture?.input)) &&
      (!action || ['scroll', 'wheel', 'zoom'].includes(action) ||
      (action === 'pointer' && gesture?.action === 'wheel'))) {
    for (const w of wheelEvidence(original).wheelTiming ?? []) {
      if ((action === 'zoom' && w.route !== 'zoom') || (action === 'scroll' && w.route !== 'pan')) continue;
      const same = e => wheelEvidence(e).wheelTiming?.find(x => x.target === w.target && x.route === w.route);
      yield {
        label: wheelLabel(w) + ' timing', independent: true,
        wait: e => wheelWait(same(e)),
        read(e) {
          const match = same(e);
          if (match) return { detail: describeWheel(match) };
        },
      };
      if (w.target === 'pattern') yield cameraReceipt('wheel-' + w.route, wheelLabel(w));
    }
  }
  // A flush can receive an earlier camera submission without a wheel
  // batch of its own. Its kind identifies the Pattern route for this
  // report only. It cannot establish a gesture for comparison visits.
  if (receiver && jerk && ['scroll', 'wheel', 'zoom'].includes(action) &&
      !/\b(?:drag\w*|pinch\w*|swip\w*|flick\w*|touch|finger\w*)\b/i.test(n.text) &&
      patternPane(receiver) && !wheelEvidence(receiver).wheelTiming) {
    const response = readCameraResponse(receiver);
    const route = response?.kind === 'wheel-pan' ? 'pan' : response?.kind === 'wheel-zoom' ? 'zoom' : null;
    if (route && (action === 'wheel' || route === (action === 'zoom' ? 'zoom' : 'pan')))
      yield cameraReceipt(response.kind, wheelLabel({ target: 'pattern', route }));
  }
  if (has('generator-visibility')) yield {
    label: 'generator marks',
    read(e) {
      const marks = generatorReading(e);
      if (marks) return { detail: marks.replace(/\.$/, ''), signal: (e.generatorMarks ?? e.fidelity.generatorMarks).empty > 0 };
    },
  };
  if (artifact) {
    yield {
      label: 'visual artifact alerts',
      read(e) {
        // The original zoom may be secondary to a drag. A later zoom
        // only tests this report if it reached the same recorded scale.
        if (gesture?.action === 'zoom' && e !== original &&
            (!Number.isFinite(original?.zoom) || original.zoom <= 0 || e.zoom !== original.zoom)) return;
        const alert = artifactAlert(e);
        if (alert) return { detail: alert + ' · partial evidence, exact artifact unknown', signal: true };
      },
    };
    return;
  }
  for (const key of fams) {
    if (key === 'pops' && playJump) continue;
    if (['blur', 'ghost', 'blank', 'pops', 'switch', 'flicker', 'stop', 'seam', 'labelJump', 'rimGap'].includes(key))
      yield visualProbe(key, original, gesture);
    if (key === 'blur') {
      const regional = regionalProbe(n, original);
      if (regional) yield regional;
    }
  }
  const play = gesture?.action === 'play' && (jerk || playJump);
  // A report of missed jerks may never use the word "skip". Slowness
  // alone (for example, a slow mouse response) does not name this meter.
  const counter = (play || ['skips', 'jerk', 'stutter', 'jitter', 'choppy', 'hitch', 'pause'].some(has)) &&
    (n.meterMissedClaim || has('missed-by-meter') || has('meter-missed-some'));
  if (counter) yield {
    label: 'visible skip counter',
    wait: e => Math.max(e.skipMeter.maxWaitMs ?? 0, e.skipMeter.pendingMs ?? 0),
    read(e) {
      const m = e.skipMeter;
      if (m?.pendingFromEarlier || (m?.carriedWaitMs != null && !m.writes && m.pendingMs == null)) return;
      if (m?.mode === 'on' && (m.canvas != null || m.pendingMs != null))
        return { detail: describeSkipMeter({ ...m, carriedWaitMs: undefined }) + '. Canvas submission does not establish display time',
          signal: m.pendingMs > 0 || (m.canvas != null && m.canvas < m.account) };
    },
  };
  if (counter) yield {
    // An earlier update may have completed before the bar was hidden.
    // Keep the bar state separate from a reading of the visible canvas.
    label: 'skip counter state at flush', optional: true,
    wait: e => e.skipMeter.maxWaitMs,
    read(e) {
      const m = skipMeterReading(e.skipMeter);
      if (!m || (m.mode === 'on' && (!m.writes || m.canvas != null || m.pendingMs != null))) return;
      return { detail: describeSkipMeter({ ...m, carriedWaitMs: undefined }) + '. Display time unknown' };
    },
  };
  if (counter) yield {
    // A final bar refresh can run after the last scene frame. It does
    // not establish a matching gesture in this or the earlier window.
    ...carried, label: 'counter submission across recordings',
    wait: e => e.skipMeter.carriedWaitMs,
    read(e) {
      const wait = skipMeterReading(e.skipMeter)?.carriedWaitMs;
      if (wait != null) return { detail: `wait began earlier and ended here after ${wait} ms total. ` +
        'CPU pressure describes only the receiving window. Gesture and display time unknown' };
    },
  };
  if (counter) yield {
    ...carried, label: 'pending counter update from an earlier recording',
    wait: e => e.skipMeter.pendingMs,
    read(e) {
      const m = skipMeterReading(e.skipMeter);
      if (m?.pendingFromEarlier && m.pendingMs != null) return {
        detail: `already pending for at least ${m.pendingMs} ms. CPU pressure describes only the receiving window. Gesture unknown`,
      };
    },
  };
  if (play) yield {
    label: 'Play timing',
    wait: e => e.playHold?.durationMs,
    read(e) {
      const camera = playEvidence(e);
      const parts = camera ? [camera.text] : [];
      if (e.playHold) parts.push(`longest measured camera hold ${e.playHold.durationMs} ms`);
      const signal = parts.length > 0;
      const b = e.playBoundary;
      if (b?.before != null) parts.push(`${b.before} ${b.before === 1 ? 'skip' : 'skips'} before the first recorded Play start, ${e.skips - b.before} at or after it`);
      if (parts.length) return { detail: parts.join(' · '), signal };
    },
  };
  // Startup time and a hold during motion answer different questions.
  // Keep their longest observations separate. Neither a slow start nor
  // a response to an earlier start establishes a jump on screen.
  if (play) yield {
    label: 'Play start to camera submission', optional: true,
    wait: e => playStart(e).playSubmitMs,
    read(e) {
      const detail = describePlayStart(e);
      if (detail) return { detail };
    },
  };
  if (play) yield cameraReceipt('play', 'Play');
  const input = gesture?.input;
  if (input && (has('slow') || jerk)) yield {
    label: input + ' drag timing', input, optional: !has('slow'),
    wait: e => e.dragSubmitMs[input],
    read(e) {
      const ms = e.dragSubmitMs?.[input];
      if (allowsPane(e, 'pattern') && Number.isFinite(ms) && ms >= 0 && ms <= 600000)
        return { detail: 'longest response · ' + dragSubmission(ms, e.dragDispatchMs?.[input]) + '. Display time unknown' };
    },
  };
  if (!jerk && !playJump) return;
  // These are totals for the whole visit. Neither establishes which
  // action was late or whether a late picture reached the display.
  yield {
    label: 'frame clock runs', wholeVisit: true, optional: true, wait: e => frameClockOf(e)?.peak.clockMs,
    read(e) {
      const clock = frameClockOf(e);
      if (clock) return { detail: describeClock(clock) };
    },
  };
  yield {
    label: 'motion onset timing', wholeVisit: true, optional: true,
    read(e) {
      const detail = onsetTiming(e);
      if (detail) return { detail };
    },
  };
  yield {
    label: 'WebKit start timing', wholeVisit: true, optional: true,
    read(e) {
      const detail = lateStarts(e);
      if (detail) return { detail };
    },
  };
  yield {
    label: 'paired browser timestamps', wholeVisit: true,
    wait: e => slimPresentation(e)?.maxHeldMs,
    read(e) {
      const p = slimPresentation(e);
      if (p?.pairs > 0) return {
        detail: timingEvidence(p, { forReturn: true }),
        signal: p.held > 0 || p.lost > 0,
        latencyMs: sustainedLatency(p),
      };
    },
  };
  // Keep the two peaks independent. A slow handoff and a late browser
  // timestamp need not describe the same input, or even the same visit.
  for (const [key, stage] of inputStages) yield {
    label: 'input to ' + stage, wholeVisit: true, optional: true,
    wait: e => inputWait(e, key),
    read(e) {
      const detail = inputDetail(e, key, stage);
      if (detail) return { detail: detail + '. Whole recording, gesture and display time unknown' };
    },
  };
  // A recording without a complete pair cannot fill the reading above
  // or stand in for a comparison on a quieter visit.
  yield {
    label: 'browser timestamp coverage', optional: true, wholeVisit: true,
    read(e) {
      const p = slimPresentation(e);
      if (p?.pairs) return;
      const mode = describeProbe(e);
      if (p?.gaps || p?.pending) return { detail: [mode, timingEvidence(p)].filter(Boolean).join(' · ') };
      if (mode) return { detail: mode + ' · No timed pairs available · display timing unknown' };
    },
  };
  // Keep older grids and the page's drawing intervals as context only.
  // Neither can fill a missing pair or identify the time of a jump.
  yield {
    label: 'rounded browser intervals', wholeVisit: true, optional: true,
    read(e) {
      const p = slimPresentation(e);
      if (!p?.bins) return;
      const [zero, , , three, longer] = p.bins;
      return { detail: timingEvidence(p).replace(/\.$/, ''), signal: zero + three + longer > 0 };
    },
  };
  yield {
    label: 'page draw intervals', wholeVisit: true, optional: true,
    wait: e => e.intMax,
    read(e) {
      if (has('cold-start') || e.anom?.some(k => LIFECYCLE_JERK_ANOMALIES.has(k))) return;
      const parts = [];
      if (Number.isFinite(e.intMax) && e.intMax > 0) parts.push(`longest interval ${e.intMax} ms`);
      if (Number.isSafeInteger(e.verySlowF) && e.verySlowF >= 0)
        parts.push(`${e.verySlowF} very slow frame${e.verySlowF === 1 ? '' : 's'}`);
      if (!parts.length) return;
      if (Number.isFinite(e.drawHz) && e.drawHz > 0) parts.push(`${e.drawHz} Hz draw target`);
      const source = ['shown', 'handover', 'clock'].includes(e.by) ? ` (${e.by})` : '';
      if (Number.isSafeInteger(e.counted)) parts.push(`${e.counted} counted skip${e.counted === 1 ? '' : 's'}${source}`);
      return { detail: parts.join(' · ') + ` over ${e.frames} frames. Draw intervals do not establish display time`,
        signal: (e.verySlowF > 0 || e.frames >= 30) && hasLongDrawGap(e) };
    },
  };
}

export function returnMeasurement(n, original, returns, gesture, { carriedOnly = false } = {}) {
  // Preserve the original single-reading shape for saved days. Each
  // additional question has its own sample, warning and comparison.
  const receiver = carriedOnly && returns.length === 1 && returns[0].id === n.episodeId &&
    !n.inferred && n.devKey && n.devKey === returns[0].devKey ? returns[0] : null;
  const [first, ...also] = Array.from(probesFor(n, original, gesture, receiver))
    .flatMap(p => selectReadings(p, returns, gesture, carriedOnly));
  if (!first) return null;
  return also.length ? { ...first, also } : first;
}

function selectReadings(probe, returns, gesture, carriedOnly) {
  // Keep an observed warning or a measurement selected for review,
  // even when a quieter visit offers a useful second comparison.
  let priority, sample, responseOnly, peak, delayed;
  for (const e of returns) {
    if (e.id == null || !visibleReading(e) || !Number.isSafeInteger(e.frames) || e.frames < 0 || e.surfaceMixed) continue;
    // A measured pointer response can arrive before the first frame
    // reaches the sync counter. Keep its own episode and CPU
    // pressure without attributing it to a gesture in another window.
    const ms = probe.input && allowsPane(e, 'pattern') ? e.dragResponseOnlyMs?.[probe.input] : null;
    if (Number.isFinite(ms) && ms >= 0 && ms <= 600000 && (!responseOnly || ms > responseOnly.ms)) {
      responseOnly = { episodeId: e.id, build: e.build, load: loadGroup(e.loadContext), input: probe.input, ms };
      const dispatch = e.dragResponseOnlyDispatchMs?.[probe.input];
      if (Number.isFinite(dispatch) && dispatch >= 0 && dispatch <= ms) responseOnly.dispatchMs = dispatch;
    }
    if ((carriedOnly && !probe.carried) || (!probe.settled && e.frames === 0)) continue;
    if (gesture && !probe.independent && !gesture.matches(e)) continue;
    const reading = probe.read(e);
    if (!reading) continue;
    const load = loadGroup(e.loadContext);
    const mixed = probe.wholeVisit && e.acts?.some(a => a && a !== e.act);
    const detail = mixed ? 'Whole episode, multiple actions · ' + reading.detail : reading.detail;
    const row = { episodeId: e.id, build: e.build, detail, load };
    // Keep the ordinary comparison and the longest observed wait for
    // this specific measurement. Duration alone never creates a warning.
    const wait = probe.wait?.(e);
    const candidate = { row, ms: Number.isFinite(wait) && wait > 0 ? wait : 0, latencyMs: reading.latencyMs };
    if (candidate.ms > (peak?.ms ?? 0)) peak = candidate;
    // A slow median can occur with perfectly regular presentation.
    // Keep it independent of held or co-presented pairs and their peaks.
    const slow = reading.latencyMs >= 50;
    if (slow && (!delayed || reading.latencyMs > delayed.latencyMs)) delayed = candidate;
    if (reading.signal || reading.review) {
      if (!priority || (priority.row.load !== 'lower' && load === 'lower')) priority = candidate;
      if (!probe.wait && load === 'lower') break;
    } else if (!slow && (!sample || (sample.row.load !== 'lower' && load === 'lower'))) sample = candidate;
  }
  // A jitter report can have a measured response without a new drag.
  // Keep that receipt separate even when the drag check is optional.
  const selected = priority ?? delayed ?? sample;
  if (probe.optional && !selected && !responseOnly) return [];
  const comparison = selected?.row.load !== 'lower' && sample?.row.load === 'lower' ? sample : null;
  const longer = peak && peak.ms > Math.max(selected.ms, comparison?.ms ?? 0);
  const result = { label: probe.label, episodeId: null, ...selected?.row, ...(comparison && { comparison: comparison.row }),
    ...(longer && { longestWait: peak.row }),
    ...(responseOnly && { responseOnly }) };
  if (delayed && delayed !== selected && !(longer && delayed === peak))
    return [result, { label: 'delayed browser presentation', ...delayed.row }];
  return [result];
}
