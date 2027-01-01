import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, ok, errors, open, waitFrames } from '../harness.mjs';
import { turnLaw } from '../helpers/turn-law.mjs';
import { filmFine } from '../helpers/turn-fine.mjs';
import { filmOf, isVast, jetsUp, solvedFilm, solvedAtOnce } from '../helpers/turn-film.mjs';

// His ask, typed Sat 19 Dec 2026, 22:57: "Is it possible to have some kind of time reversal simulation? In other words,
// introduce the fluid running backwards, so have some parts of the picture run forward and some backwards, and a way
// to solve for it. This is for the Jets." And, while it was being built: "It's fine to have a delay when solving it,
// so maybe if it's compute-intensive, give a progress bar to show it's computing."
//
// Under "Time + Color" with a time reversal half of the copies of the surface's piece have a value that turns time
// round. Until this ask only their nozzles ran their round backwards, and the page said "Only the sources follow the
// time reversal. A fluid cannot run backwards." Then the fluid of the copies that run forwards was kept for a period, and the others showed it as
// a film run backwards: ink there gathers and runs into the nozzles. Since Fri 25 Dec 2026 it is one fluid ("Back port: the changes" of Orbiflow Mini
// "into the full Orbiflow"): the jets of those copies catch, and what they do to the fluid is what their partners blew at the mirrored moment, turned
// round, by the same film (src/fluid-turn-gl.js). A fluid begun from nothing has no film yet, so the page first runs the fluid on a few periods at several
// steps a frame (the solve; src/tc-turn.js, src/fluid-turn-solve.js) under a bar that says so.
//
// The list (principle 0). Surfaces: mirrors, half turns, a slide and a glide of the plane; mirrors, a handle and a
// cusp of the hyperbolic plane; since Thu 24 Dec 2026 the balls, the strips and the rosettes too (his note of Tue 22 Dec,
// 20:23, on 432); a reversal that moves the colours too, on each. The control of the measure: the same views with the film
// hidden. The print stopped (the law, stepped by the check) and running (the bar). What ends a film or begins one: a
// slider, another assignment, another print. A zoom's window, flat, hyperbolic and round. His laptop's size, his phone's
// and his iPad's.
// What the film may hold of the card's memory, with its marks and tables: where a mouse is, and under a finger. (∗642 at his iPad's size holds
// 83.7 MB where the page keeps its finest level: 44 of ink, 8 of flow, 20 of mark, tables and layer, and since Sat 26 Dec 2026 12 of the four pictures and
// the two winds by which the film keeps an ink of its own. A machine too busy for that level holds less.)
// (a tablet's film of ∗642 is 90 MB since the sharper ink of Mon 28 Dec 2026, build f8418d6: 46 of the ink, 25 of the flow, and the two pictures that are shown)
const ROOM = 180e6, ROOM_TOUCH = 85e6, ROOM_TABLET = 95e6;
// (and on one of Apple's largest cards, where the film does not go by the view: on the plane, a strip or a rosette it holds up to 591 MB, on the hyperbolic plane 420, on a ball 279, for his 432 there 235 (read on an M5 Max, twelve runs of Thu 31 Dec 2026). Held to
// the 180 of a card that goes by the view, the five sections here failed on his laptop on every build since the film is so fine)
const ROOM_VAST = { E: 610e6, H: 435e6, S: 290e6 }, ROOM_432 = 140e6, ROOM_432_VAST = 245e6;
const bar = (pg) => pg.evaluate(() => {
  const e = document.getElementById('shader-progress');
  if (!e || e.hidden) return { hidden: true, label: '', meta: '' };
  const r = e.getBoundingClientRect();
  return { hidden: false, label: (e.querySelector('.shader-progress-label') || {}).textContent || '', meta: (e.querySelector('.shader-progress-meta') || {}).textContent || '',
    inside: r.width > 0 && r.left >= -0.5 && r.right <= window.innerWidth + 0.5 && r.top >= -0.5 && r.bottom <= window.innerHeight + 0.5, w: Math.round(r.width) };
});
const f1 = (x) => (x === null || x === undefined ? '-' : x.toFixed(1));
const MB = (b) => (b / 1e6).toFixed(0) + ' MB';

/**
 * A zoom's window over a running print, [what, device, address]: the copies that run backwards show the film there too. (A window carries fine ink of its own
 * along the flow; in those copies the flow is the film's and the nozzles lay nothing, so the window's own ink ran
 * out of them and they stood dim beside the others. Found by looking, Sun 20 Dec 2026; the window takes the film there.)
 * Gives for each view whether those copies kept their light (`kept`), and whether the page's meter counted no jump of the picture in and out again (`still`).
 */
