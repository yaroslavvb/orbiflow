import { contextOf, pick } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';
import { steppedAt } from '../helpers/stepped-at.mjs';
import { jetsAlone } from '../helpers/jets-alone.mjs';
import { jetsReady, saidOf, pressKey, filmLaw, inksMoved } from '../helpers/time-color-film.mjs';

// The fluid of an assignment ran on as many copies of the surface as it has values, and of a surface with a handle two reach out of its grid: "The piece of the surface that two copies make is too
// large". Now its walls carry the colours (src/tc-inks.js), and there are copies for the times alone, round a middle of their own where that is nearer (src/fluid-domain-kernel.js). The class in
// plain Node, every closed surface in 2 to 8 colours and with each Length at either end: test/tc-inks.test.js. Here the picture is looked at.
const HIS = 'k=oo&p=aAc.cbB&c=2_0_1_o0/2_0_2_o1/3.6_0_0&print=jets&v=0_1.5360032682_0.4952253908_-1.4594378369&eye=-0.144_-0.4_1_0.296';
// [name, address, the count of colours or of parts, generator and part pressed, the text, kinds of copy, copies on the piece, what it costs in periods]
const CASES = [
  ['oo, his view, in two colours', HIS, ['n', 2], [0, 1], 'c2.1.0.0.0', 2, 1, 0],
  ['oo in three colours', HIS, ['n', 3], [0, 1], 'c3.1.0.0.0', 3, 1, 0],
  ['ooo in two colours', 'k=ooo&print=jets', ['n', 2], [0, 1], 'c2.1.0.0.0.0.0.0', 2, 1, 0],
  ['o33 in three colours', 'k=o33&print=jets', ['n', 3], [0, 1], 'c3.1.0.0', 3, 1, 0],
  ['oo, half a period on a handle', HIS, ['m', 2], [0, 1], 't2.1.0.0.0', 2, 2, 1 / 2],
];
const REACH = 2.6, share = (r) => `${r.right} of ${r.seen}`;

