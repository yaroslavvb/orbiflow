// The page's own address says along which copy of its line Play goes, where a page opened there would take another (src/play-controller.js, pathTold): the whole built page in Node (tools/lib/page-twin/), so that what writes the word and what reads it are the page's own.
//
// QUEUE.md, item 72, until Wed 30 Dec 2026: after a drag a reload or the browser's Back took the nearest. The class, every kind of surface, way and hand, without a page: test/play-hand-way.test.js. Here what the page adds: a hand that it hears itself, the address that it writes once that rests, the camera past
// 16 times, whose frame is another than the address's, how a surface is opened, and what stands in the bar of the browser and when. DESIGN_PRINCIPLES.md, 5: a link reopens what he saw.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { playApart } from '../tools/lib/page-twin/thread.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let dir = '';
/** The page of this tree, built for this file; or one that is there already (PAGE), to see these fail on a build of before. */
function builtPage() {
  if (process.env.PAGE) return process.env.PAGE;
  if (dir) return path.join(dir, 'index.html');
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'play-way-link-'));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(build.status, 0, build.stderr);
  return path.join(dir, 'index.html');
}
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

/** Its address, and what Play goes along: a line of the hyperbolic plane by its frame in the picture, a slide of a plane by its way. */
const SAYS = `const q = o.play(); return JSON.stringify({ address: String(o.state().address).replace(/^#/, ''), on: !!q, len: q?.len ?? null, F: q?.F ?? null, t: q?.t ?? null, zoom: o.state().zoom });`;
const rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' })), run = (js) => ({ act: 'run', js: `${js}; return '';` }), says = { act: 'run', js: SAYS };
/** A mouse drags by dx, dy (parts of the pane), and holds still before it lifts: so nothing is thrown. */
const drag = (dx, dy, x = 0.45, y = 0.48) => [{ act: 'down', x, y, type: 'mouse' }, ...Array.from({ length: 12 }, (_, k) => ({ act: 'move', x: x + (dx * (k + 1)) / 12, y: y + (dy * (k + 1)) / 12, type: 'mouse' })), ...rest(14), { act: 'up', x: x + dx, y: y + dy, type: 'mouse' }];
async function walk(address, ...steps) {
  const { lines, fell } = await playApart({ file: builtPage(), walk: { id: 'a link', device: 'laptop', address: `#${address}`, theme: 'dark', brief: true, steps: [...rest(50), ...steps.flat(Infinity)] } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], `${address}: the page runs without an error`);
  return lines.filter((l) => l.startsWith('  gives "{')).map((l) => JSON.parse(JSON.parse(l.slice(8))));
}
/** Shift is held, and the wheel turns the picture. */
const turn = [{ act: 'holdkey', key: 'Shift' }, ...Array.from({ length: 6 }, () => ({ act: 'wheel', x: 0.5, y: 0.5, dx: 0, dy: 120, notch: true, shift: true })), ...rest(40), { act: 'letkey', key: 'Shift' }];
const word = (s, name) => new URLSearchParams(s.address ?? s).get(name), normal = ({ F }) => [F[1], F[4], F[7]];

test('a hand drags the picture under Play, and the address that the page writes then opens a page where Play goes along that very line: the page\'s own, a dot and a mirror, on the disc, past 16 times and on a wallpaper that is turned', async () => {
  let told = 0;
  for (const [address, ...hand] of [
    ['k=*642&print=chain&play=1', drag(0.1, 0.16)], ['k=3333&print=chain&play=1', drag(-0.12, 0.14)], ['k=*642&print=chain&dir=300&play=1', drag(0.09, 0.12)], ['k=*642&print=chain&dir=mirror.0&play=1', drag(0.02, 0.21)],
    ['k=*642&print=chain&dir=mirror.0&play=1', drag(0.02, 0.21), run('o.setZoom(30)'), rest(40), drag(0.05, 0.1)], ['k=442&print=chain&dir=0&play=1', turn, drag(0.1, 0)],
  ]) {
    const [made] = await walk(address, hand, rest(70), says), [again] = await walk(made.address, says), what = `${address}, opened again at ${made.address}`;
    assert.ok(made.on && again.on, `${what}: Play goes`);
    if (word(made, 'way')) told++;
    if (address.includes('442')) assert.ok(Math.abs(made.t[1]) > 0.1 && word(made, 'dir') !== '0', `${what}: it was turned, ${made.t}`);
    // (the frames of the two pages are one: the normal of the line in the picture says which it is, and which way it goes)
    if (made.F) { const a = normal(made), b = normal(again); assert.ok(a.every((v, i) => Math.abs(v - b[i]) < 2e-4 * (1 + Math.abs(v))), `${what}: along ${b.map((v) => v.toFixed(4))}, and it went along ${a.map((v) => v.toFixed(4))}`); assert.ok(Math.abs(made.len - again.len) < 1e-4, `${what}: ${again.len} long, and it was ${made.len}`); }
    else assert.ok(Math.hypot(made.t[0] - again.t[0], made.t[1] - again.t[1]) < 1e-3, `${what}: ${again.t}, and it went ${made.t}`);
  }
  assert.ok(told >= 3, `${told} of them say the way`);
});

