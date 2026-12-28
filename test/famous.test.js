// The famous ones (his ask, Thu 3 Dec 2026: "in the box where I enter the Orbifold notation, the last icon should be
// instead of infinity symbol ... a pops-up widget where I can browse to select the famous groups ... select a category
// and then drill down into finer categories. Here's the list of famous groups I want to include. If it's not
// implemented, leave it there and tree still have the entry for the not-implemented ones."): the list the sheet
// browses, held to his showcase's data and to the strict-superset reader (src/signature.js).
//
// And the sheet as it is since his ask of Fri 4 Dec 2026 ("redo the catalog button to get rid of words. The
// "categories" should be larger (need 2 tier rather than 3 tier depth). Top level category should look like a
// bag/collection of icons ... the list should just be just orbifold symbols, arranged in a pleasing manner. Both
// choices should be two-dimensional"), and of that noon ("clicking on any of the icons with the orbifold symbol should
// just select that symbol. Then clicking on the icon in the center will open up the category with more choices ... If
// there are no more groups, then maybe have the symbol a little bit grayed out ... inside each group, have a more
// visually appealing layout ... look up more about the properties of those groups and then visually arrange them
// separately ... I want a better selector for the second stage"): what a bag shows of its kind and whether its sign
// opens it, the trays an open bag sorts its groups on and the rules they keep, how the trays are laid in a room, how
// large a symbol's letters are, and that what is filled can be read. (The sheet itself, in a browser, is in
// tools/check.mjs, "the famous ones".)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseSignature as modelParseSignature, makeModel, sigText } from '../src/model.js';
import { parseSignature, sigTextOf, sigTokenOf, classifySignature } from '../src/signature.js';
import { FAMOUS } from '../src/famous-data.js';
import { CATALOG_TABS, famousTree, createFamous, quickTrays, WHY, SHOWCASE, TWO_FEATURES } from '../src/famous.js';
import { LOOKS, FAMILY_TURN, TRAY_TURN, lookOf, SIGNS, luminance, deepOf, fillOf } from '../src/famous-signs.js';
import { sigWidth, widthClass, PEEK_WIDE, peekOf, peekPlain, PEEK_SWAP, hasMore, CELLS, GAP, BAG_MIN, BAG_MAX, rowsOf, bagLayout, BOARDS, TRAY_WIDE, traysOf, TRAY, trayLayout } from '../src/famous-trays.js';
import { CARDS } from '../src/cards-data.js';
import { keyOfSig } from '../src/describe.js';
import { trayFault } from './support/tray-says.js';
import { SOURCE, OWN, TARGET, render, whyOf, listOf, EXCLUDED_CATEGORIES, SIGNIFICANT_EVENTS, storyIdsOf } from '../tools/build-famous.mjs';

// (the showcase's data, and the list the page is made of: the showcase's with this page's own groups set in, the
// rosettes, which the showcase does not have: data/famous-own.json, his ask of Sat 5 Dec 2026)
const showcase = JSON.parse(fs.readFileSync(SOURCE, 'utf8'));
const list = listOf();
const selectorCats = list.categories.filter((c) => !EXCLUDED_CATEGORIES.has(c.id));
const selectorEntries = list.entries.filter((e) => !EXCLUDED_CATEGORIES.has(e.categoryId) && !e.dropped);
/** The strict-superset reader, as page.js hands it to the sheet. */
const read = (ascii) => { const r = parseSignature(ascii); return r.orders ? { text: sigTextOf(r) } : { error: r.error || '' }; };
const tree = famousTree(read);
const css = fs.readFileSync(new URL('../src/page.css', import.meta.url), 'utf8');
const template = fs.readFileSync(new URL('../src/page.template.html', import.meta.url), 'utf8');

test('the list on the page is the showcase\'s list (without Thurston\'s bad orbifolds or dropped entries) with the page\'s own additions: the file is what the generator makes of the data today', () => {
  assert.equal(fs.readFileSync(TARGET, 'utf8'), render(list), 'src/famous-data.js is stale: run node tools/build-famous.mjs');
  assert.ok(!FAMOUS.categories.some((c) => c.id === 'bad-orbifolds'), 'bad-orbifolds category is excluded from selector');
  assert.ok(!FAMOUS.entries.some((e) => e.cat === 'bad-orbifolds'), 'bad-orbifolds entries are excluded from selector');
  assert.equal(FAMOUS.entries.length, selectorEntries.length);
  assert.deepEqual(FAMOUS.entries.map((e) => e.id), selectorEntries.map((e) => e.id), 'every geometric entry, in the showcase\'s order');
  assert.deepEqual(FAMOUS.categories.map((c) => c.id), selectorCats.map((c) => c.id));
  for (const e of selectorEntries) {
    const f = FAMOUS.entries.find((x) => x.id === e.id);
    assert.deepEqual([f.sig, f.ascii, f.name, f.cat, f.sub], [e.sig, e.ascii, e.name, e.categoryId, e.subfamilyId], e.id);
  }
});

test('the page\'s own groups: 56 local entries (16 rosettes + 40 additions) set into the showcase\'s list, with 6 less-famous dropped', () => {
  const own = JSON.parse(fs.readFileSync(OWN, 'utf8'));
  // (the showcase's list is in the merged one whole and in its own order; what is added is marked local; dropped entries stay in listOf for CARDS)
  assert.deepEqual(list.entries.filter((e) => !e.local).map((e) => e.id), showcase.entries.map((e) => e.id));
  assert.deepEqual(list.categories.filter((c) => !c.local).map((c) => c.id), showcase.categories.map((c) => c.id));
  assert.deepEqual(list.entries.filter((e) => e.local).map((e) => e.id).sort(), own.entries.map((e) => e.id).sort());
  assert.deepEqual(list.entries.filter((e) => e.dropped).map((e) => e.id).sort(), (own.drop || []).slice().sort());
  assert.equal((own.drop || []).length, 6);
  assert.deepEqual(list.categories.filter((c) => c.local).map((c) => c.id), ['rosettes']);
  assert.equal(showcase.entries.length, 103, 'the showcase is untouched: 103');
  assert.ok(!showcase.entries.some((e) => /rosette/.test(e.id)) && !showcase.categories.some((c) => c.id === 'rosettes'), 'the showcase has no rosette of its own (if it gains them, data/famous-own.json goes)');
  // (where they stand: the kind after the spheres, its groups after the spheres' last)
  const cats = FAMOUS.categories.map((c) => c.id);
  assert.equal(cats.indexOf('rosettes'), cats.indexOf('spherical') + 1);
  const at = FAMOUS.entries.map((e) => e.cat);
  assert.equal(at.indexOf('rosettes'), at.lastIndexOf('spherical') + 1);
  assert.equal(at.lastIndexOf('rosettes'), at.indexOf('friezes') - 1);
  // (a listOf with no file of its own is the showcase alone)
  assert.equal(listOf(SOURCE, null).entries.length, 103);
  assert.equal(listOf(SOURCE, OWN + '.missing').categories.length, showcase.categories.length);
  // (the sixteen rosettes plus the 40 additions: each is marked local on the page, and no other is)
  const ro = FAMOUS.entries.filter((e) => e.cat === 'rosettes');
  assert.deepEqual(ro.map((e) => e.sig).sort(), ['•', '2•', '3•', '4•', '5•', '6•', '7•', '8•', '∗•', '∗2•', '∗3•', '∗4•', '∗5•', '∗6•', '∗7•', '∗8•'].sort());
  assert.equal(FAMOUS.entries.filter((e) => e.local).length, 56);
  assert.deepEqual(FAMOUS.entries.filter((e) => e.local).map((e) => e.id).sort(), own.entries.map((e) => e.id).sort());
  for (const e of ro) {
    const r = parseSignature(e.ascii), cl = classifySignature(r);
    assert.ok(r.rosette && cl.subtype === 'rosette', e.id);
    assert.equal(e.ascii, e.sig.replace('∗', '*').replace('•', '.'), e.id + ': typed with a star and a dot');
    assert.equal(e.id, 'rosette-' + (cl.mirror ? 'star-' : '') + cl.n, e.id);
    assert.equal(e.sub, cl.mirror ? 'rosette-dihedral' : 'rosette-cyclic', e.id);
    assert.equal(e.tf, '', e.id + ': no other page draws it');
    assert.ok(cl.groupOrder <= 16, `${e.id}: ${cl.groupOrder} symmetries`);
    // (its other names stay in the data, data/famous-own.json: the page ships none of them)
    assert.ok(e.name && (own.entries.find((x) => x.id === e.id).aka || []).length >= 1, e.id);
  }
  // (each family begins 1, 3, 5, 6: what its bag shows, so that the fivefold ones are in sight)
  const fam = (sub) => ro.filter((e) => e.sub === sub).map((e) => classifySignature(parseSignature(e.ascii)).n);
  assert.deepEqual(fam('rosette-cyclic'), [1, 3, 5, 6, 2, 4, 7, 8]);
  assert.deepEqual(fam('rosette-dihedral'), [1, 3, 5, 6, 2, 4, 7, 8]);
});

test('the tree: eight kinds, nineteen families, 149 groups, all 149 live', () => {
  assert.equal(tree.cats.length, 8);
  assert.equal(tree.cats.reduce((a, c) => a + c.subs.length, 0), 19);
  assert.equal(tree.n, 149);
  assert.equal(tree.live, 149);
  assert.equal(new Set(tree.entries.map((e) => e.id)).size, 149, 'no id twice');
  const placed = tree.cats.flatMap((c) => c.subs.flatMap((s) => s.entries.map((e) => e.id)));
  assert.equal(placed.length, 149, 'every entry stands in a family');
  assert.equal(new Set(placed).size, 149, 'and in one only');
  for (const c of tree.cats) {
    assert.ok(c.title && c.badge && c.subs.length >= 1, c.id);
    assert.equal(c.n, c.subs.reduce((a, s) => a + s.n, 0), c.id);
    assert.equal(c.live, c.subs.reduce((a, s) => a + s.live, 0), c.id);
    assert.equal(c.live, c.n, c.id + ': every entry live');
    // (a kind's own list, which its bag is made of: its families' groups, one family after another)
    assert.deepEqual(c.entries.map((e) => e.id), c.subs.flatMap((s) => s.entries.map((e) => e.id)), c.id);
    assert.equal(c.entries.length, c.n, c.id);
    for (const s of c.subs) {
      // (a family's sentence stays in the data, data/famous-orbifolds.json and data/famous-own.json: the page ships none)
      assert.ok(s.title && list.categories.find((x) => x.id === c.id).subfamilies.find((x) => x.id === s.id).description, c.id + '/' + s.id);
      assert.ok(s.n >= 1, `${c.id}/${s.id}: a family with no group would be an empty row`);
      assert.equal(s.live, s.entries.filter((e) => e.live).length);
      for (const e of s.entries) assert.deepEqual([e.cat, e.sub], [c.id, s.id]);
    }
  }
  assert.deepEqual(tree.cats.map((c) => [c.id, c.n, c.live]), [
    ['spherical', 27, 27], ['rosettes', 16, 16], ['friezes', 7, 7], ['wallpapers', 17, 17], ['hyperbolic-triangles', 25, 25],
    ['modular-cusped', 19, 19], ['funnels-schottky', 14, 14], ['surfaces-moduli', 24, 24],
  ]);
  // (no kind has more than four families: a family's hue is its kind's, turned once for each family before it)
  assert.ok(tree.cats.every((c) => c.subs.length <= 4), 'a fifth family would have the fourth\'s colour');
});

