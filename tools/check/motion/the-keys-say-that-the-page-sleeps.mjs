import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, openBare } from '../harness.mjs';

// His note of Sun 20 Dec 2026, 20:03 (n-1220-200335), at the M5, on ∗442 in the Jets with a time offset: "when the animation
// stops automatically after 5 minutes, the little pause play icon at the bottom should also update to reflect that it's been
// paused." After five minutes with no hand on it the page sleeps (src/page-sleep.js). The key at the picture's foot went on
// saying Pause, and a press on it woke the page and then paused it. Which press does what, over every state the page can fall
// asleep in, is asked in test/keys-while-asleep.test.js; here, on the page, by his hands, and of the picture's own time. (The
// page is put to sleep by its own word for it: five minutes are not waited for.)
section('his note of Sun 20 Dec 2026, 20:03 ("when the animation stops automatically after 5 minutes, the little pause play icon at the bottom should also update to reflect that it\'s been paused"): while the page sleeps the keys of the animation and of Play show that all stands still, one press on either, or Space, brings the motion back from the picture that stood, and the address says the same all the while', async () => {
  const err0 = errors.length;
  const read = (pg) => pg.evaluate(() => {
    const f = window.orbiflow, s = f.state(), q = new URLSearchParams(s.address), el = (id) => document.getElementById(id), clear = (key, sel) => Number(getComputedStyle(el(key).querySelector(sel)).opacity) > 0.5;
    const t = { jets: () => f.jets()?.clock, fields: () => f.jets()?.clock, clocks: () => f.clocks().t, draw: () => f.draw().t, waves: () => f.waves().t }[s.print]?.() ?? null, key = (id) => ({ shown: el(id).checkVisibility({ visibilityProperty: true }), pressed: el(id).getAttribute('aria-pressed') === 'true', says: el(id).getAttribute('aria-label'), title: el(id).title });
    const sleep = f.idleSleep.get();
    return { asleep: sleep.sleeping, awakeFor: sleep.idleMs / 1000, t, done: f.play()?.done ?? null, on: f.play()?.kind === 'go', held: !!s.printPaused, said: `play ${q.get('play') || '-'}, paused ${q.get('paused') || '-'}`,
      anim: { ...key('anim-pause'), pic: clear('anim-pause', '.anim-play') ? 'go' : clear('anim-pause', '.anim-stop') ? 'stop' : '' }, go: { ...key('go2'), pic: clear('go2', '.go-stop') ? 'on' : 'off' } };
  });
  /** Does it move? The print's own time and Play's own way, looked at twice, by the machine's clock (the page's frames stand still while it sleeps). */
  const moves = async (pg) => { const a = await read(pg); let b = a; for (let i = 0; i < 40 && !(b.t > a.t || a.t === null) && !(b.done > a.done); i++) { await pg.waitForTimeout(60); b = await read(pg); } await pg.waitForTimeout(150); b = await read(pg); return { print: a.t !== null && b.t > a.t, play: a.done !== null && b.done !== null && b.done > a.done }; };
  const until = (pg, asleep) => pg.waitForFunction((want) => window.orbiflow.idleSleep.get().sleeping === want, asleep, { polling: 50, timeout: 8000 }).then(() => true, () => false);
  const HANDS = {
    'its key, by the mouse': (pg) => pg.click('#anim-pause'), 'its key, by a finger': (pg) => pg.tap('#anim-pause'), Space: (pg) => pg.keyboard.press('Space'),
    'Enter on its key': async (pg) => { await pg.focus('#anim-pause'); await pg.keyboard.press('Enter'); }, 'Play\'s key, by the mouse': (pg) => pg.click('#go2'), 'Play\'s key, by a finger': (pg) => pg.tap('#go2'),
  };
  const same = (a, b) => a.anim.pressed === b.anim.pressed && a.anim.says === b.anim.says && a.anim.pic === b.anim.pic && a.go.pressed === b.go.pressed && a.go.says === b.go.says && a.go.pic === b.go.pic;
  for (const [what, device, hash, hands] of [
    ['his view, ∗442 in the Jets with a time offset', 'laptop', 'k=*442&print=jets&tc=c2.0.0.1_t2.0.0.r0&v=-10.961004_0.8975163_0', ['its key, by the mouse', 'Space', 'Enter on its key']],
    ['3333 in the Clocks, with Play on', 'laptop', 'k=3333&print=clocks&play=1', ['its key, by the mouse', 'Play\'s key, by the mouse', 'Space']],
    ['532 in the Ripples, with Play on', 'ipad-chrome', 'k=532&print=waves&play=1', ['its key, by a finger', 'Play\'s key, by a finger']],
    ['632 in the Waves, with Play on', 'ipad-chrome', 'k=632&print=fields&play=1', ['its key, by a finger']],
    ['∗632 under Draw', 'pixel-10', 'k=*632&print=draw', ['its key, by a finger']],
    ['2345 in Voronoi, which stands still, with Play on', 'laptop', 'k=2345&print=chain&play=1', ['Play\'s key, by the mouse', 'Space']],
  ]) {
    const { ctx, page: P } = await openBare(contextOf(pickDevices(device)[0]), hash), animated = !/print=chain/.test(hash), play = /play=1/.test(hash), bad = [], said = [];
    // (nor before the pane has its own painter: on a rented NVIDIA card with five of these pages at once that took 21 s, and until then Play goes at a picture or two a second and stands for two at times, Mon 28 Dec 2026)
    await P.waitForFunction(([animated, play]) => { const f = window.orbiflow, s = f.state(), t = { jets: () => f.jets()?.clock, fields: () => f.jets()?.clock, clocks: () => f.clocks().t, draw: () => f.draw().t, waves: () => f.waves().t }[s.print]?.() ?? null; return (!animated || t > 0.2) && (!play || f.play()?.done > 0) && !f.disc.awaitsPainter?.(); }, [animated, play], { polling: 50, timeout: 60000 }).catch(() => null);
    // (a time reversal is solved first: while the page is at it the print's clock goes on by many steps in a picture, and a waking that fell into that was taken for one that makes up for the time slept: on an M5 in one run of four, on two builds alike, Fri 1 Jan 2027)
    await P.evaluate(() => { const O = window.orbiflow; if (O.jetsTurn?.()?.wanted) O.jetsTurn({ solve: true }); });
    const before = await read(P), ran = await moves(P);
    if (!(ran.print === animated && ran.play === play && before.anim.shown === animated && before.go.pressed === play && (!animated || (!before.anim.pressed && before.anim.pic === 'stop')))) bad.push(`awake: ${JSON.stringify({ before, ran })}`);
    for (const hand of hands) {
      await P.evaluate(() => window.orbiflow.idleSleep.pause()); await until(P, true);
      const slept = await read(P);
      await P.waitForTimeout(1500);
      const still = await read(P);
      if (!(slept.asleep && !slept.go.pressed && slept.go.pic === 'off' && /^Let the /.test(slept.go.says) && (!animated || (slept.anim.pressed && slept.anim.pic === 'go' && slept.anim.says === 'Resume animation' && slept.anim.title === 'Resume animation (Space)')) && slept.said === before.said && slept.held === before.held && still.t === slept.t && still.done === slept.done)) bad.push(`asleep, before ${hand}: ${JSON.stringify(slept)}`);
      await HANDS[hand](P); await until(P, false);
      const woke = await read(P), goes = await moves(P);
      // (the prints that go by the clock go on from the picture that stood; the time slept through is not made up for)
      const late = woke.t === null ? 0 : woke.t - slept.t - woke.awakeFor;
      said.push(`${hand}: ${woke.t === null ? '' : `the print's time ${late < 0 ? '' : '+'}${late.toFixed(2)} s off the picture that stood, `}${woke.said}`);
      if (!(!woke.asleep && same(woke, before) && woke.said === before.said && !woke.held && woke.on === play && goes.print === animated && goes.play === play && late < 0.5)) bad.push(`${hand}: ${JSON.stringify({ woke, goes, late })}`);
    }
    // the next press is a press again
    if (animated) {
      await HANDS[/laptop/.test(device) ? 'its key, by the mouse' : 'its key, by a finger'](P);
      const next = await read(P);
      if (!(next.held && next.anim.pressed && next.anim.pic === 'go' && /paused 1/.test(next.said))) bad.push(`the next press: ${JSON.stringify(next)}`);
    }
    ok(bad.length === 0, `${what}, ${device}: asleep, the animation's key shows that it can be resumed and Play's that it stands, the picture is still, and the address says what it said; ${hands.join(', ')}: each wakes the page, once, with all that moved moving on from there and the keys as they were${animated ? '; and the next press on the key pauses it' : ''}`, bad.length ? bad.slice(0, 2).join(' | ').slice(0, 1500) : `(${said.join('; ')})`);
    await ctx.close();
  }
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 24);
