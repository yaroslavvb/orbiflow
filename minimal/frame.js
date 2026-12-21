// Start the record before submitting any work. The GPU pass adds its
// actual dimensions, then the timing account adds skips and frame rate.
export function frame(state, camera, { hash, zoom, ...tick }) {
  const { field, scene, marks, preview, shutter: requested, chart, paused, playing } = state;
  const samples = camera.views.length,
    ms = samples > 1 ? requested : 0;
  const highlight = scene.generators[preview]?.wall ?? -1;
  const layer = (id) => ({ id, requested, given: ms });
  const layers = [layer(field.id)];
  if (marks || highlight >= 0) layers.push({ ...layer('marks'), show: +marks, highlight });
  return {
    ...tick,
    ...camera,
    exposure: { ms, samples },
    layers,
    active: !!((tick.delta && field.animated) || camera.step || ms),
    view: { sig: scene.sig, kind: scene.kind, print: field.id, chart, zoom, hash, paused, playing },
  };
}
