import path from 'node:path';
import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { here, section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';
import { CHART } from '../helpers/chart.mjs';

// ---- the views' selector: names and no other word (his notes of Thu 10 Dec 2026, 12:44 and 14:20, spoken on the iPad
// with the hyperbolic plane's views and then the sphere's in front of him; the class is every kind of surface that has
// views, at every screen of his, in what is seen and in what a reader of the screen is told)
section('his notes of Thu 10 Dec 2026, 12:44 ("I don\'t need explanation for the view selector like Poincaré disk upper half-plane. I just need the, labels, like Poincaré disk. Drop the description") and 14:20 ("I just need the name. I don\'t need the description"): on every kind of surface, at each of his screens, the selector has the views\' names and no other word, by sight and for a reader of the screen', async () => {
  const err0 = errors.length;
  const { sphereChartsListed, SPHERE_CHART_NAMES } = await import(path.join(here, '..', 'src', 'sphere-chart.js')), { euclidChartsFor, euclidChartName } = await import(path.join(here, '..', 'src', 'euclid-chart.js'));
  const flat = (sub) => euclidChartsFor(sub).map((id) => euclidChartName(id, sub)), ball = (sub) => sphereChartsListed(sub).map((id) => SPHERE_CHART_NAMES[id]);
  const KINDS = [['3333', 'the hyperbolic plane', CHART.CHARTS_OFFERED.map((id) => CHART.CHART_NAMES[id])], ['532', 'the sphere', ball('noncentro')], ['*532', 'a sphere whose group turns it inside out', ball('centro')], ['333', 'a wallpaper', flat('wallpaper')], ['22i', 'a frieze', flat('frieze')], ['5.', 'a rosette', flat('rosette')]];
  /** What is seen of the selector: each word painted in its list and on its key, and each tooltip; and the rows, how tall, and one under another. */
  const seen = (pg) => pg.evaluate(() => {
    const note = document.getElementById('views-note'), key = document.getElementById('views-key');
    const wordsOf = (root) => {
      const out = [], walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let t = walk.nextNode(); t; t = walk.nextNode()) {
        const text = t.data.replace(/\s+/g, ' ').trim(); if (!text) continue;
        let on = true;
        for (let e = t.parentElement; e && on; e = e === root ? null : e.parentElement) { const r = e.getBoundingClientRect(), c = getComputedStyle(e); on = r.width > 4 && r.height > 4 && c.visibility === 'visible' && c.display !== 'none' && Number(c.opacity) > 0; }
        if (on) out.push(text);
      }
      return out;
    };
    const rows = [...note.querySelectorAll('.views-row')].map((b) => b.getBoundingClientRect());
    return { open: window.orbiflow.views().open, list: wordsOf(note), key: wordsOf(key), tips: [key, ...note.querySelectorAll('*')].map((e) => e.getAttribute('title')).filter(Boolean), low: Math.min(...rows.map((r) => r.height)), under: rows.every((r, i) => i === 0 || r.top >= rows[i - 1].bottom - 0.5 || (rows.length > 3 && i === Math.ceil(rows.length / 2) && note.dataset.cols === '2' && Math.abs(r.top - rows[0].top) < 1 && r.left >= rows[0].right)), in: rows.every((r) => r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth + 0.5 && r.bottom <= window.innerHeight + 0.5) };
  });
  const bad = [], told = new Set(); let n = 0;
  for (const device of pickDevices('all')) {
    const { ctx: xc, page: P } = await openBare(contextOf(device), 'k=632&marks=0&print=pebbles');
    await rest(P);
    const cdp = await xc.newCDPSession(P); await cdp.send('DOM.enable'); await cdp.send('Accessibility.enable');
    /** What a reader of the screen is told of an element and all in it: each name, and each description, with its part. */
    const heard = async (sel) => {
      const { root } = await cdp.send('DOM.getDocument', { depth: 0 }), { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: sel });
      const { nodes } = await cdp.send('Accessibility.queryAXTree', { nodeId });
      return nodes.filter((x) => !x.ignored && !/^(InlineTextBox|generic|none)$/.test((x.role && x.role.value) || '')).map((x) => ({ role: x.role.value, name: (x.name && x.name.value) || '', more: (x.description && x.description.value) || '' }));
    };
    const press = async (sel) => { if (device.touch) await P.tap(sel); else await P.click(sel); };
    for (const [sig, kind, names] of KINDS) {
      const was = await P.evaluate(() => window.orbiflow.state().sig);
      await P.fill('#custom-in', sig); await P.waitForFunction((was) => window.orbiflow.state().sig !== was, was, { timeout: 6000 }).catch(() => null); await rest(P);
      await press('#views-key'); await P.waitForFunction(() => window.orbiflow.views().open && !window.orbiflow.views().sliding, null, { timeout: 6000 }).catch(() => null); await waitFrames(P, 4);
      for (let y = null, same = 0, i = 0; i < 60 && same < 4; i++) { const now = await P.evaluate(() => window.scrollY); same = now === y ? same + 1 : 0; y = now; await waitFrames(P, 1); }   // (the page goes up under the list where the screen is short)
      const s = await seen(P), now = await P.evaluate(() => window.orbiflow.views().rows.findIndex((r) => r.on));
      const key = await heard('#views-key'), list = await heard('#views-note');
      const head = `${['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'][names.length]} views of the pattern`;
      // (the group by how many views there are, the choices by "The view in front", each choice by its name, and no word else)
      const part = (role) => list.filter((x) => x.role === role).map((x) => x.name).join('|'), told1 = [...new Set(list.map((x) => x.name).filter(Boolean))].sort().join('|');
      n++; for (const x of [...key, ...list]) told.add(x.name);
      const wrong = [
        !s.open && 'it did not open',
        s.list.join('|') !== names.join('|') && `the list reads "${s.list.join(' | ')}"`,
        s.key.length > 0 && `its key reads "${s.key.join(' ')}"`,
        s.tips.join('|') !== names[now] && `the tooltips say "${s.tips.join(' | ')}"`,
        !(key.length === 1 && key[0].role === 'button' && key[0].name === `View: ${names[now]}`) && `the key is told as "${key.map((x) => `${x.role} ${x.name}`).join(' | ')}"`,
        !(part('group') === head && part('radiogroup') === 'The view in front' && part('radio') === names.join('|') && told1 === [head, 'The view in front', ...names].sort().join('|')) && `the list is told as "${list.map((x) => `${x.role} ${x.name}`).join(' | ')}"`,
        [...key, ...list].some((x) => x.more && x.more !== names[now]) && `and described: "${[...key, ...list].map((x) => x.more).filter(Boolean).join(' | ')}"`,
        !(s.low >= 43.5 && s.under && s.in) && `the rows: the lowest ${Math.round(s.low)} px${s.under ? '' : ', not one under another'}${s.in ? '' : ', out of the window'}`,
      ].filter(Boolean);
      if (wrong.length) bad.push(`${device.id}, ${kind}: ${wrong.join(', ')}`);
      await press('#views-key'); await P.waitForFunction(() => !window.orbiflow.views().open && !window.orbiflow.views().sliding, null, { timeout: 6000 }).catch(() => null);
    }
    await xc.close();
  }
  ok(bad.length === 0 && n === KINDS.length * pickDevices('all').length && n === 54, 'in the hyperbolic plane, on the sphere (its two kinds), a wallpaper, a frieze and a rosette, at each of his five screens and in Spacesheep\'s frame: the views stand one under another (the ball\'s four or five in two columns where one would slide the page up from under the finger, as on his Pixel 10), each row a finger\'s height and whole in the window, and what is to be read there is the views\' names and nothing else; the key has the name of the view in front; and a reader of the screen is told those names, how many there are and that one is in front, with no description of any',
    bad.length ? `${bad.length} of ${n} wrong: ${bad.slice(0, 4).join('; ')}` : `(${n} lists; all that is told: ${[...told].join(', ')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 30);
