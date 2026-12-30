// The lens of a view has a center on the screen, in CSS pixels with y pointing down, and a radius. It shows the
// chart, which has that radius for a unit and y pointing up. A shader does the same for its own pixels.
export const through = ({ center: [x, y], radius }, [u, v]) => [(u - x) / radius, (y - v) / radius];
export const onScreen = ({ center: [x, y], radius }, [u, v]) => [x + radius * u, y - radius * v];

export const lensGLSL = `
  uniform vec2 size;
  uniform vec3 lens;
  vec2 through() { return (vec2(uv.x,1.-uv.y)*size-lens.xy)*vec2(1.,-1.)/lens.z; }
  vec2 onScreen(vec3 lens, vec2 z) { vec2 spot = (lens.xy+z*vec2(1.,-1.)*lens.z)/size; return vec2(spot.x,1.-spot.y); }`;
