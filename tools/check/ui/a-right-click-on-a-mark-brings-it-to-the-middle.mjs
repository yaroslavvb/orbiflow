import { section, errors, ok, waitFrames, openBare, rest, addressBar } from '../harness.mjs';

// His ask of Sat 19 Dec 2026, 12:58 (n-1219-125855): "when I right click on a generator, it should center the view on that
// generator". On the rows of the lists it did since Sun 20 Dec; on the picture itself a right click played the mark's turn, as a left
// click does, or did nothing (the Commas), until Tue 22 Dec. The list, by what it was that failed: the prints that the main
// canvas shows and the one with a canvas of its own; a cone point, a corner of mirrors, a mirror between two corners, a funnel;
// the plane, the sphere and the hyperbolic plane. test/place-under.test.js has every place of fifty surfaces, without a browser.
/** The copy of the place `label` that stands off the middle, 90 to 260 px from it: where to press, in px of the page. */
const offMiddle = (P, label) => P.evaluate((label) => {
  const o = window.orbiflow, sc = o.scene(), m = o.model(), b = document.getElementById('c2').getBoundingClientRect(), mid = o.disc.toScreen([0, 0, 1]), out = [];
  const add = (p) => { const s = p && o.disc.toScreen(p); if (s && s[0] > 24 && s[1] > 24 && s[0] < b.width - 24 && s[1] < b.height - 24) out.push({ x: s[0], y: s[1], d: Math.hypot(s[0] - mid[0], s[1] - mid[1]) }); };
  const [kind, no] = label.split(' '), n = Number(no);
  // (a line's own points, in the plane: from its foot on)
  const along = (N) => { const l = Math.sqrt(N[0] ** 2 + N[1] ** 2 - N[2] ** 2), u = N.map((x) => x / l), w = Math.hypot(u[0], u[1]), p0 = [u[2] * u[0] / w, u[2] * u[1] / w, w], v = [u[1] / w, -u[0] / w, 0]; for (let s = -2; s <= 2; s += 0.1) add([0, 1, 2].map((i) => Math.cosh(s) * p0[i] + Math.sinh(s) * v[i])); };
  if (kind === 'cone') for (const c of sc.cones || []) { if (c.f === n) add(c.p); }
  if (kind === 'corner') for (const c of m.kind === 'H' ? sc.corners || [] : (sc.cones || [])) { if (m.kind === 'H' ? c.k === n && !c.ideal : c.f === n) add(c.p); }
  // (a stretch of a mirror, away from its corners, whose marks have the first word)
  const marks = [...(sc.cones || []), ...(sc.corners || [])].map((c) => c.p && o.disc.toScreen(c.p)).filter(Boolean);
  if (kind === 'mirror') for (const [a, b] of sc.segs || []) for (let f = 0.2; f < 0.9; f += 0.1) { const p = [0, 1, 2].map((i) => a[i] + f * (b[i] - a[i])), l = Math.sqrt(p[2] ** 2 - p[0] ** 2 - p[1] ** 2), s = o.disc.toScreen(p.map((v) => v / l)); if (s && Math.min(...marks.map((q) => Math.hypot(q[0] - s[0], q[1] - s[1]))) > 45) add(p.map((v) => v / l)); }
  if (kind === 'line') for (const l of [...(sc.lines || []), ...(sc.glides || []), ...(sc.funnels || [])]) { if (l.c !== n) continue; if (l.n) along(l.n); else if (l.p && l.t) for (let s = -3; s <= 3; s += 0.2) add([l.p[0] + s * l.t[0], l.p[1] + s * l.t[1], 1]); }
  const at = out.filter((q) => q.d > 90 && q.d < 260).sort((p, q) => Math.abs(p.d - 150) - Math.abs(q.d - 150))[0];
  return at ? { x: b.left + at.x, y: b.top + at.y, d: at.d } : null;
}, label);
/** How near the middle the nearest copy of it stands now, px. */
const fromMiddle = (P, label) => P.evaluate((label) => {
  const o = window.orbiflow, sc = o.scene(), m = o.model(), at = o.disc.toScreen([0, 0, 1]), mid = o.disc.toPoint(...at), [kind, no] = label.split(' '), n = Number(no);
  const px = (p) => { const s = p && o.disc.toScreen(p); return s ? Math.hypot(s[0] - at[0], s[1] - at[1]) : 1e9; };
  if (kind === 'mirror') return Math.min(1e9, ...(sc.segs || []).map(([a, b]) => { const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], -(a[0] * b[1] - a[1] * b[0])], l = Math.sqrt(n[0] ** 2 + n[1] ** 2 - n[2] ** 2); return Math.abs(Math.asinh((n[0] * mid.p[0] + n[1] * mid.p[1] - n[2] * mid.p[2]) / l)) / o.disc.unitAt(mid.p); }));
  if (kind === 'line') return Math.min(1e9, ...[...(sc.lines || []), ...(sc.glides || []), ...(sc.funnels || [])].filter((l) => l.c === n).map((l) => (l.n ? Math.abs(Math.asinh((l.n[0] * mid.p[0] + l.n[1] * mid.p[1] - l.n[2] * mid.p[2]) / Math.sqrt(l.n[0] ** 2 + l.n[1] ** 2 - l.n[2] ** 2))) : Math.abs((mid.p[0] - l.p[0]) * l.t[1] - (mid.p[1] - l.p[1]) * l.t[0]) / Math.hypot(l.t[0], l.t[1])) / o.disc.unitAt(mid.p)));
  return Math.min(1e9, ...(kind === 'corner' && m.kind === 'H' ? sc.corners || [] : sc.cones || []).filter((c) => (kind === 'corner' && m.kind === 'H' ? c.k === n && !c.ideal : c.f === n)).map((c) => px(c.p)));
}, label);

