import { TC_PERIOD } from '../../src/tc-store.js';
import { projection } from '../../docs/orbiflow-minimal-slow/projection.js';
import { ZOOM_SPLAT_INK_GLSL } from '../../src/stream-ink.js';
import { apply, rebase } from '../geometry.js';

// Phase copies share one atlas. A wall crossing changes the clock in
// the boundary stencil exactly as it does in the final picture.
const atlas = `
  uniform float side, divisions;
  vec2 page(float offset, float signTime) {
    float id = mod(round(offset*divisions),divisions) + (signTime < 0. ? divisions : 0.);
    return vec2(mod(id,side), floor(id/side));
  }
  vec2 address(vec2 p, float offset, float signTime) {
    return (page(offset,signTime) + clamp(p,.001,.999)) / side;
  }`;

// Bake the neighbour lookup once. A conformal map needs one unit vector
// and a handedness bit to bring velocity back through an arbitrary word.
const boundary = `
  void main() {
    vec2 tile = floor(uv*side), z = disc(fract(uv*side));
    // The rectangular grid can extend past infinity for cusped pieces.
    // Keep those texels out of every pressure and transport stencil.
    if (curvature < 0. && dot(z,z) > 3.94) { result=vec4(0.); return; }
    float id = tile.x + tile.y*side;
    vec4 copy = vec4(0.,mod(id,divisions)/divisions,id<divisions?1.:-1.,1.);
    mat3 M; float edge; int face;
    vec3 hit = fold(lift(z),copy,face,edge,M);
    vec2 p = grid(project(hit));
    // The derivative of stereographic projection in the x direction.
    vec3 v = local*M*world*vec3(1.-curvature*z.x*z.x*.5*conformal(z),
       -curvature*z.y*z.x*.5*conformal(z), -curvature*z.x*conformal(z));
    vec2 t = normalize(v.xy-.5*project(hit)*v.z);
    result = vec4(address(p,copy.y,copy.z),t*(copy.w<0.?2.:1.));
  }`;

const fluid = `
  uniform sampler2D velocity, pressure, curl, divergence, prediction, dye, lookup;
  uniform vec2 dx, dy, aspect;
  uniform float dt, retain;
  vec2 flow(vec2 p) { return texture(velocity,p).xy; }
  float scale(vec2 p) { return conformal(disc(fract(p*side))); }
  vec2 flux(vec2 p) { return scale(p)*flow(p); }
  vec2 drift(vec2 p) { return dt*flow(p)/(scale(p)*span*side); }
  ${projection}
  vec4 pack(vec2 v, mat2 back) { return vec4(back*v,0.,0.); }
  vec4 pack(float s, mat2 back) { return vec4(s); }
  vec4 pack(vec4 ink, mat2 back) { return ink; }
`;

const injection = `
  ${ZOOM_SPLAT_INK_GLSL}
  uniform vec4 sources[16];
  uniform int sourceCount;
  uniform float seconds, radius;
  vec4 inject(vec2 p, bool ink) {
    vec2 tile = floor(p*side), xy = disc(fract(p*side));
    float id = tile.x + tile.y*side;
    float phase = fract((id<divisions?1.:-1.)*seconds/${TC_PERIOD.toFixed(1)} + mod(id,divisions)/divisions);
    vec4 value = ink ? texture(dye,p) : vec4(flow(p),0.,0.);
    vec2 rank = vec2(0.), back = -dt*zInkFlow(velocity,p);
    float b2 = dot(back,back), cell = scale(p)*max(span.x,span.y)*side/float(textureSize(dye,0).x);
    for (int i=0; i<sourceCount; i++) {
      vec4 nozzle = sources[i];
      vec2 delta = (xy-nozzle.xy)*scale(p);
      float r2 = dot(delta,delta)/(radius*radius);
      if (r2>45.) continue;
      float a = TAU*(phase+.382*float(i));
      float pulse = .5+.5*cos(3.*a);
      if (!ink) {
        float theta = .56*sin(a)+.24*sin(3.*a);
        vec2 dir = mat2(cos(theta),sin(theta),-sin(theta),cos(theta))*nozzle.zw;
        value.xy += radius*dt*880.*(.4+pulse)*exp(-r2)*dir;
        continue;
      }
      float width = radius*(.65+.26*pulse);
      vec4 nz; float cut;
      float coarse = zStreamCoarse(width,cell);
      zStreamNozzle(width,cell,coarse,b2,dt,1.,nz,cut);
      vec3 acc = vec3(0.), dom = vec3(0.);
      zStreamCopy(acc,dom,dot(delta,delta),dot(delta,back)*cut,b2*cut*cut,nz);
      vec3 color = .56+.47*cos(vec3(0.,4.19,2.09)+float(i)*2.39+.7*sin(a)+3.3);
      color = mix(color*1.18,vec3(1.),smoothstep(.88,1.,pulse));
      color *= smoothstep(.13,.28,pulse);
      vec2 mid = (tile+grid(nozzle.xy))/side;
      value = zStreamInk(value,rank,acc,dom,b2*cut*cut,cut,nz,cell,coarse,velocity,
        mid,p,back/(scale(p)*span*side),1.,color,0.);
    }
    return value;
  }`;

export function nozzles(scene,tc) {
  const { G, center, inradius:r, features, project, world } = scene;
  const points = features.map(f => apply(rebase(scene,tc,
    { matrix:f.D, copy:[0,0,1,1] }).matrix,G.origin));
  if (points.length < 3) points.push(...scene.vertices);
  const count = Math.min(16,Math.max(3,points.length));
  return Array.from({ length: count }, (_,i) => {
    const angle = 2*Math.PI*i/count;
    const target = points[i] || apply(world,G.polar(.7*r,angle));
    const corner = apply(scene.local,target);
    const theta = Math.atan2(corner[1],corner[0]);
    const extent = G.dist(center,target);
    const d = extent > .25*r ? Math.min(.71*extent,2.4*r) : .54*r;
    const a = extent > .25*r ? theta : angle;
    const point = apply(world,G.polar(d,a));
    const aim = a + Math.PI + (i%2 ? .43 : -.43);
    return [...project(point),Math.cos(aim),Math.sin(aim)];
  });
}

