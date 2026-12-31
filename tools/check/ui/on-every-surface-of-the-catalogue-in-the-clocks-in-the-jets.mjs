import path from 'node:path';
import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { here, section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';

section('Time + Color where there is nothing to set, found on 532 on Sat 12 Dec 2026 (its group allows no offsets, and the card said "Each generator can play the picture later by a part of the period"), with his rule of Fri 11 Dec 2026, 11:36 ("if a period has no possible settings, gray it out"): on every surface of the catalogue, in the Clocks, in the Jets and in the Scrolls (which stand still, and have the Color half alone), each half of the card offers what the solver has and says no more, and where it has nothing it says "No offsets here", with the subgroups under Color and nothing else', async () => {
  const err0 = errors.length;
  const src = (f) => import(path.join(here, '..', 'src', f));
  const { precoded } = await import(path.join(here, 'jets-list.mjs'));
  const [{ makeModel }, { baseFluidDomain, scrollLayoutDomain }, { tcGroup, tcGenSets, tcRows }, { offsetsOpen }] = [await src('model.js'), await src('fluid-domain.js'), await src('tc-kernel.js'), await src('tc-group.js')];
  // (what the solver has, worked out here and not asked of the page: in which counts some generator has an offset)
  // (the Scrolls have a piece of their own on the rosettes of more mirrors than the fluid has room for, *7. and *8.)
  const solved = (sig, print = '') => {
    const m = makeModel(sig), base = m.kind === 'B' ? null : baseFluidDomain(m) || (print === 'scrolls' ? scrollLayoutDomain(m) : null);
    if (!base || !tcGroup(base)) return null;
    const gens = tcGenSets(base)[0], k = gens.length, rows = tcRows(base, 0), had = new Map();
    const open = (n) => { if (!had.has(n)) had.set(n, gens.some((_, i) => offsetsOpen(rows, k, n, i).length > 1)); return had.get(n); };
    return { own: !!(m.st && m.st.colorSym), cusp: base.kind === 'H' && !!(base.hasFunnel || base.hasIdeal || (base.cusps && base.cusps.length)), open, time: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11].some(open), color: [2, 3, 4, 5, 6, 7, 8].some(open) };
  };
  const read = (P) => P.evaluate(() => {
    const pop = document.getElementById('tc-pop'), seen = (e) => !!e && e.getClientRects().length > 0, text = (e) => (e ? e.textContent.replace(/\s+/g, ' ').trim() : '');
    if (!seen(pop)) return { open: false };
    const tab = pop.querySelector('.tc-tab[aria-selected="true"]').dataset.tab, chips = [...pop.querySelectorAll(`.tc-row .tc-chip[data-act="${tab === 'time' ? 'm' : 'n'}"]`)];
    const key = pop.querySelector('[data-act="none"]'), r = pop.getBoundingClientRect();
    return {
      open: true, tab, tabs: text(pop.querySelector('.tc-tabs')), note: text(pop.querySelector('#tc-note')), panel: text(pop.querySelector('#tc-panel')), all: text(pop), gens: pop.querySelectorAll('.tc-gen').length, box: !!pop.querySelector('#tc-generic'), clear: key ? (key.disabled ? 'off' : 'on') : '',
      counts: chips.map((c) => Number(c.dataset.val)), gray: chips.filter((c) => c.disabled || c.getAttribute('aria-disabled') === 'true').map((c) => Number(c.dataset.val)), on: Number((chips.find((c) => c.getAttribute('aria-checked') === 'true') || { dataset: {} }).dataset.val) || 0,
      values: [...pop.querySelectorAll('.tc-gen')].map((g) => g.querySelectorAll('.tc-chips .tc-chip').length), h: Math.round(r.height), inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5,
      index: window.orbiflow.state().print === 'jets' ? window.orbiflow.tc().index : window.orbiflow.clocks().index, text: window.orbiflow.tc().text,
    };
  });
  const NONE = 'No offsets here';
  /** What is wrong with a half that has nothing on, by the solver: '' if nothing. */
  const wrong = (s, t) => {
    const has = t.tab === 'time' ? s.time : s.color;
    // (the Group/Subgroup row was removed per his notes of Sun 13 Dec 09:13 & Mon 14 Dec 14:33/21:11, so both bare halves have an empty panel)
    const only = t.panel === '';
    if (!has) return t.note === NONE && only && !t.gens && !t.box && !t.clear && !t.counts.length && t.all === t.tabs + NONE ? '' : `the group has none, and the card says "${t.note}" over ${t.counts.length} counts (${t.gray.length} gray) and ${t.gens} generators${t.box ? ', with the box' : ''}`;
    const gray = t.counts.filter((n) => !s.open(n));
    const why = [];
    if (t.note !== '') why.push(`it says "${t.note}"`);
    if (!s.open(t.on)) why.push(`it opens at ${t.on}, where no generator has an offset`);
    if (gray.some((n) => !t.gray.includes(n)) || t.gray.some((n) => s.open(n))) why.push(`gray ${t.gray.join() || 'none'}, and the counts with nothing are ${gray.join() || 'none'}`);
    if (!t.values.some((n) => n > 1)) why.push(`${t.gens} generators, and none has a value but 0 to choose`);
    if (t.clear !== 'off' || t.box !== (t.tab === 'color')) why.push(`Clear ${t.clear || 'away'}, the box ${t.box ? 'there' : 'away'}`);
    return why.join('; ');
  };
  const flat = (s) => s.replace(/∗/g, '*').replace(/∞/g, 'i').replace(/×/g, 'x').replace(/•/g, '.');
  const tap = async (P, device, sel) => { await P.locator(sel).scrollIntoViewIfNeeded(); if (device.touch) await P.tap(sel); else await P.click(sel); await waitFrames(P, 6); };
  const openCard = async (P, device) => { if (!(await P.locator('#print-tc').isVisible())) return false; await tap(P, device, '#print-tc'); return true; };

  // ---- every surface of the catalogue, typed into the field with the card open, both halves read
  const ipad = pickDevices('ipad-chrome')[0], has = new Map(precoded().map((sig) => [sig, solved(sig)]));
  const hasStill = new Map(precoded().map((sig) => [sig, has.get(sig) || solved(sig, 'scrolls')]));
  // (the Waves, since Wed 30 Dec 2026, have both halves on the same piece as the Clocks, and since the day after the third tab as well: a beat moves their colors on)
  for (const print of ['clocks', 'jets', 'fields', 'scrolls']) {
    const halves = print === 'scrolls' ? ['color'] : ['color', 'time'], tabs = print === 'scrolls' ? 'Color' : 'ColorTimeCoupled';
    const { ctx: xc, page: P } = await openBare(contextOf(ipad), 'k=632&marks=0&print=' + print);
    await rest(P);
    const up = await openCard(P, ipad), rows = [], told = { none: [], own: [], cusp: 0, away: [], set: 0 };
    for (const sig of precoded()) {
      const s = (print === 'scrolls' ? hasStill : has).get(sig), was = await P.evaluate(() => window.orbiflow.state().sig);
      await P.fill('#custom-in', sig);
      await P.waitForFunction((was) => window.orbiflow.state().sig !== was, was, { timeout: 4000 }).catch(() => null);
      await waitFrames(P, 2);
      const st = await P.evaluate(() => ({ sig: window.orbiflow.state().sig, print: window.orbiflow.state().print, key: !document.getElementById('print-tc').hidden }));
      // (a print that has no piece gives way to another: where that is the Scrolls the key is theirs)
      if (!s) { told.away.push(sig); if (st.print === print || (st.key && st.print !== 'scrolls')) rows.push(`${sig}: no piece of it to run on, and the key is there under the ${st.print}`); continue; }
      const notes = [];
      for (const tab of halves) { await P.evaluate((tab) => window.orbiflow.tcCard(tab), tab); await waitFrames(P, 1); notes.push(await read(P)); }
      if (notes.some((t) => t.open && t.tabs !== tabs)) rows.push(`${sig}: the tabs are ${notes.map((t) => t.tabs).join(', ')}`);
      if (s.own) { told.own.push(sig); if (!notes.every((t) => t.note === 'This surface has a coloring of its own.')) rows.push(`${sig}: "${notes.map((t) => t.note).join('", "')}"`); continue; }
      // (the Jets' fluid does not run on several copies of a piece with a cusp or a funnel: where the card says so it says no more)
      if (s.cusp && print === 'jets' && notes.every((t) => t.note === 'Not yet on a surface with a cusp or a funnel.')) { told.cusp++; continue; }
      const why = notes.map((t) => { const w = t.open ? wrong(s, t) : 'the card is shut'; return w ? `${t.tab}: ${w}` : ''; }).filter(Boolean);
      if (why.length) rows.push(`${flat(st.sig)}: ${why.join(' / ')}`);
      if (halves.some((h) => !s[h])) told.none.push(sig); else told.set++;
    }
    ok(up && rows.length === 0 && told.none.length >= 4 && told.none.includes('532') && told.set + told.cusp > 140,
      `the ${{ jets: 'Jets', clocks: 'Clocks', fields: 'Waves', scrolls: 'Scrolls, with the one half they have' }[print]}: on each surface of the catalogue each half with nothing on it says what is true of it by the solver. Where no generator can take an offset it says "${NONE}", with no count, no generator, no box and no Clear (under Color the subgroups, which need no offset); on the others it opens at a count that has an offset, the counts that have nothing are gray, and it says what a generator can do, not what each can`,
      rows.length ? `${rows.length} of ${precoded().length} wrong: ${rows.slice(0, 6).join(' | ')}` : `(${told.set} surfaces with offsets${told.cusp ? `, ${told.cusp} with a cusp or a funnel, which say that they wait` : ''}; nothing to set on ${told.none.join(', ')}; a coloring of its own: ${told.own.join(', ')}; no such card: ${told.away.join(', ')})`);
    await xc.close();
  }

  // ---- by hand, on the phone, the iPad and the laptop: the surface that has none, one whose only offsets are sevenths, and
  // one with a count of colors that has nothing
  {
    const rows = [], said = [];
    for (const device of pickDevices('pixel-10,ipad-chrome,laptop')) for (const print of ['clocks', 'jets']) {
      const { ctx: xc, page: P } = await openBare(contextOf(device), 'k=532&marks=0&print=' + print);
      await rest(P);
      const bad = (what) => rows.push(`${device.id}, ${print}: ${what}`);
      // On 532 no offset is there to take. Where time by itself can move the colors on (his ask of Mon 28 Dec, 18:27) the key opens the card at the tab for that, with no generator in it
      await openCard(P, device);
      const own = await read(P);
      if (!(own.open && own.tab === 'coupled' && own.counts.length === 7 && !own.gray.length && !own.gens && own.note === '')) bad(`532, the key pressed with nothing on: ${JSON.stringify(own)}`);
      await tap(P, device, '#tc-tab-color'); await tap(P, device, '#tc-close');
      // In the Scrolls, which stand still, #print-tc is greyed out (his note of Mon 14 Dec, 21:17) and pressing it says why without opening an empty card
      await P.evaluate(() => { window.orbiflow.setPrint('scrolls'); window.__noops = []; window.addEventListener('orbiflow:ui-noop', (e) => window.__noops.push(e.detail.control + ':' + e.detail.reason)); });
      await waitFrames(P, 4);
      const btnOff = await P.evaluate(() => { const b = document.getElementById('print-tc'), r = b.getBoundingClientRect(); return { none: b.dataset.none, dis: b.getAttribute('aria-disabled'), op: Number(getComputedStyle(b).opacity), x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      if (device.touch) await P.touchscreen.tap(btnOff.x, btnOff.y); else await P.mouse.click(btnOff.x, btnOff.y);
      await waitFrames(P, 6);
      const afterOff = await P.evaluate(() => ({ open: !document.getElementById('tc-pop').hidden, note: (document.getElementById('key-note') || {}).textContent || '', noops: window.__noops.slice() }));
      if (!(btnOff.none === '1' && btnOff.dis === 'true' && btnOff.op < 0.6 && !afterOff.open && afterOff.note === 'No offsets here' && afterOff.noops.includes('print-tc:none'))) {
        bad(`532 grey #print-tc: ${JSON.stringify({ btnOff, afterOff })}`);
      }
      await P.evaluate((print) => window.orbiflow.setPrint(print), print); await waitFrames(P, 4);
      // (five colors by permutations, as an address can say them, unlock #print-tc so the user can view or Clear; in Jets the card says why they are not on the picture, in Clocks no Index footer text)
      await P.evaluate(() => window.orbiflow.tc('p5.12340.30214'));
      await waitFrames(P, 4);
      await openCard(P, device);
      if (print === 'jets') {
        await P.waitForFunction(() => /^Too many different copies/.test((document.getElementById('tc-note') || {}).textContent || ''), null, { timeout: 6000 }).catch(() => null);
      } else {
        await P.waitForFunction(() => window.orbiflow.clocks().index === 60, null, { timeout: 6000 }).catch(() => null);
      }
      const p = await read(P);
      const okFive = print === 'clocks' ? (p.index === 60 && p.note === '') : /^Too many different copies/.test(p.note);
      if (!(p.open && p.gens === 2 && p.box && p.clear === 'on' && p.gray.join() === '2,3,4' && okFive)) bad(`532 with five colors on: open ${p.open}, index ${p.index}, "${p.note}", ${p.gens} generators, Clear ${p.clear || 'away'}`);
      else { await tap(P, device, '#tc-pop [data-act="none"]'); await waitFrames(P, 6); const q = await read(P), w = wrong(has.get('532'), q); if (w || q.text) bad(`532 after Clear: ${w} ${q.text}`); }
      const t = await read(P);
      // (7•: a seventh of a turn, and a press on it is taken)
      await P.evaluate(() => window.orbiflow.tcCard(false)); await P.fill('#custom-in', '7.'); await P.waitForFunction(() => /^7/.test(window.orbiflow.state().sig), null, { timeout: 6000 }).catch(() => null); await rest(P);
      await openCard(P, device); await tap(P, device, '#tc-tab-time');
      const s0 = await read(P), w7 = wrong(has.get('7.'), s0);
      if (w7) bad(`7•: ${w7}`);
      else {
        await tap(P, device, '#tc-pop [data-act="time"][data-gen="0"][data-val="1"]');
        await P.waitForFunction(() => (window.orbiflow.state().print === 'clocks' ? window.orbiflow.clocks().index : window.orbiflow.tc().index) === 7, null, { timeout: 10000 }).catch(() => null);
        const s1 = await read(P);
        if (s1.text !== 't7.1' || s1.index !== 7) bad(`7•, a seventh pressed: ${s1.text || 'nothing on'}, ${s1.index} kinds of copy`);
      }
      // (333: two colors have no coloring. The press on the gray 2 is told so, and goes into the record of presses that changed nothing)
      await P.evaluate(() => { window.orbiflow.tc(''); window.orbiflow.tcCard(false); }); await P.fill('#custom-in', '333'); await P.waitForFunction(() => window.orbiflow.state().sig === '333', null, { timeout: 6000 }).catch(() => null); await rest(P);
      await openCard(P, device); await tap(P, device, '#tc-tab-color');
      const n0 = await read(P), w333 = wrong(has.get('333'), n0);
      if (w333) bad(`333: ${w333}`);
      await P.evaluate(() => { window.__noops = []; });
      const two = await P.evaluate(() => { const r = document.querySelector('#tc-pop .tc-chip[data-act="n"][data-val="2"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      if (device.touch) await P.touchscreen.tap(two.x, two.y); else await P.mouse.click(two.x, two.y);
      await waitFrames(P, 6);
      const n1 = await read(P), heard = await P.evaluate(() => window.__noops.join());
      if (!(n1.on === 3 && n1.note === 'No coloring of this surface in 2 colors.' && heard === 'tc-n:none')) bad(`333, the gray 2 pressed: "${n1.note}", at ${n1.on}, recorded ${heard || 'nothing'}`);
      said.push(`${device.id} ${print} ${t.h} px`);
      await xc.close();
    }
    ok(rows.length === 0 && said.length === 6, `by hand, on the phone, the iPad and the laptop, in both prints: on 532 the key opens the tab Coupled, and in the Scrolls it is gray and says why; both halves are the tabs, the cross and "${NONE}", and a coloring that an address puts on can be read and cleared; 7• has its sevenths, and one pressed is on the picture; on 333 the gray 2 of the colors says why when it is pressed`,
      rows.length ? rows.slice(0, 6).join(' | ') : `(the card on 532: ${said.join('; ')})`);
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);
