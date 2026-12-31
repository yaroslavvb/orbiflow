// The Surface's one key for Unfold and Zip it up, and the key on each one's strip that goes to the other. His notes of
// Mon 14 Dec 2026: 10:00, "currently I have two indicators, the zip view and the unfolding view. I think it should be
// merged into a single icon so I can toggle"; 15:12, "the question mark in the zip surface can be removed. Instead,
// I'm going to have a selector in the unfold, which can select between the zip proof and the unfolding, and it will
// reuse the play bar. Also, I don't need the reverse play button, just the forward."
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { guestKeys, createGuestKinds, otherKind, kindOf, GUEST_DEFAULT, GUEST_KINDS } from '../src/page-guest-kinds.js';
import { fullAddress, lookOf } from '../src/page-address.js';
import { makeModel, parseSignature, piecesOf, cutsOf, featuresOf } from '../src/model.js';
import { build } from '../src/figure-layout.js';
import { STEP_REST_MS, stepCountOf } from '../src/zipview.js';
import { OPEN_HOLD_MS } from '../src/unfoldview.js';
import { patchOf } from '../src/zipword.js';
import { flag, flagDefs } from '../src/flags.js';

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const NOT_YET = 'No unfolding yet';
const both = { unf: true, zip: true }, none = { unf: '', zip: '' };

test('the key shows the guest he chose last, where the surface has it; else the other one', () => {
  assert.equal(GUEST_DEFAULT, 'unf');
  assert.deepEqual(guestKeys({ kind: 'unf', can: both, why: none }).key, { hidden: false, kind: 'unf', why: '' });
  assert.deepEqual(guestKeys({ kind: 'zip', can: both, why: none }).key, { hidden: false, kind: 'zip', why: '' });
  // a surface with nothing to zip: the key brings Unfold, whichever he chose (none is known since Mon 28 Dec 2026)
  assert.deepEqual(guestKeys({ kind: 'zip', can: { unf: true, zip: false }, why: none }).key, { hidden: false, kind: 'unf', why: '' });
  // a surface whose unfolding is not made yet: the key brings Zip it up
  assert.deepEqual(guestKeys({ kind: 'unf', can: { unf: false, zip: true }, why: { unf: NOT_YET, zip: '' } }).key, { hidden: false, kind: 'zip', why: '' });
  // and one that can never be unfolded
  assert.deepEqual(guestKeys({ kind: 'unf', can: { unf: false, zip: true }, why: none }).key, { hidden: false, kind: 'zip', why: '' });
});

test('with a guest up the key shows that guest, whatever he chose last', () => {
  for (const kind of GUEST_KINDS) for (const open of GUEST_KINDS) {
    assert.deepEqual(guestKeys({ kind, open, can: both, why: none }).key, { hidden: false, kind: open, why: '' }, `${kind} chosen, ${open} up`);
  }
  // (one the page's API or an address brought, on a surface whose key would bring the other)
  assert.equal(guestKeys({ kind: 'unf', open: 'zip', can: { unf: true, zip: true }, why: none }).key.kind, 'zip');
});

test('no dead press: with neither guest the key is gray with the reason, or it is not there', () => {
  const gray = guestKeys({ kind: 'unf', can: { unf: false, zip: false }, why: { unf: NOT_YET, zip: '' } }).key;
  assert.deepEqual(gray, { hidden: false, kind: 'unf', why: NOT_YET });
  // (he chose Zip it up last: the key is still the one that has something to say)
  assert.deepEqual(guestKeys({ kind: 'zip', can: { unf: false, zip: false }, why: { unf: NOT_YET, zip: '' } }).key, { hidden: false, kind: 'unf', why: NOT_YET });
  // (a surface that can never have either: his note of Fri 11 Dec 2026, 20:38, "you can just hide the folding button")
  assert.equal(guestKeys({ kind: 'unf', can: { unf: false, zip: false }, why: none }).key.hidden, true);
  assert.equal(guestKeys().key.hidden, true, 'and before any surface is there');
});

