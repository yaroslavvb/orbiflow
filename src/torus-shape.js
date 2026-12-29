// torus-shape.js: the donut of o, as the Surface has it. It is a drawing like the others (surface-shapes.js), and the one that the page itself makes: it is cut (body-torus.js), it opens (torus-unfold.js)
// and it wears the print. All the others are made beside the page (surface-maker.js).

const TAU = 2 * Math.PI;
export const TORUS_R = 0.82, TORUS_r = 0.38;

function torus() {
  const f = (u, v) => { const d = TORUS_R + TORUS_r * Math.cos(v); return [d * Math.cos(u), d * Math.sin(u), TORUS_r * Math.sin(v)]; };
  return [{ name: 'torus', f, u: [0, TAU], v: [0, TAU], n: [120, 56], wrapU: true, wrapV: true }];
}

export const TORUS = { id: 'torus', closed: true, sides: 2, charts: torus, front: 1, eye: { az: -16, el: 44 }, seams: () => [] };
