import { contextOf, pick } from '../../lib/devices.mjs';
import { base, errors, ok, openBare, section, waitFrames } from '../harness.mjs';

const EP25832 = 'k=*2223&p=k0-k1-c1.c1-k2-k3&c=1.31696_0_1_a0&print=jets&v=1_2.2230276616_1.9322161911_-0.001651179&dec=0&rate=2.46&dir=orbit.3&play=1';
const IPAD_CRIOS_UA = 'Mozilla/5.0 (iPad; CPU OS 26_6_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/158.0.8127.35 Mobile/15E148 Safari/604.1';

// cw-04 & cw-11 (n-1216-100916): lazy unused GL engines on Pattern Jets boot & single-boot on default 60 Hz iOS WebKit.
section('iPad Safari startup skips unused engines before first picture and activates views lazily', async () => {
  const err0 = errors.length;
  const ipad = pick('ipad-chrome')[0];

  for (const [label, hash] of [['*642 home', ''], ['*2223 ep25832', EP25832]]) {
    const { ctx, page } = await openBare(contextOf(ipad), hash, true);
    try {
      await waitFrames(page, 2);
      const boot = await page.evaluate(() => ({
        gls: window.orbiflow.perf.gls().map((g) => g.name || g),
        hasChainCanvas: !!document.querySelector('canvas.chain-gl'),
        hasPaneCanvas: !!document.querySelector('canvas.pat-gl'),
        state: window.orbiflow.state(),
      }));
      ok(!boot.hasChainCanvas && !boot.state.chainGL, `${label}: no eager chain-gl canvas at boot`, JSON.stringify(boot.gls));
      ok(!boot.hasPaneCanvas && !boot.state.pane, `${label}: no eager pat-gl pane at boot`, JSON.stringify(boot.gls));
      ok(!boot.gls.includes('chain') && !boot.gls.includes('pane') && !boot.gls.includes('gl3'),
        `${label}: unused GL engines omitted on initial boot`, JSON.stringify(boot.gls));
    } finally {
      await ctx.close();
    }
  }

  // Verify lazy activation across Surface, Scissors (dec=1), Unfold, Zip, Chain, Scrolls, Clocks, and Commas
  const { ctx, page } = await openBare(contextOf(ipad), EP25832, true);
  try {
    await waitFrames(page, 2);
    await page.click('#tab-surface');
    await waitFrames(page, 3);
    const surf = await page.evaluate(() => ({
      gls: window.orbiflow.perf.gls().map((g) => g.name || g),
      c3W: document.querySelector('#c3')?.width || 0,
    }));
    ok(surf.gls.includes('gl3') && surf.c3W > 0, 'Surface tab initializes gl3 lazily', JSON.stringify(surf));

    await page.click('#tab-pattern');
    await page.evaluate(() => window.orbiflow.setDecompose(true));
    await waitFrames(page, 2);
    const dec = await page.evaluate(() => ({ dec: window.orbiflow.state().dec, c3W: document.querySelector('#c3')?.width || 0 }));
    ok(dec.dec && dec.c3W > 0, 'Scissors dec=1 keeps gl3 active', JSON.stringify(dec));

    await page.evaluate(() => window.orbiflow.setDecompose(false));
    await page.click('#tab-surface');
    await page.click('#unf-open');
    await waitFrames(page, 3);
    const unf = await page.evaluate(() => ({ open: window.orbiflow.state().guest.open, w: document.querySelector('#unfc')?.width || 0 }));
    ok(unf.open === 'unf' && unf.w > 0, 'Unfold renders cleanly after lazy boot', JSON.stringify(unf));

    await page.goto(`${base}#k=2222&tab=surface&dec=0`);
    await page.waitForFunction(() => window.orbiflow && window.orbiflow.state().sig === '2222');
    await page.evaluate(() => window.orbiflow.zip.open());
    await waitFrames(page, 3);
    const zip = await page.evaluate(() => ({ open: window.orbiflow.state().guest.open, w: document.querySelector('#zipc')?.width || 0 }));
    ok(zip.open === 'zip' && zip.w > 0, 'Zip renders cleanly after lazy boot', JSON.stringify(zip));

    await page.goto(`${base}#k=237&print=jets&dec=0`);
    await page.waitForFunction(() => window.orbiflow && window.orbiflow.state().sig === '237');
    for (const pr of ['chain', 'scrolls', 'clocks', 'commas']) {
      await page.evaluate((p) => window.orbiflow.setPrint(p), pr);
      await waitFrames(page, 3);
      // (its programs are built beside the page, and take as many frames as the machine lets them: 3 to 12 on the mini)
      if (pr === 'chain') await page.waitForFunction(() => window.orbiflow.state().chainGL, null, { timeout: 8000 }).catch(() => null);
      const st = await page.evaluate(() => ({
        print: window.orbiflow.state().print,
        chainGL: window.orbiflow.state().chainGL,
        pane: window.orbiflow.state().pane,
        hasPat: !!document.querySelector('canvas.pat-gl'),
      }));
      ok(st.print === pr, `print=${pr} activates cleanly`, JSON.stringify(st));
      if (pr === 'chain') ok(st.chainGL, 'chain activates chain-gl lazily');
      if (pr === 'commas') ok(st.pane && st.hasPat, 'commas activates paneBridge lazily');
    }
  } finally {
    await ctx.close();
  }

  ok(errors.length === err0, 'lazy boot across views produces no browser errors', errors.slice(err0).join(' '));
});

