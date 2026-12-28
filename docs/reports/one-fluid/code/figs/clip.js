// clip.js — Orbiflow's own picture of the view, taken apart. One film file holds four pictures above each other, so that they keep step whichever is on show:
// the whole picture, the ink that was blown, the ink that will be caught, and the whole again, flipped and with its frames in the opposite order.
import { el, chips, toggle, readout, row, button } from './ui.js';

const PANELS = 4, SAYS = [
  'Half of the jets blow and half of them catch. Nothing in the picture says which is which.',
  'The ink that came out of the jets that blow. It is carried by the whole wind, all over the strip.',
  'The ink that will go into the jets that catch. It is the blown ink at the mirrored moment, flipped left for right.',
  'The whole picture again, but flipped left for right, and with its frames in the opposite order.',
];
export default function mount(node, { reduced, opts }) {
  const { file = 'media/strip.mp4', poster = 'media/strip.webp', aspect = 0.5, mirrors = [] } = opts;
  const box = node.appendChild(el('div', { class: 'clip', style: { aspectRatio: `${1 / aspect}` } }));
  const film = box.appendChild(el('video', { muted: true, loop: true, playsinline: true, preload: 'none', 'aria-label': 'The Jets of ∗∞∞ in Orbiflow: plumes of ink that leave three jets in each tile, and plumes that gather and go into three others' }));
  film.muted = true; film.style.height = `${100 * PANELS}%`;
  const still = box.appendChild(el('img', { src: poster, alt: '', class: 'clip-still' })), lines = box.appendChild(el('div', { class: 'clip-lines', hidden: true }));
  for (const x of mirrors) lines.append(el('i', { style: { left: `${100 * x}%` } }));
  let playing = !reduced, live = false;
  const keys = row(node), play = button(keys, { title: 'Play or pause', onClick: () => { playing = !playing; go(); } }); play.classList.add('play');
  chips(keys, { label: 'Show', value: 0, items: ['Whole picture', 'Blown ink', 'Caught ink', 'Flipped and run backward'].map((text, value) => ({ text, value })), onChange: pick });
  if (mirrors.length) toggle(row(node), { label: 'Show the mirrors', onChange: (on) => { lines.hidden = !on; } });
  const line = readout(node);
  function pick(k) { film.style.transform = `translateY(${-100 * k / PANELS}%)`; line.say(SAYS[k]); if (!film.src) load(); }
  function load() { film.src = file; film.addEventListener('playing', () => still.remove(), { once: true }); film.addEventListener('error', () => { line.say('The film could not be loaded. The still picture shows the whole view.'); }); }
  function go() {
    play.textContent = playing ? '❚❚' : '▶\uFE0E'; play.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    // (a browser may want a press first, and a film may not load. One that was only stopped before it had begun is no such case)
    if (live && playing) { if (!film.src) load(); film.play().catch((e) => { if (e.name !== 'AbortError') { playing = false; go(); } }); } else film.pause();
  }
  pick0(); go(); node.dataset.ready = '1';
  function pick0() { film.style.transform = 'translateY(0)'; line.say(SAYS[0]); }
  return { pick, film, start() { live = true; go(); }, stop() { live = false; film.pause(); }, still() { playing = false; go(); } };
}
