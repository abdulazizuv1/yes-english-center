/**
 * What the glass objects do.
 *
 * ENTER: how an object of the page behaves while it is on screen.
 * ANSWER: the level test's reactions, one for each of the twenty questions.
 * They say "noted", never "right" or "wrong": the test keeps its secret
 * until the result.
 *
 * `o.act` is an offset on top of the object's own place and sway, so an act
 * can never fight the scroll; `o.parts[i]` moves one part inside the object
 * (its size is 1, so 0.5 is half of its half-width).
 *
 * @module stage/acts
 */

const TAU = Math.PI * 2;

/* ─────────────── objects of the page ─────────────── */

export const ENTER = {
  // the scale fills from A1 to C1
  steps(o, tl) {
    o.parts.forEach((p, i) => {
      tl.fromTo(p, { y: -0.35, grow: 0.3 }, { y: 0, grow: 1, duration: 0.9, ease: 'back.out(1.6)' }, 0.25 + i * 0.09);
    });
  },
  // the arrow hits the middle and trembles
  target(o, tl) {
    const a = o.parts[1];
    tl.fromTo(a, { x: 1.1, y: 1.1, z: 1.5 }, { x: 0, y: 0, z: 0, duration: 0.5, ease: 'power3.in' }, 0.75)
      .fromTo(o.act, { rx: 0 }, { rx: -0.12, duration: 0.08, yoyo: true, repeat: 3 }, 1.25)
      .fromTo(a, { rz: 0.12 }, { rz: 0, duration: 0.9, ease: 'elastic.out(1.4, 0.18)' }, 1.25);
  },
  band(o, tl) {
    o.parts.forEach((p, i) => tl.fromTo(p, { ry: -1.1 + i * 0.3 }, { ry: 0, duration: 1.4, ease: 'expo.out' }, 0.1 + i * 0.08));
  },
  trophy(o, tl) {
    tl.fromTo(o.act, { ry: -2.6 }, { ry: 0, duration: 1.9, ease: 'expo.out' }, 0.1);
  },
  cap(o, tl) {
    tl.fromTo(o.act, { y: 0.24, rz: -0.3 }, { y: 0, rz: 0, duration: 1.2, ease: 'back.out(1.4)' }, 0.05)
      .fromTo(o.parts[1], { rz: 0.5 }, { rz: 0, duration: 2, ease: 'elastic.out(1, 0.25)' }, 0.5);
  },
  bubble(o, tl) {
    tl.fromTo(o.act, { grow: 0.7, rz: -0.12 }, { grow: 1, rz: 0, duration: 1.2, ease: 'back.out(2)' }, 0.15);
  },
  phone(o, tl) {
    tl.fromTo(o.act, { rz: -0.6 }, { rz: 0, duration: 1.3, ease: 'back.out(1.7)' }, 0.1);
  },
  plane(o, tl) {                                       // comes in from the left with a loop and settles
    tl.fromTo(o.act, { x: -3 }, { x: 0, duration: 1.35, ease: 'power2.out' }, 0)
      .fromTo(o.act, { y: -0.9 }, { y: 0, duration: 1.35, ease: 'back.out(1.6)' }, 0)
      .fromTo(o.act, { rx: -TAU }, { rx: 0, duration: 1.25, ease: 'power2.inOut' }, 0.05)
      .fromTo(o.act, { rz: 0.5 }, { rz: 0, duration: 1.1, ease: 'power2.out' }, 0.25);
  },
  pin(o, tl) {
    tl.fromTo(o.act, { y: 1.2 }, { y: 0, duration: 1, ease: 'bounce.out' }, 0.1);
  },
};

/** The request is on its way: the plane takes it, and a new one lands. */
export function sendOff(o, tl) {
  tl.to(o.act, { x: -0.35, y: -0.12, rz: 0.12, duration: 0.45, ease: 'power2.out' }, 0)
    .to(o.act, { x: 9, y: 3.6, rz: 0.55, rx: -0.5, duration: 1.15, ease: 'power3.in' }, 0.45)
    .set(o.act, { x: -5, y: -0.9, rx: -TAU, rz: 0.5 }, 2.6)
    .to(o.act, { x: 0, y: 0, rx: 0, rz: 0, duration: 2, ease: 'power2.out' }, 2.7);
}

/** Small life of its own while an object simply stands there. t: seconds. */
export const IDLE = {
  bubble(o, t) {                                       // somebody is typing
    for (let i = 1; i < 4; i++) o.parts[i].y = Math.max(0, Math.sin(t * 4.2 - i * 0.75)) * 0.09;
  },
  phone(o, t) {                                        // it rings every few seconds
    const c = t % 4.5;
    o.idle.rz = c < 1.1 ? Math.sin(c * 34) * 0.09 * Math.sin((c / 1.1) * Math.PI) : 0;
  },
  plane(o, t) { o.idle.rx = Math.sin(t * 1.25) * 0.13; o.idle.rz = Math.sin(t * 0.85 + 1) * 0.06; },
  cap(o, t) { o.parts[1].ry = Math.sin(t * 1.3) * 0.12; },
  watch(o, t) { o.parts[2].rz = -t * 0.35; },
  sun(o, t) { o.parts[1].rz = t * 0.18; },
  balloons(o, t) { o.parts.forEach((p, i) => { p.rz = Math.sin(t * 1.1 + i * 2) * 0.045; }); },
  steps(o, t) { o.parts.forEach((p, i) => { p.z = Math.sin(t * 1.4 - i * 0.6) * 0.03; }); },
};

