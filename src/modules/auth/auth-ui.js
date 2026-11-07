/**
 * Auth UI Module
 * The sign-in dialog, the first-sign-in name dialog and the header buttons.
 *
 * Errors are shown inside the card, in the visitor's language, never in
 * an alert. The password can be shown with the eye button; it is hidden
 * again, and the typed password cleared, whenever the dialog closes,
 * because the centre's computers are shared.
 * @module auth/auth-ui
 */

const LANGS = ['en', 'ru', 'uz'];

function currentLang() {
  try {
    const stored = localStorage.getItem('yes-language');
    if (LANGS.includes(stored)) return stored;
  } catch { /* storage blocked: fall back to English */ }
  return 'en';
}

/** The translation of a lang.js key in the current language. */
export function t(key) {
  const entry = window.langArr && window.langArr[key];
  return (entry && (entry[currentLang()] || entry.en)) || key;
}

const $ = (sel) => document.querySelector(sel);
const isOpen = (panel) => !!panel && panel.style.display === 'flex';

/**
 * Update authentication UI based on user state
 * @param {Object|null} user - Firebase user object
 * @param {Object|null} userData - User data from Firestore
 */
export function updateAuthUI(user, userData = null) {
  const isLoggedIn = !!user;
  const isAdmin = userData && userData.role === 'admin';

  // the login buttons keep their translated text (lng_nav_btn)
  ['loginBtn', 'mobileLoginBtn'].forEach((id) => {
    const btn = document.getElementById(id);
    if (btn) btn.style.display = isLoggedIn ? 'none' : 'block';
  });
  ['logoutBtn', 'mobileLogoutBtn'].forEach((id) => {
    const btn = document.getElementById(id);
    if (btn) btn.style.display = isLoggedIn ? 'block' : 'none';
  });

  // Admin settings link (admin only)
  document.querySelectorAll('.settings-link').forEach((link) => {
    link.style.display = isAdmin ? 'block' : 'none';
  });

  // Student settings link (all authenticated users)
  document.querySelectorAll('.student-settings-link').forEach((link) => {
    link.style.display = isLoggedIn ? 'block' : 'none';
  });
}

/* ───────────────────────── inline errors ───────────────────────── */

function showError(boxId, message, invalidFields = []) {
  const box = document.getElementById(boxId);
  if (!box) {
    alert(message);
    return;
  }
  box.querySelector('.auth-error-text').textContent = message;
  box.hidden = false;
  // replay the shake when the same error comes back
  box.style.animation = 'none';
  void box.offsetWidth;
  box.style.animation = '';
  invalidFields.forEach((field) => field && field.setAttribute('aria-invalid', 'true'));
}

function clearError(boxId) {
  const box = document.getElementById(boxId);
  if (!box) return;
  box.hidden = true;
  box.closest('.auth-card')?.querySelectorAll('[aria-invalid]').forEach((field) => {
    field.removeAttribute('aria-invalid');
  });
}

/** One clear sentence for whatever Firebase (or the username lookup) threw. */
export function loginErrorMessage(error, typed = '') {
  const code = (error && error.code) || '';
  const message = (error && error.message) || '';

  if (!navigator.onLine || code === 'auth/network-request-failed' || code === 'unavailable') {
    return t('lng_login_err_net');
  }
  if (code === 'auth/too-many-requests') return t('lng_login_err_many');
  if (code === 'auth/user-disabled') return t('lng_login_err_disabled');
  // looking a username up needs a signed-in user, so only emails work here
  if (code === 'permission-denied' && !typed.includes('@')) return t('lng_login_err_email');
  if (
    message === 'Username not found' ||
    [
      'auth/invalid-credential',
      'auth/invalid-login-credentials',
      'auth/wrong-password',
      'auth/user-not-found',
      'auth/invalid-email',
      'auth/missing-password',
    ].includes(code)
  ) {
    return t('lng_login_err_wrong');
  }
  return t('lng_login_err_other');
}

/**
 * Show login error message
 * @param {string} message - Error message
 */
export function showLoginError(message) {
  showError('loginError', message);
}

/**
 * Show login success message
 */
export function showLoginSuccess() {
  // the dialog closing and the header switching to "Logout" say it already
}

/* ───────────────────────── the password eye ───────────────────────── */

function setPasswordVisible(show) {
  const input = $('#login_password');
  const eye = $('.auth-eye');
  if (!input) return;

  const focused = document.activeElement === input;
  const { selectionStart, selectionEnd } = input;
  input.type = show ? 'text' : 'password';
  if (focused) {
    try { input.setSelectionRange(selectionStart, selectionEnd); } catch { /* not every type allows it */ }
  }
  if (eye) {
    eye.setAttribute('aria-pressed', String(show));
    eye.setAttribute('aria-label', t(show ? 'lng_login_hide' : 'lng_login_show'));
    eye.title = eye.getAttribute('aria-label');
  }
}

