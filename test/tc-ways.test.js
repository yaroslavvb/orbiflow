// Both ways that a generator's time can run stand in its row of Time + Color, one choice of two (tc-panel.js, waysHtml), and
// what a press on one of them puts on (tc-edit.js, setTurn).
//
// His note of Sat 26 Dec 2026, 11:08, at ∞∞ in the Jets: "The 'infinity infinity' is not allowing me the time backward flow.
// That should be fixed." (n-1226-110858) It did allow it: the row had one key, a switch that drew the way that was on. A lone ▶
// reads as "play", and ◀ came into sight only after a press. The class is every surface whose card has a Time tab, each set of
// its generators, with no time turned round and with it turned as the surface allows.
import test from 'node:test';
import assert from 'node:assert/strict';

import { precoded } from '../tools/jets-list.mjs';
import { makeModel } from '../src/model.js';
import { baseFluidDomain, tcSigOf } from '../src/fluid-domain.js';
import { tcGroup, tcTurnings, tcTurnsFit } from '../src/tc-kernel.js';
import { tcClear, tcFresh, tcParse, tcSet, tcText, tcUid } from '../src/tc-store.js';
import { createTcLook } from '../src/tc-look.js';
import { panelHtml } from '../src/tc-panel.js';
import { timeDirSvg } from '../src/tc-marks.js';
import { createTcDialog } from '../src/tc-ui.js';
import { cardPage } from './support/card-page.js';

const TYPED = ['o*ii', 'o23', 'oo*', '3*', '5*', '4x2', '22**'];
/** The keys of each generator's row in the card's HTML: { act, val, on, gray, ... } as the page would read them. */
const rowsOf = (html) => html.split('<div class="tc-gen').slice(2).map((row) => ({
  group: (/<span class="tc-ways" role="radiogroup" aria-label="([^"]*)">/.exec(row) || [])[1],
  ways: [...row.matchAll(/<button type="button" class="tc-dir" ([^>]*)>([\s\S]*?)<\/button>/g)].map(([, attrs, inner]) => ({ ...Object.fromEntries([...attrs.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, v])), off: /(^| )disabled( |$)/.test(attrs), inner })),
}));

test('n-1226-110858: on every surface, in every set of its generators, each row of Time has both ways in sight, the one that is on lit, and back is gray, with its reason, exactly where no map of the group turns the generator', () => {
  const seen = { surfaces: 0, rows: 0, back: 0, gray: 0, none: [] };
  for (const sig of new Set([...precoded(), ...TYPED])) {
    const m = makeModel(sig), base = m.kind === 'B' ? null : baseFluidDomain(m);
    if (!base || !tcGroup(base)) { seen.none.push(sig); continue; }
    tcClear();
    const { look, countsOf } = createTcLook({ page: { view: { m } }, getBase: () => base }), first = look();
    let had = false;
    for (let set = 0; set < first.sets.length; set++) {
      // (the list of turnings holds the first 64: a surface of four handles has 256, and there each generator turns by itself)
      const turnings = first.off ? [] : tcTurnings(base, set).list, can = first.sets[set].map((_, i, all) => turnings.some((r) => r[i]) || (!first.off && tcTurnsFit(base, set, all.map((_, j) => (j === i ? 1 : 0)))));
      for (const rev of [[], ...turnings.filter((r) => r.some(Boolean)).slice(0, 4)]) {
        tcSet({ ...tcFresh(), sig: first.sig, set, m: 2, time: first.sets[set].map(() => 0), rev });
        const v = look(), dis = !!v.off, ctx = { dis, ...countsOf(v, dis), plainTime: !rev.length, plainColor: true, draft: null, pinned: -1, noTime: false, whyNot: '', problem: '' };
        const { html, bare } = panelHtml(v, 'time', ctx);
        if (bare) { assert.ok(!can.some(Boolean), `${sig}: no row, and time can be turned round`); continue; }
        const rows = rowsOf(html);
        assert.equal(rows.length, v.gens.length, `${sig}, set ${set}: a row to a generator`);
        had = true;
        rows.forEach(({ group, ways }, i) => {
          const name = v.names[i].label, says = `${sig}, set ${set}, ${name}, turned ${rev.join('') || 'none'}`, on = rev[i] ? 1 : 0;
          assert.equal(group, `The way time runs for ${name}`, says);
          assert.deepEqual(ways.map((w) => [w['data-act'], w['data-gen'], w['data-val'], w.role, w.inner]), [0, 1].map((back) => ['dir', String(i), String(back), 'radio', timeDirSvg(back)]), `${says}: on, then back, each a drawing and no word`);
          assert.deepEqual(ways.map((w) => w['aria-checked']), [String(!on), String(!!on)], `${says}: the way that is on is lit`);
          assert.deepEqual(ways.map((w) => w.tabindex), on ? ['-1', '0'] : ['0', '-1'], `${says}: one stop of the Tab key`);
          assert.deepEqual(ways.map((w) => w['aria-label']), [`${name}: time runs forwards`, `${name}: time runs backwards`], says);
          assert.deepEqual(ways.map((w) => w.off), [dis, dis], `${says}: off only where nothing can be set`);
          const gray = ways.map((w) => w['aria-disabled'] === 'true');
          assert.deepEqual(gray, [false, !dis && !can[i]], `${says}: gray where nothing turns it, and never on`);
          assert.equal(ways[1].title, gray[1] ? `No time reversal for ${name} on this surface` : `${name}: time runs backwards`, says);
          seen.rows++; seen.back += on; seen.gray += gray[1] ? 1 : 0;
        });
      }
    }
    if (had) seen.surfaces++;
  }
  tcClear();
  assert.ok(seen.surfaces > 145 && seen.rows > 1500 && seen.back > 500 && seen.gray > 100, `read ${seen.surfaces} surfaces, ${seen.rows} rows, ${seen.back} turned, ${seen.gray} gray; no card: ${seen.none.join(', ')}`);
});

