import path from 'node:path';
import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { here, section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';

// His notes of Wed 16 Dec 2026, on 2222 with the Surface in front. 14:12: "I need another cut button in the main
// OrbiFlow pane …"; and 14:14, which takes that back: "ignore the previous suggestion. I think it's basically because
// I selected the two things. So the behavior should be: after I select the two corners and I click cut, it unselects
// them. So, yeah, this will make things less confusing."
//
// What his own session did (the telemetry of those minutes): Cut at 14:13:05 let go of the two it cut between, as it
// always had; eighteen seconds on, two taps chose the two points again, and they stood lit, with the Cut key gray,
// through the note. So the rule he states is the page's, and this section holds it over its class: every surface of
// the catalogue on which a cut can be made, cut all the way, one cut at a time; the two chosen in the row and in the
// picture; Cut pressed by its key under a mouse and under a finger, and by the letter C; with the pattern in front
// and with the Surface in front.
//
// What a tap on a feature does once no cut is left is not this section's: it points the feature out, as since
// Sun 29 Nov 2026 ("six cone points …" holds that: "a tap on one still points it out, and the page says that nothing
// is left to cut"). On Thu 17 Dec 2026 a guard that let such a tap choose nothing was written here and taken out
// again the same day: the older sections said what it took away (LESSONS.md, section 2). Whether he wants it is his
// to say (DESIGN_PRINCIPLES.md, "His to decide").
const look = (P) => P.evaluate(() => {
  const s = window.orbiflow.state();
  const feats = [...document.querySelectorAll('#feats .feat')].filter((b) => !b.dataset.cut);
  return {
    feats: feats.map((b) => ({ key: b.dataset.key, name: (b.textContent || '').trim(), on: b.getAttribute('aria-pressed') === 'true', inside: b.dataset.inside === '1', off: b.disabled, seen: b.getClientRects().length > 0 })),
    lit: [...document.querySelectorAll('#feats .feat')].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => (b.textContent || '').trim()).join(' '),
    sel: s.sel.join(' '), s: (s.address.match(/(?:^|&)s=[^&]*/) || [''])[0], cutOff: document.getElementById('cut').disabled, cuts: (s.cuts || []).length, sig: s.sig,
  };
});
/** A css pixel of the main picture where a tap would choose the feature `key` (null: none in sight). */
const spotOf = (P, key) => P.evaluate((key) => {
  const c = document.getElementById('c2'), b = c.getBoundingClientRect();
  for (let y = b.height * 0.15; y < b.height * 0.85; y += 5) for (let x = b.width * 0.15; x < b.width * 0.85; x += 5) {
    if (window.orbiflow.hit(x, y) === key) return { x: b.left + x, y: b.top + y };
  }
  return null;
}, key);
const none = (a) => a.sel === '' && a.lit === '' && a.s === '';

