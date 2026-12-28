/**
 * How the page itself moves (the glass behind it is src/modules/stage).
 *
 * GSAP + ScrollTrigger. Everything is on the page and readable without this
 * file; it only adds movement, and does nothing for visitors who asked their
 * system for less of it. Headings are cut into lines by SplitText and put
 * back together when the language changes, because lang.js rewrites them.
 *
 * @module ui/motion
 */
import { raiseStage } from '../stage/index.js?v=20261228';
import { scrollToTarget } from './smooth-scroll.js?v=20261228';

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

let gsap;
let ScrollTrigger;
let show = null;

/* ─────────────── what comes in with the scroll ───────────────
   How far a thing has come in follows from where it is on the screen, so
   however fast the visitor scrolls, it is ready in time; when they stop
   half-way, a clock finishes it. Places are read live: a late list or picture
   cannot make them stale. */

const coming = new Map();            // element → { make, tl, p … }
const onStage = new Set();           // those near the screen now
let watcher = null;

/**
 * @param {Element} el     its top edge says how far it has come
 * @param {Function} make  builds the movement, a paused timeline
 * @param {Object} when    from/to: the top edge at the start and at the end (1 is the
 *   foot of the screen); clock: seconds it needs by itself; early: built at once,
 *   not when it comes near; done: called at the end
 */
function come(el, make, { from = 1, to = 0.68, clock = 0.95, early = false, done } = {}) {
  if (!el) return;
  watcher ??= new IntersectionObserver((list) => list.forEach((e) => {
    const c = coming.get(e.target);
    if (!c) return;
    if (!e.isIntersecting) { onStage.delete(c); return; }
    c.tl ??= c.make();
    onStage.add(c);
  }), { rootMargin: '40% 0px' });
  if (!coming.size) gsap.ticker.add(follow);
  const c = { el, make, from, to, clock, done, p: 0, tl: early ? make() : null };
  c.late = el.getBoundingClientRect().top < window.innerHeight * from;      // it is on the screen already: only the clock counts
  coming.set(el, c);
  watcher.observe(el);
}

function follow(time, delta) {
  if (!onStage.size) return;
  const vh = window.innerHeight;
  for (const c of onStage) c.top = c.el.getBoundingClientRect().top / vh;
  for (const c of onStage) {
    if (c.top > c.from) continue;
    const due = c.late ? 0 : Math.min(1, (c.from - c.top) / (c.from - c.to));
    c.p = Math.min(1, Math.max(c.p + delta / 1000 / c.clock, c.p + (due - c.p) * (1 - Math.exp(-delta / 45))));
    if (c.p > 0.995) arrive(c);
    else c.tl.progress(c.p);
  }
}

function arrive(c) {
  c.tl?.progress(1).kill();
  c.done?.();
  onStage.delete(c);
  coming.delete(c.el);
  watcher.unobserve(c.el);
  if (!coming.size) gsap.ticker.remove(follow);
}

/* ─────────────── headings: line by line out of the light ─────────────── */

const cut = new Map();

function split(el) {
  cut.get(el)?.revert();
  const t = window.SplitText.create(el, { type: 'lines', mask: 'lines', linesClass: 'line' });
  cut.set(el, t);
  return t;
}

function headings() {
  $$('[data-split]').forEach((el) => {
    el.style.visibility = 'hidden';
    come(el, () => {
      const { lines } = split(el);
      el.style.visibility = '';
      return gsap.timeline({ paused: true }).fromTo(lines, { yPercent: 112, rotate: 2.5 }, { yPercent: 0, rotate: 0, duration: 1, ease: 'power3.out', stagger: 0.14, transformOrigin: '0 100%' });
    }, { from: 0.99, to: 0.76, clock: 0.9, done: () => { el.style.visibility = ''; cut.get(el)?.revert(); cut.delete(el); } });
  });
}

/* ─────────────── first screen ─────────────── */

