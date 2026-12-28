// The ink of a jet. It comes from a very small round nozzle and runs off in a thin stream, which gets
// wider by itself where the fluid slows down. How it looks changes nothing in the flow.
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

  // The ink that the jets of one kind give to what came from q to p in dt seconds. What passes under a
  // nozzle takes ink along, of the moment when it was nearest to the middle.
  vec4 lay(vec4 list, vec2 p, vec2 q, float way, float seconds, float dt) {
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
    float wide = nozzles[owners[i]], under = 1.-smoothstep(wide-soft,wide+soft,length(a-min(1.,ago)*b));
    return under*vec4(inkOf(p,i,timeOf(copies[i],clock,seconds)-min(.2,ago*dt)/PERIOD),1.);
  }
  // One ink over another. The thicker one counts and not their sum, for at the rim of a stream both
  // are the same part of a texel.
  vec4 over(vec4 ink, vec4 other) { return ink+other*max(0.,1.-ink.a/max(other.a,1e-4)); }`;
