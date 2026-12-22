// A touch screen goes with a smaller graphics card.
export const touch = !!globalThis.matchMedia?.('(pointer: coarse)').matches;

// Each stage owns a working default. Experiments list preferred alternatives
// in order, with a cost estimate in FLOPs for this particular invocation.
export function compute({ available = () => Infinity, alternatives = {} } = {}) {
  return (stage, input, standard) => {
    const limit = available(stage, input);
    const choice = alternatives[stage]?.find((c) => c.flops(input) <= limit);
    return choice ? choice.run(input, standard) : standard(input);
  };
}
