import { section, errors, ok } from '../harness.mjs';
import { GROUNDS, edgeRows } from '../helpers/edge-rows.mjs';
import { ringLight } from '../helpers/ring-light.mjs';
import { standAt } from '../helpers/stand-at.mjs';
import { stepped } from '../helpers/stepped.mjs';

// ---- his note of Tue 22 Dec 2026, 12:59, on his laptop. Three things made it, and each is asked for here:
//   the painter   a still picture is mixed as the screen keeps its values, a moving one was mixed as light, so whatever fades
//                 into the black ground was lighter as long as the picture moved: his rim by 9 of L*;
//   the walk      a radial view's copies ended at its rim and went out over the last of the way to it, a dark ring a tenth of
//                 the radius wide at o2; and a moving picture's ended sooner than a resting one's: the soft disc's ring grew
//                 by a third under a hand;
//   two painters  the band rested with the one and moved with the other where the marks are shown.
// The rings of the picture are read in every frame of one motion, from rest to rest (helpers/ring-light.mjs). Swept: the four
// radial views, the band and the disc; handles, cone points, mirrors, a cusp, funnels, a crosscap; a wheel, a pinch and Play;
// the marks shown and hidden; dark and light; his laptop's size, the iPad's and the phone's. And since Sun 27 Dec 2026 the
// prints that came to the radial views that day, the Clocks, the Scrolls, the Weave and Draw, each by a painter of its own.
const HIS = 'k=o2&p=aA0&c=2_0_1_o0&chart=log&print=quotient&v=0_-2.0117836928_0.4090209463_-2.5214606141&eye=3.127_0.084_1_-2.399';
section('his note of Tue 22 Dec 2026, 12:59, at o2 in the log-radial disc ("I\'m seeing pops happening when I scroll, so I think it switches between the regular view and the approximate view, and there\'s something about approximation that changes the intensity"): in the radial views, on the band and on the disc no ring of the picture gets lighter or darker in the frame in which a motion begins or ends', async () => {
  const err0 = errors.length, seams = [], said = [], sharp = [], n1 = (x) => x.toFixed(1), n2 = (x) => x.toFixed(2);
  const slide = 'slide', pinch = 'pinch', play = 'play';
  for (const [device, theme, views] of [
    ['laptop', 'dark', [
      [HIS, slide], [HIS, pinch], [HIS, play], ['k=*642&chart=soft&print=quotient&marks=0', slide], ['k=3333&chart=equi&print=chain&marks=1', slide], ['k=23i&chart=area&print=quotient&marks=1', slide],
      ['k=fff&chart=log&print=quotient&marks=1', slide], ['k=o×&chart=equi&print=drops&marks=1', slide], ['k=*642&chart=band&print=rings&marks=1', slide], ['k=*642&chart=band&print=ripples&marks=1', slide], ['k=3333&chart=disc&print=quotient&marks=1', slide],
      ['k=*642&chart=log&print=clocks&marks=1', slide], ['k=3333&chart=soft&print=scrolls&marks=1', slide], ['k=oooooo&chart=equi&print=clocks&marks=0', play], ['k=3333&chart=log&print=weave&marks=1', slide], ['k=*642&chart=area&print=draw&marks=0', slide],
    ]],
    ['laptop', 'light', [[HIS, slide], ['k=*642&chart=band&print=ripples&marks=1', slide], ['k=*642&chart=soft&print=scrolls&marks=1', slide]]],
    ['ipad-chrome', 'dark', [['k=*642&chart=soft&print=quotient&marks=1', slide]]],
    ['pixel-10', 'dark', [['k=o2&chart=log&print=quotient&marks=0', slide]]],
  ]) {
    const address = (hash) => `${hash}&dec=0&theme=${theme}`; let at = address(views[0][0]);
    const { ctx, page } = await stepped(at, device);
    // (a build that the card has not met yet makes its programs in the background, and the canvas painter draws until they are there:
    //  that is the page opening, and no motion's end)
    for (let i = 0; i < 200 && !(await page.evaluate(async () => { await window.__step.frames(2); await window.__step.breathe(); return window.orbiflow.disc.hasChainGL(); })); i++) await new Promise((r) => setTimeout(r, 50));
    await page.evaluate(() => window.__step.frames(20));
    await page.evaluate(ringLight);
    for (const [hash, hand] of views) {
      const to = address(hash); if (to !== at) { await standAt(page, to); at = to; } else await page.evaluate(() => window.__step.frames(60));
      const r = await page.evaluate(async (hand) => {
        const O = window.orbiflow, K = window.__rings;
        // (the Clocks turn by themselves, and Draw's wheels: they are held at one time, so that what changes is the picture's)
        O.setPrintPaused(/^(clocks|draw)$/.test(O.state().print));
        const seam = await K.seam(hand === 'play' ? (i) => { if (i === 0) O.goOn(true); if (i === 20) O.goOn(false); return i < 20; } : hand === 'pinch' ? (i) => { K.wheel(0, i < 5 ? -3 : 3, true); return i < 9; } : (i) => { K.wheel(1.8, 2.4); return i < 5; });
        const s = O.state(); return { ...seam, is: `${s.sig} ${s.chart} ${s.print}${s.marksOn ? ', marks' : ''}` };
      }, hand);
      // (on the band the last of the mirrors at its two edges are the folding painter's own while the picture moves: a ring of 5 parts in a hundred, 3 of L*)
      // (the scrolls' painter and Draw's lay the picture on a canvas of their own at rest, and into the pane's shutter as it moves: the path is the pane's canvas, and that blurred)
      const band = / band /.test(r.is), painters = new Set(r.paths.map((p) => p.replace(/-blur$/, ''))), worst = [r.on, r.off, r.turn].reduce((a, b) => (b.ring > a.ring ? b : a)), all = Math.max(Math.abs(r.on.all), Math.abs(r.off.all), Math.abs(r.turn.all));
      const line = `${r.is}, ${hand}${device === 'laptop' ? '' : ` at the size of ${device}`}${theme === 'light' ? ', light' : ''}: ${n1(worst.ring)} at ${n2(worst.at)} of the radius (a frame of the motion ${n1(r.usual)}), the whole ${n2(all)}, by ${r.paths.join(' and ')}`;
      said.push(line);
      if (!(r.blurred >= 4 && painters.size === 1 && worst.ring < r.usual + (band ? 3.5 : 1.2) && all < (band ? 0.45 : 0.12))) seams.push(line);
      if (r.sharp) sharp.push(line);
    }
    await ctx.close();
  }
  ok(seams.length === 0 && said.length === 21, 'the frame in which a motion begins and the one in which it ends change no ring of the picture by more than a frame of the motion does and 1.2 of CIELAB (at the band\'s edges 3.5), nor its whole light by 0.12 of L* (the band 0.45); and one painter draws all of it', seams.length ? seams.join('; ') : `(${said.join('; ')})`);
  ok(sharp.length === 0, 'and the marks go through the shutter with the print: none lies sharp on a picture that is blurred', sharp.join('; '));

  // -- the rim: as light as the rest at rest, and under a fast slide, on the side that comes in as well
  {
    const { ctx, page } = await stepped(`${HIS}&theme=dark&dec=0`, 'laptop'); await page.evaluate(ringLight);
    const g = await page.evaluate(async () => {
      const K = window.__rings, S = window.__step, D = window.orbiflow.disc, was = D.draw; let last = null; D.draw = function (o) { last = o; return was.call(this, o); };
      const rest = K.read(), out = { rest: { rim: rest.rings[19][0], in: rest.rings.slice(10, 18).reduce((s, x) => s + x[0], 0) / 8 }, fast: [] };
      for (const pace of [12, 60]) {
        for (let i = 0; i < 14; i++) await S.frame(() => K.wheel(0, pace));
        const a = K.read(), blur = K.told().blur; was.call(D, { ...last, motion: null }); const b = K.read();   // (the same place, painted as a resting picture)
        out.fast.push({ pace, blur, moving: a.rings[19][0], still: b.rings[19][0] }); await S.frames(60);
      }
      return out;
    });
    await ctx.close();
    ok(Math.abs(g.rest.rim - g.rest.in) < 3, 'his view at rest: the last twentieth of the radius is as light as the picture inside it (it was 20 of 45)', `(L* ${n1(g.rest.rim)} at the rim, ${n1(g.rest.in)} inside)`);
    ok(g.fast.every((x) => x.blur && Math.abs(x.moving - x.still) < 2), 'and at 12 and 60 px a frame the rim is as light as the same place at rest', `(${g.fast.map((x) => `${x.pace} px: ${n1(x.moving)} moving, ${n1(x.still)} at rest`).join('; ')})`);
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 40);

// ---- the edge of the band's picture and of the half-plane's, where a print laid by tiles has more pieces than an eye tells apart. His note of Wed 23 Dec 2026,
// 17:42, of 642 on the band: "it's not meeting the 60 fps. It's jumpy." A list cut shorter as the picture moves would have mended that, and shown: a
// strip of 6 to 11 px at the top and the foot would have lost its pieces under the hand and got them back as it let go. So the list is short and one, at rest and
// in motion (src/stars-kept.js), and here the outermost rows are read in every frame of a slow stroke and of a flick (helpers/edge-rows.mjs).
section('his note of Wed 23 Dec 2026, 17:42, on the iPad ("I\'m scrolling down in the band view for 642, and it\'s not meeting the 60 fps. It\'s jumpy"): at the edge of the band and of the half-plane no row of pixels of the Quotient changes its light in the frame in which a stroke begins or ends, and no ground of the page shows, to the corners', async () => {
  const err0 = errors.length, seams = [], bare = [], said = [], n1 = (x) => x.toFixed(1);
  const SLOW = Array(14).fill(1.5), FLICK = [6, 14, 22, 28, 28, 24, 16];
  for (const [device, theme, sigs] of [['ipad-chrome', 'dark', ['642', '237', '*642', '3333', 'oo', '23i']], ['ipad-chrome', 'light', ['642', '3333', '23i']], ['pixel-10', 'dark', ['642']]]) for (const chart of ['band', 'uhp']) {
    const address = (sig) => `k=${sig}&chart=${chart}&print=quotient&marks=0&dec=0&theme=${theme}`, { ctx, page } = await stepped(address(sigs[0]), device);
    await page.evaluate(edgeRows, GROUNDS);
    for (const sig of sigs) {
      if (sig !== sigs[0]) await standAt(page, address(sig));
      for (const [name, paces] of [['slowly', SLOW], ['a flick', FLICK]]) {
        const r = await page.evaluate((p) => window.__edge.way(p), paces), line = `${sig} ${chart}, ${name}${device === 'pixel-10' ? ', on the phone' : ''}${theme === 'light' ? ', light' : ''}: ${n1(Math.max(r.begins.most, r.ends.most))} (a frame of the motion ${n1(r.usual)}), ground ${(100 * r.corner).toFixed(1)} %`;
        said.push(line);
        if (!(r.paths.length === 1 && r.blurred > (name === 'slowly' ? -1 : 3) && Math.max(r.begins.most, r.ends.most, r.still) < r.usual + 2)) seams.push(line);
        if (!(r.bare < 0.002 && r.corner < 0.01)) bare.push(line);
      }
    }
    await ctx.close();
  }
  ok(!seams.length && said.length === 40, 'the 24 outermost rows of pixels, on six surfaces, two charts, by night and by day, at the size of the iPad and of the phone: none changes by more in the frame in which the exposure begins or ends, or while the picture stands, than in a frame of the motion and 2 of CIELAB', seams.length ? seams.join('; ') : `(${said.join('; ')})`);
  ok(!bare.length, 'and in no frame is there ground of the page in the outer 8 px, nor in the last 60 px of either end (a hundredth there)', bare.join('; '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 40);

// ---- the rim of the round charts by day, where the Quotient of 237, 642 and their like is laid by the star. The first writing of that night laid a star with all its lines
// wherever one tile of it showed: on the white ground the rim of 237's disc was a string of dark dots, 6 of L* darker than its tiles had made it, and the soft view had
// dark tufts all round. Here the same view is painted twice by one painter, from the page's own list and from its tiles one by one, and the outermost rings are held
// beside each other. (test/stars-kept.test.js asks the same of the lines alone, on more surfaces and after a hand's way.)
section('his note of Wed 23 Dec 2026, 17:42, at 642 on the band ("it\'s not meeting the 60 fps. It\'s jumpy"), and what mended it in the round charts: by day the rim of the Quotient is as light by the short list as it is with its tiles laid one by one', async () => {
  const err0 = errors.length, bad = [], said = [], n1 = (x) => x.toFixed(1);
  const views = [['237', 'disc', 'stars'], ['642', 'disc', 'stars'], ['*433', 'disc', 'stars'], ['238', 'klein', 'stars'], ['642', 'soft', 'tiles'], ['2223', 'disc', 'tiles']], address = ([sig, chart]) => `k=${sig}&chart=${chart}&print=quotient&marks=0&dec=0&theme=light`;
  const { ctx, page } = await stepped(address(views[0]), 'ipad-chrome');
  await page.evaluate(ringLight);
  for (const v of views) {
    if (v !== views[0]) await standAt(page, address(v));
    const r = await page.evaluate(async () => {
      const O = window.orbiflow, D = O.disc, K = window.__rings, S = window.__step, was = D.draw; let last = null;
      D.draw = function (o) { last = o; return was.call(this, o); };
      for (let i = 0; i < 6; i++) await S.frame(() => K.wheel(1.8, 2.4));
      await S.frames(60); await S.made();
      const now = K.read(40), list = last.scene.tiles, copies = list.n ?? list.length, by = list.stars ? 'stars' : 'tiles', all = O.scene().tiles;
      was.call(D, { ...last, scene: { ...last.scene, tiles: all } });
      const one = K.read(40); D.draw = was;
      let ring = 0, at = 0; for (let i = 1; i < 40; i++) { const d = Math.hypot(...now.rings[i].map((c, k) => c - one.rings[i][k])); if (d > ring) { ring = d; at = (i + 0.5) / 40; } }
      return { ring, at, copies, by, tiles: all.length, rim: now.rings[39][0] };
    });
    const line = `${v[0]} ${v[1]}: ${n1(r.ring)} at ${r.at.toFixed(2)} of the radius (${r.copies} ${r.by} and ${r.tiles} tiles, L* ${n1(r.rim)} at the rim)`;
    said.push(line);
    if (!(r.ring < 2 && r.by === v[2])) bad.push(line);
  }
  await ctx.close();
  ok(!bad.length && said.length === views.length, 'no ring of the picture, a fortieth of the radius wide, is of another colour by 2 in CIELAB, where 2 is just seen; and the stars serve where the tiles are many', bad.length ? bad.join('; ') : `(${said.join('; ')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 20);
