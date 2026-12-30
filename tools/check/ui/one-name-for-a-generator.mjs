import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';

// His typed note of Thu 17 Dec 2026, about 11:48: "I kind of like the generators chosen in the Fenchel–Nielsen. When
// I'm selecting where to center or what to orbit around, I should use the same names everywhere, similar names and
// similar styles when showing." And his spoken one of that day, 11:05: "there are several places generators are used,
// in selecting the trajectory, selecting the location, and selecting the color symmetries … I need to use consistent
// terminology." His case was ∗642 in the Jets. The class is every place a generator is chosen (Play's list of paths,
// Reload's list of places, the rows of Time + Color) on every kind of surface, so the list below has each kind of
// feature (cone points, mirror corners, a mirror with no corner, a crosscap, a handle, a cusp, an ideal corner, a
// funnel) on the sphere, on the plane and on the hyperbolic plane, and a frieze. On each, the names come from the cut
// row (the keys the scissors show), and nothing else may be shown as a name.
// And what each is, is said by one word. His note of Wed 23 Dec 2026, 11:01, at o∗∞∞ with Time + Color open: "I have slide
// and I have translation, but I think they're both translations" (n-1223-110112). A generator of no feature has its mark
// alone in a row of Time + Color, beside that word; in Play's list the word is its name.
const SWEEP = [
  '*642', '*2223', '2222', '3333', '23*', '442', 'o22', '23i', '**', '532', '*532', '22x', 'o', '2*22', '4*2', 'xx',
  '222f', '*33i', '22222', 'oo', '*2222', '3*3', '22*', '*x', '*632', '333', '632', 'x2222', '*', '2*', '3x', '*22i',
  'o*ii', '2223', 'off', '*|*|*', '*iii',
];
// (a generator that is no feature's has the word for its kind, numbered where there are several; Spin, Left and
// Right are Play's moves of the view, which follow no generator)
const WORD = /^(Mirror|Rotation|Rotoreflection|Translation|Glide reflection|Rotation about a cusp|Spin|Left|Right)( \d+)?′*$/;
/** The word that a name or a row says of a generator's kind: with no order before it and no number after. */
const wordOf = (s) => s.replace(/^\d+-fold /, '').replace(/ \d+$/, '').toLowerCase();
const unprimed = (s) => s.replace(/′+$/, '');
const noPort = (s) => s.replace(/[⁻⁺]/g, '');

const readLists = (P) => P.evaluate(() => {
  const rgb = (el) => getComputedStyle(el).color;
  const chipOf = (b) => {
    const chip = b.querySelector('.gen-chip'), ico = chip && chip.querySelector('svg.gen-ico'), name = chip && chip.querySelector('.gen-name');
    const parts = name ? [...name.childNodes].map((n) => (n.nodeType === 1 ? { text: n.textContent, color: rgb(n) } : { text: n.textContent, color: null })) : [];
    return {
      chip: !!chip, ico: !!ico, label: name ? name.textContent : '', text: (b.textContent || '').trim(), parts,
      icoColor: ico ? rgb(ico) : null, weight: name ? Number(getComputedStyle(name).fontWeight) : 0,
      paths: ico ? [...ico.querySelectorAll('path')].map((p) => p.getAttribute('d')) : [], shapes: ico ? ico.children.length : 0,
    };
  };
  const ways = [...document.querySelectorAll('#path-ways .path-way')].map((b) => ({ id: b.dataset.way || '', title: b.title || '', ...chipOf(b) }));
  const places = [...document.querySelectorAll('#centre-pop .centre-opt')].map((b) => ({ id: b.dataset.centreId || '', title: b.title || '', ...chipOf(b) }));
  const rows = [...document.querySelectorAll('#tc-pop .tc-gen')].map((r) => ({ what: (r.querySelector('.tc-what') || {}).textContent || '', ...chipOf(r.querySelector('.tc-name') || r) }));
  const feats = [...document.querySelectorAll('#feats .feat')].filter((b) => !b.dataset.cut).map((b) => ({ key: b.dataset.key, name: b.textContent, color: rgb(b) }));
  return { ways, places, rows, feats };
});

