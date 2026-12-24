// What the study plan knows about a student: the level per skill and the
// tests already taken. The level is counted by the dashboard's own code
// (copied into ./mock/progress by sync-mock.mjs), so the plan and the
// student's pages always agree: the last three whole mocks, writing by its
// AI check; analyse mode and unfinished sittings are practice, not a level.

import { db } from "./firebase.js";
import { aiBandMap, computeProgress } from "./mock/progress/progress.js";
import { isEmptyResult } from "./mock/progress/coverage.js";
import { withCountedBands } from "./writingBands.js";

export const RESULT_COLLECTIONS = {
  reading: "resultsReading",
  listening: "resultsListening",
  writing: "resultsWriting",
  fullmock: "resultFullmock",
};

/** From a student's results ({ id, type, ... }) and AI writing checks. */
export function statsOf(results, aiChecks) {
  const done = results.filter((r) => !isEmptyResult(r));
  const bands = aiBandMap(aiChecks, (feedback) => (feedback ? withCountedBands(feedback).overall : null));
  const { skills } = computeProgress(done, bands);
  const skillStats = {};
  const taken = {};
  for (const type of Object.keys(RESULT_COLLECTIONS)) {
    const mine = done.filter((r) => r.type === type);
    taken[type] = new Set(mine.map((r) => r.testId).filter(Boolean));
    skillStats[type] = {
      testsTaken: mine.length,
      ...(skills[type] ? { avgBand: skills[type].level, mocksCounted: skills[type].counted } : {}),
    };
  }
  return { skillStats, taken };
}

export async function studentStats(uid) {
  const mine = (col) => db.collection(col).where("userId", "==", uid).get();
  const [checks, ...lists] = await Promise.all([
    mine("aiWritingFeedback"),
    ...Object.values(RESULT_COLLECTIONS).map(mine),
  ]);
  const types = Object.keys(RESULT_COLLECTIONS);
  const results = lists.flatMap((snap, i) => snap.docs.map((d) => ({ ...d.data(), id: d.id, type: types[i] })));
  return statsOf(results, checks.docs.map((d) => d.data()));
}
