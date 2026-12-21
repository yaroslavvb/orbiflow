// Each stage owns a working default. Experiments list preferred alternatives
// in order, with a cost estimate in FLOPs for this particular invocation.
export function compute({ available = () => Infinity, alternatives = {} } = {}) {
  return (stage, input, standard) => {
    const choices = alternatives[stage];
    if (!choices?.length) return standard(input);
    const limit = available(stage, input);
    const choice = choices.find((c) => c.flops(input) <= limit);
    return choice ? choice.run(input, standard) : standard(input);
  };
}
