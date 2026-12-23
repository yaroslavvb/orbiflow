import { section, errors, ok, waitFrames, baseFor, open } from '../harness.mjs';
import { gvCorner, gvNoUnfold } from '../helpers/gv-corner.mjs';

section('his words of Fri 11 Dec 2026 ("add the Unfolding animation to surfaces with infinities like 23i"): a surface with a cusp, or with a mirror\'s corner at infinity, goes from its own figure to its pattern, its needle to the rim of the disc', async () => {
  let { ctx: xc, page: P } = await open({ viewport: { width: 900, height: 700 } }, 'k=23i&tab=surface&coat=plane', true, true);
  const err0 = errors.length;
  const us = () => P.evaluate(() => window.orbiflow.unfold.state());
  // [the signature, its key, how the first leg goes, has it a cusp (a motion round it) or only a mirror's corner at infinity]
  const CASES = [['23i', 'h:2.3.i', 'morph', true], ['iii', 'h:i.i.i', 'morph', true], ['2ii', 'h:2.i.i', 'morph', true], ['222i', 'h:2.2.2.i', 'morph', true],
    ['*23i', 'h:*2.3.i', 'plate', false], ['*iii', 'h:*i.i.i', 'plate', false], ['22*i', 'h:2.2*i', 'necks', false], ['i*2', 'h:i*2', 'cone-plate', true]];
  const bad = [], kinds = [], jumps = [], loose = [], lit = [], sides = [], notes = [], words = [], said = [];
  let worstJump = 0;
  // (the picture of the box above the strip of keys, 240 px wide: the share of it that is the sheet, and of the sheet
  // how much is teal, the paper's other side. By a picture of the box: a canvas of WebGL cannot be read once shown.)
  const seen = async () => {
    const shot = (await P.locator('#stage3').screenshot()).toString('base64');
    return P.evaluate(async (b64) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const box = document.getElementById('stage3').getBoundingClientRect(), foot = (document.getElementById('unf-nav').getBoundingClientRect().top - box.top) / box.height;
      const W = 240, H0 = Math.round((240 * img.height) / img.width), o = document.createElement('canvas'); o.width = W; o.height = H0;
      const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, W, H0);
      const y0 = 22, H = Math.max(8, Math.floor(H0 * foot) - 3 - y0), d = g.getImageData(0, y0, W, H).data, g0 = [d[0], d[1], d[2]];
      let n = 0, teal = 0, sand = 0;
      for (let i = 0; i < d.length; i += 4) if (Math.max(Math.abs(d[i] - g0[0]), Math.abs(d[i + 1] - g0[1]), Math.abs(d[i + 2] - g0[2])) > 34) { n++; if (d[i + 1] > d[i] + 14 && d[i + 2] > d[i] + 6) teal++; else if (d[i] > d[i + 2] + 14) sand++; }
      return { sheet: n / (W * H), teal: n ? teal / n : 0, sand: n ? sand / n : 0 };
    }, shot);
  };
  for (const [sig, key, want, cusp] of CASES) {
    await P.goto(baseFor() + '#k=' + encodeURIComponent(sig) + '&tab=surface&coat=plane&unf=1'); await P.reload();
    const up = await P.waitForFunction(() => window.orbiflow && window.orbiflow.unfold && window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().drawn, null, { timeout: 40000 }).then(() => true, () => false);
    if (!up) { bad.push(`${sig}: the view did not open`); continue; }
    await waitFrames(P, 2);
    const a = await us(), corner = await gvCorner(P), pic = await seen();
    if (!(pic.sheet > 0.2)) lit.push(`${sig}: ${Math.round(100 * pic.sheet)} in a hundred of the box is the sheet`);
    // (a surface with no mirror: every copy lies with the paper's printed side up, sand; a kaleidoscope's copies are sand and teal by turns)
    if (want === 'morph' ? !(pic.teal < 0.03 && pic.sand > 0.8) : want === 'plate' ? !(pic.teal > 0.15 && pic.sand > 0.15) : false) sides.push(`${sig}: ${(100 * pic.teal).toFixed(1)} % teal, ${(100 * pic.sand).toFixed(1)} % sand`);
    const r = await P.evaluate(() => {
      const U = window.orbiflow.unfold, el = (id) => document.getElementById(id);
      const held = (u) => { const c = window.orbiflow.stage.camera(); return !!c && !!u.frame && Math.hypot(c.target[0] - u.frame.c[0], c.target[1] - u.frame.c[1], c.target[2] - u.frame.c[2]) < 1e-6 * u.frame.r && Math.abs(c.radius - u.frame.r) < 1e-6 * u.frame.r; };
      const at = (j) => { U.to(j); const u = U.state(); return { j: u.j, w: u.w, t: u.t, tile: u.tile, page: u.page, guest: u.guest, r: u.frame.r, c: u.frame.c, bad: u.nonFinite, held: held(u), stop: u.stop, shown: u.shown, words: u.words }; };
      const b = at(0), u0 = U.state(), sameHome = Math.hypot(b.c[0] - u0.home.c[0], b.c[1] - u0.home.c[1], b.c[2] - u0.home.c[2]) < 1e-9 * u0.home.r && Math.abs(b.r - u0.home.r) < 1e-9 * u0.home.r;
      const e = 1e-4, A = u0.a, cuts = [[0, e], [A * u0.lam - e, A * u0.lam + e], [A - e, A + e], [1 - e, 1]];
      let jump = 0;
      for (const [x, y] of cuts) { const p = at(Math.max(0, x)), q = at(Math.min(1, y)); jump = Math.max(jump, Math.abs(Math.log(q.r / p.r)), Math.hypot(q.c[0] - p.c[0], q.c[1] - p.c[1], q.c[2] - p.c[2]) / p.r); }
      let back = 0, step = 0, prev = at(A);
      const told = new Set();
      for (let i = 1; i <= 100; i++) { const f = at(A + ((1 - A) * i) / 100); back = Math.max(back, (prev.r - f.r) / prev.r); step = Math.max(step, Math.abs(Math.log(f.r / prev.r))); prev = f; if (f.words) told.add(f.words); }
      const m = at(0.3), tile = at(A), mid = at(0.75), end = at(1);
      const note = [...document.querySelectorAll('#unf-pop p')].filter((p) => getComputedStyle(p).display !== 'none').map((p) => p.textContent.trim());
      return { b, sameHome, jump, back, step, m, tile, mid, end, a: A, lam: u0.lam, lead: u0.lead, geo: el('unfview').dataset.geo, far: el('unfview').dataset.far, fold: el('unfview').dataset.fold, note, told: [...told], ticks: u0.ticks.filter((t) => t.main).map((t) => t.label).join(' | '), marks: u0.marks.map((k) => k.order) };
    });
    const kal = want === 'plate';
    const okA = a.id === key && corner.key === key && !!corner.unf && corner.unf.hit && a.stop === 'pattern' && a.shown === a.copies && a.copies >= 60 && a.nonFinite === 0 && a.print === 'shapes' && !!a.stats && a.stats.triangles > 0 && a.page === 0 && a.guest === 1;
    const okB = r.b.j === 0 && r.b.bad === 0 && (kal ? r.b.page === 0 && r.b.guest === 1 && r.b.stop === 'tile' : r.b.page === 1 && r.b.guest === 0 && r.b.stop === 'surface') && r.sameHome;
    const okM = r.m.bad === 0 && (kal ? r.m.w === 1 && r.m.t === 0 && r.m.tile > 0 : r.m.w === 1 && r.m.t > 0 && r.m.t < 1) && r.tile.stop === 'tile' && r.tile.bad === 0 && r.mid.shown > 1 && r.mid.shown < a.copies && r.end.stop === 'pattern' && r.end.bad === 0 && r.end.shown === a.copies;
    if (!(okA && okB && okM)) bad.push(`${sig}${okA ? '' : ` (at the pattern: key ${corner.key}, ${a.shown} of ${a.copies} copies, print ${a.print}, ${a.nonFinite} bad)`}${okB ? '' : ' (on its figure)'}${okM ? '' : ' (between)'}`);
    if (!(r.lead === want && (kal ? r.a === 0 && r.lam === 0 && r.ticks === 'tile = surface | pattern' : Math.abs(r.a - 0.5) < 1e-9 && r.ticks === 'surface | tile | pattern') && r.geo === 'h' && r.far === '1' && r.fold === (kal ? 'disc' : 'hinge') && r.marks.every((o) => Number.isFinite(o)))) kinds.push(`${sig}: ${r.lead}, the tile at ${r.a}, lam ${r.lam}, ${r.ticks}, ${r.geo}/${r.fold}, far ${r.far}, marks ${r.marks.join(' ')}`);
    worstJump = Math.max(worstJump, r.jump);
    if (!(r.jump < 2e-3 && r.back < 1e-9 && r.step < 0.12)) jumps.push(`${sig} ${(100 * r.jump).toFixed(2)} % at a seam of the journey, ${(100 * r.back).toExponential(1)} % back, ${(100 * r.step).toFixed(1)} % at a step`);
    if (!(r.b.held && r.m.held && r.tile.held && r.mid.held && r.end.held)) loose.push(sig);
    if (!(r.note.length === 3 && /hyperbolic/.test(r.note[0]) && r.note.some((t) => /^∞ is no point of the sheet/.test(t) && /needle/.test(t)))) notes.push(`${sig}: ${r.note.length} paragraphs, "${(r.note[2] || '').slice(0, 50)}"`);
    if (r.told.some((t) => /cusp ∞/.test(t)) !== cusp) words.push(`${sig}: ${r.told.join(' / ')}`);
    said.push(`${sig} ${a.copies}`);
  }
  ok(bad.length === 0, 'each of eight surfaces with a point at infinity (four pillows with cusps, two kaleidoscopes with a corner at infinity, two with a mirror round) has the Unfold key and unfolds in the box: the page\'s own figure in its own frame, the sheet, the tile, the pattern with every copy, with no bad point on the way', `(${bad.length ? 'not: ' + bad.join('; ') : 'copies: ' + said.join(', ')})`);
  ok(kinds.length === 0, 'every one has three places, surface — tile — pattern; the four balls with a horn become their pillow by a motion, the two plates their tile, the ball with a crown (22∗∞) and the plate with a cusp (∞∗2) their sheet by motions of theirs (his note of Fri 11 Dec 2026, 20:54; they faded in until then); and a point at infinity has no mark, as on the page', kinds.join('; '));
  ok(jumps.length === 0, 'the frame does not jump where one part of the journey gives way to the next, and over the pattern the eye backs away without ever coming nearer', jumps.length ? `(${jumps.join('; ')})` : `(${(100 * worstJump).toFixed(3)} % of the frame at the worst seam)`);
  ok(loose.length === 0, 'and the Surface\'s camera holds the frame the view asks for, at once, at every place', loose.join(' '));
  ok(lit.length === 0, 'at the pattern a fifth of the picture\'s box or more is the sheet', lit.join('; '));
  ok(sides.length === 0, 'a pillow\'s pattern shows the paper\'s printed side alone (no speck of its other side where a copy is a sliver bent along the rim), and a kaleidoscope\'s both by turns', sides.join('; '));
  ok(words.length === 0, 'where the first copies are made, the words name the motion round a cusp ("slides round the cusp ∞") on a surface that has one, and on no other', words.join('; '));
  ok(notes.length === 0, 'the question mark\'s note has a fourth paragraph on such a surface: a point at infinity is not a point of the sheet, which runs toward it as a needle', notes.join('; '));

  // -- the class, from the page's own list (DESIGN_PRINCIPLES.md, 1): every entry of the catalogue with a point at
  // infinity. Every hyperbolic entry and every frieze (whose points at infinity are the ends it runs on to) has the key
  // and unfolds to its whole pattern with no bad point (one with a funnel: inside its waists; handles with cusps
  // unfold via unfold-handle.js since n-1214-131309).
  const cat = await P.evaluate(() => window.orbiflow.famous.tree().entries.map((e) => e.ascii).filter((a) => typeof a === 'string' && a.includes('i')));
  const swept = [], off = [], wrong = [];
  for (const sig of [...new Set(cat)]) {
    await P.goto(baseFor() + '#k=' + encodeURIComponent(sig) + '&tab=surface&coat=plane&unf=1'); await P.reload();
    await P.waitForFunction(() => window.orbiflow && window.orbiflow.state && !window.orbiflow.state().moving, null, { timeout: 30000 }).catch(() => null);
    const st = await P.evaluate(() => ({ kind: window.orbiflow.state().kind, key: window.orbiflow.state().unfold }));
    const frieze = st.kind === 'E', due = frieze || st.kind === 'H';
    if (!due) { if (st.key) wrong.push(`${sig}: a key (${st.key}) where none was built`); else off.push(sig); continue; }
    if (!st.key) { wrong.push(`${sig}: no key`); continue; }
    const up = await P.waitForFunction(() => window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().drawn, null, { timeout: 40000 }).then(() => true, () => false);
    const u = up ? await us() : null;
    if (!u || !(u.id === st.key && u.stop === 'pattern' && u.copies >= (frieze ? 3 : 40) && u.shown === u.copies && u.nonFinite === 0)) wrong.push(`${sig}: ${u ? `${u.shown} of ${u.copies} copies at ${u.stop}, ${u.nonFinite} bad` : 'the view did not open'}`);
    else swept.push(`${sig} ${u.copies}`);
  }
  ok(wrong.length === 0 && swept.length >= 22, 'every entry of the catalogue with a point at infinity, taken from the page\'s own list: each hyperbolic one unfolds to its whole pattern with no bad point (one with a funnel: inside its waists), and each frieze to its row; the others have no key',
    `(${wrong.length ? 'not: ' + wrong.join('; ') : `${swept.length} unfold: ${swept.join(', ')}; no key: ${off.join(' ')}`})`);

  // -- the key itself on 23∞: pressed, the pillow unfolds by itself to its tile; once more, to its pattern; Escape shuts the view
  await P.goto(baseFor() + '#k=23i&tab=surface&coat=plane'); await P.reload();
  await P.waitForFunction(() => window.orbiflow && window.orbiflow.state && !window.orbiflow.state().moving, null, { timeout: 30000 }); await waitFrames(P, 2);
  const c0 = await gvCorner(P);
  await P.click('#unf-open');
  const toTile = await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && !u.playing && !u.holding && u.stop === 'tile'; }, null, { timeout: 30000 }).then(() => true, () => false);
  const t1 = await us();
  await P.click('#unf-next');
  const toPattern = await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && !u.playing && u.stop === 'pattern'; }, null, { timeout: 40000 }).then(() => true, () => false);
  const t2 = await us(), addr = await P.evaluate(() => window.orbiflow.state().address);
  await P.keyboard.press('Escape'); await waitFrames(P, 3);
  const t3 = await us();
  ok(c0.key === 'h:2.3.i' && !!c0.unf && c0.unf.hit && c0.shut && toTile && t1.plays >= 1 && t1.nonFinite === 0 && toPattern && t2.shown === t2.copies && /(^|&)unf=1(&|$)/.test(addr) && !t3.open,
    'on 23∞ the key is in the Surface\'s corner; pressed, the pillow unfolds by itself to its flat tile, whose needle runs to the rim; the key on once more, and its copies make the pattern, and the address says so; Escape shuts the view',
    `(key ${c0.key}; to the tile: ${toTile}, in ${t1.plays} play${t1.plays === 1 ? '' : 's'}; to the pattern: ${toPattern}, ${t2.shown} of ${t2.copies} copies; ${addr}; open after Escape: ${t3.open})`);
  // -- a compact surface's note has no word of infinity; a handle or a funnel beside the cusp has no key
  await P.goto(baseFor() + '#k=237&tab=surface&coat=plane&unf=0.5'); await P.reload();
  await P.waitForFunction(() => window.orbiflow && window.orbiflow.unfold && window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().drawn, null, { timeout: 20000 }).catch(() => null);
  const plain = await P.evaluate(() => ({ far: document.getElementById('unfview').dataset.far, note: [...document.querySelectorAll('#unf-pop p')].filter((p) => getComputedStyle(p).display !== 'none').map((p) => p.textContent.trim()) }));
  const none = [];
  { const WANT_GONE = new Set();
  for (const sig of ['o*23i', 'o**23i']) {
    await P.goto(baseFor() + '#k=' + encodeURIComponent(sig) + '&tab=surface&coat=plane&unf=0.5'); await P.reload();
    await P.waitForFunction(() => window.orbiflow && window.orbiflow.state && !window.orbiflow.state().moving, null, { timeout: 30000 }); await waitFrames(P, 2);
    const q = await gvCorner(P);
    // (his note of Fri 11 Dec 2026, 20:38, on •: "clicking the folding button says no symmetry to unfold. In such cases, you can just hide the folding button": a surface that can never be unfolded has no key; one whose unfolding is not made yet has it gray)
    const why = await P.evaluate(() => window.orbiflow.state().unfoldWhy), gone = /^(No symmetry to unfold|All funnel: no tile to unfold|No pattern to unfold into)$/.test(why);
    if (!why || gone !== WANT_GONE.has(sig) || !gvNoUnfold(q, why, gone) || q.key !== null || !q.shut || (await us()).open) none.push(`${sig} ("${why}", the key ${q.unf ? (q.kind === 'zip' ? 'the zipper' : 'there') : 'gone'})`);
  } }
  ok(plain.far !== '1' && plain.note.length === 2 && !plain.note.some((t) => /∞|infinity/.test(t)) && none.length === 0,
    'the note of 237 is its own, two lines and no word of infinity; and a surface with asymmetric mirror corners beside a cusp (o∗23∞, o∗∗23∞) has no unfolding yet: Unfold is gray there and says so (the last key of the zipper\'s strip, where the one key brings Zip it up)', `(237: far ${plain.far}, ${plain.note.length} paragraphs; not so: ${none.join(' ') || 'none'})`);
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
  await xc.close();
}, 18);
