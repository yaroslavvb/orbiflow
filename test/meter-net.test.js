// The page's meters over the net's list of views (tools/meter-net.mjs, tools/lib/meter-net.mjs), as far as Node can tell: which views, in which order a night takes them, and what is made of what the meters say. What
// they say is read in a browser: tools/check/meters/the-meters-over-the-nets-list.mjs has a few views of it, the lab on the mini a fifth of the list each night.
import test from 'node:test';
import assert from 'node:assert/strict';
import { falseWords, judgeView, KNOWN, meterPage, meterViews, nightOrder } from '../tools/lib/meter-net.mjs';
import { gridOf } from '../tools/lib/sharp-layers.mjs';
import { listsOf } from '../tools/lib/sharp-layers-lists.mjs';

const lists = await listsOf(), views = meterViews(lists), named = (re) => views.filter((v) => re.test(v.name));

test('the views are all of the net\'s, and those where a meter had gone wrong: a closed figure in a print that goes on by itself, a ball aside', () => {
  assert.equal(new Set(views.map((v) => v.name)).size, views.length);
  assert.equal(views.length, gridOf(lists).length + named(/^aside\//).length);
  for (const print of lists.prints) assert.ok(named(/^pattern\//).some((v) => v.name.endsWith(`/${print}`)), print);
  for (const stage of ['surface', 'surface-scissors', 'unfold-opens', 'unfold-tile', 'unfold-copies', 'unfold-end', 'zip']) assert.equal(new Set(named(new RegExp(`^${stage}/`)).map((v) => v.name.split('/')[1])).size, 11, `${stage}: every shape`);
  for (const chart of ['log', 'area', 'soft', 'band', 'peirce', 'ring']) assert.ok(named(new RegExp(`^pattern/[^/]+/${chart}/`)).length >= lists.prints.length, chart);
  assert.ok(named(/^aside\//).some((v) => /print=clocks/.test(v.hash) && /tab=surface/.test(v.hash)));
  assert.ok(named(/^aside\//).filter((v) => /pan=/.test(v.hash)).length >= 8);
  // each hand meets each stage, and each view has a hand
  for (const stage of ['surface', 'unfold-tile', 'unfold-end']) assert.deepEqual([...new Set(named(new RegExp(`^${stage}/`)).map((v) => v.motions[0]))].sort(), ['place', 'scroll', 'turn', 'zoom'], stage);
  assert.ok(views.every((v) => v.motions.length));
});

test('five nights go through the list, and one that ends early leaves other views out the next time', () => {
  const nights = Array.from({ length: 10 }, (_, i) => nightOrder(views, `2027-01-${String(i + 4).padStart(2, '0')}`)), fifth = Math.floor(views.length / 5);
  for (const n of nights) assert.deepEqual(n.map((v) => v.name).sort(), views.map((v) => v.name).sort());
  assert.equal(new Set(nights.slice(0, 5).flatMap((n) => n.slice(0, fifth).map((v) => v.name))).size, 5 * fifth);
  const half = (from) => new Set(nights.slice(from, from + 5).flatMap((n) => n.slice(0, fifth >> 1).map((v) => v.name))), one = half(0), two = half(5);
  assert.ok([...two].filter((v) => !one.has(v)).length > 0.4 * two.size, 'half of each fifth, and in the next round mostly the other half');
});

const quiet = { skips: 0, pops: [], popped: 0, ghosts: 0, moved: 100, step: 40, alarms: [], looks: 60, drawn: 130, went: 3 };
const right = { alone: { ...quiet, moved: 0 }, clean: quiet, motion: 'scroll', spoilt: {
  shut: { ...quiet, asked: 3, skips: 3, ghosts: 20, alarms: ['severe-ghosting'] }, missing: { ...quiet, popped: 1, pops: ['pixels 4.0'] }, empty: { ...quiet, popped: 2, alarms: ['content-vanished'] } } };

test('meters that are right say nothing where nothing is wrong, and tell each of the four faults', () => {
  assert.deepEqual(judgeView(right), { found: [], unseen: false });
  const but = (part, more) => judgeView({ ...right, ...(part in right ? { [part]: { ...right[part], ...more } } : { spoilt: { ...right.spoilt, [part]: { ...right.spoilt[part], ...more } } }) }).found.map((f) => `${f.at}: ${f.what}`);
  assert.deepEqual(but('alone', { popped: 3, pops: ['flat 1.2', 'flat 1.4', 'hf 2.0'], skips: 1 }), ['left alone: 1 skip; 3 pops (flat ×2, hf)']);
  assert.deepEqual(but('clean', { ghosts: 5, alarms: ['center-pixelated', 'center-pixelated', 'slow-boot'] }), ['scroll: 5 ghosts; center-pixelated ×2'], 'an alarm that is not of the picture is none here');
  assert.deepEqual(but('shut', { skips: 1 }), ['scroll, a picture stays 3 refreshes longer: told as 1 skip']);
  assert.deepEqual(but('shut', { ghosts: 0 }), ['scroll, the shutter shut: no ghost told in steps of 40 px']);
  assert.deepEqual(but('missing', { popped: 0, pops: [] }), ['scroll, a picture not drawn: nothing told']);
  assert.deepEqual(but('empty', { alarms: ['center-seam'], popped: 0, pops: [] }), ['scroll, nothing drawn for half a second: nothing told']);
  assert.deepEqual(but('empty', { alarms: [] }), [], 'a picture so faint that its going is told as a pop, and as no blank pane');
});

test('a pane that no look is taken of is said to be so, and is not called silent', () => {
  const blind = judgeView({ ...right, clean: { ...quiet, looks: 0 }, spoilt: { ...right.spoilt, missing: { ...quiet, looks: 0 }, empty: { ...quiet, looks: 0 } } });
  assert.deepEqual(blind, { found: [], unseen: true });
  assert.equal(falseWords({ ...quiet, alarms: ['severe-ghosting'], ghosts: 2 }), '2 ghosts', 'a ghost is said once');
  for (const k of KNOWN) assert.ok(k.view instanceof RegExp && k.what instanceof RegExp && k.why.length > 20 && views.some((v) => k.view.test(v.name)), `${k.view}`);
  assert.doesNotThrow(() => new Function(`(${meterPage})`));
});
