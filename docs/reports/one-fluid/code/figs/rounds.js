// rounds.js — the solve: round after round the blown half is computed in the wind that it and its last recording make together, until the recording repeats.
import { el, readout, colors, onDensity } from './ui.js';
import { small } from '../scenes.js';
import { stage, clock, timeBar, asker } from '../stage.js';

const SAYS = [
  'Round 1. The recording is empty when the puff leaves, so it goes alone until half time. From then on the first half of this very round is there to be read, and the puff meets its image.',
  'Round 2. Now there is a recording from the start, and the puff feels its image all the way.',
  'Round 3. The puff meets a wind that is closer to its own mirror image.',
];
export default function mount(node, { reduced }) {
  const grid = node.appendChild(el('div', { class: 'rounds-grid' })), left = grid.appendChild(el('div')), box = left.appendChild(el('div', { class: 'stage-box' })), right = grid.appendChild(el('div', { class: 'rounds-side' }));
  const st = stage(box, { label: 'The strip as it is after the chosen round of the solve' }), whole = small(), of = whole.rounds;
  let film = null, round = of, changes = [];
  const c = clock({ T: whole.T, paint: st.draw, reduced, at: 1.5 }), bar = timeBar(left, c, () => film), films = asker(node, box, st, c);
  right.append(el('p', { class: 'fig-label' }, 'How much the recording still changed in each round. Press a round to see the film as it was after it.'));
  const chart = right.appendChild(el('canvas', { class: 'chart', role: 'img' })), g = chart.getContext('2d'), keys = right.appendChild(el('div', { class: 'round-keys', role: 'group', 'aria-label': 'Round' }));
  const buttons = Array.from({ length: of }, (_, i) => keys.appendChild(el('button', { type: 'button', class: 'fig-chip', onclick: () => pick(i + 1) }, String(i + 1))));
  const line = readout(node);
  function draw() {
    const w = chart.clientWidth, h = 210, dpr = Math.min(3, window.devicePixelRatio || 1), W = Math.round(w * dpr), H = Math.round(h * dpr); if (!w) return;
    if (chart.width !== W || chart.height !== H) { chart.width = W; chart.height = H; }
    const C = colors(chart), L = 46, R = 10, T = 12, B = 24, y = (v) => T + (h - T - B) * (2 - Math.log10(Math.max(0.1, 100 * v))) / 3, x = (i) => L + (w - L - R) * (i + 0.5) / of, late = round > of / 2;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h); g.font = `12px ${C.font}`; g.textBaseline = 'middle'; g.textAlign = 'right';
    for (const p of [100, 10, 1, 0.1]) { g.strokeStyle = C.grid; g.lineWidth = 1; g.beginPath(); g.moveTo(L, y(p / 100)); g.lineTo(w - R, y(p / 100)); g.stroke(); g.fillStyle = C.ink2; g.fillText(`${p} %`, L - 6, y(p / 100)); }
    g.strokeStyle = C.blown; g.lineWidth = 2; g.beginPath(); changes.forEach((v, i) => (i ? g.lineTo(x(i), y(v)) : g.moveTo(x(i), y(v)))); g.stroke();
    changes.forEach((v, i) => { const here = i + 1 === round; g.fillStyle = here ? C.ink : C.blown; g.beginPath(); g.arc(x(i), y(v), here ? 7 : 4.5, 0, 7); g.fill(); if (here) { g.textAlign = late ? 'right' : 'left'; g.fillText(`${(100 * v).toFixed(v < 0.01 ? 1 : 0)} %`, x(i) + (late ? -12 : 13), y(v) + (late ? 12 : 0)); } });
    g.fillStyle = C.ink2; g.textAlign = 'center'; for (let i = 0; i < of; i++) g.fillText(String(i + 1), x(i), h - 9);
    chart.setAttribute('aria-label', `Change of the recording by round: ${changes.map((v) => `${(100 * v).toFixed(1)} percent`).join(', ')}`);
  }
  function say() {
    line.say(SAYS[round - 1] || (round === of ? `Round ${round}. The recording repeats: from one round to the next it changes by ${changes[of - 1] ? (100 * changes[of - 1]).toFixed(1) : '…'} %. This is the film that all other figures show.`
      : `Round ${round}. Each answer is smaller than the one before, for friction makes both halves forget how they began.`));
  }
  function pick(r) {
    round = r; buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i + 1 === r))); draw(); say();
    films.ask({ ...whole, rounds: r }, (f) => { film = f; if (f.rounds.length > changes.length) changes = f.rounds; draw(); say(); });
  }
  onDensity(draw); new ResizeObserver(() => requestAnimationFrame(draw)).observe(chart); chart.addEventListener('contextrestored', draw);
  pick(of);
  return { clock: c, pick, start: c.start, stop: c.stop, still: c.still, theme() { bar.theme(); draw(); } };
}
