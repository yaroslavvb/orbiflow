// stage.js — what the live figures stand on: a picture of a film with what is drawn over it, the clock that moves it, and the bar of time under it.
import { painter } from './painter.js';
import { flowAt, mod } from './films.js';
import { jetAt } from './engine.js';
import { el, onDensity, button } from './figs/ui.js';

export const ORANGE = '#ff8a3c', BLUE = '#5ab4ff', PALE = 'rgba(255,255,255,.86)', DIM = 'rgba(255,255,255,.42)';
/** How finely the ink is painted, in its pixels to one of the canvas: less where a card cannot keep up (the clock says so). */
let fineness = 1, resting = true;

/**
 * A picture. o: { label, view: [middle x, y, half width] (of the strip; its height follows the box), aspect (height over width), max (CSS px), hand(kind, x, y, event) }.
 * Gives { node, show(film), set(options), draw(t), at(event) }. Options: { much, carriers, inks, life, lift, flow: null | 'blown' | 'caught' | 'wind' | [{ at(x, y, out), colour, alpha, turn }], under(g, to, w, h, t, scale), flip, dim, mirrors, jets, over(g, to, w, h) }.
 */
export function stage(parent, { label = '', view = [0, 0, 1], aspect = 0.625, max = 620, hand = null } = {}) {
  const canvas = el('canvas', { role: 'img', 'aria-label': label, class: 'stage' }), g = canvas.getContext('2d', { alpha: false });
  parent.append(canvas);
  let film = null, o = { mirrors: true, jets: true }, w = 0, h = 0, dpr = 1, last = 0;
  const half = () => { const across = view[2]; return [across, across * h / w]; };
  /** From the strip to CSS pixels of the picture. */
  const to = (x, y) => { const [a, b] = half(), s = o.flip ? -1 : 1; return [w * (0.5 + s * 0.5 * (x - view[0]) / a), h * (0.5 - 0.5 * (y - view[1]) / b)]; };
  const scale = () => w / (2 * view[2]);
  /** And back, from an event of the pointer. */
  const at = (e) => { const r = canvas.getBoundingClientRect(), [a, b] = half(), s = o.flip ? -1 : 1; return [view[0] + s * (2 * (e.clientX - r.left) / r.width - 1) * a, view[1] - (2 * (e.clientY - r.top) / r.height - 1) * b]; };

  function fit() {
    const box = parent.clientWidth - parseFloat(getComputedStyle(parent).paddingLeft || 0) - parseFloat(getComputedStyle(parent).paddingRight || 0);
    const W = Math.max(40, Math.min(box, max / aspect)), H = Math.round(W * aspect), D = Math.min(2.5, window.devicePixelRatio || 1);
    if (W === w && H === h && D === dpr) return;
    w = W; h = H; dpr = D;
    canvas.style.width = `${w}px`; canvas.style.height = `${h}px`; canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    draw(last);
  }

  /** Arrows of a flow: `at(x, y, out)` gives it, in units a second. `turn`: by how much each is turned, in radians. */
  function arrows({ at: flow, colour, alpha = 1, turn = 0, wide = 1.6, shift = 0 }) {
    const gap = Math.max(22, Math.min(38, w / 19)), s = scale(), v = [0, 0], n = Math.ceil(w / gap), m = Math.ceil(h / gap), sign = o.flip ? -1 : 1, [a, b] = half();
    g.strokeStyle = g.fillStyle = colour; g.lineWidth = wide; g.lineCap = 'round';
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const px = (i + 0.5) * w / n + shift, py = (j + 0.5) * h / m, x = view[0] + sign * (2 * px / w - 1) * a, y = view[1] - (2 * py / h - 1) * b;
      if (Math.abs(y) > 0.5 * film.h) continue;
      flow(x, y, v); if (o.back) { v[0] = -v[0]; v[1] = -v[1]; }                 // (run backward, all goes the other way)
      if (turn) { const C = Math.cos(turn), S = Math.sin(turn), u = v[0]; v[0] = C * u - S * v[1]; v[1] = S * u + C * v[1]; }
      // (short arrows for slow places: the length goes with the root of the speed, or most of the picture would be dots)
      const speed = Math.hypot(v[0], v[1]), l = Math.min(1.25 * gap, 0.95 * gap * Math.sqrt(speed / 0.8));
      if (l < 2.2) { g.globalAlpha = 0.4 * alpha; g.fillRect(px - 0.7, py - 0.7, 1.4, 1.4); continue; }
      const ux = sign * v[0] / speed, uy = -v[1] / speed, k = Math.min(5, 0.42 * l), x0 = px - 0.5 * l * ux, y0 = py - 0.5 * l * uy, x1 = px + 0.5 * l * ux, y1 = py + 0.5 * l * uy;
      g.globalAlpha = alpha * Math.min(1, 0.35 + l / gap);
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.moveTo(x1 - k * (ux + 0.6 * uy), y1 - k * (uy - 0.6 * ux)); g.lineTo(x1, y1); g.lineTo(x1 - k * (ux - 0.6 * uy), y1 - k * (uy + 0.6 * ux)); g.stroke();
    }
    g.globalAlpha = 1;
  }

  /** The mirrors: upright lines at every whole number that the strip has one at. */
  function mirrorLines() {
    const { lines = [{ x: 0 }, { x: 1 }], w: long } = { w: film.w, lines: film.scene.lines }, [a] = half();
    g.lineWidth = 1.25;
    for (const { x, plain } of lines) for (let k = Math.floor((view[0] - a - x) / long); k <= Math.ceil((view[0] + a - x) / long); k++) {
      const [px] = to(x + k * long, 0);
      if (px < -1 || px > w + 1) continue;
      const q = Math.max(0.7, Math.min(w - 0.7, px));
      g.strokeStyle = plain ? 'rgba(255,255,255,.85)' : 'rgba(255,255,255,.55)'; g.setLineDash(plain ? [] : [2, 6]); g.beginPath(); g.moveTo(q, 0); g.lineTo(q, h); g.stroke();
      if (o.names && q > 20) { g.font = '13px system-ui, sans-serif'; g.textAlign = q > w - 20 ? 'right' : 'left'; g.textBaseline = 'bottom'; g.fillStyle = PALE; g.fillText('mirror', q > w - 20 ? q - 7 : q + 7, h - 7); }
    }
    g.setLineDash([]);
  }
  /** The mouths: a ring where a jet blows, and one where its partner catches; lit while they do. */
  function mouths(t) {
    const { scene, T } = film, s = scale(), sign = o.flip ? -1 : 1, [a] = half();
    scene.jets.forEach((jet, j) => {
      for (const way of scene.shares === false && !scene.catches ? [1] : [1, -1]) for (let k = -2; k <= 2; k++) {
        const x = way * jet.x + k * film.w; if (Math.abs(x - view[0]) > a + jet.r) continue;
        const own = way > 0 ? t : scene.tau - t, since = mod(own - jet.at, T), on = since < jet.blow, [px, py] = to(x, jet.y), r = Math.max(6, 0.8 * jet.r * s);
        const only = o.much || [1, 1]; if (!(only[way > 0 ? 0 : 1] > 0.05)) continue;
        g.strokeStyle = way > 0 ? ORANGE : BLUE; g.globalAlpha = on ? 1 : 0.55; g.lineWidth = on ? 2.4 : 1.6;
        g.beginPath(); g.arc(px, py, r, 0, 2 * Math.PI); g.stroke();
        // (which way the stream goes there: out of the mouth that blows, and into the one that catches. Mirrored and run backwards a heading keeps its part along the strip and turns the other)
        const out = (way > 0) !== !!o.back, turn = o.back ? -1 : 1, { dx, dy } = jetAt(jet, own, T), ux = turn * sign * dx, uy = turn * (way > 0 ? -dy : dy), l = r + 11, k0 = out ? r + 3 : -(l + 3), x0 = px + k0 * ux, y0 = py + k0 * uy, x1 = x0 + 11 * ux, y1 = y0 + 11 * uy;
        g.lineCap = 'round'; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.moveTo(x1 - 5 * (ux + 0.7 * uy), y1 - 5 * (uy - 0.7 * ux)); g.lineTo(x1, y1); g.lineTo(x1 - 5 * (ux - 0.7 * uy), y1 - 5 * (uy + 0.7 * ux)); g.stroke();
        g.globalAlpha = 1;
        if (o.names) { const above = (out ? uy : -uy) > 0.5 || py + r + 24 > h; g.font = '600 13px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = above ? 'bottom' : 'top'; g.fillStyle = way > 0 ? ORANGE : BLUE; g.fillText(out ? 'blows' : 'catches', px, py + (above ? -1 : 1) * (r + 7)); }
      }
    });
    // (jets that are in no mirror: one that blows, or a pump, whose heading is into its mouth)
    for (const jet of scene.also || []) for (let k = -1; k <= 1; k++) {
      const x = jet.x + k * film.w; if (Math.abs(x - view[0]) > a + jet.r) continue;
      const on = mod(t - jet.at, T) < jet.blow, [px, py] = to(x, jet.y), r = Math.max(6, 0.8 * jet.r * s), ux = sign * jet.dx, uy = -jet.dy, k0 = jet.pump ? -(r + 14) : r + 3, x0 = px + k0 * ux, y0 = py + k0 * uy, x1 = x0 + 11 * ux, y1 = y0 + 11 * uy;
      g.strokeStyle = BLUE; g.globalAlpha = on ? 1 : 0.55; g.lineWidth = on ? 2.4 : 1.6; g.lineCap = 'round'; g.beginPath(); g.arc(px, py, r, 0, 7); g.moveTo(x0, y0); g.lineTo(x1, y1); g.moveTo(x1 - 5 * (ux + 0.7 * uy), y1 - 5 * (uy - 0.7 * ux)); g.lineTo(x1, y1); g.lineTo(x1 - 5 * (ux - 0.7 * uy), y1 - 5 * (uy + 0.7 * ux)); g.stroke(); g.globalAlpha = 1;
    }
  }

  const again = () => draw(last);
  canvas.addEventListener('contextrestored', again);
  function draw(t) {
    last = t;
    if (!w) return;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, canvas.width, canvas.height);
    const P = film && painter(), [a, b] = half(); P?.hear.add(again);
    if (film && P && !(o.much && !o.much[0] && !o.much[1])) {
      const k = resting ? 1 : Math.min(1, fineness), // (a picture that stands still is as fine as the screen)
         W = Math.max(8, Math.round(canvas.width * k)), H = Math.max(8, Math.round(canvas.height * k));
      if (P.paint(film, t, [view[0], view[1], a, b], W, H, o)) {
        g.imageSmoothingEnabled = k < 1; if (o.flip) g.setTransform(-1, 0, 0, 1, canvas.width, 0);
        g.globalAlpha = o.dim ?? 1; g.drawImage(P.canvas, 0, P.canvas.height - H, W, H, 0, 0, canvas.width, canvas.height); g.globalAlpha = 1;
      }
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!film) return;
    o.under?.(g, to, w, h, t, scale());
    if (o.flow) for (const f of typeof o.flow === 'string' ? [{ at: (x, y, out) => flowAt(film, o.flow, x, y, t, out), colour: { blown: ORANGE, caught: BLUE, wind: '#ffffff' }[o.flow] }] : o.flow) arrows(f);
    if (o.mirrors) mirrorLines();
    if (o.jets) mouths(t);
    o.over?.(g, to, w, h, t, scale());
  }

  if (hand) {
    canvas.style.touchAction = 'pan-y';
    let held = false;
    canvas.addEventListener('pointerdown', (e) => { held = true; try { canvas.setPointerCapture(e.pointerId); } catch { /* a pointer that is gone */ } hand('down', ...at(e), e); });
    canvas.addEventListener('pointermove', (e) => { hand(held ? 'drag' : 'over', ...at(e), e); });
    for (const kind of ['pointerup', 'pointercancel']) canvas.addEventListener(kind, (e) => { if (held) { held = false; hand('up', ...at(e), e); } });
    canvas.addEventListener('pointerleave', (e) => { if (!held) hand('out', ...at(e), e); });
  }
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => requestAnimationFrame(fit)).observe(parent);
  onDensity(() => requestAnimationFrame(fit));
  fit();
  return {
    canvas, at, to, scale, fit,
    show(f) { film = f; draw(last); }, get film() { return film; },
    set(more) { o = { ...o, ...more }; draw(last); }, get options() { return o; },
    look(v) { view = v; draw(last); },
    draw, get size() { return [w, h]; },
  };
}

