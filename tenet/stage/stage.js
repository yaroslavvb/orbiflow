// stage.js — a stage: a canvas with a film on it, the jets as things to hold, and the clock that plays the film.
//
// The app has one stage and lets everything be changed on it. The tutorial has one too, and carries it from figure to
// figure. A stage owns its state; whoever shows controls beside it calls set() and listens.
import { createPainter } from '../view/painter.js';
import { LIP, outAndBack } from '../engine/vortex.js';
import { createPace } from './pace.js';
import { createSolver } from './solver.js';
import { CHOICES, INKS, STIRS_MOST, T, filmChoice, filmKey, moment, real, settle, stir } from './model.js';

const NS = 'http://www.w3.org/2000/svg', CUE = { colour: 0, arrows: 1, comets: 2, hollow: 3, redblue: 4 }, MEET = { add: 0, blend: 1, cancel: 2, flash: 3 };
const SHOTS = 12;       // pictures averaged when nothing moves
const CUP = 0.2, AIR = 0.08; // the depth of a jet's cup, and what is left free round it, in the plane
const HOLD = 0.7;       // seconds a take stands on its last picture before it starts again
const ICON = { 1: 'M-4.5,-6.5 L7,0 L-4.5,6.5 Z', '-1': 'M4.5,-6.5 L-7,0 L4.5,6.5 Z', 0: 'M-1.6,-5 L-9.4,0 L-1.6,5 Z M1.6,-5 L9.4,0 L1.6,5 Z' };
const CURL = 'M6.9,-4 A8,8 0 1 0 6.9,4', CURL_TIP = 'M8.6,1.1 L9.9,5.7 L3.9,2.3 Z';
export const WAY_NAME = { 1: 'forward', '-1': 'backward', 0: 'both ways' };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const svg = (tag, attrs = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); e.append(...kids); return e; };

/**
 * @param {object} o
 *   state      what to show (model.js)
 *   makeWorker () => Worker that runs worker.js
 *   edit       'all': move, aim and flip the jets, zoom and pan; 'flip': only flip them; false: nothing
 *   stirs      whether a tap on the fluid stirs it at that moment of the film
 *   makeGas    canvas => the lattice gas's view, for the medium `gas`: { load({ jets, T, half, home }), a promise; draw({ now, view, jets,
 *              cue, meet, dim }), true while it has not caught up with `now`; poke(x, y); free() }
 *   playing    whether it starts playing
 */
