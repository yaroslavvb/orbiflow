import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPrintMenuUI } from '../src/page-print-menu.js';
import { JET_LOOKS } from '../src/jet-look.js';
import { JET_KICK, JET_TRAILS, defaultJetStyle, jetOverrides, jetStyleToken, parseJetStyle } from '../src/jet-style.js';

// Use the menu's own event handlers, controls and style validation without a renderer.
function setup(t) {
  const html = readFileSync(new URL('../src/page.template.html', import.meta.url), 'utf8');
  const els = {};
  for (const [tag, id] of html.matchAll(/<[^>]+ id="(jet-[\w-]+|print-menu|print-pick)"[^>]*>/g)) {
    const el = els[id] = Object.assign(new EventTarget(), {
      hidden: tag.includes(' hidden'), parentElement: new EventTarget(),
      setAttribute(name, value) { this[name] = value; },
    });
    for (const [, key, value] of tag.matchAll(/(max|min|step|value)="([^"]+)"/g)) el[key] = value;
  }
  globalThis.document = new EventTarget();
  globalThis.getComputedStyle = () => ({ position: 'absolute', getPropertyValue: () => '' });
  t.after(() => { delete globalThis.document; delete globalThis.getComputedStyle; });
  const print = { kind: 'jets' }, page = { view: { m: { kind: 'H' } }, print };
  const events = [], updates = [];
  let overrides = {};
  const fluid = {
    getJetStyle: () => ({ ...defaultJetStyle(), ...overrides }),
    setJetStyle(patch) {
      overrides = jetOverrides('glow', overrides, patch);
      ui.syncJetStyle();
      return this.getJetStyle();
    },
  };
  const ui = createPrintMenuUI({
    $: id => els[id], page, getFluid: () => fluid,
    touch: () => updates.push('touch'), address: () => updates.push('address'),
    getSkipLog: () => ({ recordEvent: (name, data) => events.push({ name, ...data }) }),
  });
  ui.syncJetStyle();
  const fire = (id, type) => els[id].dispatchEvent(new Event(type));
  return { els, print, page, fluid, ui, events, updates, fire };
}

test('Jets exposes Turbulence on demand and hides it on other layers and unavailable surfaces', t => {
  const { els, print, page, ui, fire } = setup(t);
  const menu = els['jet-style'], panel = els['jet-style-panel'];
  assert.equal(menu.hidden, false);
  assert.equal(panel.hidden, true);
  fire('jet-style-toggle', 'click');
  assert.equal(panel.hidden, false);
  assert.equal(els['jet-style-toggle']['aria-expanded'], 'true');
  for (const [kind, surfacePrint, model, hidden] of [
    ['waves', '', 'H', true], ['jets', 'jets', 'E', false], ['jets', 'plane', 'E', true],
    ['jets', '', 'S', false], ['jets', '', 'B', true],
  ]) {
    Object.assign(print, { kind, surfacePrint });
    page.view.m.kind = model;
    ui.syncJetStyle();
    assert.equal(menu.hidden, hidden);
    assert.equal(panel.hidden, true);
  }
});

test('Kick and Reset synchronize the sliders, color switch and replay data once per change', t => {
  const { els, fluid, events, updates, fire } = setup(t);
  fire('jet-style-toggle', 'click');
  fire('jet-style-kick', 'click');
  fire('jet-style-kick', 'click');
  assert.deepEqual(events, [{ name: 'jetStyle', from: defaultJetStyle(), to: JET_KICK }]);
  assert.equal(els['jet-style-kick']['aria-pressed'], 'true');
  assert.equal(els['jet-kick-out'].textContent, JET_KICK.kick + '×');
  assert.equal(els['jet-trail-out'].textContent, JET_KICK.trail + 's');
  assert.equal(els['jet-fresh'].checked, true);
  els['jet-fresh'].checked = false;
  fire('jet-fresh', 'change');
  assert.equal(els['jet-style-kick']['aria-pressed'], 'false');
  assert.equal(fluid.getJetStyle().fresh, false);
  fire('jet-style-reset', 'click');
  assert.deepEqual(fluid.getJetStyle(), defaultJetStyle());
  assert.deepEqual(events[2], { name: 'jetStyle', from: { ...JET_KICK, fresh: false }, to: defaultJetStyle() });
  assert.deepEqual(updates, ['address', 'address', 'address']);
});

