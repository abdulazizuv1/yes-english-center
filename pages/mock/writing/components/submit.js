// Finishing the test.
//
// The finished answers are first written to this computer, then sent. If the
// internet is down they wait here and go out by themselves when the
// connection returns, even after a refresh. Each sitting has one fixed result
// id, so sending twice can never create two results, and a second send after
// a silent success is recognised as already done. Once the result is in,
// the teacher's Telegram message goes out, as before.
//
// Inside the full mock this is the last part: what waits to be sent is the
// whole sitting's result (all three parts), kept in the full mock's sitting.
import { writingState } from "./state.js?v=3.13";
import { saveSession, clearSession, TEST_DURATION_MS } from "./session.js?v=3.13";
import { countWords, PARTS } from "./render.js?v=3.13";
import {
  completeStage, readSitting, writeSitting, clearSitting, forgetTest,
  submission, resultUrl as fullmockResultUrl,
} from "../../full/flow.js?v=3.13";
import {
  accountProblem, accountMessage, signInAgainUrl, onAccountChange, renewSignIn, saveTextFile,
} from "../../engine/account.js?v=3.13";
import { callTests } from "../../engine/api.js?v=3.13";
import { askPin } from "../../engine/pin.js?v=3.13";

const SEND_TIMEOUT_MS = 15000;
const RETRY_MS = 15000;
const ERROR_RETRY_MS = 30000;
const NOTIFY_URL = "https://us-central1-yes-english-center.cloudfunctions.net/sendTestNotification";

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(Object.assign(new Error("timed out"), { code: "timeout" })), ms)
    ),
  ]);
}

/** Same result shape the result page, the AI feedback and the dashboard read. */
export function buildPayload() {
  const s = writingState.session;
  const u = writingState.user;
  const [t1, t2] = writingState.tasks;
  const w1 = countWords(s.answers[0]);
  const w2 = countWords(s.answers[1]);
  return {
    userId: u.uid,
    name: u.email || "Unknown",
    email: u.email || "Unknown",
    testId: writingState.testId,
    testTitle: writingState.title || "IELTS Writing Test",
    task1Question: t1?.question || "Question not available",
    task1ImageUrl: t1?.imageUrl || null,
    task1Content: s.answers[0],
    task1WordCount: w1,
    task2Question: t2?.question || "Question not available",
    task2Content: s.answers[1],
    task2WordCount: w2,
    totalWordCount: w1 + w2,
    timeSpent: s.deadline
      ? Math.round((TEST_DURATION_MS - Math.max(0, s.deadline - Date.now())) / 1000)
      : 0,
  };
}

/** Whose full mock it is, and what the send screen and the saved copy show. */
function fullmockPayload(sitting) {
  const { task1, task2 } = sitting.writing;
  return {
    userId: writingState.user.uid,
    email: writingState.user.email || "unknown",
    testId: writingState.fullmock,
    testTitle: writingState.title || "IELTS Full Mock Test",
    writingAnswers: { task1, task2 },
    totalWritingWords: countWords(task1) + countWords(task2),
  };
}

const writingNotification = (p) => ({
  type: "writing",
  data: {
    testTitle: p.testTitle,
    testId: p.testId,
    task1Question: p.task1Question,
    task1ImageUrl: p.task1ImageUrl,
    task1Content: p.task1Content,
    task1WordCount: p.task1WordCount,
    task2Question: p.task2Question,
    task2Content: p.task2Content,
    task2WordCount: p.task2WordCount,
    totalWordCount: p.totalWordCount,
  },
});

/** Where the finished sitting waits until it has been sent. */
function makeStore({ writeEssays, sendFullmock }) {
  const fm = writingState.fullmock;
  if (!fm) {
    return {
      get: () => writingState.session,
      lock(payload) {
        const s = writingState.session;
        s.payload = payload;
        s.finished = true;
        s.finishedAt = Date.now();
        saveSession();
      },
      release() { clearSession(); writingState.session = null; },
      send: writeEssays,
      resultUrl: (id) => `/pages/mock/writing/result/?id=${encodeURIComponent(id)}`,
      notification: (sitting) => writingNotification(sitting.payload),
    };
  }
  const uid = writingState.user.uid;
  return {
    get: () => readSitting(uid, fm),
    lock(payload) {
      const sitting = readSitting(uid, fm);
      sitting.payload = payload;
      sitting.finished = true;
      sitting.finishedAt = Date.now();
      writeSitting(uid, fm, sitting);
    },
    release() { clearSitting(uid, fm); forgetTest(fm); },
    send: sendFullmock,
    resultUrl: fullmockResultUrl,
    // the scores in the teacher's message are read from the result itself
    notification: (sitting) => ({ type: "fullmock", data: { resultId: sitting.attemptId, testId: fm } }),
  };
}

