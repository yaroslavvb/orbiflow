import { star642 } from './geometry.js';
import { sources } from './sources.js';
import { gpu } from './gpu.js';
import { fluid } from './fluid.js';
import { camera } from './camera.js';
import { gestures } from './gestures.js';
import { display } from './display.js';

window.addEventListener('error', event => {
  document.querySelector('output').textContent = event.message;
});

const canvas = document.querySelector('canvas');
const scene = star642();
const device = gpu(canvas);
const shutter = new URLSearchParams(location.search).get('shutter') === '0' ? 0 : 60;
const eye = camera(canvas, scene, shutter);
const emit = sources(scene);
const dt = 1 / 60;
const { step, dye } = fluid(device, scene, { resolution: 160, dyeSize: 512, iterations: 14, dt });
const { refresh, draw } = display(device, scene, dye);

// Fixed steps keep the half-cycle delay exact. The camera runs even on pause.
let paused = false, frame = 0;
let last = performance.now(), pending = 0;
gestures(canvas, eye, () => { paused = !paused; });

function tick(now) {
  const views = eye.exposure();
  if (!paused) pending += Math.min(0.05, (now - last) / 1000);
  last = now;
  const previous = frame;
  while (pending >= dt) {
    step(emit(++frame * dt, dt));
    pending -= dt;
  }
  if (frame !== previous) refresh();
  draw(views);
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