test('all 149 entries open through the strict-superset reader and canonical text matches everywhere', () => {
  const live = tree.entries.filter((e) => e.live);
  assert.equal(live.length, 149);
  assert.equal(tree.entries.filter((e) => !e.live).length, 0);
  for (const e of live) {
    const r = parseSignature(e.ascii);
    assert.ok(r.orders, e.id + ': ' + r.error);
    assert.equal(e.text, sigTextOf(r), e.id);
    assert.equal(e.why, '', e.id);
    assert.ok(classifySignature(r).kind, e.id);
    // Round-trip through canonical text and Spacesheep-safe URL token
    assert.deepEqual(parseSignature(e.text), r, e.id + ': sigTextOf round-trip');
    assert.deepEqual(parseSignature(sigTokenOf(r)), r, e.id + ': sigTokenOf round-trip');
    // For entries already built by model.js before the wider reader, sigText matches byte-for-byte
    const oldR = modelParseSignature(e.ascii);
    if (oldR.orders) {
      assert.equal(e.text, sigText(makeModel(oldR)), e.id + ': matches model.js sigText');
    }
  }
  // Canonical texts for representative new & existing entries
  assert.equal(tree.entries.find((e) => e.id === 'trivial-1').text, '1');
  assert.equal(tree.entries.find((e) => e.id === '2-3-30').text, '23(30)');
  assert.equal(tree.entries.find((e) => e.id === 'star-bar-3').text, '*|*|*');
  assert.equal(tree.entries.find((e) => e.id === 'wp-o').text, 'o');
  assert.equal(tree.entries.find((e) => e.id === '23x').text, '23×');
  assert.equal(tree.entries.find((e) => e.id === 'star-433').text, '*433');
  assert.equal(tree.entries.find((e) => e.id === 'ffi').text, '∞ff');
  assert.equal(tree.entries.find((e) => e.id === '2fstar').text, '2f*');
  assert.equal(tree.entries.find((e) => e.id === '22stari').text, '22*∞');
  assert.equal(tree.entries.find((e) => e.id === 'ooooooo').text, 'ooooooo');
  assert.equal(tree.entries.find((e) => e.id === 'rosette-1').text, '•');
  assert.equal(tree.entries.find((e) => e.id === 'rosette-star-8').text, '*8•');
  // (the key of the group on the page is found by this text: no two of the list may share it)
  assert.equal(new Set(live.map((e) => e.text)).size, 149, 'two entries are written alike: both keys would be filled');
});

test('no TYPED gate blocks valid showcase entries and build-famous marks all 149 live', () => {
  for (const e of selectorEntries) {
    assert.equal(whyOf(e), '', e.id);
    assert.equal(FAMOUS.entries.find((x) => x.id === e.id).why, '', e.id);
  }
  // All 149 geometric entries (including 1, 2,3,30, *|*|*, and the rosettes' . and *8.) are handed straight to read(ascii)
  const asked = [];
  famousTree((a) => { asked.push(a); return read(a); });
  assert.equal(asked.length, 149);
  for (const ascii of ['1', '2,3,30', '*|*|*', 'o', 'ff', 'ooooooo', '.', '*.', '5.', '*5.', '7.', '*8.', '*2223', '*433']) {
    assert.ok(asked.includes(ascii), `${ascii} passed directly to read()`);
  }
  assert.ok(!asked.includes('23'), 'bad orbifolds are excluded from the selector');
  // WHY dictionary remains available as graceful fallback
  assert.ok(Object.keys(WHY).length >= 10);
});

test('where the showcase says Two features, two handles draws a group, a key the page cannot open links it there by that page\'s key', () => {
  for (const e of selectorEntries) {
    const f = FAMOUS.entries.find((x) => x.id === e.id), tf = e.support ? e.support.tf : { status: 'none' };   // (a group of this page's own: the showcase says nothing of it)
    assert.equal(f.tf, tf.status !== 'none' && tf.urlKey ? tf.urlKey : '', e.id);
  }
  assert.ok(FAMOUS.entries.filter((e) => e.tf).length >= 60);
  assert.match(SHOWCASE, /^https:\/\/yaroslavvb\.github\.io\/animated-groups-fable\/famous-orbifolds\.html$/);
  assert.match(TWO_FEATURES, /^https:\/\/yaroslavvb\.github\.io\/animated-groups-fable\/two-features-two-handles\.html$/);
});

test('the list goes live with the page: a reader that refuses entries degrades gracefully with their reason', () => {
  const none = famousTree(() => ({ error: 'no' }));
  assert.equal(none.live, 0);
  assert.equal(none.n, 149);
  assert.ok(none.entries.every((e) => !e.live && e.why === 'No.'));
  // A reader that opens every entry produces 149 live with no why
  const all = famousTree((a) => ({ text: a }));
  assert.equal(all.live, 149);
  assert.ok(all.entries.every((e) => e.live && e.why === ''));
  // A reader that refuses one entry shows its error as a capitalized sentence
  const own = famousTree((a) => (a === '237' ? { error: 'not today' } : read(a)));
  assert.equal(own.entries.find((e) => e.ascii === '237').why, 'Not today.');
  assert.equal(own.live, 148);
});

// ------------------------------------------------------------------------------------- the sheet with no word in it
test('the sheet has no word of its own: what is written in it is said to a screen reader only', () => {
  const m = template.match(/<dialog class="famous"[\s\S]*?<\/dialog>/);
  assert.ok(m, 'the sheet is in the page');
  const sheet = m[0];
  // (what a visitor would read: the markup less its tags; an svg has no text in it)
  const seen = sheet.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]*>/g, '').replace(/\s+/g, '');
  assert.equal(seen, '', 'text is set in the sheet: ' + seen.slice(0, 60));
  assert.ok(!/\stitle="/.test(sheet), 'a tooltip is a word too');
  // (and every thing to press in it has a name for a screen reader)
  for (const b of sheet.match(/<button[^>]*>/g)) assert.match(b, /aria-label="[^"]+"/, b);
  assert.match(sheet, /^<dialog[^>]*aria-label="Famous orbifolds"/);
});

test('every kind has a look of its own: a hue and a sign, and no two alike', () => {
  const ids = FAMOUS.categories.map((c) => c.id);
  assert.deepEqual(Object.keys(LOOKS).sort(), [...ids].sort(), 'a look for every kind of the list, and for no other');
  const looks = ids.map(lookOf);
  assert.equal(new Set(looks.map((l) => l.sign)).size, ids.length, 'no sign twice');
  for (const l of looks) assert.ok(SIGNS[l.sign] && l.sign !== 'dots', l.sign);
  // (no two kinds nearer than 20 degrees on the colour wheel)
  const hues = looks.map((l) => l.hue).sort((a, b) => a - b);
  hues.forEach((h, i) => {
    const next = i + 1 < hues.length ? hues[i + 1] : hues[0] + 360;
    assert.ok(next - h >= 20, `the hues ${h} and ${next % 360} are less than 20 degrees apart`);
  });
  for (const h of hues) assert.ok(Number.isInteger(h) && h >= 0 && h < 360, String(h));
  // (a family turns its kind's hue a little: its last family is still that kind's, less than a sixth of the wheel on)
  assert.ok(FAMILY_TURN > 0 && FAMILY_TURN * 3 < 60);
  for (const k of [0, 1, 2, 3]) assert.match(css, new RegExp(`\\[data-k="${k}"\\]`), `page.css turns the hue for family ${k}`);
  assert.match(css, /\.famous \[data-k="1"\] \{ --h: calc\(var\(--h0, 174\) \+ 14\); \}/, 'page.css turns a family by FAMILY_TURN');
  assert.equal(FAMILY_TURN, 14);
  // (a kind the table does not know, when the list grows: the page's own green and a plain sign, never a blank)
  assert.deepEqual(lookOf('a-kind-of-next-year'), { hue: 174, sign: 'dots' });
  assert.ok(SIGNS.dots);
});

/** Points along an arc of an ellipse, from (x1, y1) to (x2, y2), as SVG's `A` reads its numbers (the standard's F.6.5). */
function arcPoints(x1, y1, rx, ry, phiDeg, large, sweep, x2, y2, n = 16) {
  const phi = (phiDeg * Math.PI) / 180, c = Math.cos(phi), s = Math.sin(phi);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, xp = c * dx + s * dy, yp = -s * dx + c * dy;
  rx = Math.abs(rx); ry = Math.abs(ry);
  const lam = (xp * xp) / (rx * rx) + (yp * yp) / (ry * ry);
  if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
  const top = rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp, den = rx * rx * yp * yp + ry * ry * xp * xp;
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, top / den));
  const cxp = (k * rx * yp) / ry, cyp = (-k * ry * xp) / rx;
  const cx = c * cxp - s * cyp + (x1 + x2) / 2, cy = s * cxp + c * cyp + (y1 + y2) / 2;
  const t1 = Math.atan2((yp - cyp) / ry, (xp - cxp) / rx);
  let dt = Math.atan2((-yp - cyp) / ry, (-xp - cxp) / rx) - t1;
  if (sweep && dt < 0) dt += 2 * Math.PI; else if (!sweep && dt > 0) dt -= 2 * Math.PI;
  return Array.from({ length: n + 1 }, (_, i) => { const t = t1 + (dt * i) / n; return [cx + rx * Math.cos(t) * c - ry * Math.sin(t) * s, cy + rx * Math.cos(t) * s + ry * Math.sin(t) * c]; });
}
/** The points a path goes through or is pulled towards (its control points; an arc, point by point), walked as SVG reads it. */
function pathPoints(d) {
  const toks = d.match(/[a-zA-Z]|-?\d*\.?\d+/g), pts = [];
  let i = 0, x = 0, y = 0, sx = 0, sy = 0, cmd = '';
  const num = () => { assert.ok(i < toks.length && !/[a-zA-Z]/.test(toks[i]), 'a number is missing in ' + d); return Number(toks[i++]); };
  while (i < toks.length) {
    if (/[a-zA-Z]/.test(toks[i])) cmd = toks[i++];
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase();
    if (C === 'Z') { x = sx; y = sy; cmd = ''; continue; }
    if (C === 'H') { const v = num(); x = rel ? x + v : v; pts.push([x, y]); continue; }
    if (C === 'V') { const v = num(); y = rel ? y + v : v; pts.push([x, y]); continue; }
    if (C === 'A') {
      const rx = num(), ry = num(), phi = num(), large = num(), sweep = num(), a = num(), b = num(), ex = rel ? x + a : a, ey = rel ? y + b : b;
      pts.push(...arcPoints(x, y, rx, ry, phi, large, sweep, ex, ey));
      x = ex; y = ey;
      continue;
    }
    const n = { M: 1, L: 1, Q: 2, C: 3 }[C];
    assert.ok(n, `a command this walk does not know: "${cmd}" in ${d}`);
    let px = x, py = y;
    for (let k = 0; k < n; k++) { const a = num(), b = num(); px = rel ? x + a : a; py = rel ? y + b : b; pts.push([px, py]); }
    x = px; y = py;
    if (C === 'M') { sx = x; sy = y; cmd = rel ? 'l' : 'L'; }
  }
  return pts;
}

