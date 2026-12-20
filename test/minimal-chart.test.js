import test from 'node:test';
import assert from 'node:assert/strict';
import { DEVICES } from '../tools/lib/devices.mjs';
import { chartGeom, project, unproject } from '../src/chart.js';
import { picToDomMatrix } from '../src/fluid-domain.js';
import { decode as readModel } from '../src/model.js';
import { RADIAL_CHARTS, RADIAL_RANGE, resetRadialParams, setRadialParam } from '../src/radial-chart.js';
import { camera } from '../minimal/camera.js';
import { inv, mul, rotation } from '../minimal/geometry.js';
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
  for (const hash of ['#k=*642&chart=log', '#k=3333&p=01a.a23&c=2.63392_0_0&chart=log&v=1_-.25_1.14_1.49',
    '#k=o&v=.25_-.5_.8', '#k=*532&v=0_0_0_1']) {
    const state = load(hash);
    const eye = camera({clientWidth:width,clientHeight:height},state,()=>{});
    eye.reset(false,decode(hash));
    const { M, Vi, view } = picToDomMatrix(readModel(hash),state.scene.base);
    const original = M ?? Vi ?? inv(view);
    eye.pose().matrix.forEach((x,i)=>near(x,original[i]));
    eye.reset(false,{dir:state.path.id});
    assert.deepEqual(eye.pose().matrix,state.path.frame);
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
      const { views:[view], uniforms } = eye.expose(100,0,1);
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
  near(eye.expose(200,.03,6).step,.01*.47*Math.min(width,height));
});

test('dial bearings move in screen coordinates after a turn on each geometry', () => {
  const {width,height} = DEVICES[0].viewport;
  for (const sig of ['o','*642','*532']) for (const dir of [0,45,90,180,315]) {
    const state = load('#k='+sig+'&dir='+dir+'&play=1');
    const eye = camera({clientWidth:width,clientHeight:height},state,()=>{});
    const frame = mul(state.scene.world,rotation(.75));
    eye.reset(false,{frame});
    eye.expose(500,.01,1);
    const step = mul(inv(frame),eye.pose().matrix);
    const d = Math.hypot(step[2],step[5]);
    assert.ok(d>0);
    near(step[2]/d,Math.cos(dir*Math.PI/180));
    near(step[5]/d,Math.sin(dir*Math.PI/180));
  }
});
