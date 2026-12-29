import { section, errors, ok, waitFrames, open, rest, pick } from '../harness.mjs';
import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { gvCorner } from '../helpers/gv-corner.mjs';

// His notes of Mon 14 Dec 2026, 10:00:04 and 15:12:58, read on the page as shipped (the other sections open the page
// with Zip it up's key kept to one step a press, `opt=zip.through:0`; this one passes `shipped`).
// What they ask: one key on the Surface in place of two, a selector between the zip proof and the unfolding that
// reuses the play bar, no question mark on Zip it up, and no key that plays backwards.
section('his notes of Mon 14 Dec 2026, 10:00 and 15:12 ("it should be merged into a single icon so I can toggle"; "a selector in the unfold, which can select between the zip proof and the unfolding, and it will reuse the play bar"; "I don\'t need the reverse play button, just the forward"): one key on the Surface for Unfold and Zip it up, a switch at the end of each strip, and one press of Zip\'s key plays what is left (the page as shipped)', async () => {
  const err0 = errors.length;
  const desk = { viewport: { width: 1100, height: 800 }, colorScheme: 'dark' };
  const gkIn = (addr) => /(^|[#&])gk=zip(&|$)/.test(addr || '');
  // (the key, the two switches, what is up, and the page's own word on all of it)
  const keys = (pg) => pg.evaluate(() => {
    const el = (id) => document.getElementById(id);
    const box = (id) => { const e = el(id); if (!e || e.hidden || !e.checkVisibility({ visibilityProperty: true })) return null; const r = e.getBoundingClientRect(); return r.width > 2 ? { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) } : null; };
    const gray = (id) => { const e = el(id); return e ? { none: e.dataset.none || '0', off: e.getAttribute('aria-disabled') || 'false', why: e.dataset.why || '', title: e.title, label: e.getAttribute('aria-label') || '' } : null; };
    const k = el('unf-open'), seen = (sel) => { const e = k.querySelector(sel); return !!e && getComputedStyle(e).display !== 'none'; };
    const s = window.orbiflow.state(), u = window.orbiflow.unfold.state(), z = window.orbiflow.zip.state();
    // Read the visible pictures in tab order. Tracking the opener alone missed the two icons trading places.
    const slots = [...document.querySelectorAll('.guest-keys button')].filter((b) => box(b.id)).map((b) => ({
      ...box(b.id), icon: [...b.querySelectorAll('svg')].find((svg) => svg.getBoundingClientRect().width)?.getAttribute('class'),
      pressed: b.getAttribute('aria-pressed'), highlight: getComputedStyle(b).backgroundImage,
    }));
    return { slots, key: box('unf-open'), kind: k.dataset.kind, pressed: k.getAttribute('aria-pressed'), pics: [seen('.ic-unf') ? 'unf' : '', seen('.ic-zip') ? 'zip' : ''].filter(Boolean).join('+'), keyG: gray('unf-open'),
      usw: box('unf-kind'), zsw: box('zip-kind'), uswG: gray('unf-kind'), zswG: gray('zip-kind'),
      focus: document.activeElement ? document.activeElement.id : '', old: ['zip-open', 'zip-back', 'zip-help', 'zip-pop', 'zip-more'].filter((id) => el(id)),
      guest: s.guest, addr: s.address, sig: s.sig,
      u: { open: !!u.open, playing: !!u.playing, holding: !!u.holding, j: u.j || 0 },
      z: { open: !!z.open, pos: z.pos || 0, steps: z.steps || 0, auto: !!z.auto, busy: !!z.busy, resting: !!z.resting, next: z.next || '', through: !!z.through, label: el('zip-next').getAttribute('aria-label') || '', title: el('zip-next').title, off: el('zip-next').disabled } };
  });
  const type = async (pg, sig) => {
    await pick(pg, sig);
    await pg.waitForFunction((s) => window.orbiflow.state().sig.replace(/∗/g, '*').replace(/×/g, 'x') === s, sig, { timeout: 8000 }).catch(() => null);
    await rest(pg);
  };
  const unfUp = (pg) => pg.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && u.drawn; }, null, { timeout: 25000 }).then(() => true, () => false);
  const zipUp = (pg) => pg.waitForFunction(() => { const z = window.orbiflow.zip.state(); return z.open && z.drawn; }, null, { timeout: 25000 }).then(() => true, () => false);
  const at = (b) => (b ? `${b.x},${b.y}` : 'not there');
  const fixedIcons = (before, after) => {
    const ordered = (s) => s.slots.length === 2 && s.slots[0].x + s.slots[0].w <= s.slots[1].x
      && s.slots[0].highlight !== s.slots[1].highlight
      && s.slots.every((b, i) => b.icon === (i ? 'ic-unf' : 'ic-zip') && b.pressed === String(b.icon === 'ic-' + s.guest.open));
    return ordered(before) && ordered(after) && before.guest.open !== after.guest.open
      && before.slots.every((b, i) => ['x', 'y', 'w', 'h'].every((p) => Math.abs(b[p] - after.slots[i][p]) <= 1)
        && b.highlight === after.slots[1 - i].highlight);
  };

  // ---- one key, and the switch on each strip
  let { ctx: xc, page: P } = await open(desk, 'k=o33&tab=surface', true, true, false, { shipped: true });
  await rest(P);
  await P.waitForFunction(() => { const b = document.getElementById('unf-open'); return !!b && !b.hidden; });
  const a0 = await keys(P), at0 = (await gvCorner(P)).unf;
  ok(!!a0.key && a0.kind === 'unf' && a0.pics === 'unf' && a0.pressed === 'false' && a0.keyG.none === '0' && a0.old.length === 0 && !a0.usw && !a0.zsw && a0.guest.kind === 'unf' && a0.guest.open === '' && a0.guest.can.unf && a0.guest.can.zip && !gkIn(a0.addr) && at0.hit && at0.top >= 0 && at0.top < 24 && Math.abs(at0.mid) <= 1.5,
    'o33 can be unfolded and zipped, and its Surface has one key for both, at the top, in the middle (his note of Mon 21 Dec 2026, 12:19; at the lower right before): it shows Unfold\'s picture alone, and the key of Zip it up that stood at the lower left is not on the page',
    `(the key at ${at(a0.key)}, ${Math.round(at0.top)} px from the Surface's top and ${Math.round(at0.mid)} from its middle; it shows ${a0.pics || 'nothing'}; left over: ${a0.old.join(', ') || 'nothing'}; ${a0.addr})`);
  await P.click('#unf-open');
  const up1 = await unfUp(P);
  const played = await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && (u.playing || u.holding); }, null, { timeout: 20000 }).then(() => true, () => false);
  const a1 = await keys(P);
  ok(up1 && played && a1.pressed === 'true' && a1.kind === 'unf' && a1.pics === 'unf' && !!a1.usw && !a1.zsw && a1.uswG.none === '0' && /^Zip it up instead/.test(a1.uswG.label) && a1.guest.open === 'unf',
    'a press brings Unfold, which plays by itself; the key is lit, and the last key of Unfold\'s strip is the zipper, the switch to Zip it up',
    `(up ${up1}, playing ${played}; the switch at ${at(a1.usw)}: "${a1.uswG ? a1.uswG.label : ''}")`);
  await P.click('#unf-kind');
  const up2 = await zipUp(P); await waitFrames(P, 3);
  const a2 = await keys(P);
  ok(up2 && a2.z.pos === 0 && !a2.z.auto && !a2.z.busy && !a2.u.open && a2.pressed === 'true' && a2.kind === 'zip' && a2.pics === 'zip' && a2.guest.kind === 'zip' && a2.guest.open === 'zip' && gkIn(a2.addr),
    'a press on the switch puts Zip it up in Unfold\'s place, standing at its pieces: the key shows the zipper now, lit, and the address says so (gk=zip)',
    `(Zip it up up ${up2}, at step ${a2.z.pos} of ${a2.z.steps}; Unfold up ${a2.u.open}; the key shows ${a2.pics}; ${a2.addr})`);
  ok(!!a2.zsw && !a2.usw && !!a1.usw && fixedIcons(a1, a2) && a2.focus === 'unf-open' && /^Unfold instead/.test(a2.zswG.label),
    'Zip stays on the left and Unfold on the right in both views. The highlight and keyboard focus follow Zip.',
    `(Zip ${at(a1.usw)} → ${at(a2.key)}, Unfold ${at(a1.key)} → ${at(a2.zsw)}, focus "${a2.focus}")`);
  const strip = await P.evaluate(() => [...document.querySelectorAll('#zip-nav > *')].filter((e) => !e.hidden && e.getBoundingClientRect().width > 2).map((e) => e.id || e.className));
  ok(strip.join(' ') === 'zip-next jrail' && !!a2.zsw && a2.old.length === 0,
    'Zip it up\'s strip is the key that plays forward, the rail and the switch: the key back, the question mark and its note are not on the page',
    `(${strip.join(', ')}; left over: ${a2.old.join(', ') || 'nothing'})`);

  // ---- one press plays every step that is left, a rest after each; a press on the way stops it
  const t0 = Date.now();
  await P.click('#zip-next');
  const onWay = await P.waitForFunction(() => { const z = window.orbiflow.zip.state(); return z.open && z.auto && z.pos >= 1 && z.pos < z.steps; }, null, { timeout: 40000 }).then(() => true, () => false);
  const m1 = await keys(P);
  const rested = await P.waitForFunction(() => { const z = window.orbiflow.zip.state(); return z.open && z.auto && z.resting && !z.busy; }, null, { timeout: 40000 }).then(() => true, () => false);
  const ended = await P.waitForFunction(() => { const z = window.orbiflow.zip.state(); return z.open && !z.auto && !z.busy && z.steps > 0 && z.pos >= z.steps; }, null, { timeout: 120000 }).then(() => true, () => false);
  const a3 = await keys(P), tEnd = Date.now() - t0;
  ok(/^Zip .+, and then the rest$/.test(a2.z.label) && a2.z.through && onWay && m1.z.next === 'pause' && m1.z.label === 'Pause' && rested && ended && a3.z.steps >= 3 && a3.z.pos === a3.z.steps,
    'one press of Zip it up\'s key plays every step that is left, with a rest after each: the key is Pause on the way, and nothing is pressed a second time',
    `(the key before: "${a2.z.label}"; on the way at step ${m1.z.pos}: "${m1.z.label}"; a rest seen ${rested}; ${a3.z.pos} of ${a3.z.steps} steps after ${(tEnd / 1000).toFixed(1)} s)`);
  ok(a3.z.next === 'again' && a3.z.label === 'Zip again: from the pieces' && !a3.z.off && gkIn(a3.addr),
    'with all of it zipped the key is no dead key: it is Zip again, from the pieces', `(the key "${a3.z.label}", ${a3.z.off ? 'off' : 'on'})`);
  await P.click('#zip-next');
  const again = await P.waitForFunction(() => { const z = window.orbiflow.zip.state(); return z.auto && z.busy && z.pos < 1; }, null, { timeout: 15000 }).then(() => true, () => false);
  await P.click('#zip-next'); await waitFrames(P, 4);
  const p1 = await keys(P); await P.waitForTimeout(1400); const p2 = await keys(P);
  ok(again && !p1.z.auto && !p1.z.busy && p1.z.next === 'zip' && /^Zip /.test(p1.z.label) && p1.z.pos < 1 && Math.abs(p2.z.pos - p1.z.pos) < 1e-9 && !p2.z.auto && !p2.z.busy,
    'a press of Zip again begins from the pieces, and a press on the way stops the play where it is: nothing goes on behind it',
    `(began again ${again}; stopped at ${p1.z.pos.toFixed(3)} of ${p1.z.steps}, the key "${p1.z.label}"; a second and a half on: ${p2.z.pos.toFixed(3)})`);
  // (the keyboard's arrows still step, one at a time and both ways: what the key back did has not gone from the page)
  await P.keyboard.press('ArrowRight');
  await P.waitForFunction(() => { const z = window.orbiflow.zip.state(); return !z.busy && !z.auto && z.pos === 1; }, null, { timeout: 15000 }).catch(() => null);
  const k1 = await keys(P);
  await P.keyboard.press('ArrowLeft');
  await P.waitForFunction(() => { const z = window.orbiflow.zip.state(); return !z.busy && !z.auto && z.pos === 0; }, null, { timeout: 15000 }).catch(() => null);
  const k2 = await keys(P);
  ok(k1.z.pos === 1 && !k1.z.auto && k2.z.pos === 0 && !k2.z.auto, 'the arrows of the keyboard still step, one at a time, forward and back', `(→ step ${k1.z.pos}; ← step ${k2.z.pos})`);

  // ---- his choice stays: shut, another surface, a surface without it, the address
  await P.keyboard.press('Escape'); await waitFrames(P, 4);
  const c0 = await keys(P);
  ok(!c0.z.open && !c0.u.open && c0.pressed === 'false' && c0.kind === 'zip' && c0.pics === 'zip' && c0.focus === 'unf-open' && c0.guest.kind === 'zip' && gkIn(c0.addr),
    'Escape puts Zip it up away with the keyboard back on the key, which shows the zipper now: a press there brings what he chose last', `(the key shows ${c0.pics}, the keyboard on "${c0.focus}"; ${c0.addr})`);
  // (∗237 had nothing to zip, and there the key brought Unfold, until his note of Mon 28 Dec 2026, 14:43: "when I only have a single zip in the zip proof, I still want to include it")
  await type(P, '*237');
  const c1 = await keys(P);
  await P.click('#unf-open');
  const up3 = await zipUp(P); await waitFrames(P, 3);
  const c2 = await keys(P);
  await P.click('#zip-next');
  const single = await P.waitForFunction(() => { const z = window.orbiflow.zip.state(); return z.open && z.done && !z.auto && !z.busy; }, null, { timeout: 40000 }).then(() => true, () => false);
  const c21 = await keys(P);
  ok(c1.guest.can.zip && c1.guest.can.unf && c1.kind === 'zip' && c1.pics === 'zip' && c1.guest.kind === 'zip' && gkIn(c1.addr) && up3 && c2.z.open && c2.z.pos === 0 && c2.z.steps === 1 && c2.z.label === 'Zip the seam to a crown' && !!c2.zsw && single && c21.z.pos === 1 && c21.z.next === 'again',
    '∗237 has a single zip, the seam of its mirror: the key shows the zipper there as anywhere, a press brings it at its one piece with the switch to Unfold beside it, and one press of its key plays that zip to the end',
    `(the key shows ${c1.pics}; Zip it up up ${c2.z.open}, at step ${c2.z.pos} of ${c2.z.steps}, its key "${c2.z.label}"; played to ${c21.z.pos}, the key "${c21.z.label}"; ${c1.addr})`);
  await P.click('#unf-open'); await waitFrames(P, 4);
  await type(P, 'oo');
  const c3 = await keys(P);
  await P.click('#unf-open');
  const up4 = await zipUp(P); await waitFrames(P, 3);
  const c4 = await keys(P);
  ok(c3.kind === 'zip' && c3.pics === 'zip' && c3.pressed === 'false' && up4 && c4.z.open && c4.z.pos === 0 && !c4.z.auto && !c4.u.open,
    'and on the surface after it (two handles) his choice is still the zipper, and a press brings Zip it up at its pieces', `(the key shows ${c3.pics}; Zip it up up ${c4.z.open}, at step ${c4.z.pos})`);
  await P.click('#zip-kind');
  const up5 = await unfUp(P); await waitFrames(P, 3);
  const c5 = await keys(P);
  ok(up5 && c5.u.open && !c5.z.open && c5.kind === 'unf' && c5.guest.kind === 'unf' && !gkIn(c5.addr) && c5.focus === 'unf-open' && fixedIcons(c4, c5),
    'the switch on Zip it up\'s strip goes back to Unfold, and the address says nothing of the choice again: Unfold is the page\'s own', `(Unfold up ${c5.u.open}; his choice ${c5.guest.kind}; the keyboard on "${c5.focus}"; ${c5.addr})`);
  await xc.close();

  // ---- an address with his choice, on a phone, under a finger
  ({ ctx: xc, page: P } = await open(contextOf(pickDevices('pixel-10')[0], { colorScheme: 'light' }), 'k=o33&tab=surface&gk=zip&theme=light', true, true, false, { shipped: true }));
  await rest(P);
  await P.waitForFunction(() => { const b = document.getElementById('unf-open'); return !!b && !b.hidden; });
  const f0 = await keys(P);
  await P.tap('#unf-open');
  const up6 = await zipUp(P); await waitFrames(P, 3);
  const f1 = await keys(P);
  ok(f0.kind === 'zip' && f0.pics === 'zip' && f0.guest.kind === 'zip' && up6 && f1.z.open && f1.z.pos === 0 && !!f1.zsw && f1.zsw.w >= 36 && f1.zsw.h >= 36 && f1.key.w >= 36 && f1.key.h >= 36 && f1.key.x + f1.key.w <= f1.zsw.x,
    'an address with gk=zip opens with the zipper on the key. One tap brings Zip it up, with a finger-sized Unfold key on the right.',
    `(the key shows ${f0.pics}; the switch ${f1.zsw ? f1.zsw.w + ' by ' + f1.zsw.h + ' px at ' + at(f1.zsw) : 'not there'}; the key at ${at(f1.key)})`);
  await P.tap('#zip-kind');
  const up7 = await unfUp(P); await waitFrames(P, 3);
  const f2 = await keys(P);
  ok(up7 && f2.u.open && !f2.z.open && !!f2.usw && !!f1.zsw && fixedIcons(f1, f2) && !gkIn(f2.addr),
    'on the Pixel 10 layout a tap leaves Unfold highlighted under the finger and Zip in its original slot',
    `(Zip ${at(f1.key)} → ${at(f2.usw)}, Unfold ${at(f1.zsw)} → ${at(f2.key)}, ${f2.addr})`);
  await xc.close();

  // ---- a surface whose unfolding is not made yet: the key brings Zip it up, and the switch is gray with its reason
  // (o∗ stood here until n-1214-131309 gave handles with mirrors/cusps an unfolding, and o∗234 until Thu 24 Dec 2026, when every surface but those with nine cross-caps and more had one)
  ({ ctx: xc, page: P } = await open(desk, 'k=xxxxxxxxx&tab=surface', true, true, false, { shipped: true }));
  await rest(P);
  await P.evaluate(() => window.orbiflow.setDecompose(false)); await waitFrames(P, 4);
  const g0 = await keys(P);
  await P.click('#unf-open');
  const up8 = await zipUp(P); await waitFrames(P, 3);
  const g1 = await keys(P);
  await P.evaluate(() => {
    window.__gkGot = [];
    window.addEventListener('orbiflow:ui-noop', (ev) => window.__gkGot.push(ev.detail.control + ':' + ev.detail.reason));
  });
  const sw = g1.zsw || { x: 0, y: 0, w: 0, h: 0 };
  await P.mouse.click(sw.x + sw.w / 2, sw.y + sw.h / 2); await P.waitForTimeout(350);
  const g2 = await keys(P), note = await P.evaluate(() => { const n = document.getElementById('key-note'); return n ? { text: n.textContent, lit: n.dataset.on } : null; }), heard = await P.evaluate(() => window.__gkGot.slice());
  ok(!g0.guest.can.unf && g0.guest.can.zip && !!g0.guest.why.unf && g0.kind === 'zip' && g0.pics === 'zip' && g0.keyG.none === '0' && g0.guest.kind === 'unf' && up8 && g1.z.open,
    'a surface with nine cross-caps has no unfolding yet and can be zipped: its key is no gray key, it shows the zipper and brings Zip it up, and his choice stays Unfold',
    `(the key shows ${g0.pics}, gray ${g0.keyG.none === '1'}; Zip it up up ${g1.z.open}; his choice ${g0.guest.kind}; why no Unfold: "${g0.guest.why.unf}")`);
  ok(!!g1.zsw && g1.zswG.none === '1' && g1.zswG.off === 'true' && g1.zswG.why === g0.guest.why.unf && g1.zswG.title === g0.guest.why.unf && g2.z.open && !g2.u.open && g2.guest.kind === 'unf' && !!note && note.text === g0.guest.why.unf && note.lit === '1' && heard.length === 1 && heard[0] === 'zip-kind:unavailable',
    'the switch to Unfold is on Zip it up\'s strip, gray; a press on it changes nothing, says why in a few words beside the key, and is one dead press to the telemetry with its reason',
    `(the switch "${g1.zswG ? g1.zswG.label : ''}"; the words "${note ? note.text : ''}"; heard: ${heard.join(' ') || 'nothing'}; Zip it up still up ${g2.z.open})`);
  // (and o∗234, which stood here, has both: a press on its key opens it, and the zipper beside it is not gray)
  await P.keyboard.press('Escape'); await waitFrames(P, 4);
  await type(P, 'o*234');
  await P.evaluate(() => window.orbiflow.setDecompose(false)); await waitFrames(P, 4);
  const h0 = await keys(P);
  await P.click('#unf-open');
  const up9 = await unfUp(P); await waitFrames(P, 3);
  const h1 = await keys(P), own = await P.evaluate(() => window.orbiflow.unfold.state().own);
  ok(h0.guest.can.unf && h0.guest.can.zip && !h0.guest.why.unf && h0.kind === 'unf' && h0.pics === 'unf' && h0.keyG.none === '0' && up9 && own && h1.u.open && !h1.z.open && !!h1.usw && h1.uswG.none === '0' && h1.uswG.off === 'false',
    'and o∗234, whose switch was that gray one until Thu 24 Dec 2026, has both views: its key shows Unfold and opens the page\'s own figure, and the zipper beside it is a key like any other',
    `(the key shows ${h0.pics}; Unfold up ${h1.u.open}, the page's own figure ${own}; the zipper ${h1.usw ? 'at ' + at(h1.usw) : 'not there'}, gray ${h1.uswG ? h1.uswG.none === '1' : '-'}; why no Unfold: "${h0.guest.why.unf || ''}")`);
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
  await xc.close();
}, 14);
