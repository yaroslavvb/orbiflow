import { I3, compose, inv, mul, rebase, rotation } from './geometry.js';
import { shutter } from './shutter.js';

const clamp = (x, min, max) => Math.max(min, Math.min(x, max));
const mix = (a,b,t) => a+(b-a)*t;
const vector = (a,b,t) => a.map((x,i) => mix(x,b[i],t));

// The camera looks from chart coordinates into the current tile. Rebase
// the trajectory with the camera so a reflected orbit keeps its direction.
export function camera(canvas, state, changed) {
  const lens = shutter();
  let wheel;
  let pose, trajectory = I3, width, height, unit, lastInput = 0, travel = 0;
  const path = () => state.paths.find(p => p.id === state.dir);
  const chart = () => state.charts.find(c => c.id === state.chart);
  function view(p = pose) {
    return { ...p, center: [width/2 + p.pan[0]*unit, height/2 + p.pan[1]*unit], radius: unit*p.zoom };
  }
  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    unit = .47*Math.min(width,height);
    lens.clear();
  }
  function reset(keepZoom = false, restore = {}) {
    const { scene } = state;
    wheel = null;
    travel = 0;
    trajectory = I3;
    const frame = path()?.frame || scene.world;
    const zoom = scene.kind === 'E' ? 1 / (scene.scale*3.4) : 1;
    pose = restore.pose || { matrix: frame, copy:[0,0,1,1],
      zoom: restore.zoom ?? (keepZoom ? pose.zoom : zoom), pan:restore.pan || [0,0] };
    resize();
    changed('reset');
  }
  function point(pixel, p) {
    const { center, radius } = view(p);
    const z = [(pixel[0]-center[0])/radius, (center[1]-pixel[1])/radius];
    const projection = chart();
    if (projection.edge(z) < .04) {
      let lo = 0, hi = 1;
      for (let i=0; i<12; i++) {
        const m = (lo+hi)/2;
        if (projection.edge(z.map(x=>x*m)) < .04) hi=m; else lo=m;
      }
      return projection.toModel(z.map(x=>x*lo));
    }
    return projection.toModel(z);
  }
  function commit(time, sample, distance, action, duration = 1000/60) {
    const next = sample(1);
    if (!next.matrix.every(Number.isFinite)) return;
    lens.record(time, sample, duration);
    pose = rebase(state.scene, state.tc, next);
    trajectory = compose(pose.matrix, inv(next.matrix), trajectory);
    travel += distance;
    changed(action);
  }
  function move(from, to, scale = 1, angle = 0, time = performance.now()) {
    if (!unit || !Number.isFinite(scale+angle) || !(scale>0)) return;
    time = Math.max(lastInput, time <= performance.now() ? time : performance.now());
    lastInput = time;
    const before = pose, { G } = state.scene, anchor = point(from, before);
    const z = clamp(before.zoom*scale, .18, 128), start = G.translate(G.origin,anchor);
    const pan = before.pan.map((x,i) => x+(1-z/before.zoom)*(from[i]-view(before).center[i])/unit);
    const turn = Math.atan2(Math.sin(angle),Math.cos(angle));
    // Interpolate gesture anchors. Interpolating the rebased endpoint
    // matrices would sweep across the wrong tiles at a mirror crossing.
    function at(t) {
      const p = { ...before, zoom: mix(before.zoom,z,t), pan:vector(before.pan,pan,t) };
      const end = point(vector(from,to,t),p);
      p.matrix = compose(before.matrix, start, rotation(turn*t), G.translate(end,G.origin));
      return p;
    }
    const pixels = Math.hypot(to[0]-from[0],to[1]-from[1],unit*turn,unit*Math.log(scale));
    commit(time,at,pixels,angle ? 'turn' : scale !== 1 ? 'zoom' : 'drag');
  }
  // Smooth discrete wheel notches only. Pinch and trackpad deltas already
  // describe the finger's path and should reach the picture immediately.
  function wheelZoom(at, amount) {
    wheel = { at, left:clamp((wheel?.left || 0)+amount,-5,5) };
  }
  function expose(now, dt, count) {
    if (wheel && dt) {
      const { at, left } = wheel;
      const take = Math.abs(left)<.001 ? left : left*(1-Math.exp(-dt*24));
      wheel.left -= take;
      if (!wheel.left) wheel = null;
      move(at,at,Math.exp(take),0,now);
    }
    const way = path();
    if (state.playing && way && dt > 0 && now-lastInput > 100) {
      const before = pose, basis = trajectory, back = mul(inv(basis),before.matrix);
      const duration = dt*state.rate;
      commit(now,t => ({ ...before, matrix: compose(basis,way.motion(t*duration),back) }),
        unit*duration,'play',dt*1000);
      // Transport the path origin too. A hyperbolic slide relative to a
      // fixed, ever more distant origin would lose precision exponentially.
      trajectory = state.scene.G.fix(mul(trajectory,way.motion(duration)));
    }
    const views = lens.expose(pose,now,state.shutter,count).map(view);
    const step = travel;
    travel = 0;
    return { views, step, size:[width,height] };
  }
  return { view, reset, resize, move, wheelZoom, expose, clear:lens.clear, pose:()=>pose };
}