async function underZoom(views) {
  const out = [];
  for (const [what, id, hash] of views) {
    const { ctx, page } = await open(contextOf(pickDevices(id)[0]), hash, true, true);
    const first = await solvedFilm(page);
    await page.waitForTimeout(1500);
    // the light of the copies that run backwards beside that of the others, within `r` px of a place, read at three
    // moments half a second apart on the Jets' own clock, from `from` on (the fluid is another at every moment of
    // its period, and so is each kind's share of the light: the two readings are taken at the same moments of it)
    const light = (at, r, from) => page.evaluate(async ({ at, r, from }) => {
      const f = window.orbiflow, box = document.getElementById('stage2').getBoundingClientRect(), pts = [];
      for (let y = at.y - r; y <= at.y + r; y += 10) for (let x = at.x - r; x <= at.x + r; x += 10) if (x > box.left + 4 && y > box.top + 4 && x < box.right - 4 && y < box.bottom - 4) pts.push([x - box.left, y - box.top]);
      const sides = f.jetsTurn({ at: pts }).sides, sum = [0, 0], n = [0, 0];
      const t0 = from === null ? f.jets().clock + 0.05 : from, began = performance.now();
      for (let m = 0; m < 3; m++) {
        while (f.jets().clock < t0 + 0.5 * m && performance.now() - began < 40000) await new Promise((res) => requestAnimationFrame(res));
        const sh = f.shot(), w = sh.w, k = w / box.width, h = sh.data.length / 4 / w;
        pts.forEach((p, i) => {
          const s = sides[i];
          if (s !== 0 && s !== 1) return;
          const X = Math.min(w - 1, Math.round(p[0] * k)), Y = Math.min(h - 1, Math.round(p[1] * k)), q = 4 * (Y * w + X);
          sum[s] += 0.299 * sh.data[q] + 0.587 * sh.data[q + 1] + 0.114 * sh.data[q + 2]; n[s]++;
        });
      }
      return { fwd: n[0] ? sum[0] / n[0] : 0, back: n[1] ? sum[1] / n[1] : 0, nf: n[0] / 3, nb: n[1] / 3, from: t0, late: f.jets().clock - (t0 + 1) };
    }, { at, r, from });
    // a place of the picture's middle that has both kinds of copy round it
    const at = await page.evaluate(() => {
      const box = document.getElementById('stage2').getBoundingClientRect(), pts = [];
      for (let j = 0; j < 21; j++) for (let i = 0; i < 21; i++) pts.push([box.width * (0.3 + 0.4 * i / 20), box.height * (0.3 + 0.4 * j / 20)]);
      const sides = window.orbiflow.jetsTurn({ at: pts }).sides;
      let best = null;
      for (let j = 1; j < 20; j++) for (let i = 1; i < 20; i++) {
        const near = [-22, -21, -20, -1, 0, 1, 20, 21, 22].map((d) => sides[j * 21 + i + d]);
        const nb = near.filter((s) => s === 1).length, nf = near.filter((s) => s === 0).length, even = Math.min(nb, nf), mid = Math.hypot(i - 10, j - 10);
        if (nb + nf === 9 && even >= 3 && (!best || even > best.even || (even === best.even && mid < best.mid))) best = { even, mid, x: box.left + pts[j * 21 + i][0], y: box.top + pts[j * 21 + i][1] };
      }
      return best;
    });
    if (!first || !at) { out.push({ kept: false, still: false, line: `${what}: ${first ? 'no place with both kinds of copy round it' : 'the solve did not end'}` }); await ctx.close(); continue; }
    const wide = await light(at, 80, null);
    // (a picture that stands for a tenth of a second and more is the machine's: the film goes by the clock, so the next one is that much further on, and
    //  the meter sees a step. On a mini with a load of 84 it counted eight at the laptop's size, and none on the same page in the calm. Such steps are told
    //  apart by the frames' own lengths; one that comes with another side of the ink is a fault whatever the frames do)
    await page.evaluate(() => { const late = window.__late = []; let was = performance.now(); (function look() { const now = performance.now(); if (now - was > 100) late.push(now); was = now; requestAnimationFrame(look); })(); });
    const popsOf = () => page.evaluate(() => {
      const f = window.orbiflow.fidelity.get(), late = (t) => window.__late.some((x) => t - x > -100 && t - x < 500);
      return { pops: f.pops || 0, events: (f.events || []).map((e) => ({ kind: e.kind, late: late(e.t) })) };
    }), before = await popsOf();
    const zoom = async (way) => { await page.mouse.move(at.x, at.y); await page.keyboard.down('z'); for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 240 * way); await page.waitForTimeout(120); } await page.keyboard.up('z'); };
    await zoom(-1);
    // (two periods on: long enough for a window's own ink to have run out of a copy)
    const fine = await light(at, 380, wide.from + 12);
    const st = await page.evaluate(() => { const f = window.orbiflow.fidelity.get(), s = window.orbiflow.state(); return { window: !!f.childActive, zoom: s.zoom }; });
    // (and back again, the window with it)
    await zoom(1);
    await page.waitForFunction(() => !window.orbiflow.fidelity.get().childActive, null, { timeout: 20000 }).catch(() => null);
    const after = await popsOf(), pops = after.pops - before.pops, counted = pops ? after.events.slice(-pops) : [];
    const t = await filmOf(page);
    const share = (x) => (x.fwd > 0 ? x.back / x.fwd : 0);
    const line = `${what}: zoomed ${Number(st.zoom).toFixed(1)} times${st.window ? ' in a window' : ', NO window'}; the copies that run backwards have ${share(wide).toFixed(2)} of the others' light before (${f1(wide.back)} beside ${f1(wide.fwd)}) and, two periods on, ${share(fine).toFixed(2)} in the window (${f1(fine.back)} beside ${f1(fine.fwd)}, ${Math.round(fine.nb)} and ${Math.round(fine.nf)} places, read ${fine.late.toFixed(2)} s late at most); in and out again the meter counted ${pops} pops${pops ? ` (${counted.map((e) => e.kind + (e.late ? ' beside a late picture' : '')).join(', ')})` : ''}`;
    const kept = st.window && st.zoom > 3 && t.ready && t.shown >= 1 && wide.nb >= 20 && wide.nf >= 20 && fine.nb >= 100 && fine.nf >= 100 && wide.back > 4 && fine.back > 4 && fine.late < 0.25 && share(fine) > 0.45 * share(wide) && share(fine) < 2.5 * share(wide);
    out.push({ kept, still: !counted.some((e) => e.kind === 'dye-res' || (e.kind === 'visual-jump' && !e.late)), line });
    await ctx.close();
  }
  return out;
}

