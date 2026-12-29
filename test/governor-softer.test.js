// The picture of a card that is late, a step softer at a time and sharper again (src/governor-softer.js), as the governor goes by it.
//
// He was asked, "May the iPad go softer when its graphics card can't keep up?", and answered "yes to all" (Fri 25 Dec 2026). On Mon 28 Dec,
// 15:13, his 2222 on the iPad was jittery and nothing answered it. The rule that holds beside it is older: "I don't want to have these sharp
// transitions between qualities while I'm looking at the picture" (7 Dec). So here: one step at a time, on every device that has a card of its
// own to be late; the levels after the last step and not before; back again when the card has had room for a while, and not to and fro; and
// nothing at all where the card is not late, or where it is no softer picture that a late card is given (test/governor.test.js has those).
// What the steps are: test/plan-late.test.js. A card, a browser and a screen played beside it: test/late-card.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGovernor, GOVERNOR_CONSTANTS as C } from '../src/governor.js';
import { createSofter } from '../src/governor-softer.js';
import { SOFTER } from '../src/plan-late.js';
import { createPageGovernor } from '../src/page-governor.js';
import { resetFlags, setFlags } from '../src/flags.js';
import { clearForcedKnobs, defineKnob, getKnobs, knob, setKnobs } from '../src/knobs.js';

const CARDS = Object.freeze({
  ipad: { renderer: 'Apple GPU', isPhone: false, isTouch: true, highResTablet: true },
  m5Chrome: { renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5, Unspecified Version)', isPhone: false, isTouch: false },
  m5Safari: { renderer: 'Apple GPU', isPhone: false, isTouch: false },
  pixel9: { renderer: 'ANGLE (ARM, Mali-G715, OpenGL ES 3.2)', isPhone: true, isTouch: true },
  pixel10: { renderer: 'ANGLE (Imagination Technologies, PowerVR D-Series DXT-48-1536, OpenGL ES 3.2)', isPhone: true, isTouch: true },
  // (and those that are given something else, or nothing)
  uhd600: { renderer: 'ANGLE (Intel, Mesa Intel(R) UHD Graphics 600 (GLK 2), OpenGL 4.6)', isPhone: false, isTouch: false },
  arc140T: { renderer: 'ANGLE (Intel, Intel(R) Arc(TM) 140T GPU (32GB) (0x00007D51) Direct3D11 vs_5_0 ps_5_0, D3D11)', isPhone: false, isTouch: false },
  maliG78: { renderer: 'ANGLE (ARM, Mali-G78, OpenGL ES 3.2)', isPhone: true, isTouch: true },
});
const IN_WEBKIT = new Set(['ipad', 'm5Safari']), LAST = { ipad: 4, m5Chrome: 4, m5Safari: 4, pixel9: 3, pixel10: 2 };

function knobsAsOnThePage() {
  resetFlags();
  clearForcedKnobs();
  setKnobs(Object.fromEntries(Object.keys(getKnobs()).map((name) => [name, null])));
  for (const [name, levels] of [['fluid.pressureIters', [14, 10, 8, 6, 5, 4]], ['fluid.dyeAdvect', ['maccormack', 'semilag']], ['fluid.shutterTaps', [8, 6, 4, 2, 0]], ['fluid.drsScale', [1, 0.62]],
    ['fluid.cuspCadence', ['auto', 'half', 'zoom', 'off']], ['fluid.displayFilter', ['catmull', 'bilinear']], ['fluid.stepRate', [1, 2]], ['chain.blurPasses', [2, 1]], ['chain.blurTaps', [12, 8, 6]],
    ['gl3.meshLod', ['full', 'coarse']], ['fluid.softer', SOFTER.map((_, k) => k)]]) defineKnob(name, levels, levels[0]);
}

/**
 * Motion on a device, a look at the meter every half second. `late(i, step)`: how often the card was late in the i-th, with the picture so many steps softer (an iPad's level 2 has as few pixels as the
 * last of them); `lost(i, step)`: how many pictures were lost then (as often as it was late, where nothing is said); `runs(i)`: the runs of late frames that the levels go by; `seen`: with how many of
 * its pictures the browser saw the card through.
 */
