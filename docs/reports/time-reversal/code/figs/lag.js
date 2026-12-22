// lag.js — the figure "lag" (section "The film"): the film's clock. At the clock's time s a copy that runs backwards
// reads the film at a₁ = s − lag, lag = (2s − τ) mod T: the lag grows twice as fast as the clock and comes round to
// nothing at τ/2 and τ/2 + T/2, where a₁ is the newest picture. For the first 0.4 s of lag after that (0.2 s of
// clock) the colour shown is (1 − w₂)·film(a₁) + w₂·film(a₂), a₂ = a₁ − T, the film of one period before
// (src/fluid-turn-gl.js:211 and 280, a mix by w₂): at lag 0, w₂ = 1 and the copy shows a₂ alone. The ring keeps 42
// pictures, one every 1/6 s, the newest rewritten at every step. Every number comes from lag-core.js, which is
// src/tc-turn.js's own code (checked by compareWithApp).
import { el, colors, canvas, row, chips, slider, button, readout, frames, fmt, part } from './ui.js';
import { PERIOD, TURN_FADE, TURN_SHOTS, TURN_SOLVE, STEP, FILM_START, turnSlots, turnNeed, turnEvery, turnBracket, turnTimes, createRing, lagState, wrapsIn, turnLag } from './lag-core.js';

const STYLE = `
[data-fig="lag"] .lag-grid { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); gap: 10px 18px; align-items: center; }
@media (max-width: 719px) { [data-fig="lag"] .lag-grid { grid-template-columns: minmax(0, 1fr); } }
[data-fig="lag"] .lag-box { position: relative; min-width: 0; }
[data-fig="lag"] .fig-slider { flex: 1 1 240px; max-width: none; }
[data-fig="lag"] .fig-value { min-width: 5.5em; }
[data-fig="lag"] .fig-legend .ln { display: inline-block; width: 18px; height: 0; border-top: 2px solid; margin-right: 5px; vertical-align: 3px; }
[data-fig="lag"] .fig-legend .ln.dash { border-top-style: dashed; }
[data-fig="lag"] .fig-legend .ar { color: var(--ink); margin-right: 3px; }
[data-fig="lag"] .lag-static { font-size: 0.86rem; color: var(--ink-2); margin: 6px 0 0; }
`;

function injectStyle() {
  if (document.getElementById('fig-style-lag')) return;
  document.head.append(el('style', { id: 'fig-style-lag' }, STYLE));
}

function textAt(g, s, x, y, { color, size = 11, weight = 400, align = 'left', base = 'alphabetic', font }) {
  g.font = `${weight} ${size}px ${font}`;
  g.fillStyle = color; g.textAlign = align; g.textBaseline = base;
  g.fillText(s, x, y);
}
function path(g, pts, { color, width = 1.5, dash = null, alpha = 1 }) {
  if (pts.length < 2) return;
  g.save();
  g.globalAlpha = alpha; g.strokeStyle = color; g.lineWidth = width; g.lineJoin = 'round'; g.lineCap = 'round';
  if (dash) g.setLineDash(dash);
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  g.stroke();
  g.restore();
}
function dot(g, x, y, r, fill, stroke = null, width = 1.5) {
  g.beginPath(); g.arc(x, y, r, 0, 2 * Math.PI);
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = width; g.stroke(); }
}
function arrow(g, x0, y0, x1, y1, { color, width = 2.5, dash = null, alpha = 1, head = 9 }) {
  path(g, [[x0, y0], [x1, y1]], { color, width, dash, alpha });
  const a = Math.atan2(y1 - y0, x1 - x0);
  g.save();
  g.globalAlpha = alpha; g.fillStyle = color;
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x1 - head * Math.cos(a - 0.42), y1 - head * Math.sin(a - 0.42));
  g.lineTo(x1 - head * Math.cos(a + 0.42), y1 - head * Math.sin(a + 0.42));
  g.closePath(); g.fill();
  g.restore();
}

