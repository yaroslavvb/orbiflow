import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, baseFor, open, rest } from '../harness.mjs';

section('the pattern of a closed tile ends as a whole disc only at the last point of Unfold (11 Dec 20:44 and 15 Dec 14:18)', async () => {
  const err0 = errors.length;
  const ipad = { ...contextOf(pickDevices('ipad-chrome')[0]), colorScheme: 'light' };
  // By the picture. The Unfold view says where a point of the pattern, whose disc has the radius 1, stands on the
  // screen (probe); of 360 places
  // on a circle a little inside the disc's, how many show the ground behind the sheet and not the sheet.
  const ringOf = async (P, frac) => {
    const pts = await P.evaluate((frac) => {
      const U = window.orbiflow.unfold, out = [];
      for (let k = 0; k < 360; k++) {
        const a = ((k + 0.5) * Math.PI) / 180, s = U.probe([frac * Math.cos(a), frac * Math.sin(a), 0]).screen;
        out.push(s && s[2] ? [s[0], s[1]] : null);
      }
      return out;
    }, frac);
    const shot = await P.locator('#unfc').screenshot();
    return P.evaluate(async ([b64, pts]) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const W = img.width, H = img.height, o = document.createElement('canvas'); o.width = W; o.height = H;
      const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, W, H).data, box = document.getElementById('unfc').getBoundingClientRect(), k = W / box.width;
      const at = (x, y) => { const i = 4 * (Math.max(0, Math.min(H - 1, Math.round(y * k))) * W + Math.max(0, Math.min(W - 1, Math.round(x * k)))); return [d[i], d[i + 1], d[i + 2]]; };
      const ground = at(6, 6), far = (c) => Math.abs(c[0] - ground[0]) + Math.abs(c[1] - ground[1]) + Math.abs(c[2] - ground[2]);
      let bare = 0, seen = 0;
      for (const p of pts) { if (!p) continue; seen++; if (far(at(p[0], p[1])) < 24) bare++; }
      return { bare, seen, ground };
    }, [shot.toString('base64'), pts]);
  };
  // (the list: his own surface, ∗642, with the print he had on it; the smallest triangles; cone points alone; a
  // cone point with mirrors; six corners. And two whose pattern has an end of its own, which have no such step)
  const rows = [], said = [];
  // How many of the 360 places must still show the ground a thousandth before the end. Since Fri 18 Dec 2026 the edges
  // between the copies go out to the rim with them (his note of 13:32 on 732: "I want the edges between tiles to extend
  // all the way to infinity"; tiling.js, OUTLINE_FAINT), and their lines lie over part of the ring that the last step
  // fills. Of 360 places, before the end: ∗642 147 and now 68, ∗237 152 and 37, 2223 209 and 112, 2∗32 145 and 74, 222222
  // 209 and 193 (the floor was 60). After the end none, as before: that is what the check is for.
  const BARE_BEFORE = 20;
  // (sv=figure: the pillows open in the print they wear since his note of Tue 22 Dec 2026, 12:28, and end in another way:
  // holes-and-pillows-open-in-their-print.mjs; this is the plain sheet)
  const { ctx: xc, page: P } = await open(ipad, 'k=*642&tab=surface&coat=plane&print=jets&marks=0', true, true);
  for (const [sig, extra] of [['*642', '&print=jets&marks=0'], ['*642', '&print=pebbles&marks=0'], ['*237', ''], ['2223', '&sv=figure'], ['2*32', ''], ['222222', '&sv=figure']]) {
    await P.goto(baseFor() + '#k=' + encodeURIComponent(sig) + '&tab=surface&coat=plane&theme=light' + extra); await P.reload();
    await P.waitForFunction(() => window.orbiflow && window.orbiflow.state && window.orbiflow.state().sig, null, { timeout: 30000 }).catch(() => null);
    await rest(P); await P.evaluate(() => window.orbiflow.theme('light'));
    await P.evaluate(() => window.orbiflow.unfold.open(0));
    await P.waitForFunction(() => window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().drawn, null, { timeout: 60000 }).catch(() => null);
    // One thousandth short, the final layer is still moving. A tap right at the end must work
    // even when the nearby thumb is inside the rail's grab zone.
    await P.evaluate(() => window.orbiflow.unfold.to(0.999)); await waitFrames(P, 6);
    const before = await ringOf(P, 0.992), w0 = await P.evaluate(() => window.orbiflow.unfold.state());
    const box = await P.locator('#unf-scrub').boundingBox();
    await P.mouse.click(box.x + box.width - 2, box.y + box.height / 2); await waitFrames(P, 6);
    const after = await ringOf(P, 0.992), w1 = await P.evaluate(() => window.orbiflow.unfold.state());
    said.push(`${sig}${extra} ${before.bare}, ${after.bare} of ${after.seen}`);
    if (!(before.seen >= 340 && after.seen >= 340 && before.bare >= BARE_BEFORE && after.bare === 0 && w0.shown === w0.copies && w1.shown === w1.copies && w1.j === 1 && w1.stop === 'pattern' && w0.words === `layer ${w0.layers} of ${w0.layers}`)) {
      rows.push(`${sig}${extra}: of ${after.seen} places at 0.992 of the radius ${before.bare} showed the ground just before Pattern ("${w0.words}") and ${after.bare} after tapping the end (j=${w1.j}, ${w1.shown} of ${w1.copies} copies)`);
    }
  }
  ok(rows.length === 0 && said.length === 6, 'the last layer is still unfolding at 99.9%. Tapping the end fills the disc on ∗642 with Jets and Pebbles, ∗237, 2223, 2∗32 and 222222',
    rows.length ? rows.join('; ') : `(places of 360 that showed the ground, before and after: ${said.join('; ')})`);
  // closed-core cusped hyperbolic tiles (24∞ and peers) fill the disc completely round at the endpoint too (n-1214-221333)
  const cuspRows = [], cuspSaid = [];
  for (const sig of ['24i', '23i', '33i', '*23i', '222i', 'iii']) {
    await P.goto(baseFor() + '#k=' + encodeURIComponent(sig) + '&tab=surface&coat=plane&theme=light&marks=0'); await P.reload();
    await P.waitForFunction(() => window.orbiflow && window.orbiflow.state && window.orbiflow.state().sig, null, { timeout: 30000 }).catch(() => null);
    await rest(P); await P.evaluate(() => window.orbiflow.theme('light'));
    await P.evaluate(() => window.orbiflow.unfold.open(0));
    await P.waitForFunction(() => window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().drawn, null, { timeout: 60000 }).catch(() => null);
    await P.evaluate(() => window.orbiflow.unfold.to(0.999)); await waitFrames(P, 6);
    const before = await ringOf(P, 0.992);
    const box = await P.locator('#unf-scrub').boundingBox();
    await P.mouse.click(box.x + box.width - 2, box.y + box.height / 2); await waitFrames(P, 6);
    const after = await ringOf(P, 0.992), w1 = await P.evaluate(() => window.orbiflow.unfold.state());
    cuspSaid.push(`${sig} ${before.bare}, ${after.bare} of ${after.seen}`);
    if (!(before.seen >= 340 && after.seen >= 340 && before.bare >= 30 && after.bare === 0 && w1.j === 1 && w1.stop === 'pattern')) {
      cuspRows.push(`${sig}: of ${after.seen} places at 0.992 of the radius ${before.bare} showed the ground at 0.999 and ${after.bare} at the end (j=${w1.j}, stop=${w1.stop})`);
    }
  }
  ok(cuspRows.length === 0 && cuspSaid.length === 6, 'closed-core cusped hyperbolic unfoldings (24∞, 23∞, 33∞, ∗23∞, 222∞, ∞∞∞) fill the rim completely round at the endpoint',
    cuspRows.length ? cuspRows.join('; ') : `(places of 360 that showed the ground, before and after: ${cuspSaid.join('; ')})`);
  // a tile with handles, and one that reaches the rim: their patterns end as they did (no such step, no such words)
  const none = [];
  for (const sig of ['oo', '23i']) {
    await P.goto(baseFor() + '#k=' + sig + '&tab=surface&coat=plane&theme=light'); await P.reload();
    await P.waitForFunction(() => window.orbiflow && window.orbiflow.state && window.orbiflow.state().sig, null, { timeout: 30000 }).catch(() => null);
    await rest(P); await P.evaluate(() => window.orbiflow.theme('light'));
    await P.evaluate(() => window.orbiflow.unfold.open(0));
    await P.waitForFunction(() => window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().drawn, null, { timeout: 60000 }).catch(() => null);
    const heard = [];
    for (let k = 0; k <= 12; k++) { await P.evaluate((j) => window.orbiflow.unfold.to(j), 0.9 + (0.1 * k) / 12); await waitFrames(P, 2); heard.push(await P.evaluate(() => window.orbiflow.unfold.state().words)); }
    if (heard.some((w) => /rim/i.test(w))) none.push(`${sig}: "${heard.find((w) => /rim/i.test(w))}"`);
  }
  ok(none.length === 0, 'a tile with handles (oo) and one that reaches the rim (23∞) have no such step: their patterns end as they did', none.join('; '));
  await xc.close();
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 5);
