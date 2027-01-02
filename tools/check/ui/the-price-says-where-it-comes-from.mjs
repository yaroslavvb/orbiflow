import { DEVICES, contextOf } from '../../lib/devices.mjs';
import { section, errors, ok, openBare, rest, state, waitFrames } from '../harness.mjs';
import { standHelpers } from '../helpers/stand-helpers.mjs';

// His note of Fri 1 Jan 2027, 13:43 (n-0101-134308): "If the price is showing, hovering over it should give a breakdown of where the cost comes from." The class: every symbol that has a price, at each of his screens, by the hand of that screen
// (a mouse rests on the price, a finger taps it, the keyboard comes to it), over the Pattern, over the Surface, with the scissors on and with the pad of signs up. In the narrow frame of Spacesheep on the laptop no price has room beside a name, and
// the field's own title tells it: there that tells the sum. What the lines say of every kind of symbol, and what else a hand does there, is test/sig-cost.test.js, in Node.
const SYMBOLS = ['632', '∞∞', '3333', '∗642', '∗223', '∗2∗3', '2∗∞', 'oo∞', '23×', '22f', '5•', '1'];
/** A cost as it is written: 5/12, 4 × 2/3, or a sum of such. */
const valueOf = (text) => text.split(' + ').reduce((sum, t) => sum + t.split(' × ').reduce((v, u) => { const [a, b = 1] = u.split('/').map(Number); return v * (a / b); }, 1), 0);

