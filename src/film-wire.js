// film-wire.js — the solve of a time reversal and the store of films, put together: where a piece comes that wants a film it is looked for (film-store.js) and handed over, and where a solve had to find one itself that is put away for the next time.
//
//   fluid   the loop's { onFilm(fn), giveFilm(film), readFilm({ soon }) } (fluid-turn-solve.js)
//   up      () => { domain, set, engine, speed, grid }, what the film's word is told from (film-key.js)
//   calm    (go) => …: calls `go` once a moment has come for what may hold a picture up: the film is read off the card then

import { filmKey } from './film-key.js';
import { findFilm, keepFilm } from './film-store.js';
import { nowMs } from './browser.js';

/** Pieces that come faster than this are a slider's (ms): the last of them alone is looked for. */
const SLIDER_MS = 300;
const wordOf = (up) => { try { return filmKey(up()); } catch { return ''; } };

export function wireFilms(fluid, up, { store = { findFilm, keepFilm }, calm = (go) => setTimeout(go, 1500), now = nowMs, later = (go, ms) => setTimeout(go, ms), most } = {}) {
  let word = '', given = false, came = -Infinity;
  async function look(its) {
    if (its !== word) return;
    const film = await store.findFilm(its, { most });
    // (the piece may be another one by now, or its solve over)
    if (film && its === word && its === wordOf(up)) given = !!fluid.giveFilm(film);
  }
  function put(its) {
    if (its !== word || its !== wordOf(up)) return;
    fluid.readFilm({ soon: (film) => { if (film) store.keepFilm(its, film); } });
  }
  return fluid.onFilm((what) => {
    if (what === 'comes') {
      const at = now(), slid = at - came < SLIDER_MS, its = word = wordOf(up);
      came = at; given = false;
      if (its) { if (slid) later(() => { if (came === at) look(its); }, SLIDER_MS); else look(its); }
    } else if (what === 'ends' && word && !given) { const its = word; calm(() => put(its)); }
  });
}
