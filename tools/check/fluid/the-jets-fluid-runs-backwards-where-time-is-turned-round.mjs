import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, ok, errors, open, waitFrames } from '../harness.mjs';
import { turnLaw } from '../helpers/turn-law.mjs';

// His ask, typed Sat 19 Dec 2026, 22:57: "Is it possible to have some kind of time reversal simulation? In other words,
// introduce the fluid running backwards, so have some parts of the picture run forward and some backwards, and a way
// to solve for it. This is for the Jets." And, while it was being built: "It's fine to have a delay when solving it,
// so maybe if it's compute-intensive, give a progress bar to show it's computing."
//
// Under "Time + Color" with a time reversal half of the copies of the surface's piece have a value that turns time
// round. Until this ask only their nozzles ran their round backwards, and the page said "Only the sources follow the
// time reversal. A fluid cannot run backwards." Now the fluid of the copies that run forwards is kept for a period
// (src/fluid-turn-gl.js), and the others show it as a film run backwards: ink there gathers and runs into the
// nozzles. A fluid begun from nothing has no film yet, so the page first runs the fluid on a few periods at several
// steps a frame (the solve; src/tc-turn.js, src/fluid-loop.js) under a bar that says so.
//
// The list (principle 0). Surfaces: mirrors, half turns, a slide and a glide of the plane; mirrors, a handle and a
// cusp of the hyperbolic plane; a reversal that moves the colours too, in the plane and in the hyperbolic plane; and
// the two kinds where only the sources follow yet, a sphere and a frieze, as the control of the measure. The print
// stopped (the law, stepped by the check) and running (the bar). What ends a film or begins one: a slider, another
// assignment, another print. A zoom's window, flat and hyperbolic. His laptop's size, his phone's and his iPad's.
// (on a card of software the first picture alone takes seconds, and the solve begins behind it)
const T_OPEN = 90000;
// (what the film may hold of the card's memory, with its marks and tables: where a mouse is, and under a finger)
const ROOM = 160e6, ROOM_TOUCH = 72e6;
const film = (pg) => pg.evaluate(() => {
  const t = window.orbiflow.jetsTurn(), j = window.orbiflow.jets(), tc = window.orbiflow.tc();
  return { can: !!t.can, on: !!t.on, wanted: !!t.wanted, ready: !!t.ready, shown: t.shown || 0, kept: t.kept || 0, slots: t.slots || 0, bytes: t.bytes || 0, ink: t.inkRes || 0, problem: t.problem || '', stuck: !!t.stuck,
    left: t.solve.left, total: t.solve.total, armed: !!t.solve.armed, back: t.back, jets: t.jets, clock: j ? j.clock : 0, loop: tc.info.loopProblem || '', text: tc.text, index: tc.index };
});
const solvedFilm = (pg, most = T_OPEN) => pg.waitForFunction(() => { const t = window.orbiflow.jetsTurn(); return t && t.ready && t.shown >= 1 && t.solve.left === 0 && !t.solve.armed; }, null, { timeout: most }).then(() => true, () => false);
const jetsUp = (pg) => pg.waitForFunction(() => { const fl = window.orbiflow.fluid(), j = window.orbiflow.jets(); return fl && fl.ready && j && j.on && j.jets.length > 0; }, null, { timeout: 30000 }).then(() => true, () => false);
const bar = (pg) => pg.evaluate(() => {
  const e = document.getElementById('shader-progress');
  if (!e || e.hidden) return { hidden: true, label: '', meta: '' };
  const r = e.getBoundingClientRect();
  return { hidden: false, label: (e.querySelector('.shader-progress-label') || {}).textContent || '', meta: (e.querySelector('.shader-progress-meta') || {}).textContent || '',
    inside: r.width > 0 && r.left >= -0.5 && r.right <= window.innerWidth + 0.5 && r.top >= -0.5 && r.bottom <= window.innerHeight + 0.5, w: Math.round(r.width) };
});
const f1 = (x) => (x === null || x === undefined ? '-' : x.toFixed(1));
const MB = (b) => (b / 1e6).toFixed(0) + ' MB';

