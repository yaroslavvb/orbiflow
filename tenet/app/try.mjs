// try.mjs — the app, tried as he would: node tenet/app/try.mjs [laptop pixel-10 390x844 …] [--stills <folder>] [--page <file>] [--only <parts>]
//
// It opens the app in a headless browser at his screens (tools/lib/devices.mjs), with fingers where he has fingers: it
// presses each kind of thing, drags and aims jets, zooms, adds and removes, changes every choice, copies the link, opens
// it in a new page and compares the two. On a calm machine it ends in half a minute, and it says what failed. TIMES=1 says how long each part took,
// --page docs/tenet/play/index.html tries the page that was built, and --only 'zoom,the card' walks only those parts, after the opening.
import fs from 'node:fs';
import path from 'node:path';
import { DEVICES, contextOf } from '../../tools/lib/devices.mjs';
import { REPO_ROOT, loadPlaywright, resolveChromeBin } from '../../tools/lib/playwright.mjs';
import { serveFolder, servePage } from '../../tools/lib/serve.mjs';
import { CHOICES, INK_IDS, INKS, PRESETS, T, real, toLink, why } from '../stage/model.js';
import { RECIPES } from '../tutorial/recipes.js';

const args = process.argv.slice(2), take = (flag) => { const i = args.indexOf(flag); return i < 0 ? '' : args.splice(i, 2)[1]; };
const stills = take('--stills'), built = take('--page'), only = take('--only').split(',').filter(Boolean), t0 = Date.now(), failed = [];
let said = 0;
/** A screen of his by its name, or any size for a finger. */
const deviceOf = (id) => DEVICES.find((d) => d.id === id) ?? (([width, height]) => ({ id, viewport: { width, height }, dpr: 2, touch: true }))(id.split('x').map(Number));
const WALKS = (args.length ? args : ['laptop', 'ipad-chrome', 'pixel-10']).map(deviceOf); // the others are only opened and looked at
const LOOKS = args.length ? [] : [...DEVICES.filter((d) => !WALKS.includes(d) && d.id !== 'ipad-safari'), ...['360x640', '894x1376', '875x448'].map(deviceOf)];