test('the signs are drawn inside their square of 24, the pen\'s width included', () => {
  const PEN = 1.9 / 2, lo = PEN - 1e-9, hi = 24 - PEN + 1e-9;
  assert.deepEqual(pathPoints('M2 3h4v5L1 1Zm1 1 2 2'), [[2, 3], [6, 3], [6, 8], [1, 1], [3, 4], [5, 6]], 'the walk itself');
  // (an arc is walked point by point: half a circle of 6 under the line from (5, 14) to (17, 14) goes down to 20;
  //  swept the other way it goes up to 8)
  const under = pathPoints('M12 3C9 7 5 10 5 14a6 6 0 0 0 12 0'), over = pathPoints('M5 14a6 6 0 0 1 12 0');
  assert.deepEqual(under.slice(0, 4), [[12, 3], [9, 7], [5, 10], [5, 14]]);
  const close = (a, b) => Math.abs(a - b) < 1e-6;
  assert.ok(close(Math.max(...under.map((p) => p[1])), 20) && close(under[under.length - 1][0], 17) && close(under[under.length - 1][1], 14), 'the arc under the line');
  assert.ok(close(Math.min(...over.map((p) => p[1])), 8) && close(Math.max(...over.map((p) => p[1])), 14), 'the arc over the line');
  for (const [name, shapes] of Object.entries(SIGNS)) {
    assert.ok(shapes.length >= 1, name);
    for (const [tag, a] of shapes) {
      const pts = tag === 'circle' ? [[a.cx - a.r, a.cy - a.r], [a.cx + a.r, a.cy + a.r]]
        : tag === 'ellipse' ? [[a.cx - a.rx, a.cy - a.ry], [a.cx + a.rx, a.cy + a.ry]]
          : tag === 'rect' ? [[a.x, a.y], [a.x + a.width, a.y + a.height]]
            : tag === 'path' ? pathPoints(a.d) : null;
      assert.ok(pts && pts.length, `${name}: a shape the sign's painter does not expect, <${tag}>`);
      for (const [x, y] of pts) assert.ok(x >= lo && x <= hi && y >= lo && y <= hi, `${name}: (${x}, ${y}) is outside the square`);
    }
  }
  // (and each sign has ink in all four quarters of its square, so none sits in a corner of its disc)
  for (const [name, shapes] of Object.entries(SIGNS)) {
    const pts = shapes.flatMap(([tag, a]) => (tag === 'path' ? pathPoints(a.d) : tag === 'rect' ? [[a.x, a.y], [a.x + a.width, a.y + a.height]] : [[a.cx - (a.r || a.rx), a.cy - (a.r || a.ry)], [a.cx + (a.r || a.rx), a.cy + (a.r || a.ry)]]));
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    assert.ok(Math.min(...xs) < 9 && Math.max(...xs) > 15 && Math.min(...ys) < 9 && Math.max(...ys) > 15, `${name} does not fill its square: x ${Math.min(...xs)}..${Math.max(...xs)}, y ${Math.min(...ys)}..${Math.max(...ys)}`);
    assert.ok(Math.abs((Math.min(...xs) + Math.max(...xs)) / 2 - 12) < 0.6, `${name} is off the middle, left to right`);
  }
});

test('a bag shows eight of its groups at most, as evenly from its families as they come', () => {
  const sigs = (list) => list.map((p) => p.entry.sig).join(' ');
  // (the rule: peekPlain. One group has since taken another's place in a bag, at his word: the test after this one)
  for (const c of tree.cats) {
    const peek = peekPlain(c);
    assert.equal(peekOf(c).length, peek.length, c.id + ': as many with the groups that took a place');
    assert.equal(peek.length, Math.min(8, c.n), c.id);
    assert.equal(new Set(peek.map((p) => p.entry.id)).size, peek.length, c.id + ': none twice');
    // (each is of this kind, with its family's place; the families come in the list's order, and in each its first)
    for (const p of peek) assert.ok(c.subs[p.k].entries.includes(p.entry), `${c.id}: ${p.entry.sig} is not of family ${p.k}`);
    assert.deepEqual(peek.map((p) => p.k), [...peek.map((p) => p.k)].sort((a, b) => a - b), c.id + ': a family after another');
    c.subs.forEach((s, k) => {
      const mine = peek.filter((p) => p.k === k).map((p) => p.entry), narrow = s.entries.filter((e) => sigWidth(e.sig) <= PEEK_WIDE);
      assert.ok(mine.length >= 1, `${c.id}: the family ${s.id} is not in the bag`);
      assert.deepEqual(mine, narrow.slice(0, mine.length), `${c.id}/${s.id}: its first ones, in the list's order`);
    });
    // (no wide symbol while a narrower one of the kind is left out)
    if (peek.some((p) => sigWidth(p.entry.sig) > PEEK_WIDE)) assert.ok(c.entries.filter((e) => sigWidth(e.sig) <= PEEK_WIDE).every((e) => peek.some((p) => p.entry === e)), c.id);
  }
  const by = (id) => { const c = tree.cats.find((x) => x.id === id); return c.subs.map((s, k) => peekPlain(c).filter((p) => p.k === k).length); };
  assert.deepEqual(by('spherical'), [4, 4]);
  assert.deepEqual(by('rosettes'), [4, 4]);
  assert.deepEqual(by('friezes'), [4, 3]);
  assert.deepEqual(by('wallpapers'), [2, 2, 2, 2]);
  assert.deepEqual(by('surfaces-moduli'), [3, 3, 2]);
  assert.equal(sigs(peekOf(tree.cats.find((c) => c.id === 'spherical'))), '∗532 532 ∗432 432 2∗2 ∗222 222 ∗225');
  assert.equal(sigs(peekOf(tree.cats.find((c) => c.id === 'rosettes'))), '• 3• 5• 6• ∗• ∗3• ∗5• ∗6•', 'the plane itself first, and the fivefold ones in sight');
  assert.equal(sigs(peekOf(tree.cats.find((c) => c.id === 'friezes'))), '∞∞ ∞× ∞∗ ∗∞∞ 22∞ 2∗∞ ∗22∞');
  assert.equal(sigs(peekOf(tree.cats.find((c) => c.id === 'surfaces-moduli'))), 'oo ooo oooo 2223 3333 22222 23× ×××');
  // The rule, on kinds made up for it.
  const kind = (...fams) => ({ subs: fams.map((f, i) => ({ id: 'f' + i, entries: f.map((sig) => ({ id: sig, sig })) })) });
  assert.equal(sigs(peekOf(kind(['2', '3', '4']))), '2 3 4');
  assert.deepEqual(peekOf(kind()), []);
  assert.equal(sigs(peekOf(kind(['2', '3', '4', '5']), 2)), '2 3', 'no more than asked for');
  // (a family with fewer than its share leaves its room to the others)
  assert.equal(sigs(peekOf(kind(['2'], ['3', '4', '5', '6', '7', '8', '9', '22', '33']))), '2 3 4 5 6 7 8 9');
  assert.equal(sigs(peekOf(kind(['2', '3', '4', '5', '6', '7'], ['8']))), '2 3 4 5 6 7 8');
  // (a wide symbol waits for the narrower ones, and comes where room is left)
  assert.equal(sigs(peekOf(kind(['ooooooo', '22', '33']))), '22 33 ooooooo');
  assert.equal(sigs(peekOf(kind(['ooooooo', '2', '3', '4', '5', '6', '7', '8', '9']))), '2 3 4 5 6 7 8 9');
  assert.ok(sigWidth('ooooooo') > PEEK_WIDE && sigWidth('22222') <= PEEK_WIDE);
});

// His note of Sat 5 Dec 2026, 09:41: "in the catalog, top-level selector, O or Wonder should be one of the eight
// groups that I can choose from. So pick one of the groups and hide it away. Yeah, actually, the star six three
// two, replace that with O."
test('the wallpapers\' bag shows ○ where ∗632 stood; ∗632 is in the open bag as before', () => {
  assert.deepEqual(PEEK_SWAP, { 'wp-star-632': 'wp-o' });
  const c = tree.cats.find((x) => x.id === 'wallpapers'), plain = peekPlain(c), peek = peekOf(c);
  const ids = (list) => list.map((p) => p.entry.id);
  assert.equal(ids(plain)[0], 'wp-star-632', 'by the rule ∗632 is the bag\'s first');
  assert.ok(!ids(plain).includes('wp-o'), 'and ○, the last of its family, is not among the eight');
  assert.deepEqual(ids(peek), ['wp-o', ...ids(plain).slice(1)], 'one took the other\'s place, and the seven others stand as they stood');
  assert.equal(peek[0].entry.sig, '○');
  assert.ok(c.subs[peek[0].k].entries.includes(peek[0].entry), 'it is said to be of its own family');
  assert.equal(new Set(ids(peek)).size, 8, 'none twice');
  assert.ok(peek.every((p) => p.entry.live), 'each of the eight opens on the page');
  // (nothing is lost: the open bag holds all seventeen, ∗632 among them, and the bag still has more than it shows)
  assert.ok(hasMore(c) && c.entries.some((e) => e.id === 'wp-star-632') && c.entries.some((e) => e.id === 'wp-o') && c.n === 17);
  assert.ok(traysOf(c).some((t) => t.lines.some((l) => l.some((e) => e && e.id === 'wp-star-632'))), 'a tray of the open bag has ∗632');
  // (no other bag is touched)
  for (const o of tree.cats) if (o.id !== 'wallpapers') assert.deepEqual(ids(peekOf(o)), ids(peekPlain(o)), o.id);
});

test('a bag is three by three: its sign in the middle, its symbols round it, what is empty left evenly', () => {
  for (let n = 0; n <= 8; n++) {
    const cells = CELLS[n];
    assert.equal(cells.length, n, `${n} symbols`);
    assert.equal(new Set(cells).size, n, `${n}: a cell twice`);
    assert.ok(cells.every((c) => Number.isInteger(c) && c >= 0 && c <= 8 && c !== 4), `${n}: ${cells}: the middle is the sign's`);
    assert.deepEqual(cells, [...cells].sort((a, b) => a - b), `${n}: in reading order, as the symbols are`);
    // (left and right alike: a cell's mirror image in the bag's upright middle line is a cell too)
    const mirror = cells.map((c) => Math.floor(c / 3) * 3 + (2 - (c % 3))).sort((a, b) => a - b);
    assert.deepEqual(mirror, cells, `${n}: ${cells} is lopsided`);
  }
  assert.equal(Object.keys(CELLS).length, 9);
  // (page.css places every cell)
  for (let c = 0; c <= 8; c++) assert.match(css, new RegExp(`\\.famous-bag > \\[data-cell="${c}"\\] \\{ grid-area: ${Math.floor(c / 3) + 1} / ${(c % 3) + 1}; \\}`), `cell ${c}`);
});

