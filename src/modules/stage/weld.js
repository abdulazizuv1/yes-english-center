/**
 * How the pieces of the word become one glass again.
 *
 * When they are home a seam of light runs through the word: in front of it
 * stand the pieces, behind it one whole glass that lies over them. The seam
 * waits for a piece that is still on its way, it runs back before the word
 * comes apart, and wherever a piece leaves its place (the visitor's hand) the
 * whole glass opens around it. The drawing is uWeld and uLoose in shaders.js.
 *
 * @module stage/weld
 */
import { clamp, mix, smooth, span } from './math.js?v=20261228b';
import { inWord } from './swarm.js?v=20261228b';
import { SEAM } from './shaders.js?v=20261228b';

const HEAL = 1.05;                     // seconds the seam needs for the whole word
const CRACK = 0.4;                     // …and to run back
const WIDTH = 0.085;
const FROM = -WIDTH - 0.03;            // the seam before the word … and past it
const TO = 1 + WIDTH + 0.03;
const HOME = 0.07;                     // a piece this near its place (in the word's units) counts as home

export class Weld {
  constructor(swarm, logo) {
    this.swarm = swarm;
    this.logo = logo;
    this.seat = null;                  // which of the page's words it is
    this.w = 0;                        // 0 pieces … 1 whole
    this.v = 0;
    this.glow = 0;
    this.whole = false;                // the pieces are covered and can rest
    this.g = {};
    logo.weld = new Float32Array([-1, WIDTH, 0, 1]);
    logo.loose = new Float32Array(swarm.count * 4);
    logo.looseN = 0;
    // each piece in the space of the whole word: middle, reach, where the seam meets it
    const { kit, item } = swarm;
    const pos = new Int16Array(kit.vertices);
    const R = logo.item.scale;
    this.spots = swarm.p.map((p, i) => {
      const part = item.parts[i];
      let r = 0;
      for (let k = part.start; k < part.start + part.count; k++) {
        const v = (item.first + kit.triangles[k]) * 6;
        r = Math.max(r, Math.hypot(pos[v], pos[v + 1]) / 32767);
      }
      const x = p.home[0] / R;
      const y = p.home[1] / R;
      return { x, y, r: r / R, from: x * SEAM[0] + y * SEAM[1] + 0.5 - (r / R) * SEAM[0] };
    });
  }

  /** The word stands somewhere else now: it starts there as pieces. */
  move(seat) {
    this.seat = seat;
    this.logo.layer = seat === 'hero' ? 0 : 1;      // with its pieces: behind the student, elsewhere in front
    this.w = this.v = this.glow = 0;
    this.whole = false;
  }

  /**
   * @param {number} dt
   * @param {Object} word  where the word stands
   * @param {number} want  how far the seam may go, 0…1
   */
  step(dt, word, want) {
    const { swarm, logo, g } = this;
    let free = 1;
    let n = 0;
    if (want > 0 || this.w > 0) {
      swarm.p.forEach((p, i) => {
        inWord(swarm, i, g, word, 0);
        const c = Math.min(1, Math.abs(p.q[0] * g.q[0] + p.q[1] * g.q[1] + p.q[2] * g.q[2] + p.q[3] * g.q[3]));
        const off = Math.hypot(p.x - g.x, p.y - g.y, p.z - g.z) / word.unit + Math.acos(c) * 0.7 + Math.abs(p.s / word.unit - 1) * 0.5;
        p.off = off;
        if (off < 0.03) return;
        const s = this.spots[i];
        if (off > HOME) free = Math.min(free, s.from);
        logo.loose[n * 4] = s.x;
        logo.loose[n * 4 + 1] = s.y;
        logo.loose[n * 4 + 2] = (s.r * 1.5) ** 2;
        logo.loose[n * 4 + 3] = smooth(span(off, 0.03, 0.1));
        n++;
      });
    }
    logo.looseN = n;
    // a piece may stop the seam but never push it back
    const open = free >= 1 ? 1 : span(free - WIDTH * 0.6, FROM, TO);
    const to = want < this.w ? want : Math.max(this.w, Math.min(want, open));
    const v = clamp((to - this.w) * 7, -1 / CRACK, 1.25 / HEAL);
    this.v += (v - this.v) * (1 - Math.exp(-dt * 9));
    this.w = clamp(this.w + this.v * dt);
    if (Math.abs(to - this.w) < 0.004) { this.w = to; this.v = 0; }
    const light = this.v > 0 ? Math.min(1, this.v * HEAL * 1.2) : Math.min(0.4, -this.v * CRACK * 0.5);
    this.glow += (light - this.glow) * (1 - Math.exp(-dt * 10));
    this.whole = this.w === 1 && n === 0;
    logo.weld[0] = this.x = mix(FROM, TO, this.w);
    logo.weld[2] = this.glow;
    logo.alpha = this.w > 0 ? 1 : 0;
    if (logo.alpha) this.place(word);
  }

  place(word) {
    const { logo } = this;
    logo.size = logo.item.scale * word.unit;
    logo.x = word.x; logo.y = word.y; logo.z = word.z;
    logo.rx = word.rx; logo.ry = word.ry; logo.rz = word.rz;
  }

  /** Nothing moves (the visitor asked for that): the word simply stands there whole. */
  stand(word, on) {
    this.logo.weld[0] = 2;
    this.logo.alpha = on ? 1 : 0;
    if (on) this.place(word);
  }
}
