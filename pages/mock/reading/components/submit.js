// Finishing the test.
//
// The finished result is first written to this computer, then sent. If the
// internet is down it waits here and goes out by itself when the
// connection returns, even after a refresh. Each sitting has one fixed
// result id, so sending twice can never create two results, and a
// second send after a silent success is recognised as already done.
import { readingState } from "./state.js?v=3.13";
import { saveSession, clearSession, TEST_DURATION_MS } from "./session.js?v=3.13";
import { callTests } from "../../engine/api.js?v=3.13";
import { askPin } from "../../engine/pin.js?v=3.13";
import { answeredMap } from "./questions.js?v=3.13";

import {
  accountProblem, accountMessage, signInAgainUrl, onAccountChange,
} from "../../engine/account.js?v=3.13";

const RETRY_MS = 15000;
const ERROR_RETRY_MS = 30000;

/** Seconds on the test: off the hour's clock, or analyse mode's stopwatch. */
function secondsSpent() {
  const s = readingState.session;
  const ms = readingState.mode === "analyse"
    ? s.elapsed
    : s.deadline ? TEST_DURATION_MS - Math.max(0, s.deadline - Date.now()) : 0;
  return Math.round((ms || 0) / 1000);
}

/**
 * What the finished sitting sends besides its answers. The server marks the
 * answers and writes the result (functions/mockTests.js): the page has no
 * answer key. A sitting in analyse mode also says so, for the teacher.
 */
export function buildPayload() {
  const u = readingState.user;
  return {
    userId: u.uid,
    email: u.email || "unknown",
    testId: readingState.testId,
    timeSpent: secondsSpent(),
    ...(readingState.mode === "analyse" ? { mode: "analyse" } : {}),
  };
}

export function createSubmitter({ auth }) {
  let sending = false;
  let retryTimer = null;

  const overlay = document.getElementById("sendOverlay");
  const title = overlay.querySelector("[data-send=title]");
  const text = overlay.querySelector("[data-send=text]");
  const retryBtn = overlay.querySelector("[data-send=retry]");
  const signInBtn = overlay.querySelector("[data-send=signin]");

  const show = (state, detail = "") => {
    overlay.hidden = false;
    overlay.dataset.state = state;
    retryBtn.hidden = state === "sending" || state === "signin";
    signInBtn.hidden = state !== "signin";
    if (state === "sending") {
      title.textContent = "Submitting your answers";
      text.textContent = "Please wait a moment.";
    } else if (state === "offline") {
      title.textContent = "Your answers are saved on this computer";
      text.textContent =
        "There is no internet connection right now. Keep this page open and they will be sent by themselves as soon as it comes back. If the page gets closed, open this test again on this computer and they will be sent then.";
    } else if (state === "signin") {
      const msg = accountMessage(detail, readingState.session?.payload?.email);
      title.textContent = msg.title;
      text.textContent = msg.text;
      signInBtn.href = signInAgainUrl();
    } else {
      title.textContent = "Your answers could not be sent yet";
      text.textContent =
        `They are safe on this computer, and this page keeps trying by itself. ` +
        `Show this to your teacher if it goes on (${detail || "unknown error"}).`;
    }
  };

  const done = (attemptId, result) => {
    clearTimeout(retryTimer);
    window.yesTrack?.("test_complete", {
      test_type: "reading",
      test_id: readingState.testId,
      test_mode: readingState.mode,
      score: result.score,
      total: result.total,
    });
    clearSession();
    // let go of the sitting entirely: the save-before-leaving safety net
    // fires while the page navigates away, and would otherwise write the
    // finished sitting back, bouncing every later attempt at this test
    // straight to this result
    readingState.session = null;
    window.location.href = `/pages/mock/reading/result/?id=${encodeURIComponent(attemptId)}`;
  };

  const scheduleRetry = (ms = RETRY_MS) => {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(send, ms);
  };

  async function send() {
    const s = readingState.session;
    if (sending || !s?.finished || !s.payload) return;
    clearTimeout(retryTimer);

    // only the student who sat the test can send it (see engine/account.js)
    const problem = accountProblem(auth, s.payload.userId);
    if (problem) { show("signin", problem); return; }

    sending = true;
    show("sending");
    const body = {
      action: "submit",
      type: "reading",
      testId: s.payload.testId,
      attemptId: s.attemptId,
      timeSpent: s.payload.timeSpent,
      mode: s.payload.mode,
      answers: s.answers,
    };

    try {
      let result;
      try {
        result = await callTests(auth, body);
      } catch (err) {
        // a test with a PIN, opened before the server kept note of it
        if (err.code !== "pin-needed") throw err;
        result = await askPin((pin) => callTests(auth, { ...body, pin }), { label: "Submit" });
      }
      done(s.attemptId, result);
    } catch (err) {
      if (err.code === "offline") {
        show("offline");
        scheduleRetry();
      } else if (err.code === "signed-out") {
        show("signin", accountProblem(auth, s.payload.userId) || "signed-out");
      } else {
        show("error", err.code || "unknown");
        scheduleRetry(ERROR_RETRY_MS);
      }
    } finally {
      sending = false;
    }
  }

  retryBtn.addEventListener("click", send);
  // signing back in (here or in another tab) sends what is waiting
  onAccountChange(auth, () => {
    const state = overlay.dataset.state;
    if (!overlay.hidden && (state === "signin" || state === "error")) send();
  });
  window.addEventListener("online", () => {
    if (readingState.session?.finished) send();
  });

  /** Locks in the answers and sends them. `auto` means the clock ran out. */
  function finish({ auto = false } = {}) {
    const s = readingState.session;
    if (s.finished) return send();
    s.payload = buildPayload();
    s.finished = true;
    s.finishedAt = Date.now();
    s.finishedBy = auto ? "time" : "student";
    saveSession();
    return send();
  }

  return { finish, send };
}

/* ───────────── the "are you sure" dialog ───────────── */

export function confirmFinish() {
  const modal = document.getElementById("finishModal");
  const s = readingState.session;
  const answered = answeredMap(readingState.items, s.answers);
  const all = readingState.parts.flatMap((p) => p.qIds);
  const done = all.filter((q) => answered[q]).length;
  const flagged = s.flags.length;

  modal.querySelector("[data-finish=count]").textContent =
    `You have answered ${done} of ${all.length} questions.`;
  const extra = modal.querySelector("[data-finish=extra]");
  const missing = all.length - done;
  const notes = [];
  if (missing) notes.push(`${missing} ${missing === 1 ? "is" : "are"} still unanswered.`);
  if (flagged) notes.push(`${flagged} ${flagged === 1 ? "is" : "are"} marked for review.`);
  extra.textContent = notes.join(" ");
  extra.hidden = !notes.length;
  modal.querySelector("[data-finish=final]").textContent = readingState.fullmock
    ? "Writing comes next. Once you go on, you cannot come back to the reading part."
    : "Once you submit, you cannot change your answers.";

  modal.hidden = false;
  modal.querySelector("[data-finish=back]").focus();

  return new Promise((resolve) => {
    const close = (answer) => {
      modal.hidden = true;
      modal.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
      resolve(answer);
    };
    const onClick = (e) => {
      const act = e.target.closest("[data-finish]")?.dataset.finish;
      if (act === "back") close(false);
      else if (act === "submit") close(true);
      else if (e.target === modal) close(false);
    };
    const onKey = (e) => { if (e.key === "Escape") close(false); };
    modal.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
  });
}
