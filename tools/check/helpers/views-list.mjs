import { waitFrames } from '../harness.mjs';

// The list under the views' key (src/page-views.js) as a section opens and reads it: the short one by a press, the long one by a hold.

/** What the page says of it: its views, the one that is ticked, how it stands, and the view and the surface that the page has. */
export const listNow = (P) => P.evaluate(() => {
  const v = window.orbiflow.views(), s = window.orbiflow.state(), note = document.getElementById('views-note');
  return { open: v.open, whole: v.whole, ids: v.rows.map((r) => r.id), on: (v.rows.find((r) => r.on) || {}).id || '', names: v.rows.map((r) => r.name), pics: v.rows.every((r) => r.pic), gray: v.rows.filter((r) => r.why).map((r) => r.id), head: v.head, cols: note.dataset.cols || '1', chart: s.chart, address: s.address, sig: s.sig };
});
/** The list has slid open or shut, and the page under it stands still: what is measured now stays where it is. */
export async function calm(P) {
  await P.waitForFunction(() => !window.orbiflow.views().sliding, null, { timeout: 6000 }).catch(() => null);
  for (let at = null, same = 0, i = 0; i < 90 && same < 4; i++) { const now = await P.evaluate(() => document.getElementById('views-key').getBoundingClientRect().top); same = now === at ? same + 1 : 0; at = now; await waitFrames(P, 1); }
}
export const middleOf = async (P, sel) => { const b = await P.locator(sel).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
/** A finger or a mouse held on a thing, or on a spot of the window, until the long list is up (on a busy machine the page may hear the press late), and a while longer. */
export async function hold(P, on, touch) {
  const { x, y } = typeof on === 'string' ? await middleOf(P, on) : on, cdp = touch ? await P.context().newCDPSession(P) : null;
  if (touch) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] }); else { await P.mouse.move(x, y); await P.mouse.down(); }
  await P.waitForTimeout(600);
  await P.waitForFunction(() => window.orbiflow.views().whole, null, { timeout: 6000 }).catch(() => null);
  await P.waitForTimeout(250);
  if (touch) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach(); } else await P.mouse.up();
  await waitFrames(P, 4); await calm(P);
}
/** A press on the line of a view. → is there one to press? */
export const take = (P, id, touch) => { const line = P.locator(`#views-rows .views-row[data-view="${id}"]`), soon = { timeout: 4000 }; return (touch ? line.tap(soon) : line.click(soon)).then(() => true, () => false); };
/** Whatever of it is up goes, by its own key. */
export async function shut(P) {
  if ((await listNow(P)).open) await P.evaluate(() => document.getElementById('views-key').click());
  await calm(P);
}
