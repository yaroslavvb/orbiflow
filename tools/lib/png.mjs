// png.mjs: a picture written as a PNG and read back, with node's zlib and nothing else. Pure: it returns the file's bytes,
// or the picture's (decodePng; comparePngBuffers lays two side by side).
import crypto from 'node:crypto';
import zlib from 'node:zlib';

const CRC = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4), sum = Buffer.alloc(4), body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  len.writeUInt32BE(data.length);
  sum.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, sum]);
}

/** The bytes of a PNG of `w` by `h` pixels, eight bits a sample, row by row: grey (one byte a pixel) or RGBA (four). */
function encoded(bytes, w, h, channels) {
  const side = w * channels, raw = Buffer.alloc((side + 1) * h);   // each row after a byte that names its filter: 0, none
  for (let y = 0; y < h; y++) raw.set(bytes.subarray(y * side, (y + 1) * side), y * (side + 1) + 1);
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head[8] = 8;   // bits a sample
  head[9] = channels === 4 ? 6 : 0;   // colour type
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** The bytes of an 8-bit grey PNG of `w` by `h` pixels: `bytes` holds one byte a pixel, row by row. */
export function encodeGreyPng(bytes, w, h) {
  if (bytes.length !== w * h) throw new Error(`encodeGreyPng: ${bytes.length} bytes for ${w} x ${h} pixels`);
  return encoded(bytes, w, h, 1);
}

/** … and of a picture in colour: four bytes a pixel, RGBA. */
export function encodeRgbaPng(bytes, w, h) {
  if (bytes.length !== 4 * w * h) throw new Error(`encodeRgbaPng: ${bytes.length} bytes for ${w} x ${h} pixels`);
  return encoded(bytes, w, h, 4);
}

// ---- Pure-Node PNG decoder & pixel comparator (zero external deps, 8-bit RGB/RGBA/Grayscale) ----

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/** Decode a standard 8-bit PNG buffer into { width, height, rgba: Uint8Array }. */
export function decodePng(buf) {
  const data = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (data.length < 33 || sig.some((b, i) => data[i] !== b)) {
    throw new Error('decodePng: invalid PNG signature');
  }
  let width = 0, height = 0, bitDepth = 0, colorType = 0, interlace = 0;
  const idats = [];
  let off = 8;
  while (off + 8 <= data.length) {
    const len = data.readUInt32BE(off);
    const type = data.toString('ascii', off + 4, off + 8);
    const chunkStart = off + 8;
    const chunkEnd = chunkStart + len;
    if (chunkEnd + 4 > data.length) break;
    if (type === 'IHDR') {
      width = data.readUInt32BE(chunkStart);
      height = data.readUInt32BE(chunkStart + 4);
      bitDepth = data[chunkStart + 8];
      colorType = data[chunkStart + 9];
      interlace = data[chunkStart + 12];
    } else if (type === 'IDAT') {
      idats.push(data.subarray(chunkStart, chunkEnd));
    } else if (type === 'IEND') {
      break;
    }
    off = chunkEnd + 4;
  }
  if (!width || !height) throw new Error('decodePng: missing IHDR');
  if (bitDepth !== 8) throw new Error(`decodePng: unsupported bit depth ${bitDepth}`);
  if (interlace !== 0) throw new Error('decodePng: interlaced PNG not supported');

  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : colorType === 0 ? 1 : 0;
  if (!channels) throw new Error(`decodePng: unsupported colorType ${colorType}`);

  const raw = zlib.inflateSync(Buffer.concat(idats));
  const stride = width * channels;
  const expected = height * (stride + 1);
  if (raw.length < expected) {
    throw new Error(`decodePng: truncated IDAT (${raw.length} < ${expected})`);
  }

  const recon = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], src = y * (stride + 1) + 1, row = y * stride, up = row - stride;
    if (filter > 4) throw new Error(`decodePng: unknown filter ${filter}`);
    // (a loop for each: which filter a row has was asked at every byte, and that was half of a picture's time)
    if (filter === 0 || (filter === 2 && !y)) recon.set(raw.subarray(src, src + stride), row);
    else if (filter === 1) {
      for (let x = 0; x < channels; x++) recon[row + x] = raw[src + x];
      for (let x = channels; x < stride; x++) recon[row + x] = raw[src + x] + recon[row + x - channels];
    } else if (filter === 2) for (let x = 0; x < stride; x++) recon[row + x] = raw[src + x] + recon[up + x];
    else {
      for (let x = 0; x < stride; x++) {
        const a = x >= channels ? recon[row + x - channels] : 0, b = y > 0 ? recon[up + x] : 0;
        recon[row + x] = raw[src + x] + (filter === 3 ? (a + b) >> 1 : paethPredictor(a, b, x >= channels && y > 0 ? recon[up + x - channels] : 0));
      }
    }
  }

  if (channels === 4) return { width, height, rgba: recon };
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0, p = 0; i < width * height; i++, p += channels) {
    const o = i * 4;
    if (channels === 3) {
      rgba[o] = recon[p];
      rgba[o + 1] = recon[p + 1];
      rgba[o + 2] = recon[p + 2];
      rgba[o + 3] = 255;
    } else if (channels === 2) {
      rgba[o] = rgba[o + 1] = rgba[o + 2] = recon[p];
      rgba[o + 3] = recon[p + 1];
    } else {
      rgba[o] = rgba[o + 1] = rgba[o + 2] = recon[p];
      rgba[o + 3] = 255;
    }
  }
  return { width, height, rgba };
}

