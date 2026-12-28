// stage.js — what the live figures stand on: a picture of a film with what is drawn over it, the clock that moves it, the bar of time under it, and the asking for films.
import { painter, anew, lost } from './painter.js';
import { filmFor, letGo, flowAt, mod } from './films.js';
import { jetAt } from './engine.js';
import { el, onDensity, button } from './figs/ui.js';

export const ORANGE = '#ff8a3c', BLUE = '#5ab4ff', WHITE = '#ffffff';
/** How finely the ink of a moving picture may be painted, from 0 to 1: less where the pictures do not come in time (the clock says so). And whether the picture that is asked for just now is one of these. */
let fineness = 1, playing = false;

/** An arrow with a head of the size k. */
export function arrow(g, x0, y0, x1, y1, k) {
  const l = Math.hypot(x1 - x0, y1 - y0) || 1, ux = k * (x1 - x0) / l, uy = k * (y1 - y0) / l;
  g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.moveTo(x1 - ux - 0.65 * uy, y1 - uy + 0.65 * ux); g.lineTo(x1, y1); g.lineTo(x1 - ux + 0.65 * uy, y1 - uy - 0.65 * ux); g.stroke();
}
/** A mouth: a ring, and beside it an arrow of its stream, which goes the way [ux, uy] and leaves the mouth (`out`) or comes into it. */
export function mouth(g, [px, py], r, [ux, uy], out, long = 11) {
  const from = out ? r + 3 : -(r + 3 + long), x = px + from * ux, y = py + from * uy;
  g.lineCap = 'round'; g.beginPath(); g.arc(px, py, r, 0, 2 * Math.PI); g.stroke(); arrow(g, x, y, x + long * ux, y + long * uy, 0.2 * long + 3);
}

/**
 * A picture. o: { label, view: [middle x, y, half width] (of the strip; its height follows the box), aspect (height over width), max (CSS px) }.
 *   hand(kind, x, y, e)   hears a pointer: 'over', 'down', 'drag', 'up', 'out'; and 'key' with the two parts of a push by the arrow keys
 *   takes(x, y)           whether a finger that is set down there takes hold of something: then the page does not scroll
 * Gives { canvas, to, scale, show(film), set(options), draw(t), soon() }. Options: { much, carriers, inks, inked, life, fade, lift, still, flow: null | 'blown' | 'caught' | 'wind' |
 * [{ at(x, y, out), colour, alpha, turn }], under(g, to, t), over(g, to, scale), flip, back, dim, mirrors, jets, names, rings }.
 */
