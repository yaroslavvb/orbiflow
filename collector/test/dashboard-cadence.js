import assert from 'node:assert/strict';
import path from 'node:path';

// Same rate, different cadence. Cover the 442 Scrolls histogram reported
// in #17894, timed and missing adjacent pairs, a capped log, and no timing.
export async function checkCadence({ page, phone, laptop, screenshotDir }) {
  const grid = { hz: 120, by: [3, 10, 198, 11, 1], ms: 3692 };
  const base = { app: 'orbiflow', sig: '442', print: 'scrolls', chart: 'plane', primaryAction: 'play',
    ts: Date.now(), durationMs: 4000, deviceLabel: 'Phone', by: 'shown', drawHz: 60, hz: 60,
    pacerDiv: 1, fps: 59.7, frames: 224, skips: 8, lostPictures: 7.5, skipRuns: 11 };
  const times = [250, 1250, 1970, 2250, 3250].map((tRelMs, i) => ({
    tRelMs, kind: i === 2 ? 'lost' : 'held', dtMs: i === 2 ? 0 : 25, dueMs: 16.67,
  }));
  const browser = { pairs: 220, ms: 3667, held: 4, lost: 1, maxHeldMs: 25, gaps: 2, missing: 3, pending: 1, samples: times,
    spacing: { intervals: 3, within1s: 2, maxMs: 1008.33 } };
  const timed = { ...base, hz: 120, pacerDiv: 2, stood: { hz: 120, by: [1, 2, 213, 4, 0], ms: 3667, presentation: browser } };
  const gpu = { ...base, by: 'handover', skips: 51, skipRuns: 0, lostPictures: 0,
    skipBreakdown: { gpuBackpressure: 51 }, gpuAttributedOnly: true };
  const jets = { ...base, sig: 'x', chart: 'projdisc', print: 'jets', primaryAction: 'wheel', frames: 342, skips: 5 };
  const motion = { v: 1, solver: 'sphere', frames: 120, wallMs: 2000,
    clockFrames: 60, clockMs: 1000, simMs: 250, steps: 128,
    childFrames: 30, childClockMs: 400, childSimMs: 200, childSteps: 30,
    fixedFrames: 22, pairs: 3, unmatchedPairs: 2, observedMs: 250, travelPx: 5, patches: 36 };
  const quiet = { ...base, skips: 0, skipRuns: 0, lostPictures: 0, pops: 0, anomalyCount: 0 };
  const ring = { ...quiet, sig: '*22i', chart: 'ring', print: 'jets', visiblePanes: 'pattern' };
  const wrap = { v: 1, copies: 8, period: 15, colors: 3, moved: 3, steps: 5, shift: 3,
    probes: 2, rows: 64, jumps: 16, hits: 2 };
  const unfolded = { ...quiet, sig: '∞∞∞', chart: 'disc', print: 'jets', mode: 'unfold',
    primaryAction: 'surface-turn', visiblePanes: 'covered' };
  const seams = { v: 1, phase: 3, at: 964, checks: 7, expected: 32, missing: 2, faint: 1, sampled: 8, weak: 2 };
  const sphere = { ...quiet, sig: '**', chart: 'riemann', print: 'jets', visiblePanes: 'pattern' };
  const pole = { v: 1, probes: 5, holes: 3, radius: 43, inner: 2, outer: 171 };
  const tabSwitches = { checked: 2, jumps: 1, maxPx: 33 };
  const glow = { ...quiet, sig: '3333', chart: 'disc', print: 'jets', primaryAction: 'wheel',
    jetMotion: { ...motion, solver: 'hyperbolic', ground: { bursts: 4, raised: 2, moving: 3, raisedMoving: 2, peak: 27 } } };
  const surface = {
    cutBands: { jagged: 2, checked: 5, jaggedEnds: 1, handleEnds: 2, maxPx: 0.7 },
    surfaceAliasQueued: 4, surfaceAliasChecks: 3, surfaceAliasRisks: 1,
  };
  const episodes = [
    { ...base, id: 17894, stood: grid },
    { ...timed, id: 201 },
    { ...timed, id: 202, stood: { ...grid, presentation: { ...browser, held: 13, lost: 1,
      samples: Array.from({ length: 12 }, (_, i) => ({ ...times[0], tRelMs: 140 + 195 * i })) } } },
    { ...base, id: 203, stood: { hz: 120, by: [0, 0, 0, 0, 0], ms: 0,
      presentation: { pairs: 0, ms: 0, held: 0, lost: 0, gaps: 2, missing: 6, samples: [] } } },
    { ...base, id: 204, stood: { hz: 0, by: [0, 1], presentation: { pairs: null } } },
    { ...timed, id: 205, stood: { ...timed.stood, presentation: { ...browser, samples: [] } } },
    { ...timed, id: 206, skips: 0, skipRuns: 0, lostPictures: 0,
      stood: { hz: 120, by: [0, 0, 220, 0, 0], ms: 3667,
        presentation: { pairs: 220, ms: 3667, held: 0, lost: 0, gaps: 0, missing: 0, samples: [] } } },
    { ...gpu, id: 207, gpuEstimatedSkips: 51, stood: { hz: 60, by: [0, 224, 0, 0, 0], ms: 3733 },
      skipEvents: [
        { cause: 'No timestamp' },
        { tRelMs: 0, gpuMs: null, gpuQueueMs: 41.3 },
        { tRelMs: 200, gpuMs: 26.8, gpuMsSource: 'event', gpuQueueMs: 32.5 },
        { tRelMs: 300, gpuMs: 4, gpuMsSource: 'frame' },
        { tRelMs: 400, gpuMs: 5, gpuMsSource: 'snapshot' },
        { tRelMs: 500, gpuMs: 0 },
      ] },
    { ...gpu, id: 208 },
    // His 3333 Scrolls report at 09:00. Only the peak was available.
    { ...base, id: 14081, sig: '3333', frames: 60, skips: 2, pops: 0, ghostMax: 1.2,
      fidelity: { ghost: { ghostFrames: 99 } } },
    { ...base, id: 209, ghostFrames: 0, ghostSamples: 228, ghostMovingFrames: 228, ghostShutterFrames: 227, shutterCoveredPct: 100 },
    { ...base, id: 210, ghostFrames: 0, ghostSamples: 0, ghostMovingFrames: 0, ghostShutterFrames: 0 },
    { ...base, id: 211, ghostFrames: 3, ghostSamples: 10, ghostLostDetail: true, ghostMax: 0.75, pops: 1,
      ghostMovingFrames: 7, ghostShutterFrames: 4,
      anomalies: [{ kind: 'severe-ghosting', tRelMs: 200, stepPx: 24, blurSteps: 0.6, blurTaps: 10, blurPasses: 2, tentTravel: 14.4 }],
      generatorMarks: { samples: 10, drawn: 6, empty: 2, sharp: 3, exposed: 2, ghostFrames: 1 } },
    { ...base, id: 212, ghostFrames: 2 },
    { ...jets, id: 18824 }, // The original report had only wheel and frame timing.
    // Time + Color coverage across moving and still samples, delayed and
    // instantaneous comparisons, and legacy episodes with no observations.
    { ...jets, id: 213, sig: '442', chart: 'plane', producer: 'human', diagnostics: { jetMotion: { ...motion, solver: 'flat',
      minShortPx: 400, maxShortPx: 800, travelPct: 1, dyeReads: 10, dyeRequests: 12,
      fringe: { patches: 18, ridges: 4, peak: 25 },
      bands: { profiles: 32, matched: 4, longestSpanPx: 24 },
      tcInk: { samples: 4, pairs: 20, error: 6.4, peak: 10.5, moving: 12, moveError: 8, stillError: 4,
        delayed: 12, delayError: 7, maxLag: 1.5 },
      picturePairs: 60, pictureHeld: 12, pictureMaxRun: 4, pictureUnclear: 7, pictureMs: 1000,
      pictureFixedPairs: 15, pictureFixedHeld: 10, pictureFixedMs: 250 } } },
    { ...jets, id: 214, jetMotion: { ...motion, clockMs: 0, simMs: 0, childClockMs: 0,
      bands: { profiles: 16, matched: 2, longestSpanPx: 24 },
      childSimMs: 0, observedMs: 0, travelPx: 0, pairs: 0, patches: 0 } },
    { ...jets, id: 215, sig: '442', chart: 'plane', jetMotion: { ...motion, solver: 'flat', simMs: 0, travelPx: 0,
      fringe: { patches: 9, ridges: 0, peak: 4 },
      bands: { profiles: 16, matched: 0, longestSpanPx: 0 },
      tcInk: { samples: 1, pairs: 8, error: 0, peak: 0, moving: 0, stillError: 0, delayed: 0 },
      picturePairs: 3, pictureHeld: 3, pictureMaxRun: 3, pictureUnclear: 0, pictureMs: 50,
      pictureFixedPairs: 0, pictureFixedHeld: 0, pictureFixedMs: 0 } },
    { ...jets, id: 216, skips: 0, anomalyCount: 2,
      anomalies: [{ tRelMs: 500, kind: 'sampled-scene-pulse', severity: 'low', score: 8, thresh: 4 },
        { tRelMs: 500, kind: 'sampled-scene-fringe', severity: 'low', source: 'scene', score: 25, thresh: 8 }],
      jetMotion: { ...motion, fringe: { patches: 18, ridges: 4, peak: 25 },
        picturePairs: 16, pictureHeld: 0, pictureMaxRun: 0, pictureUnclear: 0, pictureMs: 266.667,
        pictureFixedPairs: 16, pictureFixedHeld: 0, pictureFixedMs: 266.667,
        pictureDeltaRuns: 2, pictureDeltaMedian: 0.25, pictureDeltaPeak: 2 } },
    { ...base, id: 14950, sig: '*432', print: 'clocks', skips: 0, hz: 120, pacerDiv: 2,
      frames: 648, slowFrames: 2, intervalWorstMs: 42, longDrawGap: true },
    { ...base, id: 218, sig: '*532', print: 'chain', chart: 'globe', by: 'handover',
      skips: 0, lostPictures: 0, skipRuns: 0, webkitBegunLate: 2, diagnostics: { webkitBegunLate: 2 } },
    { ...base, id: 219, webkitBegunLate: 1, hitches: 1 },
    { ...base, id: 220, diagnostics: { webkitBegunLate: 1 } },
    // Window observations can arrive without an event, even after the last draw.
    { ...quiet, id: 221, ...surface, frames: 0, fidGrade: 'soft', fidWorstGrade: 'sharp', mode: 'surface' },
    { ...quiet, id: 222, lumaMean: 0.05, blankFramesMode: 'window-delta', blankFrames: 1, fidelity: { blankProbes: 8 } },
    { ...quiet, id: 223, ...surface, metricVersion: 2, blankFrames: 2, anomalyCount: 4, anomalies: [
      { kind: 'cut-band-jagged' }, { kind: 'surface-alias-risk' }, { kind: 'blank-screen' },
      { kind: 'edge-color-band', edge: 'left', flipCssPx: 15, excessCssPx: 12, flipShare: 0.25, travelCssPx: 4.5 },
    ] },
    { ...quiet, id: 224, blankFramesMode: 'legacy-cumulative', blankFrames: 9,
      surfaceAliasQueued: 1, surfaceAliasChecks: 0, surfaceAliasRisks: 1, cutBands: { checked: 2, jagged: '1' } },
    { ...quiet, id: 225, metricVersion: 2, blankFrames: 1, anomalyCount: 3, anomalies: [
      { kind: 'generator-ghosting' }, { kind: 'center-pixelated' }, { kind: 'partial-blank' },
    ] },
    // Independent of blank probes, test stale fields, a completed default
    // snapshot and multiple reads. Rows 221 and 222 predate the count.
    { ...quiet, id: 226, imageSamples: 0, lumaMean: 0.95, imgSharpness: 0.6, seamScore: 0.8, viewSwitchMs: 117 },
    { ...quiet, id: 227, fidelity: { imageSamples: 1, imgSharpness: 0, centerBlurRatio: 1, lumaMean: 0, lumaStd: 0 } },
    { ...quiet, id: 228, imageSamples: 3, lumaMean: 0.25, imgSharpness: 0.45,
      blankFramesMode: 'window-delta', blankFrames: 0, blankProbes: 0 },
    { ...quiet, id: 229, primaryAction: 'tc-tab', frames: 0, tcTabs: { checked: 1, jumps: 0, maxPx: 1 } },
    { ...quiet, id: 230, primaryAction: 'tc-tab', frames: 0, tcTabs: tabSwitches, anomalyCount: 1,
      anomalies: [{ tRelMs: 10, kind: 'tc-tab-jump', severity: 'medium', source: 'tc-tabs', offsetPx: -33, score: 33, thresh: 1 }] },
    { ...quiet, id: 231, primaryAction: 'tc-tab', frames: 0, tcTabs: tabSwitches, anomalyCount: 1, anomalies: [] },
    { ...glow, id: 232 },
    { ...ring, id: 234, ringWrap: wrap },
    { ...ring, id: 235, ringWrap: { ...wrap, probes: 0, rows: 0, jumps: 0, hits: 0 } },
    { ...ring, id: 236, ringWrap: { ...wrap, hits: '2' } },
    { ...unfolded, id: 237, frames: 0, unfoldSeams: seams },
    { ...unfolded, id: 238, unfoldSeams: { ...seams, missing: 0, faint: 0, weak: 8 } },
    { ...unfolded, id: 239, unfoldSeams: { ...seams, phase: 1, at: 315, sampled: 0, weak: 0 } },
    { ...unfolded, id: 240, unfoldSeams: { ...seams, missing: '2' } },
    { ...unfolded, id: 241, mode: 'zip', unfoldSeams: seams },
    { ...sphere, id: 242, frames: 0, riemannPole: pole },
    { ...sphere, id: 243, print: 'weave', visiblePanes: 'both', riemannPole: { ...pole, holes: 1 } },
    { ...sphere, id: 244, visiblePanes: 'surface', riemannPole: pole },
    { ...sphere, id: 245, riemannPole: { ...pole, inner: '2' } },
    { ...sphere, id: 246, print: 'kagome', riemannPole: { ...pole, holes: 0, inner: 97, finite: 1 } },
    { ...sphere, id: 247, riemannPole: { ...pole, finite: 1 } },
    { ...glow, id: 233, anomalyCount: 1,
      anomalies: [{ tRelMs: 2200, kind: 'sampled-scene-raised-ground', severity: 'low', source: 'scene', score: 2, thresh: 2 }] },
    { ...base, id: 217, skips: 0, verySlowFrames: 1, intervalWorstMs: 42, longDrawGap: true,
      anomalyCount: 1, anomalies: [{ tRelMs: 500, kind: 'draw-gap', severity: 'low',
        durationMs: 42, score: 42, thresh: 33.333, source: 'pane' }] },
    { ...base, id: 18901, sig: '248', print: 'jets', chart: 'uhp', primaryAction: 'wheel', by: 'handover',
      releaseTurn: { v: 1, source: 'wheel', at: 'rim', angleDeg: 67, beforePx: 5, afterPx: 2, samples: 3, flagged: 1 },
      uhpFold: { n: 15, left: 2, right: 0, unknown: 1, limit: 28, periodPx: 30.81, views: 3 },
      durationMs: 4100, frames: 246, skips: 18, skipRuns: 1, lostPictures: 1, gpuEstimatedSkips: 17,
      stood: { hz: 120, by: [1, 0, 244, 0, 1], ms: 4100 } },
  ];
  const match = /\/api\/episodes(?:\?|\/\d+)/;
  const handler = route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/api/episodes') return route.fulfill({ json: { episodes, total: episodes.length } });
    if (pathname === '/api/episodes/202') return route.fulfill({ status: 200, contentType: 'application/json', body: '{' });
    const ep = episodes.find(x => pathname === '/api/episodes/' + x.id);
    if (ep?.riemannPole) {
      const { riemannPole, ...fields } = ep;
      return route.fulfill({ json: { ...fields, diagnostics: { riemannPole } } });
    }
    if (ep?.unfoldSeams) {
      const { unfoldSeams, ...fields } = ep;
      return route.fulfill({ json: { ...fields, diagnostics: { unfoldSeams } } });
    }
    if (ep?.ringWrap) {
      const { ringWrap, ...fields } = ep;
      return route.fulfill({ json: { ...fields, diagnostics: { ringWrap } } });
    }
    if (ep?.uhpFold) {
      const { uhpFold, releaseTurn, ...fields } = ep;
      return route.fulfill({ json: { ...fields, fidelity: { uhpFold }, diagnostics: { releaseTurn } } });
    }
    if (ep?.tcTabs) {
      const { tcTabs, ...fields } = ep;
      return route.fulfill({ json: { ...fields, diagnostics: { tcTabs } } });
    }
    if (ep?.id === 221) return route.fulfill({ json: { ...quiet, id: 221, frames: 0, mode: 'surface', diagnostics: surface } });
    return ep ? route.fulfill({ json: ep }) : route.continue();
  };
  const row = id => page.locator('#tab-panel-operations tr[data-inspect-id="' + id + '"]');
  const panel = page.locator('#inspector-cadence');
  const close = () => page.click('#inspector-close-btn');
  const open = async id => {
    await row(id).click();
    await page.waitForSelector('#inspector-backdrop.open #inspector-load');
  };
  const estimate = page.locator('#inspector-gpu-estimate');
  const checkFits = async (section = panel) => {
    assert.ok(await section.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth));
    assert.doesNotMatch(await section.textContent(), /NaN|undefined|Infinity/);
  };
  await page.route(match, handler);
  try {
    await page.click('#refresh-now-btn');
    await row(17894).waitFor();
    assert.match(await page.textContent('#kpi-delay-sub'), /WebKit · 2 late starts/);
    assert.deepEqual(await row(218).locator('.badge-webkit').allTextContents(), ['WebKit · 2 late starts']);
    assert.match(await row(218).textContent(), /0 skips/);
    assert.equal(await row(219).locator('.badge-webkit').count(), 0);
    assert.match(await row(219).textContent(), /1 hitch\b/);
    assert.equal(await row(17894).locator('.badge-webkit').count(), 0);
    assert.deepEqual(await row(220).locator('.badge-webkit').allTextContents(), ['WebKit · 1 late start']);
    assert.equal(await page.textContent('#filter-anomaly option[value="tc-tab-jump"]'), 'Time + Color tab jump');
    for (const id of [229, 230]) assert.equal(await row(id).locator('.sample-badge').count(), 0);
    assert.match(await row(230).textContent(), /0 skips[\s\S]*1 Time \+ Color tab jump/);
    assert.deepEqual(await row(231).locator('.sample-badge').allTextContents(), ['Time + Color tab shifts · 1/2']);
    await open(229);
    assert.match(await page.textContent('#inspector-tc-tabs'), /0 of 1 switch shifted vertically over 1 CSS px/);
    await close();
    await open(231);
    assert.deepEqual(await page.locator('#inspector-body .sample-badge').allTextContents(), ['Time + Color tab shifts · 1/2']);
    await close();
    const risks = ['Jagged cut joins · 2/5', 'Surface aliasing risk · 1/3 crops'];
    assert.deepEqual(await row(221).locator('.sample-badge').allTextContents(), risks);
    assert.match(await row(222).textContent(), /0 skips[\s\S]*1 blank reading in 8 probes/);
    assert.deepEqual(await row(223).locator('.sample-badge').allTextContents(), []);
    assert.deepEqual(await row(224).locator('.sample-badge').allTextContents(), []);
    assert.deepEqual(await row(225).locator('.sample-badge').allTextContents(), ['1 blank reading']);
    for (const label of ['Jagged cut band', 'Surface aliasing risk', 'Blank screen', 'Edge color reversal'])
      assert.ok((await row(223).textContent()).includes('1 ' + label));
    for (const label of ['Generator ghosting', 'Pixelated center', 'Partly blank screen'])
      assert.ok((await row(225).textContent()).includes('1 ' + label));
    assert.match(await row(221).textContent(), /soft/);
    await open(222);
    assert.match(await page.textContent('#inspector-body'), /Pixel sample\s*Age and coverage unknown/);
    assert.match(await page.textContent('#inspector-body'), /Luma Mean \/ Std\s*0.050 \/ 0.000/);
    assert.match(await page.textContent('#inspector-blank'), /1 blank reading in 8 probes/);
    await close();
    await open(223);
    assert.equal(await page.locator('#inspector-body .sample-badge').count(), 0);
    const band = page.locator('#inspector-body .trace-item', { hasText: 'edge-color-band' });
    for (const field of ['Edge color reversal', 'edge=left', 'reversed color along 15 CSS px',
      '12 CSS px more than the interior', '25% of foreground', 'travel 4.5 CSS px'])
      assert.ok((await band.textContent()).includes(field), field);
    await close();
    assert.match(await row(17894).textContent(), /12 at ≈25 ms\+/);
    assert.equal(await row(17894).locator('.cadence-track').count(), 0);
    assert.match(await row(201).textContent(), /4 held · 1 lost/);
    assert.doesNotMatch(await row(17894).textContent(), /GPU estimate/);
    for (const id of [207, 208]) assert.match(await row(id).textContent(), /51\s+GPU estimate/);
    const risk = id => row(id).locator('.ghost-risk');
    assert.match(await risk(14081).textContent(), /peak 1\.20Count unavailable/);
    assert.equal(await risk(209).textContent(), '0 / 228');
    assert.equal(await risk(210).textContent(), 'No samples');
    assert.equal(await risk(212).textContent(), '2 flagged');
    assert.equal(await risk(207).textContent(), '—');
    assert.equal(await risk(207).locator('.generator-marks').count(), 0);
    assert.match(await risk(211).locator('.generator-marks').textContent(), /6 drawn · 2 empty · 2 unverified\s*3 sharp · 1 at risk/);
    assert.match(await risk(211).textContent(), /3 \/ 10Partial · peak 0\.75/);
    assert.equal(await risk(211).evaluate(el => el.previousElementSibling.textContent.trim()), '1');
    const jetPanel = page.locator('#inspector-jet-motion');
    assert.deepEqual(await row(232).locator('.sample-badge').allTextContents(), ['Brighter Jets ground · 2/4 bursts']);
    assert.equal(await row(233).locator('.sample-badge').count(), 0);
    assert.match(await row(233).textContent(), /1 Brighter Jets ground/);
    const ink = jetPanel.locator('#inspector-tc-ink');
    const bands = jetPanel.locator('#inspector-jet-bands');
    await open(18824);
    assert.match(await jetPanel.textContent(), /Unmeasured in this episode/);
    await close();
    assert.deepEqual(await row(213).locator('.sample-badge').allTextContents(), ['Bright two-pixel ridges · 4/18 tiles']);
    assert.equal(await row(216).locator('.sample-badge').count(), 0);
    assert.match(await row(216).textContent(), /1 Bright two-pixel ridges/);
    await open(214);
    assert.equal(await jetPanel.locator('#inspector-jet-ground').count(), 0);
    assert.equal(await jetPanel.locator('#inspector-fringe').count(), 0);
    assert.equal(await bands.count(), 0);
    assert.equal(await ink.count(), 0);
    assert.equal((await jetPanel.textContent()).match(/Unmeasured/g)?.length, 3);
    assert.match(await jetPanel.textContent(), /Rendered scene unmeasured/);
    await close();
    await open(215);
    assert.match(await bands.textContent(), /0\/16 profiles[\s\S]*0 scene px/);
    assert.match(await jetPanel.textContent(), /0\/9 patches · peak contrast 4\/255/);
    assert.match(await ink.textContent(), /mean error 0 · peak sample mean 0[\s\S]*Still view · 0 \(8 pairs\)/);
    assert.doesNotMatch(await ink.textContent(), /Moving view|Delayed subset|max lag/);
    assert.match(await jetPanel.textContent(), /Simulation · 0 simulated s\/s/);
    assert.match(await jetPanel.textContent(), /Fixed-camera dye · 0 CSS px\/s/);
    assert.match(await jetPanel.textContent(), /Sampled scene before bloom · 0 changes\/s/);
    assert.match(await jetPanel.textContent(), /Fixed-camera subset · Unmeasured/);
    assert.doesNotMatch(await jetPanel.textContent(), /RGB levels per draw/);
    await close();
    assert.match(await row(216).textContent(), /Uneven scene updates/);
    await open(216);
    assert.equal(await bands.count(), 0);
    const fringe = page.locator('#inspector-body .trace-item', { hasText: 'sampled-scene-fringe' });
    assert.match(await fringe.textContent(), /Visibility and cause are unknown.*peak contrast 25\/255 · threshold 8\/255/s);
    await checkFits(jetPanel);
    assert.match(await jetPanel.textContent(), /0\.25 median, 2 peak RGB levels per draw\s+2 qualifying runs/);
    assert.match(await page.textContent('#inspector-body'), /at least four times the median/);
    await close();
    assert.match(await row(14950).textContent(), /0 skips[\s\S]*Long draw gap/);
    await open(14950);
    assert.match(await panel.textContent(), /inferred from 2 slow frames · longest interval 42 ms · target 60 draws\/s/);
    assert.match(await panel.textContent(), /cannot confirm a missed presentation/);
    await checkFits();
    await close();
    const join = page.locator('#inspector-ring-wrap');
    const seamPanel = page.locator('#inspector-unfold-seams');
    const polePanel = page.locator('#inspector-riemann-pole');
    for (const profile of [phone, laptop]) {
      await page.setViewportSize(profile.viewport);
      await open(242);
      assert.match(await polePanel.textContent(), /Checks with a possible gap · 3 of 5/);
      assert.match(await polePanel.textContent(), /2\/255 within 43 CSS px[\s\S]*surrounding ring · 171\/255/);
      await checkFits(polePanel);
      await polePanel.screenshot({ path: path.join(screenshotDir, 'riemann-pole-' + profile.id + '.png') });
      await close();
      await open(237);
      assert.match(await seamPanel.textContent(), /Tiling · 96\.4% · worst of 7 frames checked/);
      assert.match(await seamPanel.textContent(), /32 expected · 2 missing · 1 faint/);
      assert.match(await seamPanel.textContent(), /Weak contrast at 2 of 8 sample points/);
      await checkFits(seamPanel);
      await seamPanel.screenshot({ path: path.join(screenshotDir, 'unfold-seams-' + profile.id + '.png') });
      await close();
      await open(234);
      assert.match(await join.textContent(), /8 base copies per turn · repeat every 15 copies/);
      assert.match(await join.textContent(), /3 of 3 colors change places · time shift 3\/5/);
      assert.match(await join.textContent(), /16 of 64 sampled rows had a color jump at six o’clock before bloom/);
      await checkFits(join);
      await join.screenshot({ path: path.join(screenshotDir, 'ring-join-' + profile.id + '.png') });
      await close();
      await open(233);
      const ground = jetPanel.locator('#inspector-jet-ground');
      await checkFits(ground);
      assert.match(await ground.textContent(), /2\/4 bursts\s*Moving view · 2\/3\s*Still view · 0\/1\s*Peak 15th-percentile luma · 27\/255/);
      await ground.screenshot({ path: path.join(screenshotDir, 'jet-ground-' + profile.id + '.png') });
      await close();
      await open(230);
      const tabs = page.locator('#inspector-tc-tabs');
      assert.match(await tabs.textContent(), /1 of 2 switches shifted vertically over 1 CSS px\s*Max 33 CSS px/);
      assert.equal(await page.locator('#inspector-body .sample-badge').count(), 0);
      const jump = page.locator('#inspector-body .trace-item', { hasText: 'tc-tab-jump' });
      assert.match(await jump.textContent(), /Time \+ Color tab jump.*offset -33 CSS px/s);
      await checkFits(tabs);
      await tabs.screenshot({ path: path.join(screenshotDir, 'tc-tabs-' + profile.id + '.png') });
      await close();
      await open(221);
      const image = page.locator('#inspector-body .drawer-section', { has: page.locator('#inspector-blank') });
      await checkFits(image);
      assert.match(await image.textContent(), /Pixel sample\s*Coverage unknown/);
      assert.doesNotMatch(await image.textContent(), /Img Sharpness/);
      assert.deepEqual(await image.locator('.sample-badge').allTextContents(), risks);
      await image.screenshot({ path: path.join(screenshotDir, 'visual-readings-' + profile.id + '.png') });
      await close();
      await open(226);
      await checkFits(image);
      assert.match(await image.textContent(), /Pixel sample\s*No reading\s*View switch\s*117ms/);
      assert.doesNotMatch(await image.textContent(), /Sharpness|Luma Mean|Seam|Flat \/ White|Center \/ Edge/);
      await image.screenshot({ path: path.join(screenshotDir, 'pixel-empty-' + profile.id + '.png') });
      await close();
      await open(227);
      await checkFits(image);
      assert.match(await image.textContent(), /Pixel sample\s*1 read\s*Img Sharpness\s*0\.000/);
      assert.match(await image.textContent(), /Luma Mean \/ Std\s*0\.000 \/ 0\.000/);
      await close();
      await open(228);
      await checkFits(image);
      assert.match(await image.textContent(), /Pixel sample\s*Latest of 3 reads\s*Img Sharpness\s*0\.450/);
      assert.match(await image.textContent(), /Luma Mean \/ Std\s*0\.250 \/ 0\.000/);
      await image.screenshot({ path: path.join(screenshotDir, 'pixel-latest-' + profile.id + '.png') });
      await close();
      await open(211);
      const marks = page.locator('#inspector-generator-marks');
      await checkFits(marks);
      assert.match(await marks.textContent(), /3 sharp over blur · 2 blurred with the picture · 1 without a shutter/);
      assert.match(await marks.textContent(), /Ghost risk · 1 of 3 sharp/);
      await marks.screenshot({ path: path.join(screenshotDir, 'generator-marks-' + profile.id + '.png') });
      await close();
      await open(218);
      await checkFits();
      assert.match(await panel.textContent(), /WebKit · 2 late starts[\s\S]*cannot confirm a missed presentation/);
      await panel.screenshot({ path: path.join(screenshotDir, 'late-start-' + profile.id + '.png') });
      await close();
      await open(217);
      assert.match(await panel.textContent(), /Long draw gap · 1 measured/);
      assert.match(await page.textContent('#inspector-body'), /interval 42 ms · threshold 33\.333 ms · source=pane/);
      await checkFits();
      await panel.screenshot({ path: path.join(screenshotDir, 'draw-gap-' + profile.id + '.png') });
      await close();
      const causes = page.locator('#skip-breakdown-panel');
      await checkFits(causes);
      assert.match(await causes.textContent(), /Unknown/);
      await causes.screenshot({ path: path.join(screenshotDir, 'skip-causes-' + profile.id + '.png') });
      await open(213);
      assert.match(await page.textContent('#inspector-subtitle'), /Producer · human/);
      await checkFits(jetPanel);
      const summary = await jetPanel.textContent();
      assert.match(await bands.textContent(), /4\/32 profiles[\s\S]*24 scene px/);
      assert.match(summary, /Bright two-pixel ridges before bloom · 4\/18 patches · peak contrast 25\/255/);
      const tc = await ink.textContent();
      assert.match(tc, /mean error 6\.4 · peak sample mean 10\.5/);
      assert.match(tc, /Approximate absolute RGB difference.*0–255/);
      assert.match(tc, /4 samples · 20 pairs/);
      assert.match(tc, /Moving view · 8 \(12 pairs\) · Still view · 4 \(8 pairs\)/);
      assert.match(tc, /Delayed subset · 7 \(12 pairs\) · max lag 1\.5 s/);
      assert.match(summary, /Simulation · 0\.25 simulated s\/s/);
      assert.match(summary, /Zoom solver · 0\.5 simulated s\/s/);
      assert.match(summary, /Fixed-camera dye · 20 CSS px\/s/);
      assert.match(summary, /4% of the pane’s short edge per second \(400–800 CSS px\)/);
      assert.match(summary, /10\/12 dye reads returned by capture/);
      assert.match(summary, /3 pairs over 250 ms · 2 unmatched/);
      assert.match(summary, /Sampled scene before bloom · 48 changes\/s\s+12\/60 held over 1000 ms/);
      assert.match(summary, /Longest hold · 4 intervals ·\s+7 unclear/);
      assert.match(summary, /Fixed-camera subset · 20 changes\/s\s+10\/15 held over 250 ms/);
      await jetPanel.screenshot({ path: path.join(screenshotDir, 'jet-motion-' + profile.id + '.png') });
      await close();
      await risk(211).screenshot({ path: path.join(screenshotDir, 'ghost-risk-' + profile.id + '.png') });
      await open(211);
      const inspector = page.locator('#inspector-ghost-risk');
      await checkFits(inspector);
      assert.match(await inspector.textContent(), /3 \/ 10 · Partial/);
      const coverage = page.locator('#inspector-shutter');
      assert.equal(await coverage.textContent(), '4 / 7');
      assert.match(await page.textContent('#inspector-body'), /exposure 0.6 steps.*10 samples per step.*2 shutter passes.*exposed travel 14.4 CSS px/);
      await inspector.locator('..').screenshot({ path: path.join(screenshotDir, 'ghost-detail-' + profile.id + '.png') });
      await close();
      for (const [id, value] of [[209, '227 / 228'], [210, 'No qualifying steps']]) {
        await open(id);
        assert.equal(await coverage.textContent(), value);
        await checkFits(coverage);
        await close();
      }
      await open(14081);
      assert.equal(await coverage.textContent(), 'Unknown');
      assert.match(await inspector.textContent(), /Count unavailable/);
      await close();
      await row(201).locator('.cadence-key').screenshot({ path: path.join(screenshotDir, 'cadence-key-' + profile.id + '.png') });
      await open(207);
      const readings = await page.locator('#inspector-body .trace-item.is-skip').allTextContents();
      assert.equal(readings.length, 6);
      assert.match(readings[0], /\+0ms/);
      assert.match(readings.at(-1), /Unknown\s+SKIP \(No timestamp\)/);
      const missing = page.locator('#inspector-body .trace-item.is-skip').last();
      await checkFits(missing);
      await missing.screenshot({ path: path.join(screenshotDir, 'untimed-skip-' + profile.id + '.png') });
      const queue = readings.find(s => s.includes('queue 41.3 ms'));
      assert.ok(queue && !queue.includes('timer'), 'no timer reading for a queue-only wait');
      assert.ok(readings.some(s => s.includes('GPU timer 26.8 ms') && s.includes('queue 32.5 ms')));
      assert.ok(readings.some(s => s.includes('GPU timer at capture 4.0 ms')));
      assert.ok(readings.some(s => s.includes('GPU timer at flush 5.0 ms')));
      assert.ok(readings.some(s => s.includes('GPU timer 0.0 ms')));
      const trace = page.locator('#inspector-body .trace-item.is-skip').nth(1);
      await checkFits(trace);
      await trace.screenshot({ path: path.join(screenshotDir, 'gpu-reading-' + profile.id + '.png') });
      assert.match(await page.textContent('#inspector-badge'), /51 skips/);
      assert.match(await estimate.textContent(), /All skips were attributed to GPU work.*Browser presentation times are unavailable.*visible skips are unconfirmed/);
      assert.deepEqual(await panel.locator('.cadence-bins b').allTextContents(), ['0', '224', '0', '0', '0']);
      await checkFits(estimate);
      await estimate.screenshot({ path: path.join(screenshotDir, 'cadence-gpu-' + profile.id + '.png') });
      await close();

      await open(17894);
      assert.equal(await estimate.count(), 0);
      assert.match(await panel.textContent(), /223 pictures over 3\.69 s/);
      assert.match(await panel.textContent(), /Event spacing is unknown/);
      assert.match(await panel.textContent(), /8 skips · 7\.5 picture periods lost · 11 late runs/);
      assert.deepEqual(await panel.locator('.cadence-bins b').allTextContents(), grid.by.map(String));
      assert.equal(await panel.locator('.cadence-track').count(), 0);
      await checkFits();
      await panel.screenshot({ path: path.join(screenshotDir, 'cadence-bins-' + profile.id + '.png') });
      await close();

      await open(201);
      const text = await panel.textContent();
      assert.match(text, /220 adjacent pairs · 3\.67 s measured · longest hold 25 ms/);
      assert.match(text, /Excluded 2 timing gaps · 3 missing reports/);
      assert.match(text, /1 report still pending at capture/);
      assert.match(text, /2\/3 intervals between events were 1 s or less\. Longest interval 1008\.33 ms/);
      assert.equal(await panel.locator('.cadence-track .lost').count(), 1);
      assert.deepEqual(await panel.locator('.cadence-track .held').evaluateAll(els => els.map(el => parseFloat(el.style.left))),
        [6.25, 31.25, 56.25, 81.25], 'Samples positioned within the entire episode');
      await panel.locator('summary').click();
      assert.match(await panel.innerText(), /\+1970 ms · lost\s*0 \/ 16\.67 ms/);
      await checkFits();
      await panel.screenshot({ path: path.join(screenshotDir, 'cadence-pairs-' + profile.id + '.png') });
      await close();
    }
    assert.match(await row(234).textContent(), /Ring color jump · 2\/2/);
    for (const id of [235, 236]) assert.doesNotMatch(await row(id).textContent(), /Ring color jump/);
    await open(235);
    assert.match(await join.textContent(), /No pre-bloom samples/);
    await close();
    await open(236);
    assert.equal(await join.count(), 0);
    await close();
    assert.match(await row(237).textContent(), /Missing or faint seams · 3\/32/);
    for (const id of [238, 240, 241]) assert.doesNotMatch(await row(id).textContent(), /Missing or faint seams/);
    await open(239);
    assert.match(await seamPanel.textContent(), /Opening sheet · 31\.5%[\s\S]*No contrast samples/);
    await close();
    await open(240);
    assert.equal(await seamPanel.count(), 0);
    await close();
    assert.match(await row(242).textContent(), /Possible gap at infinity · 3\/5/);
    for (const id of [243, 244, 245]) assert.doesNotMatch(await row(id).textContent(), /Possible gap at infinity/);
    await open(243);
    assert.match(await polePanel.textContent(), /Checks with a possible gap · 1 of 5/);
    await close();
    assert.match(await row(246).textContent(), /Finite patch at infinity · 1\/5/);
    assert.doesNotMatch(await row(246).textContent(), /Possible gap at infinity/);
    await open(246);
    assert.match(await polePanel.textContent(), /Finite patch of lines · 1 of 5/);
    await close();
    for (const id of [244, 245, 247]) {
      await open(id);
      assert.equal(await polePanel.count(), 0);
      await close();
    }
    assert.match(await row(18901).textContent(), /18\s+17 GPU estimates/);
    assert.match(await row(18901).textContent(), /Half-plane fold risk · 2\/30/);
    assert.match(await row(18901).textContent(), /Release turn · 67°/);
    await open(18901);
    const turn = page.locator('#inspector-release');
    assert.match(await turn.textContent(), /67° largest turn near the rim · wheel input to wheel tail/);
    assert.match(await turn.textContent(), /5 CSS px before · 2 CSS px after · 1 of 3/);
    assert.match(await turn.textContent(), /cannot establish when fingers lifted/);
    await checkFits(turn);
    const fold = page.locator('#inspector-uhp-fold');
    assert.match(await fold.textContent(), /left 2\/15, right 0\/15, unknown 1 · period 30\.81 CSS px · worst of 3 sampled frames/);
    assert.match(await fold.textContent(), /Visible gaps unconfirmed/);
    await checkFits(fold);
    assert.match(await estimate.textContent(), /17 of 18 skips were attributed to GPU work.*visible skips are unconfirmed/);
    assert.deepEqual(await panel.locator('.cadence-bins b').allTextContents(), ['1', '0', '244', '0', '1']);
    await close();
    await open(208);
    assert.equal(await fold.count(), 0);
    assert.equal(await turn.count(), 0);
    assert.equal(await panel.count(), 0);
    assert.equal(await estimate.count(), 1);
    await close();
    await open(202);
    assert.match(await page.textContent('#inspector-body'), /Full trace unavailable/);
    assert.match(await panel.textContent(), /First 12 of 14 events/);
    assert.equal(await panel.locator('.cadence-track i').count(), 12);
    await close();
    await open(203);
    assert.match(await panel.textContent(), /No adjacent browser timings/);
    assert.doesNotMatch(await panel.textContent(), /0 held/);
    await close();
    await open(204);
    assert.equal(await panel.count(), 0);
    await close();
    await open(205);
    assert.match(await panel.textContent(), /No individual event times retained/);
    await close();
    await open(206);
    assert.match(await panel.textContent(), /0 held past due/);
    assert.equal(await panel.locator('.cadence-track').count(), 0);
    await close();
  } finally {
    await page.unroute(match, handler);
    await page.setViewportSize(laptop.viewport);
  }
}
