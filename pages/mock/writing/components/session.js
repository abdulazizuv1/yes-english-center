// The student's sitting, kept on this computer.
//
// Every change is written straight to localStorage, which works with no
// internet at all, so a refresh, a crash or a dropped connection costs
// nothing. The key includes the student's uid and the test: the old page
// kept one answer per task for every writing test and every student on the
// computer ("writing_test_task1"), so the next student opened a test with
// someone else's essay in it.
import { writingState } from "./state.js?v=3.13";

const PREFIX = "ielts-writing:v2";
export const TEST_DURATION_MS = 60 * 60 * 1000;

let storageBroken = false;
const listeners = new Set();

export const sessionKey = (uid, testId) => `${PREFIX}:${uid}:${testId}`;

function makeAttemptId(uid, testId) {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${testId}-${uid.slice(0, 8)}-${Date.now().toString(36)}-${rand}`;
}

export function newSession(uid, testId, now = Date.now()) {
  return {
    v: 2,
    attemptId: makeAttemptId(uid, testId),
    startedAt: null,    // "Start test" was pressed
    deadline: null,     // startedAt + one hour; the clock counts to this
    answers: ["", ""],  // Part 1, Part 2
    caret: [0, 0],      // where the cursor was in each answer
    part: 0,
    scroll: {},         // part -> { prompt, answer } scroll offsets
    split: 0.5,         // task pane width, as a fraction
    marks: [],          // highlights and notes on the task, see marks.js
    settings: { size: "standard", contrast: "bw" },
    timerHidden: false,
    pinOk: false,
    finished: false,    // true once submitted (sent or still waiting)
    payload: null,      // the result waiting to be sent
    savedAt: now,
  };
}

function read(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** The saved sitting as it is, or null. Starts nothing. */
export const savedSession = (uid, testId) => read(sessionKey(uid, testId));

/** Loads the student's sitting, or starts one. */
export function loadSession(uid, testId) {
  let session = read(sessionKey(uid, testId));
  if (!session || session.v !== 2) session = newSession(uid, testId);

  // anything missing from an older save gets its default
  const blank = newSession(uid, testId);
  for (const k of Object.keys(blank)) {
    if (session[k] === undefined) session[k] = blank[k];
  }
  session.settings = { ...blank.settings, ...(session.settings || {}) };

  // the old page's shared keys: never anyone's essay to keep
  try {
    localStorage.removeItem("writing_test_task1");
    localStorage.removeItem("writing_test_task2");
  } catch { /* nothing to clean */ }

  writingState.session = session;
  saveSession();
  return session;
}

/** Writes the sitting now. Small and fast, so it is called on every change. */
export function saveSession() {
  const s = writingState.session;
  const u = writingState.user;
  if (!s || !u) return false;
  s.savedAt = Date.now();
  try {
    localStorage.setItem(sessionKey(u.uid, writingState.testId), JSON.stringify(s));
    if (storageBroken) {
      storageBroken = false;
      listeners.forEach((fn) => fn(true));
    }
    return true;
  } catch (err) {
    // private windows and full disks refuse writes; the student must know
    if (!storageBroken) {
      storageBroken = true;
      listeners.forEach((fn) => fn(false, err));
    }
    return false;
  }
}

export function clearSession() {
  const u = writingState.user;
  if (!u) return;
  try { localStorage.removeItem(sessionKey(u.uid, writingState.testId)); } catch { /* gone already */ }
}

/** Tells the page when saving starts failing, or works again. */
export function onStorageHealth(fn) {
  listeners.add(fn);
}

// last chance to write before the tab closes or goes to the background
export function saveOnLeave(beforeSave) {
  const flush = () => { beforeSave?.(); saveSession(); };
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
  });
}
