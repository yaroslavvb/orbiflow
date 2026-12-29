import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';

// The half-plane is off the list of views. His note of Thu 17 Dec 2026, 16:34, on the Pixel 10 in ∗642's Jets: "I think
// maybe I don't need the half-plane, just keep the band view; it's nicer."
// The class: every hyperbolic surface, on each of his screens, by each way a view is chosen (a row of the list under
// the question mark, and the page's own step to the next view), not ∗642 on the phone. What stays: the half-plane is
// still a chart, and a link that names it opens it (his links, the replay of an episode of his): the list then has it,
// ticked, so that the view on the page stands in its own list, and once another view is chosen it is offered no more.
// No other kind of surface loses a view.
const OFFERED = ['disc', 'log', 'band'], NAMES = ['Poincaré disc', 'Log-radial disc', 'Band'];
/** A spread of the hyperbolic surfaces: mirrors, cone points, a cusp, a funnel, a handle, a crosscap. */
const HYPERBOLIC = ['*642', '3333', '2345', '23i', '*33i', '222f', 'x2222', 'oo'];

section('his note of Thu 17 Dec 2026, 16:34: the half-plane is off the list of views, the band stays, and a link still opens it', async () => {
  const err0 = errors.length;
  const listOf = async (P, touch) => {
    if (!(await P.evaluate(() => window.orbiflow.views().open))) { if (touch) await P.tap('#views-key'); else await P.click('#views-key'); }
    await P.waitForFunction(() => window.orbiflow.views().open && !window.orbiflow.views().sliding, null, { timeout: 6000 }).catch(() => null);
    await waitFrames(P, 3);
    return P.evaluate(() => {
      const v = window.orbiflow.views(), st = window.orbiflow.state();
      return { ids: v.rows.map((r) => r.id), names: v.rows.map((r) => r.name), on: (v.rows.find((r) => r.on) || {}).id || '', head: v.head, chart: st.chart, kind: st.kind, sig: st.sig };
    });
  };
  const steps = async (P, n) => {
    const seq = [];
    for (let i = 0; i < n; i++) { await P.evaluate(() => window.orbiflow.nextView()); await rest(P).catch(() => {}); seq.push(await P.evaluate(() => window.orbiflow.state().chart)); }
    return seq;
  };
  const put = async (P, sig) => {
    const was = await P.evaluate(() => window.orbiflow.state().sig);
    await P.fill('#custom-in', sig);
    await P.evaluate(() => document.getElementById('custom-in').blur());
    await P.waitForFunction((w) => window.orbiflow.state().sig !== w, was, { timeout: 8000 }).catch(() => null);
    await rest(P).catch(() => {});
  };

  // 1. Every hyperbolic surface, on each of his screens: three views in the list, none the half-plane, and the page's
  //    step goes round those three.
  const bad = [];
  let n = 0;
  for (const device of pickDevices('all')) {
    const touch = !!device.touch;
    const { ctx, page: P } = await openBare(contextOf(device), 'k=632&marks=0&print=pebbles');
    await rest(P).catch(() => {});
    for (const sig of HYPERBOLIC) {
      await put(P, sig);
      // (the view in front is kept from one surface to the next, and the steps before left Klein's disc there: the
      //  disc is put in front first, so that every surface is read from the same view)
      await P.evaluate(() => window.orbiflow.setChart('disc'));
      await rest(P).catch(() => {});
      const l = await listOf(P, touch);
      const seq = await steps(P, 4);
      n++;
      const wrong = [
        l.kind !== 'H' && `it is of kind ${l.kind}`,
        l.ids.join() !== OFFERED.join() && `the list has ${l.ids.join(', ') || 'nothing'}`,
        l.names.join('|') !== NAMES.join('|') && `under the names ${l.names.join(', ')}`,
        l.head !== 'Three views of the pattern' && `headed "${l.head}"`,
        l.on !== 'disc' && `with ${l.on || 'none'} ticked`,
        seq.join() !== 'log,band,disc,log' && `the steps go ${seq.join(', ')}`,
      ].filter(Boolean);
      if (wrong.length) bad.push(`${device.id}, ${sig}: ${wrong.join('; ')}`);
    }
    await ctx.close();
  }
  ok(bad.length === 0 && n >= 5 * HYPERBOLIC.length,
    'on every hyperbolic surface, at each of his screens, the list has three views (the Poincaré disc, the log-radial disc, the band) and no half-plane, and the page\'s step to the next view goes round those three',
    bad.length ? `${bad.length} of ${n}: ${bad.slice(0, 6).join(' | ')}` : `(${n} lists: ${HYPERBOLIC.join(', ')} on ${pickDevices('all').map((d) => d.id).join(', ')})`);

  // 2. A link that names the half-plane still opens it; the list has it while it is in front, and no longer once
  //    another view is chosen, by a row or by the page's step.
  const linkBad = [];
  let links = 0;
  for (const [id, sig, how] of [['laptop', '*642', 'row'], ['laptop', '23i', 'step'], ['pixel-10', '*642', 'row'], ['ipad-chrome', '3333', 'step'], ['pixel-10', '222f', 'step']]) {
    const device = pickDevices(id)[0], touch = !!device.touch;
    const { ctx, page: P } = await openBare(contextOf(device), 'k=' + sig + '&chart=uhp&print=jets');
    await rest(P).catch(() => {});
    const a = await listOf(P, touch);
    const address0 = await P.evaluate(() => window.orbiflow.state().address);
    if (how === 'row') { if (touch) await P.tap('#views-rows .views-row[data-view="band"]'); else await P.click('#views-rows .views-row[data-view="band"]'); await rest(P).catch(() => {}); } else { await P.evaluate(() => window.orbiflow.nextView()); await rest(P).catch(() => {}); }
    const b = await listOf(P, touch);
    const seq = await steps(P, 3);
    const want = how === 'row' ? 'band' : 'disc', round = how === 'row' ? 'disc,log,band' : 'log,band,disc';
    links++;
    const wrong = [
      !(a.chart === 'uhp' && /(^|&)chart=uhp(&|$)/.test(address0)) && `the link opened ${a.chart} (${address0})`,
      !(a.ids.join() === 'disc,log,band,uhp' && a.on === 'uhp' && a.head === 'Four views of the pattern') && `in the half-plane the list has ${a.ids.join(', ')}, ${a.on || 'none'} ticked, "${a.head}"`,
      !(b.chart === want && b.on === want && b.ids.join() === OFFERED.join() && b.head === 'Three views of the pattern') && `after ${how === 'row' ? 'the band\'s row' : 'a step'}: ${b.chart} in front, the list ${b.ids.join(', ')}, "${b.head}"`,
      seq.join() !== round && `the steps then go ${seq.join(', ')}`,
    ].filter(Boolean);
    if (wrong.length) linkBad.push(`${device.id}, ${sig}: ${wrong.join('; ')}`);
    await ctx.close();
  }
  ok(linkBad.length === 0 && links === 5,
    'a link that names the half-plane still opens it: the list then has it, ticked, at the end; once another view is chosen (the band\'s row, or the page\'s step, which goes on to the Poincaré disc) the list has the three again, and no step comes back to it',
    linkBad.length ? linkBad.join(' | ') : `(${links} links, on the laptop, the Pixel 10 and the iPad)`);

  // 3. No other kind of surface loses a view.
  {
    const { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0]), 'k=632&marks=0&print=pebbles');
    await rest(P).catch(() => {});
    const got = [];
    for (const [sig, count] of [['532', 4], ['*532', 5], ['333', 4], ['22i', 2], ['5.', 2]]) {
      await put(P, sig);
      const l = await listOf(P, false);
      got.push(`${sig} ${l.ids.length}${l.ids.length === count ? '' : ' (was ' + count + ')'}`);
    }
    ok(got.every((g) => !/was/.test(g)), 'the round and the flat surfaces keep their views: four on a sphere, the strip of Mercator with them since Tue 22 Dec 2026, and five where its group has a centre; four on a wallpaper, the inverted plane with them since Mon 28 Dec 2026, two on a frieze and on a rosette', `(${got.join(', ')})`);
    await ctx.close();
  }
  ok(errors.length === err0, 'no error on the page', errors.slice(err0, err0 + 3).join(' | '));
}, 8);
