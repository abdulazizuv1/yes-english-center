/**
 * Main Application Entry Point
 * Everything behind the first screen: Firebase, sign-in, the data and its
 * sliders, the forms and the level test. src/first-screen.js opens the page
 * and then imports this module.
 * @module main
 */

// Firebase imports
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { firebaseConfig } from "../config.js?v=20261228b";

// Module imports
import * as Auth from './modules/auth/auth.js?v=20261228b';
import * as AuthUI from './modules/auth/auth-ui.js?v=20261228b';
import * as DataLoader from './modules/data/data-loader.js?v=20261228b';
import * as UIRenderer from './modules/ui/renderer.js?v=20261228b';
import * as Skeleton from './modules/ui/skeleton.js?v=20261228b';
import * as SwiperConfig from './modules/swiper/swiper-config.js?v=20261228b';
import * as Language from './modules/language/language.js?v=20261228b';
import * as Helpers from './modules/utils/helpers.js?v=20261228b';
import * as Callback from './modules/callback/callback.js?v=20261228b';
import * as Performance from './modules/utils/performance.js?v=20261228b';
import * as LevelTest from './modules/level-test/level-test.js?v=20261228b';
import * as Motion from './modules/ui/motion.js?v=20261228b';

/**
 * Application State
 */
const AppState = {
  initialized: false,
  firebaseApp: null,
  auth: null,
  swipers: null,
};

/**
 * Initialize Firebase
 */
function initializeFirebase() {
  try {
    AppState.firebaseApp = initializeApp(firebaseConfig);
    AppState.auth = Auth.initAuth(AppState.firebaseApp);
    DataLoader.initFirestore(AppState.firebaseApp);
    
    return true;
  } catch (error) {
    return false;
  }
}

/**
 * Initialize Authentication
 */
function initializeAuth() {
  // Sent here by a page that needs a signed-in student (/?login=1&next=…):
  // open the sign-in dialog, and go back to that page once signed in.
  let loginRequested = AuthUI.takeLoginRequest();

  // Setup auth state change listener
  Auth.onAuthChange((user, userData) => {
    AuthUI.updateAuthUI(user, userData);
    if (user) window.yesIdentify?.(user.uid, userData?.role);

    // even over someone else's sign-in: a test's answers can only be sent
    // by the student who sat it, so that is who has to sign in here
    if (loginRequested) {
      loginRequested = false;
      AuthUI.showLoginPanel();
    }
    
    // Check if user needs to set up username
    if (user && userData && !Auth.hasValidName(userData)) {
      setTimeout(() => {
        AuthUI.showUsernamePanel();
      }, 500);
    }
  });

  // Initialize login form
  AuthUI.initLoginForm(async (usernameOrEmail, password) => {
    await Auth.login(usernameOrEmail, password);
    window.yesTrack?.("login", { method: "password" });
  });

  // Initialize username setup form
  AuthUI.initUsernameForm(async (name) => {
    const user = Auth.getCurrentUser();
    if (user) {
      await Auth.updateUserName(user.uid, name);
    }
  });

  // Initialize mock redirect
  AuthUI.initMockRedirect(() => Auth.isAuthenticated());

  // Logout (the header buttons call it)
  window.logoutUser = async function() {
    try {
      await Auth.logout();
      AuthUI.clearLoginForm();
    } catch (err) {
      alert("Logout failed: " + err.message);
    }
  };

}

/**
 * Load and render data
 */
async function loadAndRenderData() {
  try {
    // (the requests are already under way: public-lists.js)
    const data = await DataLoader.loadAllData();

    // Render groups
    if (data.groups) {
      const groupsWrapper = document.querySelector("#groups .swiper-wrapper");
      UIRenderer.renderGroups(data.groups, groupsWrapper);
      SwiperConfig.updateSwiper(".mySwiper");
    }

    // Render results (a continuous strip, not a slider)
    if (data.results) {
      UIRenderer.renderResults(data.results, document.querySelector("#results .results-track"));
    }

    // Render feedbacks
    if (data.feedbacks) {
      const feedbacksWrapper = document.querySelector("#feedbacks .swiper-wrapper");
      UIRenderer.renderFeedbacks(data.feedbacks, feedbacksWrapper);
      SwiperConfig.updateSwiper(".mySwiper2");
    }

    // Update all swipers
    SwiperConfig.updateAllSwipers();

  } catch (error) {
    // Error loading and rendering data
  }
}

/**
 * Initialize UI
 */
async function initializeUI() {
  // Show skeleton loaders immediately
  Skeleton.showAllSkeletons();

  // Initialize Swipers with skeleton content
  AppState.swipers = SwiperConfig.initAllSwipers();

  // Load and render data
  await loadAndRenderData();
  const { glass } = Motion.initMotion();  // already running (first-screen.js); the cards need its tools
  Motion.dealCards();
  glass.then(() => setTimeout(fetchPicturesAhead, 700));
}

/**
 * The pictures further down take about a second each on their way from the
 * storage. They set off once the first screen stands, not when the visitor is
 * already looking at the empty place.
 */
function fetchPicturesAhead() {
  const line = navigator.connection;
  if (line?.saveData || /2g/.test(line?.effectiveType || '')) return;
  document.querySelectorAll('section img[loading="lazy"]').forEach((img) => {
    img.fetchPriority = 'low';
    img.loading = 'eager';
  });
}

/**
 * Main initialization function
 */
async function startApp() {
  if (AppState.initialized) {
    return;
  }


  try {
    // 1. Initialize Firebase
    if (!initializeFirebase()) {
      throw new Error('Firebase initialization failed');
    }

    // 2. Initialize Authentication
    initializeAuth();

    // (the language, smooth scrolling and the stage are already up: first-screen.js)

    // 3. Initialize Performance Tracking
    Performance.initPerformanceTracking();

    // 4. Initialize Callback Form and the level test
    Callback.initCallbackForm();
    LevelTest.initLevelTest();

    // 5. Initialize UI
    await initializeUI();

    AppState.initialized = true;

  } catch (error) {
    Helpers.hideLoader();
    alert('Failed to initialize application. Please refresh the page.');
  }
}

// first-screen.js brings this module in, usually long after the page was parsed
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", startApp);
else startApp();

/**
 * Export for testing and debugging
 */
export default {
  AppState,
  startApp,
  Auth,
  AuthUI,
  DataLoader,
  UIRenderer,
  Skeleton,
  SwiperConfig,
  Language,
  Helpers,
  Performance
};

// Make modules available globally for debugging
window.App = {
  ...window.App,                       // the stage is there already
  startApp,
  Auth,
  AuthUI,
  DataLoader,
  UIRenderer,
  Skeleton,
  SwiperConfig,
  Language,
  Helpers,
  Performance,
  Callback,
  AppState
};

