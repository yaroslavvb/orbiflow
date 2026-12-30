// compositor.mjs: how much of a core the Mac's own compositor has, for the pages that listen to present-live.mjs.
//
// WindowServer, the compositor of macOS, lays the windows of each screen together once a refresh. Where it has no time
// left it leaves pictures out, and a page that had handed over every one in time counts hitches that are none of its own.
// So it was on Tue 29 Dec 2026, 13:14 ("there are some hitches, and it's recorded in the telemetry"): another program on
// that Mac asked for the screen 41 times a second, the compositor had 85 % of a core, 14 of the 16.7 ms that a refresh
// has, and nothing that the page knew said so.
//
// One number is read, the processor time that it has had, every two seconds and only while a page listens. What goes out
// is the share of a core that this comes to (1: a whole one). No other program is looked at, and none is named.
import { execFile } from 'node:child_process';

const EVERY_MS = 2000, AGAIN_MS = 30000, PATIENCE_MS = 1500;

/** What a program writes, or '' where it is not there, ends in a fault or takes too long. Nobody waits for it in a turn of the server. */
const ask = (program, args) => new Promise((done) => {
  execFile(program, args, { encoding: 'utf8', timeout: PATIENCE_MS, env: { LC_ALL: 'C' } }, (err, out) => done(err ? '' : out));
}).catch(() => '');

/** The processor time as `ps` writes it on a Mac, minutes:seconds.hundredths ("1729:28.08"), in seconds. Null for any other text. */
export function secondsOf(text) {
  const m = /^\s*(\d+):(\d\d\.\d\d)\s*$/.exec(text);
  return m && 60 * Number(m[1]) + Number(m[2]);
}

/**
 * While `listen(true)` holds, tell(share) every two seconds; nothing where it cannot be read. One look follows the other,
 * so no two are under way at once. (run, now, wait: a test's own.)
 */
export function createCompositorWatch(tell, { run = ask, now = () => performance.now(), wait = (ms) => new Promise((done) => { setTimeout(done, ms); }) } = {}) {
  let listening = false, visit = 0, pid = '';
  async function look() {
    pid ||= (await run('/usr/bin/pgrep', ['-x', 'WindowServer'])).split('\n')[0];
    const had = pid ? secondsOf(await run('/bin/ps', ['-o', 'cputime=', '-p', pid])) : null;
    if (had === null) pid = '';                    // (it has ended, as at a log-out: the next look finds the new one)
    return had;
  }
  async function watch(mine) {
    let before = null, at = 0;
    while (mine === visit) {
      const had = await look(), t = now();
      if (mine !== visit) return;
      if (had !== null && before !== null) tell(Math.round(100 * 1000 * (had - before) / (t - at)) / 100);
      before = had; at = t;
      await wait(had === null ? AGAIN_MS : EVERY_MS);
    }
  }
  return {
    listen(on) {
      if (on === listening) return;
      listening = on;
      visit++;
      if (on) watch(visit);
    },
  };
}
