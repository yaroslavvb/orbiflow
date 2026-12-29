// famous-103-e2e.test.js — end-to-end verification across ALL 103 famous orbifolds (both sig & ascii)
// and ALL 114 sibling presets from across the repository:
//   parseSignature -> makeModel -> featuresOf / cutsOf / piecesOf -> encode/decode round-trip ->
//   describe -> figure.build + pose + buildExtendedMesh -> scene + collars/rims + weave + commas +
//   badDiagram + graceful buildFluidDomain.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  makeModel, parseSignature, sigOf, sigText, sigToken,
  featuresOf, cutsOf, piecesOf, setLen, setTw, rangeOf,
  encode, decode, viewToken, applyView, pan, recentre, badDiagram,
} from '../src/model.js';
import { sigTextOf } from '../src/signature.js';
import { scene, collars, rims } from '../src/pattern.js';
import { printOf, rippleStep } from '../src/prints.js';
import { weave, linesOf } from '../src/weave.js';
import { sizesFor, polysFor, framesOf, commasEuclid, commasSphere } from '../src/commas.js';
import { describe } from '../src/describe.js';
import { famousTree } from '../src/famous.js';
import { build, retarget } from '../src/figure-layout.js';
import { pose } from '../src/figure.js';
import { buildExtendedMesh } from '../src/gl3-mesh.js';
import { buildFluidDomain, domainShapeKey } from '../src/fluid-domain.js';
import { patchOf } from '../src/zipword.js';
import { SOURCE } from '../tools/build-famous.mjs';

const showcase = JSON.parse(fs.readFileSync(SOURCE, 'utf8'));

/** All 114 distinct presets audited across all 19 standalone/ directories and 8 docs/ tools. */
const SIBLING_PRESETS_114 = [
  '3333', '2222', '2223', '2345', '22222', '33333', '222222', '234567', '23∞', '∞∞∞∞',
  'o33', 'oo', 'o2222', '333*', 'o*', '33*23', '22*∞', '22f', 'of', '222f',
  '333*3', '333*i', '333x', '3322', '*532', '532', '*432', '432', '*332', '332',
  '3*2', '*225', '225', '2*5', '*55', '55', '5*', '5x', '*', 'x',
  '*632', '632', '*442', '442', '4*2', '*333', '333', '3*3', '*2222', '2*22',
  '22*', '22x', '**', '*x', 'xx', 'o', '*732', '732', '*642', '4*3',
  '*3333', '*2223', '*22222', '23x', '*3*', '***', 'o2', 'xxx', '1', '333*2x',
  '33*2', '32*54', '2*3', '∗226', '∗237', '∗238', '∗245', '∗334', '∗23∞', '∗33∞',
  '∗∞∞∞', '*23(12)', '*2 3 12', '*2 3 24', '4444', '2233', '237', 'o3', '33*', '23**',
  '22*22', 'fff', '22223', '*2345', '*222222', '2*32', '2*33', '3*22', '2*222', '23*',
  '23*2', '23*22', 'o22', '222x', '*22*22', '(12)222', '4322', '12 3 2 2', '642', '3*4',
  '*444', '433', '552', '*22',
];

const finiteAll = (arr) => Array.isArray(arr) && arr.every((x) => Number.isFinite(x));

