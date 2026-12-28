// rounds.js — the solve: round after round the blown half is computed in the wind that it and its last recording make together, until the recording repeats.
import { el, readout, colors, onDensity } from './ui.js';
import { filmFor } from '../films.js';
import { small } from '../scenes.js';
import { stage, clock, timeBar, solving } from '../stage.js';

const SAYS = [
  'Round 1. The recording is empty when the puff leaves, so it goes alone until half time. From then on the first half of this very round is there to be read, and the puff meets its image.',
  'Round 2. Now there is a recording from the start, and the puff feels its image all the way.',
  'Round 3. The puff meets a wind that is closer to its own mirror image.',
];
export default function mount(node, { reduced }) {
  const grid = node.appendChild(el('div', { class: 'rounds-grid' })), left = grid.appendChild(el('div', {})), box = left.appendChild(el('div', { class: 'stage-box' })), right = grid.appendChild(el('div', { class: 'rounds-side' }));
  const st = stage(box, { label: 'The strip as it is after the chosen round of the solve' }), whole = small(), of = whole.rounds;
  let film = null, round = of, wait = null, changes = [];
  const c = clock({ T: whole.T, paint: (t) => st.draw(t), reduced, at: 1.5 });
  const bar = timeBar(left, c, { film: () => film });
  right.append(el('p', { class: 'fig-label' }, 'How much the recording still changed in each round. Press a round to see the film as it was after it.'));
  const chart = right.appendChild(el('canvas', { class: 'chart', role: 'img' })), g = chart.getContext('2d'), keys = right.appendChild(el('div', { class: 'round-keys', role: 'group', 'aria-label': 'Round' }));
  const buttons = Array.from({ length: of }, (_, i) => { const b = el('button', { type: 'button', class: 'fig-chip', onclick: () => pick(i + 1) }, String(i + 1)); keys.append(b); return b; });
  const line = readout(node); chart.addEventListener('contextrestored', () => draw());
  function draw() {
    const w = chart.clientWidth, h = 210, dpr = Math.min(3, window.devicePixelRatio || 1); if (!w) return;
    if (chart.width !== Math.round(w * dpr) || chart.height !== Math.round(h * dpr)) { chart.width = Math.round(w * dpr); chart.height = Math.round(h * dpr); }
    const C = colors(chart), L = 46, R = 10, T = 12, B = 24, y = (v) => T + (h - T - B) * (2 - Math.log10(Math.max(0.1, 100 * v))) / 3, x = (i) => L + (w - L - R) * (i + 0.5) / of;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h); g.font = `12px ${C.font}`; g.textBaseline = 'middle';
    for (const p of [100, 10, 1, 0.1]) { g.strokeStyle = C.grid; g.lineWidth = 1; g.beginPath(); g.moveTo(L, y(p / 100)); g.lineTo(w - R, y(p / 100)); g.stroke(); g.fillStyle = C.ink2; g.textAlign = 'right'; g.fillText(`${p} %`, L - 6, y(p / 100)); }
    const col = getComputedStyle(chart).getPropertyValue('--blown').trim();
    g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); changes.forEach((v, i) => (i ? g.lineTo(x(i), y(v)) : g.moveTo(x(i), y(v)))); g.stroke();
    changes.forEach((v, i) => { g.fillStyle = i + 1 === round ? C.ink : col; g.beginPath(); g.arc(x(i), y(v), i + 1 === round ? 7 : 4.5, 0, 7); g.fill(); if (i + 1 === round) { g.fillStyle = C.ink; g.textAlign = i + 1 > of / 2 ? 'right' : 'left'; g.fillText(`${(100 * v).toFixed(v < 0.01 ? 1 : 0)} %`, x(i) + (i + 1 > of / 2 ? -12 : 13), y(v) + (i + 1 > of / 2 ? 12 : 0)); } });
    for (let i = 0; i < of; i++) { g.fillStyle = C.ink2; g.textAlign = 'center'; g.fillText(String(i + 1), x(i), h - 9); }
    chart.setAttribute('aria-label', `Change of the recording by round: ${changes.map((v) => `${(100 * v).toFixed(1)} percent`).join(', ')}`);
  }
  function pick(r) {
    round = r; buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i + 1 === r))); draw();
    const tell = () => line.say(SAYS[r - 1] || (r === of ? `Round ${r}. The recording repeats: from one round to the next it changes by ${changes[r - 1] ? (100 * changes[r - 1]).toFixed(1) : '…'} %. This is the film that all other figures show.` : `Round ${r}. Each answer is smaller than the one before, for friction makes both halves forget how they began.`));
    tell();
    wait?.done(); wait = solving(box);
    filmFor({ ...whole, rounds: r }, { hear: wait.hear, first: true }).then((f) => { if (round !== r) return; film = f; if (f.rounds.length > changes.length) changes = f.rounds; wait?.done(); wait = null; st.show(f); c.again(); draw(); tell(); if (r === of) node.dataset.ready = '1'; });
  }
  onDensity(draw); new ResizeObserver(() => requestAnimationFrame(draw)).observe(chart);
  pick(of);
  return { clock: c, pick, start: () => c.start(), stop: () => c.stop(), still: () => c.still(), theme() { bar.theme(); draw(); } };
}
