/**
 * Free English level test (#level-test on the landing page).
 *
 * The section shows an intro; "Start" turns it into the test: 20 questions
 * in three parts, one at a time, answers saved on this device as they are
 * given (a reload or a closed tab picks up where it stopped). After the last
 * one the result opens as a page of its own (a full-screen <dialog>): the
 * level revealed with some ceremony, what it means, the course that fits,
 * and a short form that sends the lead to the team's Telegram chat through
 * the submitLevelTest Cloud Function.
 *
 * Abuse protection lives on the server (functions/leadGuard.js): a start
 * token fetched when the test begins is only accepted after the test has
 * run for a while and only once, and addresses, phones and the site as a
 * whole have limits. Here: a honeypot field, one request at a time, the
 * same validation as the server, and a remembered recent request so the
 * form is not offered again for the same visitor.
 *
 * @module level-test/level-test
 */

import { QUESTIONS, PARTS, PASSAGE, TEST_VERSION, choiceValue, score } from './questions.js?v=20261228b';
import { T, LEVEL_COPY } from './i18n.js?v=20261228b';
import { getCurrentLanguage } from '../language/language.js?v=20261228b';
import { scrollToTarget } from '../ui/smooth-scroll.js?v=20261228b';

const ENDPOINT = 'https://us-central1-yes-english-center.cloudfunctions.net/submitLevelTest';
const TELEGRAM = 'https://t.me/yescenter_uz';
const PHONE = { href: 'tel:+998972717772', label: '+998 (97) 271 77 72' };
const STORE = `yes-level-test:v${TEST_VERSION}`;  // answers belong to one set of questions
const LEAD_STORE = 'yes-level-lead:v1';
const MIN_TEST_MS = 46 * 1000;               // the server's MIN_TEST_MS, plus a margin
const LEAD_MEMORY_MS = 12 * 60 * 60 * 1000;  // the server's one-lead-per-phone window
const LEVEL_ORDER = ['A1', 'A2', 'B1', 'B2', 'C1'];
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const track = (name, params) => window.yesTrack?.(name, params);

let root;            // #level-test
let quizEl;          // the test area inside the section
let dialog;          // the result page
let state;           // { answers, index, startedAt, token, tokenAt, finished }
let advanceTimer = null;
let sending = false;

const t = () => T[getCurrentLanguage()] || T.en;
const lang = () => (T[getCurrentLanguage()] ? getCurrentLanguage() : 'en');

/* ───────────────────────── state ───────────────────────── */

function fresh() {
  return { answers: Array(QUESTIONS.length).fill(null), index: 0, startedAt: Date.now(), token: null, tokenAt: 0, finished: false };
}

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (s && Array.isArray(s.answers) && s.answers.length === QUESTIONS.length) return s;
  } catch { /* a broken copy is simply ignored */ }
  return null;
}

function save() {
  try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { /* private mode: the test still runs */ }
}

function recentLead() {
  try {
    const l = JSON.parse(localStorage.getItem(LEAD_STORE) || 'null');
    return l && Date.now() - l.at < LEAD_MEMORY_MS ? l : null;
  } catch { return null; }
}

/* ───────────────────────── server ───────────────────────── */

