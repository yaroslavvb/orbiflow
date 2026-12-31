#!/usr/bin/env node
// bench-ios.mjs — Representative Fenchel–Nielsen benchmark runner for physical iPadOS / iOS devices
// via `xcrun devicectl` (Safari or Chrome) + ephemeral-port local LAN HTTP coordination server.
//
// Captures real `window.orbiflow.perf.summary()` (per-stage script ms, optional end-of-frame `gpuFrame=1`
// GPU ms — NEVER per-stage `gl.finish()` on Apple TBDR!, fboPasses, cones, blurPasses, tilesRebuilt)
// AND `window.orbiflow.sync.get()` (skips, handoverMs, slowFrames, clockHz, paceHz, every, by, events)
// alongside legacy rAF/draw frame-time stats.
//
// Usage:
//   node tools/perf/bench-ios.mjs [--udid m4|m1|<UDID>] [--browser safari|chrome]
//        [--suite core|jets|all|legacy] [--filter <regex>] [--with-native]
//        [--html <path> | --site <dir>] [--port 0] [--host <ip>] [--label <name>]
//        [--opt k:v,...] [--q k:v,...] [--gpu-frame] [--duration 3200]
//        [--timeout-sec 45] [--out <json>] [--list]

import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { getScenarios } from './scenarios.mjs';
import { computeSkipStats, summarizeSamples, getInPageProbeBootstrap, round2, round3 } from './probe.mjs';
import { maskIdentifier, scrubText } from './privacy.mjs';
import { extractBuildInfo } from './soj-schema.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(HERE, '../..');

// His two iPads by the chip in them: `m4` and `m1` are read off the model column of the device list of the Mac that
// runs the bench, and the id comes from that list too. No id of a device stands in this repository: it is public
// (AGENTS.md, "No private value in the repository"). An id of your own goes in as `--udid <UDID>`.
export const IPAD_ALIASES = Object.freeze({
  m4: Object.freeze({ alias: 'm4', model: 'iPad Pro (M4)', is: /\bM4\b|\biPad16,[3-6]\b/i }),
  // (the M1 iPads carry a generation in their name, not the chip)
  m1: Object.freeze({ alias: 'm1', model: 'iPad Pro (M1)',
    is: /\bM1\b|\biPad13,(?:[4-9]|1[01]|1[67])\b|\biPad Pro\b.*?(?:\b12\.9-inch\b.*?\b5th|\b11-inch\b.*?\b3rd) generation\b/i }),
});

/** The alias of a device by its model, as `xcrun devicectl` names it: 'm4', 'm1' or null. */
export function ipadAliasOf(model) {
  const s = String(model || '');
  const hit = Object.values(IPAD_ALIASES).find((k) => k.is.test(s));
  return hit ? hit.alias : null;
}

// ---- Jets + Core priority scenarios (aligned with traces.mjs & live Android/iPad suites) ----

function buildCoreScenarios(durationMs = 3200) {
  const sliderSteps = Math.max(60, Math.round(durationMs / (1000 / 60)));
  const jets = [
    {
      id: 'jets-3333-stream',
      catId: 'jets',
      category: 'Jets',
      label: '3333 Jets print, stationary stream',
      sig: '3333',
      chart: 'disc',
      print: 'jets',
      tab: 'pattern',
      dec: 0,
      hash: 'k=3333&print=jets',
      gesture: { kind: 'stream', durationMs },
    },
    {
      id: 'jets-3333-play',
      catId: 'jets',
      category: 'Jets',
      label: '3333 Jets print, Play',
      sig: '3333',
      chart: 'disc',
      print: 'jets',
      tab: 'pattern',
      dec: 0,
      hash: 'k=3333&print=jets&play=1',
      gesture: { kind: 'play', durationMs },
    },
    {
      id: 'jets-o33-play',
      catId: 'jets',
      category: 'Jets',
      label: 'o33 (handle + 2 cones) Jets print, Play',
      sig: 'o33',
      chart: 'disc',
      print: 'jets',
      tab: 'pattern',
      dec: 0,
      hash: 'k=o33&print=jets&play=1',
      gesture: { kind: 'play', durationMs },
    },
    {
      id: 'jets-2222-play',
      catId: 'jets',
      category: 'Jets',
      label: '2222 (Euclidean) Jets print, Play',
      sig: '2222',
      chart: 'flat',
      print: 'jets',
      tab: 'pattern',
      dec: 0,
      hash: 'k=2222&print=jets&play=1',
      gesture: { kind: 'play', durationMs },
    },
    {
      id: 'jets-23i-play',
      catId: 'jets',
      category: 'Jets',
      label: '23∞ (modular cusp) Jets print, Play',
      sig: '23∞',
      chart: 'disc',
      print: 'jets',
      tab: 'pattern',
      dec: 0,
      hash: 'k=23i&print=jets&play=1',
      gesture: { kind: 'play', durationMs },
    },
    {
      id: 'jets-3333-slider-len',
      catId: 'jets',
      category: 'Jets',
      label: '3333 Jets print, Length slider scrub',
      sig: '3333',
      chart: 'disc',
      print: 'jets',
      tab: 'pattern',
      dec: 1,
      hash: 'k=3333&p=01a.a23&c=2.63392_0_1&print=jets&dec=1',
      gesture: { kind: 'slider', selector: '#cards input[id^="len"]', steps: sliderSteps, intervalMs: 16.667, min: 0.9, max: 4.3, origin: 2.63392, cycles: 1.5 },
    },
    {
      id: 'jets-o33-slider-tw',
      catId: 'jets',
      category: 'Jets',
      label: 'o33 Jets print, Twist slider scrub',
      sig: 'o33',
      chart: 'disc',
      print: 'jets',
      tab: 'pattern',
      dec: 1,
      hash: 'k=o33&print=jets&dec=1',
      gesture: { kind: 'slider', selector: '#cards input[id^="tw"]', steps: sliderSteps, intervalMs: 16.667, min: -0.45, max: 0.45, origin: 0, cycles: 1.5 },
    },
  ];

  const nonJetsCore = [
    {
      id: 'weave-22222-play',
      catId: 'play',
      category: 'Play',
      label: '22222 Weave print, Play',
      sig: '22222',
      chart: 'disc',
      print: 'weave',
      tab: 'pattern',
      dec: 0,
      hash: 'k=22222&print=weave&play=1',
      gesture: { kind: 'play', durationMs },
    },
    {
      id: 'uhp-23i-chain-play',
      catId: 'play',
      category: 'Play',
      label: '23∞ (modular cusp) UHP Chainmail, Play',
      sig: '23∞',
      chart: 'uhp',
      print: 'chain',
      tab: 'pattern',
      dec: 0,
      hash: 'k=23i&chart=uhp&print=chain&play=1',
      gesture: { kind: 'play', durationMs },
    },
    {
      id: 'commas-2222-play',
      catId: 'play',
      category: 'Play',
      label: '2222 (Euclidean) Commas print, Play',
      sig: '2222',
      chart: 'flat',
      print: 'commas',
      tab: 'pattern',
      dec: 0,
      hash: 'k=2222&print=commas&play=1',
      gesture: { kind: 'play', durationMs },
    },
    {
      id: 'len-3333-short',
      catId: 'sliders',
      category: 'Sliders (dec=1)',
      label: '3333 short-cut Length slider scrub',
      sig: '3333',
      chart: 'disc',
      print: 'chain',
      tab: 'pattern',
      dec: 1,
      hash: 'k=3333&p=01a.a23&c=1.0_0_1&dec=1',
      gesture: { kind: 'slider', selector: '#cards input[id^="len"]', steps: sliderSteps, intervalMs: 16.667, min: 0.62, max: 1.65, origin: 1.0, cycles: 1.5 },
    },
    {
      id: 'twist-oo-both',
      catId: 'sliders',
      category: 'Sliders (dec=1)',
      label: 'oo (genus-2) dual-view Twist slider scrub',
      sig: 'oo',
      chart: 'disc',
      print: 'chain',
      tab: 'pattern',
      dec: 1,
      hash: 'k=oo&dec=1',
      gesture: { kind: 'slider', selector: '#cards input[id^="tw"]', steps: sliderSteps, intervalMs: 16.667, min: -0.45, max: 0.45, origin: 0, cycles: 1.5 },
    },
  ];

  return { jets, core: [...jets, ...nonJetsCore] };
}

