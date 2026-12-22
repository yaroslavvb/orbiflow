// jets.js — the figure "jets" (section "The solve"): a small model of the Jets on the processor (jets-core.js), not the
// app's fluid on the graphics card. A strip of 96 × 48 cells: the left half is the piece, whose fluid runs forwards; the right half is its copy
// across a wall that turns time round. The four designs the app went through (chips), the solve with the app's bar
// and pace, the picture (the fluid's ink in blue, the film's in orange), a time bar where the clock and the film's
// time meet at the two moments the sides agree, and what each period measures (two small plots and a table).
import { el, svg, colors, row, chips, button, readout, frames, fmt, mod, onDensity } from './ui.js';
import { createJets, T, RATE, CURL, turnSolveSteps, turnNeed, createTurnPace } from './jets-core.js';

const STYLE = `
[data-fig="jets"] .jets-h { font-size: 0.92rem; font-weight: 650; color: var(--ink); margin: 0 0 8px; line-height: 1.35; }
[data-fig="jets"] .jets-h span { display: block; font-weight: 400; font-size: 0.82rem; color: var(--ink-2); }
[data-fig="jets"] .jets-stage { position: relative; width: 100%; margin-top: 10px; }
[data-fig="jets"] .jets-stage canvas { display: block; margin: 0 auto; border-radius: 8px; touch-action: pan-y; }
[data-fig="jets"] .jets-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; margin: 10px 0 0; font-size: 0.86rem; color: var(--ink); min-height: 24px; }
[data-fig="jets"] .jets-bar-label { font-weight: 600; }
[data-fig="jets"] .jets-bar-meta { color: var(--ink-2); font-variant-numeric: tabular-nums; }
[data-fig="jets"] .jets-track { flex: 1 1 140px; height: 6px; border-radius: 3px; background: var(--grid); overflow: hidden; min-width: 100px; }
[data-fig="jets"] .jets-fill { height: 100%; width: 0; background: var(--ink); border-radius: 3px; }
[data-fig="jets"] .jets-bar[data-active="0"] .jets-fill { background: var(--ink-2); }
[data-fig="jets"] .jets-bar[data-idle="1"] { visibility: hidden; }
[data-fig="jets"] .jets-plots { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); gap: 14px 20px; margin-top: 12px; }
[data-fig="jets"] .jets-plot { min-width: 0; }
[data-fig="jets"] .jets-plot h4 { font-size: 0.84rem; font-weight: 650; color: var(--ink); margin: 0 0 2px; line-height: 1.35; }
[data-fig="jets"] .jets-plot h4 span { font-weight: 400; color: var(--ink-2); }
[data-fig="jets"] .jets-plot svg { display: block; width: 100%; overflow: visible; }
[data-fig="jets"] .fig-legend .ln { display: inline-block; width: 18px; height: 0; border-top: 2px solid; margin-right: 5px; vertical-align: 3px; }
[data-fig="jets"] .fig-legend .ln.dash { border-top-style: dashed; }
[data-fig="jets"] .fig-legend .mk { display: inline-block; margin-right: 4px; font-size: 0.9em; }
[data-fig="jets"] .jets-table { overflow-x: auto; max-width: 100%; }
[data-fig="jets"] .jets-table table { margin: 0; }
[data-fig="jets"] .jets-table td, [data-fig="jets"] .jets-table th { text-align: right; font-variant-numeric: tabular-nums; padding: 4px 5px; }
[data-fig="jets"] .jets-table td { white-space: nowrap; }
[data-fig="jets"] .jets-table th { font-weight: 600; line-height: 1.3; vertical-align: bottom; -webkit-hyphens: none; hyphens: none; }
[data-fig="jets"] .jets-table td:first-child, [data-fig="jets"] .jets-table th:first-child { text-align: left; }
[data-fig="jets"] .jets-note { font-size: 0.8rem; color: var(--ink-2); margin: 8px 0 0; line-height: 1.5; }
`;

function injectStyle() {
  if (document.getElementById('fig-style-jets')) return;
  document.head.append(el('style', { id: 'fig-style-jets' }, STYLE));
}

