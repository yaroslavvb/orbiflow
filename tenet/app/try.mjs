// try.mjs — the app, tried as he would: node tenet/app/try.mjs [laptop pixel-10 390x844 …] [--stills <folder>] [--page <file>]
//
// It opens the app in a headless browser at his screens (tools/lib/devices.mjs), with fingers where he has fingers: it
// presses each kind of thing, drags and aims jets, zooms, adds and removes, changes every choice, copies the link, opens
// it in a new page and compares the two. It ends in under a minute and says what failed. TIMES=1 says how long each part took,
// and --page docs/tenet/play/index.html tries the page that was built.
import fs from 'node:fs';
import path from 'node:path';
import { DEVICES, contextOf } from '../../tools/lib/devices.mjs';
import { REPO_ROOT, loadPlaywright, resolveChromeBin } from '../../tools/lib/playwright.mjs';
import { serveFolder, servePage } from '../../tools/lib/serve.mjs';
import { CHOICES, INK_IDS, INKS, PRESETS, T, real, toLink, why } from '../stage/model.js';

const args = process.argv.slice(2), take = (flag) => { const i = args.indexOf(flag); return i < 0 ? '' : args.splice(i, 2)[1]; };
const stills = take('--stills'), built = take('--page'), t0 = Date.now(), failed = [];
let said = 0;
/** A screen of his by its name, or any size for a finger. */
const deviceOf = (id) => DEVICES.find((d) => d.id === id) ?? (([width, height]) => ({ id, viewport: { width, height }, dpr: 2, touch: true }))(id.split('x').map(Number));
const WALKS = (args.length ? args : ['laptop', 'ipad-chrome', 'pixel-10']).map(deviceOf); // the others are only opened and looked at
const LOOKS = args.length ? [] : [...DEVICES.filter((d) => !WALKS.includes(d) && d.id !== 'ipad-safari'), ...['360x640', '894x1376', '875x448'].map(deviceOf)];

// ---- what is asked inside the page
function inPage() {
  const box = (e) => { const { left: x, top: y, width: w, height: h } = e.getBoundingClientRect(); return { x, y, w, h }; };
  const seen = (e) => e.getClientRects().length > 0, part = (x) => box(document.querySelector(x));
  const name = (e) => (e.getAttribute('aria-label') ?? e.querySelector('input')?.getAttribute('aria-label') ?? e.textContent).trim();
  const targets = () => [...document.querySelectorAll('#app button, #app a, #app label, #app input[type="range"]')].filter(seen);
  const round = (b) => Object.values(b).map((v) => Math.round(2 * v) / 2).join();
  const shared = (b, c) => Math.min(Math.min(b.x + b.w, c.x + c.w) - Math.max(b.x, c.x), Math.min(b.y + b.h, c.y + c.h) - Math.max(b.y, c.y));
  const inside = (b, c, by = 0.6) => b.x >= c.x - by && b.y >= c.y - by && b.x + b.w <= c.x + c.w + by && b.y + b.h <= c.y + c.h + by;
  const wrote = [], was = history.replaceState;
  history.replaceState = function (...x) { wrote.push(performance.now()); return was.apply(this, x); };
  window.Try = {
    wrote, box,
    /** The middle of a control by its name, brought into sight; and what lies over it, if something does. */
    at(label, within = '#app') {
      const e = targets().find((x) => x.closest(within) && name(x) === label);
      if (!e) return null;
      if (e.closest('.choices')) e.scrollIntoView({ block: 'center', behavior: 'instant' });
      const b = box(e), x = b.x + b.w / 2, y = b.y + b.h / 2, top = document.elementFromPoint(x, y);
      const on = e.getAttribute('aria-pressed') === 'true' || !!e.querySelector('input')?.checked, off = e.getAttribute('aria-disabled') === 'true';
      return { ...b, x, y, on, off, over: top && e.contains(top) ? '' : `${top?.className || top?.tagName}` };
    },
    /** A jet as it stands on the screen: its badge, its ring, and whether a finger would meet it there. */
    jet(i) {
      const j = tenet.state.jets.at(i), r = box(tenet.el), [x, y] = tenet.toPx(j.x, j.y), unit = tenet.toPx(1, 0)[0] - tenet.toPx(0, 0)[0];
      const c = Math.cos(j.angle), s = -Math.sin(j.angle), ring = Math.max(0.3 * unit, 46), badge = [r.x + x - 0.09 * unit * c, r.y + y - 0.09 * unit * s];
      const there = document.elementFromPoint(...badge)?.closest('.jet')?.dataset.id;
      return { ...j, unit, badge, ring: [r.x + x + ring * c, r.y + y + ring * s], mine: there === String(j.id) };
    },
    /** Where everything stands that a press may not move. */
    frame() {
      const list = document.querySelector('.choices'), plane = [...tenet.toPx(0, 0), ...tenet.toPx(1, 1)].map(Math.round).join();
      const out = { stage: round(box(tenet.el)), plane, dock: round(part('.dock')) };
      for (const e of targets()) if (!e.closest('.jetcard')) { const b = box(e); if (e.closest('.choices')) b.y += list.scrollTop; out[name(e)] = round(b); }
      return out;
    },
    /** Every fault of the layout as it is now. */
    faults(finger) {
      const out = new Set(), W = innerWidth, H = innerHeight, root = document.documentElement, list = document.querySelector('.choices');
      const room = part('.room'), dock = part('.dock'), side = seen(list) ? box(list) : null, all = targets(), say = (good, text) => good || out.add(text);
      say(root.scrollWidth <= W && root.scrollHeight <= H && !scrollX && !scrollY, `the page scrolls: ${root.scrollWidth}×${root.scrollHeight} in ${W}×${H}`);
      say(Math.abs(dock.y + dock.h - H) < 0.6 && dock.w > W - 0.6, 'the deck is not at the foot of the window');
      say(shared(room, dock) < 0.6 && (!side || shared(room, side) < 0.6), 'something stands on the stage');
      say(list.scrollWidth <= list.clientWidth, 'the choices scroll sideways');
      for (const e of all) {
        const b = box(e), n = name(e), mine = !!e.closest('.choices'), size = `${b.w.toFixed(0)}×${b.h.toFixed(0)}`;
        say(!finger || (b.h > 43.5 && (b.w > 43.5 || W < 440)), `${n}: ${size}, too small for a finger`);
        say(b.x > -0.5 && b.x + b.w < W + 0.5 && (mine || (b.y > -0.5 && b.y + b.h < H + 0.5)), `${n}: runs off the window`);
        say(!mine || (b.x >= side.x && b.x + b.w <= side.x + side.w), `${n}: runs off its panel`);
        const fits = (t) => t.scrollWidth <= t.clientWidth + 1 && (!t.matches('.chip') || box(t).h < (finger ? 45 : 35));
        say([e, ...e.querySelectorAll('.chip')].every(fits), `${n}: its name does not fit`);
        for (const o of all) if (o !== e && !!o.closest('.choices') === mine && e.compareDocumentPosition(o) & 4) say(shared(b, box(o)) < 1, `${n} lies on ${name(o)}`);
      }
      if (tenet.zoom === 1 && !tenet.state.block) for (const e of document.querySelectorAll('.cup')) say(inside(box(e), room), 'a jet is cut off');
      const card = document.querySelector('.jetcard');
      if (seen(card)) {
        const c = box(card), j = this.jet(tenet.state.jets.findIndex((one) => one.id === tenet.selected));
        const near = ([x, y], r) => Math.hypot(x - Math.min(c.x + c.w, Math.max(c.x, x)), y - Math.min(c.y + c.h, Math.max(c.y, y))) < r;
        say(!near(j.badge, 0.13 * j.unit) && !near(j.ring, 14), 'the card covers its own jet');
        say(inside(c, room), 'the card runs off the stage');
      }
      return [...out];
    },
    /** The picture, small. */
    async picture() {
      const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
      c.width = 96; c.height = 96; x.drawImage(tenet.poster(), 0, 0, 96, 96);
      return [...x.getImageData(0, 0, 96, 96).data].filter((_, k) => k % 4 < 3);
    },
  };
}
/** Where nobody looks at the pictures they are drawn small, and the walk is as quick as the page itself. */
function drawSmall() {
  for (const side of ['width', 'height']) {
    const own = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, side);
    Object.defineProperty(HTMLCanvasElement.prototype, side, { ...own, set(v) { own.set.call(this, /ink|gas/.test(this.className) ? Math.ceil(v / 4) : v); } });
  }
}
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
const STAND_IN = `export function makeGas(canvas) {
  const x = canvas.getContext('2d'); let progress = 0;
  return {
    load: async () => { for (progress = 0; progress < 1; progress += 0.05) await new Promise((done) => setTimeout(done, 30)); },
    draw: () => { x.fillStyle = '#063'; x.fillRect(0, 0, canvas.width / 2, canvas.height / 2); return progress < 1; },
    poke() {}, free() {}, get progress() { return progress; },
  };
}`;

