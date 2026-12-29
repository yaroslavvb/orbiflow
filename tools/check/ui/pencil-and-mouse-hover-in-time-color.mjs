import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare } from '../harness.mjs';

// n-1212-181541. Episode 13567, with marks off. A row number alone is no proof the generator is visible.
section('his note of Sat 12 Dec 2026, 18:15: Pencil and mouse hover in Time + Color', async () => {
  const err0 = errors.length;
  const view = 'k=22x&e=2&print=clocks&marks=0&v=-24.7932111_-48.8224365_0&eye=-0.419_0.342_1.305_-0.84&dec=0';
  for (const [device, print] of [['ipad-chrome', 'clocks'], ['laptop', 'jets']]) {
    const opts = contextOf(pickDevices(device)[0]);
    const { ctx, page: P } = await openBare(opts, view.replace('print=clocks', 'print=' + print));
    const press = (sel) => opts.hasTouch ? P.tap(sel) : P.click(sel);
    await press('#print-tc');
    await P.waitForSelector('.tc-gen');
    const cdp = await ctx.newCDPSession(P);
    const move = async (kind, selector) => {
      const b = selector && await P.locator(selector).boundingBox();
      const x = b ? b.x + b.width / 2 : 6, y = b ? b.y + b.height / 2 : 6;
      if (kind === 'mouse') await P.mouse.move(x, y);
      else await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', pointerType: 'pen', x, y, buttons: 0 });
      await waitFrames(P, 2);
      return P.evaluate(() => {
        const { card, over } = window.orbiflow.tc(), c = document.getElementById('tc-over');
        const data = !c.hidden && c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        let ink = false;
        if (data) for (let i = 3; i < data.length; i += 4) if (data[i] > 40) { ink = true; break; }
        return { row: card.hover, pinned: card.pinned, type: over.type, ink, on: over.on };
      });
    };
    const name = '.tc-gen[data-gen="0"] .tc-name';
    for (const [mode, control] of [['Coupled', '.tc-chip'], ['Time', '.tc-chip'], ['Color', '.tc-chip'], ['permutation', '.tc-pchip']]) {
      if (mode === 'Coupled') await press('#tc-tab-coupled');
      if (mode === 'Time') await press('#tc-tab-time');
      if (mode === 'Color') await press('#tc-tab-color');
      if (mode === 'permutation') await press('#tc-generic');
      const before = await P.evaluate(() => window.orbiflow.tc().text);
      for (const kind of ['pen', 'mouse']) {
        const a = await move(kind, name);
        const b = await move(kind, '.tc-gen[data-gen="1"] ' + control + ':first-of-type');
        const off = await move(kind, null);
        const unchanged = await P.evaluate((text) => window.orbiflow.tc().text === text, before);
        ok(a.row === 0 && a.type === 'turn' && a.ink && b.row === 1 && b.type === 'glide' && b.ink
          && off.row === -1 && off.pinned === -1 && !off.on && !off.ink && unchanged,
          device + ' ' + print + ' ' + mode + ': ' + kind + ' hover draws the turn then the glide, leaving clears both without a selection',
          JSON.stringify([a, b, off]));
      }
    }
    if (opts.hasTouch) {
      // A tap's expiry must remove its own pin even if a different pointer is now over a row.
      await P.tap(name);
      const tapped = await P.evaluate(() => window.orbiflow.tc().card.pinned);
      await P.click('#tc-tab-time'); // changing input must not cancel the tap's timeout
      const over = await move('pen', '.tc-gen[data-gen="1"] .tc-name');
      await P.waitForFunction(() => window.orbiflow.tc().card.pinned === -1, null, { timeout: 4500 });
      const after = await P.evaluate(() => window.orbiflow.tc().card.hover);
      const gone = await move('pen', null);
      ok(tapped === 0 && over.row === 1 && over.ink && after === 1 && !gone.on,
        'a finger tap expires without clearing a newer Pencil hover', JSON.stringify({ tapped, over, after, gone }));
    } else {
      // Focusing the active permutation chip via Tab shows the generator over the picture.
      await P.locator('.tc-gen[data-gen="0"] .tc-pchip[aria-checked="true"]').focus();
      await P.keyboard.press('Tab');
      await waitFrames(P, 2);
      const key = await P.evaluate(() => window.orbiflow.tc());
      await P.keyboard.press('Escape');
      const closed = await P.evaluate(() => window.orbiflow.tc());
      ok(key.card.hover === 1 && key.over.type === 'glide' && !closed.card.open && !closed.over.on,
        'after hovering, keyboard focus shows the generator and Escape clears it');
    }
    await ctx.close();
  }
  ok(errors.length === err0, 'no error on the page during hover', errors.slice(err0, err0 + 3).join(' | '));
}, 6);
