// Start here. Join the parts, and draw 60 pictures a second, or 120 in the iPad app.
import { cardIn } from './full.js';
import { meter } from './meter.js';
import { renderer } from './render.js';
import { handover, pacing } from './timing.js';
import { ui } from './ui.js';
import { viewer } from './viewer.js';

const canvas = document.querySelector('canvas');
const pacer = pacing();
const counter = meter(__BUILD__, (picture) => page.report(picture));
// New shaders take a while to build, and that is no skip.
const display = renderer(canvas, counter.rest);
const app = viewer(canvas, display, () => page.sync(''));

// In a wide window a disc stands beside the toolbar, where the full app has it. A view opens by the room that is left.
const wide = matchMedia('(min-width: 640px) and (min-aspect-ratio: 6/5)');
const bare = () => document.querySelector('#dock')?.hidden;
const fit = () => app.eye.resize(wide.matches && !bare() ? cardIn(innerWidth, innerHeight) : 0);
fit();
const complaint = app.open();
const page = ui(app, fit, counter.recount);
page.sync(complaint);
window.addEventListener('hashchange', () => page.sync(app.open()));
function leave(reason) {
  app.save();
  counter.leave(reason);
}
window.addEventListener('pagehide', () => leave('pagehide'));
document.addEventListener('visibilitychange', () => {
  pacer.rest();
  app.hand.stop(true);
  leave('hidden');
});
new ResizeObserver(fit).observe(canvas);
// The system can take the graphics context away with every texture in it, for instance from an
// app in the background. Open the page again at the same view, but not twice in five seconds.
canvas.addEventListener('webglcontextlost', () => {
  app.save();
  setTimeout(() => location.reload(), 5000 - performance.now());
});

const schedule = handover(draw, counter.handed);
let picture;
let spare; // whether the page had time left in the last beat
function tick(now) {
  requestAnimationFrame(tick);
  const beat = pacer.step(now, spare);
  spare = display.poll(beat.refresh) && picture?.cpuMs < 8;
  schedule(now, beat);
}
function draw(now, beat) {
  if (document.hidden) return;
  const start = performance.now();
  picture = app.step(now, beat);
  picture.cpuMs = performance.now() - start;
  counter.drawn(picture);
  page.drawn(picture); // after the meter, whose last pictures would write over the line of a solve
}
requestAnimationFrame(tick);
// For the console and the tests. The frame is the record of viewer/picture.js.
window.mini = { frame: () => picture, episodes: counter.episodes, link: app.link, change: app.change };
