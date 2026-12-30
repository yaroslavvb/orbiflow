// figures.js — the figures of the tutorial. The text has an empty <figure data-fig="…"> for each one; this fills it
// above its caption.
//
// One stage serves the whole page, for a phone should hold one WebGL context. It goes to the figure that is most in
// view, and the figure it leaves keeps its last picture. Before that a figure shows a picture made beforehand
// (posters.mjs), at the moment where its film will go on. A figure has a state and a clock of its own and is a source
// for the controls beside it (../stage/controls.js), so they work before the stage has come: they call it.
import { createStage } from '../stage/stage.js';
import { choiceRow, deck, onlyStops, scrubOn } from '../stage/controls.js';
import { makeWorker } from '../stage/make-worker.js';
import { T, real, toLink } from '../stage/model.js';
import { FILMS, MEETINGS, STRIPS, stripFile } from './films.js';
import { RECIPES } from './recipes.js';
import { settleChart } from './charts.js';
import { particles } from './particles.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
function make(tag, name, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  if (name) e.className = name;
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  e.append(...kids);
  return e;
}
/** A phone may draw ▶ and ◀ as coloured emoji. The mark after them asks for the plain sign. */
const plain = (words) => words.replace(/[▶◀]/g, '$&\uFE0E');
const picture = (file, alt = '', more = {}) =>
  make('img', '', { src: `posters/${file}.webp`, alt, loading: 'lazy', decoding: 'async', draggable: 'false', ...more });
/** A figure's first picture. A phone has its own, drawn on a small stage with the same pen. */
const first = (id, alt) => make('picture', '', {},
  make('source', '', { media: '(max-width: 592px)', srcset: `posters/${id}-s.webp` }),
  picture(id, alt, id === 'hero' ? { loading: 'eager' } : {}));

// ---- the stage, and whose it is
const BLANK = { block: false, cut: undefined, at: undefined, dir: 1, stirs: [] };
const figs = [];
let stage = null, broken = false; // broken: there is no WebGL 2 here, and the made pictures stay
let holder = null, here = false;  // the figure that has the stage, and whether its own film is on it yet
let asked = 0, lost = false;      // from when it may be shown there; whether the graphics chip is gone

function lend(fig) {
  if (holder === fig || broken) return;
  const last = holder, state = structuredClone(fig.state), old = stage;
  last?.part();
  holder = fig; here = false; asked = Infinity;
  if (!stage && !build(state)) return;
  fig.lens.append(stage.el);
  stage.el.inert = fig.fixed;
  if (old) {
    stage.el.classList.remove('here');
    stage.pause();
    stage.set({ ...BLANK, ...state }, { keepTime: false, unseen: true });
  }
  stage.seek(fig.now);
  requestAnimationFrame(() => { asked = performance.now(); });
  last?.tell('play');
  fig.tell('play');
}

function build(state) {
  try {
    stage = createStage({ state, makeWorker, edit: 'flip', playing: false });
  } catch {
    broken = true; holder = null;
    document.documentElement.classList.add('no-stage');
    return false;
  }
  stage.on(heard);
  // when a phone takes the graphics chip away the picture beneath stands in, until the stage has it back
  const ink = stage.el.querySelector('canvas');
  ink.addEventListener('webglcontextlost', () => { here = false; lost = true; stage.el.classList.remove('here'); });
  ink.addEventListener('webglcontextrestored', () => { lost = false; });
  return true;
}

/** What the stage tells goes to the figure that has it. It is shown when that figure's film is on it. */
function heard(kind) {
  if (kind === 'time' && !here && !lost && performance.now() > asked && !stage.solving) {
    here = true; stage.el.classList.add('here'); watch(); holder.tell('film');
  }
  holder.tell(kind);
}
// ---- which figure is most in view
let timer = 0, next = null;
const later = () => { timer ||= setTimeout(look, 120); };
/** How much of a frame is in view, and how far it is from the middle of the screen. */
function seen({ frame }) {
  const { top, bottom, height } = frame.getBoundingClientRect(), h = innerHeight;
  return { part: Math.max(0, Math.min(bottom, h) - Math.max(top, 0)) / Math.min(height, h), aside: Math.abs((top + bottom) / 2 / h - 0.5) };
}
function look() {
  timer = 0;
  let best = null, most = 0;
  for (const fig of figs) {
    const { part, aside } = seen(fig), worth = part - 0.3 * aside + (fig === holder ? 0.15 : 0);
    if (part > 0.25 && worth > most) { best = fig; most = worth; }
  }
  // not lent to every figure that is scrolled past, only to one that is still the best a moment later
  if (best && best !== holder) { if (best === next || !stage) lend(best); else { next = best; later(); } }
  if (here) watch();
}
/** A film runs only while some of it is in view. */
function watch() {
  const on = seen(holder).part > 0;
  if (!on && stage.playing) stage.pause(); else if (on && holder.wants && !stage.playing) stage.play();
}