// ---- what is asked inside the page
function inPage() {
  const box = (e) => { const { left: x, top: y, width: w, height: h } = e.getBoundingClientRect(); return { x, y, w, h }; };
  const seen = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility === 'visible', part = (x) => box(document.querySelector(x));
  const name = (e) => (e.getAttribute('aria-label') ?? e.querySelector('input')?.getAttribute('aria-label') ?? e.textContent).trim();
  const targets = () => [...document.querySelectorAll('#app button, #app a, #app label, #app input[type="range"]')].filter(seen);
  const round = (b) => Object.values(b).map((v) => Math.round(2 * v) / 2).join();
  const shared = (b, c) => Math.min(Math.min(b.x + b.w, c.x + c.w) - Math.max(b.x, c.x), Math.min(b.y + b.h, c.y + c.h) - Math.max(b.y, c.y));
  const inside = (b, c, by = 0.6) => b.x >= c.x - by && b.y >= c.y - by && b.x + b.w <= c.x + c.w + by && b.y + b.h <= c.y + c.h + by;
  const wrote = [], was = history.replaceState, raf = window.requestAnimationFrame.bind(window);
  let asked = 0, last = null;
  window.requestAnimationFrame = (f) => { asked++; return raf(f); };
  addEventListener('pointerdown', (e) => { last = e; }, true);
  history.replaceState = function (...x) { wrote.push(performance.now()); return was.apply(this, x); };
  // the solver's answers can be made to say that it did less well than it did: Try.answer is laid over them
  window.Worker = class extends Worker {
    set onmessage(f) { super.onmessage = (e) => { Object.assign(e.data.film, window.Try.answer); f(e); }; }
  };
  window.Try = {
    wrote, box, answer: null,
    /** Picture after picture until something is so. A walk that waits for what never comes says so, and goes on. */
    async until(what, so) { for (const from = performance.now(); !so();) { if (performance.now() - from > 40000) throw new Error(`it never came to this: ${what}`); await new Promise(raf); } },
    /** Until the page asks for no more pictures: what stands still has been drawn as finely as it can be. */
    async rest() { let was = -1, same = 0; await this.until('it rests', () => { same = asked === was ? same + 1 : 0; was = asked; return same > 3; }); },
    /** The finger that came last leaves, and the others stay: the browser's own tools for tests can only lift them all. */
    lift() { dispatchEvent(new PointerEvent('pointerup', { pointerId: last.pointerId, clientX: last.clientX, clientY: last.clientY })); },
    /** How often the page asks for a frame, at each of the browser's. */
    async clock() { const a = asked; for (let i = 0; i < 30; i++) await new Promise(raf); return (asked - a) / 30; },
    /** The middle of a control by its name, brought into sight; and what lies over it, if something does. */
    at(label, within = '#app') {
      const e = targets().find((x) => x.closest(within) && name(x) === label);
      if (!e) return null;
      if (e.closest('.choices')) e.scrollIntoView({ block: 'center', behavior: 'instant' });
      const b = box(e), x = b.x + b.w / 2, y = b.y + b.h / 2, top = document.elementFromPoint(x, y);
      const on = e.getAttribute('aria-pressed') === 'true' || !!e.querySelector('input')?.checked, off = e.getAttribute('aria-disabled') === 'true';
      return { ...b, x, y, on, off, over: top && (e.contains(top) || e.closest('.rail')?.contains(top)) ? '' : `${top?.className || top?.tagName}` };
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
      for (const row of document.querySelectorAll('.choice')) { // the words over its chips stand side by side
        const words = [...row.children].filter(seen);
        for (const [i, e] of words.entries()) for (const o of words.slice(0, i)) say(shared(box(e), box(o)) < 0.6, `“${e.textContent}” lies on “${o.textContent}”`);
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
    Object.defineProperty(HTMLCanvasElement.prototype, side, { ...own, set(v) { own.set.call(this, this.className === 'ink' ? Math.ceil(v / 4) : v); } });
  }
}
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
/** What a page shows, but for the names that it gives its own jets and stirs. */
const bare = ({ jets, stirs, medium, wrap, cue, meet, dir, playing, at, view }) =>
  JSON.stringify([...[jets, stirs].map((list) => list.map(({ id, ...one }) => one)), medium, wrap, cue, meet, dir, playing, at, view]);

// ---- a page at a device's size, and the hand on it
async function openAt(browser, device, url, { context = null, more = {} } = {}) {
  const { touch } = device, scale = stills ? device.dpr : 1;
  const permissions = ['clipboard-read', 'clipboard-write'];
  context ??= await browser.newContext({ ...contextOf(device), deviceScaleFactor: scale, hasTouch: touch, isMobile: touch, permissions, ...more });
  const page = await context.newPage(), cdp = touch ? await context.newCDPSession(page) : null;
  page.setDefaultTimeout(20000); page.setDefaultNavigationTimeout(40000); // on a busy machine a page is slow, and not wrong
  const ok = (what, good, detail = '') => {
    said++;
    if (!good) failed.push(`${device.id}: ${what}${detail === '' ? '' : ` (${typeof detail === 'string' ? detail : JSON.stringify(detail)})`}`);
    return good;
  };
  page.on('pageerror', (e) => ok('no error', false, e.message));
  page.on('console', (m) => { if (m.type() === 'error') ok('no error', false, m.text()); });
  await page.addInitScript(inPage);
  if (!stills) await page.addInitScript(drawSmall);
  await page.goto(url);
  const send = (type, ...points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const me = {
    page, context, ok, device, touch, phone: device.viewport.width < 900, url,
    ask: (f, arg) => page.evaluate(f, arg), wait: (ms) => page.waitForTimeout(ms), key: (k) => page.keyboard.press(k),
    state: () => page.evaluate(() => ({ ...structuredClone(tenet.state), now: tenet.now, playing: tenet.playing, selected: tenet.selected, zoom: tenet.zoom })),
    link: async () => toLink(await me.state()),
    /** Another address is typed over this one. */
    go: (hash) => me.ask((h) => (location.hash === h ? null : new Promise((done) => { addEventListener('hashchange', () => done(), { once: true }); location.hash = h; })), hash),
    /** Until the film of what stands there is drawn. */
    ready: async () => { await page.waitForFunction(() => window.tenet?.film && !tenet.solving, null, { polling: 30, timeout: 40000 }); },
    /** The film on show, and the word that stands beside the fluid's name. The table is summed up by a number, bit for bit. */
    film: () => me.ask(() => {
      const { blur, settled, setup, table } = tenet.film, word = document.querySelector('.unsettled');
      return { blur, settled, slices: setup.K, word: word.textContent, bits: new Uint32Array(table.buffer).reduce((sum, v) => (Math.imul(sum, 31) + v) | 0, table.length) };
    }),
    /** Open this page's own address in a new page: everything has to be the same there. */
    twin: async () => {
      const link = await me.link(), other = await openAt(me.browser, device, `${url}#${link}`); await other.ready();
      const a = bare(await me.state()), b = bare(await other.state());
      ok('the link opens the same thing in a new page', await other.link() === link && a === b, `${a} and ${b}`);
      const [f, g] = await Promise.all([me.film(), other.film()]);
      ok('with the same film, to the last bit', JSON.stringify(f) === JSON.stringify(g), [f, g]);
      for (const one of [me, other]) { await one.choices(!me.phone); await one.ask(() => Try.rest()); }
      const [p, q] = await Promise.all([me, other].map((one) => one.ask(() => { tenet.select(null); return Try.picture(); })));
      const apart = mean(p.map((v, i) => Math.abs(v - q[i])));
      ok('and the same picture', apart < 0.5 && mean(q) > 1, apart); if (process.env.TIMES) console.log(`${device.id}, the two pictures: ${apart} apart`);
      return other;
    },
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
    pictures: (n) => me.ask(async (k) => { while (k--) await new Promise(requestAnimationFrame); }, n),
    /** Until the picture stands where the hand has left it: a notch of the wheel glides, and a flick runs on. */
    still: () => me.ask(() => { let was = '', same = 0; return Try.until('the picture stands', () => { const now = [tenet.zoom, ...tenet.toPx(0, 0)].join(); same = now === was ? same + 1 : 0; was = now; return same > 3; }); }),
    zoom: async (x, y, by, rests = true) => {
      if (touch) {
        const [from, to] = by > 2 ? [40, 110] : by > 1 ? [100, 100 * by] : [150, 30], at = (r) => [[x - r, y], [x + r, y]];
        await send('touchStart', ...at(from)); for (let i = 1; i <= 6; i++) { await send('touchMove', ...at(from + (to - from) * i / 6)); await me.wait(12); } if (rests) await me.wait(160); await send('touchEnd');
      } else { await page.mouse.move(x, y); for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, by > 1 ? -100 : 200); await me.wait(15); } }
      await me.wait(80); await me.still();
    },
    jet: (i) => page.evaluate((k) => Try.jet(k), i),
    tapJet: async (i) => { const j = await me.jet(i); if (!j.mine) throw new Error(`jet ${i} is covered`); await me.tap(...j.badge); },
    /** Press a control by its name; it has to be there, in sight and with nothing over it. */
    press: async (label, within) => {
      const find = () => me.ask(([l, w]) => Try.at(l, w), [label, within]);
      await find(); await me.wait(/^(Play|Pause)/.test(label) ? 320 : 20); // sooner than that a hand means a key of the deck as it was before it changed by itself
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
    /** Do something, and see that nothing that stood there before has moved, `but` for one thing. */
    steady: async (what, act, but = '') => {
      const frame = () => me.ask(() => Try.frame()), a = await frame(), out = await act(), b = await frame();
      const moved = Object.keys(a).filter((k) => k in b && a[k] !== b[k] && k !== but);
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
    await me.shoot('jet'); await me.ask(() => tenet.select(null)); const { badge } = await me.jet(4), { time: was } = (await me.state()).jets[4];
    await me.down(...badge); await me.wait(600); await me.up(); await me.wait(30); const s = await me.state();
    me.ok('a press that is held chooses a jet and leaves its time as it is', s.jets[4].time === was && s.selected === s.jets[4].id && await me.has('Remove'), [was, s.jets[4].time, s.selected]);
    const told = await me.ask(() => { // in Chrome a screen reader's press is a mouse's on the jet itself, at no place
      const g = document.querySelectorAll('.jet')[3], send = (type) => g.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true })); send('pointerdown'); send('pointerup'); return +g.dataset.id; }), then = await me.state();
    me.ok('a screen reader’s press turns the jet that it names, and stirs nothing', then.selected === told && then.stirs.length === s.stirs.length && then.jets.every((j, i) => (j.time !== s.jets[i].time) === (j.id === told)), [told, then.selected, then.stirs.length]);
    const under = await me.ask(() => { const e = document.querySelectorAll('.jet .hit')[3], b = Try.box(e), send = (pointerType) => { e.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 40, pointerType, clientX: b.x + b.w / 2, clientY: b.y + b.h / 2 })); return document.querySelectorAll('.jet.under').length; }; return [send('mouse'), send('touch')]; });
    me.ok('a jet stands out under a mouse, and not where a finger has gone over it', under.join() === '1,0', under);
    for (const i of [0, 1, 3, 4, 5]) { await me.tapJet(i); await me.layout(`with jet ${i} chosen`); }
  },
  async 'jets are moved and aimed'(me) {
    const a = await me.jet(0), away = async () => { await me.wait(180); return me.ask(() => getComputedStyle(document.querySelector('.jetcard')).opacity); };
    const hidden = await me.drag(a.badge, [a.badge[0] - 0.2 * a.unit, a.badge[1] - 0.12 * a.unit], away), b = await me.jet(0);
    me.ok('a drag moves a jet and does not turn it round', Math.hypot(b.x - a.x + 0.2, b.y - a.y - 0.12) < 0.02 && b.time === a.time, { x: b.x - a.x, y: b.y - a.y });
    me.ok('the card is out of the way while a jet is dragged', hidden === '0', hidden);
    await me.layout('after a drag');
    const to = [b.badge[0] - 90, b.badge[1] - 20];
    await me.drag([b.ring[0] + 13, b.ring[1] - 13], to); // a finger is not on the point
    const c = await me.jet(0), want = await me.ask(([x, y]) => {
      const r = tenet.el.getBoundingClientRect(), [px, py] = tenet.toPlane(x - r.left, y - r.top), j = tenet.state.jets[0];
      return Math.atan2(py - j.y, px - j.x);
    }, to);
    me.ok('its ring aims it', Math.abs(Math.sin(c.angle - want)) < 0.02 && c.x === b.x && c.time === b.time, { angle: c.angle, want });
    await me.ready();
  },
  async 'zoom'(me) {
    const r = await me.ask(() => Try.box(tenet.el)), x = r.x + r.w / 2, y = r.y + r.h / 2, middle = () => me.ask(() => tenet.toPx(0, 0));
    const rest = () => me.wait(160); // a hand that rests before it lets go
    await me.zoom(x, y, 3); const { zoom } = await me.state(); me.ok('it zooms in', zoom > 1.5, zoom);
    const a = await middle(); await me.drag([x, y], [x + 60, y + 30], rest); const b = await middle();
    me.ok('a drag beside the jets moves the view', Math.abs(b[0] - a[0] - 60) < 3 && Math.abs(b[1] - a[1] - 30) < 3, [b[0] - a[0], b[1] - a[1]]);
    const { zoom: near } = await me.state(), link = await me.link(), way = 'Whole picture';
    me.ok('the link says which part is looked at', new RegExp(`&view=[-\\d.]+,[-\\d.]+,${+near.toFixed(3)}$`).test(link), link);
    await me.layout('zoomed in'); await me.press(way); await me.still(); const s = await me.state();
    me.ok('a press brings the whole picture back, and the button goes', s.zoom === 1 && !s.view && !(await me.has(way)), s.view);
    await me.zoom(x, y, 3); await me.zoom(x, y, 0.2); me.ok('it zooms out again by hand', (await me.state()).zoom === 1 && !(await me.has(way)));
    // a flick runs on, and a press on a picture that runs only stops it
    await me.zoom(x, y, 3); await me.down(x - 60, y); for (let i = 1; i <= 8; i++) { await me.move(x - 60 + 9 * i, y); await me.wait(12); } await me.up();
    const c = await middle(); await me.pictures(8); const d = await middle(); await me.tap(x, y); const e = await middle(); await me.wait(200); const f = await middle();
    me.ok('a flick runs on', d[0] - c[0] > 15 && Math.abs(d[1] - c[1]) < 3, [d[0] - c[0], d[1] - c[1]]); me.ok('and a press stops it, and stirs nothing', Math.abs(f[0] - e[0]) < 0.01 && !(await me.state()).stirs.length, [e[0], f[0]]);
    await me.tap(x + 40, y + 40); await me.tap(x + 40, y + 40); await me.wait(60); await me.still(); const g = await me.state();
    me.ok('pressed twice the whole picture comes back, and no stir is left', g.zoom === 1 && !g.stirs.length, { zoom: g.zoom, stirs: g.stirs });
    if (me.touch) { // the finger that stays when the other one leaves goes on with the picture
      await me.zoom(x, y, 1.5); const { zoom: rested } = await me.state(); await me.zoom(x, y, 0.2); await me.zoom(x, y, 1.5, false); const { zoom: ran } = await me.state(); await me.zoom(x, y, 0.2);
      me.ok('two fingers that rest before they leave zoom by as much as they parted, and quick ones run on', Math.abs(rested - 1.5) < 0.03 && ran > 1.58, [rested, ran]);
      await me.zoom(x, y, 3); await me.fingers([x - 50, y], [x + 50, y]); await me.ask(() => Try.lift()); const p = await middle();
      for (let i = 1; i <= 5; i++) { await me.move(x - 50 + 8 * i, y + 4 * i); await me.wait(30); } await rest(); await me.up(); await me.still(); const q = await middle();
      me.ok('after a pinch the finger that stays moves the picture', Math.abs(q[0] - p[0] - 40) < 4 && Math.abs(q[1] - p[1] - 20) < 4, [q[0] - p[0], q[1] - p[1]]); await me.zoom(x, y, 0.2);
      const { jets } = await me.state(), low = jets.reduce((a, j, i) => (j.y < jets[a].y ? i : a), 0); // on a phone the card has to go beneath the button that has come
      await me.tapJet(low); await me.zoom(x, y, 1.2); await me.layout('with the lowest jet chosen, a little zoomed in'); await me.zoom(x, y, 0.2); await me.ask(() => tenet.select(null));
      return;
    }
    await me.zoom(x, y, 3); await me.key('0'); await me.still(); me.ok('and 0 brings the whole picture back', (await me.state()).zoom === 1);
    const glide = await me.ask(async ([x, y]) => { // one notch
      const all = [tenet.zoom]; tenet.el.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, wheelDeltaY: 120, clientX: x, clientY: y, cancelable: true, bubbles: true }));
      for (let i = 0; i < 45; i++) { await new Promise(requestAnimationFrame); all.push(tenet.zoom); }
      return { to: all.at(-1), most: Math.max(...all.slice(1).map((v, i) => v / all[i])) };
    }, [x, y]);
    me.ok('a notch of the wheel glides', Math.abs(Math.log(glide.to) - 0.14) < 1e-6 && glide.most < 1.05, glide); await me.key('0'); await me.wait(300); await me.still();
    /** Two fingers that slide on a trackpad, as Chrome tells of them; the last pictures of it have no sideways part. */
    const slide = (n, dx, dy) => me.ask(([n, dx, dy, x, y]) => {
      for (let i = 0; i < n; i++) for (const deltaX of [dx, 0]) tenet.el.dispatchEvent(new WheelEvent('wheel', { deltaX, deltaY: dy, wheelDeltaX: -3 * deltaX, wheelDeltaY: -3 * dy, clientX: x, clientY: y, cancelable: true, bubbles: true }));
    }, [n, dx, dy, x, y]);
    await slide(5, 3, 4); me.ok('a slide on a trackpad leaves the whole picture as it is', (await me.state()).zoom === 1); await me.wait(300); // the next wheel is another hand's work
    await me.zoom(x, y, 3); const from = await me.state(), p = await middle(); await slide(5, 3, 4); const q = await middle();
    me.ok('and moves a part of it, and never zooms', (await me.state()).zoom === from.zoom && Math.abs(q[0] - p[0] + 15) < 1 && Math.abs(q[1] - p[1] + 40) < 1, [q[0] - p[0], q[1] - p[1]]);
    await me.key('0'); await me.still();
    const pinch = await me.ask(([x, y]) => [['start', 1, 0], ['change', 1.3, 0], ['change', 1.6, 0], ['start', 1, 0], ['change', 1, 6], ['change', 1.8, 0], ['change', 1, 9], ['change', 2, 0], ['end', 2, 0], ['end', 1, 9]].map(([kind, scale, rotation]) => { // the fingers turn a little too, which comes as a second run
      tenet.el.dispatchEvent(Object.assign(new Event(`gesture${kind}`, { cancelable: true, bubbles: true }), { scale, rotation, clientX: x, clientY: y })); return tenet.zoom;
    }), [x, y]);
    me.ok('a pinch as Safari on a Mac tells of it zooms too, without a leap', Math.abs(pinch.at(-1) - 2) < 1e-9 && pinch.every((v, i) => v >= (pinch[i - 1] ?? 1) - 1e-9), pinch); await me.key('0'); await me.wait(300); await me.still();
    await me.ask(async ([x, y]) => { for (let i = 0; i <= 10; i++) { const kind = i === 0 ? 'start' : i === 10 ? 'end' : 'change'; tenet.el.dispatchEvent(Object.assign(new Event(`gesture${kind}`, { cancelable: true, bubbles: true }), { scale: 1 + 0.05 * Math.min(i, 9), rotation: 0, clientX: x, clientY: y })); if (i < 9) await new Promise(requestAnimationFrame); } }, [x, y]); await me.still(); const { zoom: ran } = await me.state();
    me.ok('and runs on when it lets go', ran > 1.5, ran); await me.key('0'); await me.wait(300); await me.still();
    await me.tapJet(3); const card = () => me.ask(() => ({ ...Try.box(document.querySelector('.jetcard')), jet: Try.jet(3).badge })), first = await card();
    for (let i = 0; i < 2; i++) await me.zoom(...first.jet, 3); await me.wait(200); // about itself, so that it stays where it is
    const a1 = await card(); await slide(10, Math.round((a1.jet[0] - a1.x - a1.w / 2) / 10), Math.round((a1.jet[1] - a1.y - a1.h / 2) / 20)); await me.wait(300); // to the middle of its card
    const b1 = await card(); await me.layout('with a jet chosen and zoomed in'); me.ok('the card steps aside for a jet that slides under it', b1.x !== a1.x || b1.y !== a1.y, [a1, b1]);
    for (let i = 0; i < 2; i++) await me.zoom(x, y, 0.2); await me.layout('and zoomed out'); me.ok('and the whole picture is there', (await me.state()).zoom === 1);
    // the outermost jets are moved in: the picture does not close in, and the link shows the part that he looks at
    const { width, height } = me.device.viewport, unit = async () => (await me.jet(0)).unit, was = await unit();
    await me.ask(() => { tenet.select(null); for (const j of tenet.state.jets.slice()) tenet.edit(j.id, { x: 0.7 * j.x, y: 0.7 * j.y }); });
    await me.page.setViewportSize({ width, height: height - 2 }); await me.wait(100); const then = await unit(); await me.page.setViewportSize({ width, height }); await me.wait(100);
    me.ok('when the jets are moved in and the window changes a little the picture stays as large as it was', Math.abs(then / was - 1) < 0.02, [was, then]);
    await me.zoom(x, y, 3); const part = (one) => one.ask(() => [...tenet.toPlane(0, 0), ...tenet.toPlane(tenet.el.clientWidth, tenet.el.clientHeight)]), here = await part(me), other = await me.twin(), there = await part(other);
    me.ok('and the link shows the same part of it', here.every((v, i) => Math.abs(v - there[i]) < 1e-3), [here, there]); await other.context.close(); await me.zoom(x, y, 0.2);
    await me.choices(true); await me.press('Reset');
  },
  async 'the view he chose'(me) {
    await me.choices(!me.phone); const { x, y, w, h } = await me.ask(() => Try.box(tenet.el)), corner = () => me.ask(() => tenet.toPlane(0, 0));
    await me.zoom(x + w / 2, y + 0.12 * h, 3); const was = await corner(); await me.choices(me.phone); await me.wait(60); await me.choices(!me.phone); await me.wait(60); const is = await corner();
    me.ok('is there again when the choices have been opened and closed', was.every((v, i) => Math.abs(v - is[i]) < 1e-6), [was, is]); await me.ask(() => tenet.home()); await me.still();
  },
  async 'the ink is that of the jets'(me) {
    await me.choices(true); const ink = (id) => me.ask((one) => tenet.edit(tenet.state.jets[0].id, { ink: one }), id);
    await me.press('Pair'); await me.ready(); await ink('emerald'); await me.press('Reset'); await ink('rose'); await me.ready(); await (await me.twin()).context.close(); // the same film, of jets with other names
  },
  async 'a take starts again'(me) {
    await me.go('#p=pair&t=5.5'); await me.ready();
    const all = await me.ask(async () => { // the moment and the light of each picture, until it is well under way again
      const seen = []; tenet.play(); while (seen.length < 600 && !(tenet.now > 0.5 && tenet.now < 3)) { await new Promise(requestAnimationFrame); const p = await Try.picture(); seen.push([tenet.now, p.reduce((a, b) => a + b, 0) / p.length]); }
      tenet.pause(); return seen;
    }), full = all.at(-1)[1], i = all.findIndex(([t], k) => k && t < all[k - 1][0]);
    me.ok('out of the dark, and without a flash', i > 0 && all[i][1] < 0.4 * full && all.every(([, v], k) => Math.abs(v - (all[k - 1]?.[1] ?? v)) < 0.4 * full), all.slice(Math.max(0, i - 4), i + 6).map(([t, v]) => [+t.toFixed(2), +(v / full).toFixed(2)]));
    await me.go('#p=star'); await me.ready(); await me.ask(() => tenet.pause());
  },
  /** On a chip for which it has to be drawn coarser while it moves. */
  async 'it comes to rest'(me) {
    await me.ready(); const steps = await me.ask(async () => {
      const frame = () => new Promise(requestAnimationFrame), all = [];
      Object.defineProperty(tenet.pace, 'fine', { configurable: true, get: () => 0.6 }); tenet.play(); await Try.until('it is drawn coarser', () => tenet.drawn === 0.6);
      tenet.pause(); for (let i = 0; i < 60; i++) { await frame(); all.push(tenet.drawn); }
      const { scale } = tenet.pace; Object.defineProperty(tenet.pace, 'fine', { configurable: true, get: () => scale }); return all;
    });
    me.ok('when it stops the ink grows finer by small steps', steps.at(-1) === 1 && steps.every((v, i) => v / (steps[i - 1] ?? 0.6) < 1.05), steps.slice(0, 20));
  },
  async 'a drag is followed'(me) {
    await me.ready(); const { badge: [x, y], unit } = await me.jet(3);
    await me.ask(() => { tenet.pause(); tenet.seek(2); Try.films = []; tenet.on((kind) => { if (kind === 'film') Try.films.push([tenet.film.setup.K, Math.round(performance.now())]); }); });
    await me.down(x, y);
    let films = [];
    for (let i = 1, t = Date.now(); films.length < 6 && Date.now() - t < 20000; i++) { // the hand never rests, and never comes back to where it was
      await me.move(x + 0.15 * unit * Math.sin(i / 9), y - 0.1 * unit * (1.3 - Math.cos(i / 9)));
      if (i % 5 === 0) films = await me.ask(() => Try.films.slice());
    }
    await me.up(); await me.ready(); const { slices } = await me.film();
    const clock = await me.ask(() => { tenet.play(); return Try.clock(); }); await me.ask(() => tenet.pause()); me.ok('and then the clock runs once a frame, as before', clock < 1.1, clock);
    me.ok('while a jet is dragged films keep coming, in drafts', films.length >= 6 && films.every(([k]) => k < slices), { films, slices });
    if (process.env.TIMES) console.log(`${me.device.id}, films while a jet is dragged, in ms: ${films.map(([, t]) => t - films[0][1])}`);
    await (await me.twin()).context.close();
  },
  async 'the card'(me) {
    if (!(await me.state()).selected) await me.tapJet(1);
    const id = (await me.state()).selected, mine = async () => (await me.state()).jets.find((j) => j.id === id), press = (name) => me.press(name, '.jetcard');
    for (const [name, time] of [['Forward', 1], ['Both ways', 0], ['Backward', -1]]) {
      await me.steady(`${name} is pressed`, () => press(name)); me.ok(`${name} is taken`, (await mine()).time === time);
    }
    for (const ink of INK_IDS) { await press(INKS[ink].name); me.ok(`${ink} is taken`, (await mine()).ink === ink); }
    const seen = [];
    for (let i = 0; i < 4; i++) { const { rounds } = await mine(); await press(rounds === 1 ? '1 puff' : `${rounds} puffs`); seen.push((await mine()).rounds); }
    me.ok('the puffs go from 1 to 4', [...seen].sort().join() === '1,2,3,4', seen);
    await press('Remove'); me.ok('a jet is removed, and its card with it', !(await mine()) && !(await me.has('Remove')));
  },
  async 'a stir'(me) {
    const r = await me.ask(() => Try.box(tenet.el)), x = r.x + r.w / 2, y = r.y + r.h / 2, stirs = async () => (await me.state()).stirs;
    await me.steady('the fluid is stirred', () => me.tap(x, y)); const a = await stirs();
    me.ok('a press on the fluid stirs it now', a.length === 1 && Math.hypot(a[0].x, a[0].y) < 0.02, a);
    await me.tap(x, y); me.ok('a press on the curl takes the stir away', !(await stirs()).length);
    await me.ask(() => { for (let i = 0; i < 6; i++) tenet.stir(0.12 * i - 0.3, 0.35); }); const six = JSON.stringify(await stirs()); await me.tap(x, y); await me.tap(x, y); me.ok('a double press leaves six stirs as they were', JSON.stringify(await stirs()) === six); await me.ask(() => tenet.calm());
    if (!me.touch) { // the mouse draws the picture on by a curl
      await me.tap(x, y); await me.zoom(x, y, 3); await me.drag([x, y], [x + 60, y + 30]); await me.still(); const { playing } = await me.state(); await me.key('Space'); const s = await me.state();
      me.ok('after a drag that began on a curl the keys are the film’s', s.stirs.length === 1 && s.playing !== playing, [s.stirs.length, playing, s.playing]); await me.ask(() => { tenet.pause(); tenet.calm(); }); await me.key('0'); await me.wait(300); await me.still();
    }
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
    await me.steady('it is reset', () => me.press('Reset')); const s = await me.state();
    const back = s.preset === 'star' && s.jets.length === 6 && s.jets.every((j, i) => j.time === (i % 2 ? -1 : 1));
    me.ok('Reset brings the arrangement back, and goes', back && !(await me.has('Reset')));
  },
  async 'every choice'(me) {
    for (const [id, { name, jets, wrap }] of Object.entries(PRESETS)) {
      const b = await me.press(name), s = await me.state();
      me.ok(`${id} is taken`, s.preset === id && b.on && s.jets.length === jets().length && s.wrap === wrap, s.preset);
      await me.ready(); const film = await me.film();
      me.ok(`${id} has one flow in water`, s.medium === 'water' && film.settled && film.blur === 0 && !film.word, film);
    }
    await me.press('Pair'); await me.ready(); // two jets are soon solved
    const every = (key) => [key, Object.keys(CHOICES[key].of)];
    const all = [['medium', ['honey', 'ideal']], every('wrap'), ['medium', ['water']], every('wrap'), every('cue'), every('meet')];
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
    await me.press('Star'); await me.press(CHOICES.medium.of.ideal); await me.ready(); await me.press(CHOICES.meet.of.hands); const { cancel } = CHOICES.meet.of, meeting = `[aria-label="${CHOICES.meet.name}"]`;
    await me.steady('a look is chosen that nothing shows', () => me.press(cancel)); const none = await me.note(meeting);
    await me.press('Water'); me.ok('and the words go when what they were about changes', !(await me.note(meeting)), await me.note(meeting)); await me.ready(); await me.press(CHOICES.meet.of.hands); await me.press(cancel);
    me.ok('where no drop is claimed twice annihilation says that nothing shows it, and elsewhere it does not', none === 'Nothing here shows it' && !(await me.note(meeting)), [none, await me.note(meeting)]);
    await me.layout('after every choice');
    const s = await me.state(); await me.press('Star'); const t = await me.state();
    me.ok('another arrangement leaves his choices as they are', Object.keys(CHOICES).every((k) => t[k] === s[k]));
  },
  async 'he changes his mind'(me) {
    await me.choices(true); await me.press('Pair'); for (const name of ['Water', 'Take']) await me.press(name); await me.ready();
    const table = () => me.ask(() => ({ slices: tenet.film.setup.K, bits: new Uint32Array(tenet.film.table.buffer).reduce((sum, v) => (Math.imul(sum, 31) + v) | 0, 0) })), want = await table();
    // as on a machine on which a film takes long: a draft of it is shown first. Each time another film is wished for, then a third, and then the first again
    await me.ask(() => { Try.answer = { ms: 900 }; }); const seen = [];
    for (const [i, gap] of [0, 15, 40, 90, 200, 400].entries()) {
      await me.ask(async ([gap, turn]) => {
        const wait = () => new Promise((f) => { setTimeout(f, gap); }), jets = () => tenet.state.jets, was = structuredClone(jets());
        tenet.edit(jets()[0].id, { angle: was[0].angle + turn }); await wait(); tenet.edit(jets()[1].id, { angle: was[1].angle - turn }); await wait();
        tenet.set({ jets: was, stirs: [], preset: 'pair' });
      }, [gap, 0.2 + 0.01 * i]);
      await me.ready(); await me.wait(120); await me.ready(); seen.push(await table());
    }
    me.ok('the film on show is the one of the jets that are seen, and a whole one', seen.every((one) => JSON.stringify(one) === JSON.stringify(want)), [want, ...seen]);
    await me.ask(async () => { // and so with one that has never been solved
      const [a, b] = tenet.state.jets, was = b.angle; tenet.edit(a.id, { angle: a.angle + 0.31 }); await new Promise((f) => { setTimeout(f, 15); });
      tenet.edit(b.id, { angle: was + 0.4 }); await new Promise((f) => { setTimeout(f, 15); }); tenet.edit(b.id, { angle: was });
    });
    await me.ready(); await me.ask(() => { Try.answer = null; Object.assign(tenet.film, { ms: 0 }); }); await (await me.twin()).context.close();
  },
  async 'what he made is not lost'(walker) {
    const me = await openAt(walker.browser, walker.device, walker.url); Object.assign(me, { browser: walker.browser }); await me.ready(); await me.ask(() => tenet.pause()); // a first visit
    await me.choices(true); const mine = 'My jets', again = 'Reset', jets = async () => JSON.stringify((await me.state()).jets.map(({ id, ...j }) => j));
    await me.press('Cross'); me.ok('a ready arrangement has nothing to bring back or to start again', !(await me.has(again)));
    await me.ask(() => tenet.edit(tenet.state.jets[0].id, { rounds: 3 })); const made = await jets();
    await me.press('Wheel'); await me.steady('his jets are brought back', () => me.press(mine), 'plane'); me.ok('another arrangement does not lose his jets', await jets() === made && await me.has(again) && !(await me.has(mine)));
    await me.press(again); me.ok('nor does Reset', (await me.state()).preset === 'cross' && await me.has(mine)); await me.press(mine); me.ok('from which they come back too', await jets() === made);
    await me.press(again); for (let i = 0; i < 3; i++) await me.ask(() => tenet.flip(tenet.state.jets[1].id)); me.ok('a jet turned three times is as it was', !(await me.has(again)));
    const stirred = async () => { await me.press('Wheel'); await me.ask(() => tenet.stir(0.1, 0.1, 2)); };
    await stirred(); await me.layout('with all that can be done with the jets'); await me.steady('Calm goes, and Reset with it', () => me.press('Calm'));
    await stirred(); const wheel = await jets(); await me.steady('Reset goes, and Calm with it', () => me.press(again)); await me.press('Pair'); await me.press(mine); me.ok('an arrangement that he only stirred does not take their place', await jets() === made);
    await me.press('Wheel'); await me.ask(() => tenet.edit(tenet.state.jets[0].id, { rounds: 4 })); const second = await jets(); await me.press('Comets'); await me.press('Star'); await me.press('Play backward');
    const turns = []; for (let i = 0; i < 4; i++) { await me.press(mine); turns.push(await jets()); } const s = await me.state();
    me.ok('two of his own come in turn, then the one that he only stirred, and so round', turns.join() === [second, made, wheel, second].join(), turns.map((one) => [second, made, wheel].indexOf(one))); me.ok('and leave the choices he has made since', s.cue === 'comets' && s.dir === -1, [s.cue, s.dir]);
    await me.press('Plain'); await me.press('Play forward'); await me.ask(() => tenet.pause());
    await me.go('#p=mirror'); await me.press(mine); me.ok('a link that is typed over them does not lose them', [made, second].includes(await jets()));
    await me.go('#p=cross&medium=honey&cue=arrows'); await me.press(mine); const t = await me.state(); me.ok('and they do not come back in the look of that link', t.medium === 'water' && t.cue === 'colour', [t.medium, t.cue]);
    await me.wait(400); const next = await openAt(me.browser, me.device, `${me.url}#p=pair`, { context: me.context }); await next.ready(); await next.choices(true);
    const kept = []; for (let i = 0; i < 2 && await next.has(mine); i++) { await next.press(mine); kept.push(JSON.stringify((await next.state()).jets.map(({ id, ...j }) => j))); }
    me.ok('nor does one that opens the next visit', [made, second].every((one) => kept.includes(one)), kept.length);
    await next.press('Wheel'); await next.ask(() => tenet.edit(tenet.state.jets[2].id, { rounds: 1 })); const third = JSON.stringify((await next.state()).jets.map(({ id, ...j }) => j)); await next.wait(450); await next.page.close();
    await me.press('Star'); await me.wait(450); const later = await openAt(me.browser, me.device, me.url, { context: me.context }); await later.ready(); await later.choices(true); // the older page has gone on, and written last
    const all = []; for (let i = 0; i < 4 && await later.has(mine); i++) { await later.press(mine); all.push(JSON.stringify((await later.state()).jets.map(({ id, ...j }) => j))); }
    me.ok('and two pages of the app at once lose nothing of each other', [made, second, third].every((one) => all.includes(one)), all.length); await me.context.close();
    const guest = await openAt(me.browser, me.device, `${me.url}#${RECIPES[0].link}`); await guest.ready(); await guest.choices(true); // somebody who has made nothing
    for (const { link } of RECIPES.slice(1, 4)) await guest.go(`#${link}`); me.ok('links that are opened one after another are not his jets', !(await guest.has(mine)));
    const last = JSON.stringify((await guest.state()).jets.map(({ id, ...j }) => j)); await guest.press('Wheel'); await guest.press(mine);
    me.ok('but one that a ready arrangement took the place of comes back', JSON.stringify((await guest.state()).jets.map(({ id, ...j }) => j)) === last); await guest.context.close();
    const round = await openAt(me.browser, me.device, me.url); await round.ready(); await round.choices(true); const own = [], seen = async () => { const { jets, stirs } = await round.state(); return JSON.stringify([jets, stirs].map((list) => list.map(({ id, ...one }) => one))); };
    await round.ask(() => tenet.stir(0.1, 0.1, 2)); own.push(await seen()); for (const name of ['Cross', 'Pair']) { await round.press(name); await round.ask(() => tenet.flip(tenet.state.jets[0].id)); own.unshift(await seen()); }
    await round.press('Galaxy'); const came = []; for (let i = 0; i < 6; i++) { await round.press(mine); came.push(own.indexOf(await seen())); }
    me.ok('three of his own come round and round, and so does the one that he only stirred', came.join() === '0,1,2,0,1,2', came);
    await round.go(`#${RECIPES[0].link}`); const friend = await seen(), over = []; for (let i = 0; i < 5; i++) { await round.press(mine); over.push(await seen()); } me.ok('jets that a link brought come back too when My jets has taken their place', over.includes(friend));
    for (const name of ['Wheel', 'Galaxy', 'Mill']) { await round.press(name); await round.ask(() => tenet.stir(0.1, 0.1, 2)); } const two = await seen(); await round.press('Cross'); for (let i = 0; i < 9 && await seen() !== two; i++) await round.press(mine);
    await round.ask(() => tenet.stir(-0.2, 0.1, 2)); const three = await seen(), list = async () => (await round.ask(() => JSON.parse(localStorage.getItem('tenet.jets')).mine)).map((x) => x.link); await round.wait(450);
    me.ok('one that he goes on stirring does not wait there in its older form', two !== three && (await list()).every((link) => !link.startsWith('p=mill')), await list());
    await round.press('Mill'); await round.ask(() => tenet.stir(0.3, 0.3, 1)); await round.press(again); const back = []; for (let i = 0; i < 9; i++) { await round.press(mine); back.push(await seen()); } me.ok('and when he begins it anew it is another one', back.includes(three) && own.every((one) => back.includes(one)));
    const beside = await openAt(me.browser, me.device, `${me.url}#p=pair`, { context: round.context }); await beside.ready(); await beside.choices(true); await round.press('Star'); await round.wait(450); await beside.press('Comets'); await beside.wait(450); const waits = (await list()).length;
    for (let i = 0; i < 3; i++) { await round.ask((n) => tenet.flip(tenet.state.jets[n].id), i); await round.wait(450); await beside.press(i % 2 ? 'Comets' : 'Arrows'); await beside.wait(450); }
    me.ok('what another page has on show waits once, as it shows it last', (await list()).length === Math.min(8, waits + 1), [waits, (await list()).length]); await beside.page.close();
    const newer = await openAt(me.browser, me.device, me.url, { context: round.context }); await newer.ready(); await newer.choices(true); await newer.press('Wheel'); await newer.press('Honey'); await newer.wait(450);
    await round.page.goto('about:blank'); await newer.page.close(); const visit = await openAt(me.browser, me.device, me.url, { context: round.context }); await visit.ready(); const { preset, medium } = await visit.state();
    me.ok('an older page that is left behind the newer one does not change what the next visit shows', preset === 'wheel' && medium === 'honey', [preset, medium]); await round.context.close();
  },
  async 'his choices stay his'(me) {
    let context = null; const wraps = [];
    for (const presses of [['Pair'], ['Star', 'Take'], ['Cross']]) { // three visits, the first with nothing kept
      const page = await openAt(me.browser, me.device, me.url, { context }); context = page.context; await page.ready(); await page.choices(true);
      if (presses[0] === 'Star') await page.tap(...await page.ask(() => { const row = document.querySelector('[aria-label="Time"]'); row.scrollIntoView({ block: 'center', behavior: 'instant' }); const b = Try.box(row); return [b.x + b.w - 8, b.y + b.h / 2]; })); // beside the chips, and not so close that a finger is led to one
      for (const name of presses) { await page.press(name); wraps.push((await page.state()).wrap); }
      await page.wait(450); await page.page.close();
    }
    await context.close();
    me.ok('after a new visit too an arrangement brings its own time, until he chooses one', wraps.join() === 'take,loop,take,take', wraps);
  },
  async 'one flow is not always found'(me) {
    await me.choices(true); await me.press('Pair');
    for (const [answer, word] of [[{ blur: 0.2 }, 'Approximate'], [{ blur: 0.3, settled: false }, 'Unsolved']]) {
      await me.ready(); await me.ask((a) => { Try.answer = a; tenet.stir(0.1, 0.1, a.blur * 10); }, answer); await me.ready();
      me.ok(`“${word}” is said when it is so`, (await me.film()).word === word, await me.film());
      await me.layout(`with “${word}”`); await me.shoot(word.toLowerCase().replace(' ', '-'));
      await me.ask(() => { Try.answer = null; }); await me.press('Calm'); await me.ready();
      me.ok('and goes when it is not', !(await me.film()).word, await me.film());
    }
  },
  async 'the block of time'(me) {
    const b = await me.steady('the block of time is opened', () => me.press('Block of time')); me.ok('the block of time is on', b.on && (await me.state()).block);
    const cut = await me.ask(() => Try.at('Where the cut lies')); await me.wait(150); // the list went to it, and a finger that comes down while it still moves only stops it
    await me.tap(cut.x + 0.25 * cut.w, cut.y); me.ok('its cut is moved', Math.abs((await me.state()).cut - 0.5) < 0.12, (await me.state()).cut);
    if (me.touch && await me.ask(() => { const list = document.querySelector('.choices'); return list.scrollTop > 60; })) { // where the choices scroll under it
      const { cut: was } = await me.state(), { x, y, w } = await me.ask(() => Try.at('Where the cut lies')), top = () => me.ask(() => document.querySelector('.choices').scrollTop), a = await top();
      await me.down(x - 0.3 * w, y); for (let i = 1; i <= 8; i++) { await me.move(x - 0.3 * w, y + 7 * i); await me.wait(16); } await me.up(); await me.wait(300);
      const { cut: is } = await me.state(), b = await top(); me.ok('a finger that goes down from the cut scrolls the choices, and leaves the cut', is === was && b < a, [was, is, a, b]);
    }
    await me.ready(); await me.layout('with the block of time'); await me.shoot('block');
    await me.choices(!me.phone); const r = await me.ask(() => Try.box(tenet.el)); await me.tap(r.x + r.w / 2, r.y + r.h / 4);
    me.ok('up the block is later', Math.abs((await me.state()).now - 0.75 * T) < 0.4, (await me.state()).now);
    await me.choices(true); await me.press('Block of time'); me.ok('and it is off again', !(await me.state()).block);
  },
  async 'the link'(me) {
    const { ok, press, state } = me;
    for (const name of ['Mirror', 'Honey', 'Arrows', CHOICES.meet.of.cancel, 'There and back']) await press(name);
    await me.choices(!me.phone); await me.tapJet(0); await press('Rose', '.jetcard');
    await me.ask(() => tenet.stir(0.3, -0.2, 2.2)); await press('Play backward'); await me.wait(150);
    await me.ask(() => { tenet.pause(); tenet.seek(2.5); }); await me.ready(); await me.choices(true);
    await me.steady('the link is copied', () => press('Copy link')); await me.wait(60);
    const link = await me.link(), copied = await me.ask(() => navigator.clipboard.readText());
    ok('Copy link gives this page’s address with everything in it', copied === `${me.url}#${link}`, copied);
    const other = await me.twin(); await other.shoot('link');
    ok('the address is kept', (await other.ask(() => location.hash)) === `#${link}`);
    await other.context.close(); await me.wait(400);
    const back = await openAt(me.browser, me.device, me.url, { context: me.context }); await back.ready();
    ok('with no address, what he had last is there', await back.link() === link, await back.link());
    await back.choices(true); ok('and Reset still knows the arrangement', await back.has('Reset'));
    await back.press('Reset'); ok('which it brings back', (await back.state()).preset === 'mirror'); await back.page.close();
  },
  async 'the clipboard refuses'(me) {
    await me.choices(true); await me.page.waitForFunction(() => !!Try.at('Copy link'), null, { polling: 50 }); // “Copied” stood there for a while
    await me.ask(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('no')); });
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
      await me.choices(true); ok('and gives it back', await w() === a);
      const other = await openAt(me.browser, me.device, me.url); await other.ready(); await other.page.setViewportSize({ width: 820, height: 600 }); await other.wait(100);
      const open = await other.isOpen(); await other.press('Choices'); ok('in a window that has become smaller its button still does what it says at the first press', await other.isOpen() !== open); await other.context.close(); return;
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
    await me.ask(() => { tenet.set({ cue: 'arrows' }); location.hash = '#p=cross'; dispatchEvent(new Event('pagehide')); }); await me.wait(60); // the page writes its own address before it hears of the other
    me.ok('a link that is typed as the address is written is opened', (await me.state()).preset === 'cross', await me.state().then((x) => x.preset));
    await me.go('#p=pair&medium=honey&t=3'); await me.ready(); const r = await me.state();
    const good = r.preset === 'pair' && r.medium === 'honey' && !r.playing && Math.abs(r.now - 3) < 0.01 && !r.block && !r.stirs.length;
    me.ok('another address is opened at once', good, { preset: r.preset, now: r.now });
  },
  async 'there and back'(me) {
    await me.go('#p=pair&wrap=bounce&t=5.5'); await me.ready(); await me.press('Play forward');
    const way = () => me.ask(async () => { const a = tenet.now; await Try.until('the film moves', () => tenet.now !== a); return Math.sign(tenet.now - a); });
    await me.ask(() => Try.until('it has turned round and is on its way back', () => tenet.way < 0 && tenet.now < 5.2));
    const lit = () => me.ask(() => [...document.querySelectorAll('.deckkey')].filter((e) => e.matches('.on')).map((e) => (e === e.parentElement.firstChild ? -1 : 1)).join()), shown = await lit();
    await me.press('Play forward'); const forth = await way(), then = await lit(); await me.press('Play backward'); const back = await way();
    me.ok('half-way back in a film that goes there and back, each key plays the way it says, and the one that is lit says how it runs', shown === '-1' && forth > 0 && then === '1' && back < 0, [shown, forth, then, back]);
    const late = await me.ask(async () => {
      const [ba, fo] = document.querySelectorAll('.deck .deckkey'), press = async (key) => { tenet.set({ dir: 1 }); tenet.play(); tenet.seek(5.5); await Try.until('it turns round', () => tenet.way < 0); key.click(); return tenet.playing ? tenet.way : 0; }; // it has run for a while: a key that follows sooner means what it said before the film began
      return [await press(ba), await press(fo)];
    });
    me.ok('a key that is pressed just as the film turns round by itself does what it said before', late.join() === '-1,0', late); await me.ask(() => { tenet.set({ dir: 1 }); tenet.pause(); });
  },
  async 'two fingers over a slider'(me) {
    const slide = (where, dx) => me.ask(async ([where, dx]) => { // as a trackpad tells of them
      const e = document.querySelector(where), { x, y, w, h } = Try.box(e);
      for (let i = 0; i < 10; i++) { e.dispatchEvent(new WheelEvent('wheel', { deltaX: -dx / 10, wheelDeltaX: 3 * dx / 10, clientX: x + w / 2, clientY: y + h / 2, cancelable: true, bubbles: true })); await new Promise(requestAnimationFrame); }
      return { now: tenet.now, playing: tenet.playing, cut: tenet.state.cut ?? 0, wide: document.querySelector('.deckbar').clientWidth };
    }, [where, dx]);
    await me.go('#p=pair&t=1'); await me.ready(); await me.press('Play forward'); await me.wait(60); const a = await me.state(), b = await slide('.deck', 80); await me.wait(400); const c = await me.state();
    me.ok('two fingers over the deck slide the time, and hold the film while they do', !b.playing && Math.abs(b.now - a.now - T * 80 / b.wide) < 0.4 && c.playing, { from: a.now, ...b, then: c.playing });
    const held = await me.ask(async () => { // he plays and pauses it while the slide still runs on
      const e = document.querySelector('.deck'), { x, y, w, h } = Try.box(e); tenet.play();
      for (let i = 0; i < 6; i++) { e.dispatchEvent(new WheelEvent('wheel', { deltaX: -8, wheelDeltaX: 24, clientX: x + w / 2, clientY: y + h / 2, cancelable: true, bubbles: true })); await new Promise(requestAnimationFrame); }
      tenet.play(); tenet.pause(); await new Promise((f) => { setTimeout(f, 600); }); return tenet.playing;
    });
    me.ok('and one that he has paused meanwhile stays so', held === false);
    await me.ask(() => { const e = document.querySelector('.deck'), { x, y, w, h } = Try.box(e); tenet.play(); Try.slide = setInterval(() => e.dispatchEvent(new WheelEvent('wheel', { deltaX: -2, wheelDeltaX: 6, clientX: x + w / 2, clientY: y + h / 2, cancelable: true, bubbles: true })), 16); });
    await me.wait(200); const { playing } = await me.state(); await me.press('Play forward'); const on = (await me.state()).playing; await me.ask(() => clearInterval(Try.slide)); await me.wait(400);
    me.ok('and a key that is pressed while the slide still runs on does what it says', !playing && on && (await me.state()).playing, [playing, on]);
    await me.ask(() => tenet.pause()); await me.choices(true); await me.press('Block of time'); const d = await slide('.slide', 40); me.ok('and over the cut they slide the cut', d.cut > 0.2, d.cut); await me.press('Block of time');
  },
  async 'jets that lie close together'(me) {
    await me.choices(!me.phone); for (const { id, link } of RECIPES) {
      await me.go(`#${link}`); await me.ready(); const { jets } = await me.state(), wrong = [];
      for (const [i, j] of jets.entries()) {
        await me.ask(() => tenet.select(null)); await me.tap(...(await me.jet(i)).badge); const { time } = (await me.state()).jets[i];
        if (time !== (j.time === 1 ? -1 : j.time === -1 ? 0 : 1)) wrong.push(i);
      }
      me.ok(`${id}: each jet is reached by its own mark`, !wrong.length, wrong);
    }
    await me.go('#p=star'); await me.ready(); await me.ask(() => tenet.pause());
  },
  async 'a hand in the middle of something'(me) {
    const { ok } = me; await me.choices(true); await me.press('Pair'); await me.choices(!me.phone); await me.ready(); await me.ask(() => { tenet.set({ wrap: 'loop' }); tenet.play(); });
    const bar = await me.ask(() => Try.box(document.querySelector('.deckbar')));
    await me.down(bar.x + bar.w / 2, bar.y + bar.h / 2); await me.wait(50); const a = await me.state(); await me.wait(120); const b = await me.state(); await me.up(); await me.ask((n) => Try.until('the film goes on', () => tenet.now !== n), b.now); const c = await me.state();
    ok('a hand on the bar holds the film, and then it goes on', !a.playing && a.now === b.now && c.playing && c.now !== b.now, [a.now, b.now, c.now]);
    const now = async () => (await me.state()).now, along = (part) => [bar.x + part * bar.w, bar.y + bar.h / 2];
    await me.ask(() => { tenet.pause(); tenet.seek(3); }); await me.down(...along(0.25)); await me.pictures(2); const p = await now(); await me.move(...along(0.5)); await me.move(...along(0.75)); await me.pictures(2); const q = await now(); await me.up();
    ok('one that comes down beside the knob takes the film there, and draws it', Math.abs(p - 0.25 * T) < 0.25 && Math.abs(q - 0.75 * T) < 0.25 && !(await me.state()).playing, [p, q]);
    await me.ask(() => { Try.glides = setInterval(() => document.querySelector('.choices').dispatchEvent(new Event('scroll')), 16); }); await me.wait(60); await me.tap(...along(0.25)); const r = await now(); await me.ask(() => clearInterval(Try.glides));
    ok('and so does one that comes down on the bar while the list of choices still glides', Math.abs(r - 0.25 * T) < 0.25, r);
    const first = await openAt(me.browser, me.device, me.url), round = () => first.ask(() => getComputedStyle(document.querySelector('.deckbar')).outlineStyle), rounds = []; await first.ready();
    await first.down(...along(0.5)); await first.move(...along(0.6)); rounds.push(await round()); await first.up(); await first.wait(30); rounds.push(await round());
    await first.ask(() => document.querySelector('.deckbar').dispatchEvent(new FocusEvent('blur'))); rounds.push(await round()); await first.key('Meta'); rounds.push(await round()); // as when another window comes to the front: the bar is still the one that has the focus here
    await first.ask(() => document.activeElement.blur()); for (let i = 0; i < 60; i++) { await first.key('Tab'); if (await first.ask(() => document.activeElement.className === 'deckbar')) break; } rounds.push(await round()); await first.context.close();
    ok('a hand that takes the bar first of all brings no frame round it, nor do Cmd and his coming back from another window, and a key that comes to it does', rounds.join() === 'none,none,none,none,solid', rounds);
    ok('a key of the deck is what is pressed, and not its drawing, which goes when the film turns round', await me.ask(() => [...document.querySelectorAll('.deck .deckkey')].every((e) => { const { x, y, w, h } = Try.box(e); return document.elementFromPoint(x + w / 2, y + h / 2) === e; })));
    await me.ask(() => { tenet.seek(1); tenet.play(); }); await me.wait(400); await me.tap(...along(0.5)); const pause = await me.ask(() => Try.at('Pause')); if (pause) await me.tap(pause.x, pause.y); await me.wait(400);
    ok('Pause that is pressed right after a press on the bar stops the film', !!pause && !(await me.state()).playing); await me.ask(() => tenet.play());
    await me.ready(); const whole = await me.ask(() => tenet.film.table.length), room = await me.ask(() => Try.box(tenet.el)), { badge } = await me.jet(0);
    await me.drag(badge, [room.x + 3, room.y + 3]); await me.layout('with a jet in the corner');
    if (me.touch) {
      const { badge: [x, y] } = await me.jet(1); await me.down(x, y); for (let i = 1; i <= 6; i++) await me.move(x - 8 * i, y);
      await me.wait(300); const draft = await me.ask(() => tenet.film.table.length);
      await me.fingers([x - 48, y], [x - 120, y + 60]); await me.wait(60); await me.ready(); // both are still down
      ok('a second finger ends the drag, and the film is a whole one again', draft < whole && await me.ask(() => tenet.film.table.length) === whole, { draft, whole }); await me.up();
    }
    else {
      const { badge: [x, y] } = await me.jet(1), what = async () => { const { jets, selected, stirs } = await me.state(); return JSON.stringify([jets, selected, stirs]); }, was = await what();
      await me.page.keyboard.down('Control'); await me.tap(x, y); await me.page.keyboard.up('Control'); await me.move(x + 40, y + 20); ok('a press with Control is the browser’s', await what() === was);
    }
    await me.go('#j='); await me.ready(); const none = await me.state();
    await me.choices(true); await me.press('Add a jet'); await me.ready(); const one = await me.state(); ok('a picture without jets is one too, and takes a jet', !none.jets.length && one.jets.length === 1, [none.jets.length, one.jets.length]);
    await me.choices(!me.phone);
  },
  async 'the keys'(me) { if (!me.touch) await keys(me); },
};