export function createSubmitter({ db, auth, doc, setDoc, getDoc, serverTimestamp }) {
  let sending = false;
  let retryTimer = null;
  let store = null;
  const theStore = () => (store ||= makeStore({ writeEssays, sendFullmock }));

  const overlay = document.getElementById("sendOverlay");
  const title = overlay.querySelector("[data-send=title]");
  const text = overlay.querySelector("[data-send=text]");
  const retryBtn = overlay.querySelector("[data-send=retry]");
  const signInBtn = overlay.querySelector("[data-send=signin]");
  const saveBtn = overlay.querySelector("[data-send=save]");

  const show = (state, detail = "") => {
    overlay.hidden = false;
    overlay.dataset.state = state;
    retryBtn.hidden = state === "sending" || state === "signin";
    signInBtn.hidden = state !== "signin";
    saveBtn.hidden = state === "sending";
    if (state === "sending") {
      title.textContent = "Submitting your answers";
      text.textContent = "Please wait a moment.";
    } else if (state === "offline") {
      title.textContent = "Your answers are saved on this computer";
      text.textContent =
        "There is no internet connection right now. Keep this page open and they will be sent by themselves as soon as it comes back. If the page gets closed, open this test again on this computer and they will be sent then.";
    } else if (state === "signin") {
      const msg = accountMessage(detail, theStore().get()?.payload?.email);
      title.textContent = msg.title;
      text.textContent = msg.text;
      signInBtn.href = signInAgainUrl();
    } else {
      title.textContent = "Your answers could not be sent yet";
      text.textContent =
        `They are safe on this computer, and this page keeps trying by itself. ` +
        `Save a copy to be sure, and show this to your teacher if it goes on (${detail || "unknown error"}).`;
    }
  };

  // the essays as a text file: whatever happens to the sending, nothing is lost
  saveBtn.addEventListener("click", () => {
    const p = theStore().get()?.payload;
    if (!p) return;
    const fm = !!writingState.fullmock;
    const t1 = fm ? p.writingAnswers?.task1 : p.task1Content;
    const t2 = fm ? p.writingAnswers?.task2 : p.task2Content;
    const q = writingState.tasks || [];
    const text = [
      "YES English Center · IELTS Writing",
      `Test: ${p.testTitle || ""} (${fm ? `full mock ${writingState.fullmock}` : p.testId})`,
      `Candidate: ${p.email || ""}`,
      `Saved: ${new Date().toLocaleString()}`,
      "",
      `PART 1 (${countWords(t1 || "")} words)`,
      q[0]?.question ? `Task: ${q[0].question}` : "",
      "",
      t1 || "",
      "",
      `PART 2 (${countWords(t2 || "")} words)`,
      q[1]?.question ? `Task: ${q[1].question}` : "",
      "",
      t2 || "",
      "",
    ].join("\n");
    const who = (p.email || "student").split("@")[0].replace(/[^\w.-]+/g, "_");
    saveTextFile(`writing-${p.testId || "test"}-${who}.txt`, text);
  });

  // the teacher's message; never holds up the student, never repeats
  async function notify(body) {
    try {
      const user = auth.currentUser;
      if (!user) return;
      const token = await withTimeout(user.getIdToken(), 5000);
      fetch(NOTIFY_URL, {
        method: "POST",
        keepalive: true,            // it may finish after the page has moved on
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      }).catch(() => {});
    } catch { /* the result is in; the message is a courtesy */ }
  }

  async function done(sitting, result) {
    clearTimeout(retryTimer);
    const st = theStore();
    const p = sitting.payload || {};
    window.yesTrack?.("test_complete", writingState.fullmock
      ? {
          test_type: "fullmock",
          test_id: writingState.fullmock,
          test_mode: "fullmock",
          listening_score: result?.listeningScore,
          reading_score: result?.readingScore,
          words: p.totalWritingWords,
        }
      : { test_type: "writing", test_id: writingState.testId, test_mode: "mock", words: p.totalWordCount });
    await notify(st.notification(sitting));
    // let go of the sitting entirely: the save-before-leaving safety net
    // would otherwise write it back while the page navigates away
    st.release();
    window.location.href = st.resultUrl(sitting.attemptId);
  }

  const scheduleRetry = (ms = RETRY_MS) => {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(send, ms);
  };

  /** The writing test alone: essays have no key, so the page writes the result. */
  async function writeEssays(sitting) {
    const ref = doc(db, "resultsWriting", sitting.attemptId);
    const write = () =>
      withTimeout(setDoc(ref, { ...sitting.payload, submittedAt: serverTimestamp() }), SEND_TIMEOUT_MS);
    // an earlier send may have landed without us hearing back: then the
    // result exists, and writing it again counts as an edit, which a
    // student is not allowed to make
    const landed = async () => {
      try { return (await withTimeout(getDoc(ref), SEND_TIMEOUT_MS)).exists(); } catch { return false; }
    };
    if (navigator.onLine === false) throw Object.assign(new Error("offline"), { code: "offline" });
    try {
      await write();
    } catch (err) {
      if (err?.code !== "permission-denied") throw Object.assign(new Error("offline"), { code: "offline" });
      if (await landed()) return;
      // a stale sign-in can be refused too: renew it and write once more
      await withTimeout(renewSignIn(auth), SEND_TIMEOUT_MS).catch(() => {});
      try {
        await write();
      } catch (again) {
        if (await landed()) return;
        throw again?.code === "permission-denied" ? again : Object.assign(new Error("offline"), { code: "offline" });
      }
    }
  }

  /** The whole full mock: the server marks listening and reading and writes the result. */
  async function sendFullmock(sitting) {
    const body = submission(sitting, writingState.fullmock);
    try {
      return await callTests(auth, body);
    } catch (err) {
      // a test with a PIN, begun before the server kept note of it
      if (err.code !== "pin-needed") throw err;
      return askPin((pin) => callTests(auth, { ...body, pin }), { label: "Submit" });
    }
  }

  async function send() {
    const st = theStore();
    const sitting = st.get();
    if (sending || !sitting?.finished || !sitting.payload) return;
    clearTimeout(retryTimer);

    // only the student who sat the test can send it (see engine/account.js)
    const problem = accountProblem(auth, sitting.payload.userId);
    if (problem) { show("signin", problem); return; }

    sending = true;
    show("sending");
    try {
      const result = await st.send(sitting);
      await done(sitting, result);
    } catch (err) {
      const now = accountProblem(auth, sitting.payload.userId);
      if (err.code === "signed-out" || now) {
        show("signin", now || "signed-out");
      } else if (err.code === "offline") {
        show("offline");
        scheduleRetry();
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
  window.addEventListener("online", () => { if (theStore().get()?.finished) send(); });

  /** Locks in the answers and sends them. `auto` means the time ran out. */
  function finish({ auto = false } = {}) {
    const st = theStore();
    if (st.get()?.finished) return send();
    const s = writingState.session;
    s.finishedBy = auto ? "time" : "student";
    if (writingState.fullmock) {
      // the last part of the full mock: keep the essays with the other two
      // parts, then send the whole sitting as one result
      const uid = writingState.user.uid;
      completeStage(uid, writingState.fullmock, "writing", { task1: s.answers[0], task2: s.answers[1] });
      const sitting = readSitting(uid, writingState.fullmock);
      st.lock(fullmockPayload(sitting));
      clearSession();               // the essays now live in the full mock's sitting
      writingState.session = null;
    } else {
      st.lock(buildPayload());
    }
    return send();
  }

  return { finish, send };
}

/* ───────────── the "are you sure" dialog ───────────── */

export function confirmFinish() {
  const modal = document.getElementById("finishModal");
  const s = writingState.session;
  const words = s.answers.map(countWords);

  modal.querySelector("[data-finish=count]").textContent =
    `Part 1: ${words[0]} words. Part 2: ${words[1]} words.`;
  const extra = modal.querySelector("[data-finish=extra]");
  const notes = PARTS.map((p, i) =>
    words[i] === 0 ? `Part ${i + 1} has no answer yet.`
      : words[i] < p.minWords ? `Part ${i + 1} has fewer than ${p.minWords} words.` : ""
  ).filter(Boolean);
  extra.textContent = notes.join(" ");
  extra.hidden = !notes.length;
  modal.querySelector("[data-finish=final]").textContent = writingState.fullmock
    ? "This is the last part of the full mock: your answers to all three parts will be submitted, and you cannot change them."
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
