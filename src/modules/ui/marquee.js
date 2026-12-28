/**
 * Results marquee
 *
 * The student results pass by on one long curved wall, as if the visitor
 * stood in the middle of a round hall. It turns by itself, turns faster (and
 * the other way) with the page's own scrolling, and can be pulled by hand.
 * Hovering a certificate stops the wall, turns that one to face the visitor
 * and shows a round lens that magnifies the spot under the cursor; a click,
 * a tap or Enter opens the certificate large.
 *
 * The strip loops without a seam: the cards are repeated until one set is
 * wider than the screen, a copy of that set follows it, and the strip slides
 * left by exactly one set's width before starting over. The copies are there
 * only for the eye — screen readers and the Tab key skip them.
 *
 * @module ui/marquee
 */

const SPEED = 45;          // px per second
const ZOOM = 2.6;          // lens magnification
const RADIUS = 1500;       // of the round hall, px

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const originals = new WeakMap();   // track -> the cards it was given
const walls = new WeakMap();       // track -> what turns it

/** A copy of a card for the eye only. */
function cloneCard(card) {
  const copy = card.cloneNode(true);
  copy.querySelectorAll('.zoom-lens').forEach((lens) => lens.remove());   // only one lens, and it moves
  copy.setAttribute('aria-hidden', 'true');
  copy.dataset.copy = '';
  copy.querySelectorAll('button, a, [tabindex]').forEach((el) => el.setAttribute('tabindex', '-1'));
  return copy;
}

function layout(track) {
  const cards = originals.get(track) || [];
  const marquee = track.closest('.results-marquee');
  track.replaceChildren(...cards);
  track.style.transform = '';
  marquee.classList.remove('is-running');
  walls.get(track)?.clear();
  if (!cards.length) return;

  if (reduceMotion()) {
    marquee.classList.add('is-static');   // a strip the visitor scrolls themselves
    return;
  }
  marquee.classList.remove('is-static');

  const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
  const setWidth = () => track.getBoundingClientRect().width + gap;

  // one set must outrun the screen, or the end of the loop shows empty space
  const set = [...cards];
  let width = setWidth();
  for (let round = 0; width < marquee.clientWidth + 1 && round < 20; round++) {
    cards.forEach((card) => {
      const copy = cloneCard(card);
      track.appendChild(copy);
      set.push(copy);
    });
    width = setWidth();
  }
  set.forEach((card) => track.appendChild(cloneCard(card)));

  marquee.classList.add('is-running');
  let wall = walls.get(track);
  if (!wall) { wall = makeWall(track, marquee); walls.set(track, wall); }
  wall.hang(width);
}

