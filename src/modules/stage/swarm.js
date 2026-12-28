/**
 * The pieces of the YES mark.
 *
 * The same glass pieces go with the visitor through the whole page: they fall
 * out of the word at the top, gather into something new in every section and
 * make the word again at the end. A scene gives them a goal, a function that
 * tells each piece where to be; springs carry them there, so any change of
 * plan looks like movement and never like a jump.
 *
 * @module stage/swarm
 */
import { qmul, qaxis, euler, rotate, rng, mix } from './math.js?v=20261228b';

export class Swarm {
  constructor(stage, kit) {
    this.stage = stage;
    this.kit = kit;
    this.item = kit.items.pieces;
    this.track = kit.tracks.burst;
    const n = (this.count = this.item.parts.length);
    this.data = new Float32Array(n * 12);
    this.shown = [false, false];
    this.look = { a: [0.37, 0.64, 1], b: [0.66, 0.55, 1], alpha: 1, bend: 1, depth: 0.3, inner: 0.46, shine: 1.35, dye: 1.7, melt: 0 };
    this.stiff = 26;                    // how eagerly they follow
    const r = rng(11);
    this.p = Array.from({ length: n }, (_, i) => {
      const axis = [r() - 0.5, r() - 0.5, r() - 0.5];
      const l = Math.hypot(...axis) || 1;
      return {
        x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 0, alpha: 0, q: [0, 0, 0, 1],
        axis: axis.map((v) => v / l), rate: 0.35 + r() * 0.9, own: r(), own2: r(), k: 0.72 + r() * 0.6, kick: 0,
        home: this.home(i),
      };
    });
    this.goal = null;
    this.fresh = true;                  // the first step puts them straight on their goals
    this.g = { x: 0, y: 0, z: 0, s: 0, alpha: 1, q: null, hard: false, free: 0 };
    stage.pieces = this;
  }

  /** Where the piece sits in the word, in the word's own units. */
  home(i) {
    const { data, channels, pieces } = this.track;
    return [0, 1, 2].map((c) => (data[(0 * pieces + i) * channels + c] / 32767) * 40);
  }

  /**
   * Blender's recording of the word flying apart. t: 0 whole … 1 gone.
   * @returns {{p:number[], q:number[]}} in the word's units
   */
  burst(i, t) {
    const { data, channels, pieces, frames } = this.track;
    const f = Math.min(Math.max(t, 0), 1) * (frames - 1);
    const a = Math.min(Math.floor(f), frames - 2);
    const u = f - a;
    const A = (a * pieces + i) * channels;
    const B = A + pieces * channels;
    const v = (c) => mix(data[A + c], data[B + c], u) / 32767;
    const q = [v(3), v(4), v(5), v(6)];
    const l = Math.hypot(...q) || 1;
    return { p: [v(0) * 40, v(1) * 40, v(2) * 40], q: q.map((c) => c / l) };
  }

  /** Throws the pieces away from a point; the springs bring them back. */
  shove(x, y, z, power, reach = 420, from = 0) {
    for (const p of from ? this.p.slice(from) : this.p) {
      const dx = p.x - x;
      const dy = p.y - y;
      const dz = p.z - z;
      const d = Math.hypot(dx, dy, dz) || 1;
      const f = (power * Math.exp(-(d * d) / (reach * reach))) / d;
      p.vx += dx * f; p.vy += dy * f; p.vz += dz * f + power * 0.25 * f;
      p.kick = 1;
    }
  }

  /** The page moves and takes them along: the springs only have to do the rest. */
  carry(dy) {
    const { dist } = this.stage;
    for (const p of this.p) p.y += (dy * (dist - p.z)) / dist;
  }

