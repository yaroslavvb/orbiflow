// What became of a picture on the screen. It can reach the browser and leave the
// graphics card in time and still never be seen. A Mac with two screens leaves
// some out in spells, and no page can tell. A small program on the same Mac can.
// It keeps two windows of its own on each screen and asks the system when their
// pictures were shown. What both of them missed, the screen has left out for
// every window. A browser loses more than that. So where macOS lets the program, it looks
// at the middle of our own picture instead. See tools/frame-truth.
const address = 'http://127.0.0.1:8949/events';
const key = 'orbiflow-sync-screen'; // '1' to listen, '0' not to; the full app's too

// His own browsers, as the full app knows them. On a Mac they listen untold.
export const own = `
  dev_ff916c28cd724398 dev_7c9b44cc6ffa46e5 dev_a3c42aea241b4650 dev_9a4067f647c343ed
  dev_917677e46a194b1f dev_4979a2998dd14bc6 dev_237a763591744822 dev_15a5141c7c6a4848
  dev_1918daf1024f403c dev_7b892b797c7b4252 dev_b798d284fb4a43ce dev_9552f207cb6c4875`.match(/\w+/g);

// What the address or an earlier visit said, or else whether this is his Mac.
// Safari does not let a secure page reach the program.
function wanted(env) {
  const [asked] = env.location.href.match(/\bsync=(no)?screen\b/) ?? [];
  const said = asked && (asked === 'sync=screen' ? '1' : '0');
  try {
    if (said) env.localStorage.setItem(key, said);
    const kept = said ?? env.localStorage.getItem(key);
    if (kept) return kept === '1';
    const { userAgent, maxTouchPoints } = env.navigator;
    const mac = /Macintosh.*Chrome\//.test(userAgent) && !(maxTouchPoints > 1);
    return (mac && own.includes(env.localStorage.getItem('fn.skipLog.deviceId'))) || undefined;
  } catch {
    return said && said === '1'; // nothing may be kept
  }
}

export function witness(missed, env = globalThis) {
  const now = () => env.performance.now();
  const wish = wanted(env); // undefined: nothing said either way
  const heard = {}; // when each screen was last said to be watched
  let screens = [];
  let clocks = []; // how far our clock is ahead of the program's, by its last messages
  let every = 1;
  let source;
  let place; // the patch of the screen that the program was asked to look at

  // The screen that the middle of the window is on.
  function here() {
    const x = env.screenX + env.outerWidth / 2;
    const y = env.screenY + env.outerHeight / 2;
    return screens.find((s) => x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h)?.id;
  }
  // The middle of the page, in points of the screens. A page inside another cannot know.
  function patch() {
    if (env.top !== env) return '';
    const zoom = env.outerWidth / env.innerWidth;
    const x = Math.round(env.screenX + env.outerWidth / 2 - 48);
    const y = Math.round(env.screenY + env.outerHeight - (zoom * env.innerHeight) / 2 - 32);
    return `?x=${x}&y=${y}&w=96&h=64&every=${every}`;
  }
  function hear({ data }) {
    const { by, t, displays, display, nowMs, atMs, n, seen, of } = JSON.parse(data);
    if (displays) screens = displays;
    if (t === 'beat') {
      clocks = [now() - nowMs, ...clocks.slice(0, 40)];
      heard[display] = by === 'picture' && of ? now() : NaN;
      if (patch() !== place) listen(); // the window has moved
    }
    if (t === 'skip' && seen >= of && display === here())
      missed(atMs + Math.min(...clocks), n, by === 'picture');
  }

  // The browser asks the user before a page may reach another program. So try
  // only when that is wished, or when it has been allowed before.
  const query = async () => (await env.navigator.permissions.query({ name: 'loopback-network' })).state;
  async function listen() {
    source?.close();
    if (env.document.hidden || wish === false) return;
    if (!wish && (await query().catch(() => '')) !== 'granted') return;
    place = patch();
    source = new env.EventSource(address + place);
    source.onmessage = hear;
    source.onerror = () => source.close(); // nobody is there
  }
  listen();
  // Whether somebody sees our own picture, which has so many refreshes.
  function watched(div) {
    every = div;
    return now() - heard[here()] < 2000;
  }
  return { listen, watched };
}
