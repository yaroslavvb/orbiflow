// ios-120hz.js — iPadOS/iOS third-party WKWebView (CriOS/FxiOS/EdgiOS) 120 Hz unlock & tab-switch re-lock.
//
// Root cause (WebKit RemoteLayerTreeDrawingAreaProxyIOS.mm / WKDisplayLinkHandler):
// A freshly created WKDisplayLinkHandler leaves CADisplayLink.preferredFramesPerSecond at 0 (full 120 Hz)
// until any state change calls updateFrameRate() — notably switching tabs (IsVisuallyIdle 60 -> 30 -> 60)
// or running a CSS transition/@keyframes (setWantsHighFrameRate). Once updateFrameRate() runs,
// displayLink.preferredFramesPerSecond = 60 permanently locks that WKWebView process to 60 Hz.
//
// Crossing the COOP isolation boundary (CrossOriginMode::Shared <-> Isolated, in EITHER direction) via a
// scoped Service Worker forces WebKit to allocate a fresh BrowsingContextGroup + DrawingAreaProxy +
// WKDisplayLinkHandler in the exact same tab, snapping rAF straight back to 120 Hz in a single hop.
//
// Note on storage: crossing a COOP boundary creates a new BrowsingContextGroup whose sessionStorage is
// partitioned/isolated from the prior group, whereas localStorage is origin-shared. We therefore pass
// flip state & verification metadata through localStorage keyed with the navigation's one-shot `n` nonce.

export const COI_SW_URL = './orbiflow-coi-sw.js';
export const RESTORE_KEY = 'orbiflow_coi_restore_v1';
export const META_KEY = 'orbiflow_coi_meta_v1';
export const AUTO_RELOCK_KEY = 'orbiflow_ios_auto_relock_v1';

const RESTORE_TTL_MS = 30_000;
const BOOT_RETRY_GUARD_MS = 10_000;
const AUTO_RELOCK_COOLDOWN_MS = 1_500;

/**
 * Matches third-party iOS/iPadOS browsers built on WKWebView (Chrome, Firefox, Edge),
 * which do not expose Safari's "Prefer Page Rendering Updates near 60fps" toggle.
 */
export function isIosThirdPartyWebKit(ua = (typeof navigator === 'object' ? navigator.userAgent : '')) {
  return /\b(CriOS|FxiOS|EdgiOS)\//i.test(String(ua || ''));
}

/**
 * Compute the next single-hop URL that flips COOP isolation state (0 <-> 1)
 * while preserving the current hash and all unrelated query parameters.
 */
export function buildCoiFlipUrl(currentHref, targetCoi, nonce = Date.now().toString(36)) {
  const u = new URL(currentHref);
  u.searchParams.set('coi', targetCoi ? '1' : '0');
  u.searchParams.set('n', String(nonce));
  return u.toString();
}

/**
 * Read the transient `n` nonce from a URL (null if absent).
 */
export function readTransientNonce(currentHref) {
  try {
    return new URL(currentHref).searchParams.get('n') || null;
  } catch {
    return null;
  }
}

/**
 * Remove the transient cache-busting `n` query param once a flip navigation lands,
 * keeping `coi=1` or `coi=0` and the full hash intact.
 */
export function stripTransientNonce(currentHref) {
  const u = new URL(currentHref);
  if (!u.searchParams.has('n')) return null;
  u.searchParams.delete('n');
  return u.toString();
}

/**
 * Decide whether initial load should automatically perform a single-hop Shared -> Isolated
 * flip so even an existing (already 60 Hz-poisoned) iPad Chrome tab lands on 120 Hz immediately.
 */
export function shouldAutoUnlockOnLoad({
  allowed = true,
  isIosWk,
  inCrossOriginFrame,
  isSecureContext,
  hasServiceWorker,
  isOnline,
  crossOriginIsolated,
  href,
  meta,
  now = Date.now(),
}) {
  if (!allowed) return false;
  if (!isIosWk || inCrossOriginFrame || !isSecureContext || !hasServiceWorker || isOnline === false) {
    return false;
  }
  if (crossOriginIsolated) return false;
  if (meta && meta.autoDisabled) return false;
  let coiParam = null;
  try {
    coiParam = new URL(href).searchParams.get('coi');
  } catch {
    return false;
  }
  // Respect an intentional Isolated -> Shared (?coi=0) flip so we never bounce back.
  if (coiParam === '0') return false;
  if (meta && Number.isFinite(meta.lastBootTs) && now - meta.lastBootTs < BOOT_RETRY_GUARD_MS) {
    return false;
  }
  return true;
}

