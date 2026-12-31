import { section, ok, waitFrames, openBare, rest } from '../harness.mjs';

section('his note of Sun 6 Dec 2026, 18:41: the Play key held opens the card of Play\'s path (pace, the other way, a wallpaper\'s line), and the address carries it', async () => {
  const desk = { viewport: { width: 1280, height: 860 } };
  const P0 = () => ({ ...window.orbiflow.path.state(), path: window.orbiflow.path.get(), can: window.orbiflow.path.can(), play: window.orbiflow.play(), addr: window.orbiflow.state().address, sig: window.orbiflow.state().sig, focus: document.activeElement && document.activeElement.id });
  const hold = async (pg, ms) => { const b = await pg.locator('#go2').boundingBox(); await pg.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await pg.mouse.down(); await pg.waitForTimeout(ms); await pg.mouse.up(); await waitFrames(pg, 2); };
  const view = (pg) => pg.evaluate(() => Array.from(window.orbiflow.model().st.view));
  const drift = async (pg, n = 24) => { const a = await view(pg); await waitFrames(pg, n); const b = await view(pg); return [b[2] - a[2], b[5] - a[5]]; };
  const slide = (pg, x) => pg.evaluate((x) => { const r = document.getElementById('path-rate'); r.value = String(x); r.dispatchEvent(new Event('input', { bubbles: true })); }, x);
  {
    const { ctx: xc, page: P } = await openBare(desk, 'k=333&print=chain');
    await rest(P);
    await xc.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
    let s = await P.evaluate(P0);
    ok(!s.open && s.path.rate === 1 && s.path.dir === null && !/rate=|dir=/.test(s.addr) && await P.locator('#path-pop').isHidden(), 'at first there is no card, the path is the page\'s own and the address says nothing of it');
    await hold(P, 120);
    s = await P.evaluate(P0);
    ok(!s.open && s.play && s.play.kind === 'go', 'a short press of the key starts Play, as it did');
    const v1 = s.play.v, t1 = s.play.t.slice();
    await hold(P, 120);
    s = await P.evaluate(P0);
    ok(!s.open && !s.play, 'and another stops it');
    await hold(P, 700);
    s = await P.evaluate(P0);
    const box = await P.locator('#path-pop').boundingBox(), kb = await P.locator('#go2').boundingBox();
    // (under the key; and since the survey of the live page, Sat 12 Dec 2026, item 4, over none of the others: where the
    //  bar of tabs is right under the row of keys, the card is under that)
    const foot = await P.locator('.win-foot').boundingBox(), above = foot.y < kb.y + 200 ? foot.y + foot.height : kb.y + kb.height;
    ok(s.open && !s.play && box && box.y >= above && box.y < above + 20 && box.x >= 0 && box.x + box.width <= 1280 && await P.getAttribute('#go2', 'aria-expanded') === 'true', 'the key held for more than half a second opens the card under it, over no other key, and Play is neither started nor stopped by that press ("long hold or something that\'s not obvious")', `(${JSON.stringify(box)}, under ${Math.round(above)})`);
    // (since his notes of Fri 11 Dec 2026, 20:22 and 20:42, the card has the pace and the dial/way chooser without
    //  a copy-link/other-way/own button or head; since Sun 6 Dec / Mon 14 Dec n-1206-184125, it also shows named surface
    //  ways beside the dial.)
    const goneKeys = await P.evaluate(() => ['path-rev', 'path-copy', 'path-link', 'path-own'].filter((id) => document.getElementById(id)).join(' '));
    ok(s.dirShown && s.dialShown && /^Pace1 ⅓½148/.test(s.words) && Array.isArray(s.ways) && s.ways.some((w) => w.id === 'orbit.3' || String(w.id || '').startsWith('orbit.3.')) && goneKeys === '' && s.ticks.length >= 6 && s.ticks.every((t) => s.ticks.some((u) => Math.abs(((u - t - 180 + 540) % 360) - 180) <= 1)) && s.focus === 'path-rate', 'on a wallpaper it has the pace, clickable ×⅓/×½/×1/×4/×8 ticks below it, the dial of canonical & closed directions, and the surface\'s named ways, with no dead chrome', `(${s.ticks.length} directions: ${s.ticks.join(' ')}; ways: ${(s.ways || []).map((w) => w.label).join(',')}; its words "${s.words}"; still there: ${goneKeys || 'none'})`);
    // -- the pace
    await slide(P, 0.5);
    s = await P.evaluate(P0);
    ok(s.path.rate === 2 && /(^|&)rate=2(&|$)/.test(s.addr) && (await P.textContent('#path-rate-out')).trim() === '2', 'the slider half-way up is twice the pace, and the address says rate=2', `(${s.addr})`);
    await P.evaluate(() => window.orbiflow.goOn(true)); await waitFrames(P, 3);
    s = await P.evaluate(P0);
    ok(s.play && Math.abs(s.play.v / v1 - 2) < 1e-9 && s.open, 'Play then goes at twice its speed, with the card still open', `(${v1} → ${s.play && s.play.v})`);
    await slide(P, -1); await waitFrames(P, 2);
    s = await P.evaluate(P0);
    ok(Math.abs(s.play.v / v1 - 0.25) < 1e-9 && /rate=0\.25/.test(s.addr), 'moved while Play goes, the pace changes at once');
    await slide(P, 0.03);
    s = await P.evaluate(P0);
    ok(s.path.rate === 1 && !/rate=/.test(s.addr), 'near the middle the slider holds the page\'s own pace, and the address drops the word');
    // -- the other way: no key of the card any more; a pace below nought, in an address or set by a script, is it
    let d0 = await drift(P);
    await P.evaluate(() => { const p = window.orbiflow.path.get(); window.orbiflow.path.set({ ...p, rate: -p.rate }); }); await waitFrames(P, 6);
    s = await P.evaluate(P0);
    let d1 = await drift(P);
    ok(s.path.rate === -1 && /rate=-1/.test(s.addr) && s.play && s.play.t[0] === -t1[0] && d0[0] * d1[0] < 0 && (await P.textContent('#path-rate-out')).trim() === '1', 'a pace below nought is the other way: the pattern slides back along the same line, and the card says the pace as it is', `(${d0.map((x) => x.toFixed(3))} → ${d1.map((x) => x.toFixed(3))})`);
    await P.evaluate(() => { const p = window.orbiflow.path.get(); window.orbiflow.path.set({ ...p, rate: -p.rate }); }); await waitFrames(P, 6);
    // -- the line
    const up = s.ticks.reduce((b, t) => (Math.abs(t - 90) < Math.abs(b - 90) ? t : b), s.ticks[0]);
    const at = await P.evaluate((deg) => { const b = document.getElementById('path-dial').getBoundingClientRect(), a = (deg * Math.PI) / 180; return { x: b.left + b.width / 2 + 0.4 * b.width * Math.cos(a), y: b.top + b.height / 2 - 0.4 * b.height * Math.sin(a) }; }, up + 4);
    await P.mouse.click(at.x, at.y); await waitFrames(P, 8);
    // (since Wed 30 Dec 2026 a press under Play leads the picture over first, so that the next centers come through the middle: src/play-onto.js)
    for (let i = 0; i < 60 && (await P.evaluate(() => window.orbiflow.play()?.over > 0)); i++) await waitFrames(P, 6);
    s = await P.evaluate(P0);
    d1 = await drift(P);
    const want = [Math.cos((up * Math.PI) / 180), Math.sin((up * Math.PI) / 180)], got = Math.hypot(d1[0], d1[1]) || 1;
    ok(s.path.dir === up && new RegExp('(^|&)dir=' + up + '(&|$)').test(s.addr) && (d1[0] * want[0] + d1[1] * want[1]) / got > 0.99 && s.play.len > 0, 'a press on the dial near a tick takes that closed line: the pattern slides that way on the screen, and the address says dir', `(dir=${up}; the picture went ${d1.map((x) => x.toFixed(3))}; the line ${s.play.len.toFixed(3)} long)`);
    await P.focus('#path-dial'); await P.keyboard.press('ArrowRight'); await waitFrames(P, 3);
    let s2 = await P.evaluate(P0);
    ok(s2.path.dir === s.ticks[(s.ticks.indexOf(up) + 1) % s.ticks.length] && s2.sig === '333', 'the keyboard\'s arrow on the dial goes to the next line, not to the next famous orbifold');
    await P.focus('#path-rate'); for (let i = 0; i < 12; i++) await P.keyboard.press('ArrowRight'); await waitFrames(P, 3);
    s2 = await P.evaluate(P0);
    ok(s2.sig === '333' && s2.path.rate > 1, 'and on the slider it is the slider\'s', `(${s2.sig}, ${JSON.stringify(s2.path)}, ${s2.focus})`);
    await P.evaluate(() => window.orbiflow.path.set({ rate: 1.5, dir: 0 })); await waitFrames(P, 8);
    const going = await P.evaluate(P0);
    await P.evaluate(() => window.orbiflow.goOn(false)); await P.waitForTimeout(500);   // (stopped, so that the link stands still while it is read)
    // -- the link
    s = await P.evaluate(P0);
    const link = await P.evaluate(() => window.orbiflow.path.link());
    // (the card has no field for it and no key to copy it since Fri 11 Dec 2026: the address itself is the link, and the page still makes it with Play going)
    ok(/#.*k=333/.test(link) && /rate=1\.5/.test(link) && /dir=\d+/.test(link) && /&play=1$/.test(link) && link.split('play=1').length === 2 && !s.play && /rate=1\.5/.test(s.addr) && /dir=\d+/.test(s.addr), 'the link to hand on is the address: this picture and its path, and, as the page makes it for a script, Play going', `(${link.slice(link.indexOf('#'))})`);
    const Q = await xc.newPage();
    await Q.goto(link); await Q.waitForFunction(() => window.orbiflow && window.orbiflow.play && window.orbiflow.play()); await waitFrames(Q, 6);
    const o = await Q.evaluate(P0), dq = await drift(Q);
    // (a line of the dial goes from one place to the next one like it in 6 s at 1, his note of Sun 27 Dec 2026, 20:27; until then every line went as many pixels a second as the page's own)
    ok(o.path.rate === 1.5 && o.path.dir === s.path.dir && o.play && o.play.kind === 'go' && Math.abs(o.play.v - going.play.v) < 1e-9 && Math.abs(o.play.v - (1.5 * o.play.leg?.way) / 6) < 1e-9 && Math.abs(o.play.t[0] - going.play.t[0]) < 1e-6 && Math.abs(o.play.t[1] - going.play.t[1]) < 1e-6 && Math.hypot(dq[0], dq[1]) > 0 && !o.open, 'a page opened on the link plays the same path: the same line, the same way, the same pace ("share it with people. It should be encoded in the URL")', `(${JSON.stringify(o.path)}; t ${o.play && o.play.t.map((x) => x.toFixed(3))})`);
    await Q.close();
    // -- the page's own; shutting
    await P.evaluate(() => window.orbiflow.goOn(true));
    await P.evaluate(() => window.orbiflow.path.set(null)); await P.waitForTimeout(500); await waitFrames(P, 2);   // (the card looks at the path again every 0.4 s)
    s = await P.evaluate(P0);
    ok(s.path.rate === 1 && s.path.dir === null && !/rate=|dir=/.test(s.addr) && s.play.v === v1 && Math.abs(s.play.t[0] - t1[0]) < 1e-9 && (await P.textContent('#path-rate-out')).trim() === '1', 'the page\'s own path put back (by a script: the card has no key for it any more): the page\'s line and pace, no word in the address, and the card says 1');
    await P.keyboard.press('Escape'); await waitFrames(P, 2);
    s = await P.evaluate(P0);
    ok(!s.open && s.focus === 'go2' && s.play && await P.getAttribute('#go2', 'aria-expanded') === 'false', 'Escape shuts the card and gives the keyboard back to the key; Play goes on');
    await P.click('#go2', { button: 'right' }); await waitFrames(P, 2);
    s = await P.evaluate(P0);
    ok(s.open && s.play, 'the right button on the key opens it too, without stopping Play');
    await P.mouse.click(640, 600); await waitFrames(P, 2);
    ok((await P.evaluate(P0)).open, 'a press outside keeps it open so the pattern stays interactive');
    await P.click('#path-close'); await waitFrames(P, 2);
    ok(!(await P.evaluate(P0)).open, 'the dismiss button shuts it');
    // -- another surface starts with the page's own
    await P.evaluate(() => { window.orbiflow.goOn(false); window.orbiflow.path.set({ rate: 3, dir: 90 }); });
    await P.fill('#custom-in', '442'); await P.keyboard.press('Enter'); await rest(P);
    s = await P.evaluate(P0);
    ok(s.sig === '442' && s.path.rate === 1 && s.path.dir === null && !/rate=|dir=/.test(s.addr), 'another surface starts with the page\'s own path', `(${s.sig}, ${JSON.stringify(s.path)}, ${s.addr})`);
    await xc.close();
  }
  { // -- what the card offers elsewhere (all surfaces now offer canonical dial headings and/or named surface trajectories)
    for (const [hash, way, dir, dial, what] of [['k=237&print=chain', true, true, true, 'the disc'], ['k=237&chart=uhp&print=chain', false, true, true, 'the half-plane'], ['k=532&print=chain', true, true, true, 'a sphere'], ['k=22i&print=chain', true, true, true, 'a frieze']]) {
      const { ctx: xc, page: P } = await openBare(desk, hash);
      await rest(P);
      await P.evaluate(() => window.orbiflow.path.open()); await waitFrames(P, 2);
      const s = await P.evaluate(P0);
      const v0 = await view(P);
      await P.evaluate(() => { window.orbiflow.path.set({ rate: -2 }); window.orbiflow.goOn(true); }); await waitFrames(P, 30);
      const b = await P.evaluate(P0), v1 = await view(P);
      const moved = v0.some((x, i) => Math.abs(x - v1[i]) > 1e-6) || what === 'the half-plane';
      ok(s.open && /^Pace1 ⅓½148/.test(s.words) && s.dirShown === dir && s.dialShown === dial && Array.isArray(s.ways) && s.ways.length >= 2 && s.can.reverse === way && b.play && b.play.kind === 'go' && moved && /rate=-2/.test(b.addr), `${what}: the pace with ×⅓/×½/×1/×4/×8 ticks, view dial & named ways; Play runs with the path, a pace below nought${way ? ' the other way' : ' too'}`, `(${JSON.stringify({ can: s.can, dirShown: s.dirShown, dialShown: s.dialShown, ways: (s.ways || []).map((w) => w.id) })})`);
      await xc.close();
    }
    // (the disc: the other way is the same line backwards)
    const { ctx: xc, page: P } = await openBare(desk, 'k=237&print=chain');
    await rest(P);
    const F1 = await P.evaluate(() => { window.orbiflow.goOn(true); const p = window.orbiflow.play(); window.orbiflow.goOn(false); return p.F; });
    const F2 = await P.evaluate(() => { window.orbiflow.path.set({ rate: -1 }); window.orbiflow.goOn(true); const p = window.orbiflow.play(); return p.F; });
    ok(F1 && F2 && [0, 1, 3, 4, 6, 7].every((i) => Math.abs(F2[i] + F1[i]) < 1e-9) && [2, 5, 8].every((i) => Math.abs(F2[i] - F1[i]) < 1e-9), 'on the disc the other way is the same line taken backwards');
    await xc.close();
  }
  { // -- a phone: a finger held
    const { ctx: xc, page: P } = await openBare({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, 'k=333&print=chain');
    await rest(P);
    const cdp = await xc.newCDPSession(P);
    const kb = await P.locator('#go2').boundingBox(), x = Math.round(kb.x + kb.width / 2), y = Math.round(kb.y + kb.height / 2);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
    await P.waitForTimeout(700);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await waitFrames(P, 4);
    const s = await P.evaluate(P0), box = await P.locator('#path-pop').boundingBox();
    ok(s.open && !s.play && box.x >= 0 && box.x + box.width <= 390 && box.y + box.height <= 844, 'on a phone a finger held on the key opens the card, whole on the screen, and Play is not started', `(${JSON.stringify(box)})`);
    const small = await P.evaluate(() => [...document.querySelectorAll('#path-pop button, #path-pop input[type=range]')].filter((e) => e.offsetParent).map((e) => e.getBoundingClientRect().height).filter((h) => h < 40));
    ok(small.length === 0, 'its keys and slider are 40 px tall or more', `(${small.join(' ')})`);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 195, y: 700, id: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await waitFrames(P, 3);
    ok((await P.evaluate(P0)).open, 'a tap outside keeps it open on a phone');
    await P.tap('#go2'); await waitFrames(P, 3);
    const t = await P.evaluate(P0);
    ok(!t.open && t.play && t.play.kind === 'go', 'and a tap on the Play key closes it and starts Play');
    await xc.close();
  }
}, 8);
