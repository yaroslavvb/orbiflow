import { base, section, browser, ok, waitFrames, open, rest } from '../harness.mjs';

// ---- a handle's cuffs only with the scissors (his note of Sat 5 Dec 2026, 00:02)
section('his note of Sat 5 Dec 2026, 00:02: a handle is a smooth tube until the scissors are on; then its cuffs come smoothly, and go again', async () => {
  const { ctx, page: R } = await open({ viewport: { width: 1100, height: 800 } }, 'k=o33&tab=surface&coat=plane', true, true);
  await rest(R);
  // (where the waist is, in the stage's world: the middle of the bare figure's tube, as the page opens in Plain with the scissors off. The shape that the scissors cut since Thu 24 Dec 2026, body-figure.js,
  //  stands where that stood, and has its gap there)
  const mid = await R.evaluate(() => window.orbiflow.stage.pose.tubes[0].mid);
  // (what is drawn within 14 px of the handle's waist: the darkest of it and the least like the sheet, how much of it is
  //  in the rims' ink, and how much is bare. The ink is the page's, light on the dark page that he has and dark on the
  //  light one that an address can ask for: till Sat 12 Dec 2026 the rims were looked for as dark pixels alone, on a page
  //  that had been dark since Fri 11 Dec, 14:26. It was 7 px till Thu 24 Dec 2026: the gap of the shape is wider than the bare figure's, 0.12 of its size, and its two rims are 8 px from the middle)
  const waist = (pg = R) => pg.evaluate((mid) => {
    const S = window.orbiflow.stage, c = S.canvas, o = document.createElement('canvas');
    o.width = c.width; o.height = c.height;
    const g = o.getContext('2d', { willReadFrequently: true });
    S.expose({ ...S.view });
    g.drawImage(c, 0, 0);
    const k = c.width / c.getBoundingClientRect().width, q = S.project(mid), n = Math.round(14 * k), d = g.getImageData(Math.round(q.x * k) - n, Math.round(q.y * k) - n, 2 * n + 1, 2 * n + 1).data;
    const ink = S.theme.ink.map((v) => 255 * v);
    let dark = 255, warm = 0, rim = 0, bare = 0;                            // (warm: what is redder than green, as the tube's inside is where a gap shows it; the sheet never is)
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 128) { bare++; continue; }
      dark = Math.min(dark, Math.max(d[i], d[i + 1], d[i + 2])); if (d[i] > d[i + 1] + 12) warm++;
      if (Math.max(...ink.map((v, k) => Math.abs(d[i + k] - v))) < 40) rim++;
    }
    return { dark, warm, rim, bare, of: d.length / 4, cuff: S.cuff(), pressed: document.getElementById('dec').getAttribute('aria-pressed') };
  }, mid);
  const says = (w) => `${w.rim} px of the rims' ink and ${w.bare} bare, of ${w.of}`;
  // (the cuffs' way at a press: read at every frame, from before the press until they stand, for eight seconds at most. Read
  //  from after it, most of the way was over on a busy machine)
  const eyeOn = (pg = R) => pg.evaluate(() => { const S = window.orbiflow.stage, w = window.__cuffs = { seen: [], to: [] }; const tick = () => { if (window.__cuffs !== w) return; const c = S.cuff(); w.seen.push(c.at); w.to.push(c.to); requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
  const watched = async (to, pg = R) => {
    await pg.waitForFunction((to) => { const c = window.orbiflow.stage.cuff(); return c.to === to && c.at === to; }, to, { timeout: 8000 }).catch(() => null);
    await waitFrames(pg, 2);
    return pg.evaluate((to) => { const w = window.__cuffs; window.__cuffs = null; const at = w.to.indexOf(to); return { seen: at < 0 ? [] : w.seen.slice(at), to: w.to[w.to.length - 1] }; }, to);
  };
  /** The cuffs' way on a clock of the check's own, a frame of sixty to the second after another: from where they stand to `on`. */
  const stepped = (on) => R.evaluate((on) => { const S = window.orbiflow.stage, t = performance.now(), seen = []; S.setCuff(!on, true); S.render(t); S.setCuff(on); for (let k = 0; k <= 30; k++) { S.render(t + 10 + (k * 1000) / 60); seen.push(S.cuff().at); } return { seen, ms: S.cuff().ms }; }, on);
  const off0 = await waist();
  ok(off0.pressed === 'false' && off0.cuff.at === 0 && off0.cuff.to === 0 && off0.dark > 90 && off0.warm === 0 && off0.rim === 0 && off0.bare === 0, 'o33 as it opens, the scissors off: the handle is a smooth tube, with no gap, no inked rim and no bead at its waist', `(the darkest there ${off0.dark} of 255; ${off0.warm} px of the tube's inside, ${says(off0)})`);
  const rises = (a) => a.every((v, i) => i === 0 || v >= a[i - 1] - 1e-9), mids = (a) => a.filter((v) => v > 0.02 && v < 0.98).length, wayBack = (a) => a.map((v) => 1 - v);
  await eyeOn(); await R.click('#dec');
  const up = await watched(1), on = await waist();
  ok(on.pressed === 'true' && up.to === 1 && on.cuff.at === 1 && up.seen.length > 1 && up.seen[0] < 0.5 && rises(up.seen) && mids(up.seen) >= 1 && on.rim > 0.05 * on.of && on.bare > 0.05 * on.of, 'the scissors pressed: the cuffs come by degrees and never back, to the gap with its inked rims as it was', `(${up.seen.length} frames, ${mids(up.seen)} of them on the way; ${says(on)})`);
  await eyeOn(); await R.click('#dec');
  const down = await watched(0), off1 = await waist();
  ok(off1.pressed === 'false' && down.to === 0 && off1.cuff.at === 0 && down.seen.length > 1 && down.seen[0] > 0.5 && rises(wayBack(down.seen)) && mids(down.seen) >= 1 && Math.abs(off1.dark - off0.dark) <= 6 && off1.warm === 0 && off1.rim === 0 && off1.bare === 0, 'the scissors off again: the cuffs go by degrees and the handle is the smooth tube it was', `(${down.seen.length} frames; the darkest ${off1.dark})`);
  // (how long they take, and by how many degrees, is the stage's own and no matter of the machine's: drawn here at sixty
  //  frames a second by a clock of the check's own)
  const come = await stepped(true), go = await stepped(false), full = Math.ceil((come.ms * 60) / 1000);
  ok([come.seen, wayBack(go.seen)].every((a) => a[0] === 0 && rises(a) && mids(a) >= 14 && a[full - 2] < 1 && a[full] === 1 && Math.max(...a.map((v, i) => (i ? v - a[i - 1] : 0))) < 0.1), `at sixty frames a second they come, and go, in the ${come.ms} ms set, in more than a dozen steps and none of them a tenth of the way`, `(${mids(come.seen)} frames on the way, out at the ${come.seen.indexOf(1)}th; ${mids(go.seen)} back, gone at the ${go.seen.indexOf(0)}th)`);
  // (the browser gives two turns of the page's loop one time, now and then. The second drew nothing, and dropped the frame
  //  that was asked for: at about every other press in a headless Chrome the cuffs stopped at their first step, and the
  //  handle stayed a tube with the scissors on until something else was drawn. Here the two turns are made by hand)
  const twice = await R.evaluate(() => { const S = window.orbiflow.stage, t = performance.now(); S.setCuff(true); S.render(t); const a = S.loopState(t).wantTick; S.tick(t); return { asked: a, kept: S.loopState(t).wantTick, at: S.cuff().at }; });
  await R.waitForFunction(() => window.orbiflow.stage.cuff().at === 1, null, { timeout: 8000 }).catch(() => null);
  const then = await R.evaluate(() => window.orbiflow.stage.cuff());
  ok(twice.asked && twice.kept && twice.at < 1 && then.to === 1 && then.at === 1, 'two turns of the page\'s loop at one time: the frame that was asked for is drawn in the next, and the cuffs come all the way', `(asked: ${twice.asked}, kept: ${twice.kept}; the cuffs at ${then.at.toFixed(2)})`);
  // (after the last frame of a motion the stage asks for a few turns more with nothing to draw, and ends the motion in the
  //  last of them: the meter is told there. Such a turn is kept as well, and the loop still comes to rest by itself)
  const quiet = await R.evaluate(() => { const S = window.orbiflow.stage, t = performance.now(); S.setCuff(false, true); S.view = { ...S.view }; S.render(t); const a = S.loopState(t); S.tick(t); return { asked: a.wantTick && !a.dirty, kept: S.loopState(t).wantTick }; });
  const rests = await R.waitForFunction(() => !window.orbiflow.stage.loopState(performance.now()).wantTick, null, { timeout: 8000 }).then(() => true, () => false);
  ok(quiet.asked && quiet.kept && rests, 'and a turn that was asked for with nothing to draw, after the last frame of a motion, is kept too; the loop then comes to rest by itself', `(asked: ${quiet.asked}, kept: ${quiet.kept}, at rest: ${rests})`);
  await ctx.close();
  // an address with the scissors on opens with the cuffs out, at once; and where motion is not wanted they come at once
  const { ctx: c2, page: D } = await open({ viewport: { width: 1100, height: 800 } }, 'k=o33&tab=surface&coat=plane&dec=1&theme=light', true, true);
  await rest(D);
  const at1 = await D.evaluate(() => window.orbiflow.stage.cuff()), lit = await waist(D);
  await c2.close();
  const { ctx: c3, page: Q } = await open({ viewport: { width: 1100, height: 800 }, reducedMotion: 'reduce' }, 'k=o33&tab=surface&coat=plane', true, true);
  await rest(Q);
  await Q.click('#dec');
  const calm = await Q.evaluate(() => window.orbiflow.stage.cuff());
  await c3.close();
  ok(at1.at === 1 && at1.to === 1 && lit.rim > 0.05 * lit.of && lit.bare > 0.05 * lit.of && lit.dark < 70 && calm.at === 1, 'an address with the scissors on opens with the cuffs out, on the light page too, with rims of its dark ink; where motion is not wanted a press brings them at once', `(${says(lit)}, the darkest ${lit.dark})`);
  // a browser that gives no WebGL draws no figure and has no cuffs; the scissors go on and off there all the same. (Until Sat
  // 12 Dec 2026 each press threw there, before the pattern was drawn anew, and an address with a cut as the page opened:
  // the page never came to rest)
  {
    const said = [];
    for (const [hash, on0] of [['k=o33&tab=surface&coat=plane&print=chain', false], ['k=3333&p=01a.a23&c=2.63392_0_1&tab=surface&coat=plane&print=chain', true]]) {
      const nctx = await browser.newContext({ viewport: { width: 1100, height: 800 } });
      await nctx.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...a) { return kind === 'webgl2' ? null : g.call(this, kind, ...a); }; });
      const N = await nctx.newPage(), threw = [];
      N.on('pageerror', (e) => threw.push(e.message));
      await N.goto(base + '#' + hash, { waitUntil: 'load' });
      const still = () => N.waitForFunction(() => { const s = window.orbiflow && window.orbiflow.state && window.orbiflow.state(); return !!s && !!s.sig && !s.moving && !s.settling; }, null, { timeout: 8000 }).then(() => true, () => false);
      // (an address that says nothing of the scissors has them on where it has a cut, and off where it has none)
      const read = () => N.evaluate((on0) => { const s = window.orbiflow.state(), d = /(?:^|&)dec=([01])/.exec(s.address); return { on: s.dec, key: document.getElementById('dec').getAttribute('aria-pressed') === 'true', says: d ? d[1] === '1' : on0 }; }, on0);
      const seen = [];
      let rests = await still();
      for (let i = 0; rests && i < 3; i++) { if (i) { await N.click('#dec'); await waitFrames(N, 3); rests = await still(); } seen.push(await read()); }
      said.push({ hash, rests, threw, right: rests && threw.length === 0 && seen.length === 3 && seen.every((q, i) => q.on === (i % 2 ? !on0 : on0) && q.key === q.on && q.says === q.on), seen });
      await nctx.close();
    }
    ok(said.every((x) => x.right), 'a browser that gives no WebGL, with no figure and no cuffs to it: the scissors go on and off at a press, the address says so, and an address with a cut opens with them on', `(${said.map((x) => `${x.hash.split('&')[0]}: ${x.seen.map((q) => (q.on ? 'on' : 'off')).join(', ')}${x.rests ? '' : ', and the page does not come to rest'}${x.threw.length ? `; it threw "${x.threw[0]}"` : ''}`).join('; ')})`);
  }
}, 8);