function looking(name, { late = () => 0, lost = late, runs = () => 0, seen = 0, atWork = 30, isFluid = true, inSight = true, search = '' } = {}) {
  knobsAsOnThePage();
  const st = { frames: 0, shown: 0, skips: 0, clockSkips: 0, gpuShownSkips: 0, lost: 0, cardLate: 0, by: IN_WEBKIT.has(name) ? 'handover' : 'shown', ...(IN_WEBKIT.has(name) ? { cardSeen: 0 } : { atWork: 0 }) };
  const steps = [], levels = [], at = { isFluid, inSight };
  let i = 0;
  const gov = createGovernor({
    ...CARDS[name], search, hash: '',
    onSofterChange: (now, was, why) => { assert.equal(Math.abs(SOFTER.indexOf(now) - SOFTER.indexOf(was)) === 1 || SOFTER.indexOf(now) === 0, true, 'a step at a time, or whole at once'); steps.push([i / 2, SOFTER.indexOf(now), why]); },
    onTierChange: (s) => levels.push([i / 2, s.tier, s.reason]),
  });
  return {
    gov, steps, levels, at, get now() { return 500 * i; },
    run(seconds) {
      const from = [steps.length, levels.length];
      for (const end = i + 2 * seconds; i < end;) {
        i++;
        const step = gov.tier >= 2 && !CARDS[name].isPhone ? LAST.ipad : gov.snapshot().softer, n = late(i, step), k = runs(i);
        st.frames += 30; st.lost += lost(i, step); st.cardLate += n; st.skips += k; st.clockSkips += k;
        if ('cardSeen' in st) st.cardSeen += seen; else st.atWork += atWork;
        if (st.by === 'shown') { st.shown += 30; st.gpuShownSkips += k; }
        gov.noteMotion(500 * i, { workloadKey: 'a', hardMotion: false, isFluid: at.isFluid });
        gov.sample(500 * i, { stats: () => ({ ...st, cardMs: 0, canTell: false }) }, at);
      }
      return { steps: steps.slice(from[0]), levels: levels.slice(from[1]) };
    },
    /** So many seconds in which nothing is drawn. */
    rest(seconds) { i += 2 * seconds; },
  };
}
const stepsOf = (moves) => moves.map((m) => m[1]), to = (n) => SOFTER.slice(1, n + 1).map((_, k) => k + 1);
const OLD = Object.keys(CARDS).filter((name) => !(name in LAST));

test('each of his devices whose card stays late draws a softer picture, a step at a time, and nothing else of it changes', () => {
  for (const [name, last] of Object.entries(LAST)) {
    // (late four times in each look until the picture is as soft as it gets, and in time then)
    const m = looking(name, { late: (i, step) => (step < last ? 4 : 0) }), before = getKnobs(), level = m.gov.tier, mode = m.gov.mode;
    const { steps, levels } = m.run(19);
    assert.deepEqual([stepsOf(steps), levels], [to(last), []], name);
    // (the first after a second and a half, the others a second apart at the least, all of them within seven)
    assert.ok(steps[0][0] <= 2 && steps.at(-1)[0] <= 7 && steps.every(([at, , why], k) => why === 'card-late' && (!k || at - steps[k - 1][0] >= 1)), `${name}: ${JSON.stringify(steps)}`);
    assert.deepEqual(getKnobs(), { ...before, 'fluid.softer': last }, name);
    const snap = m.gov.snapshot();
    assert.deepEqual([snap.tier, snap.mode, snap.softer, snap.size, snap.reason], [level, mode, last, SOFTER[last].size, 'card-late'], name);
    m.gov.dispose();
  }
});