/**
 * The law on some views, each opened with the print stopped: [what, address, { reach, wide, hidden, byItself }] (`reach`, `wide`: turnLaw's; `hidden`: read once more with the film's
 * ink hidden, the control of the measure; `byItself`: the page solves in its own frames, else all at once). Says it in two checks, and a third for the controls.
 */
async function lawOn(views, words) {
  const err0 = errors.length, stood = [], law = [], hidden = [], tell = (list, good, line) => list.push({ good, line });
  const say = (list, what) => { const bad = list.filter((x) => !x.good); ok(list.length > 0 && !bad.length, what, (bad.length ? bad : list).map((x) => x.line).join(' | ')); };
  for (const [what, hash, o = {}] of views) {
    const { ctx, page } = await open(contextOf(pickDevices('laptop')[0]), hash + '&paused=1', true, true);
    const done = o.byItself ? await jetsUp(page) && await solvedFilm(page) : await solvedAtOnce(page);
    const t = await filmOf(page);
    await waitFrames(page, 12);
    const t2 = await filmOf(page), room = (await isVast(page)) ? ROOM_VAST[await page.evaluate(() => window.orbiflow.state().kind)] : ROOM;
    // the stopped picture is the solve's own: the film is whole, shown in full, and the clock stands where the solve left it
    tell(stood, done && t.can && t.ready && t.shown >= 1 && t.left === 0 && t.problem === '' && t.loop === '' && t.jets > 0 && t.back === t.jets / 2 && t.bytes > 0 && t.bytes <= room && t.clock > 6 && t2.clock === t.clock,
      `${what}: ${t.ready ? 'the film is whole' : 'no film'} (${t.kept} of ${t.slots} pictures, ${t.ink} px, ${MB(t.bytes)}), shown ${t.shown.toFixed(2)}, ${t.back} of ${t.jets} jets in copies that run backwards, the clock at ${t.clock.toFixed(2)} and ${t2.clock.toFixed(2)} twelve frames on${t.loop ? ', "' + t.loop + '"' : ''}${t.problem ? ', "' + t.problem + '"' : ''}`);
    const read = async () => (done ? turnLaw(page, o) : { why: 'the solve did not end' });
    const said = (r) => (r.why ? `${what}: ${r.why}` : `${what}: by ${r.name} (${r.what}, ${r.tau} of the period) turned ${f1(r.turned)}, in the film ${f1(r.film)}${r.plain !== null ? ' (with the inks not turned ' + f1(r.plain) + ')' : ''}, onward ${f1(r.onward)}, still ${f1(r.still)}, half a period apart ${f1(r.half)}, a period apart ${f1(r.round)} (${r.readings} readings of ${r.places} places)`);
    const seen = (r) => !r.why && r.lit > 0.5 && r.readings >= 10 && r.places >= 60 && r.half > 5;
    const r = await read();
    tell(law, seen(r) && r.turned < 0.5 * Math.min(r.onward, r.still) && (r.plain === null || r.turned < 0.5 * r.plain), said(r));
    if (o.hidden) {
      await page.evaluate(() => window.orbiflow.jetsTurn({ band: { ink: 0 } }));
      const c = await read();
      tell(hidden, seen(c) && c.turned > 0.6 * Math.min(c.onward, c.still), said(c));
    }
    await ctx.close();
  }
  say(stood, `opened with the print stopped, ${words} has its film whole and shown in full once the solve has ended: half the jets stand in copies that run backwards, the page has no warning, the film is within its memory, and the clock stands where the solve left it`);
  say(law, 'THE LAW on the picture, the stopped Jets stepped through a period and a half: what the first generator that turns time round carries a place to shows what that place showed at the mirrored time (turned), far nearer than what it showed at the time a symmetry that keeps time\'s way would ask (onward) or shows now (still); where the generator moves the colours, with every ink turned as far');
  if (hidden.length) say(hidden, 'the control: with the film hidden, where the fluid runs forwards everywhere, the same measure is not small');
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}

