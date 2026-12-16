/**
 * Main Application Entry Point
 * Orchestrates all modules and application initialization
 * @module main
 */

// Firebase imports
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { firebaseConfig } from "../config.js?v=20261216";

// Module imports
import * as Auth from './modules/auth/auth.js?v=20261216';
import * as AuthUI from './modules/auth/auth-ui.js?v=20261216';
import * as DataLoader from './modules/data/data-loader.js?v=20261216';
import * as UIRenderer from './modules/ui/renderer.js?v=20261216';
import * as Skeleton from './modules/ui/skeleton.js?v=20261216';
import * as SwiperConfig from './modules/swiper/swiper-config.js?v=20261216';
import * as Language from './modules/language/language.js?v=20261216';
import * as Helpers from './modules/utils/helpers.js?v=20261216';
import * as Callback from './modules/callback/callback.js?v=20261216';
import * as Performance from './modules/utils/performance.js?v=20261216';
import * as SmoothScroll from './modules/ui/smooth-scroll.js?v=20261216';
import * as LevelTest from './modules/level-test/level-test.js?v=20261216';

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
    // Load data with priority (groups first)
    const data = await DataLoader.loadAllData();

    // Render groups first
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

  // Hide loader
  setTimeout(() => Helpers.hideLoader(), 500);

  // Load and render data
  await loadAndRenderData();

}

/**
 * Initialize Language
 */
function initializeLanguage() {
  Language.initLanguageOnLoad();
  Language.initLanguageSwitchers();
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

    // 3. Initialize Language
    initializeLanguage();

    // 4. Initialize Performance Tracking
    Performance.initPerformanceTracking();

    // 5. Initialize Callback Form
    Callback.initCallbackForm();
    LevelTest.initLevelTest();

    // 5b. Smooth scrolling (skipped for reduced motion)
    SmoothScroll.initSmoothScroll();

    // 6. Initialize UI
    await initializeUI();

    AppState.initialized = true;

  } catch (error) {
    Helpers.hideLoader();
    alert('Failed to initialize application. Please refresh the page.');
  }
}

/**
 * DOM Content Loaded Event
 */
document.addEventListener("DOMContentLoaded", () => {
  startApp();
});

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