section('his note of Thu 17 Dec 2026, 11:48: a generator has one name and one chip, in Play\'s list, Reload\'s list and Time + Color', async () => {
  const err0 = errors.length;
  const desk = contextOf(pickDevices('laptop')[0]);
  const seen = { ways: 0, places: 0, rows: 0, surfaces: 0, sides: 0, handles: 0 };
  const stale = [];
  for (const sig of SWEEP) {
    const { ctx, page: P } = await openBare(desk, 'k=' + sig + '&print=jets');
    await rest(P).catch(() => {});
    // the three lists, each opened as a hand opens it, and the cut row
    await P.evaluate(() => window.orbiflow.path.open());
    await waitFrames(P, 3);
    const a = await readLists(P);
    await P.evaluate(() => window.orbiflow.path.close());
    await P.evaluate(() => window.orbiflow.centre.open());
    await waitFrames(P, 3);
    const b = await readLists(P);
    await P.evaluate(() => window.orbiflow.centre.close());
    let c = { rows: [] };
    // (Time + Color's key is gray where the print takes no colouring of the group, the Jets of 532)
    if (await P.locator('#print-tc').isVisible().catch(() => false) && await P.locator('#print-tc').isEnabled().catch(() => false)) {
      await P.click('#print-tc');
      await P.waitForSelector('#tc-pop .tc-gen', { timeout: 4000 }).catch(() => {});
      c = await readLists(P);
      await P.keyboard.press('Escape');
    }
    await P.evaluate(() => window.orbiflow.setDecompose(true));
    await waitFrames(P, 3);
    const d = await readLists(P);
    const ways = a.ways, places = b.places, rows = c.rows, feats = d.feats;
    const colorOf = new Map(feats.map((f) => [noPort(f.name), f.color]));
    const exact = new Map(feats.map((f) => [f.name, f.color]));
    // (a handle's two ports are o⁻ and o⁺ in the cut row, each in its own colour; what goes round its waist is o, in
    //  the colour of one of them)
    const coloursFor = (s) => (exact.has(s) ? [exact.get(s)] : feats.filter((f) => noPort(f.name) === noPort(unprimed(s))).map((f) => f.color));
    const isFeat = (s) => coloursFor(s).length > 0;
    const isSide = (s) => unprimed(s).includes('–') && unprimed(s).split('–').every((x) => colorOf.has(x));
    // (on o∗∞∞ the cut row has the mirror whole, ∗∞∞, as one key; the lists name its two corners, ∗∞₁ and ∗∞₂)
    const ofWhole = (s) => feats.some((f) => /^∗[∞\d]{2,}$/.test(f.name)) && /^∗[∞\d][₀-₉](–∗[∞\d][₀-₉])?[′″]*$/.test(s);
    const inWords = (s) => WORD.test(s) || isFeat(s) || isSide(s) || ofWhole(s) || /^∗[₀-₉]*′*$/.test(s);
    const bad = [];
    const chipFaults = (x, where) => {
      if (!x.chip || !x.ico || !x.shapes) bad.push(where + ' "' + x.text + '" has no chip with a mark');
      if (!x.label && !x.what) bad.push(where + ' has a chip with no name');
      if (x.text !== x.label) bad.push(where + ' "' + x.text + '" shows more than its name "' + x.label + '"');
      if (x.label && !inWords(x.label) && !(where === 'Play' && /^Cut( \d+)?$/.test(x.label))) bad.push(where + ' "' + x.label + '" is no name of the cut row (' + feats.map((f) => f.name).join(' ') + ') and no word for a kind');
      if (x.weight && x.weight < 600) bad.push(where + ' "' + x.label + '" is not bold as the cut cards\' names are (' + x.weight + ')');
      // (the colours: each part that is a feature's name is in that feature's colour, and the mark in the first's)
      for (const q of x.parts) if (q.color && isFeat(q.text) && !coloursFor(q.text).includes(q.color)) bad.push(where + ' "' + x.label + '": ' + q.text + ' is ' + q.color + ', its key ' + coloursFor(q.text).join(' or '));
      if (isFeat(x.label) && !x.parts.some((q) => q.color)) bad.push(where + ' "' + x.label + '" is not in its feature\'s colour');
      const first = x.parts.find((q) => q.color);
      if (first && x.icoColor !== first.color) bad.push(where + ' "' + x.label + '": the mark is ' + x.icoColor + ', the name ' + first.color);
    };
    ways.forEach((w) => chipFaults(w, 'Play'));
    places.forEach((p) => chipFaults(p, 'Reload'));
    rows.forEach((r) => chipFaults(r, 'Time + Color'));
    for (const [list, where] of [[ways, 'Play'], [places, 'Reload'], [rows, 'Time + Color']]) {
      const twice = list.map((x) => (x.label ? x.label : x.what)).filter((l, i, all) => l && all.indexOf(l) !== i);
      if (twice.length) bad.push(where + ' has ' + twice.join(', ') + ' twice');
    }
    // Reload's places are the cut row's features, by its names, in its colours
    for (const p of places) if (!exact.has(p.label) && !ofWhole(p.label)) bad.push('Reload\'s "' + p.label + '" is not a key of the cut row');
    // what goes round a point is called by the point's name, in all three (round which of its three cusps Play goes on ∗∞∞∞ is not said)
    const placeNames = new Set(places.map((p) => p.label));
    for (const w of ways) if (/^(orbit|horo)/.test(w.id) && !placeNames.has(w.label) && !(w.id === 'horo' && WORD.test(w.label))) bad.push('Play\'s ' + w.id + ' "' + w.label + '" is no place of Reload\'s list');
    for (const r of rows) if (/rotation$/.test(r.what) && !placeNames.has(r.label)) bad.push('Time + Color\'s ' + r.what + ' "' + r.label + '" is no place of Reload\'s list');
    for (const r of rows) if (!r.what) bad.push('Time + Color\'s "' + r.label + '" does not say its kind');
    // one word for one kind, in the lists of a surface: what has one mark (a translation's arrow, a glide's broken one) is
    // called by one word, in the rows and in Play's names and what is said of them; and a row says its word once
    const kinds = new Map();
    for (const [mark, word, where] of [...rows.map((r) => [r.paths.join('|'), wordOf(r.what), 'Time + Color']), ...ways.filter((w) => WORD.test(w.label) && /^(slide|handle|glide|mirror)/.test(w.id)).map((w) => [w.paths.join('|'), wordOf(w.label), 'Play'])]) {
      if (kinds.has(mark) && kinds.get(mark) !== word) bad.push(where + ' says "' + word + '" of what is "' + kinds.get(mark) + '"');
      if (!kinds.has(mark)) kinds.set(mark, word);
    }
    for (const w of ways) { const word = /^(slide|handle)/.test(w.id) ? 'Translation' : /^glide/.test(w.id) ? 'Glide reflection' : /^(orbit|horo)/.test(w.id) ? 'Rotation about' : ''; if (!w.title.startsWith(word)) bad.push('Play\'s ' + w.id + ' is told as "' + w.title + '"'); }
    const alike = ways.map((w) => w.title).filter((t, i, all) => all.indexOf(t) !== i);
    if (alike.length) bad.push('two of Play\'s paths are told alike: ' + alike.join(', '));
    for (const r of rows) if (r.label && wordOf(r.label) === wordOf(r.what)) bad.push('Time + Color says "' + r.label + '" and "' + r.what + '" in one row');
    // one generator, one look: a name that stands in two lists is drawn the same in both
    const look = new Map();
    for (const x of [...ways, ...places, ...rows]) {
      const sig1 = JSON.stringify([x.parts.map((q) => [q.text, q.color]), x.icoColor]);
      if (look.has(x.label) && look.get(x.label) !== sig1 && isFeat(x.label)) bad.push('"' + x.label + '" is drawn differently in two lists');
      if (!look.has(x.label)) look.set(x.label, sig1);
    }
    // (his note of Wed 16 Dec 2026, 13:59, of the mirror's mark in Time + Color: "Can you get rid of the angular marks? …
    // Just like the vertical bar")
    for (const r of rows) if (r.what === 'mirror' && !(r.paths.length >= 1 && r.paths.every((p) => /^M0 -?[\d.]+V-?[\d.]+$/.test(p)) && r.shapes === r.paths.length)) bad.push('the mirror "' + r.label + '" is not marked by an upright bar alone: ' + r.paths.join(' | '));
    // (his note of Thu 17 Dec 2026, 11:53: "has auto and origin options; it's unclear what they do, maybe they need to be removed")
    for (const x of [...ways, ...places]) if (/^(auto|origin)$/i.test(x.text) || x.id === '' || x.id === 'origin') stale.push(sig + ': ' + (x.text || x.id));
    seen.ways += ways.length; seen.places += places.length; seen.rows += rows.length;
    seen.surfaces += ways.length && feats.length ? 1 : 0;
    seen.sides += [...ways, ...rows].filter((x) => isSide(x.label)).length;
    seen.handles += ways.filter((x) => /^o[₀-₉]*$/.test(x.label)).length;
    ok(bad.length === 0 && feats.length > 0 && ways.length > 0,
      sig + ': Play\'s paths, Reload\'s places and Time + Color\'s rows are chips named from the cut row, in its colours',
      bad.slice(0, 6).join('; ') + ' | ' + JSON.stringify({ feats: feats.map((f) => f.name), play: ways.map((w) => w.label), reload: places.map((p) => p.label), tc: rows.map((r) => (r.label + ' ' + r.what).trim()) }));
    await ctx.close();
  }
  ok(stale.length === 0, 'no Auto in Play\'s list and no Origin in Reload\'s, on any of the ' + SWEEP.length + ' surfaces', stale.slice(0, 6).join('; '));
  ok(seen.surfaces === SWEEP.length && seen.ways > 100 && seen.places > 80 && seen.rows > 60 && seen.sides > 30 && seen.handles >= 3,
    'the sweep read every list: paths, places, rows, mirrors named by their two corners, handles', JSON.stringify(seen));
  // (a translation is a longer word than a slide, and ooooooo has twelve that belong to no handle: the card ends inside the
  //  window on each of his screens, over the next key of the page, and what has no room there is a scroll away. The Jets
  //  have two keys of their own in the picture)
  for (const device of pickDevices('all')) {
    const bad = [], told = [];
    for (const [sig, print] of [['ooooooo', 'chain'], ['oooo', 'jets'], ['*iii', 'chain']]) {
      const { ctx, page: P } = await openBare(contextOf(device), 'k=' + sig + '&print=' + print + '&dec=0&tab=pattern');
      await rest(P).catch(() => {});
      await P.evaluate(() => window.orbiflow.path.open());
      await waitFrames(P, 3);
      const g = await P.evaluate(() => {
        const pop = document.getElementById('path-pop'), box = pop.getBoundingClientRect(), chips = [...document.querySelectorAll('#path-ways .path-way')], lost = [];
        const more = pop.scrollHeight > pop.clientHeight + 1, inside = box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth;
        const dialSeen = () => { const d = document.getElementById('path-dial').getBoundingClientRect(); return !d.height || (d.top >= box.top && d.bottom <= box.bottom); };
        const dial = dialSeen();
        for (const b of chips) {
          b.scrollIntoView({ block: 'nearest' });
          if (!dialSeen()) lost.push('the dial, at ' + b.textContent);
          const r = b.getBoundingClientRect();
          if (r.top < box.top - 1 || r.bottom > box.bottom + 1 || r.right > box.right - 6 || document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)?.closest('.path-way') !== b) lost.push(b.textContent);
        }
        pop.scrollTop = 0;
        const c = chips[0].getBoundingClientRect();
        const covers = [...document.querySelectorAll('button, input, select, a[href], [role="slider"]')].filter((e) => {
          const r = e.getBoundingClientRect();
          return !pop.contains(e) && r.width > 4 && r.height > 4 && r.left < box.right - 1 && r.right > box.left + 1 && r.top < box.bottom - 1 && r.bottom > box.top + 1 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
        }).map((e) => e.id || e.className);
        return { n: chips.length, lost, dial, covers, more, inside, wide: pop.scrollWidth > pop.clientWidth + 1, card: [box.top, box.bottom, innerHeight].map(Math.round), at: { x: (c.left + c.right) / 2, y: (c.top + c.bottom) / 2 } };
      });
      if (!g.inside || g.wide || !g.dial || g.lost.length || g.covers.length) bad.push(`${sig}: ${JSON.stringify(g)}`);
      // (a finger that pulls the list, or a wheel over it, moves it, and chooses nothing)
      if (g.more) {
        if (device.touch) await (await ctx.newCDPSession(P)).send('Input.synthesizeScrollGesture', { ...g.at, yDistance: -160, gestureSourceType: 'touch', speed: 800 });
        else { await P.mouse.move(g.at.x, g.at.y); await P.mouse.wheel(0, 160); }
        await P.waitForTimeout(300);
        const s = await P.evaluate(() => { const pop = document.getElementById('path-pop'); return { top: pop.scrollTop, all: pop.scrollHeight - pop.clientHeight, dir: window.orbiflow.path.get().dir, on: !!window.orbiflow.play() }; });
        if (!(s.top >= Math.min(20, s.all - 1)) || s.dir !== null || s.on) bad.push(`${sig}, pulled: ${JSON.stringify(s)}`);
      }
      told.push(`${sig} ${g.n} names to ${g.card[1]} of ${g.card[2]} px${g.more ? ', scrolls' : ''}`);
      await ctx.close();
    }
    ok(bad.length === 0, device.name + ': Play\'s card ends inside the window and covers no key of the page; every name of its longest lists is seen or a scroll away, and the dial is always seen', bad.length ? bad.join('; ') : `(${told.join('; ')})`);
  }
  // (and in a row of Time + Color the word is all that names a generator of no feature: it is whole beside the longest names,
  //  with four offsets on offer. On his laptop o∗∞∞ read "transl…")
  for (const [name, opts] of [...['laptop', 'ipad-chrome', 'pixel-10'].map((id) => pickDevices(id)[0]).map((d) => [d.name, contextOf(d)]), ['a small phone', { viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: 'dark' }]]) {
    const bad = [];
    let rows = 0;
    for (const sig of ['o*ii', '*22*', 'oo']) {
      const { ctx, page: P } = await openBare(opts, 'k=' + sig + '&print=clocks');
      await rest(P).catch(() => {});
      await P.click('#print-tc');
      await P.click('#tc-tab-time');
      await P.click('#tc-pop [data-act="m"][data-val="4"]');
      await waitFrames(P, 3);
      const g = await P.evaluate(() => {
        const pop = document.getElementById('tc-pop'), all = [...pop.querySelectorAll('.tc-gen')];
        return { n: all.length, four: all.filter((r) => r.querySelectorAll('.tc-chip:not(.tc-gone)').length === 4).length, wide: pop.scrollWidth > pop.clientWidth + 1, cut: all.map((r) => r.querySelector('.tc-what')).filter((w) => w.scrollWidth > w.clientWidth).map((w) => `"${w.textContent}" has ${w.clientWidth} of ${w.scrollWidth} px`) };
      });
      rows += g.n;
      if (!g.four || g.wide || g.cut.length) bad.push(`${sig}: ${JSON.stringify(g)}`);
      await ctx.close();
    }
    ok(bad.length === 0 && rows > 10, name + ': with the period in four, no word of a row of Time + Color is cut short', bad.length ? bad.join('; ') : `(${rows} rows)`);
  }
  ok(errors.length === err0, 'no error on the page while the lists were read', errors.slice(err0, err0 + 3).join(' | '));
}, 24);
