// Start here. Join the parts, and draw 60 pictures a second, or 120 in the iPad app.
import { compute } from './compute.js';
import { landing } from './landing.js';
import { meter } from './meter.js';
import { renderer } from './render.js';
import { handover, pacing } from './timing.js';
import { ui } from './ui.js';
import { viewer } from './viewer.js';

const canvas = document.querySelector('canvas');
const run = compute();
const pacer = pacing();
const account = meter(__BUILD__, (picture) => page.report(picture));
// New shaders take a while to build, and that is no skip.
const display = renderer(canvas, run, account.rest);
const app = viewer(canvas, display, (complaint) => page.sync(complaint));

// The page brings the flow of its landing along. Without it that is solved, like any other view.
const flow = document.querySelector('#flow');
if (!flow.complete) await new Promise((done) => (flow.onload = flow.onerror = done));
if (flow.naturalWidth) landing.flow = flow;

app.open();
const page = ui(app, recount);
page.fit();
app.show();
window.addEventListener('hashchange', () => {
  app.open();
  app.show();
});
function leave(reason) {
  app.save();
  account.close(reason);
}
// Count the skips from zero, in an episode of its own.
function recount() {
  leave('reset');
  account.clear();
}
window.addEventListener('pagehide', () => leave('pagehide'));
document.addEventListener('visibilitychange', () => {
  pacer.rest();
  app.hand.stop(true);
  app.eye.resize(); // and forget the step before
  account.listen();
  leave('hidden');
});
new ResizeObserver(page.fit).observe(canvas);
// The system can take the graphics context away with every texture in it, for instance from an
// app in the background. Open the page again at the same view, but not over and over.
canvas.addEventListener('webglcontextlost', () => {
  app.save();
  if (performance.now() > 5000) location.reload();
});

const schedule = handover(draw, account.handed);
let picture;
function tick(now) {
  requestAnimationFrame(tick);
  const beat = pacer.step(now);
  display.poll(beat.refresh);
  schedule(now, beat);
}
function draw(now, beat) {
  if (document.hidden) return;
  const start = performance.now();
  picture = app.step(now, beat);
  Object.assign(picture, display.draw(picture));
  picture.cpuMs = performance.now() - start;
  picture.watched = account.watched();
  if (!['ambient', 'play'].includes(picture.action)) page.moved();
  page.solving(picture.solved);
  // A picture of a solve has many steps to take. One that is late is no skip.
  if (picture.solved < 1) return account.rest();
  account.drawn(picture);
  app.told();
}
requestAnimationFrame(tick);
// For the console and the tests. The frame is the record of viewer/picture.js.
window.mini = { frame: () => picture, episodes: account.episodes, link: app.link, change: app.change };