function sha256Hex(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

/** Compare two PNG buffers pixel-by-pixel. */
export function comparePngBuffers(savedBuf, actualBuf, { tolerance = 0 } = {}) {
  const exactBytes = Buffer.compare(savedBuf, actualBuf) === 0;
  const a = decodePng(savedBuf);
  const b = decodePng(actualBuf);
  const sha256Saved = sha256Hex(a.rgba);
  const sha256Actual = sha256Hex(b.rgba);
  if (a.width !== b.width || a.height !== b.height) {
    return {
      ok: false,
      reason: `dimension mismatch: saved ${a.width}x${a.height} vs actual ${b.width}x${b.height}`,
      exactBytes: false,
      exactPixels: false,
      width: b.width,
      height: b.height,
      savedWidth: a.width,
      savedHeight: a.height,
      totalPixels: b.width * b.height,
      diffPixels: b.width * b.height,
      diffPct: 100,
      maxChannelDiff: 255,
      meanAbsDiff: 255,
      sha256Saved,
      sha256Actual,
    };
  }
  const totalPixels = a.width * a.height;
  let maxChannelDiff = 0;
  let absSum = 0;
  let diffPixels = 0;
  let exactDiffPixels = 0;
  const ra = a.rgba;
  const rb = b.rgba;
  for (let i = 0; i < ra.length; i += 4) {
    const d0 = Math.abs(ra[i] - rb[i]);
    const d1 = Math.abs(ra[i + 1] - rb[i + 1]);
    const d2 = Math.abs(ra[i + 2] - rb[i + 2]);
    const d3 = Math.abs(ra[i + 3] - rb[i + 3]);
    const m = Math.max(d0, d1, d2, d3);
    if (m > maxChannelDiff) maxChannelDiff = m;
    if (m > 0) exactDiffPixels++;
    if (m > tolerance) diffPixels++;
    absSum += d0 + d1 + d2 + d3;
  }
  const exactPixels = exactDiffPixels === 0;
  const ok = maxChannelDiff <= tolerance;
  return {
    ok,
    reason: ok ? '' : `maxChannelDiff ${maxChannelDiff} > tolerance ${tolerance} (${diffPixels} px differ)`,
    exactBytes,
    exactPixels,
    width: b.width,
    height: b.height,
    totalPixels,
    diffPixels,
    exactDiffPixels,
    diffPct: totalPixels > 0 ? (100 * diffPixels) / totalPixels : 0,
    maxChannelDiff,
    meanAbsDiff: ra.length > 0 ? absSum / ra.length : 0,
    sha256Saved,
    sha256Actual,
  };
}
