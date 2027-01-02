import path from 'node:path';
import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { here, section, errors, ok, waitFrames, open, state } from '../harness.mjs';
import { toFigure } from '../helpers/to-figure.mjs';

// ---- the corners of a mirror on the shape, each with the sign of its order. (∗642's three corners were three red balls
// alike, one could not tell the 6 from the 4, and 532 had a sign at each point. His rule for the marks, Thu 3 Dec 2026:
// "use crystallographic symbols ... to mark the location of those features"; and of Fri 11 Dec, 22:03: "if they're
// behind, I shouldn't be able to see them")
section('on the shape every corner of a mirror that one sees has the sign of its order beside it, in its feature\'s colour, and one behind the figure has none; a corner at infinity has none: plates, cups, tubes, bands, wedges and strips', async () => {
  const err0 = errors.length, ipad = pickDevices('ipad-chrome')[0];
  const { markPath } = await import(path.join(here, '..', 'src', 'marks.js')), { featuresOf, makeModel, parseSignature } = await import(path.join(here, '..', 'src', 'model.js')), { precoded } = await import(path.join(here, 'jets-list.mjs'));
  const cornersOf = (s) => parseSignature(s).mirrors.flat().filter(Number.isFinite).sort((a, b) => a - b), cones = (s) => parseSignature(s).orders.filter(Number.isFinite).length;
  // The class: every surface of the catalogue and of the chips with such a corner, and those he can type whose corners
  // stand on a figure of another kind (two mirrors, a cup with several corners or on a handle, a band, a funnel)
  const LIST = [...new Set([...precoded(), '*23*4', '*23*22', '*2i*3', '*23*i', '*23x', '*2ix', 'f*23', 'f*2i', '22*23i', '222*234', 'o*23', '*2345', '*234567', '*23i4', '*22ii', '*2i2i', '*222i', '*2i', '2*3i', '4*2i'])].filter((s) => cornersOf(s).length);
  const shapes = Object.fromEntries([...new Set(LIST.flatMap(cornersOf))].map((n) => [n, markPath(n, 6)]));
  // The eyes: as the page opens, from the side, from behind, from below, and as he held ∗∞∞∞
  const EYES = { home: null, side: { az: 1.2, el: 0.15, zoom: 1, roll: 0 }, behind: { az: 2.75, el: 0.2, zoom: 1, roll: 0 }, below: { az: 0.5, el: -0.6, zoom: 1, roll: 0 }, his: { az: 1.267, el: 0.249, zoom: 1, roll: 1.346 } };
  /**
   * In the page: the figure drawn for each eye, and for each corner what the picture shows at its place (seen: the share of
   * its bead that has its feature's colour, told by the shares of red, green and blue; edge: the figure ends so near it,
   * a bead and a mirror's rail away) and the sign that stands for it: the nearest one of its order's shape in that
   * colour, each sign once. over: the signs that are left.
   */
  const read = (P, eyes) => P.evaluate(([eyes, shapes]) => {
    const S = window.orbiflow.stage, c = S.canvas, o = document.createElement('canvas'), g = o.getContext('2d', { willReadFrequently: true }), home = { ...S.view }, out = {};
    const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), share = (d, i) => { const s = d[i] + d[i + 1] + d[i + 2] || 1; return [d[i] / s, d[i + 1] / s, d[i + 2] / s]; };
    for (const [name, eye] of Object.entries(eyes)) {
      S.expose(eye || home);
      const box = c.getBoundingClientRect(), k = c.width / box.width;
      o.width = c.width; o.height = c.height; g.drawImage(c, 0, 0);               // (the picture, once)
      const signs = [...document.querySelectorAll('#labels3 .fig-label')].filter((el) => el.style.visibility !== 'hidden' && el.querySelector('svg')).map((el) => { const q = el.querySelector('svg').getBoundingClientRect(), l = el.getBoundingClientRect(); return { d: el.querySelector('path').getAttribute('d'), rgb: getComputedStyle(el.querySelector('svg')).fill.match(/[\d.]+/g).slice(0, 3).map(Number), at: [q.x + q.width / 2 - box.x, q.y + q.height / 2 - box.y], px: Math.min(q.width, q.height), name: el.textContent, inside: l.left >= box.left - 1 && l.right <= box.right + 1 && l.top >= box.top - 1 && l.bottom <= box.bottom + 1 }; });
      const spots = S.cornersAt ? S.cornersAt().map((w) => {
        const q = S.project(w.at), r = Math.max(...[[w.r, 0, 0], [0, w.r, 0], [0, 0, w.r]].map((v) => { const p = S.project([w.at[0] + v[0], w.at[1] + v[1], w.at[2] + v[2]]); return far([p.x, p.y], [q.x, q.y]); }));
        const n = Math.max(1, Math.round(0.9 * r * k)), x0 = Math.round(q.x * k), y0 = Math.round(q.y * k), want = share(w.rgb || [0, 0, 0], 0);
        const d = g.getImageData(x0 - n, y0 - n, 2 * n + 1, 2 * n + 1).data; let all = 0, mine = 0;
        for (let y = -n; y <= n; y++) for (let x = -n; x <= n; x++) { if (x * x + y * y > n * n) continue; all++; const i = 4 * ((y + n) * (2 * n + 1) + x + n), s = share(d, i); if (d[i + 3] > 60 && Math.abs(s[0] - want[0]) + Math.abs(s[1] - want[1]) + Math.abs(s[2] - want[2]) < 0.25) mine++; }
        let edge = false;
        for (let a = 0; a < 16 && !edge; a++) edge = g.getImageData(Math.round(x0 + 1.6 * r * k * Math.cos((a * Math.PI) / 8)), Math.round(y0 + 1.6 * r * k * Math.sin((a * Math.PI) / 8)), 1, 1).data[3] < 60;
        return { order: w.order, rgb: w.rgb, at: [q.x, q.y], r, seen: mine / all, edge, sign: null };
      }) : [];
      // (a surface that opens with the scissors on stands there as the shape that they cut, body-figure.js, and no bead is at its corners. Whether one is in sight say the shape's triangles: none
      // of them is before it, and it is hidden where one is before it and before every place 24 px from it)
      const cut = S.pose.named?.marks?.({ f: [0, 0, -1] }) ?? [], mesh = cut.length ? S.pose.named.shade() : null, flat = mesh && Array.from({ length: mesh.n }, (_, i) => S.project([mesh.pos[3 * i], mesh.pos[3 * i + 1], mesh.pos[3 * i + 2]]));
      const before = (x, y, depth) => {
        for (let t = 0; t < mesh.tri.length; t += 3) {
          const [a, b, c] = [flat[mesh.tri[t]], flat[mesh.tri[t + 1]], flat[mesh.tri[t + 2]]], all = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
          const u = ((x - a.x) * (c.y - a.y) - (y - a.y) * (c.x - a.x)) / all, v = ((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x)) / all;
          if (u >= 0 && v >= 0 && u + v <= 1 && 1 / ((1 - u - v) / a.w + u / b.w + v / c.w) < depth) return true;
        }
        return false;
      };
      for (const m of cut) {
        const who = m.number ? null : S.deco.port(m.end.key), order = m.number ? 0 : m.order ?? (m.end.kind === 'corner' ? who.order : 0);
        if (!order || !Number.isFinite(order)) continue;
        const q = S.project(m.x), near = q.w - 0.1 * S.pose.radius, about = (r) => Array.from({ length: 16 }, (_, i) => before(q.x + r * Math.cos((i * Math.PI) / 8), q.y + r * Math.sin((i * Math.PI) / 8), near)), hid = before(q.x, q.y, near);
        spots.push({ order, rgb: who.color.map((v) => Math.round(255 * v)), at: [q.x, q.y], r: 0, cut: hid && about(24).every(Boolean) ? 'hidden' : !hid && !about(6).some(Boolean) ? 'seen' : 'half', sign: null });
      }
      const pairs = spots.flatMap((w, i) => signs.map((m, j) => ({ i, j, d: far(w.at, m.at), like: m.d === shapes[w.order] && !!w.rgb && m.rgb.every((v, e) => Math.abs(v - w.rgb[e]) <= 1) }))).filter((p) => p.like).sort((a, b) => a.d - b.d), used = new Set();
      for (const p of pairs) if (!spots[p.i].sign && !used.has(p.j) && p.d < 70) { used.add(p.j); spots[p.i].sign = { d: p.d, px: signs[p.j].px, inside: signs[p.j].inside, name: signs[p.j].name }; }
      out[name] = { spots, signs: signs.length, over: signs.length - used.size };
    }
    S.expose(home);
    return out;
  }, [eyes, shapes]);
  // (a bead half behind an edge, or just behind the figure's own, is judged neither way)
  const IN = 0.6, OUT = 0.02;
  const judge = (sig, eye, r, bad, tally) => {
    const want = cornersOf(sig), got = r.spots.map((w) => w.order).sort((a, b) => a - b);
    if (String(want) !== String(got)) { bad.push(`${sig} (${eye}): ${got.length ? 'corners of orders ' + got : 'no corner'} told for ${want}, and ${r.signs} signs on the figure`); return; }
    for (const w of r.spots) {
      const say = `${sig} (${eye}): the ${w.order} at ${w.at.map(Math.round)}`;
      if (w.cut) {
        if (w.cut === 'half') { tally.half++; continue; }
        tally[w.cut === 'seen' ? 'seen' : 'hid']++; tally.cut++;
        if (w.cut === 'hidden') { if (w.sign) bad.push(`${say} is behind the shape and has a sign ${w.sign.d.toFixed(0)} px from it`); }
        else if (!w.sign) bad.push(`${say} is in sight on the shape and has no sign`);
        else if (!(Math.abs(w.sign.px - 13) < 0.6 && w.sign.inside)) bad.push(`${say}: its sign is ${w.sign.px.toFixed(0)} px${w.sign.inside ? '' : ', cut off by the box'}`);
        continue;
      }
      if (w.seen >= IN) { tally.seen++; if (!w.sign) bad.push(`${say} is in sight and has no sign`); else { tally.far = Math.max(tally.far, w.sign.d - w.r); if (!(Math.abs(w.sign.px - 13) < 0.6 && w.sign.inside && w.sign.d < w.r + 24 + 9 * w.sign.name.length)) bad.push(`${say}: its sign is ${w.sign.px.toFixed(0)} px, ${w.sign.d.toFixed(0)} px from it${w.sign.inside ? '' : ', cut off by the box'}`); } }
      else if (w.seen <= OUT && !w.edge) { tally.hid++; if (w.sign) bad.push(`${say} is behind the figure and has a sign ${w.sign.d.toFixed(0)} px from it`); }
      else tally.half++;
    }
    if (r.over > cones(sig)) bad.push(`${sig} (${eye}): ${r.over} signs more than its corners, and it has ${cones(sig)} cone points`);
  };
  // And the names (his rule of Thu 3 Dec 2026: names only while cutting; the figure named its cone points and its cups then
  // and no other corner). One at infinity has its name past the end that runs out there. As the page opens a plate shows all
  // of its corners; on a tube or a band one may stand behind.
  const names = async (P, sig, bad, tally) => {
    const want = featuresOf(makeModel(sig)).filter((x) => x.kind === 'corner' || x.kind === 'ideal-corner');
    if (!want.length) return;
    // (once it stands: a shape that makes room for the key "Unfold!" goes from there to its place as the scissors come and the key goes, in 0.4 s, since Thu 31 Dec 2026, and on the phone's lower stage its lowest name is cut in the first tenth of a second)
    const read = async (cutting) => { await P.evaluate((on) => window.orbiflow.setDecompose(on), cutting); await waitFrames(P, 3); await P.waitForFunction(() => !window.orbiflow.stage.loopState(performance.now()).dirty, null, { timeout: 8000 }).catch(() => null); return P.evaluate(() => {
      const S = window.orbiflow.stage, c = S.canvas, o = document.createElement('canvas'), g = o.getContext('2d', { willReadFrequently: true });
      S.expose({ ...S.view });
      const box = c.getBoundingClientRect(), k = c.width / box.width;
      o.width = c.width; o.height = c.height; g.drawImage(c, 0, 0);
      return { plate: S.pose.pieces.every((p) => p.plate), names: [...document.querySelectorAll('#labels3 .fig-label')].filter((el) => el.style.visibility !== 'hidden' && el.textContent.trim()).map((el) => {
        const q = el.getBoundingClientRect(), w = Math.max(1, Math.round(q.width * k)), h = Math.max(1, Math.round(q.height * k)), d = g.getImageData(Math.round((q.left - box.left) * k), Math.round((q.top - box.top) * k), w, h).data; let on = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 200) on++;
        return { text: el.textContent.trim(), rgb: getComputedStyle(el).color.match(/[\d.]+/g).slice(0, 3).map(Number), on: on / (w * h), inside: q.left >= box.left - 1 && q.right <= box.right + 1 && q.top >= box.top - 1 && q.bottom <= box.bottom + 1 };
      }) };
    }); };
    const off = await read(false), on = await read(true);
    if (off.names.length) bad.push(`${sig}: ${off.names.length} names with the scissors off`);
    for (const x of want) {
      const rgb = x.color.slice(1).match(/../g).map((h) => parseInt(h, 16)), own = on.names.filter((n) => n.text === x.name && n.rgb.every((v, e) => Math.abs(v - rgb[e]) <= 1));
      if (own.length > 1 || (!own.length && on.plate)) bad.push(`${sig}: ${own.length} names ${x.name} (${x.key}) on the figure`);
      if (own.length !== 1) { tally.behind++; continue; }
      tally.names++;
      if (!own[0].inside) bad.push(`${sig}: ${x.name} (${x.key}) is cut off by the box`);
      if (x.kind === 'ideal-corner') { tally.ends++; if (own[0].on > 0.1) bad.push(`${sig}: ${x.name} (${x.key}) stands ${(100 * own[0].on).toFixed(0)} % on the figure`); }
    }
  };
  {
    const { ctx: xc, page: P } = await open({ ...contextOf(ipad), colorScheme: 'dark' }, 'k=532&tab=surface&coat=plane&print=commas', true, true);
    const bad = [], tally = { seen: 0, hid: 0, half: 0, far: 0, cut: 0 }, wrong = [], named = { names: 0, ends: 0, behind: 0 };
    let done = 0;
    for (const sig of [...LIST, '*iii', '*iiii', '*iiiii', '*i*i', '*ix', '3*i', '2*ii', '*i|*', '*2|*i|*']) {
      await toFigure(P, sig, '&coat=plane');
      if (LIST.includes(sig)) { for (const [eye, x] of Object.entries(await read(P, EYES))) judge(sig, eye, x, bad, tally); done++; }
      await names(P, sig, wrong, named);
    }
    ok(bad.length === 0 && done >= 60 && tally.seen > 600 && tally.cut > 100 && tally.hid > 20, `at the iPad's size, from five sides, on each of the ${LIST.length} surfaces with such a corner: one that is seen has the sign of its order, in its colour, as small as the cone points' (13 px, since he said of 16 that they were "too prominent", Thu 3 Dec 2026), within 24 of its bead (and the width of its name, where the scissors give it one), whole in the picture; one that the figure hides has none; and no sign stands for anything else`, bad.length ? `${bad.length} wrong: ${bad.slice(0, 6).join('; ')}` : `(${tally.seen} corners seen, ${tally.cut} of them on the shape that the scissors cut, ${tally.hid} hidden, ${tally.half} half behind an edge; a sign ${tally.far.toFixed(0)} px from its bead at most)`);
    ok(wrong.length === 0 && named.names > 150 && named.ends > 30, 'while the scissors are on, and only then, every such corner has its feature\'s name too, in its colour, and a corner at infinity has its name past the end that runs out there', wrong.length ? `${wrong.length} wrong: ${wrong.slice(0, 6).join('; ')}` : `(${named.names} names, ${named.ends} of them at infinity; ${named.behind} behind a tube or a band)`);
    await xc.close();
  }
  {
    // (one of each kind of figure, at his devices' sizes, by day and by night; and on the phone, whose box is the smallest,
    // the names of the ones whose ends run out at its edge)
    const bad = [], said = [], tally = { seen: 0, hid: 0, half: 0, far: 0, cut: 0 }, wrong = [], named = { names: 0, ends: 0, behind: 0 };
    for (const device of pickDevices('ipad-chrome,laptop,pixel-10')) for (const colorScheme of ['light', 'dark']) {
      const { ctx: xc, page: P } = await open({ ...contextOf(device), colorScheme }, 'k=532&tab=surface&coat=plane&print=commas&theme=' + colorScheme, true, true);
      if ((await state(P)).dark !== (colorScheme === 'dark')) bad.push(`${device.name}: the page is not in its ${colorScheme} look`);
      for (const sig of ['*642', '*532', '*22', '3*3', '33*23', '*23*4', '*23x', '*5.', '*22i', 'f*23', '*23i']) {
        await toFigure(P, sig, '&coat=plane');
        judge(sig, `${device.name}, ${colorScheme}`, (await read(P, { home: null })).home, bad, tally);
      }
      if (device.id === 'pixel-10' && colorScheme === 'dark') for (const sig of ['*iiii', '*iiiiii', '*2i2i', '*i*i', '*23*i', '*i|*|*', '*22i2i', '*2223']) { await toFigure(P, sig, '&coat=plane'); await names(P, sig, wrong, named); }
      await xc.close();
    }
    ok(wrong.length === 0 && named.names >= 25, 'at the phone\'s size too each name is whole in the box, the one past an end that runs out at its upper edge among them', wrong.length ? `${wrong.length} wrong: ${wrong.slice(0, 6).join('; ')}` : `(${named.names} names)`);
    ok(bad.length === 0 && tally.seen > 100, 'and so as the page opens at the iPad\'s size, the laptop\'s and the Pixel 10\'s, by day and by night, on one figure of each kind', bad.length ? `${bad.length} wrong: ${bad.slice(0, 6).join('; ')}` : `(${tally.seen} corners seen, ${tally.cut} of them on the shape that the scissors cut, ${tally.hid} hidden, ${tally.half} half behind an edge; a sign ${tally.far.toFixed(0)} px from its bead at most)`);
  }
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 50);
