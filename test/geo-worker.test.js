import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

import { rims, OVERLAP } from '../src/collars-h.js';
import { makeModel, parseSignature, decode, setLen, featuresOf } from '../src/model.js';
import { scene, ribOf } from '../src/pattern.js';
import { apply, dist, mdot, tx } from '../src/hyp.js';
import { flag, setFlags, resetFlags, flagDefs } from '../src/flags.js';
import { computeGeoTask } from '../src/geo-worker.js';
import { GEO_WORKER_SOURCE } from '../src/geo-worker-data.js';
import {
  createGeoWorkerClient,
  computeSyncFast,
  serializeModel,
} from '../src/geo-worker-client.js';

function laid(m, key, rim, sc) {
  const near = (list, ok) => {
    let b = null;
    for (const r of list) if (ok(r) && (!b || r.p[2] < b.p[2])) b = r;
    return b;
  };
  let T = null;
  if (key[0] === 'f') T = near(sc.cones, (c) => 'f' + c.f === key).T;
  else if (/[-+]$/.test(key)) T = near(sc.rows, (r) => 'c' + r.c + (r.s ? '+' : '-') === key).F;
  else {
    T = near(
      sc.edges,
      (r) => 'c' + r.c === key
        && r.F[0] * (r.F[4] * r.F[8] - r.F[5] * r.F[7])
          - r.F[1] * (r.F[3] * r.F[8] - r.F[5] * r.F[6])
          + r.F[2] * (r.F[3] * r.F[7] - r.F[4] * r.F[6]) > 0,
    ).F;
  }
  const out = rim.pts.map((q) => apply(T, q));
  out.at = [T[2], T[5], T[8]];
  return out;
}

function makeFakeWorkerHarness({ deferReply = true } = {}) {
  const queue = [];
  const messagesToWorker = [];
  let terminated = false;

  const ctx = {
    self: null,
    postMessage: (data) => {
      const copy = structuredClone(data);
      const send = () => {
        if (!terminated && worker.onmessage) worker.onmessage({ data: copy });
      };
      if (deferReply) queue.push(send);
      else queueMicrotask(send);
    },
    performance,
    Math,
    Number,
    Array,
    Float64Array,
    Int32Array,
    Uint8Array,
    Uint16Array,
    Uint32Array,
    Set,
    Map,
    Object,
    String,
    Boolean,
    Error,
    URLSearchParams,
  };
  ctx.self = ctx;
  vm.runInNewContext(GEO_WORKER_SOURCE, ctx);

  const worker = {
    onmessage: null,
    onerror: null,
    postMessage(msg) {
      if (terminated) throw new Error('worker terminated');
      const copy = structuredClone(msg);
      messagesToWorker.push(copy);
      if (deferReply) {
        queue.push(() => {
          if (!terminated && ctx.onmessage) ctx.onmessage({ data: copy });
        });
      } else {
        queueMicrotask(() => {
          if (!terminated && ctx.onmessage) ctx.onmessage({ data: copy });
        });
      }
    },
    terminate() {
      terminated = true;
    },
  };

  return {
    worker,
    messagesToWorker,
    get terminated() { return terminated; },
    flushOne() {
      const fn = queue.shift();
      if (!fn) return false;
      fn();
      return true;
    },
    flushAll() {
      let count = 0;
      while (queue.length) {
        queue.shift()();
        count++;
      }
      return count;
    },
    triggerError(message = 'boom') {
      if (worker.onerror) worker.onerror(new Error(message));
    },
  };
}

// ---- Task 1: Fast rims mode in collars-h.js