const DESIGNS = {
  sources: {
    text: 'Sources only', commit: 'dd1db773',
    title: 'dd1db773, Sat 19 Dec 2026: only the jets follow the reversal. The copy is an ordinary fluid whose jet runs its round backwards. No film, so nothing to solve.',
    // with the swirl confinement on, this model's forced fluid is chaotic and never settles into a period; only with it
    // off does it settle (and still break the law)
    says: (curl) => (curl
      ? 'Sources only (dd1db773): the copy is a fluid of its own; only its jet runs its round backwards, so the picture breaks the law. With swirl confinement on, as here, the fluid does not even settle into a period; with it off, it settles and still breaks the law.'
      : 'Sources only (dd1db773): the copy is a fluid of its own; only its jet runs its round backwards. It settles into a period, and still breaks the law.'),
  },
  laid: {
    text: 'Film laid into the fluid', commit: '81296b31',
    title: '81296b31, Sun 20 Dec 2026: the film’s ink written into the copy’s own ink every step, by a yes-or-no mark. The film’s ink crosses the wall, is filmed again and laid again.',
    says: 'Film laid into the fluid (81296b31): the film’s ink (orange) is written into the copy’s ink, crosses the wall into the forward fluid and is filmed again.',
  },
  hard: {
    text: 'Hard mark', commit: 'ee0f1160, zone 0',
    title: 'Two exposures with a yes-or-no mark (zone 0, reach 0): each half shows only its own exposure, so the wall is a cut except at the two moments the sides agree.',
    says: 'Hard mark: each half shows only its own exposure. The wall is a cut, except at the two moments the sides agree.',
  },
  two: {
    text: 'Two exposures', commit: 'ee0f1160',
    title: 'ee0f1160, Sun 20 Dec 2026 (the app now): the fluid is never written into; the picture is the fluid’s ink and the film’s, each over the other by a smooth mark.',
    says: 'Two exposures (ee0f1160, the app now): near the wall each side also shows the other’s exposure, so the wall is no cut.',
  },
};

const SOLVE = turnSolveSteps(T);          // 1,150 steps for T = 6 s
const NEED = turnNeed(T);                 // 6.567 s of pictures before the film shows
const BUDGET_MS = 3;                      // a frame's steps stop here (a few steps a frame on a laptop)
const TAU = 1.5;

/** A CSS colour as [r, g, b] 0–255, by painting it once. */
function rgbOf(css, probe) {
  const g = probe.getContext('2d', { willReadFrequently: true });
  g.clearRect(0, 0, 1, 1);
  g.fillStyle = '#000'; g.fillStyle = css; g.fillRect(0, 0, 1, 1);
  const d = g.getImageData(0, 0, 1, 1).data;
  return [d[0], d[1], d[2]];
}

/** A measured number for a label or a table: three significant figures, a real minus sign. */
const sig = (x, d = 3) => {
  if (x == null || !Number.isFinite(x)) return '–';
  if (x === 0) return '0';
  return (Math.abs(x) >= 100 ? x.toFixed(0) : x.toPrecision(d)).replace(/^-/, '−');
};
/** A number with exactly d decimals and a real minus sign, so that a line said every frame keeps its length. */
const fixed = (x, d = 2) => (Math.abs(x) < 0.5 * 10 ** -d ? 0 : x).toFixed(d).replace(/^-/, '−');

/**
 * The solve's pace, fed as the app feeds it (src/fluid-loop.js:1397-1400 at 8c6b1a60): no reading for the first frame
 * of a solve, nor for the first frame after the loop has rested, then the real time since the solve's last frame (next()
 * itself passes over a gap of more than 250 ms). A made-up first frame of 1/60 s would hold the pace's shortest frame at
 * 16.7 ms, and on a screen that gives 30 pictures a second every frame after it would count as late: one step a frame
 * to the end. Exported so that a check in Node can drive it; the figure's loop uses nothing else.
 *   next(nowMs, dueMs)   the steps to take in the frame that runs at nowMs (performance.now()); rest()   the loop stopped
 */
export function createSolveFeed(touch = false) {
  const pace = createTurnPace(touch);
  let at = 0;
  return {
    get n() { return pace.n; },
    rest() { at = 0; },
    next(now, dueMs = 1000 / 60) {
      const n = pace.next(at > 0 ? now - at : NaN, dueMs);
      at = now;
      return n;
    },
  };
}