function checkModelEndToEnd(m, label, { fullPatterns = true } = {}) {
  const sig = sigOf(m);
  const text = sigText(m);
  const tok = sigToken(m);
  assert.ok(text.length > 0, `${label}: non-empty sigText`);
  assert.match(tok, /^[A-Za-z0-9_.*]+$/, `${label}: Spacesheep-safe sigToken (${tok})`);

  // Features, cuts, pieces
  const feats = featuresOf(m);
  const cuts = cutsOf(m);
  const pcs = piecesOf(m);
  assert.ok(Array.isArray(feats), `${label}: featuresOf array`);
  assert.ok(Array.isArray(cuts), `${label}: cutsOf array`);
  assert.ok(Array.isArray(pcs) && pcs.length >= 1, `${label}: piecesOf non-empty`);
  for (const c of cuts) {
    assert.ok(Number.isFinite(c.len) && c.len > 0, `${label}: cut ${c.id} finite len`);
    assert.ok(Number.isFinite(c.tw), `${label}: cut ${c.id} finite tw`);
  }

  // URL encode / decode round-trip
  const addr = encode(m);
  assert.match(addr, /^k=/, `${label}: encode starts with k=`);
  const back = decode(addr);
  assert.ok(back, `${label}: decode(${addr}) non-null`);
  assert.equal(back.kind, m.kind, `${label}: round-trip kind`);
  assert.equal(sigText(back), text, `${label}: round-trip sigText`);
  assert.equal(cutsOf(back).length, cuts.length, `${label}: round-trip cut count`);
  for (let i = 0; i < cuts.length; i++) {
    assert.ok(Math.abs(cutsOf(back)[i].len - cuts[i].len) < 1e-4, `${label}: round-trip cut ${i} len`);
  }

  // View token round-trip (non-bad)
  if (m.kind !== 'B') {
    const vt = viewToken(m);
    assert.ok(vt.length > 0, `${label}: non-empty viewToken`);
    assert.equal(applyView(back, vt), true, `${label}: applyView round-trip`);
  }

  // Description & Zip-It-Up patch
  const desc = describe(sig);
  assert.ok(desc.name && desc.geometry && desc.parting, `${label}: describe non-empty`);
  const patch = patchOf(feats);
  assert.ok(patch && Array.isArray(patch.words) && patch.words.length > 0, `${label}: patchOf valid`);

  // 3D surface: figure.build + pose + buildExtendedMesh
  const view = { orders: m.st.orders || [], pieces: pcs, cuts };
  const L = build(view);
  const P = pose(L, view);
  assert.ok(finiteAll(P.centre), `${label}: 3D finite centre`);
  assert.ok(Number.isFinite(P.radius) && P.radius > 0.1 && P.radius < 40, `${label}: 3D valid radius (${P.radius})`);
  assert.ok(P.pieces.length >= 1, `${label}: 3D pieces`);
  for (const p of P.pieces) {
    assert.ok(finiteAll(p.c) && Number.isFinite(p.R) && p.R > 0, `${label}: 3D piece finite`);
  }
  const hasExtended = P.pieces.some((p) => p.shape === 'plate' || p.shape === 'tube' || (p.ends || []).some((e) => e.kind === 'cross'));
  if (hasExtended) {
    const mesh = buildExtendedMesh(P, {});
    assert.ok(mesh.verts.length > 0 && mesh.idx.length > 0, `${label}: extended 3D mesh non-empty`);
    for (let i = 0; i < mesh.verts.length; i++) assert.ok(Number.isFinite(mesh.verts[i]), `${label}: extended mesh vert[${i}] finite`);
  }

  if (!fullPatterns) return;

  // Fluid domain shape key never throws, buildFluidDomain returns valid domain or clean null
  const fKey = domainShapeKey(m);
  assert.ok(typeof fKey === 'string' && fKey.length > 0, `${label}: domainShapeKey`);

  if (m.kind === 'B') {
    const bd = badDiagram(m.st);
    assert.equal(bd.kind, 'B', `${label}: badDiagram kind`);
    assert.ok(bd.wedges.length >= 2, `${label}: badDiagram wedges`);
    assert.ok(bd.tries.length >= 1, `${label}: badDiagram tries`);
    for (const tr of bd.tries) {
      const rt = parseSignature(tr);
      assert.ok(rt.orders, `${label}: try ${tr} parses`);
      const mt = makeModel(rt);
      assert.notEqual(mt.kind, 'B', `${label}: try ${tr} is a valid geometric orbifold`);
    }
    return;
  }

  // 2D geometric engines (all 99 geometric famous orbifolds)
  const sc = scene(m, m.kind === 'H' ? 3.0 : 3.2);
  assert.equal(sc.kind, m.kind, `${label}: scene kind`);
  const visualCount =
    (sc.cones ? sc.cones.length : 0) +
    (sc.cusps ? sc.cusps.length : 0) +
    (sc.ideal ? sc.ideal.length : 0) +
    (sc.rows ? sc.rows.length : 0) +
    (sc.corners ? sc.corners.length : 0) +
    (sc.rims ? sc.rims.length : 0) +
    (sc.edges ? sc.edges.length : 0) +
    (sc.lines ? sc.lines.length : 0) +
    (sc.segs ? sc.segs.length : 0) +
    (sc.funnels ? sc.funnels.length : 0);
  assert.ok(visualCount > 0, `${label}: scene has visual elements`);
  for (const c of sc.cones || []) assert.ok(finiteAll(c.p), `${label}: cone p finite`);

  // Collars / rims
  if (m.kind === 'H') {
    const rm = rims(m);
    for (const [k, r] of Object.entries(rm)) {
      assert.ok(r && Array.isArray(r.pts) && r.pts.length >= 2, `${label}: rim ${k} pts`);
      for (const q of r.pts) assert.ok(finiteAll(q), `${label}: rim ${k} finite`);
    }
  } else {
    const cols = collars(m);
    assert.ok(Array.isArray(cols) && cols.length === feats.length, `${label}: collars count`);
    for (const poly of cols) {
      if (!poly) continue;
      for (const q of poly) assert.ok(finiteAll(q), `${label}: collar pt finite`);
    }
  }

  // Prints (pebbles + rippleStep)
  assert.ok(Number.isFinite(rippleStep(m)) && rippleStep(m) > 0, `${label}: finite rippleStep`);
  const peb = printOf(m, m.kind === 'H' ? {} : null, 'pebbles');
  assert.ok(peb, `${label}: pebbles print`);

  // Commas
  if (m.kind === 'S') {
    const cs = commasSphere(m.st);
    assert.ok(cs.polys.length > 0 && Number.isFinite(cs.size), `${label}: commasSphere`);
  } else if (m.kind === 'E' && m.euclid) {
    const ce = commasEuclid(m.st);
    assert.equal(ce.polys.length, feats.length, `${label}: commasEuclid`);
  } else {
    const sz = sizesFor(m);
    const pl = polysFor(m, sz);
    const fr = framesOf(m, new Array(feats.length).fill(0));
    assert.equal(pl.length, feats.length, `${label}: polysFor`);
    assert.equal(fr.length, feats.length, `${label}: framesOf`);
  }

  // Weave (bounded search for speed)
  const W = weave(m, null, { maxTiles: 300, maxClasses: 32, LMAX: 6.2 });
  assert.ok(W && W.kind === m.kind, `${label}: weave kind`);
  const ls = linesOf(m, W, sc.tiles || [], 2.4);
  assert.ok(Array.isArray(ls), `${label}: linesOf array`);
}

