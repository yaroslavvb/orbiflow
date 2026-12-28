import { pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok } from '../harness.mjs';
import { steppedAt } from '../helpers/stepped-at.mjs';

// His note of Sun 27 Dec 2026, 11:49, spoken on the laptop at 3333, half unfolded: "I think when I switch to unfold, it should use the quotient view by default. Unless I've, specifically... Yeah, I think it should always just default to
// the quotient view. But I have an option to change the layer later". Four minutes before he had the Jets of the same surface up, and it was the Jets that unfolded.
// The class: whatever stands on the figure as he presses the key (the prints of the list, and Plain), at his screens. test/unfold-in-the-quotient.test.js has every print and every surface of the catalogue, by the page's own word; here is what the
// eye sees of it, one picture after another, on a clock of its own (a sixtieth of a second to a frame, however slow the machine is).
//   1. The press. Each picture of the stage is what stood there, gone over into the Quotient by a share that only grows: p = A + s (Q - A), and next to nothing else, so none is empty and none has a third print. It is all the Quotient before anything moves.
//   2. Shut, the first picture has the print of before on it again, as it was: a flow has its ink, and goes on from there.
//   3. What he takes from the list meanwhile is what he sees, and stays; the next time that he goes there it is the Quotient again.
//   4. Loaded again it is as it was, and gives back what waited; a link opens in the print that it names, and nothing waits under it.