export function stage(parent, { label = '', view = [0, 0, 1], aspect = 0.625, max = 620, hand = null, takes = null } = {}) {
  const canvas = el('canvas', { role: 'img', 'aria-label': label, class: 'stage' }), g = canvas.getContext('2d', { alpha: false });
  parent.append(canvas);
  let film = null, o = { mirrors: true, jets: true }, w = 0, h = 0, dpr = 1, last = 0, due = 0, kept = null, note = null;
  const half = () => [view[2], view[2] * h / w], scale = () => w / (2 * view[2]);
  /** From the strip to CSS pixels of the picture, and back from an event of the pointer. */
  const to = (x, y) => { const [a, b] = half(), s = o.flip ? -1 : 1; return [w * (0.5 + s * 0.5 * (x - view[0]) / a), h * (0.5 - 0.5 * (y - view[1]) / b)]; };
  const at = (e) => { const r = canvas.getBoundingClientRect(), [a, b] = half(), s = o.flip ? -1 : 1; return [view[0] + s * (2 * (e.clientX - r.left) / r.width - 1) * a, view[1] - (2 * (e.clientY - r.top) / r.height - 1) * b]; };

  function fit() {
    const pad = getComputedStyle(parent), box = parent.clientWidth - (parseFloat(pad.paddingLeft) || 0) - (parseFloat(pad.paddingRight) || 0), high = Math.min(max, Math.max(240, 0.8 * innerHeight));
    const W = Math.max(40, Math.min(box, high / aspect)), H = Math.round(W * aspect), D = Math.min(2.5, window.devicePixelRatio || 1);
    if (W === w && H === h && D === dpr) return;
    w = W; h = H; dpr = D;
    canvas.style.width = `${w}px`; canvas.style.height = `${h}px`; canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    draw(last, false);
  }

  /** Arrows of a flow: `at(x, y, out)` gives it, in tiles a second. `turn`: by how much each is turned, in radians. */
  function arrows({ at: flow, colour, alpha = 1, turn = 0, wide = 1.6, shift = 0 }) {
    const gap = Math.max(22, Math.min(38, w / 19)), v = [0, 0], n = Math.ceil(w / gap), m = Math.ceil(h / gap), sign = o.flip ? -1 : 1, way = o.back ? -1 : 1, [a, b] = half();
    g.strokeStyle = g.fillStyle = colour; g.lineWidth = wide; g.lineCap = 'round';
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const px = (i + 0.5) * w / n + shift, py = (j + 0.5) * h / m, x = view[0] + sign * (2 * px / w - 1) * a, y = view[1] - (2 * py / h - 1) * b;
      if (Math.abs(y) > 0.5 * film.h) continue;
      flow(x, y, v);
      if (turn) { const C = Math.cos(turn), S = Math.sin(turn), u = v[0]; v[0] = C * u - S * v[1]; v[1] = S * u + C * v[1]; }
      // (short arrows for slow places: the length goes with the root of the speed, or most of the picture would be dots. Run backward, all goes the other way)
      const speed = Math.hypot(v[0], v[1]), l = Math.min(1.25 * gap, 0.95 * gap * Math.sqrt(speed / 0.8));
      if (l < 2.2) { g.globalAlpha = 0.4 * alpha; g.fillRect(px - 0.7, py - 0.7, 1.4, 1.4); continue; }
      const ux = way * sign * 0.5 * l * v[0] / speed, uy = -way * 0.5 * l * v[1] / speed;
      g.globalAlpha = alpha * Math.min(1, 0.35 + l / gap); arrow(g, px - ux, py - uy, px + ux, py + uy, Math.min(5, 0.42 * l));
    }
    g.globalAlpha = 1;
  }

  /** The mirrors: upright lines at every whole number that the strip has one at. */
  function mirrorLines() {
    const long = film.w, lines = film.scene.lines || [{ x: 0 }, { x: 1 }], [a] = half();
    g.lineWidth = 1.25;
    for (const { x, plain } of lines) for (let k = Math.floor((view[0] - a - x) / long); k <= Math.ceil((view[0] + a - x) / long); k++) {
      const [px] = to(x + k * long, 0);
      if (px < -1 || px > w + 1) continue;
      const q = Math.max(0.7, Math.min(w - 0.7, px)), end = q > w - 20;
      g.strokeStyle = plain ? 'rgba(255,255,255,.85)' : 'rgba(255,255,255,.55)'; g.setLineDash(plain ? [] : [2, 6]); g.beginPath(); g.moveTo(q, 0); g.lineTo(q, h); g.stroke();
      if (o.names && q > 20) { g.font = '13px system-ui, sans-serif'; g.textAlign = end ? 'right' : 'left'; g.textBaseline = 'bottom'; g.fillStyle = 'rgba(255,255,255,.86)'; g.fillText('mirror', q + (end ? -7 : 7), h - 7); }
    }
    g.setLineDash([]);
  }
  /** The mouths: a ring where a jet blows, and one where its partner catches; lit while they do. */
  function mouths(t) {
    const { scene, T } = film, s = scale(), [a] = half(), much = o.much || [1, 1], turn = o.back ? -1 : 1;
    const each = (jet, own, way, out, tint) => {
      // (in the mirror, and with time turned round, a heading keeps its part along the strip and turns the other. Run backward all of it is turned, and what blew catches)
      const { dx, dy } = jetAt(jet, own, T), goes = [turn * (o.flip ? -1 : 1) * dx, turn * (way > 0 ? -dy : dy)], leaves = out !== !!o.back, on = mod(own - jet.at, T) < jet.blow, r = Math.max(6, 0.8 * jet.r * s);
      for (let k = -2; k <= 2; k++) {
        const x = way * jet.x + k * film.w; if (Math.abs(x - view[0]) > a + jet.r) continue;
        const [px, py] = to(x, jet.y);
        g.strokeStyle = tint; g.globalAlpha = on ? 1 : 0.55; g.lineWidth = on ? 2.4 : 1.6; mouth(g, [px, py], r, goes, leaves); g.globalAlpha = 1;
        if (o.names) { const above = (leaves ? goes[1] : -goes[1]) > 0.5 || py + r + 24 > h; g.font = '600 13px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = above ? 'bottom' : 'top'; g.fillStyle = tint; g.fillText(leaves ? 'blows' : 'catches', px, py + (above ? -1 : 1) * (r + 7)); }
      }
    };
    for (const jet of scene.jets) {
      if (much[0]) each(jet, t, 1, true, o.rings || ORANGE);
      if (much[1] && (scene.shares !== false || scene.catches)) each(jet, scene.tau - t, -1, false, o.rings || BLUE);
    }
    for (const jet of scene.also || []) each(jet, t, 1, !jet.pump, BLUE); // (a jet that is in no mirror: one that blows, or a pump, whose stream goes into its mouth)
  }

  /** Draws the moment t. `moving`: another picture follows at once, so where the card is slow this one may be coarser. One that stays is made fine by and by. */
  function draw(t, moving = playing) {
    last = t; if (due) { cancelAnimationFrame(due); due = 0; }
    if (!w) return;
    if (kept && kept.film === film && kept.t === t && kept.w === canvas.width) { lay(t, kept.ink); return; }
    const P = film && painter(), [a, b] = half(), what = { ...o, film, t, view: [view[0], view[1], a, b], w: canvas.width, h: canvas.height };
    P?.drop(canvas);
    if (film && !P !== !!note) { note?.remove(); note = P ? null : el('p', { class: 'fig-readout' }, `${lost() ? 'The graphics card has stopped painting the ink' : 'This browser gives the page no WebGL 2, which paints the ink'}. The arrows show the wind instead.`); if (note) parent.after(note); }
    const bare = !P || (o.much && !o.much[0] && !o.much[1]), size = bare ? null : P.paint(what, moving ? fineness : 0, 1 / dpr), ready = ([W, H]) => keep(t, { from: P.canvas, at: P.canvas.height - H, W, H });
    lay(t, size && ready(size));
    if (size && !size[2] && !moving) P.refine(canvas, what, (fine) => lay(t, ready(fine)));
  }
  /** Where the ink stands still while much is drawn over it (`still`), it is painted once and kept. */
  function keep(t, ink) {
    if (!o.still) return ink;
    const own = kept?.ink.from || document.createElement('canvas');
    own.width = ink.W; own.height = ink.H; own.getContext('2d', { alpha: false }).drawImage(ink.from, 0, ink.at, ink.W, ink.H, 0, 0, ink.W, ink.H);
    kept = { film, t, w: canvas.width, ink: { from: own, at: 0, W: ink.W, H: ink.H } };
    return kept.ink;
  }
  /** The ink that is ready (the picture it is in, from which row on, how wide and how high), and what is drawn over it. */
  function lay(t, ink) {
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, canvas.width, canvas.height);
    if (ink) {
      const { from, at: row, W, H } = ink;
      g.imageSmoothingEnabled = W < canvas.width; if (o.flip) g.setTransform(-1, 0, 0, 1, canvas.width, 0);
      g.globalAlpha = o.dim ?? 1; g.drawImage(from, 0, row, W, H, 0, 0, canvas.width, canvas.height); g.globalAlpha = 1;
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!film) return;
    o.under?.(g, to, t);
    const flow = o.flow || (note && !ink ? 'wind' : null);
    if (flow) for (const f of typeof flow === 'string' ? [{ at: (x, y, out) => flowAt(film, flow, x, y, t, out), colour: { blown: ORANGE, caught: BLUE, wind: WHITE }[flow] }] : flow) arrows(f);
    if (o.mirrors) mirrorLines();
    if (o.jets) mouths(t);
    o.over?.(g, to, scale());
  }
  /** Draws once more with the screen's next picture, however often it is asked for. */
  const soon = () => { due ||= requestAnimationFrame(() => { due = 0; draw(last); }); };

  if (hand) {
    canvas.tabIndex = 0;
    let held = false;
    canvas.addEventListener('pointerdown', (e) => { held = true; try { canvas.setPointerCapture(e.pointerId); } catch { /* a pointer that is gone */ } hand('down', ...at(e), e); });
    canvas.addEventListener('pointermove', (e) => { hand(held ? 'drag' : 'over', ...at(e), e); });
    for (const kind of ['pointerup', 'pointercancel']) canvas.addEventListener(kind, (e) => { if (held) { held = false; hand(kind === 'pointerup' ? 'up' : 'lost', ...at(e), e); } });
    // (a finger scrolls the page, but where it has taken hold of something. The browser has to hear that as the finger lands)
    canvas.addEventListener('touchstart', (e) => { if (e.touches.length === 1 && takes?.(...at(e.touches[0]))) e.preventDefault(); }, { passive: false });
    canvas.addEventListener('keydown', (e) => { const push = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (push) { e.preventDefault(); hand('key', (o.flip ? -1 : 1) * push[0], push[1], e); } });
  }
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => requestAnimationFrame(fit)).observe(parent);
  onDensity(() => requestAnimationFrame(fit));
  canvas.addEventListener('contextrestored', soon); anew.add(() => { kept = null; soon(); });
  fit();
  return { canvas, to, scale, draw, soon, show(f) { film = f; kept = null; soon(); }, set(more) { o = { ...o, ...more }; soon(); } };
}

