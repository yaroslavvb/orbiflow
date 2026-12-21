// His words, Fri 11 Dec 2026: "Yes, the report Orbiflow has a page of its own, so the collector can link to it. Make
// sure that, for both SpaceSheep and regular GitHub, the telemetry is being logged."
//
// This page tells the collector that it is Orbiflow (`app: 'orbiflow'`), and the collector then writes its links
// and its replay commands to this page's own addresses. The Fenchel–Nielsen page of animated-groups-fable, which
// this page came from (frozen since that evening), reports as 'cut': code brought over from there must not bring
// that name back, which is what the second test is for. And the page reports by itself from both of its hosts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSkipLogger, DEFAULT_TELEMETRY_ENDPOINT } from '../src/skip-log.js';
import { pageSrc } from './support/page-src.js';

function makeMemoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
  };
}

// Orbiflow's two hosts: GitHub Pages, and the origin its Spacesheep space serves the page from.
const HOSTS = [
  ['yaroslavvb.github.io', 'github-pages'],
  ['371a9822-e127-4920-b38b-4e5628a3b803.spacesheep.app', 'spacesheep'],
];

test('an episode sent from either host says that it is Orbiflow\'s', () => {
  for (const [hostname, host] of HOSTS) {
    const sent = [];
    let clock = 1000;
    let syncState = { skips: 0, fps: 60, clockHz: 60, by: 'handover', handoverMs: 0.7, slowFrames: 0, events: [] };
    const logger = createSkipLogger({
      storage: makeMemoryStorage(),
      now: () => clock,
      defaultEndpoint: DEFAULT_TELEMETRY_ENDPOINT,       // as the page gives it (page-fidelity.js, initTelemetry)
      hostname,
      protocol: 'https:',
      origin: `https://${hostname}`,
      webdriver: false,
      search: '',
      hash: '',
      flushDelayMs: 0,
      attachLifecycle: false,
      getSync: () => syncState,
      getView: () => ({ sig: '3333', kind: 'H', print: 'jets', chart: 'disc', zoom: 1, tier: 0, playing: false, url: '#k=3333&print=jets' }),
      getDeviceClass: () => 'tablet',
      getGpuRenderer: () => 'GPU',
      send: (ep, body) => sent.push({ ep, body: JSON.parse(body) }),
    });
    // (nobody asked for it in the address: the page reports by itself on its own hosts)
    assert.equal(logger.getEndpoint(), DEFAULT_TELEMETRY_ENDPOINT, hostname);
    assert.equal(logger.getHost(), host, hostname);

    logger.onViewChange('init');
    clock += 500;
    logger.recordAction('drag');
    clock += 600;
    syncState = { ...syncState, skips: 3, fps: 57, handoverMs: 14, slowFrames: 2, events: [{ cause: 'handover', handoverMs: 12 }, { cause: 'clock', handoverMs: 14 }, { cause: 'handover', handoverMs: 8 }] };
    const r = logger.flush('manual');
    assert.ok(r, hostname);
    assert.deepEqual([r.app, r.host, r.origin], ['orbiflow', host, `https://${hostname}`], hostname);
    assert.equal(sent.length, 1, hostname);
    assert.equal(sent[0].ep, DEFAULT_TELEMETRY_ENDPOINT, hostname);
    const flat = JSON.stringify(sent[0].body);
    assert.ok(flat.includes('"app":"orbiflow"') && !flat.includes('"app":"cut"'), hostname);
    logger.close();
  }
});

test('the page starts its telemetry as Orbiflow, and not as the page it came from', () => {
  const src = pageSrc();
  const m = /pageFidelity\.initTelemetry\(\{\s*app:\s*'([^']+)'/.exec(src);
  assert.ok(m, 'page.js calls pageFidelity.initTelemetry({ app: ... })');
  assert.equal(m[1], 'orbiflow');
});
