// The word by which a film of the flow is kept (film-key.js): the same for all that the flow does not go by, and another for all that it does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { filmKey, isFilmKey } from '../src/film-key.js';
import { buildFluidDomain, tcSetRetryMs, tcSigOf } from '../src/fluid-domain.js';
import { buildJets, JET_ENGINE, TUNE, setJetLook } from '../src/jets.js';
import { decode, encode, makeModel, refresh, setLen, shift } from '../src/model.js';
import { tcClear, tcParse, tcSet, tcSetLiveTest } from '../src/tc-store.js';
import { mul, rot, tx } from '../src/hyp.js';

tcSetRetryMs(0);
const ENGINE = { ...JET_ENGINE, velFade: 0.986 };
function wordOf(m, text, { engine = ENGINE, jets = null, ...more } = {}) {
  tcClear();
  tcSet({ ...tcParse(text), sig: tcSigOf(m) });
  const domain = buildFluidDomain(m), set = buildJets(m, domain);
  jets?.(set);
  return filmKey({ domain, set, engine, ...more });
}
const VIEWS = [['*442', 'c2.1.0.0_t2.r0.0.0'], ['*642', 'c2.0.0.1_t2.0.0.r1'], ['*.', 'c2.1_t2.r0'], ['2*i', 't2.r0.0'], ['*x', 't2.0.r0'], ['*2223', 'c2.0.0.0.1_t2.0.0.0.r1'], ['444', 'c2.1.0_t2.r0.0'], ['o', 't2.0.r0'], ['22222', 't2.r0.0.r0.0']];

test('each view has a word of its own, the same each time it is opened', () => {
  const words = VIEWS.map(([sig, text]) => wordOf(makeModel(sig), text));
  for (const [i, w] of words.entries()) assert.ok(isFilmKey(w), `${VIEWS[i][0]}: ${w}`);
  assert.equal(new Set(words).size, VIEWS.length);
  assert.deepEqual(VIEWS.map(([sig, text]) => wordOf(makeModel(sig), text)), words);
});

test('there is none where no time runs backwards, nor on a ball', () => {
  assert.equal(wordOf(makeModel('*442'), 'c2.1.0.0_t2.1.0.0'), '');
  assert.equal(wordOf(makeModel('*442'), 'c2.1.0.0'), '');
  tcClear();
  const m = makeModel('*642'), domain = buildFluidDomain(m);
  assert.equal(filmKey({ domain, set: buildJets(m, domain), engine: ENGINE }), '');
  assert.equal(wordOf(makeModel('432'), 'c2.1.0_t2.r0.0'), '', 'a ball');
  assert.equal(filmKey({ domain: null, set: null, engine: ENGINE }), '');
});

test('the place of the view, and the address by which a surface came, do not count', () => {
  for (const [sig, text] of VIEWS) {
    const m = makeModel(sig), w = wordOf(m, text);
    if (m.kind === 'H') { for (const S of [mul(rot(0.4), tx(0.3)), mul(tx(1.4), rot(2))]) { shift(m, S); refresh(m); assert.equal(wordOf(m, text), w, `${sig} moved`); } }
    const again = decode(`k=${sig}`);
    assert.equal(wordOf(again, text), w, `${sig} by its name`);
    // (its lengths are rounded there to six places)
    assert.equal(wordOf(decode(encode(makeModel(sig)).replace(/^#/, '')), text), w, `${sig}, ${encode(makeModel(sig))}`);
  }
});

test('the look of the ink does not count, and all that the flow goes by does', () => {
  const m = makeModel('*442'), text = 'c2.1.0.0_t2.r0.0.0', w = wordOf(m, text);
  assert.equal(wordOf(m, text, { engine: { ...ENGINE, dyeFade: 0.9, seep: 0, seepCap: 1 } }), w);
  assert.equal(wordOf(m, text, { jets: (set) => { for (const j of set.jets) { j.live = 0.4; j.wide = 0.01; j.ink = 3; } set.wells.length = 0; } }), w, 'a jet that is only coming up');
  for (const engine of [{ velFade: 0.985 }, { curl: 6 }, { viscosity: 0.5 }, { multiscale: !ENGINE.multiscale }, { far: false }]) assert.notEqual(wordOf(m, text, { engine: { ...ENGINE, ...engine } }), w, JSON.stringify(engine));
  assert.notEqual(wordOf(m, text, { speed: 30 }), w);
  for (const change of [(j) => { j.radius *= 1.02; }, (j) => { j.gain *= 1.01; }, (j) => { j.uv = [j.uv[0] + 0.004, j.uv[1]]; }, (j) => { j.tph += 0.5; }, (j) => { j.tback = !j.tback; }]) assert.notEqual(wordOf(m, text, { jets: (set) => change(set.jets[0]) }), w, String(change));
  const was = TUNE.flash;
  setJetLook(was ? 'fill' : 'glow');
  try { assert.notEqual(wordOf(m, text, { engine: ENGINE }), w, 'the look'); } finally { setJetLook(was ? 'glow' : 'fill'); }
});

test('a phone and a laptop have a film each: a coarse grid has another flow', () => {
  for (const [sig, text, coarse, fine] of [['*442', 'c2.1.0.0_t2.r0.0.0', [128, 160], [224, 256, 448]], ['*2223', 'c2.0.0.0.1_t2.0.0.0.r1', [128], [160, 224, 256]]]) {
    const at = (grid) => wordOf(makeModel(sig), text, { grid }), a = at(coarse[0]), b = at(fine[0]);
    assert.ok(isFilmKey(a) && isFilmKey(b) && a !== b, `${a} ${b}`);
    for (const g of coarse) assert.equal(at(g), a, `${sig} on ${g}`);
    for (const g of fine) assert.equal(at(g), b, `${sig} on ${g}`);
  }
});

test('one step of a slider is another film', () => {
  const m = makeModel('*2223'), text = 'c2.0.0.0.1_t2.0.0.0.r1', w = wordOf(m, text), id = Object.keys(m.st.cuts)[0], len = m.st.cuts[id].len, seen = new Set([w]);
  for (const by of [0.01, 0.02, -0.01]) { setLen(m, id, len + by); refresh(m); seen.add(wordOf(m, text)); }
  assert.equal(seen.size, 4);
});