// ---- a live figure
function live(el, id) {
  const film = FILMS[id], { shape, trim: [top, bottom, side] = [0, 0, 0] } = film, listeners = new Set();
  let own = film.state(), time = film.at;
  const still = make('div', 'stage still', {}, first(id, film.alt)), lens = make('div', 'fig-lens', {}, still);
  const frame = make('div', 'fig-frame', {}, lens);
  // the stage is larger than its frame by what is trimmed
  const high = 1 - top - bottom, wide = 1 - 2 * side, per = (v) => `${(-100 * v).toFixed(3)}%`;
  lens.style.inset = `${per(top / high)} ${per(side / wide)} ${per(bottom / high)}`;
  frame.style.setProperty('--wide', (shape[0] * wide) / high); frame.style.setProperty('--tall', (shape[1] * wide) / high);

  const fig = {
    id, el, frame, lens, wants: !calm, fixed: !!film.fixed,
    get state() { return holder === fig ? stage.state : own; },
    get now() { return holder === fig && here ? stage.now : time; },
    get playing() { return holder === fig && fig.wants; },
    get way() { return holder === fig && here ? stage.way : fig.state.dir; },
    get verdict() { return holder === fig && here ? stage.verdict : null; },
    on(f) { listeners.add(f); return () => listeners.delete(f); },
    tell(kind) { for (const f of listeners) f(kind, fig); },
    set(patch) { if (holder === fig) stage.set(patch); else { Object.assign(own, patch); lend(fig); fig.tell('state'); } },
    play() { fig.wants = true; lend(fig); if (here) stage.play(); fig.tell('play'); },
    pause() { fig.wants = false; if (holder === fig) stage.pause(); fig.tell('play'); },
    goOn() { fig.wants = true; if (holder === fig) fig.play(); }, // the hand that held the film lets go: the stage stays where it is by now
    seek(t) { if (broken) return; time = t; if (holder === fig) stage.seek(t); else { fig.wants = false; lend(fig); } fig.tell('time'); }, // he looks for a moment: it stays there
    /** The stage goes elsewhere: keep the state, the moment and the last picture. */
    part() {
      own = structuredClone(stage.state); delete own.at;
      if (!here) return;
      time = stage.now;
      const jets = stage.el.querySelector('.jets').cloneNode(true);
      jets.setAttribute('aria-hidden', true);
      for (const g of jets.querySelectorAll('[tabindex]')) g.removeAttribute('tabindex');
      const last = stage.poster();
      last.setAttribute('role', 'img'); last.setAttribute('aria-label', film.alt);
      still.replaceChildren(last, jets);
    },
  };

  // a press on a jet is the stage's own; anywhere else it plays and pauses, or stirs
  const onJet = (e) => holder === fig && e.target.closest('.jet');
  let from = [0, 0];
  frame.addEventListener('pointerdown', (e) => { from = [e.clientX, e.clientY]; if (!onJet(e) || onlyStops(e)) e.stopPropagation(); }, true);
  frame.addEventListener('click', (e) => {
    if (onJet(e) || Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 8) return;
    const away = holder !== fig || !here, curl = e.target.closest('.stage:not(.still) .stir');
    const box = lens.getBoundingClientRect(), at = [e.clientX - box.left, e.clientY - box.top];
    lend(fig);
    if (!stage) return;
    const far = (j) => { const [x, y] = stage.toPx(j.x - 0.09 * Math.cos(j.angle), j.y - 0.09 * Math.sin(j.angle)); return Math.hypot(x - at[0], y - at[1]); };
    const jet = away && !fig.fixed && stage.state.jets.reduce((a, b) => (far(b) < far(a) ? b : a)); // on the still picture the jets are only drawn
    if (jet && far(jet) < 26) stage.flip(jet.id);
    else if (film.stirs) curl ? stage.unstir(+curl.dataset.stir) : stage.stir(...stage.toPlane(...at));
    else if (fig.playing && !away) fig.pause();
    else fig.play();
  });

  const link = make('a', 'fig-open', {}, 'Open in the app'), aim = () => { link.href = `play/#${toLink({ ...fig.state, at: fig.wants ? undefined : fig.now })}`; };
  fig.on((kind) => { if (kind !== 'time' || !fig.wants) aim(); }); // where he paused it, the app opens it
  aim();
  figs.push(fig);
  const rows = (film.rows ?? []).map((key) => choiceRow(fig, key));
  for (const chip of rows.flatMap((row) => [...row.querySelectorAll('.chip')])) chip.textContent = plain(chip.textContent);
  fig.under = make('div', 'fig-under', {}, deck(fig), link, ...rows);
  fig.body = make('div', 'fig-body', {}, frame);
  fig.chip = (name, act) => {
    const b = make('button', 'chip', { type: 'button' }, name);
    b.onclick = act; link.before(b);
    return b;
  };
  return fig;
}

