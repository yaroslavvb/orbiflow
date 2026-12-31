// The keys of what moves, while the page sleeps. His note of Sun 20 Dec 2026, 20:03 (n-1220-200335), at the M5, on ∗442 in the
// Jets with a time offset: "when the animation stops automatically after 5 minutes, the little pause play icon at the bottom
// should also update to reflect that it's been paused."
//
// The page's own sleep (src/page-sleep.js, src/idle-sleep.js) and Play's own controller (src/play-controller.js,
// src/play-keys.js) stand here over a window made of events. Asked over every state the page can fall asleep in (Play on or
// off, the print moving or held) and every press that can wake it: on the key of the animation, on Play's key, and Space, by
// a mouse, a finger or a keyboard, in a window that was in front or behind another.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createPageSleep } from '../src/page-sleep.js';
import { createPlayController } from '../src/play-controller.js';
import { makeModel, parseSignature } from '../src/model.js';
import { playState } from './support/play-state.js';

function target() {
  const heard = new Map();
  return {
    addEventListener(type, fn) { heard.set(type, [...(heard.get(type) || []), fn]); }, removeEventListener(type, fn) { heard.set(type, (heard.get(type) || []).filter((f) => f !== fn)); },
    emit(type) { for (const fn of heard.get(type) || []) fn({ type }); },
  };
}
const was = ['window', 'document'].map((k) => [k, globalThis[k]]);
before(() => { globalThis.window = target(); globalThis.document = Object.assign(target(), { hidden: false, hasFocus: () => true }); });
after(() => { for (const [k, v] of was) { if (v === undefined) delete globalThis[k]; else globalThis[k] = v; } });

function key() {
  const attrs = {};
  return { hidden: false, title: '', setAttribute(k, v) { attrs[k] = v; }, getAttribute: (k) => attrs[k], get pressed() { return attrs['aria-pressed'] === 'true'; }, get says() { return attrs['aria-label']; } };
}
/** The page with a surface up: Play on or off, its print moving or held. It falls asleep after 60 ms with no hand on it. */
function page({ play, held }) {
  const m = makeModel(parseSignature('*442')), go = key(), anim = key(), log = [], nothing = () => {};
  let clock = null, address = 0;
  const ctrl = createPlayController({
    ...playState(() => m, { getChartKind: () => 'disc', isDecomposing: () => false }),
    getSphereChart: () => 'globe', getWeave: () => null, getWeaveOpts: () => ({ W0: 0.055 }), isFluidy: () => true, isRosette: () => false, isFrieze: () => false, activeEuclidChart: () => 'plane',
    isShown2: () => true, isCovered: () => false, isStill: () => false, getDisc: () => ({ stop() {}, hasHand: () => false, moving: () => false }), getPaneState: () => ({ paneOn: false, paneB: null, setPaneB() {} }),
    resetGone: nothing, resetHome: nothing, getSkipLog: () => null, getGoBtn: () => go, getAnimPauseBtn: () => anim, isAnimatedPrint: () => true, onPrintPause: (on) => log.push(on ? 'hold' : 'run'), wokenByPress: () => clock.wokenByPress(),
    orderAt: () => 4, playable: () => null, moveStep: nothing, movePattern: nothing, turnPattern: nothing, fenceFlat: () => false, settleAll: nothing, panePush: nothing, refreshPreview: nothing, fluidMarkDirty: nothing, markDirty2: nothing,
    request: nothing, address: () => { address++; }, clearGlide: nothing, unslide: nothing, finishMoves: nothing, looseWeave: () => ({ classes: [], lmin: 0 }),
  });
  if (held) ctrl.setPrintPaused(true);
  if (play) ctrl.goOn(true);
  ctrl.syncGo();
  const rest = { rest: nothing, back: nothing }, host = {
    made: { skipLog: { recordEvent: (op) => log.push(op), flush: nothing, setIdleSleeping: nothing } }, endStreak: nothing, governor: { resetWindow: nothing }, sceneMeters: rest, surfaceQuality: rest,
    meter: { syncMon: { away: nothing }, screenLink: { pause: nothing, resume: nothing }, fidelity: { suppress: nothing }, clearFidelityReadbackTimer: nothing, clearSurfaceProbe: nothing },
  };
  clock = createPageSleep({ rootEl: null, getDisc: () => null, getFluid: () => null, getStage: () => null, getPlayCtrl: () => ctrl }, host, { search: 'idleSleep=60ms', hash: '', loop: { setPaused: (on) => log.push(on ? 'loop off' : 'loop on') } });
  log.length = 0; address = 0;
  const win = globalThis.window;
  /** A press, as the window and then the key hear it. `lead`: what the window hears before the key does. */
  const LEADS = { mouse: ['pointerdown'], finger: ['pointerdown', 'touchstart'], keyboard: ['keydown'], 'a mouse, from another window': ['focus', 'pointerdown'] };
  const press = (what, lead = 'mouse') => { for (const type of LEADS[lead]) win.emit(type); ({ anim: () => ctrl.togglePrintPaused(), go: () => ctrl.toggleByHand(), space: () => ctrl.pausePattern() })[what](); };
  return {
    ctrl, go, anim, clock, log, press, addressed: () => address, moves: () => ({ play: ctrl.isOn(), print: !ctrl.isPrintPaused() }),
    asleep: async () => { while (!clock.isSleeping()) await new Promise((r) => setTimeout(r, 10)); },
  };
}
const STATES = [{ play: true, held: false }, { play: false, held: false }, { play: true, held: true }, { play: false, held: true }], said = (s) => `Play ${s.play ? 'on' : 'off'}, the print ${s.held ? 'held' : 'moving'}`;

