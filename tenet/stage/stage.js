// stage.js — a stage: a canvas with a film on it, the jets as things to hold, and the clock that plays the film.
//
// The app has one stage and lets everything be changed on it. The tutorial has one too, and carries it from figure to
// figure. A stage owns its state; whoever shows controls beside it calls set() and listens.
import { createGestureTracker } from '../../src/release.js';
import { createWheelKind, wheelUnit, wheelZoom } from '../../src/wheel-kind.js';
import { createPainter } from '../view/painter.js';
import { LIP } from '../engine/vortex.js';
import { createBeat } from './beat.js';
import { createGlide } from './glide.js';
import { createPace } from './pace.js';
import { createSolver } from './solver.js';
import { CHOICES, INKS, STIRS_MOST, T, ZOOM_MOST, filmChoice, filmKey, moment, real, settle, stir, view as inLink } from './model.js';

const NS = 'http://www.w3.org/2000/svg', CUE = { colour: 0, arrows: 1, comets: 2, hollow: 3, redblue: 4 }, MEET = { hands: 0, cancel: 1 };
const SHOTS = 12;       // pictures averaged when nothing moves
const CUP = 0.2, AIR = 0.08; // the depth of a jet's cup, and what is left free round it, in the plane
const HOLD = 0.7;       // seconds a take stands on its last picture before it starts again
const HOME = { x: 0, y: 0, zoom: 1 }, RING = 22, HELD = 450; // the whole picture; how near its ring a hand takes hold of it, in points of the page; and after how many milliseconds a press on a jet only chooses it
const ICON = { 1: 'M-4.5,-6.5 L7,0 L-4.5,6.5 Z', '-1': 'M4.5,-6.5 L-7,0 L4.5,6.5 Z', 0: 'M-1.6,-5 L-9.4,0 L-1.6,5 Z M1.6,-5 L9.4,0 L1.6,5 Z' };
const CURL = 'M6.9,-4 A8,8 0 1 0 6.9,4', CURL_TIP = 'M8.6,1.1 L9.9,5.7 L3.9,2.3 Z';
export const WAY_NAME = { 1: 'forward', '-1': 'backward', 0: 'both ways' };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), calm = matchMedia('(prefers-reduced-motion: reduce)');
const svg = (tag, attrs = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); e.append(...kids); return e; };

/**
 * @param {object} o
 *   state      what to show (model.js)
 *   makeWorker () => Worker that runs worker.js
 *   edit       'all': move, aim and flip the jets, zoom and pan; 'flip': only flip them; false: nothing
 *   stirs      whether a tap on the fluid stirs it at that moment of the film
 *   playing    whether it starts playing
 */
