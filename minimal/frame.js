// The record of one picture, begun before any work is submitted. The renderer
// adds its dimensions and the work of the graphics card, and the account how
// long the picture before it stood and what was lost.
export function frame(state, shot, { hash, zoom, ...tick }) {
  const { field, scene, marks, chart, paused, playing } = state;
  return {
    ...tick,
    ...shot,
    marks: { show: +marks, highlight: scene.generators[state.preview]?.wall ?? -1 },
    active: !!((tick.delta && field.animated) || shot.step),
    view: { sig: scene.sig, kind: scene.kind, print: field.id, chart, zoom, hash, paused, playing },
  };
}
