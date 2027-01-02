// What a pattern of the plane may use. Lengths are in steps of the lattice: under ∗632 the turns of six stand on
// (i + j/2, j√3/2), under ∗442 the turns of four on whole numbers and on the middles between.
export const toolsGLSL = (plane) => `
  const float TAU_ = 6.283185307, R3 = 1.7320508;
  vec2 rot(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c*p.x-s*p.y,s*p.x+c*p.y); }
  // How much of a pixel lies inside, where d is how far outside the edge is; and a line of half a width about an edge.
  float inside(float d, float px) { return clamp(.5-d/max(px,1e-6),0.,1.); }
  float line(float d, float wide, float px) { return clamp(wide/px+.5-abs(d)/px,0.,1.)*min(1.,2.*wide/px+.1); }
  float seg(vec2 p, vec2 a, vec2 b) { vec2 v = b-a, w = p-a; return length(w-v*clamp(dot(w,v)/dot(v,v),0.,1.)); }
  float arcTo(vec2 p, vec2 c, float r) { return abs(length(p-c)-r); }
  vec3 hex(int h) { return vec3(float((h>>16)&255),float((h>>8)&255),float(h&255))/255.; }
  // Fades to its mean color once a pixel is as large as its parts are.
  float far(float px, float part) { return smoothstep(.35,1.1,px/part); }
  ${plane === 6
    ? `
  // The nearest turn of six, and p as seen from there.
  vec2 cellAt(vec2 p) { vec2 q = vec2(p.x-p.y/R3,2.*p.y/R3), i = floor(q), f = q-i; vec2 best = p; float least = 9.;
    for (int a = 0; a < 2; a++) for (int b = 0; b < 2; b++) { vec2 j = i+vec2(a,b), c = vec2(j.x+.5*j.y,.5*R3*j.y), d = p-c; if (dot(d,d) < least) { least = dot(d,d); best = d; } }
    return best; }
  const float FOLD = 6.;`
    : `
  // The nearest turn of four on whole numbers, and p as seen from there.
  vec2 cellAt(vec2 p) { return p-floor(p+.5); }
  const float FOLD = 4.;`}
  // That turned into the wedge of one copy of a pattern with turns alone: an angle from 0 to a FOLD-th of a turn.
  vec2 wedge(vec2 p) { vec2 q = cellAt(p); float a = atan(q.y,q.x), w = TAU_/FOLD; return rot(q,-w*floor(a/w)); }
  // And into the triangle V, M, C of one copy of a pattern with mirrors: V at 0, M at (1/2, 0), C above M.
  vec2 corner(vec2 p) { vec2 q = wedge(p); float w = TAU_/FOLD; if (atan(q.y,q.x) > .5*w) { q = rot(q,-w); q.y = -q.y; } return q; }
  float netLine(vec2 p, float px) { vec2 q = corner(p); return max(line(q.y,0.004,px),max(line(.5-q.x,.004,px),line(dot(q,vec2(-sin(.5*TAU_/FOLD),cos(.5*TAU_/FOLD))),.002,px))); }
`;