test('a bag\'s sign opens it where it holds more than it shows: seven kinds open, the friezes show all seven', () => {
  assert.deepEqual(tree.cats.map((c) => [c.id, hasMore(c)]), [
    ['spherical', true], ['rosettes', true], ['friezes', false], ['wallpapers', true], ['hyperbolic-triangles', true],
    ['modular-cusped', true], ['funnels-schottky', true], ['surfaces-moduli', true],
  ]);
  for (const c of tree.cats) assert.equal(hasMore(c), c.n > 8, c.id);
  const kind = (n) => ({ n, subs: [{ id: 'f', entries: Array.from({ length: n }, (_, i) => ({ id: 'e' + i, sig: String(2 + i) })) }] });
  assert.equal(hasMore(kind(8)), false, 'eight are all in the bag');
  assert.equal(hasMore(kind(9)), true);
  assert.equal(hasMore(kind(0)), false);
  assert.equal(hasMore(kind(5), 4), true, 'a bag that shows four');
});

/** Has the group a mirror? (Its symbol has a star.) */
const mirrored = (e) => /[∗*]/.test(e.sig);

test('an open bag is trays: every group of its kind on one of them, once, under a sign of the tray\'s own', () => {
  // (every bag opens since Sun 6 Dec 2026, also the friezes', which shows all seven: a board for each of the eight)
  const open = tree.cats;
  assert.deepEqual(Object.keys(BOARDS).sort(), open.map((c) => c.id).sort(), 'a board for every kind, and for no other');
  for (const c of open) {
    const trays = traysOf(c), on = trays.flatMap((t) => t.lines.flat().filter(Boolean));
    assert.deepEqual(on.map((e) => e.id).sort(), c.entries.map((e) => e.id).sort(), c.id + ': every group, once');
    assert.ok(trays.length >= (c.id === 'friezes' ? 2 : 3) && trays.length <= 8, `${c.id}: ${trays.length} trays`);
    assert.deepEqual(trays.map((t) => t.id), BOARDS[c.id].map((t) => t.id), c.id + ': the table\'s trays, in its order, and none made up');
    assert.equal(new Set(trays.map((t) => t.id)).size, trays.length, c.id + ': no tray twice');
    assert.equal(new Set(trays.map((t) => t.sign)).size, trays.length, c.id + ': no sign twice on a board');
    for (const t of trays) {
      const what = `${c.id}/${t.id}`;
      assert.ok(SIGNS[t.sign] && t.sign !== 'dots', what + ': its sign ' + t.sign);
      assert.ok(t.says && !/\.$/.test(t.says), what + ': a name for a screen reader');
      assert.ok(t.lines.length === 1 || t.lines.length === 2, what + ': one line or two');
      assert.equal(t.cols, Math.max(...t.lines.map((l) => l.length)), what);
      assert.ok(t.cols >= 1 && t.cols <= TRAY_WIDE, what + `: ${t.cols} keys in a line`);
      assert.equal(t.n, t.lines.flat().filter(Boolean).length, what);
      for (const l of t.lines) assert.ok(l.some(Boolean), what + ': an empty line');
      // (no column of a tray is all empty places: a tray is no wider than its keys)
      for (let col = 0; col < t.cols; col++) assert.ok(t.lines.some((l) => l[col]), what + `: nothing in column ${col + 1}`);
    }
  }
  // His note of Sun 6 Dec 2026, 22:03, with the friezes' bag open: "I have all seven frieze groups in one plane, and
  // the two groups, they have the same icon. Maybe create better icons." Its two trays were made up by traysOf from
  // the list's two families, and each stood under the plain sign, the dots. They are on a board now, by their turn,
  // under the marks the rosettes' and the wallpapers' trays have for the same turns: the comma, the lens.
  const fr = traysOf(tree.cats.find((c) => c.id === 'friezes'));
  assert.deepEqual(fr.map((t) => [t.id, t.sign, t.says, t.at, t.lines.map((l) => l.map((e) => (e ? e.sig : '-')).join(' '))]), [
    ['none', 'turn1', 'No turn', 'bottom', ['∗∞∞ ∞∗', '∞∞ ∞×']], ['half', 'turn2', 'A half turn', 'bottom', ['∗22∞ 2∗∞', '22∞ -']],
  ]);
  // (the same turn, the same sign and the same name on the three flat kinds' boards)
  for (const kind of ['rosettes', 'wallpapers']) {
    const by = new Map(BOARDS[kind].map((t) => [t.sign, t.says]));
    for (const t of fr) assert.equal(by.get(t.sign), t.says, `${kind}: ${t.sign}`);
  }
  // (and the two marks are what they stand for: a half turn about the sign's middle brings the lens back and not
  // the comma, "which no turn but the full one brings back")
  const turned = (pts) => pts.map(([x, y]) => [24 - x, 24 - y]);
  const same = (a, b) => a.length === b.length && a.every((p) => b.some((q) => Math.abs(p[0] - q[0]) < 1e-9 && Math.abs(p[1] - q[1]) < 1e-9));
  const lens = pathPoints(SIGNS.turn2[0][1].d), comma = pathPoints(SIGNS.turn1[0][1].d);
  assert.ok(same(lens, turned(lens)), 'the lens, turned half a turn');
  assert.ok(!same(comma, turned(comma)), 'the comma, turned half a turn');
  // (a kind no board knows still gets plain trays, a family of the list on each: traysOf, tried below)
});

test('the rules of a tray: mirrors in the upper line, a group over its own rotations, a solid or a turn or a polygon to a tray', () => {
  for (const c of tree.cats) {
    const trays = traysOf(c);
    for (const t of trays) {
      const what = `${c.id}/${t.id}`;
      if (t.lines.length === 2) {
        for (const e of t.lines[0].filter(Boolean)) assert.ok(mirrored(e), `${what}: ${e.sig} has no mirror, and stands in the upper line`);
        for (const e of t.lines[1].filter(Boolean)) assert.ok(!mirrored(e), `${what}: ${e.sig} has a mirror, and stands in the lower line`);
      } else {
        const all = t.lines[0].filter(Boolean);
        assert.ok(all.every(mirrored) || !all.some(mirrored), what + ': a line of both');
        assert.equal(t.at, all.every(mirrored) ? 'top' : 'bottom', what + ': beside a taller tray, level with the line its groups belong to');
      }
    }
    // (∗S stands straight over S wherever the kind has both: a group over its rotations)
    const place = new Map();
    trays.forEach((t) => t.lines.forEach((l, li) => l.forEach((e, ci) => { if (e) place.set(e.sig, { tray: t.id, line: li, col: ci, lines: t.lines.length }); })));
    let pairs = 0;
    for (const e of c.entries) {
      const over = place.get('∗' + e.sig);
      if (!over) continue;
      const mine = place.get(e.sig);
      pairs++;
      assert.deepEqual([over.tray, over.col, over.line, mine.line], [mine.tray, mine.col, 0, 1], `${c.id}: ∗${e.sig} is not straight over ${e.sig}`);
    }
    assert.ok(pairs >= (c.id === 'funnels-schottky' ? 0 : 1), c.id + ': no such pair');
  }
  const trayOf = (cat, sig) => { const c = tree.cats.find((x) => x.id === cat); const t = traysOf(c).find((x) => x.lines.flat().some((e) => e && e.sig === sig)); assert.ok(t, `${cat}: ${sig} is on no tray`); return t.id; };
  // The spheres, by their solid (3∗2, the pyritohedral group, has the tetrahedron's rotations).
  for (const [sig, tray] of [['∗532', 'icosahedron'], ['532', 'icosahedron'], ['∗432', 'cube'], ['432', 'cube'], ['∗332', 'tetrahedron'], ['332', 'tetrahedron'], ['3∗2', 'tetrahedron'], ['∗222', 'prisms'], ['222', 'prisms'], ['∗223', 'prisms'], ['223', 'prisms'], ['∗226', 'prisms'], ['226', 'prisms'], ['2∗2', 'antiprisms'], ['2∗3', 'antiprisms'], ['2×', 'antiprisms'], ['3×', 'antiprisms'], ['∗225', 'pentagonal'], ['225', 'pentagonal'], ['∗', 'plain'], ['2∗', 'plain'], ['∗22', 'plain'], ['∗33', 'plain'], ['×', 'plain'], ['1', 'plain'], ['22', 'plain'], ['33', 'plain']]) assert.equal(trayOf('spherical', sig), tray, sig);
  // The rosettes, by their turn, from none to an eighth: one tray a turn, the one with mirrors over the one without.
  const rose = tree.cats.find((c) => c.id === 'rosettes');
  for (const e of rose.entries) assert.equal(trayOf('rosettes', e.sig), ['', 'one', 'half', 'third', 'quarter', 'fifth', 'sixth', 'seventh', 'eighth'][classifySignature(parseSignature(e.ascii)).n], e.sig);
  assert.deepEqual(traysOf(rose).map((t) => [t.sign, t.lines.map((l) => l.map((e) => e.sig).join(' '))]), [
    ['turn1', ['∗•', '•']], ['turn2', ['∗2•', '2•']], ['turn3', ['∗3•', '3•']], ['turn4', ['∗4•', '4•']], ['turn5', ['∗5•', '5•']], ['turn6', ['∗6•', '6•']], ['turn7', ['∗7•', '7•']], ['turn8', ['∗8•', '8•']],
  ]);
  // The friezes, by their turn: a 2 in the symbol is a half turn.
  const frz = tree.cats.find((c) => c.id === 'friezes');
  assert.equal(frz.entries.length, 7);
  for (const e of frz.entries) assert.equal(trayOf('friezes', e.sig), /2/.test(e.sig) ? 'half' : 'none', e.sig);
  // The wallpapers, by their highest turn: the first digit above 1 that the symbol has is that turn (6, 4, 3, 2), and a symbol with no digit has none.
  const turnOf = (sig) => { const d = [...sig].filter((ch) => /[2-9]/.test(ch)).map(Number); return d.length ? Math.max(...d) : 1; };
  const wall = tree.cats.find((c) => c.id === 'wallpapers');
  for (const e of wall.entries) assert.equal(trayOf('wallpapers', e.sig), { 6: 'sixth', 4: 'quarter', 3: 'third', 2: 'half', 1: 'none' }[turnOf(e.sig)], e.sig);
  // The hyperbolic triangles, by the tiling by regular polygons they belong to.
  for (const [sig, tray] of [['∗237', 'heptagons'], ['237', 'heptagons'], ['∗238', 'octagons'], ['∗238c', 'octagons'], ['238', 'octagons'], ['∗248', 'octagons'], ['248', 'octagons'], ['∗288', 'octagons'], ['288', 'octagons'], ['2,3,30', 'thirty'], ['∗245', 'pentagons'], ['∗335', 'pentagons'], ['∗552', 'pentagons'], ['245', 'pentagons'], ['335', 'pentagons'], ['552', 'pentagons'], ['∗642', 'hexagons'], ['642', 'hexagons'], ['4∗3', 'hexagons'], ['2∗32', 'hexagons'], ['∗3333', 'hexagons'], ['∗433', 'quartets'], ['3∗4', 'quartets'], ['433', 'quartets'], ['337', 'quartets']]) assert.equal(trayOf('hyperbolic-triangles', sig), tray, sig);
  // The cusped ones: the Hecke groups 2 q ∞ on one tray, in the order of q, and congruence subgroups & roomy ones on theirs.
  const hecke = traysOf(tree.cats.find((c) => c.id === 'modular-cusped')).find((t) => t.id === 'hecke');
  assert.deepEqual(hecke.lines[1].map((e) => e.sig), ['23∞', '24∞', '25∞', '26∞']);
  for (const [sig, tray] of [['33∞', 'congruence'], ['2∞∞', 'congruence'], ['3∞∞', 'congruence'], ['22∞∞', 'roomy'], ['o∞∞', 'handles'], ['o∞∞∞', 'handles']]) assert.equal(trayOf('modular-cusped', sig), tray, sig);
  // The funnels, by what else the surface has; the closed surfaces likewise.
  for (const [sig, tray] of [['ff', 'funnels'], ['fff', 'funnels'], ['ffff', 'funnels'], ['∗∗∗', 'funnels'], ['∗|∗|∗', 'funnels'], ['ff∞', 'cusps'], ['f∞∞', 'cusps'], ['22f', 'cones'], ['23f', 'cones'], ['222f', 'cones'], ['2f∗', 'cones'], ['of', 'handles'], ['off', 'handles'], ['oof', 'handles']]) assert.equal(trayOf('funnels-schottky', sig), tray, sig);
  for (const [sig, tray] of [['oo', 'handles'], ['ooo', 'handles'], ['oooo', 'handles'], ['ooooooo', 'handles'], ['3333', 'pillow3'], ['∗2223', 'quads'], ['∗2225', 'quads'], ['∗2233', 'quads'], ['2223', 'quads'], ['2225', 'quads'], ['2233', 'quads'], ['∗22222', 'polygons'], ['∗222222', 'polygons'], ['22222', 'polygons'], ['222222', 'polygons'], ['o∗∗', 'coned'], ['∗∗××', 'coned'], ['o2', 'coned'], ['o22', 'coned'], ['o33', 'coned'], ['∗22∗', 'crossed'], ['23∗', 'crossed'], ['23×', 'crossed'], ['×××', 'crossed']]) assert.equal(trayOf('surfaces-moduli', sig), tray, sig);
  // (∗|∗|∗ stands over fff, which is two of it)
  const funnels = traysOf(tree.cats.find((c) => c.id === 'funnels-schottky')).find((t) => t.id === 'funnels');
  assert.equal(funnels.lines[0].findIndex((e) => e && e.sig === '∗|∗|∗'), funnels.lines[1].findIndex((e) => e && e.sig === 'fff'));
});

