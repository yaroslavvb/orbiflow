import { section, errors, ok, waitFrames, open } from '../harness.mjs';

// Until Wed 30 Dec 2026 the address had the step of Zip it up alone, and a link or a reload opened the patch from the front again, at its first size (src/page-address.js, patchToken; what each hand does to the word is held in node: test/zip-address.test.js;
// his ask of Sat 26 Dec, "go through requests and keep improving the main orbiflow app").
section('a link to a patch of Zip it up that a hand has turned and brought nearer opens it as it stood, and one that is as it opens says nothing of it', async () => {
  const err0 = errors.length, size = { viewport: { width: 1280, height: 800 } };
  const up = (P) => P.waitForFunction(() => { const z = window.orbiflow.zip.state(); return z.open && z.drawn && !z.busy && !document.getElementById('zip-stage').style.opacity; }, null, { timeout: 30000 }).then(() => waitFrames(P, 3));
  const stands = (P) => P.evaluate(() => { const { q, zoom, pos } = window.orbiflow.zip.state(); return { q, zoom, pos, hash: location.hash.slice(1) }; }), word = ({ hash }) => new URLSearchParams(hash).get('patch');
  const { ctx, page: P } = await open(size, 'k=oo&tab=surface&gk=zip&zip=1.4', true, true);
  await up(P); await P.waitForTimeout(600);
  const first = await stands(P);
  ok(word(first) === null, 'as it opens the address says the step and nothing of the eye', first.hash);
  // (a hand that stands still before it lets go, so that nothing runs on; and the wheel with Option)
  const box = await P.locator('#zipc').boundingBox(), [x, y] = [box.x + 0.36 * box.width, box.y + 0.5 * box.height];
  await P.mouse.move(x, y); await P.mouse.down(); for (let i = 1; i <= 10; i++) await P.mouse.move(x + 14 * i, y - 6 * i); await P.waitForTimeout(250); await P.mouse.up();
  await P.keyboard.down('Alt'); for (let i = 0; i < 4; i++) await P.mouse.wheel(0, -60); await P.keyboard.up('Alt');
  await P.waitForFunction(() => /[#&]patch=/.test(location.hash) && !window.orbiflow.zip.state().spinning, null, { timeout: 8000 }).catch(() => null); await P.waitForTimeout(700);
  const turned = await stands(P), shot = (await P.locator('#zipc').screenshot()).toString('base64');
  ok(!!word(turned) && turned.zoom > 1.3 && Math.abs(turned.q.reduce((a, v, i) => a + v * first.q[i], 0)) < 0.98, 'turned by a drag and brought nearer by the wheel, that is in the bar once it rests', turned.hash);
  const { ctx: ctx2, page: Q } = await open(size, turned.hash, true, true);
  await up(Q); await Q.waitForTimeout(900);
  const again = await stands(Q), shot2 = (await Q.locator('#zipc').screenshot()).toString('base64');
  ok(1 - Math.abs(again.q.reduce((a, v, i) => a + v * turned.q[i], 0)) < 1e-9 && Math.abs(again.zoom / turned.zoom - 1) < 1e-3 && again.pos === turned.pos && word(again) === word(turned), 'opened anew the patch is turned the same way, as near, at the same step, and its address is the same', JSON.stringify([again.zoom, again.pos, word(again)]));
  const off = await Q.evaluate(async (two) => {
    const [a, b] = await Promise.all(two.map(async (b64) => { const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode(); const o = document.createElement('canvas'); o.width = img.width; o.height = img.height; const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0); return g.getImageData(0, 0, img.width, img.height).data; }));
    let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 40) n++; return n;
  }, [shot, shot2]);
  ok(off < 3000, 'and so is the picture', `(${off} of ${1280 * 800} px are another color)`);
  await ctx.close(); await ctx2.close();
  ok(errors.length === err0, 'no error on the page through it', errors.slice(err0, err0 + 4).join(' | '));
}, 6);
