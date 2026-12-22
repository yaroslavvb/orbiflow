import { TAU, apply, azimuth, clamp, range } from '../math.js';
import { jetPalette } from '../palette.js';
import { atlas, fluid } from './fluid.js';

// A jet mixes the two tones of its ink with white. A single atlas page
// holds the mixture. With a page for each ink, the display mixes them.
const inks = `
  uniform vec3 inkA[8], inkB[8];
  mat3 tones(int ink) { return mat3(inkA[ink],inkB[ink],vec3(1.)); }`;

const injection = `
  ${inks}
  uniform vec4 sources[16];
  uniform int slots[16], sourceCount;
  uniform float seconds, radius;

  // A moving nozzle lays down a continuous ribbon during one step.
  // Distance to the swept segment avoids dots when the step is long.
  float deposit(vec2 offset, vec2 travel, float width, float pixel) {
    float d2 = dot(travel,travel);
    float t = clamp(dot(offset,travel)/max(d2,1e-12),0.,1.);
    float d = length(offset-t*travel);
    float aa = max(.5*pixel,.09*width);
    float ink = 1.-smoothstep(width-aa,width+aa,d);
    float moving = smoothstep(.05*width,.6*width,sqrt(d2));
    return mix(.25*exp(-d*d/(width*width)),ink,moving);
  }
  vec4 inject(vec2 p, bool ink) {
    vec2 xy = disc(fract(p*side)), clock = clockAt(p);
    float phase = fract(clock.y*seconds/PERIOD + clock.x);
    // A neighboring texel may live on a different clock or ink page.
    // Only the display can use mipmaps. The solver needs the previous step.
    vec4 value = ink ? textureLod(dye,p,0.) : vec4(flow(p),0.,0.);
    vec2 travel = dt*flow(p);
    float cell = scale(p)*max(span.x,span.y)*side/float(textureSize(dye,0).x);
    for (int i = 0; i < sourceCount; i++) {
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
      // Fit whole pairs of light and deep bands in a period.
      float band = mod(10.*phase+.37*float(i),2.);
      float tone = smoothstep(.3,.7,1.-abs(band-1.));
      float white = .6*smoothstep(.88,1.,pulse);
      vec3 weights = vec3((1.-white)*vec2(1.-tone,tone),white)*smoothstep(.13,.28,pulse);
      vec3 color = planes==1 ? tones(slots[i])*weights
        : slots[i]==inkAt(p) ? weights : vec3(0.);
      value.rgb = mix(value.rgb,color,deposit(delta,travel,width,cell));
    }
    return value;
  }`;

// One nozzle on the way to each feature, aimed back past the center.
export function nozzles(scene) {
  const { G, center, inradius: r, features, vertices, project, local, world } = scene;
  const points = features.map((f) => apply(f.home, G.origin));
  if (points.length < 3) points.push(...vertices);
  const count = clamp(points.length, 3, 16);
  return range(count).map((i) => {
    const turn = (TAU * i) / count;
    const target = points[i] ?? apply(world, G.polar(0.7 * r, turn)),
      extent = G.dist(center, target);
    // A feature at the center itself gives no direction.
    const [d, a] =
      extent > 0.25 * r
        ? [Math.min(0.71 * extent, 2.4 * r), azimuth(apply(local, target))]
        : [0.54 * r, turn];
    const aim = a + Math.PI + (i % 2 ? 0.43 : -0.43);
    return [...project(apply(world, G.polar(d, a))), Math.cos(aim), Math.sin(aim)];
  });
}

export default {
  id: 'jets',
  name: 'Jets',
  animated: true,
  create(gpu, scene, run, tc) {
    const jets = nozzles(scene),
      radius = 0.15 * scene.inradius;
    const uniforms = {
      ...jetPalette(scene, tc, jets, radius),
      radius,
      sources: jets.flat(),
      sourceCount: jets.length,
    };
    return fluid(gpu, scene, run, tc, { glsl: injection, uniforms });
  },
  glsl: `
    ${atlas}
    ${inks}
    uniform sampler2D dye;
    vec3 paint(Sample s) {
      // Derivatives of atlas addresses jump at seams. Pick the mip level
      // from the continuous area a screen pixel covers before folding.
      float width = cellScale*s.pixel / conformal(disc(s.uv));
      float lod = log2(max(1.,width*float(textureSize(dye,0).x)/(side*sqrt(span.x*span.y))));
      vec3 c = vec3(0.), glow = vec3(0.);
      for (int i = 0; i < planes; i++) {
        vec2 p = address(s.uv,s.clock,i);
        mat3 pigment = planes==1 ? mat3(1.) : tones(colorIndex(s.ink,i));
        c += pigment*textureLod(dye,p,lod).rgb;
        glow += pigment*textureLod(dye,p,max(lod,3.5)).rgb;
      }
      float l = dot(c,vec3(.30,.59,.11));
      vec3 n = normalize(vec3(-18.*dFdx(l),18.*dFdy(l),1.));
      float shine = pow(max(0.,dot(n,normalize(vec3(.39,.56,.73)))),18.);
      return min(vec3(1.),1.24*c+.24*glow+min(1.,4.*l)*.2*shine);
    }`,
};