const T = PERIOD, SPAN = 2 * T, KMAX = Math.round(SPAN / STEP), SPEED = 0.5;
const TAUS = [0, 1, 2, 3].map((q) => ({ q, tau: (q * T) / 4 }));
/** A number with exactly d decimals and a real minus sign (never −0.000), so that a line said at every step keeps its length. */
const fixed = (x, d) => (Math.abs(x) < 0.5 * 10 ** -d ? 0 : x).toFixed(d).replace(/^-/, '−');
const f3 = (x) => fixed(x, 3), f2 = (x) => fixed(x, 2);

/**
 * What the copy shows at a step, as one sentence (`st`: a lagState, or the same fields). Two kinds, in the fade and out
 * of it, each with the same words at every step and every number with fixed decimals, so that the line keeps its length
 * as the clock runs. In the fade the colour shown is (1 − w₂)·film(a₁) + w₂·film(a₂) (src/fluid-turn-gl.js:280).
 */
function sentence(st) {
  const ago = (t) => f3(Math.max(0, st.s - t));
  const head = `s = ${f3(st.s)} s · lag = (2s − τ) mod T = ${f3(st.lag)} s · shown: `;
  if (st.w2 > 0) {
    return head + `1 − w₂ = ${f3(1 - st.w2)} of the film at a₁ = s − lag = ${f3(st.at)} s, ${ago(st.at)} s ago, and w₂ = ${f3(st.w2)} of the film at a₂ = a₁ − T, ${ago(st.at2)} s ago${st.b2 ? '' : ' (not in the ring)'}.`;
  }
  const b = st.b1;
  const where = b ? `between the pictures of ${ago(st.times[b.a])} s and ${ago(st.times[b.b])} s ago, ${f2(b.mix)} of the way` : 'not in the ring';
  return head + `the film at a₁ = s − lag = ${f3(st.at)} s alone (w₂ = 0), ${ago(st.at)} s ago, ${where}.`;
}

/**
 * The few longest sentences the readout can say, for the four offsets the chips give: the ring replayed once for each,
 * as lagState replays it (from FILM_START, the clock counted as k/60), read at every step of the figure's two periods.
 */
function longestSentences(count = 6) {
  const all = new Set();
  for (const { tau } of TAUS) {
    const ring = createRing(T);
    for (let j = FILM_START; j <= KMAX; j++) {
      ring.keep(j / TURN_SOLVE.rate);
      if (j < 0) continue;
      const s = j / TURN_SOLVE.rate, tt = turnTimes(s, tau, T);
      const b1 = turnBracket(ring.times, ring.newest, ring.count, tt.at);
      const b2 = tt.w2 > 0 ? turnBracket(ring.times, ring.newest, ring.count, tt.at2) : null;
      all.add(sentence({ s, ...tt, b1, b2, times: ring.times }));
    }
  }
  return [...all].sort((p, q) => q.length - p.length).slice(0, count);
}

