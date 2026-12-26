import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  parseSignature, MAX_ORDER, MAX_CONES, MAX_FEATURES, MAX_CORNERS, MAX_TOTAL_CORNERS, MAX_INPUT_LEN,
} from '../src/signature.js';
import { makeModel, decode, featuresOf, COLORS } from '../src/model.js';
import { buildFluidDomain } from '../src/fluid-domain.js';
import { collectPolyWalls, elementOf } from '../src/fluid-domain-poly.js';
import { mul, rot, tx } from '../src/hyp.js';
import { MAX_FLUID_WALLS } from '../src/fluid-shaders-sim.js';
import { voronoiOutlineOf, isOutlineOnlyCollar, printOf } from '../src/prints.js';
import { weave, bandOf, linesOf } from '../src/weave.js';
import { scene } from '../src/pattern.js';
import { groupsOf } from '../src/weaving.js';
import { looseWeave, throughOf } from '../src/page-weave.js';
import { pageSrc } from './support/page-src.js';

test('S11: signature constants preserve valid bounds while enforcing total corner and input length limits', () => {
  assert.equal(MAX_ORDER, 99);
  assert.equal(MAX_CONES, 24);
  assert.equal(MAX_FEATURES, 24);
  assert.equal(MAX_CORNERS, 16);
  assert.equal(MAX_TOTAL_CORNERS, 24);
  assert.equal(MAX_INPUT_LEN, 96);

  const tooLong = '2'.repeat(MAX_INPUT_LEN + 1);
  assert.ok(parseSignature(tooLong).error, 'rejects inputs exceeding MAX_INPUT_LEN');

  const tooManyTotalCorners = '*2222222222222222*2222222222222222';
  assert.ok(parseSignature(tooManyTotalCorners).error, 'rejects combined mirror corners > MAX_TOTAL_CORNERS');

  for (const badRos of ['100.', '*100.', '999.', '*(100).', '.123.']) {
    const parsed = parseSignature(badRos);
    assert.ok(parsed.error, `rejects over-limit rosette ${badRos}`);
  }
  assert.equal(parseSignature('(99).').orders[0], 99, 'valid max-order rosette still parses');
});

test('S11: decode handles malformed hashes safely and buildFluidDomain refuses truncated oversized domains', () => {
  for (const junk of ['', '#', '#k=', '#k=not_a_sig', '#k=2222&e=bad_data', '#k=3333&p=zzz&c=nan_nan_0', '#k=100.']) {
    const res = decode(junk);
    assert.ok(res === null || typeof res.kind === 'string', `decode(${junk}) stays safe`);
  }

  // Twenty-four threes have 90 walls, and must fit. One slide more than the block holds is refused, not cut short.
  assert.equal(MAX_FLUID_WALLS, 96);
  assert.equal(buildFluidDomain(makeModel(parseSignature('3'.repeat(24)))).walls.length, 90);
  const slides = (n) => { const els = Array.from({ length: n }, (_, i) => elementOf(i, mul(mul(rot((Math.PI * i) / n), tx(5)), rot((-Math.PI * i) / n)), false)); return collectPolyWalls(els, { own: els.map((e) => e.id) }, false); };
  assert.equal(slides(48).length, 96, 'each with its partner');
  assert.equal(slides(49), null, 'domain exceeding MAX_FLUID_WALLS returns null cleanly');
});

test('S3: voronoiOutlineOf produces edge-only outlines compatible with Commas across H, E, S', () => {
  for (const sig of ['2222', '23∞', '2*2']) {
    const m = makeModel(parseSignature(sig));
    const raw = voronoiOutlineOf(m, m.kind === 'H' ? {} : []);
    const arr = Array.isArray(raw) ? raw : Object.values(raw);
    assert.ok(arr.length > 0, `${sig}: emits outline entries`);
    assert.equal(isOutlineOnlyCollar(arr), true, `${sig}: recognized as outline-only collar`);
    for (const entry of arr) {
      if (!entry) continue;
      assert.equal(entry[0].look, 'edge', `${sig}: strand uses edge look`);
    }
  }
});