// ---- a page at a device's size, and the hand on it
async function openAt(browser, device, url, { context = null, more = {}, gas = '' } = {}) {
  const { touch } = device, scale = stills ? device.dpr : 1;
  const permissions = ['clipboard-read', 'clipboard-write'];
  context ??= await browser.newContext({ ...contextOf(device), deviceScaleFactor: scale, hasTouch: touch, isMobile: touch, permissions, ...more });
  const page = await context.newPage(), cdp = touch ? await context.newCDPSession(page) : null;
  page.setDefaultTimeout(4000); page.setDefaultNavigationTimeout(12000);
  const ok = (what, good, detail = '') => {
    said++;
    if (!good) failed.push(`${device.id}: ${what}${detail === '' ? '' : ` (${typeof detail === 'string' ? detail : JSON.stringify(detail)})`}`);
    return good;
  };
  page.on('pageerror', (e) => ok('no error', false, e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/gas-gl/.test(m.location().url)) ok('no error', false, m.text()); });
  await page.addInitScript(inPage);
  if (!stills) await page.addInitScript(drawSmall);
  if (gas) await page.route('**/gas-gl.js', (r) => r.fulfill({ contentType: 'text/javascript', body: gas }));
  await page.goto(url);
  const send = (type, ...points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const me = {
    page, context, ok, device, touch, phone: device.viewport.width < 900, url,
    ask: (f, arg) => page.evaluate(f, arg), wait: (ms) => page.waitForTimeout(ms), key: (k) => page.keyboard.press(k),
    state: () => page.evaluate(() => ({ ...structuredClone(tenet.state), now: tenet.now, playing: tenet.playing, selected: tenet.selected, zoom: tenet.zoom })),
    link: async () => toLink(await me.state()),
    /** Until the film of what stands there is drawn. */
    ready: async () => { await page.waitForFunction(() => window.tenet?.film && !tenet.solving, null, { polling: 30, timeout: 9000 }); },
    down: (x, y) => (touch ? send('touchStart', [x, y]) : page.mouse.move(x, y).then(() => page.mouse.down())),
    move: (x, y) => (touch ? send('touchMove', [x, y]) : page.mouse.move(x, y)),
    up: () => (touch ? send('touchEnd') : page.mouse.up()),
    fingers: (...at) => send('touchStart', ...at), // two at once, or a second one beside the first
    tap: async (x, y) => { await me.down(x, y); await me.up(); await me.wait(30); },
    drag: async ([a, b], [c, d], during) => {
      await me.down(a, b);
      for (let i = 1; i <= 6; i++) await me.move(a + (c - a) * i / 6, b + (d - b) * i / 6);
      const out = await during?.();
      await me.up(); await me.wait(30);
      return out;
    },
    zoom: async (x, y, by) => {
      if (touch) {
        const [from, to] = by > 1 ? [40, 110] : [150, 30], at = (r) => [[x - r, y], [x + r, y]];
        await send('touchStart', ...at(from)); for (let i = 1; i <= 6; i++) await send('touchMove', ...at(from + (to - from) * i / 6)); await send('touchEnd');
      } else { await page.mouse.move(x, y); for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, by > 1 ? -100 : 200); await me.wait(15); } }
      await me.wait(80);
    },
    jet: (i) => page.evaluate((k) => Try.jet(k), i),
    tapJet: async (i) => { const j = await me.jet(i); if (!j.mine) throw new Error(`jet ${i} is covered`); await me.tap(...j.badge); },
    /** Press a control by its name; it has to be there, in sight and with nothing over it. */
    press: async (label, within) => {
      const find = () => me.ask(([l, w]) => Try.at(l, w), [label, within]);
      await find(); await me.wait(20);
      const at = await find();
      if (!at) throw new Error(`there is no “${label}”`);
      if (at.over) throw new Error(`“${label}” is covered by ${at.over}`);
      await me.tap(at.x, at.y);
      return find();
    },
    has: (label) => me.ask((l) => !!Try.at(l), label),
    isOpen: () => me.ask(() => document.getElementById('app').classList.contains('open')),
    choices: async (on) => {
      if (await me.isOpen() === on) return;
      await me.press('Choices'); // and two pictures later whatever glides has begun to
      await me.ask(async () => {
        for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
        await Promise.all(document.getAnimations().map((a) => a.finished));
      });
    },
    note: (row) => me.ask((r) => document.querySelector(`${r} .whynot`).textContent, row),
    layout: async (when) => {
      const faults = await me.ask((f) => Try.faults(f), touch);
      ok(`nothing is cut off, covered or too small ${when}`, !faults.length, faults.slice(0, 4).join('; '));
    },
    /** Do something, and see that nothing that stood there before has moved. */
    steady: async (what, act) => {
      const frame = () => me.ask(() => Try.frame()), a = await frame(), out = await act(), b = await frame();
      const moved = Object.keys(a).filter((k) => k in b && a[k] !== b[k]);
      ok(`nothing moves when ${what}`, !moved.length, moved.map((k) => `${k}: ${a[k]} to ${b[k]}`).slice(0, 3).join('; '));
      return out;
    },
    shoot: async (name) => { if (stills) await page.screenshot({ path: path.join(stills, `${device.id}-${name}.png`) }); },
    step: async (what, f) => {
      const t = Date.now();
      try { await f(me); } catch (e) { ok(what, false, e.message.split('\n')[0]); }
      if (process.env.TIMES) console.log(`${device.id}, ${what}: ${Date.now() - t} ms`);
    },
  };
  return me;
}

