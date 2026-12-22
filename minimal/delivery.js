// Only these two static pages can submit, and a replay, an override or
// automation disqualifies the entire visit.
const app = 'orbiflow-minimal-slow';
const pages = {
  spacesheep: 'https://7af71966-39c9-4879-b3ff-f2dc1d227d9d.spacesheep.app/',
  'github-pages': `https://yaroslavvb.github.io/orbiflow/${app}/`,
};
const endpoint = 'https://fn-telemetry.mathornament.workers.dev/api/ingest';
export const token = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (x) => x.toString(16).padStart(2, '0')).join('');

// Short bursts of control changes are coalesced. A failed delivery
// stays in memory with a bounded retry delay.
export function transport({ env, allowed, customSend }) {
  let queue = [],
    timer,
    delay = 1500;
  function schedule() {
    timer ??= setTimeout(flush, delay);
  }
  function flush(leaving) {
    clearTimeout(timer);
    timer = undefined;
    if (!allowed()) queue = [];
    while (queue.length) {
      const episodes = queue.splice(0, 4),
        body = JSON.stringify({ episodes });
      if (customSend) customSend(endpoint, body);
      else if (!leaving || !env.navigator.sendBeacon?.(endpoint, body))
        env
          .fetch(endpoint, { method: 'POST', body, credentials: 'omit', keepalive: true })
          .then(({ status }) => {
            if (status >= 500 || status === 429) throw Error('Busy');
            delay = 1500;
          })
          .catch(() => {
            if (!allowed()) return;
            queue = [...episodes, ...queue].slice(-32);
            delay = Math.min(60000, delay * 2);
            schedule();
          });
    }
  }
  function send(entry) {
    queue.push(entry);
    schedule();
  }
  return { send, flush: () => flush(true) };
}

export function destination(env, enabled, make = transport) {
  const { location: loc = {}, navigator: nav } = env;
  const host = Object.keys(pages).find((name) => loc.href?.startsWith(pages[name])) ?? 'local';
  function check() {
    const keys = [loc.search, loc.hash].flatMap((part) => [...new URLSearchParams(part?.slice(1)).keys()]);
    if (nav?.webdriver || keys.some((key) => /^(lab|repro|skiplog)$/.test(key))) enabled = false;
    return enabled;
  }
  const page = { app, host, producer: check() ? 'human' : 'agent' };
  if (!enabled || host === 'local') return { page };
  page.origin = loc.origin;
  page.deviceId = 'dev_' + token();
  try {
    const { localStorage: storage } = env;
    if (storage.getItem('orbiflow.skipLog.disabled') === '1') return { page };
    page.deviceId = storage.getItem('fn.skipLog.deviceId') || page.deviceId;
    storage.setItem('fn.skipLog.deviceId', page.deviceId);
    page.deviceName = storage.getItem('fn.skipLog.deviceName') || undefined;
  } catch {
    /* blocked storage keeps an ephemeral id */
  }
  env.addEventListener('hashchange', check);
  const { send, flush } = make({ env, allowed: () => enabled });
  return { page, flush, send: (entry) => check() && send(entry) };
}
