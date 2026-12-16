// Starts the writing test and ties the pieces together.
//
// Like the real computer-delivered test: an instructions screen, then one
// hour for both parts. The task is on the left (highlights and notes work
// on it), the answer box on the right with its word count under it, and
// the part bar along the bottom moves between Part 1 and Part 2 at any
// time. Both answers are written to this computer as they are typed, so a
// refresh, a crash or no internet loses nothing, and the clock counts to a
// fixed deadline, so a refresh never buys time. When the time is up the
// answers are submitted by themselves.
//
// Opened with ?fullmock=<id> this is the last part of the full mock: the
// tasks come from the full mock's document and the finished essays are
// sent together with the listening and reading results (see full/flow.js).
import { writingState } from "./state.js?v=3.11";
import { loadSession, saveSession, saveOnLeave, sessionKey, TEST_DURATION_MS } from "./session.js?v=3.11";
import { renderPart, countWords } from "./render.js?v=3.11";
import { buildFooter, updateFooter } from "./nav.js?v=3.11";
import { initMarks } from "./marks.js?v=3.11";
import { startClock } from "./timer.js?v=3.11";
import { createSubmitter, confirmFinish } from "./submit.js?v=3.11";
import { initChrome, applySettings } from "./chrome.js?v=3.11";
import { initClear } from "./clear.js?v=3.11";
import { enterStage, writingData, partTestId, stageNumber, STAGES } from "../../full/flow.js?v=3.11";
import { initLeave } from "../../engine/leave.js?v=3.11";
import { startPresence } from "../../engine/presence.js?v=3.11";

// staff who sit tests without a clock
const UNTIMED = new Set(["alisher@yescenter.uz"]);
const TEST_CACHE = (testId) => `ielts-writing:v2:test:${testId}`;
const ROLE_CACHE = (uid) => `ielts-writing:v2:role:${uid}`;
const LOAD_TIMEOUT_MS = 10000;
const ROLE_TIMEOUT_MS = 5000;
const SAVE_DELAY_MS = 400;

// Is this an admin account? Remembered on this computer, so the staff
// control is still there offline. The rules behind every write are what
// actually protect the data.
async function isAdminAccount(deps, uid) {
  let cached = null;
  try { cached = localStorage.getItem(ROLE_CACHE(uid)); } catch { /* no storage */ }
  try {
    const snap = await Promise.race([
      deps.getDoc(deps.doc(deps.db, "users", uid)),
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ROLE_TIMEOUT_MS)),
    ]);
    const role = snap.exists() ? snap.data().role || "" : "";
    try { localStorage.setItem(ROLE_CACHE(uid), role); } catch { /* no storage */ }
    return role === "admin";
  } catch {
    return cached === "admin";
  }
}

function showLoadError(message) {
  const el = document.getElementById("loadError");
  el.querySelector("p").textContent = message;
  el.hidden = false;
  document.body.classList.remove("loading");
}

function waitForPin(correctPin) {
  return new Promise((resolve) => {
    const modal = document.getElementById("pinModal");
    const input = document.getElementById("pinInput");
    const error = document.getElementById("pinError");
    modal.hidden = false;
    input.focus();
    const attempt = () => {
      if (input.value.trim() === String(correctPin)) {
        modal.hidden = true;
        resolve();
      } else {
        error.hidden = false;
        input.value = "";
        input.focus();
      }
    };
    document.getElementById("pinConfirm").addEventListener("click", attempt);
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") attempt(); });
  });
}

function readCachedTest(testId) {
  try { return JSON.parse(localStorage.getItem(TEST_CACHE(testId)) || "null"); } catch { return null; }
}

function cacheTest(testId, data) {
  try { localStorage.setItem(TEST_CACHE(testId), JSON.stringify({ data, cachedAt: Date.now() })); } catch { /* optional */ }
}

async function fetchTest(deps, testId, hasSitting) {
  const cached = readCachedTest(testId);
  // mid-sitting, the copy on this computer wins: it opens with no internet,
  // and the task cannot change under the student if someone edits it
  if (hasSitting && cached?.data) return cached.data;
  try {
    const snap = await Promise.race([
      deps.getDoc(deps.doc(deps.db, "writingTests", testId)),
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), LOAD_TIMEOUT_MS)),
    ]);
    if (!snap.exists()) return null;
    const data = snap.data();
    cacheTest(testId, data);
    return data;
  } catch (err) {
    if (cached?.data) return cached.data;
    throw err;
  }
}