section('his note of Sun 27 Dec 2026, 15:01, in the Jets ("I just tried to make a colored version of the OO, and it said, No solution found. The piece of the surface that two copies make is too large for the fluid. Maybe try to solve it. I want to be able to see what it looks like."): a closed surface takes any colours from the card and shows them as the assignment has them, at rest, zoomed in, moving and under a slider; it takes a time where its copies fit round some middle; and what is refused says so', async () => {
  const err0 = errors.length, laptop = { ...contextOf(pick('laptop')[0]), colorScheme: 'dark' };

  // ---- the card's keys, and what comes of them
  const off = [], laws = [], inks = [], said = [];
  for (const [name, hash, [count, parts], [gen, val], text, kinds, copies, cost] of CASES) {
    const { ctx, page } = await openBare(laptop, hash);
    await jetsReady(page); await rest(page);
    await page.evaluate((tab) => window.orbiflow.tcCard(tab), count === 'n' ? 'color' : 'time'); await waitFrames(page, 8);
    await pressKey(page, count, null, parts);
    await pressKey(page, count === 'n' ? 'col' : 'time', gen, val);
    await page.waitForFunction((n) => window.orbiflow.tc().index === n, kinds, { timeout: 6000 }).catch(() => null);
    await waitFrames(page, 6);
    const now = await saidOf(page), laid = await page.evaluate(() => window.orbiflow.tc().copies);
    if (!(now.text === text && now.index === kinds && laid === copies && !now.problem && !/No solution/.test(now.words) && now.address.includes('tc=' + text))) off.push(`${name}: "${now.text}", ${now.index} kinds of copy, ${laid} on the piece, "${now.problem}", ${now.address}`);
    const f = await filmLaw(page, gen, cost, REACH);
    said.push(`${name}: ${f.law.toFixed(1)} against ${f.moments.toFixed(1)} at ${f.places} places`);
    if (!(f.places >= 100 && f.moments > 3 && f.law < 0.4 * f.moments)) laws.push(said[said.length - 1]);
    if (count === 'n') { const r = await inksMoved(page, gen, val, parts, REACH); inks.push({ name, ...r, good: r.seen >= 60 && r.right >= 0.97 * r.seen }); }
    await ctx.close();
  }
  ok(!off.length, `a press on the card puts it on, on ${CASES.length} settings of the class, his own first`, off.join(' || ') || `(${CASES.map((c) => c[4]).join(', ')})`);
  ok(!laws.length, 'the picture where the generator carries a place is the picture at that place as much of the period earlier as the generator costs, or at once in an ink as strong, to less than four tenths of what lies between two such moments, or places', `(${said.join('; ')})`);
  ok(inks.length === 4 && inks.every((r) => r.good), 'and there it is in the next ink of the colouring, vermilion where it was azure', `(${inks.map((r) => `${r.name}: ${share(r)}${r.good || !r.wrong.length ? '' : ', not ' + r.wrong.join(', ')}`).join('; ')})`);

  // ---- zoomed in: the window of finer ink has the same inks as the piece's own under it, drawn from one state of the fluid with the window and without
  {
    const rows = [];
    for (const [name, hash] of [['oo', `${HIS}&tc=c2.1.0.0.0&z=3`], ['o33', 'k=o33&print=jets&tc=c3.1.0.0&z=2.5'], ['oo in the half-plane', 'k=oo&print=jets&chart=uhp&tc=c3.1.1.0.0&z=3']]) {
      const { ctx, page } = await steppedAt(pick('laptop')[0], hash, '');
      rows.push({ name, ...await page.evaluate(async () => {
        const o = window.orbiflow; await window.__step.frames(200);
        const on = !!o.fluid().hypZoomActive, a = o.shot().data.slice(); o.flags.set({ 'fluid.hypZoom': false }); const b = o.shot().data;
        let seen = 0, other = 0;
        // (an ink told by its hue, in degrees, where that is plain in both. By its strongest channel, as it was asked at first, azure was two inks where it goes over from blue to cyan: with ten jets on oo in place of four
        // that line was 2 % of the places, on Sun 27 Dec 2026, and nothing was wrong there)
        const hue = (d, i) => { const c = [d[i], d[i + 1], d[i + 2]], hi = Math.max(...c), wide = hi - Math.min(...c), k = c.indexOf(hi); return wide < 70 ? null : 60 * (2 * k + (c[(k + 1) % 3] - c[(k + 2) % 3]) / wide); };
        for (let i = 0; i < a.length; i += 4 * 7) { const x = hue(a, i), y = hue(b, i); if (x === null || y === null) continue; seen++; if (Math.abs(((x - y + 900) % 360) - 180) > 40) other++; }
        return { on, seen, other };
      }) });
      await ctx.close();
    }
    ok(rows.every((r) => r.on && r.seen > 2000 && r.other <= 0.01 * r.seen), 'zoomed in, the window of finer ink shows each place in the ink that the piece itself has there', `(${rows.map((r) => `${r.name}: ${r.other} of ${r.seen} in another${r.on ? '' : ', and no window'}`).join('; ')})`);
  }

  // ---- moving: the shutter's picture is the mean, as light, of the sharp ones that go by, over the walls between two inks too (as a-moving-picture-of-the-jets-is-the-mean-as-light-of-the.mjs has it for pieces without)
  for (const [id, views] of [['laptop', [['oo|c2.1.0.0.0', 'disc', 'drag', [14, 50], 1, [0.5, 0]], ['o33|c3.1.0.0', 'disc', 'drag', [30]], ['o33|c3.1.0.0', 'uhp', 'drag', [30]], ['o33|c3.1.0.0', 'klein', 'turn', [50], 1, [0.45, 0]]]], ['pixel-10', [['o33|c3.1.0.0', 'disc', 'drag', [14, 50]]]]]) {
    const rows = await jetsAlone(id, 'dark', 'movingAgainstSharp', views), pct = (v, n = 1) => `${(100 * v).toFixed(n)}%`, say = (r) => (r.why ? `${r.name}: ${r.why}` : `${r.name}: light ${pct(r.light)}, ${pct(r.off, 2)} of white apart where a sharp picture is ${pct(r.sharp, 2)}`);
    ok(rows.length > 0 && rows.every((r) => !r.why && Math.abs(r.light) < 0.075 && (r.off < 0.13 * r.sharp || r.off < 0.013)), `at the size of ${id} a moving picture is the mean of 72 sharp ones, in every ink`, rows.map(say).join('; '));
  }

  // ---- a Length moved from end to end: the copies grow too large on the way and the walls take the colours, and the picture makes no leap there
  {
    const slide = async (tc) => {
      const { ctx, page } = await steppedAt(pick('laptop')[0], `k=oo&p=aAc.cbB&c=1.2_0_1_o0/2_0_2_o1/3.6_0_0&print=jets&dec=1${tc ? '&tc=' + tc : ''}`, '');
      const out = await page.evaluate(async () => {
        const o = window.orbiflow, S = window.__step, bar = document.querySelector('#cards .card input[type="range"][id^="len"]'), steps = 56, rows = [];
        const put = (v) => { bar.value = String(v); bar.dispatchEvent(new Event('input', { bubbles: true })); };
        await S.frames(150);
        let was = o.shot().data.slice();
        for (let k = 1; k <= steps; k++) {
          await S.frame(() => put(1.2 + (1.6 * k) / steps));
          const now = o.shot().data; let far = 0, n = 0;
          for (let i = 0; i < now.length; i += 4 * 11) { n++; if (Math.abs(now[i] - was[i]) + Math.abs(now[i + 1] - was[i + 1]) + Math.abs(now[i + 2] - was[i + 2]) > 120) far++; }
          rows.push({ far: far / n, copies: o.tc().copies, problem: o.tc().info.problem }); was = now.slice();
        }
        return rows;
      });
      await ctx.close(); return out;
    };
    const inked = await slide('c2.1.0.0.0'), bare = await slide(''), most = (rows) => Math.max(...rows.map((r) => r.far)), at = inked.findIndex((r, k) => k > 0 && r.copies !== inked[k - 1].copies);
    ok(inked.every((r) => !r.problem) && inked[0].copies === 2 && inked[inked.length - 1].copies === 1 && at > 0, 'a Length of oo in two colours moved from 1.2 to 2.8: never refused, on two copies at first and with the colours over the walls from some Length on', `(from step ${at} of ${inked.length}; ${inked.filter((r) => r.problem).length} refused)`);
    const pct = (v) => `${(100 * v).toFixed(1)}%`, near = Math.max(...inked.slice(Math.max(0, at - 4), at + 5).filter((_, k) => k !== Math.min(4, at)).map((r) => r.far));
    ok(at > 0 && inked[at].far <= 1.5 * near + 0.005 && most(inked) <= 1.5 * most(bare) + 0.01, 'and the picture makes no leap where the one takes the place of the other, nor anywhere', `(${pct(inked[at].far)} of it changes in that step, ${pct(near)} at the most in the steps about it; at the most ${pct(most(inked))} in one, and ${pct(most(bare))} without colours)`);
  }

  // ---- what is still too large says so, in plain words, for itself alone; and colours stay without it
  {
    const said = [];
    for (const tc of ['t2.1.0.0.0.0.0.0', 'c2.1.0.0.0.0.0.0_t2.1.0.0.0.0.0.0']) {
      const { ctx, page } = await openBare(laptop, 'k=ooo&print=jets&tc=' + tc);
      await jetsReady(page); await rest(page);
      const s = await saidOf(page);
      // (four seconds of the jets, for ink enough to look at)
      await page.evaluate(() => { for (let i = 0; i < 4; i++) window.orbiflow.jetsStep(60); window.orbiflow.tcCard('color'); }); await waitFrames(page, 8);
      said.push({ problem: s.problem, foot: await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ')), inks: tc[0] === 'c' ? await inksMoved(page, 0, 1, 2, 3) : null });
      await ctx.close();
    }
    const [no, some] = said, large = 'The piece of surface that 2 copies make is too large for the fluid.', most = 'The colors are shown without the times. ' + large;
    ok(no.problem === large && no.foot.includes('No solution found. ' + large), 'half a period on a handle of ooo: two copies are too large round any middle, and the picture says so', `("${no.problem}")`);
    ok(some.problem === most && some.foot.includes(most) && some.inks.seen >= 30 && some.inks.right >= 0.97 * some.inks.seen, 'the same with two colours: they are shown, and the picture says that the times are not', `("${some.problem}"; ${share(some.inks)} places in the ink that they should have)`);
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);