async function post(body) {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

/** Asks for the start token in the background; failure is retried at the end. */
async function fetchToken() {
  try {
    const { status, data } = await post({ action: 'start' });
    if (status === 200 && data.token) {
      state.token = data.token;
      state.tokenAt = Date.now();
      save();
      return true;
    }
  } catch { /* offline or not deployed yet: try again when sending */ }
  return false;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/* ───────────────────────── helpers ───────────────────────── */

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/** Puts the ___ of a sentence in a gap that shows the chosen answer. */
function sentence(q, chosen) {
  const text = esc(q.text);
  if (!text.includes('___')) return text;
  const fill = chosen != null && q.kind === 'mc' ? esc(q.options['ABCD'.indexOf(chosen)]) : '';
  return text.replace('___', `<span class="lt-gap${fill ? ' is-filled' : ''}">${fill || '&nbsp;'}</span>`);
}

function icon(name, cls = 'icon') {
  return `<svg class="${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

/* ───────────────────────── the test ───────────────────────── */

/** How long an answer stays on screen before the next question comes, ms. */
const ADVANCE = 950;

function partProgress() {
  return PARTS.map((p) => {
    const idx = QUESTIONS.map((q, i) => (q.part === p.id ? i : -1)).filter((i) => i >= 0);
    const done = idx.filter((i) => state.answers[i] != null).length;
    const current = QUESTIONS[state.index].part === p.id;
    return `<li class="lt-seg${current ? ' is-current' : ''}${done === idx.length ? ' is-done' : ''}">
      <span class="lt-seg-label">${esc(t().parts[p.id])}</span>
      <span class="lt-seg-bar"><span style="width:${(done / idx.length) * 100}%"></span></span>
    </li>`;
  }).join('');
}

function renderQuiz({ direction = 0, focus = false } = {}) {
  const tr = t();
  const q = QUESTIONS[state.index];
  const chosen = state.answers[state.index];
  const last = state.index === QUESTIONS.length - 1;
  const allAnswered = state.answers.every((a) => a != null);
  const hint = q.kind === 'tfng' ? tr.partHint.tfng : tr.partHint[q.part];
  const passageOpen = quizEl.dataset.passage !== 'closed';
  root.classList.toggle('is-reading', !!q.passage);
  const read = quizEl.querySelector('.lt-passage')?.scrollTop || 0;      // on a phone the text scrolls in its own box

  quizEl.innerHTML = `
    <div class="lt-quiz-head">
      <ol class="lt-segs" aria-hidden="true">${partProgress()}</ol>
      <p class="lt-counter" aria-live="polite">${esc(tr.question(q.n, QUESTIONS.length))}</p>
    </div>
    <div class="lt-quiz-body${q.passage ? ' has-passage' : ''}">
      ${q.passage ? `
        <button type="button" class="lt-passage-toggle" aria-expanded="${passageOpen}">
          ${icon('book-open-text')}<span>${esc(passageOpen ? tr.hideText : tr.showText)}</span>
        </button>
        <article class="lt-passage${passageOpen ? '' : ' is-closed'}" data-lenis-prevent tabindex="0">
          <h4>${esc(PASSAGE.title)}</h4>
          ${PASSAGE.paragraphs.map((p) => `<p>${esc(p)}</p>`).join('')}
        </article>` : ''}
      <div class="lt-qcard${direction > 0 ? ' from-right' : direction < 0 ? ' from-left' : ''}">
        <p class="lt-hint">${esc(hint)}</p>
        <h3 class="lt-qtext" id="ltQuestion"><span class="lt-qnum">${q.n}</span><span>${sentence(q, chosen)}</span></h3>
        <div class="lt-options${q.kind === 'tfng' ? ' is-tfng' : ''}" role="radiogroup" aria-labelledby="ltQuestion">
          ${q.options.map((opt, i) => {
            const value = choiceValue(q, i);
            const on = chosen === value;
            return `<button type="button" class="lt-option${on ? ' is-chosen' : ''}" role="radio" aria-checked="${on}"
                      data-value="${value}" tabindex="${on || (chosen == null && i === 0) ? 0 : -1}">
                <span class="lt-key">${q.kind === 'tfng' ? i + 1 : 'ABCD'[i]}</span>
                <span class="lt-option-text">${esc(opt)}</span>
                <span class="lt-tick">${icon('check')}</span>
              </button>`;
          }).join('')}
        </div>
      </div>
    </div>
    <div class="lt-quiz-foot">
      <button type="button" class="lt-nav lt-nav--back" data-act="back" ${state.index === 0 ? 'disabled' : ''}>
        ${icon('chevron-left')}<span>${esc(tr.back)}</span>
      </button>
      <span class="lt-keys">${esc(tr.keys)}</span>
      ${last
        ? `<button type="button" class="lt-nav lt-nav--finish" data-act="finish" ${allAnswered || chosen != null ? '' : 'disabled'}>
             <span>${esc(tr.finish)}</span>${icon('sparkles')}</button>`
        : `<button type="button" class="lt-nav lt-nav--next" data-act="next">
             <span>${esc(chosen != null ? tr.next : tr.skip)}</span>${icon('chevron-right')}</button>`}
    </div>`;

  if (read) quizEl.querySelector('.lt-passage')?.scrollTo(0, read);
  if (focus) quizEl.querySelector('.lt-option[tabindex="0"]')?.focus({ preventScroll: true });
}

/** Tells the stage behind the page (src/modules/stage) what happens in the test. */
const tell = (name, detail = {}) => document.dispatchEvent(new CustomEvent(`yes:lt-${name}`, {
  detail: { index: state.index, answered: state.answers.filter((a) => a != null).length, ...detail },
}));

function choose(value) {
  clearTimeout(advanceTimer);
  const button = quizEl.querySelector(`.lt-option[data-value="${CSS.escape(value)}"]`);
  const at = button?.getBoundingClientRect();
  const option = [...quizEl.querySelectorAll('.lt-option')].indexOf(button);
  state.answers[state.index] = value;
  save();
  renderQuiz({ focus: true });
  // the answer sets the stage in motion; it never says whether it was right
  if (at) tell('answer', { option: Math.max(0, option), x: at.left + 28, y: at.top + at.height / 2 });
  if (state.index < QUESTIONS.length - 1) {
    // time to see the choice land in the sentence and the object act, then on
    advanceTimer = setTimeout(() => go(1), reducedMotion() ? 120 : ADVANCE);
  }
}

function go(step) {
  clearTimeout(advanceTimer);
  const next = state.index + step;
  if (next < 0 || next >= QUESTIONS.length) return;
  state.index = next;
  save();
  renderQuiz({ direction: step, focus: true });
  tell('question');
  settle();
}

/** The page has slipped away from the test: bring the question back. What does not fit the screen may stay scrolled. */
function settle() {
  const off = -root.getBoundingClientRect().top;
  const room = Math.max(0, root.offsetHeight - window.innerHeight);
  if (off < -40 || off > room + 40) scrollToTarget(root);
}

/**
 * The test makes its section taller and shorter. The browser would keep what
 * lies below it in place and move the test instead (scroll anchoring).
 */
function holdPage(on) {
  document.documentElement.style.overflowAnchor = on ? 'none' : '';
}

function startTest({ resume = false } = {}) {
  holdPage(true);
  if (!resume) {
    state = fresh();
    save();
    track('level_test_start');
  }
  root.classList.add('is-testing');
  root.querySelector('[data-lt="intro"]').hidden = true;
  quizEl.hidden = false;
  renderQuiz({ focus: true });
  if (!state.token) fetchToken();
  tell('question');
  scrollToTarget(root);
}

async function finishTest() {
  clearTimeout(advanceTimer);
  state.finished = true;
  save();
  const r = score(state.answers);
  track('level_test_complete', { level: r.level.id, score: r.score });

  // a short, honest pause: the result feels earned, and the reveal plays
  root.classList.remove('is-reading');
  root.classList.add('is-finishing');
  quizEl.hidden = true;
  const busy = root.querySelector('[data-lt="analysing"]');
  busy.hidden = false;
  scrollToTarget(root);
  tell('finish');
  const line = busy.querySelector('.lt-analysing-text');
  const lines = t().analysing;
  const steps = reducedMotion() ? 1 : lines.length;
  for (let i = 0; i < steps; i++) {
    line.textContent = lines[i];
    await wait(reducedMotion() ? 200 : 640);
  }
  openResult(r);

  // the finished word stays whole until the opening result has covered it
  const leave = () => {
    if (!root.classList.contains('is-finishing')) return;
    busy.hidden = true;
    showIntroAgain();
  };
  setTimeout(leave, reducedMotion() ? 0 : 1000);
  dialog.addEventListener('close', leave, { once: true });
}

function showIntroAgain() {
  root.classList.remove('is-testing', 'is-reading', 'is-finishing');
  tell('leave');
  quizEl.hidden = true;
  root.querySelector('[data-lt="intro"]').hidden = false;
  refreshIntro();
  scrollToTarget(root, { immediate: true });              // where the visitor will be when the result closes
  requestAnimationFrame(() => holdPage(false));
}

/** The intro's button says "continue" / "see your result" when there is one. */
function refreshIntro() {
  const btn = root.querySelector('[data-lt-start]');
  const resultBtn = root.querySelector('[data-lt-result]');
  const s = load();
  const inProgress = s && !s.finished && s.answers.some((a) => a != null);
  btn.querySelector('[data-lt-label]').hidden = !!inProgress;
  btn.querySelector('[data-lt-label-resume]').hidden = !inProgress;
  resultBtn.hidden = !(s && s.finished);
}

/* ───────────────────────── the result page ───────────────────────── */

function ladder(levelId) {
  const at = LEVEL_ORDER.indexOf(levelId);
  return `<ol class="lt-ladder">
    ${LEVEL_ORDER.map((id, i) => `
      <li class="lt-rung${i < at ? ' is-past' : ''}${i === at ? ' is-here' : ''}" style="--i:${i};--h:${26 + i * 12}%">
        <span class="lt-rung-bar"></span>
        <span class="lt-rung-id">${id}</span>
      </li>`).join('')}
  </ol>`;
}

function renderResult(r) {
  const tr = t();
  const copy = LEVEL_COPY[r.level.id];
  const c = copy[lang()] || copy.en;
  const lead = recentLead();
  const ring = 2 * Math.PI * 54;
  const goal = ['B1', 'B2', 'C1'].includes(r.level.id) ? 'ielts' : 'general_english';

  dialog.dataset.level = r.level.id;
  dialog.innerHTML = `
    <div class="lt-page">
      <header class="lt-page-bar">
        <span class="lt-page-brand"><img src="./image/logo.webp" alt="" width="34" height="34"> YES English Center</span>
        <button type="button" class="lt-page-close" data-act="close" aria-label="${esc(tr.close)}">${icon('x')}</button>
      </header>

      <div class="lt-page-grid">
        <section class="lt-reveal" aria-labelledby="ltLevelTitle">
          <div class="lt-burst" aria-hidden="true">${Array.from({ length: 18 }, (_, i) => `<i style="--k:${i}"></i>`).join('')}</div>
          <p class="lt-eyebrow">${esc(tr.yourLevel)}</p>
          <div class="lt-badge-row">
            <div class="lt-ring" style="--len:${ring};--val:${ring * (1 - r.score / r.total)}">
              <svg viewBox="0 0 120 120" aria-hidden="true">
                <defs><linearGradient id="ltRingGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stop-color="#1763e1"/><stop offset=".55" stop-color="#5b6ff0"/><stop offset="1" stop-color="#9b5de5"/>
                </linearGradient></defs>
                <circle cx="60" cy="60" r="54" class="lt-ring-track"/>
                <circle cx="60" cy="60" r="54" class="lt-ring-fill"/>
              </svg>
              <div class="lt-ring-core">
                <strong class="lt-level-id">${r.level.id}</strong>
                <span class="lt-score"><b data-count="${r.score}">${r.score}</b>/${r.total}</span>
              </div>
            </div>
            <div class="lt-level-meta">
              <h2 id="ltLevelTitle" class="lt-level-name">${esc(c.name)}</h2>
              <p class="lt-score-line">${r.score}/${r.total} ${esc(tr.correct)}</p>
              ${copy.ielts ? `<span class="lt-ielts-chip">${icon('target')} ${esc(tr.ielts)} ≈ <b>${copy.ielts}</b></span>` : ''}
            </div>
          </div>

          <h3 class="lt-headline">${esc(c.headline)}</h3>
          <p class="lt-text">${esc(c.text)}</p>

          ${ladder(r.level.id)}

          <ul class="lt-parts">
            ${PARTS.map((p, i) => {
              const v = r.parts[p.id];
              return `<li style="--i:${i}">
                <span class="lt-part-name">${esc(tr.parts[p.id])}</span>
                <span class="lt-part-bar"><span style="--w:${(v.score / v.total) * 100}%"></span></span>
                <span class="lt-part-val">${v.score}/${v.total}</span>
              </li>`;
            }).join('')}
          </ul>

          <div class="lt-cards">
            <div class="lt-card">
              <h4>${icon('circle-check')} ${esc(tr.canDo)}</h4>
              <ul class="lt-can">${c.can.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
            </div>
            <div class="lt-card lt-card--brand">
              <h4>${icon('graduation-cap')} ${esc(tr.next_step)}</h4>
              <p>${esc(c.course)}</p>
            </div>
          </div>
          <p class="lt-estimate">${esc(tr.estimate)}</p>
        </section>

        <aside class="lt-lead">
          <div class="lt-lead-card" data-state="${lead ? 'done' : 'form'}">
            <form class="lt-form" novalidate autocomplete="on">
              <h3>${esc(tr.formTitle)}</h3>
              <p class="lt-form-sub">${esc(tr.formSub)}</p>
              <label class="lt-field">
                <span>${esc(tr.name)}</span>
                <input name="name" type="text" maxlength="60" autocomplete="name" placeholder="${esc(tr.namePh)}" required>
                <em class="lt-err" data-err="name" hidden>${esc(tr.errName)}</em>
              </label>
              <label class="lt-field">
                <span>${esc(tr.phone)}</span>
                <input name="phone" type="tel" inputmode="tel" maxlength="20" autocomplete="tel" value="+998 " required>
                <em class="lt-err" data-err="phone" hidden>${esc(tr.errPhone)}</em>
              </label>
              <fieldset class="lt-goals">
                <legend>${esc(tr.goal)}</legend>
                ${Object.entries(tr.goals).map(([id, label]) => `
                  <label class="lt-goal"><input type="radio" name="goal" value="${id}" ${id === goal ? 'checked' : ''}><span>${esc(label)}</span></label>`).join('')}
              </fieldset>
              <label class="lt-hp" aria-hidden="true">Website<input name="website" type="text" tabindex="-1" autocomplete="off"></label>
              <p class="lt-form-error" role="alert" hidden></p>
              <button type="submit" class="lt-submit">
                <span class="lt-submit-label">${esc(tr.submit)}</span>${icon('arrow-right')}
              </button>
              <p class="lt-consent">${icon('shield-check')} ${esc(tr.consent)}</p>
            </form>
            <div class="lt-done" aria-live="polite">
              <div class="lt-done-mark">${icon('check')}</div>
              <h3 class="lt-done-title">${esc(lead ? tr.doneTitle(lead.name) : '')}</h3>
              <p class="lt-done-text">${esc(lead ? tr.doneRepeat : tr.doneText)}</p>
              <a class="lt-tg" href="${TELEGRAM}" target="_blank" rel="noopener">${esc(tr.telegram)}</a>
            </div>
          </div>
          <a class="lt-call" href="${PHONE.href}">
            <span class="lt-call-icon">${icon('phone')}</span>
            <span class="lt-call-copy">
              <span class="lt-call-label">${esc(tr.callNow)}</span>
              <span class="lt-call-number">${PHONE.label}</span>
            </span>
            ${icon('arrow-right')}
          </a>
          <div class="lt-page-actions">
            <button type="button" class="lt-link" data-act="retake">${icon('rotate-ccw')} ${esc(tr.retake)}</button>
            <button type="button" class="lt-link" data-act="close">${esc(tr.close)}</button>
          </div>
        </aside>
      </div>
    </div>`;

  wireForm(r);
}

function countUp(el, to) {
  if (reducedMotion() || !el) return;
  const start = performance.now();
  const dur = 1300;
  const tick = (now) => {
    const k = Math.min(1, (now - start) / dur);
    el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3)));
    if (k < 1) requestAnimationFrame(tick);
  };
  el.textContent = '0';
  requestAnimationFrame(tick);
}

function openResult(r) {
  renderResult(r);
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  dialog.classList.remove('is-revealed', 'no-anim');
  // next frame: the reveal's transitions start from their first state
  void dialog.offsetWidth;
  dialog.classList.add('is-revealed');
  countUp(dialog.querySelector('[data-count]'), r.score);
}

function closeResult() {
  if (dialog.open) dialog.close();
}

/* ───────────────────────── the form ───────────────────────── */

/** "+998 90 123 45 67" as it is typed; other countries are left as digits. */
function formatPhone(value) {
  let d = value.replace(/\D/g, '');
  if (!d.startsWith('998')) return `+${d.slice(0, 15)}`;
  d = d.slice(0, 12);
  const parts = [d.slice(0, 3), d.slice(3, 5), d.slice(5, 8), d.slice(8, 10), d.slice(10, 12)].filter(Boolean);
  return `+${parts.join(' ')}`;
}

/** The server's rules (functions/leadGuard.js), checked here first. */
function validName(v) {
  const n = v.replace(/\s+/g, ' ').trim();
  return n.length >= 2 && n.length <= 60 && /^[\p{L}][\p{L}\p{M}' .’‘ʼ`-]*$/u.test(n) ? n : null;
}
function validPhone(v) {
  let d = v.replace(/\D/g, '');
  if (/[^\d+\s()-]/.test(v)) return null;
  if (d.length === 9) d = `998${d}`;
  if (d.startsWith('998')) return d.length === 12 ? `+${d}` : null;
  return d.length >= 10 && d.length <= 15 ? `+${d}` : null;
}

function wireForm() {
  const form = dialog.querySelector('.lt-form');
  const phone = form.elements.phone;
  phone.addEventListener('input', () => {
    const atEnd = phone.selectionStart === phone.value.length;
    phone.value = formatPhone(phone.value);
    if (atEnd) phone.setSelectionRange(phone.value.length, phone.value.length);
    form.querySelector('[data-err="phone"]').hidden = true;
  });
  form.elements.name.addEventListener('input', () => { form.querySelector('[data-err="name"]').hidden = true; });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    submitLead(form);
  });
}