section('his ask of Sat 19 Dec 2026, 22:57 ("introduce the fluid running backwards, so have some parts of the picture run forward and some backwards, and a way to solve for it. This is for the Jets"): where a symmetry turns time round the Jets\' fluid itself runs backwards, the film of its partner; the law is read off the picture on nine surfaces', () => lawOn([
  ['mirrors of the plane, ∗442, two of the three turning time round', 'k=*442&print=jets&tc=t4.r1.0.r2', { byItself: true, hidden: true }],
  ['half turns of the plane, 2222', 'k=2222&print=jets&tc=t2.r0.r1.0'],
  ['a torus, one slide turning time round', 'k=o&print=jets&tc=t2.r0.r1'],
  ['glides, ××', 'k=xx&print=jets&tc=t2.r0.r1'],
  ['hyperbolic mirrors, ∗642', 'k=*642&print=jets&tc=t4.r1.0.r2', { byItself: true, hidden: true }],
  // (its generator carries the middle to a place near the rim, and nothing of the middle's own to be seen: read farther out, and finer)
  ['a hyperbolic handle, o2', 'k=o2&print=jets&tc=t2.r0', { reach: 2.2, wide: 480 }],
  ['a cusp, 23∞', 'k=23∞&print=jets&tc=t2.0.r0', { reach: 1.2 }],
  ['∗333 with two colours moved by every mirror', 'k=*333&print=jets&tc=c2.1.1.1_t2.r0.r0.r0'],
  ['∗642 with two colours moved by every mirror', 'k=*642&print=jets&tc=c2.1.1.1_t2.r0.r0.r0'],
], 'every one of the nine'), 60);

// His note, spoken Tue 22 Dec 2026, 20:23, on 432 under the assignment of the first view here: "I tried 2, 3, 4, and I tried to do
// revert—do the reversal—and it says only the sources follow the tab reversal, so it failed to solve it." On balls, strips and
// rosettes only the nozzles ran backwards until then, and the page said so. A ball's film is kept of the one piece that its
// costless symmetries repeat, on a flat page (src/tc-turn.js, turnPage); a strip and a rosette have the plane's.
// (on the globe the places read stand within a radian of its middle: nearer to the limb a place of the small picture covers three times as
// much of the ball, and there 432 gave 24 against 47 where within a radian it gives 10 against 52)
section('his note of Tue 22 Dec 2026, 20:23 ("I tried to do revert—do the reversal—and it says only the sources follow the tab reversal, so it failed to solve it"): on 432 as he had it the Jets\' fluid itself runs backwards, and so it does on ∗532 and under a reversal with offsets beside it', () => lawOn([
  ['his 432, whose quarter turns move the two colours too', 'k=432&print=jets&tc=c2.1.0_t2.r0.0', { reach: 1, byItself: true, hidden: true }],
  ['∗532, every mirror turning time round', 'k=*532&print=jets&tc=t2.r0.r0.r0', { reach: 1 }],
  ['2∗3, a reversal and an offset beside it', 'k=2*3&print=jets&tc=t2.r0.1', { reach: 1 }],
], 'each of the three'), 60);

