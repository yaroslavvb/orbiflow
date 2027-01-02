import { contextOf, pick } from '../../lib/devices.mjs';
import { section, errors, ok, openBare, rest, waitFrames } from '../harness.mjs';
import { fingerOn } from '../helpers/finger.mjs';

// The key "Unfold!" stands at the very top of the figure's picture, in the middle (his word of Mon 21 Dec 2026, 12:19), and the board of drawings opens over that picture. On his phone the key lay over the top of one closed shape in six, or over
// the sign of its top corner, and the board over 63 to 100 % of the drawing that had just been tapped: a second pass over the page with a finger found both (Wed 30 Dec 2026). The rule of the first: a shape that the key would cover stands lower
// by as little as clears it (src/key-room.js), one that it does not cover has not moved, and nothing moves under a hand. Of the second: the board is over the picture where there is room for both, and under the bar of the keys elsewhere.
const UPRIGHT = { id: 'the iPad upright', viewport: { width: 1032, height: 1238 }, dpr: 2, touch: true }, ON_SIDE = { id: 'the phone on its side', viewport: { width: 940, height: 360 }, dpr: 2.44, touch: true };
/** Shapes that the key lay over on one screen or another: with a corner or a horn at the top, a rim, a ball, and three that run on for ever. And some that it never did. */
const COVERED = ['*333', '*237', '*222', '22222', '2*', '**', '1', '222', '532', 'o33', '*iii', '5.', 'oof'], CLEAR = ['3333', 'o', 'ooo', '632', '2x'];
const HIDE = '#sv-board, .guest-keys, .btn-sv, .sv-star, #reset3, .shader-progress, .full-exit, .hint, #labels3, html.bleed .app > :is(.top, .ctrl-bar, .fps-row), html.bleed .app .win-foot { visibility: hidden !important } html.bleed .app::after { opacity: 0 !important }';
/** The page's ground at night (page.css, --ground). */
const GROUND = [19, 19, 23];
/** How many pixels of a part of the window, [left, top, wide, high], are no ground: of the figure, or of the drawing. */
const inkIn = async (page, [x, y, width, height]) => {
  const png = await page.screenshot({ clip: { x, y, width, height }, scale: 'css', style: HIDE });
  return page.evaluate(async ([b64, [r, s, b]]) => {
    const im = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob()), g = new OffscreenCanvas(im.width, im.height).getContext('2d'); g.drawImage(im, 0, 0);
    const d = g.getImageData(0, 0, im.width, im.height).data;
    let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - r) + Math.abs(d[i + 1] - s) + Math.abs(d[i + 2] - b) >= 30) n++;
    return n;
  }, [png.toString('base64'), GROUND]);
};
/** The key over the figure, its pane, the signs beside the figure (all [left, top, right, bottom] of the window), and the room that the stage has given. */
const stands = (page) => page.evaluate(() => {
  const box = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }, key = document.getElementById('unf-open'), S = window.orbiflow.stage;
  return { key: key.hidden ? null : box(key), pane: box(document.getElementById('c3')), signs: [...document.querySelectorAll('#labels3 .fig-label')].filter((e) => e.style.visibility !== 'hidden' && e.getClientRects().length).map((e) => box(e.querySelector('svg') || e)), room: S.keyRoom?.() ?? { size: 1, down: 0 } };
});
const covers = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
/** Another surface on the Surface: its figure is there and stands still. */
async function goTo(page, hash) {
  await page.evaluate((h) => { location.hash = h; }, hash); await page.waitForTimeout(120);
  await page.waitForFunction(() => { const s = window.orbiflow.state(); return !s.settling && !s.figureWaits && !s.moving; }, null, { timeout: 15000 }).catch(() => null);
  for (let was = '', i = 0; i < 24; i++) { const now = await page.evaluate(() => { const c = window.orbiflow.stage.camera(); return [c.radius, ...c.target].map((v) => v.toFixed(4)).join(); }); if (now === was) break; was = now; await page.waitForTimeout(140); }
  await waitFrames(page, 3);
}

