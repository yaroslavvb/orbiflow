// "Coupled", the third tab of "Time + Color" (tc-panel.js, tc-edit.js, tc-ui.js): Advance, what time does to the colors by itself, and a row for each generator with both of its halves in one
// number. Which prints have it, what it offers on a surface, what a press puts on, what is gray and why, and what the other two tabs and the key in the bar say of it.
//
// His ask, spoken Mon 28 Dec 2026, 18:27: "I want to have the third tab, which allows me to do [coupled] specifications. For instance, an example could be: advancing by half a period,
// also rotates the colors. Restrict attention to cyclic color permutations only, so [design] an appropriate interface and add it." (n-1228-182757) The class is every print that goes by rounds, every
// surface, every count of colors, and whatever else is on.
import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';

import { precoded } from '../tools/jets-list.mjs';
import { makeModel } from '../src/model.js';
import { baseFluidDomain, tcPlanOn, tcSigOf } from '../src/fluid-domain.js';
import { tcGroup } from '../src/tc-kernel.js';
import { gcd, mod } from '../src/tc-group.js';
import { tcClear, tcGet, tcInfo, tcParse, tcSet, tcStep, tcText, tcUid } from '../src/tc-store.js';
import { PRINTS, runsOn, takesStep, takesTc } from '../src/print-kinds.js';
import { doubleUnder, stepKept, stepsOpen, tcKeyOff, tcSummary } from '../src/tc-open.js';
import { wheelSvg } from '../src/tc-marks.js';
import { createTcDialog } from '../src/tc-ui.js';
import { cardPage } from './support/card-page.js';

/** The keys in a piece of the card's HTML, as a hand meets them: what each says, and whether it is lit, gray (it hears a press and says why) or off. */
const keysIn = (html) => [...html.matchAll(/<button type="button" class="[^"]*" ([^>]*)>([\s\S]*?)<\/button>/g)].map(([, attrs, inner]) => {
  const a = Object.fromEntries([...attrs.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, v]));
  return {
    act: a['data-act'], val: a['data-val'], gen: a['data-gen'], tab: a['data-tab'], lit: a['aria-checked'] === 'true', gray: a['aria-disabled'] === 'true', off: /(^| )disabled( |$)/.test(attrs), stop: a.tabindex === '0', title: a.title, name: a['aria-label'],
    says: inner.replace(/<i class="tc-sw"[^>]*><\/i>/g, ' ● ').replace(/<i class="tc-pdot"[^>]*><\/i>/g, '●').replace(/<[^>]+>/g, '').replace(/ +/g, ' ').trim(),
  };
});

/** The card that is open, and a test that leaves none behind it. */
let open = null;
const shut = () => { open?.close(); open = null; tcClear(); };
const test = (name, of) => nodeTest(name, (t) => { try { return of(t); } finally { shut(); } });
/** The card of the surface `sig` in the print `kind`, open at `tab`, with the assignment `text` on. (The one before it is shut) */
function cardOn(t, sig, { kind = 'jets', tab = 'coupled', text = '' } = {}) {
  shut();
  const { pop, press, tick, over } = cardPage(t), m = makeModel(sig), base = baseFluidDomain(m), told = [], lit = [], switched = [];
  if (text) tcSet({ ...tcParse(text), sig: tcSigOf(m) });
  const it = { kind, m, base, told, lit, switched, pop, tick, over };
  const card = open = createTcDialog({
    pop, page: { view: { m } }, getBase: () => base, overlay: { show: (M) => lit.push(M), hide: () => lit.push(null) }, still: () => !runsOn(it.kind), couples: () => takesStep(it.kind), onTabSwitch: (s) => switched.push(s),
  });
  window.dispatchEvent = (ev) => told.push(`${ev.detail.control} ${ev.detail.reason}`);
  card.open(tab);
  told.splice(0); lit.splice(0);
  return Object.assign(it, {
    card,
    keys: (act, gen) => keysIn(pop.innerHTML).filter((k) => k.act === act && (gen === undefined || k.gen === String(gen))),
    /** What a row offers, in words: Advance's, or a generator's. */
    offers: (gen) => (gen === undefined ? it.keys('step') : it.keys('pair', gen)).map((k) => k.says),
    /** A press on the key of that value: the assignment after it. */
    press(act, val, gen) {
      const key = it.keys(act, gen).find((k) => k.val === (val === undefined ? undefined : String(val)));
      assert.ok(key && !key.off, `${sig}: there is a key ${act} ${val ?? ''} ${gen ?? ''} to press: ${JSON.stringify(it.keys(act, gen))}`);
      press({ act, ...(key.val !== undefined && { val: key.val }), ...(key.gen !== undefined && { gen: key.gen }), ...(key.gray && { none: '1' }) }, key.lit, { 'aria-disabled': key.gray ? 'true' : null, title: key.title });
      return tcText();
    },
    to(which) { press({ act: 'tab', tab: which }); },
    line: () => /<p class="tc-note[^>]*>([^<]*)/.exec(pop.innerHTML)[1],
    /** The tabs, and those of them that have a dot. */
    tabs: () => [...pop.innerHTML.matchAll(/data-tab="(\w+)"/g)].map(([, id]) => id),
    dots: () => [...pop.innerHTML.matchAll(/data-tab="(\w+)"[^>]*>\w+(<i class="tc-on")?/g)].filter(([, , dot]) => dot).map(([, id]) => id).join(' '),
  });
}