export async function initWritingTest(deps) {
  // the way back to the dashboard works from the first moment, even if the test never opens
  const fullmockId = new URLSearchParams(window.location.search).get("fullmock");
  initLeave({
    href: `/pages/dashboard/#/${fullmockId ? "fullmock" : "writing"}`,
    isLive: () => {
      const s = writingState.session;
      return !!s && !!s.startedAt && !s.finished;
    },
    warning: () => "Your writing is saved on this computer, but the clock does not stop: the hour keeps running while you are away.",
  });

  const { auth, onAuthStateChanged } = deps;
  document.body.classList.add("loading");

  // signing in is remembered on this computer, so this works offline too
  const user = await new Promise((resolve) => {
    const unsub = onAuthStateChanged(auth, (u) => { unsub(); resolve(u); });
  });
  if (!user) {
    // not signed in: the home page opens its sign-in dialog and sends the student back here
    window.location.replace(`/?login=1&next=${encodeURIComponent(location.pathname + location.search + location.hash)}`);
    return;
  }

  const params = new URLSearchParams(window.location.search);
  const fullmock = params.get("fullmock");
  writingState.fullmock = fullmock || null;
  writingState.testId = fullmock ? partTestId(fullmock) : params.get("testId") || "test-1";
  writingState.user = { uid: user.uid, email: user.email || "" };
  writingState.unlimited = UNTIMED.has(user.email);
  document.getElementById("candidate").textContent = user.email || "Candidate";
  startPresence(deps, user.uid, () => {
    const s = writingState.session;
    if (!s?.startedAt || s.finished) return null;
    return {
      type: "writing",
      testId: writingState.fullmock || writingState.testId,
      mode: writingState.fullmock ? "fullmock" : "mock",
      part: s.part,
      startedAt: s.startedAt,
    };
  });

  const submitter = createSubmitter(deps);
  let data;

  if (fullmock) {
    let gate;
    try {
      gate = await enterStage(deps, user.uid, fullmock, "writing");
    } catch (err) {
      showLoadError(err?.code === "not-found"
        ? "This test could not be found."
        : "The test could not be loaded. Check the internet connection and refresh the page.");
      return;
    }
    if (!gate) return;                      // on its way to the part the student is on
    writingState.fullmockTest = gate.test;
    if (gate.sitting.finished) {
      // the whole full mock is submitted, maybe still waiting for internet
      document.body.classList.remove("loading");
      submitter.send();
      return;
    }
    data = writingData(gate.test);
  } else {
    writingState.isAdmin = await isAdminAccount(deps, user.uid);
    let hadSitting = false;
    try { hadSitting = !!localStorage.getItem(sessionKey(user.uid, writingState.testId)); } catch { /* no storage */ }
    let raw;
    try {
      raw = await fetchTest(deps, writingState.testId, hadSitting);
    } catch {
      showLoadError("The test could not be loaded. Check the internet connection and refresh the page.");
      return;
    }
    if (!raw) {
      showLoadError("This test could not be found.");
      return;
    }
    // some tests keep their tasks one level down, under their own id
    data = raw[writingState.testId] || raw;
    data.accessPin = raw.accessPin || data.accessPin;
  }

  if (!data.task1?.question && !data.task2?.question) {
    showLoadError("This test has no tasks yet. Tell your teacher.");
    return;
  }
  writingState.title = data.title || "";
  writingState.tasks = [
    { question: data.task1?.question || "", imageUrl: data.task1?.imageUrl || null },
    { question: data.task2?.question || "" },
  ];
  document.title = fullmock ? "IELTS Full Mock · Writing" : "IELTS Academic Writing";

  const session = loadSession(user.uid, writingState.testId);
  if (session.part > 1) session.part = 0;

  // a sitting already submitted (maybe still waiting for internet) resumes
  // sending instead of reopening the answers
  if (session.finished) {
    document.body.classList.remove("loading");
    submitter.send();
    return;
  }

  if (!fullmock && data.accessPin && !session.pinOk) {
    document.body.classList.remove("loading");
    await waitForPin(data.accessPin);
    session.pinOk = true;
    saveSession();
  }

  start(session, submitter);
}

