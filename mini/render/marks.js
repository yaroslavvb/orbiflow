// The generators on the picture, as in the full app. A cone and a corner wear the mark of
// their order, a lens, a triangle, a square and so on, and a cusp is a dot on the rim. A
// mirror is a line. So is the axis of a slide, with darts, and that of a glide, in dashes.
const flat = (list) =>
  list.flatMap(({ along, across, number, order, every }) => [...along, number, ...across, order ?? every]);

export default {
  uniforms: ({ marks: { points, lines, cusps } }) => ({
    points: flat(points),
    lines: flat(lines),
    cusps: cusps.flat(),
  }),
  glsl: ({ radius, marks: { points, lines, cusps } }) => `
    uniform vec4 points[${2 * points.length || 1}], lines[${2 * lines.length || 1}];
    uniform vec3 cusps[${cusps.length || 1}];
    uniform int show, highlight; // 1 to show them all, the number of the one lit or 0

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
    // The strongest mark is seen. The one that is lit has an ink of its own and glows at a
    // distance d. It is alone with the others off, and one with a minus only shows when lit.
    void lay(inout vec4 top, float number, vec4 ink, float band, float d, float seen) {
      ink.a *= number < 0. || show == 0 ? 0. : band;
      if (isLit(number) > 0.) ink = vec4(1.,.84,.25,max(band,.4*exp(-.065*d*d)));
      if (ink.a*seen > top.a) top = vec4(ink.rgb,ink.a*seen);
    }
    vec3 mark(Sample s, vec3 color) {
      if (show == 0 && highlight == 0) return color;
      // How large a cell looks. Up a cusp it gets narrow. What is too small has no marks.
      float pixel = s.pixel*inradius*dpr, room = ${radius.toFixed(4)}/pixel;
      for (int i = 0; i < ${cusps.length}; i++) room = min(room,-dot(vec3(cusps[i].xy,-1.),s.p)/pixel);
      float seen = smoothstep(2.,12.,room);
      vec4 top = vec4(0.);
      for (int i = 0; i < ${lines.length}; i++) {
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
        lay(top,along.w,ink,band,off,seen);
      }
      for (int i = 0; i < ${points.length}; i++) {
        vec4 along = points[2*i], across = points[2*i+1];
        vec2 q = vec2(dot(along.xyz,s.p),dot(across.xyz,s.p))/pixel;
        float lit = isLit(along.w), d = outside(q,across.w,min(5.6+3.*lit,.18*room));
        lay(top,along.w,vec4(.82,.87,.91,.8),cover(d),d,seen);
      }
      for (int i = 0; i < ${cusps.length}; i++) {
        // The covector of the cusp as the model of the chart has it, and its place on the rim.
        vec3 tip = vec3(cusps[i].xy,-1.)*s.view;
        vec2 rim = fromModel(vec3(tip.xy/-tip.z,1.)*1e18,s.spot.xy,s.p);
        float lit = isLit(cusps[i].z), size = min(4.5+3.*lit,9./-tip.z);
        float d = distance(rim,s.spot.xy)*s.spot.z-size;
        lay(top,cusps[i].z,vec4(.91,.91,.93,1.),cover(d),d,smoothstep(0.,3.,size));
      }
      return mix(color, top.rgb, top.a);
    }
  `,
};
