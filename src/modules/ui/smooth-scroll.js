/**
 * Smooth scrolling
 *
 * The page glides with the mouse wheel the way inter-nation.uz does (Lenis).
 * Touch screens keep their own momentum scroll, which already feels right.
 * Links to a section (#groups, #results…) glide there and stop just below
 * the fixed header (html { scroll-padding-top } in style.css). While the
 * menu, the login panel or a certificate is open, the page underneath holds
 * still. Visitors who asked their system for less motion keep the
 * browser's plain scrolling.
 *
 * @module ui/smooth-scroll
 */

let lenis = null;

/** Where the page stands when an element sits just under the header. */
function placeOf(el) {
  const margin = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
  const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
  return el.getBoundingClientRect().top + window.scrollY - margin - padding;
}

/**
 * Scrolls to an element or to the top, smoothly when Lenis runs.
 * Where a section stops is set once, in CSS: html { scroll-padding-top }
 * (the full header on desktop, the folded one on phones), which the browser's
 * own anchor jumps honour as well. The place is worked out here and not by
 * Lenis: it counts from its own idea of the scroll position, which is a frame
 * old when the page has just changed its height.
 */
export function scrollToTarget(target, { immediate = false } = {}) {
  if (lenis) {
    lenis.scrollTo(target === 'top' ? 0 : placeOf(target), immediate ? { immediate, force: true } : undefined);
    return;
  }
  const behavior = immediate ? 'instant' : 'smooth';
  if (target === 'top') { window.scrollTo({ top: 0, behavior }); return; }
  target.scrollIntoView({ behavior, block: 'start' });
}

export function initSmoothScroll() {
  if (lenis || typeof window.Lenis !== 'function') return lenis;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;

  // One clock for everything that moves: Lenis takes the first step of every
  // GSAP tick, so the scroll position, ScrollTrigger and the stage agree
  // within the same frame.
  const gsap = window.gsap;
  lenis = new window.Lenis({
    autoRaf: !gsap,
    lerp: 0.1,
    wheelMultiplier: 1,
    // panels that scroll on their own keep their own scrolling
    prevent: (node) => !!node.closest?.('.login_panel, .username_panel, dialog, .mobile-menu, [data-lenis-prevent]'),
  });
  window.lenis = lenis;
  if (gsap) {
    gsap.ticker.add((time) => lenis.raf(time * 1000), false, true);
    gsap.ticker.lagSmoothing(0);
  }

  // section links glide, and the address bar keeps its #language
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const link = e.target.closest?.('a[href^="#"]');
    if (!link) return;
    const id = link.getAttribute('href').slice(1);
    if (!id) return;                                   // "#": leave it to its own handler
    const target = document.getElementById(id);
    if (!target) return;
    e.preventDefault();
    scrollToTarget(id === 'home' ? 'top' : target);
  });

  // an open overlay holds the page still
  const locked = () =>
    document.body.classList.contains('menu-open') ||
    document.body.style.overflow === 'hidden' ||
    !!document.querySelector('dialog[open]');
  const sync = () => (locked() ? lenis.stop() : lenis.start());
  const watcher = new MutationObserver(sync);
  watcher.observe(document.body, { attributes: true, attributeFilter: ['class', 'style'] });
  document.querySelectorAll('dialog').forEach((d) => watcher.observe(d, { attributes: true, attributeFilter: ['open'] }));

  return lenis;
}

export default { initSmoothScroll, scrollToTarget };