test('Turbulence ranges report real values, including zero curl and infinite dye lifetime', t => {
  const { els, fluid, events, updates, fire } = setup(t);
  fire('jet-style-toggle', 'click');
  for (const key of ['curl', 'speed', 'kick', 'trail']) {
    const id = 'jet-' + key, range = els[id];
    for (let n = +range.min; n <= +range.max; n += +range.step) {
      const value = key === 'trail' ? JET_TRAILS[n] : n, moves = fluid.getJetStyle()[key] !== value;
      range.value = String(n);
      fire(id, 'input');
      assert.equal(fluid.getJetStyle()[key], value);
      if (!moves) continue;                                  // (where it stood already nothing is told: the swirl opens at nought)
      assert.equal(events.at(-1).to[key], value);
      assert.equal(updates.at(-1), 'touch');
    }
    fire(id, 'change');
    assert.equal(updates.at(-1), 'address');
  }
  assert.equal(els['jet-trail-out'].textContent, '∞');
  assert.equal(els['jet-trail']['aria-valuetext'], 'No fading');
  assert.equal(events.length, updates.length - 4);
});

test('only chosen departures override the Glow or Fill look and all finite trails halve at the stated time', async () => {
  const { jetDyeFade } = await import('../src/jet-style.js');
  assert.deepEqual(jetOverrides('glow', {}, { kick: 1, speed: 28, curl: 0, fresh: false, trail: 2.56 }), {});
  assert.deepEqual(jetOverrides('fill', {}, { kick: 4, trail: 0 }), { kick: 4 });
  assert.deepEqual(jetOverrides('glow', { speed: 14 }, { curl: 3, fresh: true }), { speed: 14, curl: 3, fresh: true });
  assert.deepEqual(jetOverrides('glow', { speed: 14 }, { curl: 90, fresh: true }), { speed: 14 });
  // (a number of his own that the look's own happens to be where time turns round is his still, when another is moved there)
  assert.deepEqual(jetOverrides('fill', { trail: 5 }, { kick: 2 }, true), { trail: 5, kick: 2 });
  assert.deepEqual(jetOverrides('fill', { trail: 5, kick: 2 }, { trail: 5 }, true), { kick: 2 }, 'and one that is put back is none');
  assert.equal(jetDyeFade(0), 1);
  assert.equal(jetDyeFade(2.56), 0.9955);
  for (const seconds of JET_TRAILS.filter(Boolean))
    assert.ok(Math.abs(Math.pow(jetDyeFade(seconds), seconds * 60) - 0.5) < 0.001);
});

test('the Jets are plain Navier and Stokes in every view (Sat 26 Dec 2026): no swirl is added under either look, wherever time turns round or not, and the pressure reaches from cell to cell', () => {
  for (const look of ['glow', 'fill']) {
    assert.deepEqual([JET_LOOKS[look].curl, JET_LOOKS[look].far], [0, true], look);
    for (const turned of [false, true]) assert.equal(defaultJetStyle(look, turned).curl, 0);
  }
  const [, value] = readFileSync(new URL('../src/page.template.html', import.meta.url), 'utf8').match(/id="jet-curl"[^>]* value="(\d+)"/);
  assert.equal(+value, 0, 'and the slider stands there');
});

test('in an address of before, a swirl of 6 is what every page had then and nobody\'s wish; one that is asked for now is told in another way', () => {
  // (his own link of Wed 23 Dec 2026, whose only wish is the brush's force; and the Kick, whose swirl is one)
  assert.deepEqual(parseJetStyle('6_28_2.75_2.56_0'), { ...defaultJetStyle('glow'), kick: 2.75 });
  assert.deepEqual(parseJetStyle('12_28_2.5_0.7_1'), JET_KICK);
  const all = new Set();
  for (let curl = 0; curl <= 24; curl++) {
    const style = { ...defaultJetStyle('glow'), curl }, token = jetStyleToken(style);
    assert.deepEqual(parseJetStyle(token), style, token);
    all.add(token);
  }
  assert.equal(all.size, 25);
  for (const text of ['06', '006_28_1_2.56_0', '07_28_1_2.56_0', '6_28_1_2.56', '6_6_28_1_2.56_0', '60_28_1_2.56_0']) assert.equal(parseJetStyle(text), null, text);
});