test('where the card is in time nothing changes, on any class: no step, no level, no knob', () => {
  const asFor = {
    'all in time': { seen: 30 },
    'a stop of the system every ten seconds': { late: (i) => (i % 20 === 5 ? 1 : 0), seen: 30 },
    'a dozen late at once, every half a minute': { late: (i) => (i % 60 === 5 ? 12 : 0), seen: 30 },
    'pictures lost to something else all the while': { lost: () => 3, atWork: 0, seen: 30 },
  };
  for (const name of Object.keys(CARDS)) for (const [who, what] of Object.entries(asFor)) {
    if (OLD.includes(name) && who.startsWith('pictures lost')) continue;                    // (a small card goes by the pictures lost: test/governor.test.js)
    const m = looking(name, what), before = getKnobs(), level = m.gov.tier;
    assert.deepEqual([m.run(600), m.gov.tier, getKnobs()], [{ steps: [], levels: [] }, level, before], `${name}, ${who}`);
    m.gov.dispose();
  }
  // a laptop whose card had long been through with the picture before as most of the pictures were begun: something else held them up
  const desk = looking('m5Chrome', { late: () => 5, atWork: 12 });
  assert.deepEqual(desk.run(300).steps, []);
  desk.gov.dispose();
  // and one time in every half second is no card's in Safari and on a phone
  for (const name of ['m5Safari', 'pixel9', 'pixel10']) { const m = looking(name, { late: () => 1 }); assert.deepEqual(m.run(300).steps, [], name); m.gov.dispose(); }
});

test('a small card and a locked desk are given what they were, and never a softer picture', () => {
  for (const name of OLD) {
    const m = looking(name, { late: () => 5 });
    m.run(120);
    assert.deepEqual([m.steps, m.gov.snapshot().softer, m.gov.snapshot().size, knob('fluid.softer')], [[], 0, 1, 0], name);
    m.gov.dispose();
  }
});

test('its level is touched only after the last step has had four seconds to show what it is worth, and a locked laptop\'s never', () => {
  for (const name of Object.keys(LAST)) {
    // (half as much is lost at the last step, and the card is late still)
    const m = looking(name, { late: () => 4, lost: (i, step) => (step < LAST[name] ? 8 : 4) }), first = m.gov.tier;
    const { steps, levels } = m.run(40);
    assert.deepEqual(stepsOf(steps), to(LAST[name]), name);
    if (name.startsWith('m5')) { assert.deepEqual([levels, m.gov.mode], [[], 'locked'], name); m.gov.dispose(); continue; }
    assert.deepEqual(levels.map((x) => x.slice(1)), [1, 2].filter((tier) => tier > first).map((tier) => [tier, 'card-late']), name);
    assert.ok(levels[0][0] - steps.at(-1)[0] >= 4, `${name}: ${JSON.stringify([steps, levels])}`);
    // (an iPad's level 2 has a small picture by itself, a phone's has as many pixels as level 0)
    assert.equal(m.gov.snapshot().softer, name === 'ipad' ? 0 : LAST[name], name);
    m.gov.dispose();
  }
  // a print that is no flow goes no lower than the class has for such prints
  const clocks = looking('ipad', { late: () => 4, lost: (i, step) => (step < 4 ? 8 : 4), isFluid: false });
  assert.deepEqual(clocks.run(40).levels.map((x) => x.slice(1)), [[1, 'card-late']]);
  clocks.gov.dispose();
});

test('late frames that are not the card\'s cost an iPad no level where its browser saw the card through in time, and one where nobody looked', () => {
  // (level 1 takes nothing off that a script or a late clock would feel)
  const seen = looking('ipad', { runs: () => 6, seen: 30 });
  assert.deepEqual(seen.run(60), { steps: [], levels: [] });
  seen.gov.dispose();
  const blind = looking('ipad', { runs: () => 5 });
  assert.deepEqual(blind.run(60).levels.map((x) => x[2]), ['handover-skips'].concat(blind.levels.length > 1 ? ['gpu-skips-extreme'] : []));
  blind.gov.dispose();
  // and while it is the card that is late the level waits for the picture
  const both = looking('ipad', { late: (i, step) => (step < 3 ? 4 : 0), runs: (i) => (i < 12 ? 6 : 0), seen: 30 });
  assert.deepEqual([stepsOf(both.run(20).steps), both.levels], [[1, 2, 3], []]);
  both.gov.dispose();
});