/* ─────────────── the test ─────────────── */

/** Question number → its object. */
export const QUIZ = [
  'dumbbell', 'hourglass', 'note', 'alarm', 'stamp', 'house', 'balloons',
  'magnifier', 'signpost', 'book', 'sun', 'rings', 'calendar', 'umbrella',
  'puzzle', 'watch', 'quill', 'cycle', 'university', 'pencil',
];

/** How each object likes to be seen: nod, turn, tilt, size. */
export const POSE = {
  dumbbell: [0.18, -0.6, 0.28, 1.06], hourglass: [0.16, -0.4, 0.05, 0.96], note: [0.06, -0.42, 0.04, 0.92],
  alarm: [0.1, -0.38, 0, 0.98], stamp: [0.5, -0.5, 0, 0.98], house: [0.22, -0.62, 0, 0.95],
  balloons: [0.04, -0.2, 0, 1], magnifier: [0.08, -0.35, 0, 1], signpost: [0.1, -0.35, 0, 0.98],
  book: [-0.62, -0.25, -0.06, 1.05], sun: [0.1, -0.3, 0, 1], rings: [0.15, -0.35, -0.2, 1.05],
  calendar: [0.12, -0.45, 0, 0.92], umbrella: [0.26, -0.3, 0.2, 1], puzzle: [0.16, -0.42, 0, 0.88],
  watch: [0.1, -0.35, 0.06, 1.04], quill: [0.06, -0.3, -0.1, 1.02], cycle: [0.14, -0.42, 0, 0.96],
  university: [0.2, -0.52, 0, 0.98], pencil: [0.1, -0.3, -0.42, 1],
};

const hop = (tl, o, h = 0.12, at = 0) => tl.to(o.act, { y: h, duration: 0.16, ease: 'power2.out' }, at).to(o.act, { y: 0, duration: 0.4, ease: 'bounce.out' }, at + 0.16);

