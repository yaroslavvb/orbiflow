import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, baseFor, open, rest } from '../harness.mjs';
import { boxOf } from '../helpers/opens.mjs';

section('his notes of Fri 11 Dec 2026, 18:10 to 18:15, from the iPad: the title\'s row holds the title alone ("The two left and right arrows and the question mark in the main interface should be removed"); a surface that is its own tile goes on from the tile with no rest ("drop the little pause ... the pause only needs for the surfaces where I need to do some cuts"); the unfolded globe turns about itself ("the sphere is not centered, so it\'s wobbling"); the cuts\' cards are tabs wherever there is more than one ("I have to scroll to select the cuts. I want the tabbed interface like it\'s done on the phone")', async () => {
  const err0 = errors.length;
  const wideOnes = pickDevices('laptop,ipad-chrome,ipad-safari'), phones = pickDevices('pixel-10,pixel-9');

  // ---- 18:10: at each of his screens the title's row is the title, and nothing on the page is an arrow through the
  // famous orbifolds or a question mark; the walk is still the arrow keys'
  const rows = [];
  for (const device of [...wideOnes, ...phones]) {
    const { ctx: xc, page: P } = await open(contextOf(device), 'k=*532&print=scrolls&marks=0', true, true);
    await rest(P);
    const g = await P.evaluate(() => ({
      kids: [...document.querySelectorAll('.title-row > *')].filter((el) => el.getBoundingClientRect().width > 0).map((el) => el.tagName.toLowerCase()).join(' '),
      gone: ['book-prev', 'book-next', 'book-steps', 'page-help-btn', 'page-help-pop'].filter((id) => document.getElementById(id)).join(' '),
      wide: document.documentElement.scrollWidth - window.innerWidth,
    }));
    if (!(g.kids === 'h1' && g.gone === '' && g.wide <= 0)) rows.push(`${device.id}: the row holds ${g.kids}; still there: ${g.gone || 'none'}; ${g.wide} px off the side`);
    if (device.id === 'laptop') {
      // (the book knows where the page stands once it has been read through, and the keys are the page's while nothing has the caret)
      await P.waitForFunction(() => window.orbiflow.famous.where().at >= 0 && window.orbiflow.famous.where().after, null, { timeout: 20000 }).catch(() => null);
      await P.evaluate(() => document.activeElement && document.activeElement.blur());
      // (a step slides the picture out and the next one in: the book stands on the next once the slide has changed it)
      const a = await P.evaluate(() => window.orbiflow.famous.where().at), stood = (n) => P.waitForFunction((k) => window.orbiflow.famous.where().at === k && !window.orbiflow.famous.sliding().on, n, { timeout: 8000 }).catch(() => null);
      await P.keyboard.press('ArrowRight'); await stood(a + 1);
      const b = await P.evaluate(() => window.orbiflow.famous.where().at);
      await P.keyboard.press('ArrowLeft'); await stood(a);
      const c = await P.evaluate(() => window.orbiflow.famous.where().at);
      if (!(b === a + 1 && c === a)) rows.push(`laptop: the arrow keys went from ${a} to ${b} and back to ${c}`);
    }
    await xc.close();
  }
  ok(rows.length === 0, 'at each of his five screens the title\'s row holds the title alone: no arrows through the famous orbifolds and no question mark, nor the note it opened, anywhere on the page; the arrow keys still walk the book', rows.join('; '));

  // ---- 18:11: one press of Unfold on a surface that is its own tile (nothing is cut: a kaleidoscope of the sphere, of
  // the plane and of the hyperbolic plane, a wedge and a strip between mirrors, one of each engine) goes from the
  // figure through the tile to the pattern and never rests; a surface that is cut still rests at its tile
  const watchPress = async (sig) => {
    const { ctx: xc, page: P } = await open({ viewport: { width: 900, height: 700 } }, 'k=' + sig + '&tab=surface', true, true, false, { shipped: true });
    await rest(P);
    const box = await P.locator('#unf-open').boundingBox();
    await P.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    const r = await P.evaluate(() => new Promise((done) => {
      const t0 = performance.now();
      let rested = 0, atTile = 0, sawTile = false, last = -1, back = 0, frames = 0, cut = null;
      const step = () => {
        const u = window.orbiflow.unfold.state();
        if (u.open) {
          frames++;
          if (u.resting) rested++;
          // (how long the journey stands still at the tile, in frames, resting or not)
          if (Math.abs(u.j - u.a) < 1e-6 && !u.playing) atTile++;
          if (Math.abs(u.j - u.a) < 0.02) sawTile = true;
          if (u.j < last - 1e-9) back++;
          last = u.j;
          // (is it cut? It is where a side of the tile is no mirror)
          cut = u.edges > u.mirrors;
          if (u.stop === 'pattern' && !u.playing && !u.holding && !u.resting) { done({ ok: true, rested, atTile, sawTile, back, frames, cut, plays: u.plays, ms: performance.now() - t0, lead: u.leadSeconds, fold: u.foldSeconds, tile: u.tileSeconds, key: u.id }); return; }
        }
        if (performance.now() - t0 > 60000) { done({ ok: false, rested, atTile, sawTile, back, frames, cut, plays: u.plays || 0, ms: 60000, key: u.id || '' }); return; }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }));
    await xc.close();
    return r;
  };
  const through = [], throughSaid = [];
  for (const sig of ['*532', '*333', '*237', '*5.', '*ii']) {
    const r = await watchPress(sig);
    throughSaid.push(`${sig} ${(r.ms / 1000).toFixed(1)} s`);
    // (the press, the wait before the first play, the two legs: no more than a second over what the legs take)
    if (!(r.ok && r.cut === false && r.rested === 0 && r.sawTile && r.back === 0 && r.plays >= 2 && r.atTile <= 6 && r.ms < 1000 * (r.fold + r.tile) + 2500))
      through.push(`${sig} (${r.key}): at the pattern ${r.ok}, cut ${r.cut}, ${r.rested} frames of rest, ${r.atTile} frames still at the tile, ${r.plays} legs, ${r.back} steps back, ${Math.round(r.ms)} ms for legs of ${r.fold} and ${r.tile} s`);
  }
  ok(through.length === 0, 'one press takes a surface that is its own tile from its figure through the tile to the pattern with no rest at the tile: a kaleidoscope of the sphere (∗532, his note\'s), of the plane (∗333) and of the hyperbolic plane (∗237), a wedge (∗5•) and a strip (∗∞∞) between mirrors; the journey stands at the tile for no more than a few frames between its two legs, and takes no longer than its legs and the wait before the first', through.length ? through.join('; ') : `(${throughSaid.join(', ')})`);
  const cutOne = await watchPress('237');
  ok(cutOne.ok && cutOne.cut === true && cutOne.rested >= 30 && cutOne.plays >= 2, 'a surface that is cut still rests at its tile on the way: 237 opens along its seams, stands for most of a second, and goes on by itself', `(${cutOne.rested} frames of rest; ${cutOne.plays} legs; ${(cutOne.ms / 1000).toFixed(1)} s)`);

  // ---- 18:12: the unfolded globe turns about itself. Over the whole pattern of a surface of the sphere the eye's frame
  // is the globe's own (unfold-sph.js; test/unfold-sph.test.js holds its middle to the globe's on every such surface);
  // here, by the picture: a drag of the pointer turns it, and the middle of its ink stays where it was. On the build
  // before (9e5d1d7) the same four drags moved it 15 to 55 px, 4 to 12 % of its width.
  // (Since Thu 24 Dec 2026 the globe at the end is the Pattern's own, in the Surface's box, and a hand on it is a hand on the Pattern's)
  {
    const { ctx: xc, page: P } = await open({ viewport: { width: 1000, height: 760 } }, 'k=*532&tab=surface&unf=1', true, true);
    const inkBox = async () => {
      const shot = await boxOf(P);
      return P.evaluate(async (b64) => {
        const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
        const W = img.width, H = img.height, o = document.createElement('canvas'); o.width = W; o.height = H;
        const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
        const box = document.getElementById('stage3').getBoundingClientRect(), k = H / box.height, top = Math.floor((document.getElementById('unf-nav').getBoundingClientRect().top - box.top) * k) - 4;
        const d = g.getImageData(0, 0, W, top).data, g0 = 4 * (14 * W + 14);
        let x0 = W, x1 = -1, y0 = top, y1 = -1;
        for (let y = 7; y < top; y++) for (let x = 7; x < W - 7; x++) { const i = 4 * (y * W + x); if (Math.abs(d[i] - d[g0]) + Math.abs(d[i + 1] - d[g0 + 1]) + Math.abs(d[i + 2] - d[g0 + 2]) > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
        return { cx: (x0 + x1) / 2 / k, cy: (y0 + y1) / 2 / k, w: (x1 - x0) / k, h: (y1 - y0) / k };
      }, shot);
    };
    const wobble = [], wobbleSaid = [];
    for (const sig of ['*532', '532', '3*2', '22', '*']) {
      await P.goto(baseFor() + '#k=' + encodeURIComponent(sig) + '&tab=surface&unf=1'); await P.reload();
      await P.waitForFunction(() => window.orbiflow && window.orbiflow.unfold && window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().drawn, null, { timeout: 30000 });
      await P.waitForFunction(() => !window.orbiflow.state().moving, null, { timeout: 15000 }).catch(() => null); await waitFrames(P, 4);
      const box = await P.locator('#stage3').boundingBox(), mx = box.x + box.width / 2, my = box.y + box.height * 0.45, a = await inkBox();
      let worst = 0, turned = false;
      const eye0 = await P.evaluate(() => window.orbiflow.state().address);
      for (const [dx, dy] of [[160, 0], [0, 120], [-220, 60], [90, -150]]) {
        await P.mouse.move(mx, my); await P.mouse.down();
        for (let i = 1; i <= 8; i++) await P.mouse.move(mx + (dx * i) / 8, my + (dy * i) / 8);
        await P.mouse.up();
        await P.waitForFunction(() => !window.orbiflow.state().moving, null, { timeout: 15000 }).catch(() => null); await P.waitForTimeout(500); await waitFrames(P, 3);
        const b = await inkBox();
        worst = Math.max(worst, Math.hypot(b.cx - a.cx, b.cy - a.cy));
      }
      const eye1 = await P.evaluate(() => window.orbiflow.state().address);
      turned = eye0 !== eye1;
      wobbleSaid.push(`${sig} ${worst.toFixed(1)} px of ${a.w.toFixed(0)}`);
      if (!(a.w > 200 && a.h > 200 && turned && worst < 0.012 * a.w + 1.5)) wobble.push(`${sig}: the globe's picture is ${a.w.toFixed(0)} by ${a.h.toFixed(0)} px; after the turns its middle stood ${worst.toFixed(1)} px off; the eye turned ${turned}`);
    }
    await xc.close();
    ok(wobble.length === 0, 'the unfolded globe turns about itself: on ∗532, 532, 3∗2, 22 and ∗, with the whole pattern made, four drags of the pointer turn the picture and the middle of its ink stays where it was, to a hundredth of its width', wobble.length ? wobble.join('; ') : `(the middle moved at most: ${wobbleSaid.join(', ')})`);
  }

  // ---- 18:15: the cuts' cards are tabs wherever there is more than one. At each of his wide screens, on 333333 with
  // its three cuts (his view): one card open, the three tabs on one line, nothing to scroll; a tab opens its card
  // and does nothing else; with one cut left the card is a card. On his phones it is the compact page's, as it was.
  const HASH = 'k=333333&p=12a.34b.05c.acb&c=3.84969_-0.468_1/3.84969_0.369_2/3.84969_0_3&chart=klein&print=chain&marks=0';
  const cardsOf = (pg) => pg.evaluate(() => {
    const cards = [...document.querySelectorAll('#cards .card')], root = document.documentElement, shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).display !== 'none'; };
    const picks = cards.map((c) => c.querySelector('.card-pick').getBoundingClientRect());
    const rowsOf = (c) => [...c.querySelectorAll('.row')].filter(shown).length;
    const last = cards.length ? Math.max(...cards.flatMap((c) => [...c.querySelectorAll('.card-pick, .row')].filter(shown).map((el) => el.getBoundingClientRect().bottom))) : 0;
    return {
      n: cards.length, tabs: root.classList.contains('cut-tabs'), toy: root.classList.contains('toy'), open: cards.map((c) => c.dataset.open === '1'), rows: cards.map(rowsOf),
      tops: picks.map((r) => Math.round(r.top)), tall: picks.map((r) => Math.round(r.height)), across: picks.map((r) => Math.round(r.width)),
      expanded: cards.map((c) => c.querySelector('.card-pick').getAttribute('aria-expanded')),
      bottom: Math.round(last), vh: window.innerHeight, pageTall: root.scrollHeight - window.innerHeight, wide: root.scrollWidth - window.innerWidth,
      sel: window.orbiflow.state().sel ? window.orbiflow.state().sel.length : 0, address: window.orbiflow.state().address,
    };
  });
  const tabsBad = [], tabsSaid = [];
  for (const device of wideOnes) {
    const { ctx: xc, page: P } = await open(contextOf(device), HASH, true, false);
    await rest(P);
    let c = await cardsOf(P);
    const one = (q) => q.open.filter(Boolean).length === 1 && q.rows.every((n, i) => (q.open[i] ? n >= 1 : n === 0));
    const okThree = c.n === 3 && c.tabs && !c.toy && one(c) && new Set(c.tops).size === 1 && c.tall.every((h) => h >= 36) && c.across.every((w) => w >= 44) && c.bottom <= c.vh && c.pageTall <= 1 && c.wide <= 0 && c.expanded.filter((x) => x === 'true').length === 1;
    // a tab that is not the open one: a press of the hand opens its card, and nothing else happens
    const closed = c.open.findIndex((o) => !o), before = c.address;
    const pb = await P.locator('#cards .card').nth(closed).locator('.card-pick').boundingBox();
    await P.mouse.click(pb.x + pb.width / 2, pb.y + pb.height / 2); await waitFrames(P, 3);
    const d = await cardsOf(P);
    const okPress = one(d) && d.open[closed] && d.address === before && d.sel === c.sel;
    // the open card's own slider moves its cut
    const moved = await P.evaluate((i) => { const el = document.querySelectorAll('#cards .card')[i].querySelector('input[type=range]'); el.focus(); return el.value; }, closed);
    await P.keyboard.press('ArrowRight'); await rest(P);
    const after = await P.evaluate((i) => document.querySelectorAll('#cards .card')[i].querySelector('input[type=range]').value, closed);
    // one cut joined: two cards, still tabs; another: one card, and no tabs
    await P.locator('#cards .card[data-open="1"] .join').click(); await rest(P);
    const two = await cardsOf(P);
    await P.locator('#cards .card[data-open="1"] .join').click(); await rest(P);
    const lone = await cardsOf(P);
    const okJoin = two.n === 2 && two.tabs && one(two) && lone.n === 1 && !lone.tabs && lone.rows[0] >= 1;
    tabsSaid.push(`${device.id}: tabs ${c.across.join('/')} px wide on one line at ${c.tops[0]}, the card ends at ${c.bottom} of ${c.vh}`);
    if (!(okThree && okPress && after !== moved && okJoin))
      tabsBad.push(`${device.id}: three cuts ${okThree ? 'ok' : `(tabs ${c.tabs}, toy ${c.toy}, open ${c.open.join()}, rows ${c.rows.join()}, tops ${c.tops.join()}, ${c.tall.join()} tall, ${c.across.join()} wide, ends at ${c.bottom} of ${c.vh}, the page ${c.pageTall} px taller, ${c.wide} wider, expanded ${c.expanded.join()})`}; a press ${okPress ? 'ok' : `(open ${d.open.join()}, the address ${d.address === before ? 'kept' : 'changed'}, chosen ${d.sel})`}; the slider ${moved} → ${after}; joined ${okJoin ? 'ok' : `(${two.n} cards tabs ${two.tabs}, then ${lone.n} tabs ${lone.tabs} rows ${lone.rows.join()})`}`);
    await xc.close();
  }
  ok(tabsBad.length === 0 && tabsSaid.length === wideOnes.length, 'at each of his wide screens (the laptop, the iPad in Chrome and in Safari) the three cuts of 333333 are one card with three tabs on one line: one open with its Length and its Twist, the others their tabs alone, all of it on the screen with nothing to scroll; a press on a tab opens its card and changes nothing else; the open card\'s slider moves its cut; with one cut joined there are two tabs, and with one cut left the card is a card', tabsBad.length ? tabsBad.join('; ') : `(${tabsSaid.join('; ')})`);
  const phoneBad = [];
  for (const device of phones) {
    const { ctx: xc, page: P } = await open(contextOf(device), HASH, true, false);
    await rest(P);
    const c = await cardsOf(P);
    if (!(c.n === 3 && c.toy && !c.tabs && c.open.filter(Boolean).length === 1 && c.rows.every((n, i) => (c.open[i] ? n >= 1 : n === 0)) && new Set(c.tops).size === 1 && c.wide <= 0)) phoneBad.push(`${device.id}: toy ${c.toy}, tabs ${c.tabs}, open ${c.open.join()}, rows ${c.rows.join()}, tops ${c.tops.join()}`);
    await xc.close();
  }
  ok(phoneBad.length === 0, 'on his phones it is the compact page\'s tabs, as it was: one card open, three tabs on one line', phoneBad.join('; '));
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 30);
