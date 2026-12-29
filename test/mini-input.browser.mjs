// Pen, finger, pinch, turn, catch and handoff on every chart.
//   node test/mini-input.browser.mjs [page.html]
import assert from 'node:assert/strict';
import { sampleFor, shaped } from '../mini/test/kit.js';
import { probe } from './mini-probe.mjs';

function exercise({ sig, chart, pans, level, up }) {
  const canvas = document.querySelector('canvas'),
    rect = canvas.getBoundingClientRect();
  const check = (ok, label) => {
    if (!ok) throw Error([sig, chart, label].join(' '));
  };
  const said = (key) => new URLSearchParams(mini.link().slice(1)).get(key);
  // A hand turns the ball of a chart that has one, and leaves the matrix.
  const matrix = () => said('ball') ?? said('camera').split('_').slice(3, 12).join();
  const position = pans ? () => said('camera').split('_').slice(1, 3).join() : matrix;
  function send(type, pointerId, x = 0, y = 0, pointerType = 'touch', above = up) {
    const event = new PointerEvent('pointer' + type, {
      pointerId,
      pointerType,
      isPrimary: pointerId !== 2,
      bubbles: true,
      cancelable: true,
      clientX: rect.left + rect.width / 2 + x,
      clientY: rect.top + rect.height / 2 - above * mini.frame().pose.radius + y,
      button: type === 'move' ? -1 : 0,
      buttons: type === 'up' ? 0 : 1,
    });
    Object.defineProperty(event, 'timeStamp', { value: performance.now() });
    canvas.dispatchEvent(event);
  }
  mini.change({ sig, chart, print: 'clocks', paused: true, playing: false });
  const start = draw(2);
  check(start.view.chart === chart, 'wrong chart');
  function catchRun(label) {
    send('down', 3);
    draw();
    const stopped = mini.link();
    send('up', 3);
    const frame = draw(6);
    check(!frame.step && mini.link() === stopped, label + ' did not settle on contact');
    check(frame.view.paused && frame.time === start.time, label + ' changed the paused clock');
  }
  for (const kind of ['touch', 'pen']) {
    send('down', 1, -30, 0, kind);
    for (let x = -20; x <= 30; x += 10) {
      draw();
      send('move', 1, x, 0, kind);
    }
    send('up', 1, 30, 0, kind);
    draw(5);
    const moving = position();
    check(draw(5).step > 1 && position() !== moving, kind + ' lost momentum after lift');
    catchRun(kind);
  }

  // Optical zoom leaves the matrix alone. A band and a strip must stay level. A ring turns when it
  // has its middle between the fingers.
  const turns = !level;
  const before = matrix();
  for (let i = 0; i <= 5; i++) {
    const type = i ? 'move' : 'down',
      x = 60 + 3 * i,
      y = 4 * i;
    send(type, 1, -x, -y, 'touch', 0);
    send(type, 2, x, y, 'touch', 0);
    draw();
  }
  const held = matrix(),
    zoom = mini.frame().view.zoom;
  check(zoom > start.view.zoom * 1.2 && (held !== before) === turns, 'pinch or turn mismatch');
  send('up', 2, 75, 20, 'touch', 0);
  draw();
  send('up', 1, -75, -20, 'touch', 0);
  check(draw(5).view.zoom > zoom && (matrix() !== held) === turns, 'pinch or turn mismatch at lift');
  catchRun('pair');

  // The finger arrives before the pen leaves. It takes over in place, without inheriting a
  // throw, pinch or any jump between the contacts. The picture comes to rest a moment after
  // the pen.
  const fixed = mini.frame().view.zoom;
  send('down', 5, -45, 0, 'pen');
  draw();
  send('move', 5, -28, 0, 'pen');
  check(draw().step > 0, 'fresh pen drag stalled');
  send('down', 4, 28);
  send('up', 5, -28, 0, 'pen');
  draw(40);
  const caught = position();
  check(!draw(2).step && position() === caught, 'pen lift moved resting finger');
  send('move', 4, 46);
  check(draw(40).view.zoom === fixed && position() !== caught, 'finger inherited the pinch or stalled');
  const rested = position();
  send('up', 4, 46);
  check(!draw(20).step && position() === rested && mini.frame().view.paused, 'stationary lift kept moving');
}

await probe(async (open) => {
  const page = await open('#k=*642&print=clocks&paused=1', { device: 'pixel-10', hasTouch: true });
  const count = await page.locator('#dock h1 small').innerText();
  assert.match(count, /[0-9]+k lines$/);
  assert.ok((await page.title()).endsWith(count.trim()));
  for (const chart of shaped) {
    const { id, pans, level, along } = chart;
    // Take hold above the middle where a picture goes round that.
    const up = along && !level ? 0.54 : 0;
    await page.evaluate(exercise, { sig: sampleFor(chart), chart: id, pans, level, up });
  }
  console.log(
    'Mini paused input OK on',
    shaped.length,
    'charts. Pen, finger, pinch, turn, catch and handoff.',
  );
});