test('rims({ fast: true }) preserves valid hyperboloid geometry, Voronoi separation, and ribOf parity', () => {
  const models = [
    decode('k=3333&p=01a.a23&c=1.0_0_1'),
    decode('k=oooo&p=aAe.bBf.cCg.dDh.efi.igh&c=0.8_0_1_o0/2_0_2_o1/2_0_3_o2/2_0_4_o3/3.6_0_0/3.6_0_0/3.6_0_0/3.6_0_0/3.6_0_0'),
    makeModel(parseSignature('23i')),
    makeModel(parseSignature('333*')),
    makeModel(parseSignature('o*')),
    makeModel(parseSignature('22*i')),
    makeModel(parseSignature('22f')),
  ];
  setLen(models[0], 1, 0.62, false);
  setLen(models[1], 1, 0.62, false);

  for (const m of models) {
    const exact = rims(m, {}, OVERLAP, { fast: false });
    const fast = rims(m, {}, OVERLAP, { fast: true });
    const fast3 = rims(m, {}, { fast: true });
    const fast2 = rims(m, { fast: true });

    const F = featuresOf(m);
    for (const x of F) {
      const re = exact[x.key];
      const rf = fast[x.key];
      assert.ok(re && rf, `${x.key} exists in both exact and fast`);
      assert.ok(rf.pts.length >= 20, `${x.key} fast points >= 20 (got ${rf.pts.length})`);
      assert.equal(rf.open, re.open, `${x.key} open matches`);
      if (rf.open) {
        assert.ok(Math.abs(rf.h - re.h * (re.pts.length - 1) / (rf.pts.length - 1)) < 1e-9, `${x.key} step h scales cleanly`);
        if (!rf.cusp && x.cut !== undefined) {
          const len = m.st.cuts[x.cut].len;
          const a = rf.pts[0];
          const b = rf.pts[rf.pts.length - 1];
          assert.ok(dist(apply(tx(len), a), b) < 1e-8, `${x.key} fast rim closes one turn of length ${len}`);
        }
      } else {
        assert.equal(rf.i0, re.i0, `${x.key} i0 matches`);
      }
      assert.ok(
        rf.pts.every((q) => q.every(Number.isFinite) && Math.abs(q[0] * q[0] + q[1] * q[1] - q[2] * q[2] + 1) < 1e-6 * q[2] * q[2]),
        `${x.key} fast points lie on hyperboloid`,
      );
      // Ribbon width parity: room-based ribOf matches within tight tolerance (< 0.005)
      assert.ok(Math.abs(ribOf(rf.room) - ribOf(re.room)) < 0.005, `${x.key} ribOf parity`);
      assert.equal(fast3[x.key].pts.length, rf.pts.length, '3-arg rims(m, starts, { fast: true }) works');
      assert.equal(fast2[x.key].pts.length, rf.pts.length, '2-arg rims(m, { fast: true }) works');
    }
  }

  // Voronoi invariant on fast mode with overlap = 1
  for (const sig of ['oo2', 'o33', '333*']) {
    const m = makeModel(parseSignature(sig));
    const got = rims(m, {}, 1, { fast: true });
    const sc = scene(m, 7.2);
    const F = featuresOf(m);
    const lines = sc.lines.filter((l) => {
      if (l.loop) return false; // A handle's translation axis has no cut or Voronoi cell.
      const cut = m.st.cuts[l.c];
      return cut.o !== undefined || cut.mir !== undefined || cut.crown !== undefined;
    });
    for (const x of F) {
      const line = laid(m, x.key, got[x.key], sc);
      let own;
      if (x.kind === 'cone') {
        let b = null;
        for (const c of sc.cones) if (c.f === x.end.f && (!b || c.p[2] < b.p[2])) b = c;
        own = (y) => dist(y, b.p);
      } else {
        const b = lines.find((l) => String(l.c) === String(x.cut) && Math.abs(mdot(line.at, l.n)) < 1e-6 * line.at[2]);
        assert.ok(b);
        own = (y) => Math.abs(Math.asinh(mdot(y, b.n)));
      }
      for (let i = 0; i < line.length; i += 2) {
        const y = line[i];
        const d0 = own(y);
        if (!(d0 > 0.2)) continue;
        let other = Infinity;
        for (const c of sc.cones) { const d = dist(c.p, y); if (x.kind === 'cone' && Math.abs(d - d0) < 1e-9) continue; other = Math.min(other, d); }
        for (const l of lines) { const d = Math.abs(Math.asinh(mdot(y, l.n))); if (x.kind !== 'cone' && Math.abs(d - d0) < 1e-9) continue; other = Math.min(other, d); }
        assert.ok(other > 0.8 * d0, `${sig} fast ${x.name}: at ${d0.toFixed(2)} next feature is ${other.toFixed(2)}`);
      }
    }
  }
});

// ---- Task 2: Worker computation, inline-Blob bundle, and coalescing client

