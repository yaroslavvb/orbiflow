// raf-gate.js — the window's requestAnimationFrame behind a gate: while it is paused (the page asleep) no callback runs, and
// those that wait are asked for again when it opens.
//   installRafGate(win) → { pause(), resume(), close() }; close() gives the window its own two functions back

export function installRafGate(win) {
  if (!win || typeof win.requestAnimationFrame !== 'function' || typeof win.cancelAnimationFrame !== 'function') {
    return { pause() {}, resume() {}, close() {} };
  }
  const baseRaf = win.requestAnimationFrame.bind(win);
  const baseCaf = win.cancelAnimationFrame.bind(win);
  let paused = false;
  let nextProxyId = 1;
  const entries = new Map();

  const fire = (proxyId, t) => {
    const entry = entries.get(proxyId);
    if (!entry) return;
    entry.nativeId = 0;
    if (paused) return;
    entries.delete(proxyId);
    entry.cb(t);
  };

  const gatedRaf = (cb) => {
    if (typeof cb !== 'function') return baseRaf(cb);
    const proxyId = nextProxyId++;
    const entry = { cb, nativeId: 0 };
    entries.set(proxyId, entry);
    if (!paused) {
      entry.nativeId = baseRaf((t) => fire(proxyId, t));
    }
    return proxyId;
  };

  const gatedCaf = (proxyId) => {
    const entry = entries.get(proxyId);
    if (!entry) {
      if (proxyId) baseCaf(proxyId);
      return;
    }
    entries.delete(proxyId);
    if (entry.nativeId) {
      baseCaf(entry.nativeId);
      entry.nativeId = 0;
    }
  };

  win.requestAnimationFrame = gatedRaf;
  win.cancelAnimationFrame = gatedCaf;

  return {
    pause() {
      if (paused) return;
      paused = true;
      for (const entry of entries.values()) {
        if (entry.nativeId) {
          baseCaf(entry.nativeId);
          entry.nativeId = 0;
        }
      }
    },
    resume() {
      if (!paused) return;
      paused = false;
      for (const [proxyId, entry] of entries.entries()) {
        if (!entry.nativeId) {
          entry.nativeId = baseRaf((t) => fire(proxyId, t));
        }
      }
    },
    close() {
      paused = false;
      for (const [proxyId, entry] of entries.entries()) {
        if (entry.nativeId) baseCaf(entry.nativeId);
        entries.delete(proxyId);
      }
      if (win.requestAnimationFrame === gatedRaf) win.requestAnimationFrame = baseRaf;
      if (win.cancelAnimationFrame === gatedCaf) win.cancelAnimationFrame = baseCaf;
    },
  };
}
