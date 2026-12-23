import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { DEVICES } from '../tools/lib/devices.mjs';
import { input } from '../mini/input.js';
import { camera } from '../mini/camera.js';
import { charts, chartShader } from '../mini/charts.js';
import { apply, dot, kernel, mul } from '../mini/fold.js';
import { copiesOf, nozzles } from '../mini/prints/jets/nozzles.js';
import { shutter } from '../mini/shutter.js';
import { catalog } from '../mini/catalog.js';
import { surface } from '../mini/surface.js';
import { solve } from '../mini/time-color.js';
import { decode, encode, update } from '../mini/viewer/state.js';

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

test('the addresses of Minimal Slow lead to Orbiflow Mini and take the view along', () => {
  for (const [name, to] of [['index.html','orbiflow-mini/'], ['classic.html','orbiflow-mini/classic.html']]) {
    const old = new URL('../docs/orbiflow-minimal-slow/' + name,import.meta.url), page = readFileSync(old,'utf8');
    let next;
    const location = { search:'?debug=1', hash:'#k=*642&print=jets', replace: url => (next = new URL(url,old)) };
    new Function('location',/<script>(.*)<\/script>/.exec(page)[1])(location);
    assert.equal(next.href,new URL('../docs/' + to,import.meta.url).href + '?debug=1#k=*642&print=jets');
    assert.ok(existsSync(new URL(next.pathname,next)),name);
  }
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

test('an exposure is one step long, behind the picture, with soft ends on a long step', () => {
  const lens = shutter(), four = () => 4;
  const at = (film,height=864,open=1) => {
    const { poses,pixels,gap } = film.expose({ x:99 },open,height,four);
    return { x:poses.map(p=>p.x), light:poses.map(p=>p.light), pixels, gap };
  };
  // At rest and with the shutter shut the view is sharp, where it stands.
  assert.deepEqual(at(lens),{ x:[99],light:[1],pixels:0,gap:undefined });
  lens.record({ at:t=>({ x:10*t }), pixels:10 });
  assert.deepEqual(at(lens,864,0).x,[99]);
  assert.deepEqual(at(lens,864,.5).x,[9.375,8.125,6.875,5.625]);
  // The first moving picture has its whole step, evenly, and no older pose.
  let shot = at(lens);
  assert.deepEqual([shot.x,shot.light,shot.pixels],[[8.75,6.25,3.75,1.25],[1,1,1,1],10]);
  assert.deepEqual([shot.gap.at(0).x,shot.gap.at(1).x,shot.gap.pixels],[7.5,10,2.5]);
  // A step of two 72nds of the height goes on over the whole step before.
  lens.record({ at:t=>({ x:10+24*t }), pixels:24 });
  lens.record({ at:t=>({ x:34+24*t }), pixels:24 });
  shot = at(lens);
  assert.deepEqual([shot.x,shot.light,shot.pixels],[[52,40,28,16],[.25,.75,.75,.25],48]);
  // It never reaches further back than the picture came, nor by more than its
  // own step when that brakes.
  for (const [before,now] of [[1,24],[96,24]]) {
    lens.record({ at:t=>({ x:before*t }), pixels:before });
    lens.record({ at:t=>({ x:before+now*t }), pixels:now });
    assert.ok(Math.abs(at(lens).pixels-now*(1+Math.min(before/now,now/before)))<1e-9);
  }
  // The picture after a stop is sharp at once.
  lens.record(null);
  assert.deepEqual(at(lens).x,[99]);
});

test('a moving picture has a blur of one step in every chart, and a stop is sharp', () => {
  const [width,height] = [1728,963], across = Array.from({ length:49 },(_,i)=>(i+.5)/49);
  // A small chart in the middle of the screen or far to its side, and a close look.
  for (const { id,kind } of charts) for (const [zoom,pan] of [[.3,[0,0]],[.3,[1.2,-.6]],[1,[0,0]],[4,[0,0]]]) {
    const state = load(`#k=${{ H:'*642',E:'2222',S:'332' }[kind]}&chart=${id}&play=1&rate=2`);
    // Without walls the pose stays in one tile.
    state.scene = { ...state.scene,walls:[] };
    const { projection,chartParameter,scene:{ G } } = state, r = chartParameter?.value;
    const eye = eyeFor(state,{ width,height });
    eye.reset(false,{ zoom,pan });
    const before = eye.view();
    // A pattern with a clock asks for four instants, moving or not.
    let shot = eye.expose(500,1/60,(pixels,least)=>least,{ instants:4 });
    assert.equal(shot.views.length,4);
    // Carry the points of a dense grid through the chart, and find the step
    // that four in five of them do not exceed.
    const { matrix,center:[x,y],radius } = eye.view(), back = mul(G.inverse(before.matrix),matrix);
    const ways = across.flatMap(u=>across.map(v=>[(u*width-x)/radius,(y-v*height)/radius]))
      .filter(z=>projection.edge(z)*radius>2)
      .map(z=>[z,projection.fromModel(apply(back,projection.toModel(z,r)),r)])
      .map(([z,old])=>old ? radius*Math.hypot(z[0]-old[0],z[1]-old[1]) : 0).sort((a,b)=>a-b);
    const step = ways[Math.floor(.8*ways.length)];
    // Peirce repeats its square, and fromModel knows the first one only.
    if (id!=='peirce') assert.ok(shot.step>.7*step && shot.step<1.4*step,`${id} at ${zoom}: ${shot.step} for ${step}`);
    for (let i=1; i<4; i++) shot = eye.expose(500+17*i,1/60,()=>2);
    assert.ok(shot.exposure.pixels>=shot.step && shot.exposure.pixels<=2*shot.step+1e-9,id);
    state.playing = false;
    shot = eye.expose(600,1/60,()=>2);
    assert.deepEqual([shot.views.length,shot.step,shot.exposure.pixels,shot.smear],[1,0,0,null]);
  }
});

test('the lateness of a callback moves nothing, and a shut shutter draws', () => {
  const states = [0,3].map(late => {
    const state = load('#k=332&play=1&rate=4'), eye = eyeFor(state,{ width:1728,height:963 });
    for (let i=0; i<9; i++) eye.expose(500+17*i+late*(i%2),1/60,()=>2);
    return eye.pose().matrix;
  });
  assert.deepEqual(...states);
  const state = load('#k=332&play=1&rate=4&shutter=0');
  const shot = eyeFor(state,{ width:1728,height:963 }).expose(500,1/60,()=>2);
  assert.deepEqual([shot.views.length,shot.smear],[1,null]);
});

test('every feature of the catalog has a jet, and each jet stands in the tile', () => {
  for (const sig of catalog) {
    const s = kernel(surface(sig)), tc = solve(s);
    const jets = nozzles(s,tc);
    assert.deepEqual(new Set(jets.filter(j=>j.push>0).map(j=>j.feature)),new Set(s.features),sig);
    for (const jet of jets) {
      const copies = copiesOf(s,tc,jet);
      assert.ok(copies.flatMap(c=>[...c.place,...c.action]).every(Number.isFinite),sig);
      const [x,y,u,v] = copies[0].place, f = 1/(1+s.G.sgn*(x*x+y*y)/4);
      const p = apply(s.world,[x*f,y*f,2*f-1]);
      assert.ok(s.walls.every(w=>dot(p,w.normal)<=1e-5),sig);
      assert.ok(Math.abs(Math.hypot(u,v)-1)<1e-9,sig);
      assert.ok([x,y].every((z,i)=>z>s.low[i] && z<s.low[i]+s.span[i]),sig+' has a jet off its page');
    }
  }
});

test('a plume along a mirror has its image beside it, and a split one keeps its distance', () => {
  const s = kernel(surface('*642'));
  // The copies of a jet nearest to it, over its distance to them in radii.
  const gap = (tc,jet) => {
    const [[x,y],...others] = copiesOf(s,tc,jet).map(c=>c.place);
    const scale = 1/(1-(x*x+y*y)/4);
    return Math.min(...others.map(([u,v])=>Math.hypot(u-x,v-y)*scale))/jet.radius;
  };
  const blowing = tc => nozzles(s,tc).filter(j=>j.push);
  const plain = solve(s);
  for (const jet of blowing(plain)) assert.ok(gap(plain,jet)<4);
  const timed = { ...plain,walls:s.walls.map(()=>({ perm:[0],time:1 })) };
  for (const jet of blowing(timed)) {
    assert.equal(jet.beside,undefined);
    // Six radii, or a little less where a thin nozzle was widened.
    assert.ok(gap(plain,jet)>5.4 && gap(plain,jet)<6.1);
  }
});

test('wheel zoom settles at the pointer on all screens, even when paused', () => {
  const state = load('#k=*642&paused=1');
  for (const {viewport} of DEVICES) {
    const eye = eyeFor(state,viewport);
    const z = eye.view().radius, at = [viewport.width*.44,viewport.height*.49];
    const heard = {}, canvas = {addEventListener:(type,f)=>{heard[type]=f;},getBoundingClientRect:()=>({...viewport,left:0,top:0})};
    const hand = input(canvas,state,eye);
    const step = now=>eye.expose(now,1/60,()=>6,{ navigating:hand.step(now,1/60) });
    heard.wheel({ctrlKey:true,deltaX:0,deltaY:-100*Math.log(2),deltaMode:0,clientX:at[0],clientY:at[1],timeStamp:99,preventDefault(){}});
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
    eye.expose(500+i*50,.05,()=>6);
    assert.ok(eye.pose().matrix.every(x=>Math.abs(x)<100));
  }
});

test('the camera gives the pixels to a unit of length in the middle of each chart', () => {
  for (const [hash,over] of [['#k=*642',2],['#k=*642&chart=klein',1],['#k=*532',1],['#k=2222',1]]) {
    const state = load(hash), eye = eyeFor(state,{ width:800,height:600 });
    const { scale } = eye.expose(0,1/60,()=>1);
    assert.ok(Math.abs(scale*over/eye.view().radius-1)<1e-5,hash);
  }
});
