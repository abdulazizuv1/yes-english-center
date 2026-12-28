/**
 * The light of every part of the page. All moods stay inside the brand:
 * blue, lavender, white. The stage blends from one to the next while the
 * page scrolls, so the sky changes with the subject and never cuts.
 *
 * A blob: colour, x and y from the middle (in screen heights), size, strength.
 * The last blob is the light that follows the pointer.
 *
 * @module stage/moods
 */
import { tone } from './stage.js?v=20261228b';
import { mix } from './math.js?v=20261228b';

const mood = (top, low, ...blobs) => ({
  top: tone(top),
  low: tone(low),
  blobs: blobs.map(([c, x, y, r, w]) => ({ tone: tone(c), x, y, r, w })),
});

export const MOODS = {
  home: mood('#f3f7ff', '#dde7ff', ['#8fb4ff', -0.75, 0.35, 0.55, 0.75], ['#b9a4ff', 0.8, 0.25, 0.6, 0.7], ['#6f9bff', -0.35, -0.5, 0.5, 0.45], ['#d9ccff', 0.35, -0.45, 0.6, 0.6], ['#bfe6ff', 0.05, 0.5, 0.45, 0.6], ['#ffffff', 0, -0.05, 0.38, 0.7]),
  results: mood('#fbfcff', '#e6ecff', ['#a9c6ff', -0.85, 0.42, 0.5, 0.6], ['#c3b0ff', 0.7, 0.36, 0.55, 0.75], ['#b5d9ff', -0.6, -0.5, 0.55, 0.5], ['#cfc2ff', 0.75, -0.4, 0.5, 0.5], ['#e8f3ff', 0, 0.1, 0.6, 0.6], ['#ffffff', 0, 0, 0.42, 0.7]),
  test: mood('#eaf4ff', '#d3e2ff', ['#7db4ff', 0.7, 0.3, 0.6, 0.75], ['#9fd8ff', -0.8, -0.3, 0.6, 0.6], ['#b2a0ff', 0.55, -0.5, 0.5, 0.65], ['#cfe0ff', -0.4, 0.5, 0.55, 0.6], ['#dcd2ff', -0.9, 0.5, 0.45, 0.45], ['#ffffff', 0.35, 0, 0.4, 0.65]),
  about: mood('#ffffff', '#eceaff', ['#c9bcff', -0.8, 0.3, 0.55, 0.6], ['#b7d2ff', 0.8, 0.45, 0.55, 0.6], ['#dcd4ff', 0.3, -0.55, 0.6, 0.65], ['#c4dcff', -0.6, -0.5, 0.5, 0.55], ['#f4f0ff', 0, 0, 0.6, 0.6], ['#ffffff', 0, 0, 0.42, 0.7]),
  groups: mood('#eef3ff', '#d5e0ff', ['#86adff', -0.7, 0.1, 0.55, 0.65], ['#9f94ff', 0.85, -0.1, 0.55, 0.6], ['#bcdcff', 0.2, 0.55, 0.5, 0.6], ['#c9baff', -0.2, -0.6, 0.55, 0.6], ['#dbe8ff', 0, 0, 0.5, 0.5], ['#ffffff', 0, 0, 0.4, 0.65]),
  feedbacks: mood('#faf8ff', '#e2dcff', ['#c2aeff', 0.7, 0.4, 0.6, 0.7], ['#a8c5ff', -0.8, 0.2, 0.55, 0.6], ['#d3c6ff', -0.4, -0.5, 0.6, 0.65], ['#b9d6ff', 0.7, -0.5, 0.5, 0.55], ['#f1ecff', 0, 0.1, 0.5, 0.5], ['#ffffff', 0, 0, 0.42, 0.7]),
  contact: mood('#f0f6ff', '#d6e4ff', ['#7fb2ff', -0.75, 0.2, 0.6, 0.7], ['#b0dcff', 0.6, 0.5, 0.5, 0.6], ['#aa9bff', 0.85, -0.35, 0.55, 0.6], ['#c5d9ff', -0.3, -0.55, 0.5, 0.55], ['#e5eeff', 0.1, 0, 0.5, 0.5], ['#ffffff', 0, 0, 0.42, 0.7]),
  form: mood('#f7f9ff', '#dfe3ff', ['#a3bdff', 0.8, 0.35, 0.55, 0.65], ['#c8b6ff', -0.8, 0.35, 0.55, 0.65], ['#9ec7ff', -0.65, -0.5, 0.5, 0.55], ['#bfb0ff', 0.6, -0.55, 0.55, 0.6], ['#eef3ff', 0, 0.2, 0.5, 0.5], ['#ffffff', 0, 0, 0.42, 0.7]),
  finale: mood('#dfe9ff', '#a9bfff', ['#5f97ff', -0.7, 0.25, 0.65, 0.85], ['#9a7dff', 0.75, 0.2, 0.65, 0.85], ['#3f7bff', -0.4, -0.55, 0.6, 0.6], ['#8a6cf0', 0.45, -0.55, 0.6, 0.6], ['#cfe4ff', 0, 0.45, 0.45, 0.7], ['#ffffff', 0, 0.12, 0.42, 0.8]),
};

/** The test's own sky: from clear blue at the first question to violet at the last. */
const EARLY = mood('#e6f5ff', '#cde3ff', ['#5fbdf5', 0.62, 0.3, 0.6, 0.75], ['#8fd4ff', -0.85, -0.25, 0.6, 0.6], ['#6ba6ff', 0.6, -0.5, 0.55, 0.65], ['#c5e4ff', -0.4, 0.55, 0.55, 0.6], ['#b9d2ff', -0.9, 0.5, 0.45, 0.5], ['#ffffff', 0.36, 0, 0.42, 0.75]);
const LATE = mood('#f1ecff', '#d2c8ff', ['#8f7bff', 0.62, 0.3, 0.6, 0.75], ['#b59cff', -0.85, -0.25, 0.6, 0.6], ['#7f9dff', 0.6, -0.5, 0.55, 0.65], ['#dccfff', -0.4, 0.55, 0.55, 0.6], ['#a9b8ff', -0.9, 0.5, 0.45, 0.5], ['#ffffff', 0.36, 0, 0.42, 0.75]);
export const testMood = (t) => blend(EARLY, LATE, t);

const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

export function blend(a, b, t) {
  if (t <= 0) return a;
  if (t >= 1) return b;
  return {
    top: mix3(a.top, b.top, t),
    low: mix3(a.low, b.low, t),
    blobs: a.blobs.map((p, i) => {
      const q = b.blobs[i];
      return { tone: mix3(p.tone, q.tone, t), x: mix(p.x, q.x, t), y: mix(p.y, q.y, t), r: mix(p.r, q.r, t), w: mix(p.w, q.w, t) };
    }),
  };
}
