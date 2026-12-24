import { pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok } from '../harness.mjs';
import { steppedAt } from '../helpers/stepped-at.mjs';

section('his note of Sat 12 Dec 2026, 08:30, from the iPad ("It\'s jerky"; its telemetry: 3 programs compiled and 44 framebuffers made in the frame that an assignment was first put on, 17 programs while the print opened): once the page has rested a while, nothing is made in the hand: the first drag, an offset put on a generator and the step of the quality find everything ready', async () => {
  const err0 = errors.length, ipad = pickDevices('ipad-chrome')[0], rows = [], said = [];
  for (const [sig, chart, tc] of [['3333', 'uhp', 't3.1.0.0'], ['33333', 'disc', 't6.2.2.0.0'], ['632', 'plane', 't6.1.2'], ['2222', 'plane', 'c2.1.0.0'], ['332', 'globe', 't3.1.2'], ['23i', 'uhp', '']]) {
    // (the card makes programs beside the page, as it does on his iPad: where it cannot, nothing is made ahead since Wed 23 Dec
    //  2026, as the picture would stand for it, and an offset has its own made then, one in a frame)
    const { ctx: xc, page: P } = await steppedAt(ipad, `k=${sig}&chart=${chart}&print=jets`, 'tier=0', false);
    const r = await P.evaluate(async ({ sig, chart, tc }) => {
      const S = window.__step, sum = (f) => ({ programs: f.reduce((n, x) => n + x.programs, 0), most: Math.max(...f.map((x) => x.framebuffers)) });
      const out = { quiet: 0 }, made = () => { const f = window.orbiflow.fluid(); return f.ready && !f.compiling; };
      // (over a second: the page's own meter makes one small program a second after the first picture)
      for (let still = 0; still < 75 && out.quiet < 600; out.quiet++) { const f = await S.frame(); still = f.programs || f.framebuffers || !made() ? 0 : still + 1; }
      S.hand = S.strokes();
      out.drag = sum(await S.frames(40, () => S.hand()));
      S.pointer('pointerup', 0.5, 0.55);
      await S.frames(30);
      if (tc) {
        location.hash = `#k=${sig}&chart=${chart}&print=jets&tc=${tc}`;
        out.offset = sum(await S.frames(60));
        out.on = /(^|&)tc=/.test(window.orbiflow.state().address);
      }
      // (the flow's past under an offset fills for up to a period: by then it has every picture it keeps)
      await S.frames(tc ? 330 : 30);
      S.hand = S.sway();
      await S.frames(20, () => S.hand());
      // (counted from before the step itself, and in all its frames together; and in the second of rest that follows, to
      // which the page puts off what it makes anew: there the grids of the flow on 632 came with all of its past, 42
      // framebuffers in the episode of Fri 11 Dec, 10:23)
      const step = async (tier, hand) => {
        const was = [S.programs, S.framebuffers];
        window.orbiflow.perf.tier(tier);
        await S.frames(8, hand);
        const now = { programs: S.programs - was[0], most: S.framebuffers - was[1] };
        if (hand) S.pointer('pointerup', 0.5, 0.55);
        const rest = sum(await S.frames(60));
        return { ...now, programs: now.programs + rest.programs, later: rest.most };
      };
      out.down = await step(1, () => S.hand());
      out.up = await step(0, null);
      return out;
    }, { sig, chart, tc });
    await xc.close();
    const name = `${sig} ${chart}`;
    said.push(`${name}: ready after ${r.quiet} frames${r.offset ? `, the offset ${r.offset.most} framebuffers in a frame at most` : ''}`);
    if (r.drag.programs || r.drag.most > 1) rows.push(`${name}: the first drag made ${r.drag.programs} programs and ${r.drag.most} framebuffers in one frame`);
    // (the larger piece's own grids and the tables of its generators; a place of the flow's past is one framebuffer more, on the sphere a cube)
    if (tc && (!r.on || r.offset.programs || r.offset.most > 8)) rows.push(`${name}: the offset (${r.on ? 'taken' : 'not taken'}) made ${r.offset.programs} programs and ${r.offset.most} framebuffers in one frame`);
    // (the globe's ink gives up a third of its size on a tablet, which is not seen and is half of its cost: its two pictures are made then)
    const own = chart === 'globe' ? 2 : 0;
    if (r.down.programs || r.down.most > own || r.down.later > 1 || r.up.programs || r.up.most > own || r.up.later > 1) rows.push(`${name}: the step of the quality made ${r.down.programs} programs and ${r.down.most} framebuffers on the way down, and ${r.down.later} in one frame of the rest after it; ${r.up.programs} and ${r.up.most} on the way up, and ${r.up.later} after it`);
    if (r.quiet >= 600) rows.push(`${name}: programs were still being made after ten seconds at rest`);
  }
  ok(rows.length === 0 && said.length === 6, 'in the half-plane, on the disc, on the plane and on the globe no program is made by the first drag, by an offset put on a generator or by the quality\'s step, the flow\'s past is given its pictures one at a time, and the quality\'s step makes nothing at all (on the globe the two pictures of a smaller ink)',
    rows.length ? rows.join('; ') : `(${said.join('; ')})`);
  // Under Play no frame is at rest: what the first picture did without is made then too, and a change of surface in the
  // middle of it finds the other geometry's programs.
  const changes = [];
  for (const [from, to] of [['632', '3333'], ['3333', '632']]) {
    const { ctx: xc, page: P } = await steppedAt(ipad, `k=${from}&print=jets&play=1`, '', false);
    changes.push(`${from} to ${to} ${await P.evaluate(async (to) => {
      const S = window.__step;
      await S.frames(150);
      const was = window.orbiflow.state().moving;
      location.hash = `#k=${to}&print=jets&play=1`;
      const f = await S.frames(3);
      return was && window.orbiflow.state().sig === to ? Math.max(...f.map((x) => x.programs)) : 'was not made under Play';
    }, to)}`);
    await xc.close();
  }
  // (two: the close-up has a program of its own beside the list's one a frame)
  ok(changes.every((c) => / [012]$/.test(c)), 'and a change between the plane and the hyperbolic plane under Play begins two programs in a frame at most', `(${changes.join(', ')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 8);