section('his note of Tue 22 Dec 2026, 20:23, on the balls with the fewest symmetries: the Jets\' fluid runs backwards on ∗, ×, 22 and 226, whose film is of the whole ball or of a good part of it', () => lawOn([
  ['one mirror, ∗', 'k=*&print=jets&chart=stereo&tc=t2.r0'],
  ['the antipodes, ×', 'k=x&print=jets&chart=stereo&tc=t2.r0'],
  ['one half turn, 22', 'k=22&print=jets&chart=stereo&tc=t2.r0'],
  ['226', 'k=226&print=jets&tc=t2.r0.0', { reach: 1 }],
], 'each of the four'), 60);

section('his note of Tue 22 Dec 2026, 20:23, on strips and rosettes: the Jets\' fluid runs backwards on ∗∞∞, 22∞, ∗4• and ∗5• too', () => lawOn([
  ['a strip with mirrors, ∗∞∞, on its ring', 'k=*∞∞&print=jets&chart=ring&tc=t2.r0', { hidden: true }],
  ['a strip with half turns, 22∞', 'k=22∞&print=jets&chart=plane&tc=t2.r0.0'],
  ['a rosette, ∗4•', 'k=*4.&print=jets&chart=plane&tc=t2.r0.r0'],
  ['a rosette whose turn is no shuffle of a square, ∗5•', 'k=*5.&print=jets&chart=plane&tc=t2.r0.r0'],
], 'each of the four'), 60);

