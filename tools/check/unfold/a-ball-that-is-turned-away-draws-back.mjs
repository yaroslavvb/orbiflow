import { section, errors, ok } from '../harness.mjs';
import { steppedByHand } from '../helpers/stepped.mjs';
import { frames, hand, lies, prepare } from '../helpers/open-hand.mjs';
import { SWIPES } from '../../../test/_his-swipes.js';

// His answer of Mon 28 Dec 2026, asked what a ball is to do whose small tile a swipe has turned right out of the pane: "ball shrink back so that it gets back in view". Until then nothing at all was left there of ∗532, 532 and ∗432, not even the
// ball's outline. The class, all fourteen families under every hand, is in test/open-ball-back.test.js, by numbers. Here the page itself goes: his own swipes and a finger's flicks, on three of his screens, by night and by day. What is seen is
// asked of the picture, px by px: of what lies open, and of the ball's outline once it is turned over; and the page's own meters are asked what they made of a picture that gets smaller by itself.
const VIEWS = [
  ['the tile of ∗532', 'k=*532&print=pebbles&marks=0', 0.5, 'laptop', ['up', 'and back']], ['the first copies of 532 in the Jets', 'k=532&print=jets&marks=0', 0.61, 'laptop', ['up']],
  ['the tile of ∗432 by day', 'k=*432&print=scrolls&marks=0&theme=light', 0.5, 'ipad-chrome', ['a flick up']], ['the tile of ∗332 in the Quotient', 'k=*332&print=quotient', 0.5, 'pixel-10', ['a flick across']],
];
/** Turned over upwards by 110 degrees, and a little aside by 175: what is open is on the far side then. */
const TURNED = ['-0.8191520_0_0_0.5735764', '-0.9703660_0.2329630_0_0.0436194'];
/** A stroke of the hand that the device has, and its run. look: what is open is asked for at every fourth picture → the px² of it, the least of all and where it rests */
const stroke = (page, path, look) => page.evaluate(async ([path, look]) => {
  const D = window.__step, H = window.__hand, { left, top, right, bottom } = H.clear(), W = right - left, h = bottom - top, seen = [], after = (i) => { if (look && i % 4 === 0) seen.push(H.inSight()); };
  if (Array.isArray(path)) {
    const [x, y] = [left + 0.52 * W, top + 0.6 * h], el = document.elementFromPoint(x, y); let i = 0;
    for (let n = 0; n < 220 && (i < path.length || window.orbiflow.disc.moving()); n++) { await D.frame(() => { for (; i < path.length && 0.06 * (path[i][0] - path[0][0]) < n + 0.01; i++) { const [, dx, dy] = path[i]; el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, deltaX: dx, deltaY: dy, wheelDeltaX: -3 * dx, wheelDeltaY: -3 * dy })); } }); after(n); }
  } else {
    const [dx, dy] = path === 'a flick up' ? [0.02 * W, -0.5 * h] : [0.55 * W, 0.1 * h], from = [left + (dx > 0.3 * W ? 0.2 : 0.5) * W, top + 0.72 * h];
    await H.stroke(Array.from({ length: 9 }, (_, k) => [from[0] + (dx * k) / 8, from[1] + (dy * k) / 8])); for (let n = 0; n < 220 && window.orbiflow.disc.moving(); n++) { await D.frames(1); after(n); }
  }
  await D.frames(20); seen.push(H.inSight()); return { least: Math.min(...seen), rests: seen.at(-1) };
}, [path, look]);
/** The ball as it rests: { r, all: is it whole in the pane, and as one open tile over the strip of keys, rim: the share of its outline that is to be seen, address }. (As the copies come it goes to where the Pattern has it, whose globe has the strip over its foot) */
const ball = (page) => page.evaluate(() => {
  const S = window.orbiflow.stage, s = S.sheetSeen(), { left, top, right } = window.__hand.clear(), { foot, tile } = window.__hand.told, bottom = top + s.height * (tile > 1e-3 ? 1 : 1 - foot), [x, y] = [s.left + s.x, s.top + s.y]; S.dropLast?.(); S.render(performance.now());
  const c = S.canvas, k = c.width / s.width, cv = Object.assign(document.createElement('canvas'), { width: c.width, height: c.height }), g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0); const { data: d } = g.getImageData(0, 0, c.width, c.height); let on = 0;
  for (let i = 0; i < 180; i++) { const a = (i * Math.PI) / 90; let most = 0; for (let e = -2.5; e <= 2.5; e += 0.5) { const u = Math.round((s.x + (s.r + e) * Math.cos(a)) * k), v = Math.round((s.y + (s.r + e) * Math.sin(a)) * k); if (u >= 0 && v >= 0 && u < c.width && v < c.height) most = Math.max(most, d[4 * (v * c.width + u) + 3]); } if (most > 40) on++; }
  return { r: s.r, all: x - s.r > left && x + s.r < right && y - s.r > top - 1 && y + s.r < bottom + 1, rim: on / 180, address: location.hash.slice(1) };
});
/** Of a swipe that takes the tile up and away: how strong the ball's outline is on its lower half, where nothing else lies, at its strongest px, of 255, in each picture that has it one part in fifty smaller or larger, and where it rests: { goes, rests, n } */
const outline = (page, path) => page.evaluate(async (path) => {
  const D = window.__step, O = window.orbiflow, S = O.stage, H = window.__hand, { left, top, right, bottom } = H.clear(), [x, y] = [left + 0.52 * (right - left), top + 0.6 * (bottom - top)], el = document.elementFromPoint(x, y), cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true });
  const most = (reach) => { const s = S.sheetSeen(), c = S.canvas, k = c.width / s.width; Object.assign(cv, { width: c.width, height: c.height }); g.drawImage(c, 0, 0); const { data: d } = g.getImageData(0, 0, c.width, c.height); let on = 0; for (let i = 0; i < 40; i++) { const a = ((20 + 3.5 * i) * Math.PI) / 180; for (let r = s.r - reach; r <= s.r + reach; r += 0.5 / k) { const u = Math.round((s.x + r * Math.cos(a)) * k), v = Math.round((s.y + r * Math.sin(a)) * k); if (u >= 0 && v >= 0 && u < c.width && v < c.height) on = Math.max(on, d[4 * (v * c.width + u) + 3]); } } return on; };
  let i = 0, was = S.sheetSeen().r, goes = 0, count = 0;
  for (let n = 0; n < 220 && (i < path.length || O.disc.moving()); n++) {
    await D.frame(() => { for (; i < path.length && 0.06 * (path[i][0] - path[0][0]) < n + 0.01; i++) { const [, dx, dy] = path[i]; el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, deltaX: dx, deltaY: dy, wheelDeltaX: -3 * dx, wheelDeltaY: -3 * dy })); } });
    const { r } = S.sheetSeen(); if (Math.abs(r / was - 1) > 0.02) { goes = Math.max(goes, most(2.5 * Math.abs(r - was) + 4)); count++; } was = r;
  }
  await D.frames(40); return { goes, rests: most(3), n: count };
}, path);
/** What the page's meters have counted since they were asked last. (The events of a swipe come as unevenly here as they came to him, and the wheel's meter says that much: it is of the hand, and not of the picture) */
const counted = (page) => page.evaluate(() => { const f = window.orbiflow.fidelity.get(); window.orbiflow.fidelity.reset(); return { faults: [...f.events.map((e) => e.channel || e.kind), ...f.anomalies.map((a) => a.kind).filter((k) => /pop|blank|vanish|drift|jump|ghost/.test(k))], ghosts: f.ghost.ghostFrames, moved: f.ghost.movingFrames }; });

