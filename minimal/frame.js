// Start the record before submitting any work. The GPU pass adds its
// actual dimensions, then the timing account adds skips and frame rate.
export function frame(state, shot, { hash, zoom, ...tick }) {
  const { field, scene, marks, chart, paused, playing } = state;
  const samples = shot.views.length,
    ms = samples > 1 ? state.shutter : 0;
  const highlight = scene.generators[state.preview]?.wall ?? -1;
  const layers = [{ id: field.id, given: ms }];
  if (marks || highlight >= 0) layers.push({ id: 'marks', given: ms, show: +marks, highlight });
  return {
    ...tick,
    ...shot,
    exposure: { ms, samples },
    layers,
    active: !!((tick.delta && field.animated) || shot.step || ms),
    view: { sig: scene.sig, kind: scene.kind, print: field.id, chart, zoom, hash, paused, playing },
  };
}
