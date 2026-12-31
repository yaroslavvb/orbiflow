import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  assertCleanForPublish,
  buildPrivateNeedles,
  formatLeakSummary,
  maskIdentifier,
  scanFilesForLeaks,
  scanTextForLeaks,
  scrubObject,
  scrubText,
} from '../tools/perf/privacy.mjs';
import {
  SOJ_EVAL_SCHEMA,
  aggregateSuite,
  detectRunnerFormat,
  effectiveDeviceStatus,
  extractBuildInfo,
  formatCompactDigest,
  normalizeToSojEval,
  summarizeSojEval,
} from '../tools/perf/soj-schema.mjs';
import {
  FIND_ADB,
  classifyAndroidPreflight,
  classifyIosPreflight,
  parseAndroidForeground,
  parseDevicectlDisplayActive,
  parseDisplayRefreshRates,
  probeAndroidTarget,
  formatPreflightText,
  runPreflight,
} from '../tools/perf/preflight.mjs';
import {
  extractPrevEditionSummary,
  parseTelemetryMarkdown,
  renderStateOfJerkHtml,
  runRenderCli,
} from '../tools/perf/soj-report.mjs';
import { resolveTraces, CORE_TRACE_IDS } from '../tools/perf/traces.mjs';
import { parseCli as parseFleetCli, selectScenarios as selectFleetScenarios } from '../tools/perf/eval-fleet.mjs';
import { detectBackend as detectIosBackend, selectScenarios as selectIosScenarios } from '../tools/perf/bench-ios.mjs';
import { DEFAULT_SAFARI_SESSION_TIMEOUT_MS, buildSafariCompactSummary } from '../tools/perf/bench-safari.mjs';
import { buildLedgerRecordsFromIngest } from '../tools/perf/run.mjs';

// Construct synthetic sensitive shapes dynamically so this public test file contains zero literal matches.
const FAKE_UDID = ['0000', '8103', '-', '0'.repeat(15), 'E'].join('');
const FAKE_TAILNET_HOST = ['labbox', '.', 'tail', '0a1b2c', '.ts.net'].join('');
const FAKE_TAILNET_IP = ['100', '101', '2', '3'].join('.');
const FAKE_LAN_IP = ['192', '168', '1', '42'].join('.');
const FAKE_HOME = ['/', 'Users', '/', 'tester123'].join('');
const FAKE_SERIAL = ['SER', '998877665544'].join('');
const FAKE_EMAIL = ['person', '@', 'example.org'].join('');
const FAKE_PERSONAL_DEV = ['Y', '-', 'Pad (2)'].join('');
const FAKE_MBP = ['m5', '-', 'mbp'].join('');

test('privacy.mjs detects all sensitive shapes and private-config needles without printing values', () => {
  const sample = [
    'Clean line: 127.0.0.1 localhost Chrome 158.0.8127.108 spacesheep.dev/@yaroslavvb/the-state-of-jerk',
    `UDID: ${FAKE_UDID}`,
    `Tailnet: http://${FAKE_TAILNET_HOST} and ${FAKE_TAILNET_IP}`,
    `LAN: http://${FAKE_LAN_IP}:8801`,
    `Local host: my-tablet.local`,
    `Path: ${FAKE_HOME}/git/orbiflow`,
    `Cmd: adb -s ${FAKE_SERIAL} shell`,
    `Mail: ${FAKE_EMAIL}`,
    `Names: ${FAKE_PERSONAL_DEV} and ${FAKE_MBP}`,
    `Safe cmd: adb -s <pixel9-serial> shell && --udid m1 --udid m4`,
  ].join('\n');

  const needles = buildPrivateNeedles({
    privateConfig: {
      hosts: { box: 'secret-host-name' },
      devices: { p9: { adbSerial: FAKE_SERIAL }, ipad: { udid: FAKE_UDID } },
      refuse: ['internal-codename-[0-9]+'],
    },
    home: FAKE_HOME,
    includePrivateConfigFile: false,
  });

  const res = scanTextForLeaks(`${sample}\nsecret-host-name internal-codename-7`, { needles });
  assert.equal(res.ok, false);
  const kinds = new Set(res.hits.map((h) => h.kind));
  for (const expected of [
    'apple-udid',
    'tailnet-host',
    'tailnet-ip',
    'private-lan-ip',
    'mdns-local-host',
    'user-home-path',
    'cli-device-id',
    'email',
    'personal-device-name',
    'private-config',
  ]) {
    assert.ok(kinds.has(expected), `expected leak kind "${expected}" in ${[...kinds].join(', ')}`);
  }

  // Safe line 1 and line 10 must produce zero hits
  assert.equal(res.hits.some((h) => h.line === 1 || h.line === 10), false);

  // Neither hits nor formatted summary nor assertCleanForPublish error may ever include raw secret text
  const summary = formatLeakSummary(res.hits, 20);
  let thrownMsg = '';
  try {
    assertCleanForPublish(sample, { label: 'test.html', needles });
  } catch (err) {
    assert.equal(err.code, 'ORBIFLOW_PRIVACY_LEAK');
    thrownMsg = err.message;
  }
  assert.ok(thrownMsg.startsWith('Refused publish/write:'));
  for (const secret of [FAKE_UDID, FAKE_TAILNET_HOST, FAKE_TAILNET_IP, FAKE_LAN_IP, FAKE_HOME, FAKE_SERIAL, FAKE_EMAIL, 'secret-host-name']) {
    assert.ok(!JSON.stringify(res.hits).includes(secret), 'hits leaked secret');
    assert.ok(!summary.includes(secret), 'summary leaked secret');
    assert.ok(!thrownMsg.includes(secret), 'error message leaked secret');
  }
});

