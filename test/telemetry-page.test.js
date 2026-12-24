// His words, Fri 11 Dec 2026: "Yes, the report Orbiflow has a page of its own, so the collector can link to it. Make
// sure that, for both SpaceSheep and regular GitHub, the telemetry is being logged."
//
// This page tells the collector that it is Orbiflow (`app: 'orbiflow'`), and the collector then writes its links
// and its replay commands to this page's own addresses. The Fenchel–Nielsen page of animated-groups-fable, which
// this page came from (frozen since that evening), reports as 'cut': code brought over from there must not bring
// that name back, which is what the second test is for. And the page reports by itself from both of its hosts.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createSkipLogger, DEFAULT_TELEMETRY_ENDPOINT } from '../src/skip-log.js';
import { playApart } from '../tools/lib/page-twin/thread.mjs';
import { pageSrc } from './support/page-src.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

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
      defaultEndpoint: DEFAULT_TELEMETRY_ENDPOINT,       // as the page gives it (page-telemetry.js)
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
  const m = /\binitTelemetry\(\{\s*app:\s*'([^']+)'/.exec(src);
  assert.ok(m, 'the page calls initTelemetry({ app: ... })');
  assert.equal(m[1], 'orbiflow');
});

// A report is made right after a picture (skip-log.js, reportSoon). Found while the telemetry's fixes were joined (24 Dec 2026): on a screen of
// 120 Hz with one picture in sixteen a beat late there is no such moment, and the page that had something to tell sent its first report and no other.
test('a page goes on reporting on a screen of 120 Hz where every beat that comes brings a late picture', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'telemetry-page-')), env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  try {
    const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
    assert.equal(build.status, 0, build.stderr);
    const BEAT = 1000 / 120, beats = (n, gaps) => Array.from({ length: n }, (_, i) => ({ act: 'rest', ms: gaps[i % gaps.length] * BEAT }));
    const tell = { act: 'run', js: 'return { reports: o.skipLog.list().map((e) => e.reason), skips: o.sync.get().skips, beatsToAPicture: o.motion.get().div }' };
    const walk = { id: 'late', device: 'laptop', person: true, address: '#k=632&print=jets', theme: 'dark',
      steps: [...beats(360, [1]), tell, ...beats(960, [...new Array(15).fill(2), 3]), tell] };
    const { lines, fell } = await playApart({ file: path.join(dir, 'index.html'), walk });
    assert.equal(fell, undefined);
    const [light, late] = lines.filter((l) => l.startsWith('  gives {')).map((l) => JSON.parse(l.slice(8)));
    assert.deepEqual([light.beatsToAPicture, late.beatsToAPicture], [2, 2], 'or nothing is tried here');
    assert.ok(late.skips >= light.skips + 20, `late pictures are skips: ${light.skips}, then ${late.skips}`);
    assert.ok(late.reports.length >= light.reports.length + 2, `what it has told after 16 seconds of them: ${late.reports}`);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
