/**
 * The show behind the page.
 *
 * The YES mark is a real glass word. It breaks apart as the visitor starts to
 * scroll, and the same pieces then travel with them: in every section they
 * gather into the object that section is about, in the level test they build
 * the word again piece by piece, and at the foot of the page it is whole.
 *
 * Where things stand is decided by the page itself: an element with
 * data-glass="name" is the place of that object, data-picture is a photo that
 * glass passes in front of, .hero-word and .finale-word are the places of the
 * word, .hero-image is the student.
 * This file reads those places and the scroll position on every frame;
 * springs do the travelling (swarm.js), GSAP the acting (acts.js).
 *
 * With a mouse the picture stands still behind the page: Lenis moves the page
 * in the same frame the picture is drawn in. Under a finger the browser moves
 * the page by itself, always a frame or two ahead of any script, and whatever
 * stands still lags behind the words and trembles. There the picture lies in
 * the page and is carried along with it (`ride`).
 *
 * Without WebGL2 (or on a machine too slow for it) raiseStage() returns null
 * and the page keeps its plain CSS background and photo.
 *
 * @module stage/index
 */
import { Stage } from './stage.js?v=20261228b';
import { Swarm, inWord } from './swarm.js?v=20261228b';
import { Weld } from './weld.js?v=20261228b';
import { SEAM } from './shaders.js?v=20261228b';
import { loadKit, surfacePoints } from './kit.js?v=20261228b';
import { MOODS, testMood, blend } from './moods.js?v=20261228b';
import { ENTER, IDLE, QUIZ, POSE, ANSWER, sendOff } from './acts.js?v=20261228b';
import { clamp, mix, smooth, span, euler, rotate, qmul, qaxis } from './math.js?v=20261228b';

const FILES = '/assets/glass/';
const VER = '?v=20261228b';
const TAU = Math.PI * 2;
const WORD = 7.3;                      // the word's width in its own units

/** Section of the page → its light. */
const LIGHT = [
  ['home', 'home'], ['results', 'results'], ['level-test', 'test'], ['about-us', 'about'], ['groups', 'groups'],
  ['feedbacks', 'feedbacks'], ['contact', 'contact'], ['callback-form', 'form'], ['finale', 'finale'],
];

/** The page's frosted panes. CSS turns one on with --frost: 1 (landing.css). */
const PANES = '.hero-grid, .stats-row, .about-photo figcaption, .lt-preview, .about-trio .pane, .group-slide, .feedback-slide, .callback-form, .lt-quiz, .lt-analysing';

/** How a photo is covered before it comes into view: top, right, bottom, left (of its size). */
const SHUT = { slit: [0.46, 0.08, 0.46, 0.08], corner: [0.6, 0.04, 0.03, 0.6] };

/** nod, turn, tilt of the objects that stand in the page */
const STAND = {
  band: [0.08, -0.3, 0], steps: [0.14, -0.46, 0], trophy: [0.16, -0.3, 0], cap: [0.34, -0.5, 0], target: [0.1, -0.5, 0],
  bubble: [0.06, 0.3, 0.03], phone: [0.1, -0.36, -0.1], plane: [0.62, -0.4, 0.2], pin: [0.12, -0.3, 0],
};

const picture = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = reject;
  img.src = src;
});

/** Lays the canvas into the page: pinned while the first screen is, carried along after that. */
function layRail(canvas) {
  const rail = document.createElement('div');
  const seat = document.createElement('div');
  rail.className = 'stage-rail';
  seat.className = 'stage-seat';
  canvas.before(rail);
  rail.append(seat);
  seat.append(canvas);
  return { rail, seat };
}

/** How often the screen lets us draw, counted while there is nothing to draw yet: a phone that saves its battery gives thirty frames a second at best. */
function pulse() {
  let last = 0;
  let best = 1000;
  let on = true;
  const beat = (t) => { if (last) best = Math.min(best, t - last); last = t; if (on) requestAnimationFrame(beat); };
  requestAnimationFrame(beat);
  return () => { on = false; return best; };
}

