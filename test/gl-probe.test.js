// gl-probe.test.js — the meters' small copy of a picture: the page never waits for the card to make it (src/gl-probe.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createGlProbe } from '../src/gl-probe.js';

/** A card that takes a frame or more over its work, and writes down what it was asked. */
function card() {
  const did = [], fences = [];
  let n = 0;
  const gl = {
    TEXTURE_2D: 1, RGBA8: 2, RGBA: 3, UNSIGNED_BYTE: 4, LINEAR: 5, TEXTURE_MIN_FILTER: 6, FRAMEBUFFER: 7, READ_FRAMEBUFFER: 8, DRAW_FRAMEBUFFER: 9, COLOR_ATTACHMENT0: 10,
    FRAMEBUFFER_COMPLETE: 11, PIXEL_PACK_BUFFER: 12, STREAM_READ: 13, COLOR_BUFFER_BIT: 14, SYNC_GPU_COMMANDS_COMPLETE: 15, TIMEOUT_EXPIRED: 16, ALREADY_SIGNALED: 17, CONDITION_SATISFIED: 18,
    createTexture: () => ({ t: ++n }), createFramebuffer: () => ({ f: ++n }), createBuffer: () => ({ b: ++n }), deleteTexture: () => did.push('drop'), deleteFramebuffer() {}, deleteSync() {},
    bindTexture() {}, texParameteri() {}, bindFramebuffer() {}, framebufferTexture2D() {}, bindBuffer() {}, bufferData() {}, checkFramebufferStatus: () => 11,
    texImage2D: (...a) => did.push(`make ${a[3]}x${a[4]}`),
    blitFramebuffer: (...a) => did.push(`blit ${a[2]}x${a[3]} to ${a[6]}x${a[7]}`),
    readPixels: (...a) => did.push(typeof a[6] === 'number' ? 'read into a buffer' : 'read and wait'),
    finish: () => did.push('wait'),
    fenceSync: () => { const f = { come: false }; fences.push(f); return f; },
    clientWaitSync: (f, flags, ns) => { if (ns > 0) did.push('wait'); return f.come ? 17 : 16; },
    getBufferSubData: (t, o, buf) => { did.push('fetch'); buf.fill(fences.length); },
  };
  return { gl, did, fences };
}

test('the copy goes down by halves and is fetched when it has come; nothing waits', () => {
  const { gl, did, fences } = card(), probe = createGlProbe(gl);
  assert.equal(probe.take(3250, 2066, 'a'), true);
  assert.deepEqual(did.filter((d) => /^blit/.test(d)), ['blit 3250x2066 to 1625x1033', 'blit 1625x1033 to 813x517', 'blit 813x517 to 407x259', 'blit 407x259 to 204x130', 'blit 204x130 to 102x65', 'blit 102x65 to 51x33', 'blit 51x33 to 32x32']);
  assert.ok(!did.some((d) => /wait/.test(d)));
  assert.equal(probe.pending(), true);
  assert.deepEqual(probe.poll(), [], 'the card is at it still');
  assert.ok(!did.includes('fetch'));
  fences[0].come = true;
  const got = probe.poll();
  assert.equal(got.length, 1);
  assert.deepEqual([got[0].meta, got[0].w, got[0].h, got[0].buf.length], ['a', 32, 32, 4096]);
  assert.equal(probe.pending(), false);
  assert.ok(!did.some((d) => /wait/.test(d)));
});

test('two may be on their way, the older comes first, and a third is refused until one has come', () => {
  const { gl, fences } = card(), probe = createGlProbe(gl);
  assert.ok(probe.take(800, 600, 1) && probe.take(800, 600, 2));
  assert.equal(probe.take(800, 600, 3), false);
  fences[0].come = fences[1].come = true;
  assert.deepEqual(probe.poll().map((r) => r.meta), [1, 2]);
  assert.equal(probe.take(800, 600, 3), true);
});

test('the pictures on the way down are kept for a size and made anew for another', () => {
  const { gl, did } = card(), probe = createGlProbe(gl);
  probe.take(800, 600);
  const made = did.filter((d) => /^make/.test(d)).length;
  probe.take(800, 600);
  assert.equal(did.filter((d) => /^make/.test(d)).length, made);
  probe.poll();
  assert.ok(!did.includes('drop'));
  const other = card(), p2 = createGlProbe(other.gl);
  p2.take(800, 600); p2.take(400, 300);
  assert.equal(other.did.filter((d) => d === 'drop').length, made, 'and the old ones are given back');
});

test('a card without the means, or a canvas smaller than the copy, gives none', () => {
  assert.equal(createGlProbe(null).take(800, 600), false);
  assert.deepEqual(createGlProbe(null).poll(), []);
  const { gl } = card();
  assert.equal(createGlProbe(gl).take(20, 600), false);
  delete gl.fenceSync;
  assert.equal(createGlProbe(gl).take(800, 600), false);
});

test('the Ripples hand the meter their own copy', () => {
  const page = fs.readFileSync(new URL('../src/page-fidelity.js', import.meta.url), 'utf8'), at = page.indexOf('function captureWavesProbe');
  const body = page.slice(at, page.indexOf('function sampleWavesFidelity'));
  assert.ok(at > 0 && body.indexOf('own.take(') > 0 && body.indexOf('own.take(') < body.indexOf('getImageData'), 'the card\'s copy is asked for before the one through a canvas, which stays for a page without it');
});
