import { MENU_IDS } from '../helpers/print-menu.mjs';
import { section, ok, waitFrames, open, state, rest, inked } from '../harness.mjs';

// ---- the pattern as the main window
section('the pattern as the main window', async () => {
  const { ctx: wc, page: W } = await open({ viewport: { width: 1280, height: 900 } }, 'k=2345', true);
  await rest(W);
  const lay = () => W.evaluate(() => {
    const box = (id) => { const r = document.getElementById(id).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; }, host = (id) => document.getElementById(id).closest('.slot').id, s = window.orbiflow.state(), v = window.orbiflow.stage.view;
    return { c2: box('c2'), c3: box('c3'), host2: host('c2'), host3: host('c3'), cut: document.getElementById('cut').closest('.stage').id, main: s.main, address: s.address, bar: decodeURIComponent(location.hash.slice(1)), place: window.orbiflow.place(), eye: [v.az, v.el, v.zoom, v.roll], tabs: [...document.querySelectorAll('.tab')].map((b) => (b.getAttribute('aria-label') || '') + ':' + b.getAttribute('aria-selected')).join(' '), tabInk: [...document.querySelectorAll('.tab')].map((b) => (b.querySelector('svg') ? 'an icon' : 'no icon') + (b.textContent.trim() ? ' and a word' : '')).join(', '), head: document.getElementById('win').innerText, status: box('status'), inWin: !!document.getElementById('status').closest('#win'), cards: box('cards') };
  });
  const same = (a, b) => a.place.every((x, i) => Math.abs(x - b.place[i]) < 1e-9) && a.eye.every((x, i) => Math.abs(x - b.eye[i]) < 1e-9);
  const l0 = await lay();
  ok(l0.tabs === '2D view:true 3D view:false' && l0.tabInk === 'an icon, an icon' && l0.main === 'pattern' && l0.host2 === 'slot-main' && l0.host3 === 'slot-small' && l0.c2[2] > 1.7 * l0.c3[2] && l0.c3[0] >= l0.c2[0] + l0.c2[2] && !/Poincar/i.test(l0.head) && !/tab=/.test(l0.address), 'the pattern is the main window, with two tabs, 2D view and 3D view, each an icon that says its name to a reader of the screen (his notes of Fri 4 Dec 2026, 16:12 and Sun 20 Dec 2026, 11:40); the surface stands small to its right; nothing there says "Pattern · Poincaré disc"', `(the pattern ${l0.c2[2]} px wide, the surface ${l0.c3[2]}; the tabs: ${l0.tabInk})`);
  await W.click('#tab-surface'); await W.waitForFunction(() => window.orbiflow.state().main === 'surface'); await waitFrames(W, 2);
  const l1 = await lay();
  ok(l1.tabs === '2D view:false 3D view:true' && l1.main === 'surface' && l1.host3 === 'slot-main' && l1.host2 === 'slot-small' && l1.c3[2] > 1.7 * l1.c2[2] && l1.cut === 'stage3' && l0.cut === 'stage2' && /(^|&)tab=surface(&|$)/.test(l1.address) && l1.bar === l1.address && (await inked(W, 'c2')) > 12, 'the 3D view tab puts the surface in the main window and the pattern small beside it; Cut goes with the main picture, and the address says which it is', `(the surface ${l1.c3[2]} px wide, the pattern ${l1.c2[2]})`);
  ok(same(l0, l1), 'changing the main picture moves neither: the pattern stands where it stood, and the surface is seen from where it was');
  const figSpots = (pg) => pg.evaluate(() => {
    const S = window.orbiflow.stage, b = S.canvas.getBoundingClientRect(), key = (e) => (e ? e.key : null), out = {};
    for (let y = 20; y < b.height - 20; y += 5) for (let x = 20; x < b.width - 20; x += 5) {
      const k = key(S.pick(x, y));
      if (!k || !/^f\d+$/.test(k) || out[k] || [[-4, 0], [4, 0], [0, -4], [0, 4]].some(([u, v]) => key(S.pick(x + u, y + v)) !== k)) continue;
      if (document.elementFromPoint(b.left + x, b.top + y) === S.canvas) out[k] = [b.left + x, b.top + y];
    }
    return out;
  });
  { const spots = await figSpots(W), keys = Object.keys(spots).sort().slice(0, 2);
    if (keys.length === 2) {
      await W.mouse.click(spots[keys[0]][0], spots[keys[0]][1]); await waitFrames(W, 2); await W.mouse.click(spots[keys[1]][0], spots[keys[1]][1]); await waitFrames(W, 2);
      const chosen = (await state(W)).sel.join(), can = !(await W.isDisabled('#cut'));
      if (can) { await W.click('#cut'); await rest(W); }
      ok(chosen === keys.join() && can && (await state(W)).cuts.length === 1, 'in the main window the surface takes taps as before: two of its cone points tapped are chosen, and Cut, on that picture now, cuts', `(tapped ${keys.join(' and ')}; chosen: ${chosen || 'nothing'})`);
    } else ok(false, 'two cone points of the surface face this way, to tap', `(${Object.keys(spots).join(' ') || 'none'})`);
  }
  const W2 = (await open({ viewport: { width: 1280, height: 900 } }, (await state(W)).address, true)).page;
  await rest(W2);
  ok((await state(W2)).main === 'surface' && (await W2.evaluate(() => document.getElementById('c3').closest('.slot').id)) === 'slot-main' && (await state(W2)).cuts.length === 1, 'a page opened on that address opens with the surface as its main picture, and with the cut');
  await W2.context().close();
  await W.focus('#tab-surface'); await W.keyboard.press('ArrowLeft'); await W.waitForFunction(() => window.orbiflow.state().main === 'pattern'); await waitFrames(W, 2);
  const l2 = await lay();
  await W.keyboard.press('ArrowRight'); await W.waitForFunction(() => window.orbiflow.state().main === 'surface'); await waitFrames(W, 2);
  const l3 = await lay();
  await W.click('#tab-pattern'); await W.waitForFunction(() => window.orbiflow.state().main === 'pattern'); await waitFrames(W, 2);
  await W.evaluate(() => window.scrollTo(0, 0)); await waitFrames(W, 2);
  const l4 = await lay();
  ok(l2.main === 'pattern' && l3.main === 'surface' && l4.main === 'pattern' && l4.host2 === 'slot-main' && l4.cut === 'stage2' && !/tab=/.test(l4.address) && l4.c2.join() === l0.c2.join() && l4.c3.join() === l0.c3.join(), 'the arrow keys on a tab go to the other one, and the Pattern tab brings the page back as it opened, with no tab in its address', `(${l2.main}, ${l3.main}, ${l4.main}; the pattern at ${l0.c2.join(' ')}, then ${l4.c2.join(' ')}; the surface at ${l0.c3.join(' ')}, then ${l4.c3.join(' ')})`);
  { const before = await lay();
    const after = await W.evaluate(() => { const st = document.getElementById('status'), was = st.innerHTML; st.textContent = 'A line as long as the page ever says, and then some more of it. '.repeat(6); const r = (id) => document.getElementById(id).getBoundingClientRect(); const out = { cards: Math.round(r('cards').top), c2: Math.round(r('c2').top), c3: Math.round(r('c3').top), lines: Math.round(r('status').height) }; st.innerHTML = was; return out; });
    // (at the foot of the column since Sat 12 Dec 2026, when the picture became the whole window's: over the cards it
    // moved them, and the slider under a finger with them)
    ok(before.inWin && before.status[0] >= before.c2[0] + before.c2[2] && before.status[1] >= before.cards[1] + before.cards[3] && before.status[1] + before.status[3] <= 900 && after.cards === before.cards[1] && after.c2 === before.c2[1] && after.c3 === before.c3[1] && after.lines > before.status[3], 'what the page says stands at the foot of the column, under the cards, in sight as the page opens; a longer line there moves neither picture nor a card', `(the line ${before.status[3]} px high at ${before.status[1]}, the cards to ${before.cards[1] + before.cards[3]}; ${after.lines} px when it is long)`);
  }
  const tone = (pg) => pg.evaluate(() => {
    const rgb = (t) => (t.match(/[\d.]+/g) || []).slice(0, 3).map(Number), lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], d = window.orbiflow.shot().data, b = document.getElementById('theme'), kept = (() => { try { return localStorage.getItem('fn_theme_v1'); } catch { return 'no storage'; } })();
    let sum = 0, n = 0; for (let i = 0; i < d.length; i += 4 * 53) { sum += lum([d[i], d[i + 1], d[i + 2]]); n++; }
    return { ground: lum(rgb(getComputedStyle(document.body).backgroundColor)), ink: lum(rgb(getComputedStyle(document.body).color)), pattern: sum / n, dark: window.orbiflow.state().dark, attr: document.documentElement.dataset.theme || '', key: !!b, kept };
  });
  const d0 = await tone(W);
  await W.evaluate(() => window.orbiflow.setTheme('light')); await W.waitForFunction(() => window.orbiflow.state().dark === false); await waitFrames(W, 2);
  const d1 = await tone(W);
  ok(d0.dark && !d0.key && d0.kept === null && d0.attr === 'dark' && d0.ground < 60 && d0.ink > 180 && !d1.dark && d1.attr === 'light' && d1.kept === 'light' && d1.ground > 200 && d1.ink < 80 && d1.pattern > d0.pattern + 40, 'no key at the head toggles theme any more (his notes of Fri 4 Dec 20:13, Mon 7 Dec 21:16, Fri 11 Dec): the page defaults to dark; made light, it turns light with dark ink, and the pattern is painted on a light ground', `(the page's ground ${Math.round(d0.ground)} to ${Math.round(d1.ground)}, the pattern's mean ${Math.round(d0.pattern)} to ${Math.round(d1.pattern)})`);
  await W.reload({ waitUntil: 'load' }); await W.waitForFunction(() => window.orbiflow && window.orbiflow.state); await waitFrames(W, 2);
  const d2 = await tone(W);
  await W.evaluate(() => window.orbiflow.setTheme('dark')); await W.waitForFunction(() => window.orbiflow.state().dark === true); await waitFrames(W, 2);
  const d3 = await tone(W);
  await W.reload({ waitUntil: 'load' }); await W.waitForFunction(() => window.orbiflow && window.orbiflow.state); await waitFrames(W, 2);
  const d4 = await tone(W);
  ok(!d2.dark && d2.ground > 200 && d2.pattern > d0.pattern + 40 && d3.dark && d3.attr === 'dark' && d3.kept === null && d3.ground < 60 && d4.dark && d4.ground < 60 && Math.abs(d4.pattern - d0.pattern) < 6, 'a device on which the page had been made light keeps it light when reopened; made dark again, it returns to default dark and clears the override', `(opened again: ground ${Math.round(d2.ground)}; turned dark and opened again: ${Math.round(d4.ground)})`);
  const to = async (h) => { await W.evaluate((h) => { location.hash = h; }, h); await waitFrames(W, 3); await rest(W); };
  await to('k=2345&print=rings');
  const pr = await W.evaluate(() => ({ print: window.orbiflow.state().print, value: (document.querySelector('#print-menu .print-opt[aria-checked="true"]') || {}).dataset?.print || '', listed: [...document.querySelectorAll('#print-menu .print-opt')].map((o) => o.dataset.print).join() }));
  ok(pr.print === 'rings' && pr.value === 'rings' && pr.listed === [...MENU_IDS, 'rings'].join() && (await inked(W, 'c2')) > 12, 'an address that names Rings, which has left the list, still shows the rings, and the list then names them', `(${pr.listed})`);
  await to('k=2345&print=pinwheels');
  const pw = await W.evaluate(() => ({ print: window.orbiflow.state().print, value: (document.querySelector('#print-menu .print-opt[aria-checked="true"]') || {}).dataset?.print || '', listed: [...document.querySelectorAll('#print-menu .print-opt')].map((o) => o.dataset.print).join() }));
  ok(pw.print === 'pinwheels' && pw.value === 'pinwheels' && pw.listed === [...MENU_IDS, 'rings', 'pinwheels'].join() && (await inked(W, 'c2')) > 12, 'and so with the Pinwheels, which left the list on Sun 6 Dec 2026 ("Get rid of the pinwheels category"): an address that names them still shows them, and the list then names them', `(${pw.listed})`);
  const woven = async (h) => { await to(h); await W.waitForFunction(() => !!window.orbiflow.weave()); return W.evaluate(() => {
    const w = window.orbiflow.weave(), hex = (t) => { const m = String(t).match(/\d+/g); return /^#/.test(t) ? t.toUpperCase() : m ? '#' + m.slice(0, 3).map((x) => Number(x).toString(16).padStart(2, '0')).join('').toUpperCase() : ''; };
    const mir = window.orbiflow.state().cuts.find((c) => c.mir !== undefined);
    return { loose: w.loose, shown: w.classes.filter((c) => c.half > 0).map((c) => ({ color: String(c.color).toUpperCase(), through: c.through, cut: c.cut, len: c.len })), mir: mir ? mir.id : null, chips: [...document.querySelectorAll('.feat')].map((b) => [b.textContent.trim(), hex(b.style.color)]) };
  }); };
  const GRAY = '#56646F', AMBER = '#E69F00';
  let w = await woven('k=o*&print=weave');
  { const thru = w.shown.filter((c) => c.through), tcols = [...new Set(thru.map((c) => c.color))], all = [...new Set(w.shown.map((c) => c.color))];
    const shortest = thru.slice().sort((a, b) => a.len - b.len)[0], mirBand = w.shown.find((c) => c.cut === w.mir), mirChip = (w.chips.find((c) => /[∗*]/.test(c[0])) || [])[1];
    ok(thru.length >= 3 && tcols.length >= 2 && shortest && shortest.color === AMBER && all.length >= 4 && (await inked(W, 'c2')) > 12, 'the weave of o∗ is in several colours: the bands through the handle run from amber, the shortest, along a ramp as they grow longer', `(${all.length} colours: ${all.join(' ')})`);
    ok(mirBand && mirChip && mirBand.color === mirChip && mirBand.color !== GRAY, 'and the mirror\'s band has the mirror\'s own colour, that of its chip, not gray', mirBand ? `(${mirBand.color}; the chip ${mirChip})` : '(no band along the mirror)');
  }
  w = await woven('k=237&print=weave');
  const w2 = await woven('k=23i&print=weave');
  { const c1 = [...new Set(w.shown.map((c) => c.color))], c2 = [...new Set(w2.shown.map((c) => c.color))];
    ok(w.loose && w2.loose && c1.length === 2 && c2.length === 2 && c1.join() === c2.join(), 'three features (237, 23∞), where one colour was all there was: the two shortest closed geodesics are drawn, each in its own colour', `(${c1.join(' ')})`);
  }
  await to('k=3333&print=chain&dec=1');
  { const names = () => W.evaluate(() => window.orbiflow.names());
    const n0 = await names(), bx = await W.locator('#c2').boundingBox(), cx = bx.x + bx.width / 2, cy = bx.y + bx.height / 2;
    await W.mouse.move(cx, cy); await W.mouse.down();
    let rising = 0;
    for (let i = 1; i <= 16; i++) { await W.mouse.move(cx + i * 13, cy + i * 4, { steps: 2 }); await W.waitForTimeout(30); if ((await names()).some((t) => t.a < t.goal)) rising++; }
    const mid = await names(), st1 = await state(W);
    let rode = 0, wrong = 0;
    for (const t of mid) { const u = n0.find((x) => x.kind === t.kind && x.f === t.f && x.goal === 1); if (!u || !t.seen || t.goal !== 1) continue; const dx = t.x - u.x, dy = t.y - u.y; if (Math.hypot(dx, dy) > 15 && dx * 13 + dy * 4 > 0) rode++; else wrong++; }
    ok(n0.length >= 2 && n0.every((t) => t.a === t.goal) && rode >= 1 && wrong === 0 && rising === 0 && st1.settling, 'while the pattern is dragged the names ride with the points they name and no name comes in: the page knows they are yet to settle', `(${n0.length} names at rest; ${rode} rode along, ${wrong} did not; a name on its way in at ${rising} of 16 looks)`);
    const seen = await W.evaluate(async () => { const fr = () => new Promise((f) => requestAnimationFrame(f)); let part = 0, first = -1; const t0 = performance.now(); for (let i = 0; i < 90; i++) { await fr(); const n = window.orbiflow.names(); if (n.some((t) => t.a > 0 && t.a < 1 && t.a < t.goal)) { part++; if (first < 0) first = performance.now() - t0; } if (i > 20 && !window.orbiflow.state().settling) break; } return { part, first: Math.round(first), settled: !window.orbiflow.state().settling, names: window.orbiflow.names() }; });
    await W.mouse.up(); await rest(W);
    ok(seen.part >= 3 && seen.first >= 60 && seen.settled && seen.names.every((t) => t.a === t.goal) && seen.names.filter((t) => t.goal === 1).length >= 2, 'when the hand stops the new names fade in, a moment later and over several frames, and then all of them stand', `(the first on its way in ${seen.first} ms after the stop, seen part-way at ${seen.part} frames; ${seen.names.filter((t) => t.goal === 1).length} stand)`);
  }
  { const got = [];
    for (const [typed, want] of [['ii', '∞∞'], ['ix', '∞×'], ['i*', '∞*'], ['*ii', '*∞∞'], ['22i', '22∞'], ['2*i', '2*∞'], ['*22i', '*22∞'], ['2i2', '22∞']]) {
      await W.fill('#custom-in', typed);
      await W.waitForFunction((w) => window.orbiflow.state().sig === w, want);
      await waitFrames(W, 2);
      const s = await state(W);
      got.push(s.sig === want && s.kind === 'E' && (await W.evaluate(() => document.getElementById('custom-pop').hidden)) && (await inked(W, 'c2')) > 4);
    }
    await W.fill('#custom-in', '2345'); await W.waitForFunction(() => window.orbiflow.state().sig === '2345'); await waitFrames(W, 1);
    const back = (await state(W)).sig === '2345' && (await W.evaluate(() => document.getElementById('custom-pop').hidden));
    ok(got.every(Boolean) && back, 'all seven friezes (∞∞, ∞×, ∞∗, ∗∞∞, 22∞, 2∗∞, ∗22∞; 2∞2 too) open directly and paint, and typing 2345 returns cleanly', `(${got.map((x) => (x ? 'y' : 'n')).join('')})`);
  }
  await wc.close();
  const { ctx: pc, page: P } = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'k=2345', true);
  await rest(P);
  const seenOn = () => P.evaluate(() => { const vis = (id) => { const r = document.getElementById(id).getBoundingClientRect(); return r.width > 50 && r.right > 0 && r.left < window.innerWidth && getComputedStyle(document.getElementById(id).closest('.slot')).visibility !== 'hidden'; }; return { c2: vis('c2'), c3: vis('c3'), fits: document.documentElement.scrollWidth <= window.innerWidth, main: window.orbiflow.state().main, tabs: [...document.querySelectorAll('.tab')].map((b) => Math.round(b.getBoundingClientRect().height)) }; });
  const q0 = await seenOn();
  await P.tap('#tab-surface'); await P.waitForFunction(() => window.orbiflow.state().main === 'surface'); await waitFrames(P, 2);
  const q1 = await seenOn(), psp = await figSpots(P), pk = Object.keys(psp).sort()[0];
  if (pk) { await P.touchscreen.tap(psp[pk][0], psp[pk][1]); await waitFrames(P, 2); }
  const tapped = (await state(P)).sel.join();
  await P.evaluate(() => window.orbiflow.choose(null));
  await P.tap('#tab-pattern'); await P.waitForFunction(() => window.orbiflow.state().main === 'pattern'); await waitFrames(P, 2);
  const q2 = await seenOn();
  ok(q0.c2 && !q0.c3 && q0.main === 'pattern' && q1.c3 && !q1.c2 && q1.main === 'surface' && q2.c2 && !q2.c3 && q0.fits && q1.fits && q0.tabs.every((h) => h >= 36) && !!pk && tapped === pk, 'a phone shows the main picture only: the pattern, and after a tap on Surface the surface, drawn and taking taps; a tap on Pattern puts the pattern back', `(the tabs ${q0.tabs.join(' and ')} px high; a tap on ${pk || 'no cone point'} chose ${tapped || 'nothing'})`);
  await pc.close();
}, 22);
