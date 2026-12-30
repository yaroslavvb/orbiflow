// Where the report of a visit goes. Only the two pages and the iPad app below send one. A
// visit that a program drives, or that plays in Node, or whose address asks for a replay or
// a test, sends nothing.
const app = 'orbiflow-mini';
const pages = {
  spacesheep: 'https://7af71966-39c9-4879-b3ff-f2dc1d227d9d.spacesheep.app/',
  'github-pages': `https://yaroslavvb.github.io/orbiflow/${app}/`,
  'ipad-app': `${app}://app/`,
};
const endpoint = 'https://fn-telemetry.mathornament.workers.dev/api/ingest';
// Not every program that drives a browser says so in webdriver. Headless Chrome, the pane of an
// assistant and robots only have it in their names.
const machines = /HeadlessChrome|Lighthouse|\bClaude\/|\bcompatible;|\+https?:/;
export const randomId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (x) => x.toString(16).padStart(2, '0')).join('');

export function destination(env) {
  const { location: loc, navigator: nav } = env;
  let allowed = true;
  const host = Object.keys(pages).find((name) => loc.href.startsWith(pages[name])) ?? 'local';
  function check() {
    const keys = [loc.search, loc.hash].flatMap((part) => [...new URLSearchParams(part.slice(1)).keys()]);
    const driven = nav.webdriver || env.process || machines.test(nav.userAgent);
    if (driven || keys.some((key) => /^(lab|repro|skiplog)$/.test(key))) allowed = false;
    return allowed;
  }
  const page = { app, host, producer: check() ? 'human' : 'agent' };
  if (!allowed || host === 'local') return { page };
  page.origin = loc.origin;
  page.deviceId = 'dev_' + randomId();
  try {
    const { localStorage: storage } = env;
    if (storage.getItem('orbiflow.skipLog.disabled') === '1') return { page };
    page.deviceId = storage.getItem('fn.skipLog.deviceId') || page.deviceId;
    storage.setItem('fn.skipLog.deviceId', page.deviceId);
  } catch {
    /* blocked storage keeps an ephemeral id */
  }
  env.addEventListener('hashchange', check);
  // A beacon also arrives when the page is gone. A browser can have none.
  const send = (episode) => check() && nav.sendBeacon?.(endpoint, JSON.stringify({ episodes: [episode] }));
  return { page, send };
}