/** Space, the arrows, Escape, and Tab through everything. */
async function keys({ page, ok, ask, key, state, press, has, ready, tapJet }) {
  const now = async () => (await state()).now, time = async (i) => (await state()).jets[i].time, playing = async () => (await state()).playing;
  await press('Star'); await ready(); await ask(() => tenet.play());
  await key('Space'); ok('space pauses', !(await playing())); await key('Space'); ok('and plays', await playing());
  for (let i = 0; i < 4; i++) await page.keyboard.down('Space'); await page.keyboard.up('Space'); ok('held down it is one press', !(await playing())); await key('Space');
  await tapJet(1); const turned = await time(1); await key('Space');
  ok('also after a jet was pressed by hand, which it leaves as it is', !(await playing()) && await time(1) === turned);
  await key('Escape'); await ask(() => tenet.seek(3));
  await key('ArrowRight'); ok('right moves the time on', Math.abs(await now() - 3.1) < 0.001, await now());
  await key('ArrowLeft'); await key('Shift+ArrowLeft');
  ok('left moves it back, and with shift by one picture', Math.abs(await now() - 3 + 1 / 60) < 0.001, await now());
  await ask(() => tenet.edit(tenet.state.jets[2].id, { rounds: 1 })); const named = () => ask(() => document.activeElement.textContent);
  await key('Tab'); await page.focus('button:text("Reset")'); await key('Enter'); const one = await named(); await key('Enter'); const two = await named(), more = await has('My jets'); await press('Star');
  ok('Reset hands the keys to My jets, and that gives them back when it goes', one === 'My jets' && two === (more ? one : 'Reset'), [one, two, more]); await page.focus('body'); await ask(() => document.activeElement.blur()); await ask(() => { tenet.pause(); tenet.seek(3 - 1 / 60); });
  await page.focus('.deckbar'); await key('ArrowRight'); const inStep = await ask(() => Math.abs(document.querySelector('.deckbar').value - tenet.now) < 0.01);
  ok('and so on the bar', inStep && Math.abs(await now() - 3.1 + 1 / 60) < 0.001, await now());
  await page.focus('.jet'); await key('Tab'); await key('Shift+Tab'); // to the first jet by the keys
  const a = await state(); await key('ArrowRight'); const b = await state();
  ok('on a jet the arrows move the jet, not the time', b.jets[0].x > a.jets[0].x && b.now === a.now);
  await key('Space'); ok('and space turns it round', await time(0) === -1 && !(await playing()));
  const still = JSON.stringify((await state()).jets); for (const k of ['Alt+ArrowUp', 'Control+ArrowLeft', 'Control+Enter', 'Control+Space']) await key(k); ok('the browser’s own keys leave it as it is', JSON.stringify((await state()).jets) === still);
  const aim = async () => (await state()).jets[0].angle, straight = await aim(); await key('Alt+BracketLeft'); const askew = await aim(); await key('Alt+BracketRight'); // on many keyboards a bracket is typed with Alt
  ok('a bracket aims it, and the other one takes that back', askew !== straight && Math.abs(await aim() - straight) < 1e-9, [straight, askew]);
  await key('Shift+BracketLeft'); const little = await aim() - straight; await key('Shift+BracketRight'); ok('and with shift by a quarter of that', Math.abs(4 * little - (askew - straight)) < 0.005 && Math.abs(await aim() - straight) < 1e-9, [askew - straight, little]);
  await key('Escape'); ok('Escape lets go of it', !(await state()).selected && await ask(() => document.activeElement === document.body));
  const seen = [], want = await ask(() => {
    const all = [...document.querySelectorAll('.jet, #app button, #app a, #app input')];
    return all.filter((e) => e.getClientRects().length && getComputedStyle(e).visibility === 'visible' && !e.closest('.jetcard')).length;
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
  for (const [what, part] of Object.entries(WALK)) if (!only.length || what === 'it opens' || only.includes(what)) await me.step(what, part);
  await me.context.close();
}
/** A screen that is not walked: how everything stands there. */
async function look(browser, device, url) {
  const me = await openAt(browser, device, url);
  await me.step('it opens', async () => {
    await me.ready(); await me.ask(() => tenet.pause()); await me.layout('at first'); await me.shoot('first');
    await me.choices(true); await me.layout('with the choices open'); await me.shoot('choices');
    await me.ask(() => tenet.edit(tenet.state.jets[0].id, { rounds: 3 })); await me.press('Wheel'); await me.ask(() => tenet.stir(0.1, 0.1, 2)); await me.layout('with all that can be done with the jets'); await me.shoot('acts'); await me.press('Star'); await me.ready();
    await me.choices(await me.ask(() => document.getElementById('app').classList.contains('wide')));
    for (const i of [5, 1]) { await me.tapJet(i); await me.layout(`with jet ${i} chosen`); }
    await me.shoot('jet');
  });
  await me.context.close();
}
/** Few jets close together, for which one flow is hard to find. The engine may learn to: then others are wanted here. */
const KNOTS = ['j=-0.07,-0.26,152,f,vermilion,0.11,3,0.9,1.4;-0.11,0.04,213,b,azure,0.9,3,0.9,1.4&wrap=take',
  'j=0.09,-0.22,308,f,vermilion,0.11,3,0.9,1.4;-0.21,-0.14,32,b,azure,0.69,2,0.9,1.4;0.11,-0.28,22,f,amber,0,1,0.9,1.4&medium=ideal&wrap=take',
  'j=0.2,0.07,191,f,vermilion,0.87,3,0.9,1.4;-0.18,0.21,75,b,azure,0.19,3,0.9,1.4;-0.19,-0.05,11,f,amber,0.07,3,0.9,1.4&medium=ideal&wrap=take'];
const BROKEN = ['#p=constructor', '#p=nothing', '#nonsense', '#j=1,2;;x,y,z,f', '#%E0%A4%A', '#p=star&medium=glue&t=never'];
async function broken(browser, url) {
  const me = await openAt(browser, deviceOf('laptop-frame'), `${url}#p=constructor`);
  await me.step('broken links', async () => {
    await me.ready();
    for (const link of BROKEN) { // the first at the start, the others typed over another address
      for (const to of link === BROKEN[0] ? [] : ['#p=pair&medium=honey&t=1', link]) await me.go(to);
      const s = await me.state();
      me.ok(`a broken link opens the first arrangement (${link})`, s.preset === 'star' && s.medium === 'water' && s.playing, s.preset);
    }
  });
  await me.step('softened', async () => {
    let film = {};
    for (const link of KNOTS) if (!film.blur) { await me.go(link); await me.ready(); film = await me.film(); }
    me.ok('where no one flow is found the app says “Approximate”', film.settled && film.blur > 0 && film.word === 'Approximate', film);
    await me.press('Cross'); await me.ready(); film = await me.film();
    me.ok('and no more where it is', film.blur === 0 && film.settled && !film.word, film);
  });
  await me.context.close();
}
async function cannotDraw(browser, url) {
  const context = await browser.newContext(), page = await context.newPage();
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await page.goto(url); said++;
  const text = await page.textContent('.cannot', { timeout: 20000 }).catch(() => '');
  if (!text) failed.push('where nothing can be drawn it does not say so');
  await context.close();
}
/** In a frame of another site: the built page in one that lets it run and nothing else, so that it has no storage; the sources are many
 *  files, which such a frame does not get. Spacesheep's viewer takes an address from it only when it is made of these characters. */
async function inFrame(browser, url) {
  const outer = await servePage(`<!doctype html><style>html,body,iframe{margin:0;border:0;width:100%;height:100%;display:block}</style>
    <iframe allow="clipboard-write"${built ? ' sandbox="allow-scripts"' : ''} src="${url}#p=pair"></iframe>
    <script>onmessage = ({ data: { type, hash } }) => {
      if (type === 'ss-hash' && /^#[A-Za-z0-9_.=%&/-]*$/.test(hash)) history.replaceState(null, '', hash);
    };</script>`);
  const me = await openAt(browser, deviceOf('laptop-frame'), outer.origin, { more: { permissions: [] } });
  await me.step('in a frame', async () => {
    const frame = me.page.frames()[1], copied = () => frame.evaluate(() => window.copied);
    await frame.waitForFunction(() => window.tenet?.film && !tenet.solving, null, { timeout: 40000 });
    await frame.evaluate(() => tenet.flip(tenet.state.jets[0].id)); await me.wait(600);
    const link = toLink(await frame.evaluate(() => structuredClone(tenet.state)));
    me.ok('in a frame the outer address follows', decodeURIComponent(new URL(me.page.url()).hash) === `#${link}`, me.page.url());
    await frame.evaluate(() => { navigator.clipboard.writeText = async (text) => { window.copied = text; }; }); await frame.click('text=Copy link');
    me.ok('in a frame the link goes to the page of its own', await copied() === `https://yaroslavvb.github.io/orbiflow/tenet/play/#${link}`, await copied());
    const feet = await frame.evaluate(() => { // the line that Spacesheep adds
      const line = document.createElement('div'); line.style.cssText = 'position: sticky; bottom: 0; height: 50px'; document.body.append(line);
      return [document.querySelector('.dock').getBoundingClientRect().bottom, line.getBoundingClientRect().top, line.getBoundingClientRect().bottom, innerHeight].map(Math.round);
    });
    me.ok('and a line that the viewer adds stands under the deck', feet[0] === feet[1] && feet[2] === feet[3], feet);
  });
  await me.context.close(); outer.server.close();
}

const { server, origin } = await serveFolder(built ? path.dirname(path.resolve(built)) : REPO_ROOT);
const url = `${origin}/${built ? path.basename(built) : 'tenet/app/index.html'}`;
if (stills) fs.mkdirSync(stills, { recursive: true });
/** On a machine without a chip that Chrome can use the ink is drawn by the processor: slowly, and rightly. */
const GPU = process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({ executablePath: resolveChromeBin(), headless: true, args: GPU });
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
