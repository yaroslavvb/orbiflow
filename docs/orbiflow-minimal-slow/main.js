import { star642 } from './geometry.js';
import { sources } from './sources.js';
import { gpu } from './gpu.js';
import { fluid } from './fluid.js';
import { camera, gestures } from './camera.js';
import { display } from './display.js';

const settings = { resolution: 160, dyeSize: 512, iterations: 14, dt: 1 / 60 };

function start(canvas) {
  const scene = star642();
  const device = gpu(canvas);
  const emit = sources(scene);
  const { step, dye } = fluid(device, scene, settings);
  const draw = display(device, scene, dye);
  const eye = camera(canvas, scene);

  // Fixed steps keep the half-cycle delay exact. The camera runs even on pause.
  const { dt } = settings;
  let paused = false, frame = 0;
  let last = performance.now(), pending = 0;
  gestures(canvas, eye, () => { paused = !paused; });

  function tick(now) {
    if (!paused) pending += Math.min(0.05, (now - last) / 1000);
    last = now;
    while (pending >= dt) {
      step(emit(++frame * dt, dt));
      pending -= dt;
    }
    draw(eye.view());
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

try {
  start(document.querySelector('canvas'));
} catch (error) {
  document.querySelector('output').textContent = error.message;
  throw error;
}
