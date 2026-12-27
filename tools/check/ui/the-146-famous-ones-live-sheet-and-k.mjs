import { section, errors, ok, open, state, rest, inked } from '../harness.mjs';

section('the 146 famous ones live: sheet & #k=...', async () => {
  const { ctx: ac, page: A } = await open({ viewport: { width: 1280, height: 860 } }, '', true, false);
  const tree = await A.evaluate(() => window.orbiflow.famous.tree());
  const live = tree.entries.filter((e) => e.live), notYet = tree.entries.filter((e) => !e.live);
  const wrong = [], hashWrong = [], before = errors.length;
  const hashPairs = [];
  const c3Painted = () => A.evaluate(() => {
    const c = document.getElementById('c3');
    // (with the scissors on it is the page's own shape that stands there, which has no balls and tubes to be counted: `named`, since Thu 24 Dec 2026)
    const p = window.orbiflow.stage && window.orbiflow.stage.pose;
    if (!c || c.width * c.height <= 100 || !p || !(p.named || (p.pieces && p.pieces.length))) return false;
    window.orbiflow.stage.render(performance.now());
    const t = document.createElement('canvas'); t.width = 48; t.height = 48;
    const g = t.getContext('2d'); g.drawImage(c, 0, 0, 48, 48);
    const d = g.getImageData(0, 0, 48, 48).data;
    let lit = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 16) lit++;
    return lit > 16;
  });
  for (const e of live) {
    // (the sheet at the bag of its kind, and its key pressed: by the page's own click, with no wait for the keys to
    // stand still. A pointer's press is tried in the section above. A bag that shows all it has, the friezes' and
    // the bad orbifolds', does not open: its groups are pressed where they stand in it.)
    await A.evaluate(([c, id]) => { window.orbiflow.famous.go(c); window.orbiflow.famous.open(); document.querySelector(`.famous-tile[data-id="${id}"], .famous-mini[data-id="${id}"]`).click(); }, [e.cat, e.id]);
    await rest(A);
    const as = await state(A);
    // (a surface with nothing on it to stream from, ∞∞ or o, has its first ink of the Jets a few frames after it is
    // up: 5 colours at the first look on a quiet machine, 2 under ten browsers. So the look is taken again, for a
    // second and a half at most)
    let c2Ink = await inked(A, 'c2');
    for (let i = 0; i < 12 && c2Ink <= 4; i++) { await A.waitForTimeout(120); c2Ink = await inked(A, 'c2'); }
    const c3Ok = await c3Painted();
    const stillOpen = await A.evaluate(() => window.orbiflow.famous.state().open);
    if (as.sig !== e.text || c2Ink <= 4 || !c3Ok || stillOpen) wrong.push(`${e.id} -> sig=${as.sig}(want ${e.text}) c2=${c2Ink} c3=${c3Ok} open=${stillOpen}`);
    const km = /^k=([^&]+)/.exec(as.address || '');
    if (km) hashPairs.push([e.id, km[1], e.text]);
    else hashWrong.push(`${e.id}:no-k(${as.address})`);
  }
  ok(tree.n === 149 && tree.live === 149 && live.length === 149 && notYet.length === 0 && wrong.length === 0 && errors.length === before, 'the 146 famous ones live (sheet): every one of the 149 has a key in the bag of its kind, and the key, pressed, opens it here (0 "not yet"), painted on 2D & 3D with zero errors', wrong.length ? `(${wrong.slice(0, 6).join('; ')})` : '(149/149)');

  const errHash0 = errors.length;
  for (const [id, tok, wantSig] of hashPairs) {
    await A.evaluate((h) => { location.hash = h; }, `k=${tok}`);
    await A.waitForFunction((w) => window.orbiflow && window.orbiflow.state && window.orbiflow.state().sig === w, wantSig, { timeout: 10000 });
    await rest(A);
    const as = await state(A);
    let c2Ink = await inked(A, 'c2');
    for (let i = 0; i < 12 && c2Ink <= 4; i++) { await A.waitForTimeout(120); c2Ink = await inked(A, 'c2'); }
    // (its shape is asked for where it is in sight. Until Thu 24 Dec 2026 it was asked with the Pattern alone on the page, and the stage, which draws nothing there, had one figure for all of them)
    await A.evaluate((h) => { location.hash = h; }, `k=${tok}&tab=surface`);
    await A.waitForFunction((w) => window.orbiflow.state().sig === w && window.orbiflow.state().main === 'surface', wantSig, { timeout: 10000 });
    await rest(A);
    const c3Ok = await c3Painted();
    if (as.sig !== wantSig || c2Ink <= 4 || !c3Ok) hashWrong.push(`${id}(#k=${tok}) -> ${as.sig} c2=${c2Ink} c3=${c3Ok}`);
  }
  ok(hashPairs.length === 149 && hashWrong.length === 0 && errors.length === errHash0, 'the 146 famous ones live (#k=...): all 149 load directly from URL hash with non-blank 2D & 3D and zero errors', hashWrong.length ? `(${hashWrong.slice(0, 6).join('; ')})` : '(149/149)');
  await ac.close();
}, 18);
