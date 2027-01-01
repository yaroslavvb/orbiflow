import { section, errors, ok } from '../harness.mjs';
import { jetsAlone } from '../helpers/jets-alone.mjs';
import { stepped } from '../helpers/stepped.mjs';

// A pure zoom has no turn for the shutter to follow. Both paths see the same
// frozen ink. The sharp reference changes only the radius, at a constant log rate.
section('Riemann Jets zoom follows the mean of sharp frames in both directions', async () => {
  const err0 = errors.length;
  for (const [id, views] of [
    ['laptop', [
      ['442', 'riemann', 'zoom', [15, -15], 1.823],
      ['442', 'riemann', 'zoom', [20, -20], 1.823, [0.35, 0]],
      ['442', 'riemann', 'zoom', [15, -15], 1.823, null, 0, [0.28, -0.22]],
      ['2222', 'riemann', 'zoom', [10, -10], 3, [-0.35, 0]],
    ]],
    ['pixel-10', [
      ['6•', 'riemann', 'zoom', [15, -15], 1],
    ]],
  ]) {
    // Reversing the zoom between the reference and the direct pass can
    // rebuild the fine simulation window. Use one frozen field per direction.
    const runs = views.flatMap(([sig, chart, way, rates, ...rest]) =>
      rates.map(rate => [sig, chart, way, [rate], ...rest]));
    const rows = await jetsAlone(id, 'dark', 'movingAgainstSharp', runs,
      { 'fluid.fastShutter': true, 'fluid.riemannSheet': true }, { 'fluid.riemannSheet': false });
    const count = views.reduce((n, view) => n + view[3].length, 0);
    const pct = (x) => (100 * x).toFixed(2) + '%';
    const describe = (r) => !r ? 'missing' : `${r.sheet ? 'sheet' : 'direct'} ${r.moments} moments over ${r.steps.toFixed(2)} steps, light ${pct(r.light)}, error ${pct(r.off)}`;
    const say = (r) => r.why ? `${r.name} ${r.why}` :
      `${r.name} ${r.steps.toFixed(2)} of ${r.rule.toFixed(2)} steps, ${describe(r)}, sheet disabled ${describe(r.beside)}, sharp error ${pct(r.sharp)}`;
    // Apply the same light and RMS bounds as the chart sweep. A sharp frame
    // must also lose to the shutter even in a dim patch with little motion.
    const near = (r, sharp) => r && r.moments > 1 && Math.abs(r.light) < 0.075
      && r.off < 0.5 * sharp && (r.off < 0.13 * sharp || r.off < 0.013);
    const bad = rows.filter(r => r.why || !near(r, r.sharp) || !near(r.beside, r.sharp)
      || Math.abs(r.steps - r.rule) > 0.05 || Math.abs(r.beside.steps - r.rule) > 0.05);
    ok(rows.length === count && !bad.length,
      `at ${id} size the Jets follow 72 sharp frames through a zoom, with and without the sheet enabled`,
      rows.map(say).join(' | '));
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 35);

// Exercise the input and loop as well as the renderer. The camera can
// change radius here without either an in-plane pan or a sphere turn.
section('Riemann pinch exposes the moving radius on 442 Jets', async () => {
  for (const [label, offset] of [['view centre', null], ['canvas centre', 'box'], ['off centre', [0.15, -0.10]]]) {
    const { page, ctx } = await stepped('k=442&chart=riemann&print=jets&ball=0.9585849_0.2845909_-0.0013655_0.0110099&z=1.823', 'laptop');
    try {
      const r = await page.evaluate(async (offset) => {
        const f = window.orbiflow, S = window.__step, c = document.getElementById('c2'), b = c.getBoundingClientRect();
        await S.frames(45);
        const pv = f.paintView();
        const x = offset === 'box' ? b.left + b.width / 2 : Array.isArray(offset) ? b.left + pv.cx + offset[0] * b.width : b.left + pv.cx;
        const y = offset === 'box' ? b.top + b.height / 2 : Array.isArray(offset) ? b.top + pv.cy + offset[1] * b.height : b.top + pv.cy;
        f.fidelity.reset();
        let moving = 0, covered = 0, sheet = 0, up = 0, down = 0;
        for (const dir of [-1, 1]) {
          for (let i = 0; i < 15; i++) {
            const prev = f.state().zoom;
            await S.frame(() => c.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true,
              ctrlKey: true, deltaY: dir * 24, deltaMode: 0, clientX: x, clientY: y })));
            const delta = Math.log(f.state().zoom / prev);
            if (Math.abs(delta) < 0.005) continue;
            if (delta > 0) up++; else down++;
            moving++;
            const taps = f.fluid().flowTaps;
            if (taps?.total > 1) covered++;
            if (taps?.sheet > 0) sheet++;
          }
        }
        const g = f.fidelity.get().ghost;
        return { moving, covered, sheet, up, down, ghosts: g.ghostFrames, measured: g.movingFrames, coverage: g.shutterCoveredPct };
      }, offset);
      ok(r.up >= 4 && r.down >= 4 && r.covered === r.moving && r.sheet > 0 && r.ghosts < r.moving / 2 && r.coverage > 90,
        `both directions of a trackpad pinch use the shutter on 442 Riemann (${label})`, JSON.stringify(r));
    } finally { await ctx.close(); }
  }
});