test('the switch on a strip: there where the other guest is, gray where it is only not made yet, absent where it never can be', () => {
  const k = guestKeys({ kind: 'unf', open: 'unf', can: both, why: none });
  assert.deepEqual(k.swap, { unf: { hidden: false, why: '' }, zip: { hidden: false, why: '' } });
  // Unfold's strip on a surface with nothing to zip: no key to Zip it up
  assert.deepEqual(guestKeys({ kind: 'unf', open: 'unf', can: { unf: true, zip: false }, why: none }).swap.unf, { hidden: true, why: '' });
  // Zip's strip on a surface whose unfolding is not made yet: the key to Unfold is gray and says so
  assert.deepEqual(guestKeys({ kind: 'unf', open: 'zip', can: { unf: false, zip: true }, why: { unf: NOT_YET, zip: '' } }).swap.zip, { hidden: false, why: NOT_YET });
  // and on one that can never be unfolded it is not there
  assert.deepEqual(guestKeys({ kind: 'unf', open: 'zip', can: { unf: false, zip: true }, why: none }).swap.zip, { hidden: true, why: '' });
  assert.equal(otherKind('unf'), 'zip'); assert.equal(otherKind('zip'), 'unf');
  assert.equal(kindOf('zip'), 'zip'); assert.equal(kindOf('unf'), 'unf'); assert.equal(kindOf('fold'), null); assert.equal(kindOf(null), null);
});

/** A key as the module needs it. */
function el(id) {
  const attrs = new Map();
  return { id, hidden: true, dataset: {}, focused: 0, getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null), setAttribute: (k, v) => { attrs.set(k, String(v)); }, focus() { this.focused++; } };
}
/** A page of two guests that come and go, with the module wired to it. */
function page({ unf = true, zip = true, why = '' } = {}) {
  const key = el('unf-open'), swaps = { unf: el('unf-kind'), zip: el('zip-kind') };
  const st = { up: '', can: { unf, zip }, why, events: [], changed: 0, moved: 0, opened: [] };
  const kinds = createGuestKinds({
    key, swaps, can: (k) => st.can[k], why: (k) => (k === 'unf' ? st.why : ''), isOpen: () => st.up,
    open: (k) => { if (!st.can[k]) return false; st.up = k; st.opened.push(k); return true; }, close: () => { st.up = ''; },
    record: (op, detail) => st.events.push([op, detail]), changed: () => { st.changed++; }, moved: () => { st.moved++; },
  });
  kinds.sync();
  return { key, swaps, st, kinds };
}

test('a press brings the guest, a second press shuts it: the one key toggles', () => {
  const { key, st, kinds } = page();
  assert.equal(key.hidden, false); assert.equal(key.dataset.kind, 'unf'); assert.equal(key.getAttribute('aria-pressed'), 'false');
  assert.equal(key.dataset.says, 'Unfold!', 'the word on the key invites (his note of Mon 21 Dec 2026, 12:19)');
  assert.deepEqual(kinds.press(), { ok: true, why: '' });
  assert.equal(st.up, 'unf'); assert.equal(key.getAttribute('aria-pressed'), 'true');
  assert.deepEqual(kinds.press(), { ok: true, why: '' });
  assert.equal(st.up, ''); assert.equal(key.getAttribute('aria-pressed'), 'false');
  assert.equal(kinds.kind(), 'unf', 'and nothing of this changes his choice');
  assert.equal(st.changed, 0);
});