/** A clock of a loop of T seconds that plays forwards or backwards. `paint(t)` at every picture, sixty a second at the most. */
export function clock({ T, paint, reduced = false, at = 0, rate = 1 }) {
  let t = at, id = 0, seen = 0, before = 0, live = false, slow = 0, quick = 0;
  const c = { T, dir: 1, rate, playing: !reduced, hear: new Set() };
  const tell = () => { resting = !(live && c.playing); paint(t); for (const f of c.hear) f(t); };
  function tick(now) {
    if (!live) return;
    id = requestAnimationFrame(tick);
    const gap = now - before;
    if (before && gap < 13) return;                               // (a screen of 120 a second gets every other one)
    if (before && gap < 250) {
      // (how finely the ink is painted goes by whether the pictures come in time)
      if (gap > 24) { quick = 0; if (++slow > 5) { slow = 0; fineness = Math.max(0.35, fineness * 0.82); } } else { slow = Math.max(0, slow - 0.2); if (++quick > 240 && fineness < 1) { quick = 0; fineness = Math.min(1, fineness * 1.1); } }
      if (c.playing) { t = mod(t + c.dir * c.rate * Math.min(gap, 100) / 1000, c.T); seen = 1; tell(); }
    }
    before = now;
  }
  Object.assign(c, {
    get: () => t,
    set(x, quiet = false) { t = mod(x, c.T); if (!quiet) tell(); },
    play(on = true) { c.playing = on; if (on) for (const f of c.hear) f(t); else tell(); },
    start() { if (live) return; live = true; before = 0; if (!seen) tell(); id = requestAnimationFrame(tick); },
    stop() { live = false; cancelAnimationFrame(id); },
    still() { c.play(false); },
    again: tell,
  });
  return c;
}

