import test from 'node:test';
import assert from 'node:assert/strict';
import { DEVICES } from '../tools/lib/devices.mjs';
import { chartGeom, project, unproject } from '../src/chart.js';
import { baseFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { decode as readModel } from '../src/model.js';
import { PEIRCE_K, peirceToS2 } from '../src/sphere-chart.js';
import { RADIAL_CHARTS, RADIAL_RANGE, resetRadialParams, setRadialParam } from '../src/radial-chart.js';
import { camera } from '../minimal/camera.js';
import { catalog } from '../minimal/catalog.js';
import { charts } from '../minimal/charts.js';
import { input } from '../minimal/input.js';
import { inv, mul, rotation } from '../minimal/geometry.js';
import { parseSignature } from '../minimal/signature.js';
import { decode, encode, update } from '../minimal/view.js';

const change = (state,patch) => update(state,patch,[{id:'jets'}]);
const load = hash => change({},decode(hash));
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-8,`${a} ≠ ${b}`);

test('log opens at the surface’s reach, while a hand-set reach follows the user', () => {
  const start = load('#k=*642&chart=log');
  near(start.chartParameter.value,2);
  near(change(start,{sig:'oo'}).chartParameter.value,4.4);
  near(change(start,{sig:'oooooo'}).chartParameter.value,7.7);
  const picked = change(start,{chartParam:6.55});
  const away = change(picked,{chart:'area'});
  assert.doesNotMatch(encode(away),/reach=/);
  const back = change(away,{sig:'oo',chart:'log'});
  near(back.chartParameter.value,6.55);
  near(start.chartParameter.value,2);
  const reset = change(back,{chartParam:back.chartParameter.own});
  assert.doesNotMatch(encode(reset),/reach=/);
  near(change(reset,{sig:'*642'}).chartParameter.value,2);
  near(change(picked,decode('#k=*642&chart=log')).chartParameter.value,2);
});

test('original camera links and initial frames use the surface’s picture coordinates', () => {
  const {width,height} = DEVICES[0].viewport;
  const flatAndSpherical = catalog.filter(sig=>parseSignature(sig).kind!=='H');
  for (const hash of [
    ...flatAndSpherical.map(sig=>'#k='+sig), '#k=*2222&e=2',
    '#k=*642&chart=log', '#k=oo', '#k=3333&p=01a.a23&c=2.63392_0_0&chart=log&v=1_-.25_1.14_1.49',
    '#k=23x&p=01a&c=2.4_0_1_x0&v=0_1.6312854294_0.3283567691_1.783246655_f',
    '#k=o&v=.25_-.5_.8', '#k=**&e=2&v=-1.680952_0.1167876_0',
    '#k=*532&v=0_0_0_1', '#k=*532&v=0_.6_0_.8',
  ]) {
    const state = load(hash);
    const eye = camera({clientWidth:width,clientHeight:height},state,()=>{});
    eye.reset(false,decode(hash));
    // Construct both models independently. Only the final camera matrices
    // should agree, even when their internal domains have different shapes.
    const model = readModel(hash);
    const { M, Vi, view } = picToDomMatrix(model,baseFluidDomain(model));
    const original = M ?? Vi ?? inv(view);
    eye.pose().matrix.forEach((x,i)=>near(x,original[i]));
    eye.reset(false,{dir:state.path.id});
    assert.deepEqual(eye.pose().matrix,state.path.frame);
  }
});

function controls(state,{width,height}) {
  const canvas = Object.assign(new EventTarget(),{
    clientWidth:width, clientHeight:height, getBoundingClientRect:()=>({left:10,top:20}),
  });
  const eye = camera(canvas,state,()=>{});
  const hand = input(canvas,state,eye);
  let now = 100;
  function step(n=1) {
    while (n--) {
      now += 1000/60;
      eye.expose(now,1/60,()=>6,{ navigating:hand.step(now,1/60) });
    }
  }
  function send(type,details) {
    const event = Object.assign(new Event(type),{
      clientX:10+width/2,clientY:20+height/2,deltaX:0,deltaY:0,deltaMode:0,...details,
    });
    Object.defineProperty(event,'timeStamp',{value:now});
    canvas.dispatchEvent(event);
  }
  eye.reset();
  return {eye,step,send};
}

test('wheel and trackpad actions stay distinct across all twelve projections', () => {
  for (const {id,kind} of charts) {
    const sig = {H:'*642',E:'o',S:'*532'}[kind];
    const state = load('#k='+sig+'&chart='+id+'&paused=1');
    const {eye,step,send} = controls(state,DEVICES[0].viewport);
    const start = eye.pose();
    send('wheel',{deltaX:12,deltaY:3});
    step(1);
    assert.notDeepEqual(eye.pose(),start,id);
    near(eye.pose().zoom,start.zoom);
    step(10);
    send('wheel',{deltaY:-120});
    step(45);
    assert.ok(eye.pose().zoom>start.zoom,id);
    const zoomed = eye.pose();
    send('wheel',{deltaY:20,shiftKey:true});
    step(45);
    near(eye.pose().zoom,zoomed.zoom);
    if (id==='band') assert.deepEqual(eye.pose(),zoomed);
    else assert.notDeepEqual(eye.pose().matrix,zoomed.matrix,id);
    send('gesturestart',{scale:1,rotation:0});
    send('gesturechange',{scale:1.5,rotation:5});
    send('gesturechange',{scale:2,rotation:10});
    send('gestureend',{});
    step(45);
    near(eye.pose().zoom,2*zoomed.zoom);
  }
});

