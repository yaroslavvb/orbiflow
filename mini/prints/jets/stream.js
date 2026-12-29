// The ink of a jet. It comes from a round nozzle. That of a very small one runs off in a thin stream, which
// gets wider by itself where the fluid slows down. A large one is a ball of ink. How large it is changes
// nothing in the flow.
export const streamGLSL = `
  // The ink that a jet gives at a time, in bands of its two tones. A round starts with a flash of white.
  vec3 inkOf(vec2 p, int i, float time) {
    int id = owners[i];
    float light = flash(progress(id,time));
    float tone = 1.-smoothstep(.3,.7,abs(mod(2.*rounds(time,1.1)+.37*float(id),2.)-1.));
    vec3 color = mix(vec3(1.-tone,tone,0.),vec3(0.,0.,1.),.6*light*light);
    // On the pages of the other inks it lays black, to cover them too.
    if (planes == 1) return tonesOf(slots[id])*color;
    return shifted(slots[id],copies[i].x) == inkAt(p) ? color : vec3(0.);
  }

  // How large a nozzle is at a time of its clock, in the radii of its jet, and how much it wipes away. A
  // small one keeps its size, and at a thin jet it is no smaller than at the others, or the stream would be
  // too fine for a sheet of ink. A ball swells with the flash. For up to half of a round it gives no ink and
  // wipes away what comes under it, or the whole picture would fill up.
  uniform float nozzle, usual; // from .2 for a very small one to 1 for a ball, and the radius of most jets
  vec2 mouth(int id, float time) {
    float x = progress(id,time), ball = smoothstep(.2,.7,nozzle), end = mix(.9,.46,ball);
    float dark = smoothstep(end,end+.04,x)-smoothstep(.9,.94,x), wide = 1.35*nozzle;
    wide = max(wide,min(wide,.27)*usual/jets[id].x);
    return vec2(wide*mix(1.,.86+.48*flash(x)+.3*dark,ball),dark);
  }

  // The ink that the jets of one kind give to what came from q to p in dt seconds. What passes under a
  // nozzle takes ink along, of the moment when it was nearest to the middle. Of what lies there already
  // so much is left.
  vec4 lay(vec4 list, vec2 p, vec2 q, float way, float seconds, float dt, inout float left) {
    // A place belongs to the nearest jet.
    vec2 clock = clockAt(p), a = vec2(99.);
    int i = -1;
    for (int n = 0; n < 4 && list[n] > 0.; n++) {
      int j = int(list[n])-1;
      vec2 off = wayTo(spotOf(p),j);
      if (way*copies[j].z*clock.y < 0. || length(off) > length(a)) continue;
      a = off;
      i = j;
    }
    if (i < 0) return vec4(0.);
    vec2 b = a-wayTo(spotFrom(p,q),i);
    // How many such steps ago it was nearest. That can be before q too, and the color goes by it, or it
    // would change in steps.
    float ago = max(0.,dot(a,b)/max(dot(b,b),1e-9)), soft = grain(p,i);
    float time = timeOf(copies[i],clock,seconds)-min(.2,ago*dt)/PERIOD;
    vec2 size = mouth(owners[i],time);
    float under = 1.-smoothstep(size.x-soft,size.x+soft,length(a-min(1.,ago)*b)), wiped = under*size.y;
    vec4 ink = left*(under-wiped)*vec4(inkOf(p,i,time),1.);
    left *= 1.-wiped;
    return ink;
  }
  // One ink over another. The thicker one counts and not their sum, for at the rim of a stream both
  // are the same part of a texel.
  vec4 over(vec4 ink, vec4 other) { return ink+other*max(0.,1.-ink.a/max(other.a,1e-4)); }`;