/* The wall itself: where the strip is, and how each certificate stands on it. */
function makeWall(track, marquee) {
  let cards = [];
  let width = 0;
  let screen = 0;
  let at = 0;              // how far the strip has moved, px
  let speed = SPEED;
  let push = 0;            // what is left of a pull by hand, px per second
  let last = 0;
  let frame = 0;
  let drag = null;
  let hover = null;

  const visible = () => !marquee.classList.contains('is-offscreen');
  const resting = () => !!hover || marquee.matches(':focus-within') || !!document.querySelector('.result-lightbox[open]');

  function turn(now) {
    frame = 0;
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    const wind = (window.lenis?.velocity || 0) * 14;        // the page's own scrolling
    const want = resting() && Math.abs(wind) < 60 ? 0 : SPEED + wind;
    speed += (want - speed) * (1 - Math.exp(-dt * 5));
    if (!drag) {
      at += (speed + push) * dt;
      push *= Math.exp(-dt * 2.6);
    }
    at = ((at % width) + width) % width;
    track.style.transform = `translate3d(${-at}px, 0, 0)`;
    const lean = Math.max(-7, Math.min(7, (speed - SPEED + push) * 0.006));
    for (const c of cards) {
      const x = c.x - at - screen / 2;
      const away = Math.abs(x) > screen * 0.5 + c.w;
      if (away) { if (!c.away) { c.el.style.visibility = 'hidden'; c.away = true; } continue; }
      if (c.away) { c.el.style.visibility = ''; c.away = false; }
      c.flat += ((c.el === hover ? 1 : 0) - c.flat) * (1 - Math.exp(-dt * 11));
      const a = Math.max(-1.1, Math.min(1.1, x / RADIUS));
      const bend = 1 - c.flat;
      const dx = (Math.sin(a) * RADIUS - x) * bend;
      const z = (1 - Math.cos(a)) * RADIUS * bend + c.flat * 70;
      c.el.style.transform = `translate3d(${dx.toFixed(2)}px, ${(c.lift * bend).toFixed(2)}px, ${z.toFixed(2)}px) rotateY(${(-a * bend).toFixed(4)}rad) rotateZ(${((c.tilt + lean) * bend).toFixed(3)}deg)`;
      c.el.style.zIndex = c.el === hover ? 3 : '';
    }
    if (visible()) frame = requestAnimationFrame(turn);
  }
  const start = () => { if (!frame && width && visible()) { last = performance.now(); frame = requestAnimationFrame(turn); } };

  // hover: that certificate faces the visitor
  marquee.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'mouse' && !drag?.moved) hover = e.target.closest?.('.result-card') || null;
  });
  marquee.addEventListener('pointerleave', () => { hover = null; });

  // pulling the wall; a pull is not a click on a certificate
  marquee.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    drag = { x: e.clientX, from: at, t: performance.now(), lastX: e.clientX, v: 0, moved: false };
    push = 0;
  });
  window.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) < 7) return;
    if (!drag.moved) { drag.moved = true; hover = null; marquee.classList.add('is-pulled'); }
    const now = performance.now();
    const v = (drag.lastX - e.clientX) / Math.max(1, now - drag.t) * 1000;
    drag.v += (v - drag.v) * 0.4;
    drag.t = now;
    drag.lastX = e.clientX;
    at = drag.from - dx;
  }, { passive: true });
  const release = () => {
    if (!drag) return;
    if (drag.moved) {
      push = Math.max(-2600, Math.min(2600, performance.now() - drag.t < 90 ? drag.v : 0));
      setTimeout(() => marquee.classList.remove('is-pulled'), 0);
    }
    drag = null;
  };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  marquee.addEventListener('click', (e) => {
    if (marquee.classList.contains('is-pulled')) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  marquee.addEventListener('dragstart', (e) => e.preventDefault());

  // a certificate reached with the Tab key is brought to the middle
  track.addEventListener('focusin', (e) => {
    if (!e.target.matches(':focus-visible')) return;
    const c = cards.find((k) => k.el.contains(e.target));
    if (c) at = c.x - screen / 2;
    marquee.scrollLeft = 0;
    start();
  });

  return {
    start,
    clear() { cancelAnimationFrame(frame); frame = 0; cards = []; width = 0; hover = null; },
    hang(w) {
      const shift = marquee.getBoundingClientRect().left;
      width = w;
      screen = marquee.clientWidth;
      const base = track.getBoundingClientRect().left - shift;
      cards = [...track.children].map((el, i) => ({
        el, w: el.offsetWidth, x: el.offsetLeft - track.offsetLeft + el.offsetWidth / 2 + base, flat: 0, away: false,
        lift: Math.sin(i * 2.4) * 13, tilt: Math.sin(i * 1.7) * 1.4,
      }));
      start();
    },
  };
}

/**
 * Shows the given cards as an endless strip inside `track`.
 * @param {HTMLElement} track - the .results-track element
 * @param {HTMLElement[]} cards - freshly built cards
 */
export function mountMarquee(track, cards) {
  if (!track) return;
  originals.set(track, cards);
  layout(track);
  setupOnce(track);
}

/* ─────────────────────────── behaviour ─────────────────────────── */

function setupOnce(track) {
  const marquee = track.closest('.results-marquee');
  if (!marquee || marquee.dataset.ready) return;
  marquee.dataset.ready = '1';

  // card widths follow the screen: measure again after a resize
  let resizeTimer = null;
  let lastWidth = window.innerWidth;
  window.addEventListener('resize', () => {
    if (window.innerWidth === lastWidth) return;   // mobile toolbars change the height only
    lastWidth = window.innerWidth;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => layout(track), 200);
  });
  window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', () => layout(track));

  // no work while nobody can see it
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      marquee.classList.toggle('is-offscreen', !entry.isIntersecting);
      if (entry.isIntersecting) walls.get(track)?.start();
    }, { rootMargin: '10% 0px' }).observe(marquee);
  }

  // an image that will not load: try Firebase's media form once, then a placeholder
  track.addEventListener('error', (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement)) return;
    if (!img.dataset.retried && !img.src.includes('alt=media')) {
      img.dataset.retried = '1';
      img.src = img.src + (img.src.includes('?') ? '&' : '?') + 'alt=media';
    } else if (!img.src.endsWith('placeholder.svg')) {
      img.src = './image/placeholder.svg';
    }
  }, true);

  setupLens(marquee);
  setupLightbox(marquee);
}

