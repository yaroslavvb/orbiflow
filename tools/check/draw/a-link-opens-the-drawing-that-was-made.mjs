import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { patternShot, picturesBeside } from '../helpers/pictures-beside.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';

// ---- A link opens the drawing (principle 5: "Every piece of state is in the address, so a link reopens what he saw") ----
// Until Sun 27 Dec 2026 no address said a word of a drawing: a link opened the reader's own, or the one that a surface comes
// with. The word itself is tried in test/draw-word.test.js and what the store keeps in test/draw-link.test.js. Here the
// pictures: on a surface of each kind, in its charts, moved, zoomed and turned, after a cut, with colours and with times, what
// a new browser shows at the address that stands in the bar is what was on the screen, at the same moment.
section('Draw in a link: a new browser that opens the address in the bar shows the picture that was drawn, line, wheel, cannon and pulse, on every kind of surface; and a drawing of the reader\'s own stays in his browser until he draws on that one', async () => {
  const err0 = errors.length, [laptop, phone] = ['laptop', 'pixel-10'].map((id) => pickDevices(id)[0]);
  const up = (P) => P.waitForFunction(() => { const d = window.orbiflow.draw(); return d.on && d.drawn > 0 && d.ui.sig; }, null, { timeout: 20000 });
  const act = (P, what, arg) => P.evaluate(([w, a]) => window.orbiflow.drawDo(w, a), [what, arg]);
  const drawn = (P) => P.evaluate(() => ({ bar: location.hash.slice(1), ui: window.orbiflow.draw().ui, ids: window.orbiflow.drawDo('items').map((x) => x.id), kept: Object.keys(localStorage).filter((k) => k.startsWith('orbiflow.draw.1.')).map((k) => localStorage.getItem(k)).join() }));
  /** A stroke of the mouse from one place of the picture to another, in tenths of its smaller side from its middle. */
  const drag = async (P, from, to) => {
    const b = await P.locator('#c2').boundingBox(), u = Math.min(b.width, b.height) / 10, at = ([x, y]) => [b.x + b.width / 2 + x * u, b.y + b.height / 2 + y * u];
    await P.mouse.move(...at(from)); await P.mouse.down(); await waitFrames(P, 2);
    for (let i = 1; i <= 12; i++) { const s = i / 12; await P.mouse.move(...at([from[0] + s * (to[0] - from[0]) + 0.3 * Math.sin(5 * s), from[1] + s * (to[1] - from[1]) + 0.3 * Math.cos(5 * s) - 0.3])); await waitFrames(P, 1); }
    await P.mouse.up(); await waitFrames(P, 2);
  };
  const draws = async (P) => {
    await act(P, 'clear');
    for (const [tool, ink, set, from, to] of [['pen', 'c1', { alpha: 1, sizePx: 6 }, [-2, -1.5], [1.5, 0.4]], ['pen', '#f2b134', { alpha: 0.55, sizePx: 14, beads: 0 }, [-1.8, 1.4], [1.6, 1.2]], ['wheel', 'c3', { alpha: 1, sizePx: 4, spokes: 7, turns: -1.25 }, [1.2, -1.4], [1.9, -1]], ['cannon', 'c0', { balls: 3 }, [-0.4, 0.6], [0.2, 0.2]], ['pulse', '#ffffff', { rings: 2 }, [-1.5, 0.3], [-1.1, 0.8]]]) {
      await act(P, 'tool', tool); await act(P, 'ink', ink); await act(P, 'set', set); await drag(P, from, to);
    }
    await act(P, 'tool', 'hand');
  };
  /** The picture at one moment of the print's time. */
  const still = async (P) => { await P.evaluate(() => window.orbiflow.waitShaders()); await P.evaluate(() => window.orbiflow.draw(0.37)); await waitFrames(P, 4); return patternShot(P); };
  const VIEWS = [
    ['∗642 in Poincaré\'s disc, moved', 'k=*642&marks=0', async (P) => { await act(P, 'tool', 'hand'); await drag(P, [-2, 1], [1, -1.5]); }], ['∗237 in Klein\'s, zoomed', 'k=*237&chart=klein&z=2.4&marks=0'], ['3333 with colours', 'k=3333&tc=c2.1.1.0&marks=0'], ['oo on the band', 'k=oo&chart=band&marks=0'], ['3333 after a cut', 'k=3333&marks=0', (P) => P.evaluate(() => { const o = window.orbiflow; o.setDecompose(true); o.choose(null); o.choose({ f: 0 }); o.choose({ f: 1 }); o.cut(); o.setDecompose(false); })],
    ['2222 in the plane', 'k=2222&marks=0'], ['∗442 with times', 'k=*442&tc=t2.1.0.0&marks=0&z=1.6'], ['632 in the projective chart', 'k=632&chart=proj&marks=0'], ['o on Riemann\'s sphere', 'k=o&chart=riemann&marks=0'], ['a frieze in its ring', 'k=22i&chart=ring&marks=0'], ['a rosette', 'k=*5.&marks=0'],
    ['∗532 on the globe', 'k=*532&marks=0'], ['332 in the stereographic chart', 'k=332&chart=stereo&marks=0'], ['532 on Peirce\'s square', 'k=532&chart=peirce&marks=0'],
  ];
  const apart = [], sizes = [], far = [];
  // (A line is told on a grid of a twelfth of its width: its edge may stand 3 px of the screen's beside where it was, in a copy that the chart shows large, and on a globe its end a little farther along the limb. A thing that is
  // missing, or stands half a block away, changes a block of 8 by 8 by half of all it can and more)
  const HALF = 128;
  for (const [name, hash, before] of VIEWS) {
    const at = contextOf(name.startsWith('∗532') ? phone : laptop), { ctx, page: P } = await openBare(at, `${hash}&print=draw`);
    await up(P); await rest(P);
    if (before) { await before(P); await P.waitForTimeout(1500); await rest(P); await up(P); }
    await draws(P); await P.waitForTimeout(700);
    const mine = await drawn(P), a = await still(P);
    const { ctx: ctx2, page: Q } = await openBare(at, mine.bar);
    await up(Q); await rest(Q); await Q.waitForTimeout(500);
    const theirs = await drawn(Q), b = await still(Q), d = await picturesBeside(Q, a, b);
    sizes.push(mine.bar.length); far.push([d.block, name]);
    if (!(mine.ui.items === 5 && theirs.ui.items === 5 && theirs.ui.lent && theirs.bar === mine.bar && theirs.kept === '' && d.ink > 0.005 && d.block < HALF && d.mean < 2 && d.over < 0.02)) apart.push(`${name}: ${theirs.ui.items} things of ${mine.ui.items}, ${theirs.bar === mine.bar ? 'the same address again' : `the address ${mine.bar} became ${theirs.bar}`}, mean ${d.mean.toFixed(2)} of 255, ${(100 * d.over).toFixed(2)} % of the pixels apart, a block of 8 by 8 at most ${d.block.toFixed(0)}, ink ${(100 * d.ink).toFixed(1)} %`);
    await ctx.close(); await ctx2.close();
  }
  far.sort((x, y) => y[0] - x[0]);
  ok(apart.length === 0, 'what a new browser shows at the address is what was drawn, at the same moment of the print: in the disc, Klein\'s chart and on the band, after a cut, with colours and with times, in the plane, the projective chart, on Riemann\'s sphere, in a ring and round one centre, and on a ball in three charts',
    apart.slice(0, 5).join('; ') || `(${VIEWS.length} views; the farthest block of 8 by 8 pixels ${far[0][0].toFixed(0)} of 255, ${far[0][1]}; ${Math.min(...sizes)} to ${Math.max(...sizes)} letters)`);

  // -- the reader has a drawing of his own there
  {
    const { ctx, page: P } = await openBare(contextOf(laptop), 'k=*642&print=draw&marks=0');
    await up(P); await rest(P);
    const bare = await drawn(P);
    await draws(P); await P.waitForTimeout(700);
    const link = await drawn(P);
    // (his own: one line more, and another)
    await act(P, 'tool', 'pen'); await drag(P, [-1, -2.5], [2, -2]); await drag(P, [2, -2.5], [2.5, 1]); await P.waitForTimeout(700);
    const own = await drawn(P);
    // the link in a page of this browser, and then in the bar of this very page
    const Q = await ctx.newPage(); await Q.goto(P.url().replace(/#.*$/, '#' + link.bar)); await up(Q); await rest(Q);
    const read = await drawn(Q);
    await Q.reload(); await up(Q); await rest(Q);
    const again = await drawn(Q); await Q.close();
    await P.evaluate((h) => { location.hash = h; }, link.bar); await P.waitForFunction(() => window.orbiflow.draw().ui.items === 5, null, { timeout: 8000 }).catch(() => null); await P.waitForTimeout(700);
    const typed = await drawn(P);
    ok(!/drawn=/.test(bare.bar) && own.ui.items === 7 && [read, again, typed].every((r) => r.ui.items === 5 && r.ui.lent && r.kept === own.kept && r.ui.canUndo) && typed.bar === link.bar,
      'the drawing that a surface comes with is in no address; and a link opened where the reader has drawn himself shows the link\'s, in a page of its own, loaded again, and typed over the address of this one, and what he has drawn stays in the browser\'s store as it was',
      `(his own ${own.ui.items} things; the link's ${[read, again, typed].map((r) => `${r.ui.items}${r.ui.lent ? '' : ' KEPT'}`).join(', ')}; the store ${[read, again, typed].every((r) => r.kept === own.kept) ? 'as it was' : 'CHANGED'})`);
    await act(P, 'tool', 'pen'); await drag(P, [-2.5, 2.4], [1, 2.6]); await P.waitForTimeout(700);
    const mine = await drawn(P);
    await act(P, 'undo'); await act(P, 'undo'); await P.waitForTimeout(700);
    const back = await drawn(P);
    await P.reload(); await up(P); await rest(P);
    const loaded = await drawn(P);
    ok(mine.ui.items === 6 && !mine.ui.lent && mine.kept !== own.kept && back.ids.join() === own.ids.join() && loaded.ids.join() === own.ids.join() && !loaded.ui.lent,
      'once he draws on it it is his, and is kept; Undo takes that line away and then brings back his own; and the page loaded again has that, thing for thing',
      `(${mine.ui.items} things with his line; two steps back ${back.ui.items}, loaded again ${loaded.ui.items})`);
    // -- however much he draws the link stays short
    await P.evaluate(() => { const o = JSON.parse(localStorage.getItem('orbiflow.draw.1.H|*642')); const it = o.items[0]; o.items = Array.from({ length: 70 }, (_, k) => ({ ...it, id: 'x' + k, ink: k < 60 ? 'c2' : 'c5', p: it.p.map((x, i) => x + 0.02 * Math.sin(k + i)) })); localStorage.setItem('orbiflow.draw.1.H|*642', JSON.stringify(o)); history.replaceState(null, '', '#k=*642&print=draw&marks=0'); });
    await P.reload(); await up(P); await rest(P); await P.waitForTimeout(900);
    const long = await drawn(P), { ctx: ctx2, page: R } = await openBare(contextOf(laptop), long.bar);
    await up(R); await rest(R);
    const inks = await R.evaluate(() => window.orbiflow.drawDo('items').map((x) => x.ink));
    ok(long.ui.items === 70 && long.bar.length < 1550 && inks.length >= 20 && inks.slice(-10).every((x) => x === 'c5'), 'and of seventy lines the link has the last ones, as many as go into some 1,500 letters', `(${long.bar.length} letters, ${inks.length} lines)`);
    await ctx.close(); await ctx2.close();
  }
  ok(errors.length === err0, 'and nothing is logged', errors.slice(err0, err0 + 3).join(' | '));
}, 24);