export function createStage({ state, makeWorker, edit = 'all', stirs = false, makeGas = null, playing = true }) {
  const el = document.createElement('div'), canvas = document.createElement('canvas'), layer = svg('svg', { class: 'jets' });
  const clockLine = svg('line', { class: 'nowline' }), clockText = svg('text', { class: 'nowtext' }), over = svg('svg', { class: 'over' }, clockLine, clockText);
  el.className = 'stage'; canvas.className = 'ink'; canvas.setAttribute('role', 'img');
  el.append(canvas, layer, over);
  let painter = createPainter(canvas); // first, for it throws where nothing can be drawn
  const solver = createSolver(makeWorker), listeners = new Set(), films = new Map();
  const pace = createPace(matchMedia('(pointer: coarse)').matches);
  let shown = null, coming = null, later = null; // the film on show, the one being made ready, the newest that waits
  let hand = -1e9;                                // when a hand last moved something
  let size = [1, 1, 1], half = [1, 1], cam = { x: 0, y: 0, zoom: 1 }, now = 0, back = 1, hold = 0, dim = 1;
  let raf = 0, before = 0, shot = 0, dirty = true, baked = [0, 0], poured = [0, 0], held = null, selected = null, gas = null, gasCanvas = null, gasKey = '', gasBusy = false, gasMade = false, dead = false;
  if (state.at != null) { now = moment(state.at); playing = false; } // a film left standing is found standing
  const tell = (kind) => { if (kind === 'state' || kind === 'film') label(); for (const f of listeners) f(kind, api); };
  /** What the picture shows, for whoever does not see it. */
  function label() { for (const c of [canvas, gasCanvas]) c?.setAttribute('aria-label', api.describe()); }
  const block = () => real(state, 'block');

  // ---- the view: the unit square always fits, and so does every jet
  const view = () => [cam.x, cam.y, half[0] / cam.zoom, half[1] / cam.zoom];
  const toPx = (x, y) => { const [cx, cy, w, h] = view(); return [size[0] * (0.5 + (x - cx) / (2 * w)), size[1] * (0.5 - (y - cy) / (2 * h))]; };
  const toPlane = (px, py) => { const [cx, cy, w, h] = view(); return [cx + (2 * px / size[0] - 1) * w, cy - (2 * py / size[1] - 1) * h]; };
  function fit() {
    const box = el.getBoundingClientRect(), w = Math.max(1, box.width), h = Math.max(1, box.height), a = w / h;
    // two dots to a point of the page, on a plain screen too, where the browser shows the mean of four, unless that makes too many
    const dpr = Math.min(2, Math.max(devicePixelRatio || 1, Math.sqrt(4e6 / (w * h))));
    size = [w, h, dpr];
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    if (gasCanvas) { gasCanvas.width = canvas.width; gasCanvas.height = canvas.height; }
    half = a > 1 ? [a, 1] : [1, 1 / a];
    // from the mouth to the back of the cup, and a little air
    const need = Math.max(1, ...state.jets.flatMap((j) => [0, CUP].map((b) => Math.max((Math.abs(j.x - b * Math.cos(j.angle)) + AIR) / half[0], (Math.abs(j.y - b * Math.sin(j.angle)) + AIR) / half[1]))));
    half = half.map((v) => v * need);
    pace.fit(canvas.width * canvas.height);
    if (shown && outgrown(baked)) show(later ?? coming ?? shown, true);
    place(); wake();
    if (shown || gas) draw(); // at once: a canvas is emptied by its new size, and the browser is about to show it
  }
  /** The flow is kept a little past the picture, so a small change of shape (a phone's address bar) needs no new one. */
  const outgrown = (was) => half.some((v, i) => v > was[i] + 0.1 || v < 0.6 * was[i]);
  const pan = (x, y, zoom) => { zoom = clamp(zoom, 1, 40); cam = { zoom, x: clamp(x, -half[0] * (1 - 1 / zoom), half[0] * (1 - 1 / zoom)), y: clamp(y, -half[1] * (1 - 1 / zoom), half[1] * (1 - 1 / zoom)) }; hand = performance.now(); place(); wake(); };
  const zoomAt = (px, py, zoom) => { zoom = clamp(zoom, 1, 40); const [x, y] = toPlane(px, py), k = cam.zoom / zoom; pan(x + (cam.x - x) * k, y + (cam.y - y) * k, zoom); };

  // ---- the film
  let wish = '', took = 0; // milliseconds that a whole film took last
  async function refilm(draft) {
    if (state.medium === 'gas') { wake(); return; }
    const key = filmKey(state), name = key + (draft ? ' draft' : '');
    wish = key;
    const last = later ?? coming ?? shown;
    if (last?.key === key && (draft || !last.draft)) return;
    const jets = state.jets.map((j) => ({ ...j })), home = !!state.home;
    let film = films.get(key) ?? (draft ? films.get(name) : null);
    if (!film) {
      if (!draft && (took > 400 || (!shown && jets.length > 6))) refilm(true); // one that takes long is seen in a draft first
      tell('solving');
      film = await solver.film(jets, filmChoice(state, draft));
      if (!film || dead) return;
      took = film.ms * (draft ? 2 : 1);
      films.set(name, film);
      if (films.size > 10) films.delete(films.keys().next().value);
    }
    if (!draft && wish !== key) return;
    show({ film, jets, key, draft, home });
  }
  /** Put a film on show. It is made ready behind the one on show, a little at every picture, so that none comes late. */
  function show(one, atOnce = !shown) {
    if (!atOnce && coming) { later = one; return; }
    baked = [...half];
    painter.load(one.film, [0, 0, ...half], { ...ink(one), slowly: !atOnce });
    if (atOnce) { shown = one; coming = later = null; gauge(); tell('film'); wake(); } else { coming = one; run(); }
  }
  /** How long the ink takes here: a few pictures are timed at two sizes, once, before anything plays. */
  function gauge() {
    if (pace.timed || !shown || canvas.width < 64) return;
    const time = (size) => { let best = Infinity; for (const at of [0.35, 0.55, 0.8]) { const t0 = performance.now(); for (let i = 0; i < 2; i++) { painter.draw({ ...ink(shown), now: at * T, view: view(), scale: size }); painter.finish(); } best = Math.min(best, (performance.now() - t0) / 2); } return best; };
    time(0.5); // the first pictures wait for the shaders, and for a sleepy chip
    pace.time(time(0.25), time(0.5));
  }
  /** While a hand moves something every picture has to come in time; what stands still is drawn as finely as it can be. */
  const atWork = () => performance.now() - hand < 150;
  const moves = () => (playing && !block()) || atWork(); // the block of time is one picture whatever the clock says
  const fineness = () => (moves() ? pace.fine : 1);
  function arrive() {
    shown = coming; coming = null; shot = 0; dirty = true; tell('film');
    if (later) { const one = later; later = null; show(one); }
  }
  /** A film's jets as the painter wants them. Ink that is to come home does not fade. */
  const ink = ({ jets, home }) => ({ jets: jets.map((j) => ({ ...(home ? outAndBack(j, T) : j), ...INKS[find(j.id)?.ink ?? j.ink] })), ...(home ? { life: T + 1, fade: 1e3 } : {}) });

  // ---- the jets
  const marks = new Map();
  function mark(j) {
    const hit = svg('circle', { class: 'hit' }), cup = svg('path', { class: 'cup' }), badge = svg('path', { class: 'way' }), stem = svg('line', { class: 'stem' }), aim = svg('circle', { class: 'aim' });
    const g = svg('g', { class: 'jet', tabindex: edit ? 0 : -1, role: 'button', 'data-id': j.id }, stem, aim, hit, cup, badge);
    g.addEventListener('keydown', (e) => key(e, j.id));
    if (edit === 'all') g.addEventListener('focus', () => select(j.id));
    layer.append(g);
    marks.set(j.id, { g, hit, cup, badge, stem, aim });
    return marks.get(j.id);
  }
  function place() {
    const unit = size[0] / (2 * view()[2]), live = new Set();
    layer.setAttribute('viewBox', `0 0 ${size[0]} ${size[1]}`);
    layer.classList.toggle('away', !!block());
    for (const j of state.jets) {
      const m = marks.get(j.id) ?? mark(j), [x, y] = toPx(j.x, j.y), turn = -j.angle, h = LIP * unit, d = CUP * unit, ink = INKS[j.ink] ?? INKS.azure;
      live.add(j.id);
      const at = (r, s = 0) => [x + r * Math.cos(turn) - s * Math.sin(turn), y + r * Math.sin(turn) + s * Math.cos(turn)].map((v) => v.toFixed(1)).join(',');
      m.cup.setAttribute('d', `M${at(0, -h)} L${at(-d * 0.4, -h)} C${at(-d * 1.15, -h)} ${at(-d * 1.15, h)} ${at(-d * 0.4, h)} L${at(0, h)}`);
      m.cup.style.stroke = `rgb(${ink.light.map((v) => Math.round(255 * v)).join()})`;
      const [bx, by] = at(-d * 0.46).split(','), big = clamp(h / 13, 0.75, 1.6);
      m.badge.setAttribute('d', ICON[wayOf(j)]); m.badge.setAttribute('transform', `translate(${bx},${by}) scale(${big.toFixed(2)})`);
      m.hit.setAttribute('cx', bx); m.hit.setAttribute('cy', by); m.hit.setAttribute('r', Math.max(24, d * 0.85).toFixed(1));
      const [ax, ay] = at(Math.max(d * 1.5, 46)).split(',');
      m.aim.setAttribute('cx', ax); m.aim.setAttribute('cy', ay); m.aim.setAttribute('r', 8);
      const [sx, sy] = at(6).split(','); m.stem.setAttribute('x1', sx); m.stem.setAttribute('y1', sy); m.stem.setAttribute('x2', ax); m.stem.setAttribute('y2', ay);
      m.g.classList.toggle('chosen', selected === j.id);
      m.g.setAttribute('aria-label', `${ink.name} jet, runs ${WAY_NAME[wayOf(j)]}`);
    }
    for (const [id, m] of marks) if (!live.has(id)) { m.g.remove(); marks.delete(id); }
  }
  // the stirs: a curl where a hand turns the fluid, bright at its moment; a tap takes it away
  const curls = new Map();
  function placeStirs() {
    const all = state.medium === 'gas' ? [] : state.stirs; // the gas knows nothing of them
    for (const one of all) {
      let g = curls.get(one.id);
      if (!g) {
        g = svg('g', { class: 'stir', role: 'button', tabindex: stirs ? 0 : -1, 'data-stir': one.id, 'aria-label': `Stir at ${one.at.toFixed(1)} s` }, svg('circle', { class: 'hit', r: 24 }), svg('path', { class: 'curl', d: CURL }), svg('path', { class: 'tip', d: CURL_TIP }));
        g.addEventListener('keydown', (e) => { if (['Enter', ' ', 'Delete', 'Backspace'].includes(e.key)) { api.unstir(one.id); e.preventDefault(); e.stopPropagation(); } });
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
  function changed(draft) { state.preset = ''; state.jets.forEach(settle); place(); refilm(draft); tell('state'); }
  const wayOf = (j) => (state.home ? 1 : j.time); // a fluid sent home has no ink that runs backward
  /** A jet stays in the picture whole, from its mouth to the back of its cup and from lip to lip. */
  function keep(j) {
    const c = Math.cos(j.angle), s = Math.sin(j.angle), air = (across) => Math.max(AIR, LIP * Math.abs(across) + 0.02);
    j.x = clamp(j.x, Math.max(0, CUP * c) + air(s) - half[0], Math.min(0, CUP * c) - air(s) + half[0]);
    j.y = clamp(j.y, Math.max(0, CUP * s) + air(c) - half[1], Math.min(0, CUP * s) - air(c) + half[1]);
  }
  function flip(id) { const j = find(id); if (!j || state.home) return; j.time = j.time === 1 ? -1 : j.time === -1 ? 0 : 1; changed(false); }
  function key(e, id) {
    const j = find(id), step = e.shiftKey ? 0.02 : 0.06, turn = e.shiftKey ? 0.03 : 0.12;
    const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
    if (!j || !edit) return;
    if (e.key === 'Enter' || e.key === ' ') flip(id);
    else if (edit !== 'all') return;
    else if (move) { j.x += move[0]; j.y += move[1]; keep(j); changed(false); }
    else if (e.key === '[' || e.key === ']') { j.angle += e.key === '[' ? turn : -turn; keep(j); changed(false); }
    else if (e.key === 'Delete' || e.key === 'Backspace') api.remove(id);
    else return;
    e.preventDefault(); e.stopPropagation();
  }

  // ---- the hand: a tap flips a jet, a drag moves it, its ring aims it; elsewhere a drag pans and two fingers zoom
  const fingers = new Map();
  const local = (e) => { const b = el.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  function down(e) {
    if (e.button > 0) return;
    const p = local(e), g = e.target.closest?.('.jet'), id = g ? +g.dataset.id : null, curl = e.target.closest?.('.stir');
    fingers.set(e.pointerId, p);
    if (block()) { held = { scrub: true }; el.setPointerCapture(e.pointerId); api.seek(T * (1 - p[1] / size[1])); return; } // up the block is later
    if (fingers.size === 2 && edit === 'all') { if (held?.id && held.moved) refilm(false); held = { pinch: true, ...spread() }; return; }
    if (fingers.size > 1) return;
    if (id && edit) { const j = find(id), [x, y] = toPlane(...p); held = { id, aim: e.target.classList.contains('aim'), at: p, dx: j.x - x, dy: j.y - y, moved: false }; if (edit === 'all') { el.setPointerCapture(e.pointerId); select(id); } }
    else held = { at: p, x: cam.x, y: cam.y, moved: false, curl: curl && +curl.dataset.stir };
  }
  const spread = () => { const [a, b] = [...fingers.values()]; return { gap: Math.hypot(a[0] - b[0], a[1] - b[1]), mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], from: { ...cam } }; };
  function move(e) {
    if (!fingers.has(e.pointerId)) return;
    const p = local(e);
    fingers.set(e.pointerId, p);
    if (!held) return;
    if (held.scrub) { api.seek(T * (1 - p[1] / size[1])); return; }
    if (held.pinch) {
      if (fingers.size < 2) return;
      const s = spread(), zoom = clamp(held.from.zoom * s.gap / Math.max(1, held.gap), 1, 40);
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
    } else if (cam.zoom > 1) { const [, , w, h] = view(); pan(held.x - 2 * (p[0] - held.at[0]) / size[0] * w, held.y + 2 * (p[1] - held.at[1]) / size[1] * h, cam.zoom); }
  }
  function up(e) {
    if (!fingers.delete(e.pointerId) || !held) return;
    const was = held;
    held = null;
    if (was.scrub) { wake(); return; }
    if (was.pinch || e.type === 'pointercancel') { if (was.id && was.moved) refilm(false); return; }
    if (was.id) { if (was.moved) refilm(false); else if (!was.aim) flip(was.id); return; }
    if (was.moved) return;
    if (was.curl && stirs) api.unstir(was.curl);
    else if (selected) select(null);
    else if (stirs && state.medium === 'gas') { gas?.poke?.(...toPlane(...was.at)); wake(); }
    else if (stirs) api.stir(...toPlane(...was.at));
    else tell('tap');
  }
  function wheel(e) {
    e.preventDefault();
    if (block()) return;
    const [px, py] = local(e);
    if (e.ctrlKey || !e.deltaX) zoomAt(px, py, cam.zoom * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0022)));
    else { const [, , w, h] = view(); pan(cam.x + 2 * e.deltaX / size[0] * w, cam.y - 2 * e.deltaY / size[1] * h, cam.zoom); }
  }
  if (edit) {
    el.addEventListener('pointerdown', down); addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    if (edit === 'all') el.addEventListener('wheel', wheel, { passive: false });
    el.style.touchAction = edit === 'all' ? 'none' : 'pan-y';
  }

  // ---- the clock
  function run() { if (!raf && !dead) { before = 0; raf = requestAnimationFrame(tick); } }
  /** Look again: what is on show has changed. */
  function wake() { shot = 0; dirty = true; run(); }
  function advance(s) {
    const wrap = real(state, 'wrap'), way = state.dir * (wrap === 'bounce' ? back : 1);
    dim = 1;
    if (hold > 0) {
      hold -= s;
      if (hold > 0) { dim = Math.min(1, hold / 0.25); return; }
      now = way > 0 ? 0 : T;
      return;
    }
    now += s * way;
    if (wrap === 'loop') now = ((now % T) + T) % T;
    else if (now < 0 || now > T) {
      if (wrap === 'bounce') { now = now < 0 ? -now : 2 * T - now; back = -back; } else { now = clamp(now, 0, T); hold = HOLD; }
    } else if (wrap === 'take') dim = Math.min(1, (way > 0 ? now : T - now) / 0.2 + 0.05);
  }
  function tick(t) {
    raf = 0;
    if (dead) return;
    const gap = before ? t - before : 1000 / 60;
    if (before && gap < 12.5) { raf = requestAnimationFrame(tick); return; } // sixty pictures a second, on a screen of 120 too
    before = t;
    const spare = pace.next(gap, { blank: !shown, coming: !!coming, hand: atWork(), playing, ink: shot < SHOTS ? fineness() : 0 });
    if (coming && painter.more(spare)) arrive();
    if (playing && !held?.scrub) { advance(Math.min(gap, 50) / 1000); if (!block()) { dirty = true; shot = 0; } }
    placeClock();
    if (dirty || (shot < SHOTS && (playing || !atWork()))) { draw(); dirty = false; } // with a hand at work on a film that stands, one look at each change will do
    if (playing || shot < SHOTS || dirty || coming) raf = requestAnimationFrame(tick);
    tell('time');
  }
  function draw() {
    const isGas = state.medium === 'gas';
    canvas.hidden = isGas;
    if (gasCanvas) gasCanvas.hidden = !isGas;
    if (isGas) { shot = drawGas() ? 0 : SHOTS; return; }
    if (!shown) return;
    const [, , w] = view(), cut = block(), size = fineness(), moving = moves();
    // when still, the ink is drawn at full size and averaged over a few pictures, each a fraction of a pixel aside
    painter.draw({
      ...ink(shown), now, view: view(), cue: CUE[real(state, 'cue')], meet: MEET[state.meet], dim: cut ? 1 : dim, scale: size, shot: moving ? 0 : shot,
      cut: cut ? [-half[0], state.cut ?? 0, half[0], state.cut ?? 0] : null, glow: 0.35 * Math.min(1, w),
    });
    shot = moving ? 0 : shot + 1;
  }
  function drawGas() {
    if (!makeGas) return false;
    if (!gasCanvas) {
      gasCanvas = document.createElement('canvas'); gasCanvas.className = 'gas'; gasCanvas.setAttribute('role', 'img'); canvas.after(gasCanvas);
      gasCanvas.width = canvas.width; gasCanvas.height = canvas.height;
      try { gas = makeGas(gasCanvas); } catch (e) { console.warn(e); } // a chip that gives no second canvas: the picture stays empty
    }
    if (!gas) return false;
    if (outgrown(poured)) poured = [...half];
    const jets = state.jets.map((j) => ({ ...j, ...INKS[j.ink] })), key = filmKey(state) + poured;
    if (key !== gasKey) {
      gasKey = key; gasBusy = true; gasMade = false; tell('solving');
      Promise.resolve(gas.load({ jets, T, half: [...poured], home: !!state.home })).then(() => { if (!dead && key === gasKey) { gasMade = true; wake(); } },
        (e) => { console.warn(e); if (key === gasKey) { gasBusy = false; tell('film'); } });
    }
    const behind = gas.draw({ now, view: view(), jets, cue: real(state, 'cue'), meet: state.meet, dim });
    if (gasMade && !behind) { gasBusy = gasMade = false; tell('film'); } // it has come up from the dark and stands at its moment
    return behind;
  }

  const watch = new ResizeObserver(fit);
  watch.observe(el);
  // a browser may take the graphics chip away (a phone does, from a page left in the background) and give it back empty
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => { if (dead) return; painter = createPainter(canvas); if (shown) show(later ?? coming ?? shown, true); });

  const api = {
    el, state, T,
    get now() { return now; }, get playing() { return playing; }, get film() { return shown?.film ?? null; }, get selected() { return selected; },
    get solving() { return state.medium === 'gas' ? gasBusy : solver.busy || !!coming; }, get zoom() { return cam.zoom; }, get pace() { return pace; }, get gas() { return gas; },
    on(f) { listeners.add(f); return () => listeners.delete(f); },
    /** Change choices (medium, feel, wrap, cue, meet, dir, block, cut) or everything (a whole new state). What is not named stays. */
    set(patch, { keepTime = true } = {}) {
      const whole = !!patch.jets, chosen = selected;
      if (!whole && 'cut' in patch) hand = performance.now(); // the cut is dragged through the plane
      Object.assign(state, patch);
      if (whole) { selected = null; cam = { x: 0, y: 0, zoom: 1 }; if (!keepTime) { now = state.dir > 0 ? 0 : T; back = 1; hold = 0; } fit(); }
      place(); placeStirs(); refilm(false); wake(); tell('state');
      if (selected !== chosen) tell('select');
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
    stir(x, y, at = now, turn = 2) { state.stirs = [...state.stirs, stir(x, y, at, turn)].slice(-STIRS_MOST); placeStirs(); refilm(false); tell('state'); },
    unstir(id) { state.stirs = state.stirs.filter((one) => one.id !== id); placeStirs(); refilm(false); tell('state'); },
    calm() { state.stirs = []; placeStirs(); refilm(false); tell('state'); },
    home() { pan(0, 0, 1); },
    toPlane, toPx,
    /** A copy of the picture as it stands, for a figure that the stage has left. */
    poster() {
      draw();
      const from = state.medium === 'gas' && gasCanvas ? gasCanvas : canvas, copy = document.createElement('canvas');
      copy.width = from.width; copy.height = from.height; copy.getContext('2d').drawImage(from, 0, 0);
      return copy;
    },
    describe() { const n = (w) => state.jets.filter((j) => wayOf(j) === w).length; return `${CHOICES.medium.of[state.medium]}. Jets that run forward: ${n(1)}, backward: ${n(-1)}${n(0) ? `, both ways: ${n(0)}` : ''}`; },
    stop() { dead = true; cancelAnimationFrame(raf); watch.disconnect(); solver.stop(); gas?.free?.(); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); el.remove(); },
  };
  refilm(false);
  return api;
}