/**
 * Play, and the bar of time: one period from left to right, with a hand at now and a paler one at the mirrored moment. `film()`: what it is of (its jets' times are drawn on it), or null.
 * `mirrored`: whether the paler hand is there.
 */
export function timeBar(parent, c, { film = () => null, mirrored = true } = {}) {
  const row = el('div', { class: 'time-row' });
  parent.append(row);
  const play = button(row, { text: '', title: 'Play or pause', onClick: () => c.play(!c.playing) });
  play.classList.add('play');
  const bar = el('canvas', { class: 'time-bar', role: 'slider', tabindex: '0', 'aria-label': 'Moment of the period', 'aria-valuemin': '0', 'aria-valuemax': String(c.T) }), g = bar.getContext('2d');
  row.append(bar);
  let w = 0, dpr = 1, dark = null, points = null, beat = 0;
  const PAD = 9, H = 44, px = (t) => PAD + (w - 2 * PAD) * t / c.T;
  function fit() { w = Math.max(60, bar.clientWidth); dpr = Math.min(3, window.devicePixelRatio || 1); bar.width = Math.round(w * dpr); bar.height = Math.round(H * dpr); dark = null; draw(); }
  function draw() {
    if (!w) return;
    dark ||= getComputedStyle(bar); const ink = dark.getPropertyValue('--ink').trim() || '#111', muted = dark.getPropertyValue('--muted').trim() || '#777', axis = dark.getPropertyValue('--axis').trim() || '#bbb', orange = dark.getPropertyValue('--blown').trim() || ORANGE, blue = dark.getPropertyValue('--caught').trim() || BLUE;
    const t = c.get(), f = film(), T = c.T, y = 20;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, H);
    g.lineCap = 'round'; g.lineWidth = 4; g.strokeStyle = axis; g.beginPath(); g.moveTo(px(0), y); g.lineTo(px(T), y); g.stroke();
    if (f) {
      // (blowing on the upper rail, catching on the lower one: with several jets the two may go on at once)
      g.lineCap = 'butt'; g.lineWidth = 5;
      const jets = f.scene.jets.filter((j) => !j.score); // (one that swings is never quite still, and its film's bar has no stretches)
      for (const [jet, way] of [...jets.map((j) => [j, 1]), ...(f.scene.shares === false && !f.scene.catches ? [] : jets.map((j) => [j, -1])), ...(f.scene.also || []).map((j) => [j, 0])]) {
        const a = way >= 0 ? jet.at : f.scene.tau - jet.at - jet.blow, Y = y + (way > 0 ? -2.5 : 2.5);
        for (const k of [-1, 0, 1]) { const from = Math.max(0, mod(a, T) + k * T), end = Math.min(T, mod(a, T) + jet.blow + k * T); if (end > from) { g.strokeStyle = way > 0 ? orange : blue; g.beginPath(); g.moveTo(px(from), Y); g.lineTo(px(end), Y); g.stroke(); } }
      }
    }
    g.font = `12px ${dark.fontFamily || 'system-ui'}`; g.fillStyle = muted; g.textBaseline = 'alphabetic';
    if (mirrored && f && (f.scene.shares !== false || f.scene.catches)) {
      // the two moments at which the strip is its own mirror image: where the hands meet
      for (const m of [mod(f.scene.tau / 2, T), mod(f.scene.tau / 2 + T / 2, T)]) for (const q of m < 1e-6 ? [0, T] : [m]) { g.strokeStyle = muted; g.lineWidth = 1.5; g.beginPath(); g.moveTo(px(q), y - 9); g.lineTo(px(q), y + 9); g.stroke(); }
      const s = mod(f.scene.tau - t, T); g.fillStyle = dark.getPropertyValue('--surface').trim() || '#fff'; g.strokeStyle = muted; g.lineWidth = 2; if (points === 'mirrored') { g.lineWidth = 2.5; g.strokeStyle = blue; g.beginPath(); g.arc(px(s), y, 10 + 4 * beat, 0, 7); g.stroke(); g.lineWidth = 2; }
      g.beginPath(); g.arc(px(s), y, 6, 0, 7); g.fill(); g.stroke();
    }
    if (points === 'now') { g.lineWidth = 2.5; g.strokeStyle = orange; g.beginPath(); g.arc(px(t), y, 11 + 4 * beat, 0, 7); g.stroke(); }
    g.fillStyle = ink; g.beginPath(); g.arc(px(t), y, 8, 0, 7); g.fill();
    g.fillStyle = muted; g.textAlign = 'left'; g.fillText('0', px(0) - 3, H - 3); g.textAlign = 'right'; g.fillText(`${T} s`, px(T) + 6, H - 3);
    g.textAlign = 'center'; g.fillStyle = ink; g.fillText(`${t.toFixed(1)} s`, Math.max(px(0) + 26, Math.min(px(T) - 30, px(t))), H - 3);
    bar.setAttribute('aria-valuenow', t.toFixed(2)); bar.setAttribute('aria-valuetext', `${t.toFixed(1)} of ${T} seconds`);
    const icon = c.playing ? '❚❚' : '▶\uFE0E'; if (play.textContent !== icon) { play.textContent = icon; play.setAttribute('aria-label', c.playing ? 'Pause' : 'Play'); }
  }
  let held = false, was = false;
  const take = (e) => { const r = bar.getBoundingClientRect(); c.set(Math.max(0, Math.min(c.T * 0.99999, (e.clientX - r.left - PAD) / (r.width - 2 * PAD) * c.T))); };
  bar.addEventListener('pointerdown', (e) => { held = true; was = c.playing; c.playing = false; try { bar.setPointerCapture(e.pointerId); } catch { /* it is gone */ } take(e); });
  bar.addEventListener('pointermove', (e) => { if (held) take(e); });
  for (const kind of ['pointerup', 'pointercancel']) bar.addEventListener(kind, () => { if (held) { held = false; c.play(was && kind === 'pointercancel'); } });
  bar.addEventListener('keydown', (e) => { const by = { ArrowRight: 0.05, ArrowUp: 0.05, ArrowLeft: -0.05, ArrowDown: -0.05, PageUp: 0.5, PageDown: -0.5 }[e.key]; if (by) { e.preventDefault(); c.play(false); c.set(c.get() + by); } else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); c.play(false); c.set(e.key === 'Home' ? 0 : c.T / 2); } else if (e.key === ' ') { e.preventDefault(); c.play(!c.playing); } });
  c.hear.add(draw); bar.addEventListener('contextrestored', draw);
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => requestAnimationFrame(fit)).observe(bar);
  onDensity(() => requestAnimationFrame(fit)); fit();
  return { node: row, draw, /** One of the two hands is spoken of: `which` 'now' or 'mirrored', or null. */ point(which, k = 0) { if (which || points) { points = which; beat = k; draw(); } }, theme() { dark = null; draw(); }, bar, play };
}

/** What stands over a picture while its film is being solved: which round the solve is in. */
export function solving(parent) {
  const n = el('div', { class: 'solving', 'aria-live': 'polite' }, 'Solving…');
  parent.append(n);
  return { hear: (r) => { n.textContent = `Solving: round ${r.n} of ${r.of}`; }, done: () => n.remove(), fail: (why) => { n.textContent = why; } };
}
