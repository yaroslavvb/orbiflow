import { section, ok, open, state } from '../harness.mjs';

// ---- the Jets: flashes that fade. His words of Sat 5 Dec 2026: "for the jet visualization, I found it more
// artistically pleasing when I had some black spots ... there's less contrast, so find a way to improve contrast and
// keep it aesthetically pleasing", and of the fluid simulation he likes: "when I click, there are bright flashes of
// light, and then it fades out, so I want this kind of contrast. Current jets: things are kind of just static
// brightness. I need more contrast happening." The Jets open so now. The ink fades, so the ground goes dark again
// where no stream feeds it; each jet beats, bright and wide as a beat begins and falling off after it, the jets out
// of step with one another; and the wells on the cone points flash and go out, so none is a spot that stays (the
// "constant circles" he had asked to be rid of on Fri 4 Dec). The even look of that day, ink that stays and fills
// the picture, is behind the key beside the pencil and behind jets=fill in an address.
section('Jets: flashes that fade', async () => {
  const lightOf = (pg) => pg.evaluate(() => {
    const sh = window.orbiflow.shot(), d = sh.data, w = sh.w, h = d.length / 4 / w, kind = window.orbiflow.state().kind;
    const cx = w / 2, cy = h / 2, R = 0.44 * Math.min(w, h), G = 24, lit = new Array(G * G).fill(0), seen = new Array(G * G).fill(0);
    let n = 0, dark = 0, bright = 0, sum = 0;
    for (let y = 2; y < h - 2; y += 3) for (let x = 2; x < w - 2; x += 3) {
      if (kind !== 'E' && (x - cx) * (x - cx) + (y - cy) * (y - cy) > R * R) continue;
      const i = 4 * (y * w + x), mx = Math.max(d[i], d[i + 1], d[i + 2]), at = Math.floor((G * y) / h) * G + Math.floor((G * x) / w);
      n++; sum += mx; if (mx < 60) dark++; if (mx > 190) bright++;
      lit[at] += mx; seen[at]++;
    }
    return { dark: (100 * dark) / n, bright: (100 * bright) / n, light: sum / n, places: lit.map((v, k) => (seen[k] > 60 ? v / seen[k] : -1)) };
  });
  // (fifteen seconds of the jets, then a look every half second for six more. The beat is told place by place, a place being a cell of a twenty-fourth of
  //  the picture each way: how far its light goes up and down meanwhile, `half` for the middle one of the places that are ever lit and `tenth` for the one
  //  that a tenth of them pass. Until Sun 27 Dec 2026 it was told by how much of the whole disc is bright, and there the four jets of 3333, which are out
  //  of step with one another so that it never goes dark, all but make up for each other: 1.18 to 1.20 times, about the 1.2 that was asked)
  const watch = async (pg) => {
    await pg.evaluate(() => window.orbiflow.jetsStep(900));
    const rows = [];
    for (let k = 0; k < 12; k++) { await pg.evaluate(() => window.orbiflow.jetsStep(30)); rows.push(await lightOf(pg)); }
    const mean = (key) => rows.reduce((x, r) => x + r[key], 0) / rows.length;
    const swings = rows[0].places.map((_, i) => rows.map((r) => r.places[i])).filter((v) => v[0] >= 0 && Math.max(...v) > 60).map((v) => Math.max(...v) - Math.min(...v)).sort((x, y) => x - y);
    const past = (part) => swings[Math.floor(part * (swings.length - 1))] || 0;
    return { dark: mean('dark'), bright: mean('bright'), light: mean('light'), half: past(0.5), tenth: past(0.9) };
  };
  const beats = (r) => r.half > 40 && r.tenth > 120;
  const upJ = (pg, sig) => pg.waitForFunction((sig) => { const s = window.orbiflow.state(), fl = window.orbiflow.fluid(); return (!sig || s.sig === sig) && s.print === 'jets' && fl.ready && fl.active && !s.moving && !!window.orbiflow.jets(); }, sig || '');
  const says = (r) => `dark ${r.dark.toFixed(0)} %, bright ${r.bright.toFixed(0)} %, the light of half of the places goes by ${r.half.toFixed(0)} of 255 and more, of a tenth by ${r.tenth.toFixed(0)}, ${r.light.toFixed(0)} of 255 of light in all`;
  const night = { viewport: { width: 1100, height: 900 }, colorScheme: 'dark' };
  const { ctx: gc, page: G } = await open(night, 'k=3333&print=jets', true, true);
  await upJ(G);
  const t0 = await G.evaluate(() => ({ look: window.orbiflow.state().jetsLook, t: window.orbiflow.jetsTune() }));
  ok(t0.look === 'glow' && t0.t.engine.dyeFade > 0.99 && t0.t.engine.dyeFade < 1 && t0.t.engine.seepCap <= 0.15 && t0.t.jets.flash === 1, 'the Jets open with ink that fades: every step leaves a little less of it, and the seep fills bare ground only to a dim floor', `(${t0.t.engine.dyeFade} of the ink is left after a step; the seep fills up to ${t0.t.engine.seepCap})`);
  const glow = await watch(G);
  ok(glow.dark > 10 && glow.bright > 5 && glow.bright < 45 && beats(glow), '3333 at night, from fifteen seconds in: part of the disc is dark again and part of it bright, and the light of a place rises and falls as the jets beat', `(${says(glow)})`);
  // (the even look had a key beside the pencil for an hour of Sat 5 Dec 2026; his note of 10:45: "I actually like the
  // new one, the contrast ... I can get rid of that control and just keep the new setting". It is asked for as an
  // address asks, jets=fill.)
  await G.evaluate(() => window.orbiflow.setJetsLook('fill'));
  await G.waitForFunction(() => window.orbiflow.state().jetsLook === 'fill');
  const a1 = await state(G), k1 = await G.evaluate(() => ({ key: !!document.getElementById('glow-btn') || !!document.querySelector('.glow-toggle') }));
  // (measured where one meets it, on a page that opens with it. The look before it lays black ink in the dark half of each beat, and what is laid of that when the look is
  //  changed stays for good, where two plumes meet: since Sat 26 Dec 2026 no added swirl stirs it away, and it was 1 % of the disc)
  const { ctx: fc, page: F } = await open(night, 'k=3333&print=jets&jets=fill', true, true);
  await upJ(F);
  const fill = await watch(F);
  await fc.close();
  ok(/&print=jets&jets=fill(&|$)/.test(a1.address) && !k1.key && fill.dark < 1 && fill.bright > 55 && fill.tenth < 40 && glow.light < 0.75 * fill.light, 'no key on the picture changes the look any more; asked for as an address asks (jets=fill), the even look: the same disc has no dark ground then, most of it is bright, and it is steady', `(${says(fill)})`);
  await G.evaluate(() => window.orbiflow.setJetsLook('glow'));
  await G.waitForFunction(() => window.orbiflow.state().jetsLook === 'glow');
  const a2 = await state(G);
  ok(!/jets=/.test(a2.address), 'asked back, the flashes are back and the address says nothing of the look');
  // (addresses)
  await G.evaluate(() => window.orbiflow.setJetsLook('fill'));
  await G.evaluate(() => { location.hash = 'k=238&print=jets'; });
  await upJ(G, '238');
  const a3 = await state(G);
  await G.evaluate(() => { location.hash = 'k=238&print=jets&jets=fill'; });
  await G.waitForFunction(() => window.orbiflow.state().jetsLook === 'fill');
  const a4 = await state(G);
  ok(a3.jetsLook === 'glow' && !/jets=/.test(a3.address) && a4.jetsLook === 'fill' && /&jets=fill(&|$)/.test(a4.address), 'an address that names the Jets and no look opens them with the flashes, whatever was up before; one that says jets=fill opens the even look', `(${a3.address.replace(/&p=.*$/, '')} / ${a4.address.replace(/^.*&print=/, '…&print=')})`);
  // (other surfaces: flat, a sphere, mirrors)
  let bad = '', list = '';
  for (const sig of ['2222', '2*2', '*632']) {
    await G.evaluate(([h]) => { location.hash = h; }, [`k=${sig}&print=jets`]);
    await upJ(G);
    const r = await watch(G), fl = await G.evaluate(() => ({ lost: window.orbiflow.fluid().lost, look: window.orbiflow.state().jetsLook }));
    list += ` ${sig}: ${says(r)};`;
    if (!(fl.look === 'glow' && !fl.lost && r.dark > 4 && r.bright > 5 && r.bright < 50 && beats(r))) bad += ` ${sig}: ${says(r)}, look ${fl.look}, lost ${fl.lost};`;
  }
  ok(!bad, 'on the flat 2222, the sphere 2∗2 and the kaleidoscope ∗632 it is the same: dark ground, bright ink, and a beat', bad || `(${list})`);
  await gc.close();
  // (by day the ground is white, and the ink fades to it: no white is mixed into the ink there)
  const { ctx: dc, page: D } = await open({ viewport: { width: 1100, height: 900 }, colorScheme: 'light' }, 'k=3333&print=jets&theme=light', true, true);
  await upJ(D);
  await D.evaluate(() => window.orbiflow.jetsStep(900));
  const day = await D.evaluate(() => {
    const sh = window.orbiflow.shot(), d = sh.data, w = sh.w, h = d.length / 4 / w, cx = w / 2, cy = h / 2, R = 0.44 * Math.min(w, h);
    let n = 0, bare = 0, ink = 0;
    for (let y = 2; y < h - 2; y += 3) for (let x = 2; x < w - 2; x += 3) {
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) > R * R) continue;
      const i = 4 * (y * w + x), mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
      n++; if (mn > 205) bare++; if (mx - mn > 60) ink++;
    }
    return { bare: (100 * bare) / n, ink: (100 * ink) / n, hot: window.orbiflow.jetsTune().jets.hot, look: window.orbiflow.state().jetsLook };
  });
  ok(day.look === 'glow' && day.hot === 0 && day.bare > 5 && day.ink > 15, 'by day the Jets fade too, to the white ground: some of the disc is bare, a good part of it inked, and no white is mixed into the ink', `(bare ${day.bare.toFixed(0)} %, inked ${day.ink.toFixed(0)} %)`);
  await dc.close();
  // (a phone: the pencil and the key that stops the print are the keys on the Jets' picture, side by side at its foot and large enough
  //  for a finger. The second came with a contribution of Wed 16 Dec 2026 that he asked to be merged; until then the pencil stood alone)
  const { ctx: mc, page: M } = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' }, 'k=3333&print=jets', true, true);
  await upJ(M);
  const keys = await M.evaluate(() => {
    const st = document.getElementById('stage2').getBoundingClientRect(), on = [...document.querySelectorAll('#stage2 button')].filter((e) => e.getClientRects().length > 0), at = on.map((e) => e.getBoundingClientRect());
    return {
      onStage: on.map((e) => e.id).sort(), least: Math.min(...at.flatMap((b) => [b.width, b.height])),
      inside: at.every((b) => b.left >= st.left && b.right <= st.right + 0.5 && b.bottom <= st.bottom + 0.5 && b.top >= st.top + st.height / 2),
      apart: at.every((a, i) => at.every((b, j) => i >= j || a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top)),
    };
  });
  ok(keys.least >= 34 && keys.inside && keys.apart && keys.onStage.join() === 'anim-pause,draw-btn', 'on a phone the pencil and the key that stops the print are the keys on the Jets\' picture, at its foot, clear of each other and large enough for a finger: the looks have no key, and the chart, Play and the round arrow stand over the picture', `(${Math.round(keys.least)} px at the least; on the picture: ${keys.onStage.join(' ')})`);
  await mc.close();
}, 24);
