// The full app owns contact history, two-finger handoffs, wheel routing,
// release and deceleration. Only the camera receiving those motions differs.
import { attachPatternGestures } from '../src/pattern-gestures.js';
import { bandMotion, uhpBorelMotion } from '../src/chart.js';
import { fromDisc, toDisc, straightStep, partStep, ORIGIN } from '../src/hyp.js';
import { radialDr, radialIndex } from '../src/radial-chart.js';
import { liftToS2 } from '../src/sphere.js';
import { PEIRCE_K } from '../src/sphere-chart.js';
import { inv } from './geometry.js';

export function input(canvas, state, eye, reset) {
  // All the distances here are CSS pixels, including at high display density.
  const rect = () => canvas.getBoundingClientRect();
  function geom() {
    const { chart, chartParameter } = state;
    const { center:[cx,cy], radius:Rpx } = eye.view();
    const S = chart==='band' ? Rpx*2/Math.PI : chart==='peirce' ? Rpx/PEIRCE_K : Rpx;
    const originScale = chartParameter ? Rpx*radialDr(radialIndex(chart),chartParameter.value,0)
      : chart==='disc' || chart==='stereo' ? Rpx/2 : chart==='peirce' ? S/Math.SQRT2 : S;
    return { chart, cx, cy, Rpx, S, originScale, y0:cy+Rpx,
      chartId:chart==='peirce' ? 2 : chart==='stereo' ? 1 : 0 };
  }
  const disc = {
    get kind() { return state.scene.kind; },
    get chart() { return state.chart; },
    get sphereChart() { return state.chart; },
    get euclidChart() { return state.chart; },
    get scaleE() { return eye.view().radius; },
    toPoint(x,y) {
      const { center, radius } = eye.view();
      const z = [(x-center[0])/radius,(center[1]-y)/radius];
      if (state.projection.edge(z) <= 0) return null;
      const p = state.projection.toModel(z,state.chartParameter?.value);
      if (!p.every(Number.isFinite)) return null;
      if (state.chart==='peirce') return { p, z, pq:z.map(v=>v*PEIRCE_K) };
      return { p, z:disc.kind==='H' ? toDisc(p) : z };
    },
  };

  let home = ORIGIN, depth = 0;
  // A slide carries the picture forwards. The camera looks back through
  // its inverse. Preserve the whole path for the motion-blur samples.
  function pan(from,to,batch,anew,source='drag') {
    const { chart, scene:{ G,kind } } = state;
    const { Rpx, originScale, S } = geom();
    const dx = to[0]-from[0], dy = to[1]-from[1];
    if (anew) home = ORIGIN;
    if (!dx && !dy && from[2]===to[2]) return;
    if (chart==='peirce') return eye.shift(dx*S,-dy*S,source);
    if (kind!=='H') {
      const point = kind==='E' ? z=>[z[0],z[1],1] : liftToS2;
      const a = point(from), b = point(to);
      const distance = G.dist(a,b);
      if (distance>1e-12) eye.transform(t=>G.translate(G.mix(a,b,t),a),distance*originScale,source);
      return;
    }
    if (chart==='uhp' || chart==='band') {
      const step = chart==='uhp' ? uhpBorelMotion(0,from,to) : bandMotion(depth,from,to);
      if (!step) return false;
      depth = step.depth ?? 0;
      eye.transform(t=>inv(step.part(t)),Math.hypot(dx,dy)*S,source);
      return;
    }
    const a = fromDisc(...from), b = fromDisc(...to);
    const step = straightStep(anew ? a : home,a,b);
    if (!step.F) return false;
    home = anew ? ORIGIN : step.mid;
    eye.transform(t=>inv(partStep(step,t*step.d).S),Math.hypot(dx,dy)*Rpx,source);
  }

  attachPatternGestures(canvas,disc,{
    getRect:rect, getWheelRect:rect, invalidateRect() {},
    getRpx:()=>geom().Rpx, getCx:()=>geom().cx, getCy:()=>geom().cy,
    geom, sphereGeom:geom, scaleAt:()=>geom().originScale,
  },{
    onPan:pan, onReset:reset,
    onZoom:(scale,x,y)=>eye.zoom(scale,state.chartParameter ? eye.view().center : [x,y]),
    onTurn(p,angle) {
      if (state.chart==='band') return;
      home = ORIGIN;
      eye.turn(p,angle);
    },
  });

  // Lost capture may be the only notification of an interrupted stroke.
  // A normal up has already removed that pointer from the controller.
  canvas.addEventListener('lostpointercapture',e=>disc.pointer(e));
  return {
    step(now,dt) { disc.step(now,dt*1000); return disc.hasHand() || disc.moving(); },
    stop() { disc.stop(); home = ORIGIN; depth = 0; },
    zoomBy:disc.zoomBy, turnBy:disc.turnBy,
  };
}
