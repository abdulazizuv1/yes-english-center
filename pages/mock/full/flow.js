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
import { lookUpTest, openTest, openWithPin, forgetCopy } from "../engine/openTest.js?v=3.13";

export { listeningData, readingData, writingData } from "./shape.js?v=3.13";

const PREFIX = "ielts-fullmock:v1";

export const STAGES = ["listening", "reading", "writing"];

export const stageUrl = (stage, testId) =>
  `/pages/mock/${stage}/test?fullmock=${encodeURIComponent(testId)}`;
export const launcherUrl = (testId) => `/pages/mock/full/fullMock?testId=${encodeURIComponent(testId)}`;
export const resultUrl = (id) => `/pages/mock/full/result/?id=${encodeURIComponent(id)}`;

/** The session key a part's own page uses inside the full mock. */
export const partTestId = (testId) => `fullmock-${testId}`;

const sittingKey = (uid, testId) => `${PREFIX}:${uid}:${testId}`;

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
    listening: null,    // { answers, timeSpent }
    reading: null,      // the same
    writing: null,      // { task1, task2 }
    finished: false,    // the whole sitting is submitted (sent or waiting)
    payload: null,      // whose it is and what the send screen says about it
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

/**
 * The full mock's document (no answers in it, see engine/openTest.js).
 * Mid-sitting the copy on this computer wins: it opens with no internet, and
 * the test cannot shift under the student if someone edits it.
 */
export const lookUpFullmock = (auth, testId, sitting) => lookUpTest(auth, { type: "fullmock", testId, sitting });
export const openFullmockWithPin = (auth, testId) => openWithPin(auth, { type: "fullmock", testId, cancel: true });
export const forgetTest = (testId) => forgetCopy("fullmock", testId);

/* ─────────────────────────── the result ─────────────────────────── */

/**
 * What the finished sitting sends. The answers go as they are: the server
 * marks them and writes the result. (A sitting begun before December 2026
 * also carries marks of its own; they are not sent.)
 */
export function submission(sitting, testId) {
  const part = (p) => ({ answers: p?.answers || {}, timeSpent: p?.timeSpent || 0 });
  return {
    action: "submit",
    type: "fullmock",
    testId,
    attemptId: sitting.attemptId,
    listening: part(sitting.listening),
    reading: part(sitting.reading),
    writing: { task1: sitting.writing?.task1 || "", task2: sitting.writing?.task2 || "" },
  };
}

/* ─────────────────────────── for each part's page ─────────────────────────── */

/**
 * A part's page opened inside the full mock. Returns { sitting, test }, or
 * null after sending the student where they belong: the full mock's own
 * page when there is no sitting yet, or the part they are on. Throws when
 * the test cannot be had (no internet and no copy here, or no such test).
 */
export async function enterStage(auth, uid, testId, stage) {
  const sitting = readSitting(uid, testId);
  if (!sitting) { location.replace(launcherUrl(testId)); return null; }
  const at = currentStage(sitting);
  // the writing page also sends the finished sitting
  const belongs = at === stage || (at === "done" && stage === "writing");
  if (!belongs) { location.replace(stageUrl(at === "done" ? "writing" : at, testId)); return null; }
  if (at === "done") return { sitting, test: null };   // nothing to show, only to send
  const test = await openTest(auth, { type: "fullmock", testId, sitting });
  if (!test) throw Object.assign(new Error("This test could not be found."), { code: "not-found" });
  return { sitting, test };
}

/** "Part 1 of 3", for the part's own pages. */
export const stageNumber = (stage) => STAGES.indexOf(stage) + 1;