export function createStage({ state, makeWorker, edit = 'all', stirs = false, playing = true }) {
  const el = document.createElement('div'), canvas = document.createElement('canvas'), layer = svg('svg', { class: 'jets' });
  const clockLine = svg('line', { class: 'nowline' }), clockText = svg('text', { class: 'nowtext' }), over = svg('svg', { class: 'over' }, clockLine, clockText);
  el.className = 'stage'; canvas.className = 'ink'; canvas.setAttribute('role', 'img');
  el.append(canvas, layer, over);
  let painter = createPainter(canvas); // first, for it throws where nothing can be drawn
  const solver = createSolver(makeWorker), listeners = new Set(), films = new Map();
  const pace = createPace(matchMedia('(pointer: coarse)').matches), beat = createBeat(), glide = createGlide();
  let shown = null, coming = null, later = null; // the film on show, the one being made ready, the newest that waits
  let hand = -1e9;                                // when a hand last moved something
  let size = [1, 1, 1], half = [1, 1], cam = state.view ?? HOME, chosen = cam, now = state.dir < 0 ? T : 0, back = 1, hold = 0, dim = 1; // `chosen`: the view he asked for. A smaller window can show less of it
  let raf = 0, busy = false, shot = 0, drawn = 1, dirty = true, baked = [0, 0], held = null, selected = null;
  let about = [0, 0], tap = null;                 // the point that a zoom which glides leaves where it is; the last press on the fluid: when, where, and the stir that it made
  if (state.at != null) { now = moment(state.at); playing = false; } // a film left standing is found standing
  const tell = (kind) => { if (kind === 'state' || kind === 'film') label(); for (const f of listeners) f(kind, api); };
  /** What the picture shows, for whoever does not see it. */
  function label() { canvas.setAttribute('aria-label', api.describe()); }
  const block = () => !!state.block;

  // ---- the view: the unit square always fits, and so does every jet
  const view = () => [cam.x, cam.y, half[0] / cam.zoom, half[1] / cam.zoom];
  const toPx = (x, y) => { const [cx, cy, w, h] = view(); return [size[0] * (0.5 + (x - cx) / (2 * w)), size[1] * (0.5 - (y - cy) / (2 * h))]; };
  const toPlane = (px, py) => { const [cx, cy, w, h] = view(); return [cx + (2 * px / size[0] - 1) * w, cy - (2 * py / size[1] - 1) * h]; };
  let base = [1, 1], need = 1, came = state.jets.map((j) => ({ ...j })); // the jets as they came: when he moves one inward the picture does not close in
  /** How much larger than the unit square the picture has to be for these jets: from the mouth to the back of the cup, and a little air. */
  const needs = (jets) => Math.ceil(1e3 * Math.max(1, ...jets.flatMap((j) => [0, CUP].map((b) => Math.max((Math.abs(j.x - b * Math.cos(j.angle)) + AIR) / base[0], (Math.abs(j.y - b * Math.sin(j.angle)) + AIR) / base[1]))))) / 1e3; // rounded, so that the link shows the very same view
  /** The part that he looks at, for the link: whoever opens that has the jets only as they stand now. */
  function noteView() { const zoom = chosen.zoom * needs(state.jets) / need; if (chosen.zoom > 1 && zoom >= 1.001) state.view = inLink({ ...chosen, zoom }); else delete state.view; }
  function fit() {
    const box = el.getBoundingClientRect(), w = Math.max(1, box.width), h = Math.max(1, box.height), a = w / h;
    // two dots to a point of the page, on a plain screen too, where the browser shows the mean of four, unless that makes too many
    const dpr = Math.min(2, Math.max(devicePixelRatio || 1, Math.sqrt(4e6 / (w * h))));
    size = [w, h, dpr];
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    base = a > 1 ? [a, 1] : [1, 1 / a]; need = Math.max(needs(came), needs(state.jets));
    half = base.map((v) => v * need); cam = within(chosen); noteView();
    pace.fit(canvas.width * canvas.height);
    if (shown && !stale && outgrown(baked)) show(last(), true);
    place(); wake();
    if (shown) { gauge(); draw(); } // at once: a canvas is emptied by its new size, and the browser is about to show it
  }
  /** The flow is kept a little past the picture, so a small change of shape (a phone's address bar) needs no new one. */
  const outgrown = (was) => half.some((v, i) => v > was[i] + 0.1 || v < 0.6 * was[i]);
  const within = ({ x, y, zoom }) => { const [w, h] = half.map((v) => v * (1 - 1 / zoom)); return { zoom, x: clamp(x, -w, w), y: clamp(y, -h, h) }; };
  function pan(x, y, zoom) {
    cam = within({ x, y, zoom: clamp(zoom, 1, ZOOM_MOST) });
    if (cam.zoom < 1.001) cam = HOME;
    chosen = cam; noteView(); hand = performance.now(); place(); wake(); tell('view');
  }
  /** Zoom about a point of the page, which stays where it is. */
  const zoomAt = (px, py, zoom) => { zoom = clamp(zoom, 1, ZOOM_MOST); const [x, y] = toPlane(px, py), k = cam.zoom / zoom; pan(x + (cam.x - x) * k, y + (cam.y - y) * k, zoom); };
  /** The same by so much more, as a logarithm, over the next pictures. */
  function zoomOn(p, by) { about = p; if (calm.matches) zoomAt(...p, cam.zoom * Math.exp(by)); else { glide.zoom(by); run(); } }

  // ---- the film
  let wish = '', took = 0; // the film that is asked for; the milliseconds that a whole one took last
  let stale = false; // nobody sees the film on show, and another one is about to take its place
  /** The newest film there is, though it may still be made ready; and whether that is the one with this key, or a draft of it. */
  const last = () => later ?? coming ?? shown, there = (key, draft) => last()?.key === key && (draft || !last().draft);
  async function refilm(draft) {
    const key = filmKey(state); if (films.has(key)) draft = false; // the whole one is still there
    const name = key + (draft ? ' draft' : '');
    wish = key;
    if (there(key, draft)) return;
    const jets = state.jets.map((j) => ({ ...j }));
    let film = films.get(key) ?? (draft ? films.get(name) : null);
    if (!film) {
      if (!draft && (took > 400 || !shown || state.medium === 'ideal')) refilm(true); // the first one, and one that takes long, is seen in a draft first
      tell('solving');
      film = await solver.film(jets, { ...filmChoice(state, draft), quick: draft, near: draft && atWork() }, key);
      if (!film) return;
      took = film.ms * (draft ? 2 : 1);
      films.set(name, film); if (!draft) films.delete(`${key} draft`); // it has served
      if (films.size > 10) films.delete(films.keys().next().value);
    }
    // another film may be wished for by now. A draft of this one is shown on the way there, but never in the place of that one
    if (there(key, draft) || (wish !== key && (!draft || there(wish, true)))) return;
    show({ film, jets, key, draft });
  }
  /** Put a film on show. It is made ready behind the one on show, a little at every picture, so that none comes late. */
  function show(one, atOnce = !shown) {
    if (!atOnce && coming) { later = one; return; }
    baked = [...half]; stale = false;
    painter.load(one.film, [0, 0, ...half], { ...ink(one), slowly: !atOnce });
    if (atOnce) { shown = one; coming = later = null; gauge(); tell('film'); wake(); } else { coming = one; run(); }
  }
  /** How long the ink takes here: a few pictures are timed at two sizes, once, before anything plays, and not before the stage has its
   *  size, which it gets when it is seen. */
  function gauge() {
    if (pace.timed || size[0] < 32) return;
    const time = (size) => { let best = Infinity; for (const at of [0.35, 0.55, 0.8]) { const t0 = performance.now(); for (let i = 0; i < 2; i++) { painter.draw({ ...ink(shown), now: at * T, view: view(), scale: size }); painter.finish(); } best = Math.min(best, (performance.now() - t0) / 2); } return best; };
    time(0.5); // the first pictures wait for the shaders, and for a sleepy chip
    pace.time(time(0.25), time(0.5));
  }
  /** While a hand moves something every picture has to come in time; what stands still is drawn as finely as it can be. */
  const atWork = () => performance.now() - hand < 150;
  const moves = () => (playing && !block()) || atWork(); // the block of time is one picture whatever the clock says
  /** When all comes to rest the ink grows as fine as it can be by steps too small to see. */
  const fineness = () => (moves() ? pace.fine : Math.min(1, drawn * 1.04));
  function arrive() {
    shown = coming; coming = null; shot = 0; dirty = true; tell('film');
    const one = later;
    later = null;
    if (one && one.film !== shown.film) show(one);
  }
  /** A film's jets as the painter wants them, in the inks that they have now, or that they had last. A film that was there already was made
   *  for the same jets under other names. */
  const ink = ({ jets, key }) => { const same = key === filmKey(state); return { jets: jets.map((j, i) => { j.ink = (same ? state.jets[i] : find(j.id) ?? j).ink; return { ...j, ...INKS[j.ink] }; }) }; };

  // ---- the jets
  const marks = new Map();
  function mark(j) {
    const hit = svg('circle', { class: 'hit' }), cup = svg('path', { class: 'cup' }), badge = svg('path', { class: 'way' }), stem = svg('line', { class: 'stem' }), aim = svg('circle', { class: 'aim' });
    const g = svg('g', { class: 'jet', tabindex: edit ? 0 : -1, role: 'button', 'data-id': j.id }, stem, aim, hit, cup, badge);
    g.addEventListener('keydown', (e) => key(e, selected ?? j.id)); for (const kind of ['keyup', 'blur']) g.addEventListener(kind, () => refilm(false)); // a release may go elsewhere
    if (edit === 'all') g.addEventListener('focus', () => { if (g.matches(':focus-visible')) select(j.id); }); // the keys have come to it
    layer.append(g);
    marks.set(j.id, { g, hit, cup, badge, stem, aim });
    return marks.get(j.id);
  }
  function place() {
    const unit = size[0] / (2 * view()[2]), live = new Set();
    layer.setAttribute('viewBox', `0 0 ${size[0]} ${size[1]}`);
    layer.classList.toggle('away', block());
    for (const j of state.jets) {
      const m = marks.get(j.id) ?? mark(j), [x, y] = toPx(j.x, j.y), turn = -j.angle, h = LIP * unit, d = CUP * unit, ink = INKS[j.ink] ?? INKS.azure;
      live.add(j.id);
      const at = (r, s = 0) => [x + r * Math.cos(turn) - s * Math.sin(turn), y + r * Math.sin(turn) + s * Math.cos(turn)].map((v) => v.toFixed(1)).join(',');
      m.cup.setAttribute('d', `M${at(0, -h)} L${at(-d * 0.4, -h)} C${at(-d * 1.15, -h)} ${at(-d * 1.15, h)} ${at(-d * 0.4, h)} L${at(0, h)}`);
      m.cup.style.stroke = `rgb(${ink.light.map((v) => Math.round(255 * v)).join()})`;
      const [bx, by] = at(-d * 0.46).split(','), big = clamp(h / 13, 0.75, 1.6);
      m.badge.setAttribute('d', ICON[j.time]); m.badge.setAttribute('transform', `translate(${bx},${by}) scale(${big.toFixed(2)})`);
      const [ax, ay] = at(Math.max(d * 1.5, 46)).split(',');
      Object.assign(m, { spot: [+bx, +by], reach: Math.max(24, d * 0.85), ring: [+ax, +ay] });
      m.hit.setAttribute('cx', bx); m.hit.setAttribute('cy', by); m.hit.setAttribute('r', m.reach.toFixed(1));
      m.aim.setAttribute('cx', ax); m.aim.setAttribute('cy', ay); m.aim.setAttribute('r', 8);
      const [sx, sy] = at(6).split(','); m.stem.setAttribute('x1', sx); m.stem.setAttribute('y1', sy); m.stem.setAttribute('x2', ax); m.stem.setAttribute('y2', ay);
      m.g.classList.toggle('chosen', selected === j.id);
      m.g.setAttribute('aria-label', `${ink.name} jet, runs ${WAY_NAME[j.time]}`);
    }
    for (const [id, m] of marks) if (!live.has(id)) { m.g.remove(); marks.delete(id); }
  }
  // the stirs: a curl where a hand turns the fluid, bright at its moment; a tap takes it away
  const curls = new Map();
  function placeStirs() {
    const all = state.stirs;
    for (const one of all) {
      let g = curls.get(one.id);
      if (!g) {
        g = svg('g', { class: 'stir', role: 'button', tabindex: stirs ? 0 : -1, 'data-stir': one.id, 'aria-label': `Stir at ${one.at.toFixed(1)} s` }, svg('circle', { class: 'hit', r: 24 }), svg('path', { class: 'curl', d: CURL }), svg('path', { class: 'tip', d: CURL_TIP }));
        g.addEventListener('keydown', (e) => { if (['Enter', ' ', 'Delete', 'Backspace'].includes(e.key) && !(e.metaKey || e.ctrlKey || e.altKey)) { api.unstir(one.id); e.preventDefault(); e.stopPropagation(); } });
        curls.set(one.id, g); layer.prepend(g);
      }
      let far = now - one.at;
      if (real(state, 'wrap') === 'loop') far -= T * Math.round(far / T);
      const [x, y] = toPx(one.x, one.y);
      g.setAttribute('transform', `translate(${x.toFixed(1)},${y.toFixed(1)})${one.turn < 0 ? ' scale(-1,1)' : ''}`);
      g.style.opacity = (0.4 + 0.6 * Math.exp(-far * far / 0.12)).toFixed(2);
    }
    for (const [id, g] of curls) if (!all.some((one) => one.id === id)) { g.remove(); curls.delete(id); }
  }
  function placeClock() {
    if (state.stirs.length || curls.size) placeStirs();
    over.style.display = block() ? '' : 'none';
    if (!block()) return;
    over.setAttribute('viewBox', `0 0 ${size[0]} ${size[1]}`);
    const y = size[1] * (1 - now / T);
    for (const [k, v] of [['x1', 0], ['x2', size[0]], ['y1', y], ['y2', y]]) clockLine.setAttribute(k, v);
    clockText.textContent = `${now.toFixed(1)} s`; clockText.setAttribute('x', size[0] - 10); clockText.setAttribute('y', y > 24 ? y - 7 : y + 17);
  }
  const find = (id) => state.jets.find((j) => j.id === id);
  function select(id) { if (selected === id) return; selected = find(id) ? id : null; place(); tell('select'); }
  function changed(draft) { state.preset = ''; state.jets.forEach(settle); noteView(); place(); refilm(draft); tell('state'); }
  /** A jet stays in the picture whole, from its mouth to the back of its cup and from lip to lip. */
  function keep(j) {
    const c = Math.cos(j.angle), s = Math.sin(j.angle), air = (across) => Math.max(AIR, LIP * Math.abs(across) + 0.02);
    j.x = clamp(j.x, Math.max(0, CUP * c) + air(s) - half[0], Math.min(0, CUP * c) - air(s) + half[0]);
    j.y = clamp(j.y, Math.max(0, CUP * s) + air(c) - half[1], Math.min(0, CUP * s) - air(c) + half[1]);
  }
  function flip(id) { const j = find(id); if (!j) return; j.time = j.time === 1 ? -1 : j.time === -1 ? 0 : 1; changed(false); }
  function key(e, id) {
    const j = find(id), step = e.shiftKey ? 0.02 : 0.06, turn = e.shiftKey ? 0.03 : 0.12;
    const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
    if (!j || !edit || e.metaKey || ((e.ctrlKey || e.altKey) && !'[]'.includes(e.key))) return; // the browser's own; but some keyboards have [ and ] under Option
    const nudged = () => { keep(j); if (e.repeat) hand = performance.now(); changed(e.repeat); }; // a key held down is a drag
    if (e.key === 'Enter' || e.key === ' ') { if (!e.repeat) flip(id); }
    else if (edit !== 'all') return;
    else if (move) { j.x += move[0]; j.y += move[1]; nudged(); }
    else if (['[', ']', '{', '}'].includes(e.key)) { j.angle += e.key === '[' || e.key === '{' ? turn : -turn; nudged(); } // with Shift the same keys say { and }
    else if (e.key === 'Delete' || e.key === 'Backspace') api.remove(id);
    else return;
    e.preventDefault(); e.stopPropagation();
  }

  // ---- the hand: a tap flips a jet, a press that is held only chooses it, a drag moves it, its ring aims it; elsewhere a tap stirs, two bring the whole picture back, a drag pans and
  // two fingers zoom
  const fingers = new Map();
  const local = (e) => { const b = el.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  /** What there is to take hold of at a point: of the jets that lie there the one whose mark is nearest, or the chosen one's ring. */
  function grab(p) {
    let found = null, least = Infinity;
    const look = (id, [x, y], reach, aim) => { const d = Math.hypot(p[0] - x, p[1] - y); if (d < Math.min(reach, least)) { least = d; found = { id, aim }; } };
    if (edit && !block()) for (const [id, m] of marks) { look(id, m.spot, m.reach, false); if (edit === 'all' && id === selected) look(id, m.ring, RING, true); }
    return found;
  }
  function down(e) {
    if (e.button > 0 || e.ctrlKey) return; // on a Mac Control makes it the other button, and the menu that opens swallows the release
    const p = local(e), ran = glide.fast, curl = e.target.closest?.('.stir');
    const told = !e.clientX && !e.clientY && edit && e.target.closest?.('.jet'); // in Chrome a screen reader's press says which jet, and no place
    const jet = !ran && (told ? { id: +told.dataset.id } : grab(p)); // a press on a picture that runs stops it, and does nothing else
    fingers.set(e.pointerId, p); glide.stop();
    if (held?.id && held.moved) refilm(false); // another finger comes while a jet is dragged
    if (block()) { if (!held?.scrub) { held = { scrub: true, by: e.pointerId }; el.setPointerCapture(e.pointerId); api.seek(T * (1 - p[1] / size[1])); } return; } // up the block is later
    if (fingers.size === 2 && edit === 'all') { held = { pinch: true, ...spread() }; glide.pair(...fingers.values(), e.timeStamp); return; }
    if (fingers.size > 1) return;
    if (jet) { const j = find(jet.id), [x, y] = toPlane(...p); held = { ...jet, at: p, since: e.timeStamp, dx: j.x - x, dy: j.y - y, moved: false }; if (edit === 'all') { el.setPointerCapture(e.pointerId); select(jet.id); } }
    else held = { at: p, x: cam.x, y: cam.y, moved: false, ran, curl: curl && +curl.dataset.stir };
  }
  const reach = () => Math.hypot(size[0], size[1]) / 2;
  const spread = () => { const [a, b] = [...fingers.values()]; return { gap: Math.hypot(a[0] - b[0], a[1] - b[1]), mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], from: { ...cam } }; };
  function move(e) {
    const p = local(e);
    if (!fingers.has(e.pointerId)) { const { id } = (e.pointerType === 'mouse' && grab(p)) || {}; for (const [k, m] of marks) m.g.classList.toggle('under', k === id && el.contains(e.target)); return; }
    fingers.set(e.pointerId, p);
    if (!held) return;
    if (held.scrub) { if (held.by === e.pointerId) api.seek(T * (1 - p[1] / size[1])); return; }
    if (held.pinch) {
      if (fingers.size < 2) return;
      glide.pair(...[...fingers.values()].slice(0, 2), e.timeStamp, e.pointerId);
      const s = spread(), zoom = clamp(held.from.zoom * s.gap / Math.max(1, held.gap), 1, ZOOM_MOST);
      cam = { ...held.from };
      const [x, y] = toPlane(...held.mid), w = half[0] / zoom, h = half[1] / zoom;
      pan(x - (2 * s.mid[0] / size[0] - 1) * w, y + (2 * s.mid[1] / size[1] - 1) * h, zoom);
      return;
    }
    if (!held.moved && Math.hypot(p[0] - held.at[0], p[1] - held.at[1]) < 6) return;
    held.moved = true;
    if (edit !== 'all') return;
    if (held.id) {
      const j = find(held.id), [x, y] = toPlane(...p);
      if (!j) return;
      if (held.aim) j.angle = Math.atan2(y - j.y, x - j.x); else { j.x = x + held.dx; j.y = y + held.dy; }
      if (!atWork()) pace.lighten();
      hand = performance.now(); keep(j); changed(true);
    } else if (cam.zoom > 1) { const [, , w, h] = view(); glide.hand(...p, e.timeStamp); pan(held.x - 2 * (p[0] - held.at[0]) / size[0] * w, held.y + 2 * (p[1] - held.at[1]) / size[1] * h, cam.zoom); }
  }
  function up(e) {
    if (!fingers.delete(e.pointerId) || !held || (held.scrub && held.by !== e.pointerId)) return;
    if (held.pinch && fingers.size > 1) { glide.stop(); held = { pinch: true, ...spread() }; glide.pair(...[...fingers.values()].slice(0, 2), e.timeStamp); return; } // of three fingers one leaves: the others hold it on
    const was = held, [other] = fingers.values();
    held = null;
    if (was.scrub) { wake(); return; }
    if (was.pinch && other) { about = glide.part(e.timeStamp, reach())?.map((v, i) => clamp(v, 0, size[i])) ?? about; held = { at: other, x: cam.x, y: cam.y, moved: true }; return; } // the finger that stays goes on with the picture
    if (was.pinch || e.type === 'pointercancel') { glide.stop(); if (was.id && was.moved) refilm(false); return; }
    if (was.id) { if (was.moved) refilm(false); else if (!was.aim && !(edit === 'all' && e.timeStamp - was.since > HELD)) flip(was.id); return; }
    if (was.moved) { if (calm.matches) glide.stop(); else glide.letGo(e.timeStamp); run(); return; }
    if (was.ran) return;
    const twice = edit === 'all' && tap && e.timeStamp - tap.t < 350 && Math.hypot(was.at[0] - tap.at[0], was.at[1] - tap.at[1]) < 24;
    if (twice) { if (tap.stir || cam.zoom > 1) api.set({ stirs: tap.had }); tap = null; api.home(); return; } // the whole picture comes back, and the stirs are again as they were before the first press
    tap = { t: e.timeStamp, at: was.at, stir: 0, had: state.stirs };
    if (was.curl && stirs) api.unstir(was.curl);
    else if (selected) select(null);
    else if (stirs) tap.stir = api.stir(...toPlane(...was.at));
  }
  /** Two fingers that slide on a trackpad move the view; a pinch zooms, and so does a mouse's wheel: Orbiflow's own rule tells them apart. */
  const wheels = createWheelKind();
  function wheel(e) {
    e.preventDefault();
    if (block()) return;
    const pinched = e.ctrlKey && Math.abs(e.deltaY) < 40; // a trackpad's pinch comes so, in small steps
    if (!pinched && (e.ctrlKey || wheels.kind(e) === 'mouse')) return zoomOn(local(e), wheelZoom(e));
    glide.stop();
    if (pinched) return zoomAt(...local(e), cam.zoom * Math.exp(-0.01 * e.deltaY));
    const [, , w, h] = view(), unit = 2 * wheelUnit(e);
    if (cam.zoom > 1) pan(cam.x + unit * e.deltaX / size[0] * w, cam.y - unit * e.deltaY / size[1] * h, cam.zoom);
  }
  /** Safari on a Mac tells of a pinch in events of its own, and Orbiflow's own count makes sense of them. On a touch screen the two fingers have told it already. */
  const pinches = createGestureTracker();
  function pinch(e) {
    e.preventDefault();
    if (e.type === 'gesturestart') { if (!fingers.size) glide.stop(); pinches.start(); }
    else if (e.type === 'gestureend') {
      pinches.end();
      const v = !pinches.runs && !calm.matches && pinches.release(e.timeStamp, { allowSpin: false });
      if (v) { glide.pinched(v.z, reach()); run(); }
    } else if (pinches.read(e) && pinches.dZm && !fingers.size && !block()) { about = local(e); pinches.zoomed(pinches.dZm, e.timeStamp, e.timeStamp); zoomAt(...about, cam.zoom * Math.exp(pinches.dZm)); }
  }
  if (edit) {
    el.addEventListener('pointerdown', down); addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    if (edit === 'all') { el.addEventListener('wheel', wheel, { passive: false }); for (const kind of ['gesturestart', 'gesturechange', 'gestureend']) el.addEventListener(kind, pinch); }
    el.style.touchAction = edit === 'all' ? 'none' : 'pan-y pinch-zoom';
  }

  // ---- the clock
  function run() { if (!raf && !busy) { beat.rest(); raf = requestAnimationFrame(tick); } }
  /** Look again: what is on show has changed. */
  function wake() { shot = 0; dirty = true; run(); }
  function advance(s) {
    const wrap = real(state, 'wrap'), { way } = api;
    if (hold > 0) {
      hold -= s;
      if (hold > 0) { dim = Math.min(1, hold / 0.25); return; } // a take stands on its last picture, and goes dark
      now = way > 0 ? 0 : T;
    }
    dim = Math.min(1, dim + s / 0.2); // out of the dark, when it has started again
    now += s * way;
    if (wrap === 'loop') now = ((now % T) + T) % T;
    else if (now < 0 || now > T) {
      if (wrap === 'bounce') { now = now < 0 ? -now : 2 * T - now; back = -back; } else { now = clamp(now, 0, T); hold = HOLD; }
    }
  }
  function tick(t) {
    raf = 0;
    const gap = beat.next(t);
    if (!gap) { raf = requestAnimationFrame(tick); return; }
    busy = true;
    try { picture(gap); } finally { busy = false; }
    if (playing || shot < SHOTS || dirty || coming || glide.on) raf = requestAnimationFrame(tick);
    tell('time');
  }
  /** The picture stands `gap` milliseconds after the last. */
  function picture(gap) {
    if (glide.on) coast(gap);
    const spare = pace.next(gap, { blank: !shown, coming: !!coming, hand: atWork(), playing, ink: shot < SHOTS ? fineness() : 0 });
    if (coming && painter.more(spare)) arrive();
    if (playing && !held?.scrub) { advance(Math.min(gap, 50) / 1000); if (!block()) { dirty = true; shot = 0; } }
    placeClock();
    if (dirty || (shot < SHOTS && (playing || !atWork()))) { draw(); dirty = false; } // with a hand at work on a film that stands, one look at each change will do
  }
  /** The picture goes on where the hand has let it go, until it stands at its edge. */
  function coast(gap) {
    const { zoom, x, y } = glide.step(gap), [, , w, h] = view(), was = cam;
    if (zoom) { zoomAt(...about, cam.zoom * Math.exp(zoom)); if (glide.runs && cam.zoom === was.zoom) glide.stop(); }
    if (x || y) { pan(cam.x - 2 * x / size[0] * w, cam.y + 2 * y / size[1] * h, cam.zoom); if (cam.x === was.x && cam.y === was.y) glide.stop(); }
  }
  function draw(size = fineness()) {
    if (!shown) return;
    const [, , w] = view(), cut = block(), rough = moves() || size < 1;
    // when still, and at full size, the ink is averaged over a few pictures, each a fraction of a pixel aside
    painter.draw({
      ...ink(shown), now, view: view(), cue: CUE[state.cue], meet: MEET[state.meet], dim: cut ? 1 : dim, scale: size, shot: rough ? 0 : shot,
      cut: cut ? [-half[0], state.cut ?? 0, half[0], state.cut ?? 0] : null, glow: 0.35 * Math.min(1, w),
    });
    drawn = size; shot = rough ? 0 : shot + 1;
  }
  new ResizeObserver(fit).observe(el);
  // a browser may take the graphics chip away (a phone does, from a page left in the background) and give it back empty
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => { painter = createPainter(canvas); if (shown) show(last(), true); });

  const api = {
    el, state,
    get now() { return now; }, get playing() { return playing; }, get film() { return shown?.film ?? null; }, get selected() { return selected; },
    /** What the film on show is worth: '' where it has one sharp flow, or a word; null for a draft, which may still change. */
    get verdict() { return !shown || shown.draft ? null : !shown.film.settled ? 'Unsolved' : shown.film.blur ? 'Approximate' : ''; },
    /** Which way the film runs now: one that goes there and back does not always run the way that was asked for. */
    get way() { return state.dir * (real(state, 'wrap') === 'bounce' ? back : 1); },
    /** Whether the film on show is not yet the one that was asked for. */
    get solving() { return !!coming || shown?.key !== wish || shown.draft; }, get zoom() { return cam.zoom; }, get pace() { return pace; }, get drawn() { return drawn; },
    on(f) { listeners.add(f); return () => listeners.delete(f); },
    /** Change choices (medium, wrap, cue, meet, dir, block, cut) or everything (a whole new state). What is not named stays, but
     *  everything new is seen whole, unless it says which part of it is looked at. `unseen`: the stage is hidden until the new film is there. */
    set(patch, { keepTime = true, unseen = false } = {}) {
      const whole = !!patch.jets, was = selected, wrap = real(state, 'wrap');
      if (!whole && 'cut' in patch) hand = performance.now(); // the cut is dragged through the plane
      Object.assign(state, patch);
      if (whole || 'block' in patch) glide.stop();
      if ('dir' in patch || wrap !== real(state, 'wrap')) { back = 1; hold = 0; } // what he asks for holds from now on, also half-way back, or while a take stands on its last picture
      if (whole) { came = state.jets.map((j) => ({ ...j })); selected = null; if (!patch.view) delete state.view; chosen = cam = state.view ?? HOME; if (!keepTime) { now = state.dir > 0 ? 0 : T; hold = 0; } stale = unseen && !there(filmKey(state), true); fit(); }
      place(); placeStirs(); refilm(false); wake(); tell('state');
      if (selected !== was) tell('select');
    },
    /** Whether the film looks the same with another look (cue, meet): the part looked at, seen small, at a few moments. */
    alike(look) {
      if (!shown) return false;
      const see = (s, part) => painter.sample({ ...ink(shown), now: part * T, view: view(), cue: CUE[s.cue], meet: MEET[s.meet] });
      let light = 0, apart = 0;
      for (const part of [0.15, 0.5, 0.85]) { const a = see(state, part), b = see({ ...state, ...look }, part); for (let i = 0; i < a.length; i++) { light += a[i] + b[i]; apart += Math.abs(a[i] - b[i]); } }
      wake(); draw();
      return apart < 0.002 * light;
    },
    play() { playing = true; delete state.at; wake(); tell('play'); },
    pause() { playing = false; state.at = now = moment(now); dim = 1; hold = 0; wake(); tell('play'); },
    toggle() { playing ? api.pause() : api.play(); },
    seek(t) { now = moment(t); if (!playing) state.at = now; hold = 0; dim = 1; if (block() && !dirty) placeClock(); else { hand = performance.now(); wake(); } tell('time'); },
    flip, select,
    edit(id, patch) { Object.assign(find(id), patch); changed(false); wake(); },
    add(j) { keep(j); state.jets.push(j); selected = j.id; changed(false); tell('select'); },
    remove(id) { state.jets = state.jets.filter((j) => j.id !== id); if (selected === id) { selected = null; tell('select'); } changed(false); },
    /** Stir the fluid at a place, at a moment of the film (now, if none is given). The oldest goes when there are too many. */
    stir(x, y, at = now, turn = 2) { const one = stir(x, y, at, turn); state.stirs = [...state.stirs, one].slice(-STIRS_MOST); placeStirs(); refilm(false); tell('state'); return one.id; },
    unstir(id) { state.stirs = state.stirs.filter((one) => one.id !== id); placeStirs(); refilm(false); tell('state'); },
    calm() { state.stirs = []; placeStirs(); refilm(false); tell('state'); },
    /** Back to the whole picture, about the one point that is in the same place in both. */
    home() { const { zoom: z } = cam, far = z / (z - 1); glide.stop(); if (z > 1) zoomOn(toPx(cam.x * far, cam.y * far), -Math.log(z)); },
    toPlane, toPx,
    /** A copy of the picture as it stands, for a figure that the stage has left. */
    poster() {
      draw(1);
      const copy = document.createElement('canvas');
      copy.width = canvas.width; copy.height = canvas.height; copy.getContext('2d').drawImage(canvas, 0, 0);
      return copy;
    },
    describe() { const n = (w) => state.jets.filter((j) => j.time === w).length; return `${CHOICES.medium.of[state.medium]}. Jets that run forward: ${n(1)}, backward: ${n(-1)}${n(0) ? `, both ways: ${n(0)}` : ''}`; },
  };
  refilm(false);
  return api;
}