test('privacy.mjs scrubText and scrubObject redact secrets so scrubbed output passes assertCleanForPublish', () => {
  const dirtyObj = {
    serial: FAKE_SERIAL,
    udid: FAKE_UDID,
    clientIp: FAKE_LAN_IP,
    host: FAKE_TAILNET_HOST,
    meta: {
      html: `${FAKE_HOME}/git/orbiflow/docs/index.html`,
      command: `node tools/perf/bench-android.mjs --serial ${FAKE_SERIAL} --host ${FAKE_LAN_IP}`,
      note: `Measured ${FAKE_PERSONAL_DEV} on ${FAKE_MBP} (${FAKE_EMAIL})`,
    },
  };
  const clean = scrubObject(dirtyObj, { privateConfig: {}, home: FAKE_HOME, includePrivateConfigFile: false });
  assert.equal(clean.serial, undefined);
  assert.equal(clean.udid, undefined);
  assert.equal(clean.clientIp, undefined);
  assert.equal(clean.host, '<redacted-host>');
  assert.equal(maskIdentifier('ipad m1 udid'), '<ipad-m1-udid>');

  const serialized = JSON.stringify(clean, null, 2);
  const check = assertCleanForPublish(serialized, { privateConfig: {}, home: FAKE_HOME, includePrivateConfigFile: false });
  assert.equal(check.ok, true);
  assert.ok(!scrubText(`url=http://${FAKE_TAILNET_IP}:8080`, { includePrivateConfigFile: false }).includes(FAKE_TAILNET_IP));
});