test('it is sharper again a step at a time, once all has been on time for twenty seconds each; what was too much is taken back, and waits twice as long', () => {
  // the card is late with a picture that is less than `need` steps softer: warm until the hundredth second, and cool after it
  const m = looking('ipad', { late: (i, step) => (step < (i < 200 ? 2 : 0) ? 3 : 0) });
  const moves = m.run(400).steps;
  assert.deepEqual(stepsOf(moves), [1, 2, 1, 2, 1, 2, 1, 0], JSON.stringify(moves));
  const back = moves.filter(([, step], k) => k && step < moves[k - 1][1]), waits = back.map(([at]) => at - moves[moves.findIndex((x) => x[0] === at) - 1][0]);
  // (five seconds until what a step leaves of its lateness is gone, and then the wait; and once one has stood the next comes sooner)
  assert.deepEqual(waits.map((s) => Math.round((s - 5) / 20)), [1, 2, 4, 2], JSON.stringify(waits));
  assert.ok(back.every((x) => x[2] === 'card-on-time'));
  assert.deepEqual([knob('fluid.softer'), m.gov.snapshot().size, m.run(300)], [0, 1, { steps: [], levels: [] }]);
  m.gov.dispose();
  // pictures that go on being lost, though nobody can say by what, keep it as it is
  const falters = looking('ipad', { late: (i, step) => (step < 2 ? 3 : 0), lost: () => 2 });
  assert.deepEqual(stepsOf(falters.run(120).steps), [1, 2]);
  falters.gov.dispose();
});

test('a level that the card\'s lateness had cost comes back first, and then the steps', () => {
  const m = looking('ipad', { late: (i) => (i < 60 ? 4 : 0), lost: (i, step) => (i >= 60 ? 0 : step < 4 ? 8 : 4) });
  m.run(30);
  assert.deepEqual([m.gov.tier, m.gov.snapshot().softer], [2, 0], 'at level 2 the picture is small by the level');
  const { steps, levels } = m.run(300);
  assert.deepEqual(levels.map((x) => x.slice(1)), [[1, 'card-on-time'], [0, 'card-on-time']]);
  assert.deepEqual(stepsOf(steps), [3, 2, 1, 0]);
  assert.ok(steps[0][0] > levels[1][0]);
  // a rest of the hand is none of the card's: a flow goes on through it
  const running = looking('ipad', { late: () => 4, lost: (i, step) => (step < 4 ? 8 : 4) });
  running.run(30);
  assert.deepEqual([running.gov.restDueIn(running.now + 9e5), running.gov.noteRest(running.now + 9e5)], [Infinity, false]);
  running.gov.dispose(); m.gov.dispose();
});

test('where as many are late at the last step as before the steps it was not the pixels: all of it comes back, and the next try waits longer each time', () => {
  // (a tiling of 7.7 million corners, say: his star 842 in the quotient)
  const m = looking('ipad', { late: () => 4 }), there = [1, 2, 3, 4, 3, 2, 1, 0];
  const { steps, levels } = m.run(160);
  assert.deepEqual([stepsOf(steps), levels], [[...there, ...there, ...there], []], JSON.stringify(steps));
  assert.ok(steps[4][0] - steps[3][0] >= 4 && steps[7][0] - steps[4][0] <= 2, JSON.stringify(steps));
  assert.deepEqual([steps[8][0] - steps[7][0], steps[16][0] - steps[15][0]].map(Math.round), [20, 40]);
  assert.deepEqual(steps.slice(0, 8).map((x) => x[2]), [...Array(4).fill('card-late'), ...Array(4).fill('no-better')]);
  m.gov.dispose();
  // a device that goes on getting warmer loses more at the last step than it did whole, and keeps it: less than as the steps were taken
  const warming = looking('ipad', { late: () => 4, lost: (i, step) => Math.ceil(i / (step < 4 ? 2 : 6)) });
  warming.run(9);
  assert.deepEqual([stepsOf(warming.steps), warming.gov.snapshot().softer], [[1, 2, 3, 4], 4], JSON.stringify(warming.steps));
  warming.gov.dispose();
  // (and meanwhile the level goes by the runs of late frames, as it did before there were steps)
  const runs = looking('ipad', { late: () => 4, runs: () => 6 });
  runs.run(24);
  assert.deepEqual([stepsOf(runs.steps), runs.levels.map((x) => x.slice(1))], [[1, 2, 3, 4, 3, 2, 1, 0], [[1, 'handover-skips'], [2, 'gpu-skips-extreme']]], JSON.stringify([runs.steps, runs.levels]));
  assert.ok(runs.levels[0][0] > runs.steps[7][0]);
  runs.gov.dispose();
});

