// all-patterns-wired.test.js — verifies all 14 prints ('chain', 'commas', 'scrolls', 'pinwheels', 'drops', 'weave',
// 'kagome', 'pebbles', 'rings', 'ripples', 'fluid', 'jets', 'fields', 'waves') across ALL 99 geometric famous orbifolds, ALL 75 orbifolds in
// data/supported-surfaces.json, pure-boundary orbifolds (fff, ffff, ***, xxx, f*, fx, *|*|*),
// and 22f, plus sphereGroup(st) and #print template options.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  makeModel, parseSignature, featuresOf, badDiagram, COLORS,
} from '../src/model.js';
import { scene, collars, rims } from '../src/pattern.js';
import { printOf, rippleStep, CELL_PRINTS } from '../src/prints.js';
import { weave, linesOf, bandOf, crossingsOf, rateOf } from '../src/weave.js';
import { groupsOf, kagomeOf, KAGOME } from '../src/weaving.js';
import {
  sizesFor, polysFor, figuresFor, framesOf, usesRimsFor, commasEuclid, commasSphere,
} from '../src/commas.js';
import { MOTIFS } from '../src/motifs.js';
import { PRINTS, FIGURE_PRINT, HOME_PRINT, entryOf } from '../src/print-kinds.js';
import { sphereGroup, weaveSphere, defaultSphere, SPHERE_FAMILIES } from '../src/sphere.js';
import { buildFluidDomain, domainShapeKey } from '../src/fluid-domain.js';
import { buildJets, jetPackets, MAX_JETS } from '../src/jets.js';
import { MAX_BETWEEN } from '../src/jet-between.js';
import { buildWaves, packWaves, dropsAt, WAVE_TUNE, WAVE_ROOM } from '../src/waves.js';
import { buildFields, EQUATIONS } from '../src/fields.js';
import { keyOf } from '../src/tree.js';
import { SOURCE } from '../tools/build-famous.mjs';
import { pageSrc, uiSrc } from './support/page-src.js';

const showcase = JSON.parse(fs.readFileSync(SOURCE, 'utf8'));

const ALL_PRINTS = ['chain', 'commas', ...MOTIFS, 'weave', 'kagome', 'pebbles', 'rings', 'ripples', 'quotient', 'wheels', 'checker', 'triskele', 'fluid', 'jets', 'fields', 'waves'];
const PURE_BOUNDARY = ['fff', 'ffff', '***', 'xxx', 'f*', 'fx', 'ff', '*|*|*', 'ff*', 'f*x', '**x', '**xx', '****', 'xxxx'];

const finiteAll = (arr) => Array.isArray(arr) && arr.every((x) => Number.isFinite(x));

function extractSupportedSignatures() {
  return JSON.parse(fs.readFileSync(new URL('../data/supported-surfaces.json', import.meta.url), 'utf8'));
}

