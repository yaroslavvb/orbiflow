// A place to try other code for the stages of a picture that cost the most. Each goes
// through run(stage, input, standard), and an experiment in main.js can prefer other ways:
//   compute({ available, alternatives: { pressure: [{ flops, run }] } })
// flops(input) estimates the FLOPs of a way, or gives Infinity where it does not apply.
// The first that fits into what is available(stage, input) runs, as run(input, standard).
//   grid        texels across the flow, from { scene, side }
//   sheet       texels of the ink along its longer side, from { scene, side, pixels, present }
//   blow, pressure    a 120th of a second of the flow, see march() in flow.js
//   ink         a picture of the ink, see show() in ink.js
//   shutter     how many instants of an exposure to draw, from { pixels, suggested }
//   display     device pixels to a CSS pixel, from { size, ratio }
export function compute({ available = () => Infinity, alternatives = {} } = {}) {
  return (stage, input, standard) => {
    const limit = available(stage, input);
    const choice = alternatives[stage]?.find((c) => c.flops(input) < limit);
    return choice ? choice.run(input, standard) : standard(input);
  };
}