test('after some minutes in which nothing was drawn a card may have cooled: it is sharper by a step every eight seconds, and a latched level is let go', () => {
  const m = looking('ipad', { late: (i, step) => (i < 40 && step < 3 ? 4 : 0) });
  m.run(15);
  assert.equal(m.gov.snapshot().softer, 3);
  m.rest(60);
  assert.deepEqual(m.run(10).steps, [], 'a minute is not enough');
  m.rest(180);
  const { steps } = m.run(24);
  assert.deepEqual(stepsOf(steps), [2, 1, 0]);
  m.gov.dispose();
  // (two drops by late frames latch the level until another print or surface: until then, or until a rest of minutes)
  const latched = looking('ipad', { runs: (i) => (i < 12 ? 7 : 0) });
  latched.run(6);
  assert.deepEqual([latched.gov.tier, latched.gov.snapshot().latched], [2, true]);
  latched.run(120);
  assert.equal(latched.gov.tier, 2);
  latched.rest(180); latched.run(120);
  assert.deepEqual([latched.gov.tier, latched.gov.snapshot().latched], [0, false]);
  latched.gov.dispose();
});

test('another surface, print or chart is whole at once, and shows in half the time whether that is too much again', () => {
  for (const next of ['resetForSwitch', 'newView']) {
    const m = looking('ipad', { late: () => 3, lost: (i, step) => 6 - step }), first = m.run(12).steps;
    m.gov[next]();
    assert.deepEqual([m.steps.at(-1).slice(1), knob('fluid.softer'), m.gov.snapshot().size], [[0, 'switch-reset'], 0, 1], next);
    const from = m.now / 1000, again = m.run(12).steps;
    assert.ok(again[0][0] - from < first[0][0], JSON.stringify([first, again]));
    m.gov.dispose();
  }
  // a view that was never softer has as long as any, and is not told of
  const m = looking('ipad', { late: () => 1 }), told = m.steps.length;
  m.gov.newView(); m.gov.resetForSwitch();
  assert.equal(m.steps.length, told);
  m.gov.dispose();
  // another tab and back is the same view: it is as soft as it was
  const tab = looking('pixel9', { late: (i, step) => (step < 2 ? 4 : 0) });
  tab.run(8);
  tab.gov.resetWindow(tab.now); tab.gov.suppressMotionAdaptation(1200, tab.now);
  assert.deepEqual([tab.run(10).steps, knob('fluid.softer')], [[], 2]);
  tab.gov.dispose();
});

test('what is late while another pane is in sight says nothing of the pattern\'s picture, and a level held by hand has the whole of it', () => {
  const m = looking('ipad', { late: () => 5, inSight: false });
  m.run(60);
  assert.deepEqual(m.steps, []);
  m.at.inSight = true;
  assert.deepEqual(m.run(1).steps, [], 'nor is it held against the pattern when it comes in sight');
  m.gov.dispose();
  // (with the Surface alone in sight, the Jets on the figure, there is no picture to be made softer. So a card that is late has its level there, as
  // ever: as first built an iPad had nothing at all there, for its late times were not looked at, and so it passed for in time. And one in time has none)
  for (const [late, levels] of [[4, [[1, 'handover-skips'], [2, 'gpu-skips-extreme']]], [0, []]]) {
    const figure = looking('ipad', { late: () => late, runs: () => 6, seen: 30, inSight: false });
    assert.deepEqual([figure.run(20).levels.map((x) => x.slice(1)), figure.steps], [levels, []], `the Surface alone, the card late ${late} times in a look`);
    figure.gov.dispose();
  }
  for (const name of Object.keys(LAST)) {
    const held = looking(name, { late: () => 5, search: '?tier=0' });
    held.run(60);
    assert.deepEqual([held.steps, held.gov.mode], [[], 'manual'], name);
    held.gov.dispose();
  }
  const by = looking('m5Chrome', { late: () => 5, lost: (i, step) => 9 - 2 * step });
  by.run(4);
  assert.ok(by.gov.snapshot().softer > 0);
  by.gov.setTier(0);
  assert.deepEqual([by.steps.at(-1).slice(1), knob('fluid.softer'), by.run(30).steps], [[0, 'manual'], 0, []]);
  by.gov.setTier('auto');
  assert.ok(by.run(4).steps.length >= 1);
  setFlags({ 'perf.governor': false });
  assert.deepEqual([by.steps.at(-1)[1], knob('fluid.softer'), by.run(30).steps], [0, 0, []]);
  resetFlags();
  by.gov.dispose();
});