// ---- the walk, a part at a time
const WALK = {
  async 'it opens'(me) {
    const { ok, state, page } = me;
    await me.ready();
    const a = await state(); await page.waitForFunction((t) => tenet.now !== t, a.now).catch(() => {}); const b = await state();
    const good = a.preset === 'star' && b.playing && b.now !== a.now;
    ok('it opens with the first arrangement, playing', good, { preset: a.preset, playing: b.playing, from: a.now, to: b.now });
    ok('the choices are open at first on a wide window alone', (await me.isOpen()) === !me.phone);
    ok('the picture is drawn', mean(await me.ask(() => Try.picture())) > 3);
    await me.layout('at first'); await me.shoot('first');
    await me.ask(() => tenet.pause()); // the rest is as quick as the machine is free
  },
  async 'jets turn round'(me) {
    for (const time of [-1, 0, 1, -1]) {
      await me.steady('a jet is pressed', () => me.tapJet(2));
      const s = await me.state(), chip = await me.ask((n) => Try.at(n, '.jetcard'), { 1: 'Forward', '-1': 'Backward', 0: 'Both ways' }[time]);
      me.ok('a press turns a jet round and chooses it', s.jets[2].time === time && s.selected === s.jets[2].id && chip?.on, { time: s.jets[2].time, wanted: time });
      await me.layout('with a jet chosen');
    }
    await me.shoot('jet');
    for (const i of [0, 1, 3, 4, 5]) { await me.tapJet(i); await me.layout(`with jet ${i} chosen`); }
  },
  async 'jets are moved and aimed'(me) {
    const a = await me.jet(0), away = async () => { await me.wait(180); return me.ask(() => getComputedStyle(document.querySelector('.jetcard')).opacity); };
    const hidden = await me.drag(a.badge, [a.badge[0] - 0.2 * a.unit, a.badge[1] - 0.12 * a.unit], away), b = await me.jet(0);
    me.ok('a drag moves a jet and does not turn it round', Math.hypot(b.x - a.x + 0.2, b.y - a.y - 0.12) < 0.02 && b.time === a.time, { x: b.x - a.x, y: b.y - a.y });
    me.ok('the card is out of the way while a jet is dragged', hidden === '0', hidden);
    await me.layout('after a drag');
    const to = [b.badge[0] - 90, b.badge[1] - 20];
    await me.drag(b.ring, to);
    const c = await me.jet(0), want = await me.ask(([x, y]) => {
      const r = tenet.el.getBoundingClientRect(), [px, py] = tenet.toPlane(x - r.left, y - r.top), j = tenet.state.jets[0];
      return Math.atan2(py - j.y, px - j.x);
    }, to);
    me.ok('its ring aims it', Math.abs(Math.sin(c.angle - want)) < 0.02 && c.x === b.x && c.time === b.time, { angle: c.angle, want });
    await me.ready();
  },
  async 'zoom'(me) {
    const r = await me.ask(() => Try.box(tenet.el)), x = r.x + r.w / 2, y = r.y + r.h / 2, middle = () => me.ask(() => tenet.toPx(0, 0));
    await me.zoom(x, y, 2); const { zoom } = await me.state(); me.ok('it zooms in', zoom > 1.5, zoom);
    const a = await middle(); await me.drag([x, y], [x + 60, y + 30]); const b = await middle();
    me.ok('a drag beside the jets moves the view', Math.abs(b[0] - a[0] - 60) < 3 && Math.abs(b[1] - a[1] - 30) < 3, [b[0] - a[0], b[1] - a[1]]);
    await me.zoom(x, y, 0.2); me.ok('and out again', (await me.state()).zoom === 1);
    if (me.touch) return; // where a wheel zooms a jet slides under the card, which steps aside
    await me.tapJet(3); const { badge } = await me.jet(3), spot = () => me.ask(() => document.querySelector('.jetcard').style.transform), stood = await spot();
    await me.page.mouse.move(badge[0] + 60, badge[1] - 120); await me.page.mouse.wheel(0, -400); await me.wait(200);
    await me.layout('with a jet chosen and zoomed in'); me.ok('the card steps aside for a jet that slides under it', await spot() !== stood);
    await me.page.mouse.wheel(0, 900); await me.wait(200); await me.layout('and zoomed out');
  },
  async 'the card'(me) {
    if (!(await me.state()).selected) await me.tapJet(1);
    const id = (await me.state()).selected, mine = async () => (await me.state()).jets.find((j) => j.id === id), press = (name) => me.press(name, '.jetcard');
    for (const [name, time] of [['Forward', 1], ['Both ways', 0], ['Backward', -1]]) {
      await me.steady(`${name} is pressed`, () => press(name)); me.ok(`${name} is taken`, (await mine()).time === time);
    }
    for (const ink of INK_IDS) { await press(INKS[ink].name); me.ok(`${ink} is taken`, (await mine()).ink === ink); }
    const seen = [];
    for (let i = 0; i < 4; i++) { const { rounds } = await mine(); await press(rounds === 1 ? '1 round' : `${rounds} rounds`); seen.push((await mine()).rounds); }
    me.ok('rounds go from 1 to 4', [...seen].sort().join() === '1,2,3,4', seen);
    await press('Remove'); me.ok('a jet is removed, and its card with it', !(await mine()) && !(await me.has('Remove')));
  },
  async 'a stir'(me) {
    const r = await me.ask(() => Try.box(tenet.el)), x = r.x + r.w / 2, y = r.y + r.h / 2, stirs = async () => (await me.state()).stirs;
    await me.steady('the fluid is stirred', () => me.tap(x, y)); const a = await stirs();
    me.ok('a press on the fluid stirs it now', a.length === 1 && Math.hypot(a[0].x, a[0].y) < 0.02, a);
    await me.tap(x, y); me.ok('a press on the curl takes the stir away', !(await stirs()).length);
    await me.tap(x + 60, y); await me.tap(x - 60, y); await me.choices(true);
    me.ok('two stirs, and Calm is there', (await stirs()).length === 2 && await me.has('Calm'));
    await me.steady('Calm is pressed', () => me.press('Calm')); me.ok('Calm takes them away, and itself', !(await stirs()).length && !(await me.has('Calm')));
  },
  async '+ Jet'(me) {
    await me.choices(true); await me.layout('with the choices open'); await me.shoot('choices');
    const many = (s, way) => s.jets.filter((j) => j.time === way).length;
    for (let n = (await me.state()).jets.length; n < 12; n++) {
      const a = await me.state(); await me.steady('a jet is added', () => me.press('Add a jet'));
      const b = await me.state(), j = b.jets.at(-1);
      const room = Math.min(...a.jets.map((o) => Math.hypot(o.x - j.x, o.y - j.y))), aimed = Math.cos(j.angle - Math.atan2(-j.y, -j.x)) > 0.99;
      const fewer = j.time === (many(a, 1) > many(a, -1) ? -1 : 1), own = n >= 8 || !a.jets.some((o) => o.ink === j.ink);
      const good = b.jets.length === n + 1 && room > 0.2 && aimed && fewer && own;
      if (!me.ok('a jet is added where there is room, aimed at the middle, the way fewer run, in an ink of its own', good, { room, j })) break;
    }
    await me.steady('there are twelve', () => me.press('Add a jet'));
    me.ok('the thirteenth is refused with a reason', (await me.state()).jets.length === 12 && await me.note('[aria-label="Jets"]') === 'Twelve at most');
    await me.layout('with twelve jets');
    await me.steady('it starts again', () => me.press('Start again')); const s = await me.state();
    const back = s.preset === 'star' && s.jets.length === 6 && s.jets.every((j, i) => j.time === (i % 2 ? -1 : 1));
    me.ok('Start again brings the arrangement back, and goes', back && !(await me.has('Start again')));
  },
  async 'every choice'(me) {
    for (const [id, { name, jets, wrap }] of Object.entries(PRESETS)) {
      const b = await me.press(name), s = await me.state();
      me.ok(`${id} is taken`, s.preset === id && b.on && s.jets.length === jets().length && s.wrap === wrap, s.preset);
    }
    await me.press('Relay'); await me.ready(); // two jets are soon solved
    const every = (key) => [key, Object.keys(CHOICES[key].of)];
    const all = [['medium', ['honey', 'ideal']], every('wrap'), ['medium', ['water']], every('wrap'), every('feel'), every('cue'), every('meet')];
    for (const [key, values] of all) {
      const { name, of } = CHOICES[key], row = `[aria-label="${name}"]`;
      for (const value of values) { // he does not wait for the film of the last one either
        const was = await me.state(), no = why(was, key, value);
        const b = await me.steady(`${of[value]} is pressed`, () => me.press(of[value], row)), s = await me.state(), note = await me.note(row);
        const good = no ? s[key] === was[key] && b.off && note === no : real(s, key) === value && b.on && !note;
        me.ok(`${key} ${value} is ${no ? 'refused with a reason' : 'taken'}`, good, { is: s[key], note });
      }
      await me.ready();
    }
    await me.layout('after every choice');
    const s = await me.state(); await me.press('Star'); const t = await me.state();
    me.ok('another arrangement leaves his choices as they are', Object.keys(CHOICES).every((k) => t[k] === s[k]));
  },
  async 'the block of time'(me) {
    const b = await me.steady('the block of time is opened', () => me.press('Block of time')); me.ok('the block of time is on', b.on && (await me.state()).block);
    const cut = await me.ask(() => Try.at('Where the cut lies'));
    await me.tap(cut.x + 0.25 * cut.w, cut.y); me.ok('its cut is moved', Math.abs((await me.state()).cut - 0.5) < 0.12, (await me.state()).cut);
    await me.ready(); await me.layout('with the block of time'); await me.shoot('block');
    await me.choices(!me.phone); const r = await me.ask(() => Try.box(tenet.el)); await me.tap(r.x + r.w / 2, r.y + r.h / 4);
    me.ok('up the block is later', Math.abs((await me.state()).now - 0.75 * T) < 0.4, (await me.state()).now);
    await me.choices(true); await me.press('Block of time'); me.ok('and it is off again', !(await me.state()).block);
  },
  async 'the link'(me) {
    const { ok, press, state } = me;
    for (const name of ['Mirror moment', 'Honey', 'Arrows', 'Add', 'There and back']) await press(name);
    await me.choices(!me.phone); await me.tapJet(0); await press('Rose', '.jetcard');
    await me.ask(() => tenet.stir(0.3, -0.2, 2.2)); await press('Play backward'); await me.wait(150);
    await me.ask(() => { tenet.pause(); tenet.seek(2.5); }); await me.ready(); await me.choices(true);
    await me.steady('the link is copied', () => press('Copy link')); await me.wait(60);
    const link = await me.link(), copied = await me.ask(() => navigator.clipboard.readText());
    ok('Copy link gives this page’s address with everything in it', copied === `${me.url}#${link}`, copied);
    const other = await openAt(me.browser, me.device, copied); await other.ready(); await other.wait(250);
    // all, to the last bit, but the names that a page gives its jets and stirs
    const bare = ({ jets, stirs, medium, feel, wrap, cue, meet, dir, playing, at }) => JSON.stringify([...[jets, stirs].map((list) => list.map(({ id, ...one }) => one)), medium, feel, wrap, cue, meet, dir, playing, at]);
    const a = bare(await state()), b = bare(await other.state());
    ok('the link opens the same thing in a new page', await other.link() === link && a === b, `${a} and ${b}`);
    for (const one of [me, other]) await one.choices(!me.phone);
    await me.wait(300);
    const [p, q] = await Promise.all([me, other].map((one) => one.ask(() => { tenet.select(null); return Try.picture(); })));
    const apart = mean(p.map((v, i) => Math.abs(v - q[i])));
    ok('and the same picture', apart < 1.5 && mean(q) > 1, apart); await other.shoot('link');
    ok('the address is kept', (await other.ask(() => location.hash)) === `#${link}`);
    await other.context.close(); await me.wait(400);
    const back = await openAt(me.browser, me.device, me.url, { context: me.context }); await back.ready();
    ok('with no address, what he had last is there', await back.link() === link, await back.link());
    await back.choices(true); ok('and Start again still knows the arrangement', await back.has('Start again'));
    await back.press('Start again'); ok('which it brings back', (await back.state()).preset === 'mirror'); await back.page.close();
  },
  async 'the clipboard refuses'(me) {
    await me.choices(true); await me.ask(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('no')); });
    await me.steady('the clipboard refuses', () => me.press('Copy link'));
    const f = await me.ask(() => {
      const e = document.querySelector('.link');
      return e && { value: e.value, all: e.selectionStart === 0 && e.selectionEnd === e.value.length, focus: document.activeElement === e };
    });
    me.ok('the address stands in a field, chosen', f?.value === `${me.url}#${await me.link()}` && f.all && f.focus, f); await me.shoot('field');
    await me.key('Escape'); me.ok('Escape takes the field away', !(await me.ask(() => !!document.querySelector('.link'))));
  },
  async 'the panel or the sheet'(me) {
    const { ok } = me, wide = await me.ask(() => document.getElementById('app').classList.contains('wide'));
    await me.choices(true);
    if (wide) {
      const w = () => me.ask(() => tenet.el.clientWidth), a = await w();
      await me.choices(false); ok('the stage takes the room when the panel is closed', await w() === me.device.viewport.width, await w());
      await me.layout('with the panel closed'); await me.shoot('closed');
      await me.choices(true); return ok('and gives it back', await w() === a);
    }
    const parts = () => me.ask(() => ['.choices', '.stage', '.dock'].map((x) => Try.box(document.querySelector(x)))), [sheet, stage, dock] = await parts();
    const half = sheet.h + dock.h <= me.device.viewport.height / 2 + 1 && Math.abs(stage.h - sheet.y) < 1;
    ok('the sheet takes half the height at most, and the stage the room above it', half, { sheet, stage, dock });
    const a = await me.state(); await me.tap(stage.x + stage.w / 2, stage.h / 2); const b = await me.state();
    ok('a press outside closes it and does nothing else', !(await me.isOpen()) && b.stirs.length === a.stirs.length && b.selected === a.selected);
    await me.choices(true); await me.key('Escape'); ok('Escape closes it', !(await me.isOpen()));
    await me.choices(true); await me.press('Choices'); ok('its button closes it', !(await me.isOpen()));
    await me.choices(true); await me.ask(() => document.querySelector('.choices').scrollTo(0, 0)); const [{ y }] = await parts();
    await me.drag([220, y + 12], [220, y + 110]); ok('a pull at its top closes it', !(await me.isOpen()));
  },
  async 'the address'(me) {
    await me.choices(!me.phone);
    const was = await me.ask(() => { Try.wrote.length = 0; return location.hash; }), { badge: [x, y] } = await me.jet(1), at = Date.now();
    await me.down(x, y); for (let i = 0; i < 40; i += 2) { await me.move(x - i, y + i / 2); await me.wait(30); } await me.up(); await me.wait(400);
    const s = (Date.now() - at) / 1000, wrote = await me.ask(() => Try.wrote.length);
    me.ok('the address follows, a few times a second at most', wrote >= 1 && wrote / s < 3.5 && await me.ask(() => location.hash) !== was, { wrote, s });
    await me.ask(() => { location.hash = '#p=relay&medium=honey&t=3'; }); await me.wait(60); await me.ready(); const r = await me.state();
    const good = r.preset === 'relay' && r.medium === 'honey' && !r.playing && Math.abs(r.now - 3) < 0.01 && !r.block && !r.stirs.length;
    me.ok('another address is opened at once', good, { preset: r.preset, now: r.now });
  },
  async 'a hand in the middle of something'(me) {
    const { ok } = me; await me.choices(true); await me.press('Relay'); await me.choices(!me.phone); await me.ready(); await me.ask(() => { tenet.set({ wrap: 'loop' }); tenet.play(); });
    const bar = await me.ask(() => Try.box(document.querySelector('.deckbar')));
    await me.down(bar.x + bar.w / 2, bar.y + bar.h / 2); await me.wait(50); const a = await me.state(); await me.wait(120); const b = await me.state(); await me.up(); await me.wait(120); const c = await me.state();
    ok('a hand on the bar holds the film, and then it goes on', !a.playing && a.now === b.now && c.playing && c.now !== b.now, [a.now, b.now, c.now]);
    await me.ready(); const whole = await me.ask(() => tenet.film.table.length), room = await me.ask(() => Try.box(tenet.el)), { badge } = await me.jet(0);
    await me.drag(badge, [room.x + 3, room.y + 3]); await me.layout('with a jet in the corner');
    if (me.touch) {
      const { badge: [x, y] } = await me.jet(1); await me.down(x, y); for (let i = 1; i <= 6; i++) await me.move(x - 8 * i, y);
      await me.wait(300); const draft = await me.ask(() => tenet.film.table.length);
      await me.fingers([x - 48, y], [x - 120, y + 60]); await me.wait(60); await me.ready(); // both are still down
      ok('a second finger ends the drag, and the film is a whole one again', draft < whole && await me.ask(() => tenet.film.table.length) === whole, { draft, whole }); await me.up();
    }
    await me.ask(() => { location.hash = '#j='; }); await me.wait(60); await me.ready(); const none = await me.state();
    await me.choices(true); await me.press('Add a jet'); await me.ready(); ok('a picture without jets is one too, and takes a jet', !none.jets.length && (await me.state()).jets.length === 1);
    await me.choices(!me.phone);
  },
  async 'the gas'(me) {
    if (built) return; // there it is no file of its own, which another could stand in for
    const { ok } = me, fluid = '[aria-label="Fluid"]';
    await me.choices(true); await me.press('Ideal'); await me.page.route('**/gas-gl.js', (r) => r.abort());
    for (const time of ['first', 'second']) {
      await me.ask((row) => { document.querySelector(`${row} .whynot`).textContent = ''; }, fluid);
      await me.press('Gas', fluid); await me.wait(150);
      const s = await me.state(), { off } = await me.ask(() => Try.at('Gas')), good = s.medium === 'ideal' && off && await me.note(fluid) === 'Gas does not run here';
      ok(`where the gas does not run it is grey and says so, and the fluid is again what it was, at the ${time} press`, good, { medium: s.medium, off });
    }
    // a stand-in for the gas, which is ready after a while
    const it = await openAt(me.browser, me.device, `${me.url}#p=relay&stir=0,0,1,2&block=0.2&t=1`, { gas: STAND_IN }); await it.ready(); await it.choices(true);
    await it.press('Gas', fluid);
    const far = await it.page.waitForFunction(() => {
      const e = document.querySelector('.progress'), x = +e.style.transform.slice(7, -1);
      return !e.hidden && x > 0.1 && x;
    }).then((x) => x.jsonValue(), () => 0);
    ok('a line shows how far the gas is', far > 0 && far < 1, far); await it.shoot('gas-comes');
    await it.ready(); const s = await it.state();
    const seen = () => it.ask(() => ['.progress', '.stir', '.nowline'].map((e) => !!document.querySelector(e)?.getClientRects().length).join());
    ok('the line goes, and the block of time and the stirs with it', await seen() === 'false,false,false' && s.medium === 'gas' && !(await it.has('Calm')), await seen());
    const refused = [['Each other', '[aria-label="They feel"]', why(s, 'feel', 'both')], ['Loop', '[aria-label="Time"]', why(s, 'wrap', 'loop')],
      ['Arrows', '[aria-label="Ink"]', why(s, 'cue', 'arrows')], ['Block of time', '.row:has(.where)', 'Gas is run, not filmed']];
    for (const [name, row, no] of refused) {
      const b = await it.steady(`${name} is refused`, () => it.press(name));
      ok(`${name} is grey with the gas, and says why`, b.off && !b.on && await it.note(row) === no, await it.note(row));
    }
    await it.layout('with the gas'); await it.shoot('gas');
    await it.choices(!it.phone); await it.tapJet(1); await it.ready();
    const chosen = (await it.state()).selected, r = await it.ask(() => Try.box(tenet.el)); await it.tap(r.x + r.w / 2, r.y + r.h / 2);
    ok('a press beside a jet lets go of it in the gas too', chosen && !(await it.state()).selected && !(await it.has('Remove'))); await it.choices(true);
    await it.press('Water'); await it.ready(); ok('and water is water again, with the stirs and the block of time', (await it.state()).medium === 'water' && await it.has('Calm') && await seen() === 'false,false,true', await seen());
    await it.context.close();
  },
  async 'the keys'(me) { if (!me.touch) await keys(me); },
};

