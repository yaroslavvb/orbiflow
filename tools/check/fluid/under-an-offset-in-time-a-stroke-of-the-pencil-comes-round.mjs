import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, baseFor, open, inkTo, rest } from '../harness.mjs';

section('his notes of Fri 11 Dec 2026, 22:58 to 23:15, from the iPad: under an offset in time a stroke of the pencil comes round every period ("the thing repeats exactly once ... periodic animation? Like, how it continues repeating"), every laying of it with the stroke\'s sparks ("when the time delayed copy appears, it\'s without sparkles"); the pencil\'s ink has an edge ("kind of diffuse ... sharper edges"); oo unfolds a colour of edge at a time ("too crowded ... one edge type at a time"); the Clocks of ff do not jerk under Play ("really jerking up and down")', async () => {
  const err0 = errors.length;
  const ipad = { ...contextOf(pickDevices('ipad-chrome')[0]), colorScheme: 'dark' };
  // (the level of quality held: on a slow card the page goes down to its lowest by itself, and there the pencil throws no sparks: src/plan-fluid-loop.js, brushSparksOff)
  const ready = async (pg) => { await pg.waitForFunction(() => { const fl = window.orbiflow.fluid(), j = window.orbiflow.jets(); return fl && fl.ready && j && j.on; }, null, { timeout: 20000 }).catch(() => null); await pg.evaluate(() => window.orbiflow.perf.tier(0)); };
  // What the page says of the pencil: its strokes' copies and returns (orbiflow.fluid().echoes: stroke-round.js),
  // the sparks the engine has made (sparks.born) and those the hand's strokes asked for (painted().sparked).
  const say = (pg) => pg.evaluate(() => { const f = window.orbiflow.fluid(), p = window.orbiflow.painted(), j = window.orbiflow.jets(); return { echoes: f.echoes, born: f.sparks ? f.sparks.born : 0, splats: p.splats, asked: p.sparked, spark: p.spark, radius: p.radius, inkRadius: p.inkRadius, clock: j ? j.clock : 0, index: (window.orbiflow.tc() || {}).index }; });
  // The brightest ink of the picture's middle. In the Jets a stroke takes the ink it begins on, and a stroke of
  // a dark ink throws no sparks. The page reads that ink off a square of 7 px, by its middle value, so that a
  // glint that crosses it is not taken for the ink (src/paint-pick.js). So this one begins on the brightest patch:
  // of squares of 8 px the middle value of each, and of nine of them side by side the darkest. (The brightest pixel, which was looked for
  // until Thu 31 Dec 2026, is mostly such a glint, and has flown on as the pencil comes down: on 23f the ink there was dark in
  // 5 strokes of 8 on an M5, and once in twelve runs in all four that a surface has here. On the brightest patch it was in none)
  // It is looked for from .3 to .5 of the width, so that all of the stroke, which goes on by 108 px to the right, is on the piece that the fluid runs on: beyond that no spark comes up (src/fluid-spark-births.js, onDisc). On 23f and 23∞ the
  // piece ends before the funnel and the cusp, to the right of the middle. Until Sat 2 Jan 2027 the patch was looked for up to .6, and from one place in ten there the end of the stroke is off the piece. On 23f the brightest patch is such a place
  // at some 4.5 s of the Jets' clock, so that a visit which had drawn few pictures by then, one in twelve, counted too few sparks
  const bright = (pg) => pg.evaluate(() => {
    const sh = window.orbiflow.shot(), w = sh.w, h = sh.data.length / 4 / w, bb = document.getElementById('stage2').getBoundingClientRect(), N = 8;
    const x0 = Math.round(0.3 * w), y0 = Math.round(0.3 * h), across = Math.floor(0.2 * w / N), down = Math.floor(0.4 * h / N), mid = new Float32Array(across * down);
    for (let j = 0; j < down; j++) for (let i = 0; i < across; i++) {
      const l = [];
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = 4 * ((y0 + N * j + y) * w + x0 + N * i + x); l.push(0.299 * sh.data[k] + 0.587 * sh.data[k + 1] + 0.114 * sh.data[k + 2]); }
      mid[j * across + i] = l.sort((a, b) => a - b)[l.length >> 1];
    }
    let best = -1, bx = 0, by = 0;
    for (let j = 1; j < down - 1; j++) for (let i = 1; i < across - 1; i++) {
      let least = Infinity; for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) least = Math.min(least, mid[(j + v) * across + i + u]);
      if (least > best) { best = least; bx = x0 + N * (i + 0.5); by = y0 + N * (j + 0.5); }
    }
    return { x: bb.left + (bx / w) * bb.width, y: bb.top + (by / h) * bb.height, luma: best };
  });
  const stroke = async (pg) => {
    await inkTo(pg, 'draw');
    const at = await bright(pg), before = await say(pg);
    await pg.mouse.move(at.x, at.y);
    await pg.mouse.down();
    // (four moves: each is a trip to the page and back, and on a busy machine twelve took as long as the copies' wait)
    for (let i = 1; i <= 4; i++) await pg.mouse.move(at.x + i * 27, at.y + i * 15);
    await pg.mouse.up();
    await waitFrames(pg, 4);
    const just = await say(pg);
    return { before, just, luma: at.luma, n: just.splats - before.splats, asked: just.asked - before.asked };
  };
  // The Jets' clock stepped on until it is `sec` past `from` (the page's own steps go on beside these).
  const stepTo = async (pg, from, sec) => {
    const need = Math.round(60 * (from + sec - (await say(pg)).clock));
    if (need > 0) await pg.evaluate((k) => window.orbiflow.jetsStep(k), need);
    await waitFrames(pg, 2);
    return say(pg);
  };
  const T = 6;                                            // (the period, s)

  // ---- 23:07 and 23:15. The list: his own view (×× with three colours and half a period: six kinds of copy,
  // two of them at once), the surface he spoke of the sparks at, a mirror, a turn of a third, a hyperbolic
  // surface, one with a cusp and one with a funnel, the sphere (whose engine has no sparks). [surface, assignment,
  // kinds, the last wait (s), sparks]
  const cases = [
    ['xx', 'c3.1.1_t2.1.0', 6, 3, true],
    ['22x', 't2.1.0', 2, 3, true],
    ['3*3', 't2.1.0', 2, 3, true],
    ['333', 't3.1.2', 3, 4, true],
    ['*2223', 't2.1.1.1.1', 2, 3, true],
    ['23i', 't2.0.1', 2, 3, true],
    ['23f', 't3.1.0', 3, 4, true],
    ['*532', 't2.1.1.1', 2, 3, false],
  ];
  const round = [], sparked = [], saidR = [], saidS = [];
  let pen = null;
  for (const [sig, text, kinds, lastWait, sparks] of cases) {
    // Three counts, each at a time of the jets' clock at which it is certain: when the last splat has been laid for the
    // k-th time in every kind of copy, and the first is not yet due for the next. (On a busy machine the hand's twelve
    // moves take a second and more, and a count comes late; a stroke one of whose counts missed its time, or that was
    // begun on an ink grown dark by then, is made again.)
    let d = null, early = null, once = null, twice = null;
    for (let turn = 0; turn < 4; turn++) {
      const { ctx, page } = await openBare(ipad, `k=${sig}&print=jets&tc=${text}`);
      await ready(page);
      await rest(page);
      // (the jets throw none of their own: every spark born from here on is the pencil's)
      await page.evaluate(() => { window.orbiflow.jetsTune({ jets: { sparks: 0, sparkWell: 0 } }); window.orbiflow.jetsStep(240); });
      await page.waitForTimeout(700);
      d = await stroke(page);
      const counts = [];
      let sure = true;
      for (let k = 0; k < 3; k++) {
        const from = d.just.clock + lastWait + k * T, to = d.before.clock + (k + 1) * T, c = await stepTo(page, 0, 0.5 * (from + to));
        sure = sure && c.clock > from && c.clock < to;
        counts.push(c);
      }
      [early, once, twice] = counts;
      await ctx.close();
      if (sure && (!sparks || d.just.spark)) break;
    }
    const n = d.n, atOnce = n > 0 ? (d.just.echoes.laid - d.before.echoes.laid) / n : -1;
    if (sig === '3*3') pen = d.just;
    const laid = (s) => s.echoes.laid - d.before.echoes.laid;
    saidR.push(`${sig} ${text}: ${n} splats, ${d.just.echoes.going} going round; returns ${early.echoes.rounds}, ${once.echoes.rounds}, ${twice.echoes.rounds}`);
    if (!(d.just.index === kinds && n >= 8 && Number.isInteger(atOnce) && d.just.echoes.going === kinds * n && d.just.echoes.waiting === kinds * n
        && early.echoes.rounds === 0 && laid(early) === (kinds - 1) * n
        && once.echoes.rounds === kinds * n && laid(once) === (2 * kinds - 1) * n
        && twice.echoes.rounds === 2 * kinds * n && laid(twice) === (3 * kinds - 1) * n && twice.echoes.going === kinds * n && twice.echoes.waiting === kinds * n
        && twice.echoes.lost === 0 && twice.echoes.let === 0)) {
      round.push(`${sig} ${text}: ${d.just.index} kinds of ${kinds}, ${n} splats by the hand, ${atOnce} copies of each at once; going round ${d.just.echoes.going}, then ${twice.echoes.going}; returns before the period is up ${early.echoes.rounds}, after one ${once.echoes.rounds} of ${kinds * n}, after two ${twice.echoes.rounds} of ${2 * kinds * n}; laid ${laid(early)}, ${laid(once)}, ${laid(twice)}; lost ${twice.echoes.lost}, let go ${twice.echoes.let}`);
    }
    if (sparks) {
      // every laying of the stroke asks for the stroke's sparks, and the engine makes them: the hand's, each
      // copy's first laying, and two returns of every kind
      const layings = 1 + (kinds - 1) + 2 * kinds, born = twice.born - d.before.born;
      saidS.push(`${sig} ${text}: ${d.asked} by the hand, ${twice.echoes.sparked} by its copies and returns, ${born} born of ${layings * d.asked}`);
      if (!(d.just.spark && d.asked >= 2 && twice.echoes.sparked === (layings - 1) * d.asked && born >= 0.9 * layings * d.asked && born <= layings * d.asked)) {
        sparked.push(`${sig} ${text}: the stroke's sparks ${d.just.spark ? 'tinted ' + d.just.spark.map((v) => v.toFixed(2)).join(' ') : `none (a dark stroke, begun at ${d.luma.toFixed(0)} of 255)`}; asked by the hand ${d.asked}, by copies and returns ${twice.echoes.sparked} of ${(layings - 1) * d.asked}; born ${born} of ${layings * d.asked}`);
      }
    }
  }
  ok(round.length === 0 && saidR.length === cases.length, 'under an offset in time a stroke of the pencil goes round: it and its copy in every other kind of copy are laid again a period after they were laid, and again a period after that, none before, none lost or let go: on his ××  with three colours and half a period, on 22×, 3∗3, 333 by thirds, ∗2223, 23∞, the funnel 23f and the sphere ∗532',
    round.length ? round.join('; ') : `(${saidR.join('; ')})`);
  ok(sparked.length === 0 && saidS.length === cases.filter((c) => c[4]).length, 'and every laying throws the stroke\'s sparks: the copies in the other kinds of copy, at once or after their wait, and every return (the engine made them; the jets\' own were turned off)',
    sparked.length ? sparked.join('; ') : `(${saidS.join('; ')})`);

  // colours alone: nothing comes round, and the copy that is laid at once has the stroke's sparks
  {
    const { ctx, page } = await openBare(ipad, 'k=*632&print=jets&tc=c2.0.1.0');
    await ready(page);
    await rest(page);
    await page.evaluate(() => { window.orbiflow.jetsTune({ jets: { sparks: 0, sparkWell: 0 } }); window.orbiflow.jetsStep(240); });
    await page.waitForTimeout(700);
    const d = await stroke(page), n = d.n, later = await stepTo(page, d.just.clock, T + 1);
    ok(d.just.index === 2 && n >= 8 && d.just.echoes.going === 0 && d.just.echoes.laid - d.before.echoes.laid === n && later.echoes.waiting === 0 && later.echoes.rounds === 0 && later.echoes.laid - d.before.echoes.laid === n
        && !!d.just.spark && later.echoes.sparked === d.asked && later.born - d.before.born >= 0.9 * 2 * d.asked,
      'with colours alone (∗632, two colours) a stroke is laid once in the other colour, at once and with the stroke\'s sparks, and nothing comes round',
      `(${n} splats; going ${d.just.echoes.going}; laid ${later.echoes.laid - d.before.echoes.laid}; returns ${later.echoes.rounds}; sparks asked by the hand ${d.asked}, by the copy ${later.echoes.sparked}, born ${later.born - d.before.born})`);
    await ctx.close();
  }

  // ---- 23:05: "sharper edges". The pencil's size is his (6, 7 and 8 Dec) and is as it was; the address can ask
  // for its ink to be laid narrower than its push, as a jet's is narrower than its nozzle, for him to try.
  {
    const { ctx, page } = await openBare(ipad, 'k=3*3&print=jets&tc=t2.1.0&opt=pen.ink:0.5');
    await ready(page);
    await rest(page);
    await page.evaluate(() => window.orbiflow.jetsStep(240));
    await page.waitForTimeout(700);
    const d = await stroke(page), o = d.just;
    ok(!!pen && pen.inkRadius === pen.radius && pen.radius > 0 && o.radius === pen.radius && o.inkRadius >= 0.5 * o.radius - 1e-12 && o.inkRadius <= 0.6 * o.radius && d.just.echoes.going === 2 * d.n,
      'the Jets\' pencil is as it was, its ink as wide as its push; with opt=pen.ink:0.5 in the address the same pencil lays its ink half as wide, the push as it was (and the stroke comes round as any other)',
      pen ? `(as it is: the push ${pen.radius.toFixed(4)}, the ink ${pen.inkRadius.toFixed(4)}; with the option: ${o.radius.toFixed(4)}, ${o.inkRadius.toFixed(4)})` : '(no stroke)');
    await ctx.close();
  }

  // ---- 23:01: the pattern of oo, a colour of edge at a time: "I think I should unfold one edge type at a time. So first, just the
  // pink, starting with the smallest edges ... the pink edge, which will give two tiles, then ... the lavender, which only has two".
  // (Until Thu 24 Dec 2026 it was a folded sheet that opened, with twelve edges in four colours: two copies, two, four and four,
  // and each colour had its mark on the rail. The tile of the page's own figure is cut from the middle of its front, and has six
  // kinds of edge that give two copies each. So what is asked is how many set off at once, at every place of the way, and how
  // long after the ones before them: on oo two at a time; on o2 the one over the half turn first, and then two at a time; on ooo,
  // which has nine kinds, six turns of two copies or of four, for there is no more time than that. All before the next ring sets
  // off. The rule is waysOf and planned of src/open-copies.js; which kind goes first is held by test/open-copies.test.js)
  {
    const { ctx: xc, page: P } = await open(ipad, 'k=oo&tab=surface', true, true);
    const rows = [], said = [];
    for (const [sig, want] of [['oo', [3, 5, 7, 9, 11, 13]], ['o2', [2, 4, 6, 8]], ['ooo', [5, 7, 11, 13, 17, 19]]]) {
      await P.goto(baseFor() + '#k=' + sig + '&tab=surface&unf=0'); await P.reload();
      await P.waitForFunction(() => { const u = window.orbiflow?.unfold?.state?.(); return u?.open && u.drawn && u.own && !u.holding; }, null, { timeout: 60000 });
      const turns = await P.evaluate((last) => {
        const U = window.orbiflow.unfold, { a, out, tileSeconds } = U.state(), turns = [], N = 480;
        for (let k = 1; k <= N; k++) {
          const at = (out * k) / N;
          U.to(a + (1 - a) * at);
          const n = U.state().shown;
          if (n !== turns.at(-1)?.n) turns.push({ n, s: at * tileSeconds });
          if (n > last) break;
        }
        return turns;
      }, want.at(-1));
      const first = turns.slice(0, want.length), next = turns[want.length], apart = Math.min(...turns.slice(1, want.length + 1).map((t, i) => t.s - turns[i].s));
      said.push(`${sig} ${first.map((t) => t.n).join(' ')} and then ${next?.n}, ${apart.toFixed(2)} s apart at the least`);
      if (first.map((t) => t.n).join() !== want.join() || !(next?.n > want.at(-1)) || !(apart >= 0.3)) rows.push(`${sig}: ${turns.map((t) => `${t.n} at ${t.s.toFixed(2)} s`).join(', ')}, and not ${want.join(', ')} and then the next ring, 0.3 s apart or more`);
    }
    ok(rows.length === 0 && said.length === 3, 'the unfolding of oo makes its first copies a kind of edge at a time, two and two (the tile and they: 3, 5, 7, 9, 11, 13 in the picture), where six came at once, each a third of a second or more after the one before; o2, whose half turn gives one copy, begins with that one; and ooo has six turns for its nine kinds, never more than four copies at once',
      rows.length ? rows.join('; ') : `(${said.join('; ')})`);
    await xc.close();
  }

  // ---- 22:58: the Clocks of ff under Play in the half-plane, at the view he spoke at (9.47 along its axis). On
  // his build the scrolls jumped from frame to frame (413 jumps and 1517 pops in 900 frames); another session's
  // fix of the half-plane at a great height (919b0f2) cured it. Held here: no pop, and no scroll in the picture
  // farther than a few pixels from where it stood the frame before.
  {
    const { ctx: xc, page: P } = await openBare(ipad, 'k=ff&c=2.4_0_1&chart=uhp&print=clocks&marks=0&v=0_0_9.471375947_0&play=1');
    await P.waitForFunction(() => window.orbiflow.state().print === 'clocks' && window.orbiflow.clocks().on, null, { timeout: 30000 }).catch(() => null);
    await P.waitForTimeout(1200);
    const r = await P.evaluate(() => new Promise((done) => {
      const box = document.querySelector('.stage-disc').getBoundingClientRect(), W = box.width, H = box.height, c0 = window.orbiflow.clocks();
      let prev = null, worst = 0, frames = 0, travel = 0, least = 99;
      const tick = () => {
        const c = window.orbiflow.clocks(), at = (c.at || []).filter((a) => a.x > 0 && a.x < W && a.y > 0 && a.y < H && a.px > 8 && a.px < 2 * H).map((a) => [a.x, a.y, a.px]);
        least = Math.min(least, at.length);
        if (prev) for (const a of at) {
          let best = Infinity;
          for (const b of prev) if (Math.abs(Math.log(a[2] / b[2])) < 0.3) best = Math.min(best, Math.hypot(a[0] - b[0], a[1] - b[1]));
          // (a scroll that has just come into the picture, or grown past the least size, has none to be set beside)
          if (best < Infinity) { worst = Math.max(worst, best); travel += best / Math.max(1, at.length); }
        }
        prev = at;
        if (++frames < 240) requestAnimationFrame(tick); else { const c1 = window.orbiflow.clocks(); done({ worst, travel, least, pops: c1.pops - c0.pops, lost: c1.lost - c0.lost }); }
      };
      requestAnimationFrame(tick);
    }));
    ok(r.pops === 0 && r.lost === 0 && r.worst < 20 && r.travel > 30 && r.least >= 1, 'the Clocks of ff under Play in the half-plane, far along its axis: the scrolls go their way a few pixels a frame, none jumps and none comes or goes at once',
      `(in 240 frames: the farthest a scroll stood from its place the frame before ${r.worst.toFixed(1)} px, the way gone ${r.travel.toFixed(0)} px, pops ${r.pops}, walks that could not be compared ${r.lost})`);
    await xc.close();
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 6);
