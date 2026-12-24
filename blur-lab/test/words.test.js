import assert from 'node:assert/strict';
import test from 'node:test';
import { method, methods } from '../settings.js';
import { plain } from '../shutter.js';
import { why } from '../sixty.js';
import { frames, ghosts, nameOf } from '../words.js';

test('a number of ghosts stays on its side of the line', () => {
  const at = (x, line = 8) => ghosts(x, line);
  assert.deepEqual([0, 0.9, 1.2, 7.7, 8, 8.05].map((x) => at(x)), ['–', '–', '1', '8', '8', '8']); // prettier-ignore
  assert.deepEqual([8.3, 9.4, 146.2].map((x) => at(x)), ['9', '10', '147']); // prettier-ignore
  assert.deepEqual([at(3.7, 4.2), at(4.3, 4.2), at(0.5, 0.3)], ['4', '5', '1']);
});

test('a shutter has the name of its method, or that of its parts', () => {
  for (const { id, name } of methods) assert.equal(nameOf(method(id, 60)), name);
  assert.equal(nameOf({ ...plain, blur: 0.35, crisp: 0.5, gap: 2 }), '0.35 frames · gap 2 px · crisp 50%');
  assert.equal(nameOf({ ...plain, blur: 'least', layer: 0.2 }), 'Just enough · sharp 20%');
  assert.equal(nameOf({ ...plain, blur: 1, follow: 'most' }), '1 frame · past the dot halfway');
  assert.equal(nameOf({ ...method('today'), rate: 120 }), 'Orbiflow’s rule'); // for Orbiflow draws at 60
  assert.equal(frames(1), '1 frame');
});

const agents = {
  chrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
  safari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15',
  firefox: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:145.0) Gecko/20100101 Firefox/145.0',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0.0.0 Mobile/15E148 Safari/604.1',
  pixel: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',
};
test('a slow screen gets the reason that is true there, and a key that helps', () => {
  const [own, dell, pad] = [{ width: 1728, height: 1117 }, { width: 3008, height: 1692 }, { width: 1376, height: 1032 }];
  const ask = (ua, screen, more = {}) => why({ hz: 60, screen, touches: 0, ua: agents[ua], ...more });
  assert.equal(ask('chrome', dell, { hz: 120 }), null);
  assert.equal(ask('ipad', pad, { hz: 120, touches: 5 }), null);
  assert.match(ask('chrome', own, { hz: 120 }).says, /pixels are slow/); // it gives 120, and hides most of them
  assert.match(ask('chrome', own).says, /ProMotion/);
  assert.match(ask('chrome', dell).says, /refreshes 60 times/);
  assert.match(ask('chrome', own, { best: 120 }).says, /too long/);
  assert.match(ask('safari', own).says, /Feature Flags/);
  assert.doesNotMatch(ask('safari', dell).says, /Feature Flags/); // no flag gives 120 there
  assert.match(ask('safari', pad, { touches: 5 }).says, /Settings > Apps > Safari/);
  assert.match(ask('firefox', own).says, /main display/);
  assert.deepEqual([ask('ipad', pad, { touches: 5 }).act, ask('ipad', pad, { touches: 5, framed: true }).act, ask('pixel', pad).act], ['load', 'open', 'full']); // prettier-ignore
  assert.match(ask('ipad', pad, { hz: 30, best: 120 }).says, /Low Power Mode/);
  assert.equal(ask('ipad', pad, { hz: 30 }).act, undefined);
});
