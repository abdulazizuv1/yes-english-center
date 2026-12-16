// Finishing the test.
//
// The finished result is first written to this computer, then sent. If the
// internet is down it waits here and goes out by itself when the
// connection returns, even after a refresh. Each sitting has one fixed
// result id, so sending twice can never create two results (the old page
// added a new result on every attempt to send), and a second send after a
// silent success is recognised as already done.
import { listeningState } from "./state.js?v=3.11";
import { saveSession, clearSession } from "./session.js?v=3.11";
import { gradeItems } from "../../engine/index.js?v=3.11";
import { answeredMap } from "./questions.js?v=3.11";
import { forgetAll } from "./audioStore.js?v=3.11";

import {
  accountProblem, accountMessage, signInAgainUrl, onAccountChange, renewSignIn,
} from "../../engine/account.js?v=3.11";

const SEND_TIMEOUT_MS = 15000;
const RETRY_MS = 15000;
const ERROR_RETRY_MS = 30000;

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(Object.assign(new Error("timed out"), { code: "timeout" })), ms)
    ),
  ]);
}

/** Seconds on the test: since the recording began, or analyse mode's stopwatch. */
function secondsSpent() {
  const s = listeningState.session;
  const ms = listeningState.mode === "analyse" ? s.elapsed : s.anchor != null ? Date.now() - s.anchor : 0;
  return Math.max(0, Math.round((ms || 0) / 1000));
}

/**
 * Same result shape the result page, the dashboard and the daily plan read.
 * A sitting in analyse mode (pause and rewind allowed) also says so, for
 * the teacher.
 */
export function buildPayload() {
  const graded = gradeItems(listeningState.items.flat(), listeningState.session.answers);
  const answers = {};
  const correctAnswers = {};
  graded.rows.forEach((r) => {
    answers[r.id] = r.user ?? null;
    correctAnswers[r.id] = r.expected;
  });
  const u = listeningState.user;
  return {
    userId: u.uid,
    name: u.email || "unknown",
    testId: listeningState.testId,
    score: graded.correct,
    total: graded.total,
    percentage: graded.total ? Math.round((graded.correct / graded.total) * 100) : 0,
    timeSpent: secondsSpent(),
    answers,
    correctAnswers,
    completedAt: new Date().toISOString(),
    ...(listeningState.mode === "analyse" ? { mode: "analyse" } : {}),
  };
}

export function createSubmitter({ db, auth, doc, setDoc, getDoc, serverTimestamp }) {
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
      const msg = accountMessage(detail, listeningState.session?.payload?.email);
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

  const done = (attemptId) => {
    clearTimeout(retryTimer);
    const p = listeningState.session?.payload;
    window.yesTrack?.("test_complete", {
      test_type: "listening",
      test_id: listeningState.testId,
      test_mode: listeningState.mode,
      score: p?.score,
      total: p?.total,
    });
    clearSession();
    forgetAll(listeningState.tracks.map((t) => t.url));
    // let go of the sitting entirely: the save-before-leaving safety net
    // fires while the page navigates away, and would otherwise write the
    // finished sitting back
    listeningState.session = null;
    window.location.href = `/pages/mock/listening/result/?id=${encodeURIComponent(attemptId)}`;
  };

  const scheduleRetry = (ms = RETRY_MS) => {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(send, ms);
  };

  async function send() {
    const s = listeningState.session;
    if (sending || !s?.finished || !s.payload) return;
    clearTimeout(retryTimer);

    // only the student who sat the test can send it (see engine/account.js)
    const problem = accountProblem(auth, s.payload.userId);
    if (problem) { show("signin", problem); return; }

    sending = true;
    show("sending");
    const ref = doc(db, "resultsListening", s.attemptId);
    const write = () => withTimeout(setDoc(ref, { ...s.payload, createdAt: serverTimestamp() }), SEND_TIMEOUT_MS);
    // an earlier send may have landed without us hearing back: then the
    // result exists, and writing it again counts as an edit, which a
    // student is not allowed to make
    const landed = async () => {
      try { return (await withTimeout(getDoc(ref), SEND_TIMEOUT_MS)).exists(); } catch { return false; }
    };

    try {
      if (navigator.onLine === false) throw Object.assign(new Error("offline"), { code: "unavailable" });
      try {
        await write();
      } catch (err) {
        if (err?.code !== "permission-denied") throw err;
        if (await landed()) { done(s.attemptId); return; }
        // a stale sign-in can be refused too: renew it and write once more
        await withTimeout(renewSignIn(auth), SEND_TIMEOUT_MS);
        await write();
      }
      done(s.attemptId);
    } catch (err) {
      if (err?.code === "permission-denied") {
        if (await landed()) { done(s.attemptId); return; }
        const now = accountProblem(auth, s.payload.userId);
        if (now) show("signin", now);
        else { show("error", err.code); scheduleRetry(ERROR_RETRY_MS); }
      } else {
        show("offline");
        scheduleRetry();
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
    if (listeningState.session?.finished) send();
  });

  /** Locks in the answers and sends them. `auto` means the time ran out. */
  function finish({ auto = false } = {}) {
    const s = listeningState.session;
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
  const s = listeningState.session;
  const answered = answeredMap(listeningState.items, s.answers);
  const all = listeningState.parts.flatMap((p) => p.qIds);
  const doneCount = all.filter((q) => answered[q]).length;
  const flagged = s.flags.length;

  modal.querySelector("[data-finish=count]").textContent =
    `You have answered ${doneCount} of ${all.length} questions.`;
  const extra = modal.querySelector("[data-finish=extra]");
  const missing = all.length - doneCount;
  const notes = [];
  if (missing) notes.push(`${missing} ${missing === 1 ? "is" : "are"} still unanswered.`);
  if (flagged) notes.push(`${flagged} ${flagged === 1 ? "is" : "are"} marked for review.`);
  extra.textContent = notes.join(" ");
  extra.hidden = !notes.length;
  modal.querySelector("[data-finish=final]").textContent = listeningState.fullmock
    ? "Reading comes next. Once you go on, you cannot come back to the listening part."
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
