// privacy.mjs — Shared privacy leak scanner and output scrubber for Orbiflow evaluation & State-of-Jerk tools.
//
// Detects Apple hardware UDIDs, ADB/device serials, tailnet/LAN/mDNS hosts and IPs, local home paths,
// emails, raw CLI device flags, and entries from ~/.config/jerk-daily.json (when present on the host).
// Never prints or includes any matched secret value in findings or error messages — only file, line, and kind/key.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const MIN_PRIVATE_LEN = 6;

const HOME_IN_VALUE_RE = /(?:^|[^\w.~-])(\/(?:Users|home)\/[A-Za-z0-9._-]+)/g;

// Built-in structural shape detectors (active on every host, even without ~/.config/jerk-daily.json).
export const BUILTIN_SHAPES = Object.freeze([
  { kind: 'apple-udid', re: /\b0000[89][0-9A-F]{3}-[0-9A-F]{16}\b/gi },
  { kind: 'tailnet-host', re: /\b[a-z0-9-]+\.(?:tail[0-9a-f]{4,}|[a-z]{3,}-[a-z]{3,})\.ts\.net\b/gi },
  { kind: 'tailnet-ip', re: /\b100\.(?:6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.[0-9]{1,3}\.[0-9]{1,3}\b/g },
  { kind: 'private-lan-ip', re: /\b(?:192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})\b/g },
  { kind: 'mdns-local-host', re: /\b[a-z0-9][a-z0-9-]{2,}\.local\b/gi },
  { kind: 'user-home-path', re: /(?:^|[^\w.~-])(\/(?:Users|home)\/[A-Za-z0-9._-]+)/g },
  {
    kind: 'cli-device-id',
    re: /(?:--serial|--udid|--ios-udid|\badb\s+-s)(?:=|\s+)(?!<[^>]+>)(?!(?:m1|m4|pixel\d*|ipad|android|ios|auto|none|redacted)\b)([A-Za-z0-9][A-Za-z0-9._:-]{5,})/gi,
  },
  { kind: 'personal-device-name', re: /\b(?:Y-Pad(?:\s*\(\d+\))?|[a-z0-9]+-mbp)\b/gi },
  { kind: 'email', re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
]);

const SENSITIVE_OBJECT_KEYS = new Set([
  'serial',
  'adbSerial',
  'deviceSerial',
  'udid',
  'iosUdid',
  'deviceUdid',
  'clientIp',
  'visitorIp',
  'ip',
  'ipAddress',
  'city',
  'region',
  'country',
  'location',
]);

function* walkStrings(obj, keyPath = '') {
  if (obj == null) return;
  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) yield* walkStrings(obj[i], `${keyPath}[${i}]`);
  } else if (typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      if (k.startsWith('_')) continue;
      yield* walkStrings(v, keyPath ? `${keyPath}.${k}` : k);
    }
  } else if (typeof obj === 'string') {
    yield [keyPath, obj];
  }
}

/** Safely read ~/.config/jerk-daily.json (or a custom path) when present; returns {} otherwise. */
export function loadPrivateConfig(filePath = path.join(os.homedir(), '.config', 'jerk-daily.json')) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return {};
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

/**
 * Build literal and regex needles from optional private config + host home directory + extra runtime secrets.
 * Mirrors tools/jerk-daily/lib/publish.mjs semantics without importing DEVICE_PATHSPEC files.
 */
export function buildPrivateNeedles({
  privateConfig = null,
  home = os.homedir(),
  minLen = MIN_PRIVATE_LEN,
  extraSecrets = [],
  includePrivateConfigFile = true,
} = {}) {
  const cfg = privateConfig !== null
    ? (privateConfig && typeof privateConfig === 'object' ? privateConfig : {})
    : (includePrivateConfigFile ? loadPrivateConfig() : {});
  const needles = [];
  const seen = new Set();

  const addLiteral = (key, value) => {
    if (typeof value !== 'string') return;
    const trimmed = value.trim();
    if (!trimmed || trimmed.length < minLen || seen.has(trimmed)) return;
    seen.add(trimmed);
    needles.push({ key, kind: 'literal', value: trimmed });
  };

  const addPattern = (key, src) => {
    if (typeof src !== 'string' || src.length < minLen) return;
    let re = null;
    for (const flags of ['giu', 'gi']) {
      try { re = new RegExp(src, flags); break; } catch {}
    }
    if (!re) { addLiteral(key, src); return; }
    try {
      if (new RegExp(re.source, re.flags.replace('g', '')).test('')) return;
    } catch { return; }
    needles.push({ key, kind: 'pattern', re });
  };

  if (cfg.hosts && typeof cfg.hosts === 'object') {
    for (const [k, v] of Object.entries(cfg.hosts)) addLiteral(`hosts.${k}`, v);
  }
  if (cfg.devices && typeof cfg.devices === 'object') {
    for (const [d, o] of Object.entries(cfg.devices)) {
      if (!o || typeof o !== 'object') continue;
      for (const f of ['adbSerial', 'udid']) {
        if (Object.hasOwn(o, f)) addLiteral(`devices.${d}.${f}`, o[f]);
      }
    }
  }
  if (Array.isArray(cfg.refuse)) {
    cfg.refuse.forEach((r, i) => addPattern(`refuse[${i}]`, r));
  }
  if (cfg.hostSplit?.study?.url) addLiteral('hostSplit.study.url', cfg.hostSplit.study.url);
  if (typeof home === 'string' && home && home !== '/') addLiteral('home', home.replace(/\/+$/, ''));
  for (const [k, v] of walkStrings(cfg)) {
    for (const m of v.matchAll(HOME_IN_VALUE_RE)) addLiteral(`home-in-${k}`, m[1]);
  }
  for (let i = 0; i < (extraSecrets || []).length; i++) {
    const item = extraSecrets[i];
    if (typeof item === 'string') addLiteral(`secret[${i}]`, item);
    else if (item && typeof item === 'object' && typeof item.value === 'string') {
      addLiteral(item.key || `secret[${i}]`, item.value);
    }
  }
  return needles;
}