test('S6: spherical Pebbles tag flipColor on mirror-adjacent 2*2, 2*3, 3*2 sites without tagging mirror corners', () => {
  for (const sig of ['2*2', '2*3', '3*2']) {
    const m = makeModel(parseSignature(sig));
    const peb = printOf(m, [0, 0, 0, 0], 'pebbles');
    assert.ok(peb[0] && peb[0].flipColor, `${sig}: f=0 mirror-adjacent pebble gets flipColor`);
    assert.notEqual(peb[0].flipColor, COLORS[0], `${sig}: flipColor differs from primary feature color`);
  }
  const mCorner = makeModel(parseSignature('*332'));
  const pebCorner = printOf(mCorner, [0, 0, 0], 'pebbles');
  assert.ok(pebCorner.every((e) => !e || !e.flipColor), '*332 mirror corners do not get flipColor');
});

test('P1: Weave displays >= 2 distinct colors on 22*∞, 33*23, 222f, and 23f', () => {
  for (const sig of ['22*∞', '33*23', '222f', '23f']) {
    const m = makeModel(parseSignature(sig));
    const feats = featuresOf(m), featAt = new Map(feats.map((x) => [x.key, x]));
    const pointAt = new Map(), colors = [];
    for (const x of feats) if (x.kind === 'cone' || x.kind === 'cusp') { pointAt.set(x.i, colors.length); colors.push(x.color); }
    const nF = colors.length;
    const raw = scene(m, 4.5);
    const pts = [];
    for (const c of raw.cones) { const j = pointAt.get(c.f); if (j !== undefined) pts.push({ f: j, p: c.p }); }
    for (const c of raw.cusps || []) { const j = pointAt.get(c.f); if (j !== undefined) pts.push({ f: j, p: c.p }); }
    const hasFunnel = (m.st.F || 0) > 0 || (m.st.halfFunnels || 0) > 0;
    let W = weave(m, null, hasFunnel ? { W0: 0.055, CUT: 2.35, FADE0: 1.55 } : { W0: 0.055 });
    const needLoose = m.kind === 'H' && !m.st.elementary && (!(W.lmin > 0) || (m.st.pants && m.st.pants.length === 1 && W.classes.length <= 1));
    if (needLoose) { const all = looseWeave(m); if (all.lmin > 0) W = all; }
    const lines = linesOf(m, W, raw.tiles || [], 4.5);
    const groups = groupsOf(W, lines, bandOf, pts, nF, new Map(), {
      colors,
      loose: needLoose,
      through: (c) => throughOf(m, c),
      own: (c) => {
        const q = m.kind === 'H' && c.cut !== undefined ? m.st.cuts[c.cut] : null;
        if (!q) return null;
        if (q.open || q.mir !== undefined || q.crown !== undefined) { const x = featAt.get('c' + c.cut); if (x) return x.color; }
        if (q.arc !== undefined) return COLORS[(feats.length + q.arc) % COLORS.length];
        return null;
      },
    });
    const cols = new Set(groups.map((g) => g.color));
    assert.ok(cols.size >= 2, `${sig}: expected >= 2 distinct weave colors, got ${[...cols].join(', ')}`);
  }
});

test('P7: page.template.html has Orbiflow branding + COI SW wiring, and a title row with the title alone', () => {
  const pageHtml = readFileSync(new URL('../src/page.template.html', import.meta.url), 'utf8');
  const pageJs = pageSrc();
  const swJs = readFileSync(new URL('../src/orbiflow-coi-sw.js', import.meta.url), 'utf8');
  // (his note of Fri 11 Dec 2026, 18:10: "The two left and right arrows and the question mark in the main interface
  //  should be removed". The famous orbifolds are still walked by the arrow keys and a swipe across the head, and
  //  the two topics of the question mark's note are cards of the info sheet.)
  for (const id of ['page-help-btn', 'page-help-pop', 'book-prev', 'book-next', 'book-steps']) assert.ok(!pageHtml.includes(`id="${id}"`), `page: no #${id}`);
  assert.match(pageHtml, /<div class="title-row">\s*<h1>Orbiflow<\/h1>\s*<\/div>/, 'the title\'s row holds the title alone');
  assert.ok(pageHtml.includes('data-page="orbiflow"'), 'page: uses data-page="orbiflow"');
  assert.ok(pageHtml.includes('<title>Orbiflow</title>'));
  assert.ok(pageHtml.includes('<h1>Orbiflow</h1>'));
  assert.ok(pageHtml.includes('id="orbiflow-slide-blur"'));
  assert.ok(pageJs.includes("swUrl: './orbiflow-coi-sw.js'"));
  assert.ok(swJs.includes("p.endsWith('/orbiflow')"));
  assert.ok(!swJs.includes('/simple.html'));
});
