import { pick as pickDevices } from '../../lib/devices.mjs';
import {
  section, errors, ok, waitFrames, openBare, open, state, entryOf, openPrints, checkedPrint, rest, snap, diff, inked,
} from '../harness.mjs';
import { painterCame } from '../helpers/painter-came.mjs';

section('the print is chosen from a list: weave, addresses, phone', async () => {
  const { ctx: lc, page: L } = await open({ viewport: { width: 1280, height: 900 } }, 'k=2345', true);
  {
    const BLUE = '#0072B2', ORANGE = '#D55E00', PURPLE = '#882E72', GRAY = '#56646f', AMBER = '#E69F00';
    // (and its programs have painted it: until they are there the print's own canvas painter stands in, whose bands have other edges. Where that had made the first of the pictures below, it was 4.94 % of the pane off the last one, which is "as it was" once it is by the programs too, and else 0.00: it went
    // by how soon the card was through, in some three runs of ten on every machine, until Thu 31 Dec 2026)
    const go = async (h) => { await L.evaluate((h) => { location.hash = h; }, h); await L.waitForFunction(() => window.orbiflow.state().print === 'weave' && !window.orbiflow.state().moving && !!window.orbiflow.weave()); await rest(L); await painterCame(L); await waitFrames(L, 2); return L.evaluate(() => window.orbiflow.weave()); };
    let w = await go('k=3333&p=01a.a23&c=2.63392_0_1&print=weave');
    const shown = w ? w.classes.filter((c) => c.half > 0) : [], cols = new Set(shown.map((c) => c.color)), cutBand = shown.find((c) => c.cut !== undefined);
    ok(w && !w.loose && shown.length >= 3 && [BLUE, ORANGE, PURPLE].every((c) => cols.has(c)) && cols.size === 3 && cutBand && cutBand.color === BLUE, 'the weave of 3333: bands in three colours, one for each way of parting the four cone points two and two, and the band of the cut that parts P, Q from R, S is blue', `(${shown.length} classes: ${[...cols].join(' ')})`);
    await snap(L, 'w0');
    await L.evaluate(() => window.orbiflow.choose({ c: window.orbiflow.state().cuts[0].id })); await waitFrames(L, 2);
    await snap(L, 'w1');
    const litDiff = await diff(L, 'w0', 'w1');
    await L.evaluate(() => window.orbiflow.choose(null)); await waitFrames(L, 2);
    await snap(L, 'w2');
    ok(litDiff > 0.004 && (await diff(L, 'w0', 'w2')) === 0, 'a cut that is chosen has its band lit, and unchosen the picture is as it was', `(${(litDiff * 100).toFixed(2)} % of the pane differs while it is chosen)`);
    const sweep = (row, from, to, n) => L.evaluate(([row, from, to, n]) => {
      const el = document.querySelectorAll('.card')[0].querySelectorAll('input[type=range]')[row], out = [];
      const put = (v) => { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); return window.orbiflow.shot().data; };
      const far = (a, b) => { let c = 0; for (let j = 0; j < a.length; j += 4) if (Math.abs(a[j] - b[j]) + Math.abs(a[j + 1] - b[j + 1]) + Math.abs(a[j + 2] - b[j + 2]) > 40) c++; return c / (a.length / 4); };
      let prev = put(from).slice(), stale = 0;
      for (let i = 1; i <= n; i++) { const d = put(from + ((to - from) * i) / n); out.push(far(prev, d)); prev = d.slice(); stale = Math.max(stale, window.orbiflow.weave().stale); }
      const still = far(prev, put(to));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return { out, still, stale };
    }, [row, from, to, n]);
    const spikeOf = (r) => { let s = 0; for (let i = 1; i + 1 < r.out.length; i++) s = Math.max(s, r.out[i] / (Math.max(r.out[i - 1], r.out[i + 1]) + 0.002)); return s; };
    const medOf = (r) => r.out.slice().sort((a, b) => a - b)[r.out.length >> 1];
    await go('k=2345&p=01a.a23&c=2.4_0_1&print=weave');
    const tw = await sweep(1, -0.5, 0.5, 125), ln = await sweep(0, 0.8, 6, 130);
    ok(tw.still === 0 && medOf(tw) > 0.002 && spikeOf(tw) < 1.8 && tw.stale < 1, 'the weave under a Twist, from one end of the slider to the other in 125 steps: every step moves it a little and none far more than the steps beside it; no band is searched for late', `(a step changes ${(100 * medOf(tw)).toFixed(2)} % of the pane; the sharpest step is ${spikeOf(tw).toFixed(2)} times its neighbours)`);
    ok(ln.still === 0 && medOf(ln) > 0.002 && spikeOf(ln) < 1.8 && ln.stale < 1, 'and under a Length, from 0.8 to 6 in 130 steps', `(a step changes ${(100 * medOf(ln)).toFixed(2)} % of the pane; the sharpest step is ${spikeOf(ln).toFixed(2)} times its neighbours)`);
    w = await go('k=o33&print=weave');
    const hs = w ? w.classes.filter((c) => c.half > 0) : [], waist = hs.find((c) => c.cut !== undefined && c.color === GRAY);
    ok(w && hs.some((c) => c.color === AMBER) && waist, 'the weave of o33: the bands that run through the handle are amber, and the handle\'s waist is gray', `(${hs.map((c) => c.color).join(' ')})`);
    w = await go('k=237&print=weave');
    ok(w && w.loose && w.classes.some((c) => c.half > 0) && (await inked(L, 'c2')) > 6, 'the weave of 237, which has no simple closed geodesic: its shortest closed geodesics are drawn instead', w ? `(${w.classes.filter((c) => c.half > 0).length} with a width)` : '');
    w = await go('k=2222&print=weave');
    const fl = w ? w.classes.filter((c) => c.half > 0) : [], fcols = new Set(fl.map((c) => c.color));
    ok(w && w.kind === 'E' && [BLUE, ORANGE, PURPLE].every((c) => fcols.has(c)) && fcols.size === 3 && (await inked(L, 'c2')) > 6 && !errors.length, 'the weave of the flat 2222: bands in the same three colours, and no error', `(${fl.length} classes: ${[...fcols].join(' ')}${errors.length ? '; ' + errors[0] : ''})`);
  }
  await lc.close();
  {
    let bad = '', badCut = '';
    const viewport = pickDevices('laptop')[0].viewport;
    // Test what a new visitor sees before entering Cut mode. Since n-1214-100316,
    // Cut defaults to Pebbles only when there is no recognized explicit print.
    const cases = [
      ...['weave', 'ripples', 'pebbles', 'rings', 'drops', 'fields', 'waves'].map(id => ['k=2345&print=' + id, id]),
      ['k=3333&print=commas&cuts=1', 'commas'], ['k=3333&print=chain', 'chain'],
      ['k=3333&cuts=1', null], ['k=3333&print=zebra', null],
    ];
    for (const [hash, named] of cases) {
      const { ctx: ac, page: A } = await openBare({ viewport }, hash);
      const mismatch = async (want, cut) => {
        await waitFrames(A, 2);
        const s = await state(A);
        return s.dec === cut && s.print === want && (await checkedPrint(A)) === entryOf(want)
          && !/cuts=/.test(s.address) && new URLSearchParams(s.address).get('print') === want
          ? '' : ' ' + hash + ': ' + s.print + ', ' + s.address;
      };
      bad += await mismatch(named || 'jets', false);
      await A.evaluate(() => window.orbiflow.setDecompose(true));
      badCut += await mismatch(named || 'pebbles', true);
      await ac.close();
    }
    ok(!bad, 'a page opened on an address that names a print is in that print; older addresses (print=commas, cuts=1) open as they did, with no lines for the cuts; an address that names no print, or one the page does not know, opens in the page\'s own print, the Jets; and the address the page writes names its print', bad);
    ok(!badCut, 'Cut opens in Pebbles when no print is named and respects every explicit print, including saved links', badCut);
  }
  {
    const { ctx: pc, page: Ph } = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'k=2345&print=ripples', true);
    const b = await Ph.locator('#print-pick').boundingBox(), wide = await Ph.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    ok(b && b.height >= 38 && b.x >= 0 && b.x + b.width <= 390 && wide && (await state(Ph)).print === 'ripples', 'at a phone\'s width the print button fits in the bar, 38 px high or more, and the page does not scroll sideways', b ? `(${Math.round(b.width)} by ${Math.round(b.height)} px)` : '');
    await pc.close();
  }
  {
    // (what he has opened stays open till he puts it away. With the scissors on beside the pattern the shape that they cut is made in steps since Thu 24 Dec 2026, up to a second after the
    // surface is typed, and as it came the list was shut under the hand, on six of these seven)
    const { ctx: wc, page: W } = await open({ viewport: { width: 1280, height: 860 } }, 'k=3333&print=jets&dec=1', true), shut = [];
    for (const sig of ['222*i', '33*2i', 'o*i', 'oo', '333*4', '23456', 'o234']) {
      await rest(W); await W.fill('#custom-in', ''); await W.type('#custom-in', sig);
      await W.waitForFunction((s) => window.orbiflow.state().sig === s, sig.replace(/i/g, '∞'));
      await openPrints(W); await rest(W);
      if ((await W.getAttribute('#print-pick', 'aria-expanded')) !== 'true') shut.push(sig); else await W.click('#print-pick');
    }
    ok(shut.length === 0, 'with the scissors on beside the pattern, the list of prints that is opened while a surface just typed is still being made stays open till it is put away', shut.length ? `(shut by itself on ${shut.join(', ')})` : '(seven surfaces)');
    await wc.close();
  }
}, 20, { solo: true });