test('an address stays short: with Play off, and as long as the path leads to the line that Play goes along, there is no word of the way', async () => {
  for (const address of ['k=*642&print=chain&dir=300&play=1', 'k=442&print=chain&play=1', 'k=*532&print=chain&dir=orbit.5&play=1']) { const [s] = await walk(address, rest(70), says); assert.equal(word(s, 'way'), null, s.address); assert.ok(s.on); }
  const [off] = await walk('k=*642&print=chain&play=1', drag(0.1, 0.16), rest(60), run('o.goOn(false)'), rest(40), says); assert.equal(word(off, 'way'), null, off.address); assert.ok(!off.on && word(off, 'play') === null);
});

/** What the bar of the browser has; and how far beside Play's line the centers of the surface's first kind lie that are in sight: `off`, the nearest. */
const BAR = { act: 'run', js: `const q = o.play(), s = o.scene(), flat = o.state().kind === 'E', all = s.corners?.length ? s.corners.filter((c) => c.k === 0) : s.cones.filter((c) => c.f === 0);
  const off = !q ? null : Math.min(9, ...all.map(({ p }) => (flat ? Math.abs(p[0] * q.t[1] - p[1] * q.t[0]) : Math.asinh(Math.abs(q.F[1] * p[0] + q.F[4] * p[1] - q.F[7] * p[2])))));
  return JSON.stringify({ address: decodeURIComponent(location.hash.replace(/^#/, '')), on: !!q, off, over: q?.over ?? null, len: q?.len ?? null, leg: q?.leg?.way ?? null, dir: o.path.get().dir });` };
/** The card is opened, and a mouse goes down on the dial at that angle. */
const card = [run('o.path.open()'), ...rest(3)], onDial = (deg) => run(`const el = document.getElementById('path-dial'), b = el.getBoundingClientRect(), a = (${deg} * Math.PI) / 180, r = (40 / 112) * b.width, at = { bubbles: true, cancelable: true, clientX: b.left + b.width / 2 + r * Math.cos(a), clientY: b.top + b.height / 2 - r * Math.sin(a), pointerId: 1, pointerType: 'mouse', button: 0 };
  el.dispatchEvent(new PointerEvent('pointerdown', { ...at, buttons: 1 })); el.dispatchEvent(new PointerEvent('pointerup', { ...at, buttons: 0 }))`);

/** A finger throws the picture, and has let go of it. */
const flick = (dx, dy, x = 0.45, y = 0.5) => [{ act: 'down', x, y, type: 'touch' }, ...Array.from({ length: 5 }, (_, k) => ({ act: 'move', x: x + (dx * (k + 1)) / 5, y: y + (dy * (k + 1)) / 5, type: 'touch' })), { act: 'up', x: x + dx, y: y + dy, type: 'touch' }];

