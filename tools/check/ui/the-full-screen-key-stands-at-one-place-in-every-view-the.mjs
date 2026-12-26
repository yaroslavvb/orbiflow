import { contextOf } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';
import { standHelpers } from '../helpers/stand-helpers.mjs';

section('the survey of the live page, Sat 12 Dec 2026, 3, 5, 6 and 8, on his phones: the full-screen key stands at one place in every view; the prints\' list opens under the bar, as the views\' does; a gray key\'s words lie on no key; the rest of the page stands where it stood', async () => {
  const err0 = errors.length, { phones, near, px, addLine, look, pressWith, still, PANES, THREE, guest } = standHelpers();
  const moved = [], lists = [], as = [], said = [];
  // (where the picture stood before any of this, at each of his phones: without the scissors, and with them; in the
  // frame the compact page leaves the viewer's line its 50 px)
  const STOOD = { 'pixel-10': [[11, 104, 432, 525], [11, 104, 432, 465]], 'pixel-9': [[11, 104, 437, 530], [11, 104, 437, 530]], 'pixel-10-frame': [[11, 104, 432, 525], [11, 104, 432, 365]] };
  for (const device of phones()) {
    const { ctx: xc, page: P } = await openBare({ ...contextOf(device), colorScheme: 'dark' }, 'k=3333&chart=uhp&print=jets');
    const press = pressWith(P, true), framed = device.host === 'frame';
    if (framed) await addLine(P);
    let first = null;
    const list = async (pg, name, key, sel) => {
      const before = await look(pg);
      await pg.tap(key); await pg.waitForTimeout(700); await still(pg);
      // (the drawer slides open, and in the frame the page goes up after it: the end of both is waited for)
      for (let was = '', same = 0, i = 0; i < 60 && same < 4; i++) { const now = await pg.evaluate((s) => `${window.scrollY} ${document.querySelector(s).getBoundingClientRect().bottom}`, sel); same = now === was ? same + 1 : 0; was = now; await pg.waitForTimeout(80); }
      const g = await look(pg), m = await pg.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(), b = document.querySelector('.win-bar').getBoundingClientRect(), p = document.getElementById('slot-main').getBoundingClientRect(), line = document.querySelector('body > [data-ss-colophon]'); return { l: r.left, t: r.top, r: r.right, b: r.bottom, barT: b.top, barB: b.bottom, picB: p.bottom, foot: line ? line.getBoundingClientRect().top : innerHeight, half: document.getElementById('views-key').offsetHeight / 2 }; }, sel);
      said.push(`${device.id} ${name} ${Math.round(m.b - m.t)} px under the bar`);
      if (!(m.t >= m.barB - 2 && m.t <= m.barB + 16 && m.t >= m.picB && m.l >= 0 && m.r <= g.W && m.b <= m.foot + 1 && m.barT >= 0 && m.b - m.t > 50 && g.sideways <= 0)) lists.push(`${device.id}, ${name}: from ${Math.round(m.t)} to ${Math.round(m.b)} px, the bar from ${Math.round(m.barT)} to ${Math.round(m.barB)}, the picture ends at ${Math.round(m.picB)}, the window at ${Math.round(m.foot)}`);
      // (in the phone's own window the list finds its room without the page moving under the hand. Only the views' may take the page up, by half of their key at the most, which is under the finger still: four of
      //  them stand in one column for that, as he asked on Tue 8 Dec 2026, "I think they can all fit vertically" (REQUESTS.md, n-1223-173149). The frame is 50 px lower, and there the page goes up by what the
      //  list lacks)
      const up = before.pic.t - g.pic.t, most = sel === '#views-note' ? m.half : 0;
      if (!framed && !(up > -1 && up <= most + 1 && near({ ...g.pic, t: g.pic.t + up, b: g.pic.b + up }, before.pic))) lists.push(`${device.id}, ${name}, open: the page moved, the picture ${px(g.pic)}, it was ${px(before.pic)}`);
      await pg.tap(key); await pg.waitForTimeout(500); await still(pg); await rest(pg);
      await pg.evaluate(() => window.scrollTo(0, 0)); await waitFrames(pg, 3);
      const after = await look(pg);
      if (!near(after.pic, before.pic)) lists.push(`${device.id}, ${name}, put away: the picture ${px(after.pic)}, it was ${px(before.pic)}`);
    };
    const pane = async (pg, name) => {
      await rest(pg); await still(pg);
      const g = await look(pg), want = STOOD[device.id][g.dec && /cut/.test(name) ? 1 : 0];
      if (!first) first = g;
      if (!(near(g.full, first.full) && near(g.field, first.field) && g.full && Math.abs(g.full.r - (g.W - 10)) <= 1)) moved.push(`${device.id}, ${name}: the key ${px(g.full)} (${px(first.full)} on the pattern), the field ${px(g.field)} (${px(first.field)})`);
      if (!(want && near(g.pic, { l: want[0], t: want[1], r: want[2], b: want[3] }, 1.5) && g.sideways <= 0)) as.push(`${device.id}, ${name}: the picture ${px(g.pic)}, it stood at ${want}`);
      for (const u of g.under) as.push(`${device.id}, ${name}: ${u}`);
    };
    for (const [name, go] of PANES) {
      if (go) await go(P, press);
      await pane(P, name);
      if (name === 'the pattern') { await list(P, 'the prints', '#print-pick', '#print-menu'); await list(P, 'the views', '#views-key', '#views-note'); }
    }
    await xc.close();
    // (three cuts: the compact page, the pattern up, so that both lists are there)
    const { ctx: xt, page: T } = await openBare({ ...contextOf(device), colorScheme: 'light' }, THREE + '&theme=light');
    if (framed) await addLine(T);
    await T.evaluate(() => window.orbiflow.setDecompose(true)); await rest(T);
    await pane(T, 'three cuts');
    await list(T, 'the prints, with three cuts', '#print-pick', '#print-menu'); await list(T, 'the views, with three cuts', '#views-key', '#views-note');
    await xt.close();
  }
  const some = (v) => (v.length ? `${v.length}: ${v.slice(0, 5).join('; ')}` : '');
  ok(moved.length === 0, 'at his three phone sizes the full-screen key stands at the right edge of its row and at one place, and the field beside it, in every view: the pattern, the Surface, Unfold, Zip it up, the scissors with none, one and three cuts', some(moved));
  ok(lists.length === 0, 'the prints\' list and the views\' list both open right under the bar, not over the picture, all of it in sight above the window\'s foot (and the viewer\'s line in the frame), with nothing on the page moved in the phones\' own windows, but up by half of its key at the most for the views\' list; and put away they leave the page as it was', lists.length ? some(lists) : `(${said.join('; ')})`);
  ok(as.length === 0, 'the picture stands where it stood, and as large, in every one of those views, and no key is under anything', some(as));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);