export function buildHotspotScenarios(durationMs = 3200) {
  return [
    {
      id: 'waves-642-drag',
      catId: 'hotspots',
      category: 'Hotspots',
      label: '642 Disc · Ripples Drag',
      sig: '642',
      chart: 'disc',
      print: 'waves',
      tab: 'pattern',
      dec: 0,
      hash: 'k=642&print=waves',
      gesture: { kind: 'fling', target: 'pattern', swipes: [{ from: [0.34, 0.58], to: [0.68, 0.34], steps: 16, stepMs: 12, coastMs: 1100 }] },
    },
    {
      id: 'fields-642-drag',
      catId: 'hotspots',
      category: 'Hotspots',
      label: '642 Disc · Waves Drag',
      sig: '642',
      chart: 'disc',
      print: 'fields',
      tab: 'pattern',
      dec: 0,
      hash: 'k=642&print=fields',
      gesture: { kind: 'fling', target: 'pattern', swipes: [{ from: [0.34, 0.58], to: [0.68, 0.34], steps: 16, stepMs: 12, coastMs: 1100 }] },
    },
    {
      id: 'ghost-s432-pebbles-4x',
      catId: 'hotspots',
      category: 'Hotspots',
      label: '*432 Globe · Pebbles 4x Play',
      sig: '*432',
      chart: 'globe',
      print: 'pebbles',
      tab: 'pattern',
      dec: 0,
      hash: 'k=*432&chart=globe&print=pebbles&rate=4&play=1',
      gesture: { kind: 'play', durationMs, speed: 4 },
    },
    {
      id: 'clocks-23i-drag',
      catId: 'hotspots',
      category: 'Hotspots',
      label: '23∞ Disc · Clocks Drag',
      sig: '23∞',
      chart: 'disc',
      print: 'clocks',
      tab: 'pattern',
      dec: 0,
      hash: 'k=23i&print=clocks',
      gesture: { kind: 'fling', target: 'pattern', swipes: [{ from: [0.34, 0.58], to: [0.68, 0.34], steps: 16, stepMs: 12, coastMs: 1100 }] },
    },
    {
      id: 'voronoi-oo-drag',
      catId: 'hotspots',
      category: 'Hotspots',
      label: 'oo Genus-2 · Voronoi Drag',
      sig: 'oo',
      chart: 'disc',
      print: 'chain',
      tab: 'pattern',
      dec: 0,
      hash: 'k=oo&print=chain',
      gesture: { kind: 'fling', target: 'pattern', swipes: [{ from: [0.34, 0.58], to: [0.68, 0.34], steps: 16, stepMs: 12, coastMs: 1100 }] },
    },
    {
      id: 'projdisc-s532-jets-play',
      catId: 'hotspots',
      category: 'Hotspots',
      label: '*532 ProjDisc · Jets Play',
      sig: '*532',
      chart: 'projdisc',
      print: 'jets',
      tab: 'pattern',
      dec: 0,
      hash: 'k=*532&chart=projdisc&print=jets&play=1',
      gesture: { kind: 'play', durationMs },
    },
    {
      id: 'lambert-222-jets-play',
      catId: 'hotspots',
      category: 'Hotspots',
      label: '222 Lambert · Jets Play',
      sig: '222',
      chart: 'lambert',
      print: 'jets',
      tab: 'pattern',
      dec: 0,
      hash: 'k=222&chart=lambert&print=jets&play=1',
      gesture: { kind: 'play', durationMs },
    },
  ];
}

export function selectScenarios(opt) {
  if (opt.scenariosFile) {
    const raw = JSON.parse(fs.readFileSync(path.resolve(opt.scenariosFile), 'utf8'));
    const list = Array.isArray(raw) ? raw : (Array.isArray(raw?.scenarios) ? raw.scenarios : []);
    if (!opt.filter) return list.slice();
    const rx = new RegExp(String(opt.filter), 'i');
    return list.filter((s) => rx.test(s.id || '') || rx.test(s.label || '') || rx.test(s.category || '') || rx.test(s.sig || ''));
  }
  const { jets, core } = buildCoreScenarios(opt.durationMs);
  const hotspots = buildHotspotScenarios(opt.durationMs);
  let pool;
  if (opt.suite === 'jets') {
    pool = jets;
  } else if (opt.suite === 'core') {
    pool = core;
  } else if (opt.suite === 'hotspots') {
    pool = hotspots;
  } else if (opt.suite === 'legacy') {
    pool = getScenarios({ withNative: opt.withNative });
  } else if (opt.suite === 'all') {
    const seen = new Set(core.map((s) => s.id));
    const legacy = getScenarios({ withNative: opt.withNative }).filter((s) => !seen.has(s.id));
    pool = [...core, ...legacy];
  } else {
    throw new Error(`Invalid --suite "${opt.suite}"; expected jets, core, hotspots, all, or legacy`);
  }
  if (!opt.filter) return pool.slice();
  const rx = new RegExp(String(opt.filter), 'i');
  return pool.filter((s) => rx.test(s.id) || rx.test(s.label) || rx.test(s.category) || rx.test(s.sig));
}

function parseArgs(argv) {
  const opt = {
    udid: null,
    browser: 'safari',
    port: 0,
    host: null,
    label: '',
    filter: null,
    suite: 'core',
    scenariosFile: null,
    withNative: false,
    out: null,
    site: null,
    html: null,
    opt: '',
    q: '',
    gpuFrame: false,
    durationMs: 3200,
    timeoutSec: 20,
    compact: false,
    rawIds: false,
    list: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') { opt.help = true; continue; }
    if (!a.startsWith('--')) continue;
    const k = a.slice(2);
    if (k === 'with-native') opt.withNative = true;
    else if (k === 'gpu-frame') opt.gpuFrame = true;
    else if (k === 'compact') opt.compact = true;
    else if (k === 'raw-ids') opt.rawIds = true;
    else if (k === 'gpu-stage') {
      throw new Error('--gpu-stage (per-stage gl.finish()) is disallowed on Apple TBDR iOS/iPadOS GPUs; use --gpu-frame instead');
    } else if (k === 'list') opt.list = true;
    else if (k === 'scenarios-file' && argv[i + 1] !== undefined) opt.scenariosFile = argv[++i];
    else if (k === 'port' && argv[i + 1] !== undefined) opt.port = Number(argv[++i]);
    else if (k === 'timeout-sec' && argv[i + 1] !== undefined) opt.timeoutSec = Number(argv[++i]);
    else if (k === 'duration' && argv[i + 1] !== undefined) opt.durationMs = Math.max(500, Number(argv[++i]));
    else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) opt[k] = argv[++i];
  }
  if (opt.browser !== 'safari' && opt.browser !== 'chrome') {
    throw new Error(`Invalid --browser ${opt.browser}; expected safari or chrome`);
  }
  if (!Number.isInteger(opt.port) || opt.port < 0 || opt.port > 65535) {
    throw new Error(`Invalid --port ${opt.port}; expected 0..65535`);
  }
  return opt;
}

function printUsage() {
  console.log(
    'Usage: node tools/perf/bench-ios.mjs [options]\n\n'
    + 'Device & browser:\n'
    + '  --udid <m4|m1|UDID>       Target physical iPad/iOS device (auto-detects available iPad when omitted)\n'
    + '  --browser safari|chrome   Browser to launch via devicectl (default: safari)\n\n'
    + 'Scenarios & build:\n'
    + '  --suite jets|core|hotspots|all|legacy  Scenario suite (default: core = 7 Jets + 5 priority scenarios)\n'
    + '  --scenarios-file <json>   Load custom scenario definitions from JSON file\n'
    + '  --filter <regex>          Filter scenarios by id/label/category/sig\n'
    + '  --with-native             Include rate=native scenarios in all/legacy suites\n'
    + '  --html <path>             Serve a single built HTML file directly (overrides --site)\n'
    + '  --site <dir>              Serve built docs directory (default: docs/)\n\n'
    + 'Flags, knobs & timing:\n'
    + '  --opt <k:v,...>           Pass ?opt=... runtime optimization flags\n'
    + '  --q <k:v,...>             Pass ?q=... quality knob overrides\n'
    + '  --gpu-frame               Pass ?gpuFrame=1 end-of-frame GPU timing (never per-stage gl.finish() on TBDR)\n'
    + '  --duration <ms>           Play/stream capture duration in ms (default: 3200)\n\n'
    + 'Server & output:\n'
    + '  --port <N>                HTTP listen port (default: 0 = ephemeral)\n'
    + '  --host <ip>               Host LAN/Tailscale IP reachable from iPad\n'
    + '  --label <name>            Run label in JSON output\n'
    + '  --timeout-sec <N>         Per-scenario watchdog timeout (default: 20)\n'
    + '  --out <json>              Write structured JSON results (redacted by default)\n'
    + '  --compact                 Suppress per-scenario stdout lines and print one compact JSON summary\n'
    + '  --raw-ids                 Include raw UDID/LAN host in logs/JSON (off by default for privacy)\n'
    + '  --list                    List matched scenarios and detected devicectl devices, then exit\n',
  );
}

