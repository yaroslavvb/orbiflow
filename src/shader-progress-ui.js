// shader-progress-ui.js — Non-blocking progress bar overlay for async WebGL2 shader compilation.
// Uses macrotask timers only (never requestAnimationFrame) so it never competes with the frame pacer.

const formatElapsed = (ms) => {
  if (!(ms >= 1500)) return '';
  const sec = Math.floor(ms / 1000);
  return ` · ${sec}s`;
};

const formatLabel = (raw, active) => {
  if (!active) return 'Shaders ready';
  const base = String(raw || 'Compiling shaders').replace(/[\s.…]+$/, '');
  return `${base}…`;
};

export function createShaderProgressUI(rootEl, compiler, {
  showDelayMs = 60,
  completeHoldMs = 220,
  fadeOutMs = 180,
  tickMs = 250,
  schedule = (fn, ms) => setTimeout(fn, ms),
  clearSchedule = (id) => clearTimeout(id),
} = {}) {
  if (!rootEl || !compiler || typeof compiler.subscribe !== 'function') {
    return { dispose() {}, isVisible: () => false };
  }

  const labelEl = rootEl.querySelector('.shader-progress-label');
  const metaEl = rootEl.querySelector('.shader-progress-meta');
  const barEl = rootEl.querySelector('.shader-progress-track');
  const fillEl = rootEl.querySelector('.shader-progress-fill');

  let visible = false;
  let disposed = false;
  let showTimer = 0;
  let hideTimer = 0;
  let fadeTimer = 0;
  let tickTimer = 0;
  let lastSnap = compiler.getState();

  function clearTimer(id) {
    if (id) clearSchedule(id);
    return 0;
  }

  function clearAllTimers() {
    showTimer = clearTimer(showTimer);
    hideTimer = clearTimer(hideTimer);
    fadeTimer = clearTimer(fadeTimer);
    tickTimer = clearTimer(tickTimer);
  }

  function render(snap) {
    if (!snap || disposed) return;
    const total = Math.max(0, snap.total | 0);
    const done = Math.max(0, Math.min(total, snap.done | 0));
    const pct = snap.active
      ? (total > 0 ? Math.min(99, Math.round((done * 100) / total)) : 0)
      : 100;
    const ratio = snap.active
      ? (total > 0 ? Math.max(0.04, Math.min(0.995, done / total)) : 0.04)
      : 1;

    if (rootEl.dataset) rootEl.dataset.active = snap.active ? '1' : '0';
    if (labelEl) labelEl.textContent = formatLabel(snap.label, snap.active);
    if (metaEl) {
      const countText = total > 0 ? `${done} / ${total} · ${pct}%` : `${pct}%`;
      metaEl.textContent = snap.active ? `${countText}${formatElapsed(snap.elapsedMs)}` : countText;
    }
    if (barEl && typeof barEl.setAttribute === 'function') {
      barEl.setAttribute('aria-valuenow', String(pct));
    }
    if (fillEl && fillEl.style) {
      fillEl.style.transform = `scaleX(${ratio.toFixed(4)})`;
    }
  }

  function startTick() {
    if (tickTimer || disposed) return;
    const step = () => {
      tickTimer = 0;
      if (disposed || !visible) return;
      const snap = compiler.getState();
      lastSnap = snap;
      if (!snap.active) return;
      render(snap);
      tickTimer = schedule(step, tickMs);
    };
    tickTimer = schedule(step, tickMs);
  }

  function showNow(snap) {
    if (disposed) return;
    hideTimer = clearTimer(hideTimer);
    fadeTimer = clearTimer(fadeTimer);
    visible = true;
    if (rootEl.dataset) delete rootEl.dataset.fading;
    rootEl.hidden = false;
    render(snap);
    startTick();
  }

  function hideImmediately() {
    clearAllTimers();
    visible = false;
    if (rootEl.dataset) {
      rootEl.dataset.active = '0';
      delete rootEl.dataset.fading;
    }
    rootEl.hidden = true;
  }

  function onUpdate(snap) {
    if (disposed || !snap) return;
    lastSnap = snap;
    if (snap.active) {
      hideTimer = clearTimer(hideTimer);
      fadeTimer = clearTimer(fadeTimer);
      if (rootEl.dataset) delete rootEl.dataset.fading;
      if (visible) {
        render(snap);
        startTick();
      } else if (!showTimer) {
        if (showDelayMs <= 0) {
          showNow(snap);
        } else {
          showTimer = schedule(() => {
            showTimer = 0;
            const cur = compiler.getState();
            lastSnap = cur;
            if (!disposed && cur.active) showNow(cur);
          }, showDelayMs);
        }
      }
      return;
    }

    // Compilation session finished
    showTimer = clearTimer(showTimer);
    tickTimer = clearTimer(tickTimer);
    if (!visible) return;

    render(snap);
    hideTimer = clearTimer(hideTimer);
    fadeTimer = clearTimer(fadeTimer);
    hideTimer = schedule(() => {
      hideTimer = 0;
      if (disposed || lastSnap.active) return;
      if (rootEl.dataset) rootEl.dataset.fading = '1';
      if (fadeOutMs <= 0) {
        hideImmediately();
        return;
      }
      fadeTimer = schedule(() => {
        fadeTimer = 0;
        if (disposed || lastSnap.active) return;
        hideImmediately();
      }, fadeOutMs);
    }, completeHoldMs);
  }

  const unsub = compiler.subscribe(onUpdate, { immediate: true });

  return {
    isVisible: () => visible,
    dispose() {
      if (disposed) return;
      disposed = true;
      unsub();
      hideImmediately();
    },
  };
}
