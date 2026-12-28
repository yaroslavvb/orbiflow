import { section, ok, waitFrames, settled, open, snap, diff, viewQ, near3 } from '../harness.mjs';
import { turnBy } from '../helpers/turn-by.mjs';

section('his notes of Wed 2 Dec 2026', async () => {
  const { page: J } = await open({ viewport: { width: 1280, height: 860 } }, 'k=22*i', true);
  await J.evaluate(() => window.orbiflow.perf.tier(0));      // (the level held, for on a slow card it goes down between two pictures that are compared)
  await settled(J);
  const jb = await J.locator('#c2').boundingBox();
  await J.mouse.move(jb.x + jb.width / 2, jb.y + jb.height / 2);
  // (while the pane's programs are still being made the older painter draws, and 4.5 % of its pixels are others: on a busy machine the first of the two pictures was its, clean main's too)
  await J.waitForFunction(() => !window.orbiflow.shaders().active, null, { timeout: 30000 }).catch(() => null);
  await settled(J);
  await snap(J, 'j0');
  const bands = () => J.evaluate(() => { window.orbiflow.shot(); const rims = (window.orbiflow.scene().rims || []).filter((r) => r.p[2] < Math.cosh(2)), places = []; for (const r of rims) { let g = places.find((q) => Math.abs(q.p[0] - r.p[0]) + Math.abs(q.p[1] - r.p[1]) + Math.abs(q.p[2] - r.p[2]) < 1e-6); if (!g) places.push(g = { p: r.p, n: 0 }); g.n++; } return { places: places.length, two: places.filter((g) => g.n === 2).length }; });
  const b0 = await bands();
  ok(b0.places >= 3 && b0.two === b0.places, '22∗∞ in the chainmail: the crown\'s band lies on both sides of its neck, at every cone point on it', `(${b0.two} of ${b0.places} places near the middle have two)`);
  let lost = 0;
  for (const dy of [60, 60, 60, 60, 60, 60, -60, -60, -60, -60, -60, -60]) { await J.mouse.wheel(0, dy); await settled(J); const b = await bands(); if (b.two !== b.places) lost++; }
  await waitFrames(J, 2);
  await snap(J, 'j1');
  const dj = await diff(J, 'j0', 'j1');
  ok(lost === 0 && dj < 0.002, 'scrolled down and back up, it is the picture it was: no band has changed sides', `(${(100 * dj).toFixed(3)} % of the pixels differ${lost ? ', a band missing at ' + lost + ' of 12 stops' : ''})`);
  const fb = await J.locator('#c3').boundingBox();
  await J.mouse.move(fb.x + fb.width / 2, fb.y + fb.height / 2);
  const eye = () => viewQ(J);
  const y0 = await J.evaluate(() => window.scrollY), e0 = await eye();
  for (let i = 0; i < 6; i++) { await J.mouse.wheel(-20, 0); await J.waitForTimeout(16); }
  await settled(J);
  await J.waitForTimeout(250); // wait past turn.js REST (220 ms) so the orthogonal wheel stroke starts from a fresh anchor
  const e1 = await eye();
  for (let i = 0; i < 6; i++) { await J.mouse.wheel(0, -20); await J.waitForTimeout(16); }
  await settled(J);
  const e2 = await eye();
  const w1 = turnBy(e0, e1), w2 = turnBy(e1, e2);
  ok(near3(w1, [0, 0.54, 0], 2e-3) && near3(w2, [0.54, 0, 0], 2e-3) && (await J.evaluate(() => window.scrollY)) === y0, 'two fingers sliding over the figure turn it as a drag does (sideways: about the screen\'s upright; up and down: about the line across it), and the page stays', `(turned ${w1[1].toFixed(3)} sideways, then ${w2[0].toFixed(3)} up)`);
  const gesture = (events) => J.evaluate(async (events) => {
    const c = document.getElementById('c3');
    let stopped = true;
    for (let i = 0; i < events.length; i++) {
      const [type, scale, rotation] = events[i];
      // Rest briefly before final gestureend so this exact-placement check measures under-hand turn/zoom without Safari release inertia (n-1214-141808).
      if (i === events.length - 1 && type === 'gestureend') await new Promise((f) => setTimeout(f, 120));
      const e = new Event(type, { bubbles: true, cancelable: true }); e.scale = scale; e.rotation = rotation; c.dispatchEvent(e); if (!e.defaultPrevented) stopped = false; if (type === 'gesturechange') await new Promise((f) => requestAnimationFrame(f));
    }
    return stopped;
  }, events);
  const DEG = Math.PI / 180;
  let g0 = await eye();
  const s1 = await gesture([['gesturestart', 1, 0], ['gesturechange', 1, 6], ['gesturechange', 1, 14], ['gesturechange', 1, 22], ['gesturechange', 1, 30], ['gesturechange', 1, 30], ['gesturechange', 1, 30], ['gestureend', 1, 30]]);
  await settled(J);
  let g1 = await eye();
  ok(s1 && near3(turnBy(g0, g1), [0, 0, -30 * DEG], 2e-3) && g1[4] === g0[4], 'two fingers turning 30° clockwise turn the picture of the figure 30° clockwise, about the line of sight', `(turned ${(-turnBy(g0, g1)[2] / DEG).toFixed(2)}° clockwise)`);
  for (let i = 0; i < 6; i++) { await J.mouse.wheel(0, 45); await J.waitForTimeout(16); }
  await settled(J);
  g0 = await eye();
  await gesture([['gesturestart', 1, 0], ['gesturechange', 1, 10], ['gesturechange', 1, 20], ['gesturechange', 1, 30], ['gestureend', 1, 30]]);
  await settled(J);
  g1 = await eye();
  ok((await J.evaluate(() => window.orbiflow.stage.view.el)) < 0 && near3(turnBy(g0, g1), [0, 0, -30 * DEG], 2e-3), 'seen from below, the same turn of the fingers turns the picture the same way: the way they go', `(turned ${(-turnBy(g0, g1)[2] / DEG).toFixed(2)}° clockwise)`);
  g0 = g1;
  const s2 = await gesture([['gesturestart', 1, 0], ['gesturechange', 1.1, 0], ['gesturechange', 1.25, 0], ['gesturechange', 1.5, 0], ['gestureend', 1.5, 0]]);
  await settled(J);
  g1 = await eye();
  ok(s2 && Math.abs(g1[4] - 1.5 * g0[4]) < 2e-3 && Math.hypot(...turnBy(g0, g1)) < 1e-6, 'a pinch (Safari\'s) zooms the figure and is kept from the page', `(zoom ${g0[4].toFixed(3)} to ${g1[4].toFixed(3)})`);
  g0 = g1;
  await gesture([['gesturestart', 1, 0], ['gesturechange', 0.95, 0], ['gesturestart', 1, 0], ['gesturechange', 1, -5], ['gesturechange', 0.9, 0], ['gesturechange', 1, -12], ['gesturechange', 0.8, 0], ['gestureend', 0.8, 0], ['gesturechange', 1, -20], ['gestureend', 1, -20]]);
  await settled(J);
  g1 = await eye();
  ok(Math.abs(g1[4] - 0.8 * g0[4]) < 2e-3 && near3(turnBy(g0, g1), [0, 0, 20 * DEG], 2e-3), 'a pinch and a twist made together, in two runs that overlap: each is followed, and nothing leaps', `(zoom ${g0[4].toFixed(3)} to ${g1[4].toFixed(3)}, turned ${(turnBy(g0, g1)[2] / DEG).toFixed(2)}° counter-clockwise)`);
  g0 = g1;
  // His note of Tue 8 Dec 2026, 14:28, in Safari on the Mac: "I can rotate with fingers and I can zoom out, but there
  // is no simultaneous zoom and rotation, so it should handle the same way as, uh, is done on the iPad". From Fri 4
  // Dec each of the two was held back while the other was on, until it had gone 7° or 8 % by itself, on top of the
  // trackpad's own slack: a twist of 5° in a pinch, or a pinch of 5 % in a twist, never came. Both now move the figure.
  await gesture([['gesturestart', 1, 0], ['gesturechange', 0.95, 1], ['gesturechange', 0.9, 2.5], ['gesturechange', 0.85, 4], ['gesturechange', 0.8, 5], ['gestureend', 0.8, 5]]);
  await settled(J);
  g1 = await eye();
  ok(Math.abs(g1[4] - 0.8 * g0[4]) < 2e-3 && near3(turnBy(g0, g1), [0, 0, -5 * DEG], 2e-3), 'a pinch with a twist of 5° in it zooms the figure and turns it the 5° too (his note: "there is no simultaneous zoom and rotation"; a twist under 7° was not let in beside a pinch)', `(zoom ${g0[4].toFixed(3)} to ${g1[4].toFixed(3)}, turned ${(-turnBy(g0, g1)[2] / DEG).toFixed(2)}° clockwise)`);
  g0 = g1;
  await gesture([['gesturestart', 1, 0], ['gesturechange', 1, 8], ['gesturechange', 1.02, 16], ['gesturechange', 1.04, 24], ['gesturechange', 1.05, 30], ['gestureend', 1.05, 30]]);
  await settled(J);
  g1 = await eye();
  ok(Math.abs(g1[4] - 1.05 * g0[4]) < 2e-3 && near3(turnBy(g0, g1), [0, 0, -30 * DEG], 2e-3), 'and a twist with a pinch of 5 % in it turns the figure and zooms it the 5 % too (a pinch under 8 % was not let in beside a twist)', `(zoom ${g0[4].toFixed(3)} to ${g1[4].toFixed(3)}, turned ${(-turnBy(g0, g1)[2] / DEG).toFixed(2)}° clockwise)`);
  g0 = g1;
  // (at a seam, the second run's start or the first one's end, Safari may count its two numbers on or begin them
  //  again from rest: that part of WebKit is not public. The page reads the next number against both)
  for (const [what, events, zoomBy, turned] of [
    ['both numbers in every event, counted on across the seams', [['gesturestart', 1, 0], ['gesturechange', 0.95, 0], ['gesturechange', 0.9, 0], ['gesturestart', 0.9, 0], ['gesturechange', 0.9, -5], ['gesturechange', 0.85, -5], ['gesturechange', 0.85, -12], ['gesturechange', 0.8, -12], ['gestureend', 0.8, -12], ['gesturechange', 0.8, -20], ['gestureend', 0.8, -20]], 0.8, 20],
    ['both numbers begun again from rest at the second start', [['gesturestart', 1, 0], ['gesturechange', 1.1, 0], ['gesturechange', 1.25, 0], ['gesturestart', 1, 0], ['gesturechange', 1, -5], ['gesturechange', 1.03, -5], ['gesturechange', 1.03, -12], ['gesturechange', 1.1, -12], ['gestureend', 1.1, -12], ['gesturechange', 1.1, -20], ['gestureend', 1.1, -20]], 1.25 * 1.1, 20],
    ['and begun again from rest at the first end too', [['gesturestart', 1, 0], ['gesturechange', 0.9, 0], ['gesturechange', 0.8, 0], ['gesturestart', 1, 0], ['gesturechange', 1, -5], ['gesturechange', 0.97, -5], ['gesturechange', 0.97, -12], ['gestureend', 0.97, -12], ['gesturechange', 1, -4], ['gesturechange', 1, -8], ['gestureend', 1, -8]], 0.8 * 0.97, 20],
  ]) {
    await gesture(events);
    await settled(J);
    g1 = await eye();
    ok(Math.abs(g1[4] - zoomBy * g0[4]) < 2e-3 && near3(turnBy(g0, g1), [0, 0, turned * DEG], 2e-3), `a pinch and a twist made together, ${what}: each is followed, and nothing leaps`, `(zoom ${g0[4].toFixed(3)} to ${g1[4].toFixed(3)}, ${(zoomBy * g0[4]).toFixed(3)} wanted; turned ${(turnBy(g0, g1)[2] / DEG).toFixed(2)}° counter-clockwise, ${turned}° wanted)`);
    g0 = g1;
  }
  await J.mouse.move(fb.x + fb.width / 2, fb.y - 60); await J.mouse.move(fb.x + fb.width / 2, fb.y + fb.height / 2);
  await gesture([['gesturechange', 1.6, 50], ['gesturechange', 1.6, 52], ['gestureend', 1.6, 52]]);
  await settled(J);
  g1 = await eye();
  ok(Math.abs(g1[4] - g0[4]) < 2e-3 && near3(turnBy(g0, g1), [0, 0, -2 * DEG], 2e-3), 'a gesture whose start was not seen is taken up from where it is, with no leap', `(zoom ${g0[4].toFixed(3)} to ${g1[4].toFixed(3)}, turned ${(-turnBy(g0, g1)[2] / DEG).toFixed(2)}° clockwise)`);
  ok((await J.evaluate(() => { const el = document.getElementById('hint3'); return !/turn|drag|finger/i.test(el.textContent); })) && /two fingers/.test(await J.getAttribute('#c3', 'aria-label')), 'no line on the figure says how to turn it (his note of Sat 5 Dec 2026, 23:23); its label, for a reader of the screen, still says that two fingers turn it');
  await J.context().close();
}, 14);
