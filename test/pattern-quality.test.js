// Which pictures of the pattern are told as another painter's, or as coarser ones.
//
// His ask of Wed 23 Dec 2026, 22:53: "go through the telemetry and look at the hitches and pops. Try to come up with some common causes
// and go ahead and fix them." Under a fast drag the strands' painter shows its last sharp picture again, moved, for one or two pictures of
// three (plan-pattern.js, planReproject: on a touch screen always, elsewhere where a frame's script is slow). The two are one picture: at
// the same place they are a fifth of a unit of CIELAB apart. The meter took the word 'reproj' for another painter at a lower level: 71 of
// the pops from 22 Dec on were counted at such a "switch", which nobody can see.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPatternQuality } from '../src/pattern-quality.js';
import { createDrew, lodStateOf } from '../src/pane-report.js';
import { PATHS } from '../src/pane-painters.js';

/** The pattern's quality with a pane that says what it drew. picture(path, more): one picture of a drag -> what the look at it was told. */
function openQuality(print = 'weave') {
  const drew = createDrew(), told = [], tiers = [], looks = [], blur = { drsScale: 1 };
  const disc = { renderPath: () => drew.renderPath, blurInfo: () => blur, lodInfo: () => ({ drsScale: 1, patScale: 1 }), lodState: () => lodStateOf(blur, drew) };
  const fstate = { didMove: true, keepMoving: true, zoomChanged: false, hadSlide: false, hadPhase: false, restSnap: false };
  const quality = createPatternQuality({
    page: { view: { m: { kind: 'H' } }, print: { kind: print } }, c2El: { width: 800, height: 600 },
    meter: { fidelity: { noteTransition: (kind, more) => told.push([kind, more.fromPath || more.lodSource, more.toPath || more.renderPath]), recordAnomaly() {}, ppt: () => 1 }, maybeScheduleNonFluidProbe: (meta) => looks.push(meta) },
    tell: { metrics() {} }, getDisc: () => disc, getFstate: () => fstate, getLodGov: () => ({ justRestored: false }), getLastFrameBlurred: () => true,
    getSkipLog: () => ({ recordTierChange: (change) => tiers.push(change) }), noteResChanged() {},
    isClocksBallActive: () => false, activeRenderPath: (d) => d.renderPath(), isPageHiddenNow: () => false,
  });
  let t = 1000;
  const picture = (path, more = {}) => {
    Object.assign(drew, { renderPath: path, lod: 0, ...more });
    const f = { ctx: { handoverMs: 0, dtSec: 1 / 60 }, t: t += 1000 / 60, disc, fstate, blurNow: true, slidingNow: false, nonFluidZoomSettled: false, playCtrl: { getPlay: () => null } };
    f.sampled = quality.sampleNonFluidFidelity(f);
    quality.look(f);
    return looks.at(-1);
  };
  return { picture, told, tiers, blur };
}

test('on a ball\'s map the sheet that is read is stretched more and less as the ball turns, and no scale flickers for that; a painter that takes fewer pixels is told', () => {
  // (by the walk over every view, tools/meter-net.mjs, Sun 27 Dec 2026: Voronoi of ∗532 on Peirce's map, Play at ×16, 0.4 to 1.3 pixels to a texel and back twice a round)
  const { picture, told, tiers, blur } = openQuality('chain'), snaps = () => told.filter(([kind]) => kind === 'drs-snap').length + tiers.filter((c) => c.kind === 'drs-snap').length;
  for (const ppt of [0.45, 1.02, 1.32, 1.02, 0.45, 1.32, 0.6, 1.3, 1]) { blur.ppt = ppt; picture('sphere-gl'); }
  assert.equal(snaps(), 0);
  blur.drsScale = 0.66; picture('sphere-gl');
  assert.equal(snaps(), 2);
  blur.drsScale = 1; picture('sphere-gl');
  assert.equal(snaps(), 4, 'and so is its way back');
});

test('the last picture shown again, moved, is its painter\'s still: no switch, no lower level, and no look at once', () => {
  const { picture, told, tiers } = openQuality();
  picture('chain-gl');
  for (const path of ['reproj', 'reproj', 'chain-gl', 'reproj', 'chain-gl', 'reproj', 'reproj', 'chain-gl']) {
    const look = picture(path);
    assert.deepEqual([look.renderPath, look.renderPathChanged, look.lodChanged, look.causeHint], ['chain-gl', false, false, ''], path);
  }
  assert.deepEqual([told, tiers], [[], []]);
});

test('a level that changes between two drawn pictures is told once, as the second is drawn, whatever was moved between them', () => {
  const { picture, told, tiers } = openQuality(), coarse = { lod: 0.4 };
  picture('chain-gl');
  picture('reproj'); picture('reproj');
  assert.equal(told.length, 0);
  assert.equal(picture('chain-gl', coarse).causeHint, 'lod-switch');
  picture('reproj', coarse); picture('chain-gl', coarse); picture('reproj', coarse);
  assert.deepEqual(told.map(([kind]) => kind), ['lod-switch']);
  picture('chain-gl');
  assert.deepEqual([told.map(([kind]) => kind), tiers.map((c) => c.reason)], [['lod-switch', 'lod-switch'], ['drs,coarse-collar', 'full']]);
});

test('one painter after another is told, for every two of them', () => {
  const painters = PATHS.filter((path) => path !== 'reproj');
  for (const from of painters) for (const to of painters) {
    if (from === to) continue;
    const { picture, told } = openQuality();
    picture(from);
    const look = picture(to);
    assert.equal(look.renderPathChanged, true, `${from} to ${to}`);
    assert.ok(told.some(([kind, a, b]) => kind === 'render-path-switch' && a === from && b === to), `${from} to ${to}: ${JSON.stringify(told)}`);
  }
});
