// check-gl.mjs: is the gas on the graphics chip the gas of gas.js, does it come home, and how fast is it? By hand:
//   node tenet/gas/check-gl.mjs [nodes to the unit, 224] [width over height, 1]
import http from 'node:http';
import { createReadStream, existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPlaywright, resolveChromeBin } from '../../tools/lib/playwright.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)), [fine = 224, aspect = 1] = process.argv.slice(2).map(Number);
const server = http.createServer((q, r) => {
  const { pathname } = new URL(q.url, 'http://x'), file = join(ROOT, pathname), say = (code, type) => r.writeHead(code, { 'content-type': type });
  if (pathname === '/') { say(200, 'text/html'); r.end('<!doctype html><title>gas</title><link rel="icon" href="data:,">'); return; }
  if (!pathname.startsWith('/tenet/') || extname(file) !== '.js' || !existsSync(file)) { say(404, 'text/plain'); r.end(); return; }
  say(200, 'text/javascript'); createReadStream(file).pipe(r);
}).listen(0);

/** All of it happens in the page; what it returns is printed, a line for each. */
async function check({ fine, aspect }) {
  const files = ['gas/gas-gl.js', 'gas/gas.js', 'gas/rule.js', 'stage/model.js'];
  const [{ makeRunner }, { makeTwin }, { lattice, plan }, { PRESETS }] = await Promise.all(files.map((f) => import(`/tenet/${f}`)));
  const gl = document.createElement('canvas').getContext('webgl2'), run = makeRunner(gl), T = 6, said = [];
  const say = (what, result) => said.push(`${what}: ${result}`), nodes = (lat) => lat.W * lat.H;
  const part = (n, lat) => `${((100 * n) / nodes(lat)).toFixed(2)} %`;
  const plans = (jets, lat) => [1, -1].map((dir) => plan(jets, lat, { T, dir })), star = PRESETS.star.jets();
  const go = (n, f, b) => { for (let i = 0; i < n; i++) run.pass(f, b); };
  /** Both gases after a collision, as the twin is. */
  const stand = () => { while (!run.after[0] || !run.after[1]) run.pass(run.after[0] ? 0 : 1, run.after[1] ? 0 : 1); };
  /** At how many nodes the words `from` to `to` of two readings differ. */
  const differ = (a, b, from = 0, to = 4) => {
    let n = 0;
    for (let i = 0; i < a.length; i += 4) for (let k = from; k < to; k++) if (a[i + k] !== b[i + k]) { n++; break; }
    return n;
  };
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  say('chip', gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));

  { // a small lattice, jets at odd angles that blow all the time: 200 steps out and 200 back, looked at every ten
    const lat = { ...lattice([1, 0.8], 40), steps: 400 }, always = { phase: 0, rounds: 1, blow: 3 };
    const jets = [...star, ...PRESETS.crossfire.jets()].map((j, i) => ({ ...j, ...always, angle: j.angle + 0.1 * i, speed: i % 2 ? 0.7 : 1 }));
    const made = plans(jets, lat), twins = made.map((p) => makeTwin(lat, p, T));
    let wrong = 0, looks = 0;
    const look = () => {
      stand();
      const gas = run.read(), twin = new Uint32Array(gas.length);
      twins.forEach((t, g) => t.gas.forEach((v, i) => { twin[4 * (i >> 1) + 2 * g + (i & 1)] = v; }));
      wrong += differ(gas, twin); looks++;
    };
    run.load(lat, made, T);
    for (let i = 1; i <= 200; i++) { go(1, 1, 1); for (const t of twins) t.step(); if (i % 10 === 0) look(); }
    for (let i = 1; i <= 200; i++) { go(i % 10 === 1 ? 2 : 1, -1, -1); for (const t of twins) t.unstep(); if (i % 10 === 0) look(); }
    say(`chip and processor, ${lat.W} x ${lat.H}, 200 steps out and back, ${jets.length} jets`, `${wrong} nodes differ in ${looks} looks`);
  }

  const lat = lattice([aspect, 1], fine), size = `${lat.W} x ${lat.H}`;
  run.load(lat, plans(star, lat), T);
  const rest = run.read();
  go(lat.steps, 1, 1);
  const end = differ(run.read(), rest);
  go(lat.steps + 1, -1, -1); stand();
  const back = differ(run.read(), rest);
  say(`a film of ${lat.steps} steps out and back, ${size}`, `${back} of ${nodes(lat)} nodes differ (at the film's end ${part(end, lat)} did)`);

  // one particle taken out of each gas at the film's half, on the way home
  go(lat.steps, 1, 1); go(lat.steps / 2 + 1, -1, -1);
  const x = lat.W >> 1, y = lat.H >> 1, node = run.read(x, y, 1, 1);
  for (const g of [0, 2]) {
    let k = 0;
    while (k < 7 && !(node[g] >>> (4 * k) & 15)) k++;
    node[g] ^= (node[g] >>> (4 * k) & 15 || 1) << (4 * k);
  }
  run.write(x, y, node);
  go(lat.steps / 2, -1, -1); stand();
  const lost = run.read();
  const shares = [0, 2].map((k) => part(differ(lost, rest, k, k + 2), lat));
  say('one particle changed in each at the half', `${shares.join(' and ')} of the nodes differ at the end`);

  const wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA_INTEGER, gl.UNSIGNED_INT, new Uint32Array(4));
  const ways = { 'both forward': [1, 1], 'one forward, one back': [1, -1] };
  for (const f of [fine, fine / 2]) for (const [name, way] of Object.entries(ways)) {
    const l = lattice([aspect, 1], f), n = Math.round(Math.min(l.steps, 1600) / 8), times = [];
    run.load(l, plans(star, l), T); go(20, 1, 1); wait();
    for (let i = 0; i < 8; i++) { const t = performance.now(); go(n, ...way); wait(); times.push((performance.now() - t) / n); }
    const ms = Math.min(...times), rate = (2 * nodes(l)) / ms / 1e6, need = (ms * l.steps) / 60 / T;
    say(`speed, ${l.W} x ${l.H}, ${name}`,
      `${ms.toFixed(3)} ms a step, ${rate.toFixed(2)} thousand million nodes a second; the film needs ${need.toFixed(1)} ms of each sixtieth`);
  }
  say('errors of the chip', gl.getError());
  return said;
}

const { chromium } = await loadPlaywright(), args = ['--use-angle=metal', '--enable-gpu'];
const browser = await chromium.launch({ executablePath: resolveChromeBin(), headless: true, args });
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('error', e.message)); page.on('console', (m) => m.type() === 'error' && console.log(m.text()));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  for (const line of await page.evaluate(check, { fine, aspect })) console.log(line);
} finally { await browser.close(); server.close(); }