function computeLineStarts(s) {
  const starts = [0];
  for (let i = s.indexOf('\n'); i !== -1; i = s.indexOf('\n', i + 1)) starts.push(i + 1);
  return starts;
}

function lineAt(starts, idx) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= idx) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

/**
 * Scan text for private values and sensitive shapes.
 * Returns `{ ok, hits: [{ line, kind, key }] }` — NEVER includes any matched secret text.
 */
export function scanTextForLeaks(text, opts = {}) {
  const s = String(text ?? '');
  if (!s) return { ok: true, hits: [] };
  const allowEmail = !!opts.allowEmail;
  const allowLocalHost = !!opts.allowLocalHost;
  const needles = opts.needles || buildPrivateNeedles(opts);
  const starts = computeLineStarts(s);
  const hitMap = new Map();

  const record = (index, kind, key = kind) => {
    const line = lineAt(starts, index);
    const id = `${line}\u0001${kind}\u0001${key}`;
    if (!hitMap.has(id)) hitMap.set(id, { line, kind, key });
  };

  for (const shape of BUILTIN_SHAPES) {
    if (allowEmail && shape.kind === 'email') continue;
    if (allowLocalHost && shape.kind === 'mdns-local-host') continue;
    const re = new RegExp(shape.re.source, shape.re.flags);
    for (const m of s.matchAll(re)) {
      if (!m[0]) continue;
      record(m.index, shape.kind, shape.kind);
    }
  }

  for (const n of needles) {
    if (n.kind === 'pattern') {
      const re = new RegExp(n.re.source, n.re.flags);
      for (const m of s.matchAll(re)) {
        if (m[0]) record(m.index, 'private-config', n.key);
      }
    } else if (n.value) {
      for (let idx = s.indexOf(n.value); idx !== -1; idx = s.indexOf(n.value, idx + n.value.length)) {
        record(idx, 'private-config', n.key);
      }
    }
  }

  const hits = [...hitMap.values()].sort((a, b) => a.line - b.line || a.kind.localeCompare(b.kind) || a.key.localeCompare(b.key));
  return { ok: hits.length === 0, hits };
}

/** Scan one or more file paths on disk. Never returns or logs matched secret strings. */
export function scanFilesForLeaks(filePaths, opts = {}) {
  const needles = opts.needles || buildPrivateNeedles(opts);
  const hits = [];
  let scanned = 0;
  for (const fp of filePaths) {
    const abs = path.resolve(fp);
    if (!fs.existsSync(abs)) {
      throw new Error(`File not found for leak scan: ${fp}`);
    }
    const text = fs.readFileSync(abs, 'utf8');
    scanned++;
    const res = scanTextForLeaks(text, { ...opts, needles });
    for (const h of res.hits) {
      hits.push({ file: fp, line: h.line, kind: h.kind, key: h.key });
    }
  }
  return { ok: hits.length === 0, scanned, hits };
}

/** Format leak hits concisely without ever printing any secret value. */
export function formatLeakSummary(hits, limit = 8) {
  if (!hits || !hits.length) return 'clean (0 leaks)';
  const shown = hits.slice(0, limit).map((h) => {
    const loc = h.file ? `${h.file}:${h.line}` : `line ${h.line}`;
    return h.key && h.key !== h.kind ? `${loc} (${h.kind}:${h.key})` : `${loc} (${h.kind})`;
  });
  const more = hits.length > limit ? `, and ${hits.length - limit} more` : '';
  return `${hits.length} private leak(s): ${shown.join(', ')}${more}`;
}

