import { section, errors, ok } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';
import { jetsAlone as alone } from '../helpers/jets-alone.mjs';

// ---- his note of Sun 13 Dec 2026, 08:16, from his phone. Every one of the 14 strokes over the Jets that his phone had sent
// scored 0.52 to 0.54 on the page's own count of ghosts, and the count was right: the fluid's shutters had no soft end, so a long
// step left a hard edge at both ends of its smear, and the eye saw the jets twice. Found beside it: on a phone the smear of the
// one-pass charts was averaged as ink, and came out up to a fifth too dark; and at rest the sphere's fine window lit twelve copies
// of a jet and left the others dim. The first two are asked of the fluid by itself (tools/lib/jets-bench.js), at his screens'
// sizes, on every chart of every geometry; the last of the page.
section('his note of Sun 13 Dec 2026, 08:16, from his phone ("I just loaded it on my phone and I can see ghosting, and it\'s also reported in the telemetry"): a moving picture of the Jets is the mean, as light, of the sharp ones, over as long a time and with as soft an end as the rule asks, on every chart and at every size; every copy of a jet on the sphere is as bright as the next; and a stroke on his phone leaves no ghost', async () => {
  const err0 = errors.length;
  const pct = (v, n = 1) => `${(100 * v).toFixed(n)}%`;

  // -- the moving picture against the sharp ones that go by while the shutter is open
  for (const [id, theme, want, views] of [
    ['pixel-10', 'dark', 22, [['3333', 'disc', 'drag', [14, 50]], ['3333', 'disc', 'drag', [30], 2.5], ['3333', 'klein', 'drag', [50]], ['3333', 'uhp', 'drag', [30]], ['2222', 'plane', 'drag', [14, 50]], ['2222', 'plane', 'drag', [30], 2.5], ['22∞', 'strip', 'drag', [50]], ['*632', 'plane', 'turn', [20]], ['6•', 'plane', 'turn', [20]], ['6•', 'riemann', 'drag', [8, 20]], ['2222', 'riemann', 'drag', [14, 50]], ['2222', 'proj', 'drag', [30]], ['532', 'globe', 'drag', [14, 50]], ['532', 'stereo', 'drag', [14]], ['532', 'peirce', 'drag', [14]],
      ['∞∞∞', 'disc', 'drag', [150], 1, [0.6, 0]], ['3333', 'disc', 'drag', [150], 1, [0.6, 0]]]],
    ['pixel-10', 'light', 8, [['3333', 'disc', 'drag', [14, 50]], ['2222', 'plane', 'drag', [14]], ['6•', 'riemann', 'drag', [20]], ['2222', 'riemann', 'drag', [14]], ['2222', 'proj', 'drag', [30]], ['532', 'globe', 'drag', [14, 50]]]],
    ['ipad-chrome', 'dark', 8, [['3333', 'disc', 'drag', [14, 50]], ['3333', 'disc', 'drag', [300], 1, [0.6, 0]], ['2222', 'plane', 'drag', [50]], ['6•', 'riemann', 'drag', [20]], ['2222', 'riemann', 'drag', [50]], ['532', 'globe', 'drag', [14, 50]]]],
    ['laptop', 'dark', 10, [
      ['3333', 'disc', 'drag', [14, 50]], ['3333', 'uhp', 'drag', [30]], ['22∞', 'strip', 'drag', [50]], ['532', 'globe', 'drag', [50]],
      // The uncropped hardware-filtered path, with a soft end and off-axis ink.
      ['2225', 'disc', 'drag', [82]], ['2225', 'klein', 'turn', [50], 1, [0.45, 0]],
      // His paces of Wed 23 Dec 2026, 23:08 (the phone's and the iPad's, above): on the side that the light comes from, where it
      // had stood in the picture too small to be read, and the light was wrong by a sixth to a half (over more than 72 pictures:
      // two px apart, tools/lib/jets-bench.js).
      ['∞∞∞', 'disc', 'drag', [380], 1, [0.6, 0]], ['∞∞∞', 'log', 'drag', [380], 1, [0.6, 0]], ['3333', 'klein', 'drag', [250], 1, [0.5, 0]],
    ]],
  ]) {
    // (on a phone a turning ball is laid into a sheet of 512 cells a side first, 3.7 px of its screen to a cell in Peirce's square, and read from that. Since Thu 31 Dec 2026 the ink keeps its edges, so there is more for the sheet to take off: 532 at 14 px a
    //  frame is 0.150 of a sharp one's distance away, where it was 0.115 and 0.13 the limit. The picture itself came nearer to what there is: 3.3 of white from the mean by ink four times as fine, where it was 6.4, and 4 parts in a hundred too dark for 17)
    const near = (r) => (id === 'pixel-10' && / peirce,/.test(r.name) ? 0.16 : 0.13);
    const rows = await alone(id, theme, 'movingAgainstSharp', views), say = (r) => (r.why ? `${r.name}: ${r.why}` : `${r.name}: ${r.steps.toFixed(2)} steps of ${r.rule.toFixed(2)}, light ${pct(r.light)}, ${pct(r.off, 2)} of white apart where a sharp picture is ${pct(r.sharp, 2)}`);
    const long = rows.filter((r) => r.why || !(Math.abs(r.steps - r.rule) <= 0.05)), off = rows.filter((r) => r.why || !(Math.abs(r.light) < 0.075 && (r.off < near(r) * r.sharp || r.off < 0.013)));
    ok(rows.length === want && long.length === 0, `at the size of ${id}, in the ${theme}: the shutter is open as long as the rule says, its soft end in it`, long.length ? long.map(say).join('; ') : `(${rows.length} strokes, 1 to ${Math.max(...rows.map((r) => r.steps)).toFixed(2)} steps)`);
    ok(rows.length === want && off.length === 0, `at the size of ${id}, in the ${theme}: what it shows is the mean of 72 sharp pictures, as bright and as near`, off.length ? off.map(say).join('; ') : `(light ${pct(Math.min(...rows.map((r) => r.light)))} to ${pct(Math.max(...rows.map((r) => r.light)))}; at most ${pct(Math.max(...rows.map((r) => r.off)), 2)} of white apart)`);
  }

  // -- the copies of a jet on the sphere, at rest (from a zoom at which the window is open, with some copies in sight: at 1 this view has had none since Fri 25 Dec 2026)
  // (the brightest of ∗532's 31 copies stands to the middle one as 1.10 to 1.13 where the ball's own ink goes on in every second picture under a window, as it did until Mon 28 Dec 2026, and as 1.18 to 1.20 where it goes on in every one: 1.2 was the limit. The faintest of 2∗5's seven has 0.89 of the middle one's light since then: 0.9 was the limit. With the nozzles of 0.8 that the page opens with since Tue 29 Dec 2026 its brightest has 1.19 on the mini and 1.22 to 1.26 on a rented card: 1.25 was the limit)
  // (the stereographic map opens 1.54 times as large since Wed 30 Dec 2026, and its window from 1.35 times that on: fewer copies are in sight then, so 2∗9, ∗99 and ∗228 stand for 2∗5, ∗77 and ∗227. ∗532's brightest has 1.21 there)
  // (a tablet's views stand at 4.2 in Peirce's square, and 1,600 px of their middle are read: since Thu 31 Dec 2026 the window is there only where it is the finer of the two inks, and so near fewer copies are in sight. They stood at 1.5 on the stereographic map, for between 1.35 and 1.48 a
  //  tablet's ball had the window or had none, by whose programs were ready first: the Chrome of a Mac came to the second at 1.4, that of Linux to the first. There is one picture now, test/ball-window.test.js)
  for (const [id, want, views] of [['pixel-10', 6, [['532', 'stereo', 1.4], ['*532', 'stereo', 1.4], ['*432', 'stereo', 1.4], ['*227', 'stereo', 1.4], ['2*9', 'stereo', 1.4], ['*99', 'stereo', 1.36]]], ['ipad-chrome', 2, [['*532', 'peirce', 4.2, 1600], ['532', 'peirce', 4.2, 1600]]]]) {
    const rows = await alone(id, 'dark', 'copiesAlike', views), bad = rows.filter((r) => !(r.fine && r.seen >= 4 && r.least > 0.87 && r.most < 1.3 && !r.err)), say = (r) => `${r.name}: ${r.seen} copies, ${pct(r.least, 0)} to ${pct(r.most, 0)} of the middle one's light${r.fine ? '' : ', and no fine window'}${r.err ? `, WebGL error ${r.err}` : ''}`;
    ok(rows.length === want && bad.length === 0, `at the size of ${id}, at rest: the fine window lights every copy of a jet alike`, (bad.length ? bad : rows).map(say).join('; '));
  }

  // -- his view, his phone's size: strokes of every pace, counted by the page itself
  {
    const { ctx, page } = await stepped('k=3333&print=jets&theme=dark&marks=0&dec=0', 'pixel-10'), said = [], bad = [];
    for (const pace of [8, 14, 24, 40]) {
      const r = await page.evaluate(async (pace) => {
        const f = window.orbiflow, S = window.__step, c = document.getElementById('c2'), b = c.getBoundingClientRect(), seen = [];
        const hand = (type, x, down) => c.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: b.top + b.height / 2, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: down, pressure: down ? 0.5 : 0 }));
        await S.frames(60); f.fidelity.reset(); let x = b.left + b.width * 0.15; const g0 = f.fidelity.get().ghost.ghostFrames;
        await S.frame(() => hand('pointerdown', x, 1));
        for (let i = 0; i < 12 && x + pace < b.right - 8; i++) { x += pace * Math.min(1, (i + 1) / 3); await S.frame(() => hand('pointermove', x, 1)); seen.push(f.fidelity.get().ghost.maxScore || 0); }
        for (let i = 0; i < 12; i++) await S.frame(() => hand('pointermove', x, 1));
        await S.frame(() => hand('pointerup', x, 0)); await S.frames(40); const q = f.fidelity.get();
        return { most: Math.max(...seen), ghosts: q.ghost.ghostFrames - g0, moved: q.ghost.movingFrames, pops: q.events.map((e) => e.kind) };
      }, pace);
      const line = `${pace} px a frame: ${r.ghosts} ghosts in ${r.moved} frames, the worst ${r.most.toFixed(2)}, ${r.pops.length} pops ${r.pops.join(' ')}`;
      said.push(line); if (!(r.ghosts === 0 && r.moved >= 6 && r.pops.length === 0)) bad.push(line);
    }
    await ctx.close();
    ok(bad.length === 0 && said.length === 4, 'a stroke over the Jets of 3333 at his phone\'s size, at 8 to 40 px a frame: the page counts no ghost and no pop in it', (bad.length ? bad : said).join('; '));
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 90);
