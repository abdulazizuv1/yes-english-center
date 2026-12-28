/**
 * Reads the glass models made in Blender (docs/blender, assets/glass/*.glass).
 *
 * A file is a gzipped header plus number streams stored as differences and
 * split into byte planes, which is why it is so small. Everything is put back
 * into one vertex buffer and one triangle buffer per file.
 *
 * @module stage/kit
 */

const text = new TextDecoder();

async function unzip(buffer) {
  const head = new Uint8Array(buffer, 0, 2);
  if (head[0] !== 0x1f || head[1] !== 0x8b) return buffer;      // the server already unpacked it
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

/** int16 differences, low bytes first, then high bytes. */
function int16s(bytes, at, n, out, offset = 0, stride = 1) {
  let a = 0;
  for (let i = 0, o = offset; i < n; i++, o += stride) {
    const z = bytes[at + i] | (bytes[at + n + i] << 8);
    a = (a + ((z >>> 1) ^ -(z & 1))) << 16 >> 16;
    out[o] = a;
  }
  return at + n * 2;
}

function int8s(bytes, at, n, out, offset, stride) {
  let a = 0;
  for (let i = 0, o = offset; i < n; i++, o += stride) {
    a = (a + bytes[at + i]) & 255;
    out[o] = a;
  }
  return at + n;
}

/**
 * @param {string} url
 * @returns {Promise<{vertices: ArrayBuffer, triangles: Uint16Array, items: Object, tracks: Object}>}
 */
export async function loadKit(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const raw = await unzip(await res.arrayBuffer());
  const size = new DataView(raw).getUint32(0, true);
  const head = JSON.parse(text.decode(new Uint8Array(raw, 4, size)));
  const bytes = new Uint8Array(raw, 4 + size);

  let verts = 0;
  let corners = 0;
  for (const item of Object.values(head.items)) {
    verts += item.verts;
    corners += item.tris.reduce((a, b) => a + b, 0) * 3;
  }
  // 12 bytes a vertex: x y z part (int16) · nx ny nz (int8) · thickness (uint8)
  const vertices = new ArrayBuffer(verts * 12);
  const shorts = new Int16Array(vertices);
  const chars = new Uint8Array(vertices);
  const triangles = new Uint16Array(corners);
  const items = {};
  let v0 = 0;
  let t0 = 0;
  for (const [name, it] of Object.entries(head.items)) {
    let at = it.at;
    for (let c = 0; c < 3; c++) at = int16s(bytes, at, it.verts, shorts, v0 * 6 + c, 6);
    for (let c = 0; c < 4; c++) at = int8s(bytes, at, it.verts, chars, v0 * 12 + 8 + c, 12);
    const n = it.tris.reduce((a, b) => a + b, 0) * 3;
    int16s(bytes, at, n, triangles, t0);
    let v = v0;
    it.pv.forEach((count, part) => { for (let i = 0; i < count; i++, v++) shorts[v * 6 + 3] = part; });
    // where each part starts in the triangle buffer
    let start = t0;
    const parts = it.tris.map((tris) => { const p = { start, count: tris * 3 }; start += tris * 3; return p; });
    items[name] = { name, first: v0, start: t0, count: n, parts, scale: it.scale, size: it.size, pivots: it.pivots };
    v0 += it.verts;
    t0 += n;
  }

  const tracks = {};
  for (const [name, d] of Object.entries(head.data || {})) {
    const [frames, pieces, channels] = d.shape;
    const out = new Int16Array(frames * pieces * channels);
    let at = d.at;
    for (let i = 0; i < pieces; i++) {
      for (let c = 0; c < channels; c++) at = int16s(bytes, at, frames, out, i * channels + c, pieces * channels);
    }
    tracks[name] = { frames, pieces, channels, data: out };
  }
  return { vertices, triangles, items, tracks };
}

/** Points spread evenly over an object's surface, in its own units (-1…1). */
export function surfacePoints(kit, name, count, seed = 1) {
  const item = kit.items[name];
  const pos = new Int16Array(kit.vertices);
  const tri = kit.triangles;
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const at = (k, c) => pos[(item.first + tri[k]) * 6 + c] / 32767;
  const areas = [];
  let sum = 0;
  for (let i = item.start; i < item.start + item.count; i += 3) {
    const a = [0, 1, 2].map((c) => at(i + 1, c) - at(i, c));
    const b = [0, 1, 2].map((c) => at(i + 2, c) - at(i, c));
    sum += Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]);
    areas.push(sum);
  }
  const out = [];
  for (let k = 0; k < count; k++) {
    const want = ((k + rnd() * 0.9) / count) * sum;              // stratified: no clumps
    let lo = 0;
    let hi = areas.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (areas[mid] < want) lo = mid + 1; else hi = mid; }
    const i = item.start + lo * 3;
    let u = rnd();
    let v = rnd();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    out.push([0, 1, 2].map((c) => at(i, c) + (at(i + 1, c) - at(i, c)) * u + (at(i + 2, c) - at(i, c)) * v));
  }
  return out;
}
