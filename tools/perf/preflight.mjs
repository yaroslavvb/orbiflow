#!/usr/bin/env node
// preflight.mjs — Fast, strictly read-only, privacy-masked multi-device readiness probe for Orbiflow evaluations.
//
// Safety invariants (read-only):
//   - NEVER unlocks a device, sends KEYCODE_WAKEUP, launches apps, or starts an adb daemon.
//   - NEVER changes device settings or inspects browser tabs (/json/list).
//   - NEVER outputs raw ADB serials, Apple UDIDs, private hostnames, tailnet/LAN IPs, or local home paths.
//
// Usage:
//   node tools/perf/preflight.mjs [--targets mini,pixel9,ipad-m1] [--via <ssh-host>]
//        [--html <path>] [--telemetry-budget] [--text] [--json]

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAdbDevices, parseAndroidLockState } from './bench-android.mjs';
import { parseDevicectlDevices, parseDevicectlLockState } from './bench-ios.mjs';
import { resolveChromeBin } from '../lib/playwright.mjs';
import { maskIdentifier, scrubObject, scrubText } from './privacy.mjs';
import { extractBuildInfo } from './soj-schema.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../..');
const DEFAULT_TELEMETRY_API = 'https://fn-telemetry.mathornament.workers.dev';

function defaultExec(cmd, args, opts = {}) {
  return execFileSync(cmd, args, {
    encoding: 'utf8',
    timeout: opts.timeout ?? 10000,
    maxBuffer: 8 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
    ...opts,
  });
}

function runCmd(cmd, args, { sshHost = '', execFn = defaultExec, timeout = 10000 } = {}) {
  try {
    if (sshHost) {
      const shellEsc = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
      const remoteCmd = `PATH="/opt/homebrew/bin:/usr/local/bin:$PATH" ` + [cmd, ...args].map(shellEsc).join(' ');
      const stdout = execFn('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', sshHost, remoteCmd], { timeout });
      return { ok: true, stdout: String(stdout ?? ''), error: null };
    }
    const stdout = execFn(cmd, args, { timeout });
    return { ok: true, stdout: String(stdout ?? ''), error: null };
  } catch (err) {
    const stderr = err?.stderr ? String(err.stderr).trim() : '';
    const stdout = err?.stdout ? String(err.stdout).trim() : '';
    const msg = stderr || (err?.message ? String(err.message) : String(err));
    return { ok: false, stdout, error: scrubText(msg.split('\n')[0]).slice(0, 200) };
  }
}

/** Parse macOS `system_profiler SPDisplaysDataType` output for display resolutions and refresh rates. */
export function parseDisplayRefreshRates(raw) {
  const text = String(raw || '');
  const displays = [];
  const lines = text.split(/\r?\n/);
  let current = null;
  for (const line of lines) {
    const resM = /^\s*Resolution:\s*(\d+\s*x\s*\d+)(?:[^\n]*?@\s*([\d.]+)\s*Hz)?/i.exec(line);
    if (resM) {
      current = {
        resolution: resM[1].replace(/\s+/g, ''),
        hz: resM[2] && Number.isFinite(Number(resM[2])) ? Number(resM[2]) : null,
      };
      displays.push(current);
      continue;
    }
    const uiM = /^\s*UI Looks like:\s*(\d+\s*x\s*\d+)(?:[^\n]*?@\s*([\d.]+)\s*Hz)?/i.exec(line);
    if (uiM) {
      const hz = uiM[2] && Number.isFinite(Number(uiM[2])) ? Number(uiM[2]) : null;
      if (current && current.hz === null) {
        current.hz = hz;
        current.uiLooksLike = uiM[1].replace(/\s+/g, '');
      } else if (!current) {
        current = { resolution: uiM[1].replace(/\s+/g, ''), hz };
        displays.push(current);
      }
    }
  }
  const withHz = displays.filter((d) => d.hz !== null);
  const lowHz = withHz.length > 0 && withHz.every((d) => d.hz < 55);
  return {
    displays,
    lowRefreshDisplay: lowHz,
    headedNote: lowHz
      ? `Display refresh is ${withHz.map((d) => `${d.hz}Hz`).join('/')} (<55Hz); use headless Metal Chrome + stepped-cost instead of headed 60Hz runs`
      : null,
  };
}