function detectHostIp() {
  const ifaces = os.networkInterfaces();
  const candidates = [];
  for (const [name, list] of Object.entries(ifaces)) {
    for (const info of list || []) {
      if (info.family !== 'IPv4' || info.internal) continue;
      if (info.address.startsWith('169.254.')) continue;
      const prio = /^en0$/.test(name) ? 0
        : /^en\d+$/.test(name) ? 1
        : info.address.startsWith('192.168.') || info.address.startsWith('10.') ? 2
        : info.address.startsWith('100.') ? 3 : 4;
      candidates.push({ name, address: info.address, prio });
    }
  }
  candidates.sort((a, b) => a.prio - b.prio);
  if (!candidates.length) {
    throw new Error('Could not detect LAN/Tailscale IPv4 address; pass --host <ip>');
  }
  return candidates[0].address;
}

/** Parse `xcrun devicectl list devices` output into structured entries (pure, testable). */
export function parseDevicectlDevices(out) {
  const lines = String(out || '').split(/\r?\n/);
  const dividerIdx = lines.findIndex((l) => /^-{3,}\s+-{3,}/.test(l));
  const devices = [];

  if (dividerIdx > 0) {
    const header = lines[dividerIdx - 1];
    const divider = lines[dividerIdx];
    const cols = [];
    const rx = /(-+)/g;
    let m;
    while ((m = rx.exec(divider)) !== null) {
      cols.push({ start: m.index, end: m.index + m[1].length });
    }
    const headers = cols.map((c, idx) => {
      const end = idx + 1 < cols.length ? cols[idx + 1].start : header.length;
      return header.slice(c.start, end).trim().toLowerCase();
    });

    for (let i = dividerIdx + 1; i < lines.length; i++) {
      const line = lines[i];
      if (!line.trim()) continue;
      const row = {};
      for (let c = 0; c < cols.length; c++) {
        const start = cols[c].start;
        const end = c + 1 < cols.length ? cols[c + 1].start : line.length;
        row[headers[c] || `col${c}`] = line.slice(start, end).trim();
      }
      const rawId = row.identifier || '';
      const udidMatch = /([0-9A-Fa-f]{8}-[0-9A-Fa-f]{16}|[0-9A-Fa-f]{40}|[0-9A-Fa-f-]{36})/.exec(rawId);
      const udid = udidMatch ? udidMatch[1] : rawId.replace(/\s*\(UDID\)\s*$/i, '').trim();
      if (!udid) continue;
      const name = row.name || '';
      const state = row.state || '';
      const model = row.model || '';
      const reality = row.reality || '';
      const isSimulated = /simulated/i.test(reality) || /shutdown/i.test(state);
      const isPhysical = /physical/i.test(reality) || (!isSimulated && /^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{16}$/.test(udid));
      const isAvailable = /^(available|connected)\b/i.test(state);
      const isIpad = /ipad/i.test(model) || /pad/i.test(name);
      devices.push({
        udid,
        name,
        hostname: row.hostname || '',
        state,
        model: model || 'iPadOS device',
        reality: reality || (isPhysical ? 'physical' : isSimulated ? 'simulated' : ''),
        isPhysical,
        isAvailable,
        isIpad,
        alias: isSimulated ? null : ipadAliasOf(model),
        deviceLine: line.trim(),
      });
    }
  } else {
    // Fallback regex scan if devicectl table layout changes in future Xcode versions
    for (const line of lines) {
      const m = /([0-9A-Fa-f]{8}-[0-9A-Fa-f]{16}|[0-9A-Fa-f]{40})\s+\(UDID\)/.exec(line);
      if (!m) continue;
      const udid = m[1];
      const isAvailable = /\b(available|connected)\b/i.test(line);
      const isSimulated = /\bsimulated\b/i.test(line);
      devices.push({
        udid,
        name: '',
        hostname: '',
        state: isAvailable ? 'available' : 'unavailable',
        model: (/iPad[^|]*?(?=\s{2,}|$)/.exec(line) || ['iPadOS device'])[0].trim(),
        reality: isSimulated ? 'simulated' : 'physical',
        isPhysical: !isSimulated,
        isAvailable,
        isIpad: /ipad|pad/i.test(line),
        alias: isSimulated ? null : ipadAliasOf(line),
        deviceLine: line.trim(),
      });
    }
  }

  return devices;
}

/** Probe `xcrun devicectl list devices`. */
export function listDevicectlDevices(execFn = execFileSync) {
  try {
    const out = execFn('xcrun', ['devicectl', 'list', 'devices'], {
      encoding: 'utf8',
      maxBuffer: 4 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { ok: true, error: null, devices: parseDevicectlDevices(out) };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err), devices: [] };
  }
}

export function resolveTargetDevice(udidArg, { listDevices = () => listDevicectlDevices() } = {}) {
  const probe = listDevices();
  const byUdid = new Map(probe.devices.map((d) => [d.udid.toUpperCase(), d]));

  if (udidArg) {
    const low = String(udidArg).trim().toLowerCase();
    const shortcut = Object.hasOwn(IPAD_ALIASES, low) ? IPAD_ALIASES[low] : null;
    const wantedUdid = String(udidArg).trim();
    // (two of one chip: the one that can be used, then the first listed)
    const ofChip = shortcut ? probe.devices.filter((d) => d.alias === shortcut.alias && d.isPhysical) : [];
    const found = shortcut
      ? ofChip.find((d) => d.isAvailable) || ofChip[0] || null
      : byUdid.get(wantedUdid.toUpperCase())
        || probe.devices.find((d) => d.name.toLowerCase() === low || d.udid.toLowerCase().includes(low));
    if (found) {
      return {
        udid: found.udid,
        name: found.name || '',
        model: found.model || (shortcut ? shortcut.model : 'iPadOS device'),
        state: found.state,
        isPhysical: found.isPhysical,
        isAvailable: found.isAvailable,
        alias: found.alias || (shortcut ? shortcut.alias : null),
        deviceLine: found.deviceLine,
        probeOk: probe.ok,
        probeError: probe.error,
        detectedDevices: probe.devices.filter((d) => d.isPhysical || d.alias),
      };
    }
    return {
      udid: wantedUdid,
      name: '',
      model: shortcut ? shortcut.model : 'iPadOS device',
      state: 'unknown',
      isPhysical: false,
      isAvailable: false,
      alias: shortcut ? shortcut.alias : null,
      probeOk: probe.ok,
      probeError: probe.error,
      detectedDevices: probe.devices.filter((d) => d.isPhysical || d.alias),
    };
  }

  // Auto-detect connected available physical iPads (checking both M4 and M1 first)
  if (!probe.ok) {
    throw new Error(`--udid omitted and \`xcrun devicectl list devices\` failed: ${probe.error}`);
  }
  const availablePhysical = probe.devices.filter((d) => d.isPhysical && d.isAvailable);
  const availableIpads = availablePhysical.filter((d) => d.isIpad);
  const chosen = availableIpads.find((d) => d.alias === 'm4')
    || availableIpads.find((d) => d.alias === 'm1')
    || availableIpads[0]
    || availablePhysical[0];

  if (!chosen) {
    const knownSummary = Object.values(IPAD_ALIASES).map((k) => {
      const seen = probe.devices.find((d) => d.alias === k.alias);
      return `${k.alias} (${k.model}): ${seen ? seen.state : 'not listed'}`;
    });
    const others = probe.devices
      .filter((d) => d.isPhysical && !d.alias)
      .map((d) => `${d.name || d.model} (${d.udid}): ${d.state}`);
    throw new Error(
      `No available physical iPad found via \`xcrun devicectl list devices\`.\n`
      + `  Checked known iPads: ${knownSummary.join(' | ')}`
      + (others.length ? `\n  Other physical devices: ${others.join(' | ')}` : ''),
    );
  }

  return {
    udid: chosen.udid,
    name: chosen.name,
    model: chosen.model,
    state: chosen.state,
    isPhysical: chosen.isPhysical,
    isAvailable: chosen.isAvailable,
    alias: chosen.alias,
    deviceLine: chosen.deviceLine,
    probeOk: probe.ok,
    probeError: probe.error,
    detectedDevices: probe.devices.filter((d) => d.isPhysical || d.alias),
  };
}

export function parseDevicectlLockState(out) {
  const raw = String(out || '').trim();
  if (!raw) return { checked: false, locked: false, raw: '', error: 'empty lockState output' };
  const hasLocked = /passcodeRequired\s*:\s*true/i.test(raw)
    || /"passcodeRequired"\s*:\s*true/i.test(raw)
    || /\blocked\s*:\s*true/i.test(raw)
    || /"isLocked"\s*:\s*true/i.test(raw);
  const hasUnlocked = /passcodeRequired\s*:\s*false/i.test(raw)
    || /"passcodeRequired"\s*:\s*false/i.test(raw)
    || /\blocked\s*:\s*false/i.test(raw)
    || /"isLocked"\s*:\s*false/i.test(raw);
  if (!hasLocked && !hasUnlocked) {
    return { checked: false, locked: false, raw, error: 'unrecognized lockState output' };
  }
  return { checked: true, locked: hasLocked, raw, error: null };
}

