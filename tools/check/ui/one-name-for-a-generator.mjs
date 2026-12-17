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
const SWEEP = [
  '*642', '*2223', '2222', '3333', '23*', '442', 'o22', '23i', '**', '532', '*532', '22x', 'o', '2*22', '4*2', 'xx',
  '222f', '*33i', '22222', 'oo', '*2222', '3*3', '22*', '*x', '*632', '333', '632', 'x2222', '*', '2*', '3x', '*22i',
];
// (a generator that is no feature's has the word for its kind, numbered where there are several; Spin, Left and
// Right are Play's moves of the view, which follow no generator)
const WORD = /^(Mirror|Turn|Rotoreflection|Slide|Glide|Horocycle|Spin|Left|Right)( \d+)?′*$/;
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
    const inWords = (s) => WORD.test(s) || isFeat(s) || isSide(s) || /^∗[₀-₉]*′*$/.test(s);
    const bad = [];
    const chipFaults = (x, where) => {
      if (!x.chip || !x.ico || !x.shapes) bad.push(where + ' "' + x.text + '" has no chip with a mark');
      if (!x.label) bad.push(where + ' has a chip with no name');
      if (x.label && x.text !== x.label) bad.push(where + ' "' + x.text + '" shows more than its name "' + x.label + '"');
      if (x.label && !inWords(x.label)) bad.push(where + ' "' + x.label + '" is no name of the cut row (' + feats.map((f) => f.name).join(' ') + ') and no word for a kind');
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
      const twice = list.map((x) => x.label).filter((l, i, all) => l && all.indexOf(l) !== i);
      if (twice.length) bad.push(where + ' has ' + twice.join(', ') + ' twice');
    }
    // Reload's places are the cut row's features, by its names, in its colours
    for (const p of places) if (!exact.has(p.label)) bad.push('Reload\'s "' + p.label + '" is not a key of the cut row');
    // what goes round a point is called by the point's name, in all three
    const placeNames = new Set(places.map((p) => p.label));
    for (const w of ways) if (/^(orbit|horo)/.test(w.id) && !placeNames.has(w.label)) bad.push('Play\'s ' + w.id + ' "' + w.label + '" is no place of Reload\'s list');
    for (const r of rows) if (/rotation$/.test(r.what) && !placeNames.has(r.label)) bad.push('Time + Color\'s ' + r.what + ' "' + r.label + '" is no place of Reload\'s list');
    for (const r of rows) if (!r.what) bad.push('Time + Color\'s "' + r.label + '" does not say its kind');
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
      bad.slice(0, 6).join('; ') + ' | ' + JSON.stringify({ feats: feats.map((f) => f.name), play: ways.map((w) => w.label), reload: places.map((p) => p.label), tc: rows.map((r) => r.label) }));
    await ctx.close();
  }
  ok(stale.length === 0, 'no Auto in Play\'s list and no Origin in Reload\'s, on any of the ' + SWEEP.length + ' surfaces', stale.slice(0, 6).join('; '));
  ok(seen.surfaces === SWEEP.length && seen.ways > 100 && seen.places > 80 && seen.rows > 60 && seen.sides > 30 && seen.handles >= 3,
    'the sweep read every list: paths, places, rows, mirrors named by their two corners, handles', JSON.stringify(seen));
  ok(errors.length === err0, 'no error on the page while the lists were read', errors.slice(err0, err0 + 3).join(' | '));
}, 9);
