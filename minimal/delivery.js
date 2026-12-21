// Public wire format. Only these two static pages can submit, and a
// replay, an override or automation disqualifies the entire visit.
const app = 'orbiflow-minimal-slow';
const github = 'https://yaroslavvb.github.io';
const mirror = 'https://7af71966-39c9-4879-b3ff-f2dc1d227d9d.spacesheep.app';
const endpoint = 'https://fn-telemetry.mathornament.workers.dev/api/ingest';
export const token = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (x) => x.toString(16).padStart(2, '0')).join('');

export function transport({ env, defaultEndpoint, isPaused, customSend }) {
  // Short bursts of control changes are coalesced. A failed delivery
  // stays in memory with a bounded retry delay.
  let queue = [],
    timer,
    delay = 1500;
  function schedule() {
    if (!timer) timer = setTimeout(() => flushSendQueue(), delay);
  }
  function flushSendQueue({ preferBeacon = false } = {}) {
    if (timer) clearTimeout(timer);
    timer = undefined;
    if (isPaused()) queue = [];
    while (queue.length) {
      const items = queue.splice(0, 4),
        body = JSON.stringify({ episodes: items });
      if (customSend) {
        customSend(defaultEndpoint, body);
        continue;
      }
      if (preferBeacon && env.navigator.sendBeacon?.(defaultEndpoint, body)) continue;
      env
        .fetch(defaultEndpoint, { method: 'POST', body, credentials: 'omit', keepalive: true })
        .then((response) => {
          if (response.status >= 500 || response.status === 429) throw Error('Busy');
          delay = 1500;
        })
        .catch(() => {
          if (isPaused()) return;
          queue = items.concat(queue).slice(-32);
          delay = Math.min(60000, delay * 2);
          schedule();
        });
    }
  }
  return {
    sendToCollector(entry) {
      queue.push(entry);
      schedule();
    },
    flushSendQueue,
    close: () => flushSendQueue({ preferBeacon: true }),
  };
}

export function destination(env, enabled, make = transport) {
  const { location: loc = {}, navigator: nav } = env;
  const host =
    loc.origin === mirror
      ? 'spacesheep'
      : loc.origin === github && loc.pathname.startsWith('/orbiflow/' + app + '/')
        ? 'github-pages'
        : 'local';
  function check() {
    if (
      nav?.webdriver ||
      [loc.search, loc.hash].some((value) => {
        const params = new URLSearchParams(value?.slice(1));
        return ['lab', 'repro', 'skiplog'].some((k) => params.has(k));
      })
    )
      enabled = false;
  }
  check();
  const page = { app, host, producer: enabled ? 'human' : 'agent' };
  if (!enabled || host === 'local') return { page };
  page.origin = loc.origin;
  const key = 'fn.skipLog.deviceId';
  page.deviceId = 'dev_' + token();
  try {
    const storage = env.localStorage;
    if (storage?.getItem('orbiflow.skipLog.disabled') === '1') return { page };
    page.deviceId = storage?.getItem(key) || page.deviceId;
    storage?.setItem(key, page.deviceId);
    const name = storage?.getItem('fn.skipLog.deviceName');
    if (name) page.deviceName = name;
  } catch {
    /* blocked storage keeps an ephemeral id */
  }
  env.addEventListener?.('hashchange', check);
  const out = make({ env, hostname: loc.hostname, defaultEndpoint: endpoint, isPaused: () => !enabled });
  return {
    page,
    send(entry) {
      check();
      if (enabled) out.sendToCollector(entry, entry.reason);
    },
    flush: () => out.flushSendQueue({ preferBeacon: true }),
    close() {
      env.removeEventListener?.('hashchange', check);
      out.close();
      enabled = false;
    },
  };
}
