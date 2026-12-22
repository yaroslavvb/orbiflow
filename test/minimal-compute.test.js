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
  for (const initial of [24,12]) {
    const taps = sampling(initial);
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
    field:size=>({ size, release() {} }), filter() {},
    pass:()=> (out,input)=>{ if (input?.divergence) passes.push(input.pressure); },
  };
  const fluid = field.create(gpu,scene,(stage,...args)=>{
    calls.push(stage);
    return run(stage,...args);
  },tc);
  // The first step is taken when the fluid is made.
  assert.deepEqual(calls.slice(0,3),['grid','sheet','force']);
  assert.equal(calls.at(-1),'ink');
  for (const [i,cost] of [0,4,6].entries()) {
    limit = 160**2*cost;
    passes.length = calls.length = 0;
    const { grid } = fluid.advance({ delta:1/60, view:{ paused:false }, scale:100 });
    assert.deepEqual(grid,{ simRes:160,dyeRes:640 });
    // The flow moves in two halves of a step, with two sweeps to a pass.
    assert.equal(passes.length,2*[5,2,3][i]);
    assert.equal(new Set(passes).size,2);
    const half = ['force','stir','pressure','advect'];
    assert.deepEqual(calls,['sheet',...half,...half,'ink']);
  }
});

test('the sheet of ink follows the view, and a coarser one waits for a margin', () => {
  const { scene, field, tc } = update({},decode('#k=*642'),prints);
  let live = 0, count;
  const gpu = { filter() {}, pass:()=>()=>{}, field:size=>(live++, { size, release:()=>live-- }) };
  const fluid = field.create(gpu,scene,compute(),tc);
  const width = Math.max(...scene.span), sizes = [];
  for (const pixels of [300,630,650,600,520,500,900,1100,1500,9000,1500,1000,800,100]) {
    const { grid, dye } = fluid.advance({ delta:1/60, view:{ paused:false }, scale:pixels/width });
    assert.equal(dye.size,grid.dyeRes);
    // A sheet that is out of use gives its memory back.
    assert.equal(live,count ??= live);
    sizes.push(grid.dyeRes);
  }
  assert.deepEqual(sizes,[640,640,800,800,800,640,1024,1280,1600,2048,2048,1280,1024,640]);
  // While the fluid stands still a zoom has nothing to add.
  const rest = scale => fluid.advance({ delta:0, view:{ paused:true }, scale }).grid.dyeRes;
  assert.deepEqual([rest(9000/width),rest(100/width)],[640,640]);
});

test('a browser that rounds its times still gets one step of the fluid in each picture', () => {
  const { scene, field, tc } = update({},decode('#k=*642'),prints);
  let steps = 0;
  const run = (stage,...args) => { steps += stage==='ink'; return compute()(stage,...args); };
  const gpu = { filter() {}, pass:()=>()=>{}, field:size=>({ size, release() {} }) };
  for (const rate of [60,59.94,60.05]) for (const paused of [false,true]) {
    const fluid = field.create(gpu,scene,run,tc), counts = [];
    const picture = (delta,paused) => {
      const before = steps;
      fluid.advance({ delta, view:{ paused }, scale:100 });
      return steps-before;
    };
    // A paused launch runs for 1.2 seconds, a few steps to a picture.
    if (paused) {
      const launch = Array.from({ length:30 },()=>picture(0,true));
      assert.equal(launch.reduce((a,b)=>a+b),72);
      assert.ok(Math.max(...launch)<=4 && launch.at(-1)===0);
    }
    for (let i=1;i<=3600;i++) counts.push(picture((Math.round(1000*i/rate)-Math.round(1000*(i-1)/rate))/1000,false));
    const uneven = counts.filter(n=>n!==1).length;
    assert.ok(uneven<=5,uneven+' uneven pictures in a minute at '+rate);
  }
});

test('a new sheet starts from the ink of the last one, and a delayed page follows the last tick', () => {
  const jets = hash => {
    const { scene, field, tc } = update({},decode(hash),prints), draws = [];
    const gpu = { filter() {}, field:size=>({ size, release() {} }), pass:()=>(out,input)=>draws.push([out,input]) };
    const fluid = field.create(gpu,scene,compute(),tc);
    return pixels => {
      draws.length = 0;
      const { dye } = fluid.advance({ delta:1/60,view:{ paused:false },scale:pixels/Math.max(...scene.span) });
      return { dye,draws };
    };
  };
  const plain = jets('#k=*642'), { dye } = plain(300), next = plain(900);
  assert.notEqual(next.dye,dye);
  assert.ok(next.draws.some(([out,input])=>out===next.dye && input.dye===dye));

  const timed = jets('#k=*642&tc=t2.0.0.1'), pulls = [];
  for (let i=0;i<240;i++) pulls.push(...timed(300).draws.map(([,{ pull }])=>pull).filter(p=>p!=null));
  assert.equal(pulls.length,40);
  assert.ok(pulls.slice(0,30).every(p=>p===0) && pulls.at(-1)>0);
});