/** Gate a rendered HTML or JSON string before writing/publishing. Throws on any hit (without printing values). */
export function assertCleanForPublish(text, opts = {}) {
  const label = opts.label || 'output';
  const res = scanTextForLeaks(text, opts);
  if (!res.ok) {
    const labeled = res.hits.map((h) => ({ file: label, ...h }));
    const err = new Error(`Refused publish/write: ${formatLeakSummary(labeled)}`);
    err.code = 'ORBIFLOW_PRIVACY_LEAK';
    err.hits = labeled;
    throw err;
  }
  return res;
}

/** Return a safe masked placeholder tag for a device identifier (never returns the raw value). */
export function maskIdentifier(tag = 'id') {
  const clean = String(tag || 'id').replace(/[^a-z0-9_-]+/gi, '-').replace(/^-+|-+$/g, '') || 'id';
  return `<${clean}>`;
}

/** Scrub sensitive shapes and configured private literals from a string. */
export function scrubText(text, opts = {}) {
  let out = String(text ?? '');
  if (!out) return out;
  const needles = opts.needles || buildPrivateNeedles(opts);

  // Replace configured private literals first (longest first so prefixes don't leave fragments).
  const literals = needles
    .filter((n) => n.kind === 'literal' && n.value)
    .sort((a, b) => b.value.length - a.value.length);
  for (const n of literals) {
    const tag = n.key.includes('adbSerial') ? '<adb-serial>'
      : n.key.includes('udid') ? '<ipad-udid>'
      : n.key.startsWith('hosts.') ? '<private-host>'
      : n.key.startsWith('home') ? '~'
      : '<redacted>';
    out = out.split(n.value).join(tag);
  }
  for (const n of needles) {
    if (n.kind === 'pattern') {
      out = out.replace(new RegExp(n.re.source, n.re.flags), '<redacted>');
    }
  }

  // Structural replacements
  out = out.replace(/\b0000[89][0-9A-F]{3}-[0-9A-F]{16}\b/gi, '<ipad-udid>');
  out = out.replace(/\b[a-z0-9-]+\.(?:tail[0-9a-f]{4,}|[a-z]{3,}-[a-z]{3,})\.ts\.net\b/gi, '<tailnet-host>');
  out = out.replace(/\b100\.(?:6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.[0-9]{1,3}\.[0-9]{1,3}\b/g, '<tailnet-ip>');
  out = out.replace(/\b(?:192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})\b/g, '<lan-ip>');
  out = out.replace(/\b[a-z0-9][a-z0-9-]{2,}\.local\b/gi, '<local-host>');
  out = out.replace(/(^|[^\w.~-])(\/(?:Users|home)\/[A-Za-z0-9._-]+)/g, '$1~');
  out = out.replace(
    /(--serial|--udid|--ios-udid|\badb\s+-s)(=|\s+)(?!<[^>]+>)(?!(?:m1|m4|pixel\d*|ipad|android|ios|auto|none|redacted)\b)([A-Za-z0-9][A-Za-z0-9._:-]{5,})/gi,
    (_m, flag, sep) => `${flag}${sep}${/udid/i.test(flag) ? '<ipad-udid>' : '<adb-serial>'}`,
  );
  out = out.replace(/\bY-Pad(?:\s*\(\d+\))?\b/gi, 'iPad Pro');
  out = out.replace(/\b[a-z0-9]+-mbp\b/gi, 'MacBook Pro');
  if (!opts.allowEmail) {
    out = out.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '<redacted-email>');
  }
  return out;
}

/**
 * Deep-clone and scrub an object/array so no serials, UDIDs, private hostnames, LAN/tailnet IPs,
 * or user home paths survive into serialized JSON or reports.
 */
export function scrubObject(value, opts = {}) {
  const needles = opts.needles || buildPrivateNeedles(opts);
  const scrubOpts = { ...opts, needles };
  const hostName = (() => { try { return os.hostname(); } catch { return ''; } })();

  function visit(v, key = '') {
    if (v === null || v === undefined) return v;
    if (typeof v === 'string') {
      if (SENSITIVE_OBJECT_KEYS.has(key)) return undefined;
      if (key === 'host' && v && v !== '127.0.0.1' && v !== 'localhost') {
        return '<redacted-host>';
      }
      let s = v;
      if (hostName && hostName.length >= MIN_PRIVATE_LEN && s.includes(hostName)) {
        s = s.split(hostName).join('<host>');
      }
      return scrubText(s, scrubOpts);
    }
    if (typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map((item) => visit(item, ''));
    const out = {};
    for (const [k, val] of Object.entries(v)) {
      if (SENSITIVE_OBJECT_KEYS.has(k)) continue;
      const cleaned = visit(val, k);
      if (cleaned !== undefined) out[k] = cleaned;
    }
    return out;
  }

  return visit(value, '');
}