section('the key "Unfold!" lies over nothing of the closed shape, nor over a sign of it, at every screen of his; a shape that it did not lie over stands where it stood, and neither moves under a hand', async () => {
  const err0 = errors.length, bad = [], moved = [], under = [];
  let looked = 0, lower = 0;
  const look = async (device) => {
    const { ctx, page } = await openBare({ ...contextOf(device), deviceScaleFactor: 1, colorScheme: 'dark' }, 'k=3333&print=quotient&tab=surface&dec=0&theme=dark');
    for (const sig of [...COVERED, ...CLEAR]) {
      await goTo(page, `k=${sig}&print=quotient&tab=surface&dec=0&theme=dark`);
      const { key, pane, signs, room } = await stands(page);
      if (!key) { bad.push(`${device.id}, ${sig}: no key`); continue; }
      looked++; if (room.down > 0 || room.size < 1) lower++;
      // (a pixel at the key's edges is let be: a line is smoothed over it)
      const px = await inkIn(page, [Math.ceil(key[0]), Math.max(Math.ceil(key[1]), Math.ceil(pane[1]) + 2), Math.floor(key[2] - key[0]), Math.floor(key[3] - Math.max(key[1], pane[1] + 2)) - 1]), hid = signs.filter((b) => covers(b, key) > 0.2 * (b[2] - b[0]) * (b[3] - b[1])).length;
      if (px > 60 || hid) bad.push(`${device.id}, ${sig}: ${px} px and ${hid} signs under the key`);
      if (CLEAR.includes(sig) && (room.down || room.size !== 1)) moved.push(`${device.id}, ${sig}: ${JSON.stringify(room)}`);
    }
    // a hand: half a turn of ∗333 brings its corners round, and the shape has the room that it had
    await goTo(page, 'k=*333&print=quotient&tab=surface&dec=0&theme=dark');
    const was = await stands(page), c = [(was.pane[0] + was.pane[2]) / 2 - 60, (was.pane[1] + was.pane[3]) / 2];
    await page.mouse.move(...c); await page.mouse.down(); await page.mouse.move(c[0] + 90, c[1] + 40, { steps: 8 }); const held = await stands(page); await page.mouse.up(); await rest(page);
    const now = await stands(page);
    for (const [when, s] of [['under a hand', held], ['after it', now]]) if (JSON.stringify(s.room) !== JSON.stringify(was.room)) under.push(`${device.id}, ${when}: ${JSON.stringify([was.room, s.room])}`);
    await ctx.close();
  };
  // a surface that is put up with Unfold open has its own room as that shuts, and not that of the one before; and one that is smaller for the key is back at the figure as sharp as it was (the eye is farther away for that, and the shutter was open)
  const opened = [];
  const opens = async (device) => {
    const { ctx, page } = await openBare({ ...contextOf(device), deviceScaleFactor: 1, colorScheme: 'dark' }, 'k=3333&print=shapes&coat=plane&tab=surface&unf=0&theme=dark');
    for (const sig of ['2*', '*333', '3333', '532', '**']) {
      await goTo(page, `k=${sig}&print=shapes&coat=plane&tab=surface&unf=0&theme=dark`);
      await page.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && u.drawn && !u.holding; }, null, { timeout: 15000 }).catch(() => null);
      const far = await page.evaluate(() => {
        const S = window.orbiflow.stage, U = window.orbiflow.unfold, c = document.getElementById('c3'), cv = new OffscreenCanvas(c.width, c.height), g = cv.getContext('2d', { willReadFrequently: true });
        // (without the last picture of before, which goes over the first ones, and without the way from one place to another: S.dropLast)
        const now = () => { S.dropLast(); S.render(performance.now()); g.clearRect(0, 0, c.width, c.height); g.drawImage(c, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
        const apart = (A, B) => { let of = 0, sum = 0; for (let i = 0; i < A.length; i += 4) { if (A[i + 3] < 26 && B[i + 3] < 26) continue; of++; sum += Math.max(...[0, 1, 2, 3].map((k) => Math.abs(A[i + k] - B[i + k]))); } return of ? +(sum / of).toFixed(2) : 99; };
        U.close(); const first = now(), shut = now(); U.open(0); U.to(0.25); now(); U.to(0); return [apart(first, shut), apart(shut, now())];
      });
      if (far.some((x) => !(x < 0.5))) opened.push(`${device.id}, ${sig}: ${far[0]} of 255 as it shuts, ${far[1]} back at the figure`);
    }
    await ctx.close();
  };
  const [laptop, ipad, ten, frame] = ['laptop', 'ipad-chrome', 'pixel-10', 'pixel-10-frame'].map((id) => pick(id)[0]);
  for (const some of [[ten, ON_SIDE, UPRIGHT], [laptop, ipad, frame]]) await Promise.all(some.map(look));
  await Promise.all([ten, ON_SIDE].map(opens));
  ok(looked === 6 * (COVERED.length + CLEAR.length) && bad.length === 0, `${COVERED.length + CLEAR.length} surfaces on six screens, the phone both ways and in the frame, the iPad both ways, the laptop: nothing of the shape is under the key`, bad.length ? `${bad.length} of ${looked}: ${bad.slice(0, 6).join('; ')}` : `(${lower} of ${looked} stand lower for it)`);
  ok(moved.length === 0, `and ${CLEAR.join(', ')}, which it never lay over, have all of their room`, moved.join(' | '));
  ok(under.length === 0, 'a hand that turns the shape changes nothing of that', under.join(' | '));
  ok(opened.length === 0, 'put up with Unfold open, a shape stands in its own room in the first picture after that is shut; and opened a little and back it is the same picture', opened.join(' | '));
  ok(errors.length === err0, 'no page errors under it', errors.slice(err0, err0 + 4).join(' | '));
}, 46);

