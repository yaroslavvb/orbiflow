import { section, errors, ok } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';
import { jetsAlone } from '../helpers/jets-alone.mjs';

// ---- his note of Mon 14 Dec 2026, 09:36, at the iPad, of the Jets of ∗× on Riemann's sphere. A frame that moved there was
// exposed in one pass: every moment of every pixel went through the whole chart (the sphere, the plane, the fold into the
// piece, the dye and its ink), 27 to 72 times a pixel on the tablet, and his view had sent 143 skips in ten episodes. A hand on
// that chart turns the sphere and leaves the plane where it is. Such a frame is now painted once, sharp, as the screen shows
// the sphere (a sheet: src/riemann-sheet.js), and its moments are read from the sheet along the turn, one lookup each; a long
// exposure is laid in two passes, short exposures of the sheet and then those a stride apart, so that a fast stroke has
// more moments for a third of the reads. The engine by itself is asked what the moving picture is against the sharp ones,
// with the sheet and with the one pass (tools/lib/jets-bench.js), on wallpapers and rosettes (a frieze has no sphere), in the
// middle of the sphere, at its rim and at the screen's side, at his sizes; the page is asked what it counts in his view.
section('his note of Mon 14 Dec 2026, 09:36, from the iPad ("the scrolling is quite slow. I\'m looking at, Star X on my iPad, and there\'s scrolling and ghosting"): while Riemann\'s sphere of a flat pattern turns and the plane under it stands, the Jets\' exposure is read from one sharp sheet of the sphere, a long one in two passes, as long and as soft as the rule asks, and is as near the mean of the sharp pictures as the one pass, to half a step of the display, or nearer, in the middle, at the rim and at the screen\'s side, on wallpapers and rosettes at every size, a fast turn for fewer reads than the one pass has folds; a turn wider than the sheet reaches is the one pass\'s; and in his view the page counts no pop and no more ghosts than under the one pass', async () => {
  const err0 = errors.length, pct = (v, n = 2) => `${(100 * v).toFixed(n)}%`;
  const VIEWS = [['*x', 'riemann', 'drag', [4, 14, 36, 80]], ['2222', 'riemann', 'drag', [14, 50]], ['*632', 'riemann', 'drag', [36]], ['6•', 'riemann', 'drag', [14, 80]], ['*5•', 'riemann', 'drag', [36]],
    // (the rim on the side the picture comes from and on the side it goes to, and the screen's side where the sphere is larger than the screen)
    ['*x', 'riemann', 'drag', [36, 80], 1, [0.8, 0]], ['*x', 'riemann', 'drag', [36], 1, [-0.8, 0]], ['*x', 'riemann', 'drag', [80], 1.5, [0.6, 0]]];
  const N = VIEWS.reduce((n, v) => n + v[3].length, 0);
  const say = (r) => (r.why ? `${r.name}: ${r.why}` : `${r.name}: ${r.sheet ? (r.sheet / 1e6).toFixed(2) + ' M texels of a sheet' : 'no sheet'}, ${r.moments} moments${r.plan ? ' (' + r.plan + ')' : ''} for ${r.reads} reads, ${r.steps.toFixed(2)} steps of ${r.rule.toFixed(2)}, light ${pct(r.light, 1)}, ${pct(r.off)} of white from the mean`);

  // -- the moving picture against the sharp ones that go by while the shutter is open, the sheet and the one pass
  for (const [id, theme] of [['ipad-chrome', 'dark'], ['ipad-chrome', 'light'], ['pixel-10', 'dark'], ['pixel-10', 'light'], ['laptop', 'dark'], ['laptop', 'light']]) {
    // (both ways on one fluid, against the same sharp pictures: a fluid for each would set the fluids' difference beside the ways')
    const S = await jetsAlone(id, theme, 'movingAgainstSharp', VIEWS, { 'fluid.riemannSheet': true }, { 'fluid.riemannSheet': false });
    const O = S.map((s) => s.beside || null);
    const off = S.filter((r) => r.why || !(r.sheet > 0) || !(Math.abs(r.steps - r.rule) <= 0.05) || !(Math.abs(r.light) < 0.075 && (r.off < 0.13 * r.sharp || r.off < 0.013)));
    ok(S.length === N && off.length === 0, `at the size of ${id}, in the ${theme}: a turn is read from the sheet, with the shutter open as long as the rule says, and shows the mean of 72 sharp pictures, as bright and as near`,
      off.length ? off.map(say).join('; ') : `(${S.length} turns of 4 to 80 px a frame on 5 surfaces, 4 of them at the rim or the screen's side: light ${pct(Math.min(...S.map((r) => r.light)), 1)} to ${pct(Math.max(...S.map((r) => r.light)), 1)}, at most ${pct(Math.max(...S.map((r) => r.off)))} of white apart)`);
    // (at the sphere's rim a moment read from the sheet has the fineness of the place it is read from, where the one pass
    //  folds it with the pixel's own: in the light that leaves the sheet up to 0.12 % of white farther from the mean, at
    //  80 px a frame at 0.8 of the radius. The bound is half a step of an eight-bit display. Since Sun 27 Dec 2026 the one pass
    //  tells every place of the ball exactly, ball-near.js, and is nearer than it was: 0.18 % there for 0.34. The sheet shows what
    //  it did, 0.48 %. From that day on the edge of the ball has the average of its light at rest under a zoom's window too, which
    //  this bench has open at a zoom of 1, and the sheet holds that as the spot stood in the middle of the exposure, where the one
    //  pass asks it for each of its moments: by day 0.57 % at the iPad's size, 0.55 at the phone's, 0.88 for the one pass's 0.65 at
    //  the laptop's. A quarter of a percent of white, or six tenths in all, is near enough in a picture that goes so fast)
    const HALF_STEP = theme === 'light' ? 0.0025 : 0.5 / 255, NEAR = theme === 'light' ? 0.006 : 0.005;
    const pairs = S.map((s, i) => [s, O[i]]), worse = pairs.filter(([s, o]) => !o || o.why || s.why || o.sheet > 0 || !(Math.abs(o.steps - s.steps) <= 0.05) || !(s.off <= Math.max(o.off + HALF_STEP, NEAR)) || !(s.moments >= o.moments));
    const fast = pairs.filter(([s]) => / (80|50) px$/.test(s.name));
    ok(O.length === N && worse.length === 0, `at the size of ${id}, in the ${theme}: it is as near that mean as the one pass, to ${theme === 'light' ? 'a quarter of a percent of white' : 'half a step of the display'}, or nearer, with as many moments or more`,
      worse.length ? worse.map(([s, o]) => `${s.name}: the sheet ${s.why || pct(s.off) + ' with ' + s.moments}, the one pass ${!o ? 'nothing' : o.why || pct(o.off) + ' with ' + o.moments + (o.sheet ? ' (and a sheet)' : '')}`).join('; ')
        : `(the fastest turns: ${fast.map(([s, o]) => `${s.name.replace(' riemann, drag', ',')} ${pct(s.off)} with ${s.moments} for ${pct(o.off)} with ${o.moments}`).join('; ')})`);
    // (a fold into the piece costs the card twice a read: the fast turns, which the one pass folds 24 times a pixel and
    //  more, are laid in two passes, more moments than those folds for three quarters as many reads as moments or fewer,
    //  and for fewer reads than folds. A phone's one pass is held to 28 folds, further apart: there the two passes may
    //  read as many as twice those folds, which costs the card no more, for four times the moments)
    const held = Math.max(0, ...O.map((o) => (o && o.moments) || 0)) <= 28;
    const long = pairs.filter(([, o]) => o && o.moments >= 24), dear = long.filter(([s, o]) => !(s.passes === 2 && s.moments > o.moments && s.reads <= 0.75 * s.moments && (held ? s.reads <= 2 * o.moments : s.reads < o.moments)));
    ok(long.length >= 6 && dear.length === 0, `at the size of ${id}, in the ${theme}: a turn the one pass folds 24 times a pixel and more is laid in two passes, more moments for ${held ? 'no more than twice as many reads as the one pass, held to a phone\'s 28, has folds' : 'fewer reads than the one pass has folds'}`,
      dear.length ? dear.map(([s, o]) => `${s.name}: ${s.passes} passes, ${s.reads} reads for ${s.moments} moments; the one pass ${o.moments} folds`).join('; ')
        : `(${long.length} turns: ${long.map(([s, o]) => `${s.reads} reads (${s.plan}: ${s.moments} moments) for ${o.moments} folds`).join('; ')})`);
  }

  // -- a turn wider than the sheet reaches
  {
    const rows = await jetsAlone('laptop', 'dark', 'movingAgainstSharp', [['*x', 'riemann', 'drag', [300]]], { 'fluid.riemannSheet': true }), r = rows[0];
    ok(rows.length === 1 && !(r.sheet > 0) && r.moments > 1 && !/WebGL/.test(r.why || ''), 'a turn of three quarters of a radian in one frame, more than the sheet reaches, is drawn in the one pass', r ? say(r) : 'no row');
  }

  // -- his view, at the iPad's size: strokes of every pace, counted by the page itself, under the sheet and under the one pass
  const counted = {}, PACES = [9, 30, 60, 100];
  for (const [opt, which] of [['', 'sheet'], ['&opt=fluid.riemannSheet:0', 'one']]) {
    const { ctx, page } = await stepped('k=*x&e=2&chart=riemann&print=jets&tc=c2.1.0_t2.1.0&v=-2.7009853_-4.0635364_0&ball=-0.4630974_0.745521_0.3902657_0.2782661&z=1.506&eye=1.82_-0.106_0.91_-0.145&theme=dark&marks=0' + opt, 'ipad-chrome'), rows = [];
    for (const pace of PACES) {
      const r = await page.evaluate(async (pace) => {
        const f = window.orbiflow, S = window.__step, c = document.getElementById('c2'), b = c.getBoundingClientRect(), sheets = [], moments = [], passes = [];
        const hand = (type, x, down) => c.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: b.top + b.height * 0.45, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: down, pressure: down ? 0.5 : 0 }));
        await S.frames(60); f.fidelity.reset(); let x = b.left + b.width * 0.2; const g0 = f.fidelity.get().ghost.ghostFrames;
        await S.frame(() => hand('pointerdown', x, 1));
        for (let i = 0; i < 12 && x + pace < b.right - 8; i++) { x += pace * Math.min(1, (i + 1) / 3); await S.frame(() => hand('pointermove', x, 1)); const t = f.fluid().flowTaps; sheets.push(t ? t.sheet || 0 : -1); moments.push(t ? t.total || 0 : 0); passes.push(t ? t.passes || 0 : 0); }
        for (let i = 0; i < 12; i++) await S.frame(() => hand('pointermove', x, 1));
        await S.frame(() => hand('pointerup', x, 0)); await S.frames(40); const q = f.fidelity.get();
        return { sheets, moments, passes, ghosts: q.ghost.ghostFrames - g0, moved: q.ghost.movingFrames, most: q.ghost.maxScore || 0, pops: q.events.map((e) => e.kind), chart: f.state().chart };
      }, pace);
      rows.push({ pace, ...r, line: `${pace} px a frame: ${r.sheets.filter((s) => s > 0).length} of ${r.sheets.length} moving frames from a sheet; moments ${r.moments.join(' ')}; passes ${r.passes.join(' ')}; ${r.ghosts} ghosts in ${r.moved} frames, the worst ${r.most.toFixed(2)}, ${r.pops.length} pops ${r.pops.join(' ')}` });
    }
    await ctx.close();
    counted[which] = rows;
  }
  {
    const S = counted.sheet, O = counted.one, lines = (rows) => rows.map((r) => r.line).join(' | ');
    // (the first two moving frames of a stroke may come before the page has a pose to turn from, and the very first of a
    //  slow one is not exposed at all: -1 in the list)
    const drawn = S.length === PACES.length && S.every((r) => r.chart === 'riemann' && r.moved >= 6 && r.sheets.slice(2).length >= 4 && r.sheets.slice(2).every((s) => s > 0));
    const plain = O.length === PACES.length && O.every((r) => r.chart === 'riemann' && r.moved >= 6 && r.sheets.every((s) => s <= 0) && r.moments.slice(2).every((m) => m > 0));
    ok(drawn && plain, 'his view of ∗× on Riemann\'s sphere at the iPad\'s size, strokes of 9 to 100 px a frame: every moving frame is drawn from the sheet, and by the one pass where its flag asks for that', `the sheet: ${lines(S)} || the one pass: ${lines(O)}`);
    ok(drawn && S.slice(1).every((r) => r.passes.slice(2).some((p) => p === 2)), 'in his view the strokes of 30 px a frame and more are laid in two passes', lines(S));
    const more = S.filter((r, i) => !(r.pops.length === 0 && O[i] && r.ghosts <= O[i].ghosts));
    ok(S.length === PACES.length && more.length === 0, 'in his view the page counts no pop under the sheet, and no more ghosts than under the one pass',
      more.length ? more.map((r) => r.line).join(' | ') : S.map((r, i) => `${r.pace} px a frame: ${r.ghosts} ghosts (the worst ${r.most.toFixed(2)}) for the one pass's ${O[i].ghosts} (${O[i].most.toFixed(2)})`).join('; '));
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 200);
