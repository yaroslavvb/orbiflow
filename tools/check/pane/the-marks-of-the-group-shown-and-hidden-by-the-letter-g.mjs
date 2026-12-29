import { section, ok, waitFrames, open, state, rest, snap, diff } from '../harness.mjs';
import { marksAt, markedIn } from '../helpers/mark-at.mjs';

// ---- the marks of the group, shown and hidden (his notes of Fri 4 Dec 2026, 14:45, and of Tue 8 Dec 2026, 14:36).
// On 4 Dec: "I think I should have an icon next to the patterns icon that allow me to turn, generators and mirrors
// on and off. And by default, when I switch to, jets, that gets turned off." A key beside the prints' key did it,
// until his note of 8 Dec: "get rid of the generator icon and instead ... I can press G to ... turn it on and G to
// turn it off again, but I don't need a button for it". So the bar has no key for the marks, and the letter G shows
// and hides them. Off, the pattern is drawn with no point's mark, no mirror's line, no dashed line of a glide or a
// crosscap and no dot of a point at infinity; what the scissors have chosen keeps its mark. The Jets open with the
// marks off, and picking the Jets turns them off. Nothing turns them on but the letter, or an address that says so:
// they stay as he left them through every print and surface (his note of Sat 5 Dec 2026, 23:18: "the generator
// should be sticky and shouldn't just turn on"; until then his choice in the Jets and his choice in the other
// prints were kept apart). The address says marks=0 or marks=1 only where the marks are not as the print has them.
section('his notes of Fri 4 Dec and Tue 8 Dec 2026: the marks of the group, shown and hidden by the letter G', async () => {
  const desk = { viewport: { width: 1280, height: 860 } };
  const phone = { viewport: { width: 448, height: 880 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  /** The bar as it stands, and what the page says of the marks. */
  const key = (pg) => pg.evaluate(() => {
    const s = window.orbiflow.state();
    const kids = [...document.querySelectorAll('.win-bar .tabs, .win-bar .btn-icon')].filter((el) => el.checkVisibility({ visibilityProperty: true })), ids = kids.filter((el) => el.id !== 'print-tc').map((el) => el.id || 'tabs');
    const mids = kids.map((el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; });
    return { on: s.marksOn, there: !!document.getElementById('marks-btn') || !!document.querySelector('.marks-art, .marks-strike'), order: ids.join(' '), line: Math.max(...mids) - Math.min(...mids) < 3,
      inside: kids.every((el) => { const q = el.getBoundingClientRect(); return q.left >= 0 && q.right <= window.innerWidth + 0.5; }), word: ((s.address.match(/[#&]marks=[01]/) || [''])[0]).slice(1), address: s.address,
      print: s.print, pane: s.pane, sig: s.sig, main: s.main, dec: s.dec, focus: document.activeElement ? (document.activeElement.id || document.activeElement.tagName) : '' };
  });
  /** What the picture marked: the shapes and dots it drew at points, and what of the group it was handed to draw. (The painter that folds
   *  the disc, which has the chainmail at rest, lays its marks itself and lists none: there they are looked for in the picture, markedIn.) */
  const drawn = (pg) => pg.evaluate(() => { window.orbiflow.shot(); const m = window.orbiflow.marks(), sh = window.orbiflow.marksShown(); return { shapes: Object.values(m.n).reduce((a, b) => a + b, 0), dots: m.dots, folds: window.orbiflow.disc.renderPath() === 'domain-gl', ...sh }; });
  const none = (d) => d.off && d.shapes === 0 && d.dots === 0 && d.cones === 0 && d.mirrors === 0 && d.crosses === 0 && d.segs === 0 && d.glides === 0 && d.ideal === 0;
  /** The pane's own inks in the picture: the blue of its gyration points' marks and the red of its mirrors' lines. */
  const inks = (pg) => pg.evaluate(() => { const d = window.orbiflow.shot().data; let blue = 0, red = 0; for (let i = 0; i < d.length; i += 4) { const r = d[i], g = d[i + 1], b = d[i + 2]; if (r + Math.abs(g - 114) + Math.abs(b - 178) < 40) blue++; else if (Math.abs(r - 213) + Math.abs(g - 94) + b < 40) red++; } return { blue, red }; });
  const go = async (pg, hash, sig) => { await pg.evaluate((h) => { location.hash = '#' + h; }, hash); await waitFrames(pg, 2); await pg.waitForFunction((sig) => window.orbiflow.state().sig === sig, sig); await rest(pg); };
  /** The letter, as a keyboard sends it to the page. */
  const press = async (pg, k = 'g') => { await pg.keyboard.press(k); await rest(pg); };
  const setPrint = async (pg, k) => { await pg.evaluate((k) => window.orbiflow.setPrint(k), k); await pg.waitForFunction((k) => window.orbiflow.state().print === k, k); await rest(pg); };
  const pct = (x) => (100 * x).toFixed(2) + ' %';
  {
    const { ctx, page: D } = await open(desk, 'k=3333&print=chain', true, true);
    await rest(D);
    // ---- no key in the bar; the letter
    const k0 = await key(D), d0 = await drawn(D);
    await snap(D, 'mk0');
    ok(k0.order === 'tabs print-pick views-key info-btn' && k0.line && k0.inside && !k0.there && k0.on && !k0.word,
      'the bar has no key for the marks of the group (his note of Tue 8 Dec 2026, 14:36: "get rid of the generator icon ... I don\'t need a button for it"): its icons are the print, the views\' key and the ⓘ; the marks are shown, and the address says nothing of them', `(the bar: ${k0.order})`);
    await press(D);
    const k1 = await key(D), d1 = await drawn(D);
    await snap(D, 'mk1');
    const f01 = await diff(D, 'mk0', 'mk1'), m01 = await markedIn(D, 'mk0', 'mk1');
    ok(m01.points >= 12 && m01.other === 0 && !d0.off && !k1.on && none(d1) && f01 > 0 && f01 < 0.01 && k1.word === 'marks=0',
      'the letter G hides the marks of 3333 ("I can press G to ... turn it on and G to turn it off again"): no triangle is drawn at its points, the rest of the picture is as it was, and the address says marks=0', `(at ${m01.points} of the ${m01.of} points in sight something goes, and ${m01.other} px anywhere else; ${d1.shapes} shapes and ${d1.dots} dots are left; ${pct(f01)} of the picture changed; ${k1.word})`);
    await press(D);
    const k2 = await key(D), d2 = await drawn(D);
    await snap(D, 'mk2');
    const f02 = await diff(D, 'mk0', 'mk2');
    ok(k2.on && d2.shapes === d0.shapes && d2.cones === d0.cones && f02 === 0 && !k2.word, 'G again brings them back: the picture is the first one to the pixel, and the address says nothing again', `(${pct(f02)} differ)`);
    // ---- the letter as a keyboard sends it: a capital, a key held down, a key with Control or Command
    {
      await press(D, 'Shift+G');
      const cap = (await key(D)).on;
      await press(D, 'Shift+G');
      // (a key held down repeats: the page hears the letter again and again, and takes the first)
      await D.keyboard.down('g'); await D.keyboard.down('g'); await D.keyboard.down('g'); await D.keyboard.down('g'); await D.keyboard.up('g'); await rest(D);
      const held = (await key(D)).on;
      await press(D);
      const back = (await key(D)).on;
      await press(D, 'Control+g'); await press(D, 'Meta+g');
      const mod = (await key(D)).on;
      ok(!cap && !held && back && mod, 'a capital G does the same; a G held down says it once, however long it is held; and G with Control or Command is the browser\'s, not the page\'s',
        `(a capital: ${cap ? 'ON' : 'off'}; held down: ${held ? 'ON' : 'off'}; let go and pressed: ${back ? 'on' : 'OFF'}; with Control, then Command: ${mod ? 'on' : 'OFF'})`);
    }
    // ---- a hidden generator turns nothing (his notes of Mon 7 Dec 2026, 16:59 and 17:00: "When the generators are off
    // the overlay, uh, I don't need to have the image rotate when I click on the generators". Until then a point whose
    // mark was hidden was the same place to press: a choice of Fri 4 Dec that he had not judged)
    {
      // (the point is pressed, and the pointer looked at over it: a hand is a promise of the turn)
      const at = (await marksAt(D))[0], can = () => D.evaluate(({ x, y }) => { const r = document.getElementById('c2').getBoundingClientRect(); return window.orbiflow.playable(x - r.left, y - r.top); }, at);
      const pressed = async () => {
        await D.mouse.move(at.x + 3, at.y + 3); await D.mouse.move(at.x, at.y); await waitFrames(D, 3);
        const hand = await D.evaluate(() => document.getElementById('c2').style.cursor);
        await D.mouse.click(at.x, at.y); await waitFrames(D, 2);
        const turned = await D.evaluate(() => window.orbiflow.play()?.kind === 'turn');
        // (and the next press is one by itself: within half a second of this one, on the same place, the two are a zoom, src/two-taps.js, and the first turns nothing)
        await rest(D); await D.mouse.move(4, 4); await waitFrames(D, 2); await D.waitForTimeout(600);
        return { hand: hand === 'pointer', turned };
      };
      const can0 = await can(), on0 = await pressed();
      await press(D);
      const can1 = await can(), off1 = await pressed();
      await press(D);
      const can2 = await can(), on2 = await pressed();
      ok(!!can0 && !can1 && !!can2 && can2.kind === can0.kind && can2.total === can0.total && on0.turned && on0.hand && !off1.turned && !off1.hand && on2.turned && on2.hand, 'a point whose mark is hidden is no place to press: a tap there would turn nothing, and does not; with the marks back it turns the pattern as it did, and the pointer over it is a hand', `(${can0 ? can0.kind : 'nothing'} with the marks, ${can1 ? can1.kind : 'nothing'} without, ${can2 ? can2.kind : 'nothing'} with them again; pressed: ${[on0, off1, on2].map((x) => (x.turned ? 'turned' : 'nothing') + (x.hand ? ' under a hand' : '')).join(', ')})`);
    }
    // ---- mirrors, glides, a crown's stretches, points at infinity, the sphere
    {
      const got = [];
      for (const [hash, sig, has] of [['k=*632&print=chain', '*632', 'mirrors'], ['k=22x&print=chain', '22×', 'glides'], ['k=3*4&print=chain', '3*4', 'segs'], ['k=23i&print=chain', '23∞', 'ideal'], ['k=*532&print=chain', '*532', 'segs'], ['k=2*22&print=chain', '2*22', 'cones']]) {
        await go(D, hash, sig);
        const a = await drawn(D); await snap(D, 'ma');
        await press(D);
        const b = await drawn(D), kb = await key(D); await snap(D, 'mb');
        const f = await diff(D, 'ma', 'mb');
        await press(D);
        await snap(D, 'mc');
        got.push({ sig, has, n: a[has], a, off: none(b), f, back: await diff(D, 'ma', 'mc'), word: kb.word });
      }
      // (the painter that folds the plane has the marks of one cell in its own picture, and lists none)
      ok(got.every((x) => (x.a.folds || (x.n > 0 && x.a.cones > 0)) && !x.a.off && x.off && x.f > 0 && x.back === 0 && x.word === 'marks=0'),
        'the mirrors\' lines go with them, on the plane, the hyperbolic plane and the sphere, and so do a glide\'s dashes, a crown\'s stretches of mirror and the dots of points at infinity; each picture comes back to the pixel',
        `(${got.map((x) => `${x.sig}: ${x.n} ${x.has}, ${x.a.cones} points, ${pct(x.f)} changed${x.off ? '' : ' NOT BARE'}${x.back === 0 ? '' : ' NOT BACK'}`).join('; ')})`);
    }
    // ---- what the scissors have chosen keeps its mark
    {
      await go(D, 'k=2345&print=chain', '2345');
      const all = await drawn(D);
      await press(D);
      await D.evaluate(() => window.orbiflow.setDecompose(true)); await rest(D);
      const bare = await drawn(D), names = await D.evaluate(() => window.orbiflow.names().filter((t) => t.goal > 0).length);
      await D.click('.feat >> nth=0'); await rest(D);
      const one = await drawn(D), chosen = (await state(D)).sel.length;
      await D.click('.feat >> nth=0'); await rest(D);
      const again = await drawn(D);
      await D.evaluate(() => window.orbiflow.setDecompose(false)); await rest(D);
      await press(D);
      ok(none(bare) && names >= 4 && chosen === 1 && one.off && one.cones > 0 && one.cones < all.cones && one.shapes + one.dots > 0 && none(again),
        'with the scissors on and the marks off the names stand and no mark does; a feature that is chosen keeps its mark, and loses it when it is let go', `(${all.cones} points marked with the key on; with it off ${bare.cones}, with one feature chosen ${one.cones}, let go ${again.cones}; ${names} names)`);
    }
    // ---- the shared pane leaves its own marks out, and stays
    {
      const got = [];
      for (const [hash, sig] of [['k=3333&print=commas', '3333'], ['k=3*4&print=commas', '3*4']]) {
        await go(D, hash, sig);
        const ka = await key(D), a = await inks(D), view = (await state(D)).address.replace(/&marks=\d/, ''); await snap(D, 'pa');
        await press(D);
        const kb = await key(D), b = await inks(D), gap = await D.evaluate(() => { const g = window.orbiflow.paneGap(); return g ? g.gap : null; }), view1 = (await state(D)).address.replace(/&marks=\d/, ''); await snap(D, 'pb');
        const f = await diff(D, 'pa', 'pb');
        await press(D);
        const c = await inks(D); await snap(D, 'pc');
        got.push({ sig, paneA: ka.pane, paneB: kb.pane, a, b, c, f, gap, same: view === view1, back: await diff(D, 'pa', 'pc') });
      }
      const [p3, p4] = got;
      ok(got.every((x) => x.paneA && x.paneB && x.b.blue === 0 && x.b.red === 0 && x.same && x.gap !== null && x.gap < 1e-6 && x.f > 0 && x.f < 0.2 && x.back < 0.0005) && p3.a.blue > 30 && p3.c.blue > 30 && p4.a.red > 1000 && p4.c.red > 1000,
        'in the commas of a closed hyperbolic surface the picture is the shared pane\'s: with the key off it lays the same commas with no blue mark and no red mirror, where they stood, and with the key on again its marks are back',
        `(${got.map((x) => `${x.sig}: blue ${x.a.blue} then ${x.b.blue} then ${x.c.blue}, red ${x.a.red} then ${x.b.red} then ${x.c.red}; ${pct(x.f)} changed, ${pct(x.back)} after; pane ${x.paneA && x.paneB ? 'kept' : 'LOST'}`).join('; ')})`);
    }
    // ---- the marks stay as he left them (his note of Sat 5 Dec 2026, 23:18: "the generator [icon] got activated
    // automatically even though it was not active. So the generator should be sticky and shouldn't just turn on");
    // picking the Jets turns the marks off (his word of Fri 4 Dec). Until the note of 23:18 his choice in the Jets
    // and his choice in the other prints were kept apart, and a print picked after the Jets came up marked. (The key
    // of his words is gone since 9 Dec; the rule is the letter's now.)
    {
      await go(D, 'k=3333&print=jets', '3333');
      const live = await D.evaluate(() => { const j = window.orbiflow.jets(); return !!(j && j.on); });
      const j0 = await key(D), dj0 = await drawn(D);
      await setPrint(D, 'chain');
      const c0 = await key(D), dc0 = await drawn(D);
      await D.fill('#custom-in', '2222'); await D.keyboard.press('Enter'); await D.waitForFunction(() => window.orbiflow.state().sig === '2222'); await rest(D);
      const t0 = await key(D), dt0 = await drawn(D);
      await D.fill('#custom-in', '*222'); await D.keyboard.press('Enter'); await D.waitForFunction(() => window.orbiflow.state().kind === 'S'); await rest(D);
      const s0 = await key(D);
      await setPrint(D, 'jets');
      const s1 = await key(D);
      await setPrint(D, 'chain');
      const s2 = await key(D);
      await go(D, 'k=3333&print=chain&marks=0', '3333');
      await press(D);
      const c1 = await key(D), dc1 = await drawn(D);
      await setPrint(D, 'jets');
      const j1 = await key(D), dj1 = await drawn(D);
      await press(D);
      const j2 = await key(D), dj2 = await drawn(D);
      await setPrint(D, 'chain');
      const c2 = await key(D);
      await setPrint(D, 'jets');
      const j3 = await key(D);
      await setPrint(D, 'chain');
      const c3 = await key(D), dc3 = await drawn(D);
      await press(D);
      ok(live && !j0.on && !j0.word && none(dj0) && !c0.on && c0.word === 'marks=0' && none(dc0) && !t0.on && none(dt0),
        'the Jets open with the marks off, and their address says nothing of it; the print picked after them comes up as the marks stand, bare, and so does the surface typed after that: nothing has turned the marks on',
        `(the Jets: ${dj0.shapes} shapes; the chainmail after them: ${c0.on ? 'ON' : 'off'}, ${dc0.shapes} shapes, ${c0.word || 'no word'}; 2222 typed: ${t0.on ? 'ON' : 'off'})`);
      ok(!s0.on && !s1.on && !s2.on, 'on ∗222, where he saw them come on by themselves, they stay off: as it is typed, with the Jets picked, and with the chainmail picked after them', `(${[s0, s1, s2].map((x) => (x.on ? 'ON' : 'off')).join(', ')})`);
      ok(c1.on && !c1.word && dc1.shapes >= 4 && !j1.on && !j1.word && none(dj1) && j2.on && j2.word === 'marks=1' && dj2.cones > 0 && c2.on && !c2.word && !j3.on && !j3.word && !c3.on && c3.word === 'marks=0' && none(dc3),
        'the letter shows them. Picking the Jets turns them off, as he asked on 4 Dec; the letter there shows them, and the print picked next keeps them; after the Jets once more they are off, and stay off in the print picked next, until he presses G',
        `(chainmail, G pressed: ${c1.on ? 'on' : 'OFF'}; the Jets picked: ${j1.on ? 'ON' : 'off'}; pressed there: ${j2.on ? 'on' : 'OFF'}, ${j2.word}; chainmail: ${c2.on ? 'on' : 'OFF'}; the Jets: ${j3.on ? 'ON' : 'off'}; chainmail: ${c3.on ? 'ON' : 'off'}, ${c3.word})`);
    }
    // ---- a surface that is typed keeps the choice; a bad orbifold has no marks to show
    {
      await go(D, 'k=3333&print=chain', '3333');
      await press(D);
      await D.fill('#custom-in', '237'); await D.keyboard.press('Enter'); await D.waitForFunction(() => window.orbiflow.state().sig === '237'); await rest(D);
      const t = await key(D), dt = await drawn(D);
      await go(D, 'k=237&print=chain', '237');
      const u = await key(D);
      await go(D, 'k=23', '23');
      await D.evaluate(() => window.orbiflow.setMain('pattern')); await rest(D);
      const bad0 = await key(D);
      await press(D);
      const bad1 = await key(D);
      ok(!t.on && t.word === 'marks=0' && none(dt) && u.on && !u.word && bad0.sig === '23' && bad1.on === bad0.on && bad1.address === bad0.address,
        'a surface that is typed is drawn as the marks stand; an address that says nothing of the marks shows them; on a bad orbifold, whose picture is a diagram with no marks, the letter does nothing', `(typed 237: ${t.on ? 'on' : 'off'}; its plain address: ${u.on ? 'on' : 'off'}; on 23: ${bad0.address} then ${bad1.address})`);
    }
    // ---- not under the ⓘ's card, and not while the field has the keyboard: there a g is a letter typed
    {
      await go(D, 'k=3333&print=chain', '3333');
      const a = await key(D);
      await D.click('#info-btn'); await D.waitForFunction(() => window.orbiflow.state().info === true); await waitFrames(D, 4); await D.waitForTimeout(350);
      await press(D);
      const card = await key(D);
      await D.click('#about-close'); await D.waitForFunction(() => window.orbiflow.state().info !== true); await rest(D);
      await D.focus('#custom-in');
      await press(D);
      const typed = await key(D), val = await D.evaluate(() => document.getElementById('custom-in').value);
      await D.evaluate(() => document.getElementById('custom-in').blur()); await rest(D);
      ok(a.on && card.on && typed.on && typed.focus === 'custom-in', 'under the ⓘ\'s card the letter does nothing, and in the field for the surface\'s symbol a g is a letter typed, not a press: the marks stay', `(under the card: ${card.on ? 'on' : 'OFF'}; in the field: ${typed.on ? 'on' : 'OFF'}, the field says "${val}")`);
    }
    await ctx.close();
  }
  // ---- links
  {
    const { ctx, page: L } = await open(desk, 'k=3333&print=chain&marks=0', true, true);
    await rest(L);
    const a = await key(L), da = await drawn(L);
    await go(L, 'k=3333&print=jets&marks=1', '3333');
    const b = await key(L), db = await drawn(L);
    await go(L, 'k=3333&print=chain&marks=1', '3333');
    const c = await key(L);
    ok(!a.on && none(da) && a.word === 'marks=0' && b.on && b.word === 'marks=1' && db.cones > 0 && c.on && !c.word, 'a link that says marks=0 opens bare, one that says marks=1 on the Jets opens them marked, and where the word says what the print would do anyway the page leaves it out', `(${a.word || 'no word'}; ${b.word || 'no word'}; ${c.word || 'no word'})`);
    await ctx.close();
  }
  // ---- a phone: no key there either. With a keyboard attached the letter does the same, while the pattern is in sight
  {
    const { ctx, page: P } = await open(phone, 'k=3333&print=chain', true, true);
    // (and with every program made: `rest` waits ten seconds for them, and where the machine takes longer another painter's picture still stands in for the first still, with other edges all over)
    await P.waitForFunction(() => !window.orbiflow.shaders().active, null, { timeout: 60000 }); await rest(P);
    const a = await key(P);
    await snap(P, 'pa');
    await press(P);
    const b = await key(P), db = await drawn(P);
    await snap(P, 'pb');
    const mp = await markedIn(P, 'pa', 'pb');
    await P.tap('#tab-surface'); await rest(P);
    const s = await key(P);
    await press(P);
    const s1 = await key(P);
    await P.tap('#tab-pattern'); await rest(P);
    const c = await key(P);
    await go(P, 'k=*2223', '*2223');
    const d = await key(P);
    // (the scissors stood before the ⓘ until his note of Thu 24 Dec 2026, 11:03, "I need a better location for the cut button": they are the first of the icons since)
    ok(a.order === 'tabs print-pick views-key info-btn' && a.line && a.inside && !a.there && a.on && mp.points >= 12 && mp.other === 0 && !b.on && none(db) && s.main === 'surface' && !s.on && !s1.on && !c.on && d.order === 'tabs dec print-pick views-key info-btn' && d.line && d.inside && d.on,
      'on a phone the bar has no key for the marks either: one line, the print, the views\' key and the ⓘ. With a keyboard attached the letter hides them there too; under the Surface\'s tab, where the pattern is out of sight, it does nothing; with the scissors on the bar is still one line',
      `(${a.order}; G: ${b.on ? 'ON' : 'off'}, and something goes at ${mp.points} of the ${mp.of} points in sight and ${mp.other} px elsewhere; G under the Surface's tab: ${s1.on ? 'ON' : 'off'}; with the scissors: ${d.order})`);
    await ctx.close();
  }
}, 12);
