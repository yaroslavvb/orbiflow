// perf.js — per-frame performance ruler, GPU sync hooks, and frame-indexed trace player.
// Zero per-frame allocations after stage/counter registration via preallocated Float64Array rings.

export const DEFAULT_RING = 600;

/** The real clock: the stepped tools' __perfRealNow when it is set, else performance.now(), else Date.now(). */
export function readRealNow() {
  if (typeof globalThis !== 'undefined' && typeof globalThis.__perfRealNow === 'function') return globalThis.__perfRealNow();
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') return performance.now();
  return Date.now();
}

/** location.search or location.hash (`part`), or '' where there is none. */
export function readLocationPart(part) {
  try {
    if (typeof location !== 'undefined' && location && typeof location[part] === 'string') return location[part];
  } catch { /* plain Node or restricted context */ }
  return '';
}

const parseBoolParam = (raw) => raw != null && /^(1|true|yes|on)$/i.test(String(raw).trim());

/** Parse `?gpuStage=1`, `?gpuFrame=1`, `?trace=<id>`, `?perf=1` from search/hash. */
export function parsePerfConfig(search = readLocationPart('search'), hash = readLocationPart('hash')) {
  const combined = [String(search || '').replace(/^\?/, ''), String(hash || '').replace(/^#/, '')].filter(Boolean).join('&');
  const params = new URLSearchParams(combined);
  const pick = (k) => (params.has(k) ? params.get(k) : null);
  return {
    gpuStage: parseBoolParam(pick('gpuStage')),
    gpuFrame: parseBoolParam(pick('gpuFrame')),
    trace: pick('trace') || null,
    perf: parseBoolParam(pick('perf')),
  };
}

const medianSorted = (arr, len) => (len <= 0 ? 0 : (len & 1) ? arr[(len - 1) >> 1] : 0.5 * (arr[(len >> 1) - 1] + arr[len >> 1]));
const percentileSorted = (arr, len, p) => (len <= 0 ? 0 : p <= 0 ? arr[0] : p >= 1 ? arr[len - 1] : arr[Math.max(0, Math.min(len - 1, Math.ceil(len * p) - 1))]);

function summarizeInto(scratch, len, sum) {
  if (len <= 0) return { n: 0, mean: 0, p50: 0, p95: 0, p99: 0, max: 0 };
  const sub = scratch.subarray(0, len);
  sub.sort();
  return { n: len, mean: sum / len, p50: medianSorted(sub, len), p95: percentileSorted(sub, len, 0.95), p99: percentileSorted(sub, len, 0.99), max: sub[len - 1] };
}

/** Create a per-frame performance ruler with a preallocated ring of `ring` frames (default 600). */
export function createPerf({ ring = DEFAULT_RING, now = readRealNow, gpuStage, gpuFrame, search, hash } = {}) {
  const CAP = Math.max(1, Math.floor(Number(ring) || DEFAULT_RING));
  const urlCfg = parsePerfConfig(search, hash);
  const cfg = {
    gpuStage: gpuStage !== undefined ? !!gpuStage : urlCfg.gpuStage,
    gpuFrame: gpuFrame !== undefined ? !!gpuFrame : urlCfg.gpuFrame,
  };

  const frameSerial = new Int32Array(CAP);
  const frameTRaf = new Float64Array(CAP);
  const frameScriptMs = new Float64Array(CAP);
  const frameGpuMs = new Float64Array(CAP).fill(NaN);
  const frameHandoverMs = new Float64Array(CAP).fill(NaN);
  const frameSkip = new Uint8Array(CAP);
  const frameLateKind = new Array(CAP).fill('');
  const frameCause = new Array(CAP).fill('');
  const frameMeta = new Array(CAP).fill(null);
  const frameFlags = new Array(CAP).fill(null);
  const frameKnobs = new Array(CAP).fill(null);

  const stageByName = new Map(), stageNamesList = [], stageMsCols = [], stageGpuCols = [], stageGpuHasCols = [];
  let spanStart = new Float64Array(32), spanDepth = new Uint16Array(32);
  const countByName = new Map(), countNamesList = [], countCols = [];

  const scratch = new Float64Array(CAP), pxBuf = new Uint8Array(4);
  const glMap = new Map();
  let totalFrames = 0, stored = 0, writeHead = 0, open = false, curSlot = 0, curSerial = -1;
  let frameWallStart = 0, frameGpuStageWait = 0, lastFlags = null, lastKnobs = null;

  function growSpanScratch(minLen) {
    if (minLen <= spanStart.length) return;
    let nextLen = spanStart.length;
    while (nextLen < minLen) nextLen *= 2;
    const ns = new Float64Array(nextLen); ns.set(spanStart); spanStart = ns;
    const nd = new Uint16Array(nextLen); nd.set(spanDepth); spanDepth = nd;
  }

  function registerStage(name) {
    const key = String(name), existing = stageByName.get(key);
    if (existing !== undefined) return existing;
    const id = stageNamesList.length;
    stageByName.set(key, id);
    stageNamesList.push(key);
    stageMsCols.push(new Float64Array(CAP));
    stageGpuCols.push(new Float64Array(CAP));
    stageGpuHasCols.push(new Uint8Array(CAP));
    growSpanScratch(id + 1);
    return id;
  }

  const resolveStageId = (idOrName) => (typeof idOrName === 'number'
    ? (idOrName >= 0 && idOrName < stageNamesList.length ? idOrName : -1)
    : registerStage(idOrName));

  function registerCount(name) {
    const key = String(name), existing = countByName.get(key);
    if (existing !== undefined) return existing;
    const id = countNamesList.length;
    countByName.set(key, id);
    countNamesList.push(key);
    countCols.push(new Float64Array(CAP));
    return id;
  }

  function registerGl(name, gl) {
    const key = String(name || `gl${glMap.size}`);
    if (!gl) glMap.delete(key);
    else glMap.set(key, gl);
    return glMap.size;
  }

  function finishGl({ readback = true } = {}) {
    if (glMap.size === 0) return 0;
    const t0 = now();
    for (const gl of glMap.values()) {
      try {
        if (gl && (!gl.isContextLost || !gl.isContextLost())) {
          if (typeof gl.finish === 'function') gl.finish();
          if (readback && typeof gl.readPixels === 'function') gl.readPixels(0, 0, 1, 1, gl.RGBA ?? 0x1908, gl.UNSIGNED_BYTE ?? 0x1401, pxBuf);
        }
      } catch { /* context lost or readback disallowed */ }
    }
    return Math.max(0, now() - t0);
  }

  const getConfig = () => ({ gpuStage: cfg.gpuStage, gpuFrame: cfg.gpuFrame, ring: CAP, glContexts: [...glMap.keys()] });
  function setConfig(patch = {}) {
    if (patch.gpuStage !== undefined) cfg.gpuStage = !!patch.gpuStage;
    if (patch.gpuFrame !== undefined) cfg.gpuFrame = !!patch.gpuFrame;
    return getConfig();
  }

  function beginFrame(tRaf = 0, meta = null) {
    if (open) endFrame();
    curSlot = writeHead; curSerial = totalFrames; open = true;
    frameSerial[curSlot] = curSerial;
    frameTRaf[curSlot] = Number.isFinite(tRaf) ? tRaf : 0;
    frameScriptMs[curSlot] = 0; frameGpuMs[curSlot] = NaN; frameHandoverMs[curSlot] = NaN;
    frameSkip[curSlot] = 0; frameLateKind[curSlot] = ''; frameCause[curSlot] = '';
    frameMeta[curSlot] = meta || null; frameFlags[curSlot] = null; frameKnobs[curSlot] = null;
    for (let i = 0; i < stageMsCols.length; i++) {
      stageMsCols[i][curSlot] = 0; stageGpuCols[i][curSlot] = 0; stageGpuHasCols[i][curSlot] = 0; spanDepth[i] = 0;
    }
    for (let i = 0; i < countCols.length; i++) countCols[i][curSlot] = 0;
    frameGpuStageWait = 0;
    frameWallStart = now();
    return curSerial;
  }

  function startSpan(idOrName) {
    const id = resolveStageId(idOrName);
    if (id < 0) return -1;
    if (spanDepth[id] === 0) spanStart[id] = now();
    spanDepth[id]++;
    return id;
  }

  function endSpan(idOrName, gpuFinishFn = null) {
    const id = resolveStageId(idOrName);
    if (id < 0 || spanDepth[id] === 0) return 0;
    const t1 = now();
    if (--spanDepth[id] > 0) return 0;
    const dt = Math.max(0, t1 - spanStart[id]);
    if (open) stageMsCols[id][curSlot] += dt;
    if (cfg.gpuStage && (typeof gpuFinishFn === 'function' || glMap.size > 0)) {
      let gMs;
      if (typeof gpuFinishFn === 'function') {
        const tg0 = now();
        try { gpuFinishFn(); } catch { /* ignore */ }
        gMs = Math.max(0, now() - tg0);
      } else {
        gMs = finishGl({ readback: false });
      }
      if (open) { stageGpuCols[id][curSlot] += gMs; stageGpuHasCols[id][curSlot] = 1; frameGpuStageWait += gMs; }
    }
    return dt;
  }

  function addCount(name, delta = 1) {
    const id = registerCount(name);
    if (!open) return 0;
    const d = Number(delta);
    if (Number.isFinite(d)) countCols[id][curSlot] += d;
    return countCols[id][curSlot];
  }

  function setCount(name, val) {
    const id = registerCount(name);
    if (!open) return 0;
    const v = Number(val);
    return (countCols[id][curSlot] = Number.isFinite(v) ? v : 0);
  }

  function setMeta(patch) {
    if (!open || !patch || typeof patch !== 'object') return;
    if (!frameMeta[curSlot]) frameMeta[curSlot] = patch;
    else Object.assign(frameMeta[curSlot], patch);
  }

  function endFrame({ handoverMs, skip, lateKind, cause, flags, knobs, gpuTotalMs, scriptTotalMs } = {}) {
    if (!open) return -1;
    const rawElapsed = Math.max(0, now() - frameWallStart);
    frameScriptMs[curSlot] = Number.isFinite(scriptTotalMs) ? Math.max(0, scriptTotalMs) : Math.max(0, rawElapsed - frameGpuStageWait);
    frameGpuMs[curSlot] = Number.isFinite(gpuTotalMs) ? Math.max(0, gpuTotalMs) : (cfg.gpuFrame && glMap.size > 0 ? finishGl({ readback: true }) : NaN);
    frameHandoverMs[curSlot] = Number.isFinite(handoverMs) && handoverMs >= 0 ? handoverMs : NaN;
    frameSkip[curSlot] = skip ? 1 : 0;
    frameLateKind[curSlot] = lateKind ? String(lateKind) : '';
    frameCause[curSlot] = cause ? String(cause) : '';
    if (flags !== undefined) { frameFlags[curSlot] = flags; lastFlags = flags; }
    if (knobs !== undefined) { frameKnobs[curSlot] = knobs; lastKnobs = knobs; }
    open = false;
    const committed = curSerial;
    totalFrames++;
    writeHead = (writeHead + 1) % CAP;
    if (stored < CAP) stored++;
    return committed;
  }

  function windowRange(n) {
    const want = n == null ? stored : Math.max(0, Math.min(stored, Math.floor(Number(n) || 0)));
    return { count: want, startIdx: (writeHead - want + CAP) % CAP };
  }

  function summarizeColumn(col, count, startIdx, finiteOnly = false, hasCol = null) {
    let len = 0, sum = 0, last = 0;
    for (let k = 0; k < count; k++) {
      const idx = (startIdx + k) % CAP;
      if (hasCol && !hasCol[idx]) continue;
      const v = col[idx];
      if (finiteOnly && !Number.isFinite(v)) continue;
      scratch[len++] = v;
      sum += v;
      last = v;
    }
    return { stats: summarizeInto(scratch, len, sum), len, sum, last };
  }

  function getRing(n) {
    const { count, startIdx } = windowRange(n);
    const out = new Array(count);
    for (let k = 0; k < count; k++) {
      const idx = (startIdx + k) % CAP;
      const stages = {};
      let stageGpu = null;
      for (let s = 0; s < stageNamesList.length; s++) {
        const name = stageNamesList[s];
        stages[name] = stageMsCols[s][idx];
        if (stageGpuHasCols[s][idx]) {
          if (!stageGpu) stageGpu = {};
          stageGpu[name] = stageGpuCols[s][idx];
        }
      }
      const counts = {};
      for (let c = 0; c < countNamesList.length; c++) counts[countNamesList[c]] = countCols[c][idx];
      const rec = {
        frame: frameSerial[idx], tRaf: frameTRaf[idx], scriptTotalMs: frameScriptMs[idx],
        gpuTotalMs: Number.isFinite(frameGpuMs[idx]) ? frameGpuMs[idx] : null,
        handoverMs: Number.isFinite(frameHandoverMs[idx]) ? frameHandoverMs[idx] : null,
        skip: !!frameSkip[idx], lateKind: frameLateKind[idx], cause: frameCause[idx],
        stages, counts, meta: frameMeta[idx], flags: frameFlags[idx], knobs: frameKnobs[idx],
      };
      if (stageGpu) rec.stageGpu = stageGpu;
      out[k] = rec;
    }
    return out;
  }

  function summary(n) {
    const { count, startIdx } = windowRange(n);
    let skips = 0;
    const lateKinds = {};
    for (let k = 0; k < count; k++) {
      const idx = (startIdx + k) % CAP;
      if (frameSkip[idx]) { skips++; const lk = frameLateKind[idx] || 'unknown'; lateKinds[lk] = (lateKinds[lk] || 0) + 1; }
    }
    const scriptTotalMs = summarizeColumn(frameScriptMs, count, startIdx, true).stats;
    const gpuTotalMs = summarizeColumn(frameGpuMs, count, startIdx, true).stats;
    const handoverMs = summarizeColumn(frameHandoverMs, count, startIdx, true).stats;

    const stages = {};
    for (let s = 0; s < stageNamesList.length; s++) {
      const st = summarizeColumn(stageMsCols[s], count, startIdx).stats;
      const gpu = summarizeColumn(stageGpuCols[s], count, startIdx, false, stageGpuHasCols[s]);
      if (gpu.len > 0) st.gpu = gpu.stats;
      stages[stageNamesList[s]] = st;
    }

    const counts = {};
    for (let c = 0; c < countNamesList.length; c++) {
      const res = summarizeColumn(countCols[c], count, startIdx);
      counts[countNamesList[c]] = { ...res.stats, sum: res.sum, last: res.last };
    }

    return {
      frames: count, totalFrames, ringSize: CAP,
      scriptTotalMs, gpuTotalMs, handoverMs,
      skips, skipPct: count > 0 ? (100 * skips) / count : 0, lateKinds, stages, counts,
      config: getConfig(), flags: lastFlags, knobs: lastKnobs,
    };
  }

  function reset() {
    totalFrames = 0; stored = 0; writeHead = 0; open = false; curSlot = 0; curSerial = -1;
    frameWallStart = 0; frameGpuStageWait = 0; lastFlags = null; lastKnobs = null;
    frameSerial.fill(0); frameTRaf.fill(0); frameScriptMs.fill(0);
    frameGpuMs.fill(NaN); frameHandoverMs.fill(NaN); frameSkip.fill(0);
    frameLateKind.fill(''); frameCause.fill(''); frameMeta.fill(null); frameFlags.fill(null); frameKnobs.fill(null);
    for (let i = 0; i < stageMsCols.length; i++) { stageMsCols[i].fill(0); stageGpuCols[i].fill(0); stageGpuHasCols[i].fill(0); spanDepth[i] = 0; }
    for (let i = 0; i < countCols.length; i++) countCols[i].fill(0);
  }

  return {
    registerStage,
    stageNames: () => stageNamesList.slice(),
    registerGl, unregisterGl: (name) => glMap.delete(String(name)), glContexts: () => [...glMap.keys()], finishGl,
    setConfig, getConfig, beginFrame, startSpan, endSpan, addCount, setCount,
    setMeta, endFrame, ring: getRing, summary, reset, playTrace,
  };
}

function evalWave(wave, u, cycles, lo, hi, origin) {
  const mid = 0.5 * (lo + hi), amp = 0.5 * (hi - lo);
  if (!(amp > 0)) return mid;
  const orig = Number.isFinite(origin) ? Math.max(lo, Math.min(hi, origin)) : mid;
  if (wave === 'ramp') return lo + (hi - lo) * u;
  if (wave === 'triangle') {
    const phase = (u * cycles) % 1;
    const tri = phase < 0.25 ? 4 * phase : phase < 0.75 ? 2 - 4 * phase : 4 * phase - 4;
    return mid + amp * tri;
  }
  const phase0 = Math.asin(Math.max(-1, Math.min(1, (orig - mid) / amp)));
  return mid + amp * Math.sin(phase0 + u * cycles * 2 * Math.PI);
}

/** Default DOM drivers for playTrace() in a browser page. */
export function createDomTraceDrivers(doc = typeof document !== 'undefined' ? document : null) {
  const sliderSetter = typeof HTMLInputElement !== 'undefined' ? Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set : null;
  const cachedRects = new Map();

  function targetEl(target) {
    if (!doc) return null;
    if (target === 'surface') return doc.querySelector('#c3');
    if (target === 'pattern') {
      const st2 = doc.querySelector('#stage2');
      if (st2?.dataset?.pane === '1') { const p2 = doc.querySelector('#p2'); if (p2) return p2; }
      return doc.querySelector('#c2');
    }
    return doc.querySelector(String(target));
  }

  function toClient(el, nx, ny, refreshRect = false) {
    let r = !refreshRect ? cachedRects.get(el) : null;
    if (!r || !(r.width > 0) || !(r.height > 0)) { r = el.getBoundingClientRect(); cachedRects.set(el, r); }
    return [r.left + r.width * nx, r.top + r.height * ny];
  }

  function dispatchPointer(target, type, nx, ny, opts = {}, refresh = false) {
    const el = targetEl(target);
    if (!el || typeof PointerEvent !== 'function') return false;
    const [clientX, clientY] = toClient(el, nx, ny, refresh);
    const buttons = type === 'pointerup' || type === 'pointercancel' ? 0 : 1;
    el.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, composed: true, clientX, clientY,
      pointerId: opts.pointerId ?? 1, pointerType: opts.pointerType || 'mouse',
      isPrimary: true, button: 0, buttons, pressure: buttons ? 0.5 : 0,
    }));
    return true;
  }

  return {
    setSlider(selector, value, info = {}) {
      if (!doc) return false;
      const el = doc.querySelector(selector);
      if (!el) return false;
      const elMin = Number(el.min), elMax = Number(el.max);
      let v = value;
      if (Number.isFinite(elMin) && Number.isFinite(elMax) && elMax > elMin) {
        const lo = Number.isFinite(info.min) ? Math.max(elMin, info.min) : elMin;
        const hi = Number.isFinite(info.max) ? Math.min(elMax, info.max) : elMax;
        if (info.action && Number.isFinite(info.u)) v = evalWave(info.action.wave || 'sin', info.u, info.action.cycles ?? 1.5, lo, hi, info.origin);
        v = Math.max(elMin, Math.min(elMax, v));
      }
      if (sliderSetter) sliderSetter.call(el, String(v));
      else el.value = String(v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      if (info.final) el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    },
    pointerDown: (target, nx, ny, opts = {}) => dispatchPointer(target, 'pointerdown', nx, ny, opts, true),
    pointerMove: (target, nx, ny, opts = {}) => dispatchPointer(target, 'pointermove', nx, ny, opts, false),
    pointerUp: (target, nx, ny, opts = {}) => dispatchPointer(target, 'pointerup', nx, ny, opts, false),
    setPlay(on, opts = {}) {
      const api = typeof window !== 'undefined' ? window.orbiflow : null;
      if (!api || typeof api.goOn !== 'function') return false;
      const st = typeof api.state === 'function' ? api.state() : null;
      const playing = !!(api.play && api.play() && api.play().kind === 'go');
      if (!!on !== playing || (on && st && !st.moving)) api.goOn(!!on, opts.until, opts.speed);
      return true;
    },
    click(selector) {
      const el = doc?.querySelector(selector);
      if (!el) return false;
      el.click();
      return true;
    },
    onEvent(ev) { return (ev && ev.type === 'click' && ev.selector) ? this.click(ev.selector) : false; },
  };
}