/** Space, the arrows, Escape, and Tab through everything. */
async function keys({ page, ok, ask, key, state, press, ready, tapJet }) {
  const now = async () => (await state()).now, time = async (i) => (await state()).jets[i].time, playing = async () => (await state()).playing;
  await press('Star'); await ready(); await ask(() => tenet.play());
  await key('Space'); ok('space pauses', !(await playing())); await key('Space'); ok('and plays', await playing());
  await tapJet(1); const turned = await time(1); await key('Space');
  ok('also after a jet was pressed by hand, which it leaves as it is', !(await playing()) && await time(1) === turned);
  await key('Escape'); await ask(() => tenet.seek(3));
  await key('ArrowRight'); ok('right moves the time on', Math.abs(await now() - 3.1) < 0.001, await now());
  await key('ArrowLeft'); await key('Shift+ArrowLeft');
  ok('left moves it back, and with shift by one picture', Math.abs(await now() - 3 + 1 / 60) < 0.001, await now());
  await page.focus('.deckbar'); await key('ArrowRight'); const inStep = await ask(() => Math.abs(document.querySelector('.deckbar').value - tenet.now) < 0.01);
  ok('and so on the bar', inStep && Math.abs(await now() - 3.1 + 1 / 60) < 0.001, await now());
  await page.focus('.jet'); await key('Tab'); await key('Shift+Tab'); // to the first jet by the keys
  const a = await state(); await key('ArrowRight'); const b = await state();
  ok('on a jet the arrows move the jet, not the time', b.jets[0].x > a.jets[0].x && b.now === a.now);
  await key('Space'); ok('and space turns it round', await time(0) === -1 && !(await playing()));
  await key('Escape'); ok('Escape lets go of it', !(await state()).selected && await ask(() => document.activeElement === document.body));
  const seen = [], want = await ask(() => {
    const all = [...document.querySelectorAll('.jet, #app button, #app a, #app input')];
    return all.filter((e) => e.getClientRects().length && !e.closest('.jetcard')).length;
  });
  await page.focus('.jet');
  for (let i = 0; i < 120; i++) {
    if (i) await key('Tab');
    const one = await ask(() => {
      const e = document.activeElement, jet = e.matches('.jet');
      if (e === document.body) return null;
      const mark = getComputedStyle(jet ? e.querySelector('.cup') : e.matches('[type="radio"]') ? e.nextElementSibling : e);
      return { name: e.getAttribute('aria-label') ?? e.textContent, card: !!e.closest('.jetcard'), jet, seen: (jet ? mark.filter : mark.outlineStyle) !== 'none' };
    });
    if (!one) break;
    seen.push(one);
  }
  ok('Tab reaches everything', seen.filter((o) => !o.card).length >= want, { reached: seen.filter((o) => !o.card).length, want });
  const inTurn = seen.filter((o) => o.jet).length === 6 && seen.every((o, i) => !o.jet || seen[i + 1].card);
  ok('and each jet’s card after the jet', inTurn, seen.map((o) => o.name).slice(0, 12).join(', '));
  ok('what has the focus is seen', seen.every((o) => o.seen), seen.filter((o) => !o.seen).map((o) => o.name).slice(0, 5).join(', '));
}