section('a right click on a mark of the picture brings it to the middle and plays nothing: cone points, corners, a mirror between two, a funnel, in the Chain, the Commas and the Jets, on the plane, the sphere and the hyperbolic plane; over empty ground nothing happens', async () => {
  const err0 = errors.length;
  for (const [hash, labels] of [
    ['k=237&print=chain&marks=1', ['cone 0', 'cone 1', 'cone 2']], ['k=237&print=commas&marks=1', ['cone 0', 'cone 2']], ['k=*642&print=jets&marks=1', ['corner 1']], ['k=2*32&print=chain&marks=1', ['corner 0', 'cone 0', 'mirror 0']], ['k=f23&print=chain&marks=1', ['line 1', 'cone 1']],
    ['k=632&print=chain&marks=1', ['cone 0', 'cone 2']], ['k=**&print=chain&marks=1', ['line 2']], ['k=532&print=chain&marks=1', ['cone 1']], ['k=237&chart=band&print=chain&marks=1', ['cone 1']],
  ]) {
    const { ctx, page: P } = await openBare({ viewport: { width: 1200, height: 860 }, deviceScaleFactor: 1 }, hash);
    await rest(P);
    const said = [];
    let good = 0;
    for (const label of labels) {
      const at = await offMiddle(P, label);
      if (!at) { said.push(`${label}: none in reach`); continue; }
      await P.mouse.click(at.x, at.y, { button: 'right' });
      await waitFrames(P, 4); await rest(P);
      const now = await fromMiddle(P, label), playing = await P.evaluate(() => !!window.orbiflow.play());
      said.push(`${label} ${at.d.toFixed(0)} -> ${now.toFixed(1)} px${playing ? ', and it plays' : ''}`);
      if (now < 2.5 && !playing) good++;
    }
    ok(good === labels.length, `${hash}: each comes to the middle`, `(${said.join('; ')})`);
    if (hash.startsWith('k=632')) {
      // (halfway between two marks, as far from any as can be)
      const spot = await P.evaluate(() => { const o = window.orbiflow, b = document.getElementById('c2').getBoundingClientRect(), ps = (o.scene().cones || []).map((c) => o.disc.toScreen(c.p)).filter(Boolean); let best = null; for (let i = 0; i < 400; i++) { const x = 60 + (i * 97) % (b.width - 120), y = 60 + (i * 61) % (b.height - 120), d = Math.min(...ps.map((p) => Math.hypot(p[0] - x, p[1] - y))); if (!best || d > best.d) best = { x: b.left + x, y: b.top + y, d }; } return best; });
      const was = await P.evaluate(() => window.orbiflow.state().address);
      await P.mouse.click(spot.x, spot.y, { button: 'right' }); await waitFrames(P, 6); await rest(P);
      ok(await P.evaluate((a) => window.orbiflow.state().address === a && !window.orbiflow.play(), was), 'over empty ground nothing moves and nothing plays', `(${spot.d.toFixed(0)} px from the nearest mark)`);
    }
    await ctx.close();
  }
  // (high up in a wide cusp of the half-plane, whose own point is far past the picture's side, neither click did anything until Tue 29 Dec 2026: `QUEUE.md`, item 58. test/marks-kept.test.js has every chart, without a browser)
  const wide = 'k=222i&chart=uhp&print=chain&marks=1', { ctx, page: P } = await openBare({ viewport: { width: 1200, height: 860 }, deviceScaleFactor: 1 }, wide), did = [];
  for (const [u, v] of [[0.1, 0.07], [0.3, 0.05]]) {
    await P.evaluate((to) => { location.hash = `#${to}`; }, wide); await rest(P);
    const at = await P.evaluate(([u, v]) => { const b = document.getElementById('c2').getBoundingClientRect(); return [b.left + u * b.width, b.top + v * b.height]; }, [u, v]);
    await P.mouse.click(...at); await waitFrames(P, 3);
    const plays = await P.evaluate(() => window.orbiflow.play()?.kind ?? 'nothing');
    // (it goes round once: 3 s, and longer where the machine is late with its pictures)
    await P.waitForFunction(() => !window.orbiflow.play(), null, { timeout: 30000 }); await rest(P);
    await P.mouse.click(...at, { button: 'right' }); await waitFrames(P, 6); await rest(P);
    did.push(`${plays}, ${/&at=([^&]*)/.exec(await addressBar(P))?.[1] ?? 'no place'}`);
  }
  ok(did.every((d) => d === 'round, f3'), 'high up in the cusp of 222∞ in the half-plane a click plays round it and a right click brings it to the middle', `(${did.join('; ')})`);
  await ctx.close();
  ok(errors.length === err0, 'nothing in the console', errors.slice(err0, err0 + 1).join(''));
}, 14);