section('his note of Fri 1 Jan 2027, 13:43: the price says where it comes from, in a card that is inside the window and on no key, at each of his screens', async () => {
  const err0 = errors.length, { look, pressWith, px } = standHelpers(), bad = { sums: [], stands: [], hands: [] };
  let sums = 0, told = 0, stood = 0;
  const says = (P) => P.evaluate(() => {
    const pop = document.getElementById('cost-pop'), cost = document.getElementById('sig-cost'), f = document.getElementById('custom-in'), lines = [...pop.querySelectorAll('tr')].map((r) => [...r.children].map((c) => c.textContent));
    return { up: !pop.hidden && pop.checkVisibility(), lines, scrolls: pop.scrollHeight > pop.clientHeight + 1 || pop.scrollWidth > pop.clientWidth + 1, cost: cost.hidden ? '' : cost.textContent, title: cost.title + f.title, name: f.value, at: document.activeElement?.id, pad: !document.getElementById('sig-pad').hidden };
  });
  const comes = (P, up = true) => P.waitForFunction((up) => document.getElementById('cost-pop').hidden !== up, up, { timeout: 4000 }).then(() => true, () => false);
  /** Do the lines add up to the last of them, as fractions, and is that the price beside the name? */
  const addsUp = ({ lines, cost }) => {
    const all = lines.map((l) => valueOf(l.at(-2))), whole = all.pop();
    return lines.length > 1 && lines.at(-1)[0] === 'Conway’s cost' && lines.at(-1).at(-1) === cost && Math.abs(all.reduce((a, b) => a + b, 0) - whole) < 1e-9 && lines.slice(0, -1).every((l) => l.length === 4 && l.every((t) => t.trim()));
  };
  const tells = (title) => { const [, dollars, sum = '', whole = ''] = /^Conway's cost: \$(\d+\.\d\d)(?: \((?:(.*) = )?([\d/]+)\))?$/.exec(title) || []; return !!dollars && Math.abs(valueOf(whole || dollars) - dollars) < 0.0051 && (!sum || Math.abs(valueOf(sum) - valueOf(whole)) < 1e-9); };
  for (const device of DEVICES) {
    const { ctx, page: P } = await openBare({ ...contextOf(device), colorScheme: 'dark' }, 'k=632&print=quotient'), press = pressWith(P, device.touch);
    await rest(P); await P.waitForFunction(() => performance.now() > 1200);              // (in its first 0.6 s the page takes a field that is left for a press on the pad of signs)
    const outside = () => P.evaluate(() => { const b = document.querySelector('.top h1').getBoundingClientRect(); return [b.left + 20, b.top + b.height / 2]; });
    const open = async () => { if (device.touch) await P.tap('#sig-cost'); else await P.hover('#sig-cost'); return comes(P); };
    const away = async () => { const at = await outside(); if (device.touch) await P.touchscreen.tap(...at); else await P.mouse.move(...at); return comes(P, false); };
    const stands = async (where) => {
      const f = (await look(P)).floats.find((x) => x.name === 'cost-pop'), s = await says(P);
      stood++;
      if (!(f && !f.out && f.covers.length === 0 && !s.scrolls && s.title === '')) bad.stands.push(`${device.id}, ${where}: ${f ? `${px(f)}${f.out ? ', out of the window' : ''}${f.covers.length ? ', on ' + f.covers.join(', ') : ''}${s.scrolls ? ', it scrolls' : ''}${s.title ? `, and a title "${s.title}"` : ''}` : 'no card'}`);
    };
    // over the Pattern, and with each other symbol as it is put in the field
    const hasRoom = !!(await says(P)).cost;
    if (hasRoom) { if (!(await open())) bad.hands.push(`${device.id}: no card comes`); await stands('the Pattern'); }
    for (const sig of SYMBOLS) {
      await P.evaluate((sig) => { const f = document.getElementById('custom-in'); f.value = sig; f.dispatchEvent(new InputEvent('input', { bubbles: true })); }, sig); await waitFrames(P, 2);
      const was = await says(P);
      if (!was.cost) { told++; if (was.up || !tells(was.title)) bad.sums.push(`${device.id}, ${sig}: no price in sight, and the title "${was.title}"`); continue; }
      if (!(await comes(P)) && !(await open())) { bad.sums.push(`${device.id}, ${sig}: no card`); continue; }
      const s = await says(P); sums++;
      if (!addsUp(s)) bad.sums.push(`${device.id}, ${sig}: ${s.cost}, and ${s.lines.map((l) => l.join(' ')).join(' | ')}`);
      await stands(sig);
    }
    if (!hasRoom) { await ctx.close(); continue; }
    if (!(await away())) bad.hands.push(`${device.id}: it stays when the hand has gone`);
    // over the Surface, whose keys stand at the top of the picture; with the scissors on, which fill the column; and with the pad of signs up
    await P.evaluate(() => { location.hash = 'k=*642&print=quotient&tab=surface'; }); await P.waitForFunction(() => window.orbiflow.state().main === 'surface' && window.orbiflow.state().sig === '*642'); await rest(P); await open(); await stands('the Surface'); await away();
    await P.evaluate(() => { location.hash = 'k=3333&print=quotient&tab=surface&dec=1'; }); await P.waitForFunction(() => window.orbiflow.state().dec && window.orbiflow.state().sig === '3333'); await rest(P); await open(); await stands('the scissors'); await away();
    if (device.touch) {
      await P.evaluate(() => { location.hash = 'k=3333&print=quotient&tab=pattern&dec=0'; }); await P.waitForFunction(() => !window.orbiflow.state().dec); await rest(P);
      await P.tap('#custom-in'); await waitFrames(P, 3); await open(); await stands('the pad');
      await P.tap('#sig-pad [data-pad="2"]'); await waitFrames(P, 3); const s = await says(P);
      if (!(s.up && s.pad && s.at === 'custom-in' && s.name === '33332' && s.lines.length === 3 && addsUp(s) && (await state(P)).sig === '33332')) bad.hands.push(`${device.id}: with the card up a sign typed on the pad makes ${JSON.stringify(s)}`);
      await P.tap('#sig-pad [data-pad="done"]'); await away();
    } else {
      // the keyboard: from the name to the price, and on to the book
      await P.focus('#custom-in'); await P.keyboard.press('Tab'); const came = await comes(P), on = await says(P);
      await P.keyboard.press('Tab'); const went = await comes(P, false), next = await says(P);
      if (!(came && on.at === 'sig-cost' && went && next.at === 'famous-key')) bad.hands.push(`${device.id}: the Tab key goes to ${on.at}${came ? '' : ', with no card'}, and on to ${next.at}${went ? '' : ', and the card stays'}`);
    }
    await ctx.close();
  }
  const n = DEVICES.length * SYMBOLS.length;
  ok(sums + told === n && told <= SYMBOLS.length && bad.sums.length === 0, `${SYMBOLS.length} symbols, one after another in the field with the card up: a line for each feature, with its sign, its name and its price, and under them the price beside the name, to which they add up; where that has no room the field's own title has the sum`, bad.sums.length ? `${bad.sums.length} of ${n}: ${bad.sums.slice(0, 4).join(' || ')}` : `(${sums} times in the card and ${told} in the title, on ${DEVICES.length} screens)`);
  ok(bad.stands.length === 0 && stood >= sums + 3 * (DEVICES.length - 1), 'over the Pattern and the Surface, with the scissors on, and with the pad of signs up, the whole of it is inside the window, on no key, and the browser has no title of its own there', bad.stands.length ? `${bad.stands.length} of ${stood}: ${bad.stands.slice(0, 5).join(' || ')}` : `(${stood} times)`);
  ok(bad.hands.length === 0, 'a mouse that rests on the price has it and loses it as it leaves; a finger has it by a tap until the next press elsewhere, and can type on; the keyboard has it at the price, between the name and the book', bad.hands.slice(0, 4).join(' || '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 30);