test('n-1228-182757: the prints that go by rounds have the third tab, Draw has two and the Scrolls one; a print that comes with fewer puts Color in front, and none asks more of a surface', (t) => {
  const has = Object.fromEntries(PRINTS.filter(takesTc).map((kind) => { const it = cardOn(t, '*642', { kind }), tabs = it.tabs(); return [kind, [tabs.join(' '), it.card.state().tab]]; }));
  assert.deepEqual(has, { scrolls: ['color', 'color'], jets: ['color time coupled', 'coupled'], clocks: ['color time coupled', 'coupled'], draw: ['color time', 'color'] });
  assert.ok(PRINTS.every((kind) => !takesStep(kind) || (takesTc(kind) && runsOn(kind))), 'what has a step is live for an assignment, and moves');
  const it = cardOn(t, '*642');
  assert.match(it.pop.innerHTML, /role="tablist" aria-label="Color, time, or both"/);
  it.kind = 'draw'; it.card.sync(true);
  assert.deepEqual([it.tabs().join(' '), it.card.state().tab], ['color time', 'color']);
  it.kind = 'jets'; it.card.sync(true);
  assert.deepEqual(it.tabs(), ['color', 'time', 'coupled']);
});

const ADVANCE = { 2: '½ ● +1', 3: '⅓ ● +1', 4: '¼ ● +1 | ½ ● +2', 5: '⅕ ● +1', 6: '⅙ ● +1 | ⅓ ● +2 | ½ ● +3', 7: '1/7 ● +1', 8: '⅛ ● +1 | ¼ ● +2 | ½ ● +4' };
test('n-1228-182757: Advance offers a part of the period for each step that divides the colors, in every count, and on a surface without a symmetry too', (t) => {
  for (const sig of ['*642', '333', '237', '532', '1', '.']) {
    const it = cardOn(t, sig);
    assert.ok(it.keys('n').every((k) => !k.gray && !k.off), `${sig}: every count of colors is open: time by itself asks nothing of the group`);
    for (const [n, chips] of Object.entries(ADVANCE)) {
      it.press('n', n);
      assert.equal(it.offers().join(' | '), '● 0 | ' + chips, `${sig} in ${n} colors`);
      assert.ok(it.keys('step').every((k) => !k.gray && !k.off && k.name === k.title), `${sig} in ${n}: each a key, told by its title`);
    }
  }
  const it = cardOn(t, '*642', { text: 'g0.1_c4' });
  assert.deepEqual(it.keys('step').map((k) => [k.title, k.lit, k.stop]), [['Time moves no color', false, false], ['¼ of a period later: every color 1 on', true, true], ['½ of a period later: every color 2 on', false, false]]);
  // (a step that only an address says is one chip more, lit, and the first: the others stay where they are as it goes)
  for (const [text, first] of [['g0.2_c3', '⅓ ● +2'], ['g0.3_c4', '¼ ● +3'], ['g0.6_c8', '¼ ● +6']]) {
    const own = cardOn(t, '*642', { text }), keys = own.keys('step');
    assert.deepEqual([keys[0].says, keys[0].lit, keys.length], [first, true, ADVANCE[tcGet().n].split('|').length + 2], text);
  }
});

test('the wheel in front of Advance: a sector for each beat, in the color that the first has then; and the face of a clock where time moves none', () => {
  for (const n of [2, 3, 4, 5, 6, 7, 8]) for (let step = 0; step < n; step++) {
    const seen = [...wheelSvg(n, step, (c) => `ink ${c}`).matchAll(/fill="ink (\d)"/g)].map(([, c]) => Number(c)), beats = step ? n / gcd(n, step) : 0;
    assert.deepEqual(seen, Array.from({ length: beats }, (_, i) => (i * step) % n), `${n} colors, ${step} on`);
    assert.equal(new Set(seen).size, beats, 'no color comes twice in the period');
  }
});

test('n-1228-182757: a generator has a chip for each part of both rounds that the group leaves it, and there is no row where no offset of colors fits', (t) => {
  const ROWS = {
    '*642': [2, ['● 0 | ½ ● +1', '● 0 | ½ ● +1', '● 0 | ½ ● +1']], 333: [3, ['● 0 | ⅓ ● +1 | ⅔ ● +2', '● 0 | ⅓ ● +1 | ⅔ ● +2']], 442: [2, ['● 0 | ½ ● +1', '● 0 | ½ ● +1']],
    632: [2, ['● 0 | ½ ● +1', '● 0']], oo: [2, Array(4).fill('● 0 | ½ ● +1')], 237: [2, []], 532: [2, []], 1: [2, []],
  };
  for (const [sig, [n, rows]] of Object.entries(ROWS)) {
    const it = cardOn(t, sig);
    assert.deepEqual([it.card.state().n, it.card.state().gens.slice(0, rows.length || undefined).map((_, i) => it.offers(i).join(' | ')).filter(Boolean)], [n, rows], sig);
  }
  for (const [sig, n, rows] of [['442', 4, ['● 0 | ¼ ● +1 | ½ ● +2 | ¾ ● +3', '● 0 | ¼ ● +1 | ½ ● +2 | ¾ ● +3']], ['632', 6, ['● 0 | ⅙ ● +1 | ⅓ ● +2 | ½ ● +3 | ⅔ ● +4 | ⅚ ● +5', '● 0 | ⅓ ● +2 | ⅔ ● +4']], ['*642', 3, ['● 0', '● 0', '● 0']]]) {
    const it = cardOn(t, sig);
    it.press('n', n);
    assert.deepEqual(it.card.state().gens.map((_, i) => it.offers(i).join(' | ')), rows, `${sig} in ${n}`);
    // (one chip is no choice: it is off, as under Color)
    it.card.state().gens.forEach((_, i) => assert.ok(it.keys('pair', i).every((k) => k.off === (it.offers(i).length < 2)), `${sig} in ${n}, generator ${i}`));
  }
  const it = cardOn(t, '*642', { text: 'c2.0.0.1_t2.0.0.1' }), name = it.card.state().gens[2].label;
  assert.deepEqual(it.keys('pair', 2).map((k) => [k.title, k.name, k.lit]), [[`${name}: at the same time, every color stays`, `${name}: at the same time, every color stays`, false], [`${name}: ½ of a period later, every color 1 on`, `${name}: ½ of a period later, every color 1 on`, true]]);
});

