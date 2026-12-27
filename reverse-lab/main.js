// main.js — start here: the state of the page, its address, the ways that are there, and what joins the picture, the strips, the keys and the panel.
import '../src/frame-clock.js'; // first of all: Safari holds a page in a frame back to half its rate until a tap
import { createPainter } from './painter.js';
import { SHOWS, SPEEDS, createPanel } from './panel.js';
import { sceneOf } from './scene.js';
import { createSlices } from './slices.js';
import { calm, createStage } from './stage.js';
import { WAYS, createRack, needsOf } from './ways.js';
import { HOME, TROUBLE } from './words.js';

const INK = { both: 3, forward: 1, backward: 2 }; // what is shown, in the address and for the painters
const framed = window.parent !== window, finger = matchMedia('(pointer: coarse)');
const attempt = (act) => { try { return act(); } catch { return undefined; } }; // in a frame a browser may refuse to keep anything
const number = (text) => (text !== undefined && text !== '' && Number.isFinite(+text) ? +text : undefined), short = (x, digits = 4) => String(+x.toFixed(digits));

/** The page's state from an address; what an address does not name, or names wrongly, stays as at the start. */
export function read(hash, ways) {
  const said = Object.fromEntries(new URLSearchParams(hash.replace(/^#/, ''))), has = (id) => ways.some((w) => w.id === id), out = {};
  for (const side of ['left', 'right']) if (has(said[side])) out[side] = said[side];
  if (SPEEDS.some(([s]) => s === number(said.speed))) out.speed = number(said.speed);
  if (INK[said.show]) out.show = INK[said.show];
  if (said.run === 'back') out.back = true;
  const many = (text, n) => { const all = (text ?? '').split('_').map(number); return all.length === n && all.every((x) => x !== undefined) ? all : null; };
  const v = many(said.view, 3); if (v && v[2] >= 1 / 12 && v[2] <= 40) out.view = { pan: [v[0], v[1]], zoom: v[2] };
  const l = many(said.line, 3); if (l && l[2] > 0) out.line = { at: [l[0], l[1]], len: l[2] };
  const c = number(said.cut); if (c >= 0 && c <= 1) out.split = c;
  const at = number(said.at); if (at !== undefined) { out.at = at; out.playing = false; }
  return out;
}
/** And the address of a state. `now`: the moment at which it stands. */
export function write(s, now) {
  const out = [`left=${s.left}`, `right=${s.right}`, `speed=${s.speed}`];
  if (s.show !== 3) out.push(`show=${Object.keys(INK).find((k) => INK[k] === s.show)}`);
  if (s.back) out.push('run=back');
  if (s.view) out.push(`view=${s.view.pan.map((x) => short(x, 7)).join('_')}_${short(s.view.zoom)}`);
  if (s.split !== null) out.push(`cut=${short(s.split)}`);
  if (s.line) out.push(`line=${s.line.at.map((x) => short(x, 7)).join('_')}_${short(s.line.len, 7)}`);
  if (!s.playing) out.push(`at=${short(now)}`);
  return `#${out.join('&')}`;
}

/** makers: { createFilm, createDrops }, those of them that are there. */
export function start(makers) {
  const { body } = document, root = document.querySelector('main'), alert = document.querySelector('body > output'), from = (at) => document.querySelector(at)?.textContent;
  const data = JSON.parse(from('#scene')), has = (id) => !!document.querySelector(`[data-flow="${id}"]`);
  const ways = WAYS.filter((w) => { const { flows, maker } = needsOf(w); return flows.every(has) && (!maker || makers[maker]); });
  const shelf = { ...makers, flow: (id) => Uint8Array.from(atob(from(`[data-flow="${id}"]`).trim()), (c) => c.charCodeAt(0)) };
  const there = (id) => (ways.some((w) => w.id === id) ? id : ways[0].id);
  const START = { left: there('today'), right: there('traced'), speed: 1, back: false, show: 3, view: null, split: null, line: null };
  const state = { ...START, playing: !calm.matches, bare: false, ...read(location.hash, ways) };
  let rack = null, shut = false, saving = 0, settling = 0, seen = false, pace = 0, due = 0;

  const nameOf = (id) => ways.find((w) => w.id === id).name, say = (text) => { alert.textContent = text; }, fine = document.createElement('p');
  /** A way that fails says so for a while, and its side goes to one that does not. */
  function failed(id, why) {
    rack.refuse(id, why); say(TROUBLE.way(nameOf(id), why)); setTimeout(say, 12000, '');
    const other = ways.find((w) => rack.get(w.id))?.id ?? ways.find((w) => !rack.trouble(w.id))?.id; if (!other) return;
    for (const side of ['left', 'right']) if (state[side] === id) state[side] = other;
    order(); sync();
  }

  const stage = createStage({
    el: root, data, state, change, get: (id) => rack?.get(id) ?? null,
    ask: {
      rows: (gl, late) => slices.step(gl, late, failed),
      make(late) {
        if (!rack?.busy) return false;
        // Until both ways are on show it goes as fast as the card can. Then the strips have the next turn, and after them the other ways, beside a picture that moves only now and then, so that none comes late.
        const shows = [state.left, state.right].every((id) => rack.get(id)); if (shows && slices.busy) return true;
        if (shows && state.playing) { pace = late ? 0 : Math.min(0.5, pace + 0.005); due += pace; if (due < 1) return true; due -= 1; }
        const id = rack.step(shows ? 3 : 10, shows && state.playing); if (id) { if (rack.trouble(id)) failed(id, rack.trouble(id)); else { sync(); greet(); } }
        return rack.busy;
      },
      shown: (t) => slices.shown(t), placed: (x) => panel?.placed(x, stage.size[0]), failed, lost,
      fine(scale) { fine.textContent = scale < 1 ? `Drawn a little coarser, to keep up (${Math.round(100 * scale)} %)` : ''; },
      touched() { panel.shut(); },
    },
  });
  const slices = createSlices({ state, get: (id) => rack?.get(id) ?? null, stage, period: data.period, seek: (t) => { stage.seek(t); slices.sync(); save(); } });
  const act = {
    change, play: () => change({ playing: !state.playing }), step(n) { change({ playing: false }); stage.step(state.back ? -n : n); save(); },
    home: () => { change({ view: null, split: null, line: null }); stage.point(3000); }, point: () => { root.scrollIntoView({ block: 'nearest' }); stage.point(); }, copy,
    trouble: (id) => rack?.trouble(id), ready: (id) => !!rack?.get(id),
  };
  const panel = createPanel({ state, ways, act, strips: slices.el });
  fine.className = 'fine'; root.append(panel.names, fine); root.after(panel.deck); document.querySelector('aside').append(panel.sheet);

  /** What is wanted on the card: the two ways on show first, then the others in the order of the list. */
  function order() { rack?.want([state.right, state.left, ...ways.map((w) => w.id)]); }
  function sync() { body.classList.toggle('bare', state.bare); panel.sync(); slices.sync(); stage.place(); stage.wake(); }
  /** Everything that a hand or a key changes comes through here. `quietly`: it goes on changing, so the panel waits until it rests. */
  function change(patch, { quietly = false } = {}) {
    const other = ['left', 'right'].some((side) => side in patch && patch[side] !== state[side]);
    Object.assign(state, patch); if (other) order();
    if (other || 'bare' in patch) stage.sync({ afresh: true });
    if (quietly) { stage.place(); stage.wake(); slices.sync(); clearTimeout(settling); settling = setTimeout(sync, 150); } else sync();
    save();
  }
  /** Something is to be seen: his eye is led to the 4-fold centre, once. */
  function greet() { if (seen) return; seen = true; body.classList.remove('waits'); if (!state.view) stage.point(6000); }

  // ---- the address

  const link = () => (framed ? HOME : location.origin + location.pathname) + write(state, stage.now);
  let kept = location.hash;
  function keep() {
    const now = write(state, stage.now); if (now === kept) return; kept = now; attempt(() => history.replaceState(history.state, '', now));
    if (framed) window.parent.postMessage({ type: 'ss-hash', hash: now }, '*'); // the page round a frame of Spacesheep shows it too
  }
  /** The address follows once nothing has changed for a moment and nothing is held: the browser draws its bar for each new one, which costs a picture or two. */
  function save() { clearTimeout(saving); saving = setTimeout(() => (document.querySelector('.held') ? save() : keep()), 400); }
  async function copy() {
    keep(); const text = link();
    try { await navigator.clipboard.writeText(text); return true; } catch { /* a frame may not */ }
    const box = document.createElement('textarea'); box.value = text; box.style.cssText = 'position:fixed;opacity:0'; body.append(box); box.select(); const ok = attempt(() => document.execCommand('copy')); box.remove(); return !!ok;
  }
  addEventListener('hashchange', () => {
    if (location.hash === kept || location.hash.length < 2) return; kept = location.hash;
    const next = { ...START, playing: !calm.matches, ...read(location.hash, ways) }, { at } = next; delete next.at; Object.assign(state, next); order(); if (at !== undefined) stage.seek(at); stage.sync({ afresh: true }); sync();
  });
  addEventListener('pagehide', keep);

  // ---- the keys

  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape') { panel.shut(); return; }
    const on = e.target.closest?.('button, a, [role=slider]'), letters = {
      ' ': () => act.play(), '.': () => act.step(1), ',': () => act.step(-1), b: () => change({ back: !state.back }), h: act.home, p: () => change({ bare: !state.bare }),
      ArrowLeft: () => change({ split: Math.max(0, stage.split - 12 / stage.size[0]) }, { quietly: true }), ArrowRight: () => change({ split: Math.min(1, stage.split + 12 / stage.size[0]) }, { quietly: true }),
    }, does = letters[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (!does || (e.repeat && !/^(Arrow|[.,])/.test(e.key)) || (e.key === ' ' && on && on.matches('button, a'))) return; // a key with the focus has the space bar
    e.preventDefault(); does();
  });
  // a mouse leaves the keyboard with the picture, whichever key it presses
  addEventListener('mousedown', (e) => { if (framed) window.focus(); if (e.target.closest?.('.deck button, .sheet button')) e.preventDefault(); });

  // ---- the card

  function open() {
    const gl = stage.open(); if (!gl) { cannot(TROUBLE.webgl); return; }
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) { cannot(TROUBLE.floats); return; }
    if (gl.getParameter(gl.MAX_3D_TEXTURE_SIZE) < 512) { cannot(TROUBLE.size); return; }
    try {
      const scene = sceneOf(data), { width: w, height: h } = stage.canvas, painter = createPainter(gl, scene, { w, h, small: finger.matches });
      rack = createRack({ gl, scene, painter, shelf, room: finger.matches ? 4 : 9 }); order(); stage.begin(); if (state.at !== undefined) { stage.seek(state.at); delete state.at; }
    } catch (e) { cannot(TROUBLE.start(e.message || String(e))); }
  }
  /** No picture here. The words and the list stand. */
  function cannot(why) { shut = true; body.classList.add('blind'); body.classList.remove('waits'); say(why); }
  /** A browser may take the card away, a phone from a page left in the background, and give it back empty. */
  function lost(gone) { slices.forget(gone); if (gone) { rack = null; say(TROUBLE.lost); panel.sync(); } else if (!shut) { say(''); open(); sync(); } }

  sync();
  // The page is seen first, and then the card is asked: its programs take a moment to build.
  requestAnimationFrame(() => setTimeout(() => { open(); sync(); }));
  window.lab = { state, stage, slices, panel, change, ways, link, get rack() { return rack; } }; // for the console and the checks
}
