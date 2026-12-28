/** Small vector helpers for the stage. Quaternions are [x, y, z, w]. @module stage/math */

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
/** 0…1 while v goes from a to b. */
export const span = (v, a, b) => clamp((v - a) / (b - a));

export function qmul(a, b, o = [0, 0, 0, 1]) {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  o[0] = aw * bx + ax * bw + ay * bz - az * by;
  o[1] = aw * by - ax * bz + ay * bw + az * bx;
  o[2] = aw * bz + ax * by - ay * bx + az * bw;
  o[3] = aw * bw - ax * bx - ay * by - az * bz;
  return o;
}

export function qaxis(x, y, z, a) {
  const s = Math.sin(a / 2);
  return [x * s, y * s, z * s, Math.cos(a / 2)];
}

/** Turn left/right (y), nod (x), then tilt in the picture plane (z). */
export function euler(rx, ry, rz) {
  return qmul(qmul(qaxis(0, 1, 0, ry), qaxis(1, 0, 0, rx)), qaxis(0, 0, 1, rz));
}

export function rotate(q, v) {
  const [x, y, z, w] = q;
  const cx = y * v[2] - z * v[1] + w * v[0];
  const cy = z * v[0] - x * v[2] + w * v[1];
  const cz = x * v[1] - y * v[0] + w * v[2];
  return [v[0] + 2 * (y * cz - z * cy), v[1] + 2 * (z * cx - x * cz), v[2] + 2 * (x * cy - y * cx)];
}

/** Column-major 4×4 from a turn, a place and a size. */
export function model(q, x, y, z, sx, sy = sx, sz = sx, o = new Float32Array(16)) {
  const [a, b, c, d] = q;
  o[0] = (1 - 2 * (b * b + c * c)) * sx; o[1] = 2 * (a * b + c * d) * sx; o[2] = 2 * (a * c - b * d) * sx; o[3] = 0;
  o[4] = 2 * (a * b - c * d) * sy; o[5] = (1 - 2 * (a * a + c * c)) * sy; o[6] = 2 * (b * c + a * d) * sy; o[7] = 0;
  o[8] = 2 * (a * c + b * d) * sz; o[9] = 2 * (b * c - a * d) * sz; o[10] = (1 - 2 * (a * a + b * b)) * sz; o[11] = 0;
  o[12] = x; o[13] = y; o[14] = z; o[15] = 1;
  return o;
}

/** a × b, column-major. */
export function mmul(a, b, o = new Float32Array(16)) {
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
  return o;
}

export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