// (`QUEUE.md`, item 63: with the period in four or finer a press on ◀ that turned the generators above along gave their rows a line more, and the key that was pressed went down from under the hand, by 72 px on ∗333 and by 180 in
//  twelve parts; on a phone, where the card stands on the screen's foot, up)
test('a press on a way moves no row: each has the places of the most offsets that it can have at that period, whichever way time runs, on every surface, in every set of its generators', () => {
  const seen = { cards: 0, held: 0, grew: 0 };
  for (const sig of new Set([...precoded(), ...TYPED])) {
    const m = makeModel(sig), base = m.kind === 'B' ? null : baseFluidDomain(m);
    if (!base || !tcGroup(base)) continue;
    tcClear();
    const { look, countsOf } = createTcLook({ page: { view: { m } }, getBase: () => base }), first = look();
    if (first.off) continue;
    for (let set = 0; set < first.sets.length; set++) for (const parts of [3, 4, 12]) {
      let was = null, few = null;
      for (const rev of tcTurnings(base, set).list.slice(0, 9)) {
        tcSet({ ...tcFresh(), sig: first.sig, set, m: parts, time: first.sets[set].map(() => 0), rev });
        const v = look(), { html, bare } = panelHtml(v, 'time', { dis: false, ...countsOf(v, false), plainTime: false, plainColor: true, draft: null, pinned: -1, noTime: false, whyNot: '', problem: '' });
        if (bare || v.m !== parts) continue;
        const rows = html.split('<div class="tc-gen tc-gen-time').slice(1), now = rows.map((row) => `${row.slice(0, row.indexOf('"'))} ${row.match(/class="tc-chip/g).length}`), open = rows.map((row) => row.match(/data-act="time"/g).length);
        was ??= now; few ??= open;
        assert.deepEqual(now, was, `${sig}, set ${set}, the period in ${parts}, turned ${rev.join('')}: the lines and the places of each row are those with nothing turned`);
        assert.ok(!rows.some((row) => /tc-gone(?![^>]*aria-hidden="true")/.test(row)), 'a place that is kept is told to no reader of the screen');
        seen.cards++; seen.held += now.length; seen.grew += open.filter((n, i) => n !== few[i]).length;
      }
    }
  }
  tcClear();
  assert.ok(seen.cards > 1200 && seen.held > 4000 && seen.grew > 600, JSON.stringify(seen));
});

