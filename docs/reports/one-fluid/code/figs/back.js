// back.js — why nobody runs the fluid backward: the recording played in reverse, beside the program run in reverse from the same moment.
import { el, chips, readout, button, row } from './ui.js';
import { backward } from '../films.js';
import { thick } from '../scenes.js';

const FROM = 1.5, TO = 0.2, S = 6; // (from when back to when, in seconds; and how many pixels of the canvas there are to a cell)
export default function mount(node, { reduced }) {
  const scene = thick(), pair = node.appendChild(el('div', { class: 'pair' })), pics = ['The recording, played backward', 'The program, run backward'].map((name) => {
    const c = el('canvas', { class: 'map', role: 'img', 'aria-label': `${name}: how fast the fluid is, place by place` }); pair.append(el('div', {}, el('p', { class: 'fig-label' }, name), c));
    c.addEventListener('contextrestored', () => show());
    return { c, g: c.getContext('2d'), cells: el('canvas'), img: null };
  });
  const time = row(node), play = button(time, { title: 'Play or pause', onClick: () => { playing = !playing; if (playing && data && at >= last()) at = 0; show(); wake(); } }); play.classList.add('play');
  const slider = time.appendChild(el('input', { type: 'range', min: 0, max: 100, step: 1, value: 0, 'aria-label': 'How far back', class: 'back-range' }));
  chips(time, { label: 'Viscosity and friction', value: 'with', items: [{ value: 'with', text: 'With them' }, { value: 'bare', text: 'Without them' }], onChange: load });
  const line = readout(node);
  let data = null, wanted = '', at = 0, playing = !reduced, live = false, id = 0, before = 0, rest = 0;
  const last = () => Math.round((FROM - TO) / data.dt);
  function show() {
    play.textContent = playing ? '❚❚' : '▶\uFE0E'; play.setAttribute('aria-label', playing ? 'Pause' : 'Play'); line.node.setAttribute('aria-live', playing ? 'off' : 'polite');
    if (!data) return;
    const i = Math.min(last(), Math.round(at)), { nx, ny, told, run, off, dt, from } = data, C = nx * ny, jet = scene.jets[0], t = (from - i) * dt, e = off[i];
    [told, run].forEach((f, k) => {
      const one = pics[k], { c, g, cells } = one; if (c.width !== S * nx) { cells.width = nx; cells.height = ny; c.width = S * nx; c.height = S * ny; }
      const img = one.img ||= g.createImageData(nx, ny);
      for (let j = 0; j < ny; j++) for (let x = 0; x < nx; x++) { const v = f[i * C + (ny - 1 - j) * nx + x], p = 4 * (j * nx + x); img.data[p] = Math.min(255, 1.25 * v); img.data[p + 1] = v; img.data[p + 2] = 0.72 * v; img.data[p + 3] = 255; }
      cells.getContext('2d').putImageData(img, 0, 0); g.drawImage(cells, 0, 0, c.width, c.height);
      g.strokeStyle = '#ff8a3c'; g.lineWidth = 4; g.beginPath(); g.arc(S * nx * (0.5 + jet.x / 2), S * (0.5 * ny - jet.y * nx / 2), 4 * S, 0, 7); g.stroke();
    });
    slider.max = last(); slider.value = i;
    line.say(`Back to ${t.toFixed(1)} s. ${i === 0 ? 'Both begin with the same flow.' : `The run is ${e < 1.995 ? `${Math.round(100 * e)} % off` : `${e < 100 ? Math.round(e) : 'more than a hundred'} times as strong as the puff ever was`}.`}${t < 0.26 ? ' At this moment nothing has been blown yet: the fluid should have come to rest.' : ''}`);
  }
  function tick(now) {
    id = 0; if (!live) return;
    const gap = before ? Math.min(100, now - before) : 16; before = now;
    if (playing && data) { if (at < last()) { at = Math.min(last(), at + 0.35 * gap / 1000 / data.dt); show(); } else if ((rest += gap) > 2200) { rest = 0; at = 0; show(); } }
    wake();
  }
  const wake = () => { if (live && playing && !id) id = requestAnimationFrame(tick); };
  slider.addEventListener('input', () => { playing = false; at = +slider.value; show(); });
  /** The run with the two one-way rules, or without them. */
  function load(way) { line.say('Solving…'); wanted = way; backward(scene, Math.round(FROM * scene.N / scene.T), way === 'bare').then((d) => { if (wanted !== way) return; data = d; at = Math.min(at, last()); show(); node.dataset.ready = '1'; }); }
  load('with'); show();
  return { pick: load, to: (t) => { playing = false; at = Math.round((FROM - t) / data.dt); show(); return data.off[at]; }, start() { live = true; before = 0; wake(); }, stop() { live = false; cancelAnimationFrame(id); id = 0; }, still() { playing = false; show(); } };
}