section('his note of Wed 16 Dec 2026, 14:14 ("after I select the two corners and I click cut, it unselects them"): two features and Cut leave nothing chosen, on every surface of the catalogue that takes a cut, however the two are chosen and however Cut is pressed', async () => {
  const err0 = errors.length;
  const desk = contextOf(pickDevices('laptop')[0]), pad = contextOf(pickDevices('ipad-chrome')[0]);

  // 1. The catalogue's own surfaces (famous-data.js): the ones on which a cut can be made as they open, by the rule
  //    the page's Cut key goes by (page-words.js, cutLeft). Each is cut all the way, a pair of the row's keys at a time.
  const FAM = (await import(path.join(here, '..', 'src', 'famous-data.js'))).FAMOUS;
  const { makeModel, piecesOf } = await import(path.join(here, '..', 'src', 'model.js'));
  const takesCut = (sig) => { const m = makeModel(sig); return ((m.kind === 'H' && !m.st.mirrorDouble && !m.st.elementary) || (m.kind === 'E' && !m.euclid)) && piecesOf(m).some((p) => (p.ends || []).length >= 4); };
  const LIST = FAM.entries.map((e) => e.ascii).filter((sig) => { try { return takesCut(sig); } catch { return false; } });
  ok(LIST.length >= 20 && LIST.includes('2222') && LIST.includes('3333') && LIST.includes('oo'), 'the catalogue has its surfaces that take a cut: his 2222 among them', `(${LIST.length}: ${LIST.join(' ')})`);
  {
    const { ctx, page: P } = await openBare(desk, 'k=2222&print=chain&dec=1');
    await rest(P).catch(() => {});
    const bad = [], told = [], refusals = [];
    let cutsMade = 0;
    for (const sig of LIST) {
      await P.evaluate((h) => { location.hash = h; }, 'k=' + sig + '&print=chain&dec=1');
      await P.waitForFunction((k) => { const s = window.orbiflow.state(); return s.address.split('&')[0] === k && s.dec && !s.moving && document.querySelectorAll('#feats .feat').length >= 3; }, 'k=' + sig, { timeout: 15000 }).catch(() => {});
      await waitFrames(P, 3);
      const a0 = await look(P);
      let made = 0;
      for (let round = 0; round < 24; round++) {
        // (the pairs of the row's keys for which the page lights Cut)
        const lit = await P.evaluate(async () => {
          const frames = (n) => new Promise((r) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); });
          const keys = () => [...document.querySelectorAll('#feats .feat')].filter((b) => b.dataset.inside !== '1' && !b.disabled && b.getClientRects().length);
          const names = keys().map((b) => b.dataset.key), out = [];
          for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
            const by = (k) => keys().find((b) => b.dataset.key === k);
            window.orbiflow.choose(null);
            const x = by(names[i]), y = by(names[j]);
            if (!x || !y) continue;
            x.click(); await frames(1); y.click(); await frames(2);
            if (!document.getElementById('cut').disabled) out.push([names[i], names[j]]);
          }
          window.orbiflow.choose(null);
          return out;
        });
        if (!lit.length) break;
        // (the first of them that Cut takes. A cut the page cannot make exactly, on a surface cut far along, is refused
        //  in words, and the two stay chosen for another try: that is no cut, and the next pair is tried)
        let cut = false;
        for (const pair of lit) {
          const b = await P.evaluate(async ([x, y]) => {
            const frames = (n) => new Promise((r) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); });
            const by = (k) => [...document.querySelectorAll('#feats .feat')].find((el) => el.dataset.key === k);
            window.orbiflow.choose(null);
            by(x).click(); await frames(1); by(y).click(); await frames(2);
            const s = window.orbiflow.state();
            return { sel: s.sel.join(' '), s: (s.address.match(/(?:^|&)s=[^&]*/) || [''])[0], cuts: (s.cuts || []).length };
          }, pair);
          await P.evaluate(() => document.getElementById('cut').click());
          await waitFrames(P, 2);
          const atOnce = await look(P), said = await P.evaluate(() => (document.getElementById('status').textContent || '').trim());
          if (atOnce.cuts === b.cuts) {
            refusals.push(`${sig}, ${pair.join(' and ')}: "${said}"`);
            if (!said) bad.push(`${sig}: Cut was lit for ${pair.join(' and ')}, made no cut and said nothing`);
            if (atOnce.sel !== b.sel) bad.push(`${sig}: a cut that was refused changed what is chosen (${b.sel} to ${atOnce.sel || 'nothing'})`);
            continue;
          }
          await rest(P).catch(() => {});
          const after = await look(P);
          made++;
          cut = true;
          if (b.sel.split(' ').filter(Boolean).length !== 2 || !b.s) bad.push(`${sig}: before Cut ${b.sel || 'nothing'} was chosen (${b.s || 'no s= in the address'})`);
          if (after.cuts !== b.cuts + 1) bad.push(`${sig}: Cut between ${pair.join(' and ')} made ${after.cuts - b.cuts} cuts`);
          if (!none(atOnce)) bad.push(`${sig}: straight after Cut ${atOnce.sel || atOnce.lit || atOnce.s} is still chosen`);
          if (!none(after)) bad.push(`${sig}: with the cut's motion over ${after.sel || after.lit || after.s} is chosen`);
          break;
        }
        if (!cut) break;
      }
      await P.evaluate(() => window.orbiflow.choose(null));
      cutsMade += made;
      told.push(`${sig} ${made}`);
      if (!made) bad.push(`${sig}: no pair of its keys could be cut (${a0.feats.map((f) => f.name).join(' ')})`);
    }
    ok(bad.length === 0 && cutsMade >= LIST.length, 'on each of them, cut all the way: two keys of the row and Cut make the cut and leave nothing chosen, in the row, in the page and in the address, at once and when the cut\'s motion is over; a cut the page cannot make is refused in words and leaves the two as they were',
      (bad.length ? bad.slice(0, 6).join('; ') + ' | ' : '') + `(${cutsMade} cuts: ${told.join(', ')}; refused in words ${refusals.length}${refusals.length ? ': ' + refusals.slice(0, 2).join('; ') : ''})`);
    await ctx.close();
  }

  // 2. The hands: the two chosen in the row or in the picture; Cut by its key under a mouse, under a finger, and by
  //    the letter C; the pattern in front, and the Surface in front as in his view.
  const VIEWS = [
    ['2222, the Surface in front (his view)', 'k=2222&print=scrolls&marks=0&tab=surface&dec=1', false],
    ['2222, the pattern', 'k=2222&print=jets&dec=1', true], ['3333', 'k=3333&print=jets&dec=1', true], ['o22', 'k=o22&print=weave&dec=1', true],
  ];
  const HANDS = [['a mouse on the row, Cut by its key', desk, 'row', 'key'], ['a mouse in the picture, Cut by the letter C', desk, 'picture', 'c'], ['a finger on the row, Cut by its key', pad, 'row', 'key'], ['a finger in the picture, Cut by its key', pad, 'picture', 'key']];
  let inPicture = 0;
  for (const [name, hash, hasPicture] of VIEWS) {
    for (const [hand, opts, where, how] of HANDS) {
      if (where === 'picture' && !hasPicture) continue;
      const { ctx, page: P } = await openBare(opts, hash);
      await rest(P).catch(() => {});
      const a = await look(P), free = a.feats.filter((f) => f.seen && !f.inside && !f.off);
      const press = (sel) => (opts.hasTouch ? P.tap(sel) : P.click(sel));
      let picked = null, after = null, used = 0, last = '';
      // (the first pair Cut takes, chosen by this hand)
      search: for (let i = 0; i < free.length; i++) for (let j = i + 1; j < free.length; j++) {
        await P.evaluate(() => window.orbiflow.choose(null));
        for (const f of [free[i], free[j]]) {
          if (where === 'row') await press('#feats .feat[data-key="' + f.key + '"]');
          else {
            const spot = await spotOf(P, f.key);
            if (!spot) continue search;
            // (one that the pair before began with too, where nothing else was pressed since: within half a second the two are a zoom, src/two-taps.js)
            if (last === f.key) await P.waitForTimeout(600);
            if (opts.hasTouch) await P.touchscreen.tap(spot.x, spot.y); else await P.mouse.click(spot.x, spot.y);
            used++; last = f.key;
          }
          await waitFrames(P, 3);
        }
        picked = await look(P);
        if (!picked.cutOff) break search;
        picked = null;
      }
      if (picked) {
        if (how === 'c') await P.keyboard.press('c'); else await press('#cut');
        await waitFrames(P, 2);
        const atOnce = await look(P);
        await rest(P).catch(() => {});
        after = await look(P);
        after.atOnce = none(atOnce);
        if (where === 'picture') inPicture += used ? 1 : 0;
      }
      ok(picked && picked.sel.split(' ').filter(Boolean).length === 2 && after && after.atOnce && none(after) && after.cuts === a.cuts + 1,
        `${name}, ${hand}: the cut is made and nothing stays chosen`,
        JSON.stringify({ feats: a.feats.map((f) => f.name).join(' '), picked: picked && { sel: picked.sel, s: picked.s }, after: after && { sel: after.sel, lit: after.lit, s: after.s, cuts: after.cuts, atOnce: after.atOnce } }));
      await ctx.close();
    }
  }
  ok(inPicture >= 5, 'the hands found their two features in the picture itself', String(inPicture));
  ok(errors.length === err0, 'no error on the page', errors.slice(err0, err0 + 3).join(' | '));
}, 12);