function initPasswordEye() {
  const input = $('#login_password');
  const eye = $('.auth-eye');
  const caps = $('#loginCaps');
  if (!input || !eye) return;

  // pressing the eye leaves the caret where it was in the field
  eye.addEventListener('pointerdown', (e) => e.preventDefault());
  eye.addEventListener('click', () => setPasswordVisible(input.type === 'password'));

  if (caps) {
    const checkCaps = (e) => {
      if (typeof e.getModifierState !== 'function') return;
      caps.hidden = !e.getModifierState('CapsLock');
    };
    input.addEventListener('keydown', checkCaps);
    input.addEventListener('keyup', checkCaps);
    input.addEventListener('blur', () => { caps.hidden = true; });
  }
}

/* ──────────── arriving from a page that needs a signed-in user ──────────── */

// /?login=1&next=/pages/... : where to go once the student has signed in
let nextAfterLogin = null;

function sameSitePath(raw) {
  if (!raw) return null;
  try {
    const url = new URL(raw, window.location.origin);
    if (url.origin !== window.location.origin) return null;   // never off the site
    return url.pathname + url.search + url.hash;
  } catch {
    return null;
  }
}

/**
 * Reads ?login=1&next=… once and takes it off the address bar.
 * @returns {boolean} whether the sign-in dialog was asked for
 */
export function takeLoginRequest() {
  const params = new URLSearchParams(window.location.search);
  if (!params.has('login')) return false;
  nextAfterLogin = sameSitePath(params.get('next'));
  params.delete('login');
  params.delete('next');
  const rest = params.toString();
  try {
    history.replaceState(history.state, '', window.location.pathname + (rest ? `?${rest}` : '') + window.location.hash);
  } catch { /* the address bar keeps the query: harmless */ }
  return true;
}

/* ───────────────────────── dialogs ───────────────────────── */

let lastOpener = null;

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Tab and Shift+Tab stay inside an open dialog. */
function trapFocus(panel) {
  panel.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || !isOpen(panel)) return;
    const items = [...panel.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });
}

function labelDialog() {
  const close = $('.auth-close');
  if (close) close.setAttribute('aria-label', t('lng_login_close'));
  setPasswordVisible(false);
}

/**
 * Show login panel
 */
export function showLoginPanel() {
  const loginPanel = $('.login_panel');
  if (!loginPanel) return;
  if (!isOpen(loginPanel)) lastOpener = document.activeElement;

  labelDialog();
  clearError('loginError');
  loginPanel.style.display = 'flex';
  document.body.style.overflow = 'hidden';

  setTimeout(() => {
    const email = $('#login_email');
    const password = $('#login_password');
    (email && email.value ? password : email)?.focus();
  }, 60);
}

/**
 * Hide login panel
 */
export function hideLoginPanel() {
  const loginPanel = $('.login_panel');
  if (!isOpen(loginPanel)) return;

  loginPanel.style.display = 'none';
  if (!isOpen($('.username_panel'))) document.body.style.overflow = '';

  // a shared computer: the password neither stays visible nor stays typed
  const password = $('#login_password');
  if (password) password.value = '';
  setPasswordVisible(false);
  const caps = $('#loginCaps');
  if (caps) caps.hidden = true;
  clearError('loginError');

  if (lastOpener && lastOpener.isConnected && lastOpener.offsetParent !== null) {
    lastOpener.focus({ preventScroll: true });
  }
  lastOpener = null;
}

/**
 * Toggle login panel visibility
 */
export function toggleLoginPanel() {
  if (isOpen($('.login_panel'))) hideLoginPanel();
  else showLoginPanel();
}

/**
 * Clear login form
 */
export function clearLoginForm() {
  const email = $('#login_email');
  const password = $('#login_password');
  if (email) email.value = '';
  if (password) password.value = '';
  setPasswordVisible(false);
}

/**
 * Show a submit button's loading state
 * @param {HTMLElement} button - The dialog's submit button
 * @param {boolean} isLoading - Loading state
 */
export function setLoginLoading(button, isLoading) {
  if (!button) return;
  const isSetup = button.classList.contains('username_submit');
  const label = button.querySelector('.auth-submit-text');
  const key = isLoading
    ? (isSetup ? 'lng_setup_saving' : 'lng_login_loading')
    : (isSetup ? 'lng_setup_submit' : 'lng_login_submit');

  button.disabled = isLoading;
  button.classList.toggle('is-loading', isLoading);
  button.setAttribute('aria-busy', String(isLoading));
  if (label) label.textContent = t(key);
}

/**
 * Show username setup panel
 */
export function showUsernamePanel() {
  const usernamePanel = $('.username_panel');
  if (!usernamePanel) return;
  clearError('setupError');
  usernamePanel.style.display = 'flex';
  document.body.style.overflow = 'hidden';
  setTimeout(() => $('#setup_username')?.focus(), 60);
}

/**
 * Hide username setup panel
 */