export const ANSWER = {
  dumbbell(o, tl) {                                    // three lifts: three times a week
    for (let i = 0; i < 3; i++) {
      tl.to(o.act, { y: 0.34, rz: i % 2 ? -0.16 : 0.16, duration: 0.15, ease: 'power2.out' }, i * 0.29)
        .to(o.act, { y: 0, rz: 0, duration: 0.14, ease: 'power2.in' }, i * 0.29 + 0.15);
    }
  },
  hourglass(o, tl) { tl.to(o.act, { rz: '-=' + Math.PI, duration: 0.85, ease: 'back.inOut(1.5)' }); },
  note(o, tl) {
    for (let i = 0; i < 4; i++) tl.to(o.act, { y: i % 2 ? 0 : 0.2, rz: i % 2 ? 0 : (i ? -0.22 : 0.22), duration: 0.2, ease: 'sine.inOut' }, i * 0.2);
  },
  alarm(o, tl) {
    tl.to(o.act, { rz: 0.13, duration: 0.045, yoyo: true, repeat: 17, ease: 'none' }, 0)
      .to(o.parts[3], { rz: 0.36, duration: 0.045, yoyo: true, repeat: 17, ease: 'none' }, 0)
      .to(o.parts[1], { grow: 1.12, duration: 0.09, yoyo: true, repeat: 7 }, 0)
      .to(o.parts[2], { grow: 1.12, duration: 0.09, yoyo: true, repeat: 7 }, 0.045)
      .to(o.act, { rz: 0, duration: 0.1 }, 0.82);
  },
  stamp(o, tl) {
    tl.set(o.parts[2], { grow: 0 }, 0)
      .to(o.parts[1], { y: 0.42, duration: 0.26, ease: 'power2.out' }, 0)
      .to(o.parts[1], { y: -0.03, duration: 0.1, ease: 'power4.in' }, 0.26)
      .to(o.act, { y: -0.07, duration: 0.05, yoyo: true, repeat: 1 }, 0.36)
      .set(o.parts[2], { grow: 1 }, 0.38)
      .to(o.parts[1], { x: -0.5, y: 0.5, rz: 0.4, duration: 0.42, ease: 'power3.out' }, 0.42);
  },
  house(o, tl) {
    tl.to(o.parts[1], { ry: -1.9, duration: 0.55, ease: 'back.out(1.4)' }, 0);
    hop(tl, o, 0.07, 0.3);
  },
  balloons(o, tl) {
    o.parts.forEach((p, i) => tl.to(p, { y: 1.5 + i * 0.35, x: (i - 1) * 0.35, duration: 1.1, ease: 'power2.in' }, i * 0.09));
  },
  magnifier(o, tl) {
    tl.to(o.act, { x: -0.55, y: 0.18, rz: 0.2, duration: 0.3, ease: 'power2.inOut' }, 0)
      .to(o.act, { x: 0.45, y: -0.12, rz: -0.12, duration: 0.36, ease: 'sine.inOut' }, 0.3)
      .to(o.act, { x: 0, y: 0, rz: 0, grow: 1.12, duration: 0.24, ease: 'power2.out' }, 0.66);
  },
  signpost(o, tl) { [1, 2, 3].forEach((k, i) => tl.to(o.parts[k], { ry: (i % 2 ? -1 : 1) * TAU, duration: 0.85, ease: 'back.inOut(1.3)' }, i * 0.05)); },
  book(o, tl) {
    [3, 2, 1].forEach((k, i) => tl.to(o.parts[k], { ry: -Math.PI * (0.985 - i * 0.012), duration: 0.6, ease: 'power2.inOut' }, i * 0.13));
  },
  sun(o, tl) {
    tl.to(o.parts[1], { rz: '+=1.6', grow: 1.22, duration: 0.55, ease: 'power2.out' }, 0)
      .to(o.parts[0], { grow: 1.14, duration: 0.3, yoyo: true, repeat: 1 }, 0)
      .to(o.parts[1], { grow: 1, duration: 0.35 }, 0.55);
  },
  rings(o, tl) {
    tl.to(o.parts[0], { x: -0.3, duration: 0.18, ease: 'power2.out' }, 0).to(o.parts[1], { x: 0.3, duration: 0.18, ease: 'power2.out' }, 0)
      .to([o.parts[0], o.parts[1]], { x: 0, duration: 0.65, ease: 'elastic.out(1.3, 0.3)' }, 0.18)
      .to(o.act, { rx: '+=' + TAU, duration: 0.85, ease: 'power2.inOut' }, 0);
  },
  calendar(o, tl) {
    tl.to(o.parts[2], { rx: -2.6, y: 0.1, duration: 0.55, ease: 'power2.in' }, 0)
      .to(o.parts[2], { grow: 0, duration: 0.2 }, 0.5);
    hop(tl, o, 0.08, 0.5);
  },
  umbrella(o, tl) {
    tl.to(o.parts[0], { grow: 0.5, duration: 0.2, ease: 'power2.in' }, 0)
      .to(o.parts[0], { grow: 1, duration: 0.5, ease: 'back.out(2.4)' }, 0.2)
      .to(o.act, { ry: '+=' + TAU, y: 0.16, duration: 0.85, ease: 'power2.inOut' }, 0)
      .to(o.act, { y: 0, duration: 0.2 }, 0.72);
  },
  puzzle(o, tl) {
    const way = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    o.parts.forEach((p, i) => {
      tl.to(p, { x: way[i][0] * 0.32, y: way[i][1] * 0.32, rz: (i % 2 ? 1 : -1) * 0.35, duration: 0.3, ease: 'power2.out' }, 0)
        .to(p, { x: 0, y: 0, rz: 0, duration: 0.34, ease: 'back.in(1.6)' }, 0.32 + i * 0.05);
    });
    hop(tl, o, 0.06, 0.8);
  },
  watch(o, tl) {                                       // back to the 1880s
    tl.to(o.parts[1], { rz: '+=' + TAU, duration: 0.9, ease: 'power2.inOut' }, 0)
      .to(o.act, { rz: 0.24, duration: 0.22, yoyo: true, repeat: 3, ease: 'sine.inOut' }, 0);
  },
  quill(o, tl) {
    for (let i = 0; i < 4; i++) tl.to(o.act, { x: -0.3 + i * 0.2, y: i % 2 ? 0.12 : -0.08, rz: i % 2 ? -0.1 : 0.1, duration: 0.17, ease: 'sine.inOut' }, i * 0.17);
    tl.to(o.act, { x: 0, y: 0, rz: 0, duration: 0.25, ease: 'power2.out' }, 0.68);
  },
  cycle(o, tl) { tl.to(o.act, { rz: '-=' + TAU, duration: 0.95, ease: 'back.inOut(1.2)' }, 0); },
  university(o, tl) {
    [1, 2, 3, 4].forEach((k, i) => tl.to(o.parts[k], { y: 0.16, duration: 0.14, ease: 'power2.out' }, i * 0.09).to(o.parts[k], { y: 0, duration: 0.3, ease: 'bounce.out' }, i * 0.09 + 0.14));
    tl.to(o.parts[5], { y: 0.2, duration: 0.3, ease: 'power2.out' }, 0.1).to(o.parts[5], { y: 0, duration: 0.45, ease: 'bounce.out' }, 0.45);
  },
  pencil(o, tl) {
    tl.fromTo(o.parts[1], { grow: 0 }, { grow: 1, duration: 0.7, ease: 'power1.inOut' }, 0)
      .fromTo(o.act, { x: -0.5 }, { x: 0.5, duration: 0.7, ease: 'power1.inOut' }, 0)
      .to(o.act, { rz: 0.09, duration: 0.07, yoyo: true, repeat: 9 }, 0)
      .to(o.act, { x: 0, y: 0.1, rz: 0, duration: 0.24, ease: 'power2.out' }, 0.72);
  },
};