test('a dot of the dial is pressed late, or while the picture still runs on from a flick, and once that has been led over to its way the bar of the browser says so: loaded again, Play goes over the centers and in step, as before', async () => {
  // (the address was written as the dot was pressed, with the picture beside the line, and not again. The second reader of Wed 30 Dec 2026 found the next centers up to 0.92 beside the middle after a reload, and Play out of step)
  for (const [address, first, at] of [['k=*642&print=chain&dir=300&play=1', rest(260), 60], ['k=442&print=chain&dir=0&play=1', [rest(60), flick(0.12, -0.1)], 90]]) {
    const [made] = await walk(address, first, card, onDial(at), rest(230), BAR), [again] = await walk(made.address, BAR), what = `${address}, the dot at ${at}`;
    assert.ok(made.over === 0 && made.off < 1e-3 && made.leg > 0, `${what}: ${JSON.stringify(made)}`);
    assert.ok(again.on && again.off < 1e-3 && again.dir === made.dir && Math.abs(again.leg - made.leg) < 1e-4, `${what}, loaded again: ${JSON.stringify(again)}, and it was ${JSON.stringify(made)}`);
  }
});

test('a dot is pressed as the surface stands at home, and then Reload\'s key: Play goes from center to center from there again; and so it does in Klein\'s disc and back', async () => {
  // (237, the dot at 200: by its number alone Play went straight on from home, out of step, where the page of before the dots about the nearest center went along one line both times)
  for (const [address, at] of [['k=237&print=chain', 200], ['k=442&print=chain', 45]]) {
    const isH = !address.includes('442'), [first, home, there, back] = await walk(address, card, onDial(at), rest(230), BAR, { act: 'click', on: '#reset2' }, rest(230), BAR, run(`o.setChart('${isH ? 'klein' : 'proj'}')`), rest(30), BAR, run(`o.setChart('${isH ? 'disc' : 'plane'}')`), rest(30), BAR);
    for (const [what, x] of [['pressed at home', first], ['after Reload', home], ['in the other chart', there], ['and back', back]]) assert.ok(x.on && x.over === 0 && x.off < 1e-3 && x.leg > 0 && Math.abs(x.leg - first.leg) < 1e-4, `${address}, the dot at ${at}, ${what}: ${JSON.stringify(x)}`);
  }
});

test('a page that opens on the Surface keeps the word of the way in its bar until the Pattern is there, and Play sets out by it', async () => {
  const [made] = await walk('k=*642&print=chain&dir=mirror.0&play=1', drag(0.02, 0.21), rest(70), says), way = word(made, 'way'); assert.ok(way, made.address);
  const [on, then] = await walk(`${made.address}&tab=surface`, BAR, run("o.setMain('pattern')"), rest(20), says);
  assert.equal(word(on, 'way'), way, `on the Surface: ${on.address}`); const a = normal(made), b = normal(then); assert.ok(then.on && a.every((v, i) => Math.abs(v - b[i]) < 2e-4 * (1 + Math.abs(v))), `then along ${b}, and it went along ${a}`);
});

/** What the card shows of the path, looked at two pictures after it is opened: the lines of its list and the dots of its dial that are lit, by their angles; where Play goes, and how fast. */
const LIT = [{ act: 'run', js: `o.path.open(); return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => {
  const all = (sel) => [...document.querySelectorAll(sel)], lit = all('#path-ways .path-way').filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.way), q = o.play();
  const dots = all('#path-dial .path-tick').filter((c) => c.style.display !== 'none' && / on\\b/.test(c.getAttribute('class'))).map((c) => (Math.atan2(-c.getAttribute('cy'), +c.getAttribute('cx')) * 180) / Math.PI);
  o.path.close(); done(JSON.stringify({ lit, dots, address: decodeURIComponent(location.hash.replace(/^#/, '')), deg: q?.dirDeg ?? null, orbit: !!q?.orbit, v: q?.v ?? null })); })));` }, ...rest(4)];

