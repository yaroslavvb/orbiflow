// The ink of a jet. It comes from a round nozzle. That of a very small one runs off in a thin stream with
// a clean side, which gets wider by itself where the fluid slows down. A large one is a soft ball of ink.
export const streamGLSL = `
  // The ink that a jet gives at a time, as the page of p shows it, in bands of its two tones. A round starts
  // with a flash of white.
  vec3 inkOf(vec2 p, int i, float time) {
    int id = owners[i];
    float light = flash(progress(id,time));
    float tone = 1.-smoothstep(.3,.7,abs(mod(2.*rounds(time,1.1)+.37*float(rhythms[id]),2.)-1.));
    int ink = shifted(slots[id]+shiftAt(p),copies[i].x);
    return mix(mix(tones[2*ink],tones[2*ink+1],tone),vec3(1.),.6*light*light);
  }

  uniform float nozzle, usual; // how large all nozzles are, up to 1, and the radius of most jets
  float ball() { return smoothstep(.2,1.,nozzle); } // from nothing for a very small nozzle to 1 for a ball

  // How wide the ink of a nozzle is at a time of its clock, in the radii of its jet, and how much it gives.
  // A small one keeps its size, and at a thin jet it is no smaller than at the others, or the stream would be
  // too fine for a sheet of ink. A ball swells with the flash. For up to half of a round a large nozzle is
  // dark, or the whole picture would fill up.
  vec2 mouth(int id, float time) {
    float x = progress(id,time), wide = 1.35*nozzle, dark = mix(.94,.46,ball());
    wide = max(wide,min(wide,.27)*usual/jets[id].x)*mix(1.,.86+.48*flash(x),ball());
    return vec2(min(2.6,wide),1.-smoothstep(dark,dark+.04,x)*(1.-smoothstep(.9,.94,x)));
  }

  // The way from a nozzle to a place, from the way of its jet to there. A jet beside a mirror makes one
  // stream with its image. So a smaller nozzle is as much nearer to the mirror as it is smaller, and a little
  // more, or a gap would open between the two. For that a ball may not stand farther off than it is wide
  // either. The jet blows from the same place at any size. If it looks along the mirror its nozzle goes
  // straight there, and if it looks away from that back along the jet's own line. Near the mirror the fluid
  // is slow and takes little ink along, so a nozzle that went back is longer too.
  vec2 fromNozzle(vec2 way, vec3 mirror) {
    vec2 there = mirror.x > .7 ? vec2(-mirror.z/mirror.x,0.) : -mirror.z*mirror.xy;
    float full = nozzle*(.75+.25*nozzle);
    vec2 nearer = (1.-full*min(1.,1.35/mirror.z))*there;
    return (way-nearer)/vec2(1.-(1.-full)*there.x,1.);
  }

  // The ink that the jets of one kind give to what came from q to p in dt seconds, a share of a whole step.
  // What passes under a nozzle takes ink along, of the moment when it is nearest to the middle, and keeps it
  // from then on. A dark nozzle wipes what passes, and so much is left of what lies there already.
  vec4 lay(vec4 list, vec2 p, vec2 q, float way, float seconds, float dt, float share, inout float left) {
    vec2 clock = clockAt(p);
    vec4 ink = vec4(0.);
    float spots = 1e-20, given = 0., under = 0., stays = 1.;
    for (int n = 0; n < 4 && list[n] > 0.; n++) {
      int i = int(list[n])-1, id = owners[i];
      bool light = jets[id].y == 0.; // it gives its ink slowly, for the fluid there hardly moves
      // The places of p and of q, also where the way leaves the page of p.
      vec2 here = seenFrom(spotOf(p),i), before = seenFrom(spotOf(p)+(q-p)*side*span,i);
      vec3 mirror = mirrors[id]*vec3(1.,copies[i].w,1.);
      // Beyond its mirror, which bends in a disc about the jet, there is the ink of its image.
      float bend = .25*curvature*dot(here,here)*jets[id].x*jets[id].x;
      if (dot(mirror,vec3(here,1.-bend)) < -.01) continue;
      // The part of this step that has gone by since it was nearest. Where that was before q, another step of
      // the walk tells of it.
      vec2 a = fromNozzle(here,mirror), b = a-fromNozzle(before,mirror);
      float ago = dot(a,b)/max(dot(b,b),1e-9);
      if (ago > 1. && !light) continue;
      ago = clamp(ago,0.,1.);
      float off = length(a-ago*b), soft = grain(p,i), time = timeOf(copies[i],clock,seconds)-ago*dt/PERIOD;
      vec2 now = mouth(id,time);
      // A fast stream takes ink from the first step alone, so one that is half gone gives more than half.
      float spot = exp(-2.*pow(off/now.x,4.)), much = light ? 8.*dt : 6.*sqrt(share);
      float inside = mix(1.-smoothstep(now.x-soft,now.x+soft,off),1.-exp(-much*spot),ball());
      // The balls of the other kind swallow the ink that comes to them.
      if (way*copies[i].z*clock.y < 0.) { stays *= 1.-ball()*inside; continue; }
      ink += spot*now.y*vec4(inkOf(p,i,time),1.);
      given += spot*now.y;
      spots += spot;
      under = max(under,inside);
    }
    // Where several balls overlap their inks melt into each other.
    ink *= left*under/spots;
    left *= stays*(1.-under*(1.-(1.-ball())*given/spots));
    return ink;
  }
  // One ink over another. In a thin stream the thicker one counts and not their sum, for at its rim both
  // are the same part of a texel.
  vec4 over(vec4 ink, vec4 other) {
    float most = mix(max(ink.a,other.a),1.,ball());
    return ink+other*clamp((most-ink.a)/max(other.a,1e-4),0.,1.);
  }`;