export function checkDeviceLockState(udid, execFn = execFileSync) {
  try {
    const out = execFn('xcrun', [
      'devicectl', 'device', 'info', 'lockState', '--device', udid,
    ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return parseDevicectlLockState(out);
  } catch (err) {
    return { checked: false, locked: false, raw: '', error: err && err.message ? err.message : String(err) };
  }
}

/**
 * Refuse locked, unknown, unavailable, or non-physical iOS targets before waking/launching anything.
 * Pure dependencies (`listDevices`, `checkLock`, `execFn`) may be injected for unit tests.
 */
export function assertIosDeviceReady(udidArg, deps = {}) {
  const execFn = deps.execFn || execFileSync;
  const listDevices = deps.listDevices || (() => listDevicectlDevices(execFn));
  const checkLock = deps.checkLock || ((udid) => checkDeviceLockState(udid, execFn));
  const deviceInfo = resolveTargetDevice(udidArg, { listDevices });

  if (!deviceInfo.probeOk) {
    throw new Error(`Refused iOS device run: xcrun devicectl unavailable (${deviceInfo.probeError || 'unknown error'})`);
  }
  if (deviceInfo.state === 'unknown') {
    throw new Error(`Refused unknown iOS device "${udidArg}": not listed by xcrun devicectl (refusing to act on unrecognized target)`);
  }
  if (!deviceInfo.isPhysical) {
    throw new Error(`Refused non-physical iOS target "${deviceInfo.udid}" (state=${deviceInfo.state})`);
  }
  if (!deviceInfo.isAvailable) {
    throw new Error(`Refused unavailable iOS device "${deviceInfo.name || deviceInfo.udid}" (state=${deviceInfo.state})`);
  }
  const lockInfo = checkLock(deviceInfo.udid);
  if (lockInfo.locked) {
    throw new Error(
      `Refused locked iOS device "${deviceInfo.name || deviceInfo.model}" (${deviceInfo.udid}): `
      + `passcode/lock screen active (${lockInfo.raw.replace(/\s+/g, ' ')})`,
    );
  }
  if (!lockInfo.checked) {
    throw new Error(
      `Refused iOS device "${deviceInfo.name || deviceInfo.model}" (${deviceInfo.udid}): `
      + `could not verify lock state (${lockInfo.error || 'lockState probe failed'})`,
    );
  }
  return { deviceInfo, lockInfo };
}

function launchOnDevice(udid, browser, httpUrl) {
  const bundleId = browser === 'chrome' ? 'com.google.chrome.ios' : 'com.apple.mobilesafari';
  const payloadUrl = browser === 'chrome' ? httpUrl.replace(/^http:\/\//, 'googlechrome://') : httpUrl;
  execFileSync('xcrun', [
    'devicectl', 'device', 'process', 'launch',
    '--device', udid,
    '--payload-url', payloadUrl,
    bundleId,
  ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

function summarizeSubsystems(samples, fallbackTimes) {
  const keys = ['scene', 'paint', 'collars', 'weave', 'build', 'cones', 'bands', 'gl3Mesh', 'gl3Draw', 'gl3Label'];
  const out = {};
  for (const k of keys) {
    if (samples && samples.length) {
      const s = summarizeSamples(samples.map((x) => x[k] || 0));
      out[k] = { mean: round3(s.mean), p95: round3(s.p95), max: round3(s.max) };
    } else {
      const v = fallbackTimes && k.startsWith('gl3')
        ? (fallbackTimes.gl3 ? fallbackTimes.gl3[k.slice(3, 4).toLowerCase() + k.slice(4)] || 0 : 0)
        : ((fallbackTimes && fallbackTimes[k]) || 0);
      out[k] = { mean: round3(v), p95: round3(v), max: round3(v) };
    }
  }
  return out;
}

export function detectBackend(scenario, state, discBlur, flags) {
  if (scenario.gesture && scenario.gesture.kind === 'zip') return 'zipview-webgl2';
  if (state.main === 'surface' || scenario.tab === 'surface') return 'surface-webgl2';
  if (state.print === 'jets') return 'jets-webgl2';
  if (state.print === 'fluid') return 'fluid-webgl2';
  if (state.print === 'fields') return 'fields-webgl2';
  if (state.print === 'waves' || state.print === 'ripples') {
    return (flags && flags['ripples.gl'] === false) ? '2d-canvas+gl-blur' : 'waves-webgl2';
  }
  if (state.print === 'pebbles' && (!flags || flags['pebbles.gl'] !== false)) return 'pebbles-webgl2';
  if (state.print === 'kagome' && (!flags || flags['kagome.gl'] !== false)) return 'kagome-webgl2';
  if (state.print === 'clocks') return state.chainGL ? 'clocks-webgl2' : '2d-canvas+gl-blur';
  if (state.kind === 'S') return state.chainGL ? 'sphere-webgl2' : 'sphere-2d';
  if (state.print === 'weave' && flags && flags['weave.gl']) return 'weave-webgl2';
  if (state.print === 'commas' && flags && flags['commas.gl']) return 'commas-webgl2';
  if (state.pane) return 'pane-webgl2';
  if (['weave', 'kagome', 'pebbles', 'ripples', 'waves', 'commas', 'clocks'].includes(state.print)) {
    return '2d-canvas+gl-blur';
  }
  if (state.chainGL) return 'chain-webgl2';
  if (state.kind === 'E') return '2d-canvas+gl-blur';
  if (discBlur && (discBlur.blurPasses > 0 || discBlur.blurTaps > 0)) return '2d-canvas+gl-blur';
  return '2d-canvas';
}

function mergeCsvParam(existing, extra) {
  if (!existing) return extra;
  if (!extra) return existing;
  return `${existing},${extra}`;
}

function scenarioUrl(baseUrl, runId, idx, scenario, { optStr = '', qStr = '', gpuFrame = false } = {}) {
  const params = new URLSearchParams();
  if (scenario.search) {
    const rawSearch = scenario.search.replace(/^\?/, '');
    for (const [k, v] of new URLSearchParams(rawSearch)) params.set(k, v);
  }
  if (optStr) params.set('opt', mergeCsvParam(params.get('opt'), optStr));
  if (qStr) params.set('q', mergeCsvParam(params.get('q'), qStr));
  if (gpuFrame) params.set('gpuFrame', '1');
  params.set('sc', scenario.id);
  params.set('ios_run', runId);
  params.set('idx', String(idx));
  return `${baseUrl}?${params.toString()}#${scenario.hash}`;
}

function buildIosRunnerScript(runId, scenarios, baseUrl) {
  const probeBootstrap = getInPageProbeBootstrap();
  const minimalScenarios = scenarios.map((s) => ({
    id: s.id,
    catId: s.catId,
    category: s.category,
    label: s.label,
    sig: s.sig,
    chart: s.chart,
    print: s.print,
    tab: s.tab,
    dec: s.dec,
    search: s.search || '',
    hash: s.hash,
    gesture: s.gesture,
  }));

  return `// iOS / iPadOS in-page benchmark driver (injected only when ?ios_run=<id> is present)
${probeBootstrap};
(() => {
  const RUN_ID = ${JSON.stringify(runId)};
  const BASE_URL = ${JSON.stringify(baseUrl)};
  const SCENARIOS = ${JSON.stringify(minimalScenarios)};

  const qs = new URLSearchParams(location.search);
  if (qs.get('ios_run') !== RUN_ID) return;
  const idx = Number(qs.get('idx') || '0');
  if (!Number.isInteger(idx) || idx < 0 || idx >= SCENARIOS.length) return;
  const scenario = SCENARIOS[idx];

  const pageErrors = [];
  window.addEventListener('error', (e) => {
    pageErrors.push(String((e && e.message) || e).slice(0, 200));
  });
  window.addEventListener('unhandledrejection', (e) => {
    const r = e && e.reason;
    pageErrors.push(String((r && r.message) || r || 'unhandledrejection').slice(0, 200));
  });

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function showBanner(msg) {
    let el = document.getElementById('__ios_bench_banner');
    if (!el && document.body) {
      el = document.createElement('div');
      el.id = '__ios_bench_banner';
      el.style.cssText = 'position:fixed;right:10px;bottom:10px;z-index:99999;background:rgba(15,23,42,0.88);color:#fff;font:600 12px/1.3 -apple-system,sans-serif;padding:6px 10px;border-radius:8px;pointer-events:none;box-shadow:0 2px 10px rgba(0,0,0,0.25);';
      document.body.appendChild(el);
    }
    if (el) el.textContent = msg;
  }

  async function waitSettle(sc, timeoutMs = 15000) {
    const isPlay = sc.gesture && sc.gesture.kind === 'play';
    const isStream = sc.gesture && sc.gesture.kind === 'stream';
    const t0 = performance.now();
    while (performance.now() - t0 < timeoutMs) {
      const fn = window.orbiflow;
      if (fn && fn.state && fn.latency && fn.motion) {
        const st = fn.state();
        if (isPlay) {
          if (!st.settling) return st;
        } else if (isStream) {
          if (!st.settling) return st;
        } else {
          if (!st.moving && !st.settling) return st;
        }
      }
      await sleep(50);
    }
    throw new Error('Timed out waiting for page settle on iOS');
  }

  async function waitMotionDone(timeoutMs = 4000) {
    const t0 = performance.now();
    while (performance.now() - t0 < timeoutMs) {
      if (!(window.orbiflow && window.orbiflow.state && window.orbiflow.state().moving)) return;
      await sleep(40);
    }
  }

  function makePtrEv(type, target, x, y, buttons) {
    const init = {
      bubbles: true,
      cancelable: true,
      composed: true,
      pointerId: 1,
      pointerType: 'touch',
      isPrimary: true,
      width: 24,
      height: 24,
      pressure: buttons ? 0.5 : 0,
      clientX: x,
      clientY: y,
      screenX: x,
      screenY: y,
      buttons,
      button: 0,
    };
    let ev;
    try {
      ev = new PointerEvent(type, init);
    } catch {
      ev = document.createEvent('Event');
      ev.initEvent(type, true, true);
      Object.assign(ev, init);
    }
    target.dispatchEvent(ev);
  }

  async function runSwipe(stageEl, swipe) {
    const r0 = stageEl.getBoundingClientRect();
    if (r0.top < 0 || r0.bottom > window.innerHeight) {
      stageEl.scrollIntoView({ block: 'center', inline: 'nearest' });
      await sleep(50);
    }
    const r = stageEl.getBoundingClientRect();
    if (!r || r.width < 20 || r.height < 20) {
      throw new Error('Target stage missing or zero-sized');
    }
    const x0 = r.left + r.width * swipe.from[0];
    const y0 = r.top + r.height * swipe.from[1];
    const x1 = r.left + r.width * swipe.to[0];
    const y1 = r.top + r.height * swipe.to[1];
    const steps = swipe.steps || 16;
    const stepMs = swipe.stepMs || 12;

    const ptAt = (i) => {
      const u = i / steps;
      const arc = Math.sin(Math.PI * u) * (swipe.arc ?? 14);
      return { x: Math.round(x0 + (x1 - x0) * u), y: Math.round(y0 + (y1 - y0) * u - arc) };
    };

    const hit = document.elementFromPoint(x0, y0);
    const activeTarget = (hit && stageEl.contains(hit) && hit.tagName === 'CANVAS')
      ? hit
      : (stageEl.querySelector('#c2, #c3, canvas') || stageEl);

    makePtrEv('pointerdown', activeTarget, Math.round(x0), Math.round(y0), 1);
    const t0 = performance.now();
    for (let i = 1; i <= steps; i++) {
      const pt = ptAt(i);
      makePtrEv('pointermove', activeTarget, pt.x, pt.y, 1);
      const wait = t0 + i * stepMs - performance.now();
      if (wait > 1) await sleep(wait);
    }
    makePtrEv('pointerup', activeTarget, Math.round(x1), Math.round(y1), 0);
  }

  async function prepareGesture(sc) {
    const g = sc.gesture;
    if (g.kind === 'play') {
      if (window.orbiflow && typeof window.orbiflow.goOn === 'function') {
        const playing = !!(window.orbiflow.play && window.orbiflow.play() && window.orbiflow.play().kind === 'go');
        if (!playing || g.speed) window.orbiflow.goOn(true, Infinity, g.speed || 0);
      }
      // Warm up shaders, pacer, and vsync clockHz before resetting counters
      await sleep(750);
      return;
    }
    if (g.kind === 'stream') {
      if (window.orbiflow && typeof window.orbiflow.goOn === 'function') {
        const playing = !!(window.orbiflow.play && window.orbiflow.play() && window.orbiflow.play().kind === 'go');
        if (playing) window.orbiflow.goOn(false);
      }
      await sleep(750);
      return;
    }
    await sleep(360);
  }

  async function runGesture(sc) {
    const g = sc.gesture;
    if (g.kind === 'play' || g.kind === 'stream') {
      await sleep(g.durationMs || 3200);
      return;
    }

    if (g.kind === 'fling') {
      const sel = g.target === 'surface' ? '#stage3' : '#stage2';
      const el = document.querySelector(sel);
      if (!el) throw new Error('Missing stage ' + sel);
      await sleep(60);
      for (const sw of g.swipes) {
        await runSwipe(el, sw);
        await sleep(sw.coastMs ?? 1150);
      }
      return;
    }

    if (g.kind === 'slider') {
      const el = document.querySelector(g.selector);
      if (!el) throw new Error('Missing slider ' + g.selector);
      el.scrollIntoView({ block: 'center', inline: 'nearest' });
      await sleep(40);
      const lo = Number(el.min), hi = Number(el.max);
      const minV = Math.max(lo, g.min);
      const maxV = Math.min(hi, g.max);
      const mid = 0.5 * (minV + maxV);
      const amp = 0.5 * (maxV - minV);
      const origin = Math.max(minV, Math.min(maxV, g.origin ?? mid));
      const phase0 = amp > 1e-6 ? Math.asin(Math.max(-1, Math.min(1, (origin - mid) / amp))) : 0;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      await new Promise((resolve) => {
        let i = 0;
        const t0 = performance.now();
        function step() {
          i++;
          const u = i / g.steps;
          const v = mid + amp * Math.sin(phase0 + u * g.cycles * 2 * Math.PI);
          setter.call(el, String(v));
          el.dispatchEvent(new Event('input', { bubbles: true }));
          if (i >= g.steps) {
            el.dispatchEvent(new Event('change', { bubbles: true }));
            resolve();
            return;
          }
          const delay = Math.max(0, t0 + (i + 1) * g.intervalMs - performance.now());
          setTimeout(step, delay);
        }
        setTimeout(step, 0);
      });
      await sleep(80);
      return;
    }

    if (g.kind === 'cut-join') {
      const a = document.querySelector('#feats .feat[data-key="' + g.feats[0] + '"]');
      const b = document.querySelector('#feats .feat[data-key="' + g.feats[1] + '"]');
      const cutBtn = document.getElementById('cut');
      if (!a || !b || !cutBtn) throw new Error('Missing cut controls');
      a.click();
      b.click();
      if (cutBtn.disabled) throw new Error('#cut is disabled');
      cutBtn.click();
      await waitMotionDone(g.settleTimeoutMs || 3500);
      await sleep(60);
      const joinBtn = document.querySelector('#cards .card .join');
      if (!joinBtn) throw new Error('Missing .join button');
      joinBtn.click();
      await waitMotionDone(g.settleTimeoutMs || 3500);
      return;
    }

    if (g.kind === 'zip') {
      // (one key carries Unfold and Zip it up since Mon 14 Dec 2026, and the zipper's strip has no key back: the
      //  page's own calls open the view and step it)
      if (!window.orbiflow || !window.orbiflow.zip) throw new Error('Missing orbiflow.zip');
      window.orbiflow.zip.open(0);
      if (!window.orbiflow || !window.orbiflow.zip || !window.orbiflow.zip.state().open) {
        throw new Error('Failed to open Zip view');
      }
      const fwdTarget = g.forwardSteps || 4;
      const backTarget = g.backSteps || 2;
      await new Promise((resolve) => {
        let phase = 'fwd', fwdDone = 0, backDone = 0, settledTicks = 0;
        const t0 = performance.now();
        function step() {
          const z = window.orbiflow.zip.state();
          if (performance.now() - t0 > 3400 || !z.open) { resolve(); return; }
          if (z.busy) { settledTicks = 0; requestAnimationFrame(step); return; }
          if (phase === 'fwd') {
            if (fwdDone < fwdTarget) {
              if (z.pos < z.steps) { window.orbiflow.zip.go(1); fwdDone++; requestAnimationFrame(step); return; }
            }
            phase = 'back';
          }
          if (phase === 'back') {
            if (backDone < backTarget) {
              if (z.pos > 0) { window.orbiflow.zip.go(-1); backDone++; requestAnimationFrame(step); return; }
            }
          }
          if (++settledTicks >= 2) { resolve(); return; }
          requestAnimationFrame(step);
        }
        requestAnimationFrame(step);
      });
      if (window.orbiflow && window.orbiflow.zip) window.orbiflow.zip.close();
      return;
    }

    throw new Error('Unknown gesture ' + g.kind);
  }

  function detectGpu() {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2');
      if (!gl) return '';
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      return dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    } catch {
      return '';
    }
  }

  async function main() {
    showBanner('[' + (idx + 1) + '/' + SCENARIOS.length + '] ' + scenario.id + '…');
    let body = { idx, id: scenario.id, error: null };
    try {
      await waitSettle(scenario, 15000);
      await prepareGesture(scenario);

      if (window.orbiflow.skipLog && typeof window.orbiflow.skipLog.setPaused === 'function') {
        window.orbiflow.skipLog.setPaused(true);
      }
      window.orbiflow.latency.reset();
      if (window.orbiflow.sync && typeof window.orbiflow.sync.reset === 'function') window.orbiflow.sync.reset();
      if (window.orbiflow.fidelity && typeof window.orbiflow.fidelity.reset === 'function') window.orbiflow.fidelity.reset();
      if (window.orbiflow.perf && typeof window.orbiflow.perf.reset === 'function') window.orbiflow.perf.reset();
      if (window.orbiflow.proto && window.orbiflow.proto.reset) window.orbiflow.proto.reset();
      window.__perfProbe.reset();

      const preMotion = window.orbiflow.motion.get();
      const preStageBlur = window.orbiflow.stage.blurInfo();
      const t0 = performance.now();
      await runGesture(scenario);
      const durationMs = Math.round(performance.now() - t0);
      if (scenario.gesture && scenario.gesture.kind === 'play' && window.orbiflow && typeof window.orbiflow.goOn === 'function') {
        try { window.orbiflow.goOn(false); } catch {}
      }

      const probe = window.__perfProbe.stop();
      const latency = window.orbiflow.latency.get();
      const sync = (window.orbiflow.sync && typeof window.orbiflow.sync.get === 'function') ? window.orbiflow.sync.get() : null;
      const fidelity = (window.orbiflow.fidelity && typeof window.orbiflow.fidelity.get === 'function') ? window.orbiflow.fidelity.get() : null;
      const tier = (window.orbiflow.perf && typeof window.orbiflow.perf.tier === 'function') ? window.orbiflow.perf.tier() : null;
      const perf = (window.orbiflow.perf && typeof window.orbiflow.perf.summary === 'function') ? window.orbiflow.perf.summary() : null;
      const flags = (window.orbiflow.flags && typeof window.orbiflow.flags.get === 'function') ? window.orbiflow.flags.get() : null;
      const knobs = (window.orbiflow.knobs && typeof window.orbiflow.knobs.get === 'function') ? window.orbiflow.knobs.get() : null;
      const motion = window.orbiflow.motion.get();
      const lod = window.orbiflow.motion.lod();
      const stageBlur = window.orbiflow.stage.blurInfo();
      const discBlur = window.orbiflow.motion.blurInfo();
      const state = window.orbiflow.state();
      const times = window.orbiflow.times
        ? { ...window.orbiflow.times, gl3: window.orbiflow.times.gl3 ? { ...window.orbiflow.times.gl3 } : null }
        : null;

      body = {
        idx,
        id: scenario.id,
        durationMs,
        probe,
        latency,
        sync,
        fidelity,
        tier,
        perf,
        flags,
        knobs,
        motion,
        lod,
        stageBlur,
        discBlur,
        state,
        times,
        pageErrors,
        preDraws: (preMotion.draws || 0) + (preStageBlur.draws || 0),
        preBlurred: (preMotion.blurredDraws || 0) + (preStageBlur.smears || 0),
        env: {
          userAgent: navigator.userAgent,
          dpr: window.devicePixelRatio,
          innerWidth: window.innerWidth,
          innerHeight: window.innerHeight,
          gpu: detectGpu(),
          buildId: window.__ORBIFLOW_BUILD__ || window.__FN_BUILD__ || null,
        },
      };
    } catch (err) {
      body = { idx, id: scenario.id, error: String(err && err.message ? err.message : err), pageErrors };
    }

    const res = await fetch('/api/result?run=' + encodeURIComponent(RUN_ID), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const next = await res.json();
    if (next && next.nextUrl) {
      showBanner('[' + (idx + 1) + '/' + SCENARIOS.length + '] Next…');
      location.replace(next.nextUrl);
    } else {
      showBanner('Done (' + SCENARIOS.length + '/' + SCENARIOS.length + ')');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { setTimeout(main, 30); }, { once: true });
  } else {
    setTimeout(main, 30);
  }
})();
`;
}

function summarizePerfCounts(perf, lod) {
  const c = (perf && perf.counts) || {};
  const pick = (name) => (c[name]
    ? { mean: round2(c[name].mean), p50: round2(c[name].p50), max: round2(c[name].max), sum: Math.round(c[name].sum || 0) }
    : null);
  const tilesPerf = pick('tilesRebuilt');
  const tilesRebuilt = tilesPerf || (lod
    ? {
        sum: (lod.addedTiles || 0),
        fullRebuilds: (lod.fullRebuilds || 0),
        reusedTiles: (lod.reusedTiles || 0),
        evictedTiles: (lod.evictedTiles || 0),
      }
    : null);
  return {
    fboPasses: pick('fboPasses'),
    cones: pick('cones'),
    blurPasses: pick('blurPasses'),
    tilesRebuilt,
    bands: pick('bands'),
    fluidSplats: pick('fluidSplats'),
  };
}

function pickTopStages(stages, limit = 4) {
  if (!stages) return [];
  return Object.entries(stages)
    .filter(([, v]) => v && v.mean > 0.01)
    .sort((a, b) => b[1].mean - a[1].mean)
    .slice(0, limit)
    .map(([name, v]) => `${name}=${round2(v.mean)}ms`);
}

function finalizeScenarioResult(scenario, body) {
  if (body.error) {
    return {
      id: scenario.id,
      catId: scenario.catId,
      category: scenario.category,
      label: scenario.label,
      error: body.error,
      pageErrors: body.pageErrors || [],
    };
  }
  const {
    probe, latency, sync, fidelity, tier, perf, flags, knobs,
    motion, lod, stageBlur, discBlur, state, times,
    durationMs, preDraws, preBlurred, pageErrors,
  } = body;

  const rafSummary = summarizeSamples(probe.rafDts);
  const estRafHz = rafSummary.p50 > 0 ? Math.round(1000 / rafSummary.p50) : 60;
  const hz = (sync && sync.clockHz) || motion.hz || estRafHz || 60;
  const div = (sync && sync.every) || motion.div || (motion.rate === 'native' ? 1 : Math.max(1, Math.round(hz / 60)));

  const rafQuant = computeSkipStats(probe.rafDts, hz, 1);
  const drawQuant = computeSkipStats(probe.drawDts, hz, div);
  const cbQuant = computeSkipStats(probe.cbDts, hz, scenario.gesture.kind === 'zip' ? 1 : div);
  const jsSummary = summarizeSamples(probe.jsMsList);
  const subsystems = summarizeSubsystems(probe.timesSamples, times);

  const lat = latency || {};
  const hasNewLat = lat.n > 0 && typeof lat.skips === 'number';
  const primary = hasNewLat
    ? lat
    : (drawQuant.n >= 10 ? drawQuant : (lat.n > 0 ? { ...lat, skips: drawQuant.skips, skipPct: drawQuant.skipPct } : cbQuant));

  const longtasks = probe.longtasks || [];
  const longtaskTotalMs = longtasks.reduce((s, e) => s + (e.duration || 0), 0);
  const longtaskMaxMs = longtasks.reduce((m, e) => Math.max(m, e.duration || 0), 0);

  const drawsDelta = ((motion.draws || 0) + (stageBlur.draws || 0)) - (preDraws || 0);
  const blurredDelta = ((motion.blurredDraws || 0) + (stageBlur.smears || 0)) - (preBlurred || 0);

  const perfScript = perf && perf.scriptTotalMs && perf.scriptTotalMs.n > 0 ? perf.scriptTotalMs : null;
  const perfGpu = perf && perf.gpuTotalMs && perf.gpuTotalMs.n > 0 ? perf.gpuTotalMs : null;
  const perfCounts = summarizePerfCounts(perf, lod);

  const syncCompact = sync ? {
    frames: sync.frames || 0,
    skips: sync.skips || 0,
    skipPct: sync.frames > 0 ? round2((100 * (sync.skips || 0)) / sync.frames) : 0,
    handoverMs: sync.handoverMs
      ? { usual: round2(sync.handoverMs.usual), worst: round2(sync.handoverMs.worst) }
      : null,
    slowFrames: Array.isArray(sync.slowFrames) ? sync.slowFrames : [],
    clockHz: round2(sync.clockHz || 0),
    paceHz: round2(sync.paceHz || 0),
    displayHz: round2(sync.displayHz || 0),
    drawHz: round2(sync.drawHz || 0),
    every: sync.every || 1,
    by: sync.by || '',
    ahead: !!sync.ahead,
    face: sync.mark ? sync.mark.face : '',
    events: Array.isArray(sync.events) ? sync.events : [],
  } : null;

  return {
    id: scenario.id,
    catId: scenario.catId,
    category: scenario.category,
    label: scenario.label,
    sig: state.sig || scenario.sig,
    chart: state.kind === 'E' ? 'flat' : (state.chart || scenario.chart),
    print: state.print || scenario.print,
    tab: state.main || scenario.tab,
    dec: state.dec ? 1 : 0,
    rate: motion.rate || '60hz',
    backend: detectBackend(scenario, state, discBlur, flags),
    durationMs,

    // Legacy frame-time / latency metrics (kept for backward compatibility)
    p99Fps: round2(primary.p99Fps),
    worstFps: round2(primary.worstFps),
    p95Fps: round2(primary.p95Fps),
    medianFps: round2(primary.medianFps),
    p99Ms: round2(primary.p99Ms),
    worstMs: round2(primary.worstMs),
    p95Ms: round2(primary.p95Ms),
    medianMs: round2(primary.medianMs),
    skips: syncCompact ? syncCompact.skips : (primary.skips || 0),
    skipPct: syncCompact ? syncCompact.skipPct : round2(primary.skipPct || 0),
    legacySkips: primary.skips || 0,
    skippedRefreshes: primary.skippedRefreshes ?? drawQuant.skippedRefreshes ?? 0,
    nSamples: syncCompact && syncCompact.frames ? syncCompact.frames : (primary.n || 0),

    // New in-page perf.js ruler metrics (ahead.js-accurate script + optional gpuFrame=1 GPU)
    scriptP50Ms: perfScript ? round2(perfScript.p50) : round2(jsSummary.p50),
    scriptP95Ms: perfScript ? round2(perfScript.p95) : round2(jsSummary.p95),
    scriptP99Ms: perfScript ? round2(perfScript.p99) : round2(jsSummary.p99),
    scriptMeanMs: perfScript ? round2(perfScript.mean) : round2(jsSummary.mean),
    scriptMaxMs: perfScript ? round2(perfScript.max) : round2(jsSummary.max),
    gpuP50Ms: perfGpu ? round2(perfGpu.p50) : null,
    gpuP95Ms: perfGpu ? round2(perfGpu.p95) : null,
    gpuMeanMs: perfGpu ? round2(perfGpu.mean) : null,
    gpuMaxMs: perfGpu ? round2(perfGpu.max) : null,
    perfFrames: perf ? perf.frames : 0,
    stages: perf ? perf.stages : null,
    counts: perfCounts,
    perf,

    // New vsync.js sync mark metrics
    sync: syncCompact,

    // In-page fidelity (pops, sharpness, ghosting, anomalies)
    pops: fidelity ? (fidelity.pops || 0) : null,
    popsByKind: (() => {
      const out = {};
      for (const ev of (fidelity?.events || [])) {
        const k = (ev && ev.kind) || 'unknown';
        out[k] = (out[k] || 0) + 1;
      }
      return out;
    })(),
    anomaliesByKind: (() => {
      const out = {};
      for (const a of (fidelity?.anomalies || [])) {
        const k = (a && a.kind) || 'unknown';
        out[k] = (out[k] || 0) + 1;
      }
      return out;
    })(),
    fidGrade: fidelity ? (fidelity.grade || 'sharp') : null,
    blurry: fidelity ? fidelity.grade === 'blurry' : false,
    fidPpt: fidelity && fidelity.ppt ? round3(fidelity.ppt) : null,
    worstPpt: fidelity && fidelity.worstPpt ? round3(fidelity.worstPpt) : null,
    dyeRes: fidelity ? (fidelity.dyeRes || 0) : 0,
    ghostFrames: fidelity?.ghost ? (fidelity.ghost.ghostFrames || 0) : null,
    ghostMax: fidelity?.ghost && fidelity.ghost.maxScore ? round3(fidelity.ghost.maxScore) : null,
    ghostGrade: fidelity?.ghost ? (fidelity.ghost.grade || 'none') : null,
    tier: tier && tier.tier !== undefined ? tier.tier : null,

    // Active flags & knobs
    flags,
    knobs,

    // Legacy rAF & callback timing
    rafP99Fps: round2(rafQuant.p99Fps),
    rafWorstMs: round2(rafQuant.worstMs),
    rafFrames: probe.rafCount,
    jsP50Ms: round2(jsSummary.p50),
    jsP95Ms: round2(jsSummary.p95),
    jsP99Ms: round2(jsSummary.p99),
    jsMaxMs: round2(jsSummary.max),
    longtasks: { count: longtasks.length, totalMs: round2(longtaskTotalMs), maxMs: round2(longtaskMaxMs) },

    hz: round2(hz),
    div,
    drawsDelta,
    blurredDelta,
    subsystems,
    latency: lat,
    motion,
    lod,
    stageBlur,
    discBlur,
    pageErrors: pageErrors || [],
  };
}

// ---- Main entrypoint ----

async function main() {
  const opt = parseArgs(process.argv.slice(2));
  if (opt.help) {
    printUsage();
    process.exit(0);
  }

  const scenarios = selectScenarios(opt);
  if (!scenarios.length) {
    console.error(`No scenarios matched suite=${opt.suite} filter=${opt.filter || '(none)'}`);
    process.exit(2);
  }

  if (opt.list) {
    const probe = listDevicectlDevices();
    console.log(`Suite "${opt.suite}" (${scenarios.length} scenarios):`);
    for (const s of scenarios) {
      console.log(`  ${s.id.padEnd(26)} [${s.gesture.kind.padEnd(8)}] #${s.hash}`);
    }
    console.log('\nDetected devicectl physical/known devices:');
    if (!probe.ok) {
      console.log(`  (devicectl unavailable on this host: ${probe.error})`);
    } else {
      const phys = probe.devices.filter((d) => d.isPhysical || d.alias);
      if (!phys.length) console.log('  (none)');
      for (const d of phys) {
        console.log(`  ${(d.alias || '--').padEnd(4)} ${d.udid} | ${d.state.padEnd(18)} | ${d.name} (${d.model})`);
      }
    }
    process.exit(0);
  }

  // Refuse locked, unknown, or unavailable devices before reading bundles or starting HTTP server.
  const { deviceInfo } = assertIosDeviceReady(opt.udid);

  // Resolve built HTML file (--html takes precedence over --site)
  let indexPath;
  let assetDir;
  if (opt.html) {
    indexPath = path.resolve(opt.html);
    assetDir = path.dirname(indexPath);
    if (!fs.existsSync(indexPath)) {
      throw new Error(`HTML file not found: ${indexPath}`);
    }
  } else {
    assetDir = path.resolve(opt.site || path.join(PKG_ROOT, 'docs'));
    indexPath = path.join(assetDir, 'index.html');
    if (!fs.existsSync(indexPath)) {
      throw new Error(`Built docs not found at ${assetDir}; run npm run build (or pass --html /tmp/...)`);
    }
  }

  const hostIp = opt.host || detectHostIp();
  const runId = crypto.randomBytes(4).toString('hex');
  const indexHtml = fs.readFileSync(indexPath, 'utf8');
  const htmlBuild = extractBuildInfo({ htmlText: indexHtml });
  const urlParams = { optStr: opt.opt, qStr: opt.q, gpuFrame: opt.gpuFrame };

const results = new Array(scenarios.length).fill(null);
let completedCount = 0;
let errors = 0;
let envInfo = {};
let lastActivityAt = Date.now();
let currentIdx = 0;
let currentRetries = 0;
let finishResolve;
const donePromise = new Promise((r) => { finishResolve = r; });

let actualPort = opt.port;
let baseUrl = '';
let runnerJs = '';

function resolveSwPath() {
  const candidates = [
    path.join(assetDir, 'orbiflow-coi-sw.js'),
    path.join(PKG_ROOT, 'docs', 'orbiflow-coi-sw.js'),
    path.join(PKG_ROOT, 'src', 'orbiflow-coi-sw.js'),
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

function writeOutputFile() {
  if (!opt.out) return;
  const outPath = path.resolve(opt.out);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const label = opt.label || `ipad-${deviceInfo.alias || opt.browser}`;
  const rawCmd = `node tools/perf/bench-ios.mjs ${process.argv.slice(2).join(' ')}`.trim();
  const maskedUdid = maskIdentifier(deviceInfo.alias ? `ipad-${deviceInfo.alias}-udid` : 'ipad-udid');
  const payload = {
    schema: 'orbiflow-bench-ios/v2',
    meta: {
      runner: 'bench-ios',
      label,
      buildId: envInfo.buildId || htmlBuild.buildId || null,
      browser: opt.browser,
      suite: opt.suite,
      html: opt.rawIds ? indexPath : path.basename(indexPath),
      opt: opt.opt || null,
      q: opt.q || null,
      gpuFrame: opt.gpuFrame,
      durationMs: opt.durationMs,
      host: opt.rawIds ? hostIp : '<lan-ip>',
      port: actualPort,
      udid: opt.rawIds ? deviceInfo.udid : maskedUdid,
      deviceName: opt.rawIds ? deviceInfo.name : (deviceInfo.alias ? `iPad (${deviceInfo.alias.toUpperCase()})` : 'iPad'),
      deviceAlias: deviceInfo.alias,
      model: deviceInfo.model,
      deviceState: deviceInfo.state,
      ...envInfo,
      timestamp: new Date().toISOString(),
      command: opt.rawIds ? rawCmd : scrubText(rawCmd),
    },
    scenarios: results.filter(Boolean),
  };
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2));
}

const server = http.createServer((req, res) => {
  const urlObj = new URL(req.url, `http://${hostIp}:${actualPort || 80}`);
  const pathname = urlObj.pathname;

  if (pathname === '/favicon.ico') {
    res.writeHead(204).end();
    return;
  }

  if (pathname === '/ios-runner.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(runnerJs);
    return;
  }

  if (pathname === '/orbiflow-coi-sw.js') {
    const swPath = resolveSwPath();
    if (!swPath) { res.writeHead(404).end('Not found'); return; }
    fs.readFile(swPath, (err, buf) => {
      if (err) { res.writeHead(404).end('Not found'); return; }
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(buf);
    });
    return;
  }

  if (pathname === '/api/result' && req.method === 'POST') {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        const idx = Number(body.idx);
        const sc = scenarios[idx];
        if (!sc) {
          res.writeHead(400, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: 'Invalid idx' }));
          return;
        }
        lastActivityAt = Date.now();
        if (body.env && body.env.userAgent && !envInfo.userAgent) envInfo = body.env;
        const row = finalizeScenarioResult(sc, body);
        if (!results[idx]) completedCount++;
        results[idx] = row;
        if (row.error || (row.pageErrors && row.pageErrors.length)) errors++;

        const tag = `[${String(idx + 1).padStart(2)}/${String(scenarios.length).padStart(2)}]`;
        if (!opt.compact) {
          if (row.error) {
            console.error(`${tag} ${sc.id.padEnd(24)} | ERROR: ${row.error}`);
          } else {
            const gpuCol = row.gpuP50Ms !== null ? ` gpu=${row.gpuP50Ms}/${row.gpuP95Ms}ms` : '';
            const hoCol = row.sync && row.sync.handoverMs
              ? ` ho=${row.sync.handoverMs.usual}/${row.sync.handoverMs.worst}ms`
              : '';
            const fidCol = row.pops !== null ? ` pops=${row.pops} ${row.fidGrade || 'sharp'}${row.ghostFrames ? ` ghost=${row.ghostFrames}` : ''}` : '';
            const fboCol = row.counts && row.counts.fboPasses ? ` fbo=${row.counts.fboPasses.p50}` : '';
            const topSt = pickTopStages(row.stages, 3);
            const stageStr = topSt.length ? ` [${topSt.join(' ')}]` : '';
            const errStr = row.pageErrors && row.pageErrors.length ? ` ERR=${row.pageErrors.length}` : '';
            const syncBy = row.sync ? row.sync.by : 'lat';
            console.log(
              `${tag} ${sc.id.padEnd(24)} | scr=${String(row.scriptP50Ms).padStart(5)}/${String(row.scriptP95Ms).padStart(5)}ms`
              + `${gpuCol}${hoCol} | skips=${row.skips}/${row.nSamples} (${row.skipPct.toFixed(1)}% ${syncBy})${fidCol} `
              + `hz=${row.hz}/${row.div}${fboCol} ${row.backend}${stageStr}${errStr}`,
            );
          }
        }

        const nextIdx = results.findIndex((r) => r === null);
        currentIdx = nextIdx;
        currentRetries = 0;
        writeOutputFile();

        const nextUrl = nextIdx >= 0 ? scenarioUrl(baseUrl, runId, nextIdx, scenarios[nextIdx], urlParams) : null;
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify({ ok: true, nextUrl }));
        if (nextIdx < 0) finishResolve();
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  let html = indexHtml;
  if (urlObj.searchParams.get('ios_run') === runId) {
    lastActivityAt = Date.now();
    const q = urlObj.searchParams.get('idx') || '0';
    const inject = `<script src="/ios-runner.js?run=${encodeURIComponent(runId)}&idx=${encodeURIComponent(q)}"></script>\n`;
    html = html.includes('</head>') ? html.replace('</head>', `${inject}</head>`) : `${inject}${html}`;
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(html);
});

await new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(opt.port, '0.0.0.0', resolve);
});

actualPort = server.address().port;
baseUrl = `http://${hostIp}:${actualPort}/index.html`;
runnerJs = buildIosRunnerScript(runId, scenarios, baseUrl);

const label = opt.label || `ipad-${deviceInfo.alias || opt.browser}`;
const logUdid = opt.rawIds ? deviceInfo.udid : maskIdentifier(deviceInfo.alias ? `ipad-${deviceInfo.alias}-udid` : 'ipad-udid');
const logUrl = opt.rawIds ? baseUrl : `http://<lan-ip>:${actualPort}/index.html`;
if (!opt.compact) {
  console.log(
    `iOS bench (${label}: ${deviceInfo.model}, `
    + `browser=${opt.browser}, udid=${logUdid}, suite=${opt.suite}, `
    + `url=${logUrl}, ${scenarios.length} scenarios`
    + `${opt.gpuFrame ? ', gpuFrame=1' : ''}${opt.opt ? `, opt=${opt.opt}` : ''}${opt.q ? `, q=${opt.q}` : ''})`,
  );
}

const firstUrl = scenarioUrl(baseUrl, runId, 0, scenarios[0], urlParams);
launchOnDevice(deviceInfo.udid, opt.browser, firstUrl);

const watchdog = setInterval(() => {
  const idleMs = Date.now() - lastActivityAt;
  if (idleMs < opt.timeoutSec * 1000) return;
  if (currentIdx < 0 || currentIdx >= scenarios.length) { finishResolve(); return; }
  const sc = scenarios[currentIdx];
  if (currentRetries < 2) {
    currentRetries++;
    lastActivityAt = Date.now();
    console.warn(`[watchdog] Relaunching idx=${currentIdx} (${sc.id}), attempt ${currentRetries}/2`);
    try {
      launchOnDevice(deviceInfo.udid, opt.browser, scenarioUrl(baseUrl, runId, currentIdx, sc, urlParams));
    } catch (err) {
      console.warn(`[watchdog] Relaunch failed: ${err.message}`);
    }
    return;
  }
  errors++;
  results[currentIdx] = {
    id: sc.id,
    catId: sc.catId,
    category: sc.category,
    label: sc.label,
    error: `Timeout after ${opt.timeoutSec}s (2 retries)`,
  };
  console.error(`[${String(currentIdx + 1).padStart(2)}/${String(scenarios.length).padStart(2)}] ${sc.id.padEnd(24)} | ERROR: timeout`);
  writeOutputFile();
  const nextIdx = results.findIndex((r) => r === null);
  currentIdx = nextIdx;
  currentRetries = 0;
  lastActivityAt = Date.now();
  if (nextIdx < 0) {
    finishResolve();
  } else {
    try {
      launchOnDevice(deviceInfo.udid, opt.browser, scenarioUrl(baseUrl, runId, nextIdx, scenarios[nextIdx], urlParams));
    } catch {}
  }
}, 2000);

  await donePromise;
  clearInterval(watchdog);
  writeOutputFile();
  if (opt.compact) {
    const doneRows = results.filter(Boolean);
    const totSkips = doneRows.reduce((s, r) => s + (r.skips || 0), 0);
    const totFrames = doneRows.reduce((s, r) => s + (r.nSamples || 0), 0);
    const totPops = doneRows.reduce((s, r) => s + (r.pops || 0), 0);
    const totGhosts = doneRows.reduce((s, r) => s + (r.ghostFrames || 0), 0);
    console.log(JSON.stringify({
      ok: errors === 0,
      label,
      buildId: envInfo.buildId || htmlBuild.buildId || null,
      browser: opt.browser,
      suite: opt.suite,
      cases: doneRows.length,
      zeroSkip: doneRows.filter((r) => !r.error && (r.skips || 0) === 0).length,
      skips: totSkips,
      frames: totFrames,
      skipPct: totFrames > 0 ? round2((100 * totSkips) / totFrames) : 0,
      pops: totPops,
      ghostFrames: totGhosts,
      errors,
      hotspots: doneRows
        .filter((r) => r.error || (r.skips || 0) > 0 || (r.pops || 0) > 0 || (r.ghostFrames || 0) > 0)
        .slice(0, 8)
        .map((r) => ({ id: r.id, skips: r.skips || 0, frames: r.nSamples || 0, pops: r.pops ?? 0, ghostFrames: r.ghostFrames ?? 0, fidGrade: r.fidGrade ?? null, scrP95: r.scriptP95Ms ?? null, error: r.error || null })),
      out: opt.out || null,
    }));
  } else if (opt.out) {
    console.log(`Wrote ${completedCount} scenario results to ${opt.rawIds ? path.resolve(opt.out) : opt.out}`);
  }
  server.close();
  if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
  process.exit(errors ? 1 : 0);
}

const isMain = (() => {
  try {
    return !!(process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)));
  } catch {
    return false;
  }
})();
if (isMain) {
  main().catch((err) => {
    console.error(err && err.message ? err.message : err);
    process.exit(1);
  });
}