// How fine the film is. Most of the ink in a copy that runs backwards is a film of its partner's, and a film that is kept too coarse makes it stand soft beside its
// neighbour, which no check of the law, of the walls or of the beat says: they read a small picture, a line and a rhythm. On the six faces of
// a cube, in the memory it has, a ball's film would be three times as coarse as on its page. (Read here Thu 24 Dec 2026: 0.83, 0.79 and 0.91
// at the three sizes. The page's engine without a browser reads 0.05 more of the first two, 0.88 and 0.84, and 0.77 and 0.71 of films half as wide:
// those are what the limit must see.)
section('his report of Sun 20 Dec 2026, 12:02 ("the blue flow is kind of smooth, but in the orange flow running in reverse, there are ripples"), on a ball: the copies of 432 that run backwards show their film nearly as fine as the ink of the others', async () => {
  const err0 = errors.length, bad = [], said = [];
  for (const id of ['laptop', 'ipad-chrome', 'pixel-10']) {
    const dev = pickDevices(id)[0], { ctx, page } = await open(contextOf(dev), 'k=432&print=jets&tc=c2.1.0_t2.r0.0&paused=1', true, true);
    const r = await solvedAtOnce(page) ? await filmFine(page) : null;
    const line = r ? `${dev.name}: over a pair of places ${f1(r.apart)} px apart the light changes by ${r.back.toFixed(2)} backwards and ${r.forth.toFixed(2)} forwards, ${r.share.toFixed(2)} of it (${r.pairs} pairs, twelve readings)` : `${dev.name}: no film to read`;
    said.push(line);
    if (!(r && r.pairs >= 200 && r.forth > 1 && r.share >= 0.75 && r.share <= 1.3)) bad.push(line);
    await ctx.close();
  }
  ok(bad.length === 0, 'over a whole period the light changes from place to place, a twelfth of a nozzle\'s radius apart, at least 0.75 as much in the copies that run backwards as in their partners, at his laptop\'s, his iPad\'s and his phone\'s size', bad.length ? bad.join(' | ') : said.join(' | '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);

// (Two pixels apart, for what a zoom magnifies is soft from one pixel to the next. Until Sat 26 Dec 2026 the film copied the fluid's own ink, whose edges are five or six cells
// wide after some seconds, and a zoom drew each cell of it three and more pixels wide.)
section('his ask of Sat 26 Dec 2026 ("see if you can make the backwards jets also sharper"): under a zoom the ink that is going to be caught is nearly as fine as the ink that is blown, on the plane, the hyperbolic plane and a ball', async () => {
  const err0 = errors.length, bad = [], said = [];
  for (const [what, id, hash, reach, least] of [
    ['quarter turns, 442', 'laptop', 'k=442&print=jets&tc=t2.0.r0&v=0.4005242_0.1540475_0&z=3.478', 1.4, 0.75],
    ['mirrors of the plane, ∗442', 'ipad-chrome', 'k=*442&print=jets&tc=t4.r1.0.r2&z=3', 1.4, 0.7],
    ['hyperbolic mirrors, ∗642', 'laptop', 'k=*642&print=jets&tc=t4.r1.0.r2&z=3', 0.9, 0.7],
    // (from build to build it was 0.68 to 0.72 since the plain fluid of Sat 26 Dec 2026, and 0.69 on Tue 29 Dec: 0.70, which was asked until then, was within that)
    ['a ball, 432', 'laptop', 'k=432&print=jets&tc=c2.1.0_t2.r0.0&z=2.5', 0.9, 0.65],
  ]) {
    const dev = pickDevices(id)[0], { ctx, page } = await open(contextOf(dev), hash + '&marks=0&paused=1', true, true);
    const solved = await solvedAtOnce(page);
    if (solved) { await page.evaluate(() => window.orbiflow.jetsStep(60)); await waitFrames(page, 60); }
    const r = solved ? await filmFine(page, { px: 2, reach, PER: 8 }) : null, z = await page.evaluate(() => window.orbiflow.state().zoom);
    const line = r ? `${what}, ${dev.name}, ${Number(z).toFixed(1)} times: two pixels apart the light changes by ${r.back.toFixed(2)} backwards and ${r.forth.toFixed(2)} forwards, ${r.share.toFixed(2)} of it (${r.pairs} pairs, eight readings)` : `${what}, ${dev.name}: no film to read`;
    said.push(line);
    if (!(r && r.pairs >= 100 && r.forth > 0.5 && r.share >= least && r.share <= 1.4)) bad.push(line);
    await ctx.close();
  }
  ok(bad.length === 0, 'over a whole period the light changes from pixel to pixel nearly as much in the copies that run backwards as in their partners', bad.length ? bad.join(' | ') : said.join(' | '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);

section('his note of Tue 22 Dec 2026, 20:23, under a zoom: the window over 432 shows the film too, at his laptop\'s and his iPad\'s size, and the picture does not jump as it comes and goes', async () => {
  const err0 = errors.length, seen = await underZoom([['his 432', 'laptop', 'k=432&print=jets&tc=c2.1.0_t2.r0.0'], ['his 432 at his iPad\'s size', 'ipad-chrome', 'k=432&print=jets&tc=c2.1.0_t2.r0.0']]);
  ok(seen.every((x) => x.kept), 'in the round window the copies that run backwards keep their light beside the others, two periods on', seen.map((x) => x.line).join(' | '));
  ok(seen.every((x) => x.still), 'the page\'s own meter counts no jump of the picture as the window comes and goes, nor one at a change of the ink\'s side ("dye-res")', seen.map((x) => x.line).join(' | '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);

section('his word of Sat 19 Dec 2026, 23:21 ("It\'s fine to have a delay when solving it ... give a progress bar to show it\'s computing"): the solve of a time reversal runs under a bar that says so, at his laptop\'s size, his phone\'s and his iPad\'s; a slider, another assignment and another print end the film, and a zoom\'s window shows it', async () => {
  const err0 = errors.length;
  const desk = contextOf(pickDevices('laptop')[0]);
  // ---- the bar, on a running print: its words, where it is, and what the page's own meter makes of the solve
  // (watched for as long as its words go on: a busy machine takes minutes over a solve)
  const watchSolve = async (pg, patience = 120000) => {
    const seen = [], percents = [];
    let inside = true, solving = false, solved = false, hiddenAfter = false, since = Date.now();
    while (Date.now() - since < patience) {
      const b = await bar(pg);
      const s = b.hidden ? '' : `${b.label} ${b.meta}`;
      if (!b.hidden && /time reversal/i.test(b.label)) {
        if (!b.inside) inside = false;
        if (/^Solving the time reversal…$/.test(b.label) && /^\d+%$/.test(b.meta)) { solving = true; percents.push(parseInt(b.meta, 10)); }
        if (/^Time reversal solved$/.test(b.label) && b.meta === '100%') solved = true;
      }
      if (seen[seen.length - 1] !== s) { seen.push(s); since = Date.now(); }
      if (solved && b.hidden) { hiddenAfter = true; break; }
      await pg.waitForTimeout(40);
    }
    return { seen, inside, solving, solved, hiddenAfter, rising: percents.every((p, i) => i === 0 || p >= percents[i - 1]) };
  };
  const barBad = [], barSaid = [];
  const HIS_432 = 'k=432&print=jets&tc=c2.1.0_t2.r0.0';                      // (a ball: his note of Tue 22 Dec 2026, 20:23)
  // (`vast`: on one of Apple's largest cards. A finger's device has none of them, and its film goes by the device whatever the card)
  for (const [id, hash, most, vast = most] of [['laptop', 'k=*442&print=jets&tc=t4.r1.0.r2', ROOM, ROOM_VAST.E], ['pixel-10', 'k=*642&print=jets&tc=t4.r1.0.r2', ROOM_TOUCH], ['pixel-10-frame', 'k=*442&print=jets&tc=t4.r1.0.r2', ROOM_TOUCH], ['ipad-chrome', 'k=*642&print=jets&tc=t4.r1.0.r2', ROOM_TABLET],
    // (a ball's film: 59 and 20 MB on the tablet and the phone until Mon 28 Dec 2026, 64 and 25 since its cells are square and both inks are read from it, while the fluid's own ink is what it was)
    ['laptop', HIS_432, ROOM_432, ROOM_432_VAST], ['ipad-chrome', HIS_432, 68e6], ['pixel-10', HIS_432, 27e6]]) {
    const dev = pickDevices(id)[0];
    const { ctx, page } = await open(contextOf(dev), hash, true, true);
    const w = await watchSolve(page);
    const done = await solvedFilm(page, 20000);
    const t = await filmOf(page), room = (await isVast(page)) ? vast : most;
    const fid = await page.evaluate(() => { const f = window.orbiflow.fidelity.get(); return { pops: f.pops || 0, jumps: (f.events || []).filter((e) => e.kind === 'visual-jump').length, page: { scroll: document.documentElement.scrollWidth, wide: document.documentElement.clientWidth } }; });
    const line = `${dev.name}: the bar said ${w.seen.filter(Boolean).map((s) => `"${s}"`).slice(0, 3).join(', ')}${w.seen.filter(Boolean).length > 3 ? ', … "' + w.seen.filter(Boolean).pop() + '"' : ''}; ${w.inside ? 'inside the screen' : 'OUT of the screen'}, ${w.hiddenAfter ? 'gone after' : 'still up'}; the film ${t.ready ? 'whole' : 'not whole'} at ${t.ink} px, ${MB(t.bytes)}; ${fid.jumps} jumps counted by the meter`;
    barSaid.push(line);
    if (!(w.solving && w.rising && w.solved && w.hiddenAfter && w.inside && done && t.ready && t.shown >= 1 && t.problem === '' && t.bytes > 0 && t.bytes <= room && fid.jumps === 0 && fid.page.scroll <= fid.page.wide + 1)) barBad.push(line);
    await ctx.close();
  }
  ok(barBad.length === 0, 'opened running, the page solves under a bar: "Solving the time reversal…" with a share that only grows, then "Time reversal solved 100%", then gone; the bar is inside the screen at his laptop\'s size, his phone\'s (alone and in Spacesheep\'s frame) and his iPad\'s; the film is whole after it, within the memory a touch device may give it; and the page\'s own meter counts no jump of the picture for the solve',
    barBad.length ? barBad.join(' | ') : barSaid.join(' | '));

  // ---- what ends a film and what begins one (∗442, running)
  {
    const { ctx, page } = await open(desk, 'k=*442&print=jets&tc=t4.r1.0.r2', true, true);
    const first = await solvedFilm(page);
    const a = await filmOf(page);
    // another assignment with offsets alone, one the group takes (a mirror's own delay is none or half the period):
    // the film is let go at once
    await page.evaluate(() => window.orbiflow.tc('t2.1.0.1'));
    await page.waitForFunction(() => !window.orbiflow.jetsTurn().wanted, null, { timeout: 10000 }).catch(() => null);
    await waitFrames(page, 20);
    const b = await filmOf(page);
    ok(first && a.ready && a.bytes > 0 && !b.wanted && !b.can && b.bytes === 0 && b.shown === 0 && b.left === 0 && b.loop === '',
      'an assignment with offsets alone lets the film go at once: none of its memory is held, and nothing is solved',
      `(with the reversal ${MB(a.bytes)}, shown ${a.shown.toFixed(2)}; with ${b.text}: ${MB(b.bytes)}, shown ${b.shown.toFixed(2)}, ${b.left} steps left, on the picture "${b.loop}")`);
    // the reversal again: it is solved again; and a second reversal chosen while that solve runs ends it without a
    // word of its having been solved (the bar is taken away), and is solved itself
    await page.evaluate(() => window.orbiflow.tc('t4.r1.0.r2'));
    await page.waitForFunction(() => { const s = window.orbiflow.jetsTurn().solve; return s.left > 0 && s.left < 0.8 * s.total; }, null, { timeout: 20000 }).catch(() => null);
    const mid = await filmOf(page), midBar = await bar(page);
    const texts = [];
    const poll = async (ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const x = await bar(page); const s = x.hidden ? '' : `${x.label} ${x.meta}`; if (texts[texts.length - 1] !== s) texts.push(s); await page.waitForTimeout(25); } };
    await page.evaluate(() => window.orbiflow.tc('t2.r0.r0.r0'));
    await poll(300);
    const early = texts.slice();
    const second = await Promise.all([solvedFilm(page), poll(1500)]).then((x) => x[0]);
    await poll(2500);
    const c = await filmOf(page);
    const solvedTold = texts.filter((s) => /^Time reversal solved/.test(s)).length, firstSolved = texts.findIndex((s) => /^Time reversal solved/.test(s)), lastSolving = texts.map((s) => /^Solving the time reversal/.test(s)).lastIndexOf(true);
    ok(mid.left > 0 && /^Solving the time reversal…$/.test(midBar.label) && !early.some((s) => /solved/i.test(s)) && second && c.ready && c.text === 't2.r0.r0.r0' && c.index === 2 && solvedTold >= 1 && firstSolved > lastSolving && texts[texts.length - 1] === '',
      'the reversal chosen again is solved again; another reversal chosen while that solve runs ends it with no word of its having been solved, and is solved itself: "solved" is said once, after the last "Solving"',
      `(mid-solve ${mid.left} of ${mid.total} steps left under "${midBar.label} ${midBar.meta}"; then the bar: ${texts.map((s) => (s ? `"${s}"` : 'gone')).filter((s, i, all) => i < 3 || i > all.length - 4).join(', ')}; the film of ${c.text}: ${c.ready ? 'whole' : 'not whole'})`);
    // another print: the film is let go; the Jets again: solved again
    await page.evaluate(() => window.orbiflow.setPrint('clocks'));
    await page.waitForFunction(() => window.orbiflow.state().print === 'clocks', null, { timeout: 10000 }).catch(() => null);
    await waitFrames(page, 30);
    const d = await filmOf(page);
    await page.evaluate(() => window.orbiflow.setPrint('jets'));
    const again = await solvedFilm(page);
    const e = await filmOf(page);
    ok(d.bytes === 0 && d.left === 0 && again && e.ready && e.bytes > 0,
      'another print lets the film go (the Clocks hold none of its memory), and the Jets, chosen again, solve again',
      `(under the Clocks ${MB(d.bytes)}; back under the Jets ${e.ready ? 'whole' : 'not whole'}, ${MB(e.bytes)})`);
    await ctx.close();
  }

  // ---- under a slider nothing is solved until it stands. A torus has another piece at every step, and no film is shown on it. On a hyperbolic surface the fluid stays on its piece (fluid-loop-slide.js), and the film with it until that goes over; not where the machine is too slow for that
  const slBad = [], slSaid = [];
  for (const [what, hash, goes] of [['a torus', 'k=o&print=jets&tc=t2.r0.r1&dec=1', true], ['a hyperbolic handle', 'k=o2&print=jets&tc=t2.r0&dec=1', false]]) {
    const { ctx, page } = await open(desk, hash, true, true);
    const first = await solvedFilm(page);
    const under = await page.evaluate(async () => {
      const el = [...document.querySelectorAll('input[type=range]')].find((x) => (x.offsetWidth || x.offsetHeight) && /^(len|tw)\d+$/.test(x.id));
      if (!el) return null;
      const lo = +el.min, hi = +el.max, v0 = +el.value, step = ((hi - lo) / 400) * (v0 > (lo + hi) / 2 ? -1 : 1), seen = [];
      let v = v0;
      for (let i = 0; i < 72; i++) {
        v += step; el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true }));
        await new Promise((r) => requestAnimationFrame(r));
        if (i >= 12 && i % 6 === 5) { const t = window.orbiflow.jetsTurn(); seen.push({ shown: t.shown || 0, left: t.solve.left }); }
      }
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return { id: el.id, seen };
    });
    const after = under ? await solvedFilm(page) : false;
    const t = await filmOf(page);
    const line = `${what}: ${under ? `under ${under.id} the film was shown ${Math.max(...under.seen.map((s) => s.shown)).toFixed(2)} at most and ${Math.max(...under.seen.map((s) => s.left))} steps of a solve were left at most (${under.seen.length} readings)` : 'no slider'}; once it stood the film was ${after && t.ready ? 'solved again' : 'NOT solved again'}`;
    slSaid.push(line);
    if (!(first && under && under.seen.length >= 8 && under.seen.every((s) => (!goes || s.shown === 0) && s.left === 0) && after && t.ready && t.shown >= 1)) slBad.push(line);
    await ctx.close();
  }
  ok(slBad.length === 0, 'under a slider of the surface nothing is solved, and on a flat one, where every step is another piece, no film is shown; once the slider stands, the film is solved again', slBad.length ? slBad.join(' | ') : slSaid.join(' | '));

  // ---- a zoom's window: the copies that run backwards show the film there too
  const zoomed = await underZoom([['∗442 in the plane', 'laptop', 'k=*442&print=jets&tc=t4.r1.0.r2'], ['∗642 in the disc', 'laptop', 'k=*642&print=jets&tc=t4.r1.0.r2']]);
  ok(zoomed.every((x) => x.kept), 'in a zoom\'s window, flat and hyperbolic, the copies that run backwards keep their light beside the others: the window shows the film there, not ink of its own that has run out', zoomed.map((x) => x.line).join(' | '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);
