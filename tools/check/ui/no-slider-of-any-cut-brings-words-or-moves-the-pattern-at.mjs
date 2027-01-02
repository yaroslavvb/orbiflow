import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, settled, openBare, state, rest } from '../harness.mjs';

section('his words of Fri 11 Dec 2026, 22:00, of the sentence on a waist at the rim ("removed the need to have this message ... so we can get rid of that message"), and of 21:59 ("I want to be able to twist different handles without moving the pattern location"): no slider of any cut brings words or moves the pattern, at the rim or not', async () => {
  const err0 = errors.length;
  // (his rule of Mon 30 Nov 2026, that what stands in the middle of the picture stays under a slider: src/slider-hold.js. A Twist leaves the tile there as it lies. A Length gives it another shape, and what stands by the middle may go
  // by so much of what the Length does, in the plane's own unit. It went by all of it in half of these until Sun 27 Dec 2026, and goes by .3 at the most. A cut that the tile in the middle does not touch leaves that tile just
  // where it is, and what goes lies beyond it: so on ooo, which opens on its middle pair since Fri 1 Jan 2027, and whose handles are all past the cuts of that)
  const STAYS = 0.45;
  // (the handles he spoke of and a third one; the pillow's one cut; five cone points cut twice, since 3333 takes one
  //  cut alone; and 23∞, where nothing can be cut and there is no slider to move)
  const SURFACES = [['oo', []], ['ooo', []], ['3333', [['f', 0], ['f', 1]]], ['33333', [['f', 0], ['f', 1], ['c', 0], ['f', 2]]], ['23i', []]];
  const rows = [], said = [];
  let slides = 0, lits = 0, near = 0, most = 0, back = 0;
  /** How far what stood by the middle has gone, in the plane's own unit: { mean, of all that, each thing by how near to there it stood; first, the one that stood nearest }. */
  const went = (was, now) => {
    const far = (p, q) => Math.acosh(Math.max(1, p[3] * q[3] - p[1] * q[1] - p[2] * q[2]));
    const ways = was.map((p) => { const q = now.filter((q) => q[0] === p[0]).sort((a, b) => far(p, a) - far(p, b))[0]; return q && { w: 1 / (0.02 + Math.acosh(p[3]) ** 2), x: q[1] - p[1], y: q[2] - p[2], far: far(p, q) }; }).filter(Boolean).sort((a, b) => b.w - a.w);
    const sum = (f) => ways.reduce((s, q) => s + f(q), 0);
    return ways.length ? { mean: Math.hypot(sum((q) => q.w * q.x), sum((q) => q.w * q.y)) / sum((q) => q.w), first: ways[0].far } : { mean: Infinity, first: Infinity };
  };
  for (const device of pickDevices('ipad-chrome,pixel-10,laptop')) {
    for (const [sig, cuts] of SURFACES) {
      const { ctx: xc, page: P } = await openBare(contextOf(device), 'k=' + sig + '&print=pebbles&marks=0&dec=1', false);
      await rest(P);
      for (let i = 0; i < cuts.length; i += 2) {
        await P.evaluate((two) => { const o = window.orbiflow; for (const [k, n] of two) o.choose(k === 'f' ? { f: n } : { c: o.state().cuts[n].id }); o.cut(); }, cuts.slice(i, i + 2));
        await settled(P); await rest(P);
      }
      const ids = (await state(P)).cuts.map((c) => c.id), ranges = await P.locator('#cards .card input[type="range"]').count();
      // (what stands by the middle of the picture: the cone points, and of each line its place that is nearest to there; the Lengths and the Twists; the words; which targets are lit)
      const look = () => P.evaluate(() => {
        const o = window.orbiflow, { st } = o.model(), text = (e) => (document.getElementById(e).textContent || '').replace(/\s+/g, ' ').trim(), { cones, lines } = o.scene();
        const by = [...cones.map(({ f, p }) => ['f' + f, ...p]), ...lines.map(({ c, n: [a, b, z] }) => [c === undefined ? 'loop' : 'c' + c, ...[z * a, z * b, 1 + z * z].map((v) => v / Math.hypot(1, z))])].filter((q) => q[3] < 4);
        return { by, tile: { cuts: (st.pants?.[st.root] || []).map((e) => String(e.c)), view: [...(st.view || [])] }, cuts: o.state().cuts.map((c) => [c.id, c.len, c.tw]).join(' '), words: text('sub3') + ' / ' + text('status'), gliding: o.state().gliding, lit: [...document.querySelectorAll('#cards .card')].filter((c) => { const k = c.querySelector('.show'); return !!k && k.dataset.far === '1'; }).map((c) => c.dataset.cut).join() };
      });
      let here = 0;
      for (const place of ['as it opens', 'slid aside']) {
        if (place === 'slid aside') {
          const c = await P.evaluate(() => { const r = document.getElementById('stage2').getBoundingClientRect(); return r.width > 0 ? [r.left + r.width / 2, r.top + r.height / 2, r.width] : null; });
          if (!c) break;
          for (let k = 0; k < 2; k++) { await P.mouse.move(c[0], c[1]); await P.mouse.down(); await P.mouse.move(c[0] + 0.24 * c[2], c[1] - 0.12 * c[2], { steps: 6 }); await P.waitForTimeout(150); await P.mouse.up(); await rest(P); }
        }
        const first = await look(), stood = {};
        for (const id of ids) {
          const card = `#cards .card[data-cut="${id}"]`;
          if ((await P.getAttribute(card, 'data-open')) !== '1' && (await P.locator(card + ' .card-pick').isVisible())) { await P.click(card + ' .card-pick'); await rest(P); }
          for (const sel of ['#len' + id, '#tw' + id]) {
            if (!(await P.locator(sel).count())) continue;
            await P.locator(sel).scrollIntoViewIfNeeded();
            const b = await P.locator(sel).boundingBox();
            if (!b) { rows.push(`${device.id}, ${sig}, ${sel}: not on the page`); continue; }
            const part = await P.evaluate((sel) => { const e = document.querySelector(sel); return (Number(e.value) - Number(e.min)) / (Number(e.max) - Number(e.min)); }, sel);
            const x = b.x + 8 + part * (b.width - 16), y = b.y + b.height / 2, by = part > 0.5 ? -18 : 18, v0 = await P.inputValue(sel), a = await look();
            stood[sel] = v0;
            await P.mouse.move(x, y); await P.mouse.down();
            for (let i = 1; i <= 4; i++) { await P.mouse.move(x + (by * i) / 4, y); await waitFrames(P, 2); }
            const mid = await look();
            await P.mouse.up(); await settled(P); await rest(P);
            const z = await look(), v1 = await P.inputValue(sel), twists = sel.startsWith('#tw'), { mean, first: nearest } = went(twists ? a.by.filter((q) => q[0] !== 'loop') : a.by, z.by), share = mean / Math.abs(v1 - v0), beyond = a.tile.cuts.length > 0 && !a.tile.cuts.includes(String(id)) && a.tile.view.every((v, i) => Math.abs(v - z.tile.view[i]) < 1e-9);
            // (the line of a loop that goes over a cut turns as that is twisted: its two ends go two ways)
            slides++; here++; if (!twists && !beyond) most = Math.max(most, share);
            if (z.lit) lits++; else near++;
            const why = [];
            if (v1 === v0) why.push(`the slider stayed at ${v0}`);
            if (mid.words !== a.words || z.words !== a.words) why.push(`the page says "${(z.words !== a.words ? z : mid).words.slice(0, 160)}" where it said "${a.words.slice(0, 80)}"`);
            if (/at the rim|show nothing|the target|slid/i.test(mid.words + z.words)) why.push(`it speaks of the rim: "${z.words.slice(0, 160)}"`);
            if (mid.gliding != null || z.gliding != null || !(twists ? nearest < 1e-5 : beyond || share < STAYS)) why.push(`the pattern moved: what stands in the middle by ${mean.toFixed(3)}, the nearest by ${nearest.toFixed(3)}, as the slider went from ${v0} to ${v1}`);
            if (z.lit && z.lit !== String(id)) why.push(`the target of cut ${z.lit} is lit, and cut ${id} was moved`);
            if (why.length) rows.push(`${device.id}, ${sig} ${place}, ${sel}: ${why.join('; ')}`);
          }
        }
        // (and all of them taken back: the very surface, and the very picture)
        for (const sel of Object.keys(stood)) { await P.evaluate(([sel, v]) => { const e = document.querySelector(sel); e.value = v; for (const type of ['input', 'change']) e.dispatchEvent(new Event(type, { bubbles: true })); }, [sel, stood[sel]]); await waitFrames(P, 2); }
        if (ids.length) {
          await settled(P); await rest(P);
          const last = await look(), off = went(first.by, last.by).mean; back = Math.max(back, off);
          if (last.cuts !== first.cuts || off > 1e-6) rows.push(`${device.id}, ${sig} ${place}, all its sliders taken back: the pattern stands ${off.toExponential(1)} off, its cuts are ${last.cuts} and were ${first.cuts}`);
        }
      }
      if (sig === '23i' ? ranges !== 0 || here !== 0 : here < 2 * ids.length) rows.push(`${device.id}, ${sig}: ${ranges} sliders on the page, ${here} moved, ${ids.length} cuts`);
      said.push(`${device.id} ${sig} ${ids.length} cut${ids.length === 1 ? '' : 's'}`);
      await xc.close();
    }
  }
  ok(rows.length === 0 && said.length === 15 && lits >= 6 && near >= 6, 'the Length and the Twist of every cut of oo, ooo, 3333 cut once and 33333 cut twice, dragged by the knob, where the page opens and with the pattern slid aside, on the iPad, the Pixel 10 and the laptop: the page says what it said before, word for word, while the knob moves and after it; what stands in the middle stays there, and with all the sliders taken back the pattern lies as it did and each cut is as long as it was; and where the cut is at the rim the target on its own card is lit, and no other. 23∞ has no slider',
    rows.length ? `${rows.length}: ${rows.slice(0, 6).join(' | ')}` : `(${slides} drags, ${lits} with the cut at the rim; what stands in the middle went by ${most.toFixed(2)} of what a Length did at the most, and ${back.toExponential(1)} off with the sliders back; ${said.join('; ')})`);
  // ---- and each kind of cut there is: the sentence had a name for every one (cutName in src/page-words.js), and those above
  // are waists and plain cuts. Each slider from end to end, as the page opens and with the pattern slid aside
  {
    const KINDS = [['o33', 'o'], ['xxx', 'cross'], ['33*23', 'crown'], ['***', 'mir'], ['fff', 'open'], ['*2223', 'arc'], ['*|*|*', 'halfFunnel'], ['*2222', 'flat'], ['o', 'flat']];
    const { ctx: xc, page: P } = await openBare(contextOf(pickDevices('ipad-chrome')[0]), 'k=3333&print=pebbles&marks=0&dec=1', false), rows = [], said = [];
    for (const [sig, kind] of KINDS) {
      const was = (await state(P)).sig;
      await P.fill('#custom-in', sig); await P.evaluate(() => document.getElementById('custom-in').blur());
      await P.waitForFunction((was) => window.orbiflow.state().sig !== was, was, { timeout: 6000 }).catch(() => null); await rest(P);
      const s = await state(P), has = kind === 'flat' ? s.kind === 'E' && s.cuts.length > 0 : s.cuts.some((c) => c[kind] !== undefined && c[kind] !== false);
      let n = 0;
      for (const aside of [false, true]) {
        if (aside) {
          const c = await P.evaluate(() => { const r = document.getElementById('stage2').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width]; });
          for (let k = 0; k < 2; k++) { await P.mouse.move(c[0], c[1]); await P.mouse.down(); await P.mouse.move(c[0] + 0.24 * c[2], c[1] - 0.12 * c[2], { steps: 6 }); await P.waitForTimeout(150); await P.mouse.up(); await rest(P); }
        }
        const bad = await P.evaluate(async () => {
          const o = window.orbiflow, frames = (k) => new Promise((r) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : r()); f(); });
          const words = () => ['sub3', 'status'].map((e) => (document.getElementById(e).textContent || '').replace(/\s+/g, ' ').trim()).join(' / ');
          const out = { n: 0, bad: [] };
          for (const id of [...document.querySelectorAll('#cards .card input[type="range"]')].map((e) => e.id)) {
            const el = document.getElementById(id), v0 = el.value, w0 = words(), put = (v) => { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); };
            let told = '';
            for (const t of [0, 0.5, 1]) { put(Number(el.min) + t * (Number(el.max) - Number(el.min))); await frames(2); told = told || (words() === w0 ? '' : words()); if (o.state().gliding != null) told = told || 'the pattern slides to the cut'; }
            put(v0); el.dispatchEvent(new Event('change', { bubbles: true }));
            for (let k = 0; k < 120 && o.state().moving; k++) await frames(1);
            await frames(2); told = told || (words() === w0 ? '' : words());
            out.n++; if (told) out.bad.push(`${id}: "${told.slice(0, 150)}" where it said "${w0.slice(0, 80)}"`);
          }
          return out;
        });
        n += bad.n; for (const b of bad.bad) rows.push(`${sig}${aside ? ', slid aside' : ''}, ${b}`);
      }
      if (!has || n < 2) rows.push(`${sig}: ${has ? '' : `no cut of the kind ${kind}, `}${n} sliders moved`);
      said.push(`${sig} ${n}`);
    }
    ok(rows.length === 0 && said.length === KINDS.length, 'and a surface for each kind of cut (a waist, a crosscap, a crown\'s neck, a mirror, a funnel\'s cuff, an arc, a half-funnel, and two flat ones), each slider moved from end to end on the iPad, where the page opens and with the pattern slid aside: no words and no slide',
      rows.length ? `${rows.length}: ${rows.slice(0, 5).join(' | ')}` : `(sliders moved: ${said.join('; ')})`);
    await xc.close();
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);
