// Start here. Join the parts, and draw 60 pictures a second, or 120 in the iPad app.
import { compute } from './compute.js';
import { meter } from './meter.js';
import { renderer } from './render.js';
import { sampling } from './shutter.js';
import { handover, pacing } from './timing.js';
import { ui } from './ui.js';
import { viewer } from './viewer.js';

const canvas = document.querySelector('canvas');
const run = compute();
const pacer = pacing();
const display = renderer(canvas, run);
let sampler;
const account = meter(__BUILD__, (picture) => {
  sampler.observe(picture);
  page.report(picture);
});
const app = viewer(canvas, display, {
  // New shaders take a while to build, and that is no skip. They can cost more or
  // less, so find the number of instants again.
  rebuilt() {
    account.rest();
    sampler = sampling(run);
  },
  changed: (complaint) => page.sync(complaint),
});

app.open();
const page = ui(app, recount);
const fit = () => app.eye.resize(page.beside());
fit();
app.show();
window.addEventListener('hashchange', () => {
  const complaint = app.open();
  if (complaint) page.error(complaint);
  else app.show();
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
  app.hand.stop();
  app.eye.resize(); // and forget the step before
  account.listen();
  leave('hidden');
});
new ResizeObserver(fit).observe(canvas);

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
  picture = app.step(now, beat, sampler.choose);
  Object.assign(picture, display.draw(picture));
  picture.cpuMs = performance.now() - start;
  picture.watched = account.watched();
  if (!['ambient', 'play'].includes(picture.action)) page.follow();
  page.solving(picture.solved);
  // A picture of a solve has many steps to take. One that is late is no skip.
  if (picture.solved < 1) return account.rest();
  account.drawn(picture);
  app.told();
}
requestAnimationFrame(tick);
// For the console and the tests. The frame is the record of viewer/picture.js.
window.mini = { frame: () => picture, episodes: account.episodes, link: app.link, change: app.change };
