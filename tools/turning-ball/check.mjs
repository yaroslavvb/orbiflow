// node tools/turning-ball/check.mjs [--engine=webkit,chromium] [--device=all]
// Local, headless, at the device profiles in tools/lib/devices.mjs. The clock
// below checks exposure and pacing logic, never the device's actual frame rate.
import assert from 'node:assert/strict';
import { loadPlaywright, resolveChromeBin } from '../lib/playwright.mjs';
import { pick, contextOf } from '../lib/devices.mjs';

const pageURL = new URL('../../docs/turning-ball.html', import.meta.url);
const option = (key, def) => process.argv.find(v => v.startsWith('--' + key + '='))?.split('=')[1] || def;
const engines = option('engine', 'webkit,chromium').split(',');
const devices = pick(option('device', 'all'));

// Only take over the frame clock. Read real WebGL output synchronously after
// each draw, before the browser clears the back buffer for the next update.
function clock() {
  let time = 1000, queue = [];
  window.requestAnimationFrame = fn => queue.push(fn);
  window.pending = () => queue.length;
  window.step = (ms = 1000 / 60) => {
    const batch = queue;
    queue = [];
    time += ms;
    for (const fn of batch) fn(time);
    return batch.length;
  };
  window.picture = () => {
    if (!step()) throw Error('No scheduled frame');
    const gl = document.getElementById('ball').getContext('webgl2');
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const side = Math.min(512, Math.floor(Math.min(w, h) * 0.6));
    const pixels = new Uint8Array(side * side * 4);
    gl.readPixels((w - side) >> 1, (h - side) >> 1, side, side, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    if (gl.getError() || !pixels[3]) throw Error('No rendered sphere');
    return pixels;
  };
  window.difference = (a, b) => {
    let sum = 0;
    for (let i = 0; i < a.length; i++) if (i % 4 !== 3) sum += Math.abs(a[i] - b[i]);
    return sum * 4 / (3 * a.length);
  };
}

function shutterTest() {
  const el = id => document.getElementById(id);
  const check = (ok, reason) => { if (!ok) throw Error(reason); };
  function set(id, value) {
    el(id).value = value;
    el(id).dispatchEvent(new Event('input'));
  }
  function shot(speed, samples = 0, shutter = 100) {
    el('reset').click();
    set('speed', speed);
    set('shutter', shutter);
    if (samples) set('samples', samples);
    else el('blur').click();
    el('play').click();
    const moving = picture();
    el('play').click();
    const stopped = picture();
    check(!pending() && el('meter').textContent === 'Still', 'Pause should go quiet');
    return { moving, stopped };
  }
  // After a single frame at 720 degrees/s the object has turned 12 degrees.
  // A one-sample shutter sees 6 degrees. Two samples see 3 and 9. Produce
  // those angles independently with sharp frames at 360, 180 and 540 deg/s.
  const exact = shot(720), one = shot(720, 1), two = shot(720, 2), fine = shot(720, 32);
  const early = shot(180).moving, late = shot(540).moving;
  const half = shot(720, 1, 50);
  const same = (a, b, label) => {
    const error = difference(a, b);
    check(error < 0.1, label + ' mean channel error ' + error);
  };
  same(exact.moving, exact.stopped, 'off');
  for (const s of [one, two, fine, half]) same(exact.moving, s.stopped, 'same pose when held');
  same(one.moving, shot(360).moving, 'mid-exposure');
  same(half.moving, late, 'half shutter');
  // The output is sRGB. Average in linear light with the same stationary
  // illumination, allowing rounding and clipped highlights in the reference.
  const rgb = Array.from({ length: 256 }, (_, i) => i < 11 ? i / (255 * 12.92) : ((i / 255 + .055) / 1.055) ** 2.4);
  const expected = early.map((v, i) => {
    const l = (rgb[v] + rgb[late[i]]) / 2;
    return Math.round(255 * (l <= .0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - .055));
  });
  const error = difference(two.moving, expected);
  check(error < 1.5, 'two-sample linear mean error ' + error);
  const change = difference(fine.moving, exact.moving);
  check(change > 3 && difference(fine.moving, two.moving) > 1, 'sampling did not change the picture');
  // A 120 Hz supply should yield 60 Hz draws. Travel is in CSS pixels,
  // independent of DPR. Verify the slow and fast end of the speed range.
  const rect = el('ball').getBoundingClientRect();
  for (const speed of [15, 720]) {
    el('reset').click();
    set('speed', speed);
    set('samples', 2);
    el('play').click();
    for (let i = 0; i < 32; i++) step(1000 / 120);
    const meter = el('meter').textContent;
    const travel = speed * Math.PI / (180 * 60) * .465 * Math.min(rect.width, rect.height);
    check(meter.startsWith('60 fps') && Math.abs(parseFloat(meter.split('·')[1]) - travel) < .06, 'travel at ' + speed + ': ' + meter);
    el('blur').click();
    for (let i = 0; i < 14; i++) step();
    check(el('meter').textContent.endsWith('0.0 px'), 'zero exposure still reports travel');
  }
  el('reset').click();
  step();
  return { meanError: error.toFixed(2), change: change.toFixed(1) };
}

function pointerTest() {
  const canvas = document.getElementById('ball'), reset = document.getElementById('reset');
  const rect = canvas.getBoundingClientRect(), x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
  const check = (ok, reason) => { if (!ok) throw Error(reason); };
  // A synthetic pointer has no native capture slot. Only these events stub
  // capture. The real Playwright mouse crosses the canvas boundary separately.
  const capture = canvas.setPointerCapture;
  canvas.setPointerCapture = () => {};
  function send(type, id, kind, dx, dy, t) {
    const event = new PointerEvent('pointer' + type, {
      bubbles: true, pointerId: id, pointerType: kind, button: type === 'move' ? -1 : 0,
      clientX: x + dx, clientY: y + dy, buttons: type === 'up' ? 0 : 1,
    });
    Object.defineProperty(event, 'timeStamp', { value: t });
    canvas.dispatchEvent(event);
  }
  function diameter() {
    const gl = canvas.getContext('webgl2'), w = gl.drawingBufferWidth;
    const row = new Uint8Array(4 * w);
    gl.readPixels(0, gl.drawingBufferHeight >> 1, w, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);
    let n = 0;
    for (let i = 3; i < row.length; i += 4) if (row[i] > 127) n++;
    return n;
  }
  try {
    for (const kind of ['touch', 'pen']) {
      reset.click();
      const home = picture();
      send('down', 4, kind, 0, 0, 10);
      for (let i = 1; i <= 4; i++) send('move', 4, kind, 12 * i, 4 * i, 10 + i * 10);
      const drag = picture(), held = picture();
      check(!pending() && difference(drag, held) > 1 && difference(home, held) > 2, kind + ' held');
      send('up', 4, kind, 48, 16, 51);
      const first = picture(), next = picture();
      check(difference(first, next) > .5 && pending(), kind + ' release must coast');
      send('down', 5, kind, 0, 0, 90);
      send('cancel', 5, kind, 0, 0, 92);
      step();
      check(!pending(), kind + ' catch');
    }
    reset.click();
    const home = picture(), size = diameter();
    send('down', 1, 'touch', -60, 0, 20);
    send('down', 2, 'touch', 60, 0, 20);
    // Roll while keeping both centre and distance fixed, then halve the gap.
    send('move', 1, 'touch', -36, 48, 40);
    send('move', 2, 'touch', 36, -48, 40);
    step();
    const rolled = picture();
    check(difference(home, rolled) > 4 && diameter() === size, 'two-finger turn');
    send('move', 1, 'touch', -18, 24, 50);
    send('move', 2, 'touch', 18, -24, 50);
    step();
    check(Math.abs(diameter() - size / 2) < 2, 'two-finger pinch');
    send('up', 1, 'touch', -18, 24, 60);
    send('up', 2, 'touch', 18, -24, 61);
    step();
    check(!pending(), 'second finger must not launch a fling');
  } finally { canvas.setPointerCapture = capture; }
}

async function layout(page) {
  await page.waitForFunction(() => {
    const el = document.getElementById('ball');
    if (!el || !document.getElementById('error').hidden) throw Error('No WebGL 2');
    const rect = el.getBoundingClientRect(), ratio = Math.min(devicePixelRatio, 2);
    return Math.abs(el.width - rect.width * ratio) <= 1 && Math.abs(el.height - rect.height * ratio) <= 1;
  }, null, { polling: 25, timeout: 4000 });
  await page.evaluate(() => {
    const root = document.documentElement;
    if (root.scrollWidth > innerWidth + 1 || root.scrollHeight > innerHeight + 1) throw Error('Overflow');
    const controls = [...document.querySelectorAll('button, input')];
    for (const el of controls) {
      const r = el.getBoundingClientRect();
      if (el.disabled || r.width < 44 || r.height < 44 || r.x < 0 || r.y < 0 || r.right > innerWidth || r.bottom > innerHeight ||
          !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) throw Error('Unreachable ' + el.id);
    }
    if (controls.length !== 6) throw Error('Missing controls');
    const ball = document.querySelector('canvas').getBoundingClientRect();
    if (Math.min(ball.width, ball.height) < 0.6 * Math.min(innerWidth, innerHeight)) throw Error('Tiny ball');
    if (pending()) picture();
  });
}

async function actions(page, touch) {
  const button = id => page.locator('#' + id);
  const press = async id => touch ? button(id).tap() : button(id).click();
  await press('play');
  assert.equal(await button('play').textContent(), 'Pause');
  await page.evaluate(() => step());
  await press('play');
  assert.equal(await button('play').textContent(), 'Play');
  await press('blur');
  assert.equal(await button('blur').getAttribute('aria-pressed'), 'false');
  await button('samples').press('End');
  await button('speed').press('Home');
  await button('shutter').press('ArrowLeft');
  assert.equal(await button('blur').getAttribute('aria-pressed'), 'true');
  await press('blur');
  await page.reload();
  await layout(page);
  const values = await page.evaluate(() => [...document.querySelectorAll('input')].map(el => el.getAttribute('aria-valuetext')));
  assert.deepEqual(values, ['95%', '32', '15°/s']);
  assert.equal(await button('blur').getAttribute('aria-pressed'), 'false');
  await press('reset');
  await button('ball').focus();
  await page.keyboard.down('Space');
  await page.keyboard.down('Space');
  await page.keyboard.up('Space');
  assert.equal(await button('play').textContent(), 'Pause');
  await page.keyboard.press('Escape');
  assert.equal(await button('play').textContent(), 'Play');
  await page.evaluate(() => { window.homeShot = picture(); });
  await page.keyboard.press('ArrowRight');
  assert.ok(await page.evaluate(() => { step(); window.turned = picture(); return difference(homeShot, turned) > 2 && !pending(); }));
  const { x, y, width, height } = await button('ball').boundingBox();
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width / 2 + 32, y - 3, { steps: 4 });
  assert.ok(await page.evaluate(() => difference(turned, picture()) > 2));
  await page.mouse.up();
  await press('reset');
  await page.evaluate(() => step());
  await page.mouse.move(x + width / 2, y + height / 2);
  if (touch) await button('ball').dispatchEvent('wheel', { deltaX: 40, deltaY: 80 });
  else await page.mouse.wheel(40, 80);
  await page.waitForFunction(() => pending(), null, { polling: 15, timeout: 2000 });
  assert.ok(await page.evaluate(() => difference(homeShot, picture()) > 2));
  await press('reset');
  assert.ok(await page.evaluate(() => difference(homeShot, picture()) < .1));
}

