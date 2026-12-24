// The renderer uses a WebGL2 canvas without preserveDrawingBuffer. Queue
// a few small reads immediately after drawing, and inspect their bytes
// only when the fence signals. Never retain coordinates or raw pixels.
const MAX_SITES = 8;
const CONTRAST = 18;

// Test for ink against both paper colors at an interior seam, or the
// inside of the sheet at a free edge. Use the strongest center tap to
// tolerate antialiasing and subpixel offset from the projected path.
export function seamContrast(bytes, side, patches) {
  let weak = 0, sampled = 0;
  const radius = side >> 1;
  for (let i = 0; i < patches.length; i++) {
    const { x, y, dx, dy } = patches[i];
    const offset = t => 4 * ((i * side + radius + Math.round(y + dy * t)) * side +
      radius + Math.round(x + dx * t));
    const left = offset(-3), right = offset(3);
    // A single domain can have transparent canvas outside EVERY seam.
    // At a silhouette compare opaque ink to opaque paper only. The
    // change in coverage at the sheet boundary is no evidence of ink.
    const aLeft = bytes[left + 3], aRight = bytes[right + 3];
    // (the lines alone, as at the end of the way, where the Pattern stands under them on a canvas of its own: all that can be asked is how much ink there is)
    if (aLeft < 32 && aRight < 32) {
      const ink = Math.max(...[-0.5, 0, 0.5].map((t) => bytes[offset(t) + 3]));
      if (ink >= 8) { sampled++; if (ink < 64) weak++; }
      continue;
    }
    const edge = Math.min(aLeft, aRight) < 128;
    const paper = aLeft > aRight ? left : right;
    if (edge && bytes[paper + 3] < 250) continue;
    let peak = -1;
    for (const t of [-0.5, 0, 0.5]) {
      const center = offset(t);
      if (edge) {
        if (bytes[center + 3] < 250) continue;
        for (let k = 0; k < 3; k++) peak = Math.max(peak, Math.abs(bytes[center + k] - bytes[paper + k]));
        continue;
      }
      if (bytes[center + 3] < 32) continue;
      // Premultiplied components, including alpha. A stroke on a
      // translucent sheet may change coverage alone.
      for (let k = 0; k < 4; k++) {
        const a = bytes[center + k] - bytes[left + k], b = bytes[center + k] - bytes[right + k];
        peak = Math.max(peak, a * b > 0 ? Math.min(Math.abs(a), Math.abs(b)) : 0);
      }
    }
    if (peak < 0) continue;
    sampled++;
    if (peak < CONTRAST) weak++;
  }
  return { sampled, weak };
}

// render3d owns this context. It uses the default read framebuffer,
// default pack alignment and no pack buffer. Leave it that way.
export function readSeamSites(gl, width, height, sites, receive) {
  if (!gl?.fenceSync || !sites.length || gl.isContextLost()) return null;
  const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
  const sx = W / width, sy = H / height;
  if (!(sx >= 0.5 && sy >= 0.5 && sx <= 5 && sy <= 5)) return null;
  const half = Math.ceil(3 * Math.max(sx, sy)) + 1, side = 2 * half + 1, stride = 4 * side * side;
  const patches = [];
  for (const { x, y, nx, ny } of sites) {
    const u = x * sx, v = H - y * sy, ix = Math.floor(u), iy = Math.floor(v);
    if (!(ix >= half && ix < W - half && iy >= half && iy < H - half &&
        Math.abs(nx) <= 1.00001 && Math.abs(ny) <= 1.00001)) continue;
    patches.push({ ix, iy, x: u - ix - 0.5, y: v - iy - 0.5, dx: nx * sx, dy: -ny * sy });
    if (patches.length === MAX_SITES) break;
  }
  if (!patches.length) return null;
  const pbo = gl.createBuffer(), target = gl.PIXEL_PACK_BUFFER;
  if (!pbo) return null;
  let fence, raf, done = false, polls = 0;
  function cancel() {
    if (done) return;
    done = true;
    if (raf != null) cancelAnimationFrame(raf);
    if (fence) gl.deleteSync(fence);
    gl.deleteBuffer(pbo);
  }
  function poll() {
    raf = null;
    if (done || gl.isContextLost() || ++polls > 12) return cancel();
    const status = gl.clientWaitSync(fence, 0, 0);
    if (status === gl.TIMEOUT_EXPIRED) { raf = requestAnimationFrame(poll); return; }
    if (status !== gl.CONDITION_SATISFIED && status !== gl.ALREADY_SIGNALED) return cancel();
    const bytes = new Uint8Array(patches.length * stride);
    gl.bindBuffer(target, pbo);
    try { gl.getBufferSubData(target, 0, bytes); }
    finally { gl.bindBuffer(target, null); cancel(); }
    receive(seamContrast(bytes, side, patches));
  }
  gl.bindBuffer(target, pbo);
  try {
    gl.bufferData(target, patches.length * stride, gl.STREAM_READ);
    for (let i = 0; i < patches.length; i++) {
      const p = patches[i];
      gl.readPixels(p.ix - half, p.iy - half, side, side, gl.RGBA, gl.UNSIGNED_BYTE, i * stride);
    }
    fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  } finally {
    gl.bindBuffer(target, null);
    if (!fence) cancel();
  }
  if (!fence) return null;
  raf = requestAnimationFrame(poll);
  return cancel;
}