test('where time turns round the ink that stays opens as one that fades, and the flow has more friction and no seep; a visitor\'s own numbers count; the address says what is no default', async () => {
  const { makeModel } = await import('../src/model.js'), { buildFluidDomain, domainShapeKey, tcSigOf, tcAddressText } = await import('../src/fluid-domain.js');
  const { tcSet, tcClear, tcParse } = await import('../src/tc-store.js'), { createLoopState } = await import('../src/fluid-loop-state.js'), { createFluidSettings } = await import('../src/fluid-settings.js');
  const { fullAddress } = await import('../src/page-address.js'), { build } = await import('../src/figure-layout.js'), { cutsOf, piecesOf } = await import('../src/model.js'), { setJetLook } = await import('../src/jets.js');
  const EYE = { az: 0, el: 0, zoom: 1, roll: 0 }, no = () => false, yes = () => true;
  let m = null;
  const loop = createLoopState(), settings = createFluidSettings({
    deps: { getModel: () => m, getPrintKind: () => 'jets', isDark: yes }, loop, ask: { isWaves: no, styledJets: yes, isClocksOverlay: no, usesFluidLayer: no, overlayEngaged: no, turnWanted: no },
    strokeRound: { dyeFade: (fade) => fade }, fluidGL: { setTuning() {} }, devLoop: {}, reqFrame() {}, showEngine() {}, syncUI() {},
  });
  const lay = (sig, text) => { m = makeModel(sig); tcClear(); if (text) tcSet({ ...tcParse(text), sig: tcSigOf(m) }); return buildFluidDomain(m); };
  const tuneOf = () => {
    const viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
    const words = fullAddress({ m, viewOf, fresh: { key: '', v: '', g: '' }, L: build(viewOf()), chartKind: 'disc', activeEuclidChart: 'plane', opensIn: () => 'plane', print: { kind: 'jets', theta: [] }, jetsLook: loop.jetsLook, jetStyle: settings.getJetStyle(), tc: tcAddressText(m), patZoom: 1, viewOffset: [0, 0], stageView: EYE, eye0: EYE, sel: [], mainTab: 'pattern', defaultTabOf: () => 'pattern' });
    return new URLSearchParams(words).get('tune');
  };
  const numbers = (sig, text) => { const { curl, velFade, dyeFade } = settings.numbersFor('jets', lay(sig, text)); return [curl, velFade, +dyeFade.toFixed(4)]; };
  try {
    for (const [look, fades, turnedFade] of [['glow', 0.9955, 0.9955], ['fill', 1, 0.9977]]) {
      loop.jetsLook = setJetLook(look);
      assert.deepEqual(numbers('*642', 't4.r1.0.r2'), [0, 0.986, turnedFade], look);
      // (a seep keeps old ink as strong as its floor, and of two inks as strong as each other neither would have the place)
      assert.equal(settings.numbersFor('jets', lay('*642', 't4.r1.0.r2')).seep, 0);
      // (one that the group refuses turns nothing round, as the piece shows once it is there)
      Object.assign(loop, { fluidDomain: lay('*642', 't5.r1.r3.r2'), fluidDomainKey: domainShapeKey(m) });
      const { curl, velFade } = settings.numbersFor('jets', loop.fluidDomain);
      assert.deepEqual([curl, velFade], [0, 0.992], look + ', refused');
      Object.assign(loop, { fluidDomain: null, fluidDomainKey: '' });
      assert.equal(tuneOf(), null, look + ': as it opens the address says nothing of the style');
      assert.deepEqual(numbers('*4.', 't2.r0.r0'), [0, 0.98, turnedFade], look + ', a rosette');
      // (offsets alone, or none: the look as it was)
      for (const text of ['t2.1.0.1', '']) { assert.deepEqual(numbers('*642', text), [0, 0.992, fades], `${look}, "${text}"`); assert.equal(tuneOf(), null); }
    }
    loop.jetsLook = setJetLook('glow');
    lay('*642', 't4.r1.0.r2');
    assert.equal(settings.getJetStyle().curl, 0, 'the card shows it');
    settings.setJetStyle({ curl: 6 }, true);
    assert.deepEqual([settings.numbersFor('jets', buildFluidDomain(m)).curl, tuneOf()], [6, '06_28_1_2.56_0'], 'a visitor\'s own swirl counts, and the address has it');
    settings.setJetStyle('reset', true);
    assert.deepEqual([settings.getJetStyle().curl, tuneOf()], [0, null]);
    // (an address with the style in it is taken up before there is a piece: by the assignment)
    settings.setJetStyle({ curl: 0, speed: 28, kick: 2, trail: 2.56, fresh: false }, true);
    assert.deepEqual(loop.styleOverrides, { kick: 2 });
  } finally { tcClear(); setJetLook('fill'); }
});
