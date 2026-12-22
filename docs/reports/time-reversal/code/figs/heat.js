// heat.js — the figure "heat" (section "Why a fluid cannot run backwards"). Two small panels, every number from
// heat-core.js (small models made for the page, not the app):
//   A. a sharp drop of ink spreads on a ring (the heat equation, kept as a film); then two ways back: the equation
//      solved backwards, which an error the size of round-off ruins within about 130 steps, and the film played
//      backwards, which is exact.
//   B. a push symmetric in time, and the response of a system with friction, which is not: each harmonic of it is
//      symmetric about its own moment, so the whole about none ("the shark fin").
import { el, colors, canvas, row, slider, button, readout, frames, fmt } from './ui.js';
import { RING, film, solveBack, NOISES, wiggleGrowth, wiggleSteps, sharkFin, GAMMAS, FIN } from './heat-core.js';

const STYLE = `
[data-fig="heat"] .heat-panels { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr)); gap: 22px 24px; align-items: start; }
[data-fig="heat"] .heat-panel { min-width: 0; }
[data-fig="heat"] .heat-h { font-size: 0.92rem; font-weight: 650; color: var(--ink); margin: 0 0 8px; line-height: 1.35; }
[data-fig="heat"] .heat-h span { display: block; font-weight: 400; font-size: 0.82rem; color: var(--ink-2); }
[data-fig="heat"] .heat-canvas { position: relative; width: 100%; }
[data-fig="heat"] .fig-slider { flex: 1 1 240px; max-width: none; }
[data-fig="heat"] .fig-value { min-width: 7.5em; }
[data-fig="heat"] .fig-legend .ln { display: inline-block; width: 18px; height: 0; border-top: 2px solid; margin-right: 5px; vertical-align: 3px; }
[data-fig="heat"] .fig-legend .ln.dash { border-top-style: dashed; }
[data-fig="heat"] .fig-legend .ar { color: var(--ink); margin-right: 3px; }
`;

function injectStyle() {
  if (document.getElementById('fig-style-heat')) return;
  document.head.append(el('style', { id: 'fig-style-heat' }, STYLE));
}

const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
const pow10 = (e) => (e === 0 ? '1' : '10' + String(e).split('').map((c) => SUP[c]).join(''));
/** A number as m × 10ᵉ (or plainly, between 0.01 and 1000). */
function sci(x, d = 1) {
  if (x === 0) return '0';
  const a = Math.abs(x);
  if (a >= 0.01 && a < 1000) return fmt(x, a < 1 ? 3 : 2);
  const e = Math.floor(Math.log10(a)), m = x / 10 ** e;
  return `${fmt(m, d)} × ${pow10(e)}`;
}
const noiseText = (x) => (x === 0 ? 'none' : pow10(Math.round(Math.log10(x))));

// drawing helpers (canvas, CSS px)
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
function hline(g, x0, x1, y, color, dash = null, width = 1) { path(g, [[x0, y], [x1, y]], { color, width, dash }); }
function vline(g, x, y0, y1, color, dash = null, width = 1) { path(g, [[x, y0], [x, y1]], { color, width, dash }); }