test('soj-schema.mjs extracts buildId and normalizes all runner formats into scrubbed orbiflow-soj-eval/v1', () => {
  const b = extractBuildInfo({ htmlText: '<script>window.__ORBIFLOW_BUILD__="c0b1dc2";</script>' });
  assert.equal(b.buildId, 'c0b1dc2');
  assert.equal(b.htmlSha256.length, 64);

  const fleetRaw = {
    schema: 'orbiflow-eval-fleet/v2',
    buildId: 'c0b1dc2',
    deviceLabel: 'Apple M4 Chrome',
    browser: 'Chrome',
    suite: 'baseline',
    blankRaf: { hz: 59.99, lag: { p50: 0.9, p95: 2.1, max: 2.2 } },
    totals: { cases: 1 },
    results: [{
      id: 'jets-3333-play',
      suite: 'baseline',
      label: '3333 Disc · Play',
      hash: 'k=3333&print=jets',
      skips: 2,
      frames: 180,
      skipPct: 1.11,
      pops: 1,
      popsByKind: { 'lod-switch': 1 },
      fidGrade: 'sharp',
      fidPpt: 0.95,
      ghostFrames: 0,
      ghostMax: 0.02,
      ghostGrade: 'none',
      hoP50: 1.4,
      hoMax: 18.2,
      jsP50Ms: 0.4,
      jsP95Ms: 0.9,
      jsMaxMs: 2.1,
      errorCount: 0,
      errors: [],
    }],
  };
  const steppedRaw = {
    schema: 'orbiflow-stepped-cost/v1',
    meta: { buildId: 'c0b1dc2', traceSpec: 'core', frames: 180 },
    runs: [],
    summaries: [{
      id: 'jets-3333-play',
      label: '3333 Jets Play',
      frames: 180,
      scriptP50: 0.12,
      scriptP95: 0.25,
      scriptMax: 1.1,
      gpuP50: 7.4,
      gpuP95: 10.2,
      errs: 0,
    }],
  };
  const androidRaw = {
    meta: { runner: 'bench-android', label: 'pixel9', serial: FAKE_SERIAL, command: `adb -s ${FAKE_SERIAL}` },
    scenarios: [{ id: 'disc-3333-chain-fling', label: '3333 Chain', nSamples: 150, skips: 0, skipPct: 0, p99Fps: 60, jsP50Ms: 2.1, jsP95Ms: 4.0, jsMaxMs: 6.2 }],
  };
  const iosRaw = {
    schema: 'orbiflow-bench-ios/v2',
    meta: { runner: 'bench-ios', browser: 'safari', suite: 'core', udid: FAKE_UDID, host: FAKE_LAN_IP, buildId: 'c0b1dc2' },
    scenarios: [{
      id: 'jets-3333-play',
      label: '3333 Jets Play',
      nSamples: 192,
      skips: 0,
      skipPct: 0,
      pops: 0,
      fidGrade: 'sharp',
      ghostFrames: 0,
      scriptP50Ms: 1.1,
      scriptP95Ms: 2.2,
      sync: { frames: 192, skips: 0, skipPct: 0, handoverMs: { usual: 1.2, worst: 2.8 } },
    }],
  };
  const syncRaw = { ok: true, what: 'play', panelHz: 120, frames: 600, compared: 590, skips: 6, late: 4, lost: 2 };

  assert.equal(detectRunnerFormat(fleetRaw), 'eval-fleet');
  assert.equal(detectRunnerFormat(steppedRaw), 'stepped-cost');
  assert.equal(detectRunnerFormat(androidRaw), 'bench-android');
  assert.equal(detectRunnerFormat(iosRaw), 'bench-ios');
  assert.equal(detectRunnerFormat(syncRaw), 'sync-android');

  // Merge eval-fleet + stepped-cost for mini; ensure stepped (skips: null) does not inflate zeroSkip or dilute skipPct
  const miniDoc = normalizeToSojEval([fleetRaw, steppedRaw], {
    device: { id: 'mini', label: 'Apple M4 Mini', platform: 'macOS', confounded: true, caveat: '25 Hz virtual display' },
    build: b,
    privacyOpts: { includePrivateConfigFile: false },
  });
  assert.equal(miniDoc.schema, SOJ_EVAL_SCHEMA);
  assert.equal(effectiveDeviceStatus(miniDoc), 'ok');
  const sum = summarizeSojEval(miniDoc);
  assert.equal(sum.totals.cases, 2);
  assert.equal(sum.totals.skipMeasuredCases, 1);
  assert.equal(sum.totals.zeroSkip, 0);
  assert.equal(sum.totals.skips, 2);
  assert.equal(sum.totals.frames, 180);
  assert.equal(sum.totals.maxGpuP95Ms, 10.2);

  // Android + iOS normalize without leaking raw serial/UDID/LAN IP
  const p9Doc = normalizeToSojEval([syncRaw, androidRaw], {
    device: { id: 'pixel9', label: 'Pixel 9 Pro XL' },
    privacyOpts: { includePrivateConfigFile: false },
  });
  assertCleanForPublish(JSON.stringify(p9Doc), { includePrivateConfigFile: false });

  const ipadDoc = normalizeToSojEval(iosRaw, {
    device: { id: 'ipad-m1', label: 'M1 iPad Pro' },
    privacyOpts: { includePrivateConfigFile: false },
  });
  assertCleanForPublish(JSON.stringify(ipadDoc), { includePrivateConfigFile: false });
  assert.equal(ipadDoc.scenarios[0].fidGrade, 'sharp');
  assert.equal(ipadDoc.scenarios[0].pops, 0);

  // Offline device status recognized at top level too
  const offlineDoc = { schema: SOJ_EVAL_SCHEMA, status: 'offline', device: { id: 'pixel9', label: 'Pixel 9 Pro XL' }, scenarios: [] };
  assert.equal(effectiveDeviceStatus(offlineDoc), 'offline');

  const digest = formatCompactDigest([miniDoc, ipadDoc, offlineDoc]);
  assert.match(digest, /Apple M4 Mini/);
  assert.match(digest, /0\/1/);
  assert.match(digest, /offline/);
  assert.ok(digest.length < 1500, 'digest should stay compact');
});