test('a diagonal fling at either end of a narrow band keeps a restorable pose', () => {
  for (const side of [-1,1]) {
    const state = load('#k=*642&chart=band&paused=1');
    const {viewport} = DEVICES.find(d=>d.id==='pixel-10');
    const {eye,step,send} = controls(state,viewport);
    const radius = eye.view().radius;
    eye.reset(false,{zoom:.18});
    const point = i=>({ pointerType:'touch',pointerId:1,button:0,
      clientX:10+viewport.width/2+side*(.9*radius-45*i),clientY:20+viewport.height/2+i });
    send('pointerdown',point(0));
    for (let i=1; i<=4; i++) {
      step();
      send('pointermove',point(i));
    }
    send('pointerup',point(4));
    step(3);
    const moving = eye.pose();
    for (let i=0; i<45; ++i) {
      step();
      assert.ok(decode(encode(state,eye.pose())).pose);
    }
    assert.notDeepEqual(eye.pose().matrix,moving.matrix);
  }
});

test('Peirce covers neighbouring squares, the poles and their shared edges', () => {
  const chart = charts.find(c=>c.id==='peirce');
  const close = (p,q)=>assert.ok(Math.hypot(...p.map((v,i)=>v-q[i]))<4e-8);
  for (let i=-16; i<=16; ++i) for (let j=-16; j<=16; ++j) {
    const x = i/6, y = j/6;
    const p = chart.toModel([x,y]);
    close(p,peirceToS2(x*PEIRCE_K,y*PEIRCE_K));
    close(p,chart.toModel(chart.fromModel(p)));
  }
});

test('all radial links drive the full viewer’s screen mapping and shader parameters', t => {
  t.after(resetRadialParams);
  for (const chart of RADIAL_CHARTS) {
    const key = chart==='soft' ? 'pull' : 'reach';
    const { min,max } = RADIAL_RANGE[chart];
    const state = load(`#k=*642&chart=${chart}&${key}=${max+1}`);
    assert.equal(load(encode(state)).chartParameter.value,max);
    assert.equal(change(state,{chartParam:0}).chartParameter.value,min);
    setRadialParam(chart,max);
    for (const { viewport:{width,height} } of DEVICES) {
      const G = chartGeom(chart,width,height);
      const eye = camera({clientWidth:width,clientHeight:height},state,()=>{});
      eye.reset();
      const { views:[view], uniforms } = eye.expose(100,0,()=>1);
      assert.deepEqual(uniforms.uRadial,[G.rk,G.ra,G.rn,0]);
      assert.deepEqual(view.center,[G.cx,G.cy]);
      near(view.radius,G.Rpx);
      const x = G.cx+.35*G.Rpx, y = G.cy+.4*G.Rpx;
      const original = unproject(G,x,y).p;
      const q = state.projection.toModel([.35,-.4],max);
      q.forEach((v,i)=>near(v,original[i]));
      const [u,v] = state.projection.fromModel(q,max);
      const [sx,sy] = project(G,q);
      near(G.cx+u*G.Rpx,sx);
      near(G.cy-v*G.Rpx,sy);
      eye.reset(false,{zoom:32,pan:[16,-8]});
      assert.equal(eye.pose().zoom,8);
      assert.deepEqual(eye.pose().pan,[4,-2]);
    }
  }
});

test('a chart change keeps the camera and reverse playback counts positive travel', () => {
  const state = load('#k=*642&chart=disc');
  const { width,height } = DEVICES[0].viewport;
  const eye = camera({clientWidth:width,clientHeight:height},state,()=>{});
  eye.reset(false,{zoom:2,pan:[.2,-.1]});
  const before = eye.pose();
  Object.assign(state,change(state,{chart:'log',rate:-.33,playing:true}));
  eye.reproject();
  assert.deepEqual(eye.pose(),before);
  const back = eye.expose(200,.03,()=>6).step;
  state.rate = .33;
  assert.ok(back>.5 && Math.abs(eye.expose(230,.03,()=>6).step-back)<.05);
});

test('dial bearings move in screen coordinates after a turn on each geometry', () => {
  const {width,height} = DEVICES[0].viewport;
  for (const sig of ['o','*642','*532']) for (const dir of [0,45,90,180,315]) {
    const state = load('#k='+sig+'&dir='+dir+'&play=1');
    const eye = camera({clientWidth:width,clientHeight:height},state,()=>{});
    const frame = mul(state.scene.world,rotation(.75));
    eye.reset(false,{frame});
    eye.expose(500,.01,()=>1);
    const step = mul(inv(frame),eye.pose().matrix);
    const d = Math.hypot(step[2],step[5]);
    assert.ok(d>0);
    near(step[2]/d,Math.cos(dir*Math.PI/180));
    near(step[5]/d,Math.sin(dir*Math.PI/180));
  }
});