/** Probe local macOS/desktop host readiness (CPU tier, Chrome, Safari binary, display Hz, staged build). */
export function probeLocalHost({ htmlPath = null, repoRoot = REPO_ROOT, execFn = defaultExec } = {}) {
  const cpus = os.cpus() || [];
  const cpuModel = cpus[0]?.model || '';
  const arch = os.arch();
  const isIntel = /intel/i.test(cpuModel) || (arch === 'x64' && !/apple|arm/i.test(cpuModel));

  let chromePath = null;
  try { chromePath = resolveChromeBin(); } catch {}
  const safariBin = ['/usr/bin/safaridriver', '/System/Cryptexes/App/usr/bin/safaridriver'].find((p) => fs.existsSync(p)) || null;

  let displayInfo = { displays: [], lowRefreshDisplay: false, headedNote: null };
  if (process.platform === 'darwin') {
    const dp = runCmd('system_profiler', ['SPDisplaysDataType'], { execFn, timeout: 6000 });
    if (dp.ok) displayInfo = parseDisplayRefreshRates(dp.stdout);
  }

  const targetHtml = htmlPath ? path.resolve(htmlPath) : path.join(repoRoot, 'docs', 'index.html');
  const build = extractBuildInfo({ htmlPath: targetHtml, repoRoot });
  const loadAvg = os.loadavg().map((v) => Math.round(v * 100) / 100);
  const cpuCores = cpus.length || 1;
  const highLoad = loadAvg[0] > cpuCores * 2;
  const notes = [];
  if (displayInfo.headedNote) notes.push(displayInfo.headedNote);
  if (highLoad) notes.push(`High host load (load1=${loadAvg[0]} on ${cpuCores} cores): real-time skip/GPU timing will be confounded`);
  if (!notes.length) notes.push(isIntel ? 'Intel host (advisory only)' : 'Primary Apple Silicon host');

  return scrubObject({
    target: 'local-host',
    status: chromePath ? 'ready' : 'no-chrome',
    tier: isIntel ? 'advisory' : 'primary',
    cpu: cpuModel || arch,
    cpuCores,
    loadAvg,
    hostContentious: highLoad,
    arch,
    platform: process.platform,
    chromeReady: Boolean(chromePath),
    safaridriverPresent: Boolean(safariBin),
    displays: displayInfo.displays,
    lowRefreshDisplay: displayInfo.lowRefreshDisplay,
    recommendedMode: displayInfo.lowRefreshDisplay ? 'headless-metal+stepped' : 'headed-or-headless-metal',
    note: notes.join(' | '),
    build: {
      repoCommit: build.repoCommit,
      artifactCommit: build.artifactCommit,
      buildId: build.buildId,
      htmlSha256Short: build.htmlSha256 ? build.htmlSha256.slice(0, 12) : null,
      htmlExists: fs.existsSync(targetHtml),
    },
  });
}

export function parseAndroidForeground(windowOut = '', displayOut = '') {
  const win = String(windowOut || '');
  const disp = String(displayOut || '');
  const focusMatch = /mCurrentFocus=Window\{[^}]*\s+([^\s/}]+)\/([^\s}]+)\}/.exec(win)
    || /mFocusedApp=ActivityRecord\{[^}]*\s+([^\s/}]+)\/([^\s}]+)\}/.exec(win);
  const foregroundPackage = focusMatch ? focusMatch[1] : null;
  const dispMatch = /Display State=([A-Z_]+)/.exec(disp);
  const displayState = dispMatch ? dispMatch[1] : null;
  return {
    foregroundPackage,
    chromeInFront: foregroundPackage === 'com.android.chrome',
    displayState,
    displayOn: displayState ? displayState === 'ON' : null,
  };
}

/** A target's short name as a pattern for adb's own strings: 'pixel9' finds 'model:Pixel_9_Pro_XL' and not a Pixel 10;
 *  null for 'android', which is any phone. */
export function targetPattern(hint) {
  const parts = /^android$/i.test(hint || '') ? null : String(hint || '').match(/[a-z]+|[0-9]+/gi);
  return parts ? new RegExp(`${parts.join('[_\\s-]*')}(?![0-9])`, 'i') : null;
}

/** The shell line that names adb: on the PATH, else where Android's SDK puts it. A command over ssh and a launchd job get
 *  a bare PATH, so a host with the phone on its USB used to answer "adb binary not found". */