function checkAllPrintsForModel(m, label) {
  const feats = featuresOf(m);
  const featAt = new Map(feats.map((x) => [x.key, x]));

  if (m.kind === 'B') {
    const bd = badDiagram(m.st);
    assert.equal(bd.kind, 'B', `${label}: badDiagram`);
    assert.equal(buildFluidDomain(m), null, `${label}: fluid returns null on B`);
    assert.equal(weave(m).classes.length, 0, `${label}: weave has 0 classes on B`);
    return;
  }

  const sc = scene(m, m.kind === 'H' ? 3.2 : 3.0, { cache: false });
  assert.equal(sc.kind, m.kind, `${label}: scene kind`);

  // 1. chain
  if (m.kind === 'H') {
    const rm = rims(m);
    const keys = Object.keys(rm);
    assert.ok(keys.length > 0, `${label} [chain]: rims non-empty`);
    for (const k of keys) {
      assert.ok(rm[k].pts.length >= 2, `${label} [chain]: rim ${k} pts`);
      for (const p of rm[k].pts) assert.ok(finiteAll(p), `${label} [chain]: rim ${k} finite`);
    }
  } else {
    const cols = collars(m);
    assert.ok(cols.length === feats.length && cols.some((c) => c && c.length >= 2), `${label} [chain]: collars non-empty`);
    for (const c of cols) if (c) for (const p of c) assert.ok(finiteAll(p), `${label} [chain]: collar finite`);
  }

  // 2–4. pebbles, rings, ripples
  assert.ok(Number.isFinite(rippleStep(m)) && rippleStep(m) > 0, `${label}: positive rippleStep`);
  for (const pk of CELL_PRINTS) {
    const pr = printOf(m, m.kind === 'H' ? {} : null, pk);
    const entries = Array.isArray(pr) ? pr : Object.values(pr);
    assert.ok(entries.length > 0, `${label} [${pk}]: entries present`);
    if (pk === 'ripples' && m.kind === 'S' && m.st.trivial) continue; // bare sphere '1' has step pi/3 > polarCap 0.65
    assert.ok(entries.some((e) => e && ((e.strands && e.length > 0) || e.length >= 2)), `${label} [${pk}]: non-empty`);
  }

  // 5. commas
  if (m.kind === 'S') {
    const cs = commasSphere(m.st);
    assert.ok(cs.polys.length > 0 && cs.polys.every((p) => p.pts.length >= 16), `${label} [commas]: sphere polys`);
  } else if (m.kind === 'E' && m.euclid) {
    const ce = commasEuclid(m.st);
    assert.equal(ce.polys.length, feats.length, `${label} [commas]: euclid polys len`);
    assert.ok(ce.polys.some((p) => p && p.length > 0), `${label} [commas]: euclid non-empty`);
  } else {
    const sz = sizesFor(m);
    const pl = polysFor(m, sz);
    const fr = framesOf(m, new Array(feats.length).fill(0));
    const ur = usesRimsFor(m);
    assert.equal(pl.length, feats.length, `${label} [commas]: polysFor length`);
    assert.equal(fr.length, feats.length, `${label} [commas]: framesOf length`);
    assert.equal(ur.length, feats.length, `${label} [commas]: usesRimsFor length`);
    assert.ok(pl.some((p) => p && p.length > 0), `${label} [commas]: at least one comma polygon`);
    // Verify at least one comma feature actually has matching scene entries (byF or sc.rims)
    const edges = (sc.edges || []).map((e) => {
      const x = (e.s !== undefined ? featAt.get('c' + e.c + (e.s ? '+' : '-')) : null) || featAt.get('c' + e.c);
      return x ? x.i : -1;
    });
    const rows = (sc.rows || []).map((r) => {
      const x = featAt.get(keyOf(r)) || featAt.get('c' + r.c);
      return x ? x.i : -1;
    });
    const hasDrawable = feats.some((x) => {
      if (!pl[x.i] || !pl[x.i].length) return false;
      if (ur[x.i]) return edges.includes(x.i);
      if (m.kind === 'E') return sc.cones.some((c) => c.f === x.i);
      return sc.cones.some((c) => c.f === x.i) || rows.includes(x.i) || (sc.cusps || []).some((c) => c.f === x.i) || (sc.corners || []).length > 0;
    });
    assert.ok(hasDrawable, `${label} [commas]: drawable commas wired to scene`);
  }

  // 5b. the prints of figures (motifs.js: Scrolls, Pinwheels, the comma with an edge): a figure, and an edge under
  // it, wherever the surface had a comma
  for (const style of MOTIFS) {
    if (m.kind === 'S') {
      const cs = commasSphere(m.st, style), old = commasSphere(m.st);
      assert.ok(cs.key === style && cs.polys.length >= 2 * old.polys.length && cs.polys.filter((p) => p.edge).length * 2 === cs.polys.length, `${label} [${style}]: sphere figures, an edge for each`);
    } else if (m.kind === 'E' && m.euclid) {
      const ce = commasEuclid(m.st, style), old = commasEuclid(m.st);
      assert.equal(ce.polys.length, feats.length, `${label} [${style}]: euclid polys len`);
      ce.polys.forEach((p, f) => { assert.equal(!!(p && p.length), !!(old.polys[f] && old.polys[f].length), `${label} [${style}]: feature ${f} has a figure where it had a comma`); if (p) assert.equal(ce.under[f].length, p.length, `${label} [${style}]: an edge under each`); });
    } else {
      const sz = sizesFor(m, style), got = figuresFor(m, sz, style), old = polysFor(m, sz);
      assert.equal(got.polys.length, feats.length, `${label} [${style}]: figuresFor length`);
      got.polys.forEach((p, f) => {
        assert.equal(!!(p && p.length), !!(old[f] && old[f].length), `${label} [${style}]: feature ${f} has a figure where it had a comma`);
        if (p && p.length) assert.ok(got.under[f].length === p.length && p.every((poly) => poly.length >= 8 && poly.every((q) => finiteAll(q))), `${label} [${style}]: outlines of finite points, an edge under each`);
      });
    }
  }

  // 6. weave & 7. kagome
  if (m.kind === 'S') {
    const sw = weaveSphere(m.st);
    assert.equal(sw.kind, 'S');
    assert.ok(sw.bands.length >= 1, `${label} [weave/kagome]: sphere bands`);
    if (sw.bands.length >= 3) {
      assert.ok(Array.isArray(sw.crossings) && sw.crossings.length >= 1, `${label} [kagome]: sphere crossings`);
    }
  } else if (m.kind === 'E' && m.euclid) {
    const W = weave(m);
    const lines = linesOf(m, W, null, 3.0);
    assert.ok(lines.length >= 1, `${label} [weave/kagome]: euclid lines`);
  } else {
    let W = weave(m, null, { maxTiles: 300, maxClasses: 32, LMAX: 6.2 });
    let loose = false;
    if (m.kind === 'H' && !m.st.elementary && !(W.lmin > 0)) {
      const Wl = weave(m, null, { maxTiles: 300, maxClasses: 32, LMAX: 6.2, simple: false });
      if (Wl.lmin > 0) { W = Wl; loose = true; }
    }
    assert.ok(W.lmin > 0 && W.classes.length >= 1, `${label} [weave]: non-empty classes`);
    const lines = linesOf(m, W, m.kind === 'H' ? (sc.tiles || []) : null, 3.0);
    assert.ok(lines.length >= 1, `${label} [weave]: linesOf non-empty`);

    if (!loose) {
      if (m.kind === 'H' && m.st.elementary) {
        assert.ok(lines.length >= 1, `${label} [kagome]: elementary lines`);
      } else {
        const pointy = feats.filter((x) => x.kind === 'cone' || x.kind === 'cusp');
        const pointAt = new Map(pointy.map((x, j) => [x.i, j]));
        const pts = [];
        for (const c of sc.cones || []) { const j = pointAt.get(c.f); if (j !== undefined) pts.push({ f: j, p: c.p }); }
        for (const c of sc.cusps || []) { const j = pointAt.get(c.f); if (j !== undefined) pts.push({ f: j, p: c.p }); }
        const wit = (sc.rows || []).map((r) => ({ g: r.c + ':' + r.s, p: r.p }));
        const memo = new Map();
        const through = (c) => {
          if (m.kind !== 'H' || !c.word) return 0;
          let bits = 0, n = null;
          for (const [id, q] of Object.entries(m.st.cuts)) if (q.o !== undefined) { n = n || crossingsOf(m, c); if ((n[id] || 0) & 1) bits |= 1 << q.o; }
          return bits;
        };
        const kinds = {
          colors: pointy.map((x) => x.color),
          loose: false,
          through,
          plain: (c) => m.kind === 'H' && c.cut !== undefined && !!m.st.cuts[c.cut] && m.st.cuts[c.cut].o !== undefined,
          own: (c) => {
            const q = m.kind === 'H' && c.cut !== undefined ? m.st.cuts[c.cut] : null;
            const x = q && (q.open || q.mir !== undefined) ? featAt.get('c' + c.cut) : null;
            return x ? x.color : null;
          },
          wit: wit.length ? wit : null,
        };
        const draw = m.kind === 'E' ? linesOf(m, { ...W, opt: { ...W.opt, between: true } }, null, 3.0) : null;
        const groups = kagomeOf(W, lines, pts, pointAt.size, memo, {
          ...kinds, draw, width: () => KAGOME.W0, rate: rateOf(m, W),
        });
        assert.ok(groups.length >= 1, `${label} [kagome]: non-empty groups`);
      }
    }
  }

  // 8. fluid
  const fKey = domainShapeKey(m);
  assert.ok(typeof fKey === 'string' && fKey.length > 0, `${label} [fluid]: domainShapeKey`);
  const dom = buildFluidDomain(m);
  if (dom) {
    assert.ok(['H', 'E', 'S'].includes(dom.kind), `${label} [fluid]: valid kind`);
    assert.ok(dom.splatRadius > 0, `${label} [fluid]: positive splatRadius`);
    if (dom.kind === 'H') assert.ok(dom.walls.length > 0, `${label} [fluid]: walls`);
    if (dom.kind === 'S') assert.ok(dom.group.length > 0 && finiteAll(dom.p0), `${label} [fluid]: sphere group`);
  }

  // 9. jets: the fluid's domain carries jets wherever there is one, and what they send the fluid is finite
  if (dom) {
    const set = buildJets(m, dom);
    assert.equal(set.kind, dom.kind, `${label} [jets]: the domain's geometry`);
    assert.ok(set.jets.length >= 1 && set.jets.length <= MAX_JETS + MAX_BETWEEN, `${label} [jets]: ${set.jets.length} jets`);
    const flat = (x) => (Array.isArray(x) ? x.flatMap(flat) : x && typeof x === 'object' ? Object.values(x).flatMap(flat) : [x]);
    // (a well's packet says so with a flag: it lays ink and does not push)
    for (const pk of jetPackets(set, 3.3, 1 / 60)) assert.ok(flat(pk).every((x) => typeof x === 'string' || typeof x === 'boolean' || Number.isFinite(x)), `${label} [jets]: a finite packet`);

    // 10. ripples (Wed 9 Dec 2026, the print `waves`): the same domain carries pebbles wherever it carries jets,
    // their rings go a finite way from finitely many copies, and what the shader is handed is finite and fits
    const waves = buildWaves(m, dom);
    assert.equal(waves.kind, dom.kind, `${label} [ripples]: the domain's geometry`);
    assert.ok(waves.sites.length >= 1 && waves.unit > 0 && waves.loop > 0 && waves.gap > 0, `${label} [ripples]: ${waves.sites.length} pebbles`);
    assert.ok(waves.count >= waves.sites.length && waves.count <= WAVE_TUNE.most, `${label} [ripples]: ${waves.count} copies`);
    for (const s of waves.sites) assert.ok(finiteAll(s.P) && s.reach > 0 && Number.isFinite(s.reach) && s.life > 0 && s.copies.length >= 1 && s.copies.every((c) => finiteAll(c.p)), `${label} [ripples]: a finite pebble`);
    const wA = new Float32Array(4 * WAVE_ROOM), wB = new Float32Array(4 * WAVE_ROOM);
    let rings = 0;
    for (let i = 0; i < 12; i++) {
      const t = (i / 12) * waves.loop, n = packWaves(waves, t, wA, wB);
      assert.ok(n <= WAVE_TUNE.most && dropsAt(waves, t).length <= 3 * waves.sites.length, `${label} [ripples]: ${n} copies at once`);
      rings += n;
      for (let k = 0; k < 4 * n; k++) assert.ok(Number.isFinite(wA[k]) && Number.isFinite(wB[k]), `${label} [ripples]: finite rings`);
    }
    assert.ok(rings > 0, `${label} [ripples]: something is in the water`);

    // 11. waves (Wed 30 Dec 2026, the print `fields`): and a field for each equation, on a grid that the card has room for, with waves of a length that the surface has room for; and neither jets nor
    // wells, which the loop asks of whatever stands in their seat (what the fields are: fields.test.js)
    for (const { id, shape } of EQUATIONS) {
      const field = buildFields(m, dom, null, { equation: id, size: 1, shape: null }), said = `${label} [waves, ${id}]`;
      assert.deepEqual([field.fields, field.kind, field.equation, field.shape, field.tc, field.jets.length + field.wells.length], [true, dom.kind, id, shape.value, null, 0], said);
      assert.ok(field.grid.w >= 8 && field.grid.h >= 8 && Math.max(field.grid.w, field.grid.h) <= 300, `${said}: ${field.grid.w} by ${field.grid.h} texels`);
      assert.ok(field.wave > 0 && Number.isFinite(field.wave) && field.period > 0 && field.forms > 0 && Number.isFinite(field.forms) && finiteAll(Array.from(field.num ?? [])), `${said}: finite numbers`);
    }
  }
}