export default function mount(node, ctx = {}) {
  injectStyle();
  const reduced = !!ctx.reduced;
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  let C = colors(node);
  const probe = document.createElement('canvas'); probe.width = probe.height = 1;
  let RGB = { fwd: rgbOf(C.fwd, probe), back: rgbOf(C.back, probe), surface: rgbOf(C.surface, probe) };

  // ---- state
  let mode = 'two', curlOn = true, speed = 1, playing = !reduced, visible = false;
  let sim = null, phase = 'solve', solveDone = 0, solveSaid = -1, solveBegan = 0, feed = null, acc = 0, lastBatch = 0;
  /** What the status line says of the design now: 'Sources only' says what the confinement makes of it. */
  const saysOf = (m) => (typeof DESIGNS[m].says === 'function' ? DESIGNS[m].says(curlOn) : DESIGNS[m].says);
  let periodsShown = -1, lastSaid = 0, workMean = 0, workMost = 0;

  // ---- heading
  node.append(el('p', { class: 'jets-h' }, 'A small model of the Jets, on the processor',
    el('span', {}, `Not the app’s fluid, which runs on the graphics card: the app’s passes and numbers on a strip of 96 × 48 cells, one jet in the piece and its copy across a wall that turns time round (τ = ${fmt(TAU)} s, a period of T = ${T} s).`)));

  const r1 = row(node);
  const modeChips = chips(r1, {
    label: 'Design',
    items: Object.entries(DESIGNS).map(([value, d]) => ({ value, text: d.text, title: d.title })),
    value: mode,
    onChange: (v) => { mode = v; restart(); },
  });

  // ---- the stage: the strip and the time bar, in one canvas
  const stage = el('div', { class: 'jets-stage' });
  node.append(stage);
  const cv = el('canvas', { role: 'img', class: 'fig-canvas', 'aria-label': '' });
  stage.append(cv);
  const g = cv.getContext('2d');
  const img = document.createElement('canvas');
  const ig = img.getContext('2d');
  let L = { w: 0, h: 0, dpr: 1 };
  const HEAD = 22, BAR = 56;
  function fit() {
    const w = Math.max(1, Math.round(stage.clientWidth || 300));
    const sw = Math.min(w, 800), sh = Math.round(sw / 2), h = HEAD + sh + BAR;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    if (w === L.w && h === L.h && dpr === L.dpr) return;
    L = { w, h, dpr, sw, sh, x0: Math.round((w - sw) / 2), y0: HEAD };
    cv.style.width = w + 'px'; cv.style.height = h + 'px';
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
    plots();
  }

  const legPic = el('div', { class: 'fig-legend' });
  node.append(legPic);

  // ---- controls
  const r2 = row(node);
  const solveBtn = button(r2, { text: 'Solve', title: '', onClick: () => { restart(); setPlaying(true); } });
  const playBtn = button(r2, { text: 'Pause', title: '', onClick: () => setPlaying(!playing) });
  const speedChips = chips(r2, {
    label: 'Speed',
    items: [
      { value: 1, text: '1×', title: 'Real time: 60 steps of 1/60 s a second' },
      { value: 4, text: '4×', title: 'Four steps a frame (while they fit in the frame), to see many periods' },
    ],
    value: speed,
    onChange: (v) => { speed = v; },
  });
  // two chips, not a switch: the page's switches all mean "turns time round" (▶ blue off, ◀ orange on), and this one
  // has nothing to do with time's direction
  chips(r2, {
    label: 'Swirl confinement',
    items: [
      { value: true, text: 'On', title: `Swirl (vorticity) confinement on, ε = ${fmt(CURL)} per cell, as the app sets it at viscosity 0.75. It keeps small swirls alive, and the forced fluid becomes chaotic: the change from one period to the next stops falling. Changing it runs the model again from rest.` },
      { value: false, text: 'Off', title: 'Swirl confinement off: the change from one period to the next keeps falling. Changing it runs the model again from rest.' },
    ],
    value: curlOn,
    onChange: (v) => { if (v === curlOn) return; curlOn = v; restart(); },
  });

  // ---- the app's bar: "Solving the time reversal…" NN %, then "Time reversal solved" (src/fluid-loop.js:290,
  // src/shader-progress-ui.js): told at the start, the end and every twentieth of the solve
  const bar = el('div', { class: 'jets-bar', 'data-active': '1' });
  const barLabel = el('span', { class: 'jets-bar-label' });
  const barMeta = el('span', { class: 'jets-bar-meta' });
  const track = el('div', { class: 'jets-track', role: 'progressbar', 'aria-label': 'Progress of the time reversal solve', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0' });
  const fill = el('div', { class: 'jets-fill' });
  track.append(fill);
  bar.append(barLabel, track, barMeta);
  node.append(bar);
  const status = readout(node);
  const line = el('p', { class: 'fig-readout' });
  node.append(line);

  // ---- the plots and the table
  const plotsBox = el('div', { class: 'jets-plots' });
  node.append(plotsBox);
  const pA = el('div', { class: 'jets-plot' }), pB = el('div', { class: 'jets-plot' });
  plotsBox.append(pA, pB);
  const legPlot = el('div', { class: 'fig-legend' });
  node.append(legPlot);
  const det = el('details', {});
  const tableBox = el('div', { class: 'jets-table' });
  det.append(el('summary', {}, 'The numbers, period by period'), tableBox);
  node.append(det);
  node.append(el('p', { class: 'jets-note' },
    'Each point is one period of 6 s. Change: the forward half’s flow (or ink) against itself one period before, as a share of it. The law’s error: the shown picture at ρy against the picture at y at the film’s time, as a share of it. The cut: the step of the picture across the middle wall against the same step 6 to 16 cells away.'));
  const app = el('details', {});
  app.append(el('summary', {}, 'What in this model is the app’s, and what is not'),
    el('p', { class: 'jets-note' }, 'The app’s, word for word: the ring of 36 pictures a period, the lag and the 0.4 s fade, the carry of the film’s ink between two pictures, the gain’s ramp over 0.6 s, the flow drawn towards the film’s before the projection, the mark and the two exposures, the solve’s 1,150 steps and its pace, the jets’ round, and the order of the passes in a step with the app’s friction, fade, confinement, smoothing and 14 Jacobi sweeps.'),
    el('p', { class: 'jets-note' }, 'Not the app’s: the grid (96 × 48 cells on a strip that wraps, not a surface and its copies), one jet, the processor’s double precision (the app keeps the film’s ink in 8 bits), no velocity clamp, and the two colours: in the app the film shows the jets’ own inks. A frame’s steps also stop at 3 ms here, so a slow machine solves more slowly.'));
  node.append(app);

  // ---------------------------------------------------------------------------------------------------------------
  function restart() {
    sim = createJets({ mode, tau: TAU, curl: curlOn ? CURL : 0 });
    phase = mode === 'sources' ? 'run' : 'solve';
    solveDone = 0; solveSaid = -1; solveBegan = performance.now(); feed = createSolveFeed(touch); acc = 0; lastBatch = 0;
    periodsShown = -1; workMean = 0; workMost = 0;
    solveBtn.textContent = mode === 'sources' ? 'Restart' : 'Solve';
    solveBtn.title = mode === 'sources'
      ? 'dd1db773 had no film and so nothing to solve: this runs the fluid again from rest'
      : `Run the fluid from rest for ${SOLVE.toLocaleString('en-GB')} steps of 1/60 s, ⌈(need + 0.6 + 2T)·60⌉ for T = 6 s, a few steps a frame, as the app does when a time reversal is switched on`;
    status.say(saysOf(mode));
    sayBar(true);
    legendPic();
    draw(); plots(); table();
  }

  /** Start the loop if it is not running: its first frame then gives the pace no reading, as after any rest. */
  function run() {
    if (loop.running) return;
    if (feed) feed.rest();
    loop.start();
  }

  function setPlaying(on) {
    playing = on;
    sayBar(true);
    playBtn.textContent = playing ? 'Pause' : 'Play';
    playBtn.title = playing ? 'Stop the model where it is' : 'Run the model on';
    if (playing && visible) run(); else loop.stop();
  }

  function sayBar(force = false) {
    const film = mode !== 'sources', waiting = phase === 'solve' && solveDone === 0 && !playing;
    bar.dataset.idle = film && !waiting ? '0' : '1';
    if (!film || waiting) { barLabel.textContent = ''; barMeta.textContent = ''; solveSaid = -2; return; }
    const active = phase === 'solve';
    const part = active ? Math.floor((20 * solveDone) / SOLVE) : -1;
    if (!force && part === solveSaid) return;
    solveSaid = part;
    const pct = active ? Math.min(99, Math.round((solveDone * 100) / SOLVE)) : 100;
    const ratio = active ? Math.max(0.04, Math.min(0.995, solveDone / SOLVE)) : 1;
    const ms = performance.now() - solveBegan;
    bar.dataset.active = active ? '1' : '0';
    barLabel.textContent = active ? 'Solving the time reversal…' : 'Time reversal solved';
    barMeta.textContent = active ? `${pct}%${ms >= 1500 ? ` · ${Math.floor(ms / 1000)}s` : ''}` : '100%';
    fill.style.width = `${(100 * ratio).toFixed(1)}%`;
    track.setAttribute('aria-valuenow', String(pct));
    if (!active && !force) status.say(`Time reversal solved: ${SOLVE.toLocaleString('en-GB')} steps (${fmt(SOLVE / RATE, 2)} s of the model’s clock) in ${fmt(ms / 1000, 1)} s. It runs on; the plots below go on filling, a point a period.`);
  }

  function sayLine() {
    if (!sim) return;
    // said every frame: the clock's numbers with fixed decimals, so that the line keeps its length from one frame to the
    // next and changes it only when a part of it changes (the film comes in, the solve ends)
    const s = mod(sim.clock, T), lag = sim.lagNow(), a1 = mod(TAU - sim.clock, T), parts = [];
    parts.push(`Clock ${fixed(s, 2)} s of ${T}`);
    if (mode === 'sources') parts.push(`the copy’s jet is at ${fixed(a1, 2)} s of its round (τ − s)`);
    else {
      parts.push(`the film shows ${fixed(a1, 2)} s (τ − s), lag ${fixed(lag, 2)} s`);
      const gain = sim.gain, ring = sim.ring();
      if (!(gain > 0)) parts.push(`keeping pictures: ${fixed(Math.min(ring.covered, NEED), 1)} of ${fmt(NEED, 2)} s; both jets fire`);
      else if (gain < 1) parts.push(`the film comes in: gain ${fixed(gain, 2)}`);
      else parts.push('gain 1: the copy’s jet is muted, the film shows its puffs');
    }
    if (phase === 'solve') parts.push(`step ${solveDone.toLocaleString('en-GB')} of ${SOLVE.toLocaleString('en-GB')}, ${lastBatch} a frame`);
    line.textContent = parts.join(' · ') + '.';
  }

  // ---------------------------------------------------------------------------------------------------------------
  // the picture
  function legendPic() {
    const sw = (c) => el('span', { class: 'sw', style: { background: c } });
    const mk = (c, t) => el('span', { class: 'mk', style: { color: c }, 'aria-hidden': 'true' }, t);
    const film = mode !== 'sources';
    legPic.replaceChildren(...[
      el('span', {}, sw(C.fwd), 'the fluid’s own ink'),
      film ? el('span', {}, sw(C.back), mode === 'laid' ? 'ink the film laid into the fluid' : 'the film’s ink, run backwards') : null,
      el('span', {}, mk(C.fwd, '▶'), 'the clock now, ', mk(C.back, '◀'), film ? 'the film’s time τ − s' : 'the copy’s jet, τ − s'),
      el('span', {}, mk(C.third, '◆'), 'the two moments the sides agree'),
      el('span', {}, 'dashed: the walls (the strip’s ends meet: a second wall)'),
    ].filter(Boolean));
    cv.setAttribute('aria-label', `The strip: on the left the fluid running forwards, on the right its copy across the wall, which turns time round. ${saysOf(mode)}`);
  }

  function draw() {
    if (!L.w || !sim) return;
    const { w, h, sw, sh, x0, y0 } = L;
    g.clearRect(0, 0, w, h);
    const font = C.font;
    // the header: which half keeps time
    g.font = `600 12px ${font}`; g.textBaseline = 'alphabetic'; g.fillStyle = C.ink2; g.textAlign = 'center';
    const narrow = sw < 520;
    g.fillText(narrow ? '▶ forwards: the fluid' : '▶ forwards: the piece, its fluid', x0 + sw / 4, 15);
    g.fillText(narrow ? '◀ backwards: the copy' : '◀ backwards: its copy across the wall', x0 + (3 * sw) / 4, 15);
    // the picture
    const { NX, NY } = sim, { Y, F } = sim.shown();
    if (img.width !== NX || img.height !== NY) { img.width = NX; img.height = NY; }
    const id = ig.createImageData(NX, NY), px = id.data, [fr, fg, fb] = RGB.fwd, [br, bg, bb] = RGB.back, [sr, sg, sb] = RGB.surface;
    for (let j = 0; j < NY; j++) {
      const rowAt = (NY - 1 - j) * NX;
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i, y = Y[k], f = F[k], a = 1 - Math.min(1, y + f), q = (rowAt + i) * 4;
        px[q] = y * fr + f * br + a * sr; px[q + 1] = y * fg + f * bg + a * sg; px[q + 2] = y * fb + f * bb + a * sb; px[q + 3] = 255;
      }
    }
    ig.putImageData(id, 0, 0);
    g.save();
    g.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in g) g.imageSmoothingQuality = 'high';
    g.beginPath(); g.rect(x0, y0, sw, sh); g.clip();
    g.drawImage(img, x0, y0, sw, sh);
    g.restore();
    g.strokeStyle = C.axis; g.lineWidth = 1; g.strokeRect(x0 + 0.5, y0 + 0.5, sw - 1, sh - 1);
    // the walls: the middle, and the ends (which meet)
    g.save();
    g.setLineDash([5, 4]); g.lineWidth = 1.5; g.strokeStyle = C.ink; g.globalAlpha = 0.75;
    for (const x of [x0 + 1, x0 + sw / 2, x0 + sw - 1]) { g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y0 + sh); g.stroke(); }
    g.restore();
    // the jets: where each pushes now (its sway), larger with its flash; a muted copy is drawn hollow
    const muted = sim.muted();
    for (const jt of [sim.home, sim.copy]) {
      const st = sim.jetState(jt), ca = Math.cos(st.angle), sa = Math.sin(st.angle);
      const dx = ca * jt.ahead[0] + sa * jt.left[0], dy = ca * jt.ahead[1] + sa * jt.left[1];
      const cx = x0 + (jt.x / 2) * sw, cy = y0 + (1 - jt.y) * sh, r = 5 + 4 * st.flash;
      const ux = dx, uy = -dy, nx = -uy, ny = ux;
      g.beginPath();
      g.moveTo(cx + ux * r * 1.6, cy + uy * r * 1.6);
      g.lineTo(cx - ux * r * 0.8 + nx * r * 0.9, cy - uy * r * 0.8 + ny * r * 0.9);
      g.lineTo(cx - ux * r * 0.8 - nx * r * 0.9, cy - uy * r * 0.8 - ny * r * 0.9);
      g.closePath();
      g.lineWidth = 3; g.strokeStyle = C.surface; g.stroke();
      const hollow = jt === sim.copy && muted;
      g.lineWidth = 1.5; g.strokeStyle = C.ink;
      if (!hollow) { g.fillStyle = C.ink; g.fill(); }
      g.stroke();
    }
    drawBar();
  }

  function drawBar() {
    const { sw, sh, x0, y0 } = L, font = C.font;
    const top = y0 + sh + 8, pad = 14, xa = x0 + pad, xb = x0 + sw - pad, X = (s) => xa + (s / T) * (xb - xa);
    const ay = top + 18;
    g.strokeStyle = C.axis; g.lineWidth = 1;
    g.beginPath(); g.moveTo(xa, ay + 0.5); g.lineTo(xb, ay + 0.5); g.stroke();
    g.font = `400 11px ${font}`; g.fillStyle = C.ink2; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    for (let s = 0; s <= T; s++) {
      g.beginPath(); g.moveTo(X(s) + 0.5, ay - 3); g.lineTo(X(s) + 0.5, ay + 4); g.stroke();
      g.fillText(s === T ? `${s} s` : String(s), X(s), top + 44);
    }
    // the moments the two sides agree: s = τ/2 and τ/2 + T/2
    g.fillStyle = C.third;
    for (const s of [TAU / 2, TAU / 2 + T / 2]) {
      const x = X(mod(s, T));
      g.beginPath(); g.moveTo(x, ay - 6); g.lineTo(x + 6, ay); g.lineTo(x, ay + 6); g.lineTo(x - 6, ay); g.closePath(); g.fill();
    }
    if (!sim) return;
    const s = mod(sim.clock, T), a1 = mod(TAU - sim.clock, T);
    const tri = (x, y, dir, color) => {
      g.beginPath(); g.moveTo(x + dir * 7, y); g.lineTo(x - dir * 5, y - 6); g.lineTo(x - dir * 5, y + 6); g.closePath();
      g.lineWidth = 2; g.strokeStyle = C.surface; g.stroke(); g.fillStyle = color; g.fill();
    };
    tri(X(s), ay - 9, 1, C.fwd);
    tri(X(a1), ay + 10, -1, C.back);
  }

  // ---------------------------------------------------------------------------------------------------------------
  // the plots: one point a period
  const SERIES_A = [
    { key: 'flow', name: 'flow: change in a period', short: 'flow', color: () => C.ink, dash: null, mark: 'circle' },
    { key: 'ink', name: 'ink: change in a period', short: 'ink', color: () => C.ink2, dash: '5 4', mark: 'square' },
    { key: 'law', name: 'the law’s error', short: 'law', color: () => C.third, dash: null, mark: 'diamond' },
    { key: 'leak', name: 'film’s ink in the forward fluid', short: 'film ink', color: () => C.back, dash: '2 3', mark: 'triangle', only: 'laid' },
  ];

  function marker(kind, x, y, color, title) {
    const common = { fill: color, stroke: C.surface, 'stroke-width': 2 };
    let m;
    if (kind === 'square') m = svg('rect', { x: x - 4, y: y - 4, width: 8, height: 8, rx: 1, ...common });
    else if (kind === 'diamond') m = svg('path', { d: `M${x} ${y - 5.5}L${x + 5.5} ${y}L${x} ${y + 5.5}L${x - 5.5} ${y}Z`, ...common });
    else if (kind === 'triangle') m = svg('path', { d: `M${x} ${y - 5.5}L${x + 5} ${y + 4}L${x - 5} ${y + 4}Z`, ...common });
    else m = svg('circle', { cx: x, cy: y, r: 4.5, ...common });
    const hit = svg('circle', { cx: x, cy: y, r: 11, fill: 'transparent' });
    const gm = svg('g', {}, svg('title', {}, title), hit, m);
    return gm;
  }

  function frameOf(box, { title, sub, height = 190, left = 40, right = 58 }) {
    box.replaceChildren(el('h4', {}, title, sub ? el('span', {}, ` · ${sub}`) : null));
    const w = Math.max(200, Math.round(box.clientWidth || 300)), h = height;
    const s = svg('svg', { viewBox: `0 0 ${w} ${h}`, width: w, height: h, role: 'img', 'aria-label': title });
    box.append(s);
    return { s, w, h, x0: left, x1: w - right, y0: 10, y1: h - 26 };
  }

  function xAxis(f, maxT) {
    const { s, x0, x1, y1 } = f, X = (t) => x0 + (t / maxT) * (x1 - x0);
    s.append(svg('line', { x1: x0, y1: y1 + 0.5, x2: x1, y2: y1 + 0.5, stroke: C.axis, 'stroke-width': 1 }));
    const every = maxT <= 60 ? 12 : maxT <= 150 ? 30 : 60;
    for (let t = 0; t <= maxT + 1e-9; t += 6) {
      s.append(svg('line', { x1: X(t), y1: y1, x2: X(t), y2: y1 + (t % every ? 3 : 5), stroke: C.axis, 'stroke-width': 1 }));
      const lastLabel = Math.floor(maxT / every) * every;
      if (t % every === 0) s.append(svg('text', { x: X(t), y: y1 + 17, 'text-anchor': 'middle', 'font-size': 11, fill: C.ink2, 'font-family': C.font }, t === lastLabel ? `${t} s` : String(t)));
    }
    return X;
  }

  function solveBand(f, X) {
    if (mode === 'sources') return;
    const { s, y0, y1 } = f, xe = X(SOLVE / RATE);
    s.append(svg('rect', { x: X(0), y: y0, width: Math.max(0, xe - X(0)), height: y1 - y0, fill: C.grid, opacity: 0.55 }));
    s.append(svg('line', { x1: xe, y1: y0, x2: xe, y2: y1, stroke: C.ink2, 'stroke-width': 1.5, 'stroke-dasharray': '4 3' }));
    s.append(svg('text', { x: xe + 4, y: y1 - 6, 'font-size': 11, fill: C.ink2, 'font-family': C.font }, 'solved'));
  }

  function lineOf(f, pts, color, dash) {
    if (pts.length < 2) return;
    f.s.append(svg('path', { d: pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(''), fill: 'none', stroke: color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'stroke-dasharray': dash || null }));
  }

  /** Direct labels at the right end of each line, nudged apart so they never sit on each other. */
  function endLabels(f, ends) {
    ends.sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 13) ends[i].y = ends[i - 1].y + 13;
    const over = ends.length ? ends[ends.length - 1].y - (f.y1 - 2) : 0;
    if (over > 0) for (const e of ends) e.y -= over;
    for (const e of ends) f.s.append(svg('text', { x: Math.min(e.x ?? f.x1, f.x1) + 9, y: e.y + 4, 'font-size': 11, fill: C.ink, 'font-family': C.font }, e.text));
  }

  function plots() {
    if (!sim) return;
    const per = sim.meter.periods;
    const maxT = Math.max(48, Math.ceil(((per.length ? per[per.length - 1].k + 1 : 0) * T) / 12) * 12);
    // A: the change in a period and the law's error, on a log scale
    {
      const f = frameOf(pA, { title: 'Change in a period, and the law’s error', sub: 'log scale' });
      const series = SERIES_A.filter((q) => !q.only || q.only === mode);
      let lo = 1e-3;
      for (const p of per) for (const q of series) { const v = p[q.key]; if (v > 0) lo = Math.min(lo, v); }
      const e0 = Math.floor(Math.log10(lo)), e1 = 0;
      const X = xAxis(f, maxT), Yv = (v) => f.y1 - ((Math.log10(Math.max(v, 10 ** e0)) - e0) / (e1 - e0)) * (f.y1 - f.y0);
      for (let e = e0; e <= e1; e++) {
        f.s.append(svg('line', { x1: f.x0, y1: Yv(10 ** e), x2: f.x1, y2: Yv(10 ** e), stroke: C.grid, 'stroke-width': 1 }));
        f.s.append(svg('text', { x: f.x0 - 6, y: Yv(10 ** e) + 4, 'text-anchor': 'end', 'font-size': 11, fill: C.ink2, 'font-family': C.font }, e === 0 ? '1' : e >= -3 ? String(10 ** e) : `10${'⁻'}${String(-e).split('').map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]).join('')}`));
      }
      solveBand(f, X);
      const ends = [];
      for (const q of series) {
        const pts = per.filter((p) => p[q.key] > 0).map((p) => [X((p.k + 1) * T), Yv(p[q.key]), p]);
        lineOf(f, pts.map(([x, y]) => [x, y]), q.color(), q.dash);
        for (const [x, y, p] of pts) f.s.append(marker(q.mark, x, y, q.color(), `Period ${p.k + 1} (${p.k * T}–${(p.k + 1) * T} s): ${q.name} ${sig(p[q.key], 3)}`));
        if (pts.length) ends.push({ x: pts[pts.length - 1][0], y: pts[pts.length - 1][1], text: q.short });
      }
      endLabels(f, ends);
      if (!per.length) f.s.append(svg('text', { x: (X(mode === 'sources' ? 0 : SOLVE / RATE) + f.x1) / 2, y: (f.y0 + f.y1) / 2, 'text-anchor': 'middle', 'font-size': 11, fill: C.ink2, 'font-family': C.font }, 'a point each period'));
    }
    // B: the cut at the wall
    {
      const f = frameOf(pB, { title: 'Cut at the middle wall', sub: '1: no wall' });
      let hi = 2;
      for (const p of per) if (p.cut > hi) hi = p.cut;
      const step = hi <= 3 ? 0.5 : hi <= 6 ? 1 : 2, top = Math.ceil(hi / step) * step;
      const X = xAxis(f, maxT), Yv = (v) => f.y1 - (v / top) * (f.y1 - f.y0);
      for (let v = 0; v <= top + 1e-9; v += step) {
        f.s.append(svg('line', { x1: f.x0, y1: Yv(v), x2: f.x1, y2: Yv(v), stroke: C.grid, 'stroke-width': 1 }));
        f.s.append(svg('text', { x: f.x0 - 6, y: Yv(v) + 4, 'text-anchor': 'end', 'font-size': 11, fill: C.ink2, 'font-family': C.font }, fmt(v, 1)));
      }
      solveBand(f, X);
      f.s.append(svg('line', { x1: f.x0, y1: Yv(1), x2: f.x1, y2: Yv(1), stroke: C.ink2, 'stroke-width': 1.5, 'stroke-dasharray': '5 4' }));
      const pts = per.filter((p) => p.cut != null).map((p) => [X((p.k + 1) * T), Yv(p.cut), p]);
      lineOf(f, pts.map(([x, y]) => [x, y]), C.ink, null);
      for (const [x, y, p] of pts) f.s.append(marker('circle', x, y, C.ink, `Period ${p.k + 1} (${p.k * T}–${(p.k + 1) * T} s): cut at the wall ${sig(p.cut, 3)}`));
      // (a cut near 1 would put its label on the dashed line of 1, the dashes through the word: it is lifted above it)
      const cy = pts.length ? pts[pts.length - 1][1] : 0, ref = Yv(1);
      endLabels(f, [{ y: ref, text: '1: no wall' }, ...(pts.length ? [{ x: pts[pts.length - 1][0], y: Math.abs(cy - ref) < 8 ? ref - 11 : cy, text: 'cut' }] : [])]);
    }
    legPlot.replaceChildren(...[
      ...SERIES_A.filter((q) => !q.only || q.only === mode).map((q) => el('span', {}, el('span', { class: 'ln' + (q.dash ? ' dash' : ''), style: { borderColor: q.color() } }), q.name)),
      mode === 'sources' ? null : el('span', {}, el('span', { class: 'sw', style: { background: C.grid } }), `the solve: ${SOLVE.toLocaleString('en-GB')} steps`),
    ].filter(Boolean));
  }

  function table() {
    if (!sim) return;
    const per = sim.meter.periods, laid = mode === 'laid';
    const head = [['Period', 'each of 6 s'], ['Flow change', 'the forward half’s flow against one period before'], ['Ink change', 'the forward half’s ink against one period before'],
      ['Law’s error', 'the shown picture against the law (time turned round at the wall)'], ['Error if time kept its way', 'the same against the picture τ before, as if the wall kept time’s way'],
      ['Cut', 'the step across the middle wall against the step 6 to 16 cells away'], ...(laid ? [['Film’s ink in the fluid', 'the share of the forward half’s ink that the film laid']] : [])];
    const t = el('table', { class: 'fig-table' },
      el('thead', {}, el('tr', {}, head.map(([x, why]) => el('th', { scope: 'col', title: why }, x)))),
      el('tbody', {}, per.length ? per.map((p) => el('tr', {},
        el('td', { title: `${p.k * T}–${(p.k + 1) * T} s` }, String(p.k + 1)),
        el('td', {}, sig(p.flow, 3)), el('td', {}, sig(p.ink, 3)), el('td', {}, sig(p.law, 3)), el('td', {}, sig(p.onward, 3)), el('td', {}, sig(p.cut, 3)),
        laid ? el('td', {}, sig(p.leak, 3)) : null,
      )) : el('tr', {}, el('td', { colspan: head.length }, 'No period has ended yet.'))),
    );
    tableBox.replaceChildren(t);
  }

  // ---------------------------------------------------------------------------------------------------------------
  // the loop: during the solve the app's pace (createTurnPace, fed as the app feeds it: createSolveFeed) says how many
  // steps a frame, held to the frame's budget; after it, 60 steps a second of the frame's own time (or four times that)
  const loop = frames((dt) => {
    if (!sim) return;
    const t0 = performance.now();
    if (phase === 'solve') {
      const n = feed.next(t0, 1000 / 60);
      if (solveDone === 0) solveBegan = t0;
      let k = 0;
      while (k < n && solveDone < SOLVE) {
        sim.step(); k++; solveDone++;
        if (performance.now() - t0 > BUDGET_MS) break;
      }
      lastBatch = k;
      if (solveDone >= SOLVE) { phase = 'run'; acc = 0; sayBar(); }
      else sayBar();
    } else {
      acc += dt * speed;
      const k = Math.min(Math.floor(acc * RATE + 1e-9), 2 * speed);
      acc = Math.max(0, Math.min(acc - k / RATE, 2 / RATE));
      for (let i = 0; i < k; i++) {
        sim.step();
        if (performance.now() - t0 > BUDGET_MS) { acc = 0; break; }
      }
    }
    draw();
    if (sim.meter.periods.length !== periodsShown) { periodsShown = sim.meter.periods.length; plots(); table(); }
    const work = performance.now() - t0;
    workMean = workMean ? 0.95 * workMean + 0.05 * work : work; workMost = Math.max(workMost, work);
    sayLine();
    if (t0 - lastSaid > 200) {
      lastSaid = t0;
      Object.assign(node.dataset, { phase, steps: String(sim.steps), work: workMean.toFixed(2), workMost: workMost.toFixed(2), batch: String(lastBatch) });
    }
  });

  // both redraw in the frame after the observer's call, not in it: the picture or the plots set the box's height, and a
  // size changed inside the call is one the observer cannot pass on, which the browser reports as an error
  let plotsW = 0;
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(() => requestAnimationFrame(fit)).observe(stage);
    new ResizeObserver(() => requestAnimationFrame(() => { const w = plotsBox.clientWidth; if (w !== plotsW) { plotsW = w; plots(); } })).observe(plotsBox);
  }
  // a change of the screen's density alone (a zoom, another screen) is no change of size: the stage is fitted again
  onDensity(() => requestAnimationFrame(fit));
  restart();
  setPlaying(playing);
  fit();
  sayLine();
  if (reduced) status.say('Your settings ask for less motion, so the model waits at rest: press Solve to run it.');

  function theme() {
    C = colors(node);
    RGB = { fwd: rgbOf(C.fwd, probe), back: rgbOf(C.back, probe), surface: rgbOf(C.surface, probe) };
    legendPic(); draw(); plots();
  }

  return {
    start() { visible = true; if (playing) run(); },
    stop() { visible = false; loop.stop(); },
    still() { if (playing) setPlaying(false); },
    theme,
  };
}