function setSending(form, on, label) {
  const btn = form.querySelector('.lt-submit');
  btn.disabled = on;
  btn.classList.toggle('is-busy', on);
  form.querySelector('.lt-submit-label').textContent = label || t().submit;
}

function formError(form, text) {
  const el = form.querySelector('.lt-form-error');
  el.hidden = !text;
  el.innerHTML = text ? `${esc(text)} <a href="${TELEGRAM}" target="_blank" rel="noopener">Telegram →</a>` : '';
}

async function submitLead(form) {
  if (sending) return;
  const tr = t();
  const name = validName(form.elements.name.value);
  const phone = validPhone(form.elements.phone.value);
  form.querySelector('[data-err="name"]').hidden = !!name;
  form.querySelector('[data-err="phone"]').hidden = !!phone;
  formError(form, '');
  if (!name || !phone) {
    (name ? form.elements.phone : form.elements.name).focus();
    return;
  }

  sending = true;
  setSending(form, true, tr.sending);
  try {
    // the token is asked for when the test starts; if that failed, now
    if (!state.token && !(await fetchToken())) throw new Error('network');
    const early = MIN_TEST_MS - (Date.now() - state.tokenAt);
    if (early > 0) {
      setSending(form, true, tr.waiting);
      await wait(early);
      setSending(form, true, tr.sending);
    }

    const body = {
      action: 'submit',
      token: state.token,
      test: TEST_VERSION,
      answers: state.answers,
      name,
      phone,
      goal: form.elements.goal.value || 'not_sure',
      lang: lang(),
      website: form.elements.website.value,
    };
    let { status, data } = await post(body);
    if (status === 425 && data.wait) {                    // the server's clock says "not yet"
      setSending(form, true, tr.waiting);
      await wait(Math.min(Number(data.wait) + 500, 60000));
      ({ status, data } = await post(body));
    }
    if (status === 403 && (data.error === 'expired' || data.error === 'token')) {
      // a sitting from long ago: a new token, and the short wait again
      if (!(await fetchToken())) throw new Error('network');
      setSending(form, true, tr.waiting);
      await wait(MIN_TEST_MS);
      ({ status, data } = await post({ ...body, token: state.token }));
    }

    if (status === 200 && data.success) {
      try { localStorage.setItem(LEAD_STORE, JSON.stringify({ at: Date.now(), name })); } catch { /* fine */ }
      track('generate_lead', { form_name: 'level_test', level: score(state.answers).level.id, form_group: body.goal });
      const card = dialog.querySelector('.lt-lead-card');
      card.querySelector('.lt-done-title').textContent = tr.doneTitle(name.split(' ')[0]);
      card.querySelector('.lt-done-text').textContent = data.duplicate ? tr.doneRepeat : tr.doneText;
      card.dataset.state = 'done';
      return;
    }
    if (status === 400 && (data.error === 'name' || data.error === 'phone')) {
      form.querySelector(`[data-err="${data.error}"]`).hidden = false;
      form.elements[data.error].focus();
      return;
    }
    if (status === 429) { formError(form, data.error === 'busy' ? tr.errBusy : tr.errRate); return; }
    formError(form, tr.errNet);
  } catch {
    formError(form, tr.errNet);
  } finally {
    sending = false;
    setSending(form, false);
  }
}