section('iOS third-party WebKit stays single-boot at default rate and unlocks on native rate', async () => {
  const err0 = errors.length;
  const ipad = pick('ipad-chrome')[0];
  const opts = { ...contextOf(ipad), userAgent: IPAD_CRIOS_UA };
  const { ctx, page } = await openBare(opts, 'k=o33&p=aAb.01b&c=2_0.25_1_o0/3.6_0_0', true);
  try {
    await page.waitForTimeout(250);
    const def = await page.evaluate(() => {
      let meta = null;
      try { meta = JSON.parse(localStorage.getItem('orbiflow_coi_meta_v1') || 'null'); } catch {}
      return {
        coi: window.crossOriginIsolated,
        coiState: window.orbiflow.coi(),
        meta,
        sig: window.orbiflow.state().sig,
      };
    });
    ok(def.coiState.isIosWk && !def.coi && !def.coiState.flipping && def.sig === 'o33', 'default 60 Hz CriOS stays single-boot', JSON.stringify(def));
    ok(!def.meta || (!def.meta.nonce && def.meta.expectedCoi === undefined), 'no flip nonce stored at default rate', JSON.stringify(def.meta));

    await page.evaluate(() => { try { localStorage.removeItem('orbiflow_coi_meta_v1'); localStorage.removeItem('orbiflow_coi_restore_v1'); } catch {} });
    const sep = base.includes('?') ? '&' : '?';
    await page.goto(`${base}${sep}rate=native#k=o33&p=aAb.01b&c=2_0.25_1_o0/3.6_0_0`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.orbiflow && window.orbiflow.model && window.orbiflow.model() && window.orbiflow.state().sig === 'o33', null, { timeout: 10000 });
    await page.waitForTimeout(250);
    const nat = await page.evaluate(() => ({
      coi: window.crossOriginIsolated,
      sig: window.orbiflow.state().sig,
      coiState: window.orbiflow.coi(),
    }));
    // tools/check.mjs launches contexts with serviceWorkers:'block', so ?rate=native recovers cleanly without looping.
    ok(nat.coiState.isIosWk && nat.sig === 'o33' && !nat.coiState.flipping, '?rate=native lands cleanly without reload-loop when SW is blocked', JSON.stringify(nat));
  } finally {
    await ctx.close();
  }
  ok(errors.length === err0, 'CriOS single-boot and native unlock produce no browser errors', errors.slice(err0).join(' '));
});
