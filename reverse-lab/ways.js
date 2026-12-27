// ways.js — the ways that the lab sets beside each other, and how they are made ready on the card. A way is a flow (flows/<flow>.bin: how the wind of both kinds of jets is found) and an ink (how the ink is
// found in it).
//   traced   painter.js: each pixel goes back along the wind to the jet that its ink came from; the ink to be caught is the same, asked at the mirrored place and moment
//   today    film.js: as Orbiflow has it on Sun 27 Dec 2026: 36 pictures of the ink a period, carried by the flow of the jets that blow, faded into one another
//   wind     film.js: the same pictures, carried by the whole wind
//   one      film.js: one picture at a time, carried by the whole wind, and the ink that is new since then laid on the way
//   drops    drops.js: drops that go with the wind, from the mouth where they come out to where they are gone

import { unpack } from './flows.js';

export const WAYS = [
  { id: 'today', flow: 'app', ink: 'today', name: 'Orbiflow today' },
  { id: 'wind', flow: 'app', ink: 'wind', name: 'Same film, whole wind' },
  { id: 'one', flow: 'app', ink: 'one', name: 'One picture at a time' },
  { id: 'traced', flow: 'app', ink: 'traced', name: 'Traced' },
  { id: 'wild', flow: 'wild', ink: 'traced', name: 'Wild water' },
  { id: 'loop', flow: 'loop', ink: 'traced', name: 'The whole loop at once' },
  { id: 'whirls', flow: 'whirls', ink: 'traced', name: 'Whirls' },
  { id: 'honey', flow: 'honey', ink: 'traced', name: 'Honey' },
  { id: 'drawn', flow: 'drawn', ink: 'traced', name: 'Drawn eddies' },
  { id: 'drops', flow: 'app', ink: 'drops', name: 'Drops' },
];

/** What a way needs beside the painter: its flows, and the file that draws its ink with the name of what makes it. */
export function needsOf({ flow, ink }) {
  if (ink === 'traced') return { flows: [flow], file: '', maker: '' };
  if (ink === 'drops') return { flows: [flow], file: 'drops.js', maker: 'createDrops' };
  return { flows: [flow, `${flow}-blown`], file: 'film.js', maker: 'createFilm' };
}

/** What a maker gives: an answer at once, or a generator that gives it at its end and may rest on the way. */
function* at(made) { return made && typeof made.next === 'function' ? yield* made : made; }

/**
 * The ways on the card. They are made ready a little at a time, those on show first, and what was used last is kept.
 *   shelf: what the page has: { flow(id) → the bytes of a flow's file, createFilm, createDrops }
 *   room:  how many things (a flow, a film) may lie on the card, each some hundred megabytes
 */
export function createRack({ gl, scene, painter, shelf, room = 8 }) {
  const things = new Map(), makers = {}, bad = new Map(); let wish = [], clock = 0, mark = null, since = 0, few = 2;
  const wayOf = (id) => WAYS.find((w) => w.id === id);
  /** The names of what a way needs on the card, in the order in which it is made. */
  const partsOf = (id) => { const { flows, file } = needsOf(wayOf(id)); return file ? [...flows, `${file} ${flows.join(' ')}`] : flows; };
  const ready = (id) => partsOf(id).every((k) => things.get(k)?.on);

  function* flow(id) { const book = unpack(shelf.flow(id)); yield; return yield* at(painter.making ? painter.making(book) : painter.ready(book)); }
  function* inks(maker, from) { const it = makers[maker] ??= shelf[maker](gl, scene, painter), flows = from.map((k) => things.get(k).on); yield; return yield* at(it.making ? it.making(...flows) : it.ready(...flows)); }

  /** What has not been used for the longest time goes when there is no more room, and with it what was made of it. */
  function tidy(id) {
    const need = new Set([id, ...wish.slice(0, 2)].flatMap(partsOf)), more = () => [...need].filter((k) => !things.has(k)).length;
    const drop = (k) => { const t = things.get(k); if (!t) return; for (const other of [...things.keys()]) if (other !== k && other.split(' ').includes(k)) drop(other); things.delete(k); t.it?.return?.(); if (t.on) t.free(t.on); };
    while (things.size + more() > room) { const old = [...things].filter(([k]) => !need.has(k)).sort((a, b) => a[1].used - b[1].used)[0]; if (!old) return; drop(old[0]); }
  }
  /** Whether a way finds room beside all that is wanted sooner. Otherwise it is only made when it is asked for. */
  const fits = (id) => new Set(wish.slice(0, wish.indexOf(id) + 1).flatMap(partsOf)).size <= room;
  const next = () => wish.find((id, k) => !bad.has(id) && !ready(id) && (k < 2 || fits(id)));

  return {
    /** The ways that are wanted, the most urgent first: those on show, and then those that may be asked for next. */
    want(ids) { wish = [...new Set(ids)]; },
    /** What draws a way, or null while it is not ready: draw({ t, view, w, h, kinds, clip, … }). */
    get(id) {
      if (bad.has(id) || !ready(id)) return null;
      const parts = partsOf(id).map((k) => things.get(k)), { ink } = wayOf(id), { maker } = needsOf(wayOf(id)); for (const t of parts) t.used = ++clock;
      return maker ? (o) => makers[maker].draw(parts.at(-1).on, { ...o, way: ink }) : (o) => painter.draw(parts[0].on, o);
    },
    /** Why a way cannot be drawn here. */
    trouble: (id) => bad.get(id),
    /** One that has failed while it was drawn. */
    refuse(id, why) { bad.set(id, why); },
    get busy() { return !!next(); },
    /**
     * Goes on with what is wanted for so many milliseconds. The card gets no more work in a frame than it has done by the next one: a maker that paces itself yields true when that is so, and of one that
     * yields nothing a few pieces are taken, more of them as long as they are done in time. `gentle`: one piece at the most, beside a picture that moves. The answer is the id of a way that has become ready
     * or has failed, or null.
     */
    step(ms, gentle = false) {
      const t = performance.now(), id = next(); if (!id) return null;
      if (mark) { if (gl.clientWaitSync(mark, 0, 0) === gl.TIMEOUT_EXPIRED) return null; gl.deleteSync(mark); mark = null; few = t - since < 20 ? Math.min(40, 1.5 * few) : t - since > 34 ? Math.max(1, few / 2) : few; }
      let n = 0, enough = false;
      do {
        const k = partsOf(id).find((name) => !things.get(name)?.on); if (!k) return id;
        try {
          if (!things.has(k)) { tidy(id); const { flows, maker } = needsOf(wayOf(id)); things.set(k, k.includes(' ') ? { on: null, used: ++clock, it: inks(maker, flows), free: (one) => makers[maker].free?.(one) } : { on: null, used: ++clock, it: flow(k), free: (one) => one.free?.() }); }
          const one = things.get(k), { done, value } = one.it.next(); if (done) one.on = value || {}; else if (value === true) enough = true; else if (value === undefined) n++;
        } catch (e) { things.delete(k); bad.set(id, e.message || String(e)); return id; }
      } while (!enough && n < (gentle ? 1 : few) && performance.now() < t + ms);
      if (n) { mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); since = t; gl.flush(); }
      return ready(id) ? id : null;
    },
  };
}