test('preflight.mjs uses the paid target and never divides counts from different periods', async () => {
  const probe = async data => {
    const report = await runPreflight({ targets: [], telemetryBudget: true, fetchFn: async url => {
      assert.ok(url.endsWith('/api/usage'));
      return Response.json(data);
    } });
    return [report.telemetryBudget, formatPreflightText(report)];
  };
  const paid = { plan: 'paid', limitsMonthly: { rowsRead: 25_000_000_000 },
    limits: { rowsReadDaily: 833_333_333 }, today: { rowsRead: 2_500_000 }, pct: { rowsRead: 0.3 } };
  const [current, text] = await probe(paid);
  assert.deepEqual(current, { ok: true, plan: 'paid', rowsRead: 2_500_000, limit: 833_333_333,
    monthlyLimit: 25_000_000_000, period: 'daily', pct: 0.3 });
  assert.match(text, /paid · 0\.3% of daily target \(2,500,000 of 833,333,333 reads\) · 25,000,000,000 reads per month/);
  const [, monthly] = await probe({ ...paid, today: null, month: { rowsRead: 2_500_000_000 } });
  assert.match(monthly, /paid · 10% of monthly allowance/);
  assert.doesNotMatch(monthly, /daily/);
  assert.equal((await probe({ ...paid, today: { rowsRead: 0 } }))[0].pct, 0);
  assert.equal((await probe({ reads: 15, dailyLimit: 10 }))[0].pct, 150);
  assert.equal((await probe({ pct: { rowsRead: 0 } }))[0].pct, 0);
  for (const data of [{}, { plan: 'paid', today: paid.today, limitsMonthly: paid.limitsMonthly },
    { month: { rowsRead: 2500 }, limits: paid.limits }, { rowsRead: false, limit: 500 }]) {
    const [unknown, line] = await probe(data);
    assert.equal(unknown.pct, null);
    assert.equal(unknown.limit, null);
    assert.match(line, /read usage unknown/);
    assert.doesNotMatch(line, /\[object Object\]|\b5000000\b/);
  }
});

test('preflight.mjs classifies display Hz, all Android states, and iPad transport/display states with full masking', () => {
  const disp25 = parseDisplayRefreshRates(
    'Displays:\n  Resolution: 1920 x 1200 (WUXGA)\n  UI Looks like: 1920 x 1200 @ 25.00Hz\n',
  );
  assert.equal(disp25.lowRefreshDisplay, true);
  assert.equal(disp25.displays[0].hz, 25);

  const disp60 = parseDisplayRefreshRates('Resolution: 2560 x 1440\nUI Looks like: 2560 x 1440 @ 60.00Hz\n');
  assert.equal(disp60.lowRefreshDisplay, false);

  assert.equal(classifyAndroidPreflight({ adbFound: false, targetHint: 'pixel9' }).status, 'no-adb');
  assert.equal(classifyAndroidPreflight({ adbFound: true, daemonRunning: false, targetHint: 'pixel9' }).status, 'server-down');
  assert.equal(classifyAndroidPreflight({ adbFound: true, daemonRunning: true, devicesOut: 'List of devices attached\n', targetHint: 'pixel9' }).status, 'absent');

  const otherOnly = classifyAndroidPreflight({
    adbFound: true,
    daemonRunning: true,
    devicesOut: `List of devices attached\n${FAKE_SERIAL} device product:mustang model:Pixel_10_Pro_XL\n`,
    mdnsOut: 'adb-12345 _adb-tls-connect._tcp 192.0.2.5:39999\n',
    targetHint: 'pixel9',
  });
  assert.equal(otherOnly.status, 'other-device-only');
  assert.ok(!JSON.stringify(otherOnly).includes(FAKE_SERIAL), 'raw serial must never appear in preflight');

  // probeAndroidTarget must NOT run dumpsys on an unrelated Android device
  const calls = [];
  const probed = probeAndroidTarget({
    targetHint: 'pixel9',
    execFn: (cmd, args) => {
      calls.push([cmd, ...args].join(' '));
      if (cmd === 'sh') return '/opt/homebrew/bin/adb\n';
      if (cmd === 'pgrep') return '1313\n';
      if (args[0] === 'devices') return `List of devices attached\n${FAKE_SERIAL} device product:mustang model:Pixel_10_Pro_XL\n`;
      if (args[0] === 'mdns') return '';
      throw new Error(`unexpected call: ${cmd} ${args.join(' ')}`);
    },
  });
  assert.equal(probed.status, 'other-device-only');
  assert.ok(!calls.some((c) => c.includes('dumpsys')), 'must not touch unrelated device');
  assert.ok(!calls.some((c) => c.includes('start-server')), 'must never start adb daemon');

  // Android foreground package + display state parser
  const fgSettings = parseAndroidForeground('mCurrentFocus=Window{abc u0 com.android.settings/.SubSettings}', 'Display State=ON');
  assert.equal(fgSettings.foregroundPackage, 'com.android.settings');
  assert.equal(fgSettings.chromeInFront, false);
  assert.equal(fgSettings.displayOn, true);
  const fgChrome = parseAndroidForeground('mCurrentFocus=Window{abc u0 com.android.chrome/com.google.android.apps.chrome.Main}', 'Display State=OFF');
  assert.equal(fgChrome.chromeInFront, true);
  assert.equal(fgChrome.displayOn, false);

  // iOS preflight & display active parser
  assert.equal(parseDevicectlDisplayActive('backlightActive: false').active, false);
  assert.equal(parseDevicectlDisplayActive('2732 x 2048 landscapeLeft').active, true);
  const devTable = [
    'Name      Hostname          Identifier                            State                Model',
    '-------   ---------------   -----------------------------------   ------------------   --------------------------------------------------',
    `${'Pad'.padEnd(10)}${'pad.local'.padEnd(18)}${`${FAKE_UDID} (UDID)`.padEnd(38)}${'available (paired)'.padEnd(21)}iPad Pro (12.9-inch) (5th generation) (iPad13,11)`,
  ].join('\n');
  const iosWifi = classifyIosPreflight({
    devicesOut: devTable,
    targetAlias: 'm1',
    lockInfo: { checked: true, locked: false },
    displayInfo: { checked: true, active: true },
    detailText: 'transportType: localNetwork',
  });
  assert.equal(iosWifi.status, 'ready');
  assert.equal(iosWifi.transport, 'wifi');
  assert.equal(iosWifi.recommendedRunner, 'bench-ios');
  assert.ok(!JSON.stringify(iosWifi).includes(FAKE_UDID), 'raw UDID must never appear in preflight');
  assert.ok(!JSON.stringify(iosWifi).includes('pad.local'), '.local hostname must never appear in preflight');

  const iosAsleep = classifyIosPreflight({
    devicesOut: devTable,
    targetAlias: 'm1',
    lockInfo: { checked: true, locked: false },
    displayInfo: { checked: true, active: false },
  });
  assert.equal(iosAsleep.status, 'asleep');
});

