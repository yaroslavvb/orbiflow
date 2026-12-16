import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPrintMenuUI } from '../src/page-ui-input.js';
import { JET_KICK, JET_TRAILS, defaultJetStyle, jetOverrides } from '../src/jet-style.js';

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
  globalThis.getComputedStyle = () => ({ position: 'absolute' });
  t.after(() => { delete globalThis.document; delete globalThis.getComputedStyle; });
  const print = { kind: 'jets' }, page = { view: { m: { kind: 'H' } } };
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
    $: id => els[id], page, getPrint: () => print, getFluid: () => fluid,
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
      const value = key === 'trail' ? JET_TRAILS[n] : n;
      range.value = String(n);
      fire(id, 'input');
      assert.equal(fluid.getJetStyle()[key], value);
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
  assert.deepEqual(jetOverrides('glow', {}, { kick: 1, speed: 28, curl: 6, fresh: false, trail: 2.56 }), {});
  assert.deepEqual(jetOverrides('fill', {}, { kick: 4, trail: 0 }), { kick: 4 });
  assert.deepEqual(jetOverrides('glow', { speed: 14 }, { curl: 0, fresh: true }), { speed: 14, curl: 0, fresh: true });
  assert.deepEqual(jetOverrides('glow', { speed: 14 }, { curl: 90, fresh: true }), { speed: 14 });
  assert.equal(jetDyeFade(0), 1);
  assert.equal(jetDyeFade(2.56), 0.9955);
  for (const seconds of JET_TRAILS.filter(Boolean))
    assert.ok(Math.abs(Math.pow(jetDyeFade(seconds), seconds * 60) - 0.5) < 0.001);
});
