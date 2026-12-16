// The full mock: Listening, Reading and Writing in one sitting, one after
// another without a break, as in the real computer-delivered test.
//
// Each part runs in the very same page as the standalone test, opened with
// ?fullmock=<test id>, so the three parts look and behave exactly like the
// mock tests. This module is what they share: where the sitting has got to,
// the test document, and the one result the whole sitting sends.
//
// The sitting moves stage by stage: listening → reading → writing → done.
// Each part's own page keeps its own progress (answers, highlights, clock)
// while it runs; when the part ends, what it produced is written here and
// the next part opens. A page opened for any other stage than the current
// one sends the student to the current one: as in the exam, a finished part
// cannot be reopened. Everything is on this computer until the end, so a
// refresh or a dropped connection costs nothing.
const PREFIX = "ielts-fullmock:v1";
const LOAD_TIMEOUT_MS = 10000;

export const STAGES = ["listening", "reading", "writing"];

export const stageUrl = (stage, testId) =>
  `/pages/mock/${stage}/test?fullmock=${encodeURIComponent(testId)}`;
export const launcherUrl = (testId) => `/pages/mock/full/fullMock?testId=${encodeURIComponent(testId)}`;
export const resultUrl = (id) => `/pages/mock/full/result/?id=${encodeURIComponent(id)}`;

/** The session key a part's own page uses inside the full mock. */
export const partTestId = (testId) => `fullmock-${testId}`;

const sittingKey = (uid, testId) => `${PREFIX}:${uid}:${testId}`;
const testKey = (testId) => `${PREFIX}:test:${testId}`;

/* ─────────────────────────── the sitting ─────────────────────────── */

export function readSitting(uid, testId) {
  try { return JSON.parse(localStorage.getItem(sittingKey(uid, testId)) || "null"); } catch { return null; }
}

export function writeSitting(uid, testId, sitting) {
  sitting.savedAt = Date.now();
  try { localStorage.setItem(sittingKey(uid, testId), JSON.stringify(sitting)); return true; } catch { return false; }
}

export function clearSitting(uid, testId) {
  try { localStorage.removeItem(sittingKey(uid, testId)); } catch { /* gone already */ }
}

export function newSitting(uid, testId) {
  const rand = Math.random().toString(36).slice(2, 8);
  return {
    v: 1,
    attemptId: `${testId}-${uid.slice(0, 8)}-${Date.now().toString(36)}-${rand}`,
    stage: "listening",
    pinOk: false,
    startedAt: Date.now(),
    listening: null,    // { score, total, answers, correctAnswers }
    reading: null,      // the same, keyed reading_qN as results have always been
    writing: null,      // { task1, task2 }
    finished: false,    // the whole sitting is submitted (sent or waiting)
    payload: null,      // the result waiting to be sent
  };
}

/** The part the student should be on, "done" once everything is in. */
export const currentStage = (sitting) => (sitting.finished ? "done" : sitting.stage);

/**
 * A part is over: keep what it produced and say where to go next (null after
 * writing, the last part).
 */
export function completeStage(uid, testId, stage, part) {
  const sitting = readSitting(uid, testId) || newSitting(uid, testId);
  sitting[stage] = part;
  const next = STAGES[STAGES.indexOf(stage) + 1] || null;
  sitting.stage = next || "done";
  writeSitting(uid, testId, sitting);
  return next ? stageUrl(next, testId) : null;
}

/* ─────────────────────────── the test document ─────────────────────────── */

function readCache(testId) {
  try { return JSON.parse(localStorage.getItem(testKey(testId)) || "null")?.data || null; } catch { return null; }
}

function writeCache(testId, data) {
  try { localStorage.setItem(testKey(testId), JSON.stringify({ data, cachedAt: Date.now() })); } catch { /* optional */ }
}

export function forgetTest(testId) {
  try { localStorage.removeItem(testKey(testId)); } catch { /* gone already */ }
}

/**
 * The full mock's document. Mid-sitting the copy on this computer wins: it
 * opens with no internet, and the test cannot shift under the student if
 * someone edits it.
 */
export async function loadFullmockTest({ db, doc, getDoc }, testId, { preferCache = false } = {}) {
  const cached = readCache(testId);
  if (preferCache && cached) return cached;
  try {
    const snap = await Promise.race([
      getDoc(doc(db, "fullmockTests", testId)),
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), LOAD_TIMEOUT_MS)),
    ]);
    if (!snap.exists()) return null;
    const data = snap.data();
    writeCache(testId, data);
    return data;
  } catch (err) {
    if (cached) return cached;
    throw err;
  }
}

const stageOf = (test, id) => (test?.stages || []).find((s) => s.id === id) || {};
const copy = (v) => JSON.parse(JSON.stringify(v ?? null));

/**
 * The listening part as the listening page reads a test. A recording
 * uploaded as one file sits on the stage; the page wants it on each part
 * (one file shared by every part is played once, see buildTracks).
 */
