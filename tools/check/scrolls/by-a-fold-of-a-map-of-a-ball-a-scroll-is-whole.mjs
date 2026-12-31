import path from 'node:path';
import { here, section, errors, ok } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';

/**
 * In the page: the places of the picture, at two pixels to one, that are darker than what lies 4 px off on both sides of them, some way across: [[x, y]…], CSS px of the stage. Thin dark lines are among them, and much along the scrolls' outlines.
 * `hand`: in the middle of a slide by so little that the mesh paints it sharp (src/clocks-view.js, sphereSharpGL).
 */
const darkPlaces = async ({ hash, at, hand }) => {
  const f = window.orbiflow, S = window.__step, cv = document.getElementById('c2'), send = (type, x) => { const r = cv.getBoundingClientRect(); cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: 7, pointerType: 'mouse', isPrimary: true, clientX: r.left + r.width / 2 + x, clientY: r.top + r.height / 2, button: 0, buttons: type === 'pointerup' ? 0 : 1, pressure: 0.5 })); };
  location.hash = hash; await S.breathe(); await S.frames(30); if (at !== undefined) f.clocks(at); await S.frames(20);
  if (hand) { await S.made(); await S.frame(() => send('pointerdown', 0)); for (let i = 1; i <= 14; i++) await S.frame(() => send('pointermove', 0.5 * i)); }
  const g = window.__ink.grab(2), { w, h, o } = g, r = 8, light = new Float32Array(w * h), out = [], c = f.clocks(), v = f.paintView(), a = document.getElementById('stage2').getBoundingClientRect(), b = cv.getBoundingClientRect();
  for (let i = 0; i < w * h; i++) light[i] = Math.max(o[3 * i], o[3 * i + 1], o[3 * i + 2]);
  for (let y = r; y < h - r; y++) for (let x = r; x < w - r; x++) { const i = y * w + x, l = light[i], both = (d) => Math.min(light[i - d], light[i + d]); if (l < 0.85 * Math.max(both(r), both(r * w), both(r * w + r), both(r * w - r))) out.push([(x + 0.5) / 2 + a.left - b.left, (y + 0.5) / 2 + a.top - b.top]); }
  if (hand) { await S.frame(() => send('pointerup', 7)); await S.frames(40); }
  return { out, G: v.sphereGeom, V: Array.from(f.model().st.view), mesh: c.mesh, drawn: c.drawn };
};

section('by a fold of a map of a ball a scroll is whole ("thin dark slits", QUEUE.md, seen on Wed 30 Dec 2026): on Peirce\'s squares, Lee\'s triangles and Mercator\'s strip as they open, at three and at eight times, on the canvas at rest and in the mesh under a hand, and before and behind a front', async () => {
  const err0 = errors.length, imp = (f) => import(new URL('file://' + path.join(here, '..', 'src', f)).href);
  const [CL, TG, TK, FD, MO, SP, SC] = await Promise.all(['clocks', 'tc-group', 'tc-kernel', 'fluid-domain', 'model', 'sphere', 'sphere-chart'].map((f) => imp(f + '.js')));
  /** The view of a ball with a fold in the middle that lies in a scroll of it. (Mercator's strip: slid down as far as it goes, with its upper end over the picture) */
  const viewOf = (sig, chart, turn = '') => {
    const m = MO.makeModel(sig); SP.standSphere(m.st, chart); if (turn) SP.applyViewSphere(m.st, turn);
    const base = FD.baseFluidDomain(m), set = CL.buildClocks(TK.tcGroup(base), null, null, false), T = SC.sheetOf(chart), copies = base.group.map((g) => TG.mul3(m.st.view, g.M || g));
    const pan = T.half ? T.knots.map((K) => [...T.fromBall(K, [0, 0])].map((x) => -x)).find((_, i) => copies.some((P) => reaches(set, P, T.knots[i], 0.05))) : [0, -2.2];
    return { base, set, token: `${SP.viewTokenSphere(m.st).split('_').slice(0, 4).join('_')}_${pan.map((x) => x.toFixed(6)).join('_')}` };
  };
  /** Is the point p of the ball in the scroll of the copy P, and as far from its outline as this part of its reach? */
  const reaches = (set, P, p, far) => { const h = [0, 1, 2].map((i) => P[i] * p[0] + P[3 + i] * p[1] + P[6 + i] * p[2]), [u, v] = CL.seenFrom('S', set.q, set.fr, h), [x, y] = [u / set.r, -v / set.r]; return [[0, 0], [far, 0], [-far, 0], [0, far], [0, -far]].every(([a, b]) => CL.inScroll(x + a, y + b)); };
  const TURN = '0.3_-0.2_0.5_0.7', { ctx, page } = await stepped('k=332&chart=peirce&print=scrolls&marks=0&dec=0', 'ipad-chrome'), bad = [], seen = []; let mesh = 0;
  for (const [sig, chart, turn, zooms] of [['332', 'peirce', '', [1.2, 3, 8]], ['x', 'peirce', '', [3, 8]], ['225', 'lee', '', [3]], ['332', 'lee', TURN, [1, 8]], ['x', 'mercator', '', [1, 3]]]) {
    const { base, set, token } = viewOf(sig, chart, turn);
    for (const z of zooms) for (const [print, at] of [['scrolls'], ...(z === 3 ? [['clocks', 0.9]] : [])]) for (const hand of [false, true]) {
      const shown = await page.evaluate(darkPlaces, { hash: `k=${sig}&chart=${chart}&print=${print}&marks=0&dec=0&z=${z}&v=${token}`, at, hand }), { G, V } = shown, T = SC.sheetOf(chart), copies = base.group.map((g) => TG.mul3(V, g.M || g));
      // (a place in a scroll, and 6 px from its outline: by the ball, where the picture has it. Nearer to it the empty band has the outline's light line on one side and a front on the other)
      const inside = shown.out.filter(([x, y]) => { const p = T.toBall((x - G.cx) / G.S - G.ox, -(y - G.cy) / G.S - G.oy), far = 6 / (0.8 * set.r * G.S * T.scaleAt(p, 1e-12)); return copies.some((P) => reaches(set, P, p, far)); });
      seen.push(shown.out.length); if (shown.mesh) mesh++; if (inside.length || !shown.drawn) bad.push(`${sig}, ${chart}, ${z} times, ${print}${hand ? ', under a hand' : ''}: ${inside.length} px, the first at ${inside[0]?.map(Math.round)}`);
    }
  }
  await ctx.close();
  ok(bad.length === 0 && seen.length === 28 && mesh === 14, 'no dark line in a scroll, farther than 6 px from its outline, on any of the three maps', `${bad.length} of ${seen.length} pictures have one, ${mesh} are by the mesh; ${bad.slice(0, 5).join('; ')}`);
  ok(errors.length === err0, 'no page or script errors meanwhile', errors.slice(err0).join('; '));
}, 30);