function firstScreen() {
  const copy = $('.hero-copy');
  const side = $('.hero-side');
  if (!copy) return null;
  const parts = [...copy.children, ...side.children];
  gsap.set(parts, { autoAlpha: 0, y: 34 });
  const enter = gsap.timeline({ paused: true });
  enter.to(parts, { autoAlpha: 1, y: 0, duration: 1.1, ease: 'expo.out', stagger: 0.09 });

  // (the ends lie past the page: at its very last pixel a trigger that ends there lets go)
  ScrollTrigger.create({ trigger: '#results', start: 'top 45%', end: '+=99999', toggleClass: { targets: document.documentElement, className: 'past-hero' } });
  // over the dark foot of the page the header needs a whiter glass
  ScrollTrigger.create({ trigger: '.glass-footer', start: 'top 130px', end: '+=99999', toggleClass: { targets: document.documentElement, className: 'over-footer' } });

  // the words leave upwards while the glass takes over; on a phone they stand on one pane and leave with it
  const leave = gsap.timeline({ scrollTrigger: { trigger: '#home', start: 'top top', end: '+=70%', scrub: 0.25 } });
  if (window.matchMedia('(max-width: 599.98px), (max-width: 900px) and (min-height: 560.02px)').matches) {
    leave.to('.hero-grid', { y: -90, scale: 0.94, autoAlpha: 0, ease: 'power1.in', duration: 0.5 }, 0.06);
  } else {
    leave.to(copy, { y: -150, autoAlpha: 0, ease: 'power1.in' }, 0.12)
      .to(side, { y: -230, autoAlpha: 0, ease: 'power1.in' }, 0.12)
      .to('.hero-cue', { autoAlpha: 0, duration: 0.12 }, 0);
  }
  return enter;
}

/* ─────────────── the story: words light up as they are read ─────────────── */

function story() {
  const el = $('.about-story');
  if (!el) return;
  const make = () => {
    cut.get(el)?.revert();
    ScrollTrigger.getById('story')?.kill();
    const t = window.SplitText.create(el, { type: 'words' });
    cut.set(el, t);
    gsap.fromTo(t.words, { opacity: 0.16 }, {
      opacity: 1, stagger: 0.05, ease: 'none',
      scrollTrigger: { id: 'story', trigger: el, start: 'top 88%', end: 'bottom 60%', scrub: 0.15 },
    });
  };
  make();
  return make;
}

/* ─────────────── sections ─────────────── */

const CLEAN = 'transform,opacity,visibility';
/** One movement from nothing to its place, length 1 (the scroll decides how long it really takes). */
const from = (what, vars) => () => gsap.timeline({ paused: true }).from(what, { autoAlpha: 0, duration: 1, ease: 'power3.out', clearProps: CLEAN, ...vars });