export function listeningData(test) {
  const stage = stageOf(test, "listening");
  let sections = copy(stage.sections) || [];
  if (stage.audioUrl && (stage.audioMode === "single" || !sections.some((s) => s.audioUrl))) {
    sections = sections.map((s) => ({ ...s, audioUrl: stage.audioUrl }));
  }
  return { title: test?.title || "", sections };
}

export function readingData(test) {
  return { title: test?.title || "", passages: copy(stageOf(test, "reading").passages) || [] };
}

/** Both shapes the add tool has saved writing in. */
export function writingData(test) {
  const tasks = stageOf(test, "writing").tasks || [];
  let task1 = tasks[0]?.task1;
  let task2 = tasks[0]?.task2;
  if (!task1 && tasks.length >= 2 && tasks[0]?.instructions) {
    task1 = { question: `${tasks[0].instructions}\n\n${tasks[0].prompt || ""}`.trim(), imageUrl: tasks[0].imageUrl };
    task2 = { question: `${tasks[1].instructions}\n\n${tasks[1].topic || ""}\n\n${tasks[1].prompt || ""}`.replace(/\n{3,}/g, "\n\n").trim() };
  }
  return {
    title: test?.title || "",
    task1: { question: task1?.question || "", imageUrl: task1?.imageUrl || null },
    task2: { question: task2?.question || "" },
  };
}

/* ─────────────────────────── the result ─────────────────────────── */

export const countWords = (text) => (String(text || "").trim() === "" ? 0 : String(text).trim().split(/\s+/).length);
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

/** The same result shape the result page, the dashboard and the study plan read. */
export function buildFullmockPayload(sitting, user, test, testId) {
  const blank = { score: 0, total: 0, answers: {}, correctAnswers: {} };
  const L = sitting.listening || blank;
  const R = sitting.reading || blank;
  const W = sitting.writing || { task1: "", task2: "" };
  const w1 = countWords(W.task1);
  const w2 = countWords(W.task2);
  return {
    userId: user.uid,
    name: user.email || "unknown",
    email: user.email || "unknown",
    testId,
    testTitle: test?.title || "IELTS Full Mock Test",

    listeningScore: L.score,
    listeningTotal: L.total,
    listeningTimeSpent: L.timeSpent || 0,
    listeningAnswers: L.answers,
    listeningCorrectAnswers: L.correctAnswers,

    readingScore: R.score,
    readingTotal: R.total,
    readingTimeSpent: R.timeSpent || 0,
    readingAnswers: R.answers,
    readingCorrectAnswers: R.correctAnswers,

    writingAnswers: { task1: W.task1 || "", task2: W.task2 || "" },
    task1WordCount: w1,
    task2WordCount: w2,
    totalWritingWords: w1 + w2,

    totalScore: L.score + R.score,
    totalPossible: L.total + R.total,
    overallPercentage: pct(L.score + R.score, L.total + R.total),
    listeningPercentage: pct(L.score, L.total),
    readingPercentage: pct(R.score, R.total),

    submittedAt: new Date().toISOString(),
  };
}

/** What the teacher's Telegram message carries for a full mock. */
export function fullmockNotification(payload) {
  return {
    type: "fullmock",
    data: {
      testTitle: payload.testTitle,
      testId: payload.testId,
      task1: payload.writingAnswers.task1,
      task2: payload.writingAnswers.task2,
      task1WordCount: payload.task1WordCount,
      task2WordCount: payload.task2WordCount,
      listeningScore: payload.listeningScore,
      listeningTotal: payload.listeningTotal,
      readingScore: payload.readingScore,
      readingTotal: payload.readingTotal,
      overallScore: payload.totalScore,
      overallTotal: payload.totalPossible,
    },
  };
}

/* ─────────────────────────── for each part's page ─────────────────────────── */

/**
 * A part's page opened inside the full mock. Returns { sitting, test }, or
 * null after sending the student where they belong: the full mock's own
 * page when there is no sitting yet, or the part they are on. Throws when
 * the test cannot be had (no internet and no copy here, or no such test).
 */
export async function enterStage(deps, uid, testId, stage) {
  const sitting = readSitting(uid, testId);
  if (!sitting) { location.replace(launcherUrl(testId)); return null; }
  const at = currentStage(sitting);
  // the writing page also sends the finished sitting
  const belongs = at === stage || (at === "done" && stage === "writing");
  if (!belongs) { location.replace(stageUrl(at === "done" ? "writing" : at, testId)); return null; }
  const test = await loadFullmockTest(deps, testId, { preferCache: true });
  if (!test) throw Object.assign(new Error("This test could not be found."), { code: "not-found" });
  return { sitting, test };
}

/** "Part 1 of 3", for the part's own pages. */
export const stageNumber = (stage) => STAGES.indexOf(stage) + 1;
