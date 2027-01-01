import { base, section, browser, errors, emit, ok, open, rest, waitFrames } from '../harness.mjs';
import { onOwnScreen } from '../helpers/on-own-screen.mjs';

// ---- his ask of Fri 4 Dec 2026: "add a vsync functionality + monitoring indicator ... next to fps, it should also
// indicate somehow if vsync has been lost. Aiming for 60 hz sync on all devices"; and: "make sure the instrumentation
// is fixed. Next time, when something like this is happening ... my indicator at the top is confirming that there is
// a skip." The mark in the meter's line (src/vsync.js), on the state he gave as the example. And of the line itself, the
// same evening: "Right now, it shows three different FPS settings. Maybe just keep a single FPS and then the skips."
// The short line keeps the rate and counts. The screen's Hertz and each
// count's source remain available through the API and the tooltip.
/**
 * A stand-in for tools/frame-truth/present-live.mjs on a loopback port of its own: the same lines on /events, sent
 * when a check says so. Its clock has another zero than any page's, and its one display holds every window.
 */
async function fakeScreenHelper() {
  const http = await import('node:http');
  const clients = new Set();
  const clock = () => performance.now() + 123456.5;
  const D = { id: 7, name: 'Stand-in', x: -20000, y: -20000, w: 40000, h: 40000, hz: 60, main: true, builtin: false, refreshMs: 1000 / 60, witnesses: 2 };
  let of = 2;
  const send = (obj) => { for (const res of clients) res.write('data: ' + JSON.stringify(obj) + '\n\n'); };
  const srv = http.createServer((req, res) => {
    const cors = { 'Access-Control-Allow-Origin': req.headers.origin || '*', 'Access-Control-Allow-Private-Network': 'true' };
    // (behind it the page says where its own picture stands: src/screen.js, patchWords)
    if (!/^\/events(\?|$)/.test(req.url)) { res.writeHead(404, cors); res.end(); return; }
    res.writeHead(200, { ...cors, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform' });
    res.write('data: ' + JSON.stringify({ t: 'hello', v: 1, displays: [{ ...D, of, watching: of > 0 }] }) + '\n\n');
    clients.add(res);
    req.on('close', () => clients.delete(res));
  });
  await new Promise((done) => srv.listen(0, '127.0.0.1', done));
  const beat = setInterval(() => send({ t: 'beat', display: D.id, nowMs: clock(), of, watching: of > 0 }), 100);
  return {
    url: `http://127.0.0.1:${srv.address().port}`,
    pages: () => clients.size,
    /** A refresh `agoMs` back at which the display did not show the frame that was due. */
    skip: (how = 'held', { agoMs = 45, n = 1, seen = of, display = D.id } = {}) => send({ t: 'skip', how, display, atMs: clock() - agoMs, n, seen, of }),
    /** How much of a core this Mac's own compositor had since the last such word. */
    mac: (compositor) => send({ t: 'mac', compositor }),
    judging: (k) => { of = k; },
    close: () => new Promise((done) => { clearInterval(beat); for (const res of clients) res.destroy(); clients.clear(); srv.close(() => done()); if (srv.closeAllConnections) srv.closeAllConnections(); }),
  };
}
section('sync mark', async () => {
  const HIS = 'k=22222&p=01a.a2b.b34&c=2.12255_0_0/2.12255_0_0&print=weave&eye=-0.185_0.614_1_3.006&toy=1';
  const chromium = browser.browserType().name() === 'chromium';
  // How late this machine's own frame clock is. A headless browser has no screen: its frame clock is a timer. On the
  // M5 it starts a blank page's frame 1.7 ms after the frame's time as a rule (one in ten after 2.1 ms); on the mini
  // 4.0 ms (6.5), with nothing of this page in it (measured Fri 4 Dec 2026, Chrome 158). The mark calls a picture late
  // from 5.3 ms on, so on the mini it counts skips all through these checks, and rightly: 30 in three seconds of
  // Play. The checks that hold a count to a number, or a frame held up for 2 ms to no skip, then fail of the machine's
  // doing (other sessions' notes of that day: "thirteen of the 40 checks of sync mark" on the mini). Such a failure
  // is reported as not judged (a line that begins n/a, with the machine's numbers) where a blank page says the frame
  // clock is late. A check that passes is a pass on any machine, and on a machine in time a failure is a failure.
  const clock = await (async () => {
    const c = await browser.newContext({ viewport: { width: 800, height: 600 } }), p = await c.newPage();
    try {
      await p.goto('about:blank');
      const lag = await p.evaluate(() => new Promise((res) => { const L = []; const f = (t) => { L.push(performance.now() - t); if (L.length < 150) requestAnimationFrame(f); else res(L.slice(30).sort((a, b) => a - b)); }; requestAnimationFrame(f); }));
      const usual = lag[lag.length >> 1], tenth = lag[Math.floor(lag.length * 0.9)];
      return { usual, tenth, late: usual > 2.8 || tenth > 4, why: `this machine's frame clock starts a blank page's frame ${usual.toFixed(1)} ms after the frame's time as a rule, one in ten after ${tenth.toFixed(1)} ms; the mark calls 5.3 ms late` };
    } catch (e) { return { usual: 0, tenth: 0, late: false, why: '' }; } finally { await c.close().catch(() => {}); }
  })();
  const okT = (cond, what, more = '') => { if (cond || !clock.late) ok(cond, what, more); else { emit(`n/a  ${what}${more ? '  ' + more : ''}  (not judged: ${clock.why})`); } };
  const { ctx: sc, page: S } = await open({ viewport: { width: 1280, height: 800 } }, HIS, true, true);
  await rest(S);
  const s0 = await S.evaluate(() => ({ ...window.orbiflow.sync.get(), title: document.getElementById('fps-meter').title, reb: window.orbiflow.proto.fullRebuilds, swaps: window.orbiflow.proto.aheadSwaps }));
  ok(s0.ahead === true && s0.probe === false && s0.canSee === chromium && s0.skips === 0 && s0.mark && /sync/i.test(s0.title), 'the sync mark is there before anything moves, and frames are drawn ahead', `(frames=${s0.frames})`);
  const shortLine = /^(\S+) fps(\*?) · (\d+) hitch(?:es)? · (\d+) pops?(?: · [1-9]\d* ghosts?)?$/;
  ok(shortLine.test(s0.mark.face) && / · 0 hitches · /.test(s0.mark.face) && s0.mark.hz === String(s0.screenHz), 'only the frame rate and counts appear on the line, with Hertz available from the API', s0.mark.face);
  await S.evaluate(() => window.orbiflow.sync.reset());
  await S.click('#go2');
  await S.waitForTimeout(7000);
  const s1 = await S.evaluate(() => ({ ...window.orbiflow.sync.get(), reb: window.orbiflow.proto.fullRebuilds, why: window.orbiflow.proto.lastRebuildWhy, swaps: window.orbiflow.proto.aheadSwaps, el: !!document.querySelector('.sync-probe') }));
  ok(s1.frames >= 250 && s1.drawHz >= 59 && /Hz$/.test(s1.mark.rate), 'Play is counted frame by frame, at the rate the page draws', `(frames=${s1.frames}, ${s1.mark.rate}, skips=${s1.skips}, slow=${s1.slow})`);
  const f1 = shortLine.exec(s1.mark.face);
  // (the rate is what the skips leave of 60, since his notes of Fri 11 Dec 2026, 21:52: "If it's 59 frames per second, then
  // every [second] I expect a skip", and 22:04: "It's showing 53 frames per second, but nothing is skipping". Until then it
  // was the frame clock's rate, which says nothing of a picture handed over late. The section "one account" holds the two
  // together; here the line is read against the monitor's own number, and against the clock's where this machine is in time)
  ok(f1 && f1[2] === '*' && Math.abs(Number(f1[1]) - s1.fpsLine) <= 1 && Number(f1[3]) === s1.hitches, 'under Play the asterisk flags page timing and the displayed rate and hitch count match the monitor', `("${s1.mark.face}")`);
  okT(f1 && Math.abs(Number(f1[1]) - s1.drawHz) <= 3, 'and with nothing left out that rate is the one the page draws at', `(${f1 ? f1[1] : '?'} fps, drawn at ${s1.drawHz.toFixed(1)} by the clock, ${s1.lostPictures} pictures lost in ${s1.frames} frames)`);
  // the Hertz: the beat of the browser's frame clock, which the monitor measures for itself while the page moves
  const n1 = await S.evaluate(() => { const b = document.getElementById('fps-meter'); b.dispatchEvent(new Event('pointerenter')); return b.title; });
  ok(f1 && s1.clockHz > 0 && Number(s1.mark.hz) === s1.clockHz && s1.screenHz === s1.clockHz && s1.clockHz === s1.displayHz && new RegExp(`The screen: ${s1.clockHz} Hz, by the beat of the browser's frame clock\\.`).test(n1) && !/On a phone/.test(n1), 'the Hertz is the screen\'s refresh rate by the beat of the frame clock, measured while the page moves, and the note says so', `(${s1.clockHz} Hz; the pacer goes by ${s1.displayHz})`);
  ok(s1.by === 'handover' && s1.mark.solid && !s1.el && s1.browser === null, 'the handover of every frame is timed (the solid dot), and the browser is not asked for times of its own', `(by=${s1.by}, late after ${s1.lateAfterMs ? s1.lateAfterMs.toFixed(1) : '?'} ms)`);
  ok(s1.swaps > s0.swaps && !(s1.reb !== s0.reb && /no set made ahead/.test(s1.why)), 'under Play the tiles are walked ahead, outside the frames: no frame has to walk them because the view went on', `(walks inside a frame ${s0.reb} -> ${s1.reb}${s1.reb !== s0.reb ? ': ' + s1.why : ''}, sets made ahead ${s0.swaps} -> ${s1.swaps})`);
  okT(s1.handoverMs && s1.handoverMs.usual >= 0 && s1.handoverMs.usual < 3, 'each frame was drawn ahead: when the browser asked, the picture was handed over at once', `(handed over ${s1.handoverMs ? s1.handoverMs.usual.toFixed(2) : '?'} ms after the frame's time as a rule, ${s1.handoverMs ? s1.handoverMs.worst.toFixed(1) : '?'} at worst)`);
  // (a frame is kept as slow by one of two rules, src/vsync.js: far over the usual frame's work, or over 45 % of a beat whatever the
  // usual is, STEADY_SLOW_SHARE, which is how a steady crawl is seen at all. On a machine whose usual frame is itself that slow the
  // second rule keeps frames that are not over the usual: the mini under load, 5 Dec 2026, 7.6 ms against a usual 8.1. The beat is
  // the monitor's own measure of it, so 3 % of slack.)
  const slowByRule = (f) => f.ms > f.usualMs || f.ms > 0.97 * 0.45 * 1000 / s1.displayHz;
  // A busy renderer can miss its own deadline before the handover.
  // Require the recorded work and budget to substantiate that cause. (The kind is 'clock' in place of 'work' where the frame
  // went by in waiting and the draw itself was short: vsync.js, told, since Wed 16 Dec 2026. It comes on a busy machine alone,
  // and this did not know it until Sun 27 Dec.)
  const accounted = e => e.kinds.every(k => k === 'late' || ((k === 'work' || k === 'clock') && e.budgetMs > 0 && e.workMs > e.budgetMs));
  ok(s1.events.every(accounted) && s1.slowFrames.every(slowByRule) && Math.abs(s1.lateAfterMs - 0.32 * 1000 / s1.displayHz) < 1e-6, 'what it kept of skips and slow frames is well formed', `(${s1.events.length} skips kept, of kinds ${[...new Set(s1.events.flatMap((e) => e.kinds))].join('+') || 'none'}; ${s1.slowFrames.length} slow frames, ${s1.slowFrames.filter((f) => !(f.ms > f.usualMs)).length} of them not over the usual but over 45 % of a beat${s1.slowFrames.filter((f) => !slowByRule(f)).slice(0, 2).map((f) => ` [by neither rule: ${f.ms.toFixed(2)} ms against a usual ${f.usualMs.toFixed(2)}]`).join('')}; late after ${s1.lateAfterMs} ms at ${s1.displayHz} Hz)`);
  // the main thread held for 70 ms in the middle of Play: a skip, in red, and the tooltip says what kind
  const k0 = s1.skips;
  await S.evaluate(() => { const t = performance.now(); while (performance.now() - t < 70) { /* held */ } });
  await S.waitForTimeout(400);
  const s2 = await S.evaluate(() => { const b = document.getElementById('fps-meter'); b.dispatchEvent(new Event('pointerenter')); return { ...window.orbiflow.sync.get(), title: b.title }; });
  ok(s2.skips >= k0 + 1 && /skip/.test(s2.mark.skips) && Number(shortLine.exec(s2.mark.face)?.[3]) === s2.hitches && s2.mark.dot === 'bad' && /\d+ skips? in \d+ frames/.test(s2.title) && s2.events[s2.events.length - 1].kinds.includes('late'), 'a held main thread shows as a hitch beside the rate, in red, and the tooltip names it', `(skips ${k0} -> ${s2.skips}: ${s2.events[s2.events.length - 1].kinds.join('+')})`);
  await S.waitForTimeout(1900);
  const s3 = await S.evaluate(() => window.orbiflow.sync.get());
  ok(s3.skips >= s2.skips && (s3.skips > s2.skips || s3.mark.dot === 'warn'), 'the count stays, in amber, once the skip is a second and a half old', `(${s3.mark.dot}, ${s3.mark.skips})`);
  // a frame held up for 12 ms inside the browser's call: the picture drawn before it is handed over late, and that is a skip which says so
  const w0 = s3.slow, k3 = s3.skips;
  const heldAt = await S.evaluate(() => new Promise(done => requestAnimationFrame(stamp => {
    const t = performance.now();
    while (performance.now() - t < 12) { /* hold this handover */ }
    done(stamp);
  })));
  await S.waitForTimeout(300);
  // The handover belongs to the preceding draw. A busy browser can log a
  // different delay in the 300 ms before we read the ring.
  const { s4, held } = await S.evaluate(stamp => {
    const sync = window.orbiflow.sync;
    return { s4: sync.get(), held: sync.frames().findLast(frame => frame[1] < stamp) };
  }, heldAt);
  const e4 = s4.events.find(e => held && e.first <= held[0] && e.last >= held[0] && e.kinds.includes('late'));
  okT(s4.skips >= k3 + 1 && held?.[4] >= 12 && e4?.handedMs >= held[4] && s4.handoverMs.worst >= held[4]
    && e4.cause.includes(`handed over ${e4.handedMs.toFixed(1)} ms after the frame's time`),
    'a frame held up for 12 ms hands its picture over late: a skip, with how late',
    `(skips ${k3} -> ${s4.skips}, delay ${held?.[4]} ms, ${e4?.cause || 'no matching event'})`);
  ok(s4.slow >= w0 && s4.mark.slow === '', 'a long drawing is not on the face of the mark: only skips are');
  // the note has one count of skips, the sync mark's: the frame-rate part said "0/278 skips" beside "1 skip" (a picture
  // handed over late in a frame that came on time is no late frame to the frame clock)
  const t4 = await S.evaluate(() => { const b = document.getElementById('fps-meter'); b.dispatchEvent(new Event('pointerenter')); return b.title; });
  const said4 = (t4.match(/\d+ skips?\b/g) || []);
  // (the count is read before the note and after it: on a busy machine a frame may be skipped between the two, and the
  // note's count is then the later one. A run of Sat 5 Dec 2026 on the mini, busy with another session's work, found
  // the note one ahead of the count read before it)
  const s4n = await S.evaluate(() => window.orbiflow.sync.get());
  const n4 = said4.length === 1 ? Number(/\d+/.exec(said4[0])[0]) : -1;
  ok(said4.length === 1 && n4 >= s4.skips && n4 <= s4n.skips && said4[0] === `${n4} skip${n4 === 1 ? '' : 's'}` && /\d+ of them came late\)/.test(t4) && !/\d+\/\d+ skips/.test(t4), 'the note gives one raw count of skipped pictures', `(${said4.join(', ')}, the face ${s4.skips} before and ${s4n.skips} after; "${(/Of the last \d+ \([^)]*\)/.exec(t4) || [''])[0]}")`);
  ok(/^\d+ frames a second over the last \d+ frames of motion/.test(t4) && /worst \S+ fps \([^)]*\), 1% \S+ fps/.test(t4), 'the worst, the 1% and the 5% that stood in the line are in the note', `("${t4.slice(0, 64)}…")`);
  // and one held up for 2 ms is in time: no skip
  await S.evaluate(() => new Promise((done) => requestAnimationFrame(() => { const t = performance.now(); while (performance.now() - t < 2) { /* held up a little */ } done(); })));
  await S.waitForTimeout(300);
  const s4b = await S.evaluate(() => window.orbiflow.sync.get());
  okT(s4b.skips === s4.skips, 'a frame held up for 2 ms is still in time: no skip', `(skips ${s4.skips} -> ${s4b.skips})`);
  // (read in the click itself, after the page has had it: Play goes on, and a busy machine skips in the time it takes to ask)
  await S.evaluate(() => document.addEventListener('click', () => { window.__cleared = window.orbiflow.sync.get(); }, { once: true }));
  await S.click('#fps-meter');
  const s5 = await S.evaluate(() => window.__cleared);
  ok(s5.skips === 0 && s5.slow === 0 && !s5.mark.skips && /^\S+ fps · 0 hitches · 0 pops$/.test(s5.mark.face) && s5.clockHz === s1.clockHz, 'a click on the meter clears the skips with the rate: the count stands at 0 again, and the screen\'s Hertz stays', `("${s5.mark.face}")`);
  await sc.close();

  // a hand on the pattern: the page takes it itself (stage2's listeners, disc.pointer and disc.wheel), so a drag, the
  // coast after it and the wheel go through the page's own tick and are drawn ahead like Play, every handover timed.
  // (The notes of 4 Dec said until that afternoon that they still drew inside the browser's call, under a hollow dot:
  // read off the shared pane's own loops, which this page never reaches. A recording of the Dell said otherwise.)
  const { ctx: hc, page: Hd } = await open({ viewport: { width: 1280, height: 800 } }, HIS, true, true);
  await rest(Hd);
  const hb = await Hd.evaluate(() => { const e = document.getElementById('stage2') || document.getElementById('c2'), r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: 0.18 * Math.min(r.width, r.height) }; });
  const hread = () => Hd.evaluate(() => { const g = window.orbiflow.sync.get(); return { by: g.by, frames: g.frames, ahead: g.ahead, solid: g.mark.solid, usual: g.handoverMs ? g.handoverMs.usual : null }; });
  await Hd.evaluate(() => window.orbiflow.sync.reset());
  await Hd.mouse.move(hb.x + hb.r, hb.y);
  await Hd.mouse.down();
  const ht0 = Date.now();
  while (Date.now() - ht0 < 2500) { const a = (Date.now() - ht0) / 1000 * 2.4; await Hd.mouse.move(hb.x + hb.r * Math.cos(a), hb.y + hb.r * Math.sin(a)); }
  const h1 = await hread();
  okT(h1.ahead && h1.by === 'handover' && h1.solid && h1.frames >= 40 && h1.usual !== null && h1.usual < 3, 'a hand\'s drag of the pattern is drawn ahead like Play: every handover timed, the solid dot', `(frames=${h1.frames}, by=${h1.by}, handed over ${h1.usual === null ? '?' : h1.usual.toFixed(2)} ms after the frame's time)`);
  // (the hand goes on until it lets go: on a busy machine the reading took so long that it had stood still by then, and a
  // hand that lets go after it has stood still leaves no coast)
  for (let k = 0; k < 8; k++) { const a = (Date.now() - ht0) / 1000 * 2.4; await Hd.mouse.move(hb.x + hb.r * Math.cos(a), hb.y + hb.r * Math.sin(a)); }
  await Hd.mouse.up();
  await Hd.waitForTimeout(350);
  const h2 = await hread();
  ok(h2.by === 'handover' && h2.solid && h2.frames >= h1.frames + 5, 'and so is the coast after it', `(frames ${h1.frames} -> ${h2.frames})`);
  await Hd.waitForTimeout(1500);
  await Hd.evaluate(() => window.orbiflow.sync.reset());
  await Hd.mouse.move(hb.x, hb.y);
  const ht1 = Date.now();
  while (Date.now() - ht1 < 1500) { await Hd.mouse.wheel(18, 30); await Hd.waitForTimeout(16); }
  const h3 = await hread();
  okT(h3.by === 'handover' && h3.solid && h3.frames >= 30 && h3.usual !== null && h3.usual < 3, 'and so is the wheel on the pattern', `(frames=${h3.frames}, by=${h3.by})`);
  await hc.close();

  // sync=direct: frames drawn inside the browser's call, as before; the dot is hollow and the tooltip says what the count is then worth
  const { ctx: dc, page: D } = await open({ viewport: { width: 1280, height: 800 } }, HIS + '&sync=direct', true, true);
  await rest(D);
  await D.click('#go2');
  await D.waitForTimeout(2200);
  const d1 = await D.evaluate(() => ({ ...window.orbiflow.sync.get(), title: (document.getElementById('fps-meter').dispatchEvent(new Event('pointerenter')), document.getElementById('fps-meter').title) }));
  ok(d1.ahead === false && d1.handoverMs === null && d1.by === 'clock' && !d1.mark.solid && d1.frames > 60 && /sync=direct/.test(d1.title) && /a page cannot count those/.test(d1.title), 'sync=direct in the address draws inside the browser\'s call: a hollow dot, and the tooltip says what its count is then worth', `(frames=${d1.frames})`);
  const d2 = await D.evaluate(() => window.orbiflow.sync.set({ ahead: true }));
  await D.waitForTimeout(1200);
  const d3 = await D.evaluate(() => window.orbiflow.sync.get());
  ok(d2.ahead === true && d3.ahead === true && d3.handoverMs && d3.by === 'handover' && d3.mark.solid && d3.frames > 30, 'fn.sync.set({ ahead: true }) draws ahead again', `(handed over ${d3.handoverMs ? d3.handoverMs.usual.toFixed(2) : '?'} ms after the frame's time)`);
  await dc.close();
  // sync=probe: the browser is also asked when each frame was shown; what it says is kept beside the count
  const { ctx: bc, page: B } = await open({ viewport: { width: 1280, height: 800 } }, HIS + '&sync=probe', true, true);
  await rest(B);
  await B.click('#go2');
  await B.waitForTimeout(2200);
  const b1 = await B.evaluate(() => ({ ...window.orbiflow.sync.get(), el: !!document.querySelector('.sync-probe'), title: (document.getElementById('fps-meter').dispatchEvent(new Event('pointerenter')), document.getElementById('fps-meter').title) }));
  ok(b1.ahead === true && b1.probe === true && b1.by === 'handover' && (chromium ? b1.el && b1.browser && b1.browser.frames >= 0.8 * b1.frames && b1.browser.latencyMs > 0 && /sync=probe.*not counted/.test(b1.title) : !b1.el && b1.browser === null), chromium ? 'sync=probe in the address also asks the browser when each frame was shown, and keeps that beside the count' : 'sync=probe does nothing where the browser gives no such times', `(${b1.browser ? `${b1.browser.frames} of ${b1.frames} frames given a time, ${Math.round(b1.browser.latencyMs)} ms after their drawing began, ${b1.browser.reports} called late or lost` : 'no times'}; skips ${b1.skips})`);
  // What the question costs, by the browser's own trace: until Wed 23 Dec 2026 it painted a tile and listed the page's layers
  // again for every picture, on his phones alone, where the mark stands. (The line of the meter is written a few times a second
  // and has a tile painted then: hence a quarter and not none. And one word put on the page must cost both: a trace in which
  // the browser calls them something else would find nothing, and pass.)
  if (chromium) {
    const n0 = b1.frames;
    await browser.startTracing(B, { categories: ['cc', 'blink', 'devtools.timeline', 'disabled-by-default-devtools.timeline'] });
    await B.waitForTimeout(1500);
    await B.evaluate(() => { const w = document.createElement('b'); w.textContent = 'word'; w.style.cssText = 'position:fixed;left:40px;top:40px'; document.body.append(w); });
    await waitFrames(B, 6);
    const events = JSON.parse((await browser.stopTracing()).toString()).traceEvents, times = (name) => events.filter((e) => e.name === name && e.ph === 'X').length;
    const drawn = times('FireAnimationFrame'), tiles = times('RasterTask'), lists = times('PaintArtifactCompositor::Update'), n1 = await B.evaluate(() => window.orbiflow.sync.get().frames);
    ok(drawn >= 15 && n1 > n0 && tiles > 0 && lists > 0 && tiles < drawn / 4 && lists < drawn / 4, 'and asking costs the browser neither a tile nor a new list of layers for a picture', `(${tiles} tiles and ${lists} lists in ${drawn} frames)`);
  }
  const b2 = await B.evaluate(() => window.orbiflow.sync.set({ probe: false }));
  await B.waitForTimeout(600);
  const b3 = await B.evaluate(() => ({ ...window.orbiflow.sync.get(), el: !!document.querySelector('.sync-probe') }));
  ok(b2.probe === false && !b3.el && b3.browser === null, 'fn.sync.set({ probe: false }) stops asking');
  await bc.close();

  // The screen's own word (his "Yes, build it" of 4 Dec 2026): a helper on the Mac tells the page of the refreshes at
  // which the display did not show a frame, and one that fell while the page moved is a skip in the same count. Here
  // a stand-in tells it, and only where the page itself comes from this computer (a page from elsewhere has the
  // browser ask its user first).
  const local = /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(base);
  const fake = local ? await fakeScreenHelper() : null;
  const errAt = errors.length;
  if (fake) {
    const { ctx: xc, page: X } = await open({ viewport: { width: 1280, height: 800 } }, HIS, true, true);
    await rest(X);
    const read = () => X.evaluate(() => { const b = document.getElementById('fps-meter'); b.dispatchEvent(new Event('pointerenter')); return { ...window.orbiflow.sync.get(), title: b.title, kept: localStorage.getItem('orbiflow-sync-screen') }; });
    const x0 = await read();
    ok(x0.screen && x0.screen.asked === false && x0.screen.state === 'off' && x0.mark.ring === false && fake.pages() === 0 && /cannot be seen from a page/.test(x0.title), 'the screen is not asked about until the address or fn.sync.set says so: nothing leaves the page, and its note says what a page cannot see', `(${x0.screen ? x0.screen.state : 'no screen part'}, ${fake.pages()} listening; "${x0.title.slice(-150)}")`);
    const set = await X.evaluate((u) => window.orbiflow.sync.set({ screen: u }), fake.url);
    await X.waitForFunction(() => window.orbiflow.sync.get().screen.state === 'watching', null, { timeout: 6000 }).catch(() => {});
    const x1 = await read();
    ok(set.screen === true && x1.screen.state === 'watching' && x1.screen.display && x1.screen.display.name === 'Stand-in' && x1.screen.counters === 2 && x1.mark.ring === true && /The screen is watched too \(sync=screen\)/.test(x1.title) && /Stand-in/.test(x1.title) && fake.pages() === 1 && x1.kept === null,
      'fn.sync.set({ screen: address }) listens to a helper on this computer: a ring round the dot, the note names the display, and an address given so is not kept', `(${x1.screen.state}, ${x1.screen.counters} counters, clock ${x1.screen.clockOffsetMs === null ? '?' : x1.screen.clockOffsetMs.toFixed(1)} ms)`);
    await X.evaluate(() => window.orbiflow.sync.reset());
    fake.skip('held');
    await X.waitForTimeout(350);
    const x2 = await read();
    ok(x2.skips === 0 && x2.screen.told === 1 && x2.screen.atRest === 1 && x2.screen.counted === 0 && !x2.mark.skips, 'a refresh the display passed over while the page stood still is no skip of the page\'s', `(told ${x2.screen.told}, at rest ${x2.screen.atRest})`);
    await X.click('#go2');
    await X.waitForTimeout(1500);
    // (a headless browser now and then hands a picture over late by itself, and a skip with the page's own lateness
    // beside it is not the screen's alone: then the count is cleared and the stand-in says it again, up to four times)
    let k0x = 0, x3 = null, e3 = null;
    for (let i = 0; i < 4; i++) {
      if (i > 0) { await X.evaluate(() => window.orbiflow.sync.reset()); await X.waitForTimeout(700); }
      k0x = (await read()).skips;
      fake.skip('held');
      await X.waitForTimeout(350);
      x3 = await read();
      e3 = x3.events[x3.events.length - 1] || { kinds: [], cause: '' };
      if (!e3.kinds.includes('late')) break;
    }
    const said3 = x3.title.match(/\d+ skips?\b/g) || [];
    okT(x3.skips === k0x + 1 && e3.kinds.includes('screen') && /its old picture stayed for a refresh/.test(e3.cause) && x3.screenSkips === 1 && x3.mark.screens === '1 the screen\'s' && x3.mark.dot === 'screen' && x3.screen.counted === 1
      && Number(shortLine.exec(x3.mark.face)?.[3]) === x3.hitches && x3.mark.face.includes(' fps · '),
      'a screen skip under Play appears once in the total, with its origin available separately', `(skips ${k0x} -> ${x3.skips}: ${e3.kinds.join('+')}; "${x3.mark.skips}, ${x3.mark.screens}"; ${e3.cause})`);
    okT((k0x > 0 || x3.mark.skipTone === 'screen') && said3.length === 1 && said3[0] === `${x3.skips} skip${x3.skips === 1 ? '' : 's'}` && /the screen's own: the page's picture was handed over in time/.test(x3.title),
      'it shows in blue while fresh, and the note says it is the screen\'s own, still with one count of skips', `(${x3.mark.skipTone}; ${said3.join(', ')})`);
    fake.skip('held', { seen: 1 });
    await X.waitForTimeout(350);
    const x4 = await read();
    okT(x4.skips === x3.skips && x4.screen.alone === 1 && x4.screen.told === x3.screen.told + 1, 'what one counter of the two saw alone is not counted (it may have been late itself)', `(alone ${x4.screen.alone})`);
    fake.skip('held', { display: 99 });
    await X.waitForTimeout(350);
    const x5 = await read();
    okT(x5.skips === x4.skips && x5.screen.elsewhere === 1, 'nor is one on another display than the page\'s window', `(elsewhere ${x5.screen.elsewhere})`);
    let x6 = null, e6 = null;
    for (let i = 0; i < 4; i++) {
      await X.waitForTimeout(i > 0 ? 700 : 400);
      fake.skip('lost');
      await X.waitForTimeout(350);
      x6 = await read();
      e6 = x6.events[x6.events.length - 1] || { kinds: [], cause: '' };
      if (!e6.kinds.includes('late')) break;
    }
    okT(x6.skips >= x5.skips + 1 && e6.kinds.length === 1 && e6.kinds[0] === 'screen' && /left out on its way to the screen/.test(e6.cause) && x6.screenSkips === x5.screenSkips + 1 && x6.mark.screens === `${x6.screenSkips} the screen's`, 'a frame left out on its way to the screen is one too, and says so', `(skips ${x5.skips} -> ${x6.skips}; ${e6.cause})`);
    await X.waitForTimeout(1900);
    const x7 = await read();
    ok(x7.skips > x6.skips || (x7.mark.dot === 'warn' && x7.mark.skipTone !== 'screen'), 'the blue goes to amber with the rest once the skip is a second and a half old', `(${x7.mark.dot}, ${x7.mark.skipTone})`);
    // His note of Tue 29 Dec 2026, 13:14, "there are some hitches, and it's recorded in the telemetry": the page was in time, and that Mac's own
    // compositor had 85 % of a core. The helper tells of it, the note says behind the screen's own that the Mac was busy, and the visit keeps it.
    // A refresh left out once the page itself has been in time for ten pictures. (Within four of a late one of its own it is the page's, and on a
    // busy machine most are that are told at any moment: then nothing here was judged, on a page without all this too.)
    const leftOut = async () => {
      await X.waitForFunction(() => { const s = window.orbiflow.sync.get(); return performance.now() - Math.max(s.lastSkipAt, ...s.events.map((e) => e.at)) > 170; }, null, { polling: 20, timeout: 1500 }).catch(() => {});
      fake.skip('held');
      await X.waitForTimeout(60);
    };
    // (`from`: what was read before, whose count goes on; else it begins again)
    const lostUnder = async (share, from = null) => {
      for (let i = 0; ; i++) {
        await X.evaluate((anew) => { window.orbiflow.skipLog.flush('manual'); if (anew) window.orbiflow.sync.reset(); }, !from);
        await X.waitForTimeout(700);
        for (let k = 0; k < 3; k++) { fake.mac(share); await leftOut(); }      // (as the helper does, every two seconds: a word is of the time since the one before)
        await X.waitForTimeout(100);
        fake.mac(share);
        await X.waitForTimeout(150);
        const r = { ...(await read()), load: await X.evaluate(() => window.orbiflow.skipLog.flush('manual')?.diagnostics.loadContext) };
        r.said = /the screen's own: [^.]*\./.exec(r.title)?.[0] || '';
        if (r.screenSkips > (from?.screenSkips ?? 0) || i === 3) return r;
      }
    };
    const eased = await lostUnder(0.31), busy = await lostUnder(0.86), judge = eased.screenSkips > 0 && busy.screenSkips > 0 ? ok : okT;
    ok(busy.screen.compositor === 0.86 && busy.load?.compositor === 0.86 && busy.load.compositorMax === 0.86 && eased.load?.compositor === 0.31, 'the visit\'s report has how much of a core this Mac\'s own compositor had, busy or at ease', `(${busy.load?.compositor}, ${eased.load?.compositor})`);
    judge(busy.said.endsWith('left it out, while this Mac was busy (its compositor had 86 % of a core).'), 'where it is busy the note says so behind the screen\'s own skips', `("${busy.said}")`);
    judge(eased.said.endsWith('left it out.') && !/busy/.test(eased.title), 'of a Mac at ease it says nothing', `("${eased.said}")`);
    const both = await lostUnder(0.31, busy);
    (judge === ok && both.screenSkips > busy.screenSkips ? ok : okT)(both.said.endsWith(`left it out, ${both.mac?.busy} of them while this Mac was busy (its compositor had 86 % of a core).`) && both.mac.busy > 0 && both.mac.told - both.mac.busy > 0,
      'where the Mac is at ease again and more is lost, it says how many of them came while it was busy', `(${both.screenSkips} the screen's; "${both.said}")`);
    // (at rest the helper's squares go on missing refreshes, which are no skips of the page's: what is said of those that are stands)
    await X.click('#go2');
    await rest(X);
    await X.waitForTimeout(500);
    const still = await read();
    for (let k = 0; k < 45; k++) fake.skip('held');
    fake.mac(0.31);
    await X.waitForTimeout(300);
    const rested = await read(), ownOf = (r) => /[^.]*the screen's own: [^.]*\./.exec(r.title)?.[0];
    judge(/while this Mac was busy/.test(ownOf(still)) && ownOf(rested) === ownOf(still) && rested.screen.atRest >= still.screen.atRest + 40, 'and at rest it goes on saying that, whatever the helper tells', `(${rested.screen.atRest - still.screen.atRest} more told at rest; "${ownOf(rested)}")`);
    await X.click('#go2');
    ok(shortLine.test(eased.mark.face) && shortLine.test(busy.mark.face) && shortLine.test(both.mark.face), 'and the line itself has no word of it', `("${eased.mark.face}", "${busy.mark.face}")`);
    fake.judging(0);
    await X.waitForFunction(() => window.orbiflow.sync.get().screen.state === 'blind', null, { timeout: 5000 }).catch(() => {});
    const x8 = await read();
    ok(x8.screen.state === 'blind' && x8.mark.ring === false && /its squares on Stand-in are not being shown/.test(x8.title), 'counters that are not being shown (a locked screen): no ring, and the note says the screen is not watched now', `(${x8.screen.state})`);
    fake.judging(2);
    await X.waitForFunction(() => window.orbiflow.sync.get().screen.state === 'watching', null, { timeout: 5000 }).catch(() => {});
    const k8 = (await read()).skips;
    await X.evaluate(() => window.orbiflow.sync.set({ screen: false }));
    await X.waitForTimeout(300);
    fake.skip('held');
    await X.waitForTimeout(300);
    const x9 = await read();
    okT(x9.screen.state === 'off' && x9.mark.ring === false && fake.pages() === 0 && x9.skips === k8, 'fn.sync.set({ screen: false }) lets go of the helper', `(${x9.screen.state}, pages listening ${fake.pages()})`);
    await xc.close();
  }

  // The short line fits narrow screens even with the screen helper active.
  for (const w of [448, 360]) {
    const { ctx: pc, page: P } = await open({ viewport: { width: w, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, HIS, true, true);
    await rest(P);
    if (fake) { await P.evaluate((u) => window.orbiflow.sync.set({ screen: u }), fake.url); await P.waitForFunction(() => window.orbiflow.sync.get().screen.state === 'watching', null, { timeout: 6000 }).catch(() => {}); }
    await P.click('#go2');
    await P.waitForTimeout(900);
    if (fake) { fake.skip('held'); await P.waitForTimeout(400); }
    await P.evaluate(() => { const t = performance.now(); while (performance.now() - t < 70) { /* held */ } });
    await P.waitForTimeout(500);
    const g = await P.evaluate(() => {
      const c = document.getElementById('fps-c'), r = c.getBoundingClientRect(), x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height).data;
      let last = -1;
      for (let i = 0; i < c.width; i++) for (let j = 0; j < c.height; j++) if (d[4 * (j * c.width + i) + 3] > 40) { last = i; break; }
      return { left: r.left, right: r.right, w: r.width, h: r.height, inkTo: last / c.width, wide: document.documentElement.scrollWidth - window.innerWidth, mark: window.orbiflow.sync.get().mark };
    });
    okT(g.left >= 0 && g.right <= w && g.h >= 16 && g.wide <= 0 && g.inkTo > 0.3 && g.inkTo < 0.97 && shortLine.test(g.mark.face) && /skip/.test(g.mark.skips) && (!fake || (/the screen's/.test(g.mark.screens) && g.mark.ring)), `at ${w} px the rate and the skips stand in the line at their full size, with a skip counted${fake ? ' including one from the screen' : ''}`, `(canvas ${Math.round(g.w)} px, ink to ${(100 * g.inkTo).toFixed(0)}%; "${g.mark.face}")`);
    await pc.close();
  }

  // His ask of Fri 4 Dec 2026: "make sure that the app is instrumented so that all skips are counted. I want to see
  // the counter on mobile, on Android ... I want it to be reported while I'm browsing things."
  const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36';
  const PHONE = { viewport: { width: 448, height: 700 }, deviceScaleFactor: 2.25, isMobile: true, hasTouch: true, userAgent: ANDROID };
  const cutOnce = async (page) => {
    await page.evaluate(() => { window.orbiflow.setDecompose(true); const c = [...document.querySelectorAll('.feat-row .feat')].filter((x) => !x.disabled); c[0].click(); c[1].click(); });
    await page.waitForTimeout(300);
    await page.evaluate(() => document.getElementById('cut').click());
    await page.waitForFunction(() => window.orbiflow.state().cuts.length > 0 && !window.orbiflow.state().moving, null, { timeout: 15000 }).catch(() => {});
    await rest(page);
  };
  const told = (page) => page.evaluate(() => { const b = document.getElementById('fps-meter'); b.dispatchEvent(new Event('pointerenter')); const g = window.orbiflow.sync.get(); return { ...g, title: b.title, el: !!document.querySelector('.sync-probe') }; });
  for (const [where, ctxOpts] of [['a desktop', { viewport: { width: 1280, height: 800 } }], ['a phone', PHONE]]) {
    const { ctx: qc, page: Q } = await open(ctxOpts, 'k=22222', true, true);
    await rest(Q);
    await cutOnce(Q);
    if (where === 'a phone') {
      // the counter while he browses: the page scrolled, the counter still at the top of the screen. (A phone that
      // cuts has its page on one screen since Sun 6 Dec 2026, with nothing to scroll: so this is looked at in a touch
      // window 620 px wide, a small tablet's, whose page with a cut is longer than the screen.)
      const { ctx: wc6, page: W6 } = await open({ ...ctxOpts, viewport: { width: 620, height: 700 } }, 'k=22222', true, true);
      await rest(W6);
      await cutOnce(W6);
      const at0 = await W6.evaluate(() => ({ top: document.getElementById('fps-meter').getBoundingClientRect().top, room: document.documentElement.scrollHeight - innerHeight }));
      await W6.evaluate(() => window.scrollTo(0, 400));
      await W6.waitForTimeout(300);
      const at1 = await W6.evaluate(() => { const r = document.getElementById('fps-meter').getBoundingClientRect(), e = document.elementFromPoint(r.left + 12, r.top + r.height / 2); return { top: r.top, y: scrollY, hit: !!(e && e.closest('#fps-meter')) }; });
      const ph = await Q.evaluate(() => ({ room: document.documentElement.scrollHeight - innerHeight, top: document.getElementById('fps-meter').getBoundingClientRect().top, toy: window.orbiflow.state().toy }));
      ok(at0.room > 60 && at1.y > 60 && at1.top >= 0 && at1.top <= 8 && at1.hit && ph.toy && ph.room <= 0.5 && ph.top >= 0 && ph.top <= 8, 'on a touch screen whose page is longer than the screen (620 px wide) the counter stays at the top of the screen when the page is scrolled; the phone, which is cutting, has nothing to scroll, and the counter at its top', `(scrolled ${Math.round(at1.y)} px: the meter at ${at1.top.toFixed(0)} px from the top, ${at0.top.toFixed(0)} before; on the phone at ${ph.top.toFixed(0)} px, its page ${Math.round(ph.room)} px longer than its screen)`);
      await wc6.close();
    }
    // a slider moved in steps, one in every third frame: the frames between have nothing to draw, and are no skips
    // (until 4 Dec 2026 each step read as a frame 50 ms late)
    const sid = await Q.evaluate(() => { const r = [...document.querySelectorAll('#cards input[type=range]')].find((x) => x.getBoundingClientRect().width > 40); return r ? r.id : null; });
    // (The fault this check is for read every frame between as late and gave a skip at every step: eight or nine in the
    // count (with the rule taken out on purpose, 4 Dec 2026: 8 on the desktop, 9 on the phone). A frame or two of the fifty may really come late, of the machine's doing: in the headless browser on the
    // M5 a picture 6 to 18 ms late, seen in one slide of three. Where the page's own lateness is the count, the slide
    // is made once more after such a skip, and one slide with none is the pass. Where the browser's times are the
    // count (the phone), a Length slider's frames are heavy enough to be shown late now and then, twice in a slide
    // under the whole check: there up to three skips are taken for the machine's, and the slide is made once more
    // after four to six.)
    const stepped = async () => {
      await Q.evaluate(() => window.orbiflow.sync.reset());
      const n = sid ? await Q.evaluate((id) => new Promise((done) => {
        const r = document.getElementById(id), span = Number(r.max) - Number(r.min), v0 = Number(r.value);
        let k = 0, n = 0;
        const loop = () => {
          if (++k % 3 === 0) { n++; r.value = String(v0 + span * 0.08 * Math.sin(n / 6)); r.dispatchEvent(new Event('input', { bubbles: true })); }
          if (k < 150) requestAnimationFrame(loop); else { r.dispatchEvent(new Event('change', { bubbles: true })); done(n); }
        };
        requestAnimationFrame(loop);
      }), sid) : 0;
      await Q.waitForTimeout(400);
      return { n, q: await told(Q) };
    };
    let { n: steps, q: q1 } = await stepped(), again = '';
    const own = q1.by === 'shown' ? 3 : 0;   // (how many skips may be the machine's own late pictures)
    if (q1.skips > own && q1.skips <= own + 3) { again = `; a first slide had ${q1.skips}: ${q1.events[0] ? q1.events[0].cause : ''}`; await rest(Q); ({ n: steps, q: q1 } = await stepped()); }
    okT(steps >= 40 && q1.frames >= 0.8 * steps && q1.skips <= own, `on ${where}, a slider that moves in every third frame: its frames are counted, and the frames between are no skips${own ? ' (read as late they gave eight or nine; up to three late pictures are taken for the headless browser\'s own)' : ''}`, `(${steps} steps, ${q1.frames} frames, skips ${q1.skips}${q1.events[0] ? ': ' + q1.events[0].cause : ''}${again})`);
    await rest(Q);
    // Zip it up plays in the Surface's box (it covered the page until his notes of Sun 6 Dec 2026): the counter stays
    // in its line above the box, and the view's frames are counted as the page's are, the steps and a hand's turn of
    // the patch (which reported nothing until 4 Dec 2026)
    await Q.evaluate(() => window.orbiflow.zip.open(0));
    await Q.waitForTimeout(900);
    // (on a wide window that box is the window, and the line is on the card over its top right: his notes of Fri 11 Dec 2026, 16:38 and 18:24)
    const z0 = await Q.evaluate(() => { const r = document.getElementById('fps-meter').getBoundingClientRect(), e = document.elementFromPoint(r.left + 12, r.top + r.height / 2), h = document.getElementById('zipview').getBoundingClientRect(), wide = getComputedStyle(document.getElementById('slot-main')).position === 'fixed', col = document.querySelector('main.app').getBoundingClientRect(); return { top: r.top, hit: !!(e && e.closest('#fps-meter')), clear: h.height > 100 && (wide ? r.left >= col.left && r.right <= col.right : r.bottom <= h.top + 1) }; });
    ok(z0.hit && z0.clear && z0.top >= 0 && z0.top < 16, `on ${where}, the counter stays in sight in its line while Zip it up plays, clear of the Surface's box that the view is in, or on the card over it`, `(the meter at ${z0.top.toFixed(0)} px)`);
    await Q.evaluate(() => { window.orbiflow.sync.reset(); window.orbiflow.zip.go(1); });
    await Q.waitForTimeout(2600);
    const z1 = await told(Q);
    ok(z1.frames >= 40, 'a step of the zip is counted frame by frame', `(${z1.frames} frames, skips ${z1.skips})`);
    await Q.evaluate(() => window.orbiflow.zip.settle());
    await Q.waitForTimeout(700);
    await Q.evaluate(() => window.orbiflow.sync.reset());
    const z2 = await Q.evaluate(() => new Promise((done) => {
      const c = document.getElementById('zipc'), b = c.getBoundingClientRect(), cx = b.left + b.width / 2, cy = b.top + b.height / 2;
      const ev = (type, x, y) => c.dispatchEvent(new PointerEvent(type, { pointerId: 77, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
      let k = 0, blockedAt = 0;
      ev('pointerdown', cx, cy);
      const loop = () => {
        ev('pointermove', cx + 60 * Math.sin(++k / 15), cy + 30 * Math.sin(k / 9));
        if (k === 60) { blockedAt = performance.now(); while (performance.now() - blockedAt < 40) { /* a frame held up */ } }
        if (k < 120) requestAnimationFrame(loop);
        else {
          ev('pointerup', cx, cy);
          setTimeout(() => {
            // A separate late presentation during the coast can be last.
            // Check the clock gap at the injected stall, on its own beat.
            const g = window.orbiflow.sync.get();
            const stall = g.events.find(e => e.clockMs > 0 && e.at >= blockedAt - 1000 / g.displayHz && e.at <= blockedAt + 40 + 2 * 1000 / g.displayHz);
            done({ frames: g.frames, skips: g.skips, stall });
          }, 600);
        }
      };
      requestAnimationFrame(loop);
    }));
    okT(z2.frames >= 100 && z2.skips >= 1 && z2.stall && /the frame clock came \d+\.\d ms after the frame before/.test(z2.stall.cause), 'a hand that turns the patch is counted too, and a frame held up under it is a skip that says so', `(${z2.frames} frames, skips ${z2.skips}: ${z2.stall ? z2.stall.kinds.join('+') + '; ' + z2.stall.cause : ''})`);
    await Q.evaluate(() => window.orbiflow.zip.close());
    await Q.waitForTimeout(400);
    const z3 = await Q.evaluate(() => document.getElementById('fps-meter').getBoundingClientRect().top);
    ok(z3 >= 0 && z3 < 16 && Math.abs(z3 - z0.top) < 1 && !(await Q.evaluate(() => document.documentElement.classList.contains('zip-open'))), 'closed, the counter is back in its line on the page', `(at ${z3.toFixed(0)} px)`);
    await qc.close();
  }
  // Chrome on Android: the browser is asked when each picture reached the screen without being told to, and its
  // times are the count (on his Pixel 9 they were the system's own: tools/sync-android.mjs holds them against it)
  if (chromium) {
    const { ctx: ac, page: A } = await open(PHONE, HIS, true, true);
    await rest(A);
    const a0 = await told(A);
    ok(a0.probe === true && a0.byShown === true && a0.canSee === true && a0.trust === true, 'in Chrome on Android the browser is asked for the time of every picture on the screen, without being told to', `(probe ${a0.probe}, by its times ${a0.byShown})`);
    await A.evaluate(() => window.orbiflow.sync.reset());
    await A.click('#go2');
    await A.waitForTimeout(2500);
    const a1 = await told(A);
    ok(a1.by === 'shown' && a1.mark.solid && a1.el && a1.browser && a1.browser.counted === true && a1.browser.frames >= 0.8 * a1.frames && a1.pageLate && /here that is the count: a skip is a picture that came more than 5 ms later than its frame allows/.test(a1.title), 'and its times are the count there: a solid dot, and the note says what a skip is', `(by ${a1.by}, ${a1.browser ? a1.browser.frames : 0} of ${a1.frames} frames given a time)`);
    const ak = a1.skips;
    await A.evaluate(() => new Promise((done) => requestAnimationFrame(() => { const t = performance.now(); while (performance.now() - t < 40) { /* held up */ } done(); })));
    await A.waitForTimeout(700);
    const a2 = await told(A), e2 = a2.events[a2.events.length - 1] || { kinds: [], cause: '' };
    const said2 = a2.title.match(/\d+ skips?\b/g) || [];
    // Per-stage timings can precede presentation evidence in the same event.
    // Match the delay to its numeric observation wherever it appears.
    const shownDelay = e2.shownMs > 0 && e2.cause.split(/, |: /).includes(`${Math.round(e2.shownMs)} ms late`);
    okT(a2.skips >= ak + 1 && (e2.kinds.includes('held') || e2.kinds.includes('lost')) && shownDelay && Number(shortLine.exec(a2.mark.face)?.[3]) === a2.hitches, 'a frame held up for 40 ms there: its picture came late to the screen, and that is the skip, with how late', `(skips ${ak} -> ${a2.skips}: ${e2.kinds.join('+')}; ${e2.cause})`);
    ok(said2.length === 1 && said2[0] === `${a2.skips} skip${a2.skips === 1 ? '' : 's'}`, 'its note has one count of skipped pictures too', `(${said2.join(', ')})`);
    ok(shortLine.exec(a2.mark.face)?.[2] === '' && Number(a2.mark.hz) === a2.screenHz && a2.clockHz > 0 && /The screen: \d+ Hz, by the beat of the browser's frame clock[.;]/.test(a2.title) && /On a phone the browser may run that clock slower than the panel refreshes[^.]*\), and a page cannot see the panel itself\./.test(a2.title), 'presentation timing removes the asterisk and the tooltip distinguishes browser rate from panel refresh', `("${a2.mark.face}")`);
    const fr = await A.evaluate(() => window.orbiflow.sync.frames());
    ok(fr.length > 60 && fr.every((r) => r.length === 5) && fr.filter((r) => r[3] > 0).length >= 0.8 * fr.length && fr.filter((r) => Math.abs(r[2] - 1000 / 60) < 0.6).length > 0.5 * fr.length && fr[fr.length - 1][0] - fr[0][0] === fr.length - 1, 'fn.sync.frames() lists each frame with its time, what it was due after, and the browser\'s time for its picture (what tools/sync-android.mjs reads)', `(${fr.length} frames)`);
    await ac.close();
    const { ctx: nc, page: N } = await open(PHONE, HIS + '&sync=noprobe', true, true);
    await rest(N);
    await N.click('#go2');
    await N.waitForTimeout(1500);
    const n1 = await told(N);
    ok(n1.probe === false && n1.byShown === false && !n1.el && n1.browser === null && n1.by === 'handover' && n1.frames > 40, 'sync=noprobe in the address: the browser is not asked there either, and the page\'s own handovers are the count', `(by ${n1.by})`);
    await nc.close();
    const { ctx: wc, page: W } = await open({ viewport: { width: 1280, height: 800 } }, HIS + '&sync=shown', true, true);
    await rest(W);
    await W.click('#go2');
    await W.waitForTimeout(1500);
    const w1 = await told(W);
    ok(w1.probe === true && w1.byShown === true && w1.by === 'shown', 'sync=shown in the address makes the browser\'s times the count anywhere', `(by ${w1.by})`);
    await wc.close();
  }

  // A screen of 120 Hz (his ask of the evening of Fri 4 Dec 2026: "that indicator should also have a Hertz representing
  // the underlying screen. Which would be 120 in some situations. But I still aim to keep frames per second at 60").
  // The screen is the check's own (own-screen.mjs): it asks the page for a frame every 8.33 ms, by a clock that the check
  // turns, however busy the machine is. (Until Sun 27 Dec 2026 a clock of timers stood in for the browser's. The page looks
  // at its clock for fourteen frames as it opens, and on a busy machine those came 8, 17 and 25 ms apart: the page took it
  // for a clock of 60 Hz until something moved.)
  {
    const { ctx: zc, page: Z, go } = await onOwnScreen({ viewport: { width: 1280, height: 800 }, dpr: 1, touch: false }, HIS, { hz: 120 });
    const z0 = await Z.evaluate(() => window.orbiflow.sync.get());
    ok(shortLine.exec(z0.mark.face)?.[3] === '0' && z0.mark.hz === '120' && z0.screenHz === 120, 'the API reports 120 Hz before motion without adding it to the line', `("${z0.mark.face}"; ${z0.mark.hz} Hz)`);
    await Z.evaluate(() => { window.orbiflow.sync.reset(); document.getElementById('go2').click(); });
    const z = await go({ ms: 3000 });
    const z1 = await Z.evaluate(() => { const b = document.getElementById('fps-meter'); b.dispatchEvent(new Event('pointerenter')); return { ...window.orbiflow.sync.get(), title: b.title }; });
    const zf = shortLine.exec(z1.mark.face);
    ok(zf && Math.abs(Number(zf[1]) - 60) <= 1 && zf[2] === '*' && z1.mark.hz === '120' && z1.clockHz === 120 && z1.displayHz === 120 && z1.every === 2 && Math.abs(z.pictures - 180) <= 3 && z.skips === 0 && /The screen: 120 Hz, by the beat of the browser's frame clock; the page draws every second refresh, 60 frames a second\./.test(z1.title),
      'and under Play there it reads 60 frames a second on 120 Hz: the page draws every second refresh, as the note says', `("${z1.mark.face}", the clock's beat ${z1.clockHz} Hz, every ${z1.every}; ${z.pictures} pictures at the ${Math.round(3000 * 0.12)} refreshes of three seconds, ${z.skips} skips)`);
    await zc.close();
  }

  if (fake) {
    // the address: sync=screen asks (and is kept for the browser's next visit), sync=noscreen stops it. The helper's
    // usual address is asked then, where nothing may be listening: the page says so and goes on. (On his laptop his own
    // helper may be: it watches, and is blind while the display sleeps.)
    const { ctx: ac, page: A } = await open({ viewport: { width: 1280, height: 800 } }, HIS + '&sync=screen', true, true);
    await rest(A);
    await A.waitForTimeout(600);
    const a1 = await A.evaluate(() => { const b = document.getElementById('fps-meter'); b.dispatchEvent(new Event('pointerenter')); return { ...window.orbiflow.sync.get(), title: b.title, kept: localStorage.getItem('orbiflow-sync-screen') }; });
    ok(a1.screen.asked === true && a1.kept === '1' && a1.screen.url === 'http://127.0.0.1:8949' && (['watching', 'blind'].includes(a1.screen.state) || (a1.mark.ring === false && (a1.screen.state === 'asking' || /no helper answers on this computer/.test(a1.title)))),
      'sync=screen in the address asks the helper at its usual address and is kept for the next visit; with none there the note says so', `(${a1.screen.state})`);
    // (the page keeps its address to its own state, so the word is typed after it, as a visitor would)
    await A.evaluate(() => { location.hash = location.hash.replace(/&?sync=[a-z]+/, '') + '&sync=noscreen'; });
    await A.waitForTimeout(400);
    const a2 = await A.evaluate(() => ({ ...window.orbiflow.sync.get(), kept: localStorage.getItem('orbiflow-sync-screen') }));
    ok(a2.screen.asked === false && a2.screen.state === 'off' && a2.kept === '0', 'sync=noscreen stops it, and that is kept', `(${a2.screen.state}, asked ${a2.screen.asked}, kept ${a2.kept})`);
    await ac.close();
    // a helper that goes away: no ring, the count stays, and the page asks again by itself, less and less often
    const { ctx: gc, page: Gp } = await open({ viewport: { width: 1280, height: 800 } }, HIS, true, true);
    await rest(Gp);
    await Gp.evaluate((u) => window.orbiflow.sync.set({ screen: u }), fake.url);
    await Gp.waitForFunction(() => window.orbiflow.sync.get().screen.state === 'watching', null, { timeout: 6000 }).catch(() => {});
    await Gp.click('#go2');
    await Gp.waitForTimeout(900);
    let g1 = null;
    for (let i = 0; i < 4; i++) {
      if (i > 0) { await Gp.evaluate(() => window.orbiflow.sync.reset()); await Gp.waitForTimeout(700); }
      fake.skip('held');
      await Gp.waitForTimeout(350);
      g1 = await Gp.evaluate(() => window.orbiflow.sync.get());
      if (g1.screenSkips === 1 && g1.skips === 1) break;
    }
    await fake.close();
    await Gp.waitForFunction(() => window.orbiflow.sync.get().screen.state === 'absent', null, { timeout: 6000 }).catch(() => {});
    const g2 = await Gp.evaluate(() => { const b = document.getElementById('fps-meter'); b.dispatchEvent(new Event('pointerenter')); return { ...window.orbiflow.sync.get(), title: b.title }; });
    okT(g1.screenSkips === 1 && g2.screen.state === 'absent' && g2.mark.ring === false && g2.skips >= g1.skips && g2.screenSkips === 1 && /no helper answers on this computer/.test(g2.title), 'a helper that goes away: the ring goes, the count stays, and the note says no helper answers', `(${g2.screen.state}; skips ${g1.skips} -> ${g2.skips})`);
    await gc.close();
    // (a refused connection is a line in the browser's console that no page can keep out: they are not errors of the page)
    for (let i = errors.length - 1; i >= errAt; i--) if (/ERR_CONNECTION_REFUSED|ERR_CONNECTION_RESET|ERR_INCOMPLETE_CHUNKED|Failed to load resource|Could not connect|EventSource/i.test(errors[i])) errors.splice(i, 1);
  }
}, 40, { solo: true });