function sections() {
  // the building: a slit of light opens into the photo, which drifts inside its frame
  const frame = $('.about-photo-frame');
  if (frame) {
    gsap.fromTo(frame, { clipPath: 'inset(46% 8% 46% 8% round 200px)' }, {
      clipPath: 'inset(0% 0% 0% 0% round 36px)', ease: 'none',
      scrollTrigger: { trigger: '.about-photo', start: 'top 96%', end: 'top 40%', scrub: true },
    });
    gsap.fromTo('.about-photo-frame img', { yPercent: -13 }, { yPercent: 0, ease: 'none', scrollTrigger: { trigger: frame, start: 'top bottom', end: 'bottom top', scrub: true } });
    const years = $('.about-photo figcaption strong');
    const n = { v: 0 };
    come(frame, () => from('.about-photo figcaption', { x: -60, ease: 'back.out(1.5)' })()
      .to(n, { v: 10, duration: 1, ease: 'power1.out', onUpdate: () => { years.textContent = `${Math.round(n.v)}+`; } }, 0), { from: 0.62, to: 0.3, clock: 1.1, early: true });
  }

  // three panes swing in like doors, one after another
  come($('.about-trio'), from('.about-trio .pane', {
    rotationY: (i) => [46, 0, -46][i], rotationX: (i) => (i === 1 ? -46 : 0), z: -240, transformPerspective: 1100, transformOrigin: '50% 100%', stagger: 0.12,
  }), { to: 0.62, clock: 1.1, early: true });

  // contact: the photo grows out of the corner the telephone stands in
  gsap.fromTo('.reach-photo', { clipPath: 'inset(58% 6% 4% 58% round 120px)' }, {
    clipPath: 'inset(0% 0% 0% 0% round 36px)', ease: 'none', scrollTrigger: { trigger: '.reach-visual', start: 'top 94%', end: 'top 40%', scrub: true },
  });
  gsap.fromTo('.reach-photo img', { yPercent: -10 }, { yPercent: 0, ease: 'none', scrollTrigger: { trigger: '.reach-visual', start: 'top bottom', end: 'bottom top', scrub: true } });
  come($('.reach-list'), from('.reach-list li', { x: 50, stagger: 0.09 }), { from: 0.99, to: 0.74, clock: 0.9, early: true });

  // the form is laid down like a sheet of glass
  come($('.ask'), from('.ask .callback-form', { rotationX: -34, y: 110, transformPerspective: 1300, transformOrigin: '50% 100%' }), { to: 0.6, clock: 0.95, early: true });

  // the test's intro: the sample card is dealt onto the page
  come($('.lt-intro-visual'), from('.lt-preview', { x: -120, y: 60, rotation: -22, clearProps: 'all' }), { to: 0.64, early: true });

  come($('.finale h2'), from('.finale h2, .finale .cta-buttons', { y: 44, stagger: 0.14 }), { to: 0.8, clock: 0.9, early: true });

  $$('.lead').forEach((el) => come(el, from(el, { y: 22 }), { from: 0.99, to: 0.78, clock: 0.8, early: true }));
}

/** Cards that arrive with the data: a dealt hand of groups, voices from all sides. */
export function dealCards() {
  if (!gsap || calm()) return;
  const deal = (section, vars) => {
    const slides = $$(`${section} .swiper-slide`).slice(0, 5);
    if (slides.length) come($(`${section} .swiper`), from(slides, { stagger: 0.05, ...vars }), { from: 1.04, to: 0.78, clock: 0.9, early: true });
  };
  deal('#groups', { x: (i) => 260 - i * 330, y: 140, rotation: (i) => (i - 1) * 9, scale: 0.86 });
  deal('#feedbacks', { y: (i) => [150, 260, 90, 200, 120][i % 5], scale: 0.7, transformOrigin: '20% 0%' });
  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) $$('#groups .group-slide').forEach(tilt);
}

/** A card that turns towards the hand, with a gleam running over it. */
function tilt(card) {
  const to = (prop, duration = 0.6) => gsap.quickTo(card, prop, { duration, ease: 'power3.out' });
  let rx = null;
  let ry = null;
  card.addEventListener('pointermove', (e) => {
    if (gsap.isTweening(card) && !rx) return;               // still being dealt
    if (!rx) { gsap.set(card, { transformPerspective: 900 }); rx = to('rotationX'); ry = to('rotationY'); }
    const b = card.getBoundingClientRect();
    const x = (e.clientX - b.left) / b.width;
    const y = (e.clientY - b.top) / b.height;
    rx((0.5 - y) * 13);
    ry((x - 0.5) * 16);
    card.style.setProperty('--gx', `${x * 100}%`);
    card.style.setProperty('--gy', `${y * 100}%`);
  });
  card.addEventListener('pointerleave', () => { rx?.(0); ry?.(0); });
}

/* ─────────────── the mark that fills up ─────────────── */

