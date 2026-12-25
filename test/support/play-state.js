// Keep the controller's view live when a test switches models, turns the
// chart or replaces the transform. Play still guards two optional callbacks.
export function playState(getModel, {
  getChartKind = () => 'disc',
  getUhpAngle = () => 0,
  getGone = () => [1, 0, 0, 0, 1, 0, 0, 0, 1],
  isDecomposing = () => false,
} = {}) {
  return {
    page: {
      view: {
        get m() { return getModel(); },
        get chartKind() { return getChartKind(); },
        get uhpAngle() { return getUhpAngle(); },
        get gone() { return getGone(); },
      },
      hand: { slideUntil: 0, inTick: false },
      print: { kind: 'chain' },
      layout: { get decomposing() { return isDecomposing(); } },
    },
    getChartKind,
    getUhpAngle,
  };
}
