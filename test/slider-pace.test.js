// How often the fluid's piece follows a slider (src/slider-pace.js). His note of Fri 18 Dec 2026, 10:09, twisting the cut
// of o under the Jets: "the jets are moving nice, but they're jerky. Find a way to move this motion with less jerkiness".
// The piece took a new shape once in six frames at best, whatever it cost to make.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { SLIDER_FAST_MS, SLIDER_SLOW_WAIT, SLIDER_TURN_MS, sliderWait, sliceSharesTurn } from '../src/slider-pace.js';

test('a flat surface\'s piece follows the slider by what its last whole rebuild took; a piece not yet timed, and a hyperbolic one, wait six frames', () => {
  assert.equal(SLIDER_SLOW_WAIT, 6);
  // (o on an M4: about half a millisecond; three to five times that on a phone)
  assert.equal(sliderWait('E', 0.55), 0);
  assert.equal(sliderWait('E', 0), 0);
  assert.equal(sliderWait('E', SLIDER_FAST_MS[0]), 0);
  assert.equal(sliderWait('E', 2), 1);
  assert.equal(sliderWait('E', SLIDER_FAST_MS[1]), 1);
  assert.equal(sliderWait('E', 4), 2);
  assert.equal(sliderWait('E', SLIDER_FAST_MS[2]), 2);
  assert.equal(sliderWait('E', 5.01), SLIDER_SLOW_WAIT);
  assert.equal(sliderWait('E', 40), SLIDER_SLOW_WAIT);
  // (no rebuild timed yet on this surface, or a time that is no number: null is not 0)
  for (const none of [null, undefined, NaN, -1, '0.5']) assert.equal(sliderWait('E', none), SLIDER_SLOW_WAIT, String(none));
  // (a hyperbolic piece's ink is sampled anew at each rebuild: however cheap, it waits the six frames; a sphere has no slider)
  for (const kind of ['H', 'S', 'B', '', undefined]) for (const cost of [0, 0.5, 2, 9, null]) assert.equal(sliderWait(kind, cost), SLIDER_SLOW_WAIT, `${kind} ${cost}`);
  // (the wait never grows as a rebuild gets cheaper)
  let last = Infinity;
  for (let c = 12; c >= 0; c -= 0.25) { const w = sliderWait('E', c); assert.ok(w <= last, `at ${c} ms`); last = w; }
  assert.deepEqual([...SLIDER_FAST_MS], [...SLIDER_FAST_MS].sort((a, b) => a - b));
});

test('the slices of a flat surface\'s rebuild share a turn of the slack while it is short; a hyperbolic piece has one slice a turn', () => {
  assert.ok(sliceSharesTurn('E', 0) && sliceSharesTurn('E', 0.4) && sliceSharesTurn('E', SLIDER_TURN_MS - 0.01));
  assert.ok(!sliceSharesTurn('E', SLIDER_TURN_MS) && !sliceSharesTurn('E', 4));
  for (const t of [0, 0.2, 1, 5]) assert.ok(!sliceSharesTurn('H', t) && !sliceSharesTurn('S', t));
  assert.ok(!sliceSharesTurn('E', NaN) && !sliceSharesTurn('E', -1));
});

test('the loop asks the rule: its slack\'s wait and its turns are slider-pace.js\'s, and it says what it does', () => {
  const src = readFileSync(new URL('../src/fluid-loop-domain.js', import.meta.url), 'utf8');
  assert.ok(/sinceRebuild >= sliderWait\(m\.kind, lastRebuildCostMs\)/.test(src), 'the slack\'s wait is the rule\'s');
  assert.ok(/sliceSharesTurn\(m\.kind, turnMs\)/.test(src), 'the slices share a turn by the rule');
  const parts = readdirSync(new URL('../src/', import.meta.url)).filter((f) => /^fluid-(?:loop|step|feed|shutter|settings|paint|turn-solve|told|ui)/.test(f));
  assert.ok(parts.includes('fluid-loop.js') && parts.length >= 13, `the loop and its parts: ${parts.length} files`);
  for (const f of parts) assert.doesNotMatch(readFileSync(new URL('../src/' + f, import.meta.url), 'utf8'), /SLIDER_SLACK_STRIDE\s*=/, `${f}: the loop holds no wait of its own for the slack`);
  assert.ok(/slackCommits, sliderCostMs: lastRebuildCostMs/.test(src), 'the loop\'s state says how many rebuilds were made and what the last took');
  // (another surface's rebuilds have not been timed: the first of them keeps the six frames)
  assert.ok(/if \(fluidDomainTopo !== nextTopo\) lastRebuildCostMs = null;/.test(src));
});