// ---- strips: pictures of one film at a few moments. On a phone the moments run down the page, not across it
function strip(id) {
  const { at, shape, cut, label: words, rows } = STRIPS[id], one = rows.length === 1;
  const box = make('div', `strip${one ? ' one' : ''}`, { role: 'img', 'aria-label': words });
  const say = (e, name, v) => e.style.setProperty(`--${name}`, v);
  const put = (r, c, e) => { say(e, 'r', r + 2); say(e, 'c', c + (one ? 1 : 2)); box.append(e); };
  say(box, 'ratio', (cut[2] * shape) / cut[3]); say(box, 'rows', rows.length); say(box, 'moments', at.length);
  at.forEach((t, c) => put(-1, c, make('span', 'when', {}, `${t.toFixed(1)} s`)));
  rows.forEach(([name, tone], r) => {
    if (!one) put(r, -1, make('span', `who ${tone}`, {}, plain(name)));
    at.forEach((t, c) => put(r, c, picture(stripFile(id, r, c))));
  });
  return box;
}

// ---- what is particular to a figure
const EXTRA = {
  catch: (fig) => fig.el.append(strip('catch')),
  /** The same choice as in the app, but of the jets: how the two kinds stand to each other. */
  meet(fig) {
    const chips = Object.entries(MEETINGS).map(([id, [name, jets, preset]]) => {
      const b = make('button', 'chip', { type: 'button' }, name);
      b.onclick = () => { now = id; fig.set({ jets: jets(), stirs: [], preset }); if (!calm) fig.play(); };
      return [id, b];
    });
    let now = 'across'; // and none of them once a jet's time has been changed
    const ways = (jets) => jets.map((j) => j.time).join(), show = () => { for (const [id, b] of chips) b.setAttribute('aria-pressed', id === now && ways(fig.state.jets) === ways(MEETINGS[id][1]())); };
    fig.on((kind) => { if (kind === 'state') show(); });
    show();
    fig.under.append(make('div', 'choice', { role: 'group', 'aria-label': 'How they meet' }, make('span', 'choicename', { 'aria-hidden': 'true' }, 'They meet'), make('div', 'chips', {}, ...chips.map(([, b]) => b))));
  },
  mirror: (fig) => fig.el.append(strip('mirror')),
  stir(fig) {
    const quiet = fig.chip('Calm', () => fig.set({ stirs: [] })), show = () => { quiet.hidden = !fig.state.stirs.length; };
    fig.on((kind) => { if (kind === 'state') show(); });
    show();
    fig.el.append(strip('stir'));
  },
  /** The line through the picture, and beside it that line through the whole film. */
  block(fig) {
    const text = make('span'), clock = make('i', 'clock', {}, text);
    const take = picture('block-take', 'The take: orange and blue ink wound into each other, twice');
    const loop = picture('block-loop', 'The loop: orange and blue ink linked like a chain, twice');
    const box = make('div', 'fig-block', { 'aria-label': 'The whole film: space across, time upward' }, take, loop, clock);
    fig.frame.append(make('i', 'cut')); fig.body.append(box);
    const show = () => {
      if (!(holder === fig && (!here || stage.solving))) loop.classList.toggle('gone', real(fig.state, 'wrap') !== 'loop');
      clock.style.bottom = `${(100 * fig.now) / T}%`; clock.classList.toggle('high', fig.now > T - 0.5);
      text.textContent = `${fig.now.toFixed(1)} s`;
    };
    scrubOn(box, fig); fig.on(show); show();
  },
};

const recipe = ({ id, name, of, link }) =>
  make('a', 'recipe', { href: `play/#${link}` }, picture(`recipe-${id}`), make('b', '', {}, name), make('span', '', {}, plain(of)));
const ONLY = { settle: settleChart, particles: () => { const p = particles(), b = make('button', 'chip', { type: 'button', 'aria-pressed': 'false' }, 'Nudge one ball'); b.onclick = () => p.nudge(!p.state.nudged); p.on(() => b.setAttribute('aria-pressed', p.state.nudged)); return make('div', '', {}, p.el, make('div', 'fig-under', {}, deck(p), b)); }, recipes: () => make('div', 'recipes', {}, ...RECIPES.map(recipe)) };

for (const el of document.querySelectorAll('figure[data-fig]')) {
  const id = el.dataset.fig, caption = el.querySelector('figcaption');
  if (ONLY[id]) el.prepend(ONLY[id]());
  else if (FILMS[id]) {
    const fig = live(el, id);
    el.append(fig.body, fig.under);
    EXTRA[id]?.(fig);
    if (caption) el.append(caption);
  }
}
// in the frame of another site a way out opens beside it, for many a page will not be shown in a frame
if (parent !== window) for (const a of document.links) if (a.host !== location.host) a.target = '_blank';
for (const kind of ['scroll', 'resize', 'load']) addEventListener(kind, later, { passive: true });
look();
