// back.js — why nobody runs the fluid backward: the recording played in reverse, beside the program run in reverse from the same moment.
import { el, readout, button, row } from './ui.js';
import { anatomy } from '../films.js';
import { small } from '../scenes.js';

const FROM = 1.5, TO = 0.2;
export default function mount(node, { reduced }) {
  const scene = small(), pair = node.appendChild(el('div', { class: 'pair' })), sides = ['The recording, played backward', 'The program, run backward'].map((name) => {
    const f = pair.appendChild(el('div', {})), c = el('canvas', { class: 'map', role: 'img', 'aria-label': `${name}: how fast the fluid is, place by place` }); f.append(el('p', { class: 'fig-label' }, name), c); return c;
  });
  const time = row(node), play = button(time, { text: '▶\uFE0E', title: 'Play or pause', onClick: () => { playing = !playing; if (playing && at >= last()) at = 0; show(); wake(); } }); play.classList.add('play');
  const slider = el('input', { type: 'range', min: 0, max: 100, step: 1, value: 0, 'aria-label': 'How far back', class: 'back-range' }); time.append(slider);
  const line = readout(node);
  let data = null, at = 0, playing = !reduced, live = false, id = 0, before = 0, rest = 0;
  const last = () => Math.round((FROM - TO) / data.dt);
  const pics = sides.map((c) => { const g = c.getContext('2d'); return { c, g, img: null }; });
  function show() {
    if (!data) return;
    const i = Math.min(last(), Math.round(at)), { nx, ny, told, run, off, dt, from } = data, C = nx * ny;
    [told, run].forEach((f, k) => {
      const { c, g } = pics[k]; if (c.width !== nx) { c.width = nx; c.height = ny; }
      const img = pics[k].img ||= g.createImageData(nx, ny);
      for (let j = 0; j < ny; j++) for (let x = 0; x < nx; x++) { const v = f[i * C + (ny - 1 - j) * nx + x], p = 4 * (j * nx + x); img.data[p] = Math.min(255, 1.25 * v); img.data[p + 1] = v; img.data[p + 2] = 0.72 * v; img.data[p + 3] = 255; }
      g.putImageData(img, 0, 0);
    });
    const t = (from - i) * dt, e = off[i];
    slider.max = last(); slider.value = i; play.textContent = playing ? '❚❚' : '▶\uFE0E'; play.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    line.say(`Back to ${t.toFixed(1)} s. ${i === 0 ? 'Both begin with the same flow.' : `The run is ${e < 9.95 ? `${Math.round(100 * e)} % off` : `${Math.round(e)} times too strong`}.`}${t < 0.26 ? ' At this moment nothing has been blown yet: the fluid should have come to rest.' : ''}`);
  }
  function tick(now) {
    id = 0; if (!live) return;
    const gap = before ? Math.min(100, now - before) : 16; before = now;
    if (playing && data) { if (at < last()) at = Math.min(last(), at + 0.35 * gap / 1000 / data.dt); else if ((rest += gap) > 2200) { rest = 0; at = 0; } show(); }
    wake();
  }
  const wake = () => { if (live && !id) id = requestAnimationFrame(tick); };
  slider.addEventListener('input', () => { playing = false; at = +slider.value; show(); });
  line.say('Solving…');
  anatomy(scene, Math.round(FROM * scene.N / scene.T), true).then((d) => { data = d; show(); node.dataset.ready = '1'; });
  return { to: (t) => { playing = false; at = Math.round((FROM - t) / data.dt); show(); return data.off[at]; }, start() { live = true; before = 0; wake(); }, stop() { live = false; cancelAnimationFrame(id); id = 0; }, still() { playing = false; show(); } };
}