/**
 * Check whether an expected COOP transition actually took effect on this load.
 * Matches against `urlNonce` (when present) so concurrent tabs cannot collide.
 * If we expected crossOriginIsolated=true and still landed on false, disable auto-flips
 * for this session so blocked Service Workers (e.g. Private mode) can never reload-loop.
 */
export function verifyLandingMeta(meta, actualCoi, now = Date.now(), urlNonce = null) {
  if (!meta || typeof meta !== 'object') {
    return { meta: { flipCount: 0, lastFlipTs: 0, lastBootTs: 0, autoDisabled: false }, mismatched: false };
  }
  const next = {
    flipCount: Number.isFinite(meta.flipCount) ? meta.flipCount : 0,
    lastFlipTs: Number.isFinite(meta.lastFlipTs) ? meta.lastFlipTs : 0,
    lastBootTs: Number.isFinite(meta.lastBootTs) ? meta.lastBootTs : 0,
    autoDisabled: !!meta.autoDisabled,
  };
  let mismatched = false;
  const nonceMatches = !meta.nonce || (urlNonce && meta.nonce === urlNonce);
  if (nonceMatches && typeof meta.expectedCoi === 'boolean' && now - next.lastFlipTs < RESTORE_TTL_MS) {
    if (meta.expectedCoi !== !!actualCoi) {
      mismatched = true;
      next.autoDisabled = true;
    }
  }
  return { meta: next, mismatched };
}

/**
 * Decide whether returning to the tab after visibilitychange:hidden should auto-relock.
 */
export function canAutoRelock({
  supported,
  autoEnabled,
  autoDisabled,
  isOnline,
  tab,
  editingCustomInput,
  lastFlipTs,
  now = Date.now(),
}) {
  if (!supported || !autoEnabled || autoDisabled || isOnline === false) return false;
  if (tab === 'tutorial' || editingCustomInput) return false;
  if (Number.isFinite(lastFlipTs) && now - lastFlipTs < AUTO_RELOCK_COOLDOWN_MS) return false;
  return true;
}

function safeReadJson(storage, key) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function safeWriteJson(storage, key, val) {
  if (!storage) return false;
  try {
    storage.setItem(key, JSON.stringify(val));
    return true;
  } catch {
    return false;
  }
}