// Pick the grid only on allocation. Each subsequent pass may choose a
// different algorithm without discarding the live velocity or dye.
function grid({ side }) {
  const width = n => Math.floor(n/Math.sqrt(side))*side;
  return { simRes:width(160), dyeRes:width(640) };
}

function create(gpu, scene, run, tc) {
  const divisions = tc.time.some(Boolean) ? tc.m : 1;
  const side = Math.ceil(Math.sqrt(divisions*(tc.rev.some(Boolean)?2:1)));
  const { simRes, dyeRes } = run('grid',{ scene, side, divisions },grid);
  const width = (scene.span[0]+scene.span[1])/2, jets = nozzles(scene,tc);
  const dt = 1/60;
  const config = { ...scene.uniforms(tc), side, divisions, dt, radius:.15*scene.inradius,
    sourceCount:jets.length, sources:jets.flat(), dx:[1/simRes,0], dy:[0,1/simRes],
    aspect:scene.span.map(w=>width/w) };
  const flow = () => gpu.field(simRes);
  const velocity=flow(), scalar=flow(), forced=flow();
  let head=flow(), work=flow();
  const dye = gpu.field(dyeRes,{ mipmaps:true });
  const predicted = gpu.field(dyeRes), painted = gpu.field(dyeRes);
  const geometry = scene.glsl + atlas;
  const lookup = flow(), inkLookup = gpu.field(dyeRes);
  const map = gpu.pass(geometry+boundary,config);
  map(lookup);
  map(inkLookup);
  const passes = new Map();
  function write(target, expression, inputs) {
    if (!passes.has(expression)) {
      const code = geometry + fluid + (expression.startsWith('inject') ? injection : '');
      passes.set(expression,gpu.pass(code+`
        void main() {
          vec4 warp = texture(lookup,uv);
          if (dot(warp.zw,warp.zw) < .25) { result=vec4(0.); return; }
          vec2 p = warp.xy, t = normalize(warp.zw);
          float sign = length(warp.zw)>1.5 ? -1. : 1.;
          mat2 back = transpose(mat2(t,vec2(-t.y,t.x)*sign));
          result = pack(${expression},back);
        }`,config));
    }
    passes.get(expression)(target,{ ...inputs, lookup:target.size===dyeRes ? inkLookup : lookup });
  }
  const fields = { write, velocity, dye, forced, painted, scalar, predicted };
  function force({ seconds }) {
    write(forced,'inject(p,false).xy',{ velocity,dye,seconds });
    write(painted,'inject(p,true)',{ velocity,dye,seconds });
  }
  function stir() {
    write(scalar,'sign*spin(p)',{ velocity:forced });
    write(velocity,'stir(p)',{ velocity:forced, curl:scalar });
  }
  function project({ pressure, scratch, iterations }) {
    write(scalar,'spread(p)',{ velocity });
    for (let i=0;i<iterations;i++) {
      write(scratch,'jacobi(p)',{ pressure, divergence:scalar, retain:i===0 ? .8 : 1 });
      [pressure,scratch] = [scratch,pressure];
    }
    write(scratch,'subtractGradient(p)',{ velocity,pressure });
    return [pressure,scratch];
  }
  function advect({ flow }) {
    write(velocity,'.986*flow(p-drift(p))',{ velocity:flow });
    write(predicted,'texture(dye,p-drift(p))',{ velocity,dye:painted });
    write(dye,'correct(p)',{ velocity,dye:painted,prediction:predicted });
  }
  function step(seconds) {
    run('force',{ ...fields, seconds },force);
    run('stir',fields,stir);
    [head,work] = run('pressure',{ ...fields, pressure:head, scratch:work, iterations:14 },project);
    run('advect',{ ...fields, flow:work },advect);
  }
  let pending;
  return { grid:{ simRes:velocity.size, dyeRes:dye.size }, advance({ delta, time, view:{ paused } }) {
    // On a paused launch, show a developed field at this instant. A
    // single injection on a cold grid would freeze a few isolated dots.
    pending ??= paused ? 36*dt : dt;
    pending += Math.min(.05,delta);
    if (pending>=dt) {
      while (pending>=dt) { pending-=dt; step(time-pending); }
      gpu.filter(dye);
    }
    return { dye, side, divisions };
  } };
}

export default {
  id:'jets', name:'Jets', animated:true, create,
  glsl: atlas + `
    uniform sampler2D dye;
    vec3 paint(Sample s) {
      vec2 p = address(s.uv,s.offset,s.direction);
      // Derivatives of atlas addresses jump at seams. Pick the mip level
      // from the continuous area a screen pixel covers before folding.
      float width = cellScale*s.pixel / conformal(disc(s.uv));
      float lod = log2(max(1.,width*float(textureSize(dye,0).x)/(side*sqrt(span.x*span.y))));
      vec3 c = textureLod(dye,p,lod).rgb;
      vec3 glow = textureLod(dye,p,max(lod,3.5)).rgb;
      float l = dot(c,vec3(.30,.59,.11));
      vec3 n = normalize(vec3(-18.*dFdx(l),18.*dFdy(l),1.));
      float shine = pow(max(0.,dot(n,normalize(vec3(.39,.56,.73)))),18.);
      return min(vec3(1.),1.24*c+.24*glow+min(1.,4.*l)*.2*shine);
    }`,
};