/** Frame-indexed trace player driven strictly by frame index f = 0..N-1. */
export function playTrace(trace, drivers = null) {
  if (!trace || typeof trace !== 'object') throw new Error('playTrace: trace object is required');
  const drv = drivers || createDomTraceDrivers();
  const totalFrames = Math.max(1, Math.floor(Number(trace.frames) || 180));
  const actions = Array.isArray(trace.actions) ? trace.actions : [];
  const events = Array.isArray(trace.events) ? trace.events : [];
  let curFrame = 0, running = false, rafHandle = 0, activePointers = [];

  function dropPointer(target, pointerId) {
    activePointers = activePointers.filter((p) => p.opts.pointerId !== pointerId || p.target !== target);
  }

  function applyFrame(f) {
    const applied = [];
    for (const act of actions) {
      if (!act || typeof act !== 'object') continue;
      if (act.kind === 'play') {
        const sf = act.startFrame ?? 0, ef = act.stopFrame ?? null;
        if (f === sf && drv.setPlay) { drv.setPlay(true, { frame: f, ...act }); applied.push({ kind: 'play', on: true, frame: f }); }
        else if (ef !== null && f === ef && drv.setPlay) { drv.setPlay(false, { frame: f, ...act }); applied.push({ kind: 'play', on: false, frame: f }); }
      } else if (act.kind === 'slider') {
        const sf = act.startFrame ?? 0, ef = act.endFrame ?? (totalFrames - 1);
        if (f >= sf && f <= ef && drv.setSlider) {
          const u = (f - sf) / Math.max(1, ef - sf), lo = act.lo ?? act.min ?? 0, hi = act.hi ?? act.max ?? 1;
          const value = evalWave(act.wave || 'sin', u, act.cycles ?? 1.5, lo, hi, act.origin), final = f === ef;
          drv.setSlider(act.selector, value, { frame: f, u, min: lo, max: hi, origin: act.origin, final, action: act });
          applied.push({ kind: 'slider', selector: act.selector, value, final, frame: f });
        }
      } else if (act.kind === 'pointer') {
        const target = act.target || 'pattern', mode = act.mode || 'pan', ptrType = act.pointerType || 'mouse', ptrId = act.pointerId ?? 1;
        for (const s of (Array.isArray(act.strokes) ? act.strokes : [])) {
          const sf = s.startFrame ?? 0, ef = s.endFrame ?? sf;
          if (f < sf || f > ef) continue;
          const baseOpts = { frame: f, mode, pointerType: s.pointerType || ptrType, pointerId: s.pointerId ?? ptrId, stroke: s };
          if (f === sf) {
            drv.pointerDown?.(target, s.from[0], s.from[1], baseOpts);
            activePointers.push({ target, x: s.from[0], y: s.from[1], opts: baseOpts });
            applied.push({ kind: 'pointerDown', target, x: s.from[0], y: s.from[1], frame: f });
            if (ef === sf) {
              drv.pointerMove?.(target, s.to[0], s.to[1], { ...baseOpts, u: 1 });
              if (s.lift !== false && drv.pointerUp) { drv.pointerUp(target, s.to[0], s.to[1], baseOpts); dropPointer(target, baseOpts.pointerId); }
            }
          } else {
            const uRaw = (f - sf) / Math.max(1, ef - sf), u = s.ease === 'smooth' ? uRaw * uRaw * (3 - 2 * uRaw) : uRaw;
            const x = s.from[0] + (s.to[0] - s.from[0]) * u;
            const y = s.from[1] + (s.to[1] - s.from[1]) * u - (s.arc ? Math.sin(Math.PI * uRaw) * s.arc : 0);
            drv.pointerMove?.(target, x, y, { ...baseOpts, u });
            for (const p of activePointers) if (p.opts.pointerId === baseOpts.pointerId && p.target === target) { p.x = x; p.y = y; }
            applied.push({ kind: 'pointerMove', target, x, y, u, frame: f });
            if (f === ef && s.lift !== false) {
              drv.pointerUp?.(target, x, y, baseOpts);
              dropPointer(target, baseOpts.pointerId);
              applied.push({ kind: 'pointerUp', target, x, y, frame: f });
            }
          }
        }
      } else if (act.kind === 'event' && f === act.frame) {
        drv.onEvent?.(act, f);
        applied.push({ kind: 'event', type: act.type, frame: f });
      }
    }
    for (const ev of events) {
      if (ev && ev.frame === f) {
        if (ev.type === 'click' && drv.click) drv.click(ev.selector, { frame: f, event: ev });
        else drv.onEvent?.(ev, f);
        applied.push({ kind: 'event', type: ev.type, frame: f });
      }
    }
    return applied;
  }

  function step(explicitFrame) {
    const f = explicitFrame != null ? Math.floor(explicitFrame) : curFrame;
    if (f < 0 || f >= totalFrames) return { frame: f, done: f >= totalFrames, applied: [] };
    const applied = applyFrame(f);
    curFrame = f + 1;
    const isDone = curFrame >= totalFrames;
    if (isDone && drv.onDone) drv.onDone({ trace, frames: totalFrames });
    return { frame: f, done: isDone, applied };
  }

  function stop() {
    running = false;
    if (rafHandle) {
      const cancelFn = drv.cancelFrame || (typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame : null);
      if (cancelFn) try { cancelFn(rafHandle); } catch { /* ignore */ }
      rafHandle = 0;
    }
    if (activePointers.length) {
      const list = activePointers;
      activePointers = [];
      for (const p of list) drv.pointerUp?.(p.target, p.x, p.y, p.opts);
    }
  }

  function start(requestFn = null) {
    const req = requestFn || drv.requestFrame || (typeof requestAnimationFrame === 'function' ? requestAnimationFrame : null);
    if (typeof req !== 'function') throw new Error('playTrace.start: no requestAnimationFrame/requestFn available; use step() in Node');
    stop();
    curFrame = 0; running = true;
    const pump = () => {
      rafHandle = 0;
      if (!running) return;
      const res = step();
      if (!res.done && running) rafHandle = req(pump);
      else running = false;
    };
    rafHandle = req(pump);
    return player;
  }

  const player = { trace, totalFrames, frame: () => curFrame, done: () => curFrame >= totalFrames, running: () => running, step, start, stop, reset() { stop(); curFrame = 0; } };
  return player;
}

export const perf = createPerf();
