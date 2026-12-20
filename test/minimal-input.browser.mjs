// After building Minimal Slow, run node test/minimal-input.browser.mjs --probe
import assert from 'node:assert/strict';
import { charts } from '../minimal/charts.js';
import { pick } from '../tools/lib/devices.mjs';
import { loadPlaywright, resolveChromeBin } from '../tools/lib/playwright.mjs';
import { clock } from './minimal-clock.mjs';

function exercise({ sig, chart }) {
  const canvas = document.querySelector('canvas'), rect = canvas.getBoundingClientRect();
  const check = (ok, label) => { if (!ok) throw Error([sig,chart,label].join(' ')); };
  const camera = () => new URLSearchParams(minimal.link().slice(1)).get('camera').split('_');
  const matrix = () => camera().slice(3,12).join();
  const position = chart === 'peirce' ? () => camera().slice(1,3).join() : matrix;
  function send(type, pointerId, x = 0, y = 0, pointerType = 'touch') {
    const event = new PointerEvent('pointer' + type, {
      pointerId, pointerType, isPrimary:pointerId !== 2, bubbles:true, cancelable:true,
      clientX:rect.left + rect.width/2 + x, clientY:rect.top + rect.height/2 + y,
      button:type === 'move' ? -1 : 0, buttons:type === 'up' ? 0 : 1,
    });
    Object.defineProperty(event, 'timeStamp', { value:performance.now() });
    canvas.dispatchEvent(event);
  }
  minimal.change({ sig, chart, print:'clocks', paused:true, playing:false, shutter:0 });
  const start = draw(2);
  check(start.view.chart === chart, 'wrong chart');
  function catchRun(label) {
    send('down', 3);
    draw();
    const stopped = minimal.link();
    send('up', 3);
    const frame = draw(6);
    check(!frame.step && minimal.link() === stopped, label + ' did not settle on contact');
    check(frame.view.paused && frame.time === start.time, label + ' changed the paused clock');
  }
  for (const kind of ['touch', 'pen']) {
    send('down', 1, -30, 0, kind);
    for (let x = -20; x <= 30; x += 10) { draw(); send('move', 1, x, 0, kind); }
    send('up', 1, 30, 0, kind);
    draw(5);
    const moving = position();
    check(draw(5).step > 1 && position() !== moving, kind + ' lost momentum after lift');
    catchRun(kind);
  }

  // Optical zoom leaves the matrix alone. The band must stay level.
  const turns = chart !== 'band';
  const before = matrix();
  for (let i = 0; i <= 5; i++) {
    const type = i ? 'move' : 'down', x = 60 + 3*i, y = 4*i;
    send(type, 1, -x, -y);
    send(type, 2, x, y);
    draw();
  }
  const held = matrix(), zoom = minimal.frame().view.zoom;
  check(zoom > start.view.zoom * 1.2 && (held !== before) === turns, 'pinch or turn mismatch');
  send('up', 2, 75, 20);
  draw();
  send('up', 1, -75, -20);
  check(draw(5).view.zoom > zoom && (matrix() !== held) === turns, 'pinch or turn mismatch at lift');
  catchRun('pair');

  // The finger arrives before the pen leaves. It takes over in place,
  // without inheriting a throw, pinch or any jump between the contacts.
  const fixed = minimal.frame().view.zoom;
  send('down', 5, -45, 0, 'pen');
  draw();
  send('move', 5, -28, 0, 'pen');
  check(draw().step > 0, 'fresh pen drag stalled');
  send('down', 4, 28);
  send('up', 5, -28, 0, 'pen');
  draw();
  const caught = position();
  check(!draw(2).step && position() === caught, 'pen lift moved resting finger');
  send('move', 4, 46);
  check(draw(8).view.zoom === fixed && position() !== caught, 'finger inherited the pinch or stalled');
  send('up', 4, 46);
  check(!draw(20).step && minimal.frame().view.paused, 'stationary lift kept moving');
}

if (process.argv.includes('--probe')) {
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({ executablePath:resolveChromeBin(), headless:true,
    args:['--enable-webgl','--ignore-gpu-blocklist','--use-angle=metal'] });
  try {
    const page = await browser.newPage({ viewport:pick('pixel-10')[0].viewport, hasTouch:true, offline:true });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(clock);
    await page.goto(new URL('../docs/orbiflow-minimal-slow/index.html#k=*642&print=clocks&paused=1',import.meta.url).href);
    const count = await page.locator('#dock h1 small').innerText();
    assert.match(count, /[0-9]+k lines$/);
    assert.ok((await page.title()).endsWith(count.trim()));
    const surfaces = { H:'*642', E:'o', S:'*532' };
    for (const { kind, id } of charts) await page.evaluate(exercise,{ sig:surfaces[kind], chart:id });
    assert.deepEqual(errors,[]);
    console.log('Minimal paused input OK on', charts.length, 'charts. Pen, finger, pinch, turn, catch and handoff.');
  } finally { await browser.close(); }
}
