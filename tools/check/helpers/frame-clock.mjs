// frame-clock.mjs — does this machine's browser begin its frames in time?
import { browser } from '../harness.mjs';

/**
 * A headless browser has no screen: its frame clock is a timer, and on a machine that other work keeps busy it comes late, on a page of nothing too. The page's own line calls a picture late that is handed over 5.3 ms after its frame's time (vsync.js), so there it counts skips all through a check, and rightly:
 * 30 in three seconds of Play on the mini of Fri 4 Dec 2026, with nothing of this page in it (blank: 4.0 ms late as a rule, one in ten after 6.5; on an M5 then 1.7 and 2.1). On an M5 beside three other sessions' runs it was 4.8 and 6.2 on Thu 31 Dec 2026.
 * A check that holds a count of such pictures to a number then fails of the machine's doing. So it asks here, and says that it was not judged (a line that begins n/a, with `why`) where a blank page says that the clock is `late`. One that passes is a pass on any machine, and on a machine in time a failure is a failure.
 * { usual, tenth: how late a blank page's frames begin as a rule, and one in ten of them, ms; late; why }
 */
export async function frameClock() {
  const c = await browser.newContext({ viewport: { width: 800, height: 600 } }), p = await c.newPage();
  try {
    await p.goto('about:blank');
    const lag = await p.evaluate(() => new Promise((res) => { const L = []; const f = (t) => { L.push(performance.now() - t); if (L.length < 150) requestAnimationFrame(f); else res(L.slice(30).sort((a, b) => a - b)); }; requestAnimationFrame(f); }));
    const usual = lag[lag.length >> 1], tenth = lag[Math.floor(lag.length * 0.9)];
    return { usual, tenth, late: usual > 2.8 || tenth > 4, why: `this machine's frame clock starts a blank page's frame ${usual.toFixed(1)} ms after the frame's time as a rule, one in ten after ${tenth.toFixed(1)} ms; the mark calls 5.3 ms late` };
  } catch { return { usual: 0, tenth: 0, late: false, why: '' }; } finally { await c.close().catch(() => {}); }
}