test('sphereGroup(st) exports O(3) group matrices and interior unit p0 across all spherical families', () => {
  const reps = ['1', '*', 'x', '55', '*55', '5*', '5x', '225', '*225', '2*5', '332', '*332', '3*2', '432', '*432', '532', '*532'];
  assert.equal(reps.length, SPHERE_FAMILIES.length);
  for (const sig of reps) {
    const st = defaultSphere(sig);
    const { group, p0 } = sphereGroup(st);
    assert.equal(group.length, st.spec.order, `${sig}: group order`);
    assert.equal(p0.length, 3);
    assert.ok(Math.abs(Math.hypot(p0[0], p0[1], p0[2]) - 1) < 1e-11, `${sig}: unit p0`);
    for (const M of group) {
      assert.equal(M.length, 9);
      assert.ok(finiteAll(M));
    }
  }
});

test('22f finds simple closed geodesic cuff for both weave and kagome', () => {
  const m = makeModel('22f');
  const W = weave(m);
  assert.equal(W.classes.length, 1);
  assert.equal(W.classes[0].simple, true);
  assert.equal(W.classes[0].cut, 1);
  assert.ok(Math.abs(W.lmin - 2.4) < 1e-9);
  checkAllPrintsForModel(m, '22f');
});

test('pure-boundary hyperbolic orbifolds (fff, ffff, ***, xxx, f*, fx, *|*|*, etc.) render commas & all prints', () => {
  for (const sig of PURE_BOUNDARY) {
    const m = makeModel(parseSignature(sig));
    checkAllPrintsForModel(m, `boundary(${sig})`);
  }
});