const pw = await loadPlaywright();
let total = 0;
for (const engine of engines) {
  const browser = await pw[engine].launch({ headless: true, ...(engine === 'chromium'
    ? { executablePath: resolveChromeBin(), args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] } : {}) });
  try {
    for (const device of devices) for (const theme of ['dark', 'light']) {
      const page = await browser.newPage(contextOf(device, { colorScheme: theme }));
      const errors = [];
      page.on('pageerror', err => errors.push(err.message));
      page.on('request', req => { if (!req.url().startsWith('file:')) errors.push('Network request ' + req.url()); });
      try {
        await page.addInitScript(clock);
        await page.goto(pageURL.href);
        await layout(page);
        assert.equal(await page.evaluate(() => getComputedStyle(document.body).colorScheme), theme);
        let report = '';
        if (theme === 'dark') {
          await actions(page, device.touch);
          await page.evaluate(pointerTest);
          const { meanError, change } = await page.evaluate(shutterTest);
          report = '2-sample mean error ' + meanError + ', 32-sample change ' + change;
        } else if (device.viewport.width < 600) {
          const { width, height } = device.viewport;
          await page.setViewportSize({ width: height, height: width });
          await layout(page);
        }
        assert.deepEqual(errors, []);
        console.log(engine, device.id, theme, report);
        total++;
      } catch (e) {
        console.error(engine, device.id, theme, errors);
        throw e;
      } finally { await page.close(); }
    }
  } finally { await browser.close(); }
}
console.log(total, 'profile/theme checks passed');
