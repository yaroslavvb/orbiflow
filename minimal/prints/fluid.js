// Local velocity is measured in an orthonormal frame. In conformal
// coordinates its flux carries one factor of the metric scale. The
// pressure Poisson equation therefore uses an ordinary flat stencil.
export const projection = `
  float spin(vec2 p) {
    vec2 x=flux(p+dx)-flux(p-dx), y=flux(p+dy)-flux(p-dy);
    return .5*(aspect.x*x.y-aspect.y*y.x)/(scale(p)*scale(p));
  }
  float spread(vec2 p) {
    vec2 x=flux(p+dx)-flux(p-dx), y=flux(p+dy)-flux(p-dy);
    return .5*(aspect.x*x.x+aspect.y*y.y);
  }
  float omega(vec2 p) { return textureLod(curl,p,0.).r; }
  vec2 stir(vec2 p) {
    vec2 g=aspect*vec2(abs(omega(p+dx))-abs(omega(p-dx)),abs(omega(p+dy))-abs(omega(p-dy)));
    vec2 tangent=vec2(g.y,-g.x)/max(length(g),1e-6);
    vec2 mean=.25*(flow(p+dx)+flow(p-dx)+flow(p+dy)+flow(p-dy));
    return mix(flow(p),mean,.073)+3.75*dt*omega(p)*tangent;
  }
  float head(vec2 p) { return textureLod(pressure,p,0.).r; }
  float jacobi(vec2 p) {
    vec2 w=aspect*aspect;
    vec2 sums=vec2(head(p+dx)+head(p-dx),head(p+dy)+head(p-dy));
    return (retain*dot(w,sums)-textureLod(divergence,p,0.).r)/(2.*(w.x+w.y));
  }
  vec2 subtractGradient(vec2 p) {
    vec2 gradient=.5*aspect*vec2(head(p+dx)-head(p-dx),head(p+dy)-head(p-dy));
    return flow(p)-gradient/scale(p);
  }
  // Bounded MacCormack transport. Reversing the prediction estimates
  // diffusion. Limit the correction to the original interpolation square.
  vec4 correct(vec2 p) {
    vec2 d=drift(p);
    vec4 error=textureLod(dye,p,0.)-textureLod(prediction,p+d,0.);
    ivec2 n=textureSize(dye,0);
    ivec2 q=clamp(ivec2(floor((p-d)*vec2(n)-.5)),ivec2(0),n-2);
    vec4 a=texelFetch(dye,q,0), b=texelFetch(dye,q+ivec2(1,0),0);
    vec4 c=texelFetch(dye,q+ivec2(0,1),0), e=texelFetch(dye,q+ivec2(1),0);
    return .9955*clamp(textureLod(prediction,p,0.)+.5*error,
      min(min(a,b),min(c,e)), max(max(a,b),max(c,e)));
  }`;

// A moving nozzle lays down a continuous ribbon during one step.
// Distance to the swept segment avoids dots when the step is long.
export const ribbon = `
  float deposit(vec2 offset, vec2 travel, float width, float pixel) {
    float d2=dot(travel,travel);
    float t=clamp(dot(offset,travel)/max(d2,1e-12),0.,1.);
    float d=length(offset-t*travel);
    float aa=max(.5*pixel,.09*width);
    float ink=1.-smoothstep(width-aa,width+aa,d);
    float moving=smoothstep(.05*width,.6*width,sqrt(d2));
    return mix(.25*exp(-d*d/(width*width)),ink,moving);
  }`;
