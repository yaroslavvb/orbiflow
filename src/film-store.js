// film-store.js — where the films of the flow are kept (film-pack.js has what a file of one is, film-key.js the word that it goes by): in the browser, once a view has been solved here, and beside the page, in films/, for the views that people open most.
//
//   findFilm(key)         the film, or null. From the browser's own store, or fetched from beside the page where the page has it. The page holds the list of those (film-list.js), so that nothing is asked of any server for a view that has none; and with no key, nothing at all is done
//   keepFilm(key, film)   puts a film into the browser's store, a little at a time beside the page's pictures; gives whether it is there. At most KEPT of them stay, those that were last asked for
//
// Neither ever throws or waits for long. A browser may have no store for the page (a private window, a frame whose cookies are blocked), or one that never answers; a page opened as a file can fetch nothing; and a server may answer with a page of its own: then there is no film, and the view is solved as ever.

import { createRest } from './in-steps.js';
import { packSteps, unpackSteps } from './film-pack.js';
import { isFilmKey } from './film-key.js';
import { SHIPPED } from './film-list.js';

/** So many films stay in the browser, of some 100 kB each. */
export const KEPT = 24;
const NAME = 'orbiflow-films', FILMS = 'films';
/** How long the browser's store may take to answer, and the server (ms). */
const STORE_MS = 1500, SERVER_MS = 12000;
/** A step of the work for a view that waits, and one of what is only being put away; and how long that rests between two (ms). */
const FAST_MS = 8, SLOW_MS = 2, SLOW_REST_MS = 12;

const none = () => null;
/** The promise, or null after so long. */
const within = (promise, ms) => new Promise((done) => { const late = setTimeout(done, ms, null); promise.then(done, () => done(null)).finally(() => clearTimeout(late)); });
/** Lets the browser do what waits, and goes on. */
function breath() {
  if (typeof MessageChannel !== 'function') return new Promise((go) => setTimeout(go, 0));
  return new Promise((go) => { const { port1, port2 } = new MessageChannel(); port1.onmessage = () => { port1.close(); go(); }; port2.postMessage(0); });
}
async function inTurns(steps, rest) { for (;;) { const { done, value } = steps.next(); if (done) return value; await rest(); } }

/**
 * The store. What it stands on is the page's own unless a test gives others: `idb` the browser's database, `ask` its fetch, `base` the address that films/ stands beside, `shipped` the words of the films there.
 */
export function createFilmStore({
  idb = () => globalThis.indexedDB, ask = (...a) => fetch(...a), base = () => globalThis.document?.baseURI || '', shipped = SHIPPED, kept = KEPT, patience = STORE_MS,
} = {}) {
  let opening = null;

  /** The database, or null where there is none to be had. */
  function open() {
    opening ||= within(new Promise((done, fail) => {
      const asked = idb().open(NAME, 1);
      asked.onupgradeneeded = () => asked.result.createObjectStore(FILMS, { keyPath: 'key' }).createIndex('at', 'at');
      asked.onsuccess = () => { const db = asked.result; db.onversionchange = () => { db.close(); opening = null; }; db.onclose = () => { opening = null; }; done(db); };
      asked.onerror = asked.onblocked = fail;
    }), patience);
    return opening;
  }
  /** One turn at the films: what `use(films, answer)` answers, or null. */
  async function films(mode, use) {
    const db = await open();
    if (!db) return null;
    return within(new Promise((done, fail) => {
      const turn = db.transaction(FILMS, mode);
      let said = null;
      turn.oncomplete = () => done(said);
      turn.onerror = turn.onabort = fail;
      use(turn.objectStore(FILMS), (x) => { said = x; });
    }), patience);
  }
  const has = (key) => films('readonly', (all, say) => { all.count(key).onsuccess = (e) => say(e.target.result > 0); }).catch(none);
  /** The bytes of a film; it is then the last that was asked for. */
  const read = (key) => films('readwrite', (all, say) => {
    all.get(key).onsuccess = ({ target: { result } }) => { if (!(result?.bytes instanceof Uint8Array)) return; say(result.bytes); all.put({ ...result, at: Date.now() }); };
  }).catch(none);
  /** Puts them in, and takes out what is over the most, the longest untouched first. */
  const write = (key, bytes) => films('readwrite', (all, say) => {
    all.put({ key, bytes, at: Date.now() }); say(true);
    all.count().onsuccess = ({ target: { result } }) => {
      let over = result - kept;
      if (over > 0) all.index('at').openCursor().onsuccess = ({ target: { result: at } }) => { if (!at || over <= 0) return; if (at.primaryKey !== key) { at.delete(); over--; } at.continue(); };
    };
  }).catch(none);
  const forget = (key) => films('readwrite', (all) => { all.delete(key); }).catch(none);

  /** The bytes of a film that stands beside the page, or null. */
  async function fetched(key) {
    try {
      const at = new URL(`films/${key}.bin`, base());
      if (!/^https?:$/.test(at.protocol)) return null;
      const stop = new AbortController(), late = setTimeout(() => stop.abort(), SERVER_MS);
      try { const got = await ask(at.href, { signal: stop.signal }); return got.ok ? new Uint8Array(await got.arrayBuffer()) : null; } finally { clearTimeout(late); }
    } catch { return null; }
  }
  const unpacked = async (bytes, most) => { try { return bytes && await inTurns(unpackSteps(bytes, { most, rest: createRest(FAST_MS) }), breath); } catch { return null; } };

  return {
    /** `most`: no side of it needs more cells (film-pack.js, unpackSteps). */
    async findFilm(key, { most } = {}) {
      if (!isFilmKey(key)) return null;
      const had = await read(key), film = await unpacked(had, most);
      if (film) return film;
      if (had) await forget(key);
      if (!shipped.has(key)) return null;
      const bytes = await fetched(key), its = await unpacked(bytes, most);
      if (its) write(key, bytes);
      return its;
    },
    async keepFilm(key, film) {
      if (!isFilmKey(key) || !film) return false;
      if (await has(key)) return true;
      if (!await open()) return false;                       // (nothing is worked out for a store that is not there)
      try {
        const bytes = await inTurns(packSteps(film, { rest: createRest(SLOW_MS) }), () => new Promise((go) => setTimeout(go, SLOW_REST_MS)));
        return !!bytes && !!await write(key, bytes);
      } catch { return false; }
    },
  };
}

const store = createFilmStore();
export const { findFilm, keepFilm } = store;
