import { star642 } from './geometry.js';
import { sources } from './sources.js';
import { gpu } from './gpu.js';
import { fluid } from './fluid.js';
import { camera } from './camera.js';
import { display } from './display.js';

const settings = { resolution: 160, dyeSize: 512, iterations: 14, dt: 1 / 60 };

function start(canvas) {
  const scene = star642();
  const emit = sources(scene);
  const device = gpu(canvas);
  const simulation = fluid(device, scene, settings);
  const view = camera(canvas, scene);
  const draw = display(device, canvas, scene, simulation.dye);

  let paused = false;
  let frame = 0;
  let last = performance.now();
  let pending = 0;
  const { dt } = settings;

  window.addEventListener('keydown', event => {
    if (event.code !== 'Space' || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    paused = !paused;
  });

  // The flow owns a fixed clock. The camera is free to move while it is stopped.
  function tick(now) {
    if (!paused) pending += Math.min(0.05, (now - last) / 1000);
    last = now;
    while (pending >= dt) {
      frame++;
      simulation.step(emit(frame * dt, dt));
      pending -= dt;
    }
    draw(view());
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
