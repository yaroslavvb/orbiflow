import path from 'node:path';
import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { here, base, section, browser, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';

section('"Tap two features" said three times over, found with the scissors on on Sat 12 Dec 2026 (on the figure, beside the features, in the line under them, and the cards\' empty place told what a card is), under his note of Fri 4 Dec 2026, 16:12 ("I think I should use less words"): what to tap is said once, beside the features, in both panes, at every step, and nowhere where no cut can be made', async () => {
  const err0 = errors.length;
  const { precoded } = await import(path.join(here, 'jets-list.mjs'));
  const { makeModel, piecesOf } = await import(path.join(here, '..', 'src', 'model.js'));
  // (where a cut can be made: a piece with more than three ends. Worked out here, and not asked of the page)
  const cuttable = (sig) => { const m = makeModel(sig); return ((m.kind === 'H' && !m.st.mirrorDouble && !m.st.elementary) || (m.kind === 'E' && !m.euclid)) && piecesOf(m).some((p) => (p.ends || []).length >= 4); };
  /** Every line in sight that asks for a tap, and every name of a key in sight that does; how far the one by the features stands from them. */
  const read = (P) => P.evaluate(() => {
    const seen = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility === 'visible' && Number(getComputedStyle(e).opacity) > 0.01, out = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), home = (e) => (e.closest('[id]') || e).id;
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const e = n.parentElement, text = n.textContent.replace(/\s+/g, ' ').trim();
      if (text && /\btap\b/i.test(text) && !e.closest('script, style, dialog, #about') && seen(e)) out.push({ at: home(e), text: e.closest('#sub3, #status, #hint3, .empty') ? e.closest('#sub3, #status, #hint3, .empty').textContent.trim() : text });
    }
    for (const e of document.querySelectorAll('button, [role="group"]')) for (const a of ['title', 'aria-label']) {
      if (/\btap (two|features|another)\b/i.test(e.getAttribute(a) || '') && seen(e)) out.push({ at: home(e) + ' ' + a, text: e.getAttribute(a) });
    }
    const s = window.orbiflow.state(), sub = document.getElementById('sub3').getBoundingClientRect(), chips = [...document.querySelectorAll('#feats .feat, #feats #cut2')].map((e) => e.getBoundingClientRect()), empty = document.querySelector('#cards .empty');
    return {
      out, sig: s.sig, main: s.main, dec: s.dec, cuts: s.cuts.length, sel: s.sel.length, canCut: s.canCut, sub: document.getElementById('sub3').textContent.trim(), status: document.getElementById('status').textContent.trim(), empty: empty && seen(empty) ? empty.textContent.trim() : null,
      off: chips.length ? Math.round(Math.min(...chips.map((c) => Math.hypot(Math.max(0, sub.left - c.right, c.left - sub.right), Math.max(0, sub.top - c.bottom, c.top - sub.bottom))))) : null,
    };
  });
  const told = (g) => g.out.map((x) => `${x.at}: "${x.text}"`).join(', ') || 'nothing asks for a tap';

  // ---- every surface of the catalogue, typed into the field with the scissors on: both panes up on the iPad, and the
  // Surface in front on the phone
  for (const [id, hash, what] of [['ipad-chrome', 'k=3333&dec=1', 'the iPad, both panes up'], ['pixel-10', 'k=3333&tab=surface&dec=1', 'the phone, the Surface in front']]) {
    const { ctx: xc, page: P } = await openBare(contextOf(pickDevices(id)[0]), hash + '&marks=0&print=pebbles');
    await rest(P);
    const rows = [], n = { ask: 0, none: 0 }; let far = 0;
    for (const sig of precoded()) {
      const was = await P.evaluate(() => window.orbiflow.state().sig), can = cuttable(sig);
      await P.fill('#custom-in', sig);
      await P.waitForFunction((was) => window.orbiflow.state().sig !== was, was, { timeout: 4000 }).catch(() => null);
      await waitFrames(P, 2);
      const g = await read(P);
      if (!g.dec) { rows.push(`${sig}: the scissors are off`); continue; }
      n[can ? 'ask' : 'none']++;
      if (can) far = Math.max(far, g.off);
      // (a surface with a handle or a mirror has cards of its own from the start, and no empty place)
      const empty = can && g.empty !== null && g.empty !== 'No cuts yet';
      if (g.out.length !== (can ? 1 : 0) || (can && (g.out[0].at !== 'sub3' || g.sub !== 'Tap two features' || g.off > 24)) || empty) rows.push(`${g.sig}${can ? '' : ' (nothing to cut)'}: ${told(g)}${empty ? `; the cards' place: "${g.empty}"` : ''}`);
    }
    ok(rows.length === 0 && n.ask > 20 && n.none > 100, `${what}: on every surface of the catalogue where a cut can be made one line asks for a tap, "Tap two features", beside the features, and no other line and no key's name says it; where none can be made nothing does`,
      rows.length ? `${rows.length} of ${precoded().length} wrong: ${rows.slice(0, 4).join(' | ')}` : `(${n.ask} surfaces that can be cut, the line at most ${far} px from the nearest feature; ${n.none} that cannot)`);
    await xc.close();
  }

  // ---- by hand, a feature at a time, with each pane in front: the line goes on to the next step, and there is one
  {
    const rows = [], said = [];
    for (const device of pickDevices('pixel-10,ipad-chrome,laptop')) for (const tab of ['pattern', 'surface']) {
      const { ctx: xc, page: P } = await openBare(contextOf(device), `k=3333&dec=1&marks=0&print=pebbles${tab === 'surface' ? '&tab=surface' : ''}`);
      await rest(P);
      const press = async (sel, nth = 0) => { const e = P.locator(sel).nth(nth); if (device.touch) await e.tap(); else await e.click(); await waitFrames(P, 3); };
      for (const [sig, left] of [['3333', [1, 0]], ['22222', [2, 1]], ['oo', [1, 0]]]) {
        const bad = (what, g) => rows.push(`${device.id}, the ${tab} in front, ${sig}, ${what}: ${told(g)}; "${g.sub}"; "${g.status}"`);
        if (sig !== '3333') { await P.fill('#custom-in', sig); await P.waitForFunction((s) => window.orbiflow.state().sig === s, sig, { timeout: 6000 }).catch(() => null); await rest(P); }
        const a = await read(P);
        if (!(a.main === tab && a.out.length === 1 && a.sub === 'Tap two features' && !/cut/i.test(a.status))) bad('nothing chosen', a);
        await press('#feats .feat', 0);
        const b = await read(P);
        if (!(b.sel === 1 && b.out.length === 1 && /· tap another$/.test(b.sub))) bad('one chosen', b);
        await press('#feats .feat', 1);
        const c = await read(P);
        if (!(c.sel === 2 && c.canCut && c.out.length === 0 && /the cut round them is \d/.test(c.sub))) bad('two chosen', c);
        await press('#cut'); await P.waitForFunction((k) => window.orbiflow.state().cuts.length > k, c.cuts, { timeout: 8000 }).catch(() => null); await rest(P);
        const d = await read(P);
        if (!(d.cuts === c.cuts + 1 && d.out.length === (left[1] ? 1 : 0) && d.sub === (left[1] ? 'Tap two features' : ''))) bad('the cut made', d);
      }
      said.push(`${device.id}, the ${tab}`);
      await xc.close();
    }
    ok(rows.length === 0 && said.length === 6, 'by hand, on the phone, the iPad and the laptop, with each pane in front, on 3333, 22222 and oo: one line asks at each step ("Tap two features", then "… · tap another"), none once two are chosen or no cut is left',
      rows.length ? `${rows.length} wrong: ${rows.slice(0, 4).join(' | ')}` : `(${said.join('; ')})`);
  }

  // ---- the place on the figure keeps its one other use: a browser that cannot draw the surface says so there
  {
    const nctx = await browser.newContext(contextOf(pickDevices('laptop')[0]));
    await nctx.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...a) { return kind === 'webgl2' ? null : g.call(this, kind, ...a); }; });
    const N = await nctx.newPage();   // (what the page throws here is not asked: the figure's stand-in has no setCuff, an older fault than these words)
    await N.goto(base + '#k=3333&tab=surface&dec=1', { waitUntil: 'load' });
    await N.waitForFunction(() => window.orbiflow && window.orbiflow.state && window.orbiflow.state().sig, null, { timeout: 15000 }).catch(() => null);
    const says = () => N.evaluate(() => { const h = document.getElementById('hint3'); return h.getClientRects().length > 0 && Number(getComputedStyle(h).opacity) > 0.01 ? h.textContent.trim() : ''; });
    const a = await says();
    await N.mouse.click(400, 500); await waitFrames(N, 3);
    const b = await says();
    ok(/^This browser has no WebGL2/.test(a) && b === a, 'where the browser has no WebGL2 the figure\'s box says so, and a press on it does not take the words away', `("${a}", then "${b}")`);
    await nctx.close();
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 90);