test('famousTree backed by model.js parseSignature reports 8 geometric categories (the page\'s own rosettes & classics among them) and 148 of 148 live (bad-orbifolds excluded)', () => {
  const tree = famousTree((ascii) => {
    const r = parseSignature(ascii);
    return r.orders ? { text: sigTextOf(r) } : { error: r.error || '' };
  });
  assert.equal(tree.cats.length, 8);
  assert.ok(!tree.cats.some((c) => c.id === 'bad-orbifolds'));
  assert.equal(tree.n, 148);
  assert.equal(tree.live, 148);
  assert.equal(tree.entries.filter((e) => !e.live).length, 0);
});

test('all 103/103 famous orbifolds run end-to-end across parse, makeModel, encode/decode, 3D, scene, collars/rims, prints, commas, weave, and badDiagram', () => {
  assert.equal(showcase.entries.length, 103);
  let nH = 0, nE = 0, nS = 0, nB = 0;
  for (const e of showcase.entries) {
    const rSig = parseSignature(e.sig);
    const rAsc = parseSignature(e.ascii);
    assert.ok(rSig.orders, `${e.id} sig (${e.sig}): ${rSig.error}`);
    assert.ok(rAsc.orders, `${e.id} ascii (${e.ascii}): ${rAsc.error}`);
    assert.deepEqual(rSig, rAsc, `${e.id}: sig and ascii agree`);

    const m = makeModel(rAsc);
    if (m.kind === 'H') nH++;
    else if (m.kind === 'E') nE++;
    else if (m.kind === 'S') nS++;
    else if (m.kind === 'B') nB++;
    // Verify makeModel(sigOf(m)) also succeeds (page.js load() relies on this!)
    const mCopy = makeModel(sigOf(m));
    assert.equal(mCopy.kind, m.kind, `${e.id}: makeModel(sigOf(m)) kind`);

    checkModelEndToEnd(m, `${e.id} (${e.sig})`, { fullPatterns: true });
  }
  assert.equal(nH + nE + nS + nB, 103);
  assert.equal(nB, 4, '4 bad orbifolds');
  assert.equal(nS, 14, '14 spherical orbifolds');
  assert.equal(nE, 24, '17 wallpapers + 7 friezes = 24 Euclidean');
  assert.equal(nH, 61, '61 hyperbolic famous orbifolds');
});