function trail() {
  const button = $('.trail');
  if (!button) return;
  button.hidden = false;
  const name = $('.trail-name', button);
  const stops = $$('#navbar .nav_info a[href^="#"]').filter((a) => a.hash.length > 1 && document.querySelector(a.hash));
  let current = null;
  let resting = 0;
  // the name is there while the page moves; at rest only the mark stays, so it covers nothing
  const moving = () => {
    button.classList.add('is-moving');
    clearTimeout(resting);
    resting = setTimeout(() => button.classList.remove('is-moving'), 1500);
  };
  const see = () => {
    const y = window.scrollY + window.innerHeight * 0.5;
    const top = (a) => { const el = document.querySelector(a.hash); return el.getBoundingClientRect().top + window.scrollY; };
    const now = stops.filter((a) => top(a) <= y).pop() || stops[0];
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const p = Math.min(1, window.scrollY / Math.max(1, max - window.innerHeight * 0.4));
    button.style.setProperty('--p', p.toFixed(3));
    const testing = $('#level-test')?.classList.contains('is-testing') && now?.hash === '#level-test';
    button.classList.toggle('is-shown', window.scrollY > window.innerHeight * 1.4 && p < 0.97 && !testing);
    if (now !== current) {
      current = now;
      document.querySelectorAll('.nav-glass-item').forEach((a) => a.classList.toggle('active', a.hash === now.hash));   // the menu follows the page
    }
    if (name.textContent !== now.textContent) name.textContent = now.textContent;
  };
  window.addEventListener('scroll', () => { see(); moving(); }, { passive: true });
  document.addEventListener('yes:languagechange', () => setTimeout(see, 60));
  see();
  button.addEventListener('click', () => {
    const next = document.querySelector(stops[stops.indexOf(current) + 1]?.hash || '#finale');
    scrollToTarget(next);
  });
}

/** Late pictures, longer words, the test: whatever changes the page's height moves the places where things start. */
function remeasure() {
  let height = 0;
  let timer = 0;
  new ResizeObserver(() => {
    const now = document.body.offsetHeight;
    if (Math.abs(now - height) < 2) return;
    height = now;
    clearTimeout(timer);
    timer = setTimeout(() => ScrollTrigger.refresh(true), 300);          // true: not in the middle of a scroll
  }).observe(document.body);
}

/* ─────────────── start ─────────────── */

let started = null;

/**
 * Prepares the movement and the stage (once, whoever asks first).
 *
 * @returns {{words: Function, glass: Promise<Function>}} `words` lets the first
 *   screen's text come in; `glass` resolves when the first picture of the stage
 *   is ready (or when there will be none) with a function that plays its entrance.
 */
export function initMotion() {
  started ??= begin();
  return started;
}

function begin() {
  gsap = window.gsap;
  ScrollTrigger = window.ScrollTrigger;
  const still = calm();
  let enter = null;
  let story_ = null;
  if (gsap && ScrollTrigger && window.SplitText && !still) {
    gsap.registerPlugin(ScrollTrigger, window.SplitText);
    if (window.lenis) window.lenis.on('scroll', ScrollTrigger.update);
    enter = firstScreen();
    headings();
    story_ = story();
    sections();
    remeasure();
  }
  if (gsap) trail();

  document.addEventListener('yes:languagechange', () => {
    // lang.js writes the new words on the next frame; cut them again after that
    const open = [...coming.values()].filter((c) => c.tl && cut.has(c.el));      // headings on their way
    open.forEach((c) => { c.tl.kill(); c.tl = null; onStage.delete(c); });
    cut.forEach((t) => t.revert());
    cut.clear();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      open.forEach((c) => { c.tl = c.make(); onStage.add(c); });
      story_ = story_ && (story_(), story_);
      ScrollTrigger?.refresh();
    }));
  });

  const glass = raiseStage({ still }).catch(() => null).then((stage) => {
    show = stage;
    window.App ??= {};
    window.App.show = show;
    if (!show) document.documentElement.classList.add('stage-off');
    return () => { show?.intro(); };
  });
  return {
    words() {
      enter?.delay(document.documentElement.classList.contains('stage-on') ? 0.55 : 0).play();
      ScrollTrigger?.refresh();
    },
    glass,
  };
}

export default { initMotion, dealCards };
