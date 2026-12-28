import { section, ok, open, state, rest } from '../harness.mjs';
import { HY } from '../helpers/hy.mjs';

// ---- where a kaleidoscope stands (his notes of Fri 4 Dec 2026): "the star 2223, when I click reload, it's not
// really centered. So I want to make sure that reload chooses the canonical, locations in the [Poincaré] disk at
// least"; "Looking at star 246 and clicking reload doesn't place it in a nice way, so need some kind of canonical
// centering view". A kaleidoscope that is a polygon stands with a corner in the middle and a side of the polygon
// straight up (tree.js, kaleidoscopeView), and the round arrow stands every kaleidoscope with no neck as it opened
// (tree.js, homeRoot): until then ∗2223 opened on one of its two triangles and came back on the other.
section('his notes of Fri 4 Dec 2026: where a kaleidoscope stands', async () => {
  const desk = { viewport: { width: 1280, height: 860 } };
  const phone = { viewport: { width: 448, height: 880 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  /** What the picture lists of a kaleidoscope: its corners [k, x, y, z], those at infinity [k, X], its cone points; and what the address says. */
  const snap = (pg) => pg.evaluate(() => { window.orbiflow.shot(); const sc = window.orbiflow.scene(), s = window.orbiflow.state(); return { pts: (sc.corners || []).filter((c) => !c.ideal).map((c) => ['k' + c.k, c.p[0], c.p[1], c.p[2]]).concat((sc.cones || []).filter((c) => !c.port).map((c) => ['f' + c.f, c.p[0], c.p[1], c.p[2]])), tips: (sc.tips || []).map((c) => [c.k, c.X[0], c.X[1], c.X[2]]), address: s.address, sig: s.sig }; });
  // (how far from the middle, by the two coordinates in the plane: the third says nothing of a point that near)
  const far = (p) => Math.asinh(Math.hypot(p[1], p[2])), ang = (p) => Math.atan2(p[2], p[1]), gap = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))), UP = Math.PI / 2, deg = (a) => Math.round((a * 180) / Math.PI);
  /** How far the picture b is from the picture a: each point of b near the middle has a point of a of its own kind on it. */
  const apart = (a, b) => {
    let worst = 0, n = 0;
    for (const q of b.pts) { if (far(q) > 2.4) continue; let best = Infinity; for (const p of a.pts) if (p[0] === q[0]) best = Math.min(best, HY.dist(p.slice(1), q.slice(1))); worst = Math.max(worst, best); n++; }
    for (const Y of b.tips.slice().sort((x, y) => x[3] - y[3]).slice(0, 6)) { let best = Infinity; for (const X of a.tips) if (X[0] === Y[0]) best = Math.min(best, Math.hypot(X[1] - Y[1], X[2] - Y[2], X[3] - Y[3]) / Y[3]); worst = Math.max(worst, best); n++; }
    return { worst, n };
  };
  /** How the picture stands: the corner in the middle, the corner (or corner at infinity) straight up, and how far it is from its own mirror image left to right. */
  const stands = (s) => {
    const pts = s.pts.filter((p) => p[0][0] === 'k').sort((a, b) => far(a) - far(b)), mid = pts[0] && far(pts[0]) < 1e-9 ? pts[0][0] : null;
    const above = pts.filter((p) => far(p) > 1e-9 && gap(ang(p), UP) < 1e-9)[0], tipUp = s.tips.slice().sort((a, b) => a[3] - b[3]).slice(0, 8).find((X) => gap(Math.atan2(X[2], X[1]), UP) < 1e-9);
    let skew = 0, n = 0;
    for (const q of pts) { if (far(q) > 2.2) continue; let best = Infinity; for (const p of pts) if (p[0] === q[0]) best = Math.min(best, HY.dist(p.slice(1), [-q[1], q[2], q[3]])); skew = Math.max(skew, best); n++; }
    return { mid, up: above && (!tipUp || far(above) < 5) ? above[0] : tipUp ? 'tip' + tipUp[0] : null, skew, n };
  };
  const drag = async (pg, dx = 140, dy = 60) => { const g = await pg.evaluate(() => { const r = document.getElementById('c2').getBoundingClientRect(); return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; }); await pg.mouse.move(g.cx, g.cy); await pg.mouse.down(); await pg.mouse.move(g.cx + dx, g.cy + dy, { steps: 6 }); await pg.mouse.up(); await rest(pg); };
  // ---- the two he named, as they open and as the round arrow brings them back
  const rows = [];
  for (const [hash, mid, up, what] of [
    ['k=*2223', 'k3', 'k0', 'its corner of order 3'], ['k=*246', 'k2', 'k1', 'its corner of order 6, the corner of order 4 above it'],
    ['k=*237', 'k2', 'k1', ''], ['k=*3333', 'k0', 'k1', ''], ['k=*2222222', 'k0', 'k1', ''], ['k=*344', 'k1', 'k2', ''], ['k=*222i', 'k0', 'tip3', ''], ['k=*3ii', 'k0', 'tip1', ''],
  ]) {
    const { ctx, page: D } = await open(desk, hash, true, true);
    await rest(D);
    const s0 = await snap(D), st = stands(s0);
    await drag(D);
    const s1 = await snap(D), moved = apart(s0, s1).worst;
    await D.click('#reset2'); await rest(D);
    const s2 = await snap(D), back = apart(s0, s2);
    const row = { hash, sig: s0.sig, st, stands: st.mid === mid && st.up === up && st.skew < 1e-7 && st.n >= (what ? 3 : 1), moved, viewed: /&v=/.test(s1.address), back, short: s2.address === s0.address && !/&v=/.test(s2.address) };
    rows.push(row);
    if (what) {
      ok(row.stands, `${s0.sig} opens with ${what} in the middle and a side of the polygon straight up: the picture is its own mirror image left to right`, `(in the middle ${st.mid}, straight up ${st.up}; ${st.skew.toExponential(1)} from its mirror image over ${st.n} corners)`);
      ok(row.moved > 0.05 && row.viewed && back.worst < 1e-9 && back.n >= 4 && row.short, `after a drag the round arrow brings ${s0.sig} back as it opened, and the address says nothing of the view again`, `(${moved.toFixed(2)} off after the drag, ${back.worst.toExponential(1)} after the arrow, over ${back.n} corners; ${s2.address})`);
    }
    await ctx.close();
  }
  const rest6 = rows.slice(2);
  ok(rest6.every((r) => r.stands), 'so do the others: ∗237, ∗3333, ∗2222222, ∗344 with a corner of the highest order in the middle; ∗222∞ and ∗3∞∞ with a corner at infinity straight up', `(${rest6.map((r) => `${r.sig}: ${r.st.mid}, ${r.st.up}, ${r.st.skew.toExponential(0)} over ${r.st.n}`).join('; ')})`);
  ok(rest6.every((r) => r.moved > 0.05 && r.viewed && r.back.worst < 1e-9 && r.back.n >= 3 && r.short), 'and the round arrow brings each back as it opened, the address short again', `(${rest6.map((r) => `${r.sig} ${r.back.worst.toExponential(1)}`).join(', ')})`);
  // ---- ∗2 3 ∞ stands as 2 3 ∞ does
  { const { ctx, page: D } = await open(desk, 'k=*23i', true, true);
    await rest(D);
    const s = await snap(D), st = stands(s), four = s.tips.slice().sort((a, b) => a[3] - b[3]).slice(0, 4).map((X) => Math.atan2(X[2], X[1]));
    await D.evaluate(() => { location.hash = '#k=23i'; }); await D.waitForFunction(() => window.orbiflow.state().sig === '23∞'); await rest(D);
    const t = await snap(D), own = t.pts.filter((p) => far(p) < 2);
    ok(st.mid === 'k0' && [0, UP, Math.PI, -UP].every((w) => four.some((a) => gap(a, w) < 1e-6)) && own.length >= 3 && own.every((p) => s.pts.some((q) => HY.dist(p.slice(1), q.slice(1)) < 1e-7)),
      '∗23∞ stands as 23∞ does: its corner of order 2 in the middle, its corners at infinity at the four compass points, and a corner wherever 23∞ has a cone point', `(corners at infinity at ${four.map(deg).join(', ')}°; ${own.length} cone points of 23∞ looked up)`);
    await ctx.close();
  }
  // ---- the other kaleidoscopes with no neck come back as they opened (two of them did not)
  { const out = [];
    for (const hash of ['k=2*222', 'k=*22*22', 'k=3*4', 'k=*3*']) {
      const { ctx, page: D } = await open(desk, hash, true, true);
      await rest(D);
      const s0 = await snap(D);
      await drag(D);
      const moved = apart(s0, await snap(D)).worst;
      await D.click('#reset2'); await rest(D);
      const s2 = await snap(D), back = apart(s0, s2);
      out.push({ sig: s0.sig, moved, back, short: s2.address === s0.address });
      await ctx.close();
    }
    ok(out.every((r) => r.moved > 0.05 && r.back.worst < 1e-9 && r.back.n >= 3 && r.short), 'the round arrow brings 2∗222, ∗22∗22, 3∗4 and ∗3∗ back as they opened too', `(${out.map((r) => `${r.sig} ${r.back.worst.toExponential(1)} over ${r.back.n}`).join(', ')})`);
  }
  // ---- and so does a surface of six features or more, which is built standing on the middle pair of pants of its
  // tree: the round arrow stood it on its first pair (ooooooo, which he had up that afternoon, opened on its pair 11)
  { const out = [];
    for (const hash of ['k=ooooooo', 'k=2222222222']) {
      const { ctx, page: D } = await open(desk, hash, true, true);
      await rest(D);
      const s0 = await snap(D);
      await D.click('#reset2'); await rest(D);
      const sA = await snap(D);
      await drag(D);
      const s1 = await snap(D);
      await D.click('#reset2'); await rest(D);
      const s2 = await snap(D), back = apart(s0, s2);
      out.push({ sig: s0.sig, atOnce: sA.address === s0.address, moved: s1.address !== s0.address, same: s2.address === s0.address, back, view: (s0.address.match(/&v=([^&]*)/) || [, 'none'])[1] });
      await ctx.close();
    }
    ok(out.every((r) => r.atOnce && r.moved && r.same && r.back.worst < 1e-9), 'ooooooo and 2222222222 come back as they opened: the round arrow on a page just opened changes nothing, and after a drag the address is the one it opened with', `(${out.map((r) => `${r.sig}: ${r.view.split('_')[0]}; ${r.back.worst.toExponential(1)} over ${r.back.n} points`).join('; ')})`);
  }
  // ---- an address that says where the pattern stands is still obeyed; a changed shape still has its corner in the middle
  { const { ctx, page: D } = await open(desk, 'k=*246&v=0_-1.1846898249_0.5255136703_-2.7983917834', true, true);
    await rest(D);
    const s = await snap(D), st = stands(s);
    ok(st.mid === null && /&v=0_-1\.18468/.test(s.address), 'an address that says where ∗246 stands is obeyed: the pattern stands there, not at its corner', `(${s.address})`);
    await ctx.close();
    const { ctx: c2, page: E } = await open(desk, 'k=*2223&p=k0-k1-c1.c1-k2-k3&c=1.9_0_1_a0', true, true);
    await rest(E);
    const e0 = await snap(E), e = stands(e0);
    await drag(E); await E.click('#reset2'); await rest(E);
    const e2 = await snap(E), eb = apart(e0, e2);
    ok(e.mid === 'k3' && e.up === 'k0' && e.skew < 1e-7 && eb.worst < 1e-9 && !/&v=/.test(e2.address), '∗2223 with its arc made longer stands the same way, and comes back to it', `(in the middle ${e.mid}, up ${e.up}; ${eb.worst.toExponential(1)} after the arrow; ${e2.address})`);
    await c2.close();
  }
  // ---- the Length of ∗2223's arc under two fingers (his note of that day, 14:17: "I'm looking at star 2223, and I want
  // the length control to be controllable using two fingers. Right now, this only applies to twist": the change that
  // made the Length's row listen went live 37 minutes after it, and is tried here on the surface he named)
  { const { ctx, page: S } = await open(desk, 'k=*2223', true, true);
    await rest(S);
    const info = () => S.evaluate(() => { const i = document.getElementById('len1'); if (!i) return null; const r = i.getBoundingClientRect(), o = i.closest('.row').querySelector('output'), q = o ? o.getBoundingClientRect() : null; return { v: Number(i.value), span: Number(i.max) - Number(i.min), x: r.left, y: r.top + r.height / 2, w: r.width, num: q && q.width > 0 ? [q.left + q.width / 2, q.top + q.height / 2] : null, twist: !!document.getElementById('tw1') }; });
    const a = await info();
    let fwd = NaN, back = NaN, shape = NaN, home = NaN;
    if (a) {
      const len = async () => (await state(S)).cuts[0].len, was = await len();
      await S.mouse.move(a.x + a.w / 2, a.y);
      for (let i = 0; i < 8; i++) { await S.mouse.wheel(-6, 0); await S.waitForTimeout(16); }
      await S.waitForTimeout(450); await rest(S);
      const b = await info(); fwd = ((b.v - a.v) / a.span) * a.w; shape = Math.abs((await len()) - b.v);
      if (b.num) { await S.mouse.move(b.num[0], b.num[1]); for (let i = 0; i < 8; i++) { await S.mouse.wheel(6, 0); await S.waitForTimeout(16); } await S.waitForTimeout(450); await rest(S); }
      const c = await info(); back = ((c.v - b.v) / a.span) * a.w;
      // (the knob goes by hundredths, and the surface opens with a Length that is none: where the knob is back at its place the cut is as long as it was, since Mon 28 Dec 2026)
      home = Math.abs((await len()) - (c.v === a.v ? was : c.v));
    }
    ok(a && !a.twist && Math.abs(fwd - 48) < 1.5 && Math.abs(back + 48) < 1.5 && shape < 1e-6 && home < 1e-9, 'two fingers dragged 48 px sideways over the Length of ∗2223\'s arc, which has no Twist beside it, move its knob as far, and back from the number at the row\'s end; the shape follows', `(${fwd.toFixed(1)} px, then ${back.toFixed(1)} px; the cut is ${shape.toExponential(0)} from the slider, and ${home.toExponential(0)} from where it was)`);
    await ctx.close();
  }
  // ---- a phone
  { const { ctx, page: P } = await open(phone, 'k=*246', true, true);
    await rest(P);
    const s0 = await snap(P), st = stands(s0);
    await drag(P, 90, 50);
    const moved = apart(s0, await snap(P)).worst;
    await P.tap('#reset2'); await rest(P);
    const s2 = await snap(P), back = apart(s0, s2);
    ok(st.mid === 'k2' && st.up === 'k1' && moved > 0.05 && back.worst < 1e-9 && s2.address === s0.address, 'on a phone ∗246 stands the same way, and a finger on the round arrow brings it back', `(${moved.toFixed(2)} off, then ${back.worst.toExponential(1)})`);
    await ctx.close();
  }
}, 12);