/* ───────────────────────── wiring ───────────────────────── */

function onQuizClick(e) {
  const opt = e.target.closest('.lt-option');
  if (opt) { choose(opt.dataset.value); return; }
  const toggle = e.target.closest('.lt-passage-toggle');
  if (toggle) {
    quizEl.dataset.passage = quizEl.dataset.passage === 'closed' ? 'open' : 'closed';
    renderQuiz();
    return;
  }
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'back') go(-1);
  else if (act === 'next') go(1);
  else if (act === 'finish') finishTest();
}

function onQuizKey(e) {
  if (quizEl.hidden || e.metaKey || e.ctrlKey || e.altKey) return;
  // only while the test has the focus (it takes it with every question)
  if (!quizEl.contains(document.activeElement)) return;
  const q = QUESTIONS[state.index];
  const k = e.key.toUpperCase();
  let i = ['1', '2', '3', '4'].indexOf(k);
  if (i < 0 && q.kind === 'mc') i = ['A', 'B', 'C', 'D'].indexOf(k);
  if (i >= 0 && i < q.options.length) {
    e.preventDefault();
    choose(choiceValue(q, i));
    return;
  }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const opts = [...quizEl.querySelectorAll('.lt-option')];
    const at = opts.indexOf(document.activeElement);
    if (at < 0) return;
    e.preventDefault();
    opts[(at + (e.key === 'ArrowDown' ? 1 : opts.length - 1)) % opts.length].focus();
  }
}