section('a drawing chosen on the board of drawings is seen as it is chosen: on the phone both ways and on the iPad upright the board stands under the keys, and on the laptop and the iPad on its side beside the drawing, over the picture', async () => {
  const err0 = errors.length, bad = [], share = [];
  const look = async (device, isUnder) => {
    const { ctx, page } = await openBare({ ...contextOf(device), deviceScaleFactor: 1, colorScheme: 'dark' }, 'k=o&print=quotient&tab=surface&dec=0&theme=dark'), finger = await fingerOn(page);
    for (const [sig, nth] of [['o', 3], ['ooo', 3], ['237', 3], ['532', 1]]) {
      await goTo(page, `k=${sig}&print=quotient&tab=surface&dec=0&theme=dark`);
      if (device.touch) await finger.tap('#sv-key'); else await page.click('#sv-key');
      await page.waitForFunction(() => !document.getElementById('sv-board').hidden, null, { timeout: 4000 }).catch(() => null);
      // (how it stands as it opens: where it goes on, a row is cut at its foot, so that this is seen)
      const evenly = await page.evaluate(() => { const b = document.getElementById('sv-board'), foot = b.getBoundingClientRect().bottom; return b.scrollHeight > b.clientHeight + 4 && ![...b.children].some((e) => { const r = e.getBoundingClientRect(); return r.top < foot - 16 && r.bottom > foot + 2; }); });
      const tile = await page.evaluate((n) => { const b = document.getElementById('sv-board').children[n]; b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(); return { id: b.dataset.sv, at: [r.left + r.width / 2, r.top + r.height / 2] }; }, nth);
      if (device.touch) await finger.tap(tile.at); else await page.mouse.click(...tile.at);
      await page.waitForFunction((id) => { const s = window.orbiflow.surfaceViews.state(); return s.now === id && s.shown === id && !s.coming; }, tile.id, { timeout: 15000 }).catch(() => null);
      await page.waitForTimeout(500);
      const at = await page.evaluate(() => { const box = (q) => { const r = document.querySelector(q).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); }; return { board: box('#sv-board'), pane: box('#slot-main'), bar: box('.win-bar'), open: !document.getElementById('sv-board').hidden, front: window.orbiflow.surfaceViews.state().shown, high: innerHeight, over: document.documentElement.scrollWidth - innerWidth }; });
      const part = [Math.max(at.board[0], at.pane[0]), Math.max(at.board[1], at.pane[1]), Math.min(at.board[2], at.pane[2]), Math.min(at.board[3], at.pane[3])], has = part[2] > part[0] + 1 && part[3] > part[1] + 1;
      const all = await inkIn(page, [at.pane[0], at.pane[1] + 2, at.pane[2] - at.pane[0], at.pane[3] - at.pane[1] - 4]), hid = has ? await inkIn(page, [part[0], part[1], part[2] - part[0], part[3] - part[1]]) : 0;
      const pct = Math.round((100 * hid) / Math.max(1, all)); share.push(`${device.id} ${sig} ${pct} %`);
      if (!at.open || at.front !== tile.id || all < 500 || pct > (isUnder ? 0 : 40) || (isUnder ? at.board[1] < at.bar[3] : at.board[1] < at.pane[1]) || at.board[3] > at.high + 1 || at.over > 0 || evenly) bad.push(`${device.id}, ${sig}: ${pct} % of the drawing under the board${evenly ? ', which ends evenly between two rows' : ''}, ${JSON.stringify(at)}`);
      await page.evaluate(() => window.orbiflow.surfaceViews.close());
    }
    await ctx.close();
  };
  const [laptop, ipad, ten, frame] = ['laptop', 'ipad-chrome', 'pixel-10', 'pixel-10-frame'].map((id) => pick(id)[0]);
  await Promise.all([(async () => { await look(ten, true); await look(frame, true); })(), (async () => { await look(ON_SIDE, true); await look(laptop, false); })(), (async () => { await look(UPRIGHT, true); await look(ipad, false); })()]);
  // the screen turned with the board open: it stands where it stands when it is opened there
  const turned = [];
  await Promise.all([[ON_SIDE, ten], [ten, ON_SIDE], [UPRIGHT, ipad], [ipad, UPRIGHT]].map(async ([from, to]) => {
    const { ctx, page } = await openBare({ ...contextOf(from), deviceScaleFactor: 1 }, 'k=ooo&print=quotient&tab=surface&dec=0'), board = () => page.evaluate(() => { const b = document.getElementById('sv-board'); return b.hidden ? 'shut' : `${b.parentElement.id || b.parentElement.className}: ${[b.offsetLeft, b.offsetTop, b.offsetWidth, b.offsetHeight].join(' ')}`; });     // (as it is laid out: it comes in a little smaller and grows)
    const open = async () => { await page.evaluate(() => { window.orbiflow.surfaceViews.close(); window.orbiflow.surfaceViews.open(); }); await page.waitForTimeout(400); };
    await rest(page); await open(); await page.setViewportSize(to.viewport); await page.waitForTimeout(600); const was = await board(); await open(); const is = await board();
    if (was !== is || was === 'shut') turned.push(`${from.id} turned to ${to.id}: ${was}, and opened there ${is}`);
    await ctx.close();
  }));
  ok(turned.length === 0, 'and where the screen is turned under it, the phone and the iPad, each way, the board stands as one that is opened there', turned.join(' | '));
  ok(bad.length === 0, 'a drawing of o, ooo, 237 and 532 on six screens: the board stays, so that two can be compared, and the drawing is in sight; a board that goes on ends in the middle of a row, so that this is seen', bad.length ? `${bad.length}: ${bad.slice(0, 4).join(' || ')}` : `(under it: ${share.join(', ')})`);
  ok(errors.length === err0, 'no page errors under it', errors.slice(err0, err0 + 4).join(' | '));
}, 26);