export default function mount(node, ctx = {}) {
  injectStyle();
  const reduced = !!ctx.reduced;
  let C = colors(node), ready = false, visible = false;
  let tau = 1.5, k = 48, kf = k, playing = !reduced;
  let st = lagState(k, tau);

  const grid = el('div', { class: 'lag-grid' });
  node.append(grid);
  const boxP = el('div', { class: 'lag-box' }), boxR = el('div', { class: 'lag-box' });
  grid.append(boxP, boxR);
  const cvP = canvas(boxP, { aspect: 0.7, min: 320, max: 370, label: 'The lag, how old the film read at a₁ is, and the moment of the period read against the clock, over two periods', draw: () => drawPlots() });
  const cvR = canvas(boxR, { aspect: 0.9, min: 260, max: 320, label: `The ring of ${turnSlots(T)} kept pictures, the newest one, and the pictures that stand round the film times read: a₁, and in the fade a₂, each as strong as its share of the colour shown`, draw: () => drawRing() });

  const r1 = row(node);
  const play = button(r1, { text: '', onClick: () => setPlaying(!playing) });
  const time = slider(r1, {
    label: 'Clock s', min: 0, max: KMAX, step: 1, value: k,
    format: (x) => `${fmt(x * STEP, 3)} s`,
    onInput: (x) => { setPlaying(false); k = x; kf = x; update(); },
  });
  time.input.setAttribute('aria-label', `The clock s, from 0 to ${SPAN} s (two periods)`);
  const r2 = row(node);
  const tauChips = chips(r2, {
    label: 'Offset τ',
    items: TAUS.map(({ q, tau: t }) => ({ value: t, text: t === 0 ? '0' : `${part(q, 4)} · ${fmt(t, 2)} s`, title: t === 1.5 ? 'τ = ¼ of the period, 1.5 s: ∗442 and ∗642 at t4.r1.0.r2' : t === 0 ? 'τ = 0: 442 at t2.0.r0, whose turn has no offset' : `τ = ${part(q, 4)} of the period, ${fmt(t, 2)} s` })),
    value: tau,
    onChange: (v) => { tau = v; update(); },
  });
  // the clock moves the slider's value at every step: no screen reader is told each one (as dial.js and kaleido.js)
  time.node.querySelector('output')?.setAttribute('aria-live', 'off');
  const leg = el('div', { class: 'fig-legend' });
  node.append(leg);
  const out = readout(node);
  const note = el('p', { class: 'lag-static' });
  node.append(note);

  function legend() {
    leg.replaceChildren(
      el('span', {}, el('span', { class: 'ln', style: { borderColor: C.fwd } }), el('span', { class: 'ar' }, '▶'), 'the clock s (the fluid now)'),
      el('span', {}, el('span', { class: 'ln', style: { borderColor: C.back } }), el('span', { class: 'ar' }, '◀'), 'the film read, a₁ ≡ τ − s'),
      el('span', {}, el('span', { class: 'sw', style: { background: C.third } }), 'lag 0: a₁ is now; the sides agree as far as the fluid repeats'),
      el('span', {}, el('span', { class: 'sw', style: { background: C.third, opacity: 0.3 } }), 'the fade: w₂ of a₂ = a₁ − T mixed in'),
    );
  }
  const slots = turnSlots(T), need = turnNeed(T), every = turnEvery(T), w2At0 = turnTimes(0, 0, T).w2;
  note.textContent = `The ring has ${slots} places: ${TURN_SHOTS} pictures a period, ${Math.ceil(TURN_FADE / every)} more for the fade and 3 to spare, one every ${fmt(every, 4)} s (1/${fmt(1 / every, 2)} s). A copy that runs backwards can be shown at every moment once ${fmt(need, 3)} s of film is kept: a period, the ${fmt(TURN_FADE, 2)} s of lag the fade takes, and one picture more. In the fade the colour shown is (1 − w₂)·film(a₁) + w₂·film(a₂): at lag 0, w₂ = ${fmt(w2At0, 3)}, so the copy shows a₂ alone, the picture of ${fmt(T, 2)} s ago, and a₁, the newest, comes in over ${fmt(TURN_FADE / 2, 2)} s of clock. Where the fluid has settled into its period, a₂ is the partner as it is now: the two sides agree as far as the fluid repeats.`;

  // The readout keeps the height of its longest sentence at its width, so that nothing below it moves while the clock
  // runs (a sentence that changed its length three times a second made the figure jump by a line and back). The longest
  // are made once; they are measured on a hidden copy of the line, never on the line itself, whenever its width changes.
  // While the clock runs the line is not read out to a screen reader at every step (aria-live off), as dial.js and
  // kaleido.js do for their clocks; paused or dragged, it is.
  const LONGEST = longestSentences();
  let readW = 0;
  function reserve() {
    const n = out.node, w = n.clientWidth;
    if (!w || w === readW) return;
    readW = w;
    const probe = el('p', { class: n.className, 'aria-hidden': 'true', style: { position: 'absolute', visibility: 'hidden', pointerEvents: 'none', left: '0', top: '0', width: `${w}px`, margin: '0', minHeight: '0' } });
    node.append(probe);
    let most = 0;
    for (const s of LONGEST) { probe.textContent = s; most = Math.max(most, probe.getBoundingClientRect().height); }
    probe.remove();
    n.style.minHeight = `${Math.ceil(most)}px`;
  }
  // (in the frame after the observer's call, not in it: a height set inside the call is a change of size the observer
  // cannot pass on in that frame, which the browser reports as an error, "ResizeObserver loop completed …")
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => requestAnimationFrame(reserve)).observe(out.node);
  out.node.setAttribute('aria-live', playing ? 'off' : 'polite');

  function say() { out.say(sentence(st)); }

  function drawPlots() {
    if (!ready) return;
    const { g, w, h } = cvP;
    if (!w || !h) return;
    g.clearRect(0, 0, w, h);
    const font = C.font, L = 34, R = w - 10, narrow = w < 430;
    const X = (s) => L + (s / SPAN) * (R - L);
    const wraps = wrapsIn(tau, T, -TURN_FADE, SPAN + 1e-9);
    const plot = (top, bot, title) => {
      textAt(g, title, L, top - 8, { color: C.ink, size: 12, weight: 600, font });
      const Y = (v) => bot - (v / T) * (bot - top);
      // the fade after each wrap: 0.2 s of clock (TURN_FADE of lag)
      for (const wr of wraps) {
        const a = Math.max(0, wr), b = Math.min(SPAN, wr + TURN_FADE / 2);
        if (b > a) { g.save(); g.globalAlpha = 0.28; g.fillStyle = C.third; g.fillRect(X(a), top, Math.max(1.5, X(b) - X(a)), bot - top); g.restore(); }
      }
      for (const v of [0, T / 2, T]) {
        path(g, [[L, Y(v)], [R, Y(v)]], { color: v === 0 ? C.axis : C.grid, width: 1 });
        textAt(g, `${fmt(v, 1)}`, L - 6, Y(v) + 4, { color: C.ink2, size: 10, align: 'right', font });
      }
      return Y;
    };
    const top1 = 24, bot1 = Math.round(h * 0.42), top2 = bot1 + 34, bot2 = h - 24;
    // 1. the lag: how old a₁ is. It is not how old all that is shown is: in the fade a₂, a period older, is mixed in
    const long = 'The lag: how old a₁ is (in the shaded fade, a₂ = a₁ − T is mixed in by w₂)';
    g.font = `600 12px ${font}`;
    const Y1 = plot(top1, bot1, g.measureText(long).width <= w - L - 2 ? long : 'The lag: how old a₁ is');
    for (const wr of wrapsIn(tau, T, -T, SPAN + 1e-9)) {
      const a = Math.max(0, wr), b = Math.min(SPAN, wr + T / 2);
      if (b <= a) continue;
      path(g, [[X(a), Y1(turnLag(a + 1e-12, tau, T))], [X(b), Y1(turnLag(b - 1e-12, tau, T))]], { color: C.back, width: 2 });
      if (b < SPAN) path(g, [[X(b), Y1(T)], [X(b), Y1(0)]], { color: C.ink2, width: 1, dash: [1.5, 3] });
    }
    // 2. the moment of the period: the clock's, rising; the film's, falling; they meet where the lag is nothing
    const Y2 = plot(top2, bot2, 'The moment of the period shown');
    const clockAt = (x) => ((x % T) + T) % T, filmAt = (x) => (((tau - x) % T) + T) % T;
    // the clock: rising, one tooth a period
    for (let j = 0; j < SPAN / T; j++) path(g, [[X(j * T), Y2(0)], [X((j + 1) * T), Y2(T)]], { color: C.fwd, width: 2 });
    // the film's moment: falling, τ − s, coming round where s ≡ τ (mod T)
    const fb = [0];
    for (let j = -3; j <= 6; j++) { const x = tau + j * T; if (x > 1e-9 && x < SPAN - 1e-9) fb.push(x); }
    fb.push(SPAN); fb.sort((p, q) => p - q);
    for (let i = 0; i + 1 < fb.length; i++) {
      const a = fb[i], b = fb[i + 1];
      path(g, [[X(a), Y2(filmAt(a + 1e-9))], [X(b), Y2(filmAt(b - 1e-9))]], { color: C.back, width: 2 });
    }
    // the moments the two sides agree, on both plots, and their times along the axis
    for (const wr of wrapsIn(tau, T, 0, SPAN + 1e-9)) {
      dot(g, X(wr), Y1(0), 4, C.third);
      dot(g, X(wr), Y2(clockAt(wr)), 4.5, C.third, C.surface, 1.5);
    }
    // the axis: seconds of the clock
    for (let s = 0; s <= SPAN + 1e-9; s += narrow ? 3 : 1.5) {
      path(g, [[X(s), bot2], [X(s), bot2 + 4]], { color: C.axis, width: 1 });
      textAt(g, fmt(s, 1), X(s), bot2 + 15, { color: C.ink2, size: 10, align: s === 0 ? 'left' : s >= SPAN ? 'right' : 'center', font });
    }
    textAt(g, 's', R, bot1 + 14, { color: C.ink2, size: 10, align: 'right', font });
    // the cursor, one line down each plot: the band between them holds the second plot's title, which a line across it
    // would strike through
    const s = st.s;
    path(g, [[X(s), top1 - 2], [X(s), bot1]], { color: C.ink, width: 1, alpha: 0.55 });
    path(g, [[X(s), top2], [X(s), bot2]], { color: C.ink, width: 1, alpha: 0.55 });
    dot(g, X(s), Y1(st.lag), 4.5, C.back, C.surface, 1.5);
    dot(g, X(s), Y2(clockAt(s)), 4.5, C.fwd, C.surface, 1.5);
    dot(g, X(s), Y2(filmAt(s)), 4.5, C.back, C.surface, 1.5);
  }

  function drawRing() {
    if (!ready) return;
    const { g, w, h } = cvR;
    if (!w || !h) return;
    g.clearRect(0, 0, w, h);
    const font = C.font, cx = w / 2, cy = h / 2 + 4, rad = Math.max(60, Math.min(w, h) / 2 - 46), n = st.slots;
    const ang = (i) => -Math.PI / 2 + (2 * Math.PI * i) / n;
    const at = (i, r = rad) => [cx + r * Math.cos(ang(i)), cy + r * Math.sin(ang(i))];
    // a name set just outside the ring at place i, held away from it on whichever side it stands
    const outside = (i, r, text, opt) => {
      const a = ang(i), c = Math.cos(a), sn = Math.sin(a), [x, y] = at(i, r);
      textAt(g, text, x, y + 4 + 4 * sn, { ...opt, align: c > 0.35 ? 'left' : c < -0.35 ? 'right' : 'center', font });
    };
    // a point r out along the ring's place i, moved off that line by `off` (to one side or the other)
    const beside = (i, r, off) => { const a = ang(i); return [cx + r * Math.cos(a) + off * Math.sin(a), cy + r * Math.sin(a) - off * Math.cos(a)]; };
    // where on the ring a time stands: between the two pictures round it
    const placeOf = (t) => {
      const b = turnBracket(st.times, st.newest, st.count, t);
      if (!b) return null;
      return b.a + Math.min(1.4, b.mix);
    };
    textAt(g, `The ring: ${n} places`, 2, 13, { color: C.ink, size: 12, weight: 600, font });
    g.beginPath(); g.arc(cx, cy, rad, 0, 2 * Math.PI); g.strokeStyle = C.grid; g.lineWidth = 1; g.stroke();
    // the ages, every second, round the outside
    for (let sec = 1; sec <= 6; sec++) {
      const p = placeOf(st.s - sec);
      if (p == null) continue;
      const [x0, y0] = at(p, rad + 10), [x1, y1] = at(p, rad + 14);
      path(g, [[x0, y0], [x1, y1]], { color: C.ink2, width: 1 });
      outside(p, rad + 18, `${sec} s ago`, { color: C.ink2, size: 10 });
    }
    const pr = Math.max(3, Math.min(6.5, (Math.PI * rad) / n - 1.2));
    for (let i = 0; i < n; i++) {
      const [x, y] = at(i), age = st.ages[i];
      if (age == null) { dot(g, x, y, pr, null, C.grid, 1); continue; }
      if (i === st.newest) continue;
      dot(g, x, y, pr, C.third);
    }
    // the newest picture, rewritten at every step
    {
      const [x, y] = at(st.newest);
      dot(g, x, y, pr + 1.5, C.fwd, C.surface, 1.5);
      outside(st.newest, rad + 13, '▶ now', { color: C.ink, size: 10.5, weight: 600 });
    }
    // the pictures round a₁ and a₂ and the arrows to them, each as strong as its share of the colour shown: 1 − w₂ of a₁
    // and, in the fade, w₂ of a₂ (src/fluid-turn-gl.js:280). The larger share is solid, the smaller dashed, and in the
    // fade each name carries its share; the smaller is drawn first, so that the larger lies on top. Two shares its names
    // write alike (0.50 and 0.50, half way through the fade) are drawn alike
    const mark = (b, alpha) => { for (const i of [b.a, b.b]) { const [x, y] = at(i); g.save(); g.globalAlpha = alpha; dot(g, x, y, pr + 3, null, C.back, 2); g.restore(); } };
    const reads = [];
    if (st.b1) reads.push({ b: st.b1, share: 1 - st.w2, name: '◀ a₁', off: 16 });
    if (st.b2 && st.w2 > 0) reads.push({ b: st.b2, share: st.w2, name: 'a₂', off: -12 });
    const most = Math.max(0, ...reads.map((r) => r.share));
    for (const r of reads.sort((p, q) => p.share - q.share)) {
      const p = r.b.a + Math.min(1.4, r.b.mix), heavy = f2(r.share) === f2(most), alpha = heavy ? Math.max(0.35, most) : Math.max(0.35, r.share);
      mark(r.b, alpha);
      const [x, y] = at(p, rad - pr - 7);
      arrow(g, cx, cy, x, y, { color: C.back, width: heavy ? 2.6 : 2, dash: heavy ? null : [5, 4], alpha, head: heavy ? 9 : 8 });
      const [tx, ty] = beside(p, rad * 0.55, r.off);
      textAt(g, st.w2 > 0 ? `${r.name} · ${f2(r.share)}` : r.name, tx, ty, { color: C.ink, size: 11, weight: 600, align: 'center', base: 'middle', font });
    }
    dot(g, cx, cy, 3, C.ink2);
    // the lag, written at the middle on the side the arrow to a₁ does not take
    const down = st.b1 ? Math.sin(ang(st.b1.a + Math.min(1.4, st.b1.mix))) > 0 : true;
    textAt(g, `lag ${fmt(st.lag, 2)} s`, cx, down ? cy - 12 : cy + 20, { color: C.ink2, size: 10.5, align: 'center', font });
  }

  function update() {
    st = lagState(k, tau);
    time.set(k);
    tauChips.set(tau);
    say(); drawPlots(); drawRing();
    play.textContent = playing ? '❚❚ Pause' : '▶ Play';
    play.title = playing ? 'Pause the clock' : 'Run the clock (at half speed)';
  }

  function setPlaying(on) {
    playing = on;
    out.node.setAttribute('aria-live', playing ? 'off' : 'polite');
    if (playing && visible) loop.start(); else loop.stop();
    play.textContent = playing ? '❚❚ Pause' : '▶ Play';
    play.title = playing ? 'Pause the clock' : 'Run the clock (at half speed)';
  }
  const loop = frames((dt) => {
    kf += dt * SPEED / STEP;
    if (kf >= KMAX) kf -= KMAX;
    const nk = Math.floor(kf);
    if (nk !== k) { k = nk; update(); }
  });

  function theme() { C = colors(node); legend(); drawPlots(); drawRing(); }
  ready = true;
  legend(); update();
  return {
    start() { visible = true; if (playing) loop.start(); },
    stop() { visible = false; loop.stop(); },
    still() { if (playing) setPlaying(false); },
    theme,
  };
}