test('what a tray is called is true of every surface that lies on it: the tiling it belongs to, the turn it has, the parts it is made of', () => {
  let said = 0;
  const rest = new Set();
  for (const t of [...tree.cats.flatMap(traysOf), ...CATALOG_TABS.flatMap((tab) => quickTrays(tab, tree.entries))]) for (const e of t.lines.flat().filter(Boolean)) {
    const fault = trayFault(t.says, e.ascii);
    if (fault === null) { rest.add(t.says); continue; }
    said++;
    assert.equal(fault, '', `${e.sig} on "${t.says}"`);
  }
  assert.ok(said >= 100, `${said} surfaces asked`);
  // (what these say is for an eye to read: a new name is counted above, or is read beside its surfaces before it stands here)
  assert.deepEqual([...rest], ['The icosahedron and the dodecahedron', 'The cube and the octahedron', 'The tetrahedron', 'Prisms', 'Antiprisms and rotoreflections', 'The pentagonal prism', 'Modular subgroups with cone points',
    'A pillow with cusps, or with a crown that reaches infinity', 'A handle with cusps, or with a crown that reaches infinity', 'Four cones of order 3 on a sphere', 'Quadrilaterals and four-cone pillows', 'Two mirrors, or a handle with cone points',
    'A brick, a tennis ball, the pillow and the projective plane', 'Escher’s Circle Limits, I to IV', 'Regular tilings: hexagons, pentagons, octagons', 'The triangles of Hurwitz, Bolza and Bring', 'The modular surface and the ideal triangle', 'Closed surfaces, a punctured torus and a pillow']);
  // (and the question can tell: names that trays had until Thu 24 Dec 2026, and names of now beside a surface that is not theirs)
  for (const [says, sig] of [['Pentagons, four at a corner', '335'], ['Quadrilaterals, three at a corner', '337'], ['Quadrilaterals, three at a corner', '433'], ['Funnels and nothing else', '***'], ['Funnels and nothing else', '*|*|*'], ['A fifth of a turn', '337'], ['No turn', '3*3'],
    ['One axis or none', '222'], ['One axis or none', '2*2'], ['Cusps and mirrors', '222'], ['Two turns and a cusp', '2ii'], ['Two turns and a cusp', '222i'], ['Five or six corners', '2223'], ['Five or six corners', '*2223']]) assert.ok(trayFault(says, sig), `${sig} on "${says}"`);
});

test('a list that grows, or loses a group, still has every group on a tray', () => {
  const E = (id, sig = id) => ({ id, sig });
  // (a kind the table does not know: a family of the list to a tray, in lines of four, under the plain sign)
  const made = traysOf({ id: 'a-kind-of-next-year', entries: [], subs: [{ id: 'a', title: 'A', entries: ['2', '3', '4', '5', '6'].map((x) => E(x)) }, { id: 'b', title: 'B', entries: [E('7')] }] });
  assert.deepEqual(made.map((t) => [t.id, t.sign, t.says, t.cols, t.n, t.lines.map((l) => l.map((e) => e.sig).join(' '))]), [
    ['more-a', 'dots', 'A', 4, 5, ['2 3 4 5', '6']], ['more-b', 'dots', 'B', 1, 1, ['7']],
  ]);
  // (a kind the table knows, with a group it does not: the table's trays, then that group on a tray of its family)
  const sph = tree.cats.find((c) => c.id === 'spherical'), extra = E('star-227', '∗227');
  const grown = traysOf({ ...sph, entries: [...sph.entries, extra], subs: sph.subs.map((x, i) => (i ? x : { ...x, entries: [...x.entries, extra] })) });
  assert.deepEqual(grown.map((t) => t.id), [...BOARDS.spherical.map((t) => t.id), 'more-' + sph.subs[0].id]);
  assert.deepEqual(grown[grown.length - 1].lines, [[extra]]);
  // (a group the list has dropped leaves its place; a line with nothing left goes, and so does a tray)
  const less = (drop) => traysOf({ ...sph, entries: sph.entries.filter((e) => !drop.includes(e.sig)), subs: sph.subs.map((x) => ({ ...x, entries: x.entries.filter((e) => !drop.includes(e.sig)) })) });
  const noIco = less(['∗532']).find((t) => t.id === 'icosahedron');
  assert.deepEqual(noIco.lines.map((l) => l.map((e) => (e ? e.sig : '')).join(' ')), ['532']);
  assert.ok(!less(['∗532', '532']).some((t) => t.id === 'icosahedron'), 'a tray with no group left');
  assert.deepEqual(traysOf({ id: 'spherical', entries: [], subs: [] }), []);
});

test('a symbol\'s width decides how large its letters are, and every symbol of the list has letters to fit a key', () => {
  assert.equal(sigWidth('532'), 3);
  assert.equal(sigWidth('∗532'), 3.9);
  assert.equal(sigWidth('*532'), 3.9, 'an asterisk as the star');
  assert.equal(sigWidth('∞∞∞∞'), 6.2);
  assert.equal(sigWidth('2,3,13'), 5);
  assert.equal(sigWidth('∗|∗|∗'), 3.7);
  assert.equal(sigWidth('fff'), 2.1);
  assert.equal(sigWidth('○'), 1.4);
  assert.equal(sigWidth('•'), 0.6, 'a rosette\'s dot is narrow');
  assert.equal(sigWidth('∗5•'), 2.5);
  assert.equal(widthClass('∗5•'), 3);
  assert.equal(sigWidth(''), 0);
  assert.equal(widthClass('3'), 3);
  assert.equal(widthClass('532'), 3);
  assert.equal(widthClass('∗532'), 4);
  assert.equal(widthClass('2,3,13'), 5);
  assert.equal(widthClass('222222'), 6);
  assert.equal(widthClass('ooooooo'), 7);
  assert.equal(widthClass('oooooooooooo'), 8, 'never past the smallest letters');
  // (the list's symbols are of these characters; another one would have a width of 1 until it is looked at)
  const known = new Set('0123456789,fo|×∗∞○•c');
  for (const e of FAMOUS.entries) {
    for (const ch of e.sig) assert.ok(known.has(ch), `${e.id}: the symbol ${e.sig} has a character sigWidth was not told of: ${ch}`);
    const k = widthClass(e.sig);
    assert.ok(k >= 3 && k <= 7, `${e.id}: ${e.sig} is of class ${k}`);
    assert.ok(sigWidth(e.sig) <= k + 0.05, `${e.id}: ${e.sig} is wider than its class`);
  }
  // (page.css has letters for every class: the size of a key's letters, as a part of the key, times the widest
  //  symbol of the class, is no more than nine tenths of the key, a digit being 0.6 of its size wide)
  const part = { 3: 0.36 };
  for (const k of [4, 5, 6, 7, 8]) {
    const m = css.match(new RegExp(`\\.famous-tile\\[data-w="${k}"\\] \\{ font-size: calc\\(var\\(--tile, 60px\\) \\* ([0-9.]+)\\); \\}`));
    assert.ok(m, `page.css sets the letters of class ${k}`);
    part[k] = Number(m[1]);
  }
  assert.match(css, /\.famous-tile \{[^}]*font-size: calc\(var\(--tile, 60px\) \* 0\.36\)/, 'the letters of class 3');
  for (const k of [3, 4, 5, 6, 7, 8]) assert.ok(part[k] * k * 0.6 <= 0.9, `class ${k}: ${k} digits at ${part[k]} of the key are ${(part[k] * k * 0.6).toFixed(2)} of its width`);
  for (const k of [4, 5, 6, 7, 8]) assert.ok(part[k] < part[k - 1], `class ${k} has smaller letters than class ${k - 1}`);
});