test('preflight.mjs finds adb where the SDK keeps it, here and over ssh, and knows each phone by its short name', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'orbiflow-adb-'));
  try {
    // (a PATH with a shell and no adb, as a command over ssh has it; never the host's own, which may hold a real adb)
    const bin = path.join(home, 'bin');
    fs.mkdirSync(bin);
    fs.symlinkSync('/bin/sh', path.join(bin, 'sh'));
    const put = (dir) => {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'adb'), '#!/bin/sh\n', { mode: 0o755 });
      return path.join(dir, 'adb');
    };
    const find = (line, env = {}) => execFileSync('/bin/sh', ['-c', line], { encoding: 'utf8', env: { HOME: home, PATH: bin, ...env } }).trim();

    assert.equal(find(FIND_ADB), '', 'no adb anywhere');
    // one place after another is added, each ahead of those before it
    const env = {};
    for (const [dir, name] of [['Android/Sdk'], ['Library/Android/sdk'], ['root sdk', 'ANDROID_SDK_ROOT'], ['home sdk', 'ANDROID_HOME']]) {
      const adb = put(path.join(home, dir, 'platform-tools'));
      if (name) env[name] = path.join(home, dir);
      assert.equal(find(FIND_ADB, env), adb, dir);
    }
    const onPath = put(path.join(home, 'on path'));
    assert.equal(find(FIND_ADB, { ...env, PATH: `${path.dirname(onPath)}:${bin}` }), onPath, 'the PATH comes first');

    // each short name against each phone, over ssh: the lookup runs in a shell, every other command is answered here
    const phones = { pixel9: 'product:komodo model:Pixel_9_Pro_XL device:komodo', pixel10: 'product:mustang model:Pixel_10_Pro_XL device:mustang' };
    const names = { pixel9: 'pixel9', 'pixel-9': 'pixel9', pixel_9_pro_xl: 'pixel9', pixel10: 'pixel10', 'pixel 10': 'pixel10', pixel1: null, android: 'any' };
    for (const [name, is] of Object.entries(names)) {
      for (const [phone, row] of Object.entries(phones)) {
        const asked = [];
        const got = probeAndroidTarget({
          sshHost: 'a-host',
          targetHint: name,
          execFn: (cmd, args) => {
            assert.equal(cmd, 'ssh');
            const line = args.at(-1).replace(/^PATH="[^"]*" /, '');
            if (line.includes('command -v adb')) return find(line);
            asked.push(line);
            if (line.startsWith("'pgrep'")) return '1313\n';
            assert.ok(line.startsWith(`'${path.join(home, 'Library/Android/sdk/platform-tools/adb')}' `), line);
            if (line.endsWith("'devices' '-l'")) return `List of devices attached\n${FAKE_SERIAL} device ${row}\n`;
            if (line.includes('dumpsys trust')) return 'deviceLocked=0\n';
            if (line.includes('dumpsys window policy')) return 'showing=false\n';
            if (line.includes('Display State')) return 'Display State=ON\n';
            return '';
          },
        });
        const mine = is === 'any' || is === phone;
        assert.equal(got.status, mine ? 'ready' : 'other-device-only', `${name} with ${phone} attached`);
        assert.equal(asked.some((l) => l.includes('dumpsys')), mine, `${name}: another phone is left alone`);
        assert.ok(!JSON.stringify(got).includes(FAKE_SERIAL));
      }
    }
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('soj-report.mjs renders publication-ready HTML and enforces mandatory privacy gate', () => {
  const ipadDoc = {
    schema: SOJ_EVAL_SCHEMA,
    device: { id: 'ipad-m1', label: 'M1 iPad Pro', platform: 'iPadOS 18.5', browser: 'Safari 18.5', confounded: false, caveat: '' },
    build: { repoCommit: '084865d', artifactCommit: 'edbca65', buildId: 'c0b1dc2' },
    suites: { 'safari-core': { runner: 'bench-ios', browser: 'Safari', cases: 1, zeroSkip: 1, skips: 0, frames: 192, skipPct: 0, pops: 0, sharp: 1, soft: 0, blurry: 0, errors: 0 } },
    scenarios: [{ id: 'jets-3333-play', suite: 'safari-core', label: '3333 Play', frames: 192, skips: 0, skipPct: 0, pops: 0, fidGrade: 'sharp', ghostFrames: 0, hoP50Ms: 1.2, hoMaxMs: 2.5, jsP50Ms: 1.0, jsP95Ms: 2.0, jsMaxMs: 3.0, errors: [] }],
  };
  const pixelOffline = {
    schema: SOJ_EVAL_SCHEMA,
    status: 'offline',
    device: { id: 'pixel9', label: 'Pixel 9 Pro XL', platform: 'Android', browser: 'Chrome', confounded: true, caveat: 'Offline during eval run.' },
    build: { buildId: 'c0b1dc2' },
    suites: {},
    scenarios: [],
    notes: ['Device offline at run time.'],
  };
  const meta = {
    edition: 6,
    dateLabel: 'Dec 12, 2026',
    milestonesSinceEd5: [{ commit: 'c0b1dc2', title: 'Predicated Sphere Charts', summary: 'projdisc and lambert' }],
    historicalEvolution: [{ group: 'M1 iPad Pro · Safari', bars: [{ label: 'Ed.5', pct: 0.78, tone: 'hist' }, { label: 'Ed.6', pct: 0.17, tone: 'now' }] }],
    fixQueue: [{ priority: 'P0-1', tag: 'Waves', title: 'Fix waves drag', impact: '9.33% skips', action: 'Wire shutter blur' }],
  };

  const rendered = renderStateOfJerkHtml({
    edition: 6,
    devices: [ipadDoc, pixelOffline],
    notes: meta,
    privacyOpts: { includePrivateConfigFile: false },
  });
  assert.equal(rendered.edition, 6);
  assert.equal(rendered.buildId, 'c0b1dc2');
  assert.match(rendered.html, /Cross-Device Skip-Rate Evolution/);
  assert.match(rendered.html, /OFFLINE AT RUN TIME/);
  assert.match(rendered.html, /Prioritized Fix Queue/);
  assert.match(rendered.html, /<nav class="toc"/);
  assert.match(rendered.html, /<script id="report-data" type="application\/json">/);
  // Live Pixel 9 doc expands cleanly into SurfaceFlinger + CDP tables with Ed. 5 deltas
  const pixelLive = {
    schema: SOJ_EVAL_SCHEMA,
    device: { id: 'pixel9', label: 'Pixel 9 Pro XL', platform: 'Android 17', browser: 'Chrome 158', confounded: false, caveat: '' },
    build: { buildId: 'c0b1dc2' },
    suites: {
      'sync-android': { runner: 'sync-android', browser: 'Chrome', cases: 1, zeroSkip: 0, skips: 2, frames: 600, skipPct: 0.33, pops: 0, errors: 0 },
      'sync-android-real-input': { runner: 'sync-android', browser: 'Chrome', cases: 1, zeroSkip: 0, skips: 2, frames: 600, skipPct: 0.33, pops: 0, errors: 0 },
      'bench-android': { runner: 'bench-android', browser: 'Chrome', cases: 1, zeroSkip: 1, skips: 0, frames: 180, skipPct: 0, pops: 0, errors: 0 },
    },
    scenarios: [
      { id: 'play', suite: 'sync-android', label: '22222 Play', frames: 600, skips: 2, skipPct: 0.33, sfHeld: 0, sfLost: 0, pops: 0, ghostFrames: 0, errors: [] },
      { id: 'disc-3333-chain-fling', suite: 'bench-android', label: '3333 Chain', frames: 180, skips: 0, skipPct: 0, p99Fps: 60, jsP50Ms: 2.1, jsP95Ms: 4.0, errors: [] },
    ],
  };
  const liveRendered = renderStateOfJerkHtml({
    edition: 6,
    devices: [ipadDoc, pixelLive],
    notes: {
      ...meta,
      ed5Baselines: { pixel9: { syncAndroid: { cases: { play: { skipPct: 0.88 } } }, benchAndroid: { cases: { 'disc-3333-chain-fling': { skipPct: 18.22 } } } } },
    },
    privacyOpts: { includePrivateConfigFile: false },
  });
  assert.match(liveRendered.html, /SurfaceFlinger-Verified Runs/);
  assert.match(liveRendered.html, /CDP Benchmark Runs/);
  assert.match(liveRendered.html, /Real-Input SF \(1\)/);
  assert.match(liveRendered.html, /60\.0 fps/);
  assert.match(liveRendered.html, /Ed\.5 0\.88%/);
  assert.match(liveRendered.html, /Ed\.5 18\.22%/);
  // Embedded #report-data preserves p99Fps on CDP rows
  const cdpRow = liveRendered.reportData.rows.find((r) => r.id === 'disc-3333-chain-fling');
  assert.equal(cdpRow.cells.pixel9.p99Fps, 60);

  // Dynamic stepped copy computes max CPU script p95 & trace count and conditions contention clause on confounded
  const miniClean = {
    schema: SOJ_EVAL_SCHEMA,
    device: { id: 'mini', label: 'Apple M4 Mac mini', platform: 'macOS', browser: 'Chrome', confounded: false, caveat: '' },
    build: { buildId: 'c0b1dc2' },
    suites: { 'stepped-core': { runner: 'stepped-cost', browser: 'Chrome', cases: 2, errors: 0, frames: 360 } },
    scenarios: [
      { id: 't1', suite: 'stepped-core', label: 'T1', frames: 180, skips: null, skipPct: null, jsP50Ms: 0.4, jsP95Ms: 2.35, jsMaxMs: 3.1, gpuP50Ms: 4.0, gpuP95Ms: 6.0, worstMs: 8.0, errors: [] },
      { id: 't2', suite: 'stepped-core', label: 'T2', frames: 180, skips: null, skipPct: null, jsP50Ms: 0.2, jsP95Ms: 1.10, jsMaxMs: 2.0, gpuP50Ms: 3.0, gpuP95Ms: 5.0, worstMs: 6.0, errors: [] },
    ],
  };
  const steppedCleanHtml = renderStateOfJerkHtml({ edition: 7, devices: [miniClean], privacyOpts: { includePrivateConfigFile: false } }).html;
  assert.match(steppedCleanHtml, /CPU script p95 stays ≤ 2\.35 ms across all 2 trace\(s\)\./);
  assert.doesNotMatch(steppedCleanHtml, /contended host capture/);
  const steppedConfoundedHtml = renderStateOfJerkHtml({
    edition: 7,
    devices: [{ ...miniClean, device: { ...miniClean.device, confounded: true } }],
    privacyOpts: { includePrivateConfigFile: false },
  }).html;
  assert.match(steppedConfoundedHtml, /contended host capture/);
  // Ensure extracted previous edition round-trips cleanly
  const prev = extractPrevEditionSummary(rendered.html);
  assert.equal(prev.edition, 6);
  assert.equal(prev.commit, 'c0b1dc2');

  // Telemetry markdown parser works without network
  const parsedMd = parseTelemetryMarkdown('# Telemetry\n- Total: 100 ops\n| Device | Skips |\n|---|---:|\n| iPad | 5 |\n');
  assert.equal(parsedMd.bullets.length, 1);
  assert.equal(parsedMd.tables.length, 1);
  assert.equal(parsedMd.tables[0].rows[0][0], 'iPad');

  // Privacy gate refuses writing when a raw secret is present in custom title (not auto-scrubbed before gate check? Wait: verify leak gate catches raw file too!)
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'soj-test-'));
  try {
    const leakyPath = path.join(tmpDir, 'leaky.html');
    fs.writeFileSync(leakyPath, `<p>Oops ${FAKE_UDID} and ${FAKE_LAN_IP}</p>`);
    const scan = scanFilesForLeaks([leakyPath], { includePrivateConfigFile: false });
    assert.equal(scan.ok, false);
    assert.equal(scan.hits.length, 2);

    // Passing a secret directly in --title must be refused by assertCleanForPublish before creating output file
    const devPath = path.join(tmpDir, 'dev.json');
    const outPath = path.join(tmpDir, 'out.html');
    fs.writeFileSync(devPath, JSON.stringify(ipadDoc));
    assert.throws(
      () => runRenderCli(['--device', devPath, '--title', `Leak ${FAKE_UDID}`, '--out', outPath]),
      (err) => err && err.code === 'ORBIFLOW_PRIVACY_LEAK',
    );
    assert.equal(fs.existsSync(outPath), false, 'leaky HTML must never be written to disk');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('upgraded runners expose core traces, --suite soj, bench-ios waves/hotspots, safari timeout, and run.mjs ingest', () => {
  // traces.mjs core group matches 20 canonical traces
  const core = resolveTraces('core');
  assert.equal(core.length, CORE_TRACE_IDS.length);
  assert.equal(core.length, 20);

  // eval-fleet.mjs --suite soj selects baseline+telemetry+sharpness without overnight/long runs
  const sojCli = parseFleetCli(['--suite', 'soj', '--compact']);
  assert.equal(sojCli.compact, true);
  assert.equal(sojCli.blockTelemetry, true);
  const sojScenarios = selectFleetScenarios(sojCli);
  assert.ok(sojScenarios.length >= 55 && sojScenarios.every((s) => s.suite !== 'overnight' && !s.long));
  const noOvCli = parseFleetCli(['--suite', 'baseline,telemetry,sharpness', '--no-overnight']);
  assert.equal(selectFleetScenarios(noOvCli).length, sojScenarios.length);

  // bench-ios.mjs waves/pebbles/clocks backend detection + hotspots suite + uhp-23i-chain-play print=chain fix
  assert.equal(detectIosBackend({ gesture: { kind: 'fling' } }, { print: 'waves' }, null, {}), 'waves-webgl2');
  assert.equal(detectIosBackend({ gesture: { kind: 'fling' } }, { print: 'fields' }, null, {}), 'fields-webgl2');
  assert.equal(detectIosBackend({ gesture: { kind: 'fling' } }, { print: 'pebbles' }, null, {}), 'pebbles-webgl2');
  assert.equal(detectIosBackend({ gesture: { kind: 'fling' } }, { print: 'clocks', chainGL: true }, null, {}), 'clocks-webgl2');
  const iosCore = selectIosScenarios({ suite: 'core', durationMs: 3200 });
  const uhpChain = iosCore.find((s) => s.id === 'uhp-23i-chain-play');
  assert.ok(uhpChain && uhpChain.hash.includes('print=chain'), 'uhp-23i-chain-play must pass print=chain');
  const iosHot = selectIosScenarios({ suite: 'hotspots', durationMs: 3200 });
  assert.equal(iosHot.length, 7);
  assert.ok(iosHot.some((s) => s.id === 'waves-642-drag'));
  assert.ok(iosHot.some((s) => s.id === 'fields-642-drag'));
  assert.ok(iosHot.some((s) => s.id === 'projdisc-s532-jets-play'));

  // bench-safari.mjs timeout constant and compact summary builder
  assert.ok(DEFAULT_SAFARI_SESSION_TIMEOUT_MS >= 5000);
  const safCompact = buildSafariCompactSummary({
    ok: true,
    errorCount: 0,
    meta: { buildId: 'c0b1dc2', browser: 'Safari', mode: 'stepped' },
    summaries: [{ id: 'jets-3333-play', frames: 180, skips: 0, skipPct: 0, pops: 0, ghostFrames: 0, scriptP95: 0.5, gpuP95: 4.2, totP95: 4.7, errorCount: 0 }],
  }, '/tmp/out.json');
  assert.equal(safCompact.ok, true);
  assert.equal(safCompact.buildId, 'c0b1dc2');
  assert.equal(safCompact.cases, 1);

  // run.mjs ingests orbiflow-soj-eval/v1, eval-fleet/v2, bench-desktop, bench-android
  const stamp = { timestamp: '2026-12-13T00:00:00Z', label: 'test', commit: 'c0b1dc2', branch: 'main', dirty: false, machine: {}, flags: {}, knobs: {}, notes: null };
  const sojRecs = buildLedgerRecordsFromIngest({
    schema: SOJ_EVAL_SCHEMA,
    build: { buildId: 'c0b1dc2' },
    device: { label: 'M1 iPad' },
    scenarios: [{ id: 'jets-3333-play', frames: 192, skips: 0, skipPct: 0, jsP50Ms: 1.2, jsP95Ms: 2.1 }],
  }, stamp);
  assert.equal(sojRecs.length, 1);
  assert.equal(sojRecs[0].source, 'soj');
  assert.equal(sojRecs[0].script.p50, 1.2);

  const fleetRecs = buildLedgerRecordsFromIngest({
    schema: 'orbiflow-eval-fleet/v2',
    buildId: 'c0b1dc2',
    deviceLabel: 'M4 Mini',
    results: [{ id: 'jets-3333-play', frames: 180, skips: 1, skipPct: 0.56, jsP50Ms: 0.4, jsP95Ms: 0.8 }],
  }, stamp);
  assert.equal(fleetRecs.length, 1);
  assert.equal(fleetRecs[0].source, 'eval-fleet');
});
