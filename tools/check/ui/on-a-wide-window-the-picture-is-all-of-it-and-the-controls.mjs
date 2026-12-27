import { contextOf } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';
import { standHelpers } from '../helpers/stand-helpers.mjs';

for (const host of ['pages', 'frame']) {
  section(`his notes of Fri 11 Dec 2026, 16:38 and 18:24: on a wide window the picture is all of it and the controls stand on a card over its top right corner ("use the whole space ... the OrbiFlow control can be on the top right"); ${host === 'pages' ? 'the laptop and the iPad' : 'the same in Spacesheep\'s frame'}: every pane, with everything that opens over it`, async () => {
    const err0 = errors.length, { wide, near, outOfLine, strayed, px, addLine, look, pressWith, still, OPENS, PANES, THREE, up } = standHelpers();
    const whole = [], moved = [], covers = [], stays = [], card = [], presses = [], twins = [], strips = [], crooked = [], lines = [], said = [];
    let looked = 0, opened = 0;
    for (const device of wide(host)) {
      const touch = device.touch, { ctx: xc, page: P } = await openBare({ ...contextOf(device), colorScheme: 'dark' }, 'k=3333&chart=uhp&print=jets');
      const press = pressWith(P, touch);
      if (host === 'frame') await addLine(P);
      let first = null;
      const pane = async (name) => {
        await rest(P); await still(P);
        const g = await look(P), dec = !!g.side, at = `${device.id}, ${name}`;
        looked++;
        if (!first) { first = g; said.push(`${device.id} ${px(g.pic)}`); }
        // (the picture: the window; with the scissors on, all of it but the column)
        if (!(Math.abs(g.pic.l) <= 1 && Math.abs(g.pic.t) <= 1 && Math.abs(g.pic.b - g.H) <= 1 && (dec ? g.pic.r > 0.68 * g.W && g.pic.r <= g.field.l && near(g.side, { l: g.pic.r, t: g.side.t, r: g.W, b: g.side.b }, 24) : Math.abs(g.pic.r - g.W) <= 1) && g.sideways <= 0 && g.down <= 0 && !(g.line && g.line.seen))) whole.push(`${at}: ${px(g.pic)} in a window of ${g.W}×${g.H}, scrolls ${g.sideways} sideways and ${g.down} down${g.line && g.line.seen ? ', the viewer\'s line across it at ' + Math.round(g.line.t) : ''}`);
        if (!(near(g.full, first.full) && near(g.field, first.field) && near(g.tabs, first.tabs) && g.full && Math.abs(g.full.r - (g.card || first.card || { r: g.W }).r) <= 12)) moved.push(`${at}: the full-screen key ${px(g.full)} (${px(first.full)} on the pattern), the field ${px(g.field)} (${px(first.field)})`);
        for (const u of g.under) covers.push(`${at}: ${u}`);
        if (!dec && !(g.card && g.beside.every((b) => b === 'picture') && g.onCard !== 'picture')) presses.push(`${at}: ${g.card ? `left of the card, under it and in the middle of the picture a press lands on ${g.beside.join(', ')}; on the card's own ground on ${g.onCard}` : 'no card'}`);
        if (dec && strayed(g)) twins.push(`${at}: ${strayed(g)}`);
        { const o = await outOfLine(P); if (o) crooked.push(`${at}: ${o}`); }
        return g;
      };
      const opens = async (name, only = null) => {
        for (const [what, key, how, sel] of OPENS) {
          if ((only && !only.includes(what)) || !(await up(P, key))) continue;
          await how(P, press); await P.waitForTimeout(240); await still(P);
          const at = `${device.id}, ${name}, ${what}`, g = await look(P), f = g.floats.filter((x) => !/^(key-note|custom-pop)$/.test(x.name));
          opened++;
          if (!(await up(P, sel)) || !f.length) { covers.push(`${at}: it did not open`); continue; }
          // (the catalogue is a sheet over the page, its own keys on it: the keys behind it are the page's, and deaf)
          for (const x of f) if (x.out || (x.covers.length && what !== 'the catalogue')) covers.push(`${at}: ${px(x)}${x.out ? ' leaves the window' : ''}${x.covers.length ? ' lies on ' + x.covers.join(', ') : ''}`);
          for (const u of g.under) covers.push(`${at}: ${u}`);
          // (a tap outside: on the picture beside it; with the scissors on, where the picture chooses, on the title)
          const dec = !!g.side, x = what === 'the ⓘ' || what === 'the catalogue' ? [10, 10] : dec ? [g.field.l + 30, g.field.t - 22] : [g.W * 0.3, g.H * 0.6];
          if (touch) await P.touchscreen.tap(...x); else await P.mouse.click(...x);
          const goes = () => P.waitForFunction((s) => { const el = document.querySelector(s); return !el || el.hidden || !el.getClientRects().length || !!(el.closest('dialog') && !el.closest('dialog').open); }, sel, { timeout: 4000 }).then(() => true, () => false);
          // (Play's card stays under a hand on the picture, and has a key of its own to put it away: his notes of Wed 16 Dec 2026, 09:52, "keep that selector there until I press play again" and "have a little dismiss button")
          if (sel === '#path-pop') {
            await waitFrames(P, 12);
            const stood = await up(P, sel);
            if (stood) await press('#path-close');
            if (!stood || !(await goes())) card.push(`${at}: ${stood ? 'its own key leaves it' : 'it went at the tap'}`);
          } else if (!(await goes())) stays.push(at);
          if (await up(P, sel)) await P.keyboard.press('Escape');
          await rest(P);
        }
      };
      for (const [name, go] of PANES) {
        if (go) await go(P, press);
        const g = await pane(name);
        // (the strip of each guest: its keys from the left; and the scissors, which stay in the bar)
        if (name === 'Unfold' || name === 'Zip it up') strips.push(await P.evaluate(() => {
          const controls = [...document.querySelectorAll('.guest:not([hidden]) .jbar > *, .guest-keys > button')];
          const order = controls.filter((e) => e.getClientRects().length)
            .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)
            .map((e) => {
              if (e.classList.contains('jrail')) return 'rail';
              if (e.classList.contains('jask')) return 'ask';
              if (e.classList.contains('jkey')) return 'next';
              return [...e.querySelectorAll('svg')].find((svg) => svg.getClientRects().length)?.getAttribute('class');
            }).join(' ');
          return { dec: document.getElementById('dec').checkVisibility({ visibilityProperty: true }), order };
        }));
        await opens(name, name === 'the Surface' || name === 'the scissors, no cut' ? ['the ⓘ'] : null);
        if (name === 'the pattern') {
          // the whole screen, and back; the line of figures put away (D), and back: each pane as it was
          await press('#full-btn'); await rest(P);
          const f = await look(P);
          if (!(near(f.pic, { l: 0, t: 0, r: f.W, b: f.H }) && f.under.every((u) => !/^full-exit/.test(u)))) whole.push(`${device.id}, full screen: ${px(f.pic)} in ${f.W}×${f.H}`);
          // (the line of the meter comes up there with the Tab key, which goes to it. Until Fri 25 Dec 2026 it was 0 px wide on these windows)
          const line = await P.evaluate(() => { const r = document.getElementById('fps-meter').getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), w: Math.round(r.width) }; });
          if (!(line.w >= 100 && line.l >= 0 && line.t >= 0)) lines.push(`${device.id}: ${line.w} px wide at ${line.l}, ${line.t}`);
          await P.keyboard.press('Escape'); await P.waitForFunction(() => !document.documentElement.classList.contains('full')); await rest(P);
          await pane('the pattern, back from full screen');
          await P.keyboard.press('d'); await waitFrames(P, 3);
          const d = await look(P);
          if (!(near(d.pic, g.pic) && d.full && Math.abs(d.full.l - g.full.l) <= 1 && d.under.length === 0)) moved.push(`${device.id}, the line of figures put away: the key ${px(d.full)}, the picture ${px(d.pic)}`);
          await P.keyboard.press('d'); await pane('the pattern, the line of figures back');
        }
      }
      await xc.close();
      const { ctx: xt, page: T } = await openBare({ ...contextOf(device), colorScheme: 'light' }, THREE + '&theme=light');
      // (three cuts, the light page, which an address asks for: the column is as full as it gets)
      if (host === 'frame') await addLine(T);
      await T.evaluate(() => window.orbiflow.setDecompose(true)); await rest(T); await still(T);
      const g3 = await look(T), press3 = pressWith(T, touch);
      looked++;
      if (!(Math.abs(g3.pic.l) <= 1 && Math.abs(g3.pic.t) <= 1 && Math.abs(g3.pic.b - g3.H) <= 1 && g3.pic.r > 0.68 * g3.W && g3.sideways <= 0 && g3.down <= 0)) whole.push(`${device.id}, three cuts: ${px(g3.pic)} in ${g3.W}×${g3.H}, scrolls ${g3.down} down`);
      if (!(near(g3.full, first.full) && near(g3.field, first.field))) moved.push(`${device.id}, three cuts: the full-screen key ${px(g3.full)}, the field ${px(g3.field)}`);
      for (const u of g3.under) covers.push(`${device.id}, three cuts: ${u}`);
      if (strayed(g3)) twins.push(`${device.id}, three cuts: ${strayed(g3)}`);
      { const o = await outOfLine(T); if (o) crooked.push(`${device.id}, three cuts: ${o}`); }
      for (const [what, , how, sel] of OPENS.filter((o) => /prints|views|Color/.test(o[0]))) {
        await how(T, press3); await T.waitForTimeout(240); await still(T);
        const g = await look(T), f = g.floats;
        opened++;
        if (!(await up(T, sel)) || !f.length) covers.push(`${device.id}, three cuts, ${what}: it did not open`);
        for (const x of f) if (x.out || x.covers.length) covers.push(`${device.id}, three cuts, ${what}: ${px(x)}${x.out ? ' leaves the window' : ''}${x.covers.length ? ' lies on ' + x.covers.join(', ') : ''}`);
        await T.keyboard.press('Escape'); await waitFrames(T, 3);
      }
      await xt.close();
    }
    const list = (v) => (v.length ? `${v.length}: ${v.slice(0, 6).join('; ')}` : '');
    ok(whole.length === 0 && looked >= 24, 'in every pane (the pattern, the Surface, Unfold, Zip it up, the scissors with none, one and three cuts) the picture is the whole window from edge to edge, with the scissors on all of it but the column of keys; full screen is the whole screen, and back it is as it was; nothing scrolls, the cuts\' cards and their sliders are all in sight', whole.length ? list(whole) : `(${said.join('; ')})`);
    ok(lines.length === 0, 'on the full screen the line of the meter has its width', list(lines));
    ok(moved.length === 0, 'the full-screen key stands at the right end of its row, and it, the field and the two tabs at one place in every pane', list(moved));
    ok(covers.length === 0 && opened >= 40, 'nothing that opens (the prints with the viscosity, the views, Time + Color, Play\'s card, the question mark of Unfold, the ⓘ, the catalogue) lies on a key or leaves the window, and no key in any pane is under anything', covers.length ? list(covers) : `(${opened} opened)`);
    ok(stays.length === 0, 'a tap outside puts each of them away', list(stays));
    ok(presses.length === 0, 'a press beside the card, under it or in the middle of the picture reaches the picture; one on the card\'s own ground does not', list(presses));
    ok(card.length === 0, 'Play\'s card stays under a tap on the picture, and goes at its own key', list(card));
    ok(twins.length === 0, 'with the scissors on, and both pictures up, the round arrow of each stands on its own picture: no two of them together in the column', list(twins));
    // (the scissors went out of the bar while a guest was up until Thu 24 Dec 2026. His note of that day, 11:03: "When I start unfolding, the cut button disappears and is replaced
    // by the layers. I need a better location for the cut button, so I can always activate it". What a press on them does there: the section of that note)
    ok(strips.length === 2 * wide(host).length && strips.every((s) => s.dec)
      && strips.every((s, i) => s.order === (i % 2 ? 'next rail ic-zip ic-unf' : 'next rail ask ic-zip ic-unf')),
      'Unfold and Zip keep the play key and rail on the left, then the optional help key and the same Zip and Unfold order. The scissors stay in the bar.',
      `(${[...new Set(strips.map((s) => s.order + (s.dec ? '' : ' without the scissors')))].join(', ')})`);
    ok(crooked.length === 0, 'all that stands in the column begins at one edge, and with the scissors on ends at one; over the picture the line of figures has the card for its ground and no strip of another shade', list(crooked));
    ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
  }, 70);
}