test('the switch changes the guest, and that is his choice from there on: through a shut key, and on the next surface', () => {
  const { key, swaps, st, kinds } = page();
  assert.ok(swaps.unf.hidden && swaps.zip.hidden, 'only the opener is present when closed');
  assert.equal(kinds.swap('unf').ok, false, 'an invisible switch cannot open a view');
  kinds.press();
  assert.equal(swaps.unf.hidden, false, 'Unfold is up: its strip has the key to Zip it up');
  assert.equal(swaps.zip.hidden, true);
  assert.deepEqual(kinds.swap('unf'), { ok: true, why: '' });
  assert.equal(st.up, 'zip'); assert.equal(kinds.kind(), 'zip'); assert.equal(key.dataset.kind, 'zip');
  assert.deepEqual(st.events, [['guest-kind', { to: 'zip' }]], 'the telemetry has it');
  assert.equal(st.changed, 1, 'and the address is asked to follow');
  assert.equal(key.focused, 1, 'the keyboard follows the selected picture');
  assert.ok(swaps.unf.hidden && !swaps.zip.hidden);
  assert.equal(key.getAttribute('title'), 'Close Zip it up');
  assert.equal(kinds.swap('unf').ok, false, 'the old switch cannot trigger a duplicate open or record');
  kinds.press();
  assert.ok(swaps.unf.hidden && swaps.zip.hidden);
  assert.equal(st.up, ''); assert.equal(key.dataset.kind, 'zip', 'shut, the key shows what he chose');
  assert.equal(key.dataset.says, 'Zip it up!', 'and says it in the same manner');
  kinds.press();
  assert.equal(st.up, 'zip', 'and brings it');
  // another surface, with nothing to zip. The key brings Unfold there, and his choice stays
  kinds.press(); st.can = { unf: true, zip: false }; kinds.sync();
  assert.equal(key.dataset.kind, 'unf'); assert.equal(kinds.kind(), 'zip'); assert.equal(key.dataset.says, 'Unfold!');
  // and the surface after it has both again
  st.can = { unf: true, zip: true }; kinds.sync();
  assert.equal(key.dataset.kind, 'zip');
  // back to Unfold by the switch on Zip's strip
  kinds.press();
  assert.deepEqual(kinds.swap('zip'), { ok: true, why: '' });
  assert.equal(st.up, 'unf'); assert.equal(kinds.kind(), 'unf');
  assert.equal(key.focused, 2);
  assert.equal(key.getAttribute('title'), 'Close Unfold');
  assert.deepEqual(st.events, [['guest-kind', { to: 'zip' }], ['guest-kind', { to: 'unf' }]]);
  assert.deepEqual(st.opened, ['unf', 'zip', 'zip', 'zip', 'unf']);
});

test('the stage is told whenever the key over the figure comes, goes or has another word, and at no other time: the figure keeps clear of it (key-room.js)', () => {
  const { st, kinds } = page(), then = (act) => { const was = st.moved; act(); kinds.sync(); return st.moved - was; };
  assert.equal(st.moved, 1, 'as the page opens');
  assert.deepEqual([then(() => {}), then(() => kinds.press()), then(() => kinds.press())], [0, 1, 1], 'it goes as Unfold comes, and is back with the closed figure');
  assert.equal(then(() => { st.can = { unf: false, zip: true }; }), 1, 'a wider word');
  assert.deepEqual([then(() => { st.can = { unf: false, zip: false }; }), then(() => {})], [1, 0], 'a surface that has neither');
});

test('a gray key says why and opens nothing; a switch that is not there does nothing', () => {
  const { key, swaps, st, kinds } = page({ unf: false, zip: false, why: NOT_YET });
  assert.equal(key.hidden, false); assert.equal(key.dataset.none, '1'); assert.equal(key.getAttribute('aria-disabled'), 'true');
  assert.equal(key.getAttribute('title'), NOT_YET); assert.equal(key.getAttribute('aria-label'), 'Unfold: no unfolding yet');
  assert.equal(key.dataset.says, 'Unfold', 'a gray key has its name and invites nobody');
  assert.deepEqual(kinds.press(), { ok: false, why: NOT_YET });
  assert.equal(st.up, '');
  // Zip it up alone: the key brings it, and on its strip the key to Unfold is gray with the same words
  st.can = { unf: false, zip: true }; kinds.sync();
  assert.equal(key.dataset.none, '0'); assert.equal(key.dataset.kind, 'zip'); assert.equal(key.getAttribute('aria-disabled'), 'false');
  assert.equal(key.dataset.says, 'Zip it up!');
  assert.match(key.getAttribute('aria-label'), /^Zip it up: /);
  kinds.press();
  assert.equal(st.up, 'zip'); assert.equal(swaps.zip.hidden, false); assert.equal(swaps.zip.dataset.none, '1'); assert.equal(swaps.zip.getAttribute('title'), NOT_YET);
  assert.deepEqual(kinds.swap('zip'), { ok: false, why: NOT_YET });
  assert.equal(st.up, 'zip'); assert.equal(kinds.kind(), 'unf', 'his choice is as it was');
  assert.equal(st.events.length, 0);
  // a surface that can never be unfolded: no key to Unfold on Zip's strip, and a press that came all the same does nothing
  st.why = ''; kinds.sync();
  assert.equal(swaps.zip.hidden, true);
  assert.deepEqual(kinds.swap('zip'), { ok: false, why: '' });
  assert.deepEqual(kinds.swap('neither'), { ok: false, why: '' });
});