export const FIND_ADB = 'command -v adb || for d in "$ANDROID_HOME" "$ANDROID_SDK_ROOT" "$HOME/Library/Android/sdk" "$HOME/Android/Sdk"; '
  + 'do if [ -n "$d" ] && [ -x "$d/platform-tools/adb" ]; then echo "$d/platform-tools/adb"; break; fi; done';

/**
 * Pure classifier for read-only Android preflight output.
 * Distinguishes: no-adb, server-down, absent, other-device-only, offline, unauthorized, locked, unverified-lock, ready.
 * Never returns raw device serials.
 */
export function classifyAndroidPreflight({
  adbFound = true,
  daemonRunning = true,
  devicesOut = '',
  mdnsOut = '',
  targetHint = '',
  lockBySerial = {},
  fgBySerial = {},
} = {}) {
  if (!adbFound) {
    return { target: targetHint || 'android', status: 'no-adb', devices: [], note: 'adb binary not found on host' };
  }
  if (!daemonRunning) {
    return { target: targetHint || 'android', status: 'server-down', devices: [], note: 'adb server not running (read-only preflight does not start it)' };
  }

  const parsed = parseAdbDevices(devicesOut);
  const mdnsLines = String(mdnsOut || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/^List of discovered mdns services/i.test(l));

  const hintRx = targetPattern(targetHint);

  const maskedDevices = parsed.map((d, idx) => {
    const modelMatch = /model:([^\s]+)/.exec(d.raw);
    const productMatch = /product:([^\s]+)/.exec(d.raw);
    const model = modelMatch ? modelMatch[1].replace(/_/g, ' ') : '';
    const product = productMatch ? productMatch[1] : '';
    const matchesHint = !hintRx || hintRx.test(model) || hintRx.test(product) || hintRx.test(d.raw);
    const lock = lockBySerial[d.serial] || null;
    const fg = fgBySerial[d.serial] || null;
    let status = d.state;
    if (d.state === 'device') {
      if (lock?.locked) status = 'locked';
      else if (fg?.displayOn === false) status = 'asleep';
      else if (lock?.checked) status = 'ready';
      else status = 'unverified-lock';
    }
    return {
      maskedId: maskIdentifier(`adb-device-${idx + 1}`),
      model: model || 'Android device',
      product: product || null,
      adbState: d.state,
      matchesTarget: matchesHint,
      lockState: lock ? (lock.locked ? 'locked' : (lock.checked ? 'unlocked' : 'unknown')) : 'unchecked',
      displayState: fg?.displayState ?? null,
      foregroundPackage: fg?.foregroundPackage ?? null,
      chromeInFront: fg ? fg.chromeInFront : null,
      status,
    };
  });

  const matching = maskedDevices.filter((d) => d.matchesTarget);
  if (matching.length > 0) {
    const best = matching.find((d) => d.status === 'ready') || matching[0];
    const fgHint = best.foregroundPackage && !best.chromeInFront
      ? ` (foreground is ${best.foregroundPackage}, not Chrome)`
      : (best.chromeInFront ? ' (Chrome in front)' : '');
    return {
      target: targetHint || 'android',
      status: best.status,
      chromeInFront: best.chromeInFront,
      foregroundPackage: best.foregroundPackage,
      devices: maskedDevices,
      mdnsCount: mdnsLines.length,
      note: best.status === 'ready'
        ? `Unlocked Android device ready (${best.model})${fgHint}`
        : `Android device ${best.model} is ${best.status}${fgHint}`,
    };
  }

  if (maskedDevices.length > 0 || mdnsLines.length > 0) {
    return {
      target: targetHint || 'android',
      status: 'other-device-only',
      devices: maskedDevices,
      mdnsCount: mdnsLines.length,
      note: `Target "${targetHint || 'android'}" not attached; ${maskedDevices.length} other ADB device(s) and ${mdnsLines.length} mDNS service(s) left untouched`,
    };
  }

  return {
    target: targetHint || 'android',
    status: 'absent',
    devices: [],
    mdnsCount: 0,
    note: 'No Android devices attached or advertised via mDNS',
  };
}

