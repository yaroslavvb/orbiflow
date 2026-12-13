// What tools/telemetry-hosts.mjs judges (his words, Fri 11 Dec 2026: "Make sure that, for both SpaceSheep and
// regular GitHub, the telemetry is being logged"), without a browser: the episodes in a posted body, and the
// verdict on what one live address posted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HOSTS, APP, episodesIn, episodesOfBody, verdict } from '../tools/lib/telemetry-hosts.mjs';

const GH = HOSTS.find((t) => t.host === 'github-pages'), SS = HOSTS.find((t) => t.host === 'spacesheep');
const ep = (t, over = {}) => ({ app: APP, host: t.host, origin: t.origin, buildId: '161e072', reason: 'visit', primaryAction: 'ambient', ...over });
const good = (t) => ({
  state: { build: '161e072', endpoint: 'https://fn-telemetry.mathornament.workers.dev/api/ingest', webdriver: false, origin: t.origin, search: '', hash: '#k=3333&print=jets' },
  episodes: [ep(t), ep(t, { reason: 'burst', primaryAction: 'drag' })], asked: false, beside: '161e072',
});
const fails = (lines) => lines.filter((l) => !l.ok).map((l) => l.what);

test('the page\'s two hosts are the ones its logger knows', () => {
  assert.deepEqual(HOSTS.map((t) => t.host), ['github-pages', 'spacesheep']);
  assert.equal(new URL(GH.url).origin, GH.origin);
  assert.match(SS.origin, /^https:\/\/[0-9a-f-]{36}\.spacesheep\.app$/);
});

test('the episodes of a posted body: one episode, a batch, and a body that is not JSON', () => {
  assert.equal(episodesIn(ep(GH)).length, 1);
  assert.equal(episodesOfBody(JSON.stringify({ episodes: [ep(GH), ep(GH, { reason: 'burst' })] })).length, 2);
  assert.deepEqual(episodesOfBody('not json'), []);
  assert.deepEqual(episodesOfBody(''), []);
  // an episode's own fields are not searched for more episodes
  assert.equal(episodesIn({ episodes: [{ ...ep(GH), prevView: { app: 'x', host: 'y' } }] }).length, 1);
});

test('a host that reports as Orbiflow passes every line, on both hosts', () => {
  for (const t of HOSTS) {
    const lines = verdict(t, good(t), { build: '161e072' });
    assert.deepEqual(fails(lines), [], t.host);
    assert.ok(lines.length >= 7, t.host);
  }
});

test('each way of not reporting is named', () => {
  const t = SS;
  // the name of the page it came from
  assert.match(fails(verdict(t, { ...good(t), episodes: [ep(t, { app: 'cut', primaryAction: 'drag' })] }, { build: '161e072' })).join('\n'), /each says app orbiflow \(found cut\)/);
  // another host's name, another origin
  const other = fails(verdict(t, { ...good(t), episodes: [ep(GH, { primaryAction: 'drag' })] }, { build: '161e072' })).join('\n');
  assert.match(other, /each says host spacesheep \(found github-pages\)/);
  assert.match(other, /each says origin .*spacesheep\.app \(found https:\/\/yaroslavvb\.github\.io\)/);
  // an older build still served
  const old = fails(verdict(t, { ...good(t), state: { ...good(t).state, build: 'c9ab11c' } }, { build: '161e072' })).join('\n');
  assert.match(old, /the page shows build 161e072 \(it shows c9ab11c\)/);
  // nothing by itself
  assert.match(fails(verdict(t, { ...good(t), asked: true }, {})).join('\n'), /but only when asked/);
  assert.match(fails(verdict(t, { ...good(t), episodes: [] }, {})).join('\n'), /it posted nothing/);
  // asked for in the address, or a browser that still says it is driven: nothing is proved
  assert.equal(fails(verdict(t, { ...good(t), state: { ...good(t).state, hash: '#k=3333&skiplog=on' } }, {})).length, 1);
  assert.match(fails(verdict(t, { ...good(t), state: { ...good(t).state, webdriver: true } }, {})).join('\n'), /nothing is proved/);
  // no stroke among the episodes
  assert.match(fails(verdict(t, { ...good(t), episodes: [ep(t)] }, {})).join('\n'), /a stroke over the picture/);
  // the small file beside the page left behind by the publish, or one from before the build's stamp was in it: no old tab is told
  assert.match(fails(verdict(t, { ...good(t), beside: 'c9ab11c' }, {})).join('\n'), /left open on an older build is told of this one \(.*names build c9ab11c\)/);
  assert.match(fails(verdict(t, { ...good(t), beside: '' }, {})).join('\n'), /names no build/);
  // the page never came up
  assert.deepEqual(fails(verdict(t, { state: null, episodes: [], asked: false }, {})), [`the page never came up at ${t.url}`]);
});

test('with no build named, the build is not judged', () => {
  const lines = verdict(GH, { ...good(GH), state: { ...good(GH).state, build: 'whatever' }, beside: 'whatever', episodes: [ep(GH, { buildId: 'whatever', primaryAction: 'drag' })] }, {});
  assert.deepEqual(fails(lines), []);
  assert.ok(!lines.some((l) => /(shows|says) build/.test(l.what)));
});
