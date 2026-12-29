// Pins of the interface changes of Thu 17 Dec 2026, read from the source: what the browser sections of
// tools/check/ui/ (reload-list-at-its-key, after-cut-nothing-is-chosen) try in a page, held where a unit run can see it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pageSrc, uiSrc } from './support/page-src.js';

const read = (f) => fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
const keyOf = (html, id) => { const i = html.indexOf(`id="${id}"`); assert.ok(i > 0, id + ' is in the page'); return html.slice(i, html.indexOf('</button>', i)); };
const drawing = (svg) => (svg.match(/<(path|circle|polygon|rect|line)\b[^>]*>/g) || []).map((e) => e.replace(/\s+/g, ' ')).join('');

test("n-1217-114850: Play's key is one drawing of movement, off and on, and no second sign of play", () => {
  const go = keyOf(read('page.template.html'), 'go2'), svgs = go.match(/<svg[\s\S]*?<\/svg>/g) || [];
  assert.equal(svgs.length, 2, 'the two stacked drawings the key fades between');
  assert.match(svgs[0], /class="ic-go go-play"/);
  assert.match(svgs[1], /class="ic-go go-stop"/);
  assert.equal(drawing(svgs[0]), drawing(svgs[1]), 'off and on are the same arrow: the colour says which');
  assert.ok(drawing(svgs[0]).length > 0 && !/polygon|rect|circle|[zZ]"/.test(drawing(svgs[0])), 'an open arrow with its wake: no triangle, no pair of bars');
  assert.match(read('page.css'), /\.bar-key\.go-on \.go-stop \{ color: var\(--accent\); \}/, 'lit in the accent colour while Play runs');
});

test("n-1217-114850: Reload's two keys draw a target, the one the cut cards' centring keys have", () => {
  const html = read('page.template.html');
  const cards = read('cut-card.js'), target = cards.slice(cards.indexOf("const TARGET = '"), cards.indexOf("';", cards.indexOf("const TARGET = '")));
  assert.ok(drawing(target).includes('<circle cx="10" cy="10" r="5.2"/>'), "the cut cards' target is still the ring, the ticks and the dot");
  for (const id of ['reset2', 'reset3']) {
    const key = keyOf(html, id);
    assert.match(key, /class="ic-centre"/, id);
    assert.equal(drawing(key), drawing(target), id + ' has the drawing of the cut cards\' target');
  }
});

test('n-1216-141431: Cut lets go of the two it cut between; a tap still points a feature out where no cut is left', () => {
  const js = pageSrc();
  const cut = js.slice(js.indexOf('function cutNow() {'), js.indexOf('function joinNow(id) {'));
  assert.match(cut, /page\.choice\.sel = \[\]; page\.choice\.pv = null; page\.choice\.openCut = r\.id;/, 'what was chosen is let go as the cut is made');
  // (a guard that let a tap choose nothing where no cut is left was written on Thu 17 Dec 2026 and taken out the same
  //  day: it took away the pointing out that the older browser sections hold. LESSONS.md, section 2)
  const choose = js.slice(js.indexOf('function choose(item) {'), js.indexOf('function choose(item) {') + 500);
  assert.doesNotMatch(choose, /cutLeft\(\)/, 'choose() does not ask what is left to cut');
  assert.match(js, /if \(look && look\.s\) \{ page\.choice\.sel = chosenOf\(page\.view\.m, look\.s\);/, "an address's chosen features open chosen");
});

test("Reload's centre-on finds its place in the scene of the home view, not of the view before the move", () => {
  const js = pageSrc();
  const f = js.slice(js.indexOf('function centreOn(pt) {'), js.indexOf('function centreOnWay() {'));
  const home = f.indexOf('goHome(keepGo);'), stale = f.indexOf('scStale = true;'), scene = f.indexOf('ensureScene()');
  assert.ok(home > 0 && stale > home && scene > stale, 'goHome(), then the scene told stale, then the scene asked for');
});

test('n-1217-135114: every way home is one act (wayHome), and Play goes on through it', () => {
  const js = pageSrc(), ui = uiSrc();
  const at = js.indexOf('function wayHome() {');
  assert.ok(at > 0, 'the way home is one function');
  const f = js.slice(at, js.indexOf('\n}\n', at));
  assert.match(f, /if \(!centreOnWay\(\)\) centre\(play\.asked\(\)\);/, "a generator of Play's list comes to the middle first; with none, home, and Play is set aside, not stopped");
  const arrive = js.slice(js.indexOf('function arrive(keepGo) {'), js.indexOf('function showCut('));
  assert.match(arrive, /if \(!\(keepGo && play\.takeUp\(keepGo\)\)\)/, 'and taken up again where the picture arrives');
  // (a double click on the picture was one of them until his note of Mon 28 Dec 2026, 18:19: it brings the picture nearer, and nothing of the page asks for the browser's own event)
  assert.doesNotMatch(js + ui, /addEventListener\('dblclick'/, 'a double click takes nothing home');
  // (Reload's press and the keys 0 and Home ask for the way home, never for centre() alone)
  const input = ui.slice(ui.indexOf('export function installPageInputListeners('));
  assert.ok(input.length > 1000 && !/\bcentre\(\)/.test(input), 'no hand calls centre() by itself');
  assert.ok((input.match(/\bwayHome\(\)/g) || []).length >= 2, 'the keys call wayHome()');
  const pop = ui.slice(ui.indexOf('export function installCentrePop('), ui.indexOf('export function installPenHover('));
  assert.match(pop, /const home = \(\) => \{ if \(typeof wayHome === 'function'\) wayHome\(\); else centre\(\); \};/, "Reload's press is the way home");
});
