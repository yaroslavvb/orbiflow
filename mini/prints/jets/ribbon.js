// The ink of a jet, from the slit through the air to the line where it lands. How it looks changes
// nothing in the flow.
export const ribbonGLSL = `
  // The ink of a sheet that lands at a time, so far across it, from -1 to 1. It is an arch between its
  // rims and sways as it falls. A lamp stands beside it, so one side has the light tone and the other
  // the deep one, with a white gleam between. Fine lines run along it from the lip of the slit, as far
  // as the texels can show them. For almost half of a round there is none.
  vec4 sheet(vec2 p, int i, float time, float across) {
    int id = owners[i];
    float k = float(id), x = progress(id,time), light = flash(x);
    vec3 fine = vec3(17.,29.,43.), blur = fine*grain(p,i)/HALF;
    float lean = 1.4*across+.5-.9*sin(TAU*rounds(time,2.)+2.*k)
      + .25*dot(sin(fine*across+vec3(3.,5.,7.)*k),exp(-.5*blur*blur));
    float lit = cos(lean), tone = smoothstep(-.3,1.1,lit);
    float white = .5*pow(max(0.,lit),24.)+.2*light*light*(.35+.65*tone);
    vec3 color = (.7+.3*smoothstep(-.6,.5,lit))*mix(vec3(1.-tone,tone,0.),vec3(0.,0.,1.),white);
    // On the pages of the other inks it lays black, to cover them too.
    if (planes == 1) color = tonesOf(slots[id])*color;
    else if (shifted(slots[id],copies[i].x) != inkAt(p)) color = vec3(0.);
    return inked(x)*vec4(color,1.);
  }

  // The ink that the jets of one kind lay on what came from q to p in dt seconds, as far as it
  // shows, and how much still shows of what is below. It starts at the line where the sheets land, a
  // radius ahead of a jet, or for what hangs in the air at the slit, a radius behind.
  vec4 lay(vec4 list, vec2 p, vec2 q, float start, float way, float seconds, float dt, inout float shows) {
    vec2 clock = clockAt(p), here = spotOf(p), there = spotFrom(p,q);
    vec4 laid = vec4(0.);
    float nearest = 1e9, cover = 0.;
    for (int n = 0; n < 4 && list[n] > 0.; n++) {
      int i = int(list[n])-1;
      if (way*copies[i].z*clock.y < 0.) continue;
      vec2 a = wayTo(here,i), b = wayTo(there,i);
      float far = length(a)+length(b), went = distance(a,b), soft = grain(p,i);
      // A place belongs to the nearest jet. So a sheet and its image meet at the wall between them.
      if (far > nearest) continue;
      nearest = far;
      cover = 0.;
      // Most places are far from the line. What goes back over it takes no ink.
      a = seen(a,i,timeOf(copies[i],clock,seconds));
      if (a.x < start-soft || a.x > 1.1+3.*soft+went) continue;
      b = seen(b,i,timeOf(copies[i],clock,seconds-way*dt));
      if (a.x < b.x) continue;
      // What is beyond the line now and was not three texels beyond it before has crossed it. So two
      // steps have some in common, and no gap is between them. When it crossed, and how far across.
      float over = smoothstep(start-soft,start+soft,a.x)*(1.-smoothstep(1.+soft,1.+3.*soft,b.x));
      float part = clamp((a.x-1.)/max(a.x-b.x,1e-6),0.,1.5);
      // A sheet comes down upright and bends into the plane along a quarter of a circle. What is higher
      // is nearer to the eye, and so it looks wider. It has less light, for that comes from above, and
      // it lands later.
      float up = clamp(.5-.5*a.x,0.,1.), across = mix(a.y,b.y,part)/HALF/(1.+.35*up);
      over *= 1.-smoothstep(1.-soft/HALF,1.+soft/HALF,abs(across));
      if (over <= 0.) continue;
      vec4 ink = sheet(p,i,timeOf(copies[i],clock,seconds-way*part*dt)+.025*up,across);
      laid = over*vec4((.3+.7*sqrt(1.-up*up))*ink.rgb,ink.a);
      cover = over*ink.a;
    }
    // Two steps that share a crossing cover the same part of a texel at a rim, and not two parts.
    float more = max(0.,cover+shows-1.);
    shows -= more;
    return laid*more/max(cover,1e-9);
  }`;