/** In the page: the stage's pictures in small, 132 px across, as they are drawn (a canvas of WebGL can be read in the turn that drew it, and no later). */
const watch = () => {
  const { stage, unfold, fidelity, state } = window.orbiflow, S = window.__step, c3 = document.getElementById('c3'), t = document.createElement('canvas');
  t.width = 132; t.height = Math.round((132 * c3.height) / c3.width);
  const g = t.getContext('2d', { willReadFrequently: true });
  let films = false, last = null;
  const read = () => { g.fillStyle = '#141418'; g.fillRect(0, 0, t.width, t.height); g.drawImage(c3, 0, 0, t.width, t.height); return g.getImageData(0, 0, t.width, t.height).data; };
  for (const k of ['render', 'tick']) { const was = stage[k]; stage[k] = (...a) => { const n = stage.blurInfo().draws, r = was(...a); if (films && stage.blurInfo().draws !== n) last = read(); return r; }; }
  /** So many frames, `first` before the first of them: of each the picture, if the stage drew one, and what the page says then. */
  const film = async (n, first = null) => {
    const all = [];
    films = true;
    for (let i = 0; i < n; i++) { last = null; await S.frame(i ? null : first); const u = unfold.state(); all.push({ px: last, j: u.open ? u.j : -1, worn: state().surfacePrint, pops: fidelity.get().events.length }); }
    films = false;
    return all;
  };
  const still = async () => { stage.request(); return (await film(3)).findLast((f) => f.px).px; };
  /** A picture as so much (s) of the way from A to Q, and what is left of it then, of 255. */
  const fit = (p, A, Q) => {
    let dd = 0, dp = 0, left = 0, n = 0;
    for (let i = 0; i < p.length; i++) if (i % 4 < 3) { const d = Q[i] - A[i]; dd += d * d; dp += d * (p[i] - A[i]); n++; }
    const s = dd ? dp / dd : 0;
    for (let i = 0; i < p.length; i++) if (i % 4 < 3) left += (p[i] - A[i] - s * (Q[i] - A[i])) ** 2;
    return { s, left: Math.sqrt(left / n) };
  };
  const rest = async (n) => { for (let i = 0, still = 0; i < 900 && still < n; i++) { await S.frame(); const s = state(); still = s.moving || s.settling ? 0 : still + 1; } };
  window.__watch = { film, still, fit, rest, key: () => document.getElementById('unf-open').click() };
};
const openAt = async (device, hash) => {
  const { ctx, page: P } = await steppedAt(device, `${hash}&tab=surface`, '', false);
  await P.evaluate(watch); await P.evaluate(() => window.__watch.rest(30));
  return { ctx, P };
};
const said = (P) => P.evaluate(() => { const s = window.orbiflow.state(), u = window.orbiflow.unfold.state(), q = new URLSearchParams(s.address.replace(/^#/, '')); return { worn: s.surfacePrint, print: s.print, open: !!u.open, j: u.open ? u.j : -1, address: s.address.replace(/^#/, ''), says: q.get('print'), tc: q.get('tc') }; });
const frames = (P, n) => P.evaluate((n) => window.__step.frames(n).then(() => 0), n), key = async (P, n) => { await P.evaluate(() => window.__watch.key()); await frames(P, n); }, to = async (P, j) => { await P.evaluate((j) => window.orbiflow.unfold.to(j), j); await frames(P, 12); };
const KINDS = ['jets', 'clocks', 'weave', 'plane'], NAMES = { plane: 'Plain' };

section('his note of Sun 27 Dec 2026, 11:49 ("when I switch to unfold, it should use the quotient view by default ... I think it should always just default to the quotient view. But I have an option to change the layer later"): whatever print is up, the key opens the surface in the Quotient, which comes over it evenly and is all there before anything moves; and shut, the print of before is back', async () => {
  const err0 = errors.length;
  // ---- the press and the way back, picture by picture, at his screens. The Jets first: the page has never drawn the Quotient then
  for (const device of pickDevices('laptop,ipad-chrome,pixel-10')) {
    const { ctx, P } = await openAt(device, 'k=3333&print=jets');
    const seen = await P.evaluate(async (kinds) => {
      const W = window.__watch, films = [];
      for (const kind of kinds) {
        if (window.orbiflow.state().surfacePrint !== kind) window.orbiflow.setPrint(kind);
        await W.rest(60);
        const A = await W.still(), was = window.orbiflow.state().address;
        const opens = await W.film(44, W.key), listed = document.getElementById('print-pick').checkVisibility({ visibilityProperty: true }), folds = await W.film(26, W.key);
        films.push({ kind, A, opens, folds, listed, back: window.orbiflow.state().address === was });
      }
      window.orbiflow.setPrint('quotient'); await W.rest(60);
      const Q = await W.still();
      return films.map(({ kind, A, opens, folds, listed, back }) => {
        // (in the frame of the key that shuts it what lay open is drawn once more, for the picture of it that fades over the closed figure: unfoldview.js, giveBack. The last one drawn in that frame is the closed figure's own)
        const pictures = opens.map((f) => f.px && { j: f.j, worn: f.worn, ...W.fit(f.px, A, Q) }).filter(Boolean), closed = pictures.filter((p) => p.j === 0), at = folds.findIndex((f) => f.px);
        return {
          kind, back, listed, shares: closed.map((p) => +p.s.toFixed(3)), left: Math.max(...closed.map((p) => p.left)), others: pictures.filter((p) => p.worn !== 'quotient').length, sets: opens.findIndex((f) => f.j > 0),
          moves: pictures.filter((p) => p.j > 0).map((p) => +p.s.toFixed(3)).slice(0, 3), pops: folds.at(-1).pops, fold: at >= 0 ? { ...W.fit(folds[at].px, A, Q), at, worn: folds[at].worn } : null,
        };
      });
    }, KINDS);
    const bad = [], shut = [];
    for (const f of seen) {
      const steps = f.shares.map((s, i) => s - (f.shares[i - 1] ?? 0)), name = NAMES[f.kind] ?? f.kind;
      if (!(f.shares.length > 12 && f.shares[0] < 0.1 && Math.min(...steps) > -0.02 && Math.max(...steps) < 0.15 && f.shares.at(-1) > 0.985 && f.moves.every((s) => s > 0.985) && f.moves.length && f.left < 2 && !f.others && f.listed && f.pops === 0)) bad.push(`${name}: ${JSON.stringify(f)}`);
      // (the Clocks' hands have gone on by the time meanwhile; the Jets have stood still)
      if (!(f.back && f.fold?.worn === f.kind && Math.abs(f.fold.s) < 0.06 && f.fold.left < (f.kind === 'clocks' ? 12 : 4) && f.fold.at < 4)) shut.push(`${name}: ${JSON.stringify(f.fold)}, ${f.back ? 'the same address' : 'another address'}`);
    }
    ok(bad.length === 0, `${device.name}: Unfold pressed on 3333 in the Jets, the Clocks, the Weave and Plain: picture by picture the Quotient comes over what stood there, by more of it in each and with nothing else in any; it is whole before the surface opens, and the list of prints is there`,
      bad.length ? bad.join(' | ').slice(0, 900) : `(${seen.map((f) => `${NAMES[f.kind] ?? f.kind}: ${f.shares.length} pictures from ${f.shares[0]} to ${f.shares.at(-1)}, at most ${f.left.toFixed(1)} of 255 of anything else, it sets out in frame ${f.sets}`).join('; ')})`);
    ok(shut.length === 0, `${device.name}: shut again, the first picture has the print of before on it, as it was, and the address says so`, shut.length ? shut.join(' | ') : `(${seen.map((f) => `${NAMES[f.kind] ?? f.kind}: ${f.fold.left.toFixed(1)} of 255 from before`).join('; ')})`);
    await ctx.close();
  }

  // ---- a print that he takes from the list while it is open
  {
    const { ctx, P } = await openAt(pickDevices('laptop')[0], 'k=3333&print=jets');
    await key(P, 40); await to(P, 0.4);
    const opened = await said(P), before = await P.evaluate(async () => { const W = window.__watch; return (W.kept = await W.still()) && 1; });
    await P.evaluate(() => { document.getElementById('print-pick').click(); }); await frames(P, 4);
    const listed = await P.evaluate(() => { const line = document.querySelector('#print-menu [data-print="clocks"]'), had = line.checkVisibility(); line.click(); return had; }); await frames(P, 50);
    const taken = await said(P), apart = await P.evaluate(async () => { const W = window.__watch, p = await W.still(); let sum = 0; for (let i = 0; i < p.length; i++) sum += Math.abs(p[i] - W.kept[i]); return sum / p.length; });
    await to(P, 1); await frames(P, 30);
    const end = await said(P);
    await key(P, 40); const shut = await said(P);
    await key(P, 4); const again = await said(P);
    ok(before && listed && opened.worn === 'quotient' && [taken, end, shut].every((s) => s.worn === 'clocks' && s.print === 'clocks' && s.says === 'clocks') && end.j === 1 && !shut.open && apart > 4 && again.open && again.worn === 'quotient',
      'the Clocks taken from the list half way: he sees them, to the pattern, and on the figure once it is shut; and the next time that he goes to Unfold it is the Quotient again', `(${[opened, taken, end, shut, again].map((s) => s.worn).join(', ')}; ${apart.toFixed(1)} of 255 between the two)`);
    await ctx.close();
  }

  // ---- the page loaded again, and a link
  {
    const { ctx, P } = await openAt(pickDevices('laptop')[0], 'k=3333&print=jets&tc=c2.1.0.0');
    const was = await said(P);
    await key(P, 40); await to(P, 0.4); await frames(P, 40);
    const open = await said(P);
    await P.reload({ waitUntil: 'load' }); await P.evaluate(watch); await P.evaluate(() => window.__watch.rest(30));
    const again = await said(P);
    await key(P, 40); const shut = await said(P);
    ok(was.tc && open.worn === 'quotient' && open.says === 'quotient' && !open.tc && again.open && again.worn === 'quotient' && again.address === open.address && !shut.open && shut.worn === 'jets' && shut.address === was.address,
      'loaded again while it is open the page stands as it stood, in the Quotient; and shut, it has the Jets again, with the colors that time had there', `(${[was, open, again, shut].map((s) => `${s.worn}${s.tc ? `, ${s.tc}` : ''}`).join('; ')})`);
    await ctx.close();
    const links = [];
    for (const print of ['jets', 'quotient']) {
      const { ctx: other, P: L } = await openAt(pickDevices('laptop')[0], `k=3333&print=${print}&unf=0.4`), there = await said(L);
      await key(L, 40); const left = await said(L);
      links.push([print, there, left]);
      await other.close();
    }
    ok(links.every(([print, there, left]) => there.open && there.worn === print && !left.open && left.worn === print), 'a link to a place on the way opens in the print that it names, and that one is on the figure once it is shut', `(${links.map(([print, there, left]) => `${print}: ${there.worn}, ${left.worn}`).join('; ')})`);
  }
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 70);
