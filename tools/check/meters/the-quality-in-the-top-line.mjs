import { section, ok, waitFrames, open, rest } from '../harness.mjs';

// ---- the quality in the top line (his note of Sat 5 Dec 2026, 08:56: "the top bar should also indicate which
// quality level I'm running currently"). The page draws at one of three levels (governor.js: tiers 0, 1, 2), and a small
// card that stays late at one more (tier 3, Wed 23 Dec 2026), which the meter explains in its tooltip along with who
// chose the level.
section('the quality in the top line', async () => {
  const { ctx: qc, page: Q } = await open({ viewport: { width: 1280, height: 860 } }, 'k=3333', true, true);
  await rest(Q);
  const read = () => Q.evaluate(() => { const b = document.getElementById('fps-meter'); b.dispatchEvent(new Event('pointerenter')); return { face: window.orbiflow.sync.get().mark.face, q: window.orbiflow.state().quality, snap: window.orbiflow.perf.tier(), title: b.title }; });
  const noteOf = (r) => (/Quality:[^.]*\./.exec(r.title) || [''])[0];
  const compact = face => /^\S+ fps\*? · \d+ hitch(?:es)? · \d+ pops?(?: · [1-9]\d* ghosts?)?$/.test(face);
  const qualityInNote = r => compact(r.face) && r.q === ['high', 'medium', 'low', 'lowest'][r.snap.tier]
    && new RegExp(`Quality: ${r.q} \\(level ${r.snap.tier + 1} of ${Math.max(3, r.snap.tier + 1)}; .+?\\)\\.`).test(r.title)
    && !/the line says (HQ|MQ|LQ)/.test(r.title);
  const q0 = await read();
  ok(qualityInNote(q0), 'the tooltip names the current quality level and who chose it while the line keeps just the rate and counts', `("${q0.face}", "${noteOf(q0)}")`);
  const seen = [];
  for (const tier of [1, 2, 3, 0]) {
    await Q.evaluate((t) => window.orbiflow.perf.tier(t), tier); await waitFrames(Q, 3);
    const r = await read();
    seen.push(`${tier}: ${r.q}${qualityInNote(r) && /held there by the address \(tier=\)/.test(r.title) ? '' : ' (wrong line or tooltip)'}`);
  }
  ok(seen.join(', ') === '1: medium, 2: low, 3: lowest, 0: high', 'the tooltip follows each manually selected tier and the line stays compact', seen.join(', '));
  await Q.evaluate(() => window.orbiflow.perf.tier('auto')); await waitFrames(Q, 3);
  const q1 = await read();
  ok(q1.snap.mode !== 'manual' && !/held there by the address/.test(q1.title) && qualityInNote(q1), 'given back to the page, the note no longer says the address holds it', `(${q1.snap.mode}: "${noteOf(q1)}")`);
  await qc.close();
  // Exercise the same layout on the smallest phone width in this section.
  const { ctx: pc, page: P } = await open({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'k=3333&tier=2', true, true);
  await rest(P);
  const p = await P.evaluate(() => {
    const c = document.getElementById('fps-c'), r = c.getBoundingClientRect(), x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height).data;
    let last = -1;
    for (let i = 0; i < c.width; i++) for (let j = 0; j < c.height; j++) if (d[4 * (j * c.width + i) + 3] > 40) { last = i; break; }
    const b = document.getElementById('fps-meter');
    b.dispatchEvent(new Event('pointerenter'));
    return { title: b.title, snap: window.orbiflow.perf.tier(), face: window.orbiflow.sync.get().mark.face, q: window.orbiflow.state().quality, fit: window.orbiflow.state().meterFit, left: r.left, right: r.right, w: r.width, vw: window.innerWidth, wide: document.documentElement.scrollWidth - window.innerWidth, inkTo: last / c.width };
  });
  ok(qualityInNote(p) && p.q === 'low' && p.left >= 0 && p.right <= p.vw && p.wide <= 0 && p.inkTo > 0.3 && p.inkTo < 0.97 && p.fit && p.fit.px === 11 && p.fit.showGrade === false && p.fit.slots === true,
    'on a 360 px phone tier=2 appears in the tooltip and the counts fit at full size', `("${p.face}", ink to ${(100 * p.inkTo).toFixed(0)}% of ${Math.round(p.w)} px)`);
  // Paint the optional counters as well as an unusually high skip count.
  const longest = (as) => P.evaluate((as) => {
    const fit = window.orbiflow.sync.paintAs(as);
    const c = document.getElementById('fps-c'), x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height).data;
    let last = -1;
    for (let i = 0; i < c.width; i++) for (let j = 0; j < c.height; j++) if (d[4 * (j * c.width + i) + 3] > 40) { last = i; break; }
    return { fit, inkTo: last / c.width };
  }, as);
  const fits = r => r.fit.px === 11 && !r.fit.showGrade && r.fit.slots && r.inkTo > 0.3 && r.inkTo < 0.97;
  const l1 = await longest({ fps: '56', hitchText: '16 hitches', screens: "1 the screen's", sm: { ring: true } });
  const l2 = await longest({ fps: '56', hitchText: '1234 hitches', screens: "567 the screen's", sm: { ring: true } });
  ok(fits(l1) && fits(l2) && l2.inkTo > l1.inkTo, 'screen skips remain part of one count, with room for a fourth digit', JSON.stringify([l1, l2]));
  const l3 = await longest({ fps: '56', hitchText: '123 hitches', pops: '99 pops', ghost: '100 ghosts' });
  ok(fits(l3) && l3.inkTo > l2.inkTo, 'a ghost count fits beside the other counters at full size', JSON.stringify(l3));
  const tc = await longest({ fps: '56', hitchText: '1234 hitches', pops: '999 pops', ghost: '100 ghosts', tcReading: '255.0' });
  ok(tc.fit.px >= 7 && tc.fit.px <= 11 && !tc.fit.showGrade && tc.inkTo > l3.inkTo && tc.inkTo < 0.97,
    'the explicit TC reading also fits alongside large counts', JSON.stringify(tc));
  await pc.close();
}, 8);
