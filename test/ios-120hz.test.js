import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import {
  isIosThirdPartyWebKit,
  buildCoiFlipUrl,
  readTransientNonce,
  stripTransientNonce,
  shouldAutoUnlockOnLoad,
  verifyLandingMeta,
  canAutoRelock,
  createIos120HzController,
} from '../src/vendor/motion/ios-120hz.js';

const AGENTS = [
  { name: 'iPad CriOS', ua: 'Mozilla/5.0 (iPad; CPU OS 26_6_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/158.0.8127.35 Mobile/15E148 Safari/604.1', iosWk: true },
  { name: 'iPhone CriOS', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/134.0.0.0 Mobile/15E148 Safari/604.1', iosWk: true },
  { name: 'iOS FxiOS', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/135.0 Mobile/15E148 Safari/605.1.15', iosWk: true },
  { name: 'iOS EdgiOS', ua: 'Mozilla/5.0 (iPad; CPU OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) EdgiOS/134.0.0.0 Version/18.0 Mobile/15E148 Safari/605.1.15', iosWk: true },
  { name: 'iPad Safari', ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Safari/605.1.15', iosWk: false },
  { name: 'Desktop Chrome', ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36', iosWk: false },
];

const HOSTS = [
  'https://yaroslavvb.github.io/orbiflow/',
  'https://spacesheep.dev/@yaroslavvb/orbiflow',
  'http://127.0.0.1:4173/index.html',
];

test('cw-11: isIosThirdPartyWebKit distinguishes iOS third-party WebKit browsers across agents', () => {
  for (const a of AGENTS) {
    assert.equal(isIosThirdPartyWebKit(a.ua), a.iosWk, a.name);
  }
});

test('cw-11: shouldAutoUnlockOnLoad enforces allowed=true first across all hosts, agents, and rate addresses', () => {
  for (const base of HOSTS) {
    for (const a of AGENTS) {
      const defaultHref = `${base}#k=*2223&print=jets&dec=0`;
      const nativeQueryHref = `${base}?rate=native#k=*2223&print=jets&dec=0`;
      const coi0Href = `${base}?rate=native&coi=0#k=*2223`;

      // Default 60 Hz load (allowed=false from allowAutoRelock) must never auto-flip on any browser or host.
      assert.equal(shouldAutoUnlockOnLoad({
        allowed: false,
        isIosWk: a.iosWk,
        inCrossOriginFrame: false,
        isSecureContext: true,
        hasServiceWorker: true,
        isOnline: true,
        crossOriginIsolated: false,
        href: defaultHref,
        meta: null,
        now: 10_000,
      }), false, `${a.name} @ ${base}: allowed=false skips boot flip`);

      // Native-rate opt-in (allowed=true) unlocks only on iOS third-party WebKit outside ?coi=0.
      assert.equal(shouldAutoUnlockOnLoad({
        allowed: true,
        isIosWk: a.iosWk,
        inCrossOriginFrame: false,
        isSecureContext: true,
        hasServiceWorker: true,
        isOnline: true,
        crossOriginIsolated: false,
        href: nativeQueryHref,
        meta: null,
        now: 10_000,
      }), a.iosWk, `${a.name} @ ${base}: ?rate=native unlocks iff iosWk`);

      assert.equal(shouldAutoUnlockOnLoad({
        allowed: true,
        isIosWk: a.iosWk,
        inCrossOriginFrame: false,
        isSecureContext: true,
        hasServiceWorker: true,
        isOnline: true,
        crossOriginIsolated: false,
        href: coi0Href,
        meta: null,
        now: 10_000,
      }), false, `${a.name} @ ${base}: ?coi=0 overrides flip`);
    }
  }
});

test('cw-11: transient nonce round-trip, verifyLandingMeta mismatch guard, and canAutoRelock', () => {
  const flipped = buildCoiFlipUrl('https://yaroslavvb.github.io/orbiflow/?rate=native#k=o33', true, 'abc123');
  const u = new URL(flipped);
  assert.equal(u.searchParams.get('coi'), '1');
  assert.equal(u.searchParams.get('n'), 'abc123');
  assert.equal(u.searchParams.get('rate'), 'native');
  assert.equal(readTransientNonce(flipped), 'abc123');
  assert.equal(stripTransientNonce(flipped), 'https://yaroslavvb.github.io/orbiflow/?rate=native&coi=1#k=o33');

  const landedOk = verifyLandingMeta({ flipCount: 1, lastFlipTs: 1000, expectedCoi: true, nonce: 'abc123' }, true, 2000, 'abc123');
  assert.equal(landedOk.mismatched, false);
  assert.equal(landedOk.meta.autoDisabled, false);

  const landedFail = verifyLandingMeta({ flipCount: 1, lastFlipTs: 1000, expectedCoi: true, nonce: 'abc123' }, false, 2000, 'abc123');
  assert.equal(landedFail.mismatched, true);
  assert.equal(landedFail.meta.autoDisabled, true);

  assert.equal(canAutoRelock({
    supported: true,
    autoEnabled: false,
    autoDisabled: false,
    isOnline: true,
    tab: 'pattern',
    editingCustomInput: false,
    lastFlipTs: 0,
    now: 10_000,
  }), false);
  assert.equal(canAutoRelock({
    supported: true,
    autoEnabled: true,
    autoDisabled: false,
    isOnline: true,
    tab: 'pattern',
    editingCustomInput: false,
    lastFlipTs: 0,
    now: 10_000,
  }), true);
});

test('cw-11: orbiflow-coi-sw.js strips n and coi on navigate fetch while keeping other params and adding COOP/COEP', async () => {
  const swCode = readFileSync(new URL('../src/orbiflow-coi-sw.js', import.meta.url), 'utf8');
  const listeners = new Map();
  const fetched = [];
  const sandbox = {
    URL,
    Headers,
    Response,
    Promise,
    self: {
      location: { origin: 'https://yaroslavvb.github.io' },
      skipWaiting: () => Promise.resolve(),
      clients: { claim: () => Promise.resolve() },
      addEventListener: (type, fn) => listeners.set(type, fn),
    },
    fetch: async (url, init) => {
      fetched.push({ url, init });
      return new Response('ok', { status: 200, headers: { 'content-type': 'text/html' } });
    },
  };
  vm.runInNewContext(swCode, sandbox);
  const onFetch = listeners.get('fetch');
  assert.equal(typeof onFetch, 'function');

  for (const rawUrl of [
    'https://yaroslavvb.github.io/orbiflow/?coi=1&n=xyz123',
    'https://yaroslavvb.github.io/orbiflow/index.html?rate=native&coi=1&n=xyz123',
  ]) {
    let responsePromise = null;
    onFetch({
      request: {
        mode: 'navigate',
        url: rawUrl,
        credentials: 'same-origin',
        redirect: 'follow',
      },
      respondWith: (p) => { responsePromise = p; },
    });
    assert.ok(responsePromise, `${rawUrl}: navigate intercepted`);
    const resp = await responsePromise;
    assert.equal(resp.headers.get('cross-origin-opener-policy'), 'same-origin');
    assert.equal(resp.headers.get('cross-origin-embedder-policy'), 'require-corp');
  }
  assert.deepEqual(fetched.map((f) => f.url), [
    'https://yaroslavvb.github.io/orbiflow/',
    'https://yaroslavvb.github.io/orbiflow/index.html?rate=native',
  ]);
});

test('cw-11: createIos120HzController recovers cleanly when SW registration has no active worker', async () => {
  const prevWin = globalThis.window;
  const prevNav = globalThis.navigator;
  const prevFetch = globalThis.fetch;
  const store = new Map();
  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  globalThis.window = {
    location: { href: 'https://yaroslavvb.github.io/orbiflow/?rate=native#k=o33', pathname: '/orbiflow/', replace: () => {} },
    isSecureContext: true,
    crossOriginIsolated: false,
    sessionStorage: storage,
    localStorage: storage,
    history: { replaceState: () => {} },
  };
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      userAgent: AGENTS[0].ua,
      onLine: true,
      serviceWorker: {
        register: async () => ({ active: null, installing: null, waiting: null }),
        ready: new Promise(() => {}),
      },
    },
  });
  globalThis.fetch = async () => ({ ok: true });
  try {
    const ctrl = createIos120HzController({ allowAutoRelock: () => true });
    assert.equal(ctrl.shouldDeferBoot(), true);
    const st = await ctrl.init();
    assert.equal(st.flipping, false);
    assert.equal(st.autoDisabled, true);
  } finally {
    globalThis.window = prevWin;
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: prevNav });
    globalThis.fetch = prevFetch;
  }
});