export default function mount(node, ctx = {}) {
  injectStyle();
  const reduced = !!ctx.reduced;
  let C = colors(node), ready = false;
  const wrap = el('div', { class: 'heat-panels' });
  node.append(wrap);

  // ------------------------------------------------------------------------------------------------------------------
  // A. two ways back
  const pa = el('div', { class: 'heat-panel' });
  wrap.append(pa);
  pa.append(el('p', { class: 'heat-h' }, 'A · Two ways back',
    el('span', {}, `A drop of ink spreads on a ring for ${RING.steps} steps (t = 0 to ${fmt(RING.steps * RING.dt)}), and every step is kept. Then back: the equation solved backwards, or the kept film played backwards.`)));
  const boxA = el('div', { class: 'heat-canvas' });
  pa.append(boxA);
  const cvA = canvas(boxA, { aspect: 0.92, min: 340, max: 430, label: 'The ink on a ring spreading forwards, then solved backwards against the film played backwards, with the error of the backward solve on a log scale', draw: () => drawA() });

  const frames0 = film(RING), N0 = RING.steps;
  let noiseIdx = 1, solve = solveBack(frames0, NOISES[noiseIdx], RING);
  // the timeline: forwards 2 s, a rest, back 4 s, a rest (seconds of the figure)
  const T_F = 2, T_R1 = 0.6, T_B = 4, T_R2 = 2.2, T_ALL = T_F + T_R1 + T_B + T_R2;
  const posOf = (c) => (c < T_F ? (N0 * c) / T_F : c < T_F + T_R1 ? N0 : c < T_F + T_R1 + T_B ? N0 + (N0 * (c - T_F - T_R1)) / T_B : 2 * N0);
  const clockOf = (p) => (p <= N0 ? (p / N0) * T_F : T_F + T_R1 + ((p - N0) / N0) * T_B);
  let clockA = reduced ? clockOf(2 * N0) : 0, playing = !reduced, visible = false;
  let pos = Math.round(posOf(clockA));

  const rA = row(pa);
  const playA = button(rA, { text: '', title: '', onClick: () => setPlaying(!playing) });
  const timeA = slider(rA, {
    label: 'Time', min: 0, max: 2 * N0, step: 1, value: pos,
    format: (p) => (p <= N0 ? `▶ t = ${fmt(p * RING.dt, 3)}` : `◀ t = ${fmt((2 * N0 - p) * RING.dt, 3)}`),
    onInput: (p) => { setPlaying(false); pos = p; clockA = clockOf(p); drawA(); },
  });
  timeA.input.setAttribute('aria-label', 'Time: forwards from 0 to 1, then back from 1 to 0');
  // the value moves with the drop as it plays: not read out at every step (the slider itself says where it stands)
  timeA.node.querySelector('output')?.setAttribute('aria-live', 'off');
  const rA2 = row(pa);
  const noiseA = slider(rA2, {
    label: 'Added error', min: 0, max: NOISES.length - 1, step: 1, value: noiseIdx,
    format: (i) => noiseText(NOISES[i]),
    onInput: (i) => { noiseIdx = i; solve = solveBack(frames0, NOISES[noiseIdx], RING); sayA(); drawA(); },
  });
  noiseA.input.setAttribute('aria-label', 'The size of the error added to every cell of the spread state before solving backwards (none: round-off alone)');
  noiseA.input.title = 'An error of this size, with a random sign, is added to every cell before the equation is solved backwards';
  const legA = el('div', { class: 'fig-legend' });
  pa.append(legA);
  const outA = readout(pa);

  function legendA() {
    legA.replaceChildren(
      el('span', {}, el('span', { class: 'ln', style: { borderColor: C.fwd } }), el('span', { class: 'ar' }, '▶'), 'forwards (the film being made)'),
      el('span', {}, el('span', { class: 'ln', style: { borderColor: C.third } }), el('span', { class: 'ar' }, '◀'), 'the film played backwards'),
      el('span', {}, el('span', { class: 'ln', style: { borderColor: C.back } }), el('span', { class: 'ar' }, '◀'), 'the equation solved backwards'),
      el('span', {}, el('span', { class: 'ln dash', style: { borderColor: C.ink2 } }), 'the drop at t = 0'),
    );
  }

  function sayA() {
    const n = solve.blowUp, noise = NOISES[noiseIdx];
    const when = n >= 0 ? `after ${n} steps back (at t = ${fmt((N0 - n) * RING.dt, 3)})` : `not within ${N0} steps`;
    const pure = noise > 0 ? ` An error of that size lying wholly in the finest wiggle would take ${wiggleSteps(noise, RING)}.` : '';
    outA.say(`Solved backwards from an error of ${noise === 0 ? 'round-off alone' : noiseText(noise)}, it is as large as the drop itself ${when}: each step back multiplies the finest wiggle by ${fmt(wiggleGrowth(RING), 4)}.${pure} The film played backwards is exact at every step.`);
  }

  function drawA() {
    if (!ready) return;
    const { g, w, h } = cvA;
    if (!w || !h) return;
    g.clearRect(0, 0, w, h);
    const font = C.font, back = pos > N0, n = back ? pos - N0 : 0, k = back ? N0 - n : pos;
    const L = 40, R = w - 10;
    // the ink on the ring
    const t1 = 22, h1 = Math.round(h * 0.42) - t1, b1 = t1 + h1, yMin = -0.25, yMax = 1.25;
    const X = (j) => L + ((j + 0.5) / RING.N) * (R - L), Y1 = (u) => b1 - ((u - yMin) / (yMax - yMin)) * h1;
    textAt(g, 'The ink on the ring', L, 13, { color: C.ink, size: 12, weight: 600, font });
    textAt(g, back ? `◀ back · t = ${fmt(k * RING.dt, 3)} · ${n} steps` : `▶ forwards · t = ${fmt(k * RING.dt, 3)}`, R, 13, { color: C.ink2, size: 11, align: 'right', font });
    hline(g, L, R, Y1(0), C.axis);
    for (const u of [0, 1]) { hline(g, L - 4, L, Y1(u), C.axis); textAt(g, String(u), L - 7, Y1(u) + 4, { color: C.ink2, size: 10, align: 'right', font }); }
    hline(g, L, R, Y1(1), C.grid);
    const curve = (arr) => Array.from(arr, (u, j) => [X(j), Y1(u)]);
    g.save();
    g.beginPath(); g.rect(L - 1, t1, R - L + 2, h1); g.clip();
    path(g, curve(frames0[0]), { color: C.ink2, width: 1, dash: [4, 3], alpha: 0.9 });
    let off = 0;
    if (!back) path(g, curve(frames0[k]), { color: C.fwd, width: 2.2 });
    else {
      path(g, curve(frames0[k]), { color: C.third, width: 3.2 });
      const b = solve.back[n];
      path(g, curve(b), { color: C.back, width: 1.6 });
      off = solve.size[n];
    }
    g.restore();
    if (back && off > yMax) {
      // on a plate of the figure's own ground, so that it reads over the wild line
      const msg = `solved backwards: off the scale (largest ${sci(off)})`;
      g.font = `600 10.5px ${font}`;
      const mw = g.measureText(msg).width;
      g.save(); g.globalAlpha = 0.88; g.fillStyle = C.surface; g.fillRect(R - mw - 6, t1 + 1, mw + 8, 16); g.restore();
      textAt(g, msg, R - 2, t1 + 13, { color: C.ink, size: 10.5, weight: 600, align: 'right', font });
    }

    // the error of the backward solve against the film, log scale
    const t2 = b1 + 40, b2 = h - 22, h2 = b2 - t2, eMin = -17, eMax = 1.5;
    const X2 = (m) => L + (m / N0) * (R - L), Y2 = (lg) => b2 - ((Math.max(eMin, Math.min(eMax, lg)) - eMin) / (eMax - eMin)) * h2;
    // a curve runs on past the top, where the clip cuts it: it leaves the plot there rather than lie along its edge
    const Yc = (lg) => b2 - ((Math.max(eMin, Math.min(eMax + 1, lg)) - eMin) / (eMax - eMin)) * h2;
    const widthOf = (s, size, weight = 400) => { g.font = `${weight} ${size}px ${font}`; return g.measureText(s).width; };
    // a label on a plate of the figure's own ground, so that it reads over a line; gives the box it takes
    const plated = (s, x, y, { size = 10.5, weight = 400, align = 'left', color = C.ink } = {}) => {
      const tw = widthOf(s, size, weight), x0 = align === 'right' ? x - tw : x;
      g.save(); g.globalAlpha = 0.88; g.fillStyle = C.surface; g.fillRect(x0 - 2, y - 8.5, tw + 4, 11); g.restore();
      textAt(g, s, x, y, { color, size, weight, align, font });
      return { x0: x0 - 2, x1: x0 + tw + 2, y0: y - 8.5, y1: y + 2.5 };
    };
    const meets = (p, q) => p && q && p.x0 < q.x1 + 2 && q.x0 < p.x1 + 2 && p.y0 < q.y1 + 2 && q.y0 < p.y1 + 2;
    const title = 'Error of the solve against the film (log scale)';
    textAt(g, title, L, t2 - 10, { color: C.ink, size: 12, weight: 600, font });
    const titleEnd = L + widthOf(title, 12, 600);
    for (const e of [-15, -10, -5, 0]) {
      hline(g, L, R, Y2(e), e === 0 ? C.axis : C.grid, e === 0 ? [5, 3] : null);
      textAt(g, pow10(e), L - 7, Y2(e) + 4, { color: C.ink2, size: 10, align: 'right', font });
    }
    hline(g, L, R, b2, C.axis);
    // the axis's end says 'steps back' where that leaves room after '150', else 'steps' (as the marks above say), else
    // the number alone
    const end = ['200 steps back', '200 steps', '200'].find((s) => R - widthOf(s, 10) - (X2(150) + widthOf('150', 10) / 2) >= 10) || '200';
    for (const m of [0, 50, 100, 150, 200]) {
      vline(g, X2(m), b2, b2 + 4, C.axis);
      textAt(g, m === 200 ? end : String(m), X2(m), b2 + 15, { color: C.ink2, size: 10, align: m === 200 ? 'right' : m === 0 ? 'left' : 'center', font });
    }
    // the film played backwards: no error at all (a line along the floor)
    path(g, [[L, b2 - 1.5], [back ? X2(n) : R, b2 - 1.5]], { color: C.third, width: 3, alpha: back ? 1 : 0.45 });
    // the finest wiggle alone, ×1.3277 a step from the error's size
    const noise = NOISES[noiseIdx], lgG = Math.log10(wiggleGrowth(RING));
    if (noise > 0) {
      const m1 = Math.min(N0, (eMax - Math.log10(noise)) / lgG);
      path(g, [[X2(0), Y2(Math.log10(noise))], [X2(m1), Y2(Math.log10(noise) + m1 * lgG)]], { color: C.ink2, width: 1, dash: [1.5, 3], alpha: 0.9 });
    }
    // the solve's error: all of it faint, the part run so far whole; both leave the plot at its top
    const errPts = (to) => { const out = []; for (let m = 0; m <= to; m++) { const e = solve.err[m]; out.push([X2(m), Yc(e > 0 ? Math.log10(e) : eMin)]); } return out; };
    g.save();
    g.beginPath(); g.rect(L, t2 - 2, R - L, h2 + 2); g.clip();
    path(g, errPts(N0), { color: C.back, width: 1.6, alpha: back ? 0.35 : 0.6, dash: back ? null : [5, 3] });
    if (back) path(g, errPts(n), { color: C.back, width: 2.2 });
    g.restore();
    // the step at which the error is as large as the drop: named right of its line and under the line of 1, where the
    // plot is empty (the error is left of the line below 1, and right of it above)
    const bu = solve.blowUp;
    let buBox = null;
    if (bu >= 0) {
      vline(g, X2(bu), Y2(0) - 2, b2, C.ink2, [2, 2]);
      const bs = `${bu} steps`, bw = widthOf(bs, 10.5, 600), right = X2(bu) + 4 + bw <= R - 2;
      textAt(g, bs, X2(bu) + (right ? 4 : -4), Y2(0) + 26, { color: C.ink, size: 10.5, weight: 600, align: right ? 'left' : 'right', font });
      buBox = { x0: right ? X2(bu) + 4 : X2(bu) - 4 - bw, x1: right ? X2(bu) + 4 + bw : X2(bu) - 4, y0: Y2(0) + 17.5, y1: Y2(0) + 28.5 };
    }
    // over the floor's line and the step's line: on a plate
    plated('film played backwards: 0 at every step', R - 2, b2 - 7, { size: 10, align: 'right', color: C.ink2 });
    // where the solve is now, and its error: on the scale a dot with its value; past the top a mark on the top edge,
    // pointing up, with the error now
    let valueBox = null;
    if (back) {
      const e = solve.err[n], lg = e > 0 ? Math.log10(e) : eMin, x = X2(n), v = e > 0 ? sci(e) : '0';
      if (lg > eMax) {
        g.beginPath(); g.moveTo(x, t2 - 5); g.lineTo(x + 5, t2 + 3); g.lineTo(x - 5, t2 + 3); g.closePath();
        g.lineWidth = 2; g.strokeStyle = C.surface; g.stroke(); g.fillStyle = C.back; g.fill();
        // the words go on the title's line, after it, where they fit; else in the band under the top edge, beside the
        // mark, on the side where the curve does not leave the plot
        const room = (s) => R - 2 - widthOf(s, 10.5) >= titleEnd + 10;
        const words = [`↑ off the scale: ${v}`, `↑ ${v}`].find(room);
        if (words) textAt(g, words, R - 2, t2 - 10, { color: C.ink, size: 10.5, align: 'right', font });
        else {
          const s = `↑ ${v}`, tw = widthOf(s, 10.5), exit = X2(Math.max(0, solve.err.findIndex((q) => q > 0 && Math.log10(q) > eMax)));
          const y = Math.min(t2 + 10, Y2(0) - 2.5), left = x - 9 - tw >= Math.max(L + 2, exit + 6) || x + 9 + tw > R - 2;
          valueBox = plated(s, left ? x - 9 : x + 9, y, { align: left ? 'right' : 'left' });
        }
      } else {
        const y = Y2(lg), tw = widthOf(v, 10.5), r = x > R - 70;
        g.beginPath(); g.arc(x, y, 3.5, 0, 2 * Math.PI); g.fillStyle = C.back; g.fill();
        const above = { x0: r ? x - 7 - tw : x + 7, x1: r ? x - 7 : x + 7 + tw, y0: y - 14.5, y1: y - 3.5 };
        const nearOne = y - 15 <= Y2(0) + 3, overBu = bu >= 0 && n < bu && above.x1 >= X2(bu) - 3 && above.x0 <= X2(bu) + 3;
        if (!nearOne && !overBu) {
          // well under the line of 1, and clear of the step's line: above the dot
          textAt(g, v, x + (r ? -7 : 7), y - 6, { color: C.ink, size: 10.5, align: r ? 'right' : 'left', font });
          valueBox = above;
        } else {
          // near the line of 1, above it, or by the step's line: beside the dot at its height, on its left (the curve
          // comes up from below there), on a plate; under the title's line
          const left = x - 8 - tw >= L + 2;
          valueBox = plated(v, left ? x - 8 : x + 8, Math.max(y, t2 + 7), { align: left ? 'right' : 'left' });
        }
      }
    }
    // the line of 1, named under it at the right: above it the dot and its value have the room, and the mark past the top
    let dropBox = null;
    {
      const s = 'as large as the drop', y = Y2(0) + 12, tw = widthOf(s, 10);
      const box = { x0: R - 2 - tw, x1: R - 2, y0: y - 8.5, y1: y + 2.5 };
      if (!meets(valueBox, box)) { textAt(g, s, R - 2, y, { color: C.ink2, size: 10, align: 'right', font }); dropBox = box; }
    }
    // the wiggle's line, named above it on its left where the line is well under the line of 1 (at 10⁻⁷ for a small
    // error), and never past the plot's left edge, above the line of 1, or over the step's line or another label. A large
    // error leaves no such place (its line is short, under the solve's own, and the step's line is close): the readout
    // says the ×1.3277 then
    if (noise > 0) {
      const lg0 = Math.log10(noise), s = `×${fmt(wiggleGrowth(RING), 4)} a step`, tw = widthOf(s, 10);
      const m = Math.min(150, Math.max((-7 - lg0) / lgG, ((10 + tw) / (R - L)) * N0));
      const x = X2(m) - 6, y = Y2(lg0 + m * lgG) - 3, box = { x0: x - tw, x1: x, y0: y - 8.5, y1: y + 2.5 };
      const onStep = bu >= 0 && box.x0 <= X2(bu) + 3 && box.x1 >= X2(bu) - 3;
      if (box.y0 >= Y2(0) + 3 && !onStep && ![buBox, valueBox, dropBox].some((q) => meets(box, q))) {
        textAt(g, s, x, y, { color: C.ink2, size: 10, align: 'right', font });
      }
    }
    playA.textContent = playing ? '❚❚ Pause' : '▶ Play';
    playA.title = playing ? 'Pause the drop and the two ways back' : 'Play the drop spreading, then the two ways back';
    timeA.set(pos);
  }

  function setPlaying(on) {
    playing = on;
    // from the end of the way back (where the figure opens with less motion, or where the Time slider was left), Play
    // starts again from the drop: in the final rest it would hold still for up to 2.2 s first
    if (playing && clockA >= T_F + T_R1 + T_B - 1e-6) clockA = 0;
    if (playing && visible) loopA.start(); else loopA.stop();
    drawA();
  }
  const loopA = frames((dt) => {
    clockA += dt;
    if (clockA >= T_ALL) clockA -= T_ALL;
    const p = Math.round(posOf(clockA));
    if (p !== pos) { pos = p; drawA(); }
  });

  // ------------------------------------------------------------------------------------------------------------------
  // B. the shark fin
  const pb = el('div', { class: 'heat-panel' });
  wrap.append(pb);
  pb.append(el('p', { class: 'heat-h' }, 'B · A symmetric push, an asymmetric response',
    el('span', {}, `u′ = −γu + p(t): the push p is symmetric about t = 0; the friction γ makes the response lag behind it, and each harmonic lags by its own amount.`)));
  const boxB = el('div', { class: 'heat-canvas' });
  pb.append(boxB);
  const cvB = canvas(boxB, { aspect: 0.66, min: 230, max: 320, label: 'A push symmetric in time, the response of a system with friction, and the response played backwards about its best mirror', draw: () => drawB() });
  let gammaLog = 0, fin = sharkFin(1);
  const rB = row(pb);
  const gammaB = slider(rB, {
    label: 'Friction γ', min: Math.log2(GAMMAS.min), max: Math.log2(GAMMAS.max), step: 0.25, value: gammaLog,
    format: (x) => fmt(2 ** x, 2),
    onInput: (x) => { gammaLog = x; fin = sharkFin(2 ** x); sayB(); drawB(); },
  });
  gammaB.input.setAttribute('aria-label', 'The friction γ, from 0.25 to 16');
  const legB = el('div', { class: 'fig-legend' });
  pb.append(legB);
  const outB = readout(pb);

  function legendB() {
    legB.replaceChildren(
      el('span', {}, el('span', { class: 'sw', style: { background: C.ink2, opacity: 0.35 } }), 'the push p(t)'),
      el('span', {}, el('span', { class: 'ln', style: { borderColor: C.fwd } }), el('span', { class: 'ar' }, '▶'), 'the response'),
      el('span', {}, el('span', { class: 'ln dash', style: { borderColor: C.back } }), el('span', { class: 'ar' }, '◀'), 'the response played backwards about its best mirror'),
      el('span', {}, el('b', { style: { color: C.ink, marginRight: '5px' } }, '1 2 5'), 'the moments about which harmonics 1, 2 and 5 are each symmetric'),
    );
  }

  function sayB() {
    const [h1, h2, h5] = fin.harmonics.map((x) => fmt(x.at, 4));
    outB.say(`γ = ${fmt(fin.gamma, 2)}: harmonics 1, 2 and 5 of the response are each symmetric in time, about t = ${h1}, ${h2} and ${h5} of the period: three different moments, so the whole is symmetric about none. Its best mirror (about t = ${fmt(fin.best.axes[0], 4)}) still misses it by ${fmt(fin.best.err, 3)} of its own size (0 would be symmetric).`);
  }

  function drawB() {
    if (!ready) return;
    const { g, w, h } = cvB;
    if (!w || !h) return;
    g.clearRect(0, 0, w, h);
    const font = C.font, M = FIN.M, L = 14, R = w - 12, top = 36, bot = h - 26;
    const x0 = -0.25, x1 = 0.75, X = (t) => L + ((t - x0) / (x1 - x0)) * (R - L);
    const lo = fin.min, hi = fin.max, Y = (v) => bot - (v / 1.12) * (bot - top);
    const norm = (u) => (u - lo) / (hi - lo || 1);
    const s = Math.round(fin.best.tauPrime * M);
    const pts = (f) => { const out = []; for (let q = Math.round(x0 * M); q <= Math.round(x1 * M); q++) out.push([X(q / M), Y(f(((q % M) + M) % M))]); return out; };
    // the push, filled
    const pushPts = pts((n) => fin.p[n]);
    g.save();
    g.beginPath(); g.moveTo(X(x0), Y(0));
    for (const [x, y] of pushPts) g.lineTo(x, y);
    g.lineTo(X(x1), Y(0)); g.closePath();
    g.globalAlpha = 0.22; g.fillStyle = C.ink2; g.fill();
    g.restore();
    path(g, pushPts, { color: C.ink2, width: 1, alpha: 0.8 });
    hline(g, L, R, Y(0), C.axis);
    for (const t of [-0.25, 0, 0.25, 0.5, 0.75]) {
      vline(g, X(t), Y(0), Y(0) + 4, C.axis);
      textAt(g, fmt(t, 2), X(t), Y(0) + 16, { color: C.ink2, size: 10, align: t === -0.25 ? 'left' : t === 0.75 ? 'right' : 'center', font });
    }
    // the push's centre and the best mirror's two moments
    vline(g, X(0), top - 4, Y(0), C.ink2, [1.5, 3]);
    for (const a of fin.best.axes) if (a >= x0 && a <= x1) vline(g, X(a), top + 2, Y(0), C.back, [6, 4], 1);
    // the response and its mirror image
    path(g, pts((n) => norm(fin.u[(((s - n) % M) + M) % M])), { color: C.back, width: 2, dash: [6, 4] });
    path(g, pts((n) => norm(fin.u[n])), { color: C.fwd, width: 2.2 });
    // where each harmonic is symmetric (labels lifted where two would touch)
    const marks = fin.harmonics.map((x) => ({ j: x.j, x: X(x.at), lift: 0 })).sort((a, b) => a.x - b.x);
    marks.forEach((m, i) => {
      if (i > 0 && m.x - marks[i - 1].x < 11) m.lift = marks[i - 1].lift ? 0 : 12;
      vline(g, m.x, top - 6, top + 2, C.ink);
      textAt(g, String(m.j), m.x, top - 9 - m.lift, { color: C.ink, size: 10.5, weight: 600, align: 'center', font });
    });
    textAt(g, 'push', X(0) - 4, Y(0.62), { color: C.ink2, size: 10, align: 'right', font });
    // the best mirror's first moment, named near the floor, where neither curve is
    const a0 = fin.best.axes[0];
    g.font = `400 10px ${font}`;
    const wTxt = g.measureText('best mirror').width;
    if (a0 >= x0 && a0 <= x1) {
      const right = X(a0) + 4 + wTxt <= R;
      textAt(g, 'best mirror', right ? X(a0) + 4 : X(a0) - 4, Y(0.07), { color: C.ink2, size: 10, align: right ? 'left' : 'right', font });
    }
  }

  function theme() { C = colors(node); legendA(); legendB(); drawA(); drawB(); }
  ready = true;
  legendA(); legendB(); sayA(); sayB(); drawA(); drawB();

  return {
    start() { visible = true; if (playing) loopA.start(); },
    stop() { visible = false; loopA.stop(); },
    still() { if (playing) setPlaying(false); },
    theme,
  };
}
