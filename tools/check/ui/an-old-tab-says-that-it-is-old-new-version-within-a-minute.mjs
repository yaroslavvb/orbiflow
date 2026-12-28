import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { base, section, browser, errors, ok, open, rest } from '../harness.mjs';
import { onOwnScreen } from '../helpers/on-own-screen.mjs';
import { ownScreen } from '../helpers/own-screen.mjs';

// ---- an old tab says that it is old. QUEUE.md, item 3: 56 or 57 of 150 of his notes were spoken at a build that lacked
// commits already live elsewhere, and one phone ran builds replaced more than an hour before in 59 % of its episodes, from
// two tabs left open. The class: his two hosts (on Spacesheep the page sits in a frame that shows one version for good),
// his five screens and the frame's sizes; a print that rests and one that flows by itself; what can move (a hand on the
// pattern and on the surface, Play, Unfold); nothing newer, a newer build, an older one put back; the tab in the back; and
// a local server. Both hosts are answered inside the browser, and the clock is the check's own.
section('an old tab says that it is old: "New version" within a minute of a newer build going live, asked once a minute at most and never in a motion, and a press loads it with the address kept', async () => {
  const PAGES = 'https://yaroslavvb.github.io/orbiflow/', SPACE = 'https://spacesheep.dev/@yaroslavvb/orbiflow', FRAME = 'https://371a9822-e127-4920-b38b-4e5628a3b803.spacesheep.app/';
  const text = await (await fetch(base)).text(), made = { A: ['aaaaaaa', '2026-12-12T17:36:49.290Z'], B: ['bbbbbbb', '2026-12-12T21:05:07.000Z'] };
  const pageOf = (k) => text.replace(/(__ORBIFLOW_BUILD__=)"[^"]*"/g, `$1"${made[k][0]}"`).replace(/(__ORBIFLOW_BUILD_TS__=)"[^"]*"/g, `$1"${made[k][1]}"`);
  const pages = { A: pageOf('A'), B: pageOf('B') };
  // (the page is up, and has made everything: the pattern is drawn again as each of its painters' programs comes, and that is
  // no picture drawn for the question)
  const boot = (f) => f.evaluate(async () => {
    const S = window.__screen, b = () => window.orbiflow && window.orbiflow.state && window.orbiflow.state().sig;
    for (let i = 0; i < 900 && !(i > 90 && b()); i++) await S.refresh(1000 / 60);
    await S.made(1000 / 60);
    return window.orbiflow.state().sig;
  });
  const markIn = (f) => f.evaluate(() => { const b = document.getElementById('new-build'), r = b ? b.getBoundingClientRect() : null; return { shown: !!r && r.width > 0 && r.height > 0, says: b ? b.textContent.trim() : '', x: r ? r.left + r.width / 2 : 0, y: r ? r.top + r.height / 2 : 0, inside: !!r && r.left >= 0 && r.right <= window.innerWidth && r.top >= 0 && r.bottom <= window.innerHeight }; });

  /** A tab on build A, at one of the two hosts; `host.live` is the build that host serves now, and `host.asks` what the page asked it for. */
  async function tabOn(device, frame, view) {
    const host = { live: 'A', asks: [], others: [], open: 0 }, ctx = await browser.newContext(contextOf(device));
    await ctx.addInitScript(ownScreen);
    await ctx.route((url) => url.hostname !== '127.0.0.1', (route) => {
      const req = route.request(), u = new URL(req.url()), html = (body) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body });
      if (u.href === SPACE) return html(`<!doctype html><body style="margin:0"><iframe style="border:0;display:block;width:100vw;height:100vh" sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads" src="${FRAME}v/84022441a9de/#${view}"></iframe>`);
      if (!u.href.startsWith(frame ? FRAME : PAGES)) { host.others.push(u.href.slice(0, 80)); return route.fulfill({ status: 204, body: '' }); }
      if (req.isNavigationRequest()) return html(/\/v\/[0-9a-f]+\/$/.test(u.pathname) ? pages.A : pages[host.live]);
      const beside = u.pathname.endsWith('/orbiflow-coi-sw.js');
      host.asks.push(beside ? 'beside' : 'page');
      return beside ? route.fulfill({ status: 200, contentType: 'application/javascript', body: `self.__ORBIFLOW_BUILD__="${made[host.live][0]}";self.__ORBIFLOW_BUILD_TS__="${made[host.live][1]}";\n` }) : html(pages[host.live]);
    });
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', () => { host.open++; });
    for (const end of ['requestfinished', 'requestfailed']) page.on(end, () => { host.open--; });
    await page.goto(frame ? SPACE : `${PAGES}#${view}`, { waitUntil: 'load' });
    const app = () => (frame ? page.frames().find((f) => f.url().startsWith(FRAME)) : page.mainFrame());
    for (let i = 0; frame && i < 200 && !app(); i++) await page.waitForTimeout(50);
    await app().waitForLoadState('load');
    await boot(app());
    const answered = async () => { await page.waitForTimeout(15); for (let i = 0; i < 400 && host.open > 0; i++) await page.waitForTimeout(20); };
    // (so much of the page's time, in steps of 2.5 s; whatever the host is asked for meanwhile is answered before the next one)
    const pass = async (ms, until = null) => {
      let t = 0, steps = 0, pictures = 0;
      while (t < ms) {
        if (await app().evaluate(() => window.__screen.refresh(2500))) pictures++;
        t += 2500; steps++;
        await answered();
        if (until && await until()) break;
      }
      return { ms: t, steps, pictures };
    };
    const asked = (what) => host.asks.filter((a) => a === what).length;
    return { ctx, page, app, host, pass, asked, answered };
  }

  const hand = (id) => [(id) => window.__screen.down(id), () => window.__screen.up(), id];
  const MOVES = {
    'a hand on the pattern': hand('c2'), 'a hand on the surface': hand('c3'),
    Play: [() => document.getElementById('go2').click(), () => document.getElementById('go2').click()],
    Unfold: [() => { document.getElementById('unf-open').click(); const v = window.orbiflow.unfold; v.to(0.02); v.play(); }, () => window.orbiflow.unfold.pause()],
  };
  for (const [id, frame, view, flows, moves] of [
    ['laptop', false, 'k=ooo&sv=figure&print=jets&v=0.3_0.2_0.4&eye=0.381_-0.08_1_-2.664', true, Object.keys(MOVES)],
    ['pixel-9', false, 'k=3333&print=pebbles&v=1_0.3_0.2_0.4', false, ['a hand on the pattern', 'Play']],
    ['ipad-frame', true, 'k=3333&print=waves&v=1_0.3_0.2_0.4', true, ['a hand on the pattern']],
    ['pixel-10-frame', true, 'k=22x&print=scrolls&v=0.3_0.2_0.4', false, ['a hand on the pattern']],
  ]) {
    const device = pickDevices(id)[0], { ctx, page, app, host, pass, asked, answered } = await tabOn(device, frame, view);
    const where = `${device.name}${frame ? '' : ', on GitHub Pages'}`, places = () => app().evaluate(() => ['.title-row h1', '#fps-meter', '.ctrl-bar', '#slot-main', '.win-bar'].map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((x) => Math.round(10 * x) / 10).join(); }).join(' | '));

    // ---- nothing newer: three minutes and more at rest
    await pass(5000);
    const q0 = asked('beside'), quiet = await pass(187500);
    let m = await markIn(app());
    ok(asked('beside') - q0 >= 3 && asked('beside') - q0 <= 4 && asked('page') === 0 && !m.shown && host.others.length === 0 && quiet.pictures === (flows ? quiet.steps : 0), `${where}: nothing newer is live, and in three minutes the host is asked for the small file once a minute, never for the page, no picture is drawn for it, and there is no mark`, `(asked ${asked('beside') - q0} times for the small file and ${asked('page')} for the page; ${quiet.pictures} pictures in ${quiet.steps} frames${flows ? ', the print\'s own flow' : ''}${host.others.length ? `; also asked: ${host.others.slice(0, 3).join(', ')}` : ''})`);

    // ---- something moves as the next minute is up: not before it has come to rest
    const said = [], early = [];
    for (const what of moves) {
      const [begin, end, arg] = MOVES[what], n0 = asked('beside');
      await pass(70000, () => asked('beside') > n0);
      await pass(55000);
      const n1 = asked('beside');
      await app().evaluate(begin, arg);
      // (ooo is open in 7 to 8 s, and is at rest then. Until Thu 24 Dec 2026 its sheet of paper took longer: it began at a fifth of the way, and was looked at for 10 s as the others are. And since Sun 27 Dec 2026 it opens in
      // the Quotient, which stands still until the figure sets out: 117 pictures in 130 steps, where the Jets had one in each)
      const s = await app().evaluate((ms) => window.__screen.go({ P: 50, ms }), what === 'Unfold' ? 6500 : 10000);
      await answered();
      const under = asked('beside') - n1;
      await app().evaluate(end);
      let rested = 0;                                          // (a swipe runs on by itself after the hand)
      while (rested < 12 && asked('beside') === n1) { await app().evaluate(() => window.__screen.go({ P: 50, ms: 1000 })); rested++; await answered(); }
      said.push(`${what}: ${s.pictures} pictures, then asked within ${rested} s`);
      if (!(n1 === n0 + 1 && s.pictures > 100 && under === 0 && asked('beside') === n1 + 1)) early.push(`${what}: ${s.pictures} pictures, asked ${under} times under way and ${asked('beside') - n1 - under} after it`);
    }
    ok(early.length === 0, `${where}: while something moves nothing is asked, and it is asked once that has come to rest`, early.length ? early.join('; ') : `(${said.join('; ')})`);

    // ---- a newer build goes live
    // (a page that no hand has touched for five minutes sleeps, and asks nothing until one does: idle-sleep.js. The laptop's four moves take longer than that, and the last two are no hand's)
    await page.mouse.move(40, 40); await page.mouse.move(44, 42);
    const was = await places(), p1 = asked('page');
    host.live = 'B';
    const took = (await pass(70000, async () => (await markIn(app())).shown)).ms;
    m = await markIn(app());
    const stays = await places() === was;
    ok(m.shown && m.says === 'New version' && m.inside && stays && took <= 65000 && asked('page') === p1 + 1, `${where}: a newer build goes live, and within a minute the tab says "New version", in sight, and nothing else on the page moves`, m.shown ? `(${(took / 1000).toFixed(1)} s after it, in steps of 2.5 s, the page read ${asked('page') - p1} time${asked('page') - p1 === 1 ? '' : 's'}${stays ? '' : '; the page moved'})` : 'no mark');

    // ---- a press: the newer build, at the same address, and no mark on it
    const viewNow = () => app().evaluate(() => ({ build: window.__ORBIFLOW_BUILD__, hash: location.hash, sig: window.orbiflow && window.orbiflow.state ? window.orbiflow.state().sig : '' }));
    const v0 = await viewNow();
    if (m.shown) {
      await page.mouse.click(m.x, m.y);
      for (let i = 0; i < 300; i++) { const b = await app().evaluate(() => window.__ORBIFLOW_BUILD__).catch(() => ''); if (b === made.B[0]) break; await page.waitForTimeout(50); }
      await app().waitForLoadState('load');
      await boot(app());
    }
    const v1 = await viewNow(), at = app().url().split('#')[0], k1 = asked('page');
    await pass(65000);
    ok(m.shown && v1.build === made.B[0] && v1.hash === v0.hash && v1.sig === v0.sig && at === (frame ? FRAME : PAGES) && (!frame || page.url() === SPACE) && !(await markIn(app())).shown && asked('page') === k1, `${where}: a press on it loads the newer build at the address he had${frame ? ', in its frame on the same page' : ''}, and that one says nothing`, `(${v0.build} -> ${v1.build}, ${v1.hash === v0.hash ? 'the address kept' : `${v0.hash} -> ${v1.hash}`})`);

    // ---- the older build is put back: a tab on the newer one is not told to go back to it
    host.live = 'A';
    const n2 = asked('beside');
    await pass(125000);
    ok(v1.build === made.B[0] && asked('beside') >= n2 + 2 && asked('page') === k1 && !(await markIn(app())).shown, `${where}: an older build served again is no new version`, `(asked ${asked('beside') - n2} times more)`);

    // ---- the tab in the back, then in front again
    if (id === 'laptop') {
      const see = (how) => app().evaluate((how) => { Object.defineProperty(document, 'visibilityState', { value: how, configurable: true }); Object.defineProperty(document, 'hidden', { value: how === 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, how);
      await see('hidden');
      const n3 = asked('beside');
      await pass(185000);
      const back = asked('beside') - n3;
      await see('visible'); await pass(7500);
      ok(back === 0 && asked('beside') === n3 + 1, 'a tab in the back asks nothing, and one that comes to the front asks at once', `(${back} times in three minutes in the back, ${asked('beside') - n3 - back} in the seconds after)`);
    }
    await ctx.close();
  }

  // ---- at each of his screens, and in the frame's sizes: the mark at the end of the title's line, and nothing moves when it comes
  // (on the phones the compact page and the phone on its side too; on the iPads the picture on the whole window, where the title lies over it)
  const bad = [], WAYS = { '': {}, 'the compact page': { more: '&toy=1' }, 'on its side': { side: true }, 'the whole window': { more: '&opt=layout.bleed' } };
  for (const device of pickDevices('all')) for (const way of device.viewport.width < 600 ? ['', 'the compact page', 'on its side'] : device.touch ? ['', 'the whole window'] : ['']) {
    const { side, more = '' } = WAYS[way], size = device.viewport;
    const { ctx, page } = await open({ ...contextOf(device), ...(side ? { viewport: { width: size.height, height: size.width } } : {}) }, `k=3333&print=jets${more}`, true, true);
    await rest(page);
    const g = await page.evaluate(() => {
      const all = () => ['.title-row h1', '#fps-meter', '.ctrl-bar', '#slot-main', '.win-bar'].map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((x) => Math.round(10 * x) / 10).join(); }).join(' | ');
      const b = document.getElementById('new-build'), was = all(), hid = !!b && b.getBoundingClientRect().width === 0;
      if (!b) return { none: true };
      b.hidden = false;
      const r = b.getBoundingClientRect(), t = document.querySelector('.title-row h1').getBoundingClientRect(), k = document.querySelector('.ctrl-bar').getBoundingClientRect(), hit = (y) => b.contains(document.elementFromPoint(r.left + r.width / 2, y));
      return { hid, stays: all() === was, inside: r.left > t.right && r.right <= window.innerWidth && r.top >= t.top - 0.6 && r.bottom <= k.top, tall: r.height, wide: r.width, hit: hit(r.top + 1) && hit(r.bottom - 1), keys: !hit(k.top + 1), off: document.documentElement.scrollWidth - window.innerWidth };
    });
    if (g.none || !(g.hid && g.stays && g.inside && g.tall >= 24 && g.wide >= 88 && g.hit && g.keys && g.off <= 0)) bad.push(`${device.id}${way ? `, ${way}` : ''}: ${g.none ? 'no mark on the page' : JSON.stringify(g)}`);
    await ctx.close();
  }
  ok(bad.length === 0, 'at each of his screens, in the frame\'s sizes, on the compact page, on a phone on its side and with the picture on the whole window the mark stands at the end of the title\'s line, in the screen and clear of the keys, and nothing moves when it comes', bad.slice(0, 4).join('; '));

  // ---- a page from a local server, as every check and preview is, has nobody to ask
  {
    const { ctx, page, go } = await onOwnScreen(pickDevices('laptop')[0], 'k=3333&print=pebbles', { hz: 60 }), asks = [];
    page.on('request', (r) => asks.push(r.url()));
    await go({ ms: 500 });
    await page.evaluate(async () => { for (let i = 0; i < 80; i++) await window.__screen.refresh(2500); });
    await page.waitForTimeout(200);
    ok(asks.length === 0, 'a page from a local server asks nobody, in three minutes at rest', asks.slice(0, 3).join(', '));
    await ctx.close();
  }
}, 40);