  step(dt, time) {
    const { g, data } = this;
    this.shown[0] = this.shown[1] = false;
    if (!this.goal) return;
    const near = this.stage.dist * 0.86;
    const steps = Math.min(4, Math.max(1, Math.ceil(dt / 0.017)));
    const h = Math.min(dt, 0.07) / steps;
    this.p.forEach((p, i) => {
      g.x = g.y = g.z = 0; g.s = 0; g.alpha = 1; g.q = null; g.hard = false; g.free = 1; g.k = 1; g.layer = null;
      this.goal(i, g, p, time);
      if (this.fresh) { p.x = g.x; p.y = g.y; p.z = g.z; p.s = g.s; p.alpha = g.alpha; p.q = g.q || p.q; }
      if (g.hard) {
        p.vx = (g.x - p.x) / Math.max(dt, 0.001) * 0.25;
        p.vy = (g.y - p.y) / Math.max(dt, 0.001) * 0.25;
        p.vz = (g.z - p.z) / Math.max(dt, 0.001) * 0.25;
        p.x = g.x; p.y = g.y; p.z = g.z; p.s = g.s; p.alpha = g.alpha; p.q = g.q || p.q;
      } else {
        const k = this.stiff * p.k * g.k;
        const c = 2 * Math.sqrt(k) * 0.78;
        for (let n = 0; n < steps; n++) {
          p.vx += ((g.x - p.x) * k - p.vx * c) * h; p.vy += ((g.y - p.y) * k - p.vy * c) * h; p.vz += ((g.z - p.z) * k - p.vz * c) * h;
          p.x += p.vx * h; p.y += p.vy * h; p.z += p.vz * h;
        }
        const e = 1 - Math.exp(-dt * 5 * g.k);
        p.s += (g.s - p.s) * e;
        p.alpha += (g.alpha - p.alpha) * e;
        p.kick *= Math.exp(-dt * 2.2);
        const speed = Math.min(Math.hypot(p.vx, p.vy, p.vz) / 260, 5);
        const turn = (p.rate * (0.35 * g.free + speed * 0.8 + p.kick * 3)) * dt;
        if (turn > 1e-5) p.q = qmul(qaxis(...p.axis, turn), p.q);
        if (g.q) p.q = slerp(p.q, g.q, 1 - Math.exp(-dt * 7 * g.k));
      }
      // gone before they reach the visitor's eye, faint when far away
      const fade = Math.min(1, Math.max(0, (near - p.z) / (near * 0.3))) * Math.min(1, Math.max(0, (p.z + near * 3.2) / (near * 1.6)));
      const front = g.layer === null ? p.z > 0 : g.layer > 0;
      const a = p.alpha * fade * (p.s > 0.4 ? 1 : 0);
      if (a > 0.004) this.shown[front ? 1 : 0] = true;
      const o = i * 12;
      data[o] = p.x; data[o + 1] = p.y; data[o + 2] = p.z; data[o + 3] = p.s;
      data[o + 4] = p.q[0]; data[o + 5] = p.q[1]; data[o + 6] = p.q[2]; data[o + 7] = p.q[3];
      data[o + 8] = p.home[0] / 7.6 + 0.5; data[o + 9] = a; data[o + 10] = front ? 1 : 0;
    });
    this.fresh = false;
  }
}

function slerp(a, b, t) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const s = d < 0 ? -1 : 1;
  d *= s;
  const o = [0, 1, 2, 3].map((i) => a[i] + (b[i] * s - a[i]) * t);
  const l = Math.hypot(...o) || 1;
  return o.map((v) => v / l);
}

/** The word: x, y, z of its middle, px for one of its units, and its turn. */
export function inWord(swarm, i, g, word, t) {
  const b = swarm.burst(i, t);
  const q = euler(word.rx, word.ry, word.rz);
  const p = rotate(q, b.p);
  g.x = word.x + p[0] * word.unit;
  g.y = word.y + p[1] * word.unit;
  g.z = word.z + p[2] * word.unit;
  g.q = qmul(q, b.q);
  g.s = word.unit;
  g.free = 0;
}
