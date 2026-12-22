// What became of a picture on the screen. It can reach the browser and leave the
// graphics card in time and still never be seen. A Mac with two screens leaves
// out up to one in two seconds, for a minute at a time, and no page can tell. A
// small program on the same Mac can. It keeps two windows of its own on each
// screen and asks the system when their pictures were shown. What both of them
// missed, the screen has left out for every window. See tools/frame-truth.
const address = 'http://127.0.0.1:8949/events';

export function witness(missed, env = globalThis) {
  const now = () => env.performance.now(),
    asked = /\bsync=screen\b/.test(env.location.href);
  const heard = {}; // when each screen was last said to be watched
  let screens = [],
    clocks = [], // how far our clock is ahead of the program's, by its last messages
    source;

  // The screen that the middle of the window is on.
  function here() {
    const x = env.screenX + env.outerWidth / 2,
      y = env.screenY + env.outerHeight / 2;
    return screens.find((s) => x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h)?.id;
  }
  function hear({ data }) {
    const { t, displays, display, nowMs, atMs, n, seen, of } = JSON.parse(data);
    if (displays) screens = displays;
    if (t === 'beat') {
      clocks = [now() - nowMs, ...clocks.slice(0, 40)];
      heard[display] = of && now();
    }
    if (t === 'skip' && seen >= of && display === here()) missed(atMs + Math.min(...clocks), n);
  }

  // The browser asks the user before a page may reach another program. So try
  // only when the address says sync=screen, or when it has been allowed before.
  const query = async () => (await env.navigator.permissions.query({ name: 'loopback-network' })).state;
  async function listen() {
    source?.close();
    if (env.document.hidden) return;
    if (!asked && (await query().catch(() => '')) !== 'granted') return;
    source = new env.EventSource(address);
    source.onmessage = hear;
    source.onerror = () => source.close(); // nobody is there
  }
  listen();
  return { listen, watched: () => now() - heard[here()] < 2000 };
}
