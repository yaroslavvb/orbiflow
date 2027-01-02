import { DEVICES, contextOf } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, state, rest } from '../harness.mjs';

// His note of Sun 13 Dec 2026, 09:00 (n-1213-090043): "when I type an OrbiFault spec there, click away, and then click back at it to append, it actually replaces the whole thing. Instead, I should be able to, append to
// it and press backspace." Until then the field offered its whole name to be typed over, by a selection on a desk (Sun 6 Dec, 16:48), dimmed on a touch screen, and since his note of Sat 12 Dec, 17:28 (n-1212-172844: "when I
// click back and press backspace, it deletes the whole thing. Instead, it should, let me edit the thing I've entered") Backspace alone edited that offer.
// The class: each way back into the field (a finger or a mouse, beside the name and on it; the Tab key) times what is done there next, on each of his screens. (Every way in, in the order that each browser tells of it, with what
// one does right after it: test/name-field.test.js, on the whole page in Node.)
section('his notes of Sat 12 Dec 2026, 17:28, and Sun 13 Dec, 09:00: back in the signature field the caret stands at the end of the name, and every key edits what is there', async () => {
  const err0 = errors.length, bad = { came: [], edits: [], anew: [], mouse: [] }, count = { came: 0, edits: 0, anew: 0, mouse: 0 };
  for (const device of DEVICES) {
    const { page: P } = await openBare({ ...contextOf(device), colorScheme: 'dark' }, 'k=3333&print=quotient');
    await rest(P); await P.waitForFunction(() => performance.now() > 1200);              // (in its first 0.6 s the page takes a field that is left for a press on the pad of signs)
    const field = () => P.evaluate(() => { const f = document.getElementById('custom-in'), b = f.getBoundingClientRect(), pad = document.getElementById('sig-pad'); return { value: f.value, sel: `${f.selectionStart},${f.selectionEnd}`, in: document.activeElement === f, dim: getComputedStyle(f).color !== getComputedStyle(document.querySelector('.top h1')).color, pad: !pad.hidden, x: b.left, y: b.top + b.height / 2, w: b.width }; });
    const is = (kind, good, what, f) => { count[kind]++; if (!good) bad[kind].push(`${device.id}, ${what}: "${f.value}", ${f.sel}${f.in ? '' : ', not in the field'}${f.dim ? ', dimmed' : ''}`); };
    const at = await field(), press = (x) => (device.touch ? P.touchscreen.tap(x, at.y) : P.mouse.click(x, at.y)), onName = at.x + 14, beside = at.x + 0.45 * at.w;
    const type = async (c) => { if (device.touch) await P.tap(`#sig-pad [data-pad="${{ Backspace: 'back' }[c] ?? c}"]`); else await P.keyboard.press({ '∗': 's' }[c] ?? c); await waitFrames(P, 2); };
    const leave = async () => { if (device.touch) await P.tap('#sig-pad [data-pad="done"]'); else await P.click('.top h1'); await waitFrames(P, 2); };
    // (a finger is not so fine that it could mean a place between two signs: it comes to the end from the name too. A second tap puts the caret where it is)
    const WAYS = [['beside the name', () => press(beside)], ...(device.touch ? [['on the name', () => press(onName)]] : [])];
    for (const [what, go] of WAYS) {
      await go(); await waitFrames(P, 4);
      const came = await field(), name = came.value, end = `${name.length},${name.length}`;
      is('came', came.in && came.sel === end && !came.dim && came.pad === device.touch, what, came);
      await type('2'); const more = await field();
      await type('Backspace'); const same = await field();
      await type('Backspace'); await rest(P); const less = await field();
      is('edits', more.value === `${name}2` && same.value === name && less.value === name.slice(0, -1) && (await state(P)).sig === less.value, `${what}, a 2 and Backspace twice`, less);
      await leave(); const gone = await field();
      is('edits', !gone.in && gone.value === less.value && !gone.pad, `${what}, and left`, gone);
      await go(); await waitFrames(P, 4); await type('3'); await leave();
      is('edits', (await field()).value === name, `${what}, back and a 3`, await field());
    }
    // the Tab key, of a keyboard that is plugged in too: it comes from the book's key, the other way round, past the cost where there is one
    await P.focus('#famous-key'); await P.keyboard.press('Shift+Tab'); if (await P.evaluate(() => document.activeElement.id === 'sig-cost')) await P.keyboard.press('Shift+Tab'); await waitFrames(P, 4);
    const tab = await field();
    is('came', tab.in && tab.sel === '4,4' && !tab.dim, 'the Tab key', tab);
    await P.keyboard.press('ArrowLeft'); await P.keyboard.type('2'); await waitFrames(P, 2);
    is('edits', (await field()).value === '33323', 'the Tab key, an arrow and a 2', await field());
    await P.keyboard.press('Backspace'); await P.keyboard.press('Escape'); await waitFrames(P, 2); await rest(P);
    is('edits', (await field()).value === '3333' && !(await field()).in, 'Backspace, and Escape leaves it', await field());

    // quite another name: on the pad with one hold of Delete, on a desk with three clicks, or with the keys that select all
    if (device.touch) {
      await press(beside); await waitFrames(P, 4);
      const key = await P.locator('#sig-pad [data-pad="back"]').boundingBox(), cdp = await P.context().newCDPSession(P);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: key.x + key.width / 2, y: key.y + key.height / 2, id: 1 }] });
      await P.waitForFunction(() => document.getElementById('custom-in').value === '', null, { timeout: 4000 }).catch(() => null);
      const held = await field(), sig = (await state(P)).sig;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await waitFrames(P, 3);
      const up = await field();
      is('anew', held.value === '' && sig === '3333' && up.value === '' && up.in && up.pad, 'Delete held, and let go', up);
      for (const c of '∗632') await type(c);
    } else {
      await P.mouse.click(beside, at.y, { clickCount: 3 }); await waitFrames(P, 2);
      const all = await field();
      is('anew', all.sel === '0,4', 'three clicks', all);
      await P.keyboard.type('237'); await rest(P);
      is('anew', (await field()).value === '237' && (await state(P)).sig === '237', '237 typed over it', await field());
      await P.keyboard.press(process.platform === 'darwin' ? 'Meta+a' : 'Control+a');
      for (const c of '∗632') await type(c);
    }
    await rest(P);
    is('anew', (await field()).value === '∗632' && (await state(P)).sig === '*632', '∗632 typed there', await field());
    await leave();

    // a mouse's caret is where it was pressed, as in any field: here between the first two signs, by the letters' own widths; a second tap of a finger does the same
    const between = await P.evaluate(() => { const f = document.getElementById('custom-in'), c = getComputedStyle(f), g = document.createElement('canvas').getContext('2d'); g.font = `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`; return f.getBoundingClientRect().left + parseFloat(c.paddingLeft) + g.measureText(f.value[0]).width; });
    await press(between); await waitFrames(P, 4);
    if (device.touch) { const first = await field(); is('mouse', first.sel === '4,4', 'the first tap', first); await P.waitForTimeout(400); await press(between); await waitFrames(P, 4); }
    const there = await field();
    is('mouse', there.in && there.sel === '1,1', device.touch ? 'a second tap between two signs' : 'a click between two signs', there);
    await type('2'); is('mouse', (await field()).value === '∗2632', 'and a 2', await field());
    await P.context().close();
  }
  const told = (kind) => (bad[kind].length ? `${bad[kind].length} of ${count[kind]}: ${bad[kind].slice(0, 5).join('; ')}` : `(${count[kind]} times, on ${DEVICES.length} screens)`);
  ok(!bad.came.length && count.came >= 20, 'by a click or a tap beside the name, by a finger on the name itself and by the Tab key, he comes to the end of it: nothing is selected, and nothing is dimmed', told('came'));
  ok(!bad.edits.length && count.edits >= 40, 'a sign is then added, Backspace takes the last, an arrow goes along the name; left and entered again, it goes on from there; and Escape leaves the field, as Enter does', told('edits'));
  ok(!bad.anew.length && count.anew >= 14, 'quite another name is begun with one hold of the pad\'s Delete, during which the picture stands, or on a desk with three clicks or Command+A', told('anew'));
  ok(!bad.mouse.length && count.mouse >= 14, 'a mouse has its caret where it was pressed, as in any field, and a finger with its second tap', told('mouse'));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 12, { id: 'sec:afc83a7ef4f3' });   // (the id of the name it had for the note of Sat 12 Dec alone)
