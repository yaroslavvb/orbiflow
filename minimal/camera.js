import { I3, compose, det, inv, mul, rebase, rotation } from './geometry.js';
import { shutter } from './shutter.js';
import { exactRate } from '../src/play-path.js';
import { decode } from '../src/model.js';
import { picToDomMatrix } from '../src/fluid-domain.js';

const clamp = (x, min, max) => Math.max(min, Math.min(x, max));
const mix = (a,b,t) => a+(b-a)*t;
const vector = (a,b,t) => a.map((x,i) => mix(x,b[i],t));

// The full viewer's v= describes a camera in the surface's own coordinates.
// Read it on a separate model so a saved pose never moves the fluid atlas.
function opening({ scene, chart }, v) {
  const { sig:k, ...params } = scene.spec;
  const model = v && decode(new URLSearchParams({k,...params,chart,v}));
  const { M, Vi, view } = picToDomMatrix(model || scene.model,scene.base);
  const frame = M ?? Vi ?? inv(view);
  return frame.every(x=>Math.abs(x)<=1e4) ? frame : scene.world;
}

// The camera looks from chart coordinates into the current tile. Rebase
// the trajectory with the camera so a reflected orbit keeps its direction.
export function camera(canvas, state, changed) {
  const lens = shutter();
  let wheel;
  let pose, trajectory = I3, width, height, unit, lastInput = 0, travel = 0;
  const zoomFor = z => clamp(z,...(state.chartParameter?.zoom ?? [.18,128]));
  function view(p = pose) {
    return { ...p, center: [width/2 + p.pan[0]*unit, height/2 + p.pan[1]*unit], radius: unit*p.zoom };
  }
  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    unit = Math.max(10,.47*Math.min(width,height));
    lens.clear();
  }
  function reproject() {
    wheel = null;
    travel = 0;
    const zoom = zoomFor(pose.zoom);
    // When a chart has a nearer zoom limit, keep the same point in the
    // middle. Otherwise a panned disc could end up entirely off-screen.
    if (zoom !== pose.zoom) pose = { ...pose, zoom, pan:pose.pan.map(x=>x*zoom/pose.zoom) };
    lens.clear();
  }
  function reset(keepZoom = false, restore = {}) {
    const { scene } = state;
    trajectory = I3;
    const follow = !restore.v && state.path?.bearing == null && (restore.dir || keepZoom);
    const frame = restore.pose?.matrix ?? restore.frame ??
      (follow && state.path ? state.path.frame : opening(state,restore.v));
    const zoom = scene.kind === 'E' ? 1 / (scene.scale*3.4) : 1;
    pose = restore.pose || { matrix: frame, copy:[0,0,1,det(frame)<0 ? -1 : 1],
      zoom: restore.zoom ?? (keepZoom ? pose.zoom : zoom), pan:restore.pan || [0,0] };
    resize();
    reproject();
    changed('reset');
  }
  function point(pixel, p) {
    const { center, radius } = view(p);
    let z = [(pixel[0]-center[0])/radius, (center[1]-pixel[1])/radius];
    const { projection, chartParameter } = state;
    const inset = chartParameter?.inset ?? .04;
    if (projection.edge(z) < inset) {
      let lo = 0, hi = 1;
      for (let i=0; i<12; i++) {
        const m = (lo+hi)/2;
        if (projection.edge(z.map(x=>x*m)) < inset) hi=m; else lo=m;
      }
      z = z.map(x=>x*lo);
    }
    return projection.toModel(z,chartParameter?.value);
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
    const z = zoomFor(before.zoom*scale), start = G.translate(G.origin,anchor);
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
    const way = state.path;
    if (state.playing && way && dt > 0 && now-lastInput > 100) {
      const before = pose, dial = way.bearing != null;
      const basis = dial ? mul(before.matrix,state.scene.local) : trajectory;
      const back = dial ? state.scene.world : mul(inv(basis),before.matrix);
      const duration = dt*exactRate(state.rate);
      commit(now,t => ({ ...before, matrix: compose(basis,way.motion(t*duration),back) }),
        unit*Math.abs(duration),'play',dt*1000);
      // Transport the path origin too. A hyperbolic slide relative to a
      // fixed, ever more distant origin would lose precision exponentially.
      if (!dial) trajectory = state.scene.G.fix(mul(trajectory,way.motion(duration)));
    }
    const views = lens.expose(pose,now,state.shutter,count).map(view);
    const step = travel;
    travel = 0;
    return { views, step, size:[width,height], uniforms:state.chartParameter?.uniforms };
  }
  function direction() {
    if (state.path.bearing != null) return state.path.bearing;
    const relative = mul(inv(trajectory),pose.matrix);
    const step = compose(inv(relative),state.path.motion(.001),relative);
    return Math.hypot(step[2],step[5]) < 1e-8 ? null : Math.atan2(step[5],step[2])*180/Math.PI;
  }
  return { view, direction, reset, reproject, resize, move, wheelZoom, expose, clear:lens.clear, pose:()=>pose };
}