function makeNonce(now = Date.now()) {
  return `${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function saveFlipState(storage, payload, now = Date.now(), restoreKey = RESTORE_KEY) {
  return safeWriteJson(storage, restoreKey, { ts: now, ...payload });
}

export function consumeFlipState(storage, now = Date.now(), urlNonce = null, restoreKey = RESTORE_KEY) {
  if (!storage) return null;
  const data = safeReadJson(storage, restoreKey);
  if (!data || typeof data !== 'object') {
    try { storage.removeItem(restoreKey); } catch {}
    return null;
  }
  if (!Number.isFinite(data.ts) || now - data.ts > RESTORE_TTL_MS || now < data.ts - 5000) {
    try { storage.removeItem(restoreKey); } catch {}
    return null;
  }
  // If another tab saved a flip snapshot with a different nonce, leave it untouched.
  if (data.nonce && urlNonce !== data.nonce) return null;
  try { storage.removeItem(restoreKey); } catch {}
  return data;
}

async function waitForActiveWorker(reg, timeoutMs = 3000) {
  if (!reg) return null;
  if (reg.active && !reg.installing && !reg.waiting) return reg.active;
  const worker = reg.installing || reg.waiting || reg.active;
  if (!worker) return null;
  if (worker.state === 'activated') return worker;
  if (reg.waiting) {
    try { reg.waiting.postMessage('skipWaiting'); } catch {}
  }
  await new Promise((resolve) => {
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    const timer = setTimeout(finish, timeoutMs);
    worker.addEventListener('statechange', () => {
      if (worker.state === 'activated' || worker.state === 'redundant') {
        clearTimeout(timer);
        finish();
      }
    });
  });
  return reg.active;
}

export function createIos120HzController({
  inCrossOriginFrame = false,
  swUrl = COI_SW_URL,
  restoreKey = RESTORE_KEY,
  metaKey = META_KEY,
  autoRelockKey = AUTO_RELOCK_KEY,
  scopeHint = 'orbiflow',
  getSnapshot = () => null,
  beforeNavigate = () => {},
  canAutoRelockNow = () => true,
  allowAutoRelock = null,
  onChange = () => {},
} = {}) {
  const isIosWk = isIosThirdPartyWebKit();
  const hasSw = typeof navigator === 'object' && 'serviceWorker' in navigator;
  const isSecure = typeof window !== 'undefined' && !!window.isSecureContext;
  const actualCoi = typeof window !== 'undefined' && !!window.crossOriginIsolated;
  // (inside another site's frame a browser may refuse the very read of a store, "Access is denied for this
  //  document", and `typeof` does not shield from that: the Fenchel-Nielsen page did not start there, Mon 7 Dec 2026)
  const storeOf = (read) => { try { return read(); } catch { return null; } };
  const local = storeOf(() => (typeof localStorage !== 'undefined' ? localStorage : null));
  const sess = storeOf(() => (typeof sessionStorage !== 'undefined' ? sessionStorage : null));
  // Prefer localStorage so state survives COOP BrowsingContextGroup swaps; fall back to sessionStorage if unavailable.
  const store = local || sess;

  const urlNonce = typeof window !== 'undefined' ? readTransientNonce(window.location.href) : null;
  const rawMeta = safeReadJson(store, metaKey);
  const { meta } = verifyLandingMeta(rawMeta, actualCoi, Date.now(), urlNonce);
  if (urlNonce || rawMeta) safeWriteJson(store, metaKey, meta);

  const pendingRestore = consumeFlipState(store, Date.now(), urlNonce, restoreKey);

  let swSupported = false;
  let tabPoisoned = false;
  let autoSkipped = false;
  let dismissed = false;
  let flipping = false;
  let hiddenAt = 0;
  let relockTimer = 0;

  let autoRelock = true;
  if (local) {
    try {
      const saved = local.getItem(autoRelockKey);
      if (saved === '0') autoRelock = false;
      else if (saved === '1') autoRelock = true;
    } catch {}
  }

  // Clean up transient ?n=... from the address bar once landed & restore state consumed.
  if (typeof window !== 'undefined' && window.history && typeof window.history.replaceState === 'function') {
    try {
      const cleaned = stripTransientNonce(window.location.href);
      if (cleaned) window.history.replaceState(null, '', cleaned);
    } catch {}
  }

  function notify() {
    onChange(getState());
  }

  function getState() {
    return {
      isIosWk,
      crossOriginIsolated: actualCoi,
      swSupported,
      autoRelock,
      autoDisabled: meta.autoDisabled,
      tabPoisoned,
      autoSkipped,
      dismissed,
      flipping,
      flipCount: meta.flipCount,
    };
  }

  async function flip(reason = 'manual') {
    if (flipping || !swSupported || inCrossOriginFrame || !isSecure || !hasSw) return false;
    if (typeof navigator === 'object' && navigator.onLine === false) return false;
    flipping = true;
    notify();

    try {
      beforeNavigate();
      const targetCoi = !actualCoi;
      const now = Date.now();
      const nonce = makeNonce(now);
      const nextMeta = {
        flipCount: (meta.flipCount || 0) + 1,
        lastFlipTs: now,
        lastBootTs: reason === 'boot' ? now : (meta.lastBootTs || 0),
        expectedCoi: targetCoi,
        nonce,
        autoDisabled: reason === 'manual' ? false : meta.autoDisabled,
      };
      safeWriteJson(store, metaKey, nextMeta);
      saveFlipState(store, { nonce, fromCoi: actualCoi, targetCoi, reason, state: getSnapshot() }, now, restoreKey);

      const scopePath = window.location.pathname;
      if (targetCoi) {
        const reg = await Promise.race([
          navigator.serviceWorker.register(swUrl, { scope: scopePath }),
          new Promise((_, rej) => setTimeout(() => rej(new Error('sw-register-timeout')), 2500)),
        ]);
        const active = await waitForActiveWorker(reg, 3000);
        if (!active) throw new Error('sw-inactive');
        await Promise.race([
          navigator.serviceWorker.ready,
          new Promise((_, rej) => setTimeout(() => rej(new Error('sw-ready-timeout')), 2000)),
        ]);
      } else {
        try {
          const regs = await navigator.serviceWorker.getRegistrations();
          for (const r of regs) {
            let p = '';
            try { p = new URL(r.scope).pathname; } catch {}
            if (p === scopePath || (scopeHint && p.includes(scopeHint))) {
              await r.unregister();
            }
          }
        } catch {}
      }

      const nextUrl = buildCoiFlipUrl(window.location.href, targetCoi, nonce);
      window.location.replace(nextUrl);
      return true;
    } catch {
      flipping = false;
      meta.autoDisabled = true;
      safeWriteJson(store, metaKey, meta);
      notify();
      return false;
    }
  }

  function onVisibilityChange(hidden) {
    if (!isIosWk || inCrossOriginFrame) return;
    if (hidden) {
      hiddenAt = Date.now();
      clearTimeout(relockTimer);
      relockTimer = 0;
      return;
    }
    if (!hiddenAt) return;
    hiddenAt = 0;
    tabPoisoned = true;
    autoSkipped = !autoRelock || meta.autoDisabled;
    dismissed = false;
    notify();

    if (!swSupported) return;
    clearTimeout(relockTimer);
    // Brief settle window avoids triggering a reload while quickly swiping past the tab.
    relockTimer = setTimeout(() => {
      relockTimer = 0;
      if (typeof document !== 'undefined' && document.hidden) return;
      const allowExtra = typeof allowAutoRelock === 'function' ? !!allowAutoRelock() : true;
      const ctx = allowExtra ? canAutoRelockNow() : null;
      const allowed = allowExtra && canAutoRelock({
        supported: swSupported,
        autoEnabled: autoRelock,
        autoDisabled: meta.autoDisabled,
        isOnline: typeof navigator === 'object' ? navigator.onLine !== false : true,
        tab: ctx && typeof ctx === 'object' ? ctx.tab : 'play',
        editingCustomInput: !!(ctx && typeof ctx === 'object' && ctx.editingCustomInput),
        lastFlipTs: meta.lastFlipTs,
      });
      if (allowed) {
        autoSkipped = false;
        flip('tab-auto');
      } else {
        autoSkipped = true;
        notify();
      }
    }, 90);
  }

  function shouldDeferBoot() {
    const allowed = typeof allowAutoRelock === 'function' ? !!allowAutoRelock() : true;
    const href = typeof window !== 'undefined' ? window.location.href : '';
    return shouldAutoUnlockOnLoad({
      allowed,
      isIosWk,
      inCrossOriginFrame,
      isSecureContext: isSecure,
      hasServiceWorker: hasSw,
      isOnline: typeof navigator === 'object' ? navigator.onLine !== false : true,
      crossOriginIsolated: actualCoi,
      href,
      meta,
    });
  }

  async function init() {
    // Only probe for the sibling SW on iOS third-party WKWebView (or if already COI-isolated),
    // keeping desktop/Safari/Spacesheep completely free of extra network requests.
    if ((!isIosWk && !actualCoi) || inCrossOriginFrame || !isSecure || !hasSw) {
      return getState();
    }
    try {
      const res = await fetch(swUrl, { method: 'HEAD', cache: 'no-cache' });
      swSupported = !!res.ok;
    } catch {
      swSupported = false;
    }
    notify();

    const allowed = typeof allowAutoRelock === 'function' ? !!allowAutoRelock() : true;
    if (swSupported && shouldAutoUnlockOnLoad({
      allowed,
      isIosWk,
      inCrossOriginFrame,
      isSecureContext: isSecure,
      hasServiceWorker: hasSw,
      isOnline: typeof navigator === 'object' ? navigator.onLine !== false : true,
      crossOriginIsolated: actualCoi,
      href: window.location.href,
      meta,
    })) {
      await flip('boot');
    }
    return getState();
  }

  return {
    init,
    flip,
    shouldDeferBoot,
    onVisibilityChange,
    getState,
    getPendingRestore: () => pendingRestore,
    isIosWk: () => isIosWk,
    isSupported: () => swSupported,
    getAutoRelock: () => autoRelock,
    isTabPoisoned: () => tabPoisoned,
    getFlipCount: () => meta.flipCount,
  };
}
