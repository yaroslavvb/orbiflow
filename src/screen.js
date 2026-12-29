// screen.js — Loopback SSE link to native display-present monitor (tools/frame-truth/present-live.mjs).
// Receives hello/displays, beat (for min-offset clock sync), and skip events ('held' | 'lost') on http://127.0.0.1:8949/events,
// and mac: how much of a core that Mac's own compositor has, which tells whose a skip of the screen's is.

export const SCREEN_URL = 'http://127.0.0.1:8949';
const RETRY_MS = [2000, 4000, 8000, 16000, 30000];        // (a helper that is not there is asked again, less and less often)
const BEAT_MS = 2000;                                     // (no beat for this long: the helper's counters are not judging)
const MAC_MS = 5000;                                      // (how busy the Mac is comes every two seconds: a word older than this is of another time)

const LOOPBACK = 'http://127.0.0.1:';                     // (this computer, and the only address the page ever makes)
/**
 * Whether a visit listens when its address says nothing of the screen. `kept` is what this browser was last told:
 * '1' to listen, '0' not to. Told nothing, his own Macs listen (his word, 23 Dec 2026), in Chrome: the helper runs on
 * a Mac, and Safari does not let a secure page reach it.
 */
export function screenByDefault({ kept = null, owner = false, ua = '', touch = 0 } = {}) {
  if (kept !== null) return kept === '1';
  return owner && /Macintosh/.test(ua) && /Chrome\//.test(ua) && !(touch > 1);
}

/**
 * A helper's address on this computer, from a port number or from http://127.0.0.1:PORT (or localhost). Anything
 * else is refused: the page asks no other machine.
 */
export function screenUrlOf(v) {
  const m = /^(?:http:\/\/(?:127\.0\.0\.1|localhost):)?(\d{2,5})\/?$/.exec(String(v == null ? '' : v));
  const port = m ? Number(m[1]) : 0;
  return port >= 80 && port <= 65535 ? LOOPBACK + port : null;
}

/**
 * Which of the helper's displays holds the point (cx, cy), in points from the main display's top left; null if none
 * does (the helper may watch one display only: another display's skips are not this window's).
 */
export function pickDisplay(displays, cx, cy) {
  if (!displays || !displays.length) return null;
  for (const d of displays) if (cx >= d.x && cx < d.x + d.w && cy >= d.y && cy < d.y + d.h) return d;
  return null;
}

/** The helper's clock against the page's: the smallest of (arrived - sent) over the last `keep` messages. */
export function createClockMap(keep = 40) {
  const buf = [];
  return {
    note(sent, arrived) { if (sent > 0 && arrived > 0) { buf.push(arrived - sent); if (buf.length > keep) buf.shift(); } },
    get offset() { return buf.length ? Math.min(...buf) : null; },
    reset() { buf.length = 0; },
  };
}

const PATCH = [320, 200], LEAST = 32;                      // points: what the helper looks at of a picture, half of a small one
/**
 * Where on the screens the middle of a picture is, for the helper to look at (`--picture`, tools/frame-truth): a patch in points from
 * the main display's top left. `box`: the picture's place in the page. Null in a frame, which cannot know where it stands.
 */
export function patchOf(box, win = typeof window === 'undefined' ? null : window) {
  if (!box || !win || win.top !== win || !(win.innerWidth > 0) || Math.min(box.width, box.height) < 2 * LEAST) return null;
  const zoom = Math.abs(win.outerWidth - win.innerWidth) <= 2 ? 1 : win.outerWidth / win.innerWidth;      // (the browser's own zoom: a page's px are so many points)
  const x = win.screenX + zoom * (box.x + box.width / 2), y = win.screenY + win.outerHeight - zoom * win.innerHeight + zoom * (box.y + box.height / 2);
  const w = Math.round(Math.min(PATCH[0], zoom * box.width / 2)), h = Math.round(Math.min(PATCH[1], zoom * box.height / 2));
  return { x: Math.round(x - w / 2), y: Math.round(y - h / 2), w, h };
}