function start(session, submitter) {
  const prompt = document.getElementById("promptPane");
  const answers = [document.getElementById("answer1"), document.getElementById("answer2")];
  const wordCount = document.getElementById("wordCount");
  let shownPart = null;
  let saveTimer = null;
  let stopClock = () => {};

  answers.forEach((box, i) => { box.value = session.answers[i] || ""; });

  const saveScroll = () => {
    if (shownPart === null) return;
    session.scroll[shownPart] = { prompt: prompt.scrollTop, answer: answers[shownPart].scrollTop };
  };

  const showCount = () => {
    const n = countWords(answers[session.part].value);
    wordCount.textContent = String(n);
  };

  const showPart = (index, { focus = false } = {}) => {
    saveScroll();
    session.part = index;
    renderPart(index, { prompt, answers });
    shownPart = index;
    const pos = session.scroll[index];
    prompt.scrollTop = pos ? pos.prompt : 0;
    const box = answers[index];
    box.scrollTop = pos ? pos.answer : 0;
    if (focus) {
      box.focus({ preventScroll: true });
      const caret = Math.min(session.caret[index] ?? box.value.length, box.value.length);
      box.setSelectionRange(caret, caret);
    }
    showCount();
    updateFooter();
    saveSession();
  };

  // typing: the answer, the word count and the part bar keep up at once;
  // the write to this computer follows a moment later (and on leaving)
  const keepAnswer = (i) => {
    session.answers[i] = answers[i].value;
    session.caret[i] = answers[i].selectionStart;
  };
  answers.forEach((box, i) => {
    box.addEventListener("input", () => {
      keepAnswer(i);
      showCount();
      updateFooter();
      clearTimeout(saveTimer);
      saveTimer = setTimeout(saveSession, SAVE_DELAY_MS);
    });
    box.addEventListener("keyup", () => { session.caret[i] = box.selectionStart; });
    box.addEventListener("click", () => { session.caret[i] = box.selectionStart; });
  });

  let scrollTimer = null;
  const onScroll = () => {
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => { saveScroll(); saveSession(); }, 250);
  };
  prompt.addEventListener("scroll", onScroll, { passive: true });
  answers.forEach((box) => box.addEventListener("scroll", onScroll, { passive: true }));

  buildFooter({ onPart: (index) => { if (index !== session.part) showPart(index, { focus: true }); } });

  const marksUi = initMarks({ zones: { passage: prompt }, getPart: () => session.part });
  initChrome();
  applySettings();
  saveOnLeave(() => { if (shownPart !== null) { keepAnswer(shownPart); saveScroll(); } });

  /* ── finishing ── */
  const finish = async ({ auto = false } = {}) => {
    if (auto) document.getElementById("finishModal").hidden = true;
    clearTimeout(saveTimer);
    answers.forEach((_, i) => keepAnswer(i));
    saveSession();
    if (!auto) {
      const ok = await confirmFinish();
      if (!ok) return;
    }
    stopClock();
    submitter.finish({ auto });
  };
  document.getElementById("finishBtn").addEventListener("click", () => finish());

  const runClock = () => {
    stopClock();
    stopClock = startClock({
      el: document.getElementById("timeLeft"),
      getDeadline: () => session.deadline,
      unlimited: writingState.unlimited,
      onExpire: () => finish({ auto: true }),
    });
  };

  // staff may empty a sitting to check a test again; never inside the full mock
  if (writingState.isAdmin && !writingState.fullmock) {
    initClear({
      onCleared: () => {
        marksUi?.closeMenu();
        marksUi?.closeNote();
        answers.forEach((box) => { box.value = ""; });
        showPart(session.part);
      },
    });
  }

  showPart(session.part);
  document.body.classList.remove("loading");

  if (session.startedAt) {
    runClock();
    return;
  }

  // the instructions come first; the hour starts with "Start test"
  const intro = document.getElementById("introModal");
  intro.querySelector("[data-intro=title]").textContent = writingState.title;
  if (writingState.fullmock) {
    const stage = intro.querySelector("[data-intro=stage]");
    stage.textContent = `Full mock · Part ${stageNumber("writing")} of ${STAGES.length}`;
    stage.hidden = false;
  }
  intro.hidden = false;
  document.body.classList.add("intro-open");
  const startBtn = document.getElementById("startBtn");
  startBtn.focus();
  startBtn.addEventListener("click", () => {
    session.startedAt = Date.now();
    session.deadline = session.startedAt + TEST_DURATION_MS;
    saveSession();
    window.yesTrack?.("test_start", {
      test_type: "writing",
      test_id: writingState.fullmock || writingState.testId,
      test_mode: writingState.fullmock ? "fullmock" : "mock",
    });
    intro.hidden = true;
    document.body.classList.remove("intro-open");
    runClock();
    showPart(session.part, { focus: true });
  }, { once: true });
}
