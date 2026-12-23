import test from 'node:test';
import assert from 'node:assert/strict';
import { compute } from '../mini/compute.js';
import { frame } from '../mini/frame.js';
import { sampling } from '../mini/shutter.js';
import { prints } from '../mini/patterns.js';
import { charts } from '../mini/charts.js';
import { mod, range } from '../mini/math.js';
import { decode, update } from '../mini/view.js';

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

test('where time turns round, now and the moment on film add up to a turn of the clock', () => {
  // A graphics card that notes at which step each shot of the film was taken.
  const watch = hash => {
    const { scene, field, tc } = update({},decode(hash),prints), taken = new Map(), looks = [], jets = [], pulls = [];
    let now = 0, live = 0;
    const gpu = {
      filter:({ mipmaps })=>assert.ok(mipmaps,'only a field with mip levels can be shown'),
      field:(size,height,options)=>(live++, { size, height, ...options, release:()=>live-- }),
      pass:()=>(out,input)=>{
        // Some passes work at the moment on film.
        now = Math.max(now,Math.round(60*(input.seconds ?? 0)));
        taken.set(out,now);
        // The flow of a shot is pulled toward the one that was taken a tick ago.
        if (input.pull) assert.ok(Math.abs(now-taken.get(input.past)-720/input.phases)<1,hash);
        if (input.nozzles) looks.push({ now, ...input, at:[input.inkBefore,input.inkAfter].map(shot=>taken.get(shot)) });
        if (input.phases) jets.push(input.phases);
        if (input.pull!=null) pulls.push(input.pull);
      },
    };
    return { fluid:field.create(gpu,scene,compute(),tc), looks, tc, pulls, pages:()=>jets.at(-1), live:()=>live };
  };
  const draw = (fluid,paused=false) => fluid.advance({ delta:paused ? 0 : 1/60, view:{ paused }, scale:100 });
  // Two mirrors of ** a part of the period apart use every division.
  const most = range(11).map(i=>`**&tc=t${i+2}.r0.r1.0`), few = ['t2.0.0.r0','t2.0.0.r1','t4.r1.0.r2','t12.r5.r5.r5'];
  for (const tc of [...most,...few.map(tc=>'*642&tc='+tc)]) {
    const { fluid, looks, pulls, pages, tc:{ m, time, rev } } = watch('#k='+tc);
    let pictures = 0;
    while (draw(fluid).solved<1) assert.ok(pictures++<200);
    // The film comes in once it is full. A picture that is counted has one step,
    // and the ones before it belong to the solve.
    assert.deepEqual([looks[40].shown,looks.at(-1).shown],[0,1]);
    assert.equal(looks.at(-1).now-looks.at(-2).now,1);
    for (let i=0;i<1500;i++) draw(fluid);
    // The flow repeats the film from then on.
    assert.deepEqual([pulls[0],pulls.at(-1)],[0,1]);
    const offset = time[rev.indexOf(1)]*360/m, tick = 720/pages();
    for (const { now, gaps, at, sum } of looks.slice(-1500)) {
      // The shots around that moment were taken, on both sides of it.
      const then = at.map((step,i)=>step-60*gaps[i]);
      assert.ok(Math.abs(then[0]-then[1])<1e-6 && gaps[0]<=0 && gaps[1]>0 && at[1]<=now, tc);
      // It keeps the law, to half a step where a tick is no whole number of them.
      const ticks = (now+then[0]-offset)/tick;
      assert.ok(Math.abs(ticks-Math.round(ticks))*tick<=.5+1e-6, tc);
      assert.ok(Math.abs(Math.sin(Math.PI*(sum-(now+then[0])/360)))<.01, tc);
      assert.ok(now-then[0]<=371, tc);
    }
  }
  // A paused launch is solved too, and a sheet that is out of use goes.
  const { fluid, looks, live } = watch('#k=*642&tc=t2.0.0.r0'), before = live();
  let steps = 0;
  for (let i=0;i<300;i++) steps += draw(fluid,true).solved<1;
  assert.ok(steps>80 && steps<200);
  assert.equal(looks.at(-1).now,721);
  assert.equal(live(),before);
});

test('each clock that a copy can have has a page, and nothing else does', () => {
  for (const hash of ['*642&tc=t2.0.0.1','*642&tc=t4.2.0.2','*442&tc=t2.0.0.r0','*642&tc=t2.0.0.r1','*642&tc=t4.r1.0.r2','**&tc=t12.r1.r5.0']) {
    const { scene, field, tc } = update({},decode('#k='+hash),prints);
    let layout;
    const gpu = { filter() {}, field:size=>({ size, release() {} }), pass:()=>out=>{ layout ??= out.layout; } };
    field.create(gpu,scene,compute(),tc);
    // Walk from home over the walls until they lead to no new tick or direction.
    const clocks = new Set(['0,1']);
    for (const clock of clocks) {
      const [tick,way] = clock.split(',');
      for (const [,delay,turn] of tc.shifts) clocks.add(mod(Math.round(tick*turn+delay*tc.m),tc.m)+','+way*turn);
    }
    const { divisions, phases, first } = layout, delay = id => id%divisions/divisions + (id<divisions ? 0 : first);
    const pages = range(phases).map(id=>Math.round(delay(id)*tc.m)%tc.m + (id<divisions ? ',1' : ',-1'));
    assert.deepEqual(pages.sort(),[...clocks].sort(),hash);
  }
});
