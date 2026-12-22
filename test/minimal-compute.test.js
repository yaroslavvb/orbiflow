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
      const rest = frame(state,{ views:[{}], step:0, exposure:{ samples:1,pixels:0 } },{ delta:0 });
      assert.deepEqual(rest.marks,{ show:0,highlight:-1 });
      assert.equal(rest.active,false);

      const views = [{}, {}, {}], exposure = { samples:3,pixels:5 };
      for (const marks of [false,true]) {
        const f = frame({ ...state, marks, preview:0 },{ views, step:5, exposure },{ delta:0 });
        assert.equal(f.views,views);
        assert.equal(f.active,true);
        assert.equal(f.view.print,field.id);
        assert.equal(f.exposure,exposure);
        assert.deepEqual(f.marks,{ show:+marks,highlight:state.scene.generators[0].wall });
      }
    }
  }
});

test('the way sets the number of instants, and a tight graphics card lowers it for a while', () => {
  const taps = sampling(compute()), count = taps.choose;
  assert.deepEqual([.4,6,10,30,200].map(p=>count(p)),[1,1,2,5,6]);
  assert.deepEqual([count(14,6),count(0,4)],[6,4]);
  assert.deepEqual([1000,0,NaN].map(n=>sampling(()=>n).choose(10)),[6,1,2]);
  const beat = { dt:1/60 };
  const drawn = (samples,ms,cause) => taps.observe({ exposure:{ samples },work:{ ms,done:ms },cause,beat });
  drawn(1,40,'gpu');
  drawn(6,14);
  assert.equal(count(200),6);
  // Two answers for pictures that were already on their way count as one.
  drawn(6,16);
  drawn(6,16);
  assert.equal(count(200),4);
  // Four took so long that five would not fit.
  for (let i=0; i<999; i++) drawn(4,12);
  assert.equal(count(200),4);
  for (let i=0; i<120; i++) drawn(4,9);
  assert.equal(count(200),6);
  // Without a timer only a skip tells, whatever it is put down to.
  drawn(6,undefined,'clock');
  drawn(4,undefined,'handover');
  drawn(3,undefined,'clock');
  assert.equal(count(200),3);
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

test('every picture gets one step of the fluid, and a paused launch runs for a while', () => {
  const { scene, field, tc } = update({},decode('#k=*642'),prints);
  let steps = 0;
  const run = (stage,...args) => { steps += stage==='ink'; return compute()(stage,...args); };
  const gpu = { filter() {}, pass:()=>()=>{}, field:size=>({ size, release() {} }) };
  for (const paused of [false,true]) {
    const fluid = field.create(gpu,scene,run,tc);
    const picture = (delta,paused) => {
      const before = steps;
      fluid.advance({ delta, view:{ paused }, scale:100 });
      return steps-before;
    };
    // It runs for 1.2 seconds, a few steps to a picture.
    if (paused) {
      const launch = Array.from({ length:30 },()=>picture(0,true));
      assert.equal(launch.reduce((a,b)=>a+b),72);
      assert.ok(Math.max(...launch)<=4 && launch.at(-1)===0);
    }
    for (let i=0;i<3600;i++) assert.equal(picture(1/60,false),1);
    // Another screen still runs the fluid at the same speed.
    const slower = Array.from({ length:720 },()=>picture(1/72,false));
    assert.ok(Math.max(...slower)===1 && Math.abs(slower.reduce((a,b)=>a+b)-600)<=1);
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