/** How wide a row of trays is, and how tall the rows of a layout are, by the measures page.css draws them with. */
const rowWide = (trays, row, key) => row.trays.reduce((a, i) => a + trays[i].cols * key + (trays[i].cols - 1) * TRAY.gap + 2 * TRAY.pad, 0) + TRAY.between * (row.trays.length - 1);
const rowsTall = (L, key) => L.rows.reduce((a, row) => a + TRAY.lift + TRAY.head + row.lines * key + (row.lines - 1) * TRAY.gap + TRAY.foot, 0) + TRAY.between * (L.rows.length - 1);

test('the boards fit their room: two bags a row on a phone, four where it is wide, each row in the middle; the trays in rows that let a key be largest', () => {
  // (eight bags since the rosettes have theirs: two full rows of four, or four of two)
  assert.equal(tree.cats.length, 8);
  assert.deepEqual(bagLayout(332, 560), { cols: 2, rows: 4, lines: [2, 2, 2, 2], bagW: 160, bagH: 131, mini: 12.5 });
  assert.deepEqual(bagLayout(672, 376), { cols: 4, rows: 2, lines: [4, 4], bagW: 159, bagH: 168, mini: 12.4 });
  assert.deepEqual(bagLayout(700, 280), { cols: 4, rows: 2, lines: [4, 4], bagW: 166, bagH: 134, mini: 12.9 });
  assert.deepEqual(bagLayout(420, 648), { cols: 2, rows: 4, lines: [2, 2, 2, 2], bagW: 204, bagH: 153, mini: 15 });
  assert.deepEqual(bagLayout(672, 376, 7).lines, [4, 3], 'seven, as the list was');
  assert.deepEqual([rowsOf(7, 4), rowsOf(7, 2), rowsOf(8, 4), rowsOf(0, 4)], [[4, 3], [2, 2, 2, 1], [4, 4], []]);
  assert.deepEqual(GAP, { bag: 12 });
  assert.deepEqual([BAG_MIN, BAG_MAX], [118, 168]);
  assert.deepEqual(bagLayout(332, 376), { cols: 2, rows: 4, lines: [2, 2, 2, 2], bagW: 160, bagH: 118, mini: 12.5 }, 'a room too low: the bags keep their least height, and the board scrolls');
  // (a symbol in a bag is a key a third of what the bag's edge, 9 px at each side, and its two gaps of 4 px leave)
  assert.match(css, /\.famous-bag \{[^}]*gap: 4px;[^}]*padding: 9px;/);
  assert.ok((BAG_MIN - 2 * 9 - 2 * 4) / 3 >= 30, 'a symbol in the lowest bag is 30 px tall or more');
  assert.deepEqual(TRAY, { gap: 6, pad: 9, head: 28, lift: 18, foot: 9, between: 10, min: 44, max: 68 });
  // (page.css has the same measures)
  assert.match(css, /\.famous-board\[data-level="0"\] \{[^}]*gap: 12px; \}/);
  assert.match(css, /\.famous-bag-row \{[^}]*justify-content: center; gap: 12px;[^}]*\}/, 'a row of bags stands in the middle');
  assert.match(css, /\.famous-board\[data-level="1"\] \{[^}]*gap: 10px; \}/, 'between two rows of trays');
  assert.match(css, /\.famous-row \{[^}]*gap: 10px; padding-top: 18px; \}/, 'between two trays, and the room over a row for the signs');
  assert.match(css, /\.famous-tray \{[^}]*grid-template-columns: repeat\(var\(--tc, 1\), var\(--tile, 60px\)\); grid-template-rows: repeat\(var\(--tl, 1\), var\(--tile, 60px\)\); gap: 6px; padding: 28px 9px 9px;/);
  assert.match(css, /\.famous-mark \{[^}]*top: -18px; width: 38px; height: 38px; margin-left: -19px;/, 'a tray\'s sign stands 18 px out over it');
  assert.match(css, /\.famous-tray\[data-at="bottom"\] \{ align-self: flex-end; \}/);
  assert.ok(!/\.famous-(fam|line)\b/.test(css), 'the rows of keys are gone from page.css');
  const by = (id) => traysOf(tree.cats.find((c) => c.id === id));
  const cut = (L) => L.rows.map((row) => row.trays.join('+') + '/' + row.lines);
  // (a sheet on a phone 448 px wide; on a desk; on a small phone)
  assert.deepEqual([trayLayout(420, 648, by('spherical')).key, cut(trayLayout(420, 648, by('spherical')))], [68, ['0+1+2/2', '3+4/2', '5+6/2']]);
  assert.deepEqual([trayLayout(420, 648, by('wallpapers')).key, cut(trayLayout(420, 648, by('wallpapers')))], [68, ['0+1/2', '2/2', '3+4/2']]);
  assert.deepEqual([trayLayout(672, 376, by('rosettes')).key, cut(trayLayout(672, 376, by('rosettes')))], [61, ['0+1+2+3/2', '4+5+6+7/2']], 'the eight trays of the rosettes in two rows where it is wide');
  // (the friezes' two trays, on a board since his note of Sun 6 Dec 2026, 22:03: side by side, also on a small phone)
  assert.deepEqual([trayLayout(332, 480, by('friezes')).key, cut(trayLayout(332, 480, by('friezes')))], [68, ['0+1/2']], 'the friezes\' two trays side by side on a small phone, their keys as large as a key is');
  assert.deepEqual([trayLayout(672, 376, by('friezes')).key, cut(trayLayout(672, 376, by('friezes')))], [68, ['0+1/2']]);
  assert.deepEqual([trayLayout(420, 648, by('hyperbolic-triangles')).key, cut(trayLayout(420, 648, by('hyperbolic-triangles')))], [68, ['0+1/2', '2+3/2', '4+5/2']]);
  assert.deepEqual([trayLayout(672, 376, by('hyperbolic-triangles')).key, cut(trayLayout(672, 376, by('hyperbolic-triangles')))], [61, ['0+1+2/2', '3+4+5/2']]);
  assert.deepEqual([trayLayout(672, 376, by('funnels-schottky')).key, cut(trayLayout(672, 376, by('funnels-schottky')))], [68, ['0+1+2/2', '3/1']]);
  assert.deepEqual([trayLayout(332, 480, by('modular-cusped')).key, cut(trayLayout(332, 480, by('modular-cusped')))], [46, ['0/2', '1+2/2', '3+4/2']]);
  assert.deepEqual([trayLayout(332, 480, by('surfaces-moduli')).key, cut(trayLayout(332, 480, by('surfaces-moduli')))], [53, ['0+1/1', '2+3/2', '4+5/2']]);
  assert.deepEqual(trayLayout(500, 500, []), { key: 68, rows: [], fits: true });
  const rooms = [];
  for (let w = 292; w <= 700; w += 17) for (let h = 240; h <= 760; h += 26) rooms.push([w, h]);
  for (const [w, h] of rooms) {
    const B = bagLayout(w, h), what = `the bags in a room of ${w} by ${h}: ${JSON.stringify(B)}`;
    assert.equal(B.cols, w >= 540 ? 4 : 2, what);
    assert.equal(B.lines.reduce((a, b) => a + b, 0), 8, what);
    assert.equal(B.lines.length, B.rows, what);
    assert.ok(B.bagW * B.cols + GAP.bag * (B.cols - 1) <= w, what);
    assert.ok(B.bagH >= BAG_MIN && B.bagH <= BAG_MAX && B.mini >= 10.5 && B.mini <= 15, what);
    const tall = B.rows * B.bagH + GAP.bag * (B.rows - 1);
    if (h >= B.rows * BAG_MIN + GAP.bag * (B.rows - 1)) assert.ok(tall <= h, what + ': the board is taller than its room');
    for (const c of tree.cats.filter((x) => hasMore(x))) {
      const trays = traysOf(c), L = trayLayout(w, h, trays), say = `${c.id} in a room of ${w} by ${h}: ${JSON.stringify(L)}`;
      // (the trays keep their order, each in one row; a row is as many lines tall as its tallest tray)
      assert.deepEqual(L.rows.flatMap((row) => row.trays), trays.map((_, i) => i), say);
      for (const row of L.rows) assert.equal(row.lines, Math.max(...row.trays.map((i) => trays[i].lines.length)), say);
      assert.ok(Number.isInteger(L.key) && L.key >= TRAY.min && L.key <= TRAY.max, say);
      // (no row is wider than the room, whether the board fits or scrolls)
      for (const row of L.rows) assert.ok(rowWide(trays, row, L.key) <= w, say + ': a row is wider than its room');
      if (L.fits) {
        assert.ok(rowsTall(L, L.key) <= h, say + `: the rows are ${rowsTall(L, L.key)} px tall`);
        // (and the keys are as large as this cut lets them be: a pixel more and a row would leave the room)
        if (L.key < TRAY.max) assert.ok(rowsTall(L, L.key + 1) > h || L.rows.some((row) => rowWide(trays, row, L.key + 1) > w), say + ': the keys could be larger');
        // (no worse than the two plainest cuts: a tray to a row, and all in one row)
        for (const rows of [trays.map((t, i) => ({ trays: [i], lines: t.lines.length })), [{ trays: trays.map((_, i) => i), lines: Math.max(...trays.map((t) => t.lines.length)) }]]) {
          const P = { rows };
          let k = TRAY.max;
          while (k >= TRAY.min && (rowsTall(P, k) > h || rows.some((row) => rowWide(trays, row, k) > w))) k--;
          assert.ok(L.key >= k, say + `: ${rows.length} rows would let a key be ${k}`);
        }
      } else {
        assert.equal(L.key, TRAY.min, say);
        // (it scrolls only where it must: no cut of these trays has keys of TRAY.min in this room; tried on the plainest two)
        assert.ok(rowsTall({ rows: trays.map((t) => ({ trays: [0], lines: t.lines.length })) }, TRAY.min) > h, say + ': a tray to a row would fit');
      }
    }
  }
  // (on the phones he holds, every kind's trays are in sight at once, with nothing to scroll: a room of 332 by 480
  //  is a sheet on a screen 360 px wide and 620 px tall)
  for (const c of tree.cats) {
    const L = trayLayout(332, 480, traysOf(c));
    assert.ok(L.fits && L.key >= 46, `${c.id}: ${JSON.stringify(L)}`);
  }
});