/** Read-only Android probe (local or over SSH). Never starts adb, never wakes/unlocks, never lists tabs. */
export function probeAndroidTarget({ sshHost = '', targetHint = 'pixel9', execFn = defaultExec } = {}) {
  const which = runCmd('sh', ['-c', FIND_ADB], { sshHost, execFn, timeout: 6000 });
  if (!which.ok || !which.stdout.trim()) {
    return classifyAndroidPreflight({ adbFound: false, targetHint });
  }
  const adbBin = which.stdout.trim().split('\n')[0];
  const pgrep = runCmd('pgrep', ['-x', 'adb'], { sshHost, execFn, timeout: 5000 });
  if (!pgrep.ok || !pgrep.stdout.trim()) {
    return classifyAndroidPreflight({ adbFound: true, daemonRunning: false, targetHint });
  }
  const devRes = runCmd(adbBin, ['devices', '-l'], { sshHost, execFn, timeout: 8000 });
  const mdnsRes = runCmd(adbBin, ['mdns', 'services'], { sshHost, execFn, timeout: 6000 });
  const parsed = parseAdbDevices(devRes.stdout);
  const lockBySerial = {};
  const fgBySerial = {};
  const hintRx = targetPattern(targetHint);

  for (const d of parsed) {
    if (d.state !== 'device') continue;
    const matches = !hintRx || hintRx.test(d.raw);
    if (!matches) continue; // Do not even touch unrelated Android devices!
    const trust = runCmd(adbBin, ['-s', d.serial, 'shell', 'dumpsys trust'], { sshHost, execFn, timeout: 6000 });
    const win = runCmd(adbBin, ['-s', d.serial, 'shell', 'dumpsys window policy'], { sshHost, execFn, timeout: 6000 });
    lockBySerial[d.serial] = parseAndroidLockState(trust.stdout, win.stdout);
    const disp = runCmd(adbBin, ['-s', d.serial, 'shell', 'dumpsys display | grep -m1 "Display State="'], { sshHost, execFn, timeout: 5000 });
    const focus = runCmd(adbBin, ['-s', d.serial, 'shell', 'dumpsys window | grep -E "mCurrentFocus|mFocusedApp" | head -n 4'], { sshHost, execFn, timeout: 5000 });
    fgBySerial[d.serial] = parseAndroidForeground(focus.stdout, disp.stdout);
  }

  return scrubObject({
    via: sshHost ? 'ssh' : 'local',
    ...classifyAndroidPreflight({
      adbFound: true,
      daemonRunning: true,
      devicesOut: devRes.stdout,
      mdnsOut: mdnsRes.ok ? mdnsRes.stdout : '',
      targetHint,
      lockBySerial,
      fgBySerial,
    }),
  });
}

/** Parse `xcrun devicectl device info displays` for display backlight / sleep state. */
export function parseDevicectlDisplayActive(raw) {
  const s = String(raw || '').trim();
  if (!s) return { checked: false, active: null };
  if (/backlight(?:On|Active|Enabled)?\s*[:=]\s*false|isAsleep\s*[:=]\s*true|screenOn\s*[:=]\s*false/i.test(s)) {
    return { checked: true, active: false };
  }
  if (/backlight(?:On|Active|Enabled)?\s*[:=]\s*true|isAsleep\s*[:=]\s*false|screenOn\s*[:=]\s*true|\b\d{3,4}\s*x\s*\d{3,4}\b/i.test(s)) {
    return { checked: true, active: true };
  }
  return { checked: false, active: null };
}

/**
 * Pure classifier for read-only iOS/iPad `devicectl` preflight output.
 * Never returns raw UDIDs, personal device names, or `.local` hostnames.
 */