test('a finger swipes over the picture while Play goes along a way of the list: the card puts its name out and lights the dot where Play goes, the bar of the browser says that angle, and loaded again Play goes that very way, as fast; Reload takes it back', async () => {
  // (QUEUE.md, item 72, until Thu 31 Dec 2026: ∗642 round ∗6, 532 round P5 and oo along o₁ went on at −56 degrees, and the card and the bar said orbit.6, orbit.5 and handle.0)
  const off = (a, b) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);
  for (const [k, dir] of [['*642', 'orbit.6'], ['532', 'orbit.5']]) {
    const [first, made, home] = await walk(`k=${k}&print=chain&dir=${dir}&play=1`, LIT, flick(-0.1, -0.13), rest(260), LIT, { act: 'click', on: '#reset2' }, rest(120), LIT), [again] = await walk(made.address, rest(20), LIT), what = `${k}, ${dir}, ${JSON.stringify(made)}`;
    assert.deepEqual([first.lit, first.dots], [[dir], []], what);
    // (how fast it is goes by where between two centers it is just then: play-tempo.js)
    assert.ok(!made.lit.length && made.dots.length === 1 && off(made.dots[0], made.deg) < 0.8 && !made.orbit, `${what}: the card`); assert.ok(off(Number(word(made, 'dir')), made.deg) <= 0.6 && /_2$/.test(word(made, 'way')), `${what}: the bar`);
    assert.ok(off(again.deg, made.deg) < 0.1 && Math.abs(Math.log(again.v / made.v)) < 0.25 && !again.lit.length && off(again.dots[0], made.dots[0]) < 0.1, `${what}: loaded again, ${JSON.stringify(again)}`);
    // (the point that he chose is in the middle again: the picture turns about it, and goes no way)
    assert.deepEqual([home.lit, word(home, 'dir'), word(home, 'way'), home.deg], [[dir], dir, null, null], `${what}: after Reload`);
  }
});

test('M on the Surface, where Play waits for the pattern, opens Orbiflow Mini on the way that Play will go on: after a swipe off a point of a ball too, and on a page that was opened there', async () => {
  // (until the afternoon of Thu 31 Dec 2026 a slide that waits said no way: by the name of Spin alone Mini turned the ball about the middle of the view, and by that of a point round the nearest)
  const M = [run("window.toMini = ''; location.assign = (to) => { window.toMini = String(to); }"), { act: 'key', key: 'm' }, ...rest(2), { act: 'run', js: "return JSON.stringify({ address: decodeURIComponent(window.toMini.replace(/^[^#]*#/, '')), bar: decodeURIComponent(location.hash.replace(/^#/, '')) });" }];
  for (const [dir, hand, says] of [['orbit.5', flick(-0.1, -0.13), 'spin'], ['orbit.5', drag(0.1, 0.12), 'orbit.5']]) {
    const [there, here] = await walk(`k=532&print=chain&dir=${dir}&play=1`, hand, rest(200), M, run("o.setMain('surface')"), rest(40), M), [again] = await walk(here.bar, M), way = (s) => (word(s, 'way') ?? '').split('_').map(Number); assert.match(here.bar, /tab=surface/);
    for (const s of [there, here, again]) { assert.deepEqual([word(s, 'dir'), word(s, 'play')], [says, '1'], JSON.stringify(s)); const a = way(there), b = way(s); if (s !== again || word(here.bar, 'way')) assert.ok(b.length === 3 && a.every((v, i) => Math.abs(v - b[i]) < 1e-6), `${dir}: ${b} from the Surface, and ${a} from the Pattern`); }
  }
});

test('a mouse over a key of Play\'s list lights its generator on a rosette of more than twelve turns and mirrors too, under the prints that have no piece of it', async () => {
  // (the page asks for the piece, page-time-color.js, and the list for the motion. Until Thu 31 Dec 2026 ∗7•, 13• and all of more lit nothing under these, where ∗6• does. What the motion is: test/play-way-dial.test.js)
  const on = (type) => run(`const b = [...document.querySelectorAll('#path-ways .path-way')].find((x) => x.dataset.way === 'cw'); b.dispatchEvent(new PointerEvent('${type}', { bubbles: true, pointerType: 'mouse', pointerId: 1 }))`), lit = { act: 'run', js: "const { on, mark } = o.tc().over; return JSON.stringify({ order: on && mark ? mark.order : 0 });" };
  for (const [k, print, order] of [['*6.', 'commas', 6], ['*7.', 'commas', 7], ['(13).', 'commas', 13]]) {
    const said = await walk(`k=${k}&print=${print}`, run('o.path.open()'), rest(8), lit, on('pointerover'), rest(20), lit); assert.deepEqual(said.map((s) => s.order), [0, order], `${k} in the ${print}: the mark that is lit`);
  }
});
