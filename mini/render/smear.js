// The second pass of a moving picture. The first one has drawn a few instants
// of its exposure, a gap apart. Smear their light over one gap, along the way
// that each point goes, so nothing is left to see between them.
export default `
  uniform sampler2D light;
  uniform vec2 size;
  uniform vec3 lens, old; // center and radius of the view, now and a gap ago
  uniform mat3 back;      // from the model now to the model a gap ago
  uniform int taps;
  uniform float pixels;   // the length of the gap
  void main() {
    vec2 z = (vec2(uv.x,1.-uv.y)*size-lens.xy)*vec2(1.,-1.)/lens.z;
    vec3 q = projectScreen(z), dx = dFdx(q), dy = dFdy(q), d = back*q-q;
    // Near a rim their squares would overflow.
    float far = max(1.,q.z);
    dx /= far; dy /= far; d /= far;
    // The step on the screen with d = a dx + b dy, and that of the lens.
    float xx = dot(dx,dx), xy = dot(dx,dy), yy = dot(dy,dy);
    vec2 way = vec2(yy*dot(dx,d)-xy*dot(dy,d),xx*dot(dy,d)-xy*dot(dx,d))/(xx*yy-xy*xy);
    // The rim itself stands still, and past it there is nothing.
    float rim = boundary(z)*lens.z;
    way = rim > 0. ? way*smoothstep(.5,3.,rim) : vec2(0.);
    way = way/vec2(textureSize(light,0)) + ((old.xy-lens.xy)*vec2(1.,-1.)+(old.z-lens.z)*z)/size;
    // Some points go further than others. A much longer way comes from a seam
    // of the chart, where the derivatives mean nothing.
    way *= min(1.,3.*pixels/max(1e-6,length(way*size)));
    vec3 sum = vec3(0.);
    for (int i = 0; i < taps; i++) sum += texture(light,uv+way*((float(i)+.5)/float(taps)-.5)).rgb;
    result = vec4(colorOf(sum/float(taps)),1.);
  }`;