section('his ask of Sat 19 Dec 2026, 22:57 ("introduce the fluid running backwards, so have some parts of the picture run forward and some backwards, and a way to solve for it. This is for the Jets"): where a symmetry turns time round the Jets\' fluid itself runs backwards, the film of its partner; the law is read off the picture on nine surfaces', async () => {
  const err0 = errors.length;
  const desk = contextOf(pickDevices('laptop')[0]);
  // [what, address, { reach }]
  const FILM = [
    ['mirrors of the plane, ∗442, two of the three turning time round', 'k=*442&print=jets&tc=t4.r1.0.r2'],
    ['half turns of the plane, 2222', 'k=2222&print=jets&tc=t2.r0.r1.0'],
    ['a torus, one slide turning time round', 'k=o&print=jets&tc=t2.r0.r1'],
    ['glides, ××', 'k=xx&print=jets&tc=t2.r0.r1'],
    ['hyperbolic mirrors, ∗642', 'k=*642&print=jets&tc=t4.r1.0.r2'],
    ['a hyperbolic handle, o2', 'k=o2&print=jets&tc=t2.r0'],
    ['a cusp, 23∞', 'k=23∞&print=jets&tc=t2.0.r0', { reach: 1.2 }],
    ['∗333 with two colours moved by every mirror', 'k=*333&print=jets&tc=c2.1.1.1_t2.r0.r0.r0'],
    ['∗642 with two colours moved by every mirror', 'k=*642&print=jets&tc=c2.1.1.1_t2.r0.r0.r0'],
  ];
  const SOURCES = [
    ['a sphere, ∗532', 'k=*532&print=jets&tc=t2.r0.r0.r0', { reach: 0.9 }],
    ['a frieze, ∗∞∞', 'k=*∞∞&print=jets&tc=t2.r0'],
  ];
  const bad = [], said = [], stoodBad = [], stoodSaid = [];
  for (const [what, hash, o] of FILM) {
    const { ctx, page } = await open(desk, hash + '&paused=1', true, true);
    const up = await jetsUp(page), done = up && await solvedFilm(page);
    const t = await film(page);
    await waitFrames(page, 12);
    const t2 = await film(page);
    // the stopped picture is the solve's own: the film is whole, shown in full, and the clock stands where the solve left it
    const stood = `${what}: ${t.ready ? 'the film is whole' : 'no film'} (${t.kept} of ${t.slots} pictures, ${t.ink} px, ${MB(t.bytes)}), shown ${t.shown.toFixed(2)}, ${t.back} of ${t.jets} jets in copies that run backwards, the clock at ${t.clock.toFixed(2)} and ${t2.clock.toFixed(2)} twelve frames on${t.loop ? ', "' + t.loop + '"' : ''}${t.problem ? ', "' + t.problem + '"' : ''}`;
    stoodSaid.push(stood);
    if (!(done && t.can && t.ready && t.shown >= 1 && t.left === 0 && t.problem === '' && t.loop === '' && t.jets > 0 && t.back === t.jets / 2 && t.bytes > 0 && t.bytes <= ROOM && t.clock > 6 && t2.clock === t.clock)) stoodBad.push(stood);
    const r = done ? await turnLaw(page, o || {}) : { why: 'the solve did not end' };
    const line = r.why ? `${what}: ${r.why}` : `${what}: by ${r.name} (${r.what}, ${r.tau} of the period) turned ${f1(r.turned)}${r.plain !== null ? ' (with the inks not turned ' + f1(r.plain) + ')' : ''}, onward ${f1(r.onward)}, still ${f1(r.still)}, half a period apart ${f1(r.half)} (${r.readings} readings)`;
    said.push(line);
    if (r.why || !(r.lit > 0.5 && r.readings >= 10 && r.half > 5 && r.turned < 0.5 * Math.min(r.onward, r.still) && (r.plain === null || r.turned < 0.5 * r.plain))) bad.push(line);
    await ctx.close();
  }
  ok(stoodBad.length === 0, 'opened with the print stopped, every one of the nine has its film whole and shown in full once the solve has ended: half the jets stand in copies that run backwards, the page has no warning, the film is within its memory, and the clock stands where the solve left it',
    stoodBad.length ? stoodBad.join(' | ') : stoodSaid.join(' | '));
  ok(bad.length === 0, 'THE LAW on the picture, the stopped Jets stepped through a period and a half: what the first generator that turns time round carries a place to shows what that place showed at the mirrored time (turned), far nearer than what it showed at the time a symmetry that keeps time\'s way would ask (onward) or shows now (still); where the generator moves the colours, with every ink turned as far',
    bad.length ? bad.join(' | ') : said.join(' | '));
  // the control: where only the sources follow, the same measure is not small, and the page says so
  const cBad = [], cSaid = [];
  for (const [what, hash, o] of SOURCES) {
    const { ctx, page } = await open(desk, hash + '&paused=1', true, true);
    const up = await jetsUp(page);
    await waitFrames(page, 30);
    const t = await film(page);
    const r = up ? await turnLaw(page, o || {}) : { why: 'the Jets did not come up' };
    const line = r.why ? `${what}: ${r.why}` : `${what}: no film (${MB(t.bytes)}, no solve), "${t.loop}"; turned ${f1(r.turned)}, onward ${f1(r.onward)}, still ${f1(r.still)}`;
    cSaid.push(line);
    if (r.why || !(!t.can && t.bytes === 0 && t.total === 0 && t.left === 0 && /^Only the sources follow the time reversal\. The fluid does not run backwards on this surface yet\.$/.test(t.loop) && r.turned > 0.6 * Math.min(r.onward, r.still))) cBad.push(line);
    await ctx.close();
  }
  ok(cBad.length === 0, 'the control: on a sphere and on a frieze, where the fluid is not run backwards yet, there is no film and no solve, the page says that only the sources follow, and the same measure is not small', cBad.length ? cBad.join(' | ') : cSaid.join(' | '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);

section('his word of Sat 19 Dec 2026, 23:21 ("It\'s fine to have a delay when solving it ... give a progress bar to show it\'s computing"): the solve of a time reversal runs under a bar that says so, at his laptop\'s size, his phone\'s and his iPad\'s; a slider, another assignment and another print end the film, and a zoom\'s window shows it', async () => {
  const err0 = errors.length;
  const desk = contextOf(pickDevices('laptop')[0]);
  // ---- the bar, on a running print: its words, where it is, and what the page's own meter makes of the solve
  const watchSolve = async (pg, most = T_OPEN) => {
    const seen = [], t0 = Date.now();
    let inside = true, solving = false, solved = false, hiddenAfter = false, percents = [];
    while (Date.now() - t0 < most) {
      const b = await bar(pg);
      const s = b.hidden ? '' : `${b.label} ${b.meta}`;
      if (!b.hidden && /time reversal/i.test(b.label)) {
        if (!b.inside) inside = false;
        if (/^Solving the time reversal…$/.test(b.label) && /^\d+%$/.test(b.meta)) { solving = true; percents.push(parseInt(b.meta, 10)); }
        if (/^Time reversal solved$/.test(b.label) && b.meta === '100%') solved = true;
      }
      if (seen[seen.length - 1] !== s) seen.push(s);
      if (solved && b.hidden) { hiddenAfter = true; break; }
      await pg.waitForTimeout(40);
    }
    const rising = percents.every((p, i) => i === 0 || p >= percents[i - 1]);
    return { seen, inside, solving, solved, hiddenAfter, rising, most: percents.length ? Math.max(...percents) : 0, w: 0 };
  };
  const barBad = [], barSaid = [];
  for (const [id, hash, room] of [['laptop', 'k=*442&print=jets&tc=t4.r1.0.r2', ROOM], ['pixel-10', 'k=*642&print=jets&tc=t4.r1.0.r2', ROOM_TOUCH], ['pixel-10-frame', 'k=*442&print=jets&tc=t4.r1.0.r2', ROOM_TOUCH], ['ipad-chrome', 'k=*642&print=jets&tc=t4.r1.0.r2', ROOM_TOUCH]]) {
    const dev = pickDevices(id)[0];
    const { ctx, page } = await open(contextOf(dev), hash, true, true);
    const w = await watchSolve(page);
    const done = await solvedFilm(page, 20000);
    const t = await film(page);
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
    const a = await film(page);
    // another assignment with offsets alone, one the group takes (a mirror's own delay is none or half the period):
    // the film is let go at once
    await page.evaluate(() => window.orbiflow.tc('t2.1.0.1'));
    await page.waitForFunction(() => !window.orbiflow.jetsTurn().wanted, null, { timeout: 10000 }).catch(() => null);
    await waitFrames(page, 20);
    const b = await film(page);
    ok(first && a.ready && a.bytes > 0 && !b.wanted && !b.can && b.bytes === 0 && b.shown === 0 && b.left === 0 && b.loop === '',
      'an assignment with offsets alone lets the film go at once: none of its memory is held, and nothing is solved',
      `(with the reversal ${MB(a.bytes)}, shown ${a.shown.toFixed(2)}; with ${b.text}: ${MB(b.bytes)}, shown ${b.shown.toFixed(2)}, ${b.left} steps left, on the picture "${b.loop}")`);
    // the reversal again: it is solved again; and a second reversal chosen while that solve runs ends it without a
    // word of its having been solved (the bar is taken away), and is solved itself
    await page.evaluate(() => window.orbiflow.tc('t4.r1.0.r2'));
    await page.waitForFunction(() => { const s = window.orbiflow.jetsTurn().solve; return s.left > 0 && s.left < 0.8 * s.total; }, null, { timeout: 20000 }).catch(() => null);
    const mid = await film(page), midBar = await bar(page);
    const texts = [];
    const poll = async (ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const x = await bar(page); const s = x.hidden ? '' : `${x.label} ${x.meta}`; if (texts[texts.length - 1] !== s) texts.push(s); await page.waitForTimeout(25); } };
    await page.evaluate(() => window.orbiflow.tc('t2.r0.r0.r0'));
    await poll(300);
    const early = texts.slice();
    const second = await Promise.all([solvedFilm(page), poll(1500)]).then((x) => x[0]);
    await poll(2500);
    const c = await film(page);
    const solvedTold = texts.filter((s) => /^Time reversal solved/.test(s)).length, firstSolved = texts.findIndex((s) => /^Time reversal solved/.test(s)), lastSolving = texts.map((s) => /^Solving the time reversal/.test(s)).lastIndexOf(true);
    ok(mid.left > 0 && /^Solving the time reversal…$/.test(midBar.label) && !early.some((s) => /solved/i.test(s)) && second && c.ready && c.text === 't2.r0.r0.r0' && c.index === 2 && solvedTold >= 1 && firstSolved > lastSolving && texts[texts.length - 1] === '',
      'the reversal chosen again is solved again; another reversal chosen while that solve runs ends it with no word of its having been solved, and is solved itself: "solved" is said once, after the last "Solving"',
      `(mid-solve ${mid.left} of ${mid.total} steps left under "${midBar.label} ${midBar.meta}"; then the bar: ${texts.map((s) => (s ? `"${s}"` : 'gone')).filter((s, i, all) => i < 3 || i > all.length - 4).join(', ')}; the film of ${c.text}: ${c.ready ? 'whole' : 'not whole'})`);
    // another print: the film is let go; the Jets again: solved again
    await page.evaluate(() => window.orbiflow.setPrint('clocks'));
    await page.waitForFunction(() => window.orbiflow.state().print === 'clocks', null, { timeout: 10000 }).catch(() => null);
    await waitFrames(page, 30);
    const d = await film(page);
    await page.evaluate(() => window.orbiflow.setPrint('jets'));
    const again = await solvedFilm(page);
    const e = await film(page);
    ok(d.bytes === 0 && d.left === 0 && again && e.ready && e.bytes > 0,
      'another print lets the film go (the Clocks hold none of its memory), and the Jets, chosen again, solve again',
      `(under the Clocks ${MB(d.bytes)}; back under the Jets ${e.ready ? 'whole' : 'not whole'}, ${MB(e.bytes)})`);
    await ctx.close();
  }

  // ---- under a slider the piece is another at every step: no film is shown and nothing is solved until it stands
  const slBad = [], slSaid = [];
  for (const [what, hash] of [['a torus', 'k=o&print=jets&tc=t2.r0.r1&dec=1'], ['a hyperbolic handle', 'k=o2&print=jets&tc=t2.r0&dec=1']]) {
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
    const t = await film(page);
    const line = `${what}: ${under ? `under ${under.id} the film was shown ${Math.max(...under.seen.map((s) => s.shown)).toFixed(2)} at most and ${Math.max(...under.seen.map((s) => s.left))} steps of a solve were left at most (${under.seen.length} readings)` : 'no slider'}; once it stood the film was ${after && t.ready ? 'solved again' : 'NOT solved again'}`;
    slSaid.push(line);
    if (!(first && under && under.seen.length >= 8 && under.seen.every((s) => s.shown === 0 && s.left === 0) && after && t.ready && t.shown >= 1)) slBad.push(line);
    await ctx.close();
  }
  ok(slBad.length === 0, 'under a slider of the surface no film is shown and nothing is solved (every step is another piece); once the slider stands, the film is solved again', slBad.length ? slBad.join(' | ') : slSaid.join(' | '));

  // ---- a zoom's window: the copies that run backwards show the film there too. (A window carries fine ink of its own
  // along the flow; in those copies the flow is the film's and the nozzles lay nothing, so the window's own ink ran
  // out of them and they stood dim beside the others. Found by looking, Sun 20 Dec; the window takes the film there.)
  const zBad = [], zSaid = [];
  for (const [what, hash] of [['∗442 in the plane', 'k=*442&print=jets&tc=t4.r1.0.r2'], ['∗642 in the disc', 'k=*642&print=jets&tc=t4.r1.0.r2']]) {
    const { ctx, page } = await open(desk, hash, true, true);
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
    if (!first || !at) { zBad.push(`${what}: ${first ? 'no place with both kinds of copy round it' : 'the solve did not end'}`); await ctx.close(); continue; }
    const wide = await light(at, 80, null);
    await page.mouse.move(at.x, at.y);
    await page.keyboard.down('z');
    for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, -240); await page.waitForTimeout(120); }
    await page.keyboard.up('z');
    // (two periods on: long enough for a window's own ink to have run out of a copy)
    const fine = await light(at, 380, wide.from + 12);
    const st = await page.evaluate(() => { const f = window.orbiflow.fidelity.get(), s = window.orbiflow.state(); return { window: !!f.childActive, zoom: s.zoom }; });
    const t = await film(page);
    const share = (x) => (x.fwd > 0 ? x.back / x.fwd : 0);
    const line = `${what}: zoomed ${Number(st.zoom).toFixed(1)} times${st.window ? ' in a window' : ', NO window'}; the copies that run backwards have ${share(wide).toFixed(2)} of the others' light before (${f1(wide.back)} beside ${f1(wide.fwd)}) and, two periods on, ${share(fine).toFixed(2)} in the window (${f1(fine.back)} beside ${f1(fine.fwd)}, ${Math.round(fine.nb)} and ${Math.round(fine.nf)} places, read ${fine.late.toFixed(2)} s late at most)`;
    zSaid.push(line);
    if (!(st.window && st.zoom > 3 && t.ready && t.shown >= 1 && wide.nb >= 20 && wide.nf >= 20 && fine.nb >= 100 && fine.nf >= 100 && wide.back > 4 && fine.back > 4 && fine.late < 0.25 && share(fine) > 0.45 * share(wide) && share(fine) < 2.5 * share(wide))) zBad.push(line);
    await ctx.close();
  }
  ok(zBad.length === 0, 'in a zoom\'s window, flat and hyperbolic, the copies that run backwards keep their light beside the others: the window shows the film there, not ink of its own that has run out', zBad.length ? zBad.join(' | ') : zSaid.join(' | '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);
