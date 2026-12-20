// Drag, pinch and twist all describe the same motion between two anchors.
export function gestures(canvas, { view, move, wheelZoom, reset }, pause) {
  const fingers = new Map();
  let previous;
  function on(events, listener) {
    for (const type of events.split(' ')) canvas.addEventListener(type, listener, { passive: false });
  }
  function apply(event, from, to, scale, angle) {
    const now = performance.now();
    move(from, to, scale, angle, event.timeStamp <= now ? event.timeStamp : now);
  }
  function position({ clientX, clientY }) {
    const { left, top } = canvas.getBoundingClientRect();
    return [clientX - left, clientY - top];
  }

  function gesture() {
    const [a, b = a] = fingers.values();
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const at = [a[0] + dx / 2, a[1] + dy / 2];
    return { at, span: Math.max(1, Math.hypot(dx, dy)), angle: Math.atan2(dy, dx) };
  }

  on('pointerdown', event => {
    if (event.button !== 0 || fingers.size === 2) return;
    canvas.setPointerCapture(event.pointerId);
    fingers.set(event.pointerId, position(event));
  });
  on('pointermove', event => {
    if (!fingers.has(event.pointerId)) return;
    const before = gesture();
    fingers.set(event.pointerId, position(event));
    const after = gesture();
    apply(event, before.at, after.at, after.span / before.span, after.angle - before.angle);
  });
  on('pointerup pointercancel lostpointercapture', event => fingers.delete(event.pointerId));

  // Safari exposes trackpad pinch and twist as absolute gesture readings.
  on('gesturestart gesturechange gestureend', event => {
    event.preventDefault();
    if (event.type === 'gesturechange' && previous && !fingers.size) {
      const at = Number.isFinite(event.clientX) ? position(event) : view().center;
      const angle = ((event.rotation || 0) - (previous.rotation || 0)) * Math.PI / 180;
      apply(event, at, at, event.scale / previous.scale, angle);
    }
    previous = event.type === 'gestureend' ? null : event;
  });

  on('wheel', event => {
    event.preventDefault();
    if (previous || fingers.size) return;
    const at = position(event);
    const { deltaX: dx, deltaY: dy, deltaMode, wheelDeltaY } = event;
    // Browsers report trackpad scrolling and mouse notches through one event.
    const notch = deltaMode || (!dx && (wheelDeltaY ? wheelDeltaY % 120 === 0 : Math.abs(dy) >= 100));
    const unit = deltaMode === 1 ? 30 : deltaMode === 2 ? 100 : 1;
    if (event.shiftKey) apply(event, at, at, 1, -(dy || dx) * unit * Math.PI / 520);
    else if (notch || event.ctrlKey || event.altKey || event.metaKey) {
      const speed = event.ctrlKey ? 0.01 : 0.0014;
      const amount = -dy * unit * speed;
      if (wheelZoom && notch && !event.ctrlKey) wheelZoom(at, amount);
      else apply(event, at, at, Math.exp(amount));
    } else apply(event, at, [at[0] - dx, at[1] - dy]);
  });

  function home() {
    fingers.clear();
    previous = null;
    reset();
  }
  on('dblclick', home);
  window.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey ||
        event.target.closest?.('button,input,select,textarea,[contenteditable]')) return;
    if (event.code === 'KeyR') home();
    if (event.code === 'Space' && !event.repeat && !event.altKey) {
      event.preventDefault();
      pause();
    }
  });
}