test('a finger on an iPad that had said it takes none keeps its picture as soft as it was', () => {
  knobsAsOnThePage();
  const m = looking('m5Safari', { late: (i, step) => (step < 2 ? 5 : 0) });
  m.run(8);
  assert.equal(m.gov.snapshot().softer, 2);
  m.gov.noteTouchActive(true);
  assert.deepEqual([m.gov.snapshot().gpuClass, m.gov.snapshot().softer, knob('fluid.softer')], ['mobile_mid', 2, 2]);
  m.gov.noteTouchActive(false);
  assert.deepEqual([m.gov.snapshot().gpuClass, m.gov.snapshot().softer, knob('fluid.softer')], ['desktop_high', 2, 2]);
  m.gov.dispose();
});

test('the ladder by itself: a look right after a step says nothing, and no two steps are nearer than a second', () => {
  const ladder = createSofter(C), can = { late: 0.4, lost: 6, drawn: 30, canSoften: true, canLower: false }, words = [];
  for (let k = 1; k <= 14; k++) words.push(ladder.look(500 * k, { ...can, canSoften: ladder.steps < 4 }));
  assert.deepEqual(words, ['', '', 'softer', 'settling', 'softer', 'settling', 'softer', 'settling', 'softer', 'settling', '', '', '', '']);
  assert.deepEqual([ladder.steps, ladder.levels, ladder.isLate()], [4, 0, true]);
  assert.equal(ladder.look(7500, { ...can, late: null }), '', 'the pattern is not in sight');
  ladder.newView();
  assert.deepEqual([ladder.steps, ladder.isLate()], [0, true]);
  ladder.reset();
  assert.deepEqual([ladder.steps, ladder.isLate()], [0, false]);
});

test('the page is told of each step: its quality, the meters and the episode, with the reason, and nothing that stands is drawn anew', () => {
  knobsAsOnThePage();
  const st = { frames: 0, shown: 0, skips: 0, clockSkips: 0, lost: 0, cardLate: 0, cardSeen: 0, by: 'handover' }, told = [], quality = [];
  const gl = { RENDERER: 1, MAX_TEXTURE_SIZE: 2, isContextLost: () => false, getExtension: (name) => (name === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 3 } : null), getParameter: (what) => (what === 3 ? 'Apple GPU' : what === 2 ? 16384 : null) };
  const meter = { fidelity: { noteTransition: (kind, x) => told.push([kind, x.fromScale, x.toScale, x.reason]) }, syncMon: { runStats: () => ({ ...st }) }, markMetaDirty() {}, paintLatency() {}, setQualityNow: (q) => quality.push(q.size), getQualityNow: () => ({ tier: 0 }), takeCardMs: () => 0 };
  const { governor, sampleGovernor } = createPageGovernor({
    page: { pane: {}, view: { m: {} } }, meter, getFluid: () => ({ getGlContext: () => ({ gl }) }), getChainGl: () => null, getPaneBridge: () => null, getStage: () => null, getFluidInitStats: () => ({ isMobile: true }),
    onTierInvalidate: () => told.push('drawn anew'), getSkipLog: () => ({ recordTierChange: (x) => told.push([x.kind, x.fromDrs, x.toDrs, x.reason, x.fromTier, x.toTier]) }),
  });
  try {
    for (let i = 1; i <= 8; i++) { st.frames += 30; st.cardLate += 4; st.lost += 8; st.cardSeen += 30; sampleGovernor(500 * i, { isFluid: true, inSight: true }); }
    assert.deepEqual(told, [1, 2, 3].flatMap((k) => { const [was, now] = [SOFTER[k - 1].size, SOFTER[k].size]; return [['render-res', was, now, 'card-late'], ['size', was, now, 'card-late', 0, 0]]; }), JSON.stringify(told));
    assert.deepEqual([quality.at(-1), governor.snapshot().size], [0.7, 0.7]);
  } finally { governor.dispose(); }
});