/** A clock of a loop of T seconds that plays forwards or backwards. `paint(t)` at every picture, sixty a second at the most. */
export function clock({ T, paint, reduced = false, at = 0, rate = 1 }) {
  let t = at, id = 0, due = 0, before = 0, live = false, slow = 0, quick = 0, best = 100;
  const c = { T, dir: 1, playing: !reduced, hear: new Set() };
  const tell = () => { playing = live && c.playing; paint(t); playing = false; for (const f of c.hear) f(t); };
  const soon = () => { due ||= requestAnimationFrame(() => { due = 0; tell(); }); };
  function tick(now) {
    if (!live) return;
    id = requestAnimationFrame(tick);
    const gap = now - before;
    if (before && gap < 13) return;                               // (a screen of 120 a second gets every other one)
    if (before && gap < 250) {
      // (how finely the ink is painted goes by whether the pictures come in time, by the best that this screen has shown: a phone that saves power has thirty a second and is not late)
      best = Math.min(gap, best + 0.01);
      if (gap > 1.5 * best + 4) { quick = Math.max(0, quick - 20); if (++slow > 5) { slow = 0; fineness = Math.max(0.4, fineness * 0.82); } } else { slow = Math.max(0, slow - 0.2); if (++quick > 60 && fineness < 1) { quick = 0; fineness = Math.min(1, fineness * 1.2); } }
      if (c.playing) { t = mod(t + c.dir * rate * Math.min(gap, 100) / 1000, c.T); tell(); }
    }
    before = now;
  }
  return Object.assign(c, {
    get: () => t, set(x) { t = mod(x, c.T); soon(); },
    play(on = true) { c.playing = on; soon(); }, still: () => c.play(false), again: soon,
    start() { if (live) return; live = true; before = 0; soon(); id = requestAnimationFrame(tick); },
    stop() { live = false; cancelAnimationFrame(id); },
  });
}