export function classifyIosPreflight({
  devicectlOk = true,
  devicesOut = '',
  targetAlias = 'm1',
  lockInfo = null,
  displayInfo = null,
  detailText = '',
} = {}) {
  if (!devicectlOk) {
    return { target: `ipad-${targetAlias}`, status: 'no-devicectl', devices: [], note: 'xcrun devicectl unavailable on host' };
  }
  const parsed = parseDevicectlDevices(devicesOut).filter((d) => d.isPhysical);
  const masked = parsed.map((d, idx) => ({
    maskedId: maskIdentifier(d.alias ? `ipad-${d.alias}-udid` : `ios-udid-${idx + 1}`),
    alias: d.alias,
    model: d.model,
    state: d.state,
    available: d.isAvailable,
  }));

  const wanted = String(targetAlias || '').replace(/^ipad-/i, '').toLowerCase();
  const match = parsed.find((d) => d.alias === wanted && d.isAvailable)
    || parsed.find((d) => d.alias === wanted)
    || (!wanted ? (parsed.find((d) => d.isIpad && d.isAvailable) || parsed[0]) : null);

  if (!match) {
    return {
      target: `ipad-${wanted || 'any'}`,
      status: 'absent',
      devices: masked,
      note: `iPad (${wanted || 'any'}) not listed in devicectl`,
    };
  }
  if (!match.isAvailable) {
    return {
      target: `ipad-${wanted || match.alias || 'any'}`,
      status: 'unavailable',
      model: match.model,
      state: match.state,
      devices: masked,
      note: `${match.model} is ${match.state}`,
    };
  }

  const transport = /wired|usb/i.test(detailText) ? 'usb'
    : /localNetwork|wifi|wireless/i.test(detailText) ? 'wifi'
    : 'unknown';

  let status = 'unverified-lock';
  if (lockInfo?.locked) status = 'locked';
  else if (displayInfo?.checked && displayInfo.active === false) status = 'asleep';
  else if (lockInfo?.checked) status = 'ready';

  const runnerHint = transport === 'wifi'
    ? 'Wi-Fi (localNetwork): use bench-ios.mjs (safaridriver --ios-udid typically needs USB)'
    : transport === 'usb'
      ? 'USB connected: both bench-safari.mjs --ios-udid and bench-ios.mjs supported'
      : 'Transport unknown: verify USB vs Wi-Fi before choosing safaridriver vs bench-ios';

  return {
    target: `ipad-${wanted || match.alias || 'any'}`,
    status,
    alias: match.alias,
    model: match.model,
    state: match.state,
    transport,
    lockState: lockInfo ? (lockInfo.locked ? 'locked' : (lockInfo.checked ? 'unlocked' : 'unknown')) : 'unchecked',
    displayActive: displayInfo?.checked ? displayInfo.active : null,
    recommendedRunner: transport === 'usb' ? 'bench-safari --ios-udid | bench-ios' : 'bench-ios',
    note: status === 'ready' ? `${match.model} unlocked & ready · ${runnerHint}` : `${match.model} is ${status}`,
    devices: masked,
  };
}

/** Read-only iOS/iPad probe (local or over SSH). Never wakes/unlocks, never launches Safari, never prints raw UDIDs. */
export function probeIosTarget({ sshHost = '', targetAlias = 'm1', execFn = defaultExec } = {}) {
  const listRes = runCmd('xcrun', ['devicectl', 'list', 'devices'], { sshHost, execFn, timeout: 10000 });
  if (!listRes.ok) {
    return scrubObject({ via: sshHost ? 'ssh' : 'local', ...classifyIosPreflight({ devicectlOk: false, targetAlias }) });
  }
  const parsed = parseDevicectlDevices(listRes.stdout).filter((d) => d.isPhysical);
  const wanted = String(targetAlias || '').replace(/^ipad-/i, '').toLowerCase();
  const match = parsed.find((d) => d.alias === wanted && d.isAvailable) || parsed.find((d) => d.alias === wanted);

  let lockInfo = null;
  let displayInfo = null;
  let detailText = '';
  if (match && match.isAvailable) {
    const lockRes = runCmd('xcrun', ['devicectl', 'device', 'info', 'lockState', '--device', match.udid], { sshHost, execFn, timeout: 8000 });
    if (lockRes.ok) lockInfo = parseDevicectlLockState(lockRes.stdout);
    const dispRes = runCmd('xcrun', ['devicectl', 'device', 'info', 'displays', '--device', match.udid], { sshHost, execFn, timeout: 8000 });
    if (dispRes.ok) displayInfo = parseDevicectlDisplayActive(dispRes.stdout);
    const detRes = runCmd('xcrun', ['devicectl', 'device', 'info', 'details', '--device', match.udid], { sshHost, execFn, timeout: 8000 });
    if (detRes.ok) detailText = detRes.stdout;
  }

  return scrubObject({
    via: sshHost ? 'ssh' : 'local',
    ...classifyIosPreflight({
      devicectlOk: true,
      devicesOut: listRes.stdout,
      targetAlias: wanted,
      lockInfo,
      displayInfo,
      detailText,
    }),
  });
}

