// Wave 2 UI pins:
// - n-1220-120607: "ghosts" instead of "ghost risks" in meter bar & tooltips
// - n-1220-090028 / n-1220-115225: drop Time + Color reversal list & drag handle
// - n-1220-112435: log radial disc replaces Klein disc in CHARTS_OFFERED; Klein moves to CHARTS_MORE
// - n-1220-114121, n-1222-115648: hide less-used prints behind long press on #print-pick (keep Jets, Clocks, Weave, Quotient; and the Waves since 31 Dec, the Triskele since 2 Jan 2027)
// - n-1220-092739, n-1228-144343: a kaleidoscope (*642, *237, *532, etc.) has a zip proof as every surface has
// - n-1220-112554: a prominent key at the top of the Shape view, in the middle, that says "Unfold!"
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CHARTS_OFFERED, CHARTS_MORE, chartsListed } from '../src/chart.js';
import { evenCount } from '../src/meter-line.js';
import { parseSignature } from '../src/signature.js';
import { makeModel, featuresOf } from '../src/model.js';
import { patchOf } from '../src/zipword.js';
import { stepCountOf } from '../src/zipview.js';
import { tcSrc, uiSrc } from './support/page-src.js';

const read = (f) => fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');

test('n-1220-120607: meter bar, tooltip, and template say ghosts instead of ghost risks', () => {
  for (const f of ['page-meter.js', 'meter-probes.js', 'meter-words.js', 'page.template.html']) assert.doesNotMatch(read(f), /ghost risk/i, f);
  assert.match(read('page-meter.js'), /'1 ghost'/);
  assert.match(read('page-meter.js'), /\$\{fm\.ghostFrames\} ghosts/);
  assert.equal(evenCount('1 ghost'), '1 ghost ');
  assert.equal(evenCount('2 ghosts'), '2 ghosts');
});

test('n-1220-090028 / n-1220-115225: Time + Color drops known-reversals row and drag handle while each generator keeps its own choice of the way time runs', () => {
  const ui = tcSrc(), css = read('page.css');
  assert.doesNotMatch(ui, /tc-turn-strip|tc-turnchip|tc-turns|tc-grip|Drag to move/);
  assert.doesNotMatch(css, /\.tc-grip\s*\{|\.tc-turn-strip\s*\{|\.tc-turnchip\s*\{/);
  // (both ways side by side since Sat 26 Dec 2026, a switch until then: test/tc-ways.test.js)
  assert.match(ui, /act: 'dir', gen: i, cls: 'tc-dir', values: \[0, 1\]/, 'per-generator time reversal remains');
});

test('n-1220-112435: log radial disc replaces Klein disc in offered charts and Klein moves under long press', () => {
  assert.deepEqual([...CHARTS_OFFERED], ['disc', 'log', 'band']);
  assert.equal(CHARTS_MORE[0], 'klein');
  assert.deepEqual(chartsListed('disc'), ['disc', 'log', 'band']);
  assert.deepEqual(chartsListed('klein'), ['disc', 'log', 'band', 'klein']);
  assert.deepEqual(chartsListed('uhp'), ['disc', 'log', 'band', 'uhp']);
  const pv = read('page-views.js');
  assert.match(pv, /deps\.whyNot/, 'short list grays views not drawn by current print');
});

// (Until his note of Tue 22 Dec 2026, 11:56, "just jets, clocks, weave, and fan", the Scrolls were in the short list too, as
// his note of 20 Dec had it. What a press and a hold open is asked in test/print-list-forms.test.js.)
test('n-1220-114121, n-1222-115648: print menu keeps Jets, Waves, Clocks, Weave, Quotient, Triskele and hides the rest behind long press', () => {
  const tpl = read('page.template.html'), js = uiSrc();
  for (const id of ['chain', 'scrolls', 'pebbles', 'pants', 'draw']) {
    assert.match(tpl, new RegExp(`data-print="${id}" data-more="1"`), `${id} marked data-more="1"`);
  }
  for (const id of ['jets', 'fields', 'clocks', 'weave', 'quotient', 'triskele']) {
    assert.doesNotMatch(tpl, new RegExp(`data-print="${id}" data-more="1"`), `${id} stays visible on single press`);
  }
  assert.match(js, /holdOpens\(key, \{ can: \(\) => !key\.disabled, open:/);
});

// ("I opened the Star 642 and I don't see the zip-proof button in the unfolding view, in the shape view", Sun 20 Dec 2026. The answer then was that a kaleidoscope has nothing to zip. On Mon 28 Dec he asked
// for it again: "when I only have a single zip in the zip proof, I still want to include it")
test('n-1220-092739, n-1228-144343: a kaleidoscope has one zip, the seam of its mirror, and so the key of the zip proof', () => {
  for (const sig of ['*642', '*237', '*2223', '*2222', '*333', '*442', '*632', '*532', '*23i']) {
    const steps = stepCountOf(patchOf(featuresOf(makeModel(parseSignature(sig)))));
    assert.equal(steps, 1, `${sig} should have one zip`);
  }
  for (const sig of ['642', '3333', '2222', 'oo', 'ooo', '532', '23i']) {
    const steps = stepCountOf(patchOf(featuresOf(makeModel(parseSignature(sig)))));
    assert.ok(steps > 0, `${sig} should have > 0 zip steps`);
  }
});

// (His note of 20 Dec had a "prominent button which says 'Unfold?'", which stood at the lower right; the one of Mon 21 Dec,
// 12:19, has it "at the very top, center", saying "'Unfold!', exclamation mark, so that people know to click it". What the
// key says of each surface is asked in test/guest-kinds.test.js; where it stands at his screens, in the browser section
// "a key at the top of the Surface, in the middle".)
test('n-1220-112554: the key of the Shape view stands over the figure, at the top, in the middle, with its word on it, while nothing is open', () => {
  const tpl = read('page.template.html'), css = read('page.css');
  const rule = (sel) => { const at = css.indexOf('\n' + sel + ' {'); assert.ok(at >= 0, sel); return css.slice(at, css.indexOf('}', at)); };
  assert.match(tpl, /id="unf-open"[^>]*>(?:<svg[\s\S]*?<\/svg>){2}<\/button>/, 'the word is drawn, and a reader hears the key\'s name once');
  assert.match(tpl, /id="unf-open" data-kind="unf" data-says="Unfold!"/);
  const over = rule('.stage > .guest-keys');
  for (const way of ['left: 0', 'right: 0', 'top: 8px', 'bottom: auto', 'justify-content: center', 'pointer-events: none']) assert.ok(over.includes(way), `over the figure: ${way}`);
  assert.match(rule('.stage > .guest-keys > .btn-unf::before'), /content: attr\(data-says\)/);
  assert.doesNotMatch(css, /Unfold\?/);
});
