import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';

// Two small notes of his, Wed 16 Dec 2026.
//   14:23: "in the Time and Color menu: when I click "Clear," it should also untick the "Any permutation" box to give
//     me the default cycle selector." The class: every surface whose colouring takes a permutation, with the box
//     ticked and nothing else chosen (where Clear used to be gray), and with a permutation chosen.
//   13:58: "the dollar cost in the OrbiFlo[w] bar, like the $2, should be less prominent. Maybe make it slightly
//     different color and slightly less apparent. Maybe reduce the brightness a bit." The class: both themes, each of
//     his screens' kinds.
section('his notes of Wed 16 Dec 2026, 14:23 and 13:58: Clear unticks "Any permutation", and the cost in the bar is quiet', async () => {
  const err0 = errors.length;
  const desk = contextOf(pickDevices('laptop')[0]);
  const card = (P) => P.evaluate(() => {
    const g = document.getElementById('tc-generic'), clear = document.querySelector('#tc-pop .tc-key[data-act="none"]');
    return {
      box: !!g, ticked: !!g && g.checked, boxOff: !!g && g.disabled, clearOff: !clear || clear.disabled,
      perms: document.querySelectorAll('#tc-pop .tc-pchip').length, cycles: document.querySelectorAll('#tc-pop .tc-gen .tc-chip').length,
      text: window.orbiflow.tc().text,
    };
  });
  let swept = 0;
  for (const sig of ['*642', '2222', '23*', 'o22', '*532', '3333', '22x', '*2223']) {
    const { ctx, page: P } = await openBare(desk, 'k=' + sig + '&print=jets');
    await rest(P).catch(() => {});
    await P.click('#print-tc');
    await P.waitForSelector('#tc-pop .tc-gen');
    await P.click('#tc-tab-color');
    await waitFrames(P, 2);
    const a = await card(P);
    if (!a.box || a.boxOff) { ok(true, sig + ': no "Any permutation" box to tick here', JSON.stringify(a)); await ctx.close(); continue; }
    // the box ticked and nothing chosen: Clear answers
    await P.click('#tc-generic');
    await waitFrames(P, 2);
    const b = await card(P);
    await P.click('#tc-pop .tc-key[data-act="none"]').catch(() => {});
    await waitFrames(P, 2);
    const c = await card(P);
    // the box ticked and a permutation chosen: Clear puts both down
    await P.click('#tc-generic');
    await waitFrames(P, 2);
    const chip = P.locator('#tc-pop .tc-gen[data-gen="0"] .tc-pchip:not([aria-checked="true"]):not([disabled])').first();
    if (await chip.count()) await chip.click();
    await waitFrames(P, 2);
    const d = await card(P);
    await P.click('#tc-pop .tc-key[data-act="none"]').catch(() => {});
    await waitFrames(P, 2);
    const e = await card(P);
    swept++;
    ok(!a.ticked && a.cycles > 0 && a.perms === 0 && b.ticked && b.perms > 0 && !b.clearOff && !c.ticked && c.perms === 0 && c.cycles === a.cycles
      && d.ticked && !d.clearOff && !e.ticked && e.perms === 0 && e.cycles === a.cycles && e.text === a.text,
      sig + ': with "Any permutation" ticked, alone or with a permutation chosen, Clear unticks it and the cycle selector is back',
      JSON.stringify({ a, b, c, d, e }));
    await ctx.close();
  }
  ok(swept >= 6, 'the sweep found the box on its surfaces', String(swept));

  for (const [id, scheme] of [['laptop', 'dark'], ['laptop', 'light'], ['pixel-10', 'dark'], ['pixel-10', 'light'], ['ipad-chrome', 'dark']]) {
    // (the page is dark unless its address or its reader says light)
    const { ctx, page: P } = await openBare(contextOf(pickDevices(id)[0], { colorScheme: scheme }), 'k=*642&print=jets' + (scheme === 'light' ? '&theme=light' : ''));
    await rest(P).catch(() => {});
    const r = await P.evaluate(() => {
      const tone = (v) => { const i = document.createElement('i'); i.style.color = 'var(' + v + ')'; document.body.appendChild(i); const c = getComputedStyle(i).color; i.remove(); return c; };
      const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]; };
      const cost = document.querySelector('.field-cost'), field = document.getElementById('custom-in');
      if (!cost || !cost.getClientRects().length) return null;
      const cs = getComputedStyle(cost), fs = getComputedStyle(field), ground = lum(getComputedStyle(document.body).backgroundColor);
      return {
        text: cost.textContent.trim(), theme: document.documentElement.dataset.theme, color: cs.color, faint: tone('--faint'), muted: tone('--muted'), weight: Number(cs.fontWeight), fieldWeight: Number(fs.fontWeight),
        size: parseFloat(cs.fontSize), fieldSize: parseFloat(fs.fontSize),
        // (how far each stands from the page's ground: the cost must stand nearer to it than the field's own text and than the muted ink it had)
        away: Math.abs(lum(cs.color) - ground), fieldAway: Math.abs(lum(fs.color) - ground), mutedAway: Math.abs(lum(tone('--muted')) - ground),
      };
    });
    ok(r && /^\$/.test(r.text) && r.theme === scheme && r.color === r.faint && r.color !== r.muted && r.weight <= 450 && r.size < r.fieldSize && r.away < r.mutedAway && r.away < r.fieldAway && r.away > 20,
      pickDevices(id)[0].name + ', ' + scheme + ': the cost in the bar is in the faint ink, nearer the ground than the muted ink it had and than the field\'s text, smaller than that text, and still readable', JSON.stringify(r));
    await ctx.close();
  }
  ok(errors.length === err0, 'no error on the page', errors.slice(err0, err0 + 3).join(' | '));
}, 6);
