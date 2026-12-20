import test from 'node:test';
import assert from 'node:assert/strict';
import { compute } from '../minimal/compute.js';
import { frame } from '../minimal/frame.js';
import { sampling } from '../minimal/shutter.js';
import { prints } from '../minimal/patterns.js';
import { charts } from '../minimal/charts.js';
import { decode, update } from '../minimal/view.js';

test('each registered view and pattern supplies one exposure to its visible layers', () => {
  const example = { H:'*642', E:'**', S:'*532' };
  for (const chart of charts) {
    const start = update({},decode('#k='+example[chart.kind]+'&chart='+chart.id),prints);
    for (const field of prints) {
      const state = update(start,{ print:field.id },prints);
      assert.equal(state.projection,chart);
      assert.equal(state.field.id,field.id);
      const rest = frame(state,{ views:[{}], step:0 },{ delta:0 });
      assert.deepEqual(rest.exposure,{ ms:0, samples:1 });
      assert.equal(rest.layers.length,1);
      assert.equal(rest.active,false);

      const views = [{}, {}, {}];
      for (const marks of [false,true]) {
        const f = frame({ ...state, marks, preview:0 },{ views, step:5 },{ delta:0 });
        assert.equal(f.views,views);
        assert.equal(f.active,true);
        assert.equal(f.view.print,field.id);
        assert.deepEqual(f.exposure,{ ms:60, samples:views.length });
        assert.deepEqual(f.layers.map(l=>l.given),[60,60]);
        assert.equal(f.layers[1].show,+marks);
        assert.equal(f.layers[1].highlight,state.scene.generators[0].wall);
      }
    }
  }
});

test('only the moving shutter responds to the shared timing result', () => {
  for (const compact of [false,true]) {
    const taps = sampling(compact), initial = compact ? 12 : 24;
    const count = () => taps.choose(compute(),60);
    const batch = (samples,lost) => {
      for (let i=0;i<90;i++) taps.observe({ exposure:{ samples }, lost });
    };
    assert.equal(taps.choose(()=>1000,60),24);
    assert.equal(taps.choose(()=>0,60),1);
    assert.equal(taps.choose(()=>NaN,60),initial);
    batch(1,1);
    assert.equal(count(),initial);
    batch(initial,1);
    assert.equal(count(),initial/2);
    batch(count(),0);
    assert.equal(count(),initial);
  }
});

test('a pressure alternative can change on the next step without rebuilding either grid', () => {
  const { scene, field, tc } = update({},decode('#k=*642'),prints);
  const calls = [], passes = [];
  let limit = 0;
  const run = compute({
    available:stage => stage==='pressure' ? limit : 0,
    alternatives:{ pressure:[5,3].map(iterations=>({
      flops:({velocity})=>velocity.size**2*iterations,
      run:(work,project)=>project({ ...work, iterations }),
    })) },
  });
  const gpu = {
    field:size=>({ size }), filter() {},
    pass:()=> (out,input)=>{ if (input?.divergence) passes.push(input.pressure); },
  };
  const fluid = field.create(gpu,scene,(stage,...args)=>{
    calls.push(stage);
    return run(stage,...args);
  },tc);
  assert.deepEqual(fluid.grid,{ simRes:160,dyeRes:640 });
  for (const [i,cost] of [0,4,6].entries()) {
    limit = 160**2*cost;
    passes.length = 0;
    fluid.advance({ delta:i ? 1/60 : 0, time:i/60, view:{ paused:false } });
    assert.equal(passes.length,[14,3,5][i]);
    assert.equal(new Set(passes).size,2);
  }
  assert.deepEqual(calls,['grid',...Array(3).fill(['force','stir','pressure','advect']).flat()]);
});
