import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, inkTo, rest } from '../harness.mjs';

section('his note of Fri 11 Dec 2026, 18:31 ("if there\'s a half delay in the mirror, when I draw in one place, the stroke appears with a half cycle delay on another place"): under Time + Color a stroke of the pencil is laid again in every other kind of copy, after the wait its symmetry costs, and at once where it costs none', async () => {
  const err0 = errors.length;
  const ipad = { ...contextOf(pickDevices('ipad-chrome')[0]), colorScheme: 'dark' };
  // A stroke across the picture with the pencil on, and what the page says of its copies (orbiflow.fluid().echoes:
  // how many wait, how many were laid, how long until the next falls due, by the Jets' clock) just after it and as
  // the Jets' clock goes on. The period is 6 s.
  const say = (pg) => pg.evaluate(() => { const f = window.orbiflow.fluid(), p = window.orbiflow.painted(), j = window.orbiflow.jets(); return { echoes: f.echoes, splats: p.splats, clock: j ? j.clock : 0, tc: window.orbiflow.tc() }; });
  const draw = async (pg) => {
    await inkTo(pg, 'draw');
    const bb = await pg.locator('#stage2').boundingBox(), cx = bb.x + 0.42 * bb.width, cy = bb.y + 0.45 * bb.height;
    const before = await say(pg);
    await pg.mouse.move(cx - 60, cy - 40);
    await pg.mouse.down();
    // (four moves: each is a trip to the page and back, and on a busy machine twelve took as long as the copies' wait)
    for (let i = 1; i <= 4; i++) await pg.mouse.move(cx - 60 + i * 30, cy - 40 + i * 18);
    await pg.mouse.up();
    await waitFrames(pg, 4);
    const just = await say(pg);
    return { before, just, laidByHand: just.splats - before.splats };
  };
  // until the Jets' clock has gone `sec` past `from`
  const until = (pg, from, sec) => pg.waitForFunction(({ from, sec }) => { const j = window.orbiflow.jets(); return j && j.clock >= from + sec; }, { from, sec }, { timeout: 20000 }).catch(() => null);
  // [the address's surface and assignment, kinds of copy, the waits of one splat's copies (s)]
  const cases = [
    ['3*3', 't2.1.0', 2, [3]],
    ['4*2', 'c6.3.3_t2.1.0', 4, [0, 3, 3]],
    ['333', 't3.1.2', 3, [2, 4]],
    ['*632', 'c2.0.1.0', 2, [0]],
    ['*2223', 't2.1.1.1.1', 2, [3]],
    ['*532', 't2.1.1.1', 2, [3]],
    // (surfaces with a cusp, and one with three funnels, whose fluid has a middle of its own: his note of that evening, 22:46)
    ['23i', 't3.1.0', 3, [2, 4]],
    ['*23i', 't2.1.0.0', 2, [3]],
    ['fff', 't2.1.0', 2, [3]],
    // (where each time has a sheet of the fluid's pictures to itself, src/fluid-sheets.js, the stroke is laid at its own place on every other sheet)
    ['oo', 't3.1.0.0.0', 3, [2, 4]],
    ['ooo', 't2.1.0.0.0.0.0.0', 2, [3]],
  ];
  for (const [sig, text, kinds, waits] of cases) {
    const later = waits.filter((w) => w > 0), now = waits.filter((w) => w === 0).length;
    // Each count is read at a time of the Jets' clock at which it is certain: a little before the first copy's wait
    // can be up all of them still wait; a little after the last splat's last wait all are laid, and none has come
    // round yet. (On a busy machine the hand's twelve moves take a second and more, and a count comes late: a stroke one
    // of whose counts missed its time is made again.)
    let d = null, early = null, done = null;
    for (let turn = 0; turn < 4; turn++) {
      const { ctx, page } = await openBare(ipad, `k=${sig}&print=jets&tc=${text}`);
      await page.waitForFunction(() => { const fl = window.orbiflow.fluid(), j = window.orbiflow.jets(); return fl && fl.ready && j && j.on; }, null, { timeout: 20000 }).catch(() => null);
      await rest(page);
      d = await draw(page);
      let sure = true;
      if (later.length) {
        const first = d.before.clock + later[0], all = d.just.clock + later[later.length - 1], round = d.before.clock + 6;
        await until(page, first, -0.5);
        early = await say(page);
        await until(page, all, 0.2);
        done = await say(page);
        sure = d.just.clock < first && early.clock < first && done.clock > all && done.clock < round;
      }
      await ctx.close();
      if (sure) break;
    }
    const n = d.laidByHand;
    // (his later word, 23:07: under an offset in time the stroke and its copies come round every period, so all
    // of them wait again when they are laid; with colours alone what is laid is done with)
    const going = /(^|_)t\d/.test(text) ? kinds * n : 0, waiting = going || later.length * n;
    // just after: the copies that cost no time are laid, the others wait, the first of them less than its wait away, by
    // as much at most as the stroke has taken
    ok(d.just.tc.index === kinds && n >= 8 && d.just.echoes.waiting === waiting && d.just.echoes.laid - d.before.echoes.laid === now * n
      && (later.length ? d.just.echoes.next >= later[0] - (d.just.clock - d.before.clock) - 0.05 && d.just.echoes.next <= later[0] : d.just.echoes.next === null),
      `${sig}, ${text}: a stroke of ${n} splats is laid again in each of the ${kinds - 1} other kinds of copy: ${now ? `at once in ${now}` : 'none at once'}${later.length ? `, and after ${later.join(' and ')} s in the others` : ''}`,
      `(${d.just.tc.index} kinds; ${n} splats by the hand; ${d.just.echoes.laid - d.before.echoes.laid} copies laid at once, ${d.just.echoes.waiting} waiting, the next in ${d.just.echoes.next === null ? '-' : d.just.echoes.next.toFixed(2)} s; ${d.just.echoes.lost} lost)`);
    if (later.length) {
      ok(early.echoes.waiting === waiting && done.echoes.waiting === going && done.echoes.laid - d.before.echoes.laid === (kinds - 1) * n && done.echoes.lost === 0,
        `${sig}, ${text}: they wait out their time by the Jets' clock, and are then all laid`,
        `(${(early.clock - d.just.clock).toFixed(2)} s on: ${early.echoes.waiting} waiting; ${(done.clock - d.just.clock).toFixed(2)} s on: ${done.echoes.waiting} waiting, ${done.echoes.laid - d.before.echoes.laid} laid)`);
    }
  }
  // no assignment: a stroke is laid once, as it was
  {
    const { ctx, page } = await openBare(ipad, 'k=3*3&print=jets');
    await page.waitForFunction(() => { const fl = window.orbiflow.fluid(), j = window.orbiflow.jets(); return fl && fl.ready && j && j.on; }, null, { timeout: 20000 }).catch(() => null);
    await rest(page);
    const d = await draw(page);
    ok(d.laidByHand >= 8 && d.just.echoes.waiting === 0 && d.just.echoes.laid === 0, 'with no assignment a stroke is laid once, as it was', `(${d.laidByHand} splats; ${JSON.stringify(d.just.echoes)})`);
    // and a change of surface drops what waits
    await ctx.close();
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 4);