/** Place on the page, whatever GSAP is doing to it at the moment. */
function pageBox(el) {
  let x = 0;
  let y = 0;
  for (let n = el; n; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
  return { x: x + el.offsetWidth / 2, y: y + el.offsetHeight / 2, w: el.offsetWidth, h: el.offsetHeight };
}

export async function raiseStage({ still = false } = {}) {
  const canvas = document.getElementById('stage');
  const gsap = window.gsap;
  if (!canvas || !gsap || typeof DecompressionStream === 'undefined') return null;

  const phone = window.matchMedia('(max-width: 768px), (max-width: 950px) and (max-height: 500px)').matches;
  const frosty = !still && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const ride = !frosty;                // the browser scrolls by itself
  const { rail, seat: chair } = ride ? layRail(canvas) : {};
  const beats = pulse();
  let stage;
  try {
    // on a dense screen the pixels themselves smooth the edges
    const dense = window.devicePixelRatio >= 1.5;
    stage = new Stage(canvas, { maxRatio: phone ? 1.6 : 1.45, samples: dense && !phone ? 2 : 4, ride });
  } catch {
    rail?.remove();
    return null;
  }

  const photoEl = document.querySelector('.hero-image');
  const [kit, studio, photo] = await Promise.all([
    loadKit(`${FILES}logo.glass${VER}`),
    picture(`${FILES}studio.webp${VER}`),
    photoEl ? picture(photoEl.currentSrc || photoEl.src) : null,
  ]);
  stage.setStudio(studio);
  stage.addKit(kit);
  if (photo) stage.setPhoto(photo);
  picture(`${FILES}student-depth.webp${VER}`).then((d) => stage.setDepth(d)).catch(() => {});

  const swarm = new Swarm(stage, kit);
  const logo = stage.add(kit, 'logo', { dye: 1.5 });
  const weld = new Weld(swarm, logo);
  const N = swarm.count;

  /* ─────────────── what the page says ─────────────── */

  const $ = (s) => document.querySelector(s);
  const home = $('#home');
  const heroEl = $('.hero');
  const heroWordEl = $('.hero .hero-word');      // the loader has one too
  const finaleEl = $('.finale-word');
  // side: how wide the page is empty beside its words; past: how far the first screen has gone up; tall: the whole page
  const page = { y: window.scrollY, v: 0, w: 1, h: 1, side: 24, past: 0, tall: 1, lane: 1, ahead: 0, at: null };
  const hero = { end: 1, word: { x: 0, y: 0, w: 1 }, photo: { x: 0, y: 0, w: 1, h: 1 }, intro: still ? 0 : 1, rise: still ? 1 : 0 };
  let finale = null;                   // where the word stands at the end of the page
  let sections = [];
  const places = [...document.querySelectorAll('[data-glass]')].map((el) => ({
    el, name: el.dataset.glass, a: 0, haste: 0, on: false, box: null, obj: null, pts: null, tl: null, act: null, phase: Math.random() * 6,
    inside: 'glassInside' in el.dataset,                     // it may not reach over the edges of its place
  }));

  function measure() {
    stage.resize();
    page.w = stage.w;
    page.h = stage.h;
    const vh = window.innerHeight;
    if (heroEl) {
      const h = heroEl.getBoundingClientRect();
      const within = (el) => {
        const b = { x: 0, y: 0, w: el.offsetWidth, h: el.offsetHeight };
        for (let n = el; n && n !== heroEl; n = n.offsetParent) { b.x += n.offsetLeft; b.y += n.offsetTop; }
        b.x += b.w / 2 + h.left;
        b.y += b.h / 2;
        return b;
      };
      hero.end = Math.max(1, home.offsetHeight - heroEl.offsetHeight);
      if (rail) {
        rail.style.height = `${heroEl.offsetHeight + hero.end}px`;
        chair.style.height = `${heroEl.offsetHeight}px`;
      }
      if (heroWordEl) hero.word = within(heroWordEl);
      if (photoEl) hero.photo = within(photoEl);
    }
    places.forEach((p) => { p.box = p.el.offsetParent ? pageBox(p.el) : null; });
    photos.forEach((p) => { p.box = p.el.offsetParent ? pageBox(p.el) : null; });
    finale = finaleEl?.offsetParent ? pageBox(finaleEl) : null;
    if (finale) finale.top = finaleEl.closest('section').getBoundingClientRect().top + window.scrollY;
    page.side = document.querySelector('.about-trio')?.getBoundingClientRect().left ?? 24;
    sections = LIGHT.map(([id, light]) => {
      const el = document.getElementById(id);
      return el && { top: pageBox(el).y - el.offsetHeight / 2, end: pageBox(el).y + el.offsetHeight / 2, light, id };
    }).filter(Boolean);
    quiz.measure();
    findPanes();
    page.vh = vh;
    page.tall = document.body.offsetHeight;
    page.lane = 1.2 + (4 * stage.pad) / stage.h;             // screens a loose piece passes before it comes round again
  }

  /** Moves the canvas on to where the page is now. What is drawn takes that into account, so between two frames everything keeps its place in the page. */
  function carry(rolled) {
    const top = chair.getBoundingClientRect().top;                                   // on the screen; 0 as long as it is pinned
    page.ahead += (clamp(rolled * 2.5, -stage.pad, stage.pad) - page.ahead) * 0.5;   // more of it on the side the page is coming from
    const at = Math.min(Math.round(page.ahead - top), Math.floor(page.tall - page.y - top - page.h - stage.pad));    // never past the foot of the page
    if (at !== page.at) canvas.style.transform = `translate3d(0, ${page.at = at}px, 0)`;
    stage.shift = at + top;
  }

  const X = (x) => x - page.w / 2;
  const Y = (y) => page.h / 2 - y;

  /* ─────────────── the visitor's hand ─────────────── */

  const hand = { x: 0, y: 0, sx: 0, sy: 0, px: 0, py: 0, heat: 0, here: false };
  if (!still) {
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      const nx = e.clientX / window.innerWidth - 0.5;
      const ny = e.clientY / window.innerHeight - 0.5;
      hand.heat = Math.min(1, hand.heat + Math.hypot(e.clientX - hand.px, e.clientY - hand.py) / 420);
      hand.x = nx; hand.y = ny; hand.px = e.clientX; hand.py = e.clientY; hand.here = true;
    }, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => { hand.here = false; hand.x = hand.y = 0; });
  }

  /* ─────────────── objects in the page ─────────────── */

  let pageKit = null;
  loadKit(`${FILES}page.glass${VER}`).then((k) => {
    pageKit = stage.addKit(k);
    places.forEach((p) => {
      if (!k.items[p.name]) return;
      p.pts = surfacePoints(k, p.name, N, 3);
      p.reach = p.inside && reach(surfacePoints(k, p.name, 400, 5), STAND[p.name] || [0, 0, 0]);
    });
    if (still) draw();
  }).catch(() => {});

  const outfit = (o) => { o.act = { x: 0, y: 0, rx: 0, ry: 0, rz: 0, grow: 1 }; o.idle = { rx: 0, ry: 0, rz: 0 }; return o; };

  function toggle(p, on) {
    p.on = on;
    p.act?.kill();
    p.act = null;
    if (!p.obj) p.obj = outfit(stage.add(pageKit, p.name, { layer: 1, dye: 1.35 }));
    if (still) { p.a = on ? 1 : 0; return; }
    if (!on) return;
    p.tl?.kill();
    p.tl = p.act = gsap.timeline();
    ENTER[p.name]?.(p.obj, p.act);
  }

  /** An object forms in about a second, or as quickly as the visitor scrolls: when its place is well on the screen it is there. */
  function form(p, at, dt) {
    if (still) return;
    if (!p.on) { p.a = Math.max(0, p.a - dt / 0.5); return; }
    const due = at > 0.5 ? span(at, 1.2, 0.74) : span(at, -0.12, 0.2);
    p.haste += ((due > p.a ? 1 : 0) - p.haste) * (1 - Math.exp(-dt * 9));            // it speeds up and slows down, but never jerks
    p.a = Math.min(1, p.a + dt * mix(1.05, 3.1, p.haste));
    p.act?.timeScale(mix(1.15, 2.6, p.haste));
  }

  document.addEventListener('yes:request-sent', () => {
    const p = places.find((q) => q.name === 'plane');
    if (still || !p?.obj || !p.on) return;
    p.tl?.kill();
    p.act = null;
    sendOff(p.obj, (p.tl = gsap.timeline()));
    swarm.p.forEach((s) => { s.alpha = 1; s.s = 14 + s.own * 16; s.x = p.obj.x; s.y = p.obj.y; s.z = p.obj.z; s.vx = 700 + s.own * 2400; s.vy = 300 + s.own2 * 1100 - 300; s.vz = (s.own - 0.5) * 900; s.kick = 2; });
  });

  function fit(o, w, h) {
    const [sx, sy] = o.item.size;
    return Math.min(w / sx, h / sy);
  }

  /** How far an object reaches from its middle (its size is 1) as it stands there turned and swaying. */
  function reach(pts, base) {
    let x = 0;
    let y = 0;
    for (const nod of [-0.1, 0.1]) {
      for (const turn of [-0.25, 0.25]) {
        const q = euler(base[0] + nod, base[1] + turn, base[2]);
        for (const v of pts) { const r = rotate(q, v); x = Math.max(x, Math.abs(r[0])); y = Math.max(y, Math.abs(r[1])); }
      }
    }
    return [x * 2.16, y * 2.16];
  }

  function pose(o, base, t, phase, x, y, z, size) {
    const s = still ? 0 : 1;
    const k = (stage.dist - z) / stage.dist;                 // keep the size asked for, whatever the depth
    o.rx = base[0] + o.act.rx + o.idle.rx + s * (Math.sin(t * 0.7 + phase) * 0.05 + hand.sy * 0.28 + (ride ? 0 : page.v * 0.1));
    o.ry = base[1] + o.act.ry + o.idle.ry + s * (Math.sin(t * 0.52 + phase * 2) * 0.12 + hand.sx * 0.5);
    o.rz = base[2] + o.act.rz + o.idle.rz + s * Math.sin(t * 0.6 + phase) * 0.02;
    o.size = size * k;
    o.grow = o.act.grow;
    o.x = (x + o.act.x * size) * k;
    o.y = (y + o.act.y * size + s * Math.sin(t * 0.9 + phase) * size * 0.022) * k;
    o.z = z;
  }

  /** A1 … C1 stand under their steps, wherever the steps have turned. */
  const names = [...document.querySelectorAll('.lt-steps [data-rung]')];
  function rungs(q) {
    const o = q.obj;
    const turn = euler(o.rx, o.ry, o.rz);
    const s = o.size * o.grow;
    names.forEach((el, i) => {
      const v = rotate(turn, [(i - 2) * 0.421, -0.86, 0]);
      const k = stage.dist / (stage.dist - (o.z + v[2] * s));
      const x = (o.x + v[0] * s) * k + page.w / 2 - (q.box.x - q.box.w / 2);
      const y = page.h / 2 - (o.y + v[1] * s) * k - (q.box.y - page.y - q.box.h / 2);
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, 0)`;
      el.style.opacity = smooth(span(q.a, 0.5 + i * 0.06, 0.75 + i * 0.06)).toFixed(3);
    });
  }

  /** Sends piece i onto the surface of an object; it vanishes as the object fills in. */
  function onto(i, g, o, pts, a, unit) {
    const q = euler(o.rx, o.ry, o.rz);
    const v = rotate(q, pts[i]);
    const s = o.size * o.grow;
    g.x = o.x + v[0] * s;
    g.y = o.y + v[1] * s;
    g.z = o.z + v[2] * s;
    g.s = unit * (1 - smooth(span(a, 0.35, 0.95)));
    g.k = 1.1 + a * 1.6;
  }

  /* ─────────────── frosted panes ───────────────
     A CSS backdrop-filter would blur the moving picture again for every card
     on every frame; here one small soft copy of it serves them all, and the
     edges of the panes bend it like real glass. Only with a mouse: phones have
     enough to do. */

  let panes = [];
  const inView = frosty && new IntersectionObserver((list) => list.forEach((e) => { const p = panes.find((x) => x.el === e.target); if (p) p.near = e.isIntersecting; }));

  function findPanes() {
    if (!frosty) return;
    const known = new Map(panes.map((p) => [p.el, p]));
    panes = [...document.querySelectorAll(PANES)].map((el) => {
      const style = getComputedStyle(el);
      const p = known.get(el) || { el, near: false };
      if (!known.has(el)) inView.observe(el);
      p.on = style.getPropertyValue('--frost').trim() === '1';
      p.r = parseFloat(style.borderTopLeftRadius) || 0;
      const spot = el.querySelector('[data-glass]');         // the pane is clear in front of its object
      p.clear = spot ? spot.offsetTop + spot.offsetHeight : 0;
      return p;
    });
    known.forEach((p, el) => { if (!el.isConnected) inView.unobserve(el); });
  }

  /** What GSAP has faded, the frost fades too. */
  const seen = (el) => {
    let a = 1;
    for (let n = el, i = 0; n && i < 3; n = n.parentElement, i++) {
      if (n.style.visibility === 'hidden') return 0;
      if (n.style.opacity !== '') a *= Number(n.style.opacity);
    }
    return a;
  };

  function frost() {
    if (!frosty) return;
    stage.hand.x = hand.px;
    stage.hand.y = hand.py;
    stage.hand.w += ((hand.here ? 1 : 0) - stage.hand.w) * 0.08;
    stage.panes.length = 0;
    for (const p of panes) {
      if (!p.near || !p.on) continue;
      const a = seen(p.el);
      if (a < 0.02) continue;
      const b = p.el.getBoundingClientRect();
      if (b.width < 2 || b.bottom < 0 || b.top > page.vh || b.right < 0 || b.left > page.w) continue;
      stage.panes.push({ x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width - 1, h: b.height - 1, r: p.r, a, clear: p.clear });
    }
  }

  /* ─────────────── photos the glass passes in front of ───────────────
     With a mouse they are drawn here too, so glass bends them. On a phone they
     stay in the page. */

  const photos = frosty ? [...document.querySelectorAll('[data-picture]')].map((el) => ({ el, kind: SHUT[el.dataset.picture], pan: Number(el.dataset.pan) || 0, box: null, pic: null })) : [];
  photos.forEach((p) => {
    const img = p.el.querySelector('img');
    const come = new IntersectionObserver(([en]) => {
      if (!en.isIntersecting) return;
      come.disconnect();
      picture(img.currentSrc || img.src).then((ready) => {
        p.pic = stage.addPicture(ready);
        p.el.classList.add('is-drawn');
      }).catch(() => {});
    }, { rootMargin: '120% 0px' });
    come.observe(p.el);
  });

  function hang(p, y) {
    const { pic, box } = p;
    const at = (box.y - y) / page.vh;
    const near = (box.y - box.h / 2 - y) / page.vh;
    pic.alpha = near < 1.1 && at > -0.7 ? 1 : 0;
    if (!pic.alpha) return;
    const t = smooth(span(near, 0.96, 0.36));
    pic.x = X(box.x);
    pic.y = Y(box.y - y);
    pic.w = box.w;
    pic.h = box.h;
    pic.shut = p.kind.map((c, i) => c * (1 - t) * (i % 2 ? box.w : box.h));
    pic.r = mix(150, 36, t);
    pic.zoom = mix(1.32, 1.07, t);
    pic.pan = p.pan + (at - 0.5) * 0.5;
    pic.wave = clamp(page.v * 0.045, -0.09, 0.09);
    pic.shadow = 0.3 * t;
  }

  /* ─────────────── the test ─────────────── */

  /** The whole picture swells through a lens and calms down. */
  function ripple(bend, split, delay = 0) {
    gsap.killTweensOf(stage.lens);
    gsap.timeline({ delay }).to(stage.lens, { bend, split, duration: 0.14, ease: 'sine.out' }).to(stage.lens, { bend: 0, split: 0, duration: 0.95, ease: 'power2.out' });
  }

  const quiz = makeQuiz();

  function makeQuiz() {
    const section = $('#level-test');
    const spot = section?.querySelector('.lt-stage');
    const wordEl = section?.querySelector('.lt-word');
    const q = { on: false, index: -1, done: 0, obj: null, box: null, word: null, spin: 0, spinTo: 1, swell: 1, t: 0, end: 0, kit: null, order: null };
    const store = new Map();
    let loading = null;

    q.load = () => {
      loading ??= loadKit(`${FILES}quiz.glass${VER}`).then((k) => { q.kit = stage.addKit(k); }).catch(() => { loading = null; });
      return loading;
    };
    q.measure = () => {
      q.box = spot?.offsetParent ? pageBox(spot) : null;
      q.word = wordEl?.offsetParent ? pageBox(wordEl) : null;
    };

    const get = (name) => {
      let o = store.get(name);
      if (!o) {
        o = outfit(stage.add(q.kit, name, { layer: 1, dye: 1.3 }));
        store.set(name, o);
      }
      return o;
    };
    const reset = (o) => {
      gsap.killTweensOf([o, o.act, ...o.parts]);
      Object.assign(o.act, { x: 0, y: 0, rx: 0, ry: 0, rz: 0, grow: 1 });
      o.parts.forEach((p) => Object.assign(p, { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, grow: 1 }));
      if (o.name === 'pencil') o.parts[1].grow = 0;
      if (o.name === 'stamp') o.parts[2].grow = 0;
    };
    const show = (name) => {
      if (!q.kit) { q.load().then(() => { if (q.on && q.want === name) show(name); }); q.want = name; return; }
      q.want = name;
      const old = q.obj;
      const o = get(name);
      if (old === o) return;
      if (old) gsap.to(old, { melt: 1, duration: still ? 0 : 0.42, ease: 'power1.in', overwrite: true, onComplete: () => { old.alpha = 0; } });
      reset(o);
      q.obj = o;
      o.alpha = 1;
      o.melt = 1;
      if (still) { o.melt = 0; draw(); return; }
      gsap.to(o, { melt: 0, duration: 0.85, ease: 'power2.out', delay: old ? 0.12 : 0.35 });
      gsap.fromTo(o.act, { grow: 0.72, ry: -0.9 }, { grow: 1, ry: 0, duration: 1, ease: 'back.out(1.5)', delay: old ? 0.12 : 0.35 });
    };

    /** A given answer: the object acts, three pieces fly from it into the word. */
    const answer = ({ index, option, x, y, answered }) => {
      const fresh = answered > q.done;
      const from = Math.round((q.done / QUIZ.length) * N);
      q.done = answered;
      if (still) { draw(); return; }
      const px = X(x);
      const py = Y(y);
      if (fresh) {
        for (let i = from; i < Math.round((answered / QUIZ.length) * N); i++) {
          const p = swarm.p[i];
          Object.assign(p, { x: px + (Math.random() - 0.5) * 60, y: py + (Math.random() - 0.5) * 24, z: 60, vx: (Math.random() - 0.2) * 900, vy: 500 + Math.random() * 700, vz: 500, kick: 2.4 });
        }
      }
      // each letter stirs the air its own way
      const c = q.obj || { x: 0, y: 0 };
      if (option === 0) q.spin = 7;
      else if (option === 1) swarm.p.forEach((p, i) => { if (i >= from) p.vy += 700 + Math.random() * 900; });
      else if (option === 2) swarm.shove(c.x, c.y, 0, 1500, 520, Math.round((q.done / QUIZ.length) * N));
      else { q.spin = -6; swarm.p.forEach((p, i) => { if (i >= from) p.vy -= 500 + Math.random() * 700; }); }
      gsap.fromTo(sky.wave, { w: 0.55, r: 0.05 }, { w: 0, r: 1.1, duration: 1.1, ease: 'power2.out', overwrite: true });
      sky.wave.x = px / page.h;
      sky.wave.y = py / page.h;
      ripple(0.2, 0.045);
      const o = q.obj;
      if (o && QUIZ[index] === o.name) {
        reset(o);
        o.melt = 0;
        const tl = gsap.timeline();
        ANSWER[o.name]?.(o, tl);
      }
    };

    document.addEventListener('yes:lt-question', (e) => {
      const { index, answered } = e.detail;
      const start = !q.on;
      q.on = true;
      q.index = index;
      q.done = answered;
      q.end = 0;
      if (start) requestAnimationFrame(measure);
      q.moving = performance.now() + 1300;                   // the card may be changing its width
      show(QUIZ[index]);
    });
    document.addEventListener('yes:lt-answer', (e) => answer(e.detail));
    // the word is whole: it flies to the middle, beats once and lights the screen up
    document.addEventListener('yes:lt-finish', () => {
      q.done = QUIZ.length;
      q.end = 1;
      q.moving = performance.now() + 400;
      measure();
      show('cap');
      if (still) return;
      swarm.p.forEach((p) => { p.vx += (p.own - 0.5) * 900; p.vy += 300 + p.own2 * 900; p.kick = 0.7; });
      ripple(0.16, 0.04, 1.95);
      gsap.fromTo(sky.wave, { w: 0, r: 0.1, x: 0, y: -0.05 }, { w: 1, r: 1.5, duration: 0.75, delay: 1.95, ease: 'power2.in', overwrite: true, onComplete: () => gsap.to(sky.wave, { w: 0, duration: 0.8 }) });
    });
    document.addEventListener('yes:lt-leave', () => {
      q.on = false;
      q.want = null;
      if (q.obj) { const o = q.obj; q.obj = null; gsap.to(o, { melt: 1, duration: still ? 0 : 0.4, overwrite: true, onComplete: () => { o.alpha = 0; } }); }
      requestAnimationFrame(measure);
    });

    /** Where a piece is while the test runs. */
    q.goal = (i, g, p) => {
      const at = q.obj;
      const built = i < Math.round((q.done / QUIZ.length) * N);
      if (built && q.word) {
        inWord(swarm, i, g, word, 0);
        g.k = q.end ? 1.9 : 0.55;
        rest(i, g, p);
        return;
      }
      const cx = at ? at.x : 0;
      const cy = at ? at.y : 0;
      const R = at ? at.size : 200;
      const a = (i / N) * TAU + q.turn;
      const r = R * (1.12 + p.own * 0.34);
      g.x = cx + Math.cos(a) * r;
      g.y = cy + Math.sin(a) * r * 0.3 + Math.sin(a * 2 + p.own2 * 6) * R * 0.1 - R * 0.1;
      g.z = Math.sin(a) * r * -0.8;
      g.s = R * (0.085 + p.own2 * 0.07);
      g.k = 0.42;
    };
    q.turn = 0;
    return q;
  }

  /* ─────────────── light ─────────────── */

  const sky = { now: MOODS.home, wave: { x: 0, y: 0, r: 0.2, w: 0 } };

  function light(t, dt) {
    const c = page.y + page.vh * 0.5;
    let want = sections[0] ? MOODS[sections[0].light] : MOODS.home;
    for (let i = 1; i < sections.length; i++) {
      const edge = sections[i].top;
      want = blend(want, MOODS[sections[i].light], smooth(span(c, edge - page.vh * 0.32, edge + page.vh * 0.32)));
    }
    if (quiz.on) want = blend(want, testMood(quiz.index / (QUIZ.length - 1)), inTest());
    sky.now = still ? want : blend(sky.now, want, 1 - Math.exp(-dt * 3.2));
    stage.sky.top = sky.now.top;
    stage.sky.low = sky.now.low;
    const wide = clamp(page.w / page.h, 0.55, 1.8) / 1.6;
    sky.now.blobs.forEach((b, i) => {
      const o = stage.sky.blobs[i];
      const s = still ? 0 : 1;
      o.tone = b.tone;
      o.x = b.x * wide + s * (Math.sin(t * (0.11 + i * 0.021) + i * 1.7) * 0.1 + (i === 5 ? hand.sx * 0.9 * (page.w / page.h) : hand.sx * -0.06 * (i % 3)));
      o.y = b.y + s * (Math.cos(t * (0.13 + i * 0.017) + i) * 0.08 + (i === 5 ? -hand.sy * 0.8 : 0));
      o.r = b.r;
      o.w = b.w;
    });
  }

  const inTest = () => {
    const s = sections.find((x) => x.id === 'level-test');
    if (!s) return 0;
    const m = page.y + page.vh * 0.5;
    return smooth(span(m, s.top - page.vh * 0.1, s.top + page.vh * 0.3)) * (1 - smooth(span(m, s.end - page.vh * 0.3, s.end + page.vh * 0.1)));
  };

  /* ─────────────── one frame ─────────────── */

  const word = { x: 0, y: 0, z: -160, unit: 100, rx: 0, ry: 0, rz: 0 };
  let burst = 0;
  let mode = 'hero';
  let lead = null;
  let apart = 1;                       // how far below its place the last word still is, in screens

  /** A piece of the word at home: under the whole glass it neither moves nor shows. */
  function rest(i, g, p) {
    g.layer = weld.seat === 'hero' ? null : 1;
    if (weld.w === 1 && p.off < 0.02) g.hard = true;
    g.alpha = p.alpha = weld.whole ? 0 : 1;
  }

  /** Puts the word where the page has it at this moment. */
  function seat(name, p, past, t) {
    const s = still ? 0 : 1;
    word.rz = 0;
    if (name === 'hero') {
      const depth = -0.13 * page.w;
      const k = (stage.dist - depth) / stage.dist;
      word.z = depth;
      word.unit = (hero.word.w / WORD) * k * (1 + p * 0.16);
      word.x = X(hero.word.x) * k;
      word.y = (Y(hero.word.y - past) + p * page.h * 0.05) * k;
      word.rx = hand.sy * 0.22 + s * Math.sin(t * 0.6) * 0.025;
      word.ry = hand.sx * 0.42 + s * Math.sin(t * 0.43) * 0.05;
    } else if (name === 'finale' && finale) {
      word.z = 0;
      word.unit = finale.w / WORD;
      word.x = X(finale.x);
      word.y = Y(finale.y - page.y);
      word.rx = hand.sy * 0.25 + s * Math.sin(t * 0.6) * 0.03;
      word.ry = hand.sx * 0.5 + s * Math.sin(t * 0.43) * 0.07;
    } else if (name === 'quiz' && quiz.word) {
      const k = (stage.dist - 30) / stage.dist;
      word.z = 30;
      word.unit = (quiz.word.w / WORD) * k;
      word.x = X(quiz.word.x) * k;
      word.y = Y(quiz.word.y - page.y) * k;
      word.rx = hand.sy * 0.2;
      word.ry = hand.sx * 0.4 + s * Math.sin(t * 0.5) * 0.1;
    } else return false;
    return true;
  }

  swarm.goal = (i, g, p) => {
    if (mode === 'hero') {
      inWord(swarm, i, g, word, burst);
      g.k = 5;
      rest(i, g, p);
      if (burst < 0.02 && hand.heat > 0.01 && hand.here) {          // glass under the visitor's hand
        const k = (stage.dist - word.z) / stage.dist;
        const dx = g.x - X(hand.px) * k;
        const dy = g.y - Y(hand.py) * k;
        const d = Math.hypot(dx, dy) || 1;
        const f = Math.exp(-(d * d) / (word.unit * word.unit * 1.5)) * hand.heat;
        if (f > 0.004) {
          g.x += (dx / d) * f * word.unit * 0.42;
          g.y += (dy / d) * f * word.unit * 0.42;
          g.z += f * word.unit * (0.5 + p.own * 1.1);
          g.q = qmul(qaxis(...p.axis, f * (0.5 + p.own2)), g.q);
          g.k = 1.6;
          g.hard = false;
        }
      }
      return;
    }
    if (mode === 'quiz') { quiz.goal(i, g, p); return; }
    if (mode === 'finale') {                                        // they close in as its place comes up the screen, the first letter first
      inWord(swarm, i, g, word, 0.26 * smooth(span(apart, 0.76 - 0.16 * weld.spots[i].from, 1.12)));
      g.k = 1.7 + p.own * 0.5;
      const k = (stage.dist - g.z) / stage.dist;                    // until then they wait below, never over the words of the form
      const roof = Y(finale.top - page.y) * k - weld.spots[i].r * logo.item.scale * g.s;
      if (g.y > roof) g.y = roof - (g.y - roof) * 0.3;
      rest(i, g, p);
      return;
    }
    if (lead) { onto(i, g, lead.obj, lead.pts, lead.a, lead.obj.size * 0.34); return; }
    // on the way: a loose stream down both sides of the page, never over its words
    const side = i % 2 ? 1 : -1;
    const depth = -420 + p.own * 520;
    const k = (stage.dist - depth) / stage.dist;
    const run = ((p.own2 * 1.5 + i / N - (page.y / page.h) * (0.16 + p.own * 0.2)) % 1.3 + 1.3) % 1.3;
    g.s = Math.min(page.w, 1300) * (0.022 + p.own * 0.03);
    const inside = Math.min(26, page.side - 4 - (weld.spots[i].r * logo.item.scale * g.s) / k);
    g.x = side * (page.w * 0.5 - inside + p.own2 * Math.min(60, page.side)) * k;
    g.y = (run - 0.65) * page.h * k;
    g.z = depth;
    g.k = 0.3;
    if (ride) {                                                     // here they hang in the page and pass with it; one that has left above comes in again below
      const round = page.lane * page.h * k;
      g.y = ((p.own2 * 1.5 + i / N + page.past / page.h) % page.lane) * page.h * k - round / 2;
      if (Math.abs(g.y - p.y) > round * 0.65) p.y += Math.sign(g.y - p.y) * round;
    }
  };

  function draw(now = performance.now(), dt = 0.016) {
    const t = still ? 0 : now / 1000;
    const y = window.scrollY;
    const moved = y - page.y;
    const v = moved / Math.max(dt, 0.004) / page.vh;
    page.v += (clamp(v, -4, 4) - page.v) * (1 - Math.exp(-dt * 7));
    page.y = y;
    const e = 1 - Math.exp(-dt * 4.5);
    hand.sx += (hand.x - hand.sx) * e;
    hand.sy += (hand.y - hand.sy) * e;
    hand.heat *= Math.exp(-dt * 1.7);
    stage.eye.x = hand.sx * page.w * 0.09;
    stage.eye.y = -hand.sy * page.h * 0.09;
    stage.spin = hand.sx * 0.05 + (still ? 0 : Math.sin(t * 0.13) * 0.02);

    // ── the first screen ──
    const p = clamp(y / hero.end);
    const past = Math.max(0, y - hero.end);
    const rolled = past - page.past;                         // what the page has moved under a finger; the first screen stands still meanwhile
    page.past = past;
    if (ride) carry(rolled);
    const heroOn = p < 0.8;
    apart = finale ? (finale.y - y) / page.vh : 9;
    const testing = quiz.on && inTest() > 0.35;
    // the pieces hang around the student for most of the way, then rush past
    burst = Math.max(smooth(span(p, 0.06, 0.62)) * 0.17 + span(p, 0.5, 0.86) ** 2 * 0.5, hero.intro * 0.62);
    const ph = stage.photo;
    if (past < page.vh) {
      const b = hero.photo;
      const s = 1 + p * 0.1;
      ph.alpha = hero.rise * (1 - smooth(span(p, 0.6, 0.86)));
      ph.w = b.w * s;
      ph.h = b.h * s;
      ph.x = X(b.x);
      ph.y = Y(b.y - past) - (1 - hero.rise) * 60 - p * page.h * 0.05;
      ph.turnX = still ? 0 : hand.sx * 0.05 + Math.sin(t * 0.55) * 0.006;
      ph.turnY = still ? 0 : hand.sy * 0.022 + Math.sin(t * 0.9) * 0.0035;
      ph.light = 0.32 + p * 0.5;
    } else ph.alpha = 0;
    const f = stage.sky.flare;
    const burn = smooth(span(p, 0.5, 0.86)) * (1 - smooth(span(y - hero.end * 0.86, 0, page.vh * 0.7)));
    if (sky.wave.w > 0.002) Object.assign(f, sky.wave);
    else if (weld.glow > 0.01 && burn < 0.01) {                // the seam lights up what is behind it
      const k = stage.dist / (stage.dist - word.z) / page.h;
      f.x = (word.x + ((weld.x - 0.5) / SEAM[0]) * logo.size) * k; f.y = word.y * k; f.r = 0.2; f.w = weld.glow * 0.55;
    } else { f.x = 0; f.y = mix(0.04, -0.3, burn) + past / page.h; f.r = mix(0.2, 1.25, burn); f.w = burn * 0.96; }

    // ── objects of the page ──
    lead = null;
    let best = 9;
    for (const q of places) {
      if (!q.box || !q.pts) { if (q.obj) q.obj.alpha = 0; continue; }
      const at = (q.box.y - y) / page.vh;
      const want = !testing && p > 0.74 && at > (q.on ? 0.02 : 0.08) && at < (q.on ? 1.3 : 1.2);
      if (want !== q.on) toggle(q, want);
      if (!q.obj) continue;
      form(q, at, dt);
      q.obj.alpha = q.a > 0.02 ? 1 : 0;
      if (!q.obj.alpha) continue;
      q.obj.melt = 1 - smooth(span(q.a, 0.25, 1));
      const size = q.reach ? Math.min(q.box.w / q.reach[0], q.box.h / q.reach[1]) : fit(q.obj, q.box.w, q.box.h);
      if (!still) IDLE[q.name]?.(q.obj, t);
      pose(q.obj, STAND[q.name] || [0, 0, 0], t, q.phase, X(q.box.x), Y(q.box.y - y) + (ride || q.reach ? 0 : (0.5 - at) * 46), 60, size * (0.9 + 0.1 * q.a));
      const need = Math.abs(at - 0.6) + (q.a > 0.92 ? 1 : 0);          // the pieces go where something is still forming
      if (q.on && need < best) { best = need; lead = q; }
      if (q.name === 'steps') rungs(q);
    }

    photos.forEach((q) => { if (q.pic && q.box) hang(q, y); });

    // ── the test ──
    if (quiz.on && quiz.moving > now) quiz.measure();
    if (quiz.obj && quiz.box) {
      const o = quiz.obj;
      const b = quiz.box;
      const base = POSE[o.name] || [0.2, -0.45, 0, 1];
      if (!still) IDLE[o.name]?.(o, t);
      pose(o, base, t, 1, X(b.x), Y(b.y - y), 40, fit(o, b.w, b.h) * base[3] * 0.86);
      const seen = testing || still ? 1 : 0;
      if (!seen && o.alpha) o.alpha = Math.max(0, o.alpha - dt * 4);
      else if (seen && o.melt < 1) o.alpha = 1;
      quiz.spin *= Math.exp(-dt * 1.8);
      quiz.turn += (0.22 + quiz.spin) * dt;
    }

    // ── the word: in the first screen, at the end of the test and at the foot of the page it grows whole ──
    mode = testing ? 'quiz' : apart < 1.1 ? 'finale' : heroOn ? 'hero' : 'travel';
    const at = mode !== 'travel' ? mode : weld.w > 0 ? weld.seat : null;
    if (mode !== 'travel' && mode !== weld.seat) weld.move(mode);
    const stands = at && seat(at, p, past, t);
    if (still) {
      weld.stand(word, stands && mode !== 'travel' && (mode !== 'quiz' || quiz.end));
      swarm.shown[0] = swarm.shown[1] = false;
    } else {
      const along = ride ? rolled : mode === 'finale' || mode === 'quiz' || (mode === 'travel' && lead) ? moved : 0;
      if (Math.abs(along) < page.h * 0.8) swarm.carry(along);
      swarm.step(dt, t);
      if (!stands) { if (weld.seat) weld.move(null); logo.alpha = 0; }
      else weld.step(dt, word, mode === 'hero' ? 1 - smooth(span(p, 0.004, 0.05)) : mode === 'finale' || (mode === 'quiz' && quiz.end) ? 1 : 0);
    }

    if (!ride && !gsap.isTweening(stage.lens)) {
      stage.lens.bend = clamp(page.v * 0.09, -0.22, 0.22);
      stage.lens.split = Math.min(0.09, Math.abs(page.v) * 0.035);
    }
    light(t, dt);
    frost();
    stage.render();
  }

  /* ─────────────── keeping it smooth ─────────────── */

  let last = performance.now();
  let slow = 0;
  let count = 0;
  let sum = 0;
  let alive = true;
  let coarser = false;
  let limit = 25;                                            // a mean frame longer than this, in ms, is too long

  function tick() {
    if (!alive) return;
    const now = performance.now();
    const gap = now - last;
    last = now;
    if (coarser) { coarser = false; stage.quality *= 0.8; stage.resize(); }      // right before drawing: a new size empties the canvas
    draw(now, Math.min(gap / 1000, 0.07));
    if (gap < 250) {                                         // a tab left alone is not a slow machine
      sum += gap;
      if (++count === 45) {
        const mean = sum / count;
        sum = count = 0;
        if (mean > limit) {
          if (stage.quality > 0.55) coarser = true;
          else if (mean > 45 && ++slow > 3) lower();
        } else slow = 0;
      }
    }
  }

  function lower() {                                         // too much for this machine: back to the plain page
    alive = false;
    gsap.ticker.remove(tick);
    if (rail) rail.hidden = true;                            // the page gets shorter: nothing may hold it open
    document.documentElement.classList.remove('stage-on', 'stage-frost');
    document.documentElement.classList.add('stage-off');
    document.dispatchEvent(new CustomEvent('yes:stage-off'));
  }
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lower(); });

  // a slow connection: the page is already open and the student is already there, only the word is still to come
  if (document.documentElement.classList.contains('is-open')) hero.rise = 1;

  measure();
  let again = 0;
  const later = () => { clearTimeout(again); again = setTimeout(() => { measure(); if (still) draw(); }, 80); };
  window.addEventListener('resize', later);
  new ResizeObserver(() => { page.tall = document.body.offsetHeight; later(); }).observe(document.body);
  document.fonts?.ready.then(later);

  const beat = beats();
  if (beat > 28 && beat < 45) limit = 45;                    // not slow, only saving: a coarser picture would not make it quicker
  draw();
  document.documentElement.classList.add('stage-on');
  document.documentElement.classList.toggle('stage-frost', frosty);
  if (still) {
    window.addEventListener('scroll', () => requestAnimationFrame(() => draw()), { passive: true });
  } else gsap.ticker.add(tick);

  // the test's objects are fetched when the visitor comes near it
  const near = document.getElementById('level-test');
  if (near) {
    const watch = new IntersectionObserver(([en]) => { if (en.isIntersecting) { quiz.load(); watch.disconnect(); } }, { rootMargin: '120% 0px' });
    watch.observe(near);
  }

  return {
    stage, swarm, hero, page, quiz, places, measure, hand, draw,
    /** The word gathers and the student steps in. */
    intro() {
      if (still) { hero.intro = 0; hero.rise = 1; return null; }
      const tl = gsap.timeline();
      tl.to(hero, { intro: 0, duration: 2.1, ease: 'power3.inOut' }, 0)
        .to(hero, { rise: 1, duration: 1.3, ease: 'power3.out' }, 0.45);
      return tl;
    },
    shove: (x, y, power = 1400, reach = 380) => swarm.shove(X(x), Y(y), 0, power, reach),
    get mode() { return mode; },
  };
}

export default { raiseStage };
