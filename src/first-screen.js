/**
 * What the visitor sees first does not wait for what they see later.
 *
 * The words in the visitor's language, smooth scrolling and the glass stage
 * start as soon as their own files are here. Everything else (Firebase, the
 * sliders, the data, the level test: main.js) is fetched once the page is open.
 *
 * On a quick connection the curtain goes up when the glass word is ready to
 * gather. On a slow one it goes up without it: the words and the student are
 * there, the word stands as an outline, and the glass flies into it later.
 *
 * @module first-screen
 */
import { initLanguageOnLoad, initLanguageSwitchers } from './modules/language/language.js?v=20261228b';
import { initSmoothScroll } from './modules/ui/smooth-scroll.js?v=20261228b';
import { initMotion } from './modules/ui/motion.js?v=20261228b';
import { hideLoader, wait } from './modules/utils/helpers.js?v=20261228b';

/** The longest the loader may stay, counted from the click that led here. */
const PATIENCE = 2600;

/* ─────────────── the rest of the page ─────────────── */

const script = (src) => new Promise((resolve) => {
  const s = document.createElement('script');
  s.src = src;
  s.onload = s.onerror = resolve;                 // without the slider the cards stand in a row that scrolls by hand
  document.head.append(s);
});

let rest = null;
function bringTheRest() {
  rest ??= script('/vendor/swiper/swiper-bundle.min.js?v=12.1.2').then(() => import('./main.js?v=20261228b'));
  return rest;
}

// A click that comes before the code it needs is kept, and made again when the code is here.
const NEEDS_THE_REST = '#loginBtn, #mobileLoginBtn, #mockLink, #mobileTokenLink, [data-lt-start], [data-lt-result], #callbackForm [type="submit"]';
function keep(e) {
  const el = e.target.closest?.(NEEDS_THE_REST);
  if (!el) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  // "Dashboard" and "Login" also have to know who is signed in
  bringTheRest().then(() => window.auth?.authStateReady?.()).then(() => el.click());
}
document.addEventListener('click', keep, true);

/* ─────────────── the curtain ─────────────── */

function open(raise) {
  document.documentElement.classList.add('is-open');
  hideLoader();
  raise?.();
}

async function begin() {
  initLanguageOnLoad();
  initLanguageSwitchers();
  initSmoothScroll();

  const { words, glass } = initMotion();
  const raise = await Promise.race([glass, wait(Math.max(0, PATIENCE - performance.now()))]);
  open(words);
  if (raise) raise();
  else glass.then((late) => late());
}

// whatever goes wrong with the movement, the words must be readable
const plain = () => window.gsap?.set('.hero-copy > *, .hero-side > *', { clearProps: 'all' });

begin().catch(() => open(plain)).finally(() => {
  bringTheRest().finally(() => document.removeEventListener('click', keep, true));
});