test('geo-worker.js & GEO_WORKER_SOURCE: computes exact rims from stripped model with zero forbidden HTML/URLs', () => {
  assert.ok(typeof GEO_WORKER_SOURCE === 'string' && GEO_WORKER_SOURCE.length > 10000);
  assert.equal(/<\/script/i.test(GEO_WORKER_SOURCE), false);
  assert.equal(/<!--/.test(GEO_WORKER_SOURCE), false);
  assert.equal(/\bhttps?:\/\//i.test(GEO_WORKER_SOURCE), false);

  for (const h of [
    'k=3333&p=01a.a23&c=0.62_0_1',
    'k=oooo&p=aAe.bBf.cCg.dDh.efi.igh&c=0.62_0_1_o0/2_0_2_o1/2_0_3_o2/2_0_4_o3/3.6_0_0/3.6_0_0/3.6_0_0/3.6_0_0/3.6_0_0',
    'k=2222',
    'k=*432',
  ]) {
    const m = decode(h);
    const res = computeGeoTask({
      id: 7,
      seq: 3,
      key: h,
      m: serializeModel(m),
      wantRims: m.kind === 'H',
    });
    assert.equal(res.ok, true);
    assert.equal(res.id, 7);
    assert.equal(res.seq, 3);
    assert.equal(res.key, h);

    if (m.kind === 'H') {
      const directRims = rims(m);
      assert.deepEqual(Object.keys(res.rims), Object.keys(directRims));
      for (const k of Object.keys(directRims)) {
        assert.equal(res.rims[k].pts.length, directRims[k].pts.length);
        assert.ok(Math.abs(res.rims[k].reach - directRims[k].reach) < 1e-12);
      }
    } else {
      assert.equal(res.rims, null);
    }
  }
});

test('geo-worker-client.js: registers slider.worker flag and falls back cleanly to sync { fast: true } when unavailable or disabled', async () => {
  resetFlags();
  assert.equal(flag('slider.worker'), true);
  assert.ok(flagDefs()['slider.worker']);

  const m = decode('k=3333&p=01a.a23&c=0.62_0_1');

  // 1. Plain Node (no global Worker/Blob) -> automatic sync { fast: true } fallback
  const nodeClient = createGeoWorkerClient();
  assert.equal(nodeClient.isSupported(), false);
  const sub = nodeClient.submit({ key: '3333|0.62', m, wantRims: true });
  assert.equal(sub.mode, 'sync');
  assert.equal(sub.result.ok, true);
  assert.equal(sub.result.fallback, true);
  assert.equal(sub.result.fast, true);
  assert.equal(sub.result.rims.f0.pts.length, 24);

  const promRes = await nodeClient.request({ key: '3333|0.62', m, wantRims: true });
  assert.equal(promRes.ok, true);
  assert.equal(promRes.fallback, true);
  assert.equal(promRes.fast, true);

  // 2. CSP / Worker constructor failure -> marks dead and falls back cleanly without throwing
  const cspClient = createGeoWorkerClient({
    workerFactory: () => {
      throw new Error('CSP blocked blob worker');
    },
  });
  assert.equal(cspClient.warmUp(), false);
  assert.equal(cspClient.stats().dead, true);
  const cspRes = await cspClient.request({ key: '3333', m, wantRims: true });
  assert.equal(cspRes.ok, true);
  assert.equal(cspRes.fallback, true);

  // 3. Live flag toggle slider.worker=false disables worker even when factory is present
  const h = makeFakeWorkerHarness();
  const flagClient = createGeoWorkerClient({ workerFactory: () => ({ worker: h.worker }) });
  setFlags({ 'slider.worker': false });
  assert.equal(flagClient.isEnabled(), false);
  assert.equal(flagClient.warmUp(), false);
  const flagSub = flagClient.submit({ key: '3333', m, wantRims: true });
  assert.equal(flagSub.mode, 'sync');
  assert.equal(flagSub.result.fallback, true);
  assert.equal(h.messagesToWorker.length, 0);

  resetFlags();
  nodeClient.dispose();
  cspClient.dispose();
  flagClient.dispose();
});

test('geo-worker-client.js: warmup fallback + latest-wins coalescing drops intermediate seqs and rejects stale results', async () => {
  resetFlags();
  const h = makeFakeWorkerHarness({ deferReply: true });
  const received = [];
  const client = createGeoWorkerClient({
    workerFactory: () => ({ worker: h.worker }),
    onResult: (res) => received.push(res),
  });

  const m = decode('k=3333&p=01a.a23&c=0.62_0_1');

  // 1. Before warmup pong completes, submit() gives immediate sync { fast: true } preview AND queues exact worker job
  assert.equal(client.warmUp(), true);
  assert.equal(client.isReady(), false);
  const pre = client.submit({ key: 'seq1', m, wantRims: true });
  assert.equal(pre.mode, 'warmup-fallback');
  assert.equal(pre.result.fallback, true);
  assert.equal(pre.result.fast, true);
  assert.equal(pre.result.rims.f0.pts.length, 24);

  // Flush ping -> worker receives ping and posts pong
  h.flushOne(); // deliver ping to worker
  h.flushOne(); // deliver seq1 to worker (queued behind ping)
  h.flushOne(); // deliver pong to client
  assert.equal(client.isReady(), true);

  // Flush seq1 exact compute reply
  h.flushOne(); // deliver seq1 result to client
  const preExact = await pre.promise;
  assert.equal(preExact.ok, true);
  assert.equal(preExact.fallback, false);
  assert.equal(preExact.rims.f0.pts.length, 72);
  assert.equal(received.length, 1);
  assert.equal(received[0].seq, 1);

  // 2. Rapid slider scrub: submit seq 2..6 while seq 2 is inFlight
  setLen(m, 1, 0.70, false);
  const s2 = client.submit({ key: 'seq2', m, wantRims: true });
  assert.equal(s2.mode, 'worker');
  assert.equal(s2.queued, false);

  const p3 = client.submit({ key: 'seq3', m, wantRims: true }).promise;
  const p4 = client.submit({ key: 'seq4', m, wantRims: true }).promise;
  const p5 = client.submit({ key: 'seq5', m, wantRims: true }).promise;
  setLen(m, 1, 0.85, false);
  const s6 = client.submit({ key: 'seq6', m, wantRims: true });
  assert.equal(s6.queued, true);

  const [r3, r4, r5] = await Promise.all([p3, p4, p5]);
  assert.equal(r3.dropped, true);
  assert.equal(r3.supersededBy, 4);
  assert.equal(r4.dropped, true);
  assert.equal(r4.supersededBy, 5);
  assert.equal(r5.dropped, true);
  assert.equal(r5.supersededBy, 6);

  // Worker completes seq 2 (stale relative to seq 6) -> resolves s2.promise with stale: true, does NOT call onResult!
  h.flushOne(); // deliver seq 2 to worker
  h.flushOne(); // deliver seq 2 reply to client -> automatically dispatches seq 6!
  const r2 = await s2.promise;
  assert.equal(r2.stale, true);
  assert.equal(received.length, 1, 'stale intermediate seq 2 must not fire onResult');

  // Worker completes seq 6 (latest!) -> delivers exact seq 6 to onResult
  h.flushOne(); // deliver seq 6 to worker
  h.flushOne(); // deliver seq 6 reply to client
  const r6 = await s6.promise;
  assert.equal(r6.stale, false);
  assert.equal(r6.rims.f0.pts.length, 72);
  assert.equal(received.length, 2);
  assert.equal(received[1].seq, 6);
  assert.equal(received[1].key, 'seq6');

  const st = client.stats();
  assert.equal(st.dropped, 3);
  assert.equal(st.completed, 3);
  assert.equal(st.lastAppliedSeq, 6);

  // 3. Runtime worker error triggers clean sync fallback for in-flight & pending requests
  const e1 = client.request({ key: 'err1', m, wantRims: true });
  const e2 = client.request({ key: 'err2', m, wantRims: true });
  h.triggerError('oom');
  const [re1, re2] = await Promise.all([e1, e2]);
  assert.equal(re1.ok, true);
  assert.equal(re1.fallback, true);
  assert.equal(re2.ok, true);
  assert.equal(re2.fallback, true);
  assert.equal(client.stats().dead, true);

  client.dispose();
  assert.equal(h.terminated, true);
});