/** The card of the surface `sig` opened at Time, with the assignment `text` on, for `then(card, press, writes, pop)`: `press(gen, back)` is a press on a way, and gives the assignment after it. */
function atTime(t, sig, text, then) {
  const { pop, press, writes } = cardPage(t), m = makeModel(sig), base = baseFluidDomain(m);
  tcClear();
  if (text) tcSet({ ...tcParse(text), sig: tcSigOf(m) });
  const card = createTcDialog({ pop, page: { view: { m } }, getBase: () => base, overlay: null, still: () => false });
  card.open('time'); writes();
  const at = (gen, back) => { const lit = card.state().gens[gen].back === !!back; press({ act: 'dir', gen: String(gen), val: String(back) }, lit); return tcText(); };
  try { then(card, at, writes, pop); } finally { card.close(); tcClear(); }
}
const backs = (card) => card.state().gens.map((g) => (g.back ? 'B' : 'F')).join('');

test('n-1226-110858: a press on ◀ turns a generator\'s time round and a press on ▶ turns it back, with those that the group ties to it, and what else is on stays', (t) => {
  // (his own view: two colours, and the half that he had pressed)
  atTime(t, 'ii', 'c2.1_t2.1', (card, press) => {
    assert.equal(press(0, 1), 'c2.1_t2.r1');
    assert.equal(press(0, 0), 'c2.1_t2.1');
  });
  atTime(t, 'ii', '', (card, press) => { assert.equal(press(0, 1), 't2.r0'); assert.equal(press(0, 0), ''); });
  // (∗642: each mirror by itself)
  atTime(t, '*642', '', (card, press) => {
    press(0, 1); press(2, 1);
    assert.equal(backs(card), 'BFB');
    press(0, 0);
    assert.equal(backs(card), 'FFB');
  });
  // (∗333: the three together, whichever is pressed, and the card says who followed)
  atTime(t, '*333', '', (card, press, _, pop) => {
    press(1, 1);
    assert.equal(backs(card), 'BBB');
    assert.match(pop.innerHTML, /∗3₁–∗3₂ and ∗3₁–∗3₃ follow, to fit the group/);
    press(2, 0);
    assert.equal(backs(card), 'FFF');
  });
});

test('n-1226-110858: a press on the way that is on changes nothing, none of it is put on anew, and the page\'s record has it: a lit ▶ that is pressed was taken for Play', (t) => {
  for (const [sig, text] of [['ii', ''], ['ii', 'c2.1_t2.1'], ['ii', 't2.r1'], ['*642', 't4.r1.0.r2'], ['*333', 'c2.1.1.1_t3.r1.r2.r0'], ['22i', 't2.r0.0'], ['*2223', 'g1_t2.1.1.r0']]) {
    atTime(t, sig, text, (card, press, writes) => {
      assert.equal(tcText(), text, 'an assignment that the group takes');
      const uid = tcUid(), told = [];
      window.dispatchEvent = (ev) => told.push(`${ev.detail.control} ${ev.detail.reason}`);
      card.state().gens.forEach((g, i) => {
        assert.equal(press(i, g.back ? 1 : 0), text);
        assert.deepEqual([tcUid(), writes(), told.splice(0)], [uid, 1, ['tc-dir on']], `${sig} ${text}, generator ${i}: the same assignment, by its number, and the card is written once for the press`);
      });
    });
  }
  // (an address whose turnings are no map of the group, the first mirror of ∗632 alone: there the press puts on what fits)
  atTime(t, '*632', 't2.r0.0.0', (card, press) => {
    const told = [];
    window.dispatchEvent = (ev) => told.push(ev.detail.control);
    assert.equal(backs(card), 'BFF');
    assert.equal(press(0, 1), 't2.r0.0.r0');
    assert.deepEqual(told, []);
  });
});

test('n-1226-110858: where no map of the group turns a generator, a press that asks for it puts nothing on, and the card says so', (t) => {
  for (const [sig, gen, name] of [['3*3', 1, 'P3'], ['333', 0, 'Q3'], ['3333', 2, 'S3']]) {
    atTime(t, sig, '', (card, press, _, pop) => {
      const uid = tcUid();
      assert.equal(press(gen, 1), '');
      assert.equal(tcUid(), uid);
      assert.ok(pop.innerHTML.includes(`No time reversal for ${name} on this surface.`), `${sig}: ${/<p class="tc-note[^>]*>([^<]*)/.exec(pop.innerHTML)[1]}`);
    });
  }
});