test('what is filled can be read: white on a fill as deep as its hue needs, dark on a yellow, 4.5 to 1 or better', () => {
  const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-3, `${what}: ${a} is not ${b}`);
  near(luminance(0, 0, 1), 1, 'white');
  near(luminance(77, 0, 0), 0, 'black');
  near(luminance(0, 1, 0.5), 0.2126, 'red');
  near(luminance(120, 1, 0.5), 0.7152, 'green');
  near(luminance(240, 1, 0.5), 0.0722, 'blue');
  near(luminance(-120, 1, 0.5), 0.0722, 'a hue below nought');
  near(luminance(480, 1, 0.5), 0.7152, 'a hue past the full turn');
  const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  // (the numbers page.css fills with: the light theme's saturation; from 5 % above the hue's own lightness to 5 %
  //  below it, so the letters, in the middle, stand on that lightness itself; the dark theme's two ends)
  const pct = (name, rule) => { const m = rule.match(new RegExp(`${name}: ([0-9.]+)%`)); assert.ok(m, name); return Number(m[1]) / 100; };
  const lightRule = css.match(/\n\.famous \{[^}]*\}/)[0], darkRule = css.match(/:root\[data-theme="dark"\] \.famous \{[^}]*\}/)[0];
  const sat = pct('--f-on-s', lightRule), dSat = pct('--f-on-s', darkRule), dA = pct('--f-on-a', lightRule), dB = pct('--f-on-b', lightRule);
  assert.equal(sat, 0.74, 'deepOf\'s own saturation is the stylesheet\'s');
  const up = css.split('(var(--on-l, 40%) + 5%)').length - 1, down = css.split('(var(--on-l, 40%) - 5%)').length - 1;
  assert.ok(up >= 4 && up === down, `the fills go as far above --on-l as below it (${up} above, ${down} below)`);
  assert.ok(!/var\(--on-l, 40%\) [+-] (?!5%|16%)\d/.test(css), 'a fill with another step than 5 % (or the low edge\'s 16 %)');
  // (a family turns its kind's hue in a bag, a tray on an open board: every hue that is filled is tried)
  assert.equal(TRAY_TURN, FAMILY_TURN * 3, 'the last tray is turned as far as a fourth family');
  for (const c of tree.cats) {
    const n = hasMore(c) ? traysOf(c).length : 0;
    const turns = new Set([...c.subs.map((_, k) => FAMILY_TURN * Math.min(3, k)), ...Array.from({ length: n }, (_, i) => Math.round((TRAY_TURN / Math.max(1, n - 1)) * i))]);
    [...turns].forEach((turn) => {
      const hue = lookOf(c.id).hue + turn, f = fillOf(hue), what = `${c.id}, turned ${turn} (hue ${hue}, filled at ${f.light} %)`;
      const ink = f.ink === 100 ? 1 : luminance(hue, 0.7, f.ink / 100);
      assert.ok(ratio(ink, luminance(hue, sat, f.light / 100)) >= 4.5, what + ': ' + ratio(ink, luminance(hue, sat, f.light / 100)).toFixed(2));
      // (and at the fill's far corner, the lightest for white letters and the darkest for dark ones, 3 to 1)
      assert.ok(ratio(ink, luminance(hue, sat, (f.light + (f.ink === 100 ? 5 : -5)) / 100)) >= 3, what + ', at its corner');
      assert.ok(f.light >= 25 && f.light <= 56, what);
      // (the dark theme fills light, with dark letters, whatever the hue)
      const dInk = luminance(hue, 0.7, 0.07);
      assert.ok(ratio(dInk, luminance(hue, dSat, (dA + dB) / 2)) >= 4.5, what + ', in the dark');
      assert.ok(ratio(dInk, luminance(hue, dSat, dB)) >= 3, what + ', in the dark, at its corner');
    });
  }
  // (a green is lighter to the eye than a blue, so it is filled deeper; nothing is filled paler than 56 %)
  assert.ok(deepOf(140) < deepOf(212) - 10);
  for (let h = 0; h < 360; h += 7) { const d = deepOf(h); assert.ok(d >= 10 && d <= 56, `${h}: ${d}`); }
  // (the yellows, amber to lime, are filled bright with dark letters: as deep as white needs they are mud)
  assert.deepEqual(fillOf(44), { light: 50, ink: 12 });
  assert.deepEqual(fillOf(58), { light: 50, ink: 12 });
  assert.deepEqual(fillOf(44 - 360), fillOf(44));
  assert.equal(fillOf(212).ink, 100);
  assert.equal(fillOf(22).ink, 100);
  assert.equal(fillOf(140).ink, 100);
  assert.equal(fillOf(212).light, deepOf(212));
});

test('Apple Pencil taps on catalog keys survive touchmove micro-jitter and fire once via pointerup fallback', () => {
  class FakeEl {
    constructor(tag, cls = '') {
      this.tagName = tag;
      this.className = cls;
      this.dataset = {};
      this.attrs = {};
      this.children = [];
      this.parent = null;
      this.listeners = new Map();
      this.style = { setProperty() {}, removeProperty() {} };
      this.scrollHeight = 400;
      this.clientHeight = 400;
      this.clientWidth = 600;
      this.scrollTop = 0;
      this.hidden = false;
      this.open = false;
      this.disabled = false;
      this.isConnected = true;
    }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k] ?? null; }
    removeAttribute(k) { delete this.attrs[k]; }
    append(...nodes) { for (const n of nodes) { if (n && typeof n === 'object') { n.parent = this; this.children.push(n); } } }
    appendChild(n) { this.append(n); return n; }
    replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
    addEventListener(type, fn) { if (!this.listeners.has(type)) this.listeners.set(type, []); this.listeners.get(type).push(fn); }
    dispatch(type, ev) {
      ev.target = ev.target || this;
      for (const fn of this.listeners.get(type) || []) fn(ev);
      if (this.parent) this.parent.dispatch(type, ev);
    }
    matches(sel) {
      return sel.split(',').some((s) => {
        const cls = s.trim().replace(/^\./, '');
        return this.className.split(/\s+/).includes(cls);
      });
    }
    closest(sel) {
      let cur = this;
      while (cur) { if (cur.matches(sel)) return cur; cur = cur.parent; }
      return null;
    }
    querySelectorAll(sel) {
      const out = [];
      const walk = (n) => { for (const c of n.children) { if (c.matches(sel)) out.push(c); walk(c); } };
      walk(this);
      return out;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    showModal() { this.open = true; }
    close() { this.open = false; }
    focus() {}
  }

  const prevDoc = globalThis.document;
  const prevEl = globalThis.Element;
  const prevGcs = globalThis.getComputedStyle;
  globalThis.Element = FakeEl;
  globalThis.getComputedStyle = () => ({ paddingLeft: '14px', paddingRight: '14px', paddingTop: '6px', paddingBottom: '16px' });
  globalThis.document = {
    createElement: (tag) => new FakeEl(tag),
    createElementNS: (_ns, tag) => new FakeEl(tag),
    getElementById: () => null,
    activeElement: null,
  };
  try {
    const dlg = new FakeEl('dialog', 'famous');
    const body = new FakeEl('div', 'famous-body');
    const board = new FakeEl('div', 'famous-board');
    const back = new FakeEl('button', 'famous-back');
    const shut = new FakeEl('button', 'famous-shut');
    const head = new FakeEl('div', 'famous-head');
    body.append(board);
    head.append(back, shut);
    dlg.append(head, body);

    const chosen = [];
    const sheet = createFamous(
      { dialog: dlg, body, head, list: board, back, close: shut },
      { read, current: () => '3333', onChoose: (e) => chosen.push(e.id) },
    );
    sheet.open();
    const firstMini = board.querySelector('.famous-mini');
    assert.ok(firstMini && firstMini.dataset.id, 'catalog renders mini keys');

    // 1. Sub-slop touchmove (2 px Apple Pencil jitter) must NOT call preventDefault()
    let prev1 = false;
    firstMini.dispatch('touchstart', { touches: [{ clientX: 100, clientY: 100 }] });
    firstMini.dispatch('touchmove', { touches: [{ clientX: 102, clientY: 101 }], preventDefault() { prev1 = true; } });
    assert.equal(prev1, false, '2 px touchmove micro-jitter must not cancel click synthesis');

    // 2. Real drag (> 8 px) DOES still call preventDefault() to stop background scroll bounce
    let prev2 = false;
    firstMini.dispatch('touchmove', { touches: [{ clientX: 100, clientY: 120 }], preventDefault() { prev2 = true; } });
    assert.equal(prev2, true, '20 px drag on non-scrollable sheet still prevents page bounce');
    firstMini.dispatch('touchend', { touches: [] });

    // 3. Pen pointerdown -> pointerup chooses the key even when WebKit omits click, and dedupes any follow-up click
    firstMini.dispatch('pointerdown', { pointerType: 'pen', isPrimary: true, pointerId: 7, clientX: 100, clientY: 100 });
    firstMini.dispatch('pointerup', { pointerType: 'pen', isPrimary: true, pointerId: 7, clientX: 101.5, clientY: 102 });
    assert.deepEqual(chosen, [firstMini.dataset.id], 'Apple Pencil tap selects group on pointerup');
    firstMini.dispatch('click', {});
    assert.deepEqual(chosen, [firstMini.dataset.id], 'synthesized follow-up click is deduplicated');
  } finally {
    globalThis.document = prevDoc;
    globalThis.Element = prevEl;
    globalThis.getComputedStyle = prevGcs;
  }
});

