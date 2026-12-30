// "Surfaces in Orbiflow" (docs/surfaces/) is written by tools/build-surfaces-page.mjs out of the app's own lists. Held here: the page that is there is the one of these lists, every tile leads to its drawing on its surface, and has its pictures.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PAGE, pageNow, pictures } from '../tools/build-surfaces-page.mjs';
import { drawings, PARTS, APP } from '../tools/lib/surfaces-data.mjs';
import { finder } from '../tools/lib/surfaces-page.mjs';
import { drawingsOf, lines, listed } from '../src/surface-views.js';
import { parseSignature } from '../src/signature.js';
import { makeModel } from '../src/model.js';
import { decByDefault } from '../src/page-address.js';

const all = drawings(), page = fs.readFileSync(path.join(PAGE, 'index.html'), 'utf8');

test('the page is the one of these lists, names and stories', () => {
  assert.ok(page === pageNow(), 'node tools/build-surfaces-page.mjs');
});

test('every drawing stands on it once, in a part that there is, and has a picture for a dark page and for a light one', () => {
  assert.deepEqual(all.map((d) => d.id).sort(), listed().map((d) => d.id).sort());
  for (const d of all) assert.ok(PARTS.some((p) => p.id === d.part), d.id);
  assert.deepEqual(pictures(), { lacking: [], left: [] }, 'lacking: npm run build, then node tools/surface-pictures.mjs. left: delete them');
});

test('each link opens the drawing on a surface that has it, with the scissors away', () => {
  const links = all.flatMap((d) => [...d.is, ...d.covers].map((s) => ({ ...s, id: d.id })));
  assert.equal(links.length, lines().length);
  for (const { id, typed, href } of links) {
    assert.ok(href.startsWith(`${APP}#`), href);
    const q = new URLSearchParams(href.slice(APP.length + 1)), sig = parseSignature(q.get('k') === '1' ? '' : q.get('k'));
    assert.ok(!sig.error && q.get('tab') === 'surface' && q.get('sv') === id, href);
    assert.ok(drawingsOf(sig).some((d) => d.id === id), `${typed} has no ${id}`);
    let cut = false; try { cut = decByDefault(makeModel(sig), false); } catch { /* a bad orbifold is not cut */ }
    assert.equal(q.get('dec'), cut ? '0' : null, href);
    assert.ok(page.includes(JSON.stringify(href)), `${href} is told in its story`);
  }
  for (const d of all) for (const s of (d.is.length ? d.is : d.covers).slice(0, 1)) assert.ok(page.includes(`href="${s.href.replaceAll('&', '&amp;')}" aria-label="${s.sign}: `), `${d.id}: ${s.sign} on the wall`);
  // (and without a script: the picture and the name lead there)
  for (const d of all) assert.ok(page.includes(`href="${(d.is[0] ?? d.covers[0]).href.replaceAll('&', '&amp;')}"><img src="img/dark/${d.id}.webp"`), d.id);
});

test('a symbol that is typed finds the models that the app has for that surface, and a word those that have it', () => {
  const find = finder(all), found = (typed) => [...(find(typed)?.models.keys() ?? [])].sort(), listed = (typed) => drawingsOf(parseSignature(typed === '1' ? '' : typed)).map((d) => d.id).sort();
  const typed = [...new Set(lines().map((l) => l.typed))];
  for (const t of typed) assert.deepEqual(found(t), listed(t), t);
  // (as the page writes it, and in other orders)
  for (const s of new Set(all.flatMap((d) => [...d.is, ...d.covers].map((x) => x.sign)))) assert.ok(found(s).length, s);
  for (const [other, t] of [['246', '642'], ['*246', '*642'], ['ox', 'xxx'], ['oxx', 'xxxx'], ['2,3,30', '2,3,30'], ['OO', 'oo'], [' oo ', 'oo']]) assert.deepEqual(found(other), listed(t), other);
  for (const [word, ids] of [['teapot', ['utah_teapot']], ['gomboc', ['gomboc']], ['Gömböc', ['gomboc']], ["boy's surface", ['boy']], ['mobius shorts', ['mobius_shorts']], ['flat klein', ['flat_klein']], ['nothing has this', []],
    // (a name with its dash or without, in German spelling, and letter by letter; a band is a strip; an end of a word is nobody's name; and a mark alone says nothing)
    ['crosscap', ['crosscap']], ['cinque', ['cinquefoil_page']], ['moebius shorts', ['mobius_shorts']], ['elastic strip', ['elastic_band']], ['artin', ['fox_artin']], ['sue goodman', ['sudanese']], ['Jorge & Meeks', ['noid_4', 'noid_5', 'noid_6', 'trinoid']], ['12th century', ['saint_gilles']], ['ad 340', ['trunc_tetra']],
    // (a name with an s, a plural, "and" and "the", as one half remembers it; a century)
    ['Clifford’s torus', ['clifford']], ['schwarz’s lantern', ['schwarz_lantern']], ['the gyroid', ['gyroid']], ['Schulte and Wills', found('Schulte Wills')], ['schwarz d', ['schwarz_d']], ['the torus', found('torus')], ['MC Escher', found('Escher')], ['1700s', all.filter((d) => /\b17\d\d/.test(d.when)).map((d) => d.id).sort()]]) assert.deepEqual(found(word), ids, word);
  assert.equal(find('  '), null);
  assert.ok(found('lawson').includes('lawson_dyck') && found('1970').includes('lawson') && found('1970s').includes('lawson') && !found('oo').includes('boole_stott'));
  // what a surface is, in the app's words: all that are it, those too that are only made of copies of others; one word where nothing has that name
  const x = listed('x').filter((id) => all.find((d) => d.id === id).is.length);
  assert.deepEqual(found('projective plane'), [...x, 'eight'].sort()); assert.deepEqual([found('real projective planes'), found('disk'), found('mirror')], [found('projective plane'), ['hyperbolic_disc'], []]);
  assert.ok(found('genus 4').includes('lawson_41') && !found('genus 1').includes('lawson_k33') && found('three cusps').includes('costa') && !found('torus').includes('coffee_mug'));
  for (const [kind, t] of [['klein bottles', 'xx'], ['möbius strip', '*x']]) for (const id of listed(t).filter((id) => all.find((d) => d.id === id).is.some((s) => s.typed === t))) assert.ok(found(kind).includes(id), `${id}: ${kind}`);
  assert.deepEqual([found('3 cusps'), found('genus two'), found('annulus').includes('catenoid'), found('orientable'), found('6 cusps'), found('torus with a cusp')], [found('three cusps'), found('genus 2'), false, [], ['ideal_octahedron', 'noid_6'], ['chen_gackstatter', 'genus_one_helicoid']]);
  // whose a model is, where its name does not say it
  const { who } = find('klein'); assert.deepEqual([who.get('clifford'), who.get('bottle')], ['Felix Klein', '']);
});

test('on the wall a model has a star where it is shown for what it is made of, and no other has one in sight', () => {
  for (const d of all) {
    const tile = page.slice(page.indexOf(`<div class="model" id="${d.id}">`)).split('</div>')[0], star = /<button class="star[^>]*>/.exec(tile)[0];
    assert.equal(star.includes(' hidden'), d.is.length > 0, d.id);
    if (!d.is.length) assert.ok(star.includes(`data-tells="${d.covers[0].tells}"`) && d.covers[0].tells.startsWith(`Not ${d.covers[0].sign} itself, but `), d.id);
  }
});