export function initLevelTest() {
  root = document.getElementById('level-test');
  dialog = document.getElementById('levelResult');
  if (!root || !dialog) return;
  quizEl = root.querySelector('[data-lt="quiz"]');

  state = load() || fresh();
  refreshIntro();

  root.querySelector('[data-lt-start]').addEventListener('click', () => {
    const s = load();
    if (s && !s.finished && s.answers.some((a) => a != null)) {
      state = s;
      startTest({ resume: true });
    } else {
      startTest();
    }
  });
  root.querySelector('[data-lt-result]').addEventListener('click', () => {
    const s = load();
    if (s?.finished) { state = s; openResult(score(s.answers)); }
  });
  quizEl.addEventListener('click', onQuizClick);
  document.addEventListener('keydown', onQuizKey);

  dialog.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'close') closeResult();
    if (act === 'retake') {
      closeResult();
      startTest();
    }
  });
  dialog.addEventListener('close', refreshIntro);

  // the words follow the site's language
  document.addEventListener('yes:languagechange', () => {
    if (!quizEl.hidden) renderQuiz();
    if (dialog.open && state.finished) {
      const filled = dialog.querySelector('.lt-lead-card')?.dataset.state;
      const form = dialog.querySelector('.lt-form');
      const keep = form && { name: form.elements.name.value, phone: form.elements.phone.value, goal: form.elements.goal.value };
      renderResult(score(state.answers));
      dialog.classList.add('is-revealed', 'no-anim');
      if (keep && filled === 'form') {
        const f = dialog.querySelector('.lt-form');
        f.elements.name.value = keep.name;
        f.elements.phone.value = keep.phone;
        if (keep.goal) f.elements.goal.value = keep.goal;
      }
    }
  });
}

export default { initLevelTest };