test('T1.9e: catalog glide emits glide-done telemetry with 1st/2nd-half frame timing, blurChanges, dearTripped, and timedOut', () => {
  const anims = [];
  class FakeEl {
    constructor(tag, cls = '') {
      this.tagName = tag.toUpperCase();
      this.className = cls;
      this.classList = {
        add: (...c) => { this.className = [...new Set([...this.className.split(/\s+/).filter(Boolean), ...c])].join(' '); },
        remove: (...c) => { this.className = this.className.split(/\s+/).filter((x) => x && !c.includes(x)).join(' '); },
        toggle: (c, on) => { if (on) this.classList.add(c); else this.classList.remove(c); },
      };
      this.dataset = {};
      this.attrs = {};
      this.children = [];
      this.childNodes = this.children;
      this.parent = null;
      this.listeners = new Map();
      this.style = { setProperty() {}, removeProperty() {}, transform: '', transition: '', filter: '' };
      this.scrollHeight = 400;
      this.clientHeight = 400;
      this.clientWidth = 360;
      this.scrollTop = 0;
      this.hidden = false;
      this.open = false;
      this.disabled = false;
      this.isConnected = true;
    }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k] ?? null; }
    removeAttribute(k) { delete this.attrs[k]; }
    getBoundingClientRect() { return { left: 0, top: 0, width: 360, height: 400 }; }
    cloneNode() { return new FakeEl(this.tagName, this.className); }
    append(...nodes) { for (const n of nodes) { if (n && typeof n === 'object') { n.parent = this; this.children.push(n); } } }
    appendChild(n) { this.append(n); return n; }
    replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
    remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; }
    contains(node) { let c = node; while (c) { if (c === this) return true; c = c.parent; } return false; }
    addEventListener(type, fn) { if (!this.listeners.has(type)) this.listeners.set(type, []); this.listeners.get(type).push(fn); }
    dispatch(type, ev) {
      ev.target = ev.target || this;
      for (const fn of this.listeners.get(type) || []) fn(ev);
      if (this.parent) this.parent.dispatch(type, ev);
    }
    matches(sel) {
      return sel.split(',').some((s) => {
        const cls = s.trim().replace(/^\./, '');
        return this.className.split(/\s+/).includes(cls);
      });
    }
    closest(sel) {
      let cur = this;
      while (cur) { if (cur.matches(sel)) return cur; cur = cur.parent; }
      return null;
    }
    querySelectorAll(sel) {
      const out = [];
      const walk = (n) => { for (const c of n.children) { if (c.matches(sel)) out.push(c); walk(c); } };
      walk(this);
      return out;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    animate(_frames, opts) {
      const a = { id: '', currentTime: 0, duration: opts?.duration || 300, onfinish: null, cancel() {} };
      anims.push(a);
      return a;
    }
    showModal() { this.open = true; }
    close() { this.open = false; }
    focus() {}
  }

  const prevDoc = globalThis.document;
  const prevEl = globalThis.Element;
  const prevGcs = globalThis.getComputedStyle;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCaf = globalThis.cancelAnimationFrame;
  const rafQueue = new Map();
  let nextRafId = 1;

  globalThis.Element = FakeEl;
  globalThis.getComputedStyle = () => ({
    paddingLeft: '14px', paddingRight: '14px', paddingTop: '6px', paddingBottom: '16px', transform: 'none',
  });
  globalThis.document = {
    createElement: (tag) => new FakeEl(tag),
    createElementNS: (_ns, tag) => new FakeEl(tag),
    getElementById: () => null,
    activeElement: null,
  };
  globalThis.requestAnimationFrame = (cb) => {
    const id = nextRafId++;
    rafQueue.set(id, cb);
    return id;
  };
  globalThis.cancelAnimationFrame = (id) => rafQueue.delete(id);

  try {
    const dlg = new FakeEl('dialog', 'famous');
    const body = new FakeEl('div', 'famous-body');
    const board = new FakeEl('div', 'famous-board');
    const back = new FakeEl('button', 'famous-back');
    const shut = new FakeEl('button', 'famous-shut');
    const prev = new FakeEl('button', 'famous-prev');
    const next = new FakeEl('button', 'famous-next');
    const steps = new FakeEl('div', 'famous-steps');
    const head = new FakeEl('div', 'famous-head');
    body.append(board);
    steps.append(prev, next);
    head.append(back, steps, shut);
    dlg.append(head, body);

    const events = [];
    const sheet = createFamous(
      { dialog: dlg, body, head, list: board, back, steps, prev, next, close: shut },
      { read, current: () => '3333', onChoose: () => {}, onEvent: (ev) => events.push(ev) },
    );
    sheet.open();
    // Drill into first category bag via its .famous-sign button so next button slides between bags via glide()
    const signBtn = board.querySelector('.famous-sign');
    assert.ok(signBtn && signBtn.dataset.open, 'bags view renders .famous-sign openers');
    signBtn.dispatch('click', {});
    next.dispatch('click', {});
    assert.ok(anims.length > 0, 'bag transition started WAAPI glide');
    assert.equal(anims[0].id, 'orbiflow-glide', 'bag transition uses orbiflow-glide WAAPI id');

    const dur = anims[0].duration;
    const stepFrame = (nowMs, animTime) => {
      for (const a of anims) a.currentTime = animTime;
      const entries = [...rafQueue.entries()];
      rafQueue.clear();
      for (const [, cb] of entries) cb(nowMs);
    };
    // 1st half frames: frame 1 sets initial blur (changed = 100), frame 2 stalls 45 ms (> GLIDE.dear -> dearTripped = true)
    stepFrame(100, 10);
    stepFrame(145, dur * 0.25);
    stepFrame(161, dur * 0.40);
    // 2nd half frames with a 50 ms stall
    stepFrame(177, dur * 0.60);
    stepFrame(227, dur * 0.85);
    // Complete animation
    anims[0].onfinish();

    const doneEv = events.find((e) => e.kind === 'glide-done');
    assert.ok(doneEv, 'glide() must emit glide-done event on end()');
    assert.equal(doneEv.frames, 5);
    assert.ok(doneEv.half1MaxDtMs >= 44, `expected half1MaxDtMs >= 44, got ${doneEv.half1MaxDtMs}`);
    assert.ok(doneEv.half2MaxDtMs >= 49, `expected half2MaxDtMs >= 49, got ${doneEv.half2MaxDtMs}`);
    assert.equal(doneEv.half2Frames, 2);
    assert.ok(doneEv.blurChanges >= 1);
    assert.equal(doneEv.dearTripped, true);
    assert.equal(doneEv.timedOut, false);
  } finally {
    globalThis.document = prevDoc;
    globalThis.Element = prevEl;
    globalThis.getComputedStyle = prevGcs;
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.cancelAnimationFrame = prevCaf;
  }
});

test('entries with significant history (>= 3 events) carry story: true, render data-story="1" with a lifted ink (no dot), the others a thinner hand, and keyOfSig separates *2323 from *2233', () => {
  const stories = storyIdsOf();
  assert.equal(SIGNIFICANT_EVENTS, 3);
  assert.equal(stories.has('star-532'), true);
  assert.equal(stories.has('rosette-star-8'), true);
  assert.equal(stories.has('star-2223'), true);
  assert.equal(stories.has('rosette-7'), false);
  for (const e of FAMOUS.entries) {
    const hasStory = (CARDS[e.id]?.events?.length || 0) >= SIGNIFICANT_EVENTS;
    assert.equal(!!e.story, hasStory, `${e.id}: story flag matches CARDS events (${CARDS[e.id]?.events?.length || 0})`);
  }
  // (his note of Thu 10 Dec 2026, 17:31: no dot. The keys with a history have a lifted ink of their own, set by day
  //  and in both of the night's blocks; the others a thinner hand, in the ink every key had. No sign is faded: at 0.66
  //  of its ink every sign of the others read at under 4.5 to 1 against its key.)
  assert.doesNotMatch(css, /\[data-story="1"\]::after/);
  assert.match(css, /\.famous-mini\[data-live="1"\]\[data-story="1"\]:not\(\[aria-current="true"\]\),\s*\.famous-tile\[data-live="1"\]\[data-story="1"\]:not\(\[aria-current="true"\]\)\s*\{\s*color: hsl\(var\(--h\), var\(--f-story-s\), var\(--f-story-l\)\);\s*\}/);
  assert.match(css, /\.famous-mini\[data-live="1"\]:not\(\[data-story="1"\]\):not\(\[aria-current="true"\]\),\s*\.famous-tile\[data-live="1"\]:not\(\[data-story="1"\]\):not\(\[aria-current="true"\]\)\s*\{\s*font-weight: 500;\s*\}/);
  assert.equal((css.match(/--f-story-l: \d+%;/g) || []).length, 3);
  assert.doesNotMatch(css, /--f-plain/);
  assert.notEqual(keyOfSig(parseSignature('*2323')), keyOfSig(parseSignature('*2233')));
  assert.equal(keyOfSig(parseSignature('*452')), keyOfSig(parseSignature('*245')));

  class FakeEl {
    constructor(tag, cls = '') {
      this.tagName = tag; this.className = cls; this.dataset = {}; this.attrs = {}; this.children = []; this.parent = null;
      this.style = { setProperty() {}, removeProperty() {} };
      this.scrollHeight = 400; this.clientHeight = 400; this.clientWidth = 600; this.scrollTop = 0;
      this.hidden = false; this.open = false; this.disabled = false; this.isConnected = true;
    }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k] ?? null; }
    removeAttribute(k) { delete this.attrs[k]; }
    append(...nodes) { for (const n of nodes) if (n && typeof n === 'object') { n.parent = this; this.children.push(n); } }
    replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
    addEventListener() {}
    matches(sel) { return sel.split(',').some((s) => this.className.split(/\s+/).includes(s.trim().replace(/^\./, ''))); }
    closest(sel) { let c = this; while (c) { if (c.matches(sel)) return c; c = c.parent; } return null; }
    querySelectorAll(sel) { const o = []; const w = (n) => { for (const c of n.children) { if (c.matches(sel)) o.push(c); w(c); } }; w(this); return o; }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    showModal() { this.open = true; }
    close() { this.open = false; }
    focus() {}
  }
  const prevDoc = globalThis.document, prevEl = globalThis.Element, prevGcs = globalThis.getComputedStyle;
  globalThis.Element = FakeEl;
  globalThis.getComputedStyle = () => ({ paddingLeft: '14px', paddingRight: '14px', paddingTop: '6px', paddingBottom: '16px' });
  globalThis.document = { createElement: (t) => new FakeEl(t), createElementNS: (_n, t) => new FakeEl(t), getElementById: () => null, activeElement: null };
  try {
    const dlg = new FakeEl('dialog', 'famous'), body = new FakeEl('div', 'famous-body'), board = new FakeEl('div', 'famous-board');
    const back = new FakeEl('button', 'famous-back'), shut = new FakeEl('button', 'famous-shut'), head = new FakeEl('div', 'famous-head');
    body.append(board); head.append(back, shut); dlg.append(head, body);
    const sheet = createFamous({ dialog: dlg, body, head, list: board, back, close: shut }, { read, current: () => '3333', onChoose: () => {} });
    sheet.open();
    const st0 = sheet.state();
    const sphBag = st0.bags.find((b) => b.cat === 'spherical');
    assert.deepEqual(sphBag.stories, sphBag.ids.map((id) => !!FAMOUS.entries.find((e) => e.id === id)?.story));
    sheet.go('rosettes');
    const st1 = sheet.state();
    assert.equal(st1.keys.find((k) => k.id === 'rosette-star-8').story, true);
    assert.equal(st1.keys.find((k) => k.id === 'rosette-7').story, false);
    // (his notes of Fri 11 Dec 2026, 10:15 and 10:18: a swipe down goes up a level, and a swipe up goes back down to
    //  where one was. The step down, asked for by itself: from the kinds into the bag one came up from; and on a
    //  sheet that shows the kinds without having come up from a bag, into the bag of the group on the page.)
    assert.equal(st1.cameFrom, null);
    assert.equal(sheet.dive(), false, 'in a bag there is no step down');
    sheet.back();
    const st2 = sheet.state();
    assert.equal(st2.level, 0);
    assert.equal(st2.cameFrom, 'rosettes');
    assert.equal(st2.downTo, 'rosettes');
    assert.equal(sheet.dive(), true);
    const st3 = sheet.state();
    assert.equal(st3.level, 1);
    assert.equal(st3.cat, 'rosettes');
    assert.equal(st3.cameFrom, null, 'the way back is used once');
    assert.equal(st3.slide.down, 0, 'no push without a board to copy; the step is taken all the same');
    sheet.go(null);
    const st4 = sheet.state(), bagOf3333 = FAMOUS.entries.find((e) => e.sig === '3333').cat;
    assert.equal(st4.level, 0);
    assert.equal(st4.cameFrom, null, 'the kinds reached by a key are not reached from a bag');
    assert.equal(st4.downTo, bagOf3333, 'then the step down leads to the bag of the group on the page');
    assert.equal(sheet.dive(), true);
    assert.equal(sheet.state().cat, bagOf3333);
    sheet.back(); sheet.close(); sheet.open();
    assert.equal(sheet.state().cameFrom, null, 'a sheet that was put away has forgotten where it came up from');
  } finally {
    globalThis.document = prevDoc; globalThis.Element = prevEl; globalThis.getComputedStyle = prevGcs;
  }
});
