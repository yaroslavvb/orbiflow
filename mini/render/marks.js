// The generators on the picture, as in the full app. A cone and a corner wear the mark of
// their order, a lens, a triangle, a square and so on, and a cusp is a dot on the rim. A
// mirror is a line. So is the axis of a slide, with darts, and that of a glide, in dashes.

import { room } from '../math.js';

// The marks of points are light with a dark line around them, to show on every print and
// apart from the lines that meet there. Both are colors with the share of them that covers.
export const light = [0.96, 0.96, 0.98, 0.95];
export const dark = [0.05, 0.07, 0.07, 0.75];

const flat = (list) =>
  list.flatMap(({ along, across, number, order, every }) => [...along, number, ...across, order ?? every]);

export default {
  uniforms: ({ radius, marks: { points, lines, cusps } }) => ({
    points: flat(points),
    lines: flat(lines),
    cusps: cusps.flat(),
    pointCount: points.length,
    lineCount: lines.length,
    cuspCount: cusps.length,
    cellRadius: radius,
  }),
  glsl: ({ figure, marks: { points, lines, cusps } }) => `
    uniform vec4 points[${2 * room(points.length, 8)}], lines[${2 * room(lines.length, 8)}];
    uniform vec3 cusps[${room(cusps.length, 4)}];
    uniform int pointCount, lineCount, cuspCount;
    uniform int show, highlight; // 1 to show them all, the number of the one lit or 0
    uniform float unit, cellRadius; // the pixels to a unit of length in the middle of the chart, or on a
                                    // ball where copies are largest

    // How far q lies outside the mark of a turn, with a corner on the x axis, in CSS pixels
    // like all that follows.
    float outside(vec2 q, float order, float size) {
      if (order == 2.) return length(vec2(q.x,abs(q.y)+1.05*size)) - 1.45*size;
      float wedge = PI/order, a = abs(mod(atan(q.y,q.x)+wedge,2.*wedge)-wedge);
      return length(q)*cos(wedge-a) - size*cos(wedge);
    }
    // And outside the upper half of a dart that flies along the x axis.
    float dart(vec2 q, float size) {
      return max(.39*(q.x-.58*size)+.92*q.y,-.86*(q.x+.2*size)-.51*q.y);
    }
    float cover(float d) { return 1. - smoothstep(-.55,.55,d*dpr); }
    float isLit(float number) { return highlight > 0 && abs(number) == float(highlight) ? 1. : 0.; }
    // What is lit has an ink of its own and glows at a distance d.
    const vec3 gold = vec3(1.,.84,.25);
    float glow(float d) { return .4*exp(-.065*d*d); }
    vec3 mark(Sample s, vec3 color) {
      if (show == 0 && highlight == 0) return color;
      // How large a cell looks. Up a cusp it gets narrow. What is too small has no marks.
      float pixel = s.pixel*inradius*dpr, room = cellRadius/pixel;
      for (int i = 0; i < cuspCount; i++) room = min(room,-dot(vec3(cusps[i].xy,-1.),s.p)/pixel);
      float seen = smoothstep(2.,12.,room);
      // In the middle of the chart the mark of a point has a radius of six pixels, or less in a
      // small cell. From there on it shrinks with the pattern around it.
      float size = min(6.,min(6./unit,.4*cellRadius)/pixel);
      vec4 top = vec4(0.);
      for (int i = 0; i < lineCount; i++) {
        vec4 along = lines[2*i], across = lines[2*i+1], ink = vec4(.82,.87,.91,.54);
        vec2 slope = vec2(dot(across.xyz,s.right),dot(across.xyz,s.up));
        float off = abs(dot(across.xyz,s.p))/max(1e-8,length(slope)), every = abs(across.w);
        float lit = isLit(along.w), band = cover(off-.65*(1.+lit));
        if (every > 0.) {
          // How far it is along the line from the next dart. Seven dashes go from one to another.
          float t = dot(along.xyz,s.p);
          t = curvature<0. ? asinh(t) : curvature>0. ? atan(t,dot(cross(along.xyz,across.xyz),s.p)) : t;
          float gap = every/pixel, ahead = fract(t/every+.5)-.5;
          if (across.w < 0.) band *= cover((abs(fract(7.*ahead+.5)-.5)-.29)*gap/7.);
          band = max(band,cover(dart(vec2(ahead*gap,off),min(6.5+3.*lit,.3*gap))));
          ink = across.w < 0. ? vec4(.91,.78,.55,.68) : vec4(.58,.89,.88,.68);
        }
        // The strongest line is seen. The one that is lit is alone with the others off, and one
        // with a minus only shows when lit.
        ink.a *= along.w < 0. || show == 0 ? 0. : band;
        if (lit > 0.) ink = vec4(gold,max(band,glow(off)));
        if (ink.a*seen > top.a) top = vec4(ink.rgb,ink.a*seen);
      }
      color = mix(color,top.rgb,top.a);
      // The nearest mark of a point: how far it is, how large, how much of it is seen, and
      // whether it is lit.
      vec4 near = vec4(1e5,0.,0.,0.);
      for (int i = 0; i < pointCount; i++) {
        vec4 along = points[2*i], across = points[2*i+1];
        float lit = isLit(along.w), wide = size*(1.+.5*lit);
        if (show == 0 && lit == 0.${figure === 'rosette' ? ' || s.p.z < 0.' : ''}) continue; // not at its end
        float d = outside(vec2(dot(along.xyz,s.p),dot(across.xyz,s.p))/pixel,across.w,wide);
        if (d < near.x) near = vec4(d,wide,seen,lit);
      }
      for (int i = 0; i < cuspCount; i++) {
        float lit = isLit(cusps[i].z);
        if (show == 0 && lit == 0.) continue;
        // The covector of the cusp as the model of the chart has it, and its place on the rim.
        vec3 tip = vec3(cusps[i].xy,-1.)*s.view;
        vec2 z = through(), rim = fromModel(vec3(tip.xy/-tip.z,1.)*1e18,z,s.p);
        float wide = min(4.5+3.*lit,9./-tip.z), d = distance(rim,z)*lens.z-wide;
        if (d < near.x) near = vec4(d,wide,smoothstep(0.,3.,wide),lit);
      }
      const vec4 light = vec4(${light}), dark = vec4(${dark});
      color = mix(color,gold,near.z*near.w*glow(near.x));
      color = mix(color,dark.rgb,near.z*dark.a*(1.-.5*near.w)*cover(near.x-.2*near.y));
      return mix(color,mix(light.rgb,gold,near.w),near.z*light.a*cover(near.x));
    }
  `,
};
