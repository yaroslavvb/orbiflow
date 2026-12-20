import test from 'node:test';
import assert from 'node:assert/strict';
import { DEVICES } from '../tools/lib/devices.mjs';
import { input } from '../minimal/input.js';
import { camera } from '../minimal/camera.js';
import { charts, chartShader } from '../minimal/charts.js';
import { apply, dot, kernel } from '../minimal/geometry.js';
import { nozzles } from '../minimal/prints/jets.js';
import { shutter } from '../minimal/shutter.js';
import { catalog } from '../minimal/catalog.js';
import { surface } from '../minimal/surface.js';
import { solve } from '../minimal/symmetry.js';
import { decode, encode, update } from '../minimal/view.js';

const fields = [{ id:'jets' }];
const load = hash => update({},decode(hash),fields);
const eyeFor = (state, {width,height}=DEVICES[0].viewport) => {
  const eye = camera({clientWidth:width,clientHeight:height}, state, () => {});
  eye.reset();
  return eye;
};

test('cut editor patches, camera and solved assignments round-trip through the same link', () => {
  const initial = load('#k=3333&p=02a.a13&c=2.8_0_0&chart=band&play=1&paused=1');
  const next = update(initial,{c:'2.8_0.1_0'},fields);
  assert.equal(next.scene.spec.p,'02a.a13');
  assert.equal(next.scene.spec.c,'2.8_0.1_0');
  assert.equal(next.playing,true);
  assert.equal(next.paused,true);
  assert.notDeepEqual(next.scene.walls,initial.scene.walls);
  assert.throws(()=>update(next,{c:'2.8_10_0'},fields));
  assert.equal(next.scene.spec.c,'2.8_0.1_0');
  const before = load('#k=**&e=2&tc=t6.0.0.1&shutter=35&marks=1');
  const changed = update(before,{e:'3'},fields);
  const pose = eyeFor(changed).pose();
  const link = encode(changed,pose);
  assert.equal(encode(load(link),decode(link).pose),link);
  assert.equal(load(link).tc.token,before.tc.token);
  assert.deepEqual(load(link).scene.spec,{sig:'**',e:'3'});
  assert.throws(()=>load('#k=o&chart=band'));
});

test('a chart is invertible on its visible interior and defines both shader functions', () => {
  for (const chart of charts) {
    assert.doesNotMatch(chartShader(chart),/undefined/);
    for (const z of [[0,0],[.23,-.34],[-.51,.4]]) {
      assert.ok(chart.edge(z)>0);
      const p = chart.toModel(z), q = chart.toModel(chart.fromModel(p));
      assert.ok(p.every((x,i)=>Math.abs(x-q[i])<1e-5),chart.id+' '+z);
    }
  }
});

test('one shutter samples through a gesture and collapses to one view at rest', () => {
  const lens = shutter();
  lens.record(40,t=>10*t,20);
  lens.record(60,t=>10+5*t,20);
  assert.deepEqual(lens.expose(15,60,60,3),[0,5,12.5]);
  assert.deepEqual(lens.expose(15,120,60,24),[15]);
  lens.record(140,t=>15+t,20);
  assert.deepEqual(lens.expose(16,140,0,24),[16]);
});

test('jet origins are finite and at least one is inside each catalog tile', () => {
  for (const sig of catalog) {
    const s = kernel(surface(sig));
    const jets = nozzles(s,solve(s));
    assert.ok(jets.flat().every(Number.isFinite),sig);
    const inside = jets.filter(([x,y])=>{
      const f = 1/(1+s.G.sgn*(x*x+y*y)/4);
      const p = apply(s.world,[x*f,y*f,2*f-1]);
      return s.walls.every(w=>dot(p,w.normal)<=1e-5);
    });
    assert.ok(inside.length>0,sig);
    if (sig==='*642') assert.equal(inside.length,jets.length);
  }
});

test('wheel zoom settles at the pointer on all screens, even when paused', () => {
  const state = load('#k=*642&paused=1');
  for (const {viewport} of DEVICES) {
    const eye = eyeFor(state,viewport);
    const z = eye.view().radius, at = [viewport.width*.44,viewport.height*.49];
    const hand = input({addEventListener(){},getBoundingClientRect:()=>({...viewport,left:0,top:0})},state,eye);
    const step = now=>eye.expose(now,1/60,6,hand.step(now,1/60));
    hand.zoomBy(Math.log(2),...at);
    step(100);
    assert.ok(eye.view().radius>z && eye.view().radius<z*2);
    for (let i=1;i<=60;i++) step(100+i*17);
    assert.ok(Math.abs(eye.view().radius/z-2)<1e-8);
    assert.ok(Math.abs(eye.view().center[0]-(viewport.width-at[0]))<1e-6);
  }
});

test('transported trajectory stays finite through several minutes of hyperbolic motion', () => {
  const state = load('#k=*642&dir=mirror.1&play=1&rate=4&shutter=0');
  const eye = eyeFor(state);
  for (let i=0;i<3600;i++) {
    eye.expose(500+i*50,.05,6);
    assert.ok(eye.pose().matrix.every(x=>Math.abs(x)<100));
  }
});
