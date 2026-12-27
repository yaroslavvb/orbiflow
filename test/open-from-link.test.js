// Unfold in a page that a link past 16 times has opened. The link tells the view in a few digits (src/hyp-deep-zoom.js, encodeDeepUrlParams): good for a twentieth of a px, but no true motion of the plane, and the tile's sides were not
// found on the pattern again by it. The sheet of paper opened in place of the surface, on every tenth such link of 3333 and on most of ooo, until Sun 27 Dec 2026 (src/open-unfold.js, standTrue).
import test from 'node:test';
import assert from 'node:assert/strict';
import { decode, encode, refreshView } from '../src/model.js';
import { mul, tidy } from '../src/hyp.js';
import { DISC_ID, KLEIN_ID } from '../src/chart-ids.js';
import { deepOfLink, deepRise, deepStood, parseDeepUrlParams } from '../src/hyp-deep-zoom.js';
import { makeSome, openOf } from '../src/open-unfold.js';

/** Links as the page made them, one for each surface: an opening is kept for all that comes after. */
const LINKS = [
  'k=3333&chart=klein&v=1_-1.4452603598_1.1794538566_-1.1653706923&lz=3.643993&dr=10.725175&da=-1.859184&dm=-0.823801_0.596109_0.184376_-0.604683_-0.803303_0.10458_-0.210451_0.025336_1.022219',
  'k=4444&v=1_-3.1340995548_0.3561310658_2.9390040386&lz=3.778713&dr=26.015105&da=-0.77953&dm=1.043813_0.206747_-0.363716_-10.171838_16.819773_19.63087_-10.176238_16.791292_19.659688',
  'k=222222&v=1_3.0265626139_1.2639725321_-0.9781781777&lz=3.303304&dr=10.571945&da=-0.589595&dm=-0.965104_-1.638757_-1.617699_12.178836_6.349954_13.698393_12.176021_6.481314_13.829784',
  'k=ooo&v=3_0.6473693969_0.4288017878_-0.214303565&lz=3.778713&dr=26.015105&da=-0.77953&dm=0.980449_-0.403813_0.352627_16.781633_18.773746_25.161016_16.780479_18.751442_25.183349',
  'k=xxx&v=0_1.9788475896_0.1597585737_-1.0784596913&lz=3.802618&dr=28.416579&da=-1.034755&dm=0.618912_-0.78804_-0.06371_18.003338_16.089883_24.12477_17.986195_16.078101_24.14557',
];
/** The model as the page has it once the link is read (src/page-load.js, openDeep), in a pane of 820 px. */
function opened(link) {
  const m = decode(link), q = new URLSearchParams(link), ld = parseDeepUrlParams(q), radius = 0.47 * 820, told = deepOfLink(ld, q.get('chart') === 'klein' ? KLEIN_ID : DISC_ID, radius, radius);
  m.st.view = mul(deepRise(deepStood(told), told), ld.dm);
  return refreshView(m);
}

test('the surface itself opens in Unfold from a link that tells the view in a few digits, and the page\'s own view stays as the link has it', () => {
  for (const link of LINKS) {
    const m = opened(link), name = link.slice(2, link.indexOf('&')), view = m.st.view.slice(), { geo } = m, told = encode(m);
    assert.ok(tidy(view).some((v, i) => Math.abs(v - view[i]) > 1e-7), `${name}: the view is a little beside a true motion`);
    for (let i = 0; i < 4000 && makeSome(m, 200); i++);
    assert.ok(openOf(m)?.copies.count > 1, `${name}: it opens`);
    assert.deepEqual(m.st.view, view, `${name}: the page's view`);
    assert.equal(m.geo, geo, `${name}: and its tiles`);
    assert.equal(encode(m), told, `${name}: and its address`);
  }
});
