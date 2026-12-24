import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, open, rest } from '../harness.mjs';
import { clearAt, isUp, load, shownAt, to } from '../helpers/opens.mjs';

// His notes: of Fri 11 Dec 2026, 20:44, on ∗642 ("I think maybe add the very last point, which fills in the jagged edge completely"), and of Tue 15 Dec, 14:18 ("it does deformation. But it doesn't need
// to be sharp. I can just keep unfolding, and then at the very end I just fill it in ... it's fine to snap and fill in the missing pieces").
// (Since Thu 24 Dec 2026 the copies are all out at a place of the way of its own, `out`, and from there to the end the whole pattern comes to stand as the page has it. The pattern comes out to the rim from
// under the last of them, just before that place: until then their jagged edge is to be seen, and from there on, at every place to the end, the disc is whole)
section('the pattern of a closed tile is a whole disc from the place on where its copies are all out, and has their jagged edge while they come (11 Dec 20:44 and 15 Dec 14:18)', async () => {
  const err0 = errors.length;
  const ipad = { ...contextOf(pickDevices('ipad-chrome')[0]), colorScheme: 'light' };
  // By the picture: of 360 places on a circle a little inside the disc's, how many show the ground behind the sheet and not the sheet. (On the way the stage's own canvas says so, which is clear there: a
  // jet's faint end is as dark as the page is by night. At the end it is the Pattern's picture that is seen)
  const ringOf = async (P, end = false, frac = 0.992) => {
    const places = []; for (let k = 0; k < 360; k++) places.push([frac * Math.cos(((k + 0.5) * Math.PI) / 180), frac * Math.sin(((k + 0.5) * Math.PI) / 180), 0]);
    if (!end) { const { seen, clear } = await clearAt(P, places); return { seen, bare: clear }; }
    const { ground, seen } = await shownAt(P, places), there = seen.filter((c) => c);
    return { seen: there.length, bare: there.filter((c) => Math.abs(c[0] - ground[0]) + Math.abs(c[1] - ground[1]) + Math.abs(c[2] - ground[2]) < 24).length };
  };
  // [when three quarters of the copies' way are made, at the place where they are all out, halfway from there, just before the end, and after a tap on the rail's own end: the bare places; and what the view
  // says at the last two]. By day, but for the Jets: where these have no ink by day they are as white as the page is
  const { ctx: xc, page: P } = await open(ipad, 'k=*642&tab=surface&print=jets&marks=0', true, true);
  const endOf = async (sig, extra) => {
    const theme = /jets/.test(extra) ? 'dark' : 'light';
    await load(P, `k=${encodeURIComponent(sig)}&tab=surface&theme=${theme}${extra}&unf=0`);
    if (!(await isUp(P))) return null;
    await rest(P); await P.evaluate((theme) => window.orbiflow.theme(theme), theme);
    const { a, out } = await P.evaluate(() => window.orbiflow.unfold.state()), all = a + (1 - a) * out, bare = [];
    let seen = 360;
    // (while the copies come the picture still draws back, and for a small tile a part of the circle is out of it: ∗237. From there on all of it is to be there)
    for (const j of [a + 0.75 * (all - a), all + 1e-4, (1 + all) / 2, 0.999]) { await to(P, j, 6); const r = await ringOf(P); bare.push(r.bare); if (j > all) seen = Math.min(seen, r.seen); }
    const before = await P.evaluate(() => window.orbiflow.unfold.state());
    // (a tap right at the end must work even when the nearby thumb is inside the rail's grab zone)
    const box = await P.locator('#unf-scrub').boundingBox();
    await P.mouse.click(box.x + box.width - 2, box.y + box.height / 2); await waitFrames(P, 6); await rest(P);
    const last = await ringOf(P, true), end = await P.evaluate(() => window.orbiflow.unfold.state());
    return { bare: [...bare, last.bare], seen: Math.min(seen, last.seen), before, end };
  };
  // (the list: his own surface, ∗642, with the prints he had on it, and under Plain; the smallest triangles; cone points alone; a cone point with mirrors; six corners)
  const rows = [], said = [], ask = (sig, extra, r, list, told) => {
    if (!r) { list.push(`${sig}${extra}: the view did not open`); return; }
    // (at the very end the Jets are the Pattern's own, which are as dark as the page is in places, by night: there the other prints say that the disc is whole)
    const [short, ...whole] = /jets/.test(extra) ? r.bare.slice(0, -1) : r.bare, { before: b, end: e } = r;
    told.push(`${sig}${extra} ${r.bare.join(', ')} of ${r.seen}`);
    if (!(r.seen >= 340 && short >= 60 && whole.every((n) => n === 0) && b.shown === b.copies && b.words === `layer ${b.layers} of ${b.layers}` && e.shown === e.copies && e.j === 1 && e.stop === 'pattern' && e.words === 'The pattern.')) list.push(`${sig}${extra}: of ${r.seen} places at 0.992 of the radius these showed the ground: ${short} while the copies come, then ${whole.join(', ')} ("${b.words}", ${b.shown} of ${b.copies} copies, then "${e.words}", j=${e.j})`);
  };
  for (const [sig, extra] of [['*642', '&print=jets&marks=0'], ['*642', '&print=pebbles&marks=0'], ['*642', '&coat=plane'], ['*237', ''], ['2223', ''], ['2223', '&coat=plane'], ['2*32', ''], ['222222', '']]) ask(sig, extra, await endOf(sig, extra), rows, said);
  ok(rows.length === 0 && said.length === 8, 'on ∗642 with Jets, with Pebbles and under Plain, ∗237, 2223, 2∗32 and 222222 the copies\' edge is jagged while they come; from the place on where they are all out the disc is whole at every place of the way, just before its end, and after a tap on the rail\'s end',
    rows.length ? rows.join('; ') : `(places of 360 that showed the ground, while the copies come, when they are all out, halfway on, just before the end, and at it: ${said.join('; ')})`);
  // cusped tiles whose core is closed (24∞ and peers) fill the disc round too, and so does a tile with handles (n-1214-221333; his words of Tue 15 Dec 2026, 14:18, as he followed them up on Thu 17 Dec, on o∞∞∞: "smooth disk at the very end, so this should be the behavior of all unfolding")
  const cuspRows = [], cuspSaid = [];
  for (const sig of ['24i', '23i', '33i', '*23i', '222i', 'iii', 'oo', 'oiii']) ask(sig, '&marks=0', await endOf(sig, '&marks=0'), cuspRows, cuspSaid);
  ok(cuspRows.length === 0 && cuspSaid.length === 8, 'and so do tiles with cusps (24∞, 23∞, 33∞, ∗23∞, 222∞, ∞∞∞), one with handles (oo), and one with both (o∞∞∞)',
    cuspRows.length ? cuspRows.join('; ') : `(places of 360 that showed the ground: ${cuspSaid.join('; ')})`);
  await xc.close();
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 40);
