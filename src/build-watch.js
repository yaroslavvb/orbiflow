// build-watch.js — an old tab says that it is old.
//
// His devices keep the page open for days: 56 or 57 of 150 of his notes were spoken at a build that lacked commits
// already live elsewhere, and one phone ran builds replaced more than an hour before in 59 % of its episodes, from two
// tabs left open (QUEUE.md, item 3). So the page asks the host it came from which build it serves now. When that one was
// made after its own a button says so, "New version", and a press loads it with the address kept.
//
// What it asks for. The page is 3.8 MB, and Spacesheep gives no sign of its age and sends it whole: too much to ask for
// once a minute. So it asks for the small file that is published with the page (orbiflow-coi-sw.js, under 2 kB, which
// tools/build.mjs stamps as it stamps the page). Only when that one names a newer build does it read the page's own
// address, as far as the stamp: the mark is for a page that a press will find there, not for one on its way.
//
// When. Once a minute at most, with the tab in front and nothing moving (the flow of the Jets, the Waves and the Ripples,
// which never rests, is none of his doing and does not count), and a motion that begins meanwhile ends it. Never from a
// file or a local server, and not while the page sleeps (idle-sleep.js). A look takes the page about a millisecond,
// in pieces, and draws nothing.

/** The file beside the page that carries its stamp too. */
export const STAMP_FILE = 'orbiflow-coi-sw.js';
/** One look a minute at most, and the first this long after the load: a tab that the browser brings back may come out of its own store, however old. */
export const LOOK_EVERY_MS = 60000, FIRST_LOOK_MS = 5000;
/** Nothing moves once no picture has been drawn, and no hand has been on the page, for this long (page-telemetry.js). */
export const STILL_MS = 1000;
// While something moves, how long until it is asked again whether it still does; and how long a host may take to answer
const AGAIN_MS = 2000, ANSWER_MS = 20000;
// A stamp stands well within this much of the page (130 kB into it, after the styles and the markup), and is shorter than this
const READ_MAX = 1 << 20, STAMP_MAX = 400;
const STAMP = /__ORBIFLOW_BUILD__\s*=\s*"([^"]{1,64})"[^<]{0,60}?__ORBIFLOW_BUILD_TS__\s*=\s*"([^"]{1,64})"/;

/** A build by its name and the time it was made (ms), or null when one of the two is missing. */
export function stampOf(build, ts) {
  const at = Date.parse(ts || '');
  return build && Number.isFinite(at) ? { build: String(build), at } : null;
}

/** The stamp in a text that tools/build.mjs wrote: the page, or the file beside it. */
export function readStamp(text) {
  const m = STAMP.exec(String(text || ''));
  return m ? stampOf(m[1], m[2]) : null;
}

/**
 * Is `served` a newer build than the page's own? It was made later, and is another one: the same commit built once more
 * is the same page, unless it was built with changes that are in no commit (`abc1234@dirty`).
 */
export function isNewer(served, own) {
  if (!served || !own || !(served.at > own.at)) return false;
  return served.build !== own.build || /@.*\bdirty\b/.test(served.build);
}

/**
 * The address a host serves its newest page at, without the part a view is kept in. On GitHub Pages that is the page's
 * own. Spacesheep shows one version of the page for good, in a frame at `/v/<version>/`, and the newest at the root.
 */
export function servedAt(href) {
  let u;
  try { u = new URL(href); } catch { return ''; }
  if (u.protocol !== 'https:') return '';                    // (both hosts are; a file, or a server on one's own network, is not)
  u.hash = ''; u.search = '';
  if (u.hostname.endsWith('.spacesheep.app')) u.pathname = u.pathname.replace(/^\/v\/[0-9a-f]+\//i, '/');
  return u.href;
}

/**
 * The watch itself: `onNew(stamp)` once, when the host serves a newer build.
 *
 * `own` is the page's stamp and `at` the address the newest page is served at. `still()` says that nothing moves, and
 * `shown()` that the tab is in front. The clock and the fetch are the page's own unless a test gives others.
 */
export function createBuildWatch({
  own, at, still, shown, onNew,
  fetch: ask = (...a) => fetch(...a), now = () => performance.now(),
  setTimeout: later = (f, ms) => setTimeout(f, ms), clearTimeout: drop = (id) => clearTimeout(id),
}) {
  let timer = null, looked = -Infinity, look = null, found = null, on = false, looks = 0;

  function arm(ms) {
    if (timer !== null) drop(timer);
    timer = on ? later(tick, ms) : null;
  }

  function tick() {
    timer = null;
    if (!on || look || !shown()) return;                       // (the tab coming back to the front sets it going again)
    if (!found && now() - looked < LOOK_EVERY_MS) { arm(LOOK_EVERY_MS - (now() - looked)); return; }
    if (!still()) { arm(AGAIN_MS); return; }
    if (found) { const s = found; stop(); onNew(s); return; }  // (it was found as something began to move)
    askHost();
  }

  async function askHost() {
    looked = now(); looks++;
    const ctl = (look = new AbortController()), slow = later(() => ctl.abort(), ANSWER_MS);
    const opt = { cache: 'no-store', priority: 'low', signal: ctl.signal };
    try {
      const beside = await ask(new URL(STAMP_FILE, at).href, opt);
      if (beside.ok && isNewer(readStamp((await beside.text()).slice(0, READ_MAX)), own) && still() && shown()) {
        const page = await ask(at, opt);
        const served = page.ok ? await readHead(page, () => !still() || !shown()) : null;
        if (isNewer(served, own)) found = served;
      }
    } catch { /* no answer: it is asked again a minute later */ }
    drop(slow);
    if (look === ctl) look = null;
    if (on && shown()) arm(found ? 0 : LOOK_EVERY_MS);
  }

  /** The page's stamp, read as it comes in and no further: null when there is none, or when `leave()` says to stop. */
  async function readHead(res, leave) {
    const from = res.body && res.body.getReader ? res.body.getReader() : null;
    if (!from) return readStamp(await res.text());
    const text = new TextDecoder();
    let seen = 0, tail = '', stamp = null;
    for (;;) {
      const { done, value } = await from.read();
      if (done) break;
      seen += value.length;
      tail += text.decode(value, { stream: true });
      stamp = readStamp(tail);
      if (stamp || seen > READ_MAX || leave()) break;
      tail = tail.slice(-STAMP_MAX);
    }
    from.cancel().catch(() => {});
    return stamp;
  }

  function start() {
    if (on || !own || !at) return false;
    on = true;
    arm(FIRST_LOOK_MS);
    return true;
  }
  /** The tab went to the back, or the page sleeps: nothing is asked, and a look under way is given up. */
  function rest() {
    if (timer !== null) drop(timer);
    timer = null;
    if (look) look.abort();
  }
  /** It is in front again: a look as soon as one is due and nothing moves. */
  function back() { if (on && !look) arm(STILL_MS); }
  function stop() { on = false; rest(); }

  return { start, stop, rest, back, state: () => ({ on, looks, found }) };
}

/**
 * The button that says it. `btn` stays hidden until there is a newer build; a press loads that one, at the address the
 * page has when it is pressed (`beforeLeave` brings it up to date). `isLocal(host, protocol)` says which hosts are nobody's.
 */
export function mountBuildWatch({ btn, isLocal = () => false, still, asleep = () => false, beforeLeave = () => {}, win = typeof window === 'undefined' ? null : window }) {
  if (!btn || !win || isLocal(win.location.host, win.location.protocol)) return null;
  const own = stampOf(win.__ORBIFLOW_BUILD__, win.__ORBIFLOW_BUILD_TS__), at = servedAt(win.location.href);
  if (!own || !at) return null;
  const shown = () => win.document.visibilityState === 'visible' && !asleep();
  const watch = createBuildWatch({ own, at, still, shown, onNew: () => { btn.hidden = false; } });
  win.document.addEventListener('visibilitychange', () => (shown() ? watch.back() : watch.rest()));
  btn.addEventListener('click', () => {
    beforeLeave();
    const here = win.location, to = at + here.search + here.hash;
    // (the same address loads anew only when it is told to: another hash alone is no other page)
    if (here.href.split(/[?#]/)[0] === at) here.reload(); else here.replace(to);
  });
  watch.start();
  return watch;
}