/* The lens: a circle showing the picture ZOOM times larger around the cursor.
   Mouse only — a finger has no hover, so on touch screens a tap opens the
   certificate instead. */
function setupLens(marquee) {
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
  const lens = document.createElement('span');
  lens.className = 'zoom-lens';
  lens.setAttribute('aria-hidden', 'true');
  let photo = null;
  let pointer = null;
  let frame = 0;
  let shownSrc = '';

  const hide = () => {
    lens.classList.remove('on');
    photo = null;
  };

  const draw = () => {
    frame = 0;
    if (!photo || !pointer) return;
    const img = photo.querySelector('img');
    if (!img || !img.naturalWidth || img.src.endsWith('placeholder.svg')) { lens.classList.remove('on'); return; }

    // where the picture really is inside its frame (object-fit: contain)
    const box = img.getBoundingClientRect();
    const scale = Math.min(box.width / img.naturalWidth, box.height / img.naturalHeight);
    const w = img.naturalWidth * scale;
    const h = img.naturalHeight * scale;
    const ix = pointer.x - box.left - (box.width - w) / 2;
    const iy = pointer.y - box.top - (box.height - h) / 2;
    if (ix < 0 || iy < 0 || ix > w || iy > h) { lens.classList.remove('on'); return; }

    const frameBox = photo.getBoundingClientRect();
    const near = frameBox.width / photo.offsetWidth || 1;     // the card stands a little closer than the page
    const size = lens.offsetWidth || 170;
    const src = img.currentSrc || img.src;
    if (src !== shownSrc) {
      lens.style.backgroundImage = `url("${src.replace(/"/g, '%22')}")`;
      shownSrc = src;
    }
    lens.style.backgroundSize = `${(w / near) * ZOOM}px ${(h / near) * ZOOM}px`;
    lens.style.backgroundPosition = `${size / 2 - (ix / near) * ZOOM}px ${size / 2 - (iy / near) * ZOOM}px`;
    lens.style.transform = `translate3d(${(pointer.x - frameBox.left) / near - size / 2}px, ${(pointer.y - frameBox.top) / near - size / 2}px, 0)`;
    lens.classList.add('on');
  };

  marquee.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !fine.matches) return;
    const hit = e.target.closest?.('.result-photo');
    if (!hit) { hide(); return; }
    if (hit !== photo) {
      photo = hit;
      photo.appendChild(lens);
    }
    pointer = { x: e.clientX, y: e.clientY };
    if (!frame) frame = requestAnimationFrame(draw);
  });
  marquee.addEventListener('pointerleave', hide);
}

/* The certificate, large. A native <dialog>: focus and Esc work by themselves.
   Clicking the picture toggles a closer look at that spot. */
function setupLightbox(marquee) {
  const dialog = document.getElementById('resultLightbox');
  if (!dialog || typeof dialog.showModal !== 'function') return;
  const img = dialog.querySelector('img');
  const name = dialog.querySelector('#resultLightboxName');
  const meta = dialog.querySelector('.result-lightbox-meta');

  marquee.addEventListener('click', (e) => {
    const button = e.target.closest('.result-photo');
    if (!button) return;
    const card = button.closest('.result-card');
    const source = button.querySelector('img');
    img.classList.remove('zoomed');
    img.src = source.currentSrc || source.src;
    img.alt = card.dataset.name ? `IELTS result of ${card.dataset.name}` : 'IELTS result';
    name.textContent = card.dataset.name || '';
    // the card's own group line, already in the visitor's language
    const groupLine = card.querySelector('.result-group')?.textContent.trim();
    meta.textContent = [card.dataset.band && `IELTS ${card.dataset.band}`, card.dataset.group && groupLine].filter(Boolean).join(' · ');
    dialog.showModal();
  });

  dialog.querySelector('.result-lightbox-close').addEventListener('click', () => dialog.close());
  // a click on the dark backdrop (the dialog itself, outside its content) closes it
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

  img.addEventListener('click', (e) => {
    const r = img.getBoundingClientRect();
    img.style.transformOrigin = `${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`;
    img.classList.toggle('zoomed');
  });
  dialog.addEventListener('close', () => img.classList.remove('zoomed'));
}
