import { section, ok, waitFrames, openBare, rest } from '../harness.mjs';

section('his note of Wed 9 Dec 2026, 13:41: Play\'s pace goes up to sixteen times: the slider of the card under the Play key held runs on past four', async () => {
  const desk = { viewport: { width: 1280, height: 860 } };
  const P0 = () => ({ ...window.orbiflow.path.state(), path: window.orbiflow.path.get(), play: window.orbiflow.play(), addr: window.orbiflow.state().address });
  const slide = (pg, x) => pg.evaluate((x) => { const r = document.getElementById('path-rate'); r.value = String(x); r.dispatchEvent(new Event('input', { bubbles: true })); return r.value; }, x);
  const out = (pg) => pg.evaluate(() => document.getElementById('path-rate-out').textContent.trim());
  // (how far Play goes in a frame: the middle one of forty frames' steps, so that a late frame or two does not count)
  const stepOf = (pg) => pg.evaluate(() => new Promise((res) => {
    const d = []; let last = null, n = 0;
    const f = () => {
      const q = window.orbiflow.play();
      if (q) { if (last !== null) d.push(q.done - last); last = q.done; }
      if (++n < 41) requestAnimationFrame(f); else { d.sort((a, b) => a - b); res(d.length ? d[d.length >> 1] : 0); }
    };
    requestAnimationFrame(f);
  }));
  let v1 = 0;
  {
    const { ctx: xc, page: P } = await openBare(desk, 'k=333&print=chain');
    await rest(P);
    if (!(await P.evaluate(() => !!(window.orbiflow.path && document.getElementById('path-rate'))))) { ok(false, 'the card of Play\'s path has its slider', '(none: the section ends here)'); await xc.close(); return; }
    await P.evaluate(() => window.orbiflow.path.open()); await waitFrames(P, 2);
    const r = await P.evaluate(() => { const e = document.getElementById('path-rate'); return { min: e.min, max: e.max, label: e.getAttribute('aria-label') }; });
    ok(r.min === '-1' && r.max === '2' && /sixteen times/.test(r.label || ''), 'the slider runs from -1 to 2, and tells a screen reader its ends: a quarter of the page\'s own pace to sixteen times it', `(${JSON.stringify(r)})`);
    await P.evaluate(() => window.orbiflow.goOn(true)); await waitFrames(P, 3);
    v1 = ((await P.evaluate(P0)).play || {}).v || 0;
    await slide(P, 1);
    let s = await P.evaluate(P0);
    ok(s.path.rate === 4 && /(^|&)rate=4(&|$)/.test(s.addr) && await out(P) === '4', 'four times is where it was on the slider, at 1', `(${JSON.stringify(s.path)}, ${await out(P)})`);
    const got = await slide(P, 2);
    s = await P.evaluate(P0);
    ok(got === '2' && s.path.rate === 16 && /(^|&)rate=16(&|$)/.test(s.addr) && await out(P) === '16', 'the slider at its end is sixteen times the pace, the card says 16 and the address rate=16', `(the slider at ${got}, ${JSON.stringify(s.path)}, ${await out(P)}, ${s.addr})`);
    ok(!!s.play && v1 > 0 && Math.abs(s.play.v / v1 - 16) < 1e-9 && s.open, 'Play then goes at sixteen times its speed, with the card still open', `(${v1} → ${s.play && s.play.v})`);
    // -- and the pattern is seen to go sixteen times as far in a frame (measured again once if frames came late)
    let ratio = 0, d1 = 0, d16 = 0;
    for (let i = 0; i < 2 && !(ratio > 14.4 && ratio < 17.6); i++) {
      await slide(P, 2); await waitFrames(P, 3);
      d16 = await stepOf(P);
      await slide(P, 0); await waitFrames(P, 3);
      d1 = await stepOf(P);
      ratio = d1 > 0 ? d16 / d1 : 0;
    }
    ok(ratio > 14.4 && ratio < 17.6, 'and the pattern goes sixteen times as far in a frame as at the page\'s own pace', `(${d1.toFixed(5)} a frame at ×1, ${d16.toFixed(5)} at ×16: ${ratio.toFixed(2)} times)`);
    const past = await slide(P, 9);
    s = await P.evaluate(P0);
    ok(past === '2' && s.path.rate === 16, 'the slider has no more than that', `(asked for 9: at ${past}, ${JSON.stringify(s.path)})`);
    // -- the slider from end to end, Play going: every step a pace of its own, none a jump, the card still
    const sweep = await P.evaluate(() => {
      const e = document.getElementById('path-rate'), o = document.getElementById('path-rate-out'), rows = [];
      for (let i = 0; i <= 60; i++) {
        e.value = String(Math.round((-1 + i * 0.05) * 100) / 100);
        e.dispatchEvent(new Event('input', { bubbles: true }));
        const q = window.orbiflow.play(), b = e.getBoundingClientRect(), c = document.getElementById('path-pop').getBoundingClientRect();
        rows.push({ x: Number(e.value), rate: window.orbiflow.path.get().rate, out: o.textContent.trim(), v: q ? q.v : null, w: b.width, left: b.left, card: c.width + c.height });
      }
      return rows;
    });
    const up = sweep.every((q, i) => !i || (q.rate >= sweep[i - 1].rate && q.rate / sweep[i - 1].rate < 1.16));
    const said = sweep.every((q) => q.out === (q.rate === 0.33 ? '⅓' : q.rate === 0.5 ? '½' : q.rate === 0.25 ? '¼' : String(q.rate)) && q.v !== null && Math.abs(q.v / v1 - (q.rate === 0.33 ? 1 / 3 : q.rate)) < 1e-9);
    const still = sweep.every((q) => Math.abs(q.w - sweep[0].w) < 0.01 && Math.abs(q.left - sweep[0].left) < 0.01 && Math.abs(q.card - sweep[0].card) < 0.01);
    ok(sweep.length === 61 && sweep[0].rate === 0.25 && sweep[60].rate === 16 && up, 'moved from end to end in its 60 steps, the slider goes from a quarter to sixteen times, each step a pace no less than the last and no more than a sixth over it', `(${sweep.filter((q, i) => i % 10 === 0).map((q) => q.x + ': ×' + q.rate).join(', ')})`);
    ok(said, 'at every step the card says the pace and Play goes at it');
    ok(still, 'and the slider keeps its place and its length whatever the card says beside it (the longest: ×11.31)', `(the slider ${sweep[0].w.toFixed(1)} px long; at ×11.31 ${(sweep.find((q) => q.rate === 11.31) || { w: NaN }).w.toFixed(1)} px)`);
    // (and its words have room to spare: in the box they had, 46 px, the longest fitted by a tenth of a pixel in the
    //  Mac's own font, and a font a little wider would have shortened the slider as the pace passed ten)
    const room = await P.evaluate(() => {
      const e = document.getElementById('path-rate'), o = document.getElementById('path-rate-out'), was = e.value;
      let least = Infinity, at = '', words = 0;
      for (let i = 0; i <= 60; i++) {
        e.value = String(Math.round((-1 + i * 0.05) * 100) / 100);
        e.dispatchEvent(new Event('input', { bubbles: true }));
        const r = document.createRange(); r.selectNodeContents(o);
        const w = r.getBoundingClientRect().width, left = o.getBoundingClientRect().width - w;
        if (left < least) { least = left; at = o.textContent.trim(); words = w; }
      }
      e.value = was; e.dispatchEvent(new Event('input', { bubbles: true }));
      return { least, at, words };
    });
    ok(room.least >= 3, 'the card\'s words for the pace have 3 px and more to spare at their longest', `(${room.at}: ${room.words.toFixed(1)} px of words, ${room.least.toFixed(1)} px to spare)`);
    await slide(P, 0.03);
    s = await P.evaluate(P0);
    ok(s.path.rate === 1 && !/rate=/.test(s.addr) && !!s.play && Math.abs(s.play.v - v1) < 1e-12, 'near nought it still holds the page\'s own pace');
    // -- the other way at sixteen times (a pace below nought: the card has no key for it since Fri 11 Dec 2026)
    await slide(P, 2); await P.evaluate(() => { const p = window.orbiflow.path.get(); window.orbiflow.path.set({ ...p, rate: -p.rate }); }); await waitFrames(P, 4);
    s = await P.evaluate(P0);
    ok(s.path.rate === -16 && /rate=-16/.test(s.addr) && await out(P) === '16' && !!s.play && Math.abs(s.play.v / v1 - 16) < 1e-9 && await P.inputValue('#path-rate') === '2', 'the other way at sixteen times: the address says rate=-16, the slider stays at its end', `(${s.addr})`);
    await xc.close();
  }
  { // -- an address
    const { ctx: xc, page: P } = await openBare(desk, 'k=333&print=chain&rate=16&play=1');
    await P.waitForFunction(() => window.orbiflow && window.orbiflow.play && window.orbiflow.play(), null, { timeout: 15000 }).catch(() => {});
    await waitFrames(P, 4);
    let s = await P.evaluate(P0);
    ok(s.path.rate === 16 && !!s.play && s.play.kind === 'go' && Math.abs(s.play.v / v1 - 16) < 1e-9, 'an address with rate=16 and play=1 opens with Play going at sixteen times', `(${JSON.stringify(s.path)}, v ${s.play && s.play.v})`);
    await P.evaluate(() => window.orbiflow.path.open()); await waitFrames(P, 2);
    ok(await P.inputValue('#path-rate') === '2' && await out(P) === '16', 'and the card, opened, has its slider at the end');
    await xc.close();
    const { ctx: yc, page: Q } = await openBare(desk, 'k=333&print=chain&rate=40');
    await rest(Q);
    s = await Q.evaluate(P0);
    ok(s.path.rate === 16 && /(^|&)rate=16(&|$)/.test(s.addr), 'an address that asks for more is given sixteen times', `(${JSON.stringify(s.path)}, ${s.addr})`);
    await yc.close();
  }
  { // -- a phone
    const { ctx: xc, page: P } = await openBare({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, 'k=333&print=chain');
    await rest(P);
    await P.evaluate(() => window.orbiflow.path.open()); await waitFrames(P, 2);
    const boxes = [];
    for (const x of [0, 1.75, 2]) { await slide(P, x); await waitFrames(P, 1); boxes.push(await P.evaluate(() => { const b = document.getElementById('path-rate').getBoundingClientRect(), c = document.getElementById('path-pop').getBoundingClientRect(), o = document.getElementById('path-rate-out').getBoundingClientRect(); return { w: b.width, left: b.left, cl: c.left, cr: c.right, cb: c.bottom, or: o.right, text: document.getElementById('path-rate-out').textContent.trim() }; })); }
    ok(boxes[1].text === '11.31' && boxes[2].text === '16' && boxes.every((b) => Math.abs(b.w - boxes[0].w) < 0.01 && Math.abs(b.left - boxes[0].left) < 0.01 && b.cl >= 0 && b.cr <= 390 && b.cb <= 844 && b.or <= b.cr), 'on a phone the card is whole on the screen at every pace, and its slider keeps its length', `(${boxes.map((b) => b.text + ': ' + b.w.toFixed(1) + ' px').join(', ')})`);
    await xc.close();
  }
}, 8);