// Two fingers do both at once: the place between them goes on, so they turn the ball in every step in which they make it larger. Until Thu 31 Dec 2026
// each picture of theirs was folded into the piece anew at every one of its moments (up to 28 on a phone, 72 on a desk), where one finger's and a wheel's
// were read from one sharp sheet; in the telemetry of 24 to 30 Dec his phone lost seven pictures a second there while both were on the glass. The checks
// above and those of pinch-soft-end.mjs had not seen it: they pinch with a wheel, or ask how long a picture is exposed and not by which way.
section('two fingers whose middle goes on, over the Jets on Riemann\'s sphere and on the inverted plane (found in the telemetry of 24 to 30 Dec 2026): a picture in which the ball turns and grows at once is read from one sharp sheet and not folded anew at each moment, and is the mean of the sharp ones along its way', async () => {
  const err0 = errors.length, pct = (x) => (100 * x).toFixed(2) + '%';
  // (the seventh item: how far the ball turns in each step, in the picture's radii: 7, 15, 16 and 28 px)
  for (const [id, views] of [
    ['pixel-10', [['442', 'riemann', 'zoom', [8, -8], 1.75, null, 0.046], ['∗442', 'inverted', 'zoom', [10, -10], 1.75, null, -0.02], ['5•', 'riemann', 'zoom', [8, -8], 1.2, null, 0.118, [0.25, -0.2]]]],
    ['laptop', [['3*3', 'riemann', 'zoom', [6, -6], 1.823, [0.35, 0], 0.02], ['2222', 'inverted', 'zoom', [12, -12], 1, null, 0.07, [0.28, -0.22]]]],
  ]) {
    const runs = views.flatMap(([sig, chart, way, rates, ...rest]) => rates.map((rate) => [sig, chart, way, [rate], ...rest]));
    const rows = await jetsAlone(id, 'dark', 'movingAgainstSharp', runs, { 'fluid.fastShutter': true, 'fluid.riemannSheet': true }, { 'fluid.riemannSheet': false });
    const say = (r) => (r.why ? `${r.name} ${r.why}` : `${r.name}: ${r.sheet ? 'the sheet' : 'NO SHEET'}, ${r.moments} moments for ${r.reads} reads over ${r.steps.toFixed(2)} of ${r.rule.toFixed(2)} steps, light ${pct(r.light)}, off by ${pct(r.off)}; the one pass ${r.beside ? `${r.beside.moments} folds, ${pct(r.beside.off)}` : 'missing'}; a sharp picture ${pct(r.sharp)}`);
    // (the bounds of a zoom alone, above)
    const near = (r) => !r.why && r.sheet > 0 && r.beside && !(r.beside.sheet > 0) && r.moments > 1 && Math.abs(r.light) < 0.075 && r.off < 0.5 * r.sharp && (r.off < 0.13 * r.sharp || r.off < 0.013) && Math.abs(r.steps - r.rule) <= 0.05;
    ok(rows.length === runs.length && rows.every(near), `at ${id} size a step that turns the ball and makes it larger is read from the sheet, as long as the rule asks and as near the mean of 72 sharp pictures as a zoom alone`, rows.map(say).join(' | '));
    // (a zoom's bounds are wide: with a little of both at every step, and not grown whole and then turned whole as the one pass has it, a picture was three times as far off as that one's and still inside of them)
    ok(rows.length === runs.length && rows.every((r) => r.beside && r.off <= 2 * r.beside.off + 0.0005), `at ${id} size it is no more than twice as far from that mean as the one pass, which folds every moment by itself`, rows.map((r) => `${r.name} ${pct(r.off)} for ${r.beside ? pct(r.beside.off) : 'nothing'}`).join(' | '));
  }
  // -- on the page, under two fingers: which way each of their pictures goes
  for (const id of ['pixel-10', 'ipad-chrome', 'laptop']) {
    const rows = [];
    for (const [sig, chart] of [['*442', 'inverted'], ['442', 'riemann']]) {
      const { page, ctx } = await stepped(`k=${encodeURIComponent(sig)}&chart=${chart}&print=jets&z=1.75`, id);
      try {
        const hands = await page.evaluate(async () => {
          const f = window.orbiflow, S = window.__step, c = document.getElementById('c2'), b = c.getBoundingClientRect(), out = {};
          const send = (type, id, [x, y]) => c.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 7, bubbles: true, cancelable: true, clientX: b.left + b.width / 2 + x, clientY: b.top + b.height / 2 + y, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
          // (n pictures: apart from a to b, the middle going (dx, dy) px and the line between them turning by `spin` a picture)
          const two = async ({ a, to, n, dx, dy, spin = 0 }) => {
            const at = (k) => { const w = a * (to / a) ** (k / n), th = 0.3 + spin * k, x = dx * (k - n / 2), y = dy * (k - n / 2); return [[x - w * Math.cos(th), y - w * Math.sin(th)], [x + w * Math.cos(th), y + w * Math.sin(th)]]; }, ways = [];
            await S.frame(() => at(0).forEach((p, i) => send('pointerdown', 7 + i, p)));
            for (let k = 1; k <= n; k++) { await S.frame(() => at(k).forEach((p, i) => send('pointermove', 7 + i, p))); const t = f.fluid().flowTaps; ways.push(!t ? '.' : t.sheet > 0 ? 's' : '1'); }
            await S.frame(() => at(n).forEach((p, i) => send('pointerup', 7 + i, p))); await S.frames(50);
            return ways.join('');
          };
          await two({ a: 60, to: 64, n: 4, dx: 1, dy: 0 }); await S.frames(60); await S.made(); await S.frames(20); f.fidelity.reset();
          out['slow, 2 px a picture'] = await two({ a: 40, to: 110, n: 40, dx: 1.8, dy: 0.9 });
          out['together, with a twist'] = await two({ a: 120, to: 45, n: 24, dx: -1.5, dy: 1, spin: 0.02 });
          out['quick, 9 % and 6 px'] = await two({ a: 24, to: 130, n: 20, dx: 6, dy: -2 });
          const q = f.fidelity.get(); return { out, pops: q.events.filter((e) => /pop/.test(e.kind || '')).length, kinds: q.events.map((e) => e.kind), ghosts: q.ghost.ghostFrames, moving: q.ghost.movingFrames };
        });
        rows.push({ name: `${sig} ${chart}`, ...hands });
      } finally { await ctx.close(); }
    }
    const say = (r) => `${r.name}: ${Object.entries(r.out).map(([k, w]) => `${k} ${w}`).join(', ')}; ${r.ghosts} ghosts in ${r.moving} moving pictures; ${r.kinds.join(' ') || 'no pop'}`;
    ok(rows.length === 2 && rows.every((r) => Object.values(r.out).length === 3 && Object.values(r.out).every((w) => w.length >= 20 && !/[1.]/.test(w.slice(2)))), `at ${id} size every picture of two fingers from the third on is read from the sheet, slow and quick, with a twist and without, on both maps`, rows.map(say).join(' | '));
    ok(rows.every((r) => r.moving > 60 && r.ghosts <= 4), `at ${id} size the page counts no more than 4 of them as ghosts`, rows.map(say).join(' | '));
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);