/** Optional lightweight telemetry daily-read-budget probe (only called when --telemetry-budget is passed). */
export async function probeTelemetryBudget({ api = DEFAULT_TELEMETRY_API, fetchFn = globalThis.fetch, timeoutMs = 3500 } = {}) {
  if (typeof fetchFn !== 'function') return { ok: false, error: 'fetch unavailable' };
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
  try {
    const res = await fetchFn(`${String(api).replace(/\/+$/, '')}/api/usage`, ctl ? { signal: ctl.signal } : undefined);
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const j = await res.json();
    return {
      ok: true,
      rowsRead: j.rowsRead ?? j.reads ?? null,
      limit: j.limit ?? j.dailyLimit ?? 5000000,
      pct: j.pct ?? (j.rowsRead && j.limit ? Math.round((1000 * j.rowsRead) / j.limit) / 10 : null),
    };
  } catch (err) {
    return { ok: false, error: String(err?.message || err).slice(0, 120) };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Run full multi-target preflight and return compact masked JSON. */
export async function runPreflight({
  targets = ['mini', 'pixel9', 'ipad-m1'],
  sshHost = '',
  htmlPath = null,
  telemetryBudget = false,
  execFn = defaultExec,
  fetchFn = globalThis.fetch,
} = {}) {
  const results = {};
  for (const rawTarget of targets) {
    const t = String(rawTarget || '').trim().toLowerCase();
    if (!t) continue;
    if (t === 'mini' || t === 'local' || t === 'desktop' || t === 'm5') {
      results[t] = probeLocalHost({ htmlPath, execFn });
    } else if (/^pixel|^android/.test(t)) {
      results[t] = probeAndroidTarget({ sshHost, targetHint: t, execFn });
    } else if (/^ipad|^m1$|^m4$|^ios/.test(t)) {
      const alias = t.replace(/^ipad-?/, '') || 'm1';
      results[t] = probeIosTarget({ sshHost, targetAlias: alias, execFn });
    }
  }
  const out = {
    schema: 'orbiflow-preflight/v1',
    timestamp: new Date().toISOString(),
    targets: results,
  };
  if (telemetryBudget) {
    out.telemetryBudget = await probeTelemetryBudget({ fetchFn });
  }
  return scrubObject(out);
}

export function formatPreflightText(report) {
  const lines = [`Preflight (${report.timestamp}):`];
  for (const [name, info] of Object.entries(report.targets || {})) {
    const extra = info.build?.buildId ? ` build=${info.build.buildId}` : '';
    const transport = info.transport ? ` via=${info.transport}` : '';
    lines.push(`  ${name.padEnd(10)} ${String(info.status || 'unknown').padEnd(18)}${transport}${extra} | ${info.note || ''}`);
  }
  if (report.telemetryBudget) {
    const tb = report.telemetryBudget;
    lines.push(`  telemetry  ${tb.ok ? `${tb.pct ?? '?'}% daily budget (${tb.rowsRead ?? '?'}/${tb.limit ?? '?'})` : `error: ${tb.error}`}`);
  }
  return lines.join('\n');
}

function parseCli(argv) {
  const opt = {
    targets: ['mini', 'pixel9', 'ipad-m1'],
    sshHost: '',
    htmlPath: null,
    telemetryBudget: false,
    text: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') opt.help = true;
    else if (a === '--telemetry-budget') opt.telemetryBudget = true;
    else if (a === '--text') opt.text = true;
    else if (a === '--json') opt.text = false;
    else if (a === '--targets' && argv[i + 1]) opt.targets = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    else if ((a === '--via' || a === '--ssh-host') && argv[i + 1]) opt.sshHost = argv[++i];
    else if (a === '--html' && argv[i + 1]) opt.htmlPath = argv[++i];
    else throw new Error(`Unknown option: ${a}`);
  }
  return opt;
}

const isMain = (() => {
  try {
    return !!(process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)));
  } catch {
    return false;
  }
})();
if (isMain) {
  const opt = parseCli(process.argv.slice(2));
  if (opt.help) {
    console.log(
      'Usage: node tools/perf/preflight.mjs [--targets mini,pixel9,ipad-m1] [--via <ssh-host>]\n'
      + '       [--html <path>] [--telemetry-budget] [--text | --json]',
    );
    process.exit(0);
  }
  const rep = await runPreflight(opt);
  console.log(opt.text ? formatPreflightText(rep) : JSON.stringify(rep, null, 2));
}
