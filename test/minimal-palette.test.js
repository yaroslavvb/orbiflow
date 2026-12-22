import {decode} from '../src/model.js';
import {scrollLayoutDomain} from '../src/fluid-domain.js';

// Reference answers in the integration suite only. No shared scene object.
function reference({spec:{sig,...params}}){
  return decode(new URLSearchParams({k:sig,...params}));
}
import test from 'node:test';
import assert from 'node:assert/strict';
import { COLORS } from '../src/signature.js';
import { JET_INKS, clockInk, tcInk } from '../src/ink-palette.js';
import { QUOTIENT_PALETTE } from '../src/quotient-palette.js';
import { flatPantsAt } from '../src/pants-flat.js';
import { pantsColouring } from '../src/hyp-pieces.js';
import { locate } from '../src/tile-locate.js';
import { catalog } from '../minimal/catalog.js';
import { dot, kernel } from '../minimal/geometry.js';
import { surface } from '../minimal/surface.js';
import { solve } from '../minimal/symmetry.js';
import { jetPalette } from '../minimal/palette.js';
import clocks from '../minimal/prints/clocks.js';
import jets from '../minimal/prints/jets.js';
import { nozzles } from '../minimal/prints/nozzles.js';
import pebbles from '../minimal/prints/pebbles.js';
import quotient from '../minimal/prints/quotient.js';

test('Jets use feature ink for plain, identity and timing-only assignments', () => {
  const scene = kernel(surface('*642'));
  for (const token of ['', 'c3.0.0.0', 't2.0.0.1']) {
    const tc = solve(scene,token);
    const { planes, slots, inkA, inkB } = jetPalette(scene,tc,nozzles(scene,tc));
    assert.equal(planes,1);
    assert.deepEqual(inkA,JET_INKS.flatMap(ink=>ink.a));
    assert.deepEqual(inkB,JET_INKS.flatMap(ink=>ink.b));
    assert.ok(new Set(slots).size>=3);
  }
});

test('Each feature has an ink in the order of the symbol, wherever the polygon starts', () => {
  for (const sig of catalog) {
    const { features } = surface(sig);
    assert.ok(features.every(({ fi },i)=>!i || features[i-1].fi<=fi),sig);
  }
  const features = [{},{},{},{}], tc = { n:1,walls:[] };
  const slots = jets => jetPalette({ features },tc,jets.map(([i,own=0])=>({ feature:features[i],own }))).slots;
  assert.deepEqual(slots([[3],[3],[1],[1]]),[3,3,1,1]);
  assert.deepEqual(slots([[1,0],[1,1],[1,2]]),[1,2,3]);
});

test('Jets and Clocks use Orbiflow’s palette order for every colour count', () => {
  const scene = kernel(surface('o'));
  for (let n=2; n<=8; ++n) {
    const tc = solve(scene,{ n,col:[1,0] });
    const { planes, inkA, inkB } = jetPalette(scene,tc,nozzles(scene,tc));
    const { clockInks } = clocks.setup(scene,tc);
    assert.equal(planes,n);
    for (let i=0; i<n; ++i) {
      const triple = a => a.slice(3*i,3*i+3);
      assert.deepEqual(triple(inkA),tcInk(n,i).a);
      assert.deepEqual(triple(inkB),tcInk(n,i).b);
      assert.deepEqual(triple(clockInks),clockInk(n,i));
    }
  }
});

test('Symmetry permutes independent jet colours within a cell, including with delayed copies', () => {
  for (const token of ['c2.0.0.1','c2.0.0.1_t2.0.0.1']) {
    const scene = kernel(surface('*642')), tc = solve(scene,token);
    const jets = nozzles(scene,tc);
    const { slots } = jetPalette(scene,tc,jets);
    assert.deepEqual(slots,jets.map(({ feature })=>scene.features.indexOf(feature)%2));
    assert.deepEqual(new Set(slots),new Set([0,1]));
  }
});

test('A corner jet uses the fixed ink of the neighbouring mirror', () => {
  const scene = kernel(surface('*642'));
  const tc = { n:3,walls:scene.walls.map(()=>({ perm:[1,0,2] })) };
  const jets = nozzles(scene,tc);
  assert.ok(jets.every(({ beside })=>scene.walls[beside].what.type==='mirror'));
  assert.deepEqual(jetPalette(scene,tc,jets).slots,[2,2,2]);
});

