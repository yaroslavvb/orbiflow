import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSyncMonitor, pageTimingOnly, syncTitle } from '../src/vsync.js';

test('the skip count names page timing until a display or trusted browser reports', () => {
  const blank = createSyncMonitor().stats();
  for (const by of ['clock', 'handover', 'shown']) {
    for (const state of ['off', 'asking', 'absent', 'blind', 'watching']) {
      for (const frames of [0, 33]) {
        const st = { ...blank, by, frames, shown: by === 'shown' ? frames : 0, screen: { asked: state !== 'off', state } };
        const limited = (by !== 'shown' || !frames) && state !== 'watching';
        assert.equal(pageTimingOnly(st), limited);
        const title = syncTitle(st);
        assert.equal(title.includes('display can miss a frame'), limited);
        if (frames && limited) assert.match(title, /none skipped by the page’s count/);
        if (!limited) assert.doesNotMatch(title, /page’s count/);
      }
    }
  }
});

test('losing a helper keeps the earlier display misses in the explanation', () => {
  const state = { ...createSyncMonitor().stats(), by: 'handover', frames: 45, screenSkips: 1, skips: 1,
    screen: { asked: true, state: 'blind' } };
  assert.match(syncTitle(state), /Earlier screen misses are still included/);
  assert.equal(pageTimingOnly(state), true);
  state.screen.state = 'watching';
  assert.doesNotMatch(syncTitle(state), /Earlier screen misses/);
  assert.equal(pageTimingOnly(state), false);
});