test('n-1228-182757: what a generator has in the two other tabs that is no such pair is one chip more, the first, lit, as it is; one that turns time round says so behind its word', (t) => {
  for (const [sig, text, rows] of [
    ['*642', 'c2.0.0.1', ['● 0 | ½ ● +1', '● 0 | ½ ● +1', '0 ● +1 | ● 0 | ½ ● +1']], ['*642', 't2.0.0.1', ['● 0 | ½ ● +1', '● 0 | ½ ● +1', '½ ● 0 | ● 0 | ½ ● +1']], ['442', 'c4.1.1_t4.2.2', ['½ ● +1 | ● 0 | ¼ ● +1 | ½ ● +2 | ¾ ● +3', '½ ● +1 | ● 0 | ¼ ● +1 | ½ ● +2 | ¾ ● +3']],
    ['442', 'c4.2.2_t2.1.1', ['● 0 | ¼ ● +1 | ½ ● +2 | ¾ ● +3', '● 0 | ¼ ● +1 | ½ ● +2 | ¾ ● +3']], ['333', 'c3.1.0_t6.4.0', ['⅔ ● +1 | ● 0 | ⅓ ● +1 | ⅔ ● +2', '● 0 | ⅓ ● +1 | ⅔ ● +2']], ['*333', 'p3.102.021.210', ['0(●●) | ● 0', '0(●●) | ● 0', '0(●●) | ● 0']],
  ]) {
    const it = cardOn(t, sig, { text }), state = it.card.state();
    assert.equal(tcText(), text);
    assert.deepEqual(state.gens.map((_, i) => it.offers(i).join(' | ')), rows, `${sig} ${text}`);
    state.gens.forEach((g, i) => {
      const lit = it.keys('pair', i).filter((k) => k.lit);
      assert.deepEqual([lit.length, lit[0]?.val], [1, String(g.pair)], `${sig} ${text}: one chip is lit, and the card says which`);
      if (g.pair < 0) { const uid = tcUid(); assert.equal(lit[0].title, `${g.label}: as Color and Time have it`); it.press('pair', -1, i); assert.equal(tcUid(), uid, 'and a press on it changes nothing'); assert.deepEqual(it.told.splice(0), ['tc-pair on']); }
    });
  }
  const it = cardOn(t, '*642', { text: 'c2.0.0.1_t2.0.0.r1' }), row = it.pop.innerHTML.split('<div class="tc-gen ')[3];
  assert.match(row, /<span class="tc-what">mirror<svg class="tc-dirmark"/, 'the mark is no key of the row, and stands behind the word');
  assert.deepEqual(it.keys('pair', 2).map((k) => k.title.split(': ')[1]), ['backwards, every color stays', 'backwards, ½ of a period later, every color 1 on']);
  assert.equal(it.keys('dir').length, 0);
  // (∗642 turns that mirror by itself: the others go on)
  assert.equal((it.pop.innerHTML.match(/tc-dirmark/g) || []).length, 1);
});