test('all 99 geometric famous orbifolds + 4 bad orbifolds wire all 9 prints cleanly', () => {
  assert.equal(showcase.entries.length, 103);
  let geomCount = 0;
  for (const e of showcase.entries) {
    const m = makeModel(parseSignature(e.ascii));
    if (m.kind !== 'B') geomCount++;
    checkAllPrintsForModel(m, `famous(${e.id}:${e.ascii})`);
  }
  assert.equal(geomCount, 99);
});

test('all 75 orbifolds in data/supported-surfaces.json wire all 9 prints cleanly', () => {
  const sigs = extractSupportedSignatures();
  assert.equal(sigs.length, 75, `expected 75 linked orbifolds, got ${sigs.length}`);
  for (const sig of sigs) {
    const r = parseSignature(sig);
    assert.ok(r.orders, `parse(${sig}): ${r.error}`);
    const m = makeModel(r);
    checkAllPrintsForModel(m, `supported(${sig})`);
  }
});

test('page.template.html and page.js expose print options compatible with all the PRINTS', () => {
  const pageHtml = fs.readFileSync(new URL('../src/page.template.html', import.meta.url), 'utf8');
  // The menu and the link vocabulary differ. Keep the retired prints in
  // the geometry sweep above and verify the actual choices here.
  const inList = [...pageHtml.matchAll(/class="print-opt"[^>]*data-print="([a-z]+)"/g)].map((m) => m[1]);
  assert.deepEqual(inList, ['jets', 'fields', 'chain', 'scrolls', 'clocks', 'weave', 'pebbles', 'quotient', 'wheels', 'checker', 'triskele', 'pants', 'draw']);
  assert.match(pageHtml, /data-print="fields"[^>]*>(?:(?!<\/button>)[\s\S])*class="print-name">Waves</, 'the Waves by their name, which is no print\'s id');
  assert.match(pageHtml, /data-print="draw"[^>]*>(?:(?!<\/button>)[\s\S])*class="print-name">Draw</, 'by the name he gave it');
  assert.match(pageHtml, /data-print="wheels"[^>]*>(?:(?!<\/button>)[\s\S])*class="print-name">Pinwheels</, 'the Pinwheels of Fri 1 Jan 2027, whose id is `wheels`');
  assert.ok(!/data-print="pinwheels"/.test(pageHtml), 'and the old ones, the planks, stand nowhere in the template');
  assert.ok(!/print-note|data-dim/.test(pageHtml), 'and no entry of it is tagged or grayed');
  assert.equal((pageHtml.match(/class="print-opt"[^>]*aria-checked="true"/g) || []).length, 1, 'one print is ticked in the template');
  assert.match(pageHtml, /class="print-opt"[^>]*data-print="jets"[^>]*aria-checked="true"/, 'and it is the Jets, what the page opens in');
  const pageJs = pageSrc() + '\n' + uiSrc(), read = (file) => fs.readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
  assert.match(pageJs, /function listed\(kind\) \{\s*\n\s*if \(!PRINTS\.includes\(kind\)\) return;/, 'page.js still lists a print an address names');
  assert.deepEqual(PRINTS, ['chain', 'commas', ...MOTIFS, 'weave', 'kagome', ...CELL_PRINTS, 'quotient', 'pants', 'wheels', 'checker', 'triskele', 'fluid', 'jets', 'fields', 'waves', 'clocks', 'draw'], 'and still knows the Fluid, the Ripples, and the old commas (and the Clocks, which came on Fri 11 Dec 2026, Draw, on Sun 13 Dec, the Pants, on Sat 19 Dec, and the Waves, on Wed 30 Dec), and no Geodesics');
  assert.deepEqual([entryOf('kagome'), entryOf('commas')], ['weave', 'drops'], 'the Kagome weave is listed under the Weave, the old commas under the Commas');
  assert.deepEqual(PRINTS.filter((kind) => !inList.includes(entryOf(kind))), ['commas', 'pinwheels', 'drops', 'rings', 'ripples', 'fluid', 'waves'], 'these are in no list: an address alone opens them');
  assert.equal(FIGURE_PRINT, MOTIFS[0], 'a frieze, and a rosette without a fluid, open in the first print of figures');
  assert.match(read('page-pane.js'), /page\.print\.kind === 'commas' && !cusped\(m\.st\) && !funnelled\(m\.st\);[^]*if \(!api\.want \|\| !takesPane\(\) \|\| !ensurePane\(\)\) \{ paneOff\(\); return null; \}/, 'only the old commas are handed to the pane of Two features, two handles: every print of figures is drawn by the page itself');
  assert.match(read('page-scene.js'), /const wovenKind = \(\) => \(evalKagomeStatus\(true\)\.ok \? 'kagome' : 'weave'\);/, 'and the entry shows the Kagome weave where it can be drawn, else the Weave');
  assert.match(pageJs, /else if \(isWoven\(kind\) && !exact\) kind = wovenKind\(\);/, 'when it is picked, unless the print is named outright');
  assert.equal(HOME_PRINT, 'jets', 'the page opens in the Jets');
});
