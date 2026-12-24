// The far part of the pressure. A few sweeps leave its long waves. Plumes would then hardly
// feel each other, and in a view with cells of two kinds a wind would blow from all of the one
// into all of the other. So a coarse sheet has the divergence that is left. The pressure at a place
// is a sum over the places about it, each with the potential of a source. In the disc about the
// place that is a logarithm, in all three geometries. The source stands among sinks that take as
// much up to a circle, so its potential ends there without a step or a bend.
// It gives the flow a push. Added to the old pressure it would grow in a corner where many
// cells of the two kinds meet.

// The coarse texels are squares, twenty to the shorter side of a page, and the circle reaches
// five of them. With these places no wave gets more than its share.
export const coarse = (span) => span.map((w) => Math.round((20 * w) / Math.min(...span)));
export const circle = { reach: 5, rings: 5, spokes: 12 };
const { reach, rings, spokes } = circle;

export const farGLSL = `
  uniform sampler2D surplus, far;
  // The mean divergence about a texel, from the flux through the four sides of a square twice as
  // wide. The texel alone would take short waves for long ones, and the push could feed them.
  vec4 surplusOf(vec2 p) {
    vec2 size = 2.*(dx+dy)*side*span;
    float sum = 0.;
    for (int i = 0; i < 6; i++) {
      float s = (float(i)-2.5)/3.;
      sum += (flux(p+dx+s*dy).x-flux(p-dx+s*dy).x)/size.x
        + (flux(p+s*dx+dy).y-flux(p+s*dx-dy).y)/size.y;
    }
    return vec4(sum/(6.*scale(p)*scale(p)));
  }
  vec4 farOf(vec2 p) {
    float reach = min(.5*${reach}.*dx.x*side.x*span.x*scale(p),.5), sum = 0.;
    vec4 center = stand(lift(fromPage(fract(p*side))));
    for (int i = 0; i < ${rings * spokes}; i++) {
      float ring = float(i/${spokes})+.5, r = ring/${rings}., angle = TAU/${spokes}.*(float(i%${spokes})+.5*ring);
      vec2 w = reach*r*vec2(cos(angle),sin(angle));
      float c = 1./(1.+curvature*dot(w,w));
      vec4 way = here, frame = after(center,1.,vec4(1.,0.,w)*sqrt(c));
      vec2 hit = toPage(project(fold(frame,way)));
      vec4 copy = act(vec4(0.,clockAt(p),1.),way);
      sum += (log(r)+.5-.5*r*r)*r*c*c*read(surplus,address(hit,copy.yz,0)).x;
    }
    return vec4(4.*reach*reach/${rings * spokes}.*sum);
  }
  // The flow that this pressure makes. Slopes over texels of its own sheet would stir it.
  vec2 fall(vec2 p) {
    vec2 slope = vec2(read(far,p+dx).x-read(far,p-dx).x,read(far,p+dy).x-read(far,p-dy).x);
    return -slope/(2.*(dx+dy)*side*span*scale(p));
  }`;
