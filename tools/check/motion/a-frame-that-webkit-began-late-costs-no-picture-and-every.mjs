import { pick as pickDevices } from '../../lib/devices.mjs';
import { section, ok } from '../harness.mjs';
import { APPLE } from '../helpers/apple.mjs';
import { onOwnScreen } from '../helpers/on-own-screen.mjs';

// ---- which of the browser's frames are drawn in. His notes: "I'm seeing a lot of skips when I'm scrolling" (Fri 11 Dec 2026,
// 10:23), "It's jerky. It's like showing at 50-45 frames per second on my Chrome iPad" (Sat 12 Dec, 08:30). WebKit gives a
// frame the time it began with it, and after one begun 3.7 ms late or more the page let the next go by, for coming too soon:
// one picture for two refreshes, with no work late (src/rhythm.js; the numbers of every clock: tools/pacer-beats.mjs). The
// class: whatever draws on the page by a rule of its own for when: the pattern, the surface, the Clocks at rest, a
// generator drawn over the pattern, Unfold, Zip it up; under Play, a hand, a throw, a step; on his iPad at 120 Hz and in
// Spacesheep's frame at 60, and on a phone whose clock goes from 60 to 120 under a finger and back. Sixty a second in all
// of them ("It's fine to lock to 60 Hz", Wed 9 Dec, 10:13): until then Zip it up drew 120 on such a screen, and Unfold's
// sheet and the figure under it changed by turns.
section('his notes of Fri 11 Dec 2026, 10:23, and Sat 12 Dec, 08:30: a frame that WebKit began late costs no picture, and every view draws in the same sixty frames a second', async () => {
  const [ipad, ipadFrame, phone] = ['ipad-chrome', 'ipad-frame', 'pixel-9'].map((id) => pickDevices(id)[0]);
  const HIS_JETS = 'k=3333&p=01a.a23&c=2.63392_0_0&chart=uhp&print=jets&tc=t3.1.0.0&v=1_2.3777428721_1.2552782168_-1.2252192117&eye=-1.708_0.032_1_-0.41';
  const press = (id) => (page) => page.evaluate((id) => document.getElementById(id).click(), id);
  const down = (id) => (page) => page.evaluate((id) => window.__screen.down(id), id);
  const wait = (page, ms, P) => page.evaluate(async ({ ms, P }) => { for (let t = 0; t < ms; t += P) await window.__screen.refresh(P); }, { ms, P });
  // (the one key, with Zip it up chosen: gk=zip in the address. The patch comes when the card has made its programs, in the machine's own
  // time, which a screen that goes by the check's clock does not give it)
  const zipOpen = async (page, P) => {
    await press('unf-open')(page); await wait(page, 900, P);
    for (let i = 0; i < 100 && await page.evaluate(() => window.orbiflow.zip.state().busy); i++) { await page.waitForTimeout(20); await wait(page, P, P); }
  };
  const thrown = (id) => (page, P) => page.evaluate(async ({ id, P }) => { const S = window.__screen; S.down(id); await S.go({ P, ms: 160 }); S.up(); }, { id, P });
  const VIEWS = [
    { name: 'the pattern, a hand (his drag)', hash: HIS_JETS, start: down('c2') },
    { name: 'the pattern, Play', hash: 'k=oo&print=scrolls', start: press('go2') },
    { name: 'the pattern, thrown', hash: 'k=3333&print=chain&marks=0', start: thrown('c2'), ms: 700 },
    { name: 'the surface, a hand', hash: 'k=3333&print=jets&tab=surface', start: down('c3') },
    { name: 'the Clocks at rest', hash: 'k=3333&print=clocks&marks=0', start: async () => {}, line: false },
    { name: 'a generator drawn over the pattern', hash: 'k=*632&print=clocks', start: async (page, P) => { await page.evaluate(() => window.orbiflow.tcCard('time')); await wait(page, 300, P); await page.evaluate(() => document.querySelector('.tc-gen[data-gen="0"] .tc-name').click()); await wait(page, 300, P); }, line: false },
    { name: 'Unfold', hash: 'k=2222&print=chain&tab=surface', start: async (page, P) => { await press('unf-open')(page); await wait(page, 700, P); } },
    { name: 'Zip it up, a step', hash: 'k=33o&tab=surface&gk=zip', start: async (page, P) => { await zipOpen(page, P); await press('zip-next')(page); }, ms: 600 },
    { name: 'Zip it up, a hand', hash: 'k=33o&tab=surface&gk=zip', start: async (page, P) => { await zipOpen(page, P); await down('zipc')(page); } },
    { name: 'Zip it up, thrown', hash: 'k=33o&tab=surface&gk=zip', start: async (page, P) => { await zipOpen(page, P); await thrown('zipc')(page, P); }, ms: 400 },
  ];
  // how long each picture stood, in refreshes of `P` ms: all of them for `every`, but where nothing had moved (a hand that turns back)
  const standsOf = (at, P) => at.slice(1).map((t, i) => Math.round((t - at[i]) / P));
  for (const [screen, device, hz] of [['the iPad, 120 Hz', ipad, 120], ['the iPad in Spacesheep\'s frame, 60 Hz', ipadFrame, 60]]) {
    const every = hz / 60, P = 1000 / hz, bad = [], said = [];
    for (const v of VIEWS) {
      const { ctx, page, go } = await onOwnScreen(device, v.hash, { hz, vendor: APPLE });
      await v.start(page, P);
      const s = await go({ jitter: 5, tardy: [9, 7], ms: v.ms || 1000, webkit: true }), stood = standsOf(s.at, P), sooner = stood.filter((n) => n < every).length, longer = stood.filter((n) => n > every).length;
      said.push(`${v.name} ${s.pictures}`);
      if (sooner || longer > 2 || s.pictures < (v.ms || 1000) / 18 || s.skips || (v.line !== false && s.fps !== 60) || s.errs.length) bad.push(`${v.name}: ${s.pictures} pictures in ${((v.ms || 1000) / 1000).toFixed(1)} s, ${longer} stood too long and ${sooner} too short, the line reads ${s.fps} fps with ${s.skips} skips${s.errs.length ? ` (${s.errs[0]})` : ''}`);
      await ctx.close();
    }
    ok(bad.length === 0, `${screen}, every frame begun 0 to 5 ms late and each ninth by 7: each view gives every picture a sixtieth of a second, and the line says 60 with no skip`, bad.length ? bad.join('; ') : `(pictures drawn: ${said.join(', ')})`);
  }
  // a finger on the phone: its clock is at 60 Hz, at 120 from the first beat under the finger, and at 60 again: never two pictures 8 ms apart
  {
    const bad = [], said = [], slow = 1000 / 60, fast = 1000 / 120;
    for (const v of VIEWS.filter((x) => /a hand|^Unfold|a step|at rest|a generator/.test(x.name))) {
      const { ctx, page, go } = await onOwnScreen(phone, v.hash, { hz: 60 });
      await v.start(page, slow);
      const at = [];
      for (let k = 0; k < (v.ms ? 2 : 4); k++) { at.push(...(await go({ P: slow, every: 1, ms: 150 })).at); at.push(...(await go({ P: fast, every: 2, ms: 150 + fast })).at); }
      const gaps = at.slice(1).map((t, i) => t - at[i]), near = Math.min(...gaps), long = gaps.filter((g) => g > 26).length;
      said.push(`${v.name}: ${at.length}, the nearest ${near.toFixed(1)} ms`);
      if (!(near >= 13) || long > 2 || at.length < (v.ms ? 30 : 60)) bad.push(`${v.name}: ${at.length} pictures, the nearest two ${near.toFixed(1)} ms apart, ${long} of more than 26 ms`);
      await ctx.close();
    }
    ok(bad.length === 0, 'the Pixel 9, whose clock goes from 60 to 120 Hz under a finger and back: never two pictures nearer than 13 ms, from the first beat on', bad.length ? bad.join('; ') : `(${said.join(', ')})`);
  }
  // a motion that begins: how late its first frame was begun nobody knows, and the second, on time, came "too soon" after it
  {
    const bad = [], said = [], P = 1000 / 60;
    for (const v of VIEWS.filter((x) => /Play|a hand \(|the surface, a hand/.test(x.name))) {
      const { ctx, page, go } = await onOwnScreen(ipadFrame, v.hash, { hz: 60, vendor: APPLE });
      await wait(page, 600, P);
      await v.start(page, P);
      const s = await go({ ms: 200, late: { 0: 5 }, jitter: 0.5, webkit: true });
      said.push(`${v.name} ${s.pictures}`);
      if (s.pictures !== 12) bad.push(`${v.name}: ${s.pictures} pictures`);
      await ctx.close();
    }
    ok(bad.length === 0, 'the iPad at 60 Hz, a motion whose first frame was begun 5 ms late: twelve refreshes, twelve pictures', bad.length ? bad.join('; ') : `(${said.join(', ')})`);
  }
  // a page that is full: each frame begins when the last picture is done, every 18 to 20 ms (his iPad, Fri 11 Dec, 21:40 to 23:15, the
  // Clocks under a finger: the middle one 18.1 and 18.9 ms after the one before). The hand goes 6.8 px from frame to frame, and so does the pattern
  {
    const { ctx, page, go } = await onOwnScreen(ipadFrame, 'k=2222&print=chain&marks=0', { hz: 60, vendor: APPLE });
    await down('c2')(page);
    await page.evaluate(() => { window.__screen.where = () => { const v = window.orbiflow.model().st.view, s = window.orbiflow.disc.scaleE; return [v[2] * s, v[5] * s]; }; });
    const s = await go({ P: 18.9, ms: 3000, jitter: 1.5, webkit: true }), way = s.way.slice(12), steps = way.slice(1).map((p, i) => Math.hypot(p[0] - way[i][0], p[1] - way[i][1]));
    const usual = steps.slice().sort((a, b) => a - b)[Math.floor(0.6 * steps.length)], leaps = steps.filter((x) => x > 1.2 * usual).length;
    ok(steps.length > 120 && usual > 5.5 && usual < 8 && leaps === 0, 'the iPad at 60 Hz, each frame begun when the last picture is done, 18.9 ms after it: the pattern goes with the hand in even steps, and none leaps', `(${steps.length} steps, the usual ${usual.toFixed(1)} px, the longest ${Math.max(...steps).toFixed(1)}; ${leaps} over a fifth longer than the usual)`);
    await ctx.close();
  }
}, 46);