/** A share of a core, 1 for a whole one. (More than ten is no reading.) */
const isShare = (x) => Number.isFinite(x) && x >= 0 && x <= 10;

const middleOfWindow = () => (typeof window === 'undefined' ? [0, 0] : [window.screenX + window.outerWidth / 2, window.screenY + window.outerHeight / 2]);

/**
 * The link to the helper. `patch()` says where the page's own picture is, and how many refreshes each has ({ x, y, w, h, every }, or null):
 * a helper that may look at it tells of that picture (`picture`), and one that may not, of its own squares. onHeld(t, n, how, displayHz, picture) is called for each refresh at which the page's display did not show the
 * frame that was due (t on the page's clock; how: 'held' or 'lost') and answers whether the page counted it;
 * onChange() when the state changes; onMac(share) at each word of how much of a core the Mac's own compositor had since the one before.
 * Nothing happens until set(true).
 */
export function createScreenLink({ onHeld = () => false, onChange = () => {}, onMac = () => {}, now = () => performance.now(), where = middleOfWindow, patch = () => null, Source = typeof EventSource === 'function' ? EventSource : null, timers = globalThis, log = 40 } = {}) {
  let url = SCREEN_URL, asked = false, paused = false, es = null, open = false, everOpen = false, tries = 0, retry = 0, watch = 0;
  let displays = [], mine = null, of = 0, picture = false, flow = true, lookedAt = '', beatAt = -1e9, said = 'off', compositor = null, macAt = -1e9;
  const clock = createClockMap(), beats = new Map();
  let announced = null;
  let tally = { told: 0, counted: 0, atRest: 0, alone: 0, elsewhere: 0 }, events = [];

  // (watching only once a beat has set the helper's clock against the page's: a skip told before that could not be placed)
  const state = () => (!asked ? 'off' : !Source ? 'absent' : open ? (clock.offset === null ? 'asking' : mine && of > 0 && now() - beatAt < BEAT_MS ? 'watching' : 'blind') : everOpen || tries > 0 ? 'absent' : 'asking');
  function changed() {
    const s = state();
    const what = picture ? mine : mine?.id;
    if (s !== said || announced !== what) { said = s; announced = what; onChange(s); }
  }
  function place() {
    const [cx, cy] = where();
    mine = pickDisplay(displays, cx, cy);
    // A monitor listed at startup may no longer be judging. Only an
    // actual heartbeat on this display can light its ring.
    const beat = mine && beats.get(mine.id);
    of = beat ? beat.of : 0;
    picture = !!beat && beat.picture;
    flow = !beat || beat.flow;
    beatAt = beat ? beat.at : -1e9;
  }
  function onMessage(ev) {
    let m;
    try { m = JSON.parse(ev.data); } catch { return; }
    const t = now();
    if (m.t === 'hello' || m.t === 'displays') {
      displays = Array.isArray(m.displays) ? m.displays : [];
      beats.clear();
      place();
    } else if (m.t === 'beat') {
      clock.note(m.nowMs, t);
      if (m.nowMs > 0 && displays.some(d => d.id === m.display)) {
        beats.set(m.display, { at: t, of: m.watching === false ? 0 : m.of || 0, picture: m.by === 'picture', flow: m.flow !== false });
      }
      place();
    } else if (m.t === 'skip') {
      place();
      changed();
      if (!mine || m.display !== mine.id) { tally.elsewhere++; return; }
      const off = clock.offset;
      if (state() !== 'watching' || !(m.atMs > 0)) return;
      const at = m.atMs + off, n = Math.max(1, Math.round(m.n) || 1), how = m.how === 'lost' ? 'lost' : 'held', all = m.seen >= m.of && m.of > 0;
      tally.told++;
      let counted = false;
      if (!all) tally.alone++;
      else { counted = !!onHeld(at, n, how, mine.hz || 0, m.by === 'picture'); if (counted) tally.counted++; else tally.atRest++; }
      events.push({ at, n, how, seen: m.seen, of: m.of, counted, heardAt: t });
      if (events.length > log) events.shift();
    } else if (m.t === 'mac' && isShare(m.compositor)) {
      compositor = m.compositor; macAt = t;
      for (const e of events) if (e.compositor === undefined && t - e.heardAt < MAC_MS) e.compositor = compositor;      // (what was lost since the last word was lost under this)
      onMac(compositor);
    }
    changed();
  }
  function close() {
    if (es) { es.onopen = es.onmessage = es.onerror = null; try { es.close(); } catch { /* gone */ } es = null; }
    open = false;
    displays = []; mine = null; of = 0; picture = false; beats.clear(); clock.reset();
  }
  /**
   * What the helper has told of the Mac itself, and nothing where it has told nothing: the share of a core that its compositor has now, and
   * the one that it had while it left out what the page has counted, on the average. (null: not known.)
   */
  function ofMac() {
    if (compositor === null) return {};
    const lost = events.filter((e) => e.counted && e.compositor !== undefined);
    return { compositor: now() - macAt < MAC_MS ? compositor : null, compositorAtLoss: lost.length ? lost.reduce((sum, e) => sum + e.compositor, 0) / lost.length : null };
  }
  const patchWords = () => { const p = patch(); return p ? `?${new URLSearchParams(p)}` : ''; };
  function connect() {
    timers.clearTimeout(retry); retry = 0;
    if (!asked || paused || es || !Source) return;
    let src;
    lookedAt = patchWords();
    try { src = new Source(`${url}/events${lookedAt}`); } catch { src = null; }
    if (!src) { tries++; changed(); return; }
    es = src;
    src.onopen = () => { open = true; everOpen = true; tries = 0; changed(); };
    src.onmessage = onMessage;
    // (the browser would ask again by itself every few seconds for ever, each time with a line in the console: this asks, less and less often)
    src.onerror = () => {
      close();
      const wait = RETRY_MS[Math.min(tries, RETRY_MS.length - 1)];
      tries++;
      if (asked && !paused) retry = timers.setTimeout(connect, wait);
      changed();
    };
  }
  function set(on, at = null) {
    const u = at ? screenUrlOf(at) : null;
    if (at && !u) return false;
    if (u && u !== url) { url = u; close(); everOpen = false; }
    asked = !!on;
    tries = 0;
    timers.clearInterval(watch); watch = 0;
    if (asked) {
      // (a helper that stops answering without closing the line: the beats stop, and the mark must say so)
      watch = timers.setInterval(() => {
        if (!open) return;
        // (the window was moved, or another pane is in front: the helper is told where the picture is now)
        if (patchWords() !== lookedAt) { close(); connect(); }
        place(); changed();
      }, 1000);
      if (watch && typeof watch.unref === 'function') watch.unref();
      connect();
    } else { timers.clearTimeout(retry); retry = 0; close(); everOpen = false; }
    changed();
    return true;
  }
  return {
    set,
    /** The page is out of sight: let go of the helper (it then puts its counters away), and ask again when seen. */
    pause() { if (paused) return; paused = true; timers.clearTimeout(retry); retry = 0; close(); changed(); },
    resume() { if (!paused) return; paused = false; tries = 0; connect(); changed(); },
    reset() { tally = { told: 0, counted: 0, atRest: 0, alone: 0, elsewhere: 0 }; events = []; },
    state,
    stats() {
      return {
        asked, state: state(), url,
        display: mine ? { id: mine.id, name: mine.name || '', hz: mine.hz || 0 } : null, counters: of, picture, flow,      // (flow: it sees a picture move there)
        // on this display, since the last reset: what the helper told of; of that, what the page counted as a skip,
        // what fell while the page was at rest, and what one counter alone saw (not handed on); and what it told of
        // other displays
        told: tally.told, counted: tally.counted, atRest: tally.atRest, alone: tally.alone, elsewhere: tally.elsewhere,
        clockOffsetMs: clock.offset, events: events.map((e) => ({ ...e })), ...ofMac(),
      };
    },
  };
}