/**
 * Play, and the bar of time: one period from left to right, with a hand at now and a hollow one at the mirrored moment. `film()`: what it is of (its jets' times are drawn on it), or null.
 */
export function timeBar(parent, c, film) {
  const row = el('div', { class: 'time-row' });
  parent.append(row);
  const play = button(row, { text: '', title: 'Play or pause', onClick: () => c.play(!c.playing) });
  play.classList.add('play');
  const bar = el('canvas', { class: 'time-bar', role: 'slider', tabindex: '0', 'aria-label': 'Moment of the period', 'aria-valuemin': '0', 'aria-valuemax': String(c.T) }), g = bar.getContext('2d');
  row.append(bar);
  let w = 0, dpr = 1, look = null, points = null, beat = 0;
  const PAD = 9, H = 44, px = (t) => PAD + (w - 2 * PAD) * t / c.T;
  function fit() { w = Math.max(60, bar.clientWidth); dpr = Math.min(3, window.devicePixelRatio || 1); bar.width = Math.round(w * dpr); bar.height = Math.round(H * dpr); look = null; draw(); }
  function draw() {
    if (!w) return;
    look ||= getComputedStyle(bar); const colour = (name) => look.getPropertyValue(name).trim() || '#888', ink = colour('--ink'), muted = colour('--muted'), orange = colour('--blown'), blue = colour('--caught');
    const t = c.get(), f = film(), T = c.T, y = 20;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, H);
    g.lineCap = 'round'; g.lineWidth = 4; g.strokeStyle = colour('--axis'); g.beginPath(); g.moveTo(px(0), y); g.lineTo(px(T), y); g.stroke();
    if (f) {
      // (blowing on the upper rail, catching on the lower one: with several jets the two may go on at once. A jet that swings is never quite still, and has no stretches)
      const { jets, also = [], shares, catches, tau } = f.scene, plain = jets.filter((j) => !j.score);
      g.lineCap = 'butt'; g.lineWidth = 5;
      for (const [jet, way] of [...plain.map((j) => [j, 1]), ...(shares === false && !catches ? [] : plain.map((j) => [j, -1])), ...also.map((j) => [j, 0])]) {
        const a = mod(way >= 0 ? jet.at : tau - jet.at - jet.blow, T), Y = y + (way > 0 ? -2.5 : 2.5);
        for (const k of [-1, 0, 1]) { const from = Math.max(0, a + k * T), end = Math.min(T, a + jet.blow + k * T); if (end > from) { g.strokeStyle = way > 0 ? orange : blue; g.beginPath(); g.moveTo(px(from), Y); g.lineTo(px(end), Y); g.stroke(); } }
      }
    }
    g.font = `12px ${look.fontFamily || 'system-ui'}`; g.textBaseline = 'alphabetic';
    if (f && (f.scene.shares !== false || f.scene.catches)) {
      // the two moments at which the strip is its own mirror image: where the hands meet
      for (const m of [mod(f.scene.tau / 2, T), mod(f.scene.tau / 2 + T / 2, T)]) for (const q of m < 1e-6 ? [0, T] : [m]) { g.strokeStyle = muted; g.lineWidth = 1.5; g.beginPath(); g.moveTo(px(q), y - 9); g.lineTo(px(q), y + 9); g.stroke(); }
      const s = mod(f.scene.tau - t, T);
      if (points === 'mirrored') { g.lineWidth = 2.5; g.strokeStyle = blue; g.beginPath(); g.arc(px(s), y, 10 + 4 * beat, 0, 7); g.stroke(); }
      g.fillStyle = colour('--surface'); g.strokeStyle = muted; g.lineWidth = 2; g.beginPath(); g.arc(px(s), y, 6, 0, 7); g.fill(); g.stroke();
    }
    if (points === 'now') { g.lineWidth = 2.5; g.strokeStyle = orange; g.beginPath(); g.arc(px(t), y, 11 + 4 * beat, 0, 7); g.stroke(); }
    g.fillStyle = ink; g.beginPath(); g.arc(px(t), y, 8, 0, 7); g.fill();
    g.fillStyle = muted; g.textAlign = 'left'; g.fillText('0', px(0) - 3, H - 3); g.textAlign = 'right'; g.fillText(`${T} s`, px(T) + 6, H - 3);
    g.textAlign = 'center'; g.fillStyle = ink; g.fillText(`${t.toFixed(1)} s`, Math.max(px(0) + 26, Math.min(px(T) - 30, px(t))), H - 3);
    bar.setAttribute('aria-valuenow', t.toFixed(2)); bar.setAttribute('aria-valuetext', `${t.toFixed(1)} of ${T} seconds`);
    const icon = c.playing ? '❚❚' : '▶\uFE0E'; if (play.textContent !== icon) { play.textContent = icon; play.setAttribute('aria-label', c.playing ? 'Pause' : 'Play'); }
  }
  let held = false;
  const take = (e) => { const r = bar.getBoundingClientRect(); c.set(Math.max(0, Math.min(c.T * 0.99999, (e.clientX - r.left - PAD) / (r.width - 2 * PAD) * c.T))); };
  bar.addEventListener('pointerdown', (e) => { held = true; c.play(false); try { bar.setPointerCapture(e.pointerId); } catch { /* it is gone */ } take(e); });
  bar.addEventListener('pointermove', (e) => { if (held) take(e); });
  for (const kind of ['pointerup', 'pointercancel']) bar.addEventListener(kind, () => { held = false; });
  bar.addEventListener('keydown', (e) => {
    const by = { ArrowRight: 0.05, ArrowUp: 0.05, ArrowLeft: -0.05, ArrowDown: -0.05, PageUp: 0.5, PageDown: -0.5 }[e.key], place = { Home: 0, End: c.T * 0.99999 }[e.key];
    if (e.key === ' ') c.play(!c.playing); else if (by || place !== undefined) { c.play(false); c.set(by ? c.get() + by : place); } else return;
    e.preventDefault();
  });
  c.hear.add(draw); bar.addEventListener('contextrestored', draw);
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => requestAnimationFrame(fit)).observe(bar);
  onDensity(() => requestAnimationFrame(fit)); fit();
  return { draw, theme() { look = null; draw(); }, /** One of the two hands is spoken of: `which` 'now' or 'mirrored', or null. */ point(which, k = 0) { if (which || points) { points = which; beat = k; draw(); } } };
}

/** Asks for films for the picture `st` in `box`, one at a time. The film that was wanted last goes on show; until it is there, the solve's round stands over the picture. */
export function asker(node, box, st, c) {
  let wanted = null, note = null;
  return {
    get waiting() { return !!wanted; },
    /** `then(film)`: told as it goes on show. `first`: before what other figures have asked for. */
    ask(scene, then = null, first = true) {
      if (wanted) letGo(wanted.scene);
      note?.remove(); note = box.appendChild(el('div', { class: 'solving', 'aria-live': 'polite' }, 'Solving…'));
      const mine = wanted = { scene };
      filmFor(scene, { first, hear: ({ n, of }) => { if (wanted === mine) note.textContent = `Solving: ${n} of ${of} rounds done`; } }).then((film) => {
        if (wanted !== mine) return;
        wanted = null; note.remove(); st.show(film); then?.(film); c.again(); node.dataset.ready = '1';
      });
    },
  };
}