test('while the page sleeps both keys say that all stands still; his choice is kept, and the address is not written', async () => {
  for (const s of STATES) {
    const p = page(s);
    assert.deepEqual([p.go.pressed, p.anim.pressed], [s.play, s.held], said(s));
    await p.asleep();
    assert.deepEqual([p.go.pressed, p.anim.pressed], [false, true], `${said(s)}, asleep: Play's key is let go, and the animation's is held`);
    assert.match(p.go.says, /^Let the .* on$/); assert.equal(p.anim.says, 'Resume animation'); assert.equal(p.anim.title, 'Resume animation (Space)');
    assert.deepEqual(p.moves(), { play: s.play, print: !s.held }, `${said(s)}: his choice, which the address says`);
    // (the prints that go by the clock hold the time of the picture that stands; one he holds is held already. The frames end when that has come to rest)
    assert.deepEqual(p.log, ['idle-sleep', ...(s.held ? [] : ['hold'])]);
    // awake again by a press that is no key's: the keys show what is so
    globalThis.window.emit('wheel');
    assert.deepEqual([p.clock.isSleeping(), p.go.pressed, p.anim.pressed], [false, s.play, s.held], `${said(s)}, awake`);
    assert.deepEqual(p.moves(), { play: s.play, print: !s.held }); assert.equal(p.addressed(), 0);
    p.clock.close();
  }
});

test('as the page falls asleep all that moves stands, and the frames end when the picture has come to rest; a hand that comes before that finds the page going on', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  for (const s of STATES) for (const back of [null, 300, 5000]) {
    const p = page(s), at = `${said(s)}${back ? `, touched ${back} ms later` : ''}`, ride = p.ctrl.getPlay(), step = () => p.ctrl.stepPlay(1000, 1000 / 60);
    assert.equal(!!ride, s.play, at); assert.equal(p.ctrl.isAsleep(), false, at);
    if (s.play) assert.equal(step(), true, `${at}: it goes`);
    t.mock.timers.tick(60);
    // (a slide that went on while the frames ended left the picture smeared by its way for as long as the page slept: up to Thu 31 Dec 2026)
    assert.deepEqual([p.clock.isSleeping(), p.ctrl.getPlay(), step(), p.ctrl.isOn(), p.ctrl.isAsleep()], [true, null, false, s.play, true], at);
    assert.equal(p.log.includes('loop off'), false, `${at}: there are frames yet, for the picture to come to rest in`);
    p.ctrl.sightChanged();
    assert.equal(p.ctrl.getPlay(), null, `${at}: and nothing sets out meanwhile`);
    t.mock.timers.tick(back ?? 1500);
    assert.equal(p.log.includes('loop off'), back !== 300, at);
    if (back) {
      globalThis.window.emit('wheel');
      t.mock.timers.tick(20);
      assert.deepEqual([p.clock.isSleeping(), p.ctrl.getPlay(), step(), p.ctrl.isAsleep()], [false, ride, s.play, false], `${at}: the same slide goes on`);
      assert.equal(p.log.filter((x) => /^loop/.test(x)).at(-1), 'loop on', at); assert.equal(p.addressed(), 0, at);
      t.mock.timers.tick(40);
    }
    p.clock.close();
    t.mock.timers.tick(5000);
    assert.equal(p.log.filter((x) => x === 'loop off').length, back === 300 ? 0 : 1, `${at}: once`);
  }
});

test('one press does what the key said: it brings the motion back, and does not wake the page and then stop it', async () => {
  for (const lead of ['mouse', 'finger', 'keyboard', 'a mouse, from another window']) for (const s of STATES) {
    for (const what of ['anim', 'go', 'space']) {
      const p = page(s), at = `${said(s)}; ${what} by ${lead}`;
      await p.asleep();
      p.press(what, lead);
      assert.equal(p.clock.isSleeping(), false, at);
      const want = what === 'anim' ? { play: s.play, print: true } : what === 'go' ? { play: true, print: !s.held } : { play: s.play, print: s.play ? !s.held : true };
      assert.deepEqual(p.moves(), want, at);
      assert.deepEqual([p.go.pressed, p.anim.pressed], [want.play, !want.print], `${at}: and the keys show it`);
      // (what only slept was not set anew: no word of a change to the address)
      const changed = want.play !== s.play || want.print !== !s.held;
      if (!changed) assert.equal(p.addressed(), 0, at);
      // the next press is a press again
      await new Promise((r) => setTimeout(r, 1));
      p.clock.close();
    }
  }
});

test('the next press is a press again: it stops what it would have stopped on any day', async () => {
  for (const [what, before, then] of [['anim', { play: false, held: false }, { play: false, print: false }], ['go', { play: true, held: false }, { play: false, print: true }], ['space', { play: true, held: false }, { play: false, print: true }], ['space', { play: false, held: false }, { play: false, print: false }]]) {
    const p = page(before);
    await p.asleep();
    p.press(what); assert.deepEqual(p.moves(), { play: before.play, print: true }, `${what}, the waking press`);
    p.press(what); assert.deepEqual(p.moves(), then, `${what}, the next one`);
    p.clock.close();
  }
  // (a window that came to the front some time ago is awake: its first press is no waking press)
  const p = page({ play: false, held: false });
  await p.asleep();
  globalThis.window.emit('focus');
  assert.equal(p.clock.wokenByPress(), false);
  p.clock.close();
});
