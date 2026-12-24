// shader-progress-ui.js — Non-blocking progress bar overlay for async WebGL2 shader compilation, and for whatever
// else of the page takes long enough to be told of (the solve of a time reversal: fluid-turn-solve.js).
// Uses macrotask timers only (never requestAnimationFrame) so it never competes with the frame pacer.
//
// A source of progress is { subscribe(fn, { immediate }), getState() }, and a state { active, label, total, done,
// elapsedMs } with, where the source is not the shaders' compiler: doneLabel (what the bar says when it is done),
// counts: false (a part of a hundred alone, where `done` of `total` are no things a reader counts), aria (the
// bar's name for a screen reader), dropped (the work was given up and not done: the bar goes without a word) and
// quiet (all that is busy is made ahead of any picture, programs-ahead.js: the bar stays away).

const formatElapsed = (ms) => {
  if (!(ms >= 1500)) return '';
  const sec = Math.floor(ms / 1000);
  return ` · ${sec}s`;
};

const formatLabel = (raw, active, done) => {
  if (!active) return done || 'Shaders ready';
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
  let ariaName = 'Shader compilation progress';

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
    if (labelEl) labelEl.textContent = formatLabel(snap.label, snap.active, snap.doneLabel);
    if (metaEl) {
      const countText = total > 0 && snap.counts !== false ? `${done} / ${total} · ${pct}%` : `${pct}%`;
      metaEl.textContent = snap.active ? `${countText}${formatElapsed(snap.elapsedMs)}` : countText;
    }
    if (barEl && typeof barEl.setAttribute === 'function') {
      barEl.setAttribute('aria-valuenow', String(pct));
      const name = snap.aria || 'Shader compilation progress';
      if (name !== ariaName) { ariaName = name; barEl.setAttribute('aria-label', name); }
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
    // (work that was given up is not said to be done)
    if (snap.dropped) { hideImmediately(); return; }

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

/**
 * Several sources of progress as one, for one bar: the first of them that is busy is the one the bar shows, and when
 * none is, the one that was busy last (it says what was done). `add(source)` takes another, later.
 */
export function firstBusy(...sources) {
  const list = [], subs = new Set(), offs = [];
  let lastBusy = null;
  const getState = () => {
    for (const s of list) {
      const st = s.getState();
      if (st && st.active && !st.quiet) { lastBusy = s; return st; }
    }
    const st = (lastBusy || list[0])?.getState();
    return st ? { ...st, active: false } : { active: false, label: '', total: 0, done: 0, elapsedMs: 0 };
  };
  const tell = () => { const snap = getState(); for (const fn of subs) fn(snap); };
  const add = (source) => {
    if (!source || typeof source.subscribe !== 'function' || typeof source.getState !== 'function') return;
    list.push(source);
    offs.push(source.subscribe(tell, { immediate: false }));
    if (subs.size) tell();
  };
  for (const s of sources) add(s);
  return {
    add, getState,
    subscribe(fn, { immediate = false } = {}) {
      if (typeof fn !== 'function') return () => {};
      subs.add(fn);
      if (immediate) fn(getState());
      return () => subs.delete(fn);
    },
    dispose() { for (const off of offs) { try { off(); } catch { /* its own */ } } offs.length = 0; subs.clear(); },
  };
}