async function walk(browser, device, url) {
  const me = await openAt(browser, device, url);
  me.browser = browser;
  for (const [what, part] of Object.entries(WALK)) await me.step(what, part);
  await me.context.close();
}
/** A screen that is not walked: how everything stands there. */
async function look(browser, device, url) {
  const me = await openAt(browser, device, url);
  await me.step('it opens', async () => {
    await me.ready(); await me.ask(() => tenet.pause()); await me.layout('at first'); await me.shoot('first');
    await me.choices(true); await me.layout('with the choices open'); await me.shoot('choices');
    await me.choices(await me.ask(() => document.getElementById('app').classList.contains('wide')));
    for (const i of [5, 1]) { await me.tapJet(i); await me.layout(`with jet ${i} chosen`); }
    await me.shoot('jet');
  });
  await me.context.close();
}
/** Six jets in a knot: the solver goes round and round. */
const KNOT = '#j=-0.08,-0.2,37,f,vermilion,0.76,2;-0.15,0.34,73,b,azure,0.88,2;0.08,0.3,300,f,amber,0.42,4;-0.17,0,76,b,violet,0.64,3;-0.08,0.2,205,f,emerald,0.07,4;0.24,0.11,219,b,rose,0.42,2&medium=ideal&wrap=take';
const BROKEN = ['#p=constructor', '#p=nothing', '#nonsense', '#j=1,2;;x,y,z,f', '#%E0%A4%A', '#p=star&medium=glue&t=never'];
async function broken(browser, url) {
  const me = await openAt(browser, deviceOf('laptop-frame'), `${url}#p=constructor`);
  await me.step('broken links', async () => {
    await me.ready();
    for (const link of BROKEN) { // the first at the start, the others typed over another address
      for (const to of link === BROKEN[0] ? [] : ['#p=relay&medium=honey&t=1', link]) { await me.ask((l) => { location.hash = l; }, to); await me.wait(40); }
      const s = await me.state();
      me.ok(`a broken link opens the first arrangement (${link})`, s.preset === 'star' && s.medium === 'water' && s.playing, s.preset);
    }
  });
  await me.step('not settled', async () => {
    await me.page.goto(url + KNOT); await me.ready();
    const a = await me.ask(() => [tenet.film.settled, Try.box(document.querySelector('.unsettled')).w > 0]);
    me.ok('“Not settled” is said when it is so', a[0] !== a[1], a);
    await me.layout('with the mark'); await me.press('Nothing'); await me.ready();
    const b = await me.ask(() => [tenet.film.settled, document.querySelector('.unsettled').hidden]); me.ok('and goes when it is not', b[0] && b[1], b);
  });
  await me.context.close();
}
async function cannotDraw(browser, url) {
  const context = await browser.newContext(), page = await context.newPage();
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await page.goto(url); said++;
  const text = await page.textContent('.cannot', { timeout: 4000 }).catch(() => '');
  if (!text) failed.push('where nothing can be drawn it does not say so');
  await context.close();
}
/** In a frame of another site. Spacesheep's viewer takes an address from it only when it is made of these characters. */
async function inFrame(browser, url) {
  const outer = await servePage(`<!doctype html><style>html,body,iframe{margin:0;border:0;width:100%;height:100%;display:block}</style>
    <iframe allow="clipboard-write" src="${url}#p=relay"></iframe>
    <script>onmessage = ({ data: { type, hash } }) => {
      if (type === 'ss-hash' && /^#[A-Za-z0-9_.=%&/-]*$/.test(hash)) history.replaceState(null, '', hash);
    };</script>`);
  const me = await openAt(browser, deviceOf('laptop-frame'), outer.origin, { more: { permissions: [] } });
  await me.step('in a frame', async () => {
    const frame = me.page.frames()[1], copied = () => frame.evaluate(() => window.copied);
    await frame.waitForFunction(() => window.tenet?.film && !tenet.solving, null, { timeout: 9000 });
    await frame.evaluate(() => tenet.flip(tenet.state.jets[0].id)); await me.wait(600);
    const link = toLink(await frame.evaluate(() => structuredClone(tenet.state)));
    me.ok('in a frame the outer address follows', decodeURIComponent(new URL(me.page.url()).hash) === `#${link}`, me.page.url());
    await frame.evaluate(() => { navigator.clipboard.writeText = async (text) => { window.copied = text; }; }); await frame.click('text=Copy link');
    me.ok('in a frame the link goes to the page of its own', await copied() === `https://yaroslavvb.github.io/orbiflow/tenet/play/#${link}`, await copied());
  });
  await me.context.close(); outer.server.close();
}

const { server, origin } = await serveFolder(built ? path.dirname(path.resolve(built)) : REPO_ROOT);
const url = `${origin}/${built ? path.basename(built) : 'tenet/app/index.html'}`;
if (stills) fs.mkdirSync(stills, { recursive: true });
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ executablePath: resolveChromeBin(), headless: true, args: ['--use-angle=metal', '--enable-gpu'] });
const inTurn = async (jobs) => { for (const job of jobs) await job(); };
await Promise.all([
  ...WALKS.map((device) => walk(browser, device, url)),
  inTurn(LOOKS.map((device) => () => look(browser, device, url))),
  inTurn(args.length ? [] : [() => broken(browser, url), () => inFrame(browser, url), () => cannotDraw(browser, url)]),
]);
await browser.close(); server.close();
for (const line of [...new Set(failed)]) console.log(`FAILED  ${line}`);
console.log(`${said - failed.length} of ${said} right, in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
process.exitCode = failed.length ? 1 : 0;