test('the page\'s state has the keys as the one predicate has them', () => {
  const { st, kinds } = page({ unf: true, zip: false });
  const s = kinds.state();
  assert.equal(s.kind, 'unf'); assert.equal(s.open, ''); assert.deepEqual(s.can, { unf: true, zip: false });
  assert.deepEqual(s.key, guestKeys({ kind: 'unf', open: '', can: st.can, why: { unf: '', zip: '' } }).key);
  assert.equal(s.swap.unf.hidden, true);
});

test('the address says his choice where it is not Unfold, and an address that names none opens with Unfold', () => {
  const m = makeModel(parseSignature('3333'));
  const viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
  const base = {
    m, viewOf, fresh: { key: '', v: '', g: '' }, L: build(viewOf()), chartKind: 'disc', sphereChart: 'globe', activeEuclidChart: 'plane',
    opensIn: () => 'plane', print: { kind: 'jets', theta: [0, 0, 0, 0] }, marksOn: false, marksDefault: false,
    jetsLook: 'glow', jetsViscosity: 0.75, jetsMultiscale: false, patZoom: 1, stageView: { az: 0, el: 0, zoom: 1, roll: 0 }, eye0: { az: 0, el: 0, zoom: 1, roll: 0 },
    sel: [], mainTab: 'pattern', defaultTabOf: () => 'pattern', decomposing: false, aboutToken: '', toyAsked: false, toy: false,
    zipPos: null, unfPos: null, playPath: null, isPlayingGo: false,
  };
  const gk = (a) => { const hit = /(?:^|[#&?])gk=([^&]*)/.exec(a); return hit ? hit[1] : null; };
  const opts = { prints: ['jets'], eye0: { az: 0, el: 0, zoom: 1, roll: 0 }, flatChartOf: () => 'plane', defaultTabOf: () => 'pattern' };
  assert.equal(gk(fullAddress({ ...base, guestKind: 'unf' })), null, 'Unfold, the choice the page opens with: nothing said');
  assert.equal(gk(fullAddress({ ...base })), null, 'and nothing where the page has no such state');
  const a = fullAddress({ ...base, guestKind: 'zip' });
  assert.equal(gk(a), 'zip');
  assert.equal(lookOf('#' + a.replace(/^#/, ''), m, opts).gk, 'zip', 'and read back');
  // (it is said with a guest up too: one the key brought in place of his choice does not change it)
  assert.equal(gk(fullAddress({ ...base, guestKind: 'zip', unfPos: 0.5 })), 'zip');
  assert.equal(gk(fullAddress({ ...base, guestKind: 'unf', zipPos: 2 })), null);
  for (const text of ['', 'gk=', 'gk=unf', 'gk=fold', 'gk=ZIP']) assert.equal(lookOf('k=3333&' + text, m, opts).gk, null, text || 'no gk');
  const { kinds } = page();
  kinds.load('zip'); assert.equal(kinds.kind(), 'zip');
  kinds.load(null); assert.equal(kinds.kind(), 'unf', 'an address that names none: the page\'s own');
});

test('the page has one opener and a selector in fixed keyboard order, Zip then Unfold', () => {
  const html = read('src/page.template.html');
  assert.equal((html.match(/id="unf-open"/g) || []).length, 1);
  // (and Unfold's question mark: his note of Mon 14 Dec 2026, 21:22, "whereas unfolding doesn't need to say anything")
  for (const gone of ['zip-open', 'zip-back', 'zip-back-dot', 'zip-help', 'zip-pop', 'zip-more', 'btn-zip', 'unf-help', 'unf-pop', 'jask', 'jpop']) assert.ok(!html.includes(gone), `${gone} is gone`);
  const key = /<button class="btn-unf"[^>]*id="unf-open"[^>]*>(.*?)<\/button>/s.exec(html);
  assert.ok(key && key[1].includes('class="ic-unf"') && key[1].includes('class="ic-zip"'), 'the key carries both pictures');
  assert.match(key[0], /data-kind="unf"/, 'and opens showing Unfold\'s');
  // Exactly one switch is shown. It is on the same side as the picture it selects.
  const ids = (s) => [...s.matchAll(/<button[^>]* id="([^"]+)"/g)].map((x) => x[1]);
  const unf = html.slice(html.indexOf('<div class="jbar" id="unf-nav">'), html.indexOf('<div class="guest zipview"'));
  const zip = html.slice(html.indexOf('<div class="jbar" id="zip-nav">'), html.indexOf('<div class="guest-keys"'));
  assert.deepEqual(ids(unf), ['unf-next']);
  assert.deepEqual(ids(zip), ['zip-next']);
  const pair = /<div class="guest-keys"[^>]*>(.*?)<\/div>/s.exec(html)[1];
  assert.deepEqual(ids(pair), ['unf-kind', 'unf-open', 'zip-kind']);
  assert.match(pair, /id="unf-kind"[^>]*aria-pressed="false"[^>]*>\s*<svg class="ic-zip"/);
  assert.match(pair, /id="zip-kind"[^>]*aria-pressed="false"[^>]*>\s*<svg class="ic-unf"/);
  // the style sheet shows one picture on the key, and starts the strip at the box's left edge
  const css = read('src/page.css');
  assert.ok(css.includes('.btn-unf[data-kind="zip"] > .ic-unf, .btn-unf:not([data-kind="zip"]) > .ic-zip { display: none; }'));
  assert.ok(!css.includes('.btn-zip'), 'no rule is left for the second key');
  assert.match(css, /\.jbar \{ --thumb: 16px; position: absolute; left: 8px; right: 8px;/);
});

test('Zip\'s key plays what is left with a rest after each step; the flag keeps the key of single steps', () => {
  assert.equal(flag('zip.through'), true);
  { const row = flagDefs()['zip.through']; assert.ok(row && row.def === true && row.desc, 'listed with the page\'s flags, on, with a line that says what it does'); }
  assert.ok(STEP_REST_MS >= 300 && STEP_REST_MS <= 900, `a rest one sees, and short: ${STEP_REST_MS} ms`);
  assert.ok(STEP_REST_MS >= OPEN_HOLD_MS - 1, 'no shorter than Unfold\'s wait before its first play');
  const view = read('src/zipview.js');
  assert.ok(view.includes("els.next.addEventListener('click', toggle);"), 'the one key is play and pause');
  for (const f of ['src/zipview.js', 'src/zipview-hand.js']) assert.ok(!/els\.back\b/.test(read(f)), `${f}: no key back`);
  assert.ok(view.includes("if (!stops()) { go(1); return; }"), 'with the flag off a press is a step');
  // the count that the page asks for the key of Zip it up, and for the switch to it: a kaleidoscope has them, for its one zip (his note of Mon 28 Dec 2026, 14:43)
  const count = (text) => stepCountOf(patchOf(featuresOf(makeModel(parseSignature(text)))));
  assert.deepEqual(['*237', 'x', '1', '2222'].map(count), [1, 1, 1, 5]);
  assert.ok(read('src/page-guests.js').includes("(k === 'zip' ? page.figure.zipSteps > 0 : !!unfoldKey())"));
});