section('his answer of Mon 28 Dec 2026 ("ball shrink back so that it gets back in view"): a small tile that is swiped out of the pane takes its ball back into it, outline and all, and the ball comes near again with it', async () => {
  const err0 = errors.length, bare = [], cut = [], told = [], said = [], away = []; let round = null;
  for (const [name, hash, j, device, hands] of VIEWS) {
    const at = `${hash}&tab=surface&unf=${j}`, { ctx, page } = await steppedByHand(at, device), strokes = hands.map((h) => (SWIPES[h] ? [`his swipe ${h}`, SWIPES[h]] : [h, h]));
    const home = async () => { await page.keyboard.press('0'); await frames(page, 60); }, opens = async (address) => { await page.evaluate((a) => { location.hash = a; }, address); await frames(page, 30); await lies(page, j); };
    try {
      await prepare(page); await lies(page, j); const front = await ball(page);
      for (const [what, path] of strokes) {
        // (once looked at, and once with the meters alone, which count every picture that is drawn)
        const seen = await stroke(page, path, true), rests = await ball(page), says = `${name}, ${what}`; said.push(`${says}: ${seen.least} px² at the least and ${seen.rests} at rest, on a ball of ${front.r.toFixed(0)} px and ${rests.r.toFixed(0)} by then`);
        if (!(seen.least > 0 && seen.rests > 1200)) bare.push(said.at(-1));
        await home(); const again = await ball(page); if (Math.abs(again.r - front.r) > 1e-6) away.push(`${says}: ${again.r} px at home, of ${front.r}`);
        await counted(page); await stroke(page, path, false); await home(); const m = await counted(page); if (m.faults.length || m.ghosts || m.moved < 20) told.push(`${says}: ${JSON.stringify(m)}`);
      }
      if (!round) { round = await outline(page, SWIPES.up); await home(); }
      // (its link: the same turn, in the same size)
      await stroke(page, strokes[0][1], false); await frames(page, 90); const was = await ball(page); await opens('k=632'); await opens(was.address);
      const again = await ball(page); if (!(Math.abs(again.r / was.r - 1) < 1e-3)) away.push(`${name}: ${again.r.toFixed(1)} px by its link, and ${was.r.toFixed(1)} before`);
      for (const turn of TURNED) { await opens(`${at}&hand=${turn}`); const b = await ball(page), much = await hand(page, 'inSight'); if (!b.all || b.rim < 0.97 || much < 1200) cut.push(`${name}, by ${turn}: ${b.r.toFixed(0)} px, ${b.all ? 'all' : 'not all'} in the pane, ${Math.round(100 * b.rim)} % of its outline, ${much} px² of what is open`); }
    } finally { await ctx.close(); }
  }
  ok(bare.length === 0, 'at every picture of his swipes and of a finger’s flicks, and where they rest, some of what lies open is in the pane', (bare.length ? bare : said).join('; '));
  ok(cut.length === 0, 'turned over it has all of itself in the pane, by its outline, and what is open on its far side', cut.join('; '));
  ok(away.length === 0, '0 brings it home as large as it was, and its link opens it as it stands', away.join('; '));
  // (smeared as the places of the ball are it stood sharp in the middle of its way, 107 of 255, with a glow on its inner side, and went from size to size in steps. 40 is what the mean of its way has)
  ok(round.n > 5 && round.goes < 65 && round.rests > 200, 'its outline goes through the shutter as it gets smaller, and is sharp at rest', JSON.stringify(round));
  ok(told.length === 0, 'and the page counts no pop and no ghost as it gets smaller and larger', told.join('; '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 25);
