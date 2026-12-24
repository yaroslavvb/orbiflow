import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, openBare, rest } from '../harness.mjs';
import { standHelpers } from '../helpers/stand-helpers.mjs';

section('the survey of the live page, Sat 12 Dec 2026, 8: the few words a gray key says (the scissors\' of a rigid surface, Unfold\'s of one with no unfolding) stand beside it, inside the window and on no key, at every screen of his', async () => {
  const err0 = errors.length, { look, pressWith, px, addLine, up } = standHelpers();
  const bad = [], said = [], opened = [];
  for (const device of pickDevices('all')) {
    // (since his notes of Mon 14 Dec 2026 Unfold and Zip it up have one key, which brings Zip it up on a surface with
    //  no unfolding yet: the gray Unfold there is the switch at the end of Zip it up's strip, reached through that key.
    //  The surface with none was o∗234 until Thu 24 Dec 2026, when that one and all others of its kind got theirs; what is
    //  left are nine cross-caps and more. They open with the scissors on, and the key is there when those are put away)
    for (const [sig, key, words, first] of [['23i', '#dec', /adjustable|parameters|rigid/i, ''], ['xxxxxxxxx', '#zip-kind', /unfold/i, '#unf-open']]) {
      const { ctx: xc, page: P } = await openBare({ ...contextOf(device), colorScheme: 'dark' }, `k=${sig}&print=jets`);
      if (device.host === 'frame') await addLine(P);
      const press = pressWith(P, device.touch);
      await press('#tab-surface'); await rest(P);
      if (first) {
        if (await P.evaluate(() => window.orbiflow.state().dec)) { await press('#dec'); await rest(P); }
        for (let i = 0; i < 60 && !(await up(P, first)); i++) await P.waitForTimeout(100);   // (the key comes once the surface is made)
        await press(first);
        await P.waitForFunction(() => { const z = window.orbiflow.zip.state(); return z.open && z.drawn; }, null, { timeout: 25000 }).catch(() => null);
      }
      for (let i = 0; i < 60 && !(await up(P, key)); i++) await P.waitForTimeout(100);
      const k = await P.evaluate((q) => { const e = document.querySelector(q), r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, gray: e.dataset.none === '1' }; }, key);
      await press(key, { force: true }); await P.waitForTimeout(320);
      const g = await look(P), f = g.floats.find((x) => x.name === 'key-note' || /key-note/.test(x.name)), text = await P.evaluate(() => { const n = document.getElementById('key-note'); return n ? n.textContent : ''; });
      const gap = f ? Math.max(f.t - k.b, k.t - f.b, f.l - k.r, k.l - f.r) : NaN;
      said.push(`${device.id} ${f ? px(f) : 'no words'}`);
      if (!(k.gray && f && words.test(text) && !f.out && f.covers.length === 0 && gap >= 0 && gap <= 60)) bad.push(`${device.id}, ${sig}: "${text}" ${f ? `${px(f)}${f.out ? ', out of the window' : ''}${f.covers.length ? ', on ' + f.covers.join(', ') : ''}, ${gap.toFixed(0)} px from its key at ${px(k)}` : 'not shown'}`);
      await xc.close();
    }
    // (and the one that had none has a key that is not gray: a press brings Unfold, and no words)
    const { ctx: xc, page: P } = await openBare({ ...contextOf(device), colorScheme: 'dark' }, 'k=o*234&print=jets');
    if (device.host === 'frame') await addLine(P);
    const press = pressWith(P, device.touch);
    await press('#tab-surface'); await rest(P);
    for (let i = 0; i < 60 && !(await up(P, '#unf-open')); i++) await P.waitForTimeout(100);
    const k = await P.evaluate(() => { const e = document.getElementById('unf-open'); return { gray: e.dataset.none === '1', kind: e.dataset.kind, why: window.orbiflow.state().unfoldWhy }; });
    await press('#unf-open');
    const on = await P.waitForFunction(() => window.orbiflow.unfold.state().open, null, { timeout: 25000 }).then(() => true, () => false), note = await P.evaluate(() => document.getElementById('key-note')?.dataset.on === '1');
    if (k.gray || k.kind !== 'unf' || k.why || !on || note) opened.push(`${device.id}: ${k.gray ? 'a gray key' : 'the key'} of ${k.kind}${k.why ? `, "${k.why}"` : ''}, Unfold ${on ? 'open' : 'shut'}${note ? ', with words beside the key' : ''}`);
    await xc.close();
  }
  ok(bad.length === 0 && said.length === 2 * pickDevices('all').length, 'the words are beside the key that was pressed, whole inside the window, and lie on no key', bad.length ? bad.slice(0, 6).join('; ') : `(${said.length} placed)`);
  ok(opened.length === 0, 'and o∗234, whose key was gray for that until Thu 24 Dec 2026, unfolds: at every screen of his its key is not gray, and a press opens it', opened.slice(0, 6).join('; '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 40);
