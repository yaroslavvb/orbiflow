import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';

section('the views\' names, written two ways ("3D Globe" and "Peirce Quincuncial", but "Flat plane"; "in the poincaré disc" on the Pattern\'s tab), found on Sat 12 Dec 2026: a capital for the first letter and for a person\'s name and no other, wherever a view is named, in each kind of surface', async () => {
  const err0 = errors.length;
  const PERSONS = ['Poincaré', 'Klein', 'Riemann', 'Peirce', 'Lee', 'Mercator'], low = (w) => PERSONS.includes(w) || /^\d/.test(w) || (w === w.toLowerCase() && !PERSONS.some((p) => p.toLowerCase() === w));
  const alone = (name) => { const [w, ...rest] = name.split(/[\s-]+/); return !!w && (/^\d/.test(w) || (w[0] === w[0].toUpperCase() && w.slice(1) === w.slice(1).toLowerCase())) && rest.every(low); };
  const inLine = (text) => text.split(/[\s-]+/).every(low);
  // (a sphere has Mercator's strip since Tue 22 Dec 2026, and the projective disc after it where its group has a centre; the equal-area disc of the others is in the long list alone since Wed 23 Dec: src/sphere-chart.js, sphereChartsListed)
  const FAMILIES = [['3333', ['disc', 'log', 'band']], ['532', ['globe', 'stereo', 'peirce', 'mercator']], ['*532', ['globe', 'stereo', 'peirce', 'mercator', 'projdisc']], ['333', ['plane', 'proj', 'riemann', 'inverted']], ['ii', ['plane', 'ring']], ['5.', ['plane', 'riemann']]];
  const rows = [], names = new Set(); let n = 0;
  for (const device of pickDevices('pixel-10,ipad-chrome,laptop')) {
    const { ctx: xc, page: P } = await openBare(contextOf(device), 'k=632&marks=0&print=pebbles');
    await rest(P);
    const press = async (sel) => { if (device.touch) await P.tap(sel); else await P.click(sel); await waitFrames(P, 3); };
    for (const [sig, ids] of FAMILIES) {
      const was = await P.evaluate(() => window.orbiflow.state().sig);
      await P.fill('#custom-in', sig); await P.waitForFunction((was) => window.orbiflow.state().sig !== was, was, { timeout: 6000 }).catch(() => null); await rest(P);
      await press('#views-key'); await P.waitForFunction(() => window.orbiflow.views().open && !window.orbiflow.views().sliding, null, { timeout: 6000 }).catch(() => null);
      const listed = await P.evaluate(() => [...document.querySelectorAll('#views-note .views-row')].map((b) => [b.dataset.view, b.querySelector('.views-name').textContent.trim()]));
      if (listed.map((x) => x[0]).join() !== ids.join()) rows.push(`${device.id}, ${sig}: the list has ${listed.map((x) => x[0]).join() || 'nothing'}`);
      // (from the last to the first: the first is the one in front, and a press on it would change nothing)
      for (const [id, name] of listed.slice().reverse()) {
        await press(`#views-note .views-row[data-view="${id}"]`); await P.waitForFunction((id) => window.orbiflow.state().chart === id, id, { timeout: 6000 }).catch(() => null); await rest(P);
        const g = await P.evaluate(() => { const a = (id, k) => document.getElementById(id).getAttribute(k) || '', s = window.orbiflow.state(); return { chart: s.chart, address: s.address, key: a('views-key', 'title'), label: a('views-key', 'aria-label'), tab: a('tab-pattern', 'title'), tabS: a('tab-surface', 'title'), tabL: a('tab-pattern', 'aria-label'), tabSL: a('tab-surface', 'aria-label'), canvas: a('c2', 'aria-label') }; });
        const told = (/^The pattern, in the (.*?)\. /.exec(g.canvas) || [])[1];
        n++; names.add(name);
        const bad = [!alone(name) && `the list says "${name}"`, g.key !== name && `its key "${g.key}"`, g.label !== 'View: ' + name && `its key, to a reader, "${g.label}"`, g.tab !== '2D view' && `the 2D view tab "${g.tab}"`, g.tabS !== '3D view' && `the 3D view tab "${g.tabS}"`, g.tabL !== '2D view' && `the 2D view label "${g.tabL}"`, g.tabSL !== '3D view' && `the 3D view label "${g.tabSL}"`, told && !inLine(told) && `the picture, to a reader, "in the ${told}"`,
          (g.chart !== id || (id !== ids[0] && !g.address.includes('chart=' + id)) || (id === ids[0] && /chart=/.test(g.address))) && `the address ${g.address}`].filter(Boolean);
        if (bad.length) rows.push(`${device.id}, ${sig}, ${id}: ${bad.join(', ')}`);
      }
      await press('#views-key');
    }
    await xc.close();
  }
  ok(rows.length === 0 && n === 3 * FAMILIES.reduce((k, [, ids]) => k + ids.length, 0), 'on the phone, the iPad and the laptop, in the hyperbolic plane, on the sphere, a wallpaper, a frieze and a rosette: each view has one name, in the list, on its key and to a reader of the screen, with a capital for its first letter and for a person\'s name only; the tabs say "2D view" and "3D view" (his note of Sun 20 Dec 2026, 11:40); the addresses say what they said',
    rows.length ? `${rows.length} wrong: ${rows.slice(0, 6).join(' | ')}` : `(${[...names].join(', ')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 30);
