import { section, errors, ok, openBare, rest, pick, snap, diff, inked } from '../harness.mjs';
import { CHART } from '../helpers/chart.mjs';
import { SPHERE_CHART } from '../helpers/sphere-chart.mjs';

// ---- his ask of Sun 6 Dec 2026, 17:09, and his note of 19:38 ----
// 17:09: "Another session is adding views to Rosette, and Euclidean plane. But as Gemini, so Icons probably suck. Once
// those changes land, can you rework the icons to make it match the style of the view icons for the hyperbolic space?
// I mean, match the style." The hyperbolic key shows the chart's frame and one triangle as that chart draws it; the
// flat charts' icons are drawn the same way now, each from its chart's own geometry (tools/chart-icons.mjs; the unit
// test holds each against src/euclid-chart.js). Here: what the key shows on the page, chart by chart.
// 19:38: "this third, uh, kind of view, the triangular, is a little weird. Drop it. And secondly, make this original
// circular one the default, and the strip should be the second view. This is for the two to infinity kind of things."
// So a frieze opens in its ring, the strip is its second view, and it has no sphere.
section('his ask of Sun 6 Dec 2026, 17:09, and his notes of 19:38 that day and of Fri 11 Dec, 11:41: the flat charts\' icons are drawn as the hyperbolic ones are; a frieze has its flat strip and its ring and no sphere, and opens in the strip (in the ring from 6 Dec to 11 Dec: "for the frieze patterns, make the flat strip the default view")', async () => {
  const err0 = errors.length;
  const keyOf = (pg) => pg.evaluate(async () => {
    // (which drawing is the view's: the page's store of them says; how it is drawn: its copy in the note under the
    // picture, in the row of the view in front, since his note of Mon 7 Dec 2026, 11:29, took the key at the top away.
    // The note is opened for the look and put away again, so that it does not lie over the picture meanwhile)
    const b = document.getElementById('chart-btn');
    const vis = [...b.querySelectorAll('.ic-chart')].filter((el) => getComputedStyle(el).display !== 'none');
    const src = vis[0] || null, key = document.getElementById('views-key'), fr = () => new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f)));
    const was = window.orbiflow.views().open;
    if (!was) { key.click(); await fr(); }
    const row = document.querySelector('#views-rows .views-row[aria-checked="true"]'), place = row ? row.querySelector('.views-ic') : null, one = place ? place.querySelector('svg') : null;
    const kb = place ? place.getBoundingClientRect() : null, box = one ? one.getBBox() : null, r = one ? one.getBoundingClientRect() : null, cs = one ? getComputedStyle(one) : null;
    const same = !!(one && src) && one.innerHTML === src.innerHTML;
    if (!was) { key.click(); await fr(); }
    return {
      chart: b.dataset.chart, sub: b.dataset.sub, n: same ? vis.length : 0, icon: src ? [...src.classList].find((c) => c !== 'ic-chart') : '',
      box: box ? [box.x, box.y, box.x + box.width, box.y + box.height] : null,
      px: r ? [r.width, r.height] : null, off: r ? [(r.left + r.right) / 2 - (kb.left + kb.right) / 2, (r.top + r.bottom) / 2 - (kb.top + kb.bottom) / 2] : null,
      stroke: cs ? [cs.strokeWidth, cs.fill, cs.strokeLinecap, one.getAttribute('viewBox')] : null,
      title: key.title, label: key.getAttribute('aria-label') || '', address: window.orbiflow.state().address, state: window.orbiflow.state().chart,
    };
  });
  const press = async (pg) => { await pg.evaluate(() => window.orbiflow.nextView()); await rest(pg); };
  // (how many colours the picture has. The Jets, the print a page opens in, have their first ink a few frames after
  // the page is at rest: the look is taken again until it is there, for two and a half seconds at most)
  const drawn = async (pg) => { let n = await inked(pg, 'c2'); for (let i = 0; i < 20 && n <= 10; i++) { await pg.waitForTimeout(120); n = await inked(pg, 'c2'); } return n; };

  // 1. every chart's key: one icon, its own, in one frame with the hyperbolic three
  {
    const { ctx, page: P } = await openBare({ viewport: { width: 1280, height: 860 } }, 'k=3333');
    await rest(P);
    const want = [
      // (the half-plane is off the list and out of the steps since Thu 17 Dec 2026, his note of 16:34; and Klein's disc since Sun 20 Dec, his note of 11:24:
      // "the log radial disc should replace the Klein disc, and the Klein disc should go into the advanced menu". Their drawings are tried below, where a link has them in front)
      ['3333', ['disc:ic-disc', 'log:ic-log', 'band:ic-band']],
      ['532', ['globe:ic-globe', 'stereo:ic-stereo', 'peirce:ic-peirce', 'mercator:ic-mercator']],
      ['*532', ['globe:ic-globe', 'stereo:ic-stereo', 'peirce:ic-peirce', 'mercator:ic-mercator', 'projdisc:ic-projdisc']],
      ['333', ['plane:ic-plane', 'proj:ic-proj', 'riemann:ic-riemann', 'inverted:ic-inverted']],
      ['22i', ['plane:ic-strip', 'ring:ic-ring']],
      ['5.', ['plane:ic-plane', 'riemann:ic-riemann']],
    ];
    const seen = [], frames = new Set(), bad = [];
    /** The key of the view in front, as `view:its drawing`; how that is drawn goes to the sums below. */
    const lookAt = async (sig) => {
      const k = await keyOf(P);
      frames.add(JSON.stringify(k.stroke) + ' ' + JSON.stringify(k.px));
      // (in its box of 20, clear of the edge, as large as the others: 13 to 16 of the 20 across or up; and drawn
      // about the middle of the box, within 1 of it: the key's own middle says nothing of where the drawing is)
      const b = k.box, fits = !!b && b[0] >= 1.9 && b[1] >= 1.9 && b[2] <= 18.1 && b[3] <= 18.1 && Math.max(b[2] - b[0], b[3] - b[1]) >= 13 && Math.max(b[2] - b[0], b[3] - b[1]) <= 16.1
        && Math.abs((b[0] + b[2]) / 2 - 10) <= 1 && Math.abs((b[1] + b[3]) / 2 - 10) <= 1;
      if (k.n !== 1 || !fits || Math.abs(k.off[0]) > 0.6 || Math.abs(k.off[1]) > 0.6) bad.push(`${sig} ${k.chart}: ${k.n} shown, box ${b ? b.map((v) => v.toFixed(1)).join(' ') : 'none'}, off ${k.off ? k.off.map((v) => v.toFixed(1)).join(' ') : ''}`);
      seen.push(k);
      return `${k.chart}:${k.icon}`;
    };
    for (const [sig, cycle] of want) {
      await pick(P, sig);
      await rest(P);
      const got = [];
      for (let i = 0; i < cycle.length; i++) { got.push(await lookAt(sig)); await press(P); }
      const back = await keyOf(P);
      ok(got.join(' ') === cycle.join(' ') && `${back.chart}:${back.icon}` === cycle[0], `${sig}: the views go round through ${cycle.map((c) => c.split(':')[0]).join(', ')} and back, and each has its own drawing`, `(${got.join(' -> ')} -> ${back.chart}:${back.icon})`);
    }
    // (and the views that no press reaches: the long list or a link puts one up, and while it is in front the short one has it)
    const more = [];
    for (const [sig, ids] of [['3333', ['uhp', ...CHART.CHARTS_MORE]], ['532', SPHERE_CHART.SPHERE_CHARTS_MORE]]) {
      await pick(P, sig); await rest(P);
      for (const id of ids) { await P.evaluate((c) => window.orbiflow.setChart(c), id); await rest(P); more.push([`${sig} ${id}:ic-${id}`, `${sig} ${await lookAt(sig)}`]); }
    }
    ok(more.length >= 7 && more.every(([asked, got]) => asked === got), 'a view that is not on the list (the half-plane, Klein\'s disc, the three radial discs beside the logarithmic one, a ball\'s equal-area disc and Lee\'s triangle) has its own drawing too, in its row of the list while it is in front', `(${more.map((m) => m[1]).join(', ')})`);
    ok(bad.length === 0, 'every view has one drawing, shown in its row of the note in the middle of its place, drawn about the middle of its box of 20, inside it, and 13 to 16 of it across or up, as the hyperbolic three are', `(${bad.join('; ') || seen.length + ' keys'})`);
    ok(frames.size === 1, 'all of them in one frame: the same box, size, stroke, round ends and no fill', `(${[...frames].join(' | ')})`);
    await ctx.close();
  }

  // 2. a frieze opens in its flat strip; the ring is its second view; it has no sphere. (His note of Fri 11 Dec 2026,
  // 11:41: "for the frieze patterns, make the flat strip the default view". From Sun 6 Dec, at his word of 19:38 that
  // day, it opened in its ring, and the strip was the second.)
  {
    const { ctx, page: F } = await openBare({ viewport: { width: 1280, height: 860 } }, 'k=22i');
    await rest(F);
    const k0 = await keyOf(F), ink0 = await drawn(F);
    ok(k0.state === 'plane' && k0.chart === 'plane' && k0.sub === 'frieze' && !/chart=/.test(k0.address) && ink0 > 10, '22∞ opens in its flat strip, and its address names no chart', `(${k0.state}; ${k0.address}; ${ink0} colours)`);
    // (the key's title is the view's name and no more since the other session's change of Thu 10 Dec, at his note of
    //  12:44 that day: "I just need the labels ... Drop the description")
    ok(/^Flat strip$/.test(k0.title) && /^View: Flat strip$/.test(k0.label), 'the key names the view in front: the flat strip', `(${k0.title}; ${k0.label})`);
    await press(F);
    const k1 = await keyOf(F), ink1 = await drawn(F);
    ok(k1.state === 'ring' && k1.icon === 'ic-ring' && /(^|&)chart=ring(&|$)/.test(k1.address) && ink1 > 10, 'one press: the ring, with the ring\'s icon, and the address says chart=ring', `(${k1.state}; ${k1.icon}; ${k1.address})`);
    ok(/^Conformal ring$/.test(k1.title) && /^View: Conformal ring$/.test(k1.label), 'and there the key names the ring', `(${k1.title}; ${k1.label})`);
    await press(F);
    const k2 = await keyOf(F);
    ok(k2.state === 'plane' && !/chart=/.test(k2.address), 'a second press: the strip again, and no sphere between', `(${k2.state}; ${k2.address})`);
    // (all seven friezes)
    const opens = [];
    for (const sig of ['ii', '*ii', 'i*', 'ix', '22i', '2*i', '*22i']) {
      await pick(F, sig);
      await rest(F);
      const k = await keyOf(F), n = await drawn(F);
      opens.push(`${sig} ${k.state} ${k.icon} ${n > 10 ? 'drawn' : 'EMPTY'}${/chart=/.test(k.address) ? ' NAMED' : ''}`);
    }
    ok(opens.every((o) => / plane ic-strip drawn$/.test(o)), 'each of the seven friezes opens in its flat strip, drawn', `(${opens.join('; ')})`);
    await ctx.close();
  }
  for (const [hash, wantState, wantIcon, what] of [
    ['k=22i&chart=plane', 'plane', 'ic-strip', 'an address that says chart=plane opens the strip'],
    ['k=22i&chart=ring', 'ring', 'ic-ring', 'one that says chart=ring opens the ring'],
    ['k=22i&chart=riemann', 'plane', 'ic-strip', 'an older address of the sphere, which a frieze no longer has, opens the strip'],
    ['k=*22i&print=chain', 'plane', 'ic-strip', 'and so does ∗22∞ in the chainmail with no chart named'],
  ]) {
    const { ctx, page: A } = await openBare({ viewport: { width: 1280, height: 860 } }, hash);
    await rest(A);
    const k = await keyOf(A), n = await drawn(A);
    ok(k.state === wantState && k.icon === wantIcon && n > 10 && (wantState === 'plane' ? !/chart=/.test(k.address) : /chart=ring/.test(k.address)), what, `(${hash}: ${k.state}, ${k.icon}; ${k.address})`);
    await ctx.close();
  }

  // 2b. the ring was a frieze's first view from 6 Dec to 11 Dec, and is held to what the strip is held to (it is
  // opened here by its name). Play: a length of its
  // slide is one repeat of the frieze. (It was 8 / pi of one: a move in the ring is told by angles about its middle,
  // and Play's lengths were taken for angles. After "one length" the picture was another.) And the hand: the ring
  // turns by the angle the hand goes round its middle, and runs on when it is let go as it moves.
  {
    const { ctx, page: G } = await openBare({ viewport: { width: 1280, height: 860 } }, 'k=22i&print=chain&chart=ring');
    await rest(G);
    await snap(G, 'ring0');
    const slide = (len) => G.evaluate((len) => new Promise((res) => { const fn = window.orbiflow, t0 = fn.trip(); fn.goOn(true, len); const v = fn.play() ? fn.play().v : 0; const look = () => { if (!fn.play()) { res({ went: fn.trip() - t0, v }); return; } requestAnimationFrame(look); }; requestAnimationFrame(look); }), len);
    const a = await slide(1); await rest(G); await snap(G, 'ring1');
    const b = await slide(1); await rest(G); await snap(G, 'ring2');
    const dHalf = await diff(G, 'ring0', 'ring1'), dWhole = await diff(G, 'ring0', 'ring2');
    const line = await G.evaluate(() => { const l = window.orbiflow.goLine(); return l ? { len: l.len } : null; });
    ok(line && Math.abs(line.len - 2) < 1e-9 && Math.abs(a.went - 1) < 1e-6 && Math.abs(b.went - 1) < 1e-6 && dHalf > 0.02 && dWhole < 0.002,
      '22∞ in its ring, played: after half of its line\'s length the picture is another, and after the whole length it is the one it began as',
      `(length ${line ? line.len : '-'}; it went ${a.went.toFixed(4)} and ${b.went.toFixed(4)}; ${(100 * dHalf).toFixed(2)} % of the picture differs half-way, ${(100 * dWhole).toFixed(3)} % at the end)`);
    // (the hand, across the top of the ring about the ring's own middle, 80 px in ten moves: once held where it ends until the ring stands
    // still under it, and once let go as it moves. The middle is the picture's, which is in the middle of the room beside the controls since
    // Wed 16 Dec 2026, his notes of 13 to 15 Dec. And it is read once the ring stands: a picture is played a little behind a mouse, and
    // since Fri 25 Dec 2026 what a mouse that lets go still has to go is made in the pictures after that, src/pattern-gestures.js, fling)
    const stroke = async (held) => {
      await G.keyboard.press('Home'); await rest(G);
      return G.evaluate(async (held) => {
        const box = document.getElementById('c2').getBoundingClientRect(), pv = window.orbiflow.paintView(), up = 0.22 * Math.min(pv.fitW, pv.H), cx = box.left + pv.cx - 40, cy = box.top + pv.cy - up;
        const el = document.elementFromPoint(cx, cy), wait = (ms) => new Promise((res) => setTimeout(res, ms)), fr = () => new Promise((res) => requestAnimationFrame(() => res(0))), t0 = performance.now(), trip = () => window.orbiflow.trip();
        const ev = (type, x, at) => { const e = new PointerEvent(type, { pointerId: 78, pointerType: 'mouse', isPrimary: true, clientX: cx + x, clientY: cy, bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }); Object.defineProperty(e, 'timeStamp', { value: t0 + at }); el.dispatchEvent(e); };
        /** Until the ring has stood for eight pictures. */
        const stands = async () => { for (let still = 0, was = trip(), i = 0; still < 8 && i < 1500; i++) { await fr(); still = trip() === was && (held || !window.orbiflow.state().moving) ? still + 1 : 0; was = trip(); } };
        const m0 = trip();
        ev('pointerdown', 0, 0);
        for (let i = 1; i <= 10; i++) { await wait(10); ev('pointermove', 8 * i, 10 * i); }
        if (held) await stands();
        const under = trip() - m0;
        ev('pointerup', 80, held ? 1000 : 100);
        await fr(); await fr();
        const going = window.orbiflow.state().moving;
        await stands();
        return { under, all: trip() - m0, going, up, on: el && el.id };
      }, held);
    };
    const h = await stroke(true), thrown = await stroke(false), swept = (8 / Math.PI) * 2 * Math.atan(40 / h.up);
    ok(h.on === 'c2' && Math.abs(h.under / swept - 1) < 0.02 && Math.abs(h.all - h.under) < 1e-6 && thrown.going && thrown.all > 3 * swept,
      'under a hand that goes 80 px across the top of the ring, the ring turns by the angle the hand goes round its middle; let go as it moves, it runs on',
      `(${h.under.toFixed(3)} of the strip under the hand, where that angle is ${swept.toFixed(3)}; let go as it moved ${thrown.all.toFixed(3)} in all)`);
    await G.keyboard.press('Home'); await rest(G);
    // The pace. On Sun 6 Dec 2026 (22:19), at 2∗∞ in its ring, he asked to make it rotate twice as slow (0.45 rad/s
    // in Jets, down from 0.9). On Mon 14 Dec 2026 (20:44, n-1214-204449, Principle 4), Play's starting pace was
    // normalized to one screen speed (PLAY.PX_PER_SEC = 100 CSS px/s) across every geometry, chart and print: the
    // ring's midline (0.54 * Rpx) now moves at the same screen px/s as the flat strip (scaleE = Rpx / 2.35).
    const ringPx = await G.evaluate((v) => {
      const box = document.getElementById('c2').getBoundingClientRect();
      const Rpx = Math.max(10, (0.94 * Math.min(box.width, box.height)) / 2);
      return (v / (8 / Math.PI)) * 0.54 * Rpx;
    }, a.v);
    await G.evaluate(() => window.orbiflow.setChart('plane')); await rest(G);
    const c = await slide(0.2); await rest(G);
    const stripPx = await G.evaluate((v) => {
      const box = document.getElementById('c2').getBoundingClientRect();
      const Rpx = Math.max(10, (0.94 * Math.min(box.width, box.height)) / 2);
      return v * (Rpx / 2.35);
    }, c.v);
    ok(c.v > 0 && Math.abs(ringPx - stripPx) < 0.5 && Math.abs(ringPx - 100) < 1,
      'and Play moves the ring\'s midline at the same screen CSS px/s as the strip (n-1214-204449, Principle 4)',
      `(${ringPx.toFixed(1)} px/s in the ring, ${stripPx.toFixed(1)} px/s in the strip; ${(a.v / (8 / Math.PI) * 180 / Math.PI).toFixed(1)} degrees a second)`);
    await ctx.close();
    // (his case: 2∗∞ as the page opens it, in its ring and in the Jets. The pace is read off the slide itself, over a
    // second of it: how far the strip went round, as an angle, against what Play's numbers say.)
    {
      const KAPPA = 8 / Math.PI;                                             // (a length of the slide in the ring is an angle of that length over KAPPA)
      const { ctx: cj, page: J } = await openBare({ viewport: { width: 1280, height: 860 } }, 'k=2*i&chart=ring');
      await rest(J);
      const pj = await J.evaluate(() => new Promise((res) => {
        const box = document.getElementById('c2').getBoundingClientRect();
        const fn = window.orbiflow, at = { chart: fn.state().chart, print: fn.state().print, w: box.width, h: box.height };
        fn.goOn(true);
        let t0 = 0, m0 = 0, d0 = 0, n = 0;
        const look = (t) => {
          const p = fn.play();
          if (!p) { res(null); return; }
          if (!t0) { if (p.done > 0) { t0 = t; m0 = fn.trip(); d0 = p.done; } }
          else if (t - t0 >= 1000) { const went = fn.trip() - m0, done = p.done - d0, v = p.v; fn.goOn(false); res({ ...at, v, went, done, rate: went / ((t - t0) / 1000), frames: n }); return; }
          else n++;
          requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      }));
      await rest(J);
      await cj.close();
      const rad = pj ? pj.v / KAPPA : NaN, seen = pj ? pj.rate / KAPPA : NaN;
      const expectRad = pj ? 100 / (0.54 * Math.max(10, (0.94 * Math.min(pj.w, pj.h)) / 2)) : NaN;
      // (what Play counts as gone is what the ring went round; and on the clock the ring is never faster than its pace.
      // A slow machine drops time, and the ring is then slower: no lower bound is asked of the clock.)
      ok(!!pj && pj.chart === 'ring' && pj.print === 'jets' && rad > 0.35 && rad < 0.65 && Math.abs(rad - expectRad) < 0.02 && pj.went > 0.05 && Math.abs(pj.went - pj.done) < 1e-6 && seen < rad * 1.03,
        'his case, 2∗∞ in its ring and in the Jets: under Play the ring turns at the screen-pixel pace (~0.45–0.55 rad/s, staying well below the old 0.9 rad/s)',
        pj ? `(in the ${pj.print}, in the ${pj.chart}: ${(rad * 180 / Math.PI).toFixed(1)} degrees a second by Play's numbers, expect ${(expectRad * 180 / Math.PI).toFixed(1)}; over a second of ${pj.frames} frames the ring went round by ${(pj.went / KAPPA * 180 / Math.PI).toFixed(1)} degrees, and Play counted ${(pj.done / KAPPA * 180 / Math.PI).toFixed(1)})` : '(the slide was not going)');
    }
  }

  // 3. Wallpapers and rosettes both open on the flat plane.
  {
    const { ctx, page: W } = await openBare({ viewport: { width: 1280, height: 860 } }, 'k=333');
    await rest(W);
    const a = await keyOf(W);
    await pick(W, '5.');
    await rest(W);
    const b = await keyOf(W);
    ok(a.state === 'plane' && a.icon === 'ic-plane' && a.sub === 'wallpaper' && !/chart=/.test(a.address) && b.state === 'plane' && b.icon === 'ic-plane' && b.sub === 'rosette' && !/chart=/.test(b.address), '333 and the rosette 5• open in the flat plane, with the plane\'s icon', `(${a.state} ${a.icon}; ${b.state} ${b.icon})`);
    await ctx.close();
  }

  // 4. a phone: the strip and the ring fit, and the key is the one in front's
  {
    const { ctx, page: M } = await openBare({ viewport: { width: 448, height: 875 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'k=22i');
    await rest(M);
    const k = await keyOf(M), n = await drawn(M), over = await M.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    await M.evaluate(() => window.orbiflow.nextView());
    await rest(M);
    const k1 = await keyOf(M), n1 = await drawn(M), over1 = await M.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(k.state === 'plane' && k.icon === 'ic-strip' && n > 10 && over <= 0 && k1.state === 'ring' && k1.icon === 'ic-ring' && n1 > 10 && over1 <= 0, 'on a phone 22∞ opens in its flat strip and a tap on the key gives the ring; nothing hangs over the side in either', `(${k.state} ${k.icon}, ${n} colours, over ${over}; then ${k1.state} ${k1.icon}, ${n1} colours, over ${over1})`);
    await ctx.close();
  }
  ok(errors.length === err0, 'no error was logged in these checks', errors.slice(err0).join(' | '));
}, 14);