test('n-1228-182757: no key goes from under the hand: where a press takes the chip for what was no pair away, its place stays in the row, and the row keeps its lines, until he goes to another tab, count or surface', (t) => {
  /** Of each row its class, and its chips and their places in order: what stands on each, and "(…)" for a place that is kept. */
  const rowsOf = (it) => it.pop.innerHTML.split('<div class="tc-gen ').slice(1).map((row) => ({
    look: row.slice(0, row.indexOf('"')),
    faces: [...row.matchAll(/<(span|button)[^>]*class="tc-chip( tc-gone)?"[^>]*>([\s\S]*?)<\/\1>(?=<button|<span class="tc-chip|<\/span><\/div>)/g)].map(([, , gone, face]) => (gone ? `(${face})` : face)),
  }));
  for (const [sig, text] of [['*642', 'c2.0.0.1'], ['*642', 't2.0.0.1'], ['333', 'c3.1.0'], ['442', 'c4.1.1_t4.2.2'], ['632', 't6.1.2'], ['2222', 'c4.1.1.1_t2.1.0.0'], ['*333', 'p3.102.021.210'], ['o2222', 'c4.2.0.0.2.0.0_t4.2.2.0.0.0.0'], ['234567', 'c2.0.1.0.0.0.1_t4.0.2.0.2.0.0'], ['oiii', 't4.0.1.3.0.0'], ['xxx', 'c2.0.0.1']]) {
    const it = cardOn(t, sig, { text }), odd = it.card.state().gens.flatMap((g, i) => (g.pair < 0 ? [i] : [])), before = rowsOf(it);
    assert.ok(odd.length, `${sig} ${text}: some generator has what is no pair`);
    for (const gen of odd) for (const key of it.keys('pair', gen).filter((k) => k.val !== '-1' && !k.gray && !k.off)) {
      const own = cardOn(t, sig, { text });
      own.press('pair', key.val, gen);
      const after = rowsOf(own), now = own.card.state().gens;
      for (const [i, was] of before.entries()) {
        // (also one that has got such a chip by this press, for its generator followed: it had the place already. Until Tue 29 Dec 2026 the key went down by the line that the row took for it: `QUEUE.md`, item 72)
        assert.equal(after[i].look, was.look, `${sig} ${text}, ${key.val} on ${gen}: row ${i} keeps its lines`);
        assert.equal(after[i].faces.length, was.faces.length, `${sig} ${text}, ${key.val} on ${gen}: and its places`);
        if (!odd.includes(i) && now[i].pair < 0) { assert.deepEqual(after[i].faces.slice(1), was.faces.slice(1), `${sig} ${text}, ${key.val} on ${gen}: every other key of row ${i} has its place`); continue; }
        const kept = odd.includes(i) && now[i].pair >= 0;
        assert.deepEqual(after[i].faces, kept ? [`(${was.faces[0]})`, ...was.faces.slice(1)] : now[i].pair < 0 ? [after[i].faces[0], ...was.faces.slice(1)] : was.faces, `${sig} ${text}, ${key.val} on ${gen}: every other key of row ${i} has its place`);
      }
      assert.equal(own.keys('pair', gen).length, before[gen].faces.length - 1, 'and what is kept is no key');
    }
  }
  const it = cardOn(t, '*642', { text: 'c2.0.0.1' }), kept = () => (it.pop.innerHTML.match(/tc-gone/g) || []).length;
  it.press('pair', 1, 2);
  assert.equal(kept(), 1);
  it.press('none');
  assert.equal(kept(), 1, 'Clear stays where it is, under the hand');
  it.to('time'); it.to('coupled');
  assert.equal(kept(), 0, 'another tab, and back');
  const other = cardOn(t, '*642', { text: 'c2.0.0.1' });
  other.press('pair', 0, 2); other.press('n', 4);
  assert.doesNotMatch(other.pop.innerHTML, /tc-gone/, 'another count');
  other.card.close(); tcSet({ ...tcParse('c2.0.0.1'), sig: tcSigOf(other.m) }); other.card.open('coupled'); other.press('pair', 0, 2); other.card.close(); other.card.open('coupled');
  assert.doesNotMatch(other.pop.innerHTML, /tc-gone/, 'and the card opened again');
});

// ---------------------------------------------------------------------------------------------- the presses

test('n-1228-182757: what a press puts on, by the address after it: his example is one press', (t) => {
  /** The surface, what is on, the presses, and the address after each. */
  const WAYS = [
    ['*642', '', [['step', 1], 'g0.1_c2'], [['n', 3], 'g0.1_c3'], [['n', 4], 'g0.1_c4'], [['n', 8], 'g0.1_c8'], [['step', 4], 'g0.4_c8'], [['n', 2], 'g0.1_c2'], [['step', 0], '']],
    ['*642', '', [['pair', 1, 2], 'c2.0.0.1_t2.0.0.1'], [['step', 1], 'g0.1_c2.0.0.1_t2.0.0.1'], [['step', 0], 'c2.0.0.1_t2.0.0.1'], [['step', 1], 'g0.1_c2.0.0.1_t2.0.0.1'], [['n', 3], 'g0.1_c3_t2.0.0.1']],
    ['*642', 't2.0.0.r0', [['step', 1], 'g0.1_c2_t2.0.0.r0'], [['step', 0], 't2.0.0.r0'], [['pair', 1, 2], 'c2.0.0.1_t2.0.0.r1'], [['step', 1], 'g0.1_c2.0.0.1_t2.0.0.r1'], [['pair', 0, 2], 'g0.1_c2_t2.0.0.r0']],
    ['333', '', [['pair', 1, 0], 'c3.1.0_t3.1.0']], ['442', '', [['n', 4], ''], [['pair', 1, 0], 'c4.1.1_t4.1.1']], ['632', '', [['n', 6], ''], [['pair', 1, 0], 'c6.1.2_t6.1.2']],
    ['237', '', [['step', 1], 'g0.1_c2'], [['n', 7], 'g0.1_c7']], ['532', '', [['n', 5], ''], [['step', 1], 'g0.1_c5']], ['1', '', [['step', 1], 'g0.1_c2']], ['.', '', [['n', 4], ''], [['step', 2], 'g0.2_c4']],
    // (an offset in time that is on is kept, and the period is cut as it is where that can say the pair, else in the least parts that can say both)
    ['3333', 't2.0.0.0', [['pair', 1, 0], 'c3.1.0.0_t3.1.0.0']], ['o', 't2.0.1', [['n', 3], 't2.0.1'], [['pair', 1, 0], 'c3.1.0_t6.2.3']], ['o', 't4.0.1', [['pair', 1, 0], 'c2.1.0_t4.2.1'], [['pair', 0, 0], 't4.0.1']], ['o', 'c4.0.2_t2.0.1', [['pair', 2, 0], 'c4.2.2_t2.1.1'], [['pair', 1, 0], 'c4.1.2_t4.1.2']],
    // (and where the period is cut finer than the colors: solved by themselves the times would come out at 4 and 1 of 6 on ××, where the other glide has as good a value, and 2 and 1 on 632)
    ['xx', 'c3.1.1_t6.2.2', [['pair', 2, 0], 'c3.2.2_t6.4.4']], ['632', 'c3.1.2_t6.2.4', [['pair', 1, 1], 'c3.2.1_t6.4.2']],
    // (a pair is no pair any more where the other two tabs change one half, and is one again by one press)
    ['*642', 'c2.0.0.1', [['pair', 1, 2], 'c2.0.0.1_t2.0.0.1'], [['pair', 0, 2], '']],
  ];
  for (const [sig, text, ...presses] of WAYS) {
    const it = cardOn(t, sig, { text });
    for (const [key, after] of presses) assert.equal(it.press(...key), after, `${sig} ${text || 'with nothing on'}: ${key.join(' ')}, of ${JSON.stringify(presses)}`);
  }
});

test('n-1228-182757: pairs stay pairs: where every generator has one or none, the two halves follow as one number, on every surface of the catalogue; and what is put on fits the group', (t) => {
  let pressed = 0, followed = 0;
  for (const sig of precoded()) {
    const m = makeModel(sig);
    if (m.kind === 'B' || m.st.colorSym || !tcGroup(baseFluidDomain(m) ?? {})) continue;
    const it = cardOn(t, sig);
    for (const n of new Set([it.card.state().n, 4, 6])) {
      it.press('n', n);
      if (!it.keys('pair').length) continue;
      const gens = it.card.state().gens.length;
      for (let gen = 0; gen < Math.min(gens, 3); gen++) {
        const open = it.keys('pair', gen).filter((k) => !k.off && !k.gray && !k.lit);
        if (!open.length) continue;
        it.press('pair', open.at(-1).val, gen);
        pressed++;
        const a = tcGet(), now = it.card.state().gens;
        assert.ok(now.every((g) => g.pair >= 0), `${sig} in ${n}, generator ${gen}: ${tcText()}`);
        assert.equal(now[gen].pair, Number(open.at(-1).val));
        assert.deepEqual(a.col.map((c) => c * a.m), a.time.map((x) => x * a.n), `${sig}: ${tcText()}`);
        if (now.filter((g) => g.pair > 0).length > 1) followed++;
      }
      if (tcText()) assert.equal(it.press('none'), '', `${sig}: Clear`);
    }
  }
  assert.ok(pressed > 400 && followed > 100, `${pressed} presses, ${followed} with a generator that followed`);
});

test('a pair that moves another one says who followed; and where Any permutation was on, that it is off', (t) => {
  const it = cardOn(t, '*333', { text: 'c2.1.1.1_t2.1.1.1' }), names = it.card.state().gens.map((g) => g.label);
  assert.equal(it.press('pair', 0, 1), '');
  assert.equal(it.line(), `${names[0]} and ${names[2]} follow, to fit the group.`);
  const free = cardOn(t, '*642', { text: 'c2.0.0.1_t2.0.0.1' });
  free.press('pair', 1, 0);
  assert.equal(free.line(), '', 'nobody has to follow on ∗642');
});

// ---------------------------------------------------------------------------------------------- what is gray, and why

/** What a pair `j` of n does within a beat while every beat moves all colors on by `step`: how late in the beat, in n-ths of it, and how many colors on. Two with the same answer are one law. */
const lawOf = (n, step, j) => { const beats = step ? n / gcd(n, step) : 1, late = beats * j; return `${late % n}, ${mod(j - step * Math.floor(late / n), n)}`; };
test('n-1228-182757: no two open chips of a row say one law: a pair that Advance does already, or does with a smaller one, is told apart in every count, for every step', () => {
  let doubles = 0;
  for (const n of [2, 3, 4, 5, 6, 7, 8]) for (let step = 0; step < n; step++) for (let least = 1; least <= n; least++) {
    if (n % least) continue;
    const open = Array.from({ length: n / least }, (_, i) => i * least), kept = open.filter((j) => doubleUnder(n, step, j, open) === j);
    assert.equal(new Set(kept.map((j) => lawOf(n, step, j))).size, kept.length, `${n} colors, ${step} on, ${kept}`);
    for (const j of open) { const d = doubleUnder(n, step, j, open); assert.ok(d <= j && kept.includes(d) && lawOf(n, step, d) === lawOf(n, step, j), `${n} colors, ${step} on: ${j} is ${d}`); if (d !== j) doubles++; }
  }
  assert.ok(doubles > 100);
});

test('n-1228-182757: what is gray says why on the card\'s line, puts nothing on, and goes into the record of presses that did nothing; and what is on is never gray', (t) => {
  /** The surface, the print's tab, what is on; the key; its line. */
  const GRAY = [
    ['*642', 'coupled', 't2.0.0.r0', ['n', 3], 'Not with time reversal.'], ['*642', 'coupled', 't2.0.0.r0', ['n', 7], 'Not with time reversal.'], ['*642', 'coupled', 'c4.0.0.2_t2.0.0.r0', ['step', 1], 'Not with time reversal.'],
    ['*642', 'coupled', 'g0.1_c2', ['pair', 1, 0], 'The same as 0 under Advance.'], ['442', 'coupled', 'g0.2_c4', ['pair', 2, 0], 'The same as 0 under Advance.'], ['442', 'coupled', 'g0.2_c4', ['pair', 3, 0], 'The same as ¼ +1 under Advance.'],
    ['o', 'coupled', 'c5.1.0_t8.0.1', ['pair', 1, 0], 'Not with the offsets under Time.'], ['532', 'coupled', 'p5.12340.30214', ['step', 1], 'Not with Any permutation.'],
    ['*642', 'time', 'g0.1_c3', ['dir', 1, 0], 'Not with Advance ⅓.'], ['*642', 'time', 'g0.1_c4', ['dir', 1, 2], 'Not with Advance ¼.'], ['333', 'time', 'g0.1_c2', ['dir', 1, 0], 'No time reversal for Q3 on this surface.'],
    ['*642', 'color', '', ['n', 3], 'No offsets in 3 colors.'],
  ];
  for (const [sig, tab, text, key, line] of GRAY) {
    const it = cardOn(t, sig, { tab, text }), uid = tcUid(), what = `${sig} ${text}, ${key.join(' ')}`;
    assert.equal(tcText(), text, what);
    const [found] = it.keys(key[0], key[2]).filter((k) => k.val === String(key[1]));
    assert.ok(found.gray && !found.lit && found.title + '.' === line, `${what}: ${JSON.stringify(found)}`);
    it.press(...key);
    assert.deepEqual([it.line(), tcUid(), it.told], [line, uid, [`tc-${key[0]} none`]], what);
  }
  // (3∗3 has a turn by a third beside its mirror: three colors are open with the mirror turned round, for the turn, and Advance is not)
  const it = cardOn(t, '3*3', { text: 't2.0.r0' }), state = it.card.state();
  assert.deepEqual(state.gens.map((g) => g.back).filter(Boolean).length, 1, JSON.stringify(state.gens));
  assert.deepEqual(it.keys('n').filter((k) => k.gray).map((k) => k.val), ['5', '7']);
  it.press('n', 3);
  assert.deepEqual(it.keys('step').map((k) => [k.val, k.gray]), [['0', false], ['1', true]]);
});

test('n-1228-182757: on every surface of the catalogue, with every step on and every time reversal, no key of the tab is dead: it is lit, it changes what is on, it says why it is gray, or it is a row\'s only chip', (t) => {
  const seen = { surfaces: 0, keys: 0, gray: 0 };
  for (const sig of [...precoded(), '3*', 'o23', '4x2']) {
    const m = makeModel(sig), base = m.kind === 'B' ? null : baseFluidDomain(m);
    if (!base || !tcGroup(base) || m.st.colorSym) continue;
    seen.surfaces++;
    const it = cardOn(t, sig), { turnings } = it.card.state(), turns = turnings.filter((r) => /1/.test(r)).slice(0, 1);
    for (const [rev, texts] of [['', ['', 'g0.2_c4', 'g0.1_c6']], ...turns.map((r) => [r, ['', 'g0.2_c4']])]) for (const text of texts) {
      tcSet({ ...(tcParse(text) ?? { set: 0, n: 1, generic: false, col: [], perms: [], step: 0, m: 1, time: [] }), rev: [...rev].map(Number), sig: tcSigOf(m) });
      const was = { ...tcGet() }, now = tcText(), keys = ['n', 'step', 'pair'].flatMap((act) => it.keys(act));
      assert.ok(keys.length >= 9, sig);
      for (const k of keys) {
        const what = `${sig} ${text} ${rev}: ${k.act} ${k.val} ${k.gen ?? ''}`;
        seen.keys++;
        if (k.off) { assert.ok(k.act === 'pair' && it.keys('pair', k.gen).length === 1, `${what} is off`); continue; }
        if (k.gray) { seen.gray++; assert.ok(!k.lit && /^(Not with|The same as) /.test(k.title), what); continue; }
        const uid = tcUid(), text2 = it.press(k.act, k.val, k.gen);
        if (k.lit) { assert.deepEqual([text2, tcUid()], [now, uid], `${what} is on`); continue; }
        assert.notEqual(tcUid(), uid, what);
        assert.equal(k.act === 'pair' ? it.card.state().gens[k.gen].pair : k.act === 'step' ? tcStep() : tcGet().n, Number(k.val), what);
        tcSet(was);
      }
    }
  }
  assert.ok(seen.surfaces > 145 && seen.keys > 10000 && seen.gray > 1000, JSON.stringify(seen));
});

test('a step goes along to another count of colors where it divides that, and else is one; under a time reversal it is half of them or goes out, and the card says so', (t) => {
  assert.deepEqual([[1, 3], [2, 6], [2, 3], [2, 2], [3, 6], [4, 8], [3, 8], [0, 5]].map(([s, n]) => stepKept(s, n, false)), [1, 2, 1, 1, 3, 4, 1, 0]);
  assert.deepEqual([[1, 4], [1, 6], [2, 8], [2, 2], [1, 3], [0, 4]].map(([s, n]) => stepKept(s, n, true)), [2, 3, 4, 1, 0, 0]);
  for (const n of [2, 3, 4, 5, 6, 7, 8]) for (const to of [2, 3, 4, 5, 6, 7, 8]) for (const s of stepsOpen(n)) {
    assert.ok(stepsOpen(to).includes(stepKept(s, to, false)), `${s} of ${n} in ${to}: one that the card offers`);
    assert.equal((2 * stepKept(s, to, true)) % to, 0, `${s} of ${n} in ${to}: its own way back`);
  }
  // (∗642 with its third mirror turned round: 4 colors half way, and in 3 of 3∗3 none)
  const it = cardOn(t, '*642', { text: 'g0.1_c2_t2.0.0.r0' });
  assert.equal(it.press('n', 4), 'g0.2_c4_t2.0.0.r0');
  assert.equal(it.line(), '');
  const odd = cardOn(t, '3*3', { text: 'g0.1_c2_t2.0.r0' });
  assert.equal(odd.press('n', 3), 't2.0.r0');
  assert.equal(odd.line(), 'Advance is off.');
});

test('n-1228-182757: Any permutation and the step shut one another out: the last press wins, the line says what went, and the permutations are back with one press on their box', (t) => {
  const it = cardOn(t, '*333', { text: 'p3.102.021.210' });
  assert.equal(it.press('step', 0), 'p3.102.021.210', 'Advance stands at 0: a press on that is none');
  assert.equal(it.press('step', 1), 'g0.1_c3');
  assert.equal(it.line(), 'Any permutation is off.');
  it.to('color'); it.tick(true);
  assert.equal(tcText(), 'p3.102.021.210');
  assert.equal(it.line(), 'Advance is off.');
  // (permutations that are all shifts are those offsets, in either row of the tab)
  const shifts = cardOn(t, '333', { text: 'p3.120.012' });
  assert.equal(shifts.press('step', 1), 'g0.1_c3.1.0');
  const pair = cardOn(t, '333', { text: 'p3.120.012' });
  assert.equal(pair.press('pair', 2, 1), 'c3.1.2_t3.0.2');
  assert.equal(pair.line(), 'Any permutation is off.');
  // (a step that is on and no coloring of a generator: the box brings its own colors, and the step stays put down)
  const plain = cardOn(t, '*642', { text: 'g0.1_c2' });
  plain.to('color'); plain.tick(true);
  assert.deepEqual([tcStep(), tcGet().step, tcGet().generic, plain.line()], [0, 0, true, 'Advance is off.']);
  plain.press('none');
  assert.deepEqual([tcText(), tcGet().step], ['', 0], 'and does not come back by itself');
  // (532 has no offset of colors, and no box that could bring them back: there Advance is gray while they are on)
  const own = cardOn(t, '532', { text: 'p5.12340.30214' });
  assert.ok(own.keys('step')[1].gray);
  own.to('color'); own.press('none');
  own.to('coupled');
  assert.ok(!own.keys('step')[1].gray);
  assert.equal(own.press('step', 1), 'g0.1_c5');
});

test('n-1228-182757: Clear puts down what its tab shows: under Color and Time that half, and the step stays; under Coupled all of it; and it is off where nothing is on', (t) => {
  const ALL = 'g0.1_c2.0.0.1_t2.0.0.1';
  for (const [tab, text, after, title] of [['color', ALL, 'g0.1_c2_t2.0.0.1', 'No coloring'], ['time', ALL, 'g0.1_c2.0.0.1', 'No offsets in time, no reversal'], ['coupled', ALL, '', 'No offsets, no coloring'], ['coupled', 'c2.0.0.1', ''], ['coupled', 't2.0.0.r1', ''], ['coupled', 'g0.1_c2', ''], ['coupled', 'p3.120.012', '']]) {
    const it = cardOn(t, text[0] === 'p' ? '333' : '*642', { tab, text }), [clear] = it.keys('none');
    if (title) assert.equal(clear.title, title);
    assert.equal(it.press('none'), after, `${tab}, ${text}`);
    assert.equal(it.keys('none')[0].off, true, `${tab}, ${text}: and then it is off`);
    assert.equal(tcGet().generic, false);
  }
  for (const tab of ['color', 'time', 'coupled']) assert.ok(cardOn(t, '*642', { tab }).keys('none')[0].off, `${tab}: with nothing on`);
});

test('n-1228-182757: each tab has a dot while something is on in it: Coupled for a step, or for a generator with both halves', (t) => {
  for (const [text, dots] of [['', ''], ['c2.0.0.1', 'color'], ['t2.0.0.1', 'time'], ['t2.0.0.r0', 'time'], ['c2.1.0.0_t2.0.0.1', 'color time'], ['c2.0.0.1_t2.0.0.1', 'color time coupled'], ['c2.0.0.1_t2.0.0.r0', 'color time coupled'], ['g0.1_c2', 'coupled'], ['g0.1_c2.1.0.0', 'color coupled'], ['g0.1_c3_t2.0.0.1', 'time coupled']]) {
    for (const tab of ['color', 'time', 'coupled']) assert.equal(cardOn(t, '*642', { tab, text }).dots(), dots, `${text} at ${tab}`);
  }
});

test('n-1228-182757: while time moves the colors, Color does not say that a count has no use on the surface; where nothing at all can be set under it, it says that still', (t) => {
  for (const [sig, text, line] of [['*642', 'g0.1_c3', ''], ['333', 'g0.1_c2', ''], ['237', 'g0.1_c3', 'No offsets here'], ['*642', '', '']]) assert.equal(cardOn(t, sig, { tab: 'color', text }).line(), line, `${sig} ${text}`);
  // (in Draw the step waits, and the count is of no use there)
  assert.equal(cardOn(t, '*642', { tab: 'color', kind: 'draw', text: 'g0.1_c3' }).line(), 'No offsets here');
});

test('n-1228-182757: in a print that goes by no rounds the step waits: the key and the card say nothing of it, ◀ is no harder to press, and a reversal that it does not go with puts it down and says so', (t) => {
  const it = cardOn(t, '*642', { kind: 'draw', tab: 'time', text: 'g0.1_c3' });
  assert.deepEqual([it.card.state().step, it.dots(), tcText()], [0, '', 'g0.1_c3']);
  assert.ok(!it.keys('dir', 2)[1].gray);
  assert.equal(it.press('dir', 1, 2), 't2.0.0.r0');
  assert.equal(it.line(), 'Advance is off.');
  assert.equal(it.press('dir', 0, 2), '', 'and it does not come back by itself');
  // (another count of colors there takes it along, as in the prints that show it)
  const colors = cardOn(t, '*642', { kind: 'draw', tab: 'color', text: 'g0.1_c2' });
  assert.equal(colors.press('n', 4), 'g0.1_c4');
});

// ---------------------------------------------------------------------------------------------- the key, the tab it opens at, the hand

test('n-1228-182757: the key in the bar names the step, and is gray on no surface in the prints that have it but where the surface has colors of its own', () => {
  const at = (text) => ({ ...tcParse(text), sig: 'x' });
  for (const [text, says, waits] of [
    ['g0.1_c2', '2 colors · ½ period +1', ''], ['g0.2_c4', '4 colors · ½ period +2', ''], ['g0.1_c7', '7 colors · 1/7 period +1', ''], ['g0.1_c2.0.0.1', '2 colors · ½ period +1', '2 colors'],
    ['g0.1_c2_t3.1.1.1', '2 colors · ½ period +1 · period ÷ 3', 'period ÷ 3'], ['g0.1_c2.1.0.0_t2.0.0.r1', '2 colors · ½ period +1 · period ÷ 2 · time reversal', '2 colors · period ÷ 2 · time reversal'], ['c2.0.0.1', '2 colors', '2 colors'],
  ]) assert.deepEqual([tcSummary(at(text)), tcSummary(at(text), true, false), tcSummary(at(text), false)], [says, waits, waits.replace(/ ?·? ?(period|time).*$/, '')], text);
  let own = 0, all = 0;
  // (∗238c, which has colors of its own, is in no list any more: a link opens it)
  for (const sig of new Set([...precoded(), '*238c'])) {
    const m = makeModel(sig), base = m.kind === 'B' ? null : baseFluidDomain(m);
    if (!base) continue;
    all++;
    for (const kind of PRINTS.filter(takesTc)) {
      const why = tcKeyOff(m, base, { still: !runsOn(kind), ruled: takesStep(kind) }), before = tcKeyOff(m, base, { still: !runsOn(kind) });
      assert.equal(why, takesStep(kind) && !m.st.colorSym ? '' : before, `${sig} in ${kind}`);
    }
    if (m.st.colorSym) own++;
  }
  assert.ok(all > 145 && own === 1, `${all} surfaces, ${own} with colors of its own`);
});

test('n-1228-182757: the card opens at the tab he chose last, and at Coupled where the two others have nothing to set, which is no choice of his', (t) => {
  const it = cardOn(t, '*642', { tab: 'time' }), { m } = it, page = it.card;
  page.close(); page.open();
  assert.equal(page.state().tab, 'time');
  page.close();
  for (const [sig, kind, tab] of [['237', 'jets', 'coupled'], ['532', 'clocks', 'coupled'], ['1', 'jets', 'coupled'], ['237', 'draw', 'color'], ['237', 'scrolls', 'color'], ['*642', 'jets', 'color'], ['333', 'clocks', 'color']]) {
    const one = cardOn(t, sig, { kind });
    one.card.close(); one.card.open('color'); one.card.close(); one.card.open();
    assert.equal(one.card.state().tab, tab, `${sig} in ${kind}`);
  }
  // (one page, two surfaces: from 237, where it opened at Coupled by itself, back to ∗642)
  const view = { m: makeModel('237') }, { pop } = cardPage(t), base = new Map(), card = createTcDialog({ pop, page: { view }, getBase: () => { if (!base.has(view.m)) base.set(view.m, baseFluidDomain(view.m)); return base.get(view.m); }, overlay: null, still: () => false, couples: () => true });
  shut(); card.open(); assert.equal(card.state().tab, 'coupled'); card.close();
  view.m = m;
  card.open(); assert.equal(card.state().tab, 'color'); card.close();
});

test('n-1228-182757: a generator\'s row lights it over the picture, as in the other tabs, and Advance lights none', (t) => {
  const it = cardOn(t, '*642');
  it.over(1);
  assert.deepEqual([it.lit.at(-1)?.length, it.card.state().hover], [9, 1]);
  const adv = it.pop.innerHTML.slice(it.pop.innerHTML.indexOf('<div class="tc-adv">'), it.pop.innerHTML.indexOf('<div class="tc-gens'));
  assert.ok(adv.includes('data-act="step"') && !/tc-gen|data-gen/.test(adv), 'no generator is in its row, and the hover, the right click and the checks count none there');
  assert.equal(it.pop.innerHTML.match(/<div class="tc-gen /g).length, 3);
});

test('n-1228-182757: a switch between any two of the tabs is measured, by the tab that moved the most', (t) => {
  const it = cardOn(t, '*642', { tab: 'color' }), tops = { color: 10, time: 10, coupled: 10 };
  it.pop.hidden = false; it.pop.querySelector = (sel) => (sel.startsWith('#tc-tab-') ? { getBoundingClientRect: () => ({ top: tops[sel.slice(8)], width: 90, height: 32 }), focus() {} } : null);
  for (const [to, move] of [['coupled', 0], ['time', 3], ['color', -5], ['time', 0]]) {
    // (the buttons are others after the switch)
    const push = Object.getOwnPropertyDescriptor(it.pop, 'innerHTML').set;
    Object.defineProperty(it.pop, 'innerHTML', { configurable: true, get: () => '', set() { tops.coupled += move; } });
    it.to(to);
    Object.defineProperty(it.pop, 'innerHTML', { configurable: true, get: () => '', set: push });
  }
  assert.deepEqual(it.switched, [{ from: 'color', to: 'coupled', offsetPx: 0 }, { from: 'coupled', to: 'time', offsetPx: 3 }, { from: 'time', to: 'color', offsetPx: -5 }, { from: 'color', to: 'time', offsetPx: 0 }]);
});

test('the offsets that Coupled puts on fit the relations of both halves, under a time reversal as well', (t) => {
  let n = 0;
  for (const [sig, text] of [['*642', 't2.r0.0.0'], ['*442', 't4.0.r1.0'], ['2222', 't2.r0.0.0'], ['*333', 't2.r0.r0.r0'], ['22*', 't2.0.r0'], ['xx', 't2.r0.0']]) {
    const it = cardOn(t, sig, { text }), v = it.card.state();
    if (!tcText()) continue;
    for (let gen = 0; gen < v.gens.length; gen++) for (const k of it.keys('pair', gen).filter((x) => !x.off && !x.gray && !x.lit)) {
      it.press('pair', k.val, gen);
      const a = tcGet(), rows = it.card.state();
      assert.equal(rows.gens[gen].pair, Number(k.val), `${sig} ${text}: ${tcText()}`);
      assert.deepEqual(rows.gens.map((g) => g.back), v.gens.map((g) => g.back), 'the reversal stays');
      const plan = tcPlanOn(it.m, it.base);
      assert.ok(plan, `${sig} ${tcText(a)}: ${tcInfo().problem}`);
      n++;
    }
  }
  assert.ok(n > 10, `${n} presses`);
});