test('A jet beside a mirror takes an ink that the mirror keeps, wherever there is one', () => {
  for (const [sig,token] of [['**','p3.021.021.012'],['*x','p3.102.012'],['22*','p3.012.021.012'],
    ['2*','p3.012.021'],['*','p3.210'],['*642','p3.021.012.012']]) {
    const scene = kernel(surface(sig)), tc = solve(scene,token);
    const jets = nozzles(scene,tc), { slots } = jetPalette(scene,tc,jets);
    jets.forEach(({ beside },i)=>{
      const perm = tc.walls[beside]?.perm;
      if (perm?.some((v,ink)=>v===ink)) assert.equal(perm[slots[i]],slots[i],sig);
    });
  }
  const strip = kernel(surface('**')), tc = solve(strip,'p3.021.102.012');
  const { slots } = jetPalette(strip,tc,nozzles(strip,tc));
  assert.deepEqual([...slots].sort(),[0,2]);
});

test('Permuting three dyes changes the dye atlas without duplicating velocity', () => {
  const scene = kernel(surface('**'));
  const gpu = { field:size=>({ size,release(){} }), pass:()=>()=>{}, filter(){} };
  const run = (_,input,standard)=>standard(input);
  const grid = token => jets.create(gpu,scene,run,solve(scene,token))
    .advance({ delta:0,view:{},scale:100 }).grid;
  const plain = grid('t6.0.0.1');
  const color = grid('p3.021.102.012_t6.0.0.1');
  assert.equal(color.simRes,plain.simRes);
  assert.ok(color.dyeRes>plain.dyeRes);
  assert.ok(color.dyeRes<=1280);
});

test('Static layers keep their feature and piece colours when a clock setting is present', () => {
  for (const sig of ['*532','*642','*2222','3*3','oo']) {
    const scene = kernel(surface(sig));
    for (const layer of [pebbles,quotient]) {
      assert.deepEqual(layer.setup(scene,{ n:3 }),layer.setup(scene));
    }
    const { stones } = pebbles.setup(scene);
    for (let i=3; i<stones.length; i+=4) {
      assert.ok(COLORS[stones[i]%COLORS.length]);
      assert.ok(COLORS[Math.floor(stones[i]/COLORS.length)]);
    }
    const { cutCount, cutPlanes, homeHue } = quotient.setup(scene);
    assert.ok(QUOTIENT_PALETTE[homeHue]);
    for (let i=0; i<cutCount; i++) assert.ok(QUOTIENT_PALETTE[cutPlanes[4*i+3]]);
  }
});

test('A Quotient sector can cross an original cut in any flat decomposition', () => {
  for (const sig of ['2222','*2222','2*22']) {
    const scene = kernel(surface(sig)), { flatHalf:h } = quotient.setup(scene);
    assert.ok(h>0,sig);
    for (const k of [-3.5,-2.7,-1.1,-.8,.15,.99,1.01,2.7,3.3]) {
      const piece = Math.floor((k+1)/2) & 1;
      assert.equal(flatPantsAt(reference(scene),[0,k*h]).piece,piece,sig);
    }
  }
});

test('The full catalog fits the Quotient cut shader without truncation', () => {
  for (const sig of catalog) {
    const scene = kernel(surface(sig));
    const { cutCount, cutPlanes, flatHalf } = quotient.setup(scene);
    assert.ok(cutCount<=2*Math.max(3,scene.walls.length),sig);
    assert.equal(cutPlanes.length,4*Math.max(cutCount,1),sig);
    assert.ok([flatHalf,...cutPlanes].every(Number.isFinite),sig);
    for (let i=0; i<cutCount; i++) {
      assert.ok(QUOTIENT_PALETTE[cutPlanes[4*i+3]],sig);
      if (i) assert.ok(cutPlanes[4*i+2] <= cutPlanes[4*i-2],sig);
    }
  }
});

test('Hyperbolic Quotient hues follow the original cuts inside a fan sector', () => {
  for (const sig of ['3333','oo']) {
    const scene = kernel(surface(sig)), model = reference(scene);
    const { st,geo } = model, base = scrollLayoutDomain(model);
    const { cutCount, cutPlanes, homeHue } = quotient.setup(scene);
    const hues = pantsColouring(st,geo.sides,QUOTIENT_PALETTE.length);
    const origin = { y:base.domPants,par:0,M:base.C0 };
    const sampled = new Set();
    for (const v of scene.vertices) for (const t of [.05,.3,.57,.79,.94]) {
      const p = scene.G.mix(scene.center,v,t);
      const tile = locate(geo,p,origin);
      assert.ok(tile,sig);
      let hue = homeHue;
      for (let i=0; i<4*cutCount; i+=4) {
        if (dot(p,cutPlanes.slice(i,i+3))>0) hue = cutPlanes[i+3];
      }
      assert.equal(hue,hues[tile.y],sig);
      sampled.add(hue);
    }
    assert.ok(sampled.size>1,sig);
  }
});