export function hideUsernamePanel() {
  const usernamePanel = $('.username_panel');
  if (!isOpen(usernamePanel)) return;
  usernamePanel.style.display = 'none';
  if (!isOpen($('.login_panel'))) document.body.style.overflow = '';
}

/**
 * Clear username form
 */
export function clearUsernameForm() {
  const input = $('#setup_username');
  if (input) input.value = '';
}

/**
 * Initialize login form handlers
 * @param {Function} onLogin - Login handler function
 */
export function initLoginForm(onLogin) {
  const form = $('.login form');
  const emailInput = $('#login_email');
  const passwordInput = $('#login_password');
  const loginButton = $('.login_submit');
  const closeButton = $('.close_btn');
  const loginPanel = $('.login_panel');

  initPasswordEye();

  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (loginButton && loginButton.disabled) return;

      const email = emailInput ? emailInput.value.trim() : '';
      // trimmed as it always was: a stray space from a phone keyboard is not part of it
      const password = passwordInput ? passwordInput.value.trim() : '';
      clearError('loginError');

      if (!email || !password) {
        showError('loginError', t('lng_login_err_empty'), [!email && emailInput, !password && passwordInput]);
        (!email ? emailInput : passwordInput)?.focus();
        return;
      }
      if (!navigator.onLine) {
        showError('loginError', t('lng_login_err_net'));
        return;
      }

      setLoginLoading(loginButton, true);
      try {
        await onLogin(email, password);
        clearLoginForm();
        hideLoginPanel();
        if (nextAfterLogin) {
          const next = nextAfterLogin;
          nextAfterLogin = null;
          window.location.assign(next);
        }
      } catch (error) {
        const message = loginErrorMessage(error, email);
        const wrong = message === t('lng_login_err_wrong');
        showError('loginError', message, wrong ? [passwordInput] : []);
        if (wrong && passwordInput) {
          passwordInput.focus();
          passwordInput.select();
        }
      } finally {
        setLoginLoading(loginButton, false);
      }
    });

    // typing again takes the error away
    [emailInput, passwordInput].forEach((input) => {
      input?.addEventListener('input', () => {
        if (input.hasAttribute('aria-invalid') || !$('#loginError')?.hidden) clearError('loginError');
      });
    });
  }

  if (closeButton) closeButton.addEventListener('click', hideLoginPanel);

  if (loginPanel) {
    // a click on the dimmed page closes; a drag that ends there does not
    let downOnBackdrop = false;
    loginPanel.addEventListener('pointerdown', (e) => { downOnBackdrop = e.target === loginPanel; });
    loginPanel.addEventListener('click', (e) => {
      if (e.target === loginPanel && downOnBackdrop) hideLoginPanel();
      downOnBackdrop = false;
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isOpen(loginPanel)) hideLoginPanel();
    });
    trapFocus(loginPanel);
  }
}

/**
 * Initialize mock test redirect
 * @param {Function} isUserAuthenticated - Function to check auth state
 */
export function initMockRedirect(isUserAuthenticated) {
  document.querySelectorAll('#mockLink, #mobileTokenLink').forEach((mockLink) => {
    mockLink.addEventListener('click', (e) => {
      e.preventDefault();
      if (isUserAuthenticated()) {
        window.location.href = '/pages/dashboard/';
      } else {
        showLoginPanel();
      }
    });
  });
}

/**
 * Initialize username setup form handlers
 * @param {Function} onUsernameSubmit - Username submit handler function
 */
export function initUsernameForm(onUsernameSubmit) {
  const form = $('#username-setup-form');
  const input = $('#setup_username');
  const submitButton = $('.username_submit');
  const panel = $('.username_panel');

  if (panel) trapFocus(panel);
  if (!form) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (submitButton && submitButton.disabled) return;

    const name = input ? input.value.trim().replace(/\s+/g, ' ') : '';
    clearError('setupError');

    if (!name || name === 'No name') {
      showError('setupError', t('lng_setup_err_empty'), [input]);
      input?.focus();
      return;
    }

    setLoginLoading(submitButton, true);
    try {
      await onUsernameSubmit(name);
      clearUsernameForm();
      hideUsernamePanel();
    } catch {
      showError('setupError', !navigator.onLine ? t('lng_login_err_net') : t('lng_setup_err'));
    } finally {
      setLoginLoading(submitButton, false);
    }
  });

  input?.addEventListener('input', () => {
    if (!$('#setupError')?.hidden) clearError('setupError');
  });
}

// Make functions globally available for compatibility
window.toggleLogin = toggleLoginPanel;
window.closeLogin = hideLoginPanel;
window.updateAuthUI = updateAuthUI;

export default {
  updateAuthUI,
  showLoginPanel,
  hideLoginPanel,
  toggleLoginPanel,
  clearLoginForm,
  setLoginLoading,
  showLoginError,
  showLoginSuccess,
  loginErrorMessage,
  takeLoginRequest,
  initLoginForm,
  initMockRedirect,
  showUsernamePanel,
  hideUsernamePanel,
  clearUsernameForm,
  initUsernameForm,
  t,
};