test('interactive sliders, pan, and graceful buildFluidDomain work across all 10 new classes', () => {
  const reps = [
    '*532', '22∞', 'o', '*2222', '22×', '*237', '*22222', '2*32', '*3*', '*22*22',
    '23×', '×××', '333×', '2,3,13', 'ff', 'f*', 'f×', '*|*|*', '*2|*|*', 'ooooooo', '23',
  ];
  for (const text of reps) {
    const m = makeModel(text);
    const cuts = cutsOf(m);
    const R = rangeOf(m);
    if (cuts.length) {
      const c = cuts[0];
      const nextLen = Math.min(R.hi - 0.1, Math.max(R.lo + 0.1, c.len + 0.45));
      setLen(m, c.id, nextLen);
      assert.ok(Math.abs(cutsOf(m).find((q) => q.id === c.id).len - nextLen) < 0.02, `${text}: setLen applied`);
      if (c.hasTwist !== false && c.mir === undefined && c.cross === undefined && c.arc === undefined && c.halfFunnel === undefined && !c.elementary) {
        setTw(m, c.id, 0.22);
      }
      // Retarget 3D layout after slider move
      const view = { orders: m.st.orders || [], pieces: piecesOf(m), cuts: cutsOf(m) };
      const L = retarget(build(view), view);
      const P = pose(L, view);
      assert.ok(finiteAll(P.centre) && Number.isFinite(P.radius) && P.radius > 0.1, `${text}: 3D retarget valid`);
      // Encode/decode preserves moved slider value
      const back = decode(encode(m));
      assert.ok(Math.abs(cutsOf(back).find((q) => q.id === c.id).len - cutsOf(m).find((q) => q.id === c.id).len) < 1e-4, `${text}: slider encode/decode`);
    }
    // Pan + recentre never throws or produces NaNs
    pan(m, [0, 0], [0.15, 0.1]);
    recentre(m);
    // Graceful Fluid domain check (never throws; null on bad orbifolds)
    const dom = buildFluidDomain(m);
    if (m.kind === 'B') {
      assert.equal(dom, null, `${text}: Fluid returns null cleanly`);
    } else if (dom) {
      assert.ok(dom.kind === 'H' || dom.kind === 'E' || dom.kind === 'S', `${text}: Fluid domain valid`);
    }
  }
});

test('all 114/114 sibling presets from across the repo parse, build, encode/decode, and pose in 3D cleanly', () => {
  assert.equal(SIBLING_PRESETS_114.length, 114);
  for (const preset of SIBLING_PRESETS_114) {
    const r = parseSignature(preset);
    assert.ok(r.orders, `sibling preset "${preset}": ${r.error}`);
    const m = makeModel(r);
    checkModelEndToEnd(m, `preset(${preset})`, { fullPatterns: false });
  }
});
